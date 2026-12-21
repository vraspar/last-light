// Spruces under snow. One description of a tree makes everything: the close mesh, the lighter mesh behind it, the
// picture used far away, and the places where a fairy light can hang.
import * as THREE from 'three';
import { U, SKY_GLSL } from './sky.js';

let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, rr = (a, b) => a + (b - a) * rnd();
const mix = (a, b, k) => a + (b - a) * k, cl = (x, a, b) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

// ---------- a spray of twigs seen from above, four times: needles, and the snow that rests on them
const TW = 1024, TH = 512, CW = 512, CH = 256;
const half = u => Math.min(1, 0.34 + u * 2.2) * (1 - 0.86 * Math.pow(Math.max(0, (u - 0.34) / 0.66), 1.5)); // how wide it is along its length
function sprayTexture() {
  const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH; const g = cv.getContext('2d', { willReadFrequently: true }), hs = new Float32Array(TW * TH);
  const SH = 7, paths = Array.from({ length: SH }, () => new Path2D()), twigs = new Path2D();
  const dome = (x, y, r, k, x0, y0) => { // lumps join by the higher one, so soft creases stay between them
    const A = rr(0, 3.14), e = rr(1, 1.7), ca = Math.cos(A), sa = Math.sin(A);
    for (let j = Math.max(y0 + 3, Math.floor(y - r)); j <= Math.min(y0 + CH - 4, y + r); j++) for (let i = Math.max(x0 + 1, Math.floor(x - r)); i <= Math.min(x0 + CW - 4, x + r); i++) { const X = i - x, Y = j - y, d = ((X * ca + Y * sa) ** 2 + ((Y * ca - X * sa) * e) ** 2) / (r * r); if (d < 1) { const h = Math.pow(1 - d, 0.6) * r * k, q = j * TW + i; if (h > hs[q]) hs[q] = h; } } };
  const twig = (x, y, a, len, deep, x0, y0, load) => {
    const n = Math.max(3, Math.round(len / 3.6)), wob = rr(0, 6.28), turn = rr(-0.014, 0.008) * Math.sign(Math.sin(a)); let next = Math.round(rr(3, 6)), gap = rr(0.2, 1); twigs.moveTo(x, y);
    for (let i = 0; i <= n; i++) {
      const t = i / n, nl = (deep ? 11 : 13.5) * (1 - 0.4 * t * t) * rr(0.7, 1.2), P = paths[cl(Math.floor(rr(0, 4.2) + t * 2.6), 0, SH - 1)];
      for (const s of [-1, 1]) { const b = a + s * rr(0.35, 0.95) * (1 - 0.4 * t); P.moveTo(x, y); P.lineTo(x + Math.cos(b) * nl, y + Math.sin(b) * nl); }
      const lump = 0.5 + 0.5 * Math.sin(i * 0.33 + wob) + rr(-0.25, 0.25);
      if (load && t > 0.06 && t < 0.88 && lump > gap * 0.30) dome(x + rr(-3, 3), y + rr(-3, 3), mix(7, deep ? 11 : 18, lump) * load * (1 - 0.35 * t), 0.85, x0, y0);
      if (!deep && i === next && t < 0.84) { next += Math.round(rr(3.5, 7)); const s = rnd() < 0.5 ? -1 : 1; twig(x, y, a + s * rr(0.5, 1.05), len * (1 - t) * rr(0.3, 0.7) + 10, 1, x0, y0, rnd() < 0.5 ? load * rr(0.7, 1) : 0); }
      a += turn + rr(-0.05, 0.05); x += Math.cos(a) * len / n; y += Math.sin(a) * len / n; twigs.lineTo(x, y);
    }
  };
  for (let c = 0; c < 4; c++) {
    const x0 = (c & 1) * CW, y0 = (c >> 1) * CH, bow = rr(-14, 14), cy = u => y0 + CH / 2 + Math.sin(u * 2.8) * bow, W = [1, 0.92, 1.08, 0.80][c];
    for (const s of [-1, 1]) for (let x = rr(4, 24); x < 455; x += rr(20, 46)) { const u = x / 500, a = mix(1.00, 0.46, u) + rr(-0.24, 0.24); twig(x0 + x, cy(u), s * a, Math.max(24, Math.min(half(u) * 104, 112) / Math.sin(a) * rr(0.55, 1.05)), 0, x0, y0, W * (rnd() < 0.86 ? rr(0.7, 1.15) : 0)); }
    twig(x0 + 420, cy(0.84), rr(-0.08, 0.08), 76, 0, x0, y0, W * 0.8);
    for (let x = 12; x < 450; x += rr(8, 20)) if (rnd() < 0.85) dome(x0 + x, cy(x / 500) + rr(-6, 6), rr(13, 23) * (1 - 0.35 * x / 500) * W, 0.8, x0, y0);
  }
  g.lineCap = 'round'; g.strokeStyle = 'rgb(26,26,26)'; g.lineWidth = 2.8; g.stroke(twigs); g.lineWidth = 1.9;
  paths.forEach((p, i) => { const v = 22 + i * 13; g.strokeStyle = `rgb(${v},${v},${v})`; g.stroke(p); });
  const src = g.getImageData(0, 0, TW, TH).data, out = new Uint8Array(TW * TH * 4);
  for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) { // red, green: which way the surface leans; blue: dark needle to deep snow; alpha: what is there
    const q = j * TW + i, h = hs[q]; if (!h && !src[q * 4 + 3]) { out[q * 4] = 112; out[q * 4 + 1] = 127; out[q * 4 + 2] = 38; continue; } const l = hs[q - 1] || 0, r = hs[q + 1] || 0, u = hs[q - TW] || 0, d = hs[q + TW] || 0, k = sm(0.8, 3.2, h), na = src[q * 4 + 3] / 255, nv = na > 0.02 ? src[q * 4] / 255 : 0.15;
    out[q * 4] = 127.5 + 127.5 * cl((l - r) * 0.42 * k + (nv - 0.2) * (1 - k), -1, 1); out[q * 4 + 1] = 127.5 + 127.5 * cl((u - d) * 0.42 * k, -1, 1);
    out[q * 4 + 2] = 255 * mix(nv, 0.60 + 0.40 * sm(1, 9, h), k); out[q * 4 + 3] = 255 * Math.max(na, k);
  }
  return mipped(out, TW, TH);
}
function mipped(data, w, h) { // each smaller copy keeps the share of the picture that is solid, so far boughs do not thin out
  const mips = [{ data, width: w, height: h }], share = d => { const H = new Uint32Array(256); for (let i = 3; i < d.length; i += 4) H[d[i]]++; return H; };
  let want = 0; { const H = share(data); for (let i = 128; i < 256; i++) want += H[i]; want /= w * h; }
  let cur = new Float32Array(data);
  while (w > 8 && h > 4) {
    const W = w >> 1, HH = h >> 1, nx = new Float32Array(W * HH * 4), o = new Uint8Array(W * HH * 4);
    for (let j = 0; j < HH; j++) for (let i = 0; i < W; i++) { let a = 0, r = 0, g = 0, b = 0, q0 = (j * 2 * w + i * 2) * 4; for (const q of [q0, q0 + 4, q0 + w * 4, q0 + w * 4 + 4]) { const A = cur[q + 3] + 0.5; a += A; r += cur[q] * A; g += cur[q + 1] * A; b += cur[q + 2] * A; } const q = (j * W + i) * 4; nx[q] = r / a; nx[q + 1] = g / a; nx[q + 2] = b / a; nx[q + 3] = a / 4 - 0.5; }
    for (let i = 0; i < nx.length; i++) o[i] = nx[i]; const H = share(o); let c = 0, th = 255; while (th > 8 && c < want * W * HH) c += H[th--]; const s = 128 / Math.max(th, 24); for (let i = 3; i < o.length; i += 4) o[i] = Math.min(255, nx[i] * s);
    mips.push({ data: o, width: W, height: HH }); cur = nx; w = W; h = HH;
  }
  const t = new THREE.DataTexture(data, TW, TH, THREE.RGBAFormat); t.mipmaps = mips; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 3; t.needsUpdate = true; return t;
}

