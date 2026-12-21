// Runs inside the game page. Steps the game on film time, exposes each frame, sends it to node, then renders the sound.
import * as THREE from 'three'; // the page's import map gives the game's own copy
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const R = globalThis.__film, BASE = new URL('.', import.meta.url).href, RATE = 48000;
const channel = new MessageChannel(), waiting = []; channel.port1.onmessage = () => waiting.shift()();
const turn = () => new Promise(r => { waiting.push(r); channel.port2.postMessage(0); }); // lets every pending promise run
const nap = ms => new Promise(r => R.real.setTimeout(r, ms));
const sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

const NEEDS = ['renderer', 'scene', 'camera', 'post', 'tick', 'audio'];
let o, ll, show, kit, comp, split; const turns = [],  jitters = {};
const jitter = n => { if (jitters[n]) return jitters[n]; const raw = Array.from({ length: n }, (_, i) => [halton(i + 1, 2), halton(i + 1, 3)]), mean = k => raw.reduce((a, b) => a + b[k], 0) / n; return jitters[n] = raw.map(p => [p[0] - mean(0), p[1] - mean(1)]); };

export async function open(opts) {
  o = opts; ll = globalThis.ll; const gone = NEEDS.filter(k => !ll?.[k]); if (gone.length) throw new Error(`the game's ll object has no ${gone.join(', ')}. See README.md.`);
  show = (await import(BASE + 'show/' + o.show)).default; comp = ll.post.comp;
  const i = comp.passes.indexOf(ll.post.bloom); split = i < 0 ? comp.passes.length - 1 : i; // before it: once per sub-frame. From it on: once per frame.
  const { w, h } = o, r = ll.renderer; r.setPixelRatio(1); r.setSize(w, h, false); if (o.msaa !== undefined) for (const t of [comp.renderTarget1, comp.renderTarget2]) t.samples = o.msaa; ll.camera.aspect = w / h; ll.camera.updateProjectionMatrix(); ll.post.size(w, h, 1); ll.mirror?.size(w, h);
  // Bloom works in pixels. Above 1080p it keeps the 1080p size, so the glow looks the same at every resolution.
  const big = Math.min(w, h) / 1080; if (big > 1 && ll.post.bloom) ll.post.bloom.setSize(Math.round(w / big), Math.round(h / big));
  // The game's depth of field scatters its samples with noise that is the same in every sub-frame. Turned a little each time, the noise averages out.
  for (const p of comp.passes) { const m = p.gather?.material; if (!m || !m.fragmentShader.includes('*6.2831;')) continue; turns.push(m.uniforms.uTurn = { value: 0 }); m.fragmentShader = 'uniform float uTurn; ' + m.fragmentShader.replace('*6.2831;', '*6.2831+uTurn;'); m.needsUpdate = true; }
  await Promise.all([...document.fonts].map(f => f.load().catch(() => {})));
  kit = { THREE, w, h, fps: o.fps, tall: h > w, u: Math.min(w, h) / 1080, sm, cut: () => { forced = true; },
    fade: (t, a, b, i = 0.6, u = 0.6) => sm((t - a) / i) * sm((b - t) / u), // 0 to 1 and back: in over i seconds from a, out over u seconds until b
    image: async src => { const m = new Image(); m.crossOrigin = 'anonymous'; m.src = new URL(src, BASE + 'show/' + o.show).href; await m.decode(); return m; } };
  await ll.audio.start?.(); await turn();
  return { duration: show.duration, files: performance.getEntriesByType('resource').map(e => e.name) };
}

// ---------- the lens
const last = { p: new THREE.Vector3(), q: new THREE.Quaternion(), f: 0, on: false }; let forced = false, aimed = false, now = 0, shoot = false, decide, focus;
function lens() { // once per step: after the game's own camera, before anything that depends on it
  if (aimed) return; aimed = true;
  if (show.camera) {
    const k = ll.camera, c = show.camera(now, k, ll, kit) || {}; if (c.pos) k.position.set(...c.pos); if (c.fov) k.fov = c.fov; if (c.at) k.lookAt(...c.at); if (c.roll) k.rotateZ(c.roll * Math.PI / 180); k.updateProjectionMatrix(); k.updateMatrixWorld();
    if (focus && (c.at || c.focus !== undefined || c.aperture !== undefined)) focus(c.focus ?? (c.at ? Math.max(0.5, -new THREE.Vector3(...c.at).applyMatrix4(k.matrixWorldInverse).z) : 9), c.aperture ?? ll.cam?.ap ?? 0, c.wide ?? ll.cam?.wide ?? 1);
  }
  decide();
}
function hook() { // post.focus() is the last thing the game's camera does; ll.lens is for a game that has no focus
  ll.lens = lens; if (ll.post.focus) { focus = ll.post.focus; ll.post.focus = (...a) => { focus(...a); lens(); }; }
  if (ll.mirror) { const draw = ll.mirror.draw.bind(ll.mirror); ll.mirror.draw = (s, c, t) => { if (!shoot) return; const seed = R.seed; draw(s, c, show.camera ? c.getWorldDirection(new THREE.Vector3()).multiplyScalar(10).add(c.position) : t); R.seed = seed; }; } // reflections only for the steps that are drawn, and looking where the show looks
}
function jumped() { // a cut is a camera that moves further than any camera can in one step
  const c = ll.camera, far = last.on && (c.position.distanceTo(last.p) > 0.6 || c.quaternion.angleTo(last.q) > 0.07 || Math.abs(Math.log(c.fov / last.f)) > 0.08), yes = far || forced;
  last.p.copy(c.position); last.q.copy(c.quaternion); last.f = c.fov; last.on = true; forced = false; return yes;
}

