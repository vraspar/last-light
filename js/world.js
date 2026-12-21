// The valley: a ring of mountains, a forest on the shore, and falling snow.
import * as THREE from 'three';
import { U, SKY_GLSL, SUN_AZ } from './sky.js';
import { plantForest, stand } from './trees.js';

export const LAKE_R = 66;
let seed = 7; export const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

const H = (x, y) => { let h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  return (H(i, j) * (1 - f) + H(i + 1, j) * f) * (1 - g) + (H(i, j + 1) * (1 - f) + H(i + 1, j + 1) * f) * g; };
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const ridged = (x, y, o = 5) => { let s = 0, a = 0.5, w = 1; for (let k = 0; k < o; k++) { let n = 1 - Math.abs(2 * vn(x, y) - 1); n *= n * w; w = Math.min(1, n * 1.8); s += n * a; a *= 0.5; const t = x * 1.7 + y * 1.1 + 5.2; y = -x * 1.1 + y * 1.7 + 1.3; x = t; } return s; };

export function groundHeight(x, z) {
  const r = Math.hypot(x, z); if (r < LAKE_R) return 0;
  let az = Math.atan2(x, z) - SUN_AZ; az = Math.atan2(Math.sin(az), Math.cos(az));
  const valley = 1 - 0.80 * Math.exp(-((az / 0.30) ** 2)); // the sun sets in a gap
  const bank = ss(LAKE_R - 1, LAKE_R + 4, r) * 0.55 + ss(LAKE_R + 1, LAKE_R + 24, r) * (1.2 + 1.8 * vn(x * 0.06, z * 0.06));
  const hill = ss(95, 420, r) * (18 + 60 * vn(x * 0.006 + 9, z * 0.006)) * (0.35 + 0.65 * valley);
  const mtn = ss(240, 980, r) * 640 * ridged(x * 0.00155 + 3.7, z * 0.00155 + 1.9, 4) * valley;
  return bank + hill + mtn;
}

