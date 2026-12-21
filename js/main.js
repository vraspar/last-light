import * as THREE from 'three';
import { U, setDusk, createSky, SUN_AZ } from './sky.js';
import { createTerrain, createForest, createFairyLights, createSnowfall, GLOW } from './world.js';
import { Tracks, Stamper, Mirror, createLake } from './lake.js';
import { Drive, Body } from './drive.js';
import { Spray, Lamps } from './fx.js';
import { createPost } from './post.js';
import { planFilm, setShot, aim, BAR, RATE, OPEN } from './film.js';
import { HZ, MAX_S, poseAt, makeHash, readHash, snowedOver, dayNow } from './link.js';
import { createCar } from './car.js';
import { createCabin, createRobin } from './props.js';
import { createAudio } from './audio.js';

import { Guide, isHalf, tail, whole, CLEFT, REST } from './heart.js';
import { layout, svg, carve } from './letters.js';
const $ = id => document.getElementById(id), lerp = THREE.MathUtils.lerp, cl = THREE.MathUtils.clamp, ease = (r, dt) => 1 - Math.exp(-r * dt), sm = x => { x = cl(x, 0, 1); return x * x * (3 - 2 * x); }, V = (x, y, z) => new THREE.Vector3(x, y, z);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), touch = matchMedia('(pointer:coarse)').matches, low = touch || (navigator.deviceMemory && navigator.deviceMemory < 4);
const GREEN = '#4fbf26', RED = '#c8102e';

// ---------- stage
const canvas = $('c'), renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.12, 4000), post = createPost(renderer, scene, camera, low);
const sky = createSky(); scene.add(sky, createTerrain()); const forest = createForest(low ? 420 : 640); scene.add(forest, createFairyLights(forest.userData.trees, low ? 20 : 34));
const cabin = createCabin(); cabin.group.position.set(-25, 1.1, -78); cabin.group.rotation.y = 0.12; scene.add(cabin.group); cabin.group.updateMatrixWorld();
const windows = cabin.windows.slice(0, 8).map(w => { const p = V(w.x, w.y, w.z).applyMatrix4(cabin.group.matrixWorld); return { x: p.x, y: p.y, z: p.z, w: w.w, h: w.h }; });
const tracks = new Tracks(renderer, low ? 2048 : 4096), lake = createLake(tracks, windows), LU = lake.userData.u; scene.add(lake); const snow = createSnowfall(low ? 1400 : 2600); scene.add(snow);
const spray = new Spray(low ? 900 : 1500); scene.add(spray.m);
const sunL = new THREE.DirectionalLight(0xffffff, 1); scene.add(sunL, sunL.target); const kissL = new THREE.PointLight(0xffc27a, 0, 9, 1.8); scene.add(kissL);
const cars = [createCar({ paint: GREEN, wheels: '#b9975a' }), createCar({ paint: RED, wheels: '#c9a45c' })], bodies = cars.map(c => new Body(c)), lamps = cars.map(c => new Lamps(c)), stamps = [new Stamper(tracks), new Stamper(tracks)];
cars.forEach(c => { c.group.visible = false; scene.add(c.group); }); const robin = createRobin(); robin.group.visible = false; scene.add(robin.group);
const audio = createAudio();
const mirror = new Mirror(renderer, low); LU.uMir.value = mirror.rt.texture; LU.uMirM.value = mirror.m; sunL.layers.enable(1); kissL.layers.enable(1);
cars.forEach((c, i) => c.group.traverse(o => { if (o.isMesh && !o.material.transparent) o.layers.enable(1); }));

// what the paint reflects, refreshed as the light changes
const pm = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), envSky = createSky(); envSky.material.uniforms.uEnv.value = 1; envScene.add(envSky); let envRT = null, envT = -9;
function light(t, force) {
  setDusk(t); sunL.position.copy(U.uKey.value).multiplyScalar(50); const k = U.uKeyCol.value, m = Math.max(k.r, k.g, k.b); sunL.color.setRGB(k.r / m, k.g / m, k.b / m); sunL.intensity = m * 0.95;
  if (force || Math.abs(t - envT) > 0.06) { envT = t; const n = pm.fromScene(envScene, 0, 0.1, 100); envRT?.dispose(); envRT = n; scene.environment = n.texture; }
  post.grade.uExp.value = lerp(1.0, 2.5, Math.pow(t, 1.15)) * dim; post.grade.uT.value = t;
}

// ---------- words
let subT = 0; const say = (s, hold = 5) => { const e = $('sub'); if (s === e.dataset.s) return; e.dataset.s = s || ''; e.classList.remove('on'); clearTimeout(say.k); say.k = setTimeout(() => { e.textContent = s || ''; if (s) e.classList.add('on'); }, s ? 220 : 0); subT = hold; };
const show = (id, on = true) => { $(id).hidden = !on; if (on) { $(id).classList.remove('in'); void $(id).offsetWidth; $(id).classList.add('in'); } };
// Headings are driven, not typed. A name the letters don't cover falls back to plain type.
const heads = new Map(); function head(id, s, draw = true) { const e = $(id), L = layout(s); heads.set(id, s); if (!s || !L.ok) { e.textContent = s; return; }
  const tall = innerWidth < innerHeight, room = Math.min(innerWidth - 2 * Math.max(innerWidth * 0.06, 24), tall ? 1e4 : id === 't1' ? 560 : Math.min(innerWidth * 0.36, 640)), fit = room / (L.width + 0.35), size = cl(fit, tall ? 38 : 44, tall ? 76 : 92); e.innerHTML = svg(s, { size, wrap: fit >= size ? undefined : room / size, weight: 1.22, draw, seconds: 1.9 }); }
