import * as THREE from 'three';

// ---------------------------------------------------------------- guide curves
// Every curve is [z, value] in metres, measured from photographs. +Z is forward, the front axle
// is at +AXLE and the rear axle at -AXLE. The left side of the car is +X.
const AXLE = 1.2285;
const TOP = [ // centreline height of the lower body (bonnet, then a virtual deck under the cabin, then the tail)
  [-2.40, .84], [-2.20, .875], [-2.05, .90], [-1.86, .93], [-1.60, .975], [-1.20, 1.01], [-.50, 1.0], [.20, .99], [.60, .945],
  [.85, .905], [1.0, .888], [1.2, .862], [1.404, .830], [1.55, .802], [1.70, .762], [1.866, .702], [2.0, .637], [2.13, .558], [2.2, .505], [2.27, .43], [2.4, .25]];
const CROWN = [[.5, 0], [.8, .005], [1.0, .012], [1.2, .02], [1.4, .028], [1.55, .034], [1.75, .04], [2.0, .02], [2.2, 0]]; // front wings above the bonnet
const WIDE = [ // greatest half width
  [-2.40, .80], [-2.2, .815], [-2.0, .865], [-1.8, .912], [-1.6, .940], [-1.23, .952], [-.95, .940], [-.75, .912], [-.55, .885], [-.3, .872], [0, .868], [.4, .870],
  [.62, .880], [.80, .905], [1.0, .928], [1.23, .937], [1.5, .934], [1.7, .925], [1.9, .905], [2.05, .885], [2.3, .84]];
const WAIST = [[-2.4, .62], [-1.9, .62], [-1.23, .60], [-.7, .56], [-.2, .52], [.5, .50], [1.23, .52], [1.7, .46], [2.3, .38]]; // height of that width
const TUCK = [[-2.4, .06], [-1.9, .05], [-1.23, .03], [-.7, .035], [-.2, .05], [.4, .05], [1.23, .02], [1.8, .05], [2.3, .06]]; // how far the flank tucks in below it
const SQUARE = [[-2.4, 4], [-1.9, 3.6], [-1.5, 2.9], [-1.2, 2.55], [-.6, 2.8], [.3, 3.0], [.7, 3.4], [1.1, 4], [1.6, 4.2], [2.3, 4]]; // section exponent
const ROOF = [ // centreline height of the greenhouse, one unbroken line from cowl to tail
  [-2.5, .80], [-2.2, .858], [-2.05, .888], [-1.86, .930], [-1.70, .975], [-1.58, 1.010], [-1.45, 1.050], [-1.29, 1.100], [-1.15, 1.144], [-.98, 1.194], [-.84, 1.233],
  [-.70, 1.268], [-.55, 1.294], [-.40, 1.309], [-.25, 1.314], [-.09, 1.305], [.10, 1.274], [.24, 1.231], [.35, 1.184], [.46, 1.134], [.60, 1.066], [.76, .990], [.90, .925], [1.0, .876], [1.35, .70]];
const BELT = [[-2.4, .36], [-2.0, .44], [-1.7, .535], [-1.45, .612], [-1.17, .678], [-.85, .719], [-.5, .735], [0, .735], [.5, .724], [.63, .713], [1.0, .67], [1.3, .60]]; // greenhouse half width at the belt line
const BLEND = [[-2.4, .14], [-1.6, .14], [-1.15, .10], [-.85, .035], [-.6, .018], [.5, .016], [.7, .025], [1.3, .03]]; // softness where cabin meets body
const NOSE = [[.0, 2.20], [.10, 2.235], [.25, 2.262], [.35, 2.275], [.44, 2.262], [.55, 2.215], [.70, 2.10], [.9, 1.9]]; // [y, z] of the front face
const TAIL = [[.0, -2.12], [.15, -2.20], [.25, -2.265], [.35, -2.290], [.44, -2.284], [.52, -2.282], [.60, -2.290], [.665, -2.287], [.73, -2.258], [.80, -2.205], [.86, -2.175], [1.0, -2.12]]; // [y, z] of the rear face
const LAMP = { c: [.695, .686, 1.708], n: [.133, .773, .620], u: [.945, -.288, .156], v: [.299, .566, -.769], a: .122, b: .197 };
const FLOOR = .125;

function curve(pts) { // monotone cubic, baked to a table
  const n = pts.length, x = pts.map(p => p[0]), y = pts.map(p => p[1]), d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else { const a = x[i] - x[i - 1], b = x[i + 1] - x[i], w1 = 2 * b + a, w2 = b + 2 * a; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); }
  }
  const N = 700, lo = x[0], hi = x[n - 1], t = new Float32Array(N + 2), k = N / (hi - lo);
  for (let j = 0, i = 0; j <= N; j++) {
    const q = lo + j / k; while (i < n - 2 && q > x[i + 1]) i++;
    const h = x[i + 1] - x[i], s = (q - x[i]) / h, s2 = s * s, s3 = s2 * s;
    t[j] = (2 * s3 - 3 * s2 + 1) * y[i] + (s3 - 2 * s2 + s) * h * m[i] + (3 * s2 - 2 * s3) * y[i + 1] + (s3 - s2) * h * m[i + 1];
  }
  t[N + 1] = t[N];
  return q => { const f = Math.min(Math.max((q - lo) * k, 0), N), i = f | 0; return t[i] + (t[i + 1] - t[i]) * (f - i); };
}
const top = curve(TOP), crown = curve(CROWN), wide = curve(WIDE), waist = curve(WAIST), tuck = curve(TUCK), square = curve(SQUARE),
  roof = curve(ROOF), belt = curve(BELT), blend = curve(BLEND), nose = curve(NOSE), tail = curve(TAIL);
const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * .25; };
const smin = (a, b, k) => -smax(-a, -b, k);
const sstep = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

// Implicit body: negative inside. x is mirrored, so only x >= 0 is evaluated.
function lowerBody(x, y, z) {
  const W = wide(z), y0 = waist(z);
  let f;
  if (y > y0) {
    const n = square(z), T = top(z) + crown(z) * sstep(.36, .64, x);
    f = (Math.pow(Math.pow(x / W, n) + Math.pow((y - y0) / (T - y0), n), 1 / n) - 1) * .5;
  } else {
    const t = (y0 - y) / (y0 - FLOOR);
    f = (x / (W - tuck(z) * t * t) - 1) * .5;
  }
  f = smax(f, FLOOR - y, .05);
  if (z > 1.2) { // the headlight face, then the front of the bumper
    const L = LAMP, d = (x - L.c[0]) * L.n[0] + (y - L.c[1]) * L.n[1] + (z - L.c[2]) * L.n[2];
    f = smax(f, d - .16 * sstep(.60, .34, x), .07);
    f = smax(f, (z - nose(y) + 1.12 * Math.pow(x, 4.4)) * .8, .09);
  } else if (z < -1.5) f = smax(f, (tail(y) - z + .25 * Math.pow(x / (.79 - .03 * sstep(.40, .60, y)), 6)) * .8, .05);
  return f;
}
function cabin(x, y, z) {
  const zz = z + .80 * x * x * sstep(-.25, .25, z), h = y - .88;
  const side = x - (belt(z) - (h > 0 ? .36 * h + .36 * h * h : 0));
  return smax(smax(side * .92, (y - roof(zz) + .20 * x * x * sstep(.20, -.30, z)) * .9, .075 - .04 * sstep(-.2, .2, z)), Math.max(.66 - y, z - 1.30, -2.10 - z), .04);
}
const field = (x, y, z) => smin(lowerBody(x, y, z), cabin(x, y, z), blend(z));

