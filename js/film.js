// Cuts a drive into a drift edit: the wildest slides, one bar of music each, from the angles you'd want.
import * as THREE from 'three';
import { HZ, poseAt } from './link.js';
import { SONG } from './song.js';
export const BAR = 240 / SONG.bpm, RATE = 0.92; // seconds of one bar; a hair of slow motion
const lerp = THREE.MathUtils.lerp, v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), sm = x => x * x * (3 - 2 * x);

const near = P => P.y < 0.35 ? (P.y = 0.35, P) : P;
const ANGLES = {
  // each returns [position, target, field of view]; k is 0..1 through the shot; o is the car now; m is the car mid-shot
  gate: (k, o, m, s) => { const d = v3(m.vx, 0, m.vz).normalize(), n = v3(-d.z, 0, d.x).multiplyScalar(s.side); return [near(v3(m.x, 0.42, m.z).addScaledVector(n, 5.2).addScaledVector(d, 2.6)), v3(o.x, 0.75, o.z), 34]; },
  chase: (k, o) => { const d = v3(o.vx, 0, o.vz).normalize(), n = v3(-d.z, 0, d.x); return [v3(o.x, 1.25 + k * 0.45, o.z).addScaledVector(d, -6.4).addScaledVector(n, lerp(-3.4, -1.2, k)), v3(o.x, 0.75, o.z).addScaledVector(d, 3), 46]; },
  lens: (k, o, m) => { // from far down the lake through a long lens, with the sunset stacked up behind the car
    const d = v3(0.02, 0, 1).normalize(), b = o.x * d.x + o.z * d.z, t = -b + Math.sqrt(Math.max(0, b * b - (o.x * o.x + o.z * o.z) + 62 * 62)), away = Math.max(t, 24), p = v3(o.x + d.x * away, 1.5, o.z + d.z * away);
    return [p, v3(o.x, 1.75, o.z), 2 * Math.atan((3.7 - k * 0.6) / away) * 57.3]; },
  lead: (k, o) => { const d = v3(o.vx, 0, o.vz).normalize(), n = v3(-d.z, 0, d.x); return [near(v3(o.x, 0.62, o.z).addScaledVector(d, 6.4 - k * 1.2).addScaledVector(n, lerp(2.0, 0.6, k))), v3(o.x, 0.62, o.z), 40]; },
  drone: (k, o, m) => [v3(lerp(o.x, m.x, 0.45), 21 + k * 5, lerp(o.z, m.z, 0.45) + 7), v3(lerp(o.x, m.x, 0.35), 0, lerp(o.z, m.z, 0.35)), 44],
  wheel: (k, o, m, s) => { const f = v3(Math.sin(o.h), 0, Math.cos(o.h)), r = v3(f.z, 0, -f.x).multiplyScalar(s.side); return [v3(o.x, 0.55, o.z).addScaledVector(r, 3.1).addScaledVector(f, -2.9 + k * 0.7), v3(o.x, 0.6, o.z).addScaledVector(f, 0.5), 50]; },
  orbit: (k, o, m, s) => { const a = s.a0 + k * 0.95 * s.side; return [v3(o.x + Math.sin(a) * 8.2, 1.15 + k * 0.5, o.z + Math.cos(a) * 8.2), v3(o.x, 0.7, o.z), 36]; },
};
const ORDER = ['gate', 'chase', 'lead', 'drone', 'wheel', 'lens', 'gate', 'orbit'], SHORT = ['chase', 'lens', 'drone'];
export const OPEN = { gate: 0.5, chase: 0.22, lens: 0.85, lead: 0.5, drone: 0, wheel: 0.7, orbit: 0.6 }; // how wide the lens is open: the blur of the far distance

export function planFilm(P, max = 8) {
  const D = (P.length - 1) / HZ, W = BAR * RATE, o = {}, wins = []; if (D < W * 1.3) return [{ t0: Math.max(0, D - W), type: 'orbit' }];
  for (let t = 0; t + W <= D - W * 0.7; t += 0.25) { let s = 0; for (let q = 0; q < W; q += 0.2) { poseAt(P, t + q, o); const sp = Math.hypot(o.vx, o.vz), vl = Math.abs(-o.vx * Math.cos(o.h) + o.vz * Math.sin(o.h)); s += vl + sp * 0.12; } wins.push([s, t]); }
  wins.sort((a, b) => b[0] - a[0]); const pick = []; for (const [, t] of wins) { if (pick.length >= Math.min(max - 1, Math.floor(D / W) - 1)) break; if (pick.every(p => Math.abs(p - t) >= W)) pick.push(t); }
  pick.sort((a, b) => a - b); pick.push(D - W); return pick.map((t0, i) => ({ t0, type: i === pick.length - 1 ? 'orbit' : pick.length < 5 ? SHORT[i % 3] : ORDER[i % 7] }));
}
export function setShot(shot, P, sun) { const W = BAR * RATE; shot.m = poseAt(P, shot.t0 + W * 0.5, {}); const d = v3(shot.m.vx, 0, shot.m.vz), n = v3(-d.z, 0, d.x); shot.side = n.dot(sun) < 0 ? 1 : -1; const e = poseAt(P, 1e9, {}); shot.a0 = Math.atan2(-sun.x, -sun.z) - 0.6 * shot.side; return shot; } // shoot into the light
export function aim(shot, k, o, tall) {
  const [p, q, f] = ANGLES[shot.type](sm(k), o, shot.m, shot); if (!tall || shot.type === 'lens') return [p, q, f];
  const back = shot.type === 'drone' ? 1.25 : 1.6; p.sub(q).multiplyScalar(back).add(q); return [near(p), q.setY(q.y + (shot.type === 'drone' ? 0 : 0.35)), f]; // a tall screen needs the camera further back to hold the whole car
}