addEventListener('resize', () => heads.forEach((s, id) => head(id, s, false)));
// Both names go inside the finished heart, the way they would on a tree.
function carveNames() { const n = [G.from, G.to].filter(Boolean), L = n.map(layout); carveNames.done = false; if (!meet.heart || !n.length || L.some(l => !l.ok) || !whole(G.a, meet.rec)) return; const S2 = n.map((s, i) => [s, L[i].width]).sort((a, b) => b[1] - a[1]), cap = Math.min(6.2, ...S2.map((s, i) => (i ? 24 : 37) / s[1])), z = n.length > 1 ? [-5.4, 4.4] : [-1.5]; // the longer one on top, where the heart is wide
  S2.forEach((s, i) => carve(tracks, s[0], { x: 0, z: z[i], cap, tyre: Math.max(0.2, cap * 0.064), track: Math.max(0.38, cap * 0.124) })); carveNames.done = true; }
const bars = on => document.body.classList.toggle('wide', on);

// ---------- state
let S = 'title', st = 0, dusk = 0, cover = 0, muted = false; const G = { a: null, b: null, to: '', from: '', note: '', day: dayNow(), recv: false, reply: false };
const HOLD = BAR * 0.6; let guide = null, dim = 1, full = false; /* full: a film with no black bars */ // the light that is left after the touch, before the forest answers
let D = null, cam = { ap: 0, fp: null,  p: V(0, 2, 40), t: V(0, 1, 30), f: 40, r: 0 }, above = false, film = null, meet = null, wantAbove = false, startAt = 0;
const go = s => { S = s; st = 0; $('thumb').classList.remove('on'); }, link = readHash(location.hash);
if (link) { Object.assign(G, link, { recv: true, reply: !!link.b }); cover = snowedOver(link.day) ? 1 : 0; }

function hush() { for (const id of ['title', 'hud', 'end']) $(id).hidden = true; say(''); }
function reset(keep) { beam = 1; dim = 1; guide = null; LU.uGuide.value = LU.uLit.value = 0; if (!keep) { tracks.clear(); stamps.forEach(s => s.lift()); } spray.clear(); GLOW.uGlow.value = -20; robin.group.visible = false; kissL.intensity = 0; meet = null; film = null; above = wantAbove = false; $('above').classList.remove('sel'); }
function drawAll(P, i, t0 = 0, t1 = (P.length - 1) / HZ) { const o = {}; for (let t = t0; t <= t1 + 1e-6; t += 1 / 60) { poseAt(P, t, o); stamps[i].to(o.x, o.z, o.h); } tracks.flush(); }
const end = P => { const o = poseAt(P, 1e9, {}); o.vx = o.vz = o.vh = 0; return o; };

function title() {
  hush(); reset(); go('title'); bars(true); cars[1].group.visible = false; cars[0].group.visible = true; dusk = 0.42; bodies[0].lights = 1;
  const half = G.a && isHalf(G.a), who = G.from || 'Someone'; if (G.recv) { head('t1', G.reply ? `For ${G.from || 'you'}` : G.to ? `For ${G.to}` : 'For you'); $('t2').textContent = G.reply ? `${G.to || 'Someone'} drove out to meet you.` : cover ? `${who} drew this for you. The snow has covered most of it.` : half ? `${who} drew half a heart. The other half is yours.` : `${who} drew this on the lake for you.`; $('start').textContent = 'Watch'; }
  else { head('t1', 'Last light'); $('t2').textContent = 'Draw half a heart on a frozen lake. Send it to the one who can finish it.'; $('start').textContent = 'Drive'; }
  show('title'); const s = { x: -16.35, z: 18.9, h: Math.PI + 0.62, vx: 0, vz: 0 }; D = null; title.pose = s; bodies[0].place(s, 0);
}
async function begin() { // start() must run inside the tap itself, or iPhones stay silent; the show never waits long for it
  const up = audio.start().catch(() => {}); await Promise.race([up, new Promise(r => setTimeout(r, 1500))]); if (!G.recv) audio.ignition(); if (G.recv) playFilm(); else drive(); }

const HOW = touch => touch ? '[Hold anywhere to drive. Slide your thumb to steer.]' : '[Hold the up arrow to drive. Left and right to steer.]', THEN = 'They\u2019ll watch your drive, then come out to meet you.';
function drive() { hush(); reset(); go('drive'); bars(false); cars[1].group.visible = false; cars[0].group.visible = true; dusk = 0; light(0, true); D = new Drive(CLEFT[0] - 0.3, CLEFT[1], Math.PI); D.who = 0; if (touch) D.calm = 0.86; guide = new Guide(-1); guide.stamp(tracks); cam.fresh = false; audio.playMusic(0); audio.setParty(0, 0.75); show('hud'); $('park').hidden = true; $('park').textContent = 'Park here'; say(HOW(touch), 6); }
function sign() {
  G.a = D.rec.slice(); if (!G.a.length || end(G.a).x !== D.x) G.a.push([D.x, D.z, D.h]); G.b = null; go('sign'); bars(true); hush(); guide = null; audio.setEngine({ on: false, rpm: 0, load: 0 }); audio.setParty(0.55, 0.8); audio.setSlide(0); aerial([G.a]);
  setTimeout(() => { if (S !== 'sign') return; $('e1').hidden = true; $('e2').textContent = THEN; $('names').hidden = false; endButtons(['copy', 'preview', 'save', 'again']); show('end'); }, 2600);
}
function endButtons(list) { for (const b of $('acts').children) b.hidden = !list.includes(b.id); const f = [...$('acts').children].find(b => !b.hidden); [...$('acts').children].forEach(b => b.classList.toggle('main', b === f)); }
function aerial(sets) { // frame everything that was drawn
  const b = new THREE.Box2(); for (const P of sets) for (const p of P) b.expandByPoint(new THREE.Vector2(p[0], p[1])); const c = b.getCenter(new THREE.Vector2()), s = b.getSize(new THREE.Vector2()); aerial.c = c; aerial.s = s;
}
function aerialCam() { // wide: the drawing on the right, the words on the left. Tall: the drawing above, the words below
  const a = camera.aspect, f = 32, th = Math.tan(f * Math.PI / 360), clean = aerial.up === 0, tall = a < 1.25, barH = clean || full ? 0 : a < 1 ? 0.09 : Math.max(0, (1 - a / 2.2) / 2), top = barH + 0.06, bot = clean ? 0.07 : tall ? (S === 'finale' ? 0.47 : 0.53) : barH + 0.07, part = clean || tall ? 1 : 0.56, H = Math.max((aerial.s.y + 6) / (1 - top - bot) / 2 / th, (aerial.s.x + 8) / 2 / (th * a * part), 30) * 1.03, off = (bot - top) * H * th, sx = (1 - part) * H * th * a * 0.86;
  return [V(aerial.c.x - sx, H, aerial.c.y + off + H * 0.12), V(aerial.c.x - sx, 0, aerial.c.y + off), f]; }