// Cast rays from a spine inside the car to the surface, so nose and tail are covered as well as the flanks.
const SPF = 1.55, SPR = -1.60, spineY = z => .55 - .10 * sstep(.9, 1.55, z) - .03 * sstep(-1.0, -1.6, z);
function shell(NV, NU) {
  const pos = [], nor = [], idx = [], mid = [], E = .002;
  const ends = 26, rows = NV - ends * 2;
  for (let j = 0; j <= NV; j++) {
    let z = 0, phi = 0;
    if (j < ends) { z = SPR; const s = 1 - j / ends; phi = -Math.PI / 2 * s; }
    else if (j > NV - ends) { z = SPF; phi = Math.PI / 2 * (j - (NV - ends)) / ends; }
    else z = SPR + (SPF - SPR) * (j - ends) / rows;
    const cp = Math.cos(phi), sp = Math.sin(phi);
    const SPY = spineY(z), zb = Math.min(Math.max(z, -1.3), .9), tb = Math.atan2(belt(zb), .885 - SPY), w = (1 - sstep(.7, 1.3, z)) * sstep(-1.6, -1.1, z);
    for (let i = 0; i <= NU; i++) {
      const u = i / NU;
      const cab = u < .25 ? u / .25 * .70 : u < .45 ? .70 + (u - .25) / .2 * (tb - .70) : u < .93 ? tb + (u - .45) / .48 * (2.18 - tb) : 2.18 + (u - .93) / .07 * (Math.PI - 2.18);
      const uni = u < .93 ? u / .93 * 2.18 : cab, th = cab * w + uni * (1 - w);
      const dx = Math.sin(th) * cp, dy = Math.cos(th) * cp, dz = sp;
      let t = .1, s = .05; while (t < 2 && field(dx * t, SPY + dy * t, z + dz * t) < 0) t += s;
      let a = t - s, b = t; for (let k = 0; k < 14; k++) { const m = (a + b) / 2; field(dx * m, SPY + dy * m, z + dz * m) < 0 ? a = m : b = m; }
      const x = dx * a, y = SPY + dy * a, q = z + dz * a, ax = Math.abs(x);
      let nx = i === 0 || i === NU || ax < 1e-4 ? 0 : field(x + E, y, q) - field(Math.abs(x - E), y, q), ny = field(ax, y + E, q) - field(ax, y - E, q), nz = field(ax, y, q + E) - field(ax, y, q - E);
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      pos.push(x, y, q); nor.push(nx, ny, nz);
    }
  }
  const M = NU + 1, inCap = i => pos[i * 3] < .70 && pos[i * 3 + 1] > .16 && (pos[i * 3 + 2] < -2.0 ? pos[i * 3 + 1] < .855 : pos[i * 3 + 2] > 2.0 && pos[i * 3 + 1] < .50);
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a = j * M + i, b = a + 1, c = a + M, d = c + 1; if (inCap(a) && inCap(b) && inCap(c) && inCap(d)) continue; 
    const dot = (p, q) => nor[p * 3] * nor[q * 3] + nor[p * 3 + 1] * nor[q * 3 + 1] + nor[p * 3 + 2] * nor[q * 3 + 2];
    dot(a, d) > dot(b, c) ? idx.push(a, c, d, a, d, b) : idx.push(a, c, b, b, c, d); // split along the flatter diagonal
  }
  // nose and tail again as grids of level rows, because their feature lines are level
  const xs = [0, .08, .16, .24, .32, .40, .47, .53, .58, .625, .665, .70, .735, .76];
  for (const [e, ys] of [[1, [.135, .16, .19, .23, .27, .31, .35, .38, .41, .435, .46, .485, .51, .53]], [-1, [.135, .16, .19, .23, .28, .33, .38, .43, .48, .53, .565, .595, .62, .64, .66, .68, .70, .72, .74, .76, .78, .80, .82, .84, .858, .872]]]) {
    const o = pos.length / 3, m = xs.length;
    for (const y of ys) for (const x of xs) {
      let a = 1.5, b = 2.6; for (let k = 0; k < 22; k++) { const t = (a + b) / 2; field(x, y, t * e) < 0 ? a = t : b = t; } const z = a * e;
      let nx = x ? field(x + E, y, z) - field(x - E, y, z) : 0, ny = field(x, y + E, z) - field(x, y - E, z), nz = field(x, y, z + E) - field(x, y, z - E); const l = Math.hypot(nx, ny, nz); pos.push(x, y, z); nor.push(nx / l, ny / l, nz / l);
    }
    for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < m - 1; i++) { const a = o + j * m + i, b = a + 1, c = a + m, d = c + 1; e > 0 ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d); }
  }
  const V = pos.length / 3;
  for (let i = 0; i < V; i++) { pos.push(-pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); nor.push(-nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); }
  const h = idx.length; for (let i = 0; i < h; i += 3) idx.push(idx[i] + V, idx[i + 2] + V, idx[i + 1] + V);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- detail atlas