// ---------- the trees themselves; all lengths are parts of the tree's height
const KINDS = [ // whorls, radius, shape, lowest bough, boughs in a whorl, how many are missing, how far they hang
  { n: 27, R: 0.200, p: 0.64, y0: 0.030, m: 7.4, gap: 0.05, sag: 0.66 },             // the full one
  { n: 31, R: 0.135, p: 0.56, y0: 0.040, m: 6.4, gap: 0.08, sag: 0.90 },             // the narrow one, hanging boughs
  { n: 25, R: 0.175, p: 0.60, y0: 0.060, m: 5.6, gap: 0.28, sag: 0.66, snap: 0.90 }, // the old one: thin, uneven, its top broken off
  { n: 16, R: 0.245, p: 0.76, y0: 0.020, m: 7.0, gap: 0.04, sag: 0.50 },             // the young one
];
const bend = (b, t) => b.up - b.sag * sm(0, 0.8, t) * 1.2 + b.lift * sm(0.72, 1, t);
const along = (b, t) => { let [x, y, z] = b.o, th = bend(b, t); const N = 8; for (let i = 0; i < N; i++) { const q = Math.min(t, (i + 1) / N) - Math.min(t, i / N); if (q <= 0) break; const h = bend(b, (i + 0.5) / N), c = Math.cos(h) * q * b.L; x += Math.cos(b.a) * c; z += Math.sin(b.a) * c; y += Math.sin(h) * q * b.L; } return [x, y, z, th]; }; // a bough leaves the trunk, hangs under its load, and lifts a little at the tip
function grow(K) {
  const B = [], bump = []; for (let i = 0; i < 6; i++) bump.push([rr(0, 6.28), rr(0.05, 0.95), rr(-0.32, 0.24)]); const rad = f => K.R * Math.pow(1 - f, K.p) * (0.78 + 0.22 * sm(0, 0.14, f));
  const spray = o => { B.push({ c: Math.floor(rnd() * (o.main ? 3 : 4)), flip: rnd() < 0.5, s: rr(0.62, 1), ...o }); return B[B.length - 1]; };
  for (let k = 0; k < K.n; k++) {
    const f0 = (k + rr(0.1, 0.9)) / K.n; if (K.snap && f0 > K.snap) continue; const n = Math.round(mix(K.m, K.m * 0.80, f0) + rr(-0.6, 0.6)), a0 = k * 2.39;
    for (let j = 0; j < n; j++) {
      if (rnd() < K.gap * (1.3 - f0)) continue; const f = cl(f0 + rr(-0.5, 0.5) / K.n, 0, 0.98), a = a0 + (j + rr(-0.34, 0.34)) * 6.2832 / n; let grew = 1; for (const [ba, bf, bs] of bump) grew += bs * Math.exp(-((f - bf) ** 2) * 60) * Math.max(0, Math.cos(a - ba));
      const L = Math.max(0.030, rad(f) * grew * rr(0.76, 1.16) * (rnd() < 0.08 ? 0.6 : 1)) * 1.08, big = sm(0.05, 0.12, L), y = K.y0 + (0.965 - K.y0) * f;
      const b = spray({ o: [0, y, 0], a, L, w: L * mix(0.42, 0.30, big) + 0.006, up: mix(0.02, 0.80, Math.pow(f, 1.6)) + rr(-0.16, 0.16), sag: K.sag * mix(1.15, 0.72, f) * rr(0.75, 1.25), lift: rr(0.05, 0.36), f, main: 1 });
      if (L > 0.045) for (const s of [-1, 1]) for (let t = rr(0.22, 0.42); t < 0.82; t += rr(0.24, 0.36) / mix(0.8, 1.1, big)) { const [x, yy, z, th] = along(b, t), l = L * mix(0.62, 0.34, t) * rr(0.75, 1.2); spray({ o: [x, yy, z], a: a + s * rr(0.55, 1.0), L: l, w: l * 0.36 + 0.004, up: th - rr(0.0, 0.25), sag: b.sag * rr(0.8, 1.5), lift: rr(0, 0.3), f, main: 0 }); }
    }
  }
  if (!K.snap) for (let j = 0; j < 2; j++) B.push({ o: [0, 0.935, 0], a: j * 1.57, L: 0.07, w: 0.009, up: 1.5, sag: 0.02, lift: 0, c: j, flip: false, s: 0.4, f: 0.96, main: 1 }); // the leader
  return { K, B, rad };
}
function mesh(T, rows, fat) { // rows(bough): where to cut it along its length, or nothing to leave it out
  const P = [], N = [], G = [], UV = [], X = [], I = [], put = (p, n, g, u, v, x) => { P.push(...p); N.push(...n); G.push(...g); UV.push(u, v); X.push(...x); };
  const sides = 5; for (const [y, r] of [[-0.02, 0.0120], [0.5, 0.0062], [T.K.snap ? T.K.snap + 0.03 : 0.97, 0.0014]]) for (let s = 0; s < sides; s++) { const a = s / sides * 6.2832 + y * 3; put([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a), 0.1, Math.sin(a)], [0, 1, 0], -1, s / sides, [0.4, 0, 0.03 + r]); }
  for (let k = 0; k < 2; k++) for (let s = 0; s < sides; s++) { const a = k * sides + s, b = k * sides + (s + 1) % sides; I.push(a, a + sides, b, b, a + sides, b + sides); }
  let nth = 0; for (const b of T.B) {
    const ts = rows(b, b.main ? nth++ : 0); if (!ts) continue; const o = P.length / 3, ca = Math.cos(b.a), sa = Math.sin(b.a), R = Math.max(T.rad(b.f), 0.03);
    ts.forEach((t, i) => {
      const [x, y, z, th] = along(b, t), wr = Math.min(1, half(t) * 1.06 + 0.05), w = b.w * wr * fat, fl = mix(0.75, 0.45, t), c = Math.cos(th), s = Math.sin(th), up = [-ca * s, c, -sa * s], tn = [ca * c, s, sa * c], sd = [-sa, 0, ca], ao = 0.10 + 0.90 * Math.pow(cl(Math.hypot(x, z) / R, 0, 1), 1.25);
      for (const e of [-1, 0, 1]) { const q = Math.abs(e), cf = Math.cos(fl * q), sf = Math.sin(fl * q), p = [x + sd[0] * e * w * cf - up[0] * w * sf, y - up[1] * w * sf, z + sd[2] * e * w * cf - up[2] * w * sf];
        put(p, [0, 1, 2].map(k => up[k] * cf + sd[k] * e * sf), tn, (b.c & 1) * 0.5 + (0.004 + t * 0.985) * 0.5, (b.c >> 1) * 0.5 + (0.5 + 0.49 * wr * e * (b.flip ? -1 : 1)) * 0.5, [ao * mix(1, 0.72, q), b.s, R + 0.02]); }
      if (i) for (const k of [0, 1]) { const a = o + (i - 1) * 3 + k; I.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
    });
  }
  const g = new THREE.InstancedBufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); f('position', P, 3); f('normal', N, 3); f('along', G, 3); f('uv', UV, 2); f('aux', X, 3); g.setIndex(I); return g;
}