function playFilm(preview) {
  hush(); reset(); go('film'); bars(true); film = { P: G.a, shots: planFilm(G.a), i: -1, drawn: 0, preview, D: (G.a.length - 1) / HZ, t0: performance.now() }; cars[1].group.visible = false; cars[0].group.visible = true; bodies[0].lights = 1; if (preview) cover = 0; audio.playMusic(0); audio.setParty(1, 1); }
function toMeet() {
  hush(); reset(true); go('meet'); bars(false); const g = end(G.a); film = null; stamps[0].lift(); stamps[1].lift(); bodies[0].place(g, 0); cars[0].group.visible = true; bodies[0].lights = 0.75;
  const heart = isHalf(G.a); dusk = cl(dusk, 0.40, 0.46);
  if (heart) { D = new Drive(CLEFT[0] + 0.3, CLEFT[1], Math.PI); guide = new Guide(1); guide.stamp(tracks); LU.uLit.value = 1; }
  else { let a = Math.atan2(-g.x, -g.z); if (Math.hypot(g.x, g.z) < 12) a = 0.2; const x = Math.sin(a) * 41, z = Math.cos(a) * 41; D = new Drive(x, z, Math.atan2(g.x - x, g.z - z) + 0.35); }
  if (touch) D.calm = 0.86; D.who = 1; cars[1].group.visible = true; bodies[1].lights = 1; cam.fresh = false; meet = { g, t: 0, flash: 2.2, heart }; audio.setParty(0.1, 0.8);
  if (G.reply) { D = null; guide = null; meet.replay = 0; go('meetfilm'); bars(true); film = { P: G.b, shots: planFilm(G.b, 4), i: -1, drawn: 0, D: (G.b.length - 1) / HZ, second: true, t0: performance.now() }; audio.setParty(1, 1); return; }
  audio.ignition(); show('hud'); $('park').hidden = true; say(heart ? `[${G.from || 'They'} drew half. Follow the line to the green car.]` : `[${G.from ? G.from + ' flashes' : 'Someone flashes'} the headlights. Go to them.]`, 5.5); audio.horn();
}
function hint(dt, sp, on) { // they were told where to go. If they do not move, say how; if they wander or stop, say where again
  const M = meet, still = sp < 1 && !keys.size && !ptr.on; M.moved ||= sp > 3; M.lost = M.moved && (still || (M.heart ? !on : M.t > 16)) ? (M.lost || 0) + dt : 0; M.wait = (M.wait ?? 6) - dt; if (M.wait > 0) return;
  if (!M.moved && still) { say(HOW(touch), 6); M.wait = 9; } else if (M.lost > 2.5) { say('[Drive up to the green car to finish.]', 5); M.wait = 12; }
}
function approach(o) { // the last metres drive themselves: round to the front, then nose to nose
  hush(); bars(true); const g = meet.g, f = V(Math.sin(g.h), 0, Math.cos(g.h)), N = Math.abs(cars[0].anchors.nose.z) + Math.abs(cars[1].anchors.nose.z), T = V(g.x, 0, g.z).addScaledVector(f, N - 0.05), p = V(o.x, 0, o.z), rel = p.clone().sub(V(g.x, 0, g.z)), n = V(-f.z, 0, f.x), side = Math.sign(rel.dot(n)) || 1, pts = [p, p.clone().add(V(o.vx, 0, o.vz).multiplyScalar(0.35))];
  if (meet.heart && rel.dot(f) > 2) pts.push(T.clone().addScaledVector(p.clone().sub(T).normalize(), 2.4)); else if (rel.dot(f) < 7) { if (rel.dot(f) < -2) pts.push(V(g.x, 0, g.z).addScaledVector(n, side * 6.5)); pts.push(V(g.x, 0, g.z).addScaledVector(n, side * 6.2).addScaledVector(f, 7.5)); pts.push(T.clone().addScaledVector(f, 8.5).addScaledVector(n, side * 2.6)); }
  if (pts.length !== 3 || !meet.heart) pts.push(T.clone().addScaledVector(f, 4.2), T.clone().addScaledVector(f, 2)); pts.push(T); const way = meet.heart && rel.dot(f) > 2 && tail(o, [T.x + f.x * 1.25, T.z + f.z * 1.25]), c = new THREE.CatmullRomCurve3(way ? [...way.slice(0, -1).map(q => V(q[0], 0, q[1])), ...[1, 0.5, 0].map(k => T.clone().addScaledVector(f, k))] : pts, false, 'centripetal'); meet.c = c; meet.L = c.getLength(); meet.s = 0; meet.v = Math.max(5, Math.min(12, Math.hypot(o.vx, o.vz))); meet.h = meet.h0 = o.h; meet.f = f; meet.k = T.clone().addScaledVector(f, -cars[1].anchors.nose.z); meet.T = T; go('approach');
  const s1 = n.clone(), sun = V(U.uKey.value.x, 0, U.uKey.value.z).normalize(); meet.view = s1.dot(sun) > 0 ? s1.negate() : s1; guide = null; meet.shot = -1; meet.near = 0; if (audio.approach) audio.approach(); else audio.setParty(0.45, 0.85);
}
function touching() { // the last of the sun was between them. They touch, and it is gone.
  go('touch'); meet.done = false; carveNames(); if (audio.touch) { audio.touch(); audio.drop(HOLD); } else audio.setParty(0, 0.1); }
