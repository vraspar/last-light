// Set pieces: the chalet with its 1984 party, and the robin with the mistletoe.
// Metres, Y up. Everything is generated here, no assets.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const { clamp, lerp, smoothstep } = THREE.MathUtils;

function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth value noise, used for snow lumps.
function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), fx), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), fx), fy);
}

// ---------------------------------------------------------------- geometry

// Collects vertices with colour and a material id, so a whole prop is one draw call.
class Builder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.mat = [];
    this.idx = [];
  }

  get count() {
    return this.mat.length;
  }

  vertex(p, n, c, m) {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.col.push(c.r, c.g, c.b);
    this.mat.push(m);
    return this.count - 1;
  }

  // fn(u, v) -> [x, y, z]; front faces where d/du x d/dv points at the viewer.
  grid(nu, nv, fn, c, m, { flip = false, wrapU = false } = {}) {
    const base = this.count, w = nu + 1, P = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(fn(i / nu, j / nv));
    const N = P.map(() => [0, 0, 0]);
    const tris = [];
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * w + i, b = a + 1, d = a + w, e = d + 1;
        if (flip) tris.push([a, d, b], [b, d, e]);
        else tris.push([a, b, d], [b, e, d]);
      }
    }
    for (const [a, b, d] of tris) {
      const A = P[a], B = P[b], D = P[d];
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
      const vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (const k of [a, b, d]) for (let q = 0; q < 3; q++) N[k][q] += n[q];
    }
    if (wrapU) {
      for (let j = 0; j <= nv; j++) {
        const a = N[j * w], b = N[j * w + nu];
        for (let q = 0; q < 3; q++) a[q] = b[q] = a[q] + b[q];
      }
    }
    P.forEach((p, k) => {
      const n = N[k], l = Math.hypot(n[0], n[1], n[2]) || 1;
      this.vertex(p, [n[0] / l, n[1] / l, n[2] / l], typeof c === 'function' ? c(p) : c, m);
    });
    for (const t of tris) this.idx.push(base + t[0], base + t[1], base + t[2]);
  }

  // Axis-aligned box, optionally turned by an Euler rotation about its centre.
  box(cx, cy, cz, sx, sy, sz, c, m, { rot = null, seg = 1.2, skip = '' } = {}) {
    const q = rot && new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot));
    const v = new THREE.Vector3();
    const put = (x, y, z) => {
      v.set(x * sx * 0.5, y * sy * 0.5, z * sz * 0.5);
      if (q) v.applyQuaternion(q);
      return [cx + v.x, cy + v.y, cz + v.z];
    };
    const n = (s) => Math.max(1, Math.round(s / seg));
    const faces = {
      F: [sx, sy, (u, w) => put(2 * u - 1, 2 * w - 1, 1)],
      B: [sx, sy, (u, w) => put(1 - 2 * u, 2 * w - 1, -1)],
      R: [sz, sy, (u, w) => put(1, 2 * w - 1, 1 - 2 * u)],
      L: [sz, sy, (u, w) => put(-1, 2 * w - 1, 2 * u - 1)],
      T: [sx, sz, (u, w) => put(2 * u - 1, 1, 1 - 2 * w)],
      D: [sx, sz, (u, w) => put(2 * u - 1, -1, 2 * w - 1)],
    };
    for (const k in faces) if (!skip.includes(k)) this.grid(n(faces[k][0]), n(faces[k][1]), faces[k][2], c, m);
  }

  // Tapered round bar from a to b, with optional caps.
  bar(a, b, r0, r1, sides, c, m, capColor = null) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const d = B.clone().sub(A).normalize();
    const s = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize();
    const t = d.clone().cross(s);
    const ring = (k, r, o) => {
      const x = Math.cos(k * TAU) * r, y = Math.sin(k * TAU) * r;
      return [o.x + s.x * x + t.x * y, o.y + s.y * x + t.y * y, o.z + s.z * x + t.z * y];
    };
    this.grid(sides, 1, (u, v) => ring(u, v ? r1 : r0, v ? B : A), c, m, { wrapU: true });
    if (capColor) {
      for (const [o, r, sign] of [[A, r0, -1], [B, r1, 1]]) {
        const n = [d.x * sign, d.y * sign, d.z * sign];
        const mid = this.vertex([o.x, o.y, o.z], n, capColor, m);
        const first = this.count;
        for (let k = 0; k < sides; k++) this.vertex(ring(k / sides, r, o), n, capColor, m);
        for (let k = 0; k < sides; k++) {
          const i = first + k, j = first + ((k + 1) % sides);
          if (sign > 0) this.idx.push(mid, i, j);
          else this.idx.push(mid, j, i);
        }
      }
    }
  }

  // A soft pillow of snow on top of a rectangle.
  pillow(cx, y, cz, w, d, h, c, m, { nu = 8, nv = 5, seed = 0, drop = 0.04 } = {}) {
    const ease = (t) => 0.5 - 0.5 * Math.cos(t * Math.PI);
    this.grid(nu, nv, (u, v) => {
      const a = 2 * ease(u) - 1, b = 1 - 2 * ease(v);
      const f = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(a), 6)), 0.5) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(b), 4)), 0.5);
      const lump = 0.75 + 0.5 * noise2(cx * 3 + a * w * 1.3 + seed, cz * 3 + b * d * 2);
      return [cx + a * w * 0.5, y - drop + f * h * lump, cz + b * d * 0.5];
    }, c, m);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.mat, 1));
    g.setIndex(this.idx);
    return g;
  }
}

const rgb = (r, g, b) => new THREE.Color(r, g, b);

const GLSL_NOISE = /* glsl */ `
  float h11(float p){ return fract(sin(p*127.1)*43758.5453); }
  float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float n21(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
`;