// ---------- light, the same for every distance
const HEAD = /* glsl */`attribute vec4 iA,iB,iC,iD; uniform float uGlow; uniform vec2 uKiss;
  varying vec4 vFog; varying vec3 vUp; varying vec3 vSee; varying vec3 vSun; varying vec2 vFade;
  // iA: foot and height. iB: turn (cos, sin), width, height of the shadow that falls on it. iC: lean, snow, share of this level. iD: kind, lights
  float sway(float y){ return sin(uTime*.7+iA.x)*.0016*y*y; }
  void air(vec3 w,float through){ vec3 d=w-cameraPosition; float l=length(d); d/=l; vSee=-d;
    vFog=vec4(skyBase(normalize(vec3(d.x,max(d.y,0.)*.4+.015,d.z))),(1.-exp(-l*mix(.00062,.0005,uT)))*.92*(1.-smoothstep(.25,.9,abs(d.y))));
    vUp=mix(skyBase(vec3(0.,1.,0.)),skyBase(normalize(vec3(-uSun.x,.40,-uSun.z))),.42)*1.6+vec3(.010,.020,.042)*(1.-uT*.8);
    float lit=smoothstep(0.,6.,uGlow-distance(iA.xz,uKiss))*iD.y; vSun=vec3(through*smoothstep(-1.2,1.6,w.y-iA.y-iB.w),lit,(w.y-iA.y)/iA.w); vFade=vec2(iC.w,iC.z); }`;