function kiss() { go('kiss'); if (!audio.drop) audio.kiss(); audio.setParty(1, 1); audio.setEngine({ on: true, rpm: 0.02, load: 0 }); GLOW.uKiss.value.set(meet.k.x, meet.k.z); GLOW.uGlow.value = 6; }
function finale() { if (meet.done) return; meet.done = true; aerial([G.a, G.b || meet.rec]); aerial.up = 0.12; go('finale'); audio.setEngine({ on: false, rpm: 0, load: 0 });
  setTimeout(() => { if (S !== 'finale') return; $('names').hidden = true; $('e1').hidden = false; const c = carveNames.done; head('e1', c ? 'Found you' : G.from && G.to ? `${G.from} and ${G.to}` : G.from ? `From ${G.from}` : G.to ? `For ${G.to}` : 'Found you'); $('e2').textContent = G.note; endButtons(film0() ? ['back', 'save', 'again'] : G.reply ? ['again', 'save', 'replay'] : ['reply', 'save', 'own']); show('end'); }, 3200); }
const film0 = () => !G.recv;

// ---------- input
const keys = new Set(), ptr = { on: false, id: -1, hand: -1, x: 0, y: 0, ox: 0, oy: 0 }; const K = { ArrowLeft: 'l', a: 'l', ArrowRight: 'r', d: 'r', ArrowUp: 'u', w: 'u', ArrowDown: 'b', s: 'b', ' ': 'b' };
addEventListener('keydown', e => { if (e.target.closest?.('input')) return; const k = K[e.key] || K[e.key.toLowerCase()]; if (k && (S === 'drive' || S === 'meet')) { keys.add(k); e.preventDefault(); } if (e.key.toLowerCase() === 'c' && !e.metaKey && !e.ctrlKey && (S === 'drive' || S === 'meet')) toggleAbove(); if (e.key.toLowerCase() === 'm') mute(); });
addEventListener('keyup', e => { const k = K[e.key] || K[e.key.toLowerCase()]; if (k) keys.delete(k); }); addEventListener('blur', () => { keys.clear(); ptr.on = false; });
// One thumb: wherever it lands is straight ahead, slide it to steer. A second finger is the handbrake.
canvas.addEventListener('pointerdown', e => { if (e.button) return; if (ptr.on) { ptr.hand = e.pointerId; return; } Object.assign(ptr, { on: true, id: e.pointerId, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY }); canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (ptr.on && e.pointerId === ptr.id) { ptr.x = e.clientX; ptr.y = e.clientY; } });
for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, e => { if (e.pointerId === ptr.hand) ptr.hand = -1; else if (e.pointerId === ptr.id) { ptr.on = false; ptr.hand = -1; } });
canvas.addEventListener('contextmenu', e => e.preventDefault());
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ice = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), aimAt = new THREE.Vector3();
function input() {
  let steer = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0), on = keys.size > 0 && !(keys.size === 1 && keys.has('b'));
  if (ptr.on) { on = true;
    if (above) { ndc.set(ptr.x / innerWidth * 2 - 1, 1 - ptr.y / innerHeight * 2); ray.setFromCamera(ndc, camera); // from above, the car goes where the finger is
      if (ray.ray.intersectPlane(ice, aimAt) && Math.hypot(aimAt.x - D.x, aimAt.z - D.z) > 2.5) steer = cl(-wrap(Math.atan2(aimAt.x - D.x, aimAt.z - D.z) - D.h) * 1.4 + D.yaw * 0.1, -1, 1); }
    else { const R = cl(innerWidth * 0.2, 62, 130), x = (ptr.x - ptr.ox) / R; if (Math.abs(x) > 1) ptr.ox = ptr.x - Math.sign(x) * R; steer = Math.sign(x) * Math.pow(Math.min(1, Math.abs(x)), 1.3); } }
  if (touch) { const T = $('thumb'), v = ptr.on && !above && (S === 'drive' || S === 'meet'); T.classList.toggle('on', v); if (v) { const b = steer * 30; T.style.transform = `translate(${ptr.ox}px,${ptr.oy}px)`; T.firstElementChild.setAttribute('d', `M-8 46Q-8 4 ${b - 8 - Math.abs(b) * 0.1} -44M8 46Q8 4 ${b + 8 + Math.abs(b) * 0.1} -44`); } }
  const inp = { steer, throttle: on ? 1 : 0, brake: keys.has('b') || ptr.hand >= 0 ? 1 : 0 }; return guide && !inp.brake ? guide.help(D, inp) : inp;
}
function toggleAbove() { above = !above; $('above').classList.toggle('sel', above); }
function mute() { muted = !muted; audio.setMuted(muted); $('mute').textContent = muted ? 'Unmute' : 'Mute'; }

// ---------- camera
function shot(p, t, f, dt, k) { if (k === undefined || !cam.fresh) { cam.p.copy(p); cam.t.copy(t); cam.f = f; cam.fresh = true; } else { const e = ease(k, dt); cam.p.lerp(p, e); cam.t.lerp(t, e); cam.f += (f - cam.f) * e; } }
function chase(o, dt) {
  const v = V(o.vx, 0, o.vz), sp = v.length(), f = V(Math.sin(o.h), 0, Math.cos(o.h)), d = f.clone().multiplyScalar(3).add(v).normalize(); chase.d = (cam.fresh && chase.d ? chase.d.lerp(d, ease(3.2, dt)) : d).normalize();
  if (above) { shot(V(o.x, 38, o.z + 15), V(o.x, 0, o.z - 1), 44, dt, 2.6); return; } const tall = camera.aspect < 1;
  const side = V(-chase.d.z, 0, chase.d.x).multiplyScalar((o.st || 0) * 1.5); // it looks where you steer
  shot(V(o.x, (tall ? 4.9 : 3.0) + sp * 0.03, o.z).addScaledVector(chase.d, -(tall ? 10.4 : 8.3) - sp * 0.08), V(o.x, 0.9, o.z).addScaledVector(chase.d, tall ? 5 : 4.4).add(side), 46 + sp * 0.5, dt, 9);
}
// Wind keeps some of the lake bare. For the kiss the cars stand at the edge of black ice, so they, the sky and the lights are all there twice.
function sweep(dt) { const w = LU.uSweep.value, on = meet && (S === 'approach' || S === 'touch' || S === 'kiss'); if (on) { const p = meet.k.clone().addScaledVector(meet.view, camera.aspect < 1 ? 5.2 : 3.1); w.set(p.x, p.z, Math.atan2(-meet.f.z, meet.f.x), 1); } else w.w = S === 'finale' ? Math.max(0, w.w - dt * 1.6) : 0; }
function applyCam(time) {
  const a = camera.aspect, f = a >= 1.2 ? cam.f : 2 * Math.atan(Math.tan(cam.f * Math.PI / 360) * Math.min(1.75, Math.pow(1.2 / a, 0.72))) * 180 / Math.PI; camera.fov = S === 'sign' || S === 'finale' ? cam.f : f;
  camera.position.copy(cam.p); const r = Math.hypot(cam.p.x, cam.p.z); if (r > 64 && cam.p.y < 6) camera.position.y = Math.max(cam.p.y, 1 + (r - 64) * 0.25); const j = S === 'film' || S === 'meetfilm' ? 0.012 : 0.004; camera.position.x += Math.sin(time * 1.7) * j; camera.position.y += Math.sin(time * 2.3 + 1) * j; camera.lookAt(cam.t); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); post.focus(cam.ap ? Math.max(0.5, -(cam.fp || cam.t).clone().applyMatrix4(camera.matrixWorldInverse).z) : 9, cam.ap, cam.wide);
}