// Outlines of glass, shut lines, vents, lamps and lettering, stored as signed distance (positive
// inside, metres) so the shader can draw them sharp at any size. Each layer is one projection.
const REACH = .05, ATLAS = [1024, 816];
const LAYER = { // a0, b0: origin in metres; w, h: size in metres; s: pixels per metre; x, y: place in the atlas
  side: { a0: -1.9, b0: .20, w: 3.0, h: 1.05, s: 300, x: 0, y: 0 },      // z, y
  top: { a0: -2.1, b0: 0, w: 4.35, h: .80, s: 230, x: 0, y: 320 },       // z, |x|
  front: { a0: 0, b0: .10, w: .85, h: .36, s: 300, x: 0, y: 510 },       // |x|, y
  rear: { a0: 0, b0: .15, w: .92, h: .72, s: 300, x: 270, y: 510 },      // |x|, y
  pad: { a0: .86, b0: -.14, w: .58, h: .46, s: 300, x: 560, y: 510 },    // z, |x| - y (over the shoulder of the front wing)
  text: { a0: -.62, b0: -.10, w: 1.24, h: .20, s: 400, x: 0, y: 730 },   // along the door, up
};
// Smooth line through points. A point with a third value is a sharp corner.
function smooth(p, closed = true, sub = 7) {
  const n = p.length, out = [], at = i => closed ? p[(i + n) % n] : p[Math.min(Math.max(i, 0), n - 1)];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const b = at(i), c = at(i + 1), a = b[2] ? b : at(i - 1), d = c[2] ? c : at(i + 2);
    if (b[2] && c[2]) { out.push([b[0], b[1]]); continue; }
    for (let k = 0; k < sub; k++) {
      const t = k / sub, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3)));
    }
  }
  if (!closed) out.push([p[n - 1][0], p[n - 1][1]]);
  return out;
}
function drawAtlas() {
  const px = new Uint8Array(ATLAS[0] * ATLAS[1] * 4), buf = {};
  for (const k in LAYER) { const L = LAYER[k]; L.pw = Math.round(L.w * L.s); L.ph = Math.round(L.h * L.s); buf[k] = new Float32Array(L.pw * L.ph * 4).fill(-REACH); }
  const paint = (k, ch, p, { line = 0, cut = false } = {}) => {
    const L = LAYER[k], B = buf[k], n = p.length, m = line ? n - 1 : n; let a0 = 9, a1 = -9, b0 = 9, b1 = -9;
    for (const q of p) { a0 = Math.min(a0, q[0]); a1 = Math.max(a1, q[0]); b0 = Math.min(b0, q[1]); b1 = Math.max(b1, q[1]); }
    const r = REACH + line, i0 = Math.max(0, Math.floor((a0 - r - L.a0) * L.s)), i1 = Math.min(L.pw - 1, Math.ceil((a1 + r - L.a0) * L.s)), j0 = Math.max(0, Math.floor((b0 - r - L.b0) * L.s)), j1 = Math.min(L.ph - 1, Math.ceil((b1 + r - L.b0) * L.s));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = L.a0 + (i + .5) / L.s, y = L.b0 + (j + .5) / L.s; let d = 9, ins = false;
      for (let e = 0; e < m; e++) {
        const A = p[e], C = p[(e + 1) % n], ex = C[0] - A[0], ey = C[1] - A[1], wx = x - A[0], wy = y - A[1];
        const t = Math.min(Math.max((wx * ex + wy * ey) / (ex * ex + ey * ey || 1), 0), 1), ux = wx - ex * t, uy = wy - ey * t; d = Math.min(d, ux * ux + uy * uy);
        if ((A[1] > y) !== (C[1] > y) && x < ex * (y - A[1]) / ey + A[0]) ins = !ins;
      }
      d = Math.sqrt(d); const v = line ? line - d : ins ? d : -d, o = (j * L.pw + i) * 4 + ch;
      B[o] = cut ? Math.min(B[o], -v) : Math.max(B[o], v);
    }
  };
  const mirror = p => p.concat(p.slice().reverse().map(q => [-q[0], q[1]]));
  // side: 0 glass, 1 shut lines, 2 openings, 3 door stripe
  paint('side', 0, smooth([[.525, .860, 1], [.43, .930], [.36, .982], [.27, 1.040], [.185, 1.092], [.095, 1.140], [.0, 1.174], [-.10, 1.190], [-.25, 1.196], [-.42, 1.187], [-.60, 1.156], [-.78, 1.122], [-.95, 1.072], [-1.09, 1.018], [-1.155, .983], [-1.13, .957], [-.98, .938], [-.77, .918], [-.50, .899], [-.20, .888], [.15, .873]]));
  paint('side', 1, smooth([[.62, .865], [.69, .77], [.715, .66], [.718, .46], [.69, .25, 1], [.07, .252], [-.20, .272], [-.36, .335], [-.485, .45], [-.56, .60], [-.57, .76], [-.505, .90]], false), { line: 1e-4 });
  paint('side', 1, [[-1.70, .778], [-1.42, .770]], { line: 1e-4 });
  paint('side', 2, smooth([[-.79, .812], [-.86, .824], [-.92, .816], [-.94, .79], [-.875, .72], [-.79, .615], [-.725, .572], [-.68, .58], [-.66, .65], [-.69, .73], [-.74, .785]]));
  paint('side', 2, smooth([[.96, .60, 1], [.80, .575], [.735, .545], [.70, .42], [.645, .18, 1], [.96, .18, 1]]));
  paint('side', 3, [[.655, .362], [-.79, .390], [-.772, .300], [.625, .278]]);
  // top: 0 glass, 1 shut lines, 2 carbon, 3 openings
  paint('top', 0, smooth([[1.035, -.3, 1], [1.035, 0], [1.02, .22], [.96, .46], [.86, .62], [.75, .695], [.665, .722], [.62, .715], [.50, .677], [.355, .630], [.21, .582], [.155, .557], [.145, .530], [.17, .36], [.225, .16], [.245, 0], [.245, -.3, 1]]));
  paint('top', 0, smooth([[-.85, -.3, 1], [-.85, 0], [-.835, .30], [-.84, .435], [-.88, .465], [-1.05, .487], [-1.25, .500], [-1.45, .498], [-1.565, .475], [-1.60, .30], [-1.61, 0], [-1.61, -.3, 1]]));
  paint('top', 1, smooth([[2.145, -.1], [2.145, .1], [2.14, .34], [2.115, .425], [2.0, .468], [1.79, .52], [1.65, .563], [1.45, .63], [1.17, .698], [.95, .72], [.78, .715]], false), { line: 1e-4 });
  paint('top', 1, smooth([[-1.60, .50], [-1.80, .505], [-1.89, .53], [-1.92, .64], [-1.95, .78]], false), { line: 1e-4 });
  paint('top', 2, smooth([[.245, -.3, 1], [.245, 0], [.225, .16], [.17, .36], [.145, .540, 1], [-.02, .522], [-.26, .498], [-.50, .478], [-.84, .448, 1], [-.85, 0], [-.85, -.3, 1]])); // roof
  paint('top', 2, smooth([[2.14, -.3, 1], [2.14, .1], [2.14, .34], [2.115, .425], [2.0, .468], [1.79, .52], [1.65, .563], [1.45, .63], [1.17, .698], [1.0, .717, 1], [1.0, -.3, 1]])); // bonnet
  paint('top', 2, smooth([[1.70, .335, 1], [1.46, .180], [1.25, .145], [1.02, .125, 1], [.94, .600, 1], [1.15, .555], [1.40, .472], [1.695, .410, 1]]), { cut: true }); // painted panels left and right of the spine
  paint('top', 2, smooth([[-1.60, -.3, 1], [-1.60, .30], [-1.585, .43, 1], [-1.75, .425], [-1.95, .40, 1], [-1.98, 0], [-1.98, -.3, 1]])); // engine lid
  paint('top', 3, smooth([[1.86, .40, 1], [1.835, .235, 1], [1.66, .215], [1.50, .185, 1], [1.535, .235], [1.655, .315], [1.695, .478, 1]])); // nostrils
  for (const [a, b, c, d] of [[.075, .115, .070, .105], [.145, .185, .130, .165], [.215, .255, .190, .225], [.285, .325, .250, .285], [.355, .39, .310, .340]]) paint('top', 3, [[-1.645, a], [-1.645, b], [-1.925, d], [-1.925, c]]);
  // front: 0 black bumper, 1 intake, 2 slim lamp
  paint('front', 0, smooth([[-.3, .374, 1], [0, .374], [.26, .371], [.44, .364], [.49, .376], [.505, .398], [.55, .418], [.68, .422], [.708, .408], [.725, .34], [.755, .16], [.765, .0, 1], [-.3, .0, 1]]));
  paint('front', 1, smooth([[-.3, .352, 1], [0, .352], [.22, .350], [.40, .341], [.49, .327], [.528, .295], [.545, .235], [.535, .196], [.47, .178], [.22, .163], [0, .160], [-.3, .160, 1]]));
  paint('front', 2, smooth([[.532, .398], [.55, .4095], [.68, .4105], [.692, .400], [.68, .3965], [.56, .392]]));
  // rear: 0 black bumper, 1 lamp lens, 2 light bar, 3 diffuser mouth
  paint('rear', 0, smooth([[-.3, .585, 1], [0, .585], [.40, .588], [.62, .580], [.735, .560], [.785, .505], [.812, .40], [.832, .292], [.95, .285, 1], [.95, 0, 1], [-.3, 0, 1]]));
  paint('rear', 1, smooth([[-.3, .829, 1], [0, .829], [.25, .828], [.46, .824], [.67, .813], [.78, .797], [.868, .776, 1], [.862, .748], [.845, .722], [.80, .716], [.68, .724], [.55, .734], [.505, .748], [.49, .768], [.40, .773], [0, .775], [-.3, .775, 1]]));
  paint('rear', 2, smooth([[-.2, .806], [0, .806], [.21, .805], [.46, .800], [.62, .794], [.73, .786], [.808, .776]], false), { line: .0062 });
  paint('rear', 2, smooth([[.545, .752], [.69, .746], [.80, .742]], false), { line: .0055 });
  paint('rear', 3, smooth([[-.3, .372, 1], [0, .372], [.40, .366], [.52, .350], [.60, .305], [.665, .20, 1], [.67, .0, 1], [-.3, 0, 1]]));
  // pad: 0 louvre panel on top of the front wing, 1 its two slots
  paint('pad', 0, smooth([[1.345, .165, 1], [1.288, -.03, 1], [1.20, -.06], [1.09, -.075], [1.04, -.05], [1.005, .06], [.945, .235, 1], [1.02, .205], [1.12, .165], [1.23, .155]]));
  paint('pad', 1, smooth([[1.235, .118, 1], [1.182, -.040, 1], [1.150, -.045, 1], [1.180, .122, 1]])); paint('pad', 1, smooth([[1.115, .130, 1], [1.075, -.045, 1], [1.040, -.035, 1], [1.045, .145, 1]]));
  // lettering, drawn as pen strokes on a unit-high grid and slanted
  const GLYPH = {
    G: [[[1.32, 1, 1], [.45, 1], [.08, .82], [0, .5], [.08, .18], [.45, 0], [1.2, 0, 1], [1.2, .5, 1], [.68, .5, 1]]], T: [[[-.05, 1, 1], [1.25, 1, 1]], [[.6, 1, 1], [.6, 0, 1]]],
    3: [[[.05, 1, 1], [.85, 1], [1.16, .9], [1.14, .62], [.85, .53], [.42, .53, 1]], [[.85, .53], [1.2, .42], [1.2, .1], [.85, 0], [0, 0, 1]]], R: [[[0, 0, 1], [0, 1, 1], [.85, 1], [1.17, .9], [1.17, .55], [.85, .45], [.3, .45, 1]], [[.72, .45, 1], [1.2, 0, 1]]],
    S: [[[1.28, 1, 1], [.4, 1], [.06, .92], [.06, .62], [.4, .52], [.85, .5], [1.18, .4], [1.18, .1], [.85, 0], [-.05, 0, 1]]] };
  let pen = 0; const H = .108; for (const c of 'GT3 RS') { if (c === ' ') { pen += .32; continue; } for (const st of GLYPH[c]) paint('text', 0, smooth(st, false).map(([x, y]) => [(pen + x + .22 * y - 4.15) * H, (y - .5) * H]), { line: .0125 }); pen += 1.70; }
  for (const k in LAYER) { const L = LAYER[k], B = buf[k]; for (let j = 0; j < L.ph; j++) for (let i = 0; i < L.pw; i++) for (let c = 0; c < 4; c++) px[((L.y + j) * ATLAS[0] + L.x + i) * 4 + c] = Math.round((Math.min(Math.max(B[(j * L.pw + i) * 4 + c], -REACH), REACH) / REACH * .5 + .5) * 255); }
  const t = new THREE.DataTexture(px, ATLAS[0], ATLAS[1]); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// ---------------------------------------------------------------- body shader