// Adds object-space detail to a standard material, so it keeps fog, tone mapping and image-based light.
function detail(name, material, uniforms, { attributes = '', varyings = '', vertex = '', pars = '', color = '', rough = '', normal = '', emissive = '', ao = '' }) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${attributes}\n${varyings}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${varyings}\n${GLSL_NOISE}\n${pars}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${emissive}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${ao}`);
  };
  // The hook's source text is the same for every material here, so three needs a name to tell the programs apart.
  material.customProgramCacheKey = () => 'props-' + name;
  return material;
}

// ------------------------------------------------------------------- cabin

// Material ids inside the merged cabin mesh.
const SIDING = 0, WOOD = 1, STONE = 2, SNOW = 3, PAINT = 4, ICE = 5;

const HALF_W = 6, FRONT = 4.5, BACK = -4.5;
const RIDGE = 8.55, PITCH = 0.42, EAVE_X = 7.55, ROOF_FRONT = 6.3, ROOF_BACK = -5.5;
const FLOOR = 0.72, BALCONY_Y = 3.78, BALCONY_Z = 5.95;
const TREE = { x: 11.6, z: 3.2, h: 9 };
const roofY = (x) => RIDGE - PITCH * Math.abs(x);

// Warm light colours, linear.
const BULB = rgb(1, 0.52, 0.17);
const GLOW = rgb(1, 0.46, 0.14);

// Openings. face: which wall; kind: 0 party, 1 bedroom, 2 door glass.
const OPENINGS = [
  { face: 'front', x: -3.6, y: 2.32, w: 3.9, h: 2.0, kind: 0 },
  { face: 'front', x: 0.72, y: 2.32, w: 3.9, h: 2.0, kind: 0 },
  { face: 'front', x: -4.55, y: 5.18, w: 1.25, h: 1.25, kind: 1 },
  { face: 'front', x: -2.25, y: 5.3, w: 1.25, h: 1.45, kind: 1 },
  { face: 'front', x: 0, y: 5.0, w: 1.5, h: 2.1, kind: 1 },
  { face: 'front', x: 2.25, y: 5.3, w: 1.25, h: 1.45, kind: 1 },
  { face: 'front', x: 4.55, y: 5.18, w: 1.25, h: 1.25, kind: 1 },
  { face: 'front', x: 0, y: 7.12, w: 1.5, h: 0.95, kind: 1 },
  ...['right', 'left'].flatMap((face) =>
    [-2.6, 0, 2.6].flatMap((x) => [
      { face, x, y: 2.35, w: 1.5, h: 1.5, kind: 1 },
      { face, x, y: 4.95, w: 1.2, h: 1.2, kind: 1 },
    ])),
  { face: 'back', x: -2.4, y: 2.35, w: 1.5, h: 1.5, kind: 1 },
  { face: 'back', x: 2.4, y: 2.35, w: 1.5, h: 1.5, kind: 1 },
  { face: 'back', x: 0, y: 5.2, w: 1.5, h: 1.3, kind: 1 },
];
const FACES = {
  front: { n: [0, 0, 1], t: [1, 0, 0], at: FRONT },
  back: { n: [0, 0, -1], t: [-1, 0, 0], at: -BACK },
  right: { n: [1, 0, 0], t: [0, 0, -1], at: HALF_W },
  left: { n: [-1, 0, 0], t: [0, 0, 1], at: HALF_W },
};
// Local wall coordinates (along, up, out) to group space.
const onWall = (face, a, y, out) => {
  const f = FACES[face];
  return [f.t[0] * a + f.n[0] * (f.at + out), y, f.t[2] * a + f.n[2] * (f.at + out)];
};

const DOOR_X = 4.35;

// Snow around the house: drifts against the walls, a trodden path to the door, fading below y = 0 at the rim.
const rimAt = (x, z) => Math.hypot((x - 2) / 16.5, (z - 2.5) / 13);
function snowGround(x, z) {
  const dx = Math.max(Math.abs(x) - 6.1, 0), dz = Math.max(Math.abs(z) - 4.6, 0);
  const d = Math.hypot(dx, dz);
  const rim = smoothstep(rimAt(x, z), 0.62, 1);
  const treeD = Math.hypot(x - TREE.x, z - TREE.z);
  let y = 0.08 + 0.42 * Math.exp(-d / 1.1) + 0.22 * Math.exp(-treeD * treeD / 5) + 0.16 * (noise2(x * 0.45 + 9, z * 0.45) - 0.4) + 0.05 * noise2(x * 1.7, z * 1.7);
  if (z > FRONT) {
    const px = DOOR_X - 0.9 * smoothstep(z, 7, 15) + 0.25 * Math.sin(z * 0.8);
    const path = Math.exp(-Math.pow((x - px) / 0.62, 2));
    y -= path * (0.2 + 0.3 * Math.exp(-(z - FRONT) / 1.4));
    y += path * 0.06 * (noise2(x * 5, z * 5) - 0.5) + 0.07 * Math.exp(-Math.pow((Math.abs(x - px) - 0.95) / 0.3, 2));
  }
  // The path never cuts below the ground of the scene.
  y = Math.max(y, 0.05 + 0.04 * noise2(x * 5, z * 5));
  return y * (1 - rim) - 0.45 * rim;
}

function buildCabinSolid(rand) {
  const b = new Builder();
  const timber = rgb(0.135, 0.068, 0.036), beam = rgb(0.1, 0.05, 0.026), trim = rgb(0.2, 0.104, 0.052);
  const stone = rgb(0.23, 0.225, 0.23), snow = rgb(0.86, 0.89, 0.95), ice = rgb(0.62, 0.74, 0.86);
  const shutter = rgb(0.055, 0.15, 0.105);

  // Walls
  const gable = (face) => b.grid(24, 14, (u, v) => {
    const a = lerp(-HALF_W, HALF_W, u);
    return onWall(face, a, lerp(1, roofY(a), v), 0);
  }, timber, SIDING);
  gable('front');
  gable('back');
  for (const face of ['right', 'left']) {
    b.grid(12, 8, (u, v) => onWall(face, lerp(BACK, FRONT, u), lerp(1, roofY(HALF_W), v), 0), timber, SIDING);
  }
  b.box(0, 0.42, 0, HALF_W * 2 + 0.36, 1.24, FRONT * 2 + 0.36, stone, STONE, { seg: 0.7, skip: 'D' });
  // Log ends crossing at the corners
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let y = 1.2, k = 0; y < 5.7; y += 0.23, k++) {
    if (y > 3.45 && y < 3.95) continue;
    const l = 0.3 + rand() * 0.06;
    if (k % 2) b.box(sx * (HALF_W + l / 2), y, sz * (FRONT - 0.08), l, 0.2, 0.2, beam, WOOD, { seg: 9 });
    else b.box(sx * (HALF_W - 0.08), y, sz * (FRONT + l / 2), 0.2, 0.2, l, beam, WOOD, { seg: 9 });
  }
  b.box(0, 3.66, FRONT + 0.06, 12.3, 0.24, 0.16, beam, WOOD, { seg: 0.8 });

  // Roof boards, seen from below, with purlins and barge boards
  for (const s of [-1, 1]) {
    b.grid(12, 14, (u, v) => {
      const x = s * lerp(0, EAVE_X, u);
      return [x, roofY(x), lerp(ROOF_BACK, ROOF_FRONT, v)];
    }, trim, WOOD, { flip: s < 0 });
    for (const z of [ROOF_FRONT, ROOF_BACK]) {
      const out = z > 0 ? 0.07 : -0.07;
      b.grid(14, 1, (u, v) => {
        const x = s * lerp(0, EAVE_X + 0.05, u);
        return [x, roofY(x) + (v ? 0.24 : -0.17), z + out];
      }, trim, WOOD, { flip: s < 0 !== z < 0 });
      b.grid(14, 1, (u, v) => {
        const x = s * lerp(0, EAVE_X + 0.05, u);
        return [x, roofY(x) - 0.17, z + (v ? out : -out)];
      }, trim, WOOD, { flip: s < 0 !== z > 0 });
    }
    b.box(s * (EAVE_X + 0.02), roofY(EAVE_X) + 0.03, (ROOF_FRONT + ROOF_BACK) / 2, 0.08, 0.3, ROOF_FRONT - ROOF_BACK, trim, WOOD, { seg: 1 });
    for (let z = ROOF_BACK + 0.5; z < ROOF_FRONT; z += 0.9) {
      b.box(s * 6.75, roofY(6.75) - 0.09, z, 1.7, 0.16, 0.13, beam, WOOD, { rot: [0, 0, -s * Math.atan(PITCH)], seg: 9 });
    }
  }
  for (const x of [-5.9, -3, 0, 3, 5.9]) {
    b.box(x, roofY(x) - 0.19, FRONT + 0.85, 0.24, 0.3, 1.75, beam, WOOD, { seg: 0.9 });
    b.box(x, roofY(x) - 0.19, BACK - 0.45, 0.24, 0.3, 0.95, beam, WOOD, { seg: 9 });
    b.box(x, roofY(x) - 0.62, FRONT + 0.42, 0.16, 0.16, 1.05, beam, WOOD, { rot: [-0.78, 0, 0], seg: 9 });
  }

  // Snow load on the roof: thick, rounded, slightly uneven, hanging a little over the edges
  const roofSnow = (u, v) => {
    // ease() puts more vertices near the edges, where the roundness is.
    const ease = (t) => (t < 0.5 ? 0.5 * Math.pow(2 * t, 1.7) : 1 - 0.5 * Math.pow(2 - 2 * t, 1.7));
    const a = 2 * ease(u) - 1, c = ease(v);
    const zn = lerp(ROOF_BACK, ROOF_FRONT, c), xn = a * EAVE_X;
    const halfX = EAVE_X + 0.2 + 0.14 * (noise2(zn * 0.9, a > 0 ? 3 : 8) - 0.3);
    const z0 = ROOF_BACK - 0.15, z1 = ROOF_FRONT + 0.24 + 0.13 * (noise2(xn * 0.8, 17) - 0.3);
    const x = a * halfX, z = lerp(z1, z0, c);
    const edge = Math.min(halfX - Math.abs(x), (z1 - z) * 1.05, z - z0);
    const k = clamp(edge / 0.42, 0, 1);
    const round = Math.sqrt(Math.max(0, 1 - (1 - k) * (1 - k)));
    const depth = 0.66 + 0.16 * noise2(x * 0.55 + 4, z * 0.5) + 0.12 * smoothstep(Math.abs(x), 4.5, 7.2) + 0.05 * noise2(x * 2, z * 2);
    const base = RIDGE + 0.1 - PITCH * (Math.sqrt(x * x + 0.5) - 0.32);
    return [x, base - 0.04 - 0.1 * (1 - k) + depth * round, z];
  };
  b.grid(52, 34, roofSnow, snow, SNOW);
  // Underside of the lip, so the snow is closed from below
  for (const s of [-1, 1]) {
    b.grid(16, 1, (u, v) => {
      const x = s * lerp(0, EAVE_X + 0.24, u);
      return [x, roofY(x) + 0.2 - (v ? 0 : 0.02), v ? ROOF_FRONT + 0.3 : ROOF_FRONT];
    }, snow, SNOW, { flip: s > 0 });
  }

  // Chimney
  const cx = -2.7, cz = -0.9;
  b.box(cx, 9.0, cz, 1.05, 2.9, 0.95, stone, STONE, { seg: 0.6, skip: 'D' });
  b.box(cx, 10.5, cz, 1.3, 0.16, 1.2, stone, STONE, { skip: 'D' });
  for (const s of [-1, 1]) b.box(cx + s * 0.45, 10.72, cz, 0.16, 0.3, 0.8, stone, STONE);
  b.box(cx, 10.9, cz, 1.25, 0.1, 1.1, stone, STONE);
  b.pillow(cx, 10.95, cz, 1.36, 1.2, 0.34, snow, SNOW, { nu: 10, nv: 8 });

  // Window frames, sills, shutters
  for (const o of OPENINGS) {
    const side = o.face === 'right' || o.face === 'left';
    const put = (a, y, out, w, h, d, c, m) => {
      const p = onWall(o.face, a, y, out);
      b.box(p[0], p[1], p[2], side ? d : w, h, side ? w : d, c, m, { seg: 1.3 });
    };
    const party = o.kind === 0, f = party ? 0.15 : 0.1;
    put(o.x, o.y + o.h / 2 + f / 2, 0.07, o.w + f * 2, f, 0.16, trim, WOOD);
    put(o.x - o.w / 2 - f / 2, o.y, 0.07, f, o.h, 0.16, trim, WOOD);
    put(o.x + o.w / 2 + f / 2, o.y, 0.07, f, o.h, 0.16, trim, WOOD);
    if (party) put(o.x, o.y, 0.05, 0.09, o.h, 0.1, trim, WOOD);
    put(o.x, o.y - o.h / 2 - 0.06, 0.12, o.w + f * 2 + 0.1, 0.12, 0.28, trim, WOOD);
    const s = onWall(o.face, o.x, o.y - o.h / 2, 0.13);
    b.pillow(s[0], s[1], s[2], side ? 0.3 : o.w + 0.2, side ? o.w + 0.2 : 0.3, 0.12, snow, SNOW, { nu: party ? 14 : 6, nv: 4 });
    if (o.kind === 1 && o.y < 7) {
      const sw = 0.36;
      for (const q of [-1, 1]) {
        put(o.x + q * (o.w / 2 + 0.12 + sw / 2), o.y, 0.045, sw, o.h + 0.06, 0.07, shutter, PAINT);
        for (const e of [-0.32, 0.32]) put(o.x + q * (o.w / 2 + 0.12 + sw / 2), o.y + e * o.h, 0.095, sw, 0.07, 0.03, shutter.clone().multiplyScalar(1.5), PAINT);
      }
    }
  }

  // Balcony: floor, brackets, rail of carved boards
  b.box(0, BALCONY_Y - 0.09, (FRONT + BALCONY_Z) / 2, 13, 0.16, BALCONY_Z - FRONT, trim, WOOD, { seg: 0.7 });
  for (const x of [-6.1, -1.45, 2.95, 6.1]) {
    b.box(x, BALCONY_Y - 0.3, FRONT + 0.6, 0.2, 0.24, 1.3, beam, WOOD, { seg: 0.7 });
    b.box(x, BALCONY_Y - 0.72, FRONT + 0.36, 0.15, 0.15, 0.95, beam, WOOD, { rot: [-0.8, 0, 0], seg: 9 });
  }
  const railTop = BALCONY_Y + 0.98;
  b.box(0, railTop, BALCONY_Z - 0.05, 13.1, 0.11, 0.16, trim, WOOD, { seg: 0.8 });
  b.box(0, BALCONY_Y + 0.12, BALCONY_Z - 0.05, 13, 0.09, 0.09, trim, WOOD, { seg: 0.8 });
  b.pillow(0, railTop + 0.05, BALCONY_Z - 0.05, 13.2, 0.24, 0.15, snow, SNOW, { nu: 48, nv: 4 });
  for (const s of [-1, 1]) {
    b.box(s * 6.47, railTop, (FRONT + BALCONY_Z) / 2, 0.12, 0.11, BALCONY_Z - FRONT, trim, WOOD);
    b.pillow(s * 6.47, railTop + 0.05, (FRONT + BALCONY_Z) / 2, 0.22, BALCONY_Z - FRONT, 0.13, snow, SNOW, { nu: 4, nv: 8 });
  }
  for (const x of [-6.45, -3.23, 0, 3.23, 6.45]) b.box(x, BALCONY_Y + 0.55, BALCONY_Z - 0.05, 0.14, 1.12, 0.14, trim, WOOD, { seg: 0.6 });
  // Carved outline, half width by height: waist, heart-shaped swell, waist
  const outline = [0.05, 0.085, 0.085, 0.045, 0.028, 0.06, 0.09, 0.075, 0.035, 0.05, 0.085];
  const baluster = (put) => b.grid(1, outline.length - 1, (u, v) => {
    const k = Math.round(v * (outline.length - 1));
    return put((2 * u - 1) * outline[k], BALCONY_Y + 0.14 + v * 0.8);
  }, trim, WOOD);
  for (let x = -6.27; x < 6.3; x += 0.209) baluster((a, y) => [x + a, y, BALCONY_Z - 0.02]);
  for (const s of [-1, 1]) for (let z = FRONT + 0.15; z < BALCONY_Z - 0.1; z += 0.21) baluster((a, y) => [s * 6.49, y, z - s * a]);

  // Door with steps, wreath, lantern
  b.box(DOOR_X, 2.12, FRONT + 0.05, 1.12, 2.14, 0.1, rgb(0.2, 0.035, 0.025), PAINT, { seg: 0.5 });
  for (const s of [-1, 1]) b.box(DOOR_X + s * 0.64, 2.14, FRONT + 0.08, 0.16, 2.3, 0.2, trim, WOOD, { seg: 0.8 });
  b.box(DOOR_X, 3.28, FRONT + 0.08, 1.44, 0.16, 0.22, trim, WOOD);
  for (let k = 0; k < 3; k++) {
    const y = 0.98 - k * 0.3, z = FRONT + 0.6 + k * 0.36;
    b.box(DOOR_X, y / 2, z, 1.9, y, 0.42 + (k ? 0 : 0.45), stone, STONE, { seg: 0.6, skip: 'DB' });
    for (const s of [-1, 1]) b.pillow(DOOR_X + s * 0.74, y, z, 0.5, 0.42, 0.13, snow, SNOW, { nu: 5, nv: 4, seed: k * 7 + s });
  }
  const green = rgb(0.035, 0.085, 0.03);
  b.grid(26, 7, (u, v) => {
    const a = u * TAU, t = v * TAU, r = 0.085 * (0.8 + 0.6 * hash2(Math.round(u * 26) % 26, Math.round(v * 7) % 7));
    const R = 0.33 + Math.cos(t) * r;
    return [DOOR_X + Math.cos(a) * R, 2.42 + Math.sin(a) * R, FRONT + 0.16 + Math.sin(t) * r];
  }, green, PAINT);
  const bow = rgb(0.5, 0.02, 0.02);
  for (const s of [-1, 1]) {
    b.box(DOOR_X + s * 0.09, 2.1, FRONT + 0.27, 0.17, 0.1, 0.04, bow, PAINT, { rot: [0, 0, s * 0.35] });
    b.box(DOOR_X + s * 0.05, 1.96, FRONT + 0.27, 0.05, 0.22, 0.02, bow, PAINT, { rot: [0, 0, s * 0.25] });
  }
  b.box(3.35, 2.98, FRONT + 0.12, 0.2, 0.05, 0.2, beam, PAINT);
  b.box(3.35, 2.6, FRONT + 0.12, 0.17, 0.04, 0.17, beam, PAINT);

  // Fir garland with swags under the balcony rail
  b.grid(150, 5, (u, v) => {
    const x = lerp(-6.4, 6.4, u), t = v * TAU, r = 0.075 * (0.65 + 0.8 * hash2(Math.round(u * 150), Math.round(v * 5) % 5));
    return [x, garlandY(x) + Math.cos(t) * r, BALCONY_Z + 0.07 + Math.sin(t) * r];
  }, green, PAINT);

  // Firewood under the left party window
  const bark = rgb(0.13, 0.08, 0.05), cut = rgb(0.5, 0.31, 0.16);
  let row = 0;
  for (let y = 0.46; y < 1.02; y += 0.165, row++) {
    for (let x = -5.45 + (row % 2) * 0.1; x < -1.95; x += 0.2) {
      const r = 0.082 + rand() * 0.02, z = FRONT + 0.72 + rand() * 0.07;
      const tone = 0.7 + rand() * 0.5;
      b.bar([x + (rand() - 0.5) * 0.03, y, FRONT + 0.2], [x, y, z], r, r, 7, bark, WOOD, cut.clone().multiplyScalar(tone));
    }
  }
  b.pillow(-3.7, 1.05, FRONT + 0.45, 3.8, 0.7, 0.2, snow, SNOW, { nu: 18, nv: 6, seed: 5, drop: 0.08 });

  // Skis and poles left standing in the drift
  const skis = [
    [-8.05, 7.3, 0.1, rgb(0.55, 0.03, 0.03)], [-7.86, 7.34, -0.05, rgb(0.55, 0.03, 0.03)],
    [-7.05, 7.9, -0.13, rgb(0.75, 0.55, 0.08)], [-6.88, 7.86, 0.07, rgb(0.75, 0.55, 0.08)],
    [-6.1, 7.4, 0.06, rgb(0.03, 0.22, 0.32)], [-5.93, 7.43, 0.16, rgb(0.03, 0.22, 0.32)],
  ];
  for (const [x, z, lean, c] of skis) {
    const y0 = snowGround(x, z) - 0.15, len = 1.95;
    for (const flip of [false, true]) {
      b.grid(1, 9, (u, v) => {
        const h = v * len, w = 0.05 * (v > 0.9 ? Math.sqrt(1 - Math.pow((v - 0.9) / 0.105, 2)) : 1) + 0.004;
        const curl = 0.16 * Math.pow(Math.max(0, v - 0.78) / 0.22, 2);
        return [x + (2 * u - 1) * w + Math.sin(lean) * h, y0 + h * Math.cos(lean), z + curl - 0.1 * v + (flip ? -0.012 : 0.012)];
      }, c, PAINT, { flip });
    }
  }
  const pole = rgb(0.35, 0.36, 0.38), dark = rgb(0.03, 0.03, 0.035);
  for (const [x, z, lx] of [[-7.55, 7.6, 0.12], [-7.42, 7.5, -0.1], [-6.5, 7.75, 0.1], [-6.38, 7.6, -0.14]]) {
    const y0 = snowGround(x, z) - 0.05, top = [x + lx, y0 + 1.2, z - 0.05];
    b.bar([x, y0, z], top, 0.012, 0.014, 5, pole, PAINT);
    b.bar([x + lx * 0.88, y0 + 1.06, z - 0.045], [x + lx * 1.02, y0 + 1.24, z - 0.05], 0.022, 0.026, 6, dark, PAINT, dark);
    b.bar([x + lx * 0.1, y0 + 0.13, z], [x + lx * 0.12, y0 + 0.15, z], 0.06, 0.06, 8, dark, PAINT, dark);
  }

  // Icicles along the eaves, the barge boards and the balcony floor
  const icicle = (x, y, z, l) => b.bar([x, y + 0.03, z], [x + (rand() - 0.5) * 0.02, y - l, z], 0.018 + l * 0.05, 0.002, 5, ice, ICE);
  const len = () => 0.1 + 0.55 * Math.pow(rand(), 2.4);
  for (const s of [-1, 1]) {
    for (let x = 0.4; x < EAVE_X; x += 0.16 + rand() * 0.3) icicle(s * x, roofY(x) - 0.16, ROOF_FRONT + 0.07, len());
    for (let z = ROOF_BACK; z < ROOF_FRONT; z += 0.14 + rand() * 0.28) icicle(s * (EAVE_X + 0.05), roofY(EAVE_X) - 0.1, z, len() * 1.25);
  }
  for (let x = -6.4; x < 6.4; x += 0.2 + rand() * 0.6) icicle(x, BALCONY_Y - 0.17, BALCONY_Z - 0.03, len() * 0.55);

  // Snow around the house
  b.grid(72, 22, (u, v) => {
    const a = -u * TAU, r = 0.18 + 0.86 * Math.pow(v, 1.15);
    const x = 2 + Math.cos(a) * r * 16.5, z = 2.5 + Math.sin(a) * r * 13;
    return [x, snowGround(x, z), z];
  }, snow, SNOW, { wrapU: true, flip: true });

  // Trunk
  b.bar([TREE.x, 0, TREE.z], [TREE.x, TREE.h * 0.9, TREE.z], 0.17, 0.03, 7, beam, WOOD);
  return b;
}

const garlandY = (x) => BALCONY_Y + 0.88 - 0.24 * Math.pow(Math.abs(Math.sin((x / 1.615) * Math.PI)), 0.8);

// Light strings. Returns one entry per bulb: position, core radius, colour, kind (0 string, 1 tree, 2 star, 3 lantern).
function placeBulbs(rand, tips) {
  const out = [];
  const add = (x, y, z, r, c, kind) => out.push({ x, y, z, r, c, kind, phase: rand() });
  for (const s of [-1, 1]) {
    for (let x = 0.12; x < EAVE_X; x += 0.36) add(s * x, roofY(x) - 0.26 - 0.05 * Math.abs(Math.sin(x * 4)), ROOF_FRONT + 0.12, 0.042, BULB, 0);
    for (let z = ROOF_BACK + 0.2; z < ROOF_FRONT; z += 0.56) add(s * (EAVE_X + 0.1), roofY(EAVE_X) - 0.2, z, 0.042, BULB, 0);
  }
  for (let x = -6.35; x < 6.4; x += 0.27) add(x, garlandY(x) - 0.03, BALCONY_Z + 0.17, 0.034, BULB, 0);
  add(3.35, 2.78, FRONT + 0.14, 0.085, BULB, 3);
  const tints = [rgb(1, 0.56, 0.2), rgb(1, 0.5, 0.15), rgb(1, 0.64, 0.3), rgb(1, 0.34, 0.12)];
  for (const p of tips) add(p[0], p[1], p[2], 0.04 + rand() * 0.014, tints[Math.floor(rand() * 4)], 1);
  add(TREE.x, TREE.h + 0.28, TREE.z, 0.13, rgb(1, 0.72, 0.4), 2);
  return out;
}

// Fir boughs: curved strips that wear a painted needle texture, with separate strips for the snow on top.
function buildTree(rand) {
  const pos = [], nor = [], uv = [], col = [], idx = [], tips = [];
  const layers = 21;
  const bough = (a, y, len, w, lift, snowy, tone) => {
    const base = pos.length / 3, rows = 5;
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let j = 0; j <= rows; j++) {
      const s = j / rows, r = 0.05 + s * len;
      const drop = -len * (0.16 * s + 0.4 * s * s - 0.24 * s * s * s) + lift;
      for (let i = -1; i <= 1; i++) {
        const side = i * w * 0.5;
        const yy = y + drop - Math.abs(i) * w * (snowy ? 0.2 : 0.17);
        const x = TREE.x + ca * r - sa * side, z = TREE.z + sa * r + ca * side;
        pos.push(x, yy, z);
        // Normals of the tree as a volume, not of the strips.
        const n = new THREE.Vector3(ca * 0.8 - sa * i * 0.5, snowy ? 1.3 : 0.45, sa * 0.8 + ca * i * 0.5).normalize();
        nor.push(n.x, n.y, n.z);
        uv.push((snowy ? 0.5 : 0) + 0.25 + i * 0.245, 0.01 + s * 0.98);
        const c = snowy ? 0.95 : tone * (0.35 + 0.75 * s);
        if (snowy) col.push(0.86 * c, 0.9 * c, 0.97 * c);
        else col.push(0.42 * c, 0.62 * c, 0.4 * c);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < 2; i++) {
      const p = base + j * 3 + i;
      idx.push(p, p + 1, p + 3, p + 1, p + 4, p + 3);
    }
  };
  for (let l = 0; l < layers; l++) {
    const t = l / (layers - 1);
    const y = 1.05 + Math.pow(t, 0.93) * (TREE.h - 1.15);
    const reach = lerp(2.75, 0.2, Math.pow(t, 0.82));
    const n = Math.round(lerp(15, 5, t));
    for (let k = 0; k < n; k++) {
      const a = (k + 0.5 * (l % 2) + (rand() - 0.5) * 0.5) / n * TAU;
      const len = reach * (0.82 + rand() * 0.36), w = 0.3 + len * 0.42, yy = y + (rand() - 0.5) * 0.18;
      bough(a, yy, len, w, 0, false, 0.75 + rand() * 0.5);
      if (rand() < 0.86) bough(a, yy, len * (0.86 + rand() * 0.08), w * 0.8, 0.045, true, 1);
      if (rand() < 0.72) {
        const s = 0.72 + rand() * 0.26, r = 0.05 + s * len;
        tips.push([TREE.x + Math.cos(a + 0.05) * r, yy - len * (0.16 * s + 0.4 * s * s - 0.24 * s * s * s) + 0.07, TREE.z + Math.sin(a + 0.05) * r]);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return { geometry: g, tips };
}

// Left half: a fir bough. Right half: a clump of snow with a broken edge.
function boughTexture(rand) {
  const S = 512, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.lineCap = 'round';
  const needle = (x, y, a, l, shade) => {
    g.strokeStyle = `rgb(${shade * 0.72 | 0},${shade | 0},${shade * 0.7 | 0})`;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  };
  // v = 0 is the bottom of the canvas (flipY), so the trunk end is at y = S.
  const twig = (x0, y0, a, len) => {
    for (let d = 0; d < len; d += 1.7) {
      const x = x0 + Math.cos(a) * d, y = y0 + Math.sin(a) * d, k = d / len;
      for (const s of [-1, 1]) {
        g.lineWidth = 1.7;
        needle(x, y, a + s * (0.55 + rand() * 0.45), 17 * (1 - 0.45 * k) * (0.7 + rand() * 0.5), 90 + rand() * 120);
      }
    }
  };
  for (let k = 0; k < 30; k++) {
    const v = k / 30, y = S - 6 - v * (S - 40), reach = 108 * Math.sin(Math.PI * Math.min(1, 0.22 + v * 0.8)) + 10;
    for (const s of [-1, 1]) twig(128, y, -Math.PI / 2 + s * (0.85 + rand() * 0.2), reach * (0.85 + rand() * 0.3));
  }
  twig(128, S - 2, -Math.PI / 2, S - 26);
  for (let k = 0; k < 420; k++) {
    const v = rand(), half = 74 * Math.sin(Math.PI * Math.min(1, 0.2 + v * 0.82));
    const x = 384 + (rand() + rand() - 1) * half * 1.25, y = S - 24 - v * (S - 70), r = 7 + rand() * 15;
    if (hash2(Math.floor(v * 9), 3) < 0.2 && rand() < 0.7) continue;
    const e = 226 + rand() * 29;
    g.fillStyle = `rgb(${e | 0},${e | 0},${e | 0})`;
    g.beginPath();
    g.ellipse(x, y, r, r * (0.6 + rand() * 0.5), rand() * 3, 0, TAU);
    g.fill();
  }
  // Bleed colour into the empty texels, so edges do not go dark in the mip levels.
  const img = g.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] > 8) continue;
    const right = (i / 4) % S >= S / 2;
    d[i] = right ? 235 : 70;
    d[i + 1] = right ? 235 : 100;
    d[i + 2] = right ? 235 : 68;
    d[i + 3] = 1;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Bakes the warm light of bulbs and windows, and sky occlusion, into each vertex.
// x: light strings, y: windows, z: how much sky the point sees.
function bake(geometry, bulbs, { tree = false } = {}) {
  const P = geometry.attributes.position, N = geometry.attributes.normal;
  const out = new Float32Array(P.count * 3);
  const strings = [];
  bulbs.forEach((b, i) => {
    if (b.kind === 3) strings.push([b.x, b.y, b.z + 0.12, 0.42]);
    else if (b.kind === 2) strings.push([b.x, b.y, b.z, 0.12]);
    else if (i % 2 === 0) strings.push([b.x, b.y, b.z, b.kind === 1 ? 0.05 : 0.055]);
  });
  const panes = [];
  for (const o of OPENINGS) {
    const nu = Math.max(1, Math.round(o.w / 1)), nv = Math.max(1, Math.round(o.h / 1)), f = FACES[o.face];
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const p = onWall(o.face, o.x + ((i + 0.5) / nu - 0.5) * o.w, o.y + ((j + 0.5) / nv - 0.5) * o.h, 0.04);
      panes.push([...p, f.n[0], f.n[2], (o.w * o.h) / (nu * nv) * (o.kind === 0 ? 0.5 : 0.26)]);
    }
  }
  for (let k = 0; k < P.count; k++) {
    const x = P.getX(k), y = P.getY(k), z = P.getZ(k), nx = N.getX(k), ny = N.getY(k), nz = N.getZ(k);
    let e = 0, w = 0;
    for (const s of strings) {
      const dx = s[0] - x, dy = s[1] - y, dz = s[2] - z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 60) continue;
      const c = (dx * nx + dy * ny + dz * nz) / Math.sqrt(d2 + 1e-4);
      e += s[3] * Math.max(0, c * 0.8 + 0.2) / (d2 + 0.09);
    }
    for (const s of panes) {
      const dx = s[0] - x, dy = s[1] - y, dz = s[2] - z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 330) continue;
      const d = Math.sqrt(d2 + 1e-4);
      const facing = -(dx * s[3] + dz * s[4]) / d;
      if (facing <= 0) continue;
      const c = (dx * nx + dy * ny + dz * nz) / d;
      w += s[5] * facing * Math.max(0, c * 0.85 + 0.15) / (d2 + 0.12);
    }
    let sky = 1;
    if (tree) {
      const r = Math.hypot(x - TREE.x, z - TREE.z), reach = lerp(2.75, 0.2, Math.pow(clamp((y - 0.6) / (TREE.h - 1), 0, 1), 0.82));
      sky = lerp(0.22, 1, smoothstep(r / (reach + 0.2), 0.25, 0.95));
    } else {
      const under = Math.abs(x) < EAVE_X && z < ROOF_FRONT && z > ROOF_BACK && y < roofY(x) + 0.05;
      if (under) {
        sky *= lerp(0.3, 1, smoothstep(roofY(x) - y, 0.1, 5.2));
        if (z > FRONT - 0.05 && z < BALCONY_Z && y < BALCONY_Y - 0.1) sky *= lerp(0.45, 1, smoothstep(BALCONY_Y - y, 0, 3));
      }
      const wall = Math.hypot(Math.max(Math.abs(x) - 6.2, 0), Math.max(Math.abs(z) - 4.7, 0));
      if (ny > 0.5 && y < 1.2) sky *= lerp(0.55, 1, smoothstep(wall, 0, 2.6));
      const td = Math.hypot(x - TREE.x, z - TREE.z);
      if (ny > 0.5 && y < 1.2) sky *= lerp(0.45, 1, smoothstep(td, 0.3, 2.8));
    }
    // The pool of light on the snow ends before the rim, so it melts into the ground around it.
    const pool = y < 0.9 && ny > 0.5 ? 1 - smoothstep(rimAt(x, z), 0.3, 0.78) : 1;
    out[k * 3] = Math.min(e, 3) * pool;
    out[k * 3 + 1] = Math.min(w, 3) * pool;
    out[k * 3 + 2] = sky;
  }
  geometry.setAttribute('aBake', new THREE.BufferAttribute(out, 3));
}

const BAKED = {
  emissive: 'totalEmissiveRadiance += diffuseColor.rgb * (uBulbLight * vBake.x + uWindowLight * vBake.y);',
  ao: 'reflectedLight.indirectDiffuse *= vBake.z; reflectedLight.indirectSpecular *= vBake.z; reflectedLight.directDiffuse *= vBake.z;',
};

function solidMaterial(uniforms) {
  return detail('solid', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }), uniforms, {
    attributes: 'attribute float aMat; attribute vec3 aBake;',
    varyings: 'varying vec3 vP; varying vec3 vN0; varying float vMat; varying vec3 vBake;',
    vertex: 'vP=position; vN0=normal; vMat=aMat; vBake=aBake;',
    pars: `uniform vec3 uBulbLight, uWindowLight; float gTilt; float gRough;
      vec3 stones(vec2 p){ vec2 i=floor(p), f=fract(p); float a=9., b=9.; float id=0.;
        for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 o=vec2(h21(i+g),h21(i+g+7.3))*.7+.15; float d=length((g+o-f)*vec2(1.,1.25)); if(d<a){b=a;a=d;id=h21(i+g+3.1);} else if(d<b) b=d; }
        return vec3(b-a,id,a); }`,
    color: `
      gTilt=0.; gRough=.85;
      { vec3 aN=abs(vN0); float px=max(fwidth(vP.x)+fwidth(vP.y)+fwidth(vP.z),1e-4);
        vec2 q = aN.x>.6 ? vP.zy : (aN.y>.6 ? vP.xz : vP.xy);
        if(vMat<.5){ // log siding
          float r=vP.y/.23, id=floor(r), f=fract(r), keep=1.-smoothstep(.05,.2,px);
          float len=floor(q.x/3.1+h11(id)*5.);
          float tone=.72+.62*h21(vec2(id,len));
          float grain=.8+.4*n21(vec2(q.x*1.7+id*13.,vP.y*46.));
          float gap=smoothstep(0.,.13,f)*smoothstep(1.,.9,f);
          diffuseColor.rgb*=mix(.92,tone*mix(1.,grain,1.-smoothstep(.01,.06,px))*mix(.22,1.,gap),keep);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.34)))*vec3(1.,.95,.95),.25*n21(vP.xy*.6+vP.z));
          gTilt=(f-.5)*1.1*keep; gRough=.78;
        } else if(vMat<1.5){
          float along=aN.x>.6?vP.z:vP.x; diffuseColor.rgb*=.75+.5*n21(vec2(along*2.3,(vP.y+vP.z*.7)*30.)); gRough=.8;
        } else if(vMat<2.5){
          vec3 s=stones(q*2.3); float keep=1.-smoothstep(.06,.26,px);
          diffuseColor.rgb*=mix(.9,(.55+.8*s.y)*mix(.28,1.,smoothstep(.03,.14,s.x)),keep);
          diffuseColor.rgb*=mix(vec3(1.),vec3(1.12,1.,.88),s.y);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.84,.9),max(smoothstep(.35,.8,vN0.y)*.85,.6*smoothstep(.75,.3,vP.y+.5*n21(q*2.2))));
          gTilt=(.35-s.z)*.8*keep; gRough=.92;
        } else if(vMat<3.5){
          float n=n21(vP.xz*2.6)*.6+n21(vP.xz*9.)*.4; diffuseColor.rgb*=.93+.09*n; gRough=.96;
        } else if(vMat<4.5){ gRough=.62; } else { gRough=.12; }
      }`,
    rough: 'roughnessFactor=gRough;',
    normal: 'normal=normalize(normal+(viewMatrix*vec4(0.,gTilt,0.,0.)).xyz);',
    ...BAKED,
  });
}

function treeMaterial(rand, uniforms) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: boughTexture(rand), alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.9 });
  detail('tree', m, uniforms, {
    attributes: 'attribute vec3 aBake;',
    varyings: 'varying vec3 vBake;',
    vertex: 'vBake=aBake;',
    pars: 'uniform vec3 uBulbLight, uWindowLight;',
    // Mip levels average the needles away; lift alpha with distance so the tree keeps its mass.
    color: 'vec2 tx=vMapUv*512.; float mip=max(0.,.5*log2(max(dot(dFdx(tx),dFdx(tx)),dot(dFdy(tx),dFdy(tx))))); diffuseColor.a*=1.+mip*.28;',
    normal: 'normal=normalize(vNormal);',
    ...BAKED,
  });
  return m;
}

function windowMesh(uniforms) {
  const pos = [], rect = [], size = [], kind = [], tan = [], nor = [], idx = [];
  const quad = (c, t, n, w, h, k, seed) => {
    const base = pos.length / 3;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(c[0] + t[0] * i * w / 2, c[1] + j * h / 2, c[2] + t[2] * i * w / 2);
      rect.push(i * w / 2, j * h / 2);
      size.push(w, h);
      kind.push(k, seed);
      tan.push(...t);
      nor.push(...n);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  OPENINGS.forEach((o, i) => quad(onWall(o.face, o.x, o.y, 0.03), FACES[o.face].t, FACES[o.face].n, o.w, o.h, o.kind, i));
  quad([DOOR_X, 2.42, FRONT + 0.115], [1, 0, 0], [0, 0, 1], 0.5, 0.5, 2, 40);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aRect', new THREE.Float32BufferAttribute(rect, 2));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 2));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 2));
  g.setAttribute('aTan', new THREE.Float32BufferAttribute(tan, 3));
  g.setIndex(idx);

  const material = new THREE.ShaderMaterial({
    fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms },
    vertexShader: /* glsl */ `
      attribute vec2 aRect, aSize, aKind; attribute vec3 aTan;
      varying vec3 vPos, vRay; varying vec2 vRect, vSize, vKind;
      #include <common>
      #include <fog_pars_vertex>
      void main(){
        vPos=position; vRect=aRect; vSize=aSize; vKind=aKind;
        vec3 eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
        vec3 v=position-eye; vRay=vec3(dot(v,aTan),v.y,dot(v,normal));
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uBeat, uParty, uDusk;
      varying vec3 vPos, vRay; varying vec2 vRect, vSize, vKind;
      #include <common>
      #include <fog_pars_fragment>
      ${GLSL_NOISE}
      const float FLOOR=${FLOOR.toFixed(3)};

      float cap(vec2 p, vec2 a, vec2 b, float r0, float r1){ vec2 d=b-a; float h=clamp(dot(p-a,d)/dot(d,d),0.,1.); return length(p-a-d*h)-mix(r0,r1,h); }
      float sm(float a, float b, float k){ float h=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); }

      // Arm angles from straight down: left upper, left fore, right upper, right fore.
      vec4 arms(float mv, float b){
        float w=sin(PI*b), k=.5-.5*cos(2.*PI*b);
        vec4 a=vec4(.45+.2*w,1.5+.3*w,.5-.2*w,2.1);                                 // a drink in one hand
        if(mv<1.) a=vec4(2.15+.35*k,2.95-.5*k,2.15+.35*k,2.95-.5*k);                // both arms pump up
        else if(mv<2.) a=vec4(2.5+.25*w,2.75+.2*w,.8,-.7);                          // one arm to the roof, hand on hip
        else if(mv<3.) a=vec4(.7+.5*w,2.2+.5*w,.7-.5*w,2.2-.5*w);                   // running on the spot
        else if(mv<4.) a=vec4(2.6+.4*w,2.8+.35*w,2.6-.4*w,2.8-.35*w);               // both arms wave together
        return a;
      }

      // One dancer, feet at the origin. Metres.
      float dancer(vec2 p, float id, float b){
        float r1=h11(id+.3), r2=h11(id+7.7), r3=h11(id+3.9), r4=h11(id+11.2);
        p/=mix(1.,1.16,r1);
        b+=(r2-.5)*.12;
        float w=sin(PI*b+(r3>.5?PI:0.)), up=abs(sin(PI*b));
        p.y-=uParty*(.2*up*(.55+.45*r4)-.045*(1.-up))+.015*up;
        p.x-=w*(.05+.05*uParty)*(p.y-.1);
        float tw=w*.035;
        bool dress=r2>.52;
        float d=cap(p,vec2(-.08,.9),vec2(-.15,.04),.085,.05);
        d=min(d,cap(p,vec2(.08,.9),vec2(.15,.04),.085,.05));
        d=sm(d,cap(p,vec2(tw,dress?1.04:.96),vec2(-tw,1.24),dress?.115:.15,dress?.15:.175),.06);
        if(dress) d=sm(d,max(abs(p.x-tw*1.5+w*.05*(1.1-p.y))-mix(.34,.1,clamp((p.y-.62)/.45,0.,1.)),max(p.y-1.1,.62-p.y)),.03); // full skirt
        d=sm(d,cap(p,vec2(-.155,1.365+tw),vec2(.155,1.365-tw),.07,.07),.09);       // shoulder pads
        d=sm(d,cap(p,vec2(0.,1.4),vec2(w*.02,1.52),.048,.048),.03);
        vec2 h=p-vec2(w*.03,1.61);
        d=min(d,length(h*vec2(1.2,1.))-.115);
        float hair;
        if(r4<.34) hair=length((h-vec2(0.,.03))*vec2(1.,1.08))-.172-.014*sin(atan(h.y,h.x)*11.+id*9.);  // perm
        else if(r4<.52) hair=min(length(h*vec2(1.05,1.15)-vec2(0.,.045))-.125,cap(h,vec2(-.07,.02),vec2(-.09,-.22),.07,.045)); // mullet
        else if(r4<.68) hair=min(length(h-vec2(0.,.025))-.125,cap(h,vec2(.1,.09),vec2(.21+.06*w,-.05),.07,.035));  // side ponytail
        else if(r4<.86) hair=max(length((h-vec2(0.,-.04))*vec2(1.,.72))-.16,-h.y-.2); // long and wide
        else hair=length((h-vec2(.015,.075))*vec2(1.,1.45))-.115;                    // quiff
        d=min(d,hair);
        // Moves change every eight beats, half the room at a time.
        float bar=b/8.+floor(r1*2.)*.5, n=floor(bar), m=smoothstep(0.,.08,fract(bar));
        vec4 lo=vec4(.3+.12*w,1.3+.25*w,.35-.12*w,1.9);
        vec4 a=mix(arms(h11(id+mod(n-1.,8.))*4.6,b),arms(h11(id+mod(n,8.))*4.6,b),m);
        a=mix(lo,a,smoothstep(.1,.7,uParty));
        if(r3>.5) a=a.zwxy;
        vec2 s=vec2(-.185,1.36+tw), e=s+.25*vec2(-sin(a.x),-cos(a.x)); d=sm(d,cap(p,s,e,.068,.05),.05); d=min(d,cap(p,e,e+.26*vec2(-sin(a.y),-cos(a.y)),.05,.036));
        s=vec2(.185,1.36-tw); e=s+.25*vec2(sin(a.z),-cos(a.z)); d=sm(d,cap(p,s,e,.068,.05),.05); d=min(d,cap(p,e,e+.26*vec2(sin(a.w),-cos(a.w)),.05,.036));
        return d;
      }
      float crowd(vec2 q, float cell, float seed, float fill){
        float d=9., c=floor(q.x/cell);
        for(int i=-1;i<=1;i++){ float id=c+float(i)+seed; if(h11(id*1.7)>fill) continue;
          d=min(d,dancer(vec2(q.x-(c+float(i)+.5+(h11(id+2.2)-.5)*.42)*cell,q.y-FLOOR),id,uBeat)); }
        return d;
      }

      vec3 partyRoom(vec2 p, vec3 rd, float px){
        float pulse=exp(-3.2*fract(uBeat))*uParty;
        // Back wall, 4.4 m in: lamp glow, panelling, party gels
        vec2 q=p+rd.xy*4.4;
        float gel=.5+.5*sin(uBeat*PI/8.+q.x*.55), gel2=.5+.5*sin(uBeat*PI/8.+2.4-q.x*.4);
        vec3 wall=vec3(1.,.40,.085)*(.62+.42*exp(-dot(q-vec2(-3.4,2.1),q-vec2(-3.4,2.1))*.5)+.38*exp(-dot(q-vec2(1.4,2.),q-vec2(1.4,2.))*.5));
        wall=mix(wall,vec3(.92,.13,.17),.55*gel*gel*uParty);
        wall=mix(wall,vec3(1.05,.46,.09),.45*gel2*uParty);
        wall*=1.+.3*pulse;
        wall*=.93+.07*smoothstep(.06,.12,abs(fract(q.x*1.8)-.5));
        wall*=mix(.55,1.,smoothstep(FLOOR-.2,FLOOR+1.1,q.y));
        // Mirror-ball spots sweep across the wall
        vec2 g=vec2(q.x*2.1+uTime*.5+.5*sin(q.y*1.1),q.y*2.5); g.x+=.5*mod(floor(g.y),2.);
        vec2 f=fract(g)-.5; float spot=smoothstep(.3,.06,length(f*vec2(.75,1.1)))*step(.35,h21(floor(g)))*(.5+.5*h21(floor(g)+9.));
        wall+=vec3(.95,.72,.55)*spot*(.3+.7*uParty);
        // Paper garland under the ceiling
        q=p+rd.xy*3.6; float sw=3.12-.26*abs(sin(q.x*1.25)), fl=abs(fract(q.x*4.)-.5);
        float flag=smoothstep(px,-px,max(q.y-sw,sw-.17*(1.-fl*1.9)-q.y));
        wall=mix(wall,mix(vec3(.8,.06,.05),vec3(.9,.7,.4),step(.5,fract(floor(q.x*4.)*.5))),flag*.85);
        // Tinsel tree in the right-hand corner
        q=p+rd.xy*2.9-vec2(2.35,FLOOR);
        float ht=clamp(q.y/2.45,0.,1.), jag=.09*abs(fract(q.y*4.6)-.0), half_=.62*(1.-ht)+jag*(1.-ht*.6);
        float tr=max(abs(q.x)-half_,max(q.y-2.45,.12-q.y));
        vec2 tc=floor(q*vec2(19.,19.)); float gl=h21(tc);
        vec3 tin=vec3(.42,.36,.36)*(.35+1.0*gl*gl)+vec3(1.6,1.5,1.5)*step(.93,fract(gl*7.+uTime*.35));
        vec2 lc=q*vec2(5.5,5.); vec2 li=floor(lc); float lamp=smoothstep(.3,.12,length(fract(lc)-.5))*step(.45,h21(li+5.));
        tin=mix(tin,.6+2.2*mix(vec3(1.,.12,.08),mix(vec3(.1,.5,1.),vec3(1.,.7,.1),step(.6,h21(li))),step(.35,h21(li+2.))),lamp*(.55+.45*sin(uTime*2.+h21(li)*40.)));
        wall=mix(wall,tin,smoothstep(px,-px,tr));
        // Mirror ball
        q=p+rd.xy*2.4-vec2(-1.75,2.95); float bl=length(q)-.2;
        vec2 fc=floor((q+vec2(uTime*.12,0.))*26.); vec3 ball=vec3(.35,.24,.2)+vec3(2.4,2.1,1.8)*step(.72,h21(fc+floor(uTime*3.)));
        wall=mix(wall,ball,smoothstep(px,-px,bl)); wall=mix(wall,vec3(.1,.04,.02),smoothstep(px,-px,max(abs(q.x)-.012,-q.y)));
        // Two rows of people against the light
        float d=crowd(p+rd.xy*2.35,.82,31.,.93);
        vec3 back=vec3(.20,.052,.02)*(1.+.3*pulse);
        wall=mix(wall,back+vec3(.7,.24,.07)*exp(min(d,0.)*46.)*.5,smoothstep(px,-px,d));
        d=crowd(p+rd.xy*.85+vec2(.4,0.),1.06,4.,.9);
        vec3 front=vec3(.045,.014,.011);
        wall=mix(wall,front+vec3(.8,.27,.08)*exp(min(d,0.)*52.)*.4,smoothstep(px,-px,d));
        return wall;
      }

      vec3 quietRoom(vec2 p, vec3 rd, float seed){
        float r=h11(seed+.7);
        vec2 q=p+rd.xy*1.6; vec2 lamp=vec2((r-.5)*vSize.x*.6,-.1*vSize.y);
        vec3 c=mix(vec3(1.,.34,.06),vec3(1.,.43,.11),h11(seed+4.))*(.26+.9*exp(-dot(q-lamp,q-lamp)*2.6))*mix(.75,1.15,h11(seed+9.));
        return c;
      }

      void main(){
        vec3 rd=vRay/max(-vRay.z,.05); rd.xy=clamp(rd.xy,-3.,3.);
        float px=length(vec2(fwidth(vRect.x),fwidth(vRect.y)))*.75+1e-4;
        vec2 uv=vRect/vSize+.5; float kind=vKind.x; vec3 c; vec2 panes;
        if(kind<.5){ c=partyRoom(vPos.xy,rd,px); panes=vec2(8.,4.); }
        else { c=quietRoom(vRect,rd,vKind.y); panes=vSize.y>1.8?vec2(3.,4.):vec2(3.,3.); }
        // Curtains, drawn back; lace valance above
        float open_=kind<.5?.035:.12+.1*(1.-uv.y); float side=min(uv.x,1.-uv.x)*1.;
        float cur=smoothstep(open_+.02,open_-.02,side);
        float fold=.86+.2*sin(uv.x*vSize.x*34.+1.4*sin(uv.y*4.))*(1.-smoothstep(.02,.05,px));
        vec3 cloth=(kind<.5?vec3(.62,.10,.05):vec3(.85,.30,.09))*fold*(.34+.3*uv.y);
        float val=smoothstep(.0,.02,uv.y-(kind<.5?.94:.86)+.03*abs(sin(uv.x*vSize.x*9.)));
        if(kind<1.5) c=mix(c,cloth,max(cur,val*.85));
        // Panes: bars, and frost creeping in from their corners
        vec2 g=uv*panes, f=abs(fract(g)-.5); vec2 edge=(.5-f)*vSize/panes;
        float bar=min(edge.x,edge.y); float bw=.017;
        if(kind<1.5){
          float fr=smoothstep(.15,.24,length(max(vec2(.17)-edge,0.)));
          fr*=.6+.6*n21(vRect*26.); c=mix(c,c*.55+vec3(.42,.30,.22),clamp(fr*.45,0.,.6)*(1.-smoothstep(.02,.07,px)*.6));
          c=mix(c,vec3(.055,.024,.012),(1.-smoothstep(bw-px*.5,bw+px*.5,bar))*mix(1.,.62,smoothstep(.02,.09,px)));
        } else {
          if(length(vRect)>.235) discard;
          c=vec3(1.3,.6,.2); c*=mix(.2,1.,smoothstep(.012,.02+px,min(abs(vRect.x),abs(vRect.y))));
        }
        c*=mix(.82,1.,uDusk);
        // A little cold sky in the glass at grazing angles
        vec3 n=normalize(vRay); c+=vec3(.05,.08,.16)*pow(1.-abs(n.z),3.)*mix(2.,1.,uDusk);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  return new THREE.Mesh(g, material);
}