// ---------- frame
const o = {}, live = [null, null]; let last = performance.now(), time = 0, pr = 1, beam = 1, stopped = false;
function filmStep(dt, i) {
  const F = film, beat = audio.musicBeat(), T = beat > 0 && !F.wall ? (F.b0 === undefined ? (F.b0 = beat, 0) : (beat - F.b0) * BAR / 4) : (performance.now() - F.t0) / 1000, n = Math.floor(T / BAR), k = T / BAR - n;
  if (n >= F.shots.length) return true; const s = F.shots[n]; if (n !== F.i) { F.i = n; setShot(s, F.P, U.uSun.value); if (s.t0 > F.drawn) { drawAll(F.P, i, F.drawn, s.t0); F.drawn = s.t0; } spray.clear(); post.grade.uFlash.value = 0.5; audio.cut?.(); }
  const t = Math.min(F.D, s.t0 + k * BAR * RATE); poseAt(F.P, t, o); if (t >= F.D - 0.02) o.vx = o.vz = 0; bodies[i].place(o, dt, 1); bodies[i].brake = t > F.D - 1.4 ? 1 : 0; if (t > F.drawn) { drawAll(F.P, i, F.drawn, t); F.drawn = t; } spray.from(o, dt, 1); live[i] = { ...o };
  const [p, q, f] = aim(s, k, o, camera.aspect < 1); cam.fresh = false; shot(p, q, f); cam.ap = OPEN[s.type]; cam.fp = V(o.x, 0.6, o.z); if (!F.second) dusk = lerp(0.10, 0.40, T / (F.shots.length * BAR)); const sp = Math.hypot(o.vx, o.vz); Object.assign(F.m ||= { gear: 2, rpm: 0.4, load: 0.8 }, { speed: sp, slip: bodies[i].slip }); Drive.prototype.motor.call(F.m, dt, t < F.D - 1.4 ? 1 : 0); audio.setEngine({ on: true, rpm: F.m.rpm, load: F.m.load }); audio.setSlide(cl(Math.abs(Math.sin(bodies[i].slip)) * sp / 12, 0, 1)); return false;
}
function frame(now) {
  if (stopped) return; requestAnimationFrame(frame); const real = Math.min(0.1, (now - last) / 1000); last = now; const dt = Math.min(real, 0.05); tick(dt); quality(real);
}
function tick(dt) {
  time += dt; cam.ap = 0; cam.wide = 1; st += dt; U.uTime.value = time; if (subT > 0 && (subT -= dt) <= 0) say('');
  live[0] = live[1] = null; const party = audio.musicBeat();
  if (S === 'title') { const s = title.pose; bodies[0].place(s, dt); live[0] = s; const tall = camera.aspect < 1, k = Math.sin(time * 0.11); cam.fresh = false; // looking into the sunset: words, cabin, sun, car
    if (tall) shot(V(-18.9 + k * 0.25, 1.0, 33.4), V(-17.0 + k * 0.2, 1.95, 21), 46); else shot(V(-20 + k * 0.4, 0.82, 30.6), V(-19.45 + k * 0.25, 1.62, 20.6), 33); }
  else if (S === 'drive' || S === 'meet') {
    const w = D.who, n = 2; for (let i = 0; i < n; i++) { D.step(dt / n, input()); stamps[w].to(D.x, D.z, D.h); } bodies[w].brake = D.brake; bodies[w].place(D, dt, D.load); live[w] = D; spray.from(D, dt, D.load * 0.8 + 0.2); chase(D, dt); const sp = D.speed; audio.setEngine({ on: true, rpm: D.rpm, load: D.load }); audio.setSlide(cl(Math.abs(Math.sin(D.slip)) * sp / 11 + D.brake * sp / 30, 0, 1)); const cd = Math.hypot(D.x + 25, D.z + 78);
    if (S === 'drive') { audio.setParty(cl(1 - (cd - 30) / 75, 0.02, 0.6), 0.75); if (D.t > 0.1 || keys.size || ptr.on) dusk = cl(D.t / MAX_S, 0, 1); if (D.t < 0.4 && !keys.size && !ptr.on && sp < 0.1 && D.parkT < 0) { D.t = 0; D.rec.length = 1; D.acc = 0; }
      if (guide) { if (guide.home) { D.park(REST); hush(); } else if (D.t > 2.6 && !D.s0) { D.s0 = 1; say('[Follow the line, or draw anything you like.]', 4.5); } }
      if (D.t > 7 && (!guide || guide.off > 9) && $('park').hidden && D.parkT < 0) { $('park').hidden = false; say('[The tracks are the drawing. You have until the light goes.]', 6); } if (D.t > 26 && !D.s1) { D.s1 = 1; say(touch ? '[Look from above to see what you drew.]' : '[Press C to see what you drew.]', 5); } if (D.t > 56 && !D.s2) { D.s2 = 1; say('[The light is going.]', 5); } if (D.t > MAX_S - 3) D.park(); if (D.parkT >= 0) $('hud').hidden = true; if (D.parked) sign(); }
    else { const g = meet.g, M0 = guide && guide.off < 9; meet.t += dt; dusk = Math.min(0.52, dusk + dt / 220); live[0] = g; bodies[0].place(g, dt); meet.flash -= dt; if (meet.flash < 0) meet.flash = 5.5; bodies[0].flash = meet.flash > 4.6 && (meet.flash * 5 | 0) % 2 ? 1 : 0; const dg = Math.hypot(D.x - g.x, D.z - g.z); audio.setParty(cl(0.55 - dg / 90, 0.05, 0.6), 0.8); hint(dt, sp, M0); if ((M0 ? guide.left < 11 : dg < 13 && D.t > 1.5) || D.t > MAX_S - 6) { bodies[0].flash = 0; meet.rec = D.rec.slice(); meet.rec.push([D.x, D.z, D.h]); approach(D); } }
  }
  else if (S === 'film') { if (filmStep(dt, 0)) { drawAll(film.P, 0, film.drawn, film.D); if (film.preview) { G.preview = true; toMeet(); } else toMeet(); } }
  else if (S === 'meetfilm') { live[0] = meet.g; bodies[0].place(meet.g, dt); dusk = Math.min(0.52, dusk + dt / 90); if (filmStep(dt, 1)) { drawAll(film.P, 1, film.drawn, film.D); const P = film.P, e = poseAt(P, film.D - 0.01, {}); meet.rec = P; film = null; approach(e); } }
  else if (S === 'approach') {
    const M = meet, left = M.L - M.s, v = Math.min(M.v, 0.20 + left * 0.82, 9); M.v += (9 - M.v) * ease(1, dt); M.s = Math.min(M.L, M.s + v * dt); const u = M.s / M.L, p = M.c.getPointAt(u), q = M.c.getTangentAt(Math.min(0.9999, u)), h = Math.atan2(q.x, q.z), hh = left < 2.2 ? Math.atan2(-M.f.x, -M.f.z) : h; if (M.heart) M.h = M.h0 + wrap(Math.atan2(-M.f.x, -M.f.z) - M.h0) * sm((u - 0.26) / 0.62); else M.h += wrap(hh - M.h) * ease(left < 4 ? 7 : 4.5, dt); // on the heart it slides in on one clean arc
    const c = { x: p.x, z: p.z, h: M.h, vx: q.x * v, vz: q.z * v }; bodies[1].brake = left < 5 ? 0.6 : 0; bodies[1].place(c, dt, 0.4); stamps[1].to(c.x, c.z, c.h); live[1] = c; live[0] = M.g; bodies[0].place(M.g, dt); spray.from(c, dt, 0.4); bodies[1].lights = sm((left - 0.10) / 2.6) * 0.9; bodies[0].lights = sm((left - 0.35) / 2.2) * 0.8; beam = Math.min(beam, sm((left - 1) / 5)); dusk += (0.5 - dusk) * ease(0.9, dt); // the headlights close like eyes
    audio.setEngine({ on: true, rpm: cl(0.06 + v / 22, 0, 1), load: 0.2 }); audio.setSlide(cl(v / 40, 0, 1)); kissCam(dt, left); if (left < 0.012 || u >= 0.9999) { M.car = c; touching(); }
  }
  else if (S === 'touch' || S === 'kiss' || S === 'finale') {
    const M = meet, c = M.car, lit = S !== 'touch'; c.vx = c.vz = 0; const d = S === 'touch' ? Math.exp(-st * 4.2) * Math.sin(st * 13) * 0.013 : 0; bodies.forEach(b => { b.dip = d; b.brake = 0; b.lights += ((lit ? 0.46 : 0) - b.lights) * ease(lit ? 1.3 : 9, dt); }); bodies[0].place(M.g, dt); bodies[1].place(c, dt); live[0] = M.g; live[1] = c; beam = 0; audio.setSlide(0);
    if (lit) { GLOW.uGlow.value += dt * 42; dusk += (0.93 - dusk) * ease(1, dt); dim += (1 - dim) * ease(1.5, dt); kissL.position.set(M.k.x, 1.35, M.k.z).addScaledVector(M.view, 0.9); kissL.intensity += (6 - kissL.intensity) * ease(1.1, dt); }
    else { dusk += (0.95 - dusk) * ease(5.5, dt); dim += (0.30 - dim) * ease(6, dt); if (st > HOLD) kiss(); }
    if (S !== 'finale') { kissCam(dt, 0); if (S === 'kiss' && st > BAR * 2) finale(); }
  }
  if (S === 'sign' || S === 'finale') { if (S === 'sign') { const g = { x: D.x, z: D.z, h: D.h, vx: 0, vz: 0 }; bodies[0].place(g, dt); live[0] = g; } const [p, t, f] = aerialCam(); shot(p, t, f, dt, lerp(0.25, 1.9, sm(st / 2.4))); }
  LU.uGuide.value += ((guide && (S === 'drive' || S === 'meet') && (!D || D.parkT < 0) ? 1 : 0) - LU.uGuide.value) * ease(2.2, dt); sweep(dt); tracks.flush(); spray.update(dt); light(dusk, S !== 'drive' && Math.abs(dusk - envT) > 0.2); LU.uCover.value += (cover - LU.uCover.value) * (S === 'title' ? 1 : ease(1, dt)); post.grade.uFlash.value *= Math.exp(-dt * 9);
  cabin.update(time, { beat: party, party: S === 'kiss' || S === 'finale' ? 1 : S === 'film' ? 0.8 : 0.45, dusk }); LU.uParty.value = S === 'kiss' || S === 'finale' ? 1 : 0.3;
  for (let i = 0; i < 2; i++) { const L = live[i], on = !!L && cars[i].group.visible, I = bodies[i].lights * lerp(0.35, 1, sm(dusk * 1.6)); LU.uCarS.value[i].set(on ? 1 : 0, bodies[i].brake * 0.8, bodies[i].flash, 0); spray.u.uLampI.value.setComponent(i, on ? I * (1 + bodies[i].flash) : 0); if (!on) { spray.u.uTail.value[i].w = 0; continue; } LU.uCar.value[i].set(L.x, L.z, L.h, I * lerp(0.22, 1, beam)); const s = Math.sin(L.h), c = Math.cos(L.h); spray.u.uLamp.value[i].set(L.x + s * 2, L.z + c * 2, s, c); spray.u.uTail.value[i].set(L.x - s * 2.4, 0.8, L.z - c * 2.4, 0.4 + bodies[i].brake); }
  applyCam(time); sprig(); for (let i = 0; i < 2; i++) if (cars[i].group.visible) lamps[i].update(camera, bodies[i].lights * lerp(0.55, 1, dusk), bodies[i].flash, bodies[i].brake, beam);
  sky.position.copy(camera.position); snow.userData.u.uCam.value.copy(camera.position); snow.userData.u.uAmt.value = S === 'sign' || S === 'finale' ? 0.5 : 1; GLOW.uPx.value = post.comp.renderTarget1.height / (2 * Math.tan(camera.fov * Math.PI / 360)); post.grade.uTime.value = time; renderer.info.reset(); mirror.draw(scene, camera, cam.t); LU.uMirOn.value = mirror.on; post.comp.render(dt);
}
// Three set-ups. Over the shoulder of the one who waited; then down on the ice with the sun between them; then back, as the forest lights up.
function kissCam(dt, left) {
  const M = meet, tall = camera.aspect < 1, c = M.k, n = S === 'approach' && left > 3.4 && M.shot < 1 ? 0 : S === 'kiss' ? 2 : 1, cut = n !== M.shot; if (cut) { M.shot = n; M.near = 0; cam.fresh = false; } M.near += dt; const k = M.near;
  if (n === 0 && !M.heart) { shot(V(c.x, 0.9, c.z).addScaledVector(M.view, tall ? 19 : 13.5).addScaledVector(M.f, 2.5 - k * 0.25), V(c.x, 1.1, c.z).addScaledVector(M.f, 0.8), tall ? 36 : 34, dt, cut ? undefined : 6); cam.ap = 0.4; cam.fp = V(c.x, 0.6, c.z); }
  else if (n === 0) { const r = live[1] || M.g; shot(V(c.x, 0.62, c.z).addScaledVector(M.f, 0.7 + k * 0.05).addScaledVector(M.view, tall ? 4.4 : 3.5), V(r.x, 0.72, r.z).lerp(V(c.x, 0.7, c.z), 0.30), tall ? 38 : 34, dt, cut ? undefined : 7); cam.ap = 0.6; cam.fp = V(r.x, 0.6, r.z); }
  else if (n === 1) { shot(V(c.x, 0.15, c.z).addScaledVector(M.view, 5.6 - Math.min(k, 8) * 0.10), V(c.x, 0.60, c.z), tall ? 27 : 25); cam.ap = 0.75; cam.fp = V(c.x, 0.4, c.z); }
  else { const e = sm(k / 5); shot(V(c.x, 0.55 + e * 0.75, c.z).addScaledVector(M.view, (tall ? 13 : 9.6) + e * 1.8).addScaledVector(M.f, lerp(0.9, -0.5, e)), V(c.x, 1.30, c.z), tall ? 34 : 33, dt, cut ? undefined : 5); cam.ap = 0.30; cam.wide = 1.9; cam.fp = V(c.x, 0.6, c.z); }
}
// The mistletoe is where it should be: just over your own head, close to the lens and out of focus.
function sprig() { const g = robin.group, on = S === 'kiss', [bird, hang] = g.children; g.visible = on; if (!on) return; robin.update(time * 0.6, { flap: 0 }); bird.visible = hang.children[0].visible = false; hang.position.set(0, 0, 0); hang.children[1].position.set(0, 0, 0); robin.uniforms.uGlow.value = 0.12;
  const z = 0.95, th = Math.tan(camera.fov * Math.PI / 360) * z, bar = full ? 1 : camera.aspect < 1 ? 0.82 : Math.min(1, camera.aspect / 2.2), out = sm((st - BAR * 2 + 0.7) / 0.7); g.position.set(-th * 0.16, th * bar + 0.172 + 0.12 * Math.exp(-st * 2.4) + out * 0.3, -z).applyMatrix4(camera.matrixWorld); g.quaternion.copy(camera.quaternion); }
