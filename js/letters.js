// The lettering is driven, not typed. Every letter is a line a car can take (straights, constant bends, hairpins,
// slip roads) and it is drawn as the pair of tracks that line leaves. Where two lines meet, the tracks open into each other.
// Units: capital height = 1, baseline y = 0, y up. Lower-case height .72, ascenders 1, descenders -.28.

const X = 0.72, BAND = 0.15, STEP = 0.01; // BAND: outside edge to outside edge, the width the skeletons are drawn for

// ---------- skeletons
// "x,y" a point, "x,y/r" a bend of radius r, "x,y/a/b" a bend that starts a before the corner and ends b after it,
// "x,y^r" a hairpin of radius r whose tip touches height y,
// "@x0,y0,x1,y1,from,to" part of an oval in quarter turns (0 right, 1 top, 2 left, 3 bottom), "z" closes, "o" at the front: a dot, drawn as a ring.
const RAW = {
  A: ['0,-.06 .41,.935^.1 .82,-.06', '.13,.30 .69,.30'],
  B: ['0,.505 .3,.505 @-.02,.075,.62,.505,1,-1 0,.075/.12 0,.925/.12 @.0,.505,.56,.925,1,-1'],
  C: ['@0,.065,.80,.935,.38,3.62'],
  D: ['0,.075/.12 0,.925/.12 @-.10,.075,.74,.925,1,-1 z'],
  E: ['.52,.925 0,.925/.22 0,.075/.22 .54,.075', '0,.5 .46,.5'],
  F: ['.52,.925 0,.925/.24 0,0', '0,.48 .42,.48'],
  G: ['@0,.065,.80,.935,.38,3 @0,.065,.80,.735,3,4 .80,.47/.07 .44,.47'],
  H: ['0,1 0,0', '.66,1 .66,0', '0,.5 .66,.5'],
  I: ['0,1 0,0'],
  J: ['.44,1 .44,.32 @-.06,.065,.44,.575,0,-1.72'],
  K: ['0,1 0,0', '.66,1.06 0,.34', '.21,.57 .68,-.06'],
  L: ['0,1 0,.075/.26 .50,.075'],
  M: ['0,0 0,.935^.08 .45,.17^.08 .90,.935^.08 .90,0'],
  N: ['0,0 0,.935^.08 .68,.065^.08 .68,1'],
  O: ['@0,.065,.86,.935,0,4 z'],
  P: ['0,0 0,.925/.16 @.04,.425,.60,.925,1,-1 0,.425'],
  Q: ['@0,.065,.86,.935,0,4 z', '.74,.19 .97,-.06'],
  R: ['0,0 0,.925/.16 @.04,.425,.60,.925,1,-1 0,.425', '.28,.425 .62,-.06'],
  S: ['@.02,.50,.58,.935,.42,3 @0,.065,.60,.50,1,-1.62'],
  T: ['0,.925 .70,.925', '.35,.925 .35,0'],
  U: ['0,1 0,.40 @0,.065,.68,.735,2,4 .68,1'],
  V: ['0,1.06 .39,.065^.09 .78,1.06'],
  W: ['0,1.06 .30,.065^.08 .59,.91^.08 .88,.065^.08 1.18,1.06'],
  X: ['0,-.06 .72,1.06', '0,1.06 .72,-.06'],
  Y: ['0,1.06 .37,.46/.3 .37,0', '.74,1.06 .37,.46/.3 .37,0'],
  Z: ['.02,.925 .62,.925/.055 0,.075/.055 .64,.075'],
  a: ['.61,0 .61,.395 @0,.135,.61,.655,0,1 @0,.065,.61,.655,1,3 @0,.065,.61,.725,3,4'],
  b: ['0,1 0,.325 @0,.065,.61,.585,2,3 @0,.065,.61,.655,3,5 @0,-.005,.61,.655,5,6'],
  c: ['@0,.065,.60,.655,.40,3.60'],
  d: ['.61,1 .61,.325 @0,.065,.61,.585,0,-1 @0,.065,.61,.655,-1,-3 @0,-.005,.61,.655,-3,-4'],
  e: ['0,.34 .61,.34/.085 @0,.195,.61,.655,0,1 @0,.065,.61,.655,1,3.55'],
  f: ['.38,.925 0,.925/.24 0,0', '-.18,.645 .30,.645'],
  g: ['.10,-.205 .61,-.205/.24 .61,.395 @0,.135,.61,.655,0,1 @0,.065,.61,.655,1,3 @0,.065,.61,.725,3,4'],
  h: ['0,1 0,0', '@0,-.025,.58,.655,2,1 @0,.095,.58,.655,1,0 .58,0'],
  i: ['0,.72 0,0', 'o0,.905'],
  j: ['0,.72 0,-.205/.22 -.22,-.205', 'o0,.905'],
  k: ['0,1 0,0', '.50,.78 0,.25', '.17,.43 .54,-.06'],
  l: ['0,1 0,0'],
  m: ['0,0 0,.40 @0,.145,.46,.655,2,0 .46,0', '@.46,.025,.92,.655,2,1 @.46,.145,.92,.655,1,0 .92,0'],
  n: ['0,0 0,.37 @0,.095,.58,.655,2,0 .58,0'],
  o: ['@0,.065,.63,.655,0,4 z'],
  p: ['0,-.28 0,.395 @0,.135,.61,.655,2,1 @0,.065,.61,.655,1,-1 @0,.065,.61,.725,-1,-2'],
  q: ['.61,-.28 .61,.395 @0,.135,.61,.655,0,1 @0,.065,.61,.655,1,3 @0,.065,.61,.725,3,4'],
  r: ['0,0 0,.645/.26 .34,.645'],
  s: ['@.02,.355,.47,.655,.45,3 @0,.065,.49,.355,1,-1.62'],
  t: ['0,.94 0,.075/.22 .28,.075', '-.18,.645 .28,.645'],
  u: ['0,.72 0,.35 @0,.065,.58,.625,2,4 .58,.72'],
  v: ['0,.78 .30,.065^.08 .60,.78'],
  w: ['0,.78 .25,.065^.075 .49,.63^.075 .73,.065^.075 .98,.78'],
  x: ['0,-.06 .56,.78', '0,.78 .56,-.06'],
  y: ['0,.72 0,.35 @0,.065,.58,.635,2,3 @0,.065,.58,.775,3,4', '.58,.72 .58,-.205/.24 .10,-.205'],
  z: ['.02,.645 .50,.645/.05 0,.075/.05 .52,.075'],
  0: ['@0,.065,.66,.935,0,4 z'],
  1: ['0,.72 .28,.935^.06 .28,0'],
  2: ['@0,.385,.60,.935,1.9,0 .60,.48/.3 0,.075/.05 .62,.075'],
  3: ['@.02,.51,.56,.935,1.6,-1 .22,.51', '.22,.51 @0,.065,.60,.51,1,-1.6'],
  4: ['.46,0 .46,.935^.07 0,.25/.05 .66,.25'],
  5: ['.52,.925 .08,.925/.06 .05,.53/.035 @0,.065,.60,.60,1.3,-1.6'],
  6: ['.46,1.0 @0,.065,.62,.62,1.6,5.6'],
  7: ['0,.925 .60,.925/.07 .20,-.06'],
  8: ['@.03,.505,.57,.935,3,7 z', '@0,.065,.60,.505,1,5 z'],
  9: ['.16,0 @0,.38,.62,.935,3.59,7.59'],
  '.': ['o0,.075'], ',': ['.03,.12 -.05,-.12'], '’': ['.05,1 -.03,.76'], "'": ['0,1 0,.76'],
  '-': ['0,.36 .32,.36'], '+': ['0,.40 .56,.40', '.28,.68 .28,.12'], '!': ['0,1 0,.32', 'o0,.075'],
  '?': ['@0,.42,.54,.935,1.9,0 .54,.56/.16 .27,.48/.08 .27,.30', 'o.27,.075'],
  '&': ['.78,-.06 @.13,.55,.49,.935,2.485,-.72 @0,.065,.54,.47,1.37,3.59 .76,.42'],
  'ı': ['0,.72 0,0'],
};
const FLAT = { A: [0, 9], K: [0, 1], Q: [0, 9, 0.7], R: [0, 9], V: [-9, 1], W: [-9, 1], X: [0, 1], Y: [-9, 1], k: [0, X, 0.1], v: [-9, X], w: [-9, X], x: [0, X], 6: [-9, 1], 7: [0, 9], 9: [0, 9] }; // slanted lines stop on the line, not square to themselves: from, to, only right of