const THROUGH = /* glsl */`float through(vec2 p,float r,vec2 s){ float b=dot(p,s); float e=-b+sqrt(max(b*b-dot(p,p)+r*r,0.)); return exp(-max(e,0.)/r*1.9); }`; // how much sun is left after the boughs in front
const LIGHT = /* glsl */`uniform vec3 uKey,uKeyCol; uniform float uT;
  varying vec4 vFog; varying vec3 vUp; varying vec3 vSee; varying vec3 vSun; varying vec2 vFade;
  bool gone(){ float f=vFade.x; if(f>=1.) return false; float n=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); return f>=0.?n>f:n<=-f; } // two levels share the pixels while they change over
  vec3 lightUp(vec3 N,float frost,float snow,float ao,float sun,vec3 see){
    vec3 alb=mix(mix(vec3(.0085,.0150,.0125),vec3(.058,.078,.074),smoothstep(.06,.55,frost)),vec3(.74,.80,.90),snow);
    float d=dot(N,uKey);
    vec3 c=alb*vUp*(.40+.60*N.y)*ao;
    c+=alb*uKeyCol*sun*(max(d,0.)*.56+max((d+.45)/1.45,0.)*.12*snow);
    float fw=clamp(dot(-see,uKey),0.,1.); fw*=fw; fw*=fw; fw*=fw;            // looking into the sun: snow and thin twigs let it through
    c+=uKeyCol*sun*fw*mix(vec3(.022,.013,.003),vec3(.150,.098,.060),snow);
    c+=(alb*.5+.010)*vec3(1.5,.60,.16)*vSun.y*(.04+.34*ao*ao*ao);
    return mix(c,vFog.rgb,vFog.a);
  }`;