// Sharpness follows the machine: start from a pixel budget, step down if frames are late, and try once more when there is room.
const budget = () => Math.min(devicePixelRatio || 1, low ? 2.25 : 2, Math.sqrt((low ? 1.5e6 : 3.0e6) / (innerWidth * innerHeight)));
let mean = 1 / 60, held = 0, tried = null, enough = 0, ups = 2;
function quality(real) { // a step down that buys no speed is undone: some phones cap themselves at 30
  if (time < 2 || real >= 0.1) return; mean += (real - mean) * 0.05; held += real; if (held < 1.5) return;
  if (tried) { if (mean > tried.mean * 0.93) { pr = tried.pr; enough = time + 12; size(); } tried = null; held = 0; return; }
  if (mean > 0.0195 && pr > 0.75 && time > enough) { tried = { pr, mean }; pr = Math.max(0.75, pr * 0.84); held = 0; size(); }
  else if (mean < 0.0178 && held > 6 && ups && pr < budget() * 0.95) { ups--; pr = Math.min(budget(), pr * 1.18); held = 0; size(); }
}
function size() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(1); renderer.setSize(w * pr, h * pr, false); camera.aspect = w / h; camera.updateProjectionMatrix(); post.size(w, h, pr); mirror.size(w * pr, h * pr); }
pr = low ? Math.min(budget(), 1.6) : budget(); size(); addEventListener('resize', () => { pr = Math.min(pr, budget()); size(); });