// ---------- curves
const lerp = (a, b, t) => a + (b - a) * t, mix = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)], dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const EASE = 1.05; // a touch squarer than a circle, the way a car opens a bend
function cubic(out, a, b, c, d) { for (let i = 1; i <= 32; i++) { const t = i / 32, s = 1 - t, A = s * s * s, B = 3 * s * s * t, C = 3 * s * t * t, D = t * t * t; out.push([A * a[0] + B * b[0] + C * c[0] + D * d[0], A * a[1] + B * b[1] + C * c[1] + D * d[1]]); } }
function oval(x0, y0, x1, y1, from, to) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2, k = 0.5523 * EASE, dir = Math.sign(to - from), out = [];
  const at = q => { const i = Math.floor(q), t = q - i, m = ((i % 4) + 4) % 4, P = [[1, 0], [1, k], [k, 1], [0, 1]].map(([u, v]) => m === 0 ? [u, v] : m === 1 ? [-v, u] : m === 2 ? [-u, -v] : [v, -u]), s = 1 - t, w = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]; return [cx + rx * w.reduce((a, e, j) => a + e * P[j][0], 0), cy + ry * w.reduce((a, e, j) => a + e * P[j][1], 0)]; };
  const n = Math.max(2, Math.ceil(Math.abs(to - from) * 32)); for (let i = 0; i <= n; i++) out.push(at(from + dir * Math.abs(to - from) * i / n)); return out;
}
function parse(src) { // text to a dense line
  if (src[0] === 'o') { const [x, y, r] = src.slice(1).split(',').map(Number); return Object.assign([[x, y]], { dot: r || true }); }
  const tok = src.split(' '), closed = tok[tok.length - 1] === 'z'; if (closed) tok.pop();
  const node = tok.map(s => { if (s[0] === '@') return { arc: oval(...s.slice(1).split(',').map(Number)) }; const [p, a, b] = s.replace('^', '/').split('/'), n = { p: p.split(',').map(Number), a: +a || 0, b: +(b ?? a) || 0, one: b === undefined }; if (s.includes('^')) n.tip = n.p[1]; return n; });
  const head = n => n.arc ? n.arc[0] : n.p, tail = n => n.arc ? n.arc[n.arc.length - 1] : n.p, out = [], N = node.length;
  for (let t = 0; t < 30; t++) node.forEach((n, i) => { // move the corner out until the bend itself touches the line
    if (n.tip === undefined) return; const a = tail(node[i - 1]), b = head(node[i + 1]), P = n.p, u = [a[0] - P[0], a[1] - P[1]], v = [b[0] - P[0], b[1] - P[1]], lu = Math.hypot(...u), lv = Math.hypot(...v), w = [u[0] / lu + v[0] / lv, u[1] / lu + v[1] / lv], lw = Math.hypot(...w);
    const half = Math.acos((u[0] * w[0] + u[1] * w[1]) / lu / lw), cy = P[1] + w[1] / lw * n.a / Math.sin(half); P[1] += n.tip - (cy - Math.sign(w[1]) * n.a); });
  node.forEach((n, i) => {
    if (n.arc) return out.push(...n.arc); if (!n.a || (!closed && (i === 0 || i === N - 1))) return out.push(n.p);
    const q0 = tail(node[(i + N - 1) % N]), q1 = head(node[(i + 1) % N]), P = n.p, d0 = dist(P, q0), d1 = dist(P, q1), u = [(P[0] - q0[0]) / d0, (P[1] - q0[1]) / d0], v = [(q1[0] - P[0]) / d1, (q1[1] - P[1]) / d1];
    const th = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))), g = Math.tan(th / 2); let a = n.a, b = n.b; if (n.one) a = b = n.a * g; a = Math.min(a, d0); b = Math.min(b, d1);
    const k = Math.min(0.95, 4 / 3 * Math.tan(th / 4) / g * (n.one && th < 1.7 ? EASE : 1)), s = [P[0] - u[0] * a, P[1] - u[1] * a], e = [P[0] + v[0] * b, P[1] + v[1] * b];
    if (n.one && th > 1.7) { // a hairpin is a true arc
      const m = [u[0] - v[0], u[1] - v[1]], lm = Math.hypot(...m), R = n.a, c = [P[0] - m[0] / lm * R / Math.cos(th / 2), P[1] - m[1] / lm * R / Math.cos(th / 2)], a0 = Math.atan2(s[1] - c[1], s[0] - c[0]), turn = Math.sign(u[0] * v[1] - u[1] * v[0]);
      for (let i = 0; i <= 40; i++) { const w = a0 + turn * th * i / 40; out.push([c[0] + Math.cos(w) * R, c[1] + Math.sin(w) * R]); } return;
    }
    out.push(s); cubic(out, s, mix(s, P, k), mix(e, P, k), e);
  });
  if (closed) out.push(out[0]);
  return even(out, STEP, closed);
}
function even(p, step, closed) { // the same line with points at equal distances
  const L = [0]; for (let i = 1; i < p.length; i++) L.push(L[i - 1] + dist(p[i], p[i - 1])); const T = L[L.length - 1], n = Math.max(2, Math.round(T / step)), out = []; let j = 1;
  for (let i = 0; i <= n; i++) { const s = T * i / n; while (j < p.length - 1 && L[j] < s) j++; out.push(mix(p[j - 1], p[j], (s - L[j - 1]) / (L[j] - L[j - 1] || 1))); }
  if (closed) { out.pop(); out.closed = true; } return out;
}