const f = v => { const s = (+v).toFixed(5); return s.includes('.') ? s : s + '.'; }, v3 = a => `vec3(${a.map(f)})`;
const lampX = (() => { const n = new THREE.Vector3(...LAMP.n).normalize(), e = new THREE.Vector3(0, 1, 0).cross(n).normalize(); return { n: n.toArray(), e: e.toArray(), g: n.clone().cross(e).toArray() }; })();
const layer = k => { const L = LAYER[k]; return `vec4 ${k}Of(vec2 p){vec2 q=clamp((p-vec2(${f(L.a0)},${f(L.b0)}))*${f(L.s)},vec2(.5),vec2(${f(Math.round(L.w * L.s) - .5)},${f(Math.round(L.h * L.s) - .5)}));return (texture2D(uAtlas,(vec2(${f(L.x)},${f(L.y)})+q)/vec2(${f(ATLAS[0])},${f(ATLAS[1])}))-.5)*${f(REACH * 2)};}`; };
const BODY_FRAG = `
varying vec3 vP; varying vec3 vN0; varying vec3 vEye; varying float vPart;
uniform sampler2D uAtlas; uniform vec3 uLamp; // lights, brake, flash
uniform mat3 normalMatrix;
${Object.keys(LAYER).map(layer).join('\n')}
float cv(float d){return clamp(d/max(fwidth(d),1e-5)+.5,0.,1.);}
vec3 sCol,sEmi,sTilt; float sRo,sMe,sCc;
void put(float m,vec3 c,float ro,float me,float cc){sCol=mix(sCol,c,m);sRo=mix(sRo,ro,m);sMe=mix(sMe,me,m);sCc=mix(sCc,cc,m);}
void carSurface(vec3 paint){
  vec3 p=vP,n=normalize(vN0); float sx=p.x<0.?-1.:1.; p.x*=sx; n.x*=sx; vec3 V=normalize(vP-vEye); V.x*=sx;
  float aa=max(length(fwidth(vP))*.6,1e-5), shell=1.-step(.5,vPart);
  sCol=paint; sRo=.34; sMe=0.; sCc=1.; sEmi=vec3(0.); sTilt=vec3(0.);
  vec4 S=sideOf(p.zy),T=topOf(vec2(p.z,p.x)),F=frontOf(p.xy),B=rearOf(p.xy),P=padOf(vec2(p.z,p.x-p.y)),X=textOf(vec2(sx*(-.02-p.z),p.y-.333+.0174*(p.z+.07)));
  float hw=.0028, thin=min(1.,2.*hw/aa+.12);
  #define LINE(d) (clamp((d+hw)/aa+.5,0.,1.)*thin)
  float up=step(.18,n.y)*shell, flank=step(.30,n.x)*step(-1.62,p.z)*step(p.z,1.5)*shell, nose=step(1.55,p.z)*step(p.y,.46)*shell, stern=step(p.z,-1.58)*step(.02,-n.z+.3)*shell;
  // shut lines
  float gap=max(LINE(S.g)*flank,LINE(T.g)*up*step(.5,p.y));
  gap=max(gap,LINE(-abs(p.y-.549-.012*smoothstep(1.75,1.5,p.z)))*step(1.50,p.z)*step(.415,p.x)*shell);
  sCol*=1.-.9*gap; sCc*=1.-gap;
  // carbon: bonnet, roof, engine lid
  vec2 w=floor(vec2(p.x+p.z,p.z-p.x)*150.); float weave=mod(w.x+w.y,2.)*smoothstep(.006,.0015,aa);
  vec3 carbon=vec3(.0125,.0135,.0155)*(1.+.8*weave);
  float cb=cv(T.b)*up*step(.5,p.y); put(cb*(1.-gap),carbon,.36,0.,.75);
  // roof: two shallow bubbles
  sTilt.x+=sx*cv(T.b)*up*step(1.1,p.y)*.16*sin(p.x*13.5)*smoothstep(.47,.40,p.x);
  // nostrils and engine lid louvres
  float ho=T.a, h0=cv(ho)*up*step(.5,p.y), rim=cv(ho+.016)*up*step(1.,p.z)*step(.5,p.y);
  put(rim,vec3(.02,.021,.023),.55,0.,0.); sTilt+=rim*(1.-h0)*vec3(sx*.15,-.05,-.35);
  put(h0,vec3(.0012),.9,0.,0.);
  // glass
  float g1=cv(T.r)*up*step(.80,p.y), g2=cv(S.r)*flank*step(.8,p.y), g=max(g1,g2);
  put(max(cv(T.r+.012)*up*step(.80,p.y)*step(p.z,.9),cv(S.r+.011)*flank*step(.8,p.y)),vec3(.006),.45,0.,.2);
  put(g,vec3(.0035,.0045,.006),.035,0.,1.);
  float pil=cv(.021-abs(p.z+.535+.262*(p.y-1.03)))*g2; put(pil,vec3(.004),.25,0.,.6);
  float cowl=g1*smoothstep(-.004,.004,p.z-(1.0-.86*p.x*p.x)); put(cowl,vec3(.006),.6,0.,0.);
  // side: air intake, gap behind the front wheel, stripe with cut-out letters
  float in0=cv(S.b)*flank; float lip=(cv(S.b+.02)-in0)*flank*step(p.z,0.); sTilt+=lip*vec3(-sx*.35,.0,.5*sign(p.z+.80));
  put(in0,vec3(.002),.8,0.,0.); float duct=in0*step(p.z,0.)*smoothstep(-.70,-.93,p.z-.55*(p.y-.7)); put(duct,vec3(.016),.5,0.,0.);
  float ink=max(cv(S.a),cv(X.r+.0085))*(1.-cv(X.r))*flank*(1.-gap); put(ink,vec3(.006),.30,0.,1.);
  // louvres on the front wings
  float pd=cv(P.r)*step(.55,p.x)*step(.6,p.y)*step(.88,p.z)*step(p.z,1.4)*shell; put(pd,vec3(.013),.5,0.,.1);
  sTilt+=pd*vec3(0.,0.,.45*smoothstep(.018,.0,abs(P.g+.012))); put(cv(P.g)*pd,vec3(.0012),.9,0.,0.);
  // front bumper
  float fb=cv(F.r)*nose; sCol*=1.-.45*smoothstep(-.030,0.,F.r)*(1.-fb)*nose; // paint darkens into the join
  put(fb,vec3(.030,.031,.034),.40,0.,0.);
  float ledge=smoothstep(.334,.352,p.y)*(1.-smoothstep(.500,.545,p.x)), dish=smoothstep(.545,.60,p.x), sill=smoothstep(.176,.160,p.y);
  sTilt+=fb*(ledge*vec3(0.,.75,0.)+sill*vec3(0.,.55,0.)+dish*vec3(-sx*(.55-1.5*smoothstep(.58,.76,p.x)),.55*smoothstep(.37,.20,p.y)-.15,0.));
  sCol*=1.-.55*fb*dish*smoothstep(.30,.385,p.y); // shade under the slim lamp
  sCol+=fb*vec3(.030,.031,.034)*smoothstep(.007,.001,abs(F.r-.004))*smoothstep(.004,.0015,aa);
  float mo=cv(F.g)*nose, me=(cv(F.g+.014)-mo)*nose; put(me,vec3(.052,.054,.058),.34,0.,0.);
  vec2 hx=p.xy*vec2(110.,95.); float mesh=smoothstep(.0035,.0012,aa)*step(.72,max(fract(hx.x+.5*floor(mod(hx.y,2.))),fract(hx.y)));
  float bars=cv(.004-abs(p.x-.115)); put(mo,vec3(.0010)+vec3(.012)*mesh+vec3(.018)*bars,1.,0.,0.); sTilt*=1.-mo;
  float dl=cv(F.b)*nose; put(dl,vec3(.10),.2,0.,1.); sEmi+=dl*vec3(1.,.95,.86)*(2.6*uLamp.x);
  // tail: lens, light bar, black bumper, diffuser mouth
  float bb=cv(B.r)*stern; put(bb,vec3(.020,.021,.023),.44,0.,0.);
  float shelf=(cv(B.r+.008)-cv(B.r-.004))*stern; sTilt+=shelf*vec3(0.,-.5,0.);
  float dw=fwidth(B.a),dm=clamp(B.a/max(dw,1e-5)+.5,0.,1.)*stern; put(dm,vec3(.0015),1.,0.,0.); if(p.x<.62&&stern*B.a>dw*.8+.0005)discard;
  float rf=(1.-dm)*cv(.0135-abs(p.y-.458+.22*max(p.x-.64,0.)))*cv(.10-abs(p.x-.70))*bb; put(rf,vec3(.16,.006,.006),.15,0.,1.); sEmi+=rf*vec3(.25,.006,.004)*uLamp.x;
  float ln=cv(B.g)*stern; put(ln,vec3(.006,.003,.004),.06,0.,1.);
  float ba=cv(B.b)*stern, hot=4.*uLamp.x*(1.-uLamp.y)+9.*uLamp.y; put(ba,vec3(.20,.008,.008),.2,0.,1.);
  float halo=exp(-max(-B.b,0.)*85.)*ln; sEmi+=vec3(1.,.022,.012)*hot*(ba+halo*.10);
  // headlight: a lens over a dark bowl with four points and a projector, seen in parallax
  vec3 q=p-${v3(LAMP.c)}; vec2 l=vec2(dot(q,${v3(LAMP.u)})/${f(LAMP.a)},dot(q,${v3(LAMP.v)})/${f(LAMP.b)}); float r=length(l), rd=(1.-r)*${f(LAMP.a)};
  float zone=step(1.4,p.z)*step(.45,p.x)*step(.5,p.y)*shell;
  sTilt+=zone*(cv(rd+.016)-cv(rd))*vec3(sx*l.x*.0,-.18,.0);
  float lens=cv(rd)*zone, bowl=cv(rd-.009)*zone; put(lens,vec3(.003),.3,0.,.5);
  if(zone>.5&&rd>-.02){
    vec3 N=${v3(lampX.n)}, Vr=normalize(V-N*.55), h=q+Vr*(.052/max(-dot(Vr,N),.25));
    vec2 m=vec2(dot(h,${v3(lampX.e)}),dot(h,${v3(lampX.g)})); float a2=aa*1.2;
    float rim2=smoothstep(.0,.05,rd); vec3 c=mix(vec3(.030,.033,.040),vec3(.006,.007,.009),rim2);
    c+=vec3(.05,.055,.065)*smoothstep(a2,0.,abs(length(vec2(dot(h,${v3(LAMP.u)})/${f(LAMP.a)},dot(h,${v3(LAMP.v)})/${f(LAMP.b)}))-.80)*.12-.0012);
    vec2 g=abs(m-vec2(.004,.012))-vec2(.047,.062); float d4=length(max(abs(g)-vec2(.0045,.0065),0.))-.0085; // four points
    float ring=smoothstep(a2,0.,abs(d4-.004)-.0014), core=smoothstep(a2,-a2,d4);
    float pj=length((m-vec2(.004,.012))*vec2(1.,.82))-.027, pr=smoothstep(a2,0.,abs(pj)-.0022), pc=smoothstep(a2,-a2,pj);
    c=mix(c,vec3(.004,.006,.011),pc); c+=vec3(.16,.17,.19)*(ring+pr*.8); c=mix(c,vec3(.10,.105,.115),core);
    put(bowl,c,.03,0.,1.);
    vec3 wh=vec3(1.,.96,.90);
    float gl=exp(-max(d4,0.)*70.)*.10; sEmi+=bowl*wh*(uLamp.x*(12.*core+gl*4.)+(uLamp.x*.7+uLamp.z*14.)*(pc*(.35+.65*smoothstep(0.,-.02,pj)))+uLamp.z*exp(-max(pj,0.)*30.)*1.2);
  }
  // underside and the parts that never catch light
  float low=max(step(n.y,-.55),smoothstep(.150,.130,p.y))*shell; put(low,vec3(.004),.9,0.,0.);
  // wheel arches: the edge fades to black, then the sheet is cut
  float f1=p.z>0.?1.:-1.; vec2 a=p.zy-vec2(f1*${f(AXLE)},f1>0.?.352:.360); a.y=max(a.y,0.); float R=f1>0.?.382:.398, ad=(length(a)-R)*f(p.x);
  if(shell>.5&&p.x>.52&&p.y<.80){ float e=length(a)-R; if(e<-aa*1.2)discard; sTilt+=vec3(-sx*.55,-normalize(a+1e-5).y*.35,-normalize(a+1e-5).x*.35)*smoothstep(.013,.004,e); put(clamp(.5-e/aa,0.,1.),vec3(.001),1.,0.,0.); }
}
`.replace(', ad=(length(a)-R)*f(p.x)', '');