// ---------- buttons
const names = () => { G.to = $('to').value.trim(); G.from = $('from').value.trim(); G.note = $('note').value.trim(); };
const urlFor = b => location.origin + location.pathname + makeHash({ to: G.to, from: G.from, note: G.note, a: G.a, b, day: G.day });
async function copy(btn, url) { let ok = false; try { await navigator.clipboard.writeText(url); ok = true; } catch { const t = $('url'); t.hidden = false; t.value = url; t.focus(); t.select(); try { ok = document.execCommand('copy'); } catch {} if (ok) t.hidden = true; } const s = btn.dataset.s ||= btn.textContent; btn.textContent = ok ? 'Copied' : 'Copy the link above'; setTimeout(() => btn.textContent = s, 2200); }
const sheet = touch && !!navigator.share; if (sheet) $('copy').textContent = 'Send it';
async function send(btn, url, text) { if (sheet) try { await navigator.share({ text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } copy(btn, url); }
$('start').onclick = begin; $('park').onclick = () => D?.park(); $('above').onclick = toggleAbove; $('mute').onclick = mute;
$('copy').onclick = e => { names(); G.day = dayNow(); send(e.target, urlFor(), G.a && isHalf(G.a) ? 'I drew half a heart. The other half is yours' : 'I drew this for you'); }; $('reply').onclick = e => send(e.target, urlFor(meet.rec), 'I drew the other half'); $('preview').onclick = () => { names(); playFilm(true); }; $('back').onclick = () => { GLOW.uGlow.value = -20; cars[1].group.visible = false; robin.group.visible = false; kissL.intensity = 0; tracks.clear(); stamps[0].lift(); drawAll(G.a, 0); const g = end(G.a); D = { x: g.x, z: g.z, h: g.h }; go('sign'); aerial([G.a]); $('end').hidden = true; setTimeout(() => { $('e1').hidden = true; $('e2').textContent = THEN; $('names').hidden = false; endButtons(['copy', 'preview', 'save', 'again']); show('end'); }, 500); };
$('again').onclick = () => { if (G.recv) { location.hash = ''; } Object.assign(G, { recv: false, reply: false, a: null, b: null }); cover = 0; drive(); }; $('own').onclick = $('again').onclick; $('replay').onclick = () => playFilm();
async function savePicture(b) { // the browsers inside X, Instagram and TikTok block downloads: use the share sheet, or show the picture to press and hold
  if (touch) { const f = new File([b], 'last-light.jpg', { type: b.type }); if (navigator.canShare?.({ files: [f] })) try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    $('shot').src = URL.createObjectURL(b); $('pic').hidden = false; return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'last-light.jpg'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
$('shut').onclick = () => { $('pic').hidden = true; URL.revokeObjectURL($('shot').src); };
$('save').onclick = async e => { if (!$('names').hidden) names(); const W = 2000, H = 1250, keep = [camera.aspect]; $('save').disabled = true; renderer.setSize(W, H, false); camera.aspect = W / H; post.size(W, H, 1); mirror.size(W * 1, H * 1); aerial.up = 0; const [p, t, f] = aerialCam(); cam.fresh = false; shot(p, t, f); post.grade.uFade.value = 0; tick(0); const k = document.createElement('canvas'); k.width = W; k.height = H; const x = k.getContext('2d'); x.drawImage(canvas, 0, 0); const inside = S === 'finale' && carveNames.done, line = inside ? '' : S === 'finale' && G.from && G.to ? `${G.from} and ${G.to}` : G.to ? `For ${G.to}${G.from ? ` from ${G.from}` : ''}` : G.from ? `From ${G.from}` : 'Last light'; x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 14; x.fillStyle = '#fff2d8';
  if (line && layout(line).ok) { const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(svg(line, { size: 46, weight: 1.2 }).replaceAll('currentColor', '#fff2d8').replace('max-width:100%;height:auto', '')); try { await i.decode(); x.drawImage(i, 70, H - 70 - i.height * 0.77); } catch {} } else if (line) { x.font = '500 40px Jost, Futura, sans-serif'; x.fillText(line, 70, H - 70); }
  if (G.note) { x.font = '400 30px Jost, Futura, sans-serif'; x.textAlign = 'right'; x.fillText(G.note, W - 70, H - 70); }
  aerial.up = undefined; size(); k.toBlob(b => { $('save').disabled = false; savePicture(b); }, 'image/jpeg', 0.93); };
document.addEventListener('visibilitychange', () => document.hidden ? audio.suspend() : audio.resume()); addEventListener('hashchange', () => { const l = readHash(location.hash); if (l) location.reload(); });
if (/^(localhost|127\.)/.test(location.hostname)) globalThis.ll = { renderer, scene, camera, post, mirror, tracks, LU, cars, bodies, set pr(v) { pr = v; size(); enough = 1e9; ups = 0; }, G, get S() { return S; }, get D() { return D; }, get meet() { return meet; }, tick, keys, begin, drive, sign, playFilm, toMeet, info: renderer.info, cam, audio, get film() { return film; }, get pr() { return pr; }, setAbove: v => { above = v; }, set full(v) { full = v; }, auto(sec, fn) { for (let t = 0; t < sec; t += 1 / 60) { fn(t); tick(1 / 60); } }, sim(sec, fn) { // drive without drawing frames
  for (let t = 0; t < sec; t += 1 / 60) { D.step(1 / 60, fn(t)); stamps[D.who].to(D.x, D.z, D.h); } tracks.flush(); dusk = cl(D.t / MAX_S, 0, 1); }, set dusk(v) { dusk = v; } };
light(0.42, true); title();
// get every material ready, the hidden ones too, so nothing stutters later; the sunset poster is on screen meanwhile
renderer.compileAsync(scene, camera).catch(() => {}).then(() => { tick(0); last = performance.now(); lightIsUp(); requestAnimationFrame(frame); });
canvas.addEventListener('webglcontextlost', () => { stopped = true; audio.setMuted(true); lightWentOut(); }); // never reload by itself: it would run out again, and lose the drawing
