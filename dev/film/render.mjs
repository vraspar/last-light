#!/usr/bin/env node
// Offline film renderer for Last light. Usage and the show format: README.md
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const DEFAULTS = { width: 1920, height: 1080, fps: 24, sub: 8, 'sub-max': 32, steps: 64, shutter: 180, crf: 14, preset: 'slow', grain: 1, segment: 4, date: '2026-12-24T17:00:00' };
const fail = m => { console.error('render: ' + m); process.exit(1); }, sha = b => createHash('sha1').update(b).digest('hex');

function options(argv) {
  const o = { ...DEFAULTS }, rest = []; for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (!a.startsWith('--')) { rest.push(a); continue; } const k = a.slice(2); if (['keep', 'fresh', 'no-sound', 'sound-only'].includes(k)) o[k] = true; else { const v = argv[++i]; o[k] = v !== '' && Number.isFinite(+v) ? +v : v; } }
  if (o.size) [o.width, o.height] = o.size.split('x').map(Number); [o.url, o.show, o.out] = rest;
  if (!o.out) fail('usage: node render.mjs <url> <show.mjs> <out.mp4 | still.png> [--size 1920x1080] [--fps 24] [--sub 8] [--from s] [--to s] ... see README.md'); o.show = path.resolve(o.show); o.out = path.resolve(o.out);
  if (o.width % 8 || o.height % 2) fail('the width must be a multiple of 8 and the height even'); const open = o.steps * o.shutter / 360; o.subMax = Math.max(o.sub, o['sub-max']); if (open % o.sub || open % o.subMax || Math.log2(o.subMax / o.sub) % 1) fail(`--sub ${o.sub} and --sub-max ${o.subMax} do not fit: the shutter is open for ${open} steps (--steps times --shutter / 360), which must be a multiple of both, and --sub-max must be --sub times 1, 2, 4 or 8`);
  return o;
}

