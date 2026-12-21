// Thrown snow, headlight beams, lens streaks.
import * as THREE from 'three';
import { U, SKY_GLSL } from './sky.js';
import { GLOW } from './world.js';

export class Spray {
  constructor(n = 1500) {
    this.n = n; this.i = 0; this.P = new Float32Array(n * 3).fill(-99); this.V = new Float32Array(n * 3); this.L = new Float32Array(n * 3); this.life = new Float32Array(n); this.g = new THREE.BufferGeometry();
    this.g.setAttribute('position', new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage)); this.g.setAttribute('l', new THREE.BufferAttribute(this.L, 3).setUsage(THREE.DynamicDrawUsage)); // l: age 0..1, size, seed
    this.u = { ...U, uPx: GLOW.uPx, uLamp: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uLampI: { value: new THREE.Vector2() }, uTail: { value: [new THREE.Vector4(), new THREE.Vector4()] } };
    this.m = new THREE.Points(this.g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: SKY_GLSL + /* glsl */`attribute vec3 l; uniform float uPx; uniform vec4 uLamp[2]; uniform vec2 uLampI; uniform vec4 uTail[2]; varying float a,s; varying vec3 c;
        void main(){ vec4 v=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*v; float z=max(-v.z,.2); float R=l.y*(.35+2.4*sqrt(l.x)); vec4 nr=projectionMatrix*vec4(v.xy,min(v.z+R*.9,-.2),1.); gl_Position.z=nr.z/nr.w*gl_Position.w; /* no hard line where a puff meets the ground */ gl_PointSize=min(uPx*R/z,340.); s=l.z;
          a=(1.-smoothstep(.0,1.,l.x))*smoothstep(0.,.05,l.x)*.30*smoothstep(1.2,6.5,z); if(l.x>=1.||l.x<0.) gl_Position=vec4(2.,2.,2.,1.);
          vec3 V=normalize(position-cameraPosition); float fw=pow(max(dot(V,uKey),0.),3.); vec3 up=skyBase(vec3(0.,1.,0.))*1.5+skyBase(normalize(vec3(-uSun.x,.4,-uSun.z)))*.55; c=vec3(.82,.87,.96)*up*.9+uKeyCol*(.11+.60*fw); c/=1.+max(c.r,max(c.g,c.b))*.34; /* lit snow keeps its colour, it never burns to white */
          for(int i=0;i<2;i++){ vec2 d=position.xz-uLamp[i].xy; float al=dot(d,uLamp[i].zw), sd=abs(d.x*uLamp[i].w-d.y*uLamp[i].z); c+=vec3(1.,.9,.74)*uLampI[i]*smoothstep(-.2,1.,al)*exp(-al*.08)*exp(-pow(sd/(.9+al*.28),2.))*.85; c+=vec3(1.,.06,.03)*uTail[i].w*exp(-distance(position,uTail[i].xyz)*.9)*.9; } }`,
      fragmentShader: SKY_GLSL + 'varying float a,s; varying vec3 c; void main(){ vec2 q=gl_PointCoord-.5; float d=length(q)*2.; float n=vn(q*5.+s*50.)*.6+vn(q*13.+s*90.)*.4; float m=smoothstep(1.,.15,d+(n-.5)*.75); gl_FragColor=vec4(c*(.8+.4*n),a*m); }' }));
    this.m.renderOrder = 4; this.m.frustumCulled = false; this.acc = 0;
  }
  puff(x, y, z, vx, vy, vz, size, life) { const i = this.i; this.i = (i + 1) % this.n; this.P.set([x, y, z], i * 3); this.V.set([vx, vy, vz], i * 3); this.L.set([0, size, Math.random()], i * 3); this.life[i] = life; }
  from(o, dt, load = 1) { // o: pose with velocity
    const sp = Math.hypot(o.vx, o.vz); if (sp < 1.5) return; const sn = Math.sin(o.h), cs = Math.cos(o.h), vl = Math.abs(-o.vx * cs + o.vz * sn), rate = Math.min(300, sp * 4 * load + vl * 22); this.acc += rate * dt;
    while (this.acc > 1) { this.acc--; const front = Math.random() < 0.2, side = Math.random() < 0.5 ? -1 : 1, ox = side * 0.82, oz = front ? 1.2 : -1.35, j = () => Math.random() - 0.5, wx = o.x + ox * cs + oz * sn, wz = o.z - ox * sn + oz * cs, k = 0.42 + 0.3 * Math.random(), s = Math.min(1, vl / 9), b = (1.5 + 3.5 * load) * Math.random();
      this.puff(wx + j() * 0.4, 0.12, wz + j() * 0.4, o.vx * k * 1.05 - sn * b + j() * 1.6, 0.7 + Math.random() * (1.0 + s * 3.0), o.vz * k * 1.05 - cs * b + j() * 1.6, (0.34 + Math.random() * 0.62) * (0.6 + 0.6 * s), 0.7 + Math.random() * (0.8 + s * 1.3)); }
  }
  update(dt) { const { P, V, L, life, n } = this; for (let i = 0; i < n; i++) { if (L[i * 3] >= 1 || life[i] === 0) { L[i * 3] = 1; continue; } const a = i * 3; L[a] += dt / life[i]; const d = Math.exp(-dt * 1.7); V[a] *= d; V[a + 2] *= d; V[a + 1] = V[a + 1] * Math.exp(-dt * 1.2) - 2.6 * dt; P[a] += V[a] * dt; P[a + 1] = Math.max(0.05, P[a + 1] + V[a + 1] * dt); P[a + 2] += V[a + 2] * dt; }
    this.g.attributes.position.needsUpdate = this.g.attributes.l.needsUpdate = true; }
  clear() { for (let i = 0; i < this.n; i++) this.L[i * 3] = 1; }
}