// How far the picture moves in one step, in pixels: points on the ground, or far away where the ray misses it, seen from this camera and from the last one.
const eye = { m: new THREE.Matrix4(), on: false }, spot = new THREE.Vector3(), back = new THREE.Vector3(), full = new THREE.Matrix4();
function motion() {
  const c = ll.camera, { w, h } = o; c.updateMatrixWorld(); full.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); let most = eye.on ? 0 : Infinity;
  if (eye.on) for (const x of [-0.8, 0, 0.8]) for (const y of [-0.8, -0.3, 0.2, 0.7]) {
    spot.set(x, y, 0.5).unproject(c).sub(c.position).normalize(); const d = spot.y < -1e-3 ? Math.min(800, -c.position.y / spot.y) : 800; spot.multiplyScalar(d).add(c.position); back.copy(spot).applyMatrix4(eye.m); most = Math.max(most, Math.hypot((back.x - x) * w, (back.y - y) * h) / 2);
  }
  for (const [i, b] of (ll.bodies || []).entries()) if (ll.cars?.[i].group.visible) most = Math.max(most, Math.abs(b.speed || 0) / o.fps / o.steps * h / 2 / Math.tan(c.fov * Math.PI / 360) / Math.max(1, c.position.distanceTo(ll.cars[i].group.position))); // the rim of a wheel turns as fast as the car drives
  eye.m.copy(full); eye.on = true; return most;
}