function bulbMesh(bulbs, uniforms) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(bulbs.flatMap((b) => [b.x, b.y, b.z])), 3));
  g.setAttribute('iCol', new THREE.InstancedBufferAttribute(new Float32Array(bulbs.flatMap((b) => [b.c.r, b.c.g, b.c.b])), 3));
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(bulbs.flatMap((b, i) => [b.r, b.phase, b.kind, i % 2])), 4));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(3, 5, 1), 14);
  const m = new THREE.ShaderMaterial({
    fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms, uResY: { value: 720 } },
    vertexShader: /* glsl */ `
      attribute vec3 iPos, iCol; attribute vec4 iA;
      uniform float uTime, uBeat, uParty, uResY;
      varying vec2 vQ; varying vec3 vC; varying float vKind;
      #include <common>
      #include <fog_pars_vertex>
      void main(){
        vec4 mvPosition=modelViewMatrix*vec4(iPos,1.);
        mvPosition.z+=.06;
        float px=2.*-mvPosition.z/(projectionMatrix[1][1]*uResY);
        float core=max(iA.x,px*.95), k=iA.x/core;
        float beat=exp(-3.5*fract(uBeat)), alt=mod(floor(uBeat)+iA.w,2.);
        float tw=1.+.16*sin(uTime*(1.+iA.y)+iA.y*40.);
        float I=mix(1.,.72+.75*beat*mix(.35,1.,alt),uParty*.55)*tw;
        vC=iCol*I*6.5*pow(k,.8); if(iA.z>1.5) vC*=.55;
        vQ=position.xy*7.; vKind=iA.z;
        mvPosition.xy+=position.xy*core*7.;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vQ; varying vec3 vC; varying float vKind;
      #include <common>
      #include <fog_pars_fragment>
      void main(){
        float r=length(vQ); float a=smoothstep(1.25,.45,r)+.035*smoothstep(7.,0.,r)*smoothstep(7.,0.,r)+.12*exp(-r*1.1)*smoothstep(7.,4.,r);
        if(vKind>1.5&&vKind<2.5) a+=.5*exp(-min(abs(vQ.x),abs(vQ.y))*3.2)*exp(-r*.75)*smoothstep(7.,4.,r);
        gl_FragColor=vec4(vC*a,1.);
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            gl_FragColor.rgb*=exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
          #else
            gl_FragColor.rgb*=1.-smoothstep(fogNear,fogFar,vFogDepth);
          #endif
        #endif
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m), size = new THREE.Vector2();
  mesh.onBeforeRender = (renderer) => {
    const target = renderer.getRenderTarget();
    m.uniforms.uResY.value = target ? target.height : renderer.getDrawingBufferSize(size).y;
    m.uniformsNeedUpdate = true;
  };
  mesh.renderOrder = 2;
  return mesh;
}

function smokeMesh(uniforms) {
  const N = 26, g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('iN', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: N }, (_, i) => i / N)), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(1, 16, -0.9), 10);
  const m = new THREE.ShaderMaterial({
    fog: true, transparent: true, depthWrite: false,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms },
    vertexShader: /* glsl */ `
      attribute float iN; uniform float uTime; varying vec2 vQ; varying float vAge, vSeed;
      #include <common>
      #include <fog_pars_vertex>
      void main(){
        float t=uTime*.052+iN; vAge=fract(t); vSeed=iN*37.+floor(t)*1.7;
        float a=vAge, r=.3+2.5*pow(a,.8);
        vec3 p=vec3(-2.7+4.6*a*a+.35*sin(uTime*.35+a*7.)*a,10.95+9.5*pow(a,.82),-.9+.3*sin(a*5.+uTime*.2)*a);
        vec4 mvPosition=modelViewMatrix*vec4(p,1.);
        float c=cos(vSeed*2.+a*1.4), s=sin(vSeed*2.+a*1.4);
        vQ=position.xy; mvPosition.xy+=mat2(c,s,-s,c)*position.xy*r;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uDusk, uTime; varying vec2 vQ; varying float vAge, vSeed;
      #include <common>
      #include <fog_pars_fragment>
      ${GLSL_NOISE}
      void main(){
        float r=length(vQ); vec2 q=vQ*1.5+vSeed*3.;
        float n=n21(q)*.6+n21(q*2.3+uTime*.1)*.4;
        float a=smoothstep(1.,.1,r)*smoothstep(.12,.8,n+.25*(1.-r));
        a*=smoothstep(0.,.05,vAge)*pow(1.-vAge,1.5)*.2;
        vec3 c=mix(vec3(.62,.46,.42),vec3(.13,.17,.29),uDusk);
        c=mix(c,vec3(.75,.36,.16),.5*exp(-vAge*16.));
        gl_FragColor=vec4(c,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 1;
  return mesh;
}

export function createCabin() {
  const rand = random(1984);
  const shared = {
    uTime: { value: 0 }, uBeat: { value: 0 }, uParty: { value: 0 }, uDusk: { value: 1 },
    uBulbLight: { value: new THREE.Color() }, uWindowLight: { value: new THREE.Color() },
  };
  const group = new THREE.Group();
  group.name = 'cabin';
  const tree = buildTree(rand);
  const bulbs = placeBulbs(rand, tree.tips);
  const solid = buildCabinSolid(rand).build();
  bake(solid, bulbs);
  bake(tree.geometry, bulbs, { tree: true });
  group.add(
    new THREE.Mesh(solid, solidMaterial(shared)),
    new THREE.Mesh(tree.geometry, treeMaterial(rand, shared)),
    windowMesh(shared),
    smokeMesh(shared),
    bulbMesh(bulbs, shared),
  );

  const windows = OPENINGS.filter((o) => o.face === 'front').map((o) => ({ x: o.x, y: o.y, z: FRONT, w: o.w, h: o.h }));

  function update(time, s = {}) {
    const { beat = 0, party = 0, dusk = 1 } = s;
    const p = clamp(party, 0, 1), d = clamp(dusk, 0, 1);
    shared.uTime.value = time % 3600;
    // Every dance period, the choice of moves included, divides 64 beats, so the wrap does not show.
    shared.uBeat.value = ((beat % 64) + 64) % 64;
    shared.uParty.value = p;
    shared.uDusk.value = d;
    const pulse = Math.exp(-3.5 * (beat - Math.floor(beat))) * p;
    const day = lerp(0.6, 1, d);
    shared.uBulbLight.value.copy(BULB).multiplyScalar(1.15 * day * (1 + 0.22 * pulse));
    shared.uWindowLight.value.copy(GLOW).multiplyScalar(1.5 * day * (1 + 0.28 * pulse));
  }
  update(0, {});
  return { group, windows, update };
}

// ------------------------------------------------------------------- robin

const PLUMAGE = 0, FEATHER = 1, LEG = 2, EYE = 3, RIBBON = 4, LEAF = 5, BERRY = 6, STEM = 7;
const HEAD = [0, 0.088, 0.082];
const FEET = [0, -0.152, 0.022];
const BODY_TILT = 0.5;

// Signed distance to the bird without wings, tail and beak: body, head and rump melted together.
function birdDistance(x, y, z) {
  const c = Math.cos(BODY_TILT), s = Math.sin(BODY_TILT);
  const by = y * c - z * s, bz = z * c + y * s;
  const ell = (px, py, pz, a, b, d) => (Math.hypot(px / a, py / b, pz / d) - 1) * Math.min(a, b, d);
  const melt = (a, b, k) => {
    const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
    return lerp(b, a, h) - k * h * (1 - h);
  };
  let d = ell(x, by + 0.002, bz, 0.098, 0.1, 0.132);
  d = melt(d, Math.hypot(x - HEAD[0], y - HEAD[1], z - HEAD[2]) - 0.071, 0.05);
  return melt(d, ell(x, by - 0.012, bz + 0.12, 0.04, 0.034, 0.075), 0.06);
}

function buildBird() {
  const b = new Builder();
  const white = rgb(1, 1, 1);
  // Shrink-wrap a sphere onto the distance field
  b.grid(44, 30, (u, v) => {
    const a = u * TAU, t = (1 - v) * Math.PI;
    const d = [Math.sin(t) * Math.sin(a), Math.cos(t), Math.sin(t) * Math.cos(a)];
    const o = [0, 0.02, 0.01];
    let r = 0.3;
    for (let i = 0; i < 40; i++) r -= birdDistance(o[0] + d[0] * r, o[1] + d[1] * r, o[2] + d[2] * r) * 0.8;
    return [o[0] + d[0] * r, o[1] + d[1] * r, o[2] + d[2] * r];
  }, white, PLUMAGE, { wrapU: true });

  // Tail: a slim fan of seven feathers
  const back = rgb(0.17, 0.098, 0.048);
  for (let k = -3; k <= 3; k++) {
    const a = k * 0.085;
    b.grid(2, 7, (u, t) => {
      const v = 1 - Math.pow(1 - t, 1.9), side = (2 * u - 1) * 0.0125 * Math.sqrt(Math.max(0, 1 - Math.pow(v, 5))), l = 0.05 + v * 0.165;
      const x = Math.sin(a) * l + Math.cos(a) * side, along = -Math.cos(a) * l + Math.sin(a) * side;
      return [x, -0.045 + along * 0.42 - Math.abs(k) * 0.002 + (1 - (2 * u - 1) ** 2) * 0.002, -0.07 + along * 0.9];
    }, back, FEATHER);
  }

  // Beak, slightly open upper and lower halves
  const beak = rgb(0.05, 0.042, 0.038), tip = [0, 0.077, 0.193];
  b.bar([0, 0.085, 0.14], tip, 0.0105, 0.001, 8, beak, LEG);
  b.bar([0, 0.079, 0.14], [0, 0.0745, 0.186], 0.008, 0.001, 8, beak, LEG);

  // Eyes
  for (const s of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.0115, 14, 10);
    const c = [s * 0.0495, 0.104, 0.1235];
    const base = b.count, P = eye.attributes.position, N = eye.attributes.normal;
    for (let i = 0; i < P.count; i++) b.vertex([c[0] + P.getX(i), c[1] + P.getY(i), c[2] + P.getZ(i)], [N.getX(i), N.getY(i), N.getZ(i)], rgb(0.012, 0.009, 0.008), EYE);
    for (let i = 0; i < eye.index.count; i++) b.idx.push(base + eye.index.getX(i));
  }

  // Thin legs, tucked forward, toes closed on the ribbon
  const leg = rgb(0.24, 0.115, 0.055);
  for (const s of [-1, 1]) {
    const hip = [s * 0.032, -0.082, 0.03], knee = [s * 0.03, -0.122, 0.006], foot = [s * 0.012, FEET[1] + 0.006, FEET[2]];
    b.bar(hip, knee, 0.0062, 0.0042, 6, leg, LEG);
    b.bar(knee, foot, 0.0042, 0.0036, 6, leg, LEG);
    for (const t of [-0.8, 0, 0.8]) b.bar(foot, [foot[0] - s * 0.012 + t * 0.006, foot[1] - 0.013 + Math.abs(t) * 0.004, foot[2] + 0.016 * Math.cos(t)], 0.003, 0.0016, 5, leg, LEG);
    b.bar(foot, [foot[0] - s * 0.008, foot[1] - 0.012, foot[2] - 0.014], 0.003, 0.0016, 5, leg, LEG);
  }
  return b.build();
}

// Wing in its own space: x outward from the shoulder, trailing edge toward -z.
const WRIST = 0.155;
function buildWing(outer) {
  const b = new Builder();
  const quill = (x, z, a, len, w, y, c) => b.grid(2, 7, (u, t) => {
    // Rows crowd toward the tip, so it is round.
    const k = 2 * u - 1, v = 1 - Math.pow(1 - t, 1.9), tip = Math.sqrt(Math.max(0, 1 - Math.pow(v, 4)));
    const side = k * w * tip * (0.62 + 0.38 * Math.sin(v * 2.2)), l = v * len;
    // a = 0 points straight back, a = PI/2 straight out
    return [x + Math.sin(a) * l + Math.cos(a) * side, y - 0.016 * v * v + (1 - k * k) * 0.002, z - Math.cos(a) * l + Math.sin(a) * side];
  }, c, FEATHER);
  const dark = rgb(0.115, 0.07, 0.038), mid = rgb(0.18, 0.108, 0.055), pale = rgb(0.225, 0.137, 0.07);
  if (outer) {
    for (let k = 0; k < 10; k++) {
      const t = k / 9, a = 0.1 + t * 1.2;
      quill(0.002 + t * 0.02, -0.012 + 0.018 * t, a, lerp(0.13, 0.172, Math.sin(t * 2.2)), 0.019, -0.0012 * k, dark);
      quill(0.002 + t * 0.02, -0.006 + 0.018 * t, a, 0.082 - 0.01 * t, 0.017, 0.004 - 0.0008 * k, mid);
      quill(0.002 + t * 0.018, 0.0 + 0.016 * t, a, 0.046 - 0.008 * t, 0.015, 0.0075 - 0.0008 * k, pale);
    }
  } else {
    for (let k = 0; k < 11; k++) {
      const t = k / 10, a = lerp(-0.1, 0.12, t), x = 0.0 + t * WRIST;
      quill(x, -0.016, a, 0.112 + 0.012 * t, 0.017, -0.0012 * k, dark);
      quill(x, -0.008, a, 0.074, 0.0165, 0.004 - 0.0008 * k, mid);
      quill(x, 0.002, a, 0.044, 0.0155, 0.0085 - 0.0008 * k, pale);
    }
  }
  // Leading edge: a slim rounded skin that runs from the shoulder over the wrist to the first primary
  const span = outer ? 0.05 : WRIST + 0.006;
  b.grid(10, 6, (u, v) => {
    const taper = outer ? 1 - 0.75 * u * u : 0.8 + 0.2 * Math.sin(u * Math.PI);
    const front = outer ? 0.017 - 0.004 * u : 0.014 + 0.007 * Math.sin(u * Math.PI * 0.9);
    const a = (v - 0.18) * Math.PI * 1.25;
    return [u * span, 0.0085 * taper * Math.sin(a) + 0.0035, front - 0.02 * taper * (1 - Math.cos(a))];
  }, pale, FEATHER);
  return b.build();
}

function birdMaterial(uniforms) {
  return detail('bird', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), uniforms, {
    attributes: 'attribute float aMat;',
    varyings: 'varying vec3 vP; varying vec3 vN0; varying float vMat;',
    vertex: 'vP=position; vN0=normal; vMat=aMat;',
    pars: 'uniform float uGlow; float gRough; float gSelf;',
    color: `
      gRough=.82; gSelf=.2;
      if(vMat<.5){
        vec3 n=normalize(vN0);
        // Feather tracts: fine streaks that follow the body
        float streak=n21(vec2(atan(vP.x,vP.z+.02)*26.,vP.y*70.+vP.z*46.)), soft=n21(vec2(vP.x*46.+3.,vP.y*46.-vP.z*46.));
        float j=(soft-.5)*.016+(streak-.5)*.011;
        // Breast and face: an ellipsoid that takes the front of the head and the chest
        vec3 q=(vP-vec3(0.,.026,.142))/vec3(.092,.098,.098); float d=length(q)-1.;
        float crown=smoothstep(.128,.142,vP.y+j*.6-.18*max(0.,vP.z-.12)); d=max(d,mix(-1.,.35,crown)); d+=j*7.;
        vec3 brown=mix(vec3(.135,.078,.036),vec3(.215,.125,.058),streak), grey=vec3(.27,.275,.29), cream=mix(vec3(.60,.52,.42),vec3(.74,.69,.61),soft);
        vec3 red=mix(vec3(.78,.135,.018),vec3(.94,.235,.035),streak*.7+.3*soft);
        float belly=smoothstep(.015,-.045,vP.y+j*2.-.25*vP.z+.35*max(0.,abs(vP.x)-.05));
        vec3 c=mix(brown,cream,belly);
        c=mix(c,grey,(1.-smoothstep(.05,.24,d))*.75*(1.-belly*.6));
        c=mix(c,red,1.-smoothstep(-.06,.07,d));
        diffuseColor.rgb=c*(.9+.24*streak);
        gSelf=.24;
      } else if(vMat<1.5){ diffuseColor.rgb*=.95+.4*n21(vP.xz*160.); gRough=.7; gSelf=.3; }
      else if(vMat<2.5){ gRough=.5; gSelf=.2; }
      else if(vMat<3.5){ gRough=.06; gSelf=0.; }
      else if(vMat<4.5){ gRough=.38; gSelf=.3; }
      else if(vMat<5.5){ float vein=n21(vP.xy*70.); diffuseColor.rgb*=.86+.3*vein; gRough=.42; gSelf=.34; }
      else if(vMat<6.5){ gRough=.16; gSelf=.3; }
      else { gRough=.6; gSelf=.2; }`,
    rough: 'roughnessFactor=gRough;',
    // Self-light with a warm rim, so the bird reads against a dark sky.
    emissive: `{ vec3 vd=normalize(vViewPosition); float rim=pow(1.-abs(dot(normalize(normal),vd)),2.5);
      float form=.5+.75*max(0.,dot(normalize(normal),normalize(vec3(-.35,.55,.75))));
      totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.86,.72)*uGlow*(gSelf*form+rim*(gSelf>0.?.5:0.));
      if(vMat>5.5&&vMat<6.5){ vec3 b=normalize(vN0); totalEmissiveRadiance+=diffuseColor.rgb*uGlow*(vec3(.30,.25,.17)*smoothstep(.35,-.8,b.y)+vec3(.12,.12,.13)*rim);
        totalEmissiveRadiance+=vec3(1.,.93,.82)*.75*smoothstep(.955,.985,dot(normalize(normal),normalize(vec3(-.4,.62,.68)))); }
      if(vMat>2.5&&vMat<3.5){ vec3 h=normalize(vN0); totalEmissiveRadiance+=vec3(1.,.9,.75)*smoothstep(.93,.97,dot(h,normalize(vec3(sign(vP.x)*.55,.6,.6))))*.9; } }`,
  });
}

// The sprig, hanging from its pivot: stems that fork in two again and again, a pair of paddle leaves
// at each end, and white berries sitting in the forks.
function buildSprig(rand) {
  const b = new Builder();
  const stem = rgb(0.2, 0.27, 0.07);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  const leaf = (o, dir, up, len, w) => {
    const side = up.clone().cross(dir).normalize(), nrm = dir.clone().cross(side).normalize();
    const tone = 0.8 + rand() * 0.45;
    const c = rgb(0.205 * tone, 0.275 * tone, 0.075 * tone);
    b.grid(4, 8, (u, t) => {
      // Paddle: narrow at the stalk, widest near the tip, blunt end
      const k = 2 * u - 1, s = 1 - Math.pow(1 - t, 1.6), ww = w * (0.16 + 0.84 * Math.pow(Math.sin((s * 0.94 + 0.02) * Math.PI * 0.5), 1.6)) * Math.sqrt(Math.max(0, 1 - Math.pow(s, 7)));
      const bend = -0.16 * s * s * len, cup = 0.22 * Math.abs(k) * ww;
      return [0, 1, 2].map((i) => {
        const a = ['x', 'y', 'z'][i];
        return o[a] + dir[a] * s * len + side[a] * k * ww + nrm[a] * (cup + bend);
      });
    }, c, LEAF);
  };
  const berry = (o, r) => {
    const g = new THREE.SphereGeometry(r, 12, 9), base = b.count, P = g.attributes.position, N = g.attributes.normal;
    const tone = 0.92 + rand() * 0.1;
    for (let i = 0; i < P.count; i++) {
      const down = N.getY(i) < -0.965;
      b.vertex([o.x + P.getX(i), o.y + P.getY(i), o.z + P.getZ(i)], [N.getX(i), N.getY(i), N.getZ(i)], down ? rgb(0.25, 0.22, 0.12) : rgb(0.86 * tone, 0.85 * tone, 0.74 * tone), BERRY);
    }
    for (let i = 0; i < g.index.count; i++) b.idx.push(base + g.index.getX(i));
  };
  const cluster = (o, n) => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + rand(), r = 0.0105 + rand() * 0.0035;
      berry(o.clone().add(V(Math.cos(a) * r * 1.05, -0.004 - rand() * 0.012, Math.sin(a) * r * 1.05)), r);
    }
  };
  const grow = (o, dir, plane, len, r, level) => {
    const end = o.clone().addScaledVector(dir, len);
    b.bar(o.toArray(), end.toArray(), r, r * 0.8, 6, stem, STEM);
    // Knuckle at each joint, as on the real plant
    b.bar(end.clone().addScaledVector(dir, -r * 1.3).toArray(), end.clone().addScaledVector(dir, r * 1.1).toArray(), r * 1.25, r * 1.1, 6, stem, STEM);
    const side = plane.clone().cross(dir).normalize();
    if (level === 0) {
      for (const s of [-1, 1]) {
        const d = dir.clone().multiplyScalar(0.72).addScaledVector(side, s * (0.6 + rand() * 0.25)).normalize();
        leaf(end, d, plane, 0.105 + rand() * 0.035, 0.0185 + rand() * 0.005);
      }
      if (rand() < 0.6) cluster(end, 2 + Math.floor(rand() * 2));
      return;
    }
    cluster(end, 2 + Math.floor(rand() * 2.4));
    if (rand() < 0.85) {
      for (const s of [-1, 1]) leaf(end, dir.clone().multiplyScalar(0.3).addScaledVector(plane, s).normalize(), side, 0.085 + rand() * 0.03, 0.0165);
    }
    for (const s of [-1, 1]) {
      const spread = (level === 3 ? 0.62 : 0.5) * (0.85 + rand() * 0.4);
      const d = dir.clone().multiplyScalar(Math.cos(spread)).addScaledVector(side, s * Math.sin(spread));
      d.y -= 0.06;
      d.normalize();
      const turn = plane.clone().applyAxisAngle(d, (s > 0 ? 1 : -1) * (0.9 + rand() * 0.5));
      grow(end, d, turn, len * (0.8 + rand() * 0.16), r * 0.8, level - 1);
    }
  };
  grow(V(0, 0.02, 0), V(0.02, -1, 0).normalize(), V(0, 0, 1), 0.085, 0.0068, 3);

  // Bow where the ribbon meets the stem
  const red = rgb(0.56, 0.012, 0.016);
  const band = (fn, n, w) => b.grid(1, n, (u, v) => fn(v, (2 * u - 1) * w), red, RIBBON);
  for (const s of [-1, 1]) {
    band((v, k) => {
      const a = v * TAU;
      return [s * (0.036 - 0.036 * Math.cos(a)) * 1.05, 0.012 + 0.024 * Math.sin(a) * (0.5 + 0.5 * (1 - Math.cos(a)) * 0.6) + 0.012 * (1 - Math.cos(a)) * 0.5 + k * 0.62, 0.013 + k * 0.8];
    }, 18, 0.0095);
    band((v, k) => [s * (0.006 + 0.05 * v) + k, 0.004 - 0.105 * v - 0.012 * Math.sin(v * 5), 0.016 + 0.014 * Math.sin(v * 4.2 + s)], 9, 0.0085);
  }
  b.box(0, 0.012, 0.012, 0.02, 0.02, 0.024, red, RIBBON);
  return b.build();
}