export class Lamps { // two beams and four lens streaks for one car
  constructor(car) {
    this.car = car; this.group = new THREE.Group(); const L = 15, g = new THREE.CylinderGeometry(0.10, 2.5, L, 28, 10, true); g.translate(0, -L / 2, 0); g.rotateX(-Math.PI / 2);
    this.bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...U, uI: { value: 1 } },
      vertexShader: 'varying float l; varying vec3 n,w; void main(){ l=position.z/15.; n=normalize(mat3(modelMatrix)*normal); vec4 q=modelMatrix*vec4(position,1.); w=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }',
      fragmentShader: SKY_GLSL + 'varying float l; varying vec3 n,w; uniform float uI; void main(){ vec3 V=normalize(cameraPosition-w); float f=pow(abs(dot(normalize(n),V)),2.4); float a=f*pow(1.-clamp(l,0.,1.),2.6)*smoothstep(.0,.03,l)*(.7+.5*vn(w.xz*.8+uTime*.4)); a*=smoothstep(-.05,.5,w.y); gl_FragColor=vec4(vec3(1.,.90,.74)*a*uI*mix(.10,.21,uT),1.); }' });
    for (const k of ['headL', 'headR']) { const m = new THREE.Mesh(g, this.bm); m.position.copy(car.anchors[k]); m.rotation.x = 0.045; m.frustumCulled = false; this.group.add(m); } car.group.add(this.group);
    this.sp = [];
    for (const k of ['headL', 'headR', 'tailL', 'tailR']) {
      const head = k[0] === 'h', mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { i: { value: 0 }, sz: { value: new THREE.Vector2(head ? 3.4 : 1.7, head ? 0.75 : 0.5) }, c: { value: head ? new THREE.Vector3(1, 0.90, 0.74) : new THREE.Vector3(1, 0.05, 0.02) } },
        vertexShader: 'uniform vec2 sz; varying vec2 q; void main(){ q=position.xy*2.; vec4 v=modelViewMatrix*vec4(0.,0.,0.,1.); v.xyz*=1.-.25/max(-v.z,.5); float k=1.+max(-v.z-8.,0.)*.045; v.xy+=position.xy*sz*k; gl_Position=projectionMatrix*v; }',
        fragmentShader: 'uniform float i; uniform vec3 c; varying vec2 q; void main(){ float core=exp(-dot(q*vec2(4.6,1.05),q*vec2(4.6,1.05))*4.5); float st=exp(-abs(q.y)*34.)*exp(-abs(q.x)*3.4); gl_FragColor=vec4(c*(core*1.5+st*.9)*i,1.); }' });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); m.position.copy(car.anchors[k]); m.frustumCulled = false; m.renderOrder = 5; car.group.add(m); this.sp.push({ m, mat, head });
    }
    this.v = new THREE.Vector3(); this.f = new THREE.Vector3();
  }
  update(cam, lights, flash, brake, beam = 1) {
    this.bm.uniforms.uI.value = lights * beam * (1 + flash * 2.2); this.group.visible = lights > 0.01; this.car.group.getWorldDirection(this.f);
    for (const s of this.sp) { s.m.getWorldPosition(this.v); this.v.subVectors(cam.position, this.v).normalize(); const d = this.v.dot(this.f) * (s.head ? 1 : -1), a = Math.pow(Math.max(0, d), s.head ? 3.5 : 2); s.mat.uniforms.i.value = a * (s.head ? lights * (1.1 + flash * 3.5) : lights * 0.42 + brake * 0.75); s.m.visible = s.mat.uniforms.i.value > 0.003; }
  }
}