function meshMaterial(tex, GLOW, bake) {
  return new THREE.ShaderMaterial({ side: THREE.DoubleSide, alphaToCoverage: true, uniforms: { ...U, uGlow: GLOW.uGlow, uKiss: GLOW.uKiss, uTex: { value: tex }, uBake: { value: bake ? 1 : 0 } },
    vertexShader: SKY_GLSL + HEAD + THROUGH + /* glsl */`attribute vec3 along,aux; varying vec3 vN,vT; varying vec2 vUv; varying vec2 vAux;
      void main(){ mat2 R=mat2(iB.x,iB.y,-iB.y,iB.x); vec3 p=position; p.xz=R*p.xz*iB.z; vec2 s=normalize(uKey.xz); float t=through(p.xz,aux.z*iB.z,s);
        p.xz+=iC.xy*p.y*p.y; p*=iA.w; p.x+=sway(p.y); vec3 w=p+iA.xyz; vec3 n=normal,a=along; n.xz=R*n.xz; a.xz=R*a.xz; vN=n; vT=a; vUv=uv; vAux=aux.xy; air(w,t); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: /* glsl */`uniform sampler2D uTex; uniform float uBake;` + LIGHT + /* glsl */`varying vec3 vN,vT; varying vec2 vUv; varying vec2 vAux;
      void main(){ vec4 t=texture2D(uTex,vUv); float bark=step(vUv.x,-.5); float a=mix(clamp((t.a-.5)/max(fwidth(t.a),.001)+.5,0.,1.),1.,bark); if(a<mix(.06,.5,uBake)||vSun.z<-.04||gone()) discard;
        vec3 N=normalize(vN),T=normalize(vT); float under=gl_FrontFacing?0.:1.; vec3 B=cross(T,N); vec2 q=t.xy*2.-1.;
        vec3 n=normalize(N+(T*q.x-B*q.y)*mix(1.,.0,bark)); if(under>.5) n=-n;
        float up=smoothstep(.02,.40,N.y+(t.b-.6)*.5), snow=smoothstep(.66,.44,vFade.y*vAux.y)*.25; snow=smoothstep(.38+snow,.58+snow,t.b)*up*(1.-under)*(1.-bark); float frost=mix(t.b*mix(1.,.55,under),.22+.2*fract(vUv.y*17.3),bark);
        if(uBake>.5){ gl_FragColor=vec4(n.xy*.5+.5,mix(min(frost,.4),.55+.45*t.b,snow)*mix(.35,1.,vAux.x),1.); return; }
        gl_FragColor=vec4(lightUp(n,frost,snow,mix(vAux.x,1.,snow*.5)*mix(1.,.55,under),vSun.x,normalize(vSee)),a); }` });
}

// ---------- the far trees: eight pictures of each kind, taken once from the close mesh
const COLS = 8, WIDE = 0.55, TALL = 1.12, FOOT = 0.06;
function farMaterial(GLOW) {
  return new THREE.ShaderMaterial({ side: THREE.DoubleSide, alphaToCoverage: true, uniforms: { ...U, uGlow: GLOW.uGlow, uKiss: GLOW.uKiss, uPic: { value: null } },
    vertexShader: SKY_GLSL + HEAD + /* glsl */`varying vec4 vC; varying vec3 vP; varying vec3 vR,vD; varying float vW;
      void main(){ vec2 d=normalize(cameraPosition.xz-iA.xz); vec3 r=vec3(d.y,0.,-d.x); float x=position.x*${WIDE.toFixed(3)}, y=position.y*${TALL.toFixed(3)}-${FOOT};
        float turn=(atan(iB.y,iB.x)-atan(-d.x,d.y))/6.2831853*${COLS}.; turn=mod(turn,${COLS}.); float k=floor(turn), n=mod(k+1.,${COLS}.); vW=smoothstep(.36,.64,turn-k);
        vC=vec4((k+position.x+.5)/${COLS}.,(iD.x+position.y)/${KINDS.length}.,(n+position.x+.5)/${COLS}.,0.); vP=vec3(x,y,iD.x); vR=r; vD=vec3(d.x,0.,d.y);
        vec3 p=r*x*iB.z; p.y=y; p.xz+=iC.xy*y*y; p*=iA.w; p.x+=sway(p.y); vec3 w=p+iA.xyz; air(w,1.); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: 'uniform sampler2D uPic;' + THROUGH + LIGHT + /* glsl */`varying vec4 vC; varying vec3 vP; varying vec3 vR,vD; varying float vW;
      void main(){ vec4 t=mix(texture2D(uPic,vC.xy),texture2D(uPic,vC.zy),vW); float al=t.a*1.25, a=clamp((al-.5)/max(fwidth(al),.12)+.5,0.,1.); if(a<.06||gone()) discard;
        vec3 q=clamp(t.rgb/max(t.a,.04),0.,1.); vec2 m=q.xy*2.-1.; vec3 n=normalize(vR*m.x+vec3(0.,m.y,0.)+vD*sqrt(max(1.-dot(m,m),.02)));
        float r=(vP.z<.5?.215:vP.z<1.5?.15:vP.z<2.5?.195:.275)*pow(max(1.-vP.y,.02),.82)+.02; vec2 p=vR.xz*vP.x+vD.xz*sqrt(max(r*r-vP.x*vP.x,0.))*.75;
        float snow=smoothstep(.42,.60,q.b), ao=mix(.30,.92,smoothstep(.10,.80,q.b)); gl_FragColor=vec4(lightUp(n,min(q.b,.4),snow,ao,vSun.x*through(p,r,normalize(uKey.xz)),normalize(vSee)),a); }` });
}
function takePictures(renderer, near, tex, GLOW, cell) {
  const rows = near.length, rt = new THREE.WebGLRenderTarget(COLS * cell, rows * cell * 2, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); rt.texture.anisotropy = 2;
  const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-COLS * WIDE / 2, COLS * WIDE / 2, rows * TALL, 0, 0, 10), mat = meshMaterial(tex, GLOW, true); cam.position.z = 5;
  near.forEach((src, v) => { const g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'along', 'uv', 'aux']) g.setAttribute(k, src.attributes[k]); g.setIndex(src.index); const d = new Float32Array(COLS * 16);
    for (let c = 0; c < COLS; c++) { const a = c / COLS * 6.2831853; d.set([(c + 0.5 - COLS / 2) * WIDE, v * TALL + FOOT, 0, 1, Math.cos(a), Math.sin(a), 1, -99, 0, 0, 1, 1, v, 0, 0, 0], c * 16); }
    slots(g, new THREE.InstancedInterleavedBuffer(d, 16)); g.instanceCount = COLS; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; sc.add(m); });
  const old = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), t = U.uTime.value; U.uTime.value = 0; // no wind in a portrait
  renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(old); renderer.setClearColor(cc, ca); U.uTime.value = t; mat.dispose(); return rt.texture;
}
const slots = (g, b) => ['iA', 'iB', 'iC', 'iD'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(b, 4, i * 4)));

