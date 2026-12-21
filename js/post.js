// The lens and the film stock.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

// A highlight brighter than the picture format can hold turns into a white square once it is blurred.
THREE.ShaderChunk.opaque_fragment += '\ngl_FragColor.rgb = min(gl_FragColor.rgb, vec3(48.));\n';

// A real lens keeps one distance sharp. The blur is gathered at half size, where every sample spills only as far as its own
// blur, and laid back over the sharp picture wherever the picture is out of focus or something blurred hangs in front of it.
class Dof extends Pass {
  constructor(camera, low) {
    super(); this.taps = low ? 30 : 42; this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }); this.R = 14; const vertexShader = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }';
    const u = this.u = { tDiffuse: { value: null }, tZ: { value: null }, tB: { value: this.rt.texture }, uPx: { value: new THREE.Vector2(1, 1) }, uFocus: { value: 6 }, uAp: { value: 0 }, uMax: { value: 14 }, uStep: { value: 1.5 }, uNear: { value: camera.near }, uFar: { value: camera.far } };
    const LENS = `uniform sampler2D tDiffuse,tZ,tB; uniform vec2 uPx; uniform float uFocus,uAp,uMax,uStep,uNear,uFar; varying vec2 u;
      float dist(vec2 p){ float d=texture2D(tZ,p).r; return uNear*uFar/(uFar-d*(uFar-uNear)); }
      float blur(float z){ return clamp(abs(1.-uFocus/z)*uAp,0.,1.)*uMax; }`;
    this.gather = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: u, vertexShader, depthTest: false, depthWrite: false, fragmentShader: LENS + /* glsl */`
      void main(){ float z0=dist(u), b0=blur(z0); vec3 sum=texture2D(tDiffuse,u).rgb; float n=1., near=0., r=uStep, a=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)*6.2831;
        for(int i=0;i<70;i++){ if(r>uMax) break; vec2 q=u+vec2(cos(a),sin(a))*uPx*r; vec3 s=texture2D(tDiffuse,q).rgb; float z=dist(q), b=blur(z); if(z>z0) b=min(b,b0*2.); float m=smoothstep(r-.8,r+.8,b); sum+=mix(sum/n,s,m); near+=z<z0*.92?m:0.; n+=1.; a+=2.39996323; r+=uStep/r; }
        gl_FragColor=vec4(sum/n,clamp(near/n*2.6,0.,1.)); }` }));
    this.lay = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: u, vertexShader, depthTest: false, depthWrite: false, fragmentShader: LENS + /* glsl */`
      void main(){ vec3 c=texture2D(tDiffuse,u).rgb; vec2 q=uPx*1.6; vec4 b=.25*(texture2D(tB,u+q)+texture2D(tB,u-q)+texture2D(tB,u+vec2(q.x,-q.y))+texture2D(tB,u+vec2(-q.x,q.y))); gl_FragColor=vec4(mix(c,b.rgb,max(smoothstep(.7,2.6,blur(dist(u))),b.a)),1.); }` }));
  }
  setSize(w, h) { this.rt.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); this.R = Math.min(h, w * 1.25) * 0.0155; this.u.uPx.value.set(1 / w, 1 / h); }
  set(z, ap, wide) { const u = this.u, R = this.R * wide; u.uFocus.value = z; u.uAp.value = ap; u.uMax.value = R; u.uStep.value = R * R / (2 * this.taps); }
  render(r, write, read) { this.u.tDiffuse.value = read.texture; this.u.tZ.value = read.depthTexture; r.setRenderTarget(this.rt); this.gather.render(r); r.setRenderTarget(this.renderToScreen ? null : write); this.lay.render(r); }
}

export function createPost(renderer, scene, camera, low) {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: low ? 2 : 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) }), comp = new EffectComposer(renderer, rt);
  comp.addPass(new RenderPass(scene, camera));
  const dof = new Dof(camera, low); comp.addPass(dof);
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.72, 1.05); comp.addPass(bloom);
  const grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uExp: { value: 1 }, uFade: { value: 0 }, uAsp: { value: 1.7 }, uT: { value: 0 }, uFlash: { value: 0 }, uGrain: { value: 1 }, uPx: { value: new THREE.Vector2(1, 1) }, uSharp: { value: 0.42 } },
    vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: /* glsl */`uniform sampler2D tDiffuse; uniform float uTime,uExp,uFade,uAsp,uT,uFlash,uSharp,uGrain; uniform vec2 uPx; vec3 soft(vec3 v){ v=max(v,0.); return v/(1.+max(v.r,max(v.g,v.b))); } varying vec2 u;
      vec3 aces(vec3 v){ v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081; v=a/b; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.); }
      float h(vec2 p){ p=fract(p*vec2(443.897,441.423)); p+=dot(p,p+19.19); return fract(p.x*p.y); }
      void main(){ vec2 c=u-.5; float r2=dot(c*vec2(min(uAsp,1.9)/1.6,1.),c*vec2(min(uAsp,1.9)/1.6,1.)); vec2 o=c*r2*.0075;
        vec3 x=vec3(texture2D(tDiffuse,u-o).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,u+o).b);
        // a light unsharp mask, held between its neighbours so bright edges never ring
        vec3 n0=soft(texture2D(tDiffuse,u+vec2(uPx.x,0.)).rgb),n1=soft(texture2D(tDiffuse,u-vec2(uPx.x,0.)).rgb),n2=soft(texture2D(tDiffuse,u+vec2(0.,uPx.y)).rgb),n3=soft(texture2D(tDiffuse,u-vec2(0.,uPx.y)).rgb),s=soft(x);
        vec3 lo=min(s,min(min(n0,n1),min(n2,n3))),hi=max(s,max(max(n0,n1),max(n2,n3))); s=clamp(s+(s-(n0+n1+n2+n3)*.25)*uSharp*2.,lo,hi); x=s/max(1.-max(s.r,max(s.g,s.b)),1e-3);
        x=mix(vec3(.02),x,vec3(greaterThanEqual(x,vec3(0.)))); x*=uExp*(1.-r2*1.15)*(1.+uFlash); x=aces(x*1.12);
        float l=dot(x,vec3(.2126,.7152,.0722)); x=mix(vec3(l),x,1.06); x=mix(x,x*x*(3.-2.*x),.38); x=mix(x,x*vec3(.90,1.0,1.10),(1.-smoothstep(0.,.45,l))*.55); x=mix(x,x*vec3(1.045,1.0,.93),smoothstep(.4,1.,l)*.7); x=x*.985+vec3(.004,.006,.010);
        x=pow(max(x,0.),vec3(1./2.2)); float g=fract(sin(dot(gl_FragCoord.xy+fract(uTime*7.)*vec2(311.,173.),vec2(12.9898,78.233)))*43758.5453)-.5; x+=g*.045*uGrain*(1.-abs(l-.35));
        gl_FragColor=vec4(x*(1.-uFade),1.); }` });
  comp.addPass(grade);
  return { comp, bloom, grade: grade.uniforms,
    focus(z, ap, wide = 1) { dof.enabled = ap > 0.02; dof.set(z, ap, wide); },
    size(w, h, pr) { comp.setPixelRatio(pr); comp.setSize(w, h); grade.uniforms.uAsp.value = w / h; grade.uniforms.uPx.value.set(1 / (w * pr), 1 / (h * pr)); } };
}