function bodyMaterial(paint, lamp) {
  const m = new THREE.MeshPhysicalMaterial({ color: paint, roughness: .34, clearcoat: 1, clearcoatRoughness: .025 });
  m.onBeforeCompile = s => {
    s.uniforms.uAtlas = { value: shared.atlas }; s.uniforms.uLamp = { value: lamp };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float part; varying vec3 vP; varying vec3 vN0; varying vec3 vEye; varying float vPart;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position; vN0=normal; vPart=part; vEye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + BODY_FRAG)
      .replace('#include <color_fragment>', '#include <color_fragment>\ncarSurface(diffuseColor.rgb); diffuseColor.rgb=sCol;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=sRo;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=sMe;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+normalMatrix*sTilt);')
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\nclearcoatNormal=normal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=sEmi;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat*=sCc;');
  };
  return m;
}
// Everything else: colour, roughness and metalness come from the vertices, so one material covers rubber, carbon and metal.
function partMaterial(tint) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = s => {
    s.uniforms.uTint = { value: tint };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rmt; varying vec3 vRmt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRmt=rmt;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRmt; uniform vec3 uTint;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=mix(vec3(1.),uTint,vRmt.z);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vRmt.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vRmt.y;');
  };
  return m;
}

// ---------------------------------------------------------------- hard parts
const BLACK = { c: [.012, .0125, .0135], r: .5, m: 0 }, CARBON = { c: [.014, .015, .017], r: .34, m: 0 }, VOID = { c: [.0015, .0015, .002], r: 1, m: 0 }, RUBBER = { c: [.011, .011, .012], r: .82, m: 0 };
class Bag { // collects triangles with their finish
  constructor() { this.p = []; this.n = []; this.c = []; this.f = []; }
  add(g, fin, map, flat = false) {
    g = g.index ? g.toNonIndexed() : g; const P = g.attributes.position, N = g.attributes.normal, v = new THREE.Vector3(), t = [];
    for (let i = 0; i < P.count; i += 3) {
      t.length = 0; for (let k = 0; k < 3; k++) { v.fromBufferAttribute(P, i + k); if (map) map(v); t.push(v.clone()); }
      const fn = t[1].clone().sub(t[0]).cross(t[2].clone().sub(t[0])); if (fn.lengthSq() < 1e-16) continue; fn.normalize();
      for (let k = 0; k < 3; k++) { this.p.push(t[k].x, t[k].y, t[k].z); if (flat || map || !N) this.n.push(fn.x, fn.y, fn.z); else this.n.push(N.getX(i + k), N.getY(i + k), N.getZ(i + k)); const c = typeof fin === 'function' ? fin(t[k], fn) : fin; this.c.push(...c.c); this.f.push(c.r, c.m, c.t || 0); }
    }
    return this;
  }
  both(g, fin, flat) { // the same part on the other side of the car
    this.add(g, fin, null, flat); const q = g.index ? g.toNonIndexed() : g.clone(), P = q.attributes.position, N = q.attributes.normal;
    for (let i = 0; i < P.count; i++) { P.setX(i, -P.getX(i)); if (N) N.setX(i, -N.getX(i)); }
    for (let i = 0; i < P.count; i += 3) for (const A of [P, N]) if (A) for (let k = 0; k < 3; k++) { const s = A.getComponent(i + 1, k); A.setComponent(i + 1, k, A.getComponent(i + 2, k)); A.setComponent(i + 2, k, s); }
    return this.add(q, fin, null, flat);
  }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('rmt', new THREE.Float32BufferAttribute(this.f, 3)); return g;
  }
}
// A sheet of points. Repeat a row to get a crease there. wrapU and wrapV close the sheet on itself.
function sheet(rows, { wrapU = false, wrapV = false, flip = false } = {}) {
  const nv = rows.length, nu = rows[0].length, pos = rows.flat(2), idx = [], same = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]) < 1e-7;
  for (let j = 0; j < (wrapV ? nv : nv - 1); j++) for (let i = 0; i < (wrapU ? nu : nu - 1); i++) {
    const a = j * nu + i, b = j * nu + (i + 1) % nu, c = ((j + 1) % nv) * nu + i, d = ((j + 1) % nv) * nu + (i + 1) % nu;
    for (const [q, r, s] of [[a, c, b], [b, c, d]]) if (!same(q, r) && !same(r, s) && !same(s, q)) flip ? idx.push(q, s, r) : idx.push(q, r, s);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// Turn a profile of [along x, radius] about the X axis.
const lathe = (prof, n, flip) => sheet(prof.map(([x, r]) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return [x, Math.cos(a) * r, Math.sin(a) * r]; })), { wrapU: true, flip });
// Cut a plate from an outline of [z, y], standing at x and t thick. x may be a function of z and y.
function plate(outline, x, t, holes = [], bevel = .003) {
  const s = new THREE.Shape(outline.map(p => new THREE.Vector2(p[0], p[1]))); for (const h of holes) s.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
  const g = new THREE.ExtrudeGeometry(s, { depth: t - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, 0, bevel - t / 2); const P = g.attributes.position, fx = typeof x === 'function' ? x : () => x;
  for (let i = 0; i < P.count; i += 3) { const v = [0, 1, 2].map(k => [P.getX(i + k), P.getY(i + k), P.getZ(i + k)]); [0, 2, 1].forEach((k, o) => { const [z, y, e] = v[k]; P.setXYZ(i + o, fx(z, y) + e, y, z); }); }
  g.computeVertexNormals(); return g;
}
const flank = (y, z) => { let a = .3, b = 1.3; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; field(m, y, z) < 0 ? a = m : b = m; } return a; };