// ---------- the film
const quad = (frag, uniforms, more = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 u; ' + frag, ...more }));
function darkroom() {
  const { w, h } = o, r = ll.renderer, rt = (type, m, W = w, H = h) => new THREE.WebGLRenderTarget(W, H, { type, minFilter: m, magFilter: m, depthBuffer: false }), gl = r.getContext(); gl.getExtension('EXT_float_blend');
  const sum = rt(THREE.FloatType, THREE.NearestFilter), pic = rt(THREE.HalfFloatType, THREE.NearestFilter), out = rt(THREE.UnsignedByteType, THREE.NearestFilter, w / 4, h * 1.5), bytes = w * h * 1.5;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d', { willReadFrequently: true }), tex = new THREE.CanvasTexture(cv); tex.premultiplyAlpha = true; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  const add = quad('uniform sampler2D t; void main(){ vec3 c=texture2D(t,u).rgb; c=mix(vec3(0.),c,vec3(greaterThanEqual(c,vec3(0.)))); gl_FragColor=vec4(c,1.); }', { t: { value: null } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true }); // one broken pixel must not spoil the sum
  const mean = quad('uniform sampler2D t; void main(){ vec4 c=texture2D(t,u); gl_FragColor=vec4(c.rgb/c.a,1.); }', { t: { value: sum.texture } });
  const DICE = `uvec3 pcg(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
    uniform uint n; vec3 rnd(ivec2 p,uint k){ return vec3(pcg(uvec3(uint(p.x),uint(p.y),n*8u+k)))/4294967295.; }`, tick = { value: 0 };
  // Titles, then grain, once per frame.
  const print = quad(DICE + /* glsl */`uniform sampler2D t,ov; uniform float over,grain,size;
    float bell(ivec2 p){ vec3 a=rnd(p,0u),b=rnd(p,1u); return (a.x+a.y+a.z+b.x+b.y+b.z-3.)*1.414; } // close to a normal curve, spread 1
    void main(){ vec3 x=clamp(texture2D(t,u).rgb,0.,1.); vec4 q=texture2D(ov,u)*over; x=x*(1.-q.a)+q.rgb;
      vec2 g=gl_FragCoord.xy/size+rnd(ivec2(7),5u).xy*64.; ivec2 i=ivec2(floor(g-.5)); vec2 f=fract(g-.5); float s=size<1.01?bell(ivec2(gl_FragCoord.xy)):mix(mix(bell(i),bell(i+ivec2(1,0)),f.x),mix(bell(i+ivec2(0,1)),bell(i+ivec2(1,1)),f.x),f.y)*1.5;
      float l=dot(x,vec3(.2126,.7152,.0722)); gl_FragColor=vec4(x+s*grain*(1.-abs(l-.35)),1.); }`,
    { t: { value: null }, ov: { value: tex }, over: { value: 0 }, grain: { value: 0.009 * o.grain }, size: { value: Math.max(1, Math.min(w, h) / 1080) }, n: tick });
  // Then straight to what H.264 stores: bt709 YUV 4:2:0, limited range, four bytes in each texel, top row first. Only here does it become
  // 8 bits, with triangular noise, so the sky has no bands. Colour samples sit on the even columns, between two rows, where players expect them.
  const pack = quad(DICE + /* glsl */`uniform sampler2D t; uniform ivec2 px;
    vec3 at(int x,int y){ return clamp(texelFetch(t,ivec2(clamp(x,0,px.x-1),px.y-1-clamp(y,0,px.y-1)),0).rgb,0.,1.); }
    float dith(ivec2 p,uint k){ vec3 a=rnd(p,k); return a.x-a.y; }
    float luma(int x,int y){ return 16.+219.*dot(at(x,y),vec3(.2126,.7152,.0722))+dith(ivec2(x,y),2u); }
    float chroma(int i){ int W=px.x/2,N=px.x*px.y/4; bool v=i>=N; if(v) i-=N; int x=(i%W)*2,y=(i/W)*2; vec3 c=(at(x,y)+at(x,y+1))*.25+(at(x-1,y)+at(x-1,y+1)+at(x+1,y)+at(x+1,y+1))*.125; float l=dot(c,vec3(.2126,.7152,.0722)); return 128.+224.*(v?(c.r-l)/1.5748:(c.b-l)/1.8556)+dith(ivec2(x,y),v?4u:3u); }
    void main(){ ivec2 p=ivec2(gl_FragCoord.xy); int x=p.x*4; vec4 c; if(p.y<px.y) c=vec4(luma(x,p.y),luma(x+1,p.y),luma(x+2,p.y),luma(x+3,p.y)); else { int i=(p.y-px.y)*px.x+x; c=vec4(chroma(i),chroma(i+1),chroma(i+2),chroma(i+3)); } gl_FragColor=floor(c+.5)/255.; }`,
    { t: { value: pic.texture }, px: { value: new THREE.Vector2(w, h) }, n: tick });
  const slots = Array.from({ length: 3 }, () => { const b = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_READ); return { b }; }); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  return { r, gl, sum, pic, out, ctx, tex, add, mean, print, pack, tick, slots, px: new Uint8Array(bytes), owed: [], answers: [], wire: null };
}
function passes(a, b) { for (let i = a; i < b; i++) { const p = comp.passes[i]; if (!p.enabled) continue; p.renderToScreen = false; p.render(ll.renderer, comp.writeBuffer, comp.readBuffer, 0, false); if (p.needsSwap) comp.swapBuffers(); } }
function expose(F, k, n) { // one sub-frame: the scene only, moved by a part of a pixel, added up as light
  const { r, sum, add } = F, c = ll.camera, { w, h } = o, v = c.view?.enabled ? { ...c.view } : null, [x, y] = jitter(n)[k]; for (const t of turns) t.value = k * 2.39996;
  if (v) c.setViewOffset(v.fullWidth, v.fullHeight, v.offsetX + x * v.width / w, v.offsetY + y * v.height / h, v.width, v.height); else c.setViewOffset(w, h, x, y, w, h);
  passes(0, split); const auto = r.autoClear; r.autoClear = false; r.setRenderTarget(sum); if (!k) { const col = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.setClearColor(0, 0); r.clear(); r.setClearColor(col, a); }
  add.material.uniforms.t.value = comp.readBuffer.texture; add.render(r); r.setRenderTarget(null); r.autoClear = auto;
  if (v) c.setViewOffset(v.fullWidth, v.fullHeight, v.offsetX, v.offsetY, v.width, v.height); else c.clearViewOffset();
}
function develop(F, f) { // the mean goes through the game's own bloom and grade, once
  const { r, gl, pic, out, print, pack, mean, ctx, tex } = F, P = print.material.uniforms, slot = F.slots.shift(); if (ll.post.grade?.uGrain) ll.post.grade.uGrain.value = 0;
  r.setRenderTarget(comp.readBuffer); mean.render(r); passes(split, comp.passes.length); P.t.value = comp.readBuffer.texture; F.tick.value = f;
  P.over.value = 0; if (show.overlay) { ctx.reset(); if (show.overlay(ctx, f / o.fps, kit, ll) !== false) { tex.needsUpdate = true; P.over.value = 1; } }
  r.setRenderTarget(pic); print.render(r); r.setRenderTarget(out); pack.render(r); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, slot.b); gl.readPixels(0, 0, out.width, out.height, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); r.setRenderTarget(null);
  slot.f = f; slot.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); return slot;
}
const spent = { gpu: 0, read: 0, send: 0 };
async function ship(F, slot) { // waits for the graphics card, then posts in the background, at most two frames behind
  const { gl, px } = F; let t = R.real.now(); const lap = k => { const n = R.real.now(); spent[k] += n - t; t = n; };
  for (;;) { if (gl.isContextLost()) throw new Error('context lost'); const s = gl.clientWaitSync(slot.sync, 0, 0); if (s === gl.ALREADY_SIGNALED || s === gl.CONDITION_SATISFIED) break; await nap(1); }
  lap('gpu'); gl.deleteSync(slot.sync); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, slot.b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); F.slots.push(slot); lap('read');
  while (F.owed.length > 1) await F.owed[0]; // a socket, not fetch: posted blobs pile up until the browser runs out of room
  F.wire.send(String(slot.f)); F.wire.send(px); const p = new Promise((ok, no) => F.answers.push(a => a === 'ok' ? ok() : no(new Error(a)))); p.catch(() => {}); F.owed.push(p); p.then(() => F.owed.shift()); lap('send');
}