let bank = null; // the shore part of the ground, kept for the shadows of the trees
export function createTerrain() {
  const A = 420, R = 92, pos = [], idx = [];
  const rs = []; for (let i = 0; i < R; i++) rs.push(LAKE_R - 1.4 + 1700 * Math.pow(i / (R - 1), 2.35));
  const ridge = new Float32Array(512 * 4);
  for (let i = 0; i < R; i++) for (let j = 0; j <= A; j++) {
    const a = (j / A) * Math.PI * 2 - Math.PI, x = Math.sin(a) * rs[i], z = Math.cos(a) * rs[i], y = i === 0 ? -0.6 : groundHeight(x, z) - 0.36 * (1 - ss(LAKE_R, LAKE_R + 5, rs[i])) * (0.35 + vn(x * 0.21 + 9, z * 0.21)); // the snow bank wanders over the ice, so the shore is not a drawn circle
    pos.push(x, y, z);
    const k = Math.min(511, Math.floor((j / A) * 512)); const e = (y - 1.5) / rs[i];
    for (const q of [k, Math.min(511, k + 1)]) ridge[q * 4] = Math.max(ridge[q * 4], e);
  }
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < A; j++) { const a = i * (A + 1) + j, b = a + A + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal; if (n.getY(0) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  const tex = new THREE.DataTexture(ridge, 512, 1, THREE.RGBAFormat, THREE.FloatType);
  tex.wrapS = THREE.RepeatWrapping; tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.needsUpdate = true;
  U.uRidge.value = tex;
  const mat = new THREE.ShaderMaterial({
    uniforms: U, vertexShader: 'varying vec3 w; varying vec3 n; void main(){ w=position; n=normal; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
    fragmentShader: SKY_GLSL + /* glsl */`
      varying vec3 w; varying vec3 n;
      void main(){
        vec3 N=normalize(n); float r=length(w.xz);
        float far=smoothstep(150.,500.,r);
        // break up the surface: rock ribs and wind-packed snow
        float a=fbm(w.xz*.021+w.y*.03), b=fbm(w.xz*.09+w.y*.11), c=fbm(w.xz*.45);
        float top=smoothstep(.35,.95,abs(normalize(w-cameraPosition).y)); // from above, soft drifts, not cloud shapes
        N=normalize(N+vec3(a-.5,0.,b-.5)*mix(.35,1.05,far)*(1.-.82*top)+vec3(c-.47,0.,fbm(w.xz*.45+9.)-.47)*.34*(1.-far)*(1.-.55*top));
        float slope=1.-normalize(n).y;
        float rock=smoothstep(.30,.52,slope+(b-.5)*.5+(a-.5)*.4)*far;
        // dark forest climbs the lower slopes
        float tree=smoothstep(.42,.60,fbm(w.xz*.012+4.)+(fbm(w.xz*.19+7.)-.47)*.42)*smoothstep(110.,190.,r)*(1.-smoothstep(70.,150.,w.y+(a-.5)*70.));
        vec3 alb=mix(vec3(.80,.85,.93),vec3(.085,.08,.085),rock); alb=mix(alb,vec3(.018,.026,.028),tree*.93);
        vec3 up=mix(skyBase(vec3(0.,1.,0.)),skyBase(normalize(vec3(-uSun.x,.45,-uSun.z))),.45)*1.55+vec3(.012,.024,.05)*(1.-uT*.8);
        // high faces keep the last sun: alpenglow
        vec3 K=normalize(uKey+vec3(0.,mix(.10,.02,uT),0.));
        float hi=smoothstep(mix(-40.,150.,uT),mix(120.,420.,uT),w.y+30.*(1.-uT));
        float d=max(dot(N,K),0.);
        vec3 glow=mix(vec3(1.),vec3(1.25,.72,.80),far);
        vec3 col=alb*(up*(.50+.50*N.y)+uKeyCol*glow*(d*1.05+max((dot(N,K)+.18)/1.18,0.)*.12*(1.-far))*mix(1.,hi,far));
        vec3 vd=normalize(w-cameraPosition); float dist=length(w-cameraPosition);
        vec3 fog=skyBase(normalize(vec3(vd.x,max(vd.y,0.)*.4+.015,vd.z)));
        col=mix(col,fog,(1.-exp(-dist*mix(.00052,.00042,uT)))*.92*(1.-smoothstep(.25,.9,abs(vd.y))));
        gl_FragColor=vec4(col,1.);
      }`,
  });
  bank = { at: g.attributes.position, idx: idx.slice(0, rs.filter(r => r < SHADE_R1).length * A * 6) };
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m;
}

const RING = LAKE_R + 20, SHADE_R0 = 64, SHADE_R1 = 176; // trees up to RING carry the lights
export function createForest(count = 620) {
  const trees = [], low = count < 500, sx = Math.sin(SUN_AZ), sz = Math.cos(SUN_AZ), rr = (a, b) => a + (b - a) * rnd();
  const open = (x, z, r) => { let az = Math.atan2(x, z) - SUN_AZ; az = Math.atan2(Math.sin(az), Math.cos(az)); return Math.hypot(x + 25, z + 80) < 23 || (Math.abs(az) < 0.17 && rnd() < 0.96); }; // the cabin's clearing, and a window for the sun
  const plant = (a, r, h, gap, v) => {
    const x = Math.sin(a) * r, z = Math.cos(a) * r; if (open(x, z, r) || trees.some(t => Math.hypot(t.x - x, t.z - z) < gap)) return; const k = rnd();
    trees.push({ x, y: groundHeight(x, z) - 0.22, z, h, r, v: v ?? (h < 5.5 ? 3 : k < 0.44 ? 0 : k < 0.78 ? 1 : k < 0.92 ? 2 : 3), yaw: rr(0, 6.2832), wide: rr(0.84, 1.18), lx: rr(-0.03, 0.03) * (rnd() < 0.12 ? 2.6 : 1), lz: rr(-0.03, 0.03) * (rnd() < 0.12 ? 2.6 : 1), snow: rr(0.74, 1), lit: 1 - ss(RING, RING + 12, r) });
  };
  // the ring at the shore never opens wide, so from above it is a wreath; its clearings hold young trees, so from the ice it is a forest edge
  const n1 = low ? 118 : 150, n2 = low ? 84 : 122;
  for (let i = 0; i < n1; i++) { const a = (i + rr(-0.42, 0.42)) / n1 * 6.2832, c = vn(Math.sin(a) * 7 + 20, Math.cos(a) * 7 + 20), tall = c > 0.40 + rr(-0.12, 0.12); plant(a, LAKE_R + (tall ? rr(6.0, 11.5) : rr(4.2, 8.0)), tall ? rr(7, 10.5) + 5.5 * rnd() * c : rr(2.4, 5.2), 1.5); }
  for (let i = 0; i < n2; i++) { const a = (i + rr(-0.45, 0.45)) / n2 * 6.2832; plant(a, LAKE_R + rr(12, 19), rr(8.5, 12.5) + 4 * rnd() * vn(Math.sin(a) * 9 + 3, Math.cos(a) * 9), 2.0); }
  for (let guard = 0; trees.length < count && guard < 20000; guard++) { // behind it: clumps and clearings up the slope
    const r = LAKE_R + 17 + Math.pow(rnd(), 1.35) * 95, a = rnd() * 6.2832, x = Math.sin(a) * r, z = Math.cos(a) * r; if (vn(x * 0.045 + 2, z * 0.045) < 0.42 + 0.14 * rnd()) continue;
    plant(a, r, rnd() < 0.12 ? rr(3.5, 5.5) : 7 + rnd() * 9 * (0.55 + 0.45 * vn(x * 0.02, z * 0.02 + 7)), 2.3);
  }
  for (const t of trees) { t.shade = -9; for (const o of trees) { const dx = o.x - t.x, dz = o.z - t.z, d = dx * sx + dz * sz, l = Math.abs(dx * sz - dz * sx); if (d > 1.5 && l < 0.13 * o.h + 0.4) t.shade = Math.max(t.shade, o.y + o.h * (0.92 - 0.5 * l / (0.13 * o.h + 0.4)) - d * 0.14 - t.y); } } // the row in front takes the low sun from the foot of the next
  const f = plantForest(trees, GLOW, low); if (bank) f.add(treeShade(trees, sx, sz)); return f;
}

// Long soft shadows and the dark hollow at each foot, painted once around the shore and laid over the ground's own triangles.
function treeShade(trees, sx, sz) {
  const W = 2048, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter';
  const dab = col => { const d = document.createElement('canvas'); d.width = d.height = 48; const q = d.getContext('2d'), l = q.createRadialGradient(24, 24, 0, 24, 24, 24); for (const [s, a] of [[0, 1], [0.35, 0.78], [0.7, 0.22], [1, 0]]) l.addColorStop(s, `rgba(${col},${a})`); q.fillStyle = l; q.fillRect(0, 0, 48, 48); return d; }, sun = dab('255,0,0'), foot = dab('0,255,0');
  const put = (img, x, z, R, a) => { const r = Math.hypot(x, z); if (r < SHADE_R0 + 1 || r > SHADE_R1) return; const w = 2 * R / (6.2832 * r) * W, h = 2 * R / (SHADE_R1 - SHADE_R0) * H, u = (Math.atan2(x, z) / 6.2832 + 0.5) * W, v = (r - SHADE_R0) / (SHADE_R1 - SHADE_R0) * H; g.globalAlpha = a; g.drawImage(img, u - w / 2, v - h / 2, w, h); if (u < w) g.drawImage(img, u - w / 2 + W, v - h / 2, w, h); if (u > W - w) g.drawImage(img, u - w / 2 - W, v - h / 2, w, h); };
  for (const t of trees) { const R = 0.17 * t.h * t.wide, L = t.h * 3.6; put(foot, t.x, t.z, R * 1.5, 0.95); for (let s = R * 0.4; s < L; s += R * 0.75) put(sun, t.x - sx * s, t.z - sz * s, Math.max(0.5, R * 1.25 * (1 - 0.8 * s / L)), 0.62 * (1 - s / L)); }
  const tex = new THREE.CanvasTexture(c); tex.wrapS = THREE.RepeatWrapping; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.flipY = false;
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', bank.at); geo.setIndex(bank.idx);
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, uniforms: { uKeyCol: U.uKeyCol, uShade: { value: tex } },
    vertexShader: 'varying vec2 q; void main(){ q=position.xz; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 q; uniform vec3 uKeyCol; uniform sampler2D uShade; void main(){ float r=length(q); vec4 s=texture2D(uShade,vec2(atan(q.x,q.y)/6.2831853+.5,(r-${SHADE_R0}.)/${SHADE_R1 - SHADE_R0}.)); float k=smoothstep(${LAKE_R}.,${LAKE_R + 4}.,r);
      gl_FragColor=vec4(mix(vec3(1.),vec3(.30,.45,.74),s.r*k*.85*smoothstep(0.,.45,uKeyCol.r/5.9))*mix(vec3(1.),vec3(.36,.42,.52),s.g*k),1.); }` });
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = -1; return m;
}

// When the cars touch, the forest lights up in a ring that spreads out from them.
export const GLOW = { uGlow: { value: -20 }, uKiss: { value: new THREE.Vector2() }, uPx: { value: 1 } };
export function createFairyLights(trees, per = 34) {
  // every stretch of shore gets the same number of lights, wound round its trees and hung on real boughs
  const ARCS = 60, arcs = Array.from({ length: ARCS }, () => []), p = [], s = [], foot = []; for (const t of trees) if (t.lit > 0) arcs[Math.floor((Math.atan2(t.x, t.z) / 6.2832 + 0.5) * ARCS) % ARCS].push(t);
  const each = 300 * per / arcs.filter(a => a.length > 1).length, size = t => Math.pow(t.h, 1.4) * t.lit * (t.r < LAKE_R + 12 ? 1.5 : 1);
  for (const arc of arcs) { const all = arc.reduce((n, t) => n + size(t), 0); for (const t of arc) {
    const n = Math.min(Math.round(each * size(t) / all), Math.round(per * 0.32 * t.h)), used = new Set(), turns = 3.2 + t.h * 0.32, a0 = t.yaw * 3;
    for (let i = 0, from = 0; i < n; i++) { const f = 1 - Math.sqrt(1 - (i + rnd() * 0.7) / n * 0.97), a = a0 + f * turns * 6.2832, ca = Math.cos(a), sa = Math.sin(a), y = 0.06 + f * 0.9; let best = -1, bd = 1e9; // more lights where the tree is wide
      while (from < t.spots.length - 1 && t.spots[from][1] < y - 0.07) from++;
      for (let k = from; k < t.spots.length; k++) { const q = t.spots[k], h = q[1] - y; if (h > 0.07 && best >= 0) break; if (used.has(k)) continue; const d = h * h * 9 + (1 - q[4] * ca - q[5] * sa) * q[3] * q[3] * 6 - q[3] * 0.05; if (d < bd) { bd = d; best = k; } }
      if (best < 0) break; used.add(best); p.push(...stand(t, t.spots[best])); foot.push(t.x, t.y); s.push(rnd()); }
    p.push(...stand(t, [0, 0.35, 0])); foot.push(t.x, t.y); s.push(2 + rnd()); // the soft light around a whole tree, seen only from far off
  } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('s', new THREE.Float32BufferAttribute(s, 1)); g.setAttribute('foot', new THREE.Float32BufferAttribute(foot, 2));
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, ...GLOW },
    vertexShader: /* glsl */`attribute float s; attribute vec2 foot; uniform float uGlow,uTime,uPx; uniform vec2 uKiss; varying float a; varying vec3 c;
      void main(){ vec3 w=position; float h=w.y-foot.y; w.x+=sin(uTime*.7+foot.x)*.0016*h*h; vec4 v=viewMatrix*vec4(w,1.); v.xyz*=1.-.22/max(-v.z,1.); gl_Position=projectionMatrix*v; float all=step(1.5,s), k=fract(s), d=uGlow-distance(position.xz,uKiss)-k*4.;
        float berry=step(.90,fract(k*61.7)); c=mix(vec3(4.6,2.15,.68),vec3(4.4,.16,.09),berry);
        float on=smoothstep(0.,2.5,d); a=on*(.55+.45*sin(uTime*(1.2+k*2.)+k*40.))+exp(-d*d*.25)*1.6*step(-3.,d); gl_PointSize=clamp(uPx*(.34+.10*berry)/-v.z,3.2,26.);
        if(all>.5){ c=vec3(1.9,.74,.17); a=on*.20*smoothstep(55.,120.,-v.z); gl_PointSize=min(uPx*(h*2.1+1.2)/-v.z,120.); } if(a<.004) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: 'varying float a; varying vec3 c; void main(){ float d=length(gl_PointCoord-.5)*2.; float k=exp(-d*d*5.); gl_FragColor=vec4(c*a*k,1.); }' });
  const m = new THREE.Points(g, mat); m.frustumCulled = false; return m;
}

