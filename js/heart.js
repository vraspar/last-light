// One heart, two drivers. The sender draws the left half and stops at the tip; the other half is left to them.
import { SUN_AZ } from './place.js';
const K = 1.8, Z = -4.5, STEP = 0.5, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), cl = (v, a, b) => Math.max(a, Math.min(b, v));
const at = (t, side) => { const s = Math.sin(t); return [side * 16 * s * s * s * K, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * K + Z]; };
export const TIP = at(Math.PI, 1), CLEFT = at(0, 1);
const E = [-Math.sin(SUN_AZ + Math.PI / 2), -Math.cos(SUN_AZ + Math.PI / 2)]; // east, square to the sunset: both cars stop side-on to it
export const REST = { x: TIP[0] - E[0] * 2.275, z: TIP[1] - E[1] * 2.275, h: Math.atan2(E[0], E[1]) }; // where the first car waits, nose on the tip

function half(side) { // from the dip at the top, round the lobe, down to the tip, in even steps
  const raw = []; for (let i = 0; i <= 900; i++) raw.push(at(i / 900 * Math.PI, side)); const out = [raw[0]]; let need = STEP;
  for (let i = 1; i < raw.length; i++) { let [ax, az] = raw[i - 1]; const [bx, bz] = raw[i]; let d = Math.hypot(bx - ax, bz - az); while (d >= need) { const k = need / d; ax += (bx - ax) * k; az += (bz - az) * k; out.push([ax, az]); d -= need; need = STEP; } need -= d; }
  return out;
}
export class Guide {
  constructor(side) { this.side = side; this.P = half(side); this.i = 0; this.hit = new Uint8Array(this.P.length); this.off = 0; }
  get left() { return (this.P.length - 1 - this.i) * STEP; }
  get drawn() { let n = 0; for (const h of this.hit) n += h; return n / this.hit.length; }
  // How a good driver would steer to stay on the line, and how much say they should get.
  steer(D) {
    const P = this.P; let b = 1e9, j = this.i; for (let i = Math.max(0, this.i - 6); i < Math.min(P.length, this.i + 24); i++) { const d = Math.hypot(P[i][0] - D.x, P[i][1] - D.z); if (d < b) { b = d; j = i; } }
    if (b < 7) this.i = Math.max(this.i, j); this.off = b; if (b < 3.2) for (let i = Math.max(0, j - 3); i <= j; i++) this.hit[i] = 1;
    const q = P[Math.min(P.length - 1, this.i + Math.round((4.5 + D.speed * 0.42) / STEP))], sp = D.speed, dx = Math.sin(D.h) * 5 + D.vx * 0.9, dz = Math.cos(D.h) * 5 + D.vz * 0.9;
    return { steer: cl(-wrap(Math.atan2(q[0] - D.x, q[1] - D.z) - Math.atan2(dx, dz)) * 2.1 + D.yaw * 0.10, -1, 1), say: cl((9 - b) / 6, 0, 1) };
  }
  // Hands off, it follows the line. The more you steer, the more it is yours; steer away and it lets go.
  help(D, inp) {
    const g = this.steer(D), w = g.say * (1 - 0.62 * Math.min(1, Math.abs(inp.steer))), slow = this.left < 17 ? 0.25 + this.left / 24 : 0.84;
    return { ...inp, steer: inp.steer + (g.steer - inp.steer) * w, throttle: inp.throttle * (g.say > 0.3 ? slow : 1) };
  }
  get home() { return this.left < 5 && this.off < 5 && this.drawn > 0.66; } // close enough to the tip to stop there
  // A faint broken line in the snow map, in the channel tyres never use.
  stamp(tracks) { const P = this.P, w = 0.24; for (let i = 5; i + 2 < P.length - 3; i += 4) { const a = P[i], b = P[i + 2], d = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / d * w, nz = (b[0] - a[0]) / d * w; tracks.quad({ lx: a[0] - nx, lz: a[1] - nz, rx: a[0] + nx, rz: a[1] + nz }, { lx: b[0] - nx, lz: b[1] - nz, rx: b[0] + nx, rz: b[1] + nz }, 2, 2); } tracks.flush(); }
}
// The last metres of the right half: from where the car is, along the heart's own curve, easing over to the place it stops.
export function tail(o, stop) {
  const P = half(1); let j = 0, b = 1e9; P.forEach((q, i) => { const d = Math.hypot(q[0] - o.x, q[1] - o.z); if (d < b) { b = d; j = i; } }); const n = P.length - 1 - j; if (b > 4 || n < 10 || n > 40) return null;
  const v = Math.hypot(o.vx, o.vz) || 1, L = n * STEP, a = P[j], c = P[j + 1], e = P[n + j], out = [];
  for (let i = 0; i <= n; i++) { const s = i / n, r = 1 - s, w = s * s * (3 - 2 * s), k = s * r * r * L, at = m => P[j + i][m] + ((m ? o.z : o.x) - a[m]) * (1 - w) + ((m ? o.vz : o.vx) / v - (c[m] - a[m]) / STEP) * k + (stop[m] - e[m]) * w; out.push([at(0), at(1)]); } return out;
}
// Did somebody draw the left half?
export function isHalf(P) {
  const e = P[P.length - 1]; if (!e || Math.hypot(e[0] - REST.x, e[1] - REST.z) > 7) return false; const H = half(-1); let n = 0, m = 0;
  for (let i = 0; i < H.length; i += 4) { m++; if (P.some(p => Math.hypot(p[0] - H[i][0], p[1] - H[i][1]) < 3.6)) n++; } return n / m > 0.72;
}
// Is the heart really there, with room inside for names? Each driver drew most of their half, and nobody drove where the names go.
// The last metres to the tip drive themselves, so they do not count.
export function whole(A, B) {
  return [[A, -1], [B, 1]].every(([P, side]) => {
    const H = half(side), L = H.slice(0, -26).filter((_, i) => i % 4 === 0), near = (p, d) => H.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < d);
    return L.filter(q => P.some(p => Math.hypot(p[0] - q[0], p[1] - q[1]) < 3.6)).length / L.length > 0.72 && P.filter(p => Math.abs(p[0]) < 19 && p[1] > -11 && p[1] < 10 && !near(p, 5)).length < 3;
  });
}