const RIBBON_LEN = 0.34;
function buildRibbon() {
  const b = new Builder();
  const red = rgb(0.56, 0.012, 0.016);
  b.grid(1, 34, (u, v) => {
    // A slow twist, so the light runs along it
    const a = 0.5 + 2.6 * v + 0.5 * Math.sin(v * 7), k = (2 * u - 1) * 0.0085;
    return [Math.cos(a) * k + 0.006 * Math.sin(v * 5), -v * RIBBON_LEN, Math.sin(a) * k + 0.005 * Math.sin(v * 6 + 1) - 0.005 * v];
  }, red, RIBBON);
  // Short loose end above the feet
  b.grid(1, 8, (u, v) => [(2 * u - 1) * 0.008 + 0.03 * v, 0.004 + 0.02 * Math.sin(v * 3.6), 0.05 * v + 0.004], red, RIBBON);
  return b.build();
}

export function createRobin() {
  const rand = random(25);
  const uniforms = { uGlow: { value: 1.25 } };
  const material = birdMaterial(uniforms);
  const group = new THREE.Group();
  group.name = 'robin';

  const bird = new THREE.Group();
  bird.add(new THREE.Mesh(buildBird(), material));
  const inner = buildWing(false), outer = buildWing(true);
  const wings = [1, -1].map((side) => {
    const flip = new THREE.Group();
    flip.scale.x = side;
    flip.position.set(side * 0.062, 0.05, 0.012);
    const arm = new THREE.Group(), hand = new THREE.Group();
    arm.rotation.order = hand.rotation.order = 'ZYX';
    hand.position.x = WRIST;
    arm.add(new THREE.Mesh(inner, material), hand);
    hand.add(new THREE.Mesh(outer, material));
    flip.add(arm);
    bird.add(flip);
    return { arm, hand };
  });

  const swing = new THREE.Group(), sprig = new THREE.Group();
  swing.position.set(...FEET);
  sprig.position.y = -RIBBON_LEN;
  sprig.add(new THREE.Mesh(buildSprig(rand), material));
  swing.add(new THREE.Mesh(buildRibbon(), material), sprig);
  group.add(bird, swing);

  let phase = 0, last = null;
  function update(time, s = {}) {
    const flap = clamp(s.flap ?? 1, 0, 1);
    // Wing beats speed up with flap; the phase is integrated so a change of flap never makes a jump.
    phase += clamp(last === null ? 0 : time - last, 0, 0.1) * TAU * lerp(4, 8.5, flap);
    last = time;
    const open = smoothstep(flap, 0, 0.35), beat = Math.sin(phase), lag = Math.sin(phase - 0.95);
    const up = Math.max(0, Math.cos(phase - 0.3));
    for (const w of wings) {
      // flap 0: a glide with the wings swept back. Open: a rowing stroke with the hand trailing.
      w.arm.rotation.set(lerp(0.3, -0.18 + 0.22 * Math.cos(phase), open), lerp(1.05, 0.12, open), lerp(-0.5, 0.2 + 0.78 * beat * lerp(0.6, 1, flap), open));
      w.hand.rotation.set(0, lerp(0.35, 0.1 + 0.55 * up, open), lerp(0.05, 0.05 + 0.6 * lag * lerp(0.6, 1, flap), open));
    }
    bird.position.y = -0.012 * beat * open;
    bird.rotation.x = 0.03 * Math.sin(phase - 1) * open;
    swing.position.y = FEET[1] + bird.position.y;
    swing.rotation.z = 0.085 * Math.sin(time * 2.1) + 0.02 * Math.sin(time * 5.3);
    swing.rotation.x = 0.06 * Math.sin(time * 1.7 + 1);
    sprig.rotation.z = 0.075 * Math.sin(time * 2.1 - 0.9);
    sprig.rotation.x = 0.05 * Math.sin(time * 1.7);
    sprig.rotation.y = 0.35 * Math.sin(time * 0.6);
  }
  update(0, { flap: 1 });
  return { group, update, uniforms };
}