// ---------- the forest picks the level of each tree by its size on the screen: a long lens brings far trees close
class Forest extends THREE.Object3D {
  constructor(trees, kinds, tex, GLOW, low) {
    super(); this.isLOD = true; this.autoUpdate = true; this.trees = trees; this.GLOW = GLOW; this.low = low; this.fr = new THREE.Frustum(); this.m4 = new THREE.Matrix4(); this.sp = new THREE.Sphere(); this.seen = []; this.sets = [];
    const mat = meshMaterial(tex, GLOW), far = farMaterial(GLOW), add = (g, m, order) => { const b = new THREE.InstancedInterleavedBuffer(new Float32Array(trees.length * 16), 16); b.setUsage(THREE.DynamicDrawUsage); slots(g, b); g.instanceCount = 0; const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = order; this.add(q); this.sets.push({ g, b, n: 0 }); return q; };
    for (const k of kinds) add(k.near, mat, -13); for (const k of kinds) add(k.mid, mat, -12); // before the sky and the ground, so nothing is painted twice behind them
    const card = new THREE.InstancedBufferGeometry(); card.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); card.setIndex([0, 1, 2, 0, 2, 3]);
    add(card, far, -11).onBeforeRender = r => { if (!far.uniforms.uPic.value) far.uniforms.uPic.value = takePictures(r, kinds.map(k => k.near), tex, GLOW, low ? 128 : 256); };
    for (const k of kinds) add(k.high, mat, -12);
    this.data = trees.map(t => new Float32Array([t.x, t.y, t.z, t.h, Math.cos(t.yaw), Math.sin(t.yaw), t.wide, t.shade, t.lx, t.lz, t.snow, 1, t.v, t.lit, 0, 0])); this.d = new Float32Array(trees.length);
  }
  put(set, data, share) { const s = this.sets[set], a = s.b.array, o = s.n++ * 16; a.set(data, o); a[o + 11] = share; }
  update(camera) {
    const { trees, d, seen, fr, sp, sets, low } = this, c = camera.matrixWorld.elements, cx = c[12], cy = c[13], cz = c[14], px = this.GLOW.uPx.value; fr.setFromProjectionMatrix(this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    seen.length = 0; for (const s of sets) s.n = 0; const N = 540, F = low ? 260 : 245;
    for (let i = 0; i < trees.length; i++) { const t = trees[i]; sp.center.set(t.x, t.y + t.h * 0.5, t.z); sp.radius = t.h * 0.56; if (!fr.intersectsSphere(sp)) continue; d[i] = Math.hypot(t.x - cx, sp.center.y - cy, t.z - cz); seen.push(i); }
    seen.sort((a, b) => d[a] - d[b]);
    for (const i of seen) { const t = trees[i], q = this.data[i], size = t.h * px / d[i], steep = sm(0.30, 0.40, (cy - t.y - t.h * 0.5) / d[i]), near = cl((size / N - 0.9) / 0.2, 0, 1), mid = cl((size / (F * (1 + 0.5 * steep)) - 0.9) / 0.2, 0, 1); // from above a picture would show its edge: a light mesh takes its place
      if (near > 0) this.put(t.v, q, near); if (near < 1 && mid > 0) this.put(4 + t.v, q, near > 0 ? -near : mid);
      if (mid > 0 && mid < 1) this.put(steep > 0.5 ? 9 + t.v : 8, q, -mid); else if (mid === 0) { if (steep > 0) this.put(9 + t.v, q, steep); if (steep < 1) this.put(8, q, steep > 0 ? -steep : 1); } }
    for (const s of sets) { s.g.instanceCount = s.n; if (s.n) { s.b.clearUpdateRanges(); s.b.addUpdateRange(0, s.n * 16); s.b.needsUpdate = true; } }
  }
}

