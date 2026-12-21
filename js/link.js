// A drive is a list of poses, five a second. The whole drawing travels inside the link: no server, no account.
export const HZ = 5, MAX_S = 72;
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', I = Object.fromEntries([...A].map((c, i) => [c, i]));
const PU = 0.12, HU = 0.05, OFF = 2048, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), cl = (v, a, b) => Math.max(a, Math.min(b, v));
const w12 = v => A[(v >> 6) & 63] + A[v & 63], r12 = (s, i) => (I[s[i]] << 6) | I[s[i + 1]];

export function encodeDrive(poses) { // [[x,z,h],...]
  if (!poses.length) return ''; let [x, z, h] = poses[0], qx = Math.round(x / PU), qz = Math.round(z / PU), qh = Math.round(wrap(h) / HU);
  let s = w12(qx + OFF) + w12(qz + OFF) + w12(qh + OFF);
  for (let i = 1; i < poses.length; i++) { // differences are taken against what was written, so rounding never adds up
    const dx = cl(Math.round(poses[i][0] / PU) - qx, -32, 31), dz = cl(Math.round(poses[i][1] / PU) - qz, -32, 31), dh = cl(Math.round(wrap(poses[i][2] - qh * HU) / HU), -32, 31);
    qx += dx; qz += dz; qh += dh; s += A[dx + 32] + A[dz + 32] + A[dh + 32];
  } return s;
}
export function decodeDrive(s) {
  if (!s || s.length < 6 || s.length > 6 + 3 * (MAX_S + 6) * HZ || !/^[\w-]+$/.test(s) || (s.length - 6) % 3) return null;
  let x = r12(s, 0) - OFF, z = r12(s, 2) - OFF, h = r12(s, 4) - OFF; const o = [[x * PU, z * PU, h * HU]];
  for (let i = 6; i < s.length; i += 3) { x += I[s[i]] - 32; z += I[s[i + 1]] - 32; h += I[s[i + 2]] - 32; o.push([x * PU, z * PU, h * HU]); }
  return o.every(p => Math.hypot(p[0], p[1]) < 72) ? o : null;
}
const clean = (s, n = 24) => [...String(s || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim()].slice(0, n).join('');
// Chat apps cut a link at odd punctuation, so names keep only letters, digits, - and _, the parts are joined by dots, and the last part is always a plain date.
const enc = (s, n) => encodeURIComponent(clean(s, n)).replace(/[.!~*'()]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
export const dayNow = () => { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
export const NOTE = 80; // one line in your own words, if you want one
export function makeHash({ to, from, note, a, b, day }) { return '#' + ['1', encodeDrive(a), b ? encodeDrive(b) : '', enc(to), enc(from), ...(clean(note, NOTE) ? [enc(note, NOTE)] : []), (day ?? dayNow()).toString(36)].join('.'); }
export function readHash(h) {
  try { const p = h.replace(/^#/, '').split('.'); if (p[0] !== '1') return null; const a = decodeDrive(p[1]); if (!a || a.length < 8) return null;
    const day = parseInt(p[p.length > 6 ? 6 : 5], 36); return { a, to: clean(decodeURIComponent(p[3] || '')), from: clean(decodeURIComponent(p[4] || '')), note: p.length > 6 ? clean(decodeURIComponent(p[5]), NOTE) : '', day: Number.isFinite(day) ? cl(day, 20000, 40000) : dayNow(), b: decodeDrive(p[2]) };
  } catch { return null; }
}
// The snow comes back on the first 26 December after the drive.
export function snowedOver(day, now = dayNow()) { const d = new Date(day * 864e5), y = d.getUTCFullYear(); let c = Date.UTC(y, 11, 26) / 864e5; if (day >= c) c = Date.UTC(y + 1, 11, 26) / 864e5; return now >= c; }

export function poseAt(P, t, out = {}) { // t in seconds; smooth curve through the stored poses
  const f = cl(t * HZ, 0, P.length - 1), i = Math.min(P.length - 2, Math.floor(f)), k = f - i, g = j => P[cl(j, 0, P.length - 1)], a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
  const cr = n => 0.5 * (2 * b[n] + (c[n] - a[n]) * k + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * k * k + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * k * k * k);
  const dv = n => HZ * 0.5 * ((c[n] - a[n]) + 2 * (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * k + 3 * (3 * b[n] - a[n] - 3 * c[n] + d[n]) * k * k);
  out.x = cr(0); out.z = cr(1); out.h = cr(2); out.vx = dv(0); out.vz = dv(1); out.vh = dv(2); return out;
}