// ---------- from one line to its two tracks
function near(p, lines) { let m = 1e9; for (const l of lines) { if (l.dot) continue; const n = l.length; for (let i = l.closed ? 0 : 1; i < n; i++) { const a = l[(i + n - 1) % n], b = l[i], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))), x = p[0] - a[0] - dx * t, y = p[1] - a[1] - dy * t, d = x * x + y * y; if (d < m) m = d; } } return Math.sqrt(m); }
function normals(l) { const n = l.length; return l.map((p, i) => { const a = l.closed ? l[(i + n - 1) % n] : l[Math.max(0, i - 1)], b = l.closed ? l[(i + 1) % n] : l[Math.min(n - 1, i + 1)], d = dist(a, b) || 1; return [-(b[1] - a[1]) / d, (b[0] - a[0]) / d]; }); }
// r: from the centre line to the middle of each track. ext: how much further each open end runs. kerb: how round a junction's corners are
function rails(lines, r, ext = 0, kerb = 0.03) {
  const EPS = 0.0007, pieces = [], ends = [];
  for (const l of lines) {
    if (l.dot) { const c = [], R = l.dot === true ? r : l.dot; for (let i = 0; i < 40; i++) { const a = i / 40 * 2 * Math.PI; c.push([l[0][0] + Math.cos(a) * R, l[0][1] + Math.sin(a) * R]); } c.closed = true; pieces.push({ p: c }); continue; }
    const N = normals(l), n = l.length;
    for (const s of [1, -1]) {
      const q = l.map((p, i) => [p[0] + N[i][0] * r * s, p[1] + N[i][1] * r * s]), ok = q.map(p => near(p, lines) > r - EPS);
      if (!l.closed && ext) for (const [i, j] of [[0, 1], [n - 1, n - 2]]) if (near(l[i], lines.filter(o => o !== l)) > r) { const d = dist(l[i], l[j]); q[i] = [q[i][0] + (l[i][0] - l[j][0]) / d * ext, q[i][1] + (l[i][1] - l[j][1]) / d * ext]; }
      if (ok.every(Boolean)) { if (l.closed) q.closed = true; pieces.push({ p: q }); continue; }
      const cut = (a, b) => { let u = q[a], v = q[b]; for (let i = 0; i < 9; i++) { const m = mix(u, v, 0.5); if (near(m, lines) > r - EPS) u = m; else v = m; } return u; };
      const first = l.closed ? ok.indexOf(false) : 0; let run = null;
      for (let c = 0; c <= n; c++) {
        const i = (first + c) % n, on = c < n && ok[i], prev = (i + n - 1) % n;
        if (on && !run) { run = { p: [] }; if (c > 0) { run.p.push(cut(i, prev)); run.a = true; } }
        if (on) run.p.push(q[i]); else if (run) { if (c < n || l.closed) { run.p.push(cut(prev, i)); run.b = true; } pieces.push(run); run = null; }
      }
    }
  }
  // join the cut ends: the two tracks that meet at a junction become one line round its corner
  const len = p => { let s = 0; for (let i = 1; i < p.length; i++) s += dist(p[i], p[i - 1]); return s; };
  let open = pieces.filter(o => !o.p.closed); const done = pieces.filter(o => o.p.closed).map(o => o.p);
  const flip = o => ({ p: o.p.slice().reverse(), a: o.b, b: o.a });
  for (;;) {
    let best = 0.05, hit = null;
    for (let i = 0; i < open.length; i++) for (let j = i; j < open.length; j++) for (const ei of ['a', 'b']) for (const ej of ['a', 'b']) { if ((i === j && (ei !== 'a' || ej !== 'b')) || !open[i][ei] || !open[j][ej]) continue; const A = open[i].p, B = open[j].p; if (i === j && len(A) < 0.12) continue; const d = dist(ei === 'a' ? A[0] : A[A.length - 1], ej === 'a' ? B[0] : B[B.length - 1]); if (d < best) { best = d; hit = [i, j, ei, ej]; } }
    if (!hit) break; const [i, j, ei, ej] = hit;
    if (i === j) { const c = corner(open[i].p, open[i].p, kerb, true); c.closed = true; done.push(c); open.splice(i, 1); continue; }
    const A = ei === 'b' ? open[i] : flip(open[i]), B = ej === 'a' ? open[j] : flip(open[j]); open = open.filter((_, k) => k !== i && k !== j); open.push({ p: corner(A.p, B.p, kerb), a: A.a, b: B.b });
  }
  for (const o of open) if (len(o.p) > 0.045) done.push(o.p);
  return done;
}
function back(p, d) { // walk d from the end
  let i = p.length - 1; while (i > 0) { const s = dist(p[i], p[i - 1]); if (s >= d) return [p.slice(0, i), mix(p[i], p[i - 1], d / s)]; d -= s; i--; } return [p.slice(0, 1), p[0]];
}
function corner(A, B, r, self) {
  const m = mix(A[A.length - 1], B[0], 0.5), lA = Math.min(r, A.length * STEP * (self ? 0.3 : 0.45)), lB = Math.min(r, B.length * STEP * (self ? 0.3 : 0.45));
  const [a, p] = back(A, lA), [b0, q] = back(B.slice().reverse(), lB), b = b0.reverse(), arc = []; for (let i = 0; i <= 8; i++) { const t = i / 8; arc.push(mix(mix(p, m, t), mix(m, q, t), t)); }
  if (!self) return [...a, ...arc, ...b]; // A and B are the same line: keep only what both cuts keep
  const keep = A.filter(e => a.includes(e) && b.includes(e)); return [...keep, ...arc];
}