// Plays the whole show from 0 to `end` frames. Only the frames inside `ranges` are drawn; the rest is only simulated, with the same steps.
export async function film(ranges, end) {
  const N = o.steps, h = 1 / o.fps / N, open = N * o.shutter / 360, cues = Object.entries(show.cues || {}).map(([t, f]) => [+t, f]).sort((a, b) => a[0] - b[0]), cuts = [], seen = [], F = ranges.length ? darkroom() : null, sent = [], subs = {};
  let on = false, got = 0, n = 0, gap = 1, from = 0, f = 0, j = 0, state = '', shut = false; const t0 = R.real.now(); let drawn = 0, first = 0, skipped = 0;
  if (F) { const w = F.wire = new WebSocket(BASE.replace('http', 'ws')); await new Promise((ok, no) => { w.onopen = ok; w.onerror = () => no(new Error('no line to node')); }); w.onmessage = e => F.answers.shift()(e.data); w.onclose = () => { for (const f of F.answers.splice(0)) f('the line to node broke'); }; }
  decide = () => { // is this step one of the sub-frames?
    const cut = jumped(), px = motion(); shoot = false; if (cut && (f || j)) { cuts.push({ frame: shut || j >= open ? f + 1 : f, t: +R.t.toFixed(5), state: ll.S, shot: ll.film?.i }); if (!shut) got = 0; } // a cut while the shutter is open starts this frame again; the closed half leaves room for a full one
    if (!on || shut) return; if (got) { shoot = (j - from) % gap === 0; return; }
    from = j; shoot = true; const need = cut ? Infinity : px * open / 3 / Math.max(1, kit.u); for (n = o.sub; n < need && n * 2 <= o.subMax;) n *= 2; gap = open / n; // enough of them that nothing jumps more than 3 pixels between two
  };
  comp.render = () => { // drawing must not touch the game's dice
    const seed = R.seed; if (shoot) expose(F, got++, n); if (on && !shut && (got === n || j === N - 1)) { shut = true; subs[n] = (subs[n] || 0) + 1; sent.push(develop(F, f)); } R.seed = seed; shoot = false;
  };
  hook();
  R.virtual = true; R.seed = show.seed ?? 20261224; R.t = 0; await show.setup?.(ll, kit); await turn();
  for (f = 0; f < end; f++) {
    on = ranges.some(([a, b]) => f >= a && f < b); got = 0; shut = false;
    for (j = 0; j < N; j++) {
      const i = f * N + j; now = R.t = i * h; R.fire(); while (cues.length && cues[0][0] <= R.t + 1e-9) { await cues.shift()[1](ll, kit); await turn(); }
      show.step?.(R.t, ll, kit); aimed = false; ll.tick(i ? h : 0); if (!aimed) throw new Error('the game called neither post.focus() nor ll.lens() after placing its camera; see README.md');
      if (ll.S !== state) { state = ll.S; seen.push({ t: +R.t.toFixed(4), state }); } await turn();
    }
    if (on) { if (!shut) throw new Error(`frame ${f} was never drawn: did the game skip post.comp.render?`); if (!drawn++) { first = R.real.now(); skipped = f; } while (sent.length > 2) await ship(F, sent.shift()); }
    if (on && ranges.some(r => r[1] === f + 1)) { while (sent.length) await ship(F, sent.shift()); await Promise.all(F.owed); }
    if (f % o.fps === o.fps - 1) progress(`${((f + 1) / o.fps).toFixed(0)} s of ${(end / o.fps).toFixed(1)}${on ? '' : ' (not drawn)'}`);
  }
  if (F) { F.wire.close(); for (const s of F.slots) F.gl.deleteBuffer(s.b); F.sum.dispose(); F.pic.dispose(); F.out.dispose(); F.tex.dispose(); }
  return { cuts, states: seen, calls: R.calls.length, subs, spent, ms: Math.round(R.real.now() - t0), msPerSkip: skipped ? +((first - t0) / (skipped + 1)).toFixed(1) : null, msPerFrame: drawn > 1 ? Math.round((R.real.now() - first) / (drawn - 1)) : null };
}
const progress = text => fetch(BASE + 'log', { method: 'POST', body: text }).catch(() => {});