export function createSnowfall(count = 2600) {
  const p = new Float32Array(count * 3), s = new Float32Array(count); for (let i = 0; i < count; i++) { p[i * 3] = rnd(); p[i * 3 + 1] = rnd(); p[i * 3 + 2] = rnd(); s[i] = rnd(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('s', new THREE.BufferAttribute(s, 1));
  const uni = { ...U, uCam: { value: new THREE.Vector3() }, uPx: GLOW.uPx, uAmt: { value: 1 } };
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: uni,
    vertexShader: /* glsl */`attribute float s; uniform vec3 uCam; uniform float uTime,uPx; varying float a; const vec3 B=vec3(44.,22.,44.);
      void main(){ vec3 q=position*B; q.y-=uTime*(.7+s*.7); q.x+=sin(uTime*.35+s*30.)*1.1+uTime*.35; q.z+=cos(uTime*.3+s*17.)*.9;
        vec3 w=mod(q-uCam+B*.5,B)-B*.5+uCam; vec4 v=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*v; float z=-v.z;
        gl_PointSize=clamp(uPx*(.018+.022*s)/max(z,.3),1.,16.); a=smoothstep(.4,2.2,z)*(1.-smoothstep(14.,22.,z))*step(.02,w.y); }`,
    fragmentShader: SKY_GLSL + 'varying float a; uniform float uAmt; void main(){ float d=length(gl_PointCoord-.5)*2.; float c=smoothstep(1.,.2,d); vec3 l=skyBase(vec3(0.,.6,0.))*1.6+skyBase(normalize(vec3(uSun.x,.06,uSun.z)))*.45; gl_FragColor=vec4(l+.02,a*c*.62*uAmt); }' });
  const m = new THREE.Points(g, mat); m.frustumCulled = false; m.userData.u = uni; return m;
}