// ---------- smooth outlines: the fewest curves that stay on the points
function curves(p, tol) {
  const n = p.length, c = p.closed, T = p.map((_, i) => { const a = p[(i + n - 1) % n], b = p[(i + 1) % n]; let x, y; if (c || (i > 0 && i < n - 1)) { x = b[0] - a[0]; y = b[1] - a[1]; } else { const s = i ? -1 : 1, q = p[i + s], r = p[i + 2 * s] || q; x = s * (4 * q[0] - 3 * p[i][0] - r[0]); y = s * (4 * q[1] - 3 * p[i][1] - r[1]); } const d = Math.hypot(x, y) || 1; return [x / d, y / d]; });
  const at = i => p[i % n], tn = i => T[i % n], end = c ? n : n - 1, out = [];
  const make = (i, j) => { const A = at(i), B = at(j), u = tn(i), v = tn(j), cs = u[0] * v[0] + u[1] * v[1]; if (cs < -0.2) return null; const h = dist(A, B) * (2 / 3) / (1 + Math.sqrt((1 + cs) / 2)); return [A, [A[0] + u[0] * h, A[1] + u[1] * h], [B[0] - v[0] * h, B[1] - v[1] * h], B]; };
  const fits = (i, j) => { const q = make(i, j); if (!q) return false; const m = Math.min(9, j - i); for (let k = 1; k < m; k++) { const e = i + Math.round((j - i) * k / m), t = (e - i) / (j - i), s = 1 - t, w = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t], x = w.reduce((a, f, z) => a + f * q[z][0], 0) - at(e)[0], y = w.reduce((a, f, z) => a + f * q[z][1], 0) - at(e)[1], N = tn(e); if (Math.abs(x * N[1] - y * N[0]) > tol) return false; } return true; };
  for (let i = 0; i < end;) { let j = i + 1; while (j < end && fits(i, j + 1)) j++; out.push(make(i, j) || [at(i), at(i), at(j), at(j)]); i = j; }
  return out;
}