function buildTrim() {
  const B = new Bag();
  // front splitter: a thin lip that follows the bumper and runs back to the wheels
  const lipZ = x => 2.274 - .27 * Math.pow(x / .80, 4.4), lip = []; for (let i = 0; i <= 12; i++) { const x = .82 * i / 12; lip.push([x, lipZ(x)]); } lip.push([.872, 1.885], [.915, 1.75], [.938, 1.60]);
  const LY = [[.165, -.075], [.134, 0], [.134, 0], [.112, .001], [.112, .001], [.104, -.045]];
  B.both(sheet(LY.map(([y, o]) => lip.map(([x, z], i) => { const k = i / (lip.length - 1); return [x + (i > 11 ? o * .8 : 0), y, z + (i < 14 ? o : o * .3)]; })), { flip: false }), BLACK);
  B.both(sheet([lip.map(([x, z]) => [x, .107, z - .02]), lip.map(([x]) => [x, .118, 1.62])], {}), VOID);
  // upright blades before and behind the wheels
  B.both(plate([[1.672, .502], [1.566, .508], [1.578, .36], [1.596, .115], [1.79, .112], [1.735, .30]], z => .930 - .08 * (z - 1.566), .018), BLACK, true);
  B.both(plate([[.888, .536], [.775, .528], [.735, .45], [.708, .37], [.652, .128], [.842, .126], [.846, .34]], (z, y) => .938 - .10 * Math.max(.80 - z, 0), .020), BLACK, true);
  B.both(plate([[-1.585, .572], [-1.690, .576], [-1.735, .47], [-1.80, .25], [-1.845, .185], [-1.655, .172], [-1.632, .36]], z => .948 - .16 * (-1.585 - z), .020), BLACK, true);
  // sills
  const sill = z => { const k = sstep(.55, .70, z), e = sstep(-.45, -.85, z), o = .905 + .022 * k + .034 * e; return [[.80, .222], [o - .035, .212 - .01 * e], [o - .035, .212 - .01 * e], [o + .012, .172], [o + .014, .150], [o + .014, .150], [o - .02, .128], [.72, .126]].map(([x, y]) => [x, y, z]); };
  B.both(sheet([.70, .55, .30, 0, -.30, -.55, -.72, -.845].map(sill), { flip: true }), BLACK);
  B.both(sheet([sill(-.845), sill(-.845).map(() => [.78, .16, -.845])], { flip: true }), BLACK, true);
  // wheel tubs, so nobody sees through the car
  for (const [z, y, r, i] of [[AXLE, .352, .405, .40], [-AXLE, .360, .420, .42]]) {
    const arc = (x, k) => Array.from({ length: 19 }, (_, j) => { const a = -.62 + j / 18 * (Math.PI + 1.24); return [x, y + Math.sin(a) * r * k, z + Math.cos(a) * r * k]; });
    B.both(sheet([arc(.90, 1), arc(i, 1), arc(i, 1), arc(i, .02)]), VOID);
  }
  // underbody
  B.add(sheet([[-2.12, .60], [-1.6, .70], [-.8, .80], [.7, .80], [1.55, .72], [2.05, .60]].map(([z, x]) => [[-x, .120, z], [x, .120, z]]), { flip: true }), VOID);
  const bay = [[-2.10, .150, .64], [-2.00, .150, .70], [-2.00, .150, .70], [-2.06, .385, .70], [-2.06, .385, .70], [-2.15, .385, .68], [-2.235, .385, .55]]; // dark space behind the diffuser opening
  for (const e of [0, 1]) B.add(sheet(bay.map(([z, y, x]) => [[-x, y, z], [x, y, z]]), { flip: !!e }), VOID);
  for (const flip of [false, true]) B.both(sheet([[[.695, .15, -2.0], [.695, .15, -2.05]], [[.695, .385, -2.0], [.695, .385, -2.14]]], { flip }), VOID);
  // rear diffuser: fins, a lower blade and twin central tailpipes
  for (const x of [.155, .275, .395, .515]) B.both(plate([[-2.05, .13], [-2.06, .30], [-2.292 + x * .05, .325 - x * .06], [-2.272 + x * .10, .205], [-2.20, .150]], x, .010, [], .002), BLACK, true);
  const dz = x => 2.262 - .20 * Math.pow(x / .74, 5), dl = []; for (let i = 0; i <= 8; i++) dl.push([.74 * i / 8, dz(.74 * i / 8)]);
  B.both(sheet([[.196, -.10], [.196, .004], [.196, .004], [.176, .006], [.176, .006], [.160, -.12]].map(([y, o]) => dl.map(([x, z]) => [x, y + .02 * Math.pow(x / .74, 3), -(z + o)])), { flip: true }), BLACK);
  const pipe = [[.10, .049], [-.004, .049], [-.004, .049], [-.010, .0465], [-.006, .043], [-.006, .043], [.09, .042]];
  B.both(lathe(pipe, 20, false).rotateY(-Math.PI / 2).translate(.056, .300, -2.282), v => ({ c: Math.hypot(Math.abs(v.x) - .056, v.y - .3) < .0445 ? [.02, .018, .017] : [.42, .39, .36], r: .28, m: 1 }));
  B.both(lathe([[.0, .0], [.0, .046]], 16, true).rotateY(-Math.PI / 2).translate(.056, .300, -2.21), VOID);
  // roof fins at the back of the carbon roof
  B.both(plate([[-.40, 1.262], [-.62, 1.262], [-.86, 1.222], [-.86, 1.19], [-.40, 1.19]], z => .463 + .03 * (z + .4), .016), CARBON, true);
  // nostrils: a raised inner flap
  const bn = (x, z) => { let a = .4, b = 1.1; for (let i = 0; i < 20; i++) { const m = (a + b) / 2; field(x, m, z) < 0 ? a = m : b = m; } return a; };
  const FL = [[1.90, .150, .002], [1.78, .165, .010], [1.64, .182, .020], [1.52, .196, .026], [1.45, .186, .012]];
  B.both(sheet([[-.040, 0], [-.006, 1], [-.006, 1], [.006, .85], [.006, .85], [.012, -1.2]].map(([o, k]) => FL.map(([z, x, h]) => [x + o, bn(x + o, z) + h * k + .001, z])), { flip: true }), CARBON);
  // ---- the wing: main plane, flap, end plates and two swan necks over the top
  const foil = (z0, y0, z1, y1, th, camber, n = 9) => { const r = [], dx = z1 - z0, dy = y1 - y0, c = Math.hypot(dx, dy), nx = -dy / c, ny = dx / c; // lower side first
    for (const s of [-1, 1]) for (let i = 0; i <= n; i++) { const u = s < 0 ? 1 - i / n : i / n, t = u * u * (3 - 2 * u) * .5 + u * .5, h = th * 2.9 * (.2969 * Math.sqrt(t) - .126 * t - .3516 * t * t + .2843 * t * t * t - .1036 * t ** 4) , m = -camber * 4 * t * (1 - t); r.push([z0 + dx * t + nx * -(m + s * h), y0 + dy * t + ny * -(m + s * h) * -1]); } return r; };
  const span = [-.852, -.70, -.45, -.2, 0, .2, .45, .70, .852];
  const wing = (z0, y0, z1, y1, th, cam, fin) => B.add(sheet(span.map(x => { const k = Math.pow(Math.abs(x) / .85, 3) * .012; return foil(z0, y0 - k, z1, y1 - k * .4, th, cam).map(([z, y]) => [x, y, z]); }), { wrapU: true }), fin);
  wing(-1.812, 1.228, -2.082, 1.260, .034, .020, CARBON);
  wing(-2.040, 1.274, -2.238, 1.346, .018, .016, CARBON);
  B.both(plate([[-1.744, 1.134], [-1.766, 1.19], [-1.800, 1.262], [-1.822, 1.300], [-1.852, 1.312], [-2.226, 1.352], [-2.240, 1.340], [-2.238, 1.282], [-2.200, 1.238], [-2.100, 1.182], [-2.000, 1.154], [-1.900, 1.142]], .857, .012), BLACK, true);
  const neck = [[-1.640, .960], [-1.655, 1.000], [-1.752, 1.224], [-1.778, 1.268], [-1.805, 1.297], [-1.842, 1.316], [-1.916, 1.332], [-2.060, 1.333], [-2.140, 1.318], [-2.138, 1.295], [-2.050, 1.268], [-1.930, 1.250], [-1.880, 1.244], [-1.856, 1.236], [-1.842, 1.212], [-1.850, 1.10], [-1.882, .930], [-1.875, .880], [-1.640, .930]];
  B.both(plate(neck, (z, y) => .322 - .02 * sstep(1.2, .95, y) * 0, .017, [[[-1.740, .985], [-1.806, 1.150], [-1.814, 1.150], [-1.836, .960]]]), BLACK, true);
  // door mirrors: carbon shell over a dark glass
  const ms = [[.795, .30], [.82, .62], [.86, .86], [.92, 1], [.975, .93], [1.005, .66], [1.014, .28]].map(([x, k]) => Array.from({ length: 14 }, (_, i) => { const a = i / 14 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), sq = e => Math.sign(e) * Math.pow(Math.abs(e), .75); return [x, .927 + .012 * (x - .9) / .1 + sq(s) * .060 * k, .300 + (c > 0 ? c * .125 : sq(c) * .055) * k - .22 * (x - .9)]; }));
  B.both(sheet(ms, { wrapU: true, flip: false }), v => v.y > .905 ? CARBON : BLACK); for (const e of [0, 6]) B.both(sheet([ms[e], ms[e].map(() => [ms[e][0][0] + (e ? .004 : -.004), .927, .30])], { wrapU: true, flip: !!e === false }), CARBON);
  const arm = [[.80, .800, .43, .034, .022], [.83, .845, .40, .030, .018], [.862, .885, .35, .034, .016]].map(([x, y, z, a, b]) => Array.from({ length: 8 }, (_, i) => { const t = i / 8 * Math.PI * 2; return [x + Math.cos(t) * b * .4, y + Math.cos(t) * b * -.6, z + Math.sin(t) * a]; }));
  B.both(sheet(arm, { wrapU: true, flip: false }), BLACK);
  // door handles
  B.both(sheet([[-.080, .2], [-.055, .9], [0, 1.1], [.055, .9], [.080, .2]].map(([o, k]) => { const z = -.36 + o, y = .702 - o * .10; return [[-.012, -.003], [0, .016], [.010, .013], [.012, -.003]].map(([u, w]) => [flank(y + u, z) + w * k, y + u, z]); }), { flip: true }), { c: [1, 1, 1], r: .3, m: 0, t: 1 });
  return B.build();
}
// Painted parts that belong to the body mesh: the ducktail under the wing
function ducktail() {
  const xs = []; for (let i = -10; i <= 10; i++) xs.push(i / 10 * .56);
  const k = x => 1 - Math.pow(Math.abs(x) / .56, 5), bow = x => .105 * Math.pow(Math.abs(x) / .56, 3);
  return sheet([[-1.90, .905, .0], [-2.02, .906, .3], [-2.12, .908, .8], [-2.20, .920, 1], [-2.243, .934, 1], [-2.243, .934, 1], [-2.247, .925, 1], [-2.247, .925, 1], [-2.185, .866, 1], [-2.15, .835, 1]]
    .map(([z, y, e]) => xs.map(x => { const Z = z + bow(x), low = Math.min(roof(Z), y) - .02; return [x, low + (y - low) * (e ? k(x) : 0) - .012 * (1 - k(x)), Z]; })), {});
}
function buildBody() {
  const a = shell(168, 58), b = ducktail(), n = a.attributes.position.count, m = b.attributes.position.count, g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal']) { const o = new Float32Array((n + m) * 3); o.set(a.attributes[k].array); o.set(b.attributes[k].array, n * 3); g.setAttribute(k, new THREE.BufferAttribute(o, 3)); }
  g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(n + m).fill(1, n), 1)); g.setIndex([...a.index.array, ...Array.from(b.index.array, i => i + n)]); return g;
}
function buildWheel({ R, w, rim, dish }) { // turns about X, outer face toward +X
  const B = new Bag(), h = w / 2, TINT = { c: [1, 1, 1], r: .30, m: .75, t: 1 }, DIM = { c: [.035, .035, .035], r: .6, m: .4, t: 1 };
  B.add(lathe([[h - .016, rim - .002], [h - .003, rim + .012], [h + .002, (rim + R) / 2], [h - .008, R - .016], [h - .026, R - .003], [h - .07, R], [-h + .07, R], [-h + .026, R - .003], [-h, (rim + R) / 2], [-h + .016, rim]], 40, false), RUBBER);
  B.add(lathe([[h - .017, rim + .001], [h - .008, rim - .001], [h - .008, rim - .001], [h - .008, rim - .010], [h - .008, rim - .010], [h - .030, rim - .019]], 40, true), TINT);
  B.add(lathe([[h - .030, rim - .019], [h - .10, rim - .030], [-h + .01, rim - .022]], 28, true), DIM);
  const hx = h - dish, face = (r) => { const k = sstep(.05, rim - .015, r); return hx + (h - .022 - hx) * Math.pow(k, 1.15); };
  for (let s = 0; s < 5; s++) for (const d of [-1, 1]) { // five pairs of slim spokes
    const a0 = Math.PI / 2 + s / 5 * Math.PI * 2, st = [[.040, .03, .040], [.075, .055, .030], [.105, .145, .023], [.155, .250, .0185], [.215, .315, .0185], [rim - .008, .340, .026]];
    B.add(sheet(st.map(([r, off, wd]) => { const a = a0 + d * off, x = face(r), c = Math.cos(a), q = Math.sin(a), y = (u, e) => [x + e, q * r + c * u, c * r - q * u]; return [y(-wd * .30, 0), y(wd * .30, 0), y(wd * .5, -.009), y(wd * .42, -.036), y(-wd * .42, -.036), y(-wd * .5, -.009)]; }), { wrapU: true, flip: true }), TINT, null, true);
  }
  B.add(lathe([[hx + .004, .034], [hx + .002, .050], [hx - .006, .064], [hx - .030, .068]], 20, false), TINT);
  B.add(lathe([[hx + .022, .001], [hx + .022, .020], [hx + .022, .020], [hx + .014, .024], [hx + .024, .034], [hx + .024, .034], [hx - .004, .036]], 12, false), { c: [.02, .02, .022], r: .35, m: .5 });
  return B.build();
}
function buildBrake() { // disc and caliper: steers but does not spin. The caliper sits toward -Z.
  const B = new Bag(), STEEL = { c: [.20, .195, .19], r: .42, m: .9 }, HAT = { c: [.02, .02, .022], r: .6, m: .4 }, YEL = { c: [.86, .52, .0], r: .38, m: 0 };
  B.add(lathe([[.030, .112], [.030, .205], [.030, .205], [-.004, .205]], 32, false), STEEL); B.add(lathe([[.050, .0], [.050, .085], [.030, .113]], 20, false), HAT);
  const arc = [], q = [[-.028, .125], [.058, .125], [.066, .135], [.066, .205], [.052, .222], [-.028, .222]]; for (let i = 0; i <= 8; i++) { const a = Math.PI + (i / 8 - .5) * 1.25; arc.push(q.map(([x, r]) => [x, Math.sin(a) * r, Math.cos(a) * r])); }
  B.add(sheet(arc, { wrapU: true, flip: false }), YEL, null, true); for (const e of [0, 8]) B.add(sheet([arc[e], arc[e].map(() => [.02, Math.sin(Math.PI + (e / 8 - .5) * 1.25) * .17, Math.cos(Math.PI + (e / 8 - .5) * 1.25) * .17])], { wrapU: true, flip: e !== 0 ? false : true }), YEL, null, true);
  return B.build();
}