const ff = (args, stdin) => spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: [stdin ? 'pipe' : 'ignore', 'inherit', 'pipe'] });
const done = p => new Promise((ok, no) => { let e = ''; p.stderr.on('data', d => { e = (e + d).slice(-2000); }); p.on('close', c => c ? no(new Error('ffmpeg: ' + e)) : ok()); p.on('error', no); });
const count = f => { const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', f], { encoding: 'utf8' }); return parseInt(r.stdout) || 0; };
// The frames arrive as bt709 YUV already. The tags say so; untagged, players guess, and the greens shift.
const COLOR = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
const encoder = (o, file) => ff(['-f', 'rawvideo', '-pix_fmt', 'yuv420p', ...COLOR, '-s', `${o.width}x${o.height}`, '-r', String(o.fps), '-i', '-', ...(file.endsWith('.png') ? ['-vf', 'scale=in_color_matrix=bt709:in_range=limited:out_range=full:flags=lanczos+accurate_rnd+full_chroma_int,format=rgb24', '-frames:v', '1', file] : [
  '-c:v', 'libx264', '-profile:v', 'high', '-preset', String(o.preset), '-crf', String(o.crf), '-g', String(Math.round(o.fps)), '-x264-params', 'open-gop=0:aq-mode=3:deblock=-1,-1', ...COLOR, '-video_track_timescale', String(Math.round(o.fps * 1000)), file])], true);

async function attempt(o) {
  const still = o.out.endsWith('.png'), work = o.out + '.work', segs = new Map(); let expect = null, enc = null; const closing = [], hashes = {}; let served = {};
  // ---- the little server: hands out the runtime and the show, takes frames and sound
  const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.woff2': 'font/woff2' };
  const body = q => new Promise((ok, no) => { const c = []; q.on('data', d => c.push(d)); q.on('end', () => ok(Buffer.concat(c))); q.on('error', no); });
  const server = createServer(async (q, a) => {
    a.setHeader('Access-Control-Allow-Origin', '*'); a.setHeader('Cache-Control', 'no-store'); const [, kind, ...more] = decodeURIComponent(new URL(q.url, 'http://x').pathname).split('/'), name = more.join('/');
    try {
      if (q.method === 'GET') { const root = kind === 'show' ? path.dirname(o.show) : HERE, f = path.join(root, kind === 'show' ? name : kind); if (!f.startsWith(root) || !fs.existsSync(f)) { a.statusCode = 404; return a.end(); } const b = fs.readFileSync(f); served[f] = sha(b); a.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream'); return a.end(b); }
      if (kind === 'log') { console.log('  ' + await body(q)); return a.end(); }
      if (kind === 'audio') { await new Promise((ok, no) => q.pipe(fs.createWriteStream(path.join(work, name + '.f32'))).on('finish', ok).on('error', no)); return a.end(); }
      a.statusCode = 404; a.end();
    } catch (e) { a.statusCode = 500; a.end(e.message); }
  });
  const frame = async (f, px) => {
    const s = [...segs.values()].find(s => f >= s.a && f < s.b); if (!s || (enc ? f !== expect : f !== s.a)) throw new Error(`frame ${f} is out of order, expected ${expect}`);
    if (!enc) { enc = encoder(o, s.tmp); enc.ok = done(enc); enc.ok.catch(() => {}); enc.stdin.on('error', () => {}); }
    s.hashes.push(sha(px).slice(0, 12)); expect = f + 1; const e = enc; if (!e.stdin.write(px)) await Promise.race([new Promise(r => e.stdin.once('drain', r)), e.ok]);
    if (expect < s.b) return; enc = null; e.stdin.end(); if (closing.length > 1) await closing.shift();
    closing.push(e.ok.then(() => { if (!still && count(s.tmp) !== s.b - s.a) throw new Error(`segment ${s.file} has ${count(s.tmp)} frames, not ${s.b - s.a}`); fs.renameSync(s.tmp, s.file); fs.writeFileSync(s.file + '.json', JSON.stringify(s.hashes)); }));
  };
  const req = createRequire(import.meta.url), at = [process.env.PUPPETEER, 'puppeteer-core', path.join(HERE, '../shot/node_modules/puppeteer-core')].filter(Boolean).map(p => { try { return { dir: req.resolve(p), it: req(p) }; } catch { return null; } }).find(Boolean); if (!at) fail('puppeteer-core not found; set PUPPETEER to its folder');
  const { WebSocketServer } = createRequire(at.dir)('ws'); new WebSocketServer({ server, perMessageDeflate: false, maxPayload: 2 ** 28 }).on('connection', w => { let n = 0, line = Promise.resolve(); w.on('message', (d, binary) => { if (!binary) { n = +d; return; } const f = n; line = line.then(() => frame(f, d)).then(() => w.send('ok'), e => w.send(e.message)); }); });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}/`;
  // ---- the browser. It listens on a pipe, so it dies with this process, even after a hard kill.
  const small = Math.min(1, 1280 / Math.max(o.width, o.height)), browser = await (at.it.default || at.it).launch({ executablePath: CHROME, headless: 'new', pipe: true, protocolTimeout: 0, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--force-color-profile=srgb'] });
  try {
    const page = await browser.newPage(); let crash; const dead = new Promise((_, no) => { crash = no; }); dead.catch(() => {}); page.on('error', () => crash(new Error('the page crashed'))); browser.on('disconnected', () => crash(new Error('the browser is gone')));
    const told = new Set(); page.on('console', m => { const t = m.text().slice(0, 300); if (!['error', 'warn'].includes(m.type()) || /READ-usage buffer/.test(t) || told.has(t)) return; told.add(t); console.log('  [page] ' + t); }); page.on('pageerror', e => console.log('  [page error] ' + (e.stack || e.message || String(e)).slice(0, 400)));
    await page.setViewport({ width: Math.round(o.width * small), height: Math.round(o.height * small), deviceScaleFactor: 1 }); // never a touch screen: phones get the light version of the scene
    await page.evaluateOnNewDocument(fs.readFileSync(path.join(HERE, 'shim.js'), 'utf8').replace('__DATE__', JSON.stringify(o.date)));
    const t0 = Date.now(), run = (f, ...a) => Promise.race([page.evaluate(f, ...a), dead]); await page.goto(o.url, { waitUntil: 'load', timeout: 60000 });
    for (;;) { if (await run(() => !!globalThis.ll && __film.loops > 0)) break; if (Date.now() - t0 > 60000) throw new Error('the game did not come up in 60 s (no ll object, or no frame loop). ll exists only on localhost and 127.0.0.1.'); await new Promise(r => setTimeout(r, 100)); }
    await page.addStyleTag({ content: 'body>:not(canvas){display:none!important}' });
    const info = await run(async (base, opts) => { globalThis.__run = await import(base + 'runtime.js'); return __run.open(opts); }, base, { w: o.width, h: o.height, fps: o.fps, sub: o.sub, subMax: o.subMax, steps: o.steps, shutter: o.shutter, grain: o.grain, msaa: o.msaa, show: path.basename(o.show) });
    // ---- what is there already? Old segments count only if the game, the show, this tool and the options are the same.
    const from = Math.round((o.from || 0) * o.fps), to = still ? from + 1 : Math.round(Math.min(o.to ?? info.duration, info.duration) * o.fps); if (!(to > from)) fail('nothing to render: check --from, --to and the duration of the show');
    const mine = info.files.filter(f => new URL(f).origin === new URL(o.url).origin).sort(), parts = []; for (const f of [o.url, ...mine]) parts.push(sha(Buffer.from(await (await fetch(f)).arrayBuffer()))); const pick = ({ width, height, fps, sub, subMax, steps, shutter, crf, preset, grain, segment, date, msaa }) => ({ width, height, fps, sub, subMax, steps, shutter, crf, preset, grain, segment, date, msaa });
    const print = sha(JSON.stringify([pick(o), from, to, parts, Object.values(served).sort(), sha(fs.readFileSync(path.join(HERE, 'shim.js')))])), mark = path.join(work, 'print'); if (o.fresh || !fs.existsSync(mark) || fs.readFileSync(mark, 'utf8') !== print) fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true }); fs.writeFileSync(mark, print);
    const len = Math.round(o.segment * o.fps); for (let a = from, i = 0; a < to; a += len, i++) { const file = path.join(work, `seg-${String(i).padStart(4, '0')}.${still ? 'png' : 'mp4'}`); segs.set(i, { a, b: Math.min(a + len, to), file, tmp: file.replace(/(\.\w+)$/, '.part$1'), hashes: [] }); }
    const all = [...segs.values()], missing = o['sound-only'] ? [] : all.filter(s => !fs.existsSync(s.file + '.json')); if (missing.length < all.length && !o['sound-only']) console.log(`  ${all.length - missing.length} of ${all.length} segments are there already`);
    // ---- the picture. With a budget, only as many segments as fit, and then a clean stop.
    let todo = missing; if (o.budget && missing.length) { const past = readSpeed(work); todo = missing.slice(0, Math.max(1, Math.floor((o.budget - 12 - (past ? missing[0].a * past.skip : 0)) / ((past?.frame || 0.6) * len)))); }
    const stop = todo.length < missing.length, end = stop ? todo.at(-1).b : to, t1 = Date.now(), film = await run((r, e) => __run.film(r, e), todo.map(s => [s.a, s.b]), end); await Promise.all(closing); if (film.msPerFrame) fs.writeFileSync(path.join(work, 'speed'), JSON.stringify({ frame: film.msPerFrame / 1000, skip: (film.msPerSkip || 25) / 1000 }));
    if (stop) { console.log(`  stopped for the budget: ${missing.length - todo.length} segments left. Run the same command again.`); return 75; }
    const report = { out: o.out, size: `${o.width}x${o.height}`, fps: o.fps, frames: to - from, from: from / o.fps, seconds: (to - from) / o.fps, subFrames: film.subs, cuts: film.cuts, states: film.states, spent: film.spent, loadSeconds: +((t1 - t0) / 1000).toFixed(1), pictureSeconds: +(film.ms / 1000).toFixed(1), renderSecondsPerFilmSecond: film.msPerFrame ? +(film.msPerFrame * o.fps / 1000).toFixed(2) : null, sound: [] };
    if (still) { fs.renameSync(all[0].file, o.out); fs.rmSync(work, { recursive: true, force: true }); console.log(JSON.stringify(report)); return 0; }
    // ---- the sound, then everything into one file
    const mixes = o['no-sound'] ? [] : ['full', 'nomusic']; for (const m of mixes) report.sound.push(await run((m, a, b) => __run.sound(m, a, b), m, from / o.fps, to / o.fps)); const stem = o.out.replace(/\.mp4$/, '');
    fs.writeFileSync(stem + '.calls.json', JSON.stringify(await run(() => __run.calls()))); const pcm = m => ['-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', path.join(work, m + '.f32')], tail = m => m === 'full' ? '' : '-nomusic';
    for (const m of mixes) await done(ff([...pcm(m), '-c:a', 'pcm_s24le', `${stem}${tail(m)}.wav`]));
    if (!o['sound-only']) {
      fs.writeFileSync(path.join(work, 'list.txt'), all.map(s => `file '${s.file.replaceAll("'", "'\\''")}'`).join('\n')); const join = ['-f', 'concat', '-safe', '0', '-i', path.join(work, 'list.txt')];
      for (const m of mixes.length ? mixes : [null]) await done(ff([...join, ...(m ? pcm(m) : []), '-map', '0:v', ...(m ? ['-map', '1:a', '-c:a', 'aac', '-b:a', '320k'] : []), '-c:v', 'copy', '-video_track_timescale', String(Math.round(o.fps * 1000)), '-movflags', '+faststart', `${stem}${m ? tail(m) : ''}.mp4`]));
      report.hashes = all.flatMap(s => JSON.parse(fs.readFileSync(s.file + '.json', 'utf8'))); const n = count(stem + '.mp4'); if (n !== to - from) throw new Error(`the film has ${n} frames, not ${to - from}`);
    }
    fs.writeFileSync(stem + '.json', JSON.stringify(report, null, 1)); if (!o.keep) fs.rmSync(work, { recursive: true, force: true }); const { hashes: _, ...short } = report; console.log(JSON.stringify(short, null, 1)); return 0;
  } finally { await Promise.race([browser.close().catch(() => {}), new Promise(r => setTimeout(r, 1200))]); try { browser.process()?.kill('SIGKILL'); } catch {} server.closeAllConnections?.(); server.close(); enc?.stdin.destroy(); }
}
const readSpeed = work => { try { return JSON.parse(fs.readFileSync(path.join(work, 'speed'), 'utf8')); } catch { return null; } };

const o = options(process.argv.slice(2)); let code = 1;
for (let k = 1; ; k++) {
  try { code = await attempt(o); break; } catch (e) { // a crash loses at most one segment; a mistake in the show stops at once
    const lost = /crashed|is gone|context lost|Target closed|Session closed|detached/i.test(e.message); console.error('render: ' + e.message); if (!lost || k >= 4) { code = 1; break; } console.error(`  starting again from the last whole segment (${k} of 3)`);
  }
}
process.exit(code);