// ---------- letters
// accents sit on the middle of a letter whose top is at X; on taller letters they move up
const DOT = 0.905, MARK = {
  '\u0300': ['.05,.825 -.06,.985'], '\u0301': ['-.05,.825 .06,.985'], '\u0302': ['-.18,.865 0,1.0^.055 .18,.865'], '\u030c': ['-.18,1.02 0,.885^.055 .18,1.02'],
  '\u0303': ['-.21,.88 -.10,.975/.09 .10,.875/.09 .21,.97'], '\u0304': ['-.17,.88 .17,.88'], '\u0306': ['@-.16,.835,.16,1.115,2.15,3.85'], '\u0307': ['o0,' + DOT], '\u0308': ['o-.14,' + DOT, 'o.14,' + DOT],
  '\u030a': ['o0,.91,.085'], '\u030b': ['-.17,.83 -.06,1.0', '.07,.83 .18,1.0'], '\u0327': ['.0,.065 -.06,-.22'], '\u0328': ['.12,.065 .06,-.10/.06 .20,-.20'], '\u0326': ['.04,-.10 -.05,-.30'],
}, UNDER = /[\u0326-\u0328]/, TALL = /[A-ZØĐŁbdfhklt]/;
Object.assign(RAW, {
  'ß': ['0,0 0,.69 @0,.445,.50,.935,2,0 @.02,.525,.50,.855,0,-1 .22,.525', '.22,.525 @-.06,.065,.56,.525,1,-1 .17,.065'], 'ø': [RAW.o[0], '.541,.572 .66,.75', '.089,.148 -.03,-.03'], 'Ø': [RAW.O[0], '.738,.812 .88,1.01', '.122,.188 -.02,-.01'],
  'ł': ['0,1 0,0', '-.17,.40 .17,.60'], 'Ł': [RAW.L[0], '-.16,.38 .24,.62'], 'đ': [...RAW.d, '.40,.84 .82,.84'], 'Đ': [...RAW.D, '-.16,.5 .30,.5'], 'ȷ': [RAW.j[0]],
});
const cache = new Map();
function glyph(ch) {
  let g = cache.get(ch); if (g !== undefined) return g; let src = RAW[ch], lines = src && src.map(parse);
  if (!lines) { // compose: a base letter and its accents
    const [base, ...marks] = ch.normalize('NFD'); if (marks.length && RAW[base] && marks.every(m => MARK[m])) {
      const b = glyph(marks.some(m => !UNDER.test(m)) ? { i: 'ı', j: 'ȷ' }[base] || base : base), xs = b.lines.flat().map(p => p[0]), mid = (Math.min(...xs) + Math.max(...xs)) / 2; lines = b.lines.slice(); let up = TALL.test(base) ? 0.28 : 0;
      for (const m of marks) { for (const q of MARK[m]) { const l = parse(q), moved = l.map(([x, y]) => [x + mid, y + (UNDER.test(m) ? 0 : up)]); lines.push(Object.assign(moved, { dot: l.dot, closed: l.closed })); } if (!UNDER.test(m)) up += 0.28; }
      g = { lines, flat: b.flat };
    } else g = null;
  } else g = { lines, flat: FLAT[ch] };
  cache.set(ch, g); return g;
}