// ---------------------------------------------------------------- the car
const FRONT = { x: .792, R: .350, w: .275, rim: .274, dish: .040 }, REAR = { x: .772, R: .367, w: .325, rim: .294, dish: .085 };
let shared = null, users = 0; // geometry and atlas are the same for every car

export function createCar({ paint = '#4fbf26', wheels = '#b08d57' } = {}) {
  shared ??= { atlas: drawAtlas(), body: buildBody(), trim: buildTrim(), front: buildWheel(FRONT), rear: buildWheel(REAR), brake: buildBrake() }; users++;
  const lamp = new THREE.Vector3(), bodyM = bodyMaterial(paint, lamp), tint = new THREE.Color(wheels), partM = partMaterial(tint), trimM = partMaterial(new THREE.Color(paint));
  // group > sprung (pivot 0.3 m above the ground) > body and trim. The wheels hang on the group, so they stay on the ground.
  const group = new THREE.Group(), sprung = new THREE.Group(), PIVOT = .3; group.add(sprung);
  const body = new THREE.Mesh(shared.body, bodyM), trim = new THREE.Mesh(shared.trim, trimM); body.position.y = trim.position.y = -PIVOT; sprung.add(body, trim);
  const wf = new THREE.InstancedMesh(shared.front, partM, 2), wr = new THREE.InstancedMesh(shared.rear, partM, 2), br = new THREE.InstancedMesh(shared.brake, partM, 4); group.add(wf, wr, br);
  const st = { steer: 0, spinF: 0, spinR: 0, roll: 0, pitch: 0, heave: 0, brake: 0, lights: 0, flash: 0 };
  const M = new THREE.Matrix4(), Q = new THREE.Matrix4(), place = (mesh, i, W, side, z, steer, spin, half) => {
    M.makeRotationY(-steer).multiply(Q.makeRotationX(spin)); if (side < 0) M.multiply(half); M.setPosition(W.x * side, W.R, z); mesh.setMatrixAt(i, M); };
  const HY = new THREE.Matrix4().makeRotationY(Math.PI), HZ = new THREE.Matrix4().makeRotationZ(Math.PI), UP = Math.PI;
  function apply() {
    sprung.position.y = PIVOT + st.heave; sprung.rotation.set(st.pitch, 0, st.roll);
    for (const [i, s] of [[0, 1], [1, -1]]) {
      place(wf, i, FRONT, s, AXLE, st.steer, st.spinF, HY); place(wr, i, REAR, s, -AXLE, 0, st.spinR, HY);
      place(br, i, FRONT, s, AXLE, st.steer, 0, HZ); place(br, i + 2, REAR, s, -AXLE, 0, UP, HZ);
    }
    wf.instanceMatrix.needsUpdate = wr.instanceMatrix.needsUpdate = br.instanceMatrix.needsUpdate = true;
    lamp.set(st.lights, st.brake, st.flash);
  }
  apply(); for (const m of [wf, wr, br]) { m.computeBoundingSphere(); m.boundingSphere.radius += .1; }
  const V = (x, y, z) => new THREE.Vector3(x, y, z), L = LAMP.c, wx = FRONT.x, rx = REAR.x;
  let gone = false;
  return {
    group,
    // steer: + turns toward the car's right (-X). pitch: + drops the nose. roll: + leans onto the right side. All radians, heave in metres.
    set(s) { for (const k in s) if (k in st) st[k] = s[k]; apply(); },
    anchors: { nose: V(0, .35, 2.275), headL: V(L[0], L[1], L[2]), headR: V(-L[0], L[1], L[2]), tailL: V(.74, .785, -2.02), tailR: V(-.74, .785, -2.02), exhaust: V(0, .30, -2.30), wheels: [V(wx, 0, AXLE), V(-wx, 0, AXLE), V(rx, 0, -AXLE), V(-rx, 0, -AXLE)] },
    dispose() { // safe to call twice: the other car may still use the shared shapes
      if (gone) return; gone = true; group.removeFromParent(); bodyM.dispose(); partM.dispose(); trimM.dispose(); wf.dispose(); wr.dispose(); br.dispose();
      if (--users === 0) { for (const k in shared) shared[k].dispose(); shared = null; }
    },
  };
}
