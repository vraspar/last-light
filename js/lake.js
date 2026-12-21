// The lake is the drawing surface. Tyres write into a map: how much snow is gone, and how much is
// piled up at the edges. The shader turns that into relief under a very low sun, and dark ice.
import * as THREE from 'three';
import { U, SKY_GLSL } from './sky.js';
import { GLOW } from './world.js';

export const HALF = 64; // the map covers 128 m by 128 m

const NOISE = `float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`;

export class Tracks {
  constructor(renderer, size) {
    this.r = renderer;
    this.rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
    this.max = 6000; const g = this.g = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.max * 6 * 3); this.dat = new Float32Array(this.max * 6 * 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('dat', new THREE.BufferAttribute(this.dat, 2).setUsage(THREE.DynamicDrawUsage));
    this.n = 0;
    const mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `attribute vec2 dat; varying vec2 v; varying vec2 w; void main(){ v=dat; w=position.xz; gl_Position=vec4(position.x/${HALF}.,position.z/${HALF}.,0.,1.); }`,
      fragmentShader: NOISE + `varying vec2 v; varying vec2 w; void main(){ if(v.y>1.5){ gl_FragColor=vec4(0.,0.,0.,1.-smoothstep(.7,1.5,abs(v.x))); return; } float a=abs(v.x)+(vn(w*5.)-.5)*.16+(vn(w*17.)-.5)*.10;
        float groove=1.-smoothstep(.80,1.02,a); float rid=smoothstep(.80,1.12,a)*(1.-smoothstep(1.15,1.85,a))*(.35+.65*v.y)*(.55+.75*vn(w*3.3));
        gl_FragColor=vec4(groove*(.86+.14*v.y),rid,v.y*groove,0.); }` });
    this.scene = new THREE.Scene(); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; this.scene.add(m); this.cam = new THREE.Camera(); this.clear();
  }
  clear() { const c = this.r.getClearColor(new THREE.Color()), a = this.r.getClearAlpha(); this.r.setClearColor(0, 0); this.r.setRenderTarget(this.rt); this.r.clear(); this.r.setRenderTarget(null); this.r.setClearColor(c, a); this.n = 0; }
  quad(a, b, s0, s1) { // a,b = {lx,lz,rx,rz}
    if (this.n >= this.max) this.flush(); const M = 1.9; let i = this.n * 18, j = this.n * 12; const P = this.pos, D = this.dat;
    const v = (x, z, e, s) => { P[i++] = x; P[i++] = 0; P[i++] = z; D[j++] = e; D[j++] = s; };
    v(a.lx, a.lz, -M, s0); v(a.rx, a.rz, M, s0); v(b.lx, b.lz, -M, s1); v(b.lx, b.lz, -M, s1); v(a.rx, a.rz, M, s0); v(b.rx, b.rz, M, s1); this.n++;
  }
  flush() {
    if (!this.n) return; this.g.setDrawRange(0, this.n * 6); this.g.attributes.position.needsUpdate = this.g.attributes.dat.needsUpdate = true;
    const auto = this.r.autoClear; this.r.autoClear = false; this.r.setRenderTarget(this.rt); this.r.render(this.scene, this.cam); this.r.setRenderTarget(null); this.r.autoClear = auto; this.n = 0;
  }
}

// Ice is a flat mirror, so a reflection is just the cars drawn once more from under the lake: the same answer ray tracing would give.
export class Mirror {
  constructor(renderer, low) { this.r = renderer; this.k = low ? 0.42 : 0.6; this.cam = new THREE.PerspectiveCamera(); this.cam.layers.set(1); this.m = new THREE.Matrix4(); this.on = 0;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: low ? 0 : 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); }
  size(w, h) { this.rt.setSize(Math.max(2, Math.round(w * this.k)), Math.max(2, Math.round(h * this.k))); }
  draw(scene, camera, target) {
    this.on = camera.position.y < 14 ? 1 : 0; if (!this.on) return; const c = this.cam, r = this.r;
    c.position.copy(camera.position); c.position.y *= -1; c.up.set(0, -1, 0); c.lookAt(target.x, -target.y, target.z); c.near = camera.near; c.far = 90; c.fov = camera.fov; c.aspect = camera.aspect; c.updateProjectionMatrix(); c.updateMatrixWorld();
    this.m.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const k = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.setClearColor(0, 0); r.setRenderTarget(this.rt); r.clear(); r.render(scene, c); r.setRenderTarget(null); r.setClearColor(k, a);
  }
}

