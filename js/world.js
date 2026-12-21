// The valley: a ring of mountains, a forest on the shore, and falling snow.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U, SKY_GLSL, SUN_AZ } from './sky.js';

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
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m;
}

function treeGeo() {
  // tiers of drooping boughs: ragged skirts, not smooth cones
  const parts = [], tiers = 7, S = 11;
  for (let i = 0; i < tiers; i++) {
    const f = i / (tiers - 1), r0 = 0.235 * (1 - f * 0.86), y0 = 0.10 + f * 0.70, h = 0.235 * (1 - f * 0.42);
    const pos = [], idx = []; pos.push(0, y0 + h, 0);
    for (let s = 0; s < S * 2; s++) { const a = (s / (S * 2)) * 6.2832 + i * 1.7, k = s % 2 ? 0.66 : 1.0 + 0.16 * Math.sin(s * 5.1 + i * 3); pos.push(Math.cos(a) * r0 * k, y0 - (s % 2 ? -0.03 : 0.022), Math.sin(a) * r0 * k); }
    for (let s = 0; s < S * 2; s++) idx.push(0, 1 + ((s + 1) % (S * 2)), 1 + s);
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g = g.toNonIndexed(); g.computeVertexNormals(); parts.push(g);
  }
  let t = new THREE.CylinderGeometry(0.012, 0.022, 0.16, 5, 1, true).toNonIndexed(); t.translate(0, 0.07, 0); t.deleteAttribute('uv'); parts.push(t);
  return mergeGeometries(parts);
}

export function createForest(count = 620) {
  const geo = treeGeo(), inst = new THREE.InstancedBufferGeometry(); inst.setAttribute('position', geo.attributes.position); inst.setAttribute('normal', geo.attributes.normal);
  const off = [], trees = []; let guard = 0;
  while (trees.length < count && guard++ < 20000) {
    const r = LAKE_R + 7 + Math.pow(rnd(), 1.5) * 105, a = rnd() * 6.2832, x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (vn(x * 0.035 + 2, z * 0.035) < 0.36 + 0.15 * rnd()) continue;
    if (Math.hypot(x + 25, z + 80) < 23) continue;                                     // the cabin's clearing
    let az = Math.atan2(x, z) - SUN_AZ; az = Math.atan2(Math.sin(az), Math.cos(az)); if (Math.abs(az) < 0.17 && rnd() < 0.94) continue; // leave the sun a window
    if (trees.some(t => Math.hypot(t.x - x, t.z - z) < 2.6)) continue;
    const h = 7 + rnd() * 9 * (0.55 + 0.45 * vn(x * 0.02, z * 0.02 + 7)); trees.push({ x, y: groundHeight(x, z) - 0.25, z, h, r }); off.push(x, groundHeight(x, z) - 0.25, z, h);
  }
  inst.setAttribute('off', new THREE.InstancedBufferAttribute(new Float32Array(off), 4)); inst.instanceCount = trees.length;
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, uGlow: GLOW.uGlow, uKiss: GLOW.uKiss },
    vertexShader: /* glsl */`attribute vec4 off; varying vec3 w; varying vec3 n; varying float vy; varying vec4 vo; uniform float uTime;
      void main(){ float a=off.x*3.1+off.z; mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a)); vec3 p=position*off.w; p.xz=R*p.xz; float sway=sin(uTime*.7+off.x)*.0016*p.y*p.y; p.x+=sway;
        w=p+off.xyz; n=normal; n.xz=R*n.xz; vy=position.y; vo=off; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: SKY_GLSL + /* glsl */`varying vec3 w; varying vec3 n; varying float vy; varying vec4 vo; uniform float uGlow; uniform vec2 uKiss;
      void main(){ vec3 N=normalize(n); if(!gl_FrontFacing) N=-N;
        float sn=smoothstep(.18,.62,N.y+(vn(w.xz*3.+w.y*2.)-.5)*.75+(h21(vo.xz)-.5)*.3);
        vec3 alb=mix(vec3(.016,.024,.024),vec3(.62,.68,.78),sn*.85);
        vec3 up=skyBase(vec3(0.,1.,0.))*1.5+skyBase(normalize(vec3(-uSun.x,.3,-uSun.z)))*.4;
        float d=max(dot(N,uKey),0.);
        vec3 col=alb*(up*(.4+.6*max(N.y,0.))+uKeyCol*d*.6);
        vec3 V=normalize(cameraPosition-w); float rim=pow(max(dot(-V,uSun),0.),6.); col+=uKeyCol*rim*.035*(1.-abs(N.y));
        float lit=smoothstep(0.,6.,uGlow-distance(vo.xz,uKiss)); col+=(alb+.02)*vec3(1.5,.72,.26)*lit*.26;
        float dist=length(w-cameraPosition); vec3 fog=skyBase(normalize(vec3(-V.x,.02,-V.z)));
        col=mix(col,fog,(1.-exp(-dist*.0011))*.85); gl_FragColor=vec4(col,1.); }` });
  const m = new THREE.Mesh(inst, mat); m.frustumCulled = false; m.userData.trees = trees; return m;
}

// When the cars touch, the forest lights up in a ring that spreads out from them.
export const GLOW = { uGlow: { value: -20 }, uKiss: { value: new THREE.Vector2() }, uPx: { value: 1 } };
export function createFairyLights(trees, per = 34) {
  const near = [...trees].sort((a, b) => a.r - b.r).slice(0, 300), p = [], s = [];
  for (const t of near) for (let i = 0; i < per; i++) {
    const f = (i + rnd() * 0.6) / per, a = f * 30 + t.x, y = 0.12 + f * 0.82, r = 0.225 * (1 - f * 0.92);
    p.push(t.x + Math.cos(a) * r * t.h, t.y + y * t.h, t.z + Math.sin(a) * r * t.h); s.push(rnd());
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('s', new THREE.Float32BufferAttribute(s, 1));
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, ...GLOW },
    vertexShader: /* glsl */`attribute float s; uniform float uGlow,uTime,uPx; uniform vec2 uKiss; varying float a;
      void main(){ vec4 v=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*v; float d=uGlow-distance(position.xz,uKiss)-s*4.;
        float on=smoothstep(0.,2.5,d); a=on*(.55+.45*sin(uTime*(1.2+s*2.)+s*40.))+exp(-d*d*.25)*1.6*step(-3.,d); gl_PointSize=clamp(uPx*(.34)/-v.z,1.6,26.); if(a<.004) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: 'varying float a; void main(){ float d=length(gl_PointCoord-.5)*2.; float c=exp(-d*d*5.); gl_FragColor=vec4(vec3(4.6,2.15,.68)*a*c,1.); }' });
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