// Optical spacing: the white between two letters has the same area for every pair, so no pair needs a number of its own.
const ROW = 0.03, LOW = -0.3, ROWS = 56, DEEP = 0.36, WHITE = 0.315, TIGHT = 0.155;
function sides(g) { // how far the outside edge of the letter reaches at each height
  if (g.L) return;
  const h = BAND / 2, L = g.L = Array(ROWS).fill(9), R = g.R = Array(ROWS).fill(-9);
  for (const l of g.lines) for (const p of l) for (let i = Math.max(0, Math.ceil((p[1] - h - LOW) / ROW)); i < ROWS; i++) { const dy = LOW + i * ROW - p[1]; if (dy > h) break; const w = Math.sqrt(h * h - dy * dy); if (p[0] - w < L[i]) L[i] = p[0] - w; if (p[0] + w > R[i]) R[i] = p[0] + w; }
  g.x0 = Math.min(...L); g.x1 = Math.max(...R);
}
function gap(a, b, small) { // from a's right edge to b's left edge
  const lo = Math.round(-LOW / ROW), hi = Math.round(((small ? X : 1) - LOW) / ROW); let sum = 0, m = 9;
  for (let i = lo; i <= hi; i++) sum += Math.min(DEEP, a.x1 - a.R[i]) + Math.min(DEEP, b.L[i] - b.x0);
  for (let i = 0; i < ROWS; i++) for (let j = Math.max(0, i - 2); j <= Math.min(ROWS - 1, i + 2); j++) m = Math.min(m, a.x1 - a.R[i] + b.L[j] - b.x0);
  return Math.max(WHITE - sum / (hi - lo + 1), TIGHT - m);
}
function set(text, loose = 0) { // place the letters of one line
  const out = []; let x = 0, prev = null, ok = true, space = 0;
  for (const ch of String(text).normalize('NFC').replace(/[\u2018\u02bc`´]/g, '’').replace(/[\u2010-\u2014]/g, '-').replace(/\s+/g, ' ').trim()) {
    if (ch === ' ') { space = 0.32; continue; } const g = glyph(ch); if (!g) { ok = false; continue; } sides(g);
    const small = !/[A-Z0-9]/.test(ch) || (prev && !/[A-Z0-9]/.test(prev.ch)); x = prev ? x + prev.g.x1 + Math.max(space ? 0.12 : -1, gap(prev.g, g, small)) + space + loose - g.x0 : -g.x0;
    out.push({ ch, g, x }); prev = { g, ch }; space = 0;
  }
  return { ok: ok && out.length > 0, glyphs: out, width: prev ? x + prev.g.x1 : 0 };
}
function cutFlat(p, f) { // stop a line at the heights in f
  if (!f) return [p]; const inside = q => q[0] < (f[2] ?? -9) || (q[1] >= f[0] && q[1] <= f[1]), out = []; let run = null;
  for (let i = 0; i < p.length; i++) { const on = inside(p[i]); if (i && on !== inside(p[i - 1])) { const y = Math.min(p[i][1], p[i - 1][1]) < f[0] ? f[0] : f[1], m = mix(p[i - 1], p[i], (y - p[i - 1][1]) / (p[i][1] - p[i - 1][1] || 1)); if (on) run = [m]; else { run.push(m); out.push(run); run = null; } } if (on) (run ||= []).push(p[i]); }
  if (run) out.push(run); if (p.closed && out.length === 1 && out[0].length === p.length) out[0].closed = true; return out;
}

/** The centre lines a car would drive. Capital height 1, baseline 0, y up, x from 0 to width. A dot is a small ring. ok is false if a character is missing. */
export function layout(text) {
  const L = set(text), strokes = [];
  for (const { g, x } of L.glyphs) for (const l of g.lines) { if (l.dot) { const q = rails([l], (BAND - 0.045) / 2)[0].map(p => [p[0] + x, p[1]]); strokes.push([...q, q[0]]); continue; } for (const c of cutFlat(l, g.flat)) { const q = c.map(p => [p[0] + x, p[1]]); if (l.closed) q.push(q[0].slice()); strokes.push(q); } }
  return { strokes, width: L.width, ok: L.ok };
}

// ---------- on the page
const TOP = 1.03, BOTTOM = 0.31, LEAD = 1.42, esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`); let uid = 0;
/** An inline SVG. opts.size: capital height in px it will be seen at (sets the weight and the width/height attributes; 96 if you leave it out);
 *  opts.wrap: longest line in capital heights; opts.weight: 1 is normal, 1.25 for a busy or bright picture; opts.draw: true to drive the letters in; opts.seconds: how long that takes. */
export function svg(text, { size = 96, wrap = Infinity, weight = 1, draw = false, seconds = 1.6 } = {}) {
  const words = String(text).trim().split(/\s+/), seen = size * Math.min(1, wrap / Math.max(0.01, ...words.map(w => set(w).width))), k = Math.max(0, Math.min(1, Math.log(seen / 30) / Math.log(120 / 30))); // a long name shrinks to fit: keep its weight
  const t = weight * lerp(0.060, 0.045, k), W = lerp(0.172, 0.152, k) + (weight - 1) * 0.05, r = (W - t) / 2, ext = (W - BAND) / 2, loose = lerp(0.035, 0, k), id = 'le' + ++uid, lines = []; let cur = '';
  for (let i = words.length - 2; i >= 0; i--) if (/^(and|&|\+)$/i.test(words[i]) && set(words[i] + ' ' + words[i + 1], loose).width <= wrap) words.splice(i, 2, words[i] + ' ' + words[i + 1]); // "and" stays with the name after it
  for (const w of words) { const n = cur ? cur + ' ' + w : w; if (cur && set(n, loose).width > wrap) { lines.push(cur); cur = w; } else cur = n; } lines.push(cur);
  const sets = lines.map(l => set(l, loose)), width = Math.max(0.01, ...sets.map(s => s.width)) + 2 * ext, height = TOP + BOTTOM + LEAD * (lines.length - 1), f = v => +(v * 1000).toFixed(1), P = (q, x, y) => f(q[0] + x + ext) + ' ' + f(y - q[1]);
  let plain = '', cut = '', clips = '', drive = '', nth = 0; const all = sets.flatMap(s => s.glyphs.flatMap(e => e.g.lines)), len = l => l.dot ? 0.15 : l.length * STEP, total = all.reduce((a, l) => a + len(l), 0), each = 0.42; let gone = 0;
  sets.forEach((s, i) => { const y = TOP + LEAD * i; for (const { g, x } of s.glyphs) {
    g.d ||= new Map(); const key = Math.round(r * 1e5) + '/' + Math.round(ext * 1e5); let R = g.d.get(key); if (!R) g.d.set(key, R = rails(g.lines, r, ext).map(p => Object.assign(curves(p, 0.0002), { closed: p.closed })));
    let e = ''; for (const c of R) e += 'M' + P(c[0][0], x, y) + c.map(q => 'C' + P(q[1], x, y) + ' ' + P(q[2], x, y) + ' ' + P(q[3], x, y)).join('') + (c.closed ? 'z' : '');
    if (g.flat) { let clip = ''; const [lo, hi, from = -9] = g.flat, a = g.x0 - 0.1, b = g.x1 + 0.1, box = (x0, x1, y0, y1) => { clip += `M${P([x0, y0], x, y)}H${f(x1 + x + ext)}V${f(y - y1)}H${f(x0 + x + ext)}z`; }; if (from > -9) { box(a, from, -0.5, 1.5); box(from, b, Math.max(lo, -0.5), Math.min(hi, 1.5)); } else box(a, b, Math.max(lo, -0.5), Math.min(hi, 1.5)); clips += `<clipPath id="${id}c${++nth}"><path d="${clip}"/></clipPath>`; cut += `<path clip-path="url(#${id}c${nth})" d="${e}"/>`; } else plain += e;
    if (draw) for (const l of g.lines) { const at = `style="animation-delay:${(gone / total * Math.max(0, seconds - each)).toFixed(3)}s"`; gone += len(l); drive += l.dot ? `<circle cx="${f(l[0][0] + x + ext)}" cy="${f(y - l[0][1])}" r="${f(W)}" ${at}/>` : `<path pathLength="1" d="M${P(l[0], x, y)}${curves(l, 0.002).map(q => 'C' + P(q[1], x, y) + ' ' + P(q[2], x, y) + ' ' + P(q[3], x, y)).join('')}" ${at}/>`; }
  } });
  const w = f(width), h = f(height), px = v => +(v * size).toFixed(2);
  const css = draw ? `<style>.le-m{fill:none;stroke:#fff;stroke-width:${f(W + 0.05)}}.le-m path{stroke-dasharray:1 2;stroke-dashoffset:1.01;animation:le-run ${each}s cubic-bezier(.35,.1,.35,1) forwards}.le-m circle{fill:#fff;stroke:none;opacity:0;animation:le-dot .16s forwards}.le-g{animation:le-end ${seconds + 0.1}s step-end forwards}@keyframes le-run{to{stroke-dashoffset:0}}@keyframes le-dot{to{opacity:1}}@keyframes le-end{to{mask:none}}@media(prefers-reduced-motion:reduce){.le-g{mask:none;animation:none}}</style>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" class="le" role="img" aria-label="${esc(text)}" viewBox="0 0 ${w} ${h}" width="${px(width)}" height="${px(height)}" fill="none" stroke="currentColor" stroke-width="${f(t)}" stroke-linejoin="round" style="overflow:visible;max-width:100%;height:auto">${css}${clips || draw ? `<defs>${clips}${draw ? `<mask id="${id}m" class="le-m" maskUnits="userSpaceOnUse" x="-200" y="-500" width="${w + 400}" height="${h + 700}">${drive}</mask>` : ''}</defs>` : ''}<g${draw ? ` class="le-g" mask="url(#${id}m)"` : ''}>${plain ? `<path d="${plain}"/>` : ''}${cut}</g></svg>`;
}

// ---------- on the ice
/** Stamp the words into the snow. x, z: the middle, in metres. angle: turns the words left, seen from above. cap: capital height in metres. squash: how much
 *  longer the letters lie, away from the camera. away: for a low camera, its distance on the ice from the middle of the words; the letters then widen with distance and look
 *  upright from there (a larger number corrects less, leave it out for a camera above). track: metres between the two grooves. tyre: width of a groove. Returns the size on the ice in metres. */
export function carve(tracks, text, { x = 0, z = 0, angle = 0, cap = 3, squash = 1, away = Infinity, track, tyre } = {}) {
  const px = 128 / (tracks.rt?.width || 4096); tyre ??= Math.max(cap * 0.046, px * 3); track ??= Math.max(cap * 0.106, tyre + px * 2.6);
  const r = track / 2 / cap, ext = ((track + tyre) / cap - BAND) / 2, L = set(text), sn = Math.sin(angle), cs = Math.cos(angle), hw = tyre * 0.95 / cap;
  const put = (p, n, w) => { const e = s => { const t = (p[1] + n[1] * w * s - 0.5) * cap * squash, far = 1 / (1 - Math.min(0.8, t / away)), u = (p[0] + n[0] * w * s - L.width / 2) * cap * far, v = t * far; return [x + u * cs - v * sn, z - u * sn - v * cs]; }, a = e(1), b = e(-1); return { lx: a[0], lz: a[1], rx: b[0], rz: b[1] }; };
  for (const { g, x: gx } of L.glyphs) for (const whole of rails(g.lines, r, ext)) for (const c of cutFlat(whole, g.flat)) {
    const p = c.map(q => [q[0] + gx, q[1]]), n = p.length; if (n < 2) continue; if (c.closed) p.closed = true; const N = normals(p), m = c.closed ? n : n - 1, step = Math.max(0.05, tyre * 0.4) / cap;
    const bend = i => { const a = N[(i + n - 1) % n], b = N[(i + 1) % n]; return Math.abs(a[0] * b[1] - a[1] * b[0]) / (2 * STEP); }, slide = i => 0.30 + 0.45 * Math.min(1, bend(i % n) * 0.12); // a car leans on its tyres in a bend: more snow at the edge
    const round = (i, dir) => { const a = Math.atan2(N[i][1], N[i][0]); let e = put(p[i], N[i], hw); for (let j = 1; j <= 8; j++) { const w = a + dir * Math.PI * j / 8, q = put(p[i], [Math.cos(w), Math.sin(w)], hw); tracks.quad(e, q, slide(i), slide(i)); e = q; } };
    if (!c.closed) round(0, 1); let e = put(p[0], N[0], hw), s0 = slide(0), last = 0;
    for (let i = 1; i <= m; i++) { const a = N[last % n], b = N[i % n]; if (i < m && (i - last) * STEP < step && Math.abs(a[0] * b[1] - a[1] * b[0]) < 0.16) continue; const q = put(p[i % n], N[i % n], hw), s = slide(i); tracks.quad(e, q, s0, s); e = q; s0 = s; last = i; }
    if (!c.closed) round(n - 1, -1);
  }
  tracks.flush(); return { width: L.width * cap, height: cap * squash };
}