const WHEELS = [[0.80, 1.23, 0.34], [-0.80, 1.23, 0.34], [0.79, -1.23, 0.44], [-0.79, -1.23, 0.44]];
export class Stamper {
  constructor(tracks) { this.t = tracks; this.lift(); }
  lift() { this.p = [null, null, null, null]; this.e = [null, null, null, null]; this.s = [0, 0, 0, 0]; }
  to(x, z, h) {
    const sn = Math.sin(h), cs = Math.cos(h);
    for (let i = 0; i < 4; i++) {
      const [ox, oz, w] = WHEELS[i], px = x + ox * cs + oz * sn, pz = z - ox * sn + oz * cs, q = this.p[i];
      if (!q) { this.p[i] = [px, pz]; continue; }
      const dx = px - q[0], dz = pz - q[1], d = Math.hypot(dx, dz); if (d < 0.07) continue;
      const c = Math.abs((dx * sn + dz * cs) / d), s = Math.sqrt(Math.max(0, 1 - c * c)), hw = 0.5 * (c * w + s * 0.62) * 1.9, nx = -dz / d, nz = dx / d;
      const E = { lx: px - nx * hw, lz: pz - nz * hw, rx: px + nx * hw, rz: pz + nz * hw };
      const a = this.e[i] || { lx: q[0] - nx * hw, lz: q[1] - nz * hw, rx: q[0] + nx * hw, rz: q[1] + nz * hw };
      this.t.quad(a, E, this.s[i], s); this.p[i] = [px, pz]; this.e[i] = E; this.s[i] = s;
    }
  }
}

