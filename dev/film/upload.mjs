#!/usr/bin/env node
// Smaller copies for posting. node upload.mjs <film.mp4> [preset ...]   presets: x, tall, small (default: x for a wide film, tall for a tall one)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

// short: the short side in pixels. The rate is a ceiling; quiet shots use less.
export const PRESETS = { x: { short: 1080, crf: 18, max: 20 }, tall: { short: 1080, crf: 18, max: 16 }, small: { short: 720, crf: 21, max: 6 } };
export function shrink(film, name, out = film.replace(/\.mp4$/, `-${name}.mp4`)) {
  const p = PRESETS[name]; if (!p) throw new Error(`no preset ${name}; there are ${Object.keys(PRESETS).join(', ')}`); const s = `min(${p.short}/min(iw\\,ih)\\,1)`;
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', film, '-vf', `scale=w='round(iw*${s}/2)*2':h='round(ih*${s}/2)*2':flags=lanczos+accurate_rnd`, '-c:v', 'libx264', '-profile:v', 'high', '-level', '4.2', '-preset', 'slow', '-crf', String(p.crf), '-maxrate', p.max + 'M', '-bufsize', p.max * 2 + 'M', '-g', '48', '-x264-params', 'open-gop=0:aq-mode=3', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'copy', '-movflags', '+faststart', out], { stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status) throw new Error('ffmpeg failed'); return { out, megabytes: +(fs.statSync(out).size / 1e6).toFixed(1) };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [film, ...names] = process.argv.slice(2); if (!film) { console.error('usage: node upload.mjs <film.mp4> [x | tall | small ...]'); process.exit(1); }
  if (!names.length) { const [w, h] = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', film], { encoding: 'utf8' }).stdout.split(',').map(Number); names.push(h > w ? 'tall' : 'x'); }
  for (const n of names) console.log(JSON.stringify(shrink(film, n)));
}