export function plantForest(trees, GLOW, low) {
  seed = 11; const tex = sprayTexture(), kinds = KINDS.map(K => { const T = grow(K); return { T, near: mesh(T, b => b.L < 0.05 ? [0, 1] : b.main ? (b.L < 0.10 ? [0, 0.45, 1] : [0, 0.24, 0.5, 0.77, 1]) : [0, 0.45, 1], 1), mid: mesh(T, b => !b.main ? null : b.L > 0.09 ? [0, 0.45, 1] : [0, 1], 1.7), high: mesh(T, (b, i) => b.main && i % 2 ? [0, 1] : null, 2.6) }; });
  const spots = kinds.map(({ T }) => T.B.filter(b => b.L > 0.03 && b.f < 0.95).flatMap(b => (b.main ? [0.62, 0.95] : [0.9]).map(t => { const p = along(b, t); const r = Math.hypot(p[0], p[2]) + 1e-5; return [p[0], p[1] + 0.004, p[2], r, p[0] / r, p[2] / r]; })).sort((a, b) => a[1] - b[1]));
  for (const t of trees) t.spots = spots[t.v];
  const f = new Forest(trees, kinds, tex, GLOW, low); f.userData.trees = trees; return f;
}
// where a point of the tree's own shape stands in the valley; the shader above does the same
export function stand(t, [x, y, z]) { const c = Math.cos(t.yaw), s = Math.sin(t.yaw), X = (c * x - s * z) * t.wide + t.lx * y * y, Z = (s * x + c * z) * t.wide + t.lz * y * y; return [t.x + X * t.h, t.y + y * t.h, t.z + Z * t.h]; }