// ---------- the sound: the game's own audio module again, on a real offline context, given the same calls at the same times
export async function sound(name, from, to) {
  const url = performance.getEntriesByType('resource').map(e => e.name).find(n => /\/audio\.js(\?|$)/.test(n)); if (!url) throw new Error('no audio.js on this page');
  const { createAudio } = await import(url), { SONG } = await import(new URL('song.js', url).href), song = (await (await fetch(new URL('../audio/' + SONG.file, url))).arrayBuffer()).byteLength;
  const off = new OfflineAudioContext(2, Math.ceil(to * RATE), RATE), P = OfflineAudioContext.prototype, calls = R.calls, Q = 128; R.context = () => off; R.deaf = false; R.timers = []; R.virtual = true; R.seed = show.seed ?? 20261224; R.t = 0; let i = 0, stops = 0; const t0 = R.real.now();
  if (name === 'nomusic') off.decodeAudioData = async b => { const quiet = b.byteLength === song, a = await P.decodeAudioData.call(off, b); if (quiet) for (let c = 0; c < a.numberOfChannels; c++) a.getChannelData(c).fill(0); return a; };
  const a = createAudio(); await a.start?.();
  const due = () => Math.min(calls[i]?.t ?? Infinity, R.next()), lost = new Set();
  const run = until => { for (let t; (t = due()) < until - 1e-9;) { R.t = t; if ((calls[i]?.t ?? Infinity) > t) { R.fire(); continue; } const c = calls[i++]; if (a[c.name]) a[c.name](...c.args); else lost.add(c.name); } };
  const plan = () => { const t = due(), k = Math.floor(t * RATE / Q + 1e-6); if (!(t < to)) return; stops++; P.suspend.call(off, (k * Q + 1) / RATE).then(async () => { run((k + 1) * Q / RATE); await turn(); plan(); P.resume.call(off); }).catch(e => { bad = e; P.resume.call(off); }); }; let bad = null; // currentTime is the exact time of each call; the audio stands still at the start of its block meanwhile
  run(Q / RATE); await turn(); plan(); const buf = await P.startRendering.call(off); if (bad) throw bad;
  const L = buf.getChannelData(0), Rr = buf.getChannelData(1), s0 = Math.round(from * RATE), n = Math.round((to - from) * RATE), pcm = new Float32Array(n * 2), fi = show.audioFade?.in || 0, fo = show.audioFade?.out || 0; let peak = 0;
  for (let k = 0; k < n; k++) { const t = (s0 + k) / RATE, g = (fi ? sm(t / fi) : 1) * (fo ? sm((show.duration - t) / fo) : 1); pcm[2 * k] = L[s0 + k] * g; pcm[2 * k + 1] = Rr[s0 + k] * g; peak = Math.max(peak, Math.abs(pcm[2 * k]), Math.abs(pcm[2 * k + 1])); }
  const r = await fetch(BASE + 'audio/' + name, { method: 'POST', body: pcm }); if (!r.ok) throw new Error('sound: ' + await r.text()); R.context = null; R.deaf = true;
  return { name, calls: calls.length, played: i, stops, lost: [...lost], peak: +peak.toFixed(3), ms: Math.round(R.real.now() - t0) };
}
export const calls = () => R.calls;