export function createLake(tracks, windows) {
  const u = { ...U, ...GLOW, uTr: { value: tracks.rt.texture }, uTx: { value: 1 / tracks.rt.width }, uCover: { value: 0 }, uGuide: { value: 0 }, uLit: { value: 0 }, uMir: { value: null }, uMirM: { value: new THREE.Matrix4() }, uMirOn: { value: 0 }, uSweep: { value: new THREE.Vector4(0, 0, 0, 0) },
    uCar: { value: [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)] }, uCarS: { value: [new THREE.Vector4(), new THREE.Vector4()] }, // S: on, brake, flash, -
    uWin: { value: windows.map(w => new THREE.Vector4(w.x, w.y, w.w, w.h)) }, uWinZ: { value: windows[0]?.z ?? -72 }, uParty: { value: 0 }, uCabin: { value: new THREE.Vector3(-25, 0, -74) } };
  const NW = Math.max(1, windows.length); if (!windows.length) u.uWin.value = [new THREE.Vector4()];
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec3 w; void main(){ w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
    fragmentShader: SKY_GLSL + /* glsl */`
      varying vec3 w; uniform sampler2D uTr; uniform sampler2D uMir; uniform mat4 uMirM; uniform float uMirOn; uniform vec4 uSweep; /* where the wind has cleared the ice: centre, angle, how much */ uniform float uTx,uCover,uGuide,uLit,uGlow,uWinZ,uParty; uniform vec2 uKiss; uniform vec4 uCar[2]; uniform vec4 uCarS[2]; uniform vec4 uWin[${NW}]; uniform vec3 uCabin;
      vec4 tr(vec2 p){ vec4 t=texture2D(uTr,p/${2 * HALF}.+.5); t.r*=mix(1.,.10,uCover); t.g*=mix(1.,.45,uCover);
        if(uSweep.w>.001){ vec2 q=p-uSweep.xy; float s=sin(uSweep.z),c=cos(uSweep.z); q=vec2(q.x*c-q.y*s,q.x*s+q.y*c)/vec2(10.5,7.2); float r=length(q)+(vn(p*.55)-.5)*.34+(vn(p*2.1)-.5)*.12+(vn(p*8.)-.5)*.05; float k=uSweep.w*(1.-smoothstep(.78,1.0,r)); t.r=max(t.r,k*.97); t.g=max(t.g*(1.-k),uSweep.w*.35*smoothstep(.84,.98,r)*(1.-smoothstep(.98,1.12,r))); t.b*=1.-k; } return t; }
      float hgt(vec2 p){ vec4 t=tr(p); return t.g*.17*(1.-t.r)-t.r*.085; }
      float vor(vec2 p){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 o=vec2(h21(i+g),h21(i+g+37.)); float d=length(g+o-f); if(d<a){b=a;a=d;}else if(d<b)b=d; } return b-a; }
      // the ice sees the real sky, the ridge, the shore and the lit windows
      vec3 mirror(vec3 p,vec3 R){
        R.y=max(R.y,.004); vec3 c=clouds(R,skyBase(R))+stars(R)*.6; float sd=clamp(dot(R,uSun),0.,1.);
        c+=vec3(1.,.50,.19)*(9.*smoothstep(.9955,.9999,sd)+1.5*pow(sd,220.))*(1.-smoothstep(.35,.95,uT));
        float e=R.y/length(R.xz), r=ridgeAt(R); vec3 fog=skyBase(normalize(vec3(R.x,.02,R.z)));
        vec3 mt=mix(mix(vec3(.10,.115,.17),vec3(.008,.015,.038),uT),fog,.30); c=mix(mt,c,smoothstep(r-.012,r+.012,e));
        float az=atan(R.x,R.z); float tl=(.055+.085*vn(vec2(az*46.,3.))*vn(vec2(az*13.,9.))); float tree=1.-smoothstep(tl-.02,tl+.012,e);
        float gap=smoothstep(.10,.22,abs(atan(sin(az-atan(uSun.x,uSun.z)),cos(az-atan(uSun.x,uSun.z))))); tree*=mix(.35,1.,gap);
        c=mix(c,mix(vec3(.022,.03,.034),vec3(.004,.008,.014),uT),tree*.93);
        float ring=smoothstep(0.,14.,uGlow-distance(normalize(R.xz)*76.,uKiss)); c+=vec3(1.9,.86,.27)*ring*tree*(.25+1.3*vn(vec2(az*150.,e*90.)))*smoothstep(0.,.02,e);
        if(R.z<-.02){ float t=(uWinZ-p.z)/R.z; if(t>0.){ vec3 q=p+R*t; float s=0.; for(int i=0;i<${NW};i++){ vec4 W=uWin[i]; vec2 d=(q.xy-W.xy)/vec2(W.z*.5+.012*t,W.w*.5+.05*t); s+=exp(-dot(d*d,d*d)*.6)*(W.w*.5)/(W.w*.5+.03*t); } c+=vec3(3.4,1.45,.42)*s*(1.+uParty*.3); } }
        return c;
      }
      float rect(vec2 p,vec2 c,vec2 b){ vec2 d=abs(p-c)-b; return length(max(d,0.))+min(max(d.x,d.y),0.); }
      // is this spot in the shadow of a box that tapers from height h0 to h1? The distance along the ray has one low point: close in on it.
      float sweep(vec2 q,vec2 e,float h0,float h1,vec2 c0,vec2 b0,vec2 c1,vec2 b1){ float a=0.,z=1.; for(int i=0;i<9;i++){ float m=mix(a,z,.38),n=mix(a,z,.62); if(rect(q+e*mix(h0,h1,m),mix(c0,c1,m),mix(b0,b1,m))<rect(q+e*mix(h0,h1,n),mix(c0,c1,n),mix(b0,b1,n))) z=n; else a=m; } float t=(a+z)*.5,h=mix(h0,h1,t), w=.05+h*.26; return 1.-smoothstep(-w,w,rect(q+e*h,mix(c0,c1,t),mix(b0,b1,t))); }
      void main(){
        vec2 p=w.xz; vec3 V=normalize(cameraPosition-w); float dist=length(cameraPosition-w);
        vec4 t=tr(p); float px=dist*.0011;
        // edges: grainy where snow meets ice
        float grain=(vn(p*9.)-.5)*.5+(vn(p*31.)-.5)*.35*(1.-smoothstep(8.,40.,dist));
        float ice=smoothstep(.34,.60,t.r+grain*t.r*(1.-t.r)*2.4);
        // ----- relief
        float e=max(uTx*${2 * HALF}.*1.2,px); vec2 ex=vec2(e,0.);
        vec2 gr=vec2(hgt(p+ex)-hgt(p-ex),hgt(p+ex.yx)-hgt(p-ex.yx))/(2.*e);
        float n0=smoothstep(130.,20.,dist), n1=smoothstep(45.,8.,dist), n2=smoothstep(14.,2.,dist);
        vec2 wind=mat2(.94,.34,-.34,.94)*p; float q=.05;
        #define DR(P) (fbm(vec2(P.x*.16,P.y*.55))*.16+fbm(P*.045)*.55)
        float d0=DR(wind); vec2 dg=vec2(DR((wind+vec2(.12,0.)))-d0,DR((wind+vec2(0.,.12)))-d0)/.12; dg=dg*mat2(.94,.34,-.34,.94);
        vec2 mg=(vec2(vn(p*5.+3.),vn(p*5.+19.))-.5)*.06*n1+(vec2(vn(p*24.),vn(p*24.+7.))-.5)*.17*n2+(vec2(vn(p*61.),vn(p*61.+13.))-.5)*.16*(1.-smoothstep(3.,11.,dist));
        vec3 N=normalize(vec3(-(gr*1.0+dg*.55*(1.-ice)+mg*(1.-ice*.9)),1.).xzy);
        // ----- shadows of the cars, long because the sun is low
        float sh=1.; vec2 sd=normalize(uKey.xz); float rise=uKey.y/length(uKey.xz); float ao=1.;
        for(int i=0;i<2;i++){ if(uCarS[i].x<.5) continue; vec2 c=uCar[i].xy; float a=uCar[i].z; vec2 f=vec2(sin(a),cos(a)), rr=vec2(cos(a),-sin(a)); vec2 l=p-c;
          if(length(l)<26.){ vec2 q=vec2(dot(l,rr),dot(l,f)), e=vec2(dot(sd,rr),dot(sd,f))/rise; float o=sweep(q,e,0.,.52,vec2(0.,-.02),vec2(.93,2.22),vec2(0.,-.02),vec2(.93,2.22)); o=max(o,sweep(q,e,.52,.82,vec2(0.,-.06),vec2(.93,2.16),vec2(0.,-.40),vec2(.80,1.50)));
            o=max(o,sweep(q,e,.82,1.30,vec2(0.,-.42),vec2(.78,1.42),vec2(0.,-.52),vec2(.52,.55))); o=max(o,sweep(q,e,1.20,1.35,vec2(0.,-2.2),vec2(.92,.20),vec2(0.,-2.2),vec2(.92,.20))*.9); sh=min(sh,1.-o*.93); }
          vec2 b=abs(vec2(dot(l,rr),dot(l,f)))-vec2(.72,2.0); float dd=length(max(b,0.))+min(max(b.x,b.y),0.); ao=min(ao,mix(.10,1.,smoothstep(-.12,.62,dd))); }
        // ----- snow
        float raw=dot(N,uKey); float dif=max(raw,0.); float wrap=max((raw+.18)/1.18,0.)*.16;
        vec3 upc=mix(skyBase(vec3(0.,1.,0.)),skyBase(normalize(vec3(-uSun.x,.45,-uSun.z))),.45)*1.55+vec3(.012,.024,.05)*(1.-uT*.8);
        vec3 snow=vec3(.80,.85,.95)*(upc*(.50+.50*N.y)*ao+uKeyCol*(dif*1.05+wrap)*sh);
        float fw=pow(clamp(dot(-V,uKey),0.,1.),5.); snow+=uKeyCol*vec3(1.,.72,.5)*fw*.075*sh*(.4+.6*dif*4.);
        if(dist<26.&&uSweep.w<.99){ vec2 g=p*38.; vec2 id=floor(g); float s=h21(id); vec3 gn=normalize(vec3(h21(id+3.)-.5,.55,h21(id+9.)-.5)); float gl=pow(max(dot(reflect(-V,gn),uKey),0.),90.)*step(.86,s)*smoothstep(.5,.1,length(fract(g)-.5)); snow+=uKeyCol*gl*5.*(1.-uSweep.w)*sh*smoothstep(26.,5.,dist); }
        // ----- ice
        vec3 col=snow;
        if(ice>.003){
          vec2 wob=(vec2(vn(p*1.3),vn(p*1.3+11.))-.5)*.020+(vec2(vn(p*7.),vn(p*7.+5.))-.5)*.022*n1+gr*.05; vec3 nI=normalize(vec3(wob.x,1.,wob.y)); vec3 R=reflect(-V,nI);
          float F=.050+.95*pow(1.-clamp(dot(V,nI),0.,.9999),4.2); vec3 m=mirror(w,R);
          if(uMirOn>.5){ vec4 q=uMirM*vec4(w,1.); vec2 k=nI.xz*vec2(.55,1.5)/(1.+dist*.05), s=q.xy/q.w+k; vec4 rc=textureLod(uMir,s,.6)*.5+textureLod(uMir,s+k*.6,1.7)*.3+textureLod(uMir,s-k*.5,2.6)*.2; m=m*(1.-min(rc.a,1.))+rc.rgb; }
          vec2 par=p-V.xz/max(V.y,.12)*.22; float cr=1.-smoothstep(0.,.035+px*.6,vor(par*.42+(fbm(par*.7)-.5)*1.1)); float cr2=1.-smoothstep(0.,.03+px,vor(par*1.5+4.+(fbm(par*1.8)-.5)*.8));
          vec3 deep=mix(vec3(.005,.022,.030),vec3(.002,.008,.016),uT); vec3 body=deep*(1.+1.4*fbm(p*.35))+vec3(.30,.42,.50)*(cr*.26+cr2*.07*n1)*(upc*.8+uKeyCol*.05);
          float dust=smoothstep(.45,.85,vn(p*2.2)*.6+vn(p*13.)*.4)*.22*(1.-t.b*.8)+.015; // a breath of snow left on the ice
          vec3 ic=body*ao+m*F*mix(1.,ao,.75); col=mix(snow,mix(ic,snow*.75,dust*.42),ice);
        }
        // ----- the half that is still to draw: a thread of the last light, lying on the snow
        float gd=t.a*uGuide*(1.-ice); col=mix(col,vec3(.05,.075,.13)*(.35+upc*2.)+vec3(1.,.42,.10)*max(mix(.10,.75,uT),uLit*1.9)*(.8+.2*sin(uTime*2.2-length(p)*.35)),gd*mix(.82,.96,uLit)); /* dark on bright snow for the first driver; lit like lamps for the second, when the snow has dimmed to the same tone */
        // ----- lamps
        float rough=mix(1.,.10,ice);
        for(int i=0;i<2;i++){ if(uCarS[i].x<.5) continue; float a=uCar[i].z; vec2 f=vec2(sin(a),cos(a)), rr=vec2(cos(a),-sin(a)); vec2 l=p-uCar[i].xy-f*2.05; float z=dot(l,f),x=dot(l,rr); float I=uCar[i].w*(1.+uCarS[i].z*2.2);
          if(I>.001&&z>-.3){ float b=0.; for(int k=0;k<2;k++){ float o=x+(k==0?.64:-.64); float wd=.42+z*.24; b+=exp(-o*o/(wd*wd)); } b*=smoothstep(-.2,2.6,z)/(1.+z*z*.011)*exp(-z*.028); vec3 Lh=normalize(vec3(uCar[i].x+f.x*2.05,.9,uCar[i].y+f.y*2.05)-w); float nl=max(dot(N,Lh),0.); col+=vec3(1.,.90,.74)*vec3(.80,.85,.92)*ao*b*(nl*2.4+.10)*I*1.05*rough; }
          float zb=dot(p-uCar[i].xy+f*2.3,-f); float rd=length(vec2(x*.62,max(zb,0.)+max(-zb,0.)*2.)); col+=vec3(1.,.045,.02)*exp(-rd*1.05)*(.16*min(uCar[i].w,1.)+uCarS[i].y*.55)*rough*ao; }
        float cd=distance(p,uCabin.xz); col+=vec3(1.,.47,.15)*exp(-cd*.075)*(.75+.35*uParty)*max(.35,N.z+.6)*mix(.35,1.,uT)*(1.-ice*.7);
        float ring=smoothstep(0.,30.,uGlow-distance(p,uKiss)-6.); col+=vec3(.95,.45,.16)*.085*ring*(1.-ice*.8);
        vec3 vd=-V; vec3 fog=skyBase(normalize(vec3(vd.x,.02,vd.z))); col=mix(col,fog,(1.-exp(-dist*.0010))*.8*(1.-smoothstep(.2,.8,V.y)));
        gl_FragColor=vec4(clamp(col,0.,60.),1.);
      }` });
  const m = new THREE.Mesh(new THREE.CircleGeometry(70, 128).rotateX(-Math.PI / 2), mat); m.userData.u = u; return m;
}
