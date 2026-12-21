// The one source of light. Every surface (sky, mountains, snow, ice, trees, spray) reads the same
// dusk from here, so the whole frame moves from gold to blue together.
import * as THREE from 'three';

import { SUN_AZ } from './place.js'; export { SUN_AZ };

export const U = {
  uT: { value: 0 },                          // 0 = golden light, 1 = blue hour
  uSun: { value: new THREE.Vector3() },      // true sun direction (drops behind the ridge)
  uKey: { value: new THREE.Vector3() },      // direction used for lighting, never below the horizon
  uKeyCol: { value: new THREE.Color() },
  uRidge: { value: null },
  uTime: { value: 0 },
};

export function setDusk(t) {
  U.uT.value = t;
  const alt = THREE.MathUtils.lerp(0.135, 0.018, t);
  U.uSun.value.set(Math.sin(SUN_AZ), Math.tan(alt), Math.cos(SUN_AZ)).normalize();
  const k = THREE.MathUtils.lerp(0.15, 0.105, t);
  U.uKey.value.set(Math.sin(SUN_AZ), Math.tan(k), Math.cos(SUN_AZ)).normalize();
  const a = new THREE.Color(5.9, 2.45, 0.82), b = new THREE.Color(0.10, 0.045, 0.045);
  U.uKeyCol.value.copy(a).lerp(b, Math.pow(t, 0.62));
}
setDusk(0);

export const SKY_GLSL = /* glsl */`
uniform float uT; uniform vec3 uSun; uniform vec3 uKey; uniform vec3 uKeyCol; uniform sampler2D uRidge; uniform float uTime;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
vec3 skyBase(vec3 d){
  float h=max(d.y,0.);
  float az=dot(normalize(d.xz+vec2(1e-5)),normalize(uSun.xz));
  float s=clamp(az*.5+.5,0.,1.);
  vec3 zen=mix(vec3(.026,.088,.200),vec3(.0045,.0150,.041),uT);
  vec3 mid=mix(vec3(.150,.200,.315),vec3(.014,.052,.118),uT);
  vec3 hS=mix(vec3(1.95,.76,.22),vec3(.62,.19,.065),uT);
  vec3 hA=mix(vec3(.205,.195,.300),vec3(.020,.058,.125),uT);
  vec3 hor=mix(hA,hS,pow(s,3.2));
  vec3 c=mix(hor,mid,smoothstep(0.,mix(.12,.34,s),h));
  c=mix(c,zen,smoothstep(.10,.80,h));
  float sd=clamp(dot(d,uSun),0.,1.);
  c+=vec3(1.,.42,.13)*(pow(sd,7.)*.30+pow(sd,60.)*.9)*mix(1.,.28,uT);
  return c;
}
vec3 clouds(vec3 d,vec3 c){
  if(d.y<.015) return c;
  vec2 p=d.xz/(d.y+.16);
  float n=fbm(p*vec2(.55,1.9)+vec2(uTime*.004,0.));
  float m=smoothstep(.50,.78,n)*smoothstep(.015,.12,d.y)*(1.-smoothstep(.45,.9,d.y));
  float s=clamp(dot(normalize(d.xz+vec2(1e-5)),normalize(uSun.xz))*.5+.5,0.,1.);
  vec3 lit=mix(vec3(.55,.32,.36),vec3(2.1,.72,.30),pow(s,2.))*mix(1.,.27,uT);
  vec3 dark=mix(vec3(.20,.20,.29),vec3(.018,.03,.07),uT);
  float edge=smoothstep(.50,.60,n)*(1.-smoothstep(.62,.80,n));
  return mix(c,mix(dark,lit,.35+.65*edge),m*.72);
}
float ridgeAt(vec3 d){ return texture2D(uRidge,vec2(atan(d.x,d.z)/6.2831853+.5,.5)).r; }
vec3 stars(vec3 d){
  if(d.y<.02) return vec3(0.);
  vec2 g=vec2(atan(d.x,d.z)*70.,d.y*95.); vec2 i=floor(g),f=fract(g)-.5;
  float r=h21(i); vec2 o=vec2(h21(i+7.),h21(i+13.))-.5;
  float s=smoothstep(.10,.0,length(f-o*.7))*step(.90,r)*(.35+.65*h21(i+3.));
  return vec3(.8,.9,1.1)*s*smoothstep(.45,1.,uT)*smoothstep(.04,.35,d.y)*1.3;
}
`;

export function createSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { ...U, uEnv: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: SKY_GLSL + /* glsl */`
      varying vec3 d; uniform float uEnv;
      void main(){
        vec3 v=normalize(d);
        vec3 c=clouds(v,skyBase(v))+stars(v);
        float sd=dot(v,uSun);
        c+=vec3(26.,13.,5.)*smoothstep(.99985,.99996,sd)*(1.-smoothstep(.55,.95,uT));
        if(uEnv>.5){ // what the cars' paint sees: snow below, ridge around, a soft sun
          float r=ridgeAt(v); float e=v.y/max(length(v.xz),1e-4);
          vec3 mtn=mix(vec3(.10,.12,.19),vec3(.010,.018,.045),uT);
          c=skyBase(v)+vec3(1.,.5,.2)*9.*smoothstep(.985,1.,sd)*mix(1.,.12,uT);
          c=mix(mtn,c,smoothstep(r-.02,r+.03,e));
          float az=atan(v.x,v.z), tl=.045+.07*vn(vec2(az*22.,3.))*vn(vec2(az*7.,9.)); c=mix(c,mix(vec3(.030,.034,.046),vec3(.004,.007,.014),uT),(1.-smoothstep(tl-.012,tl+.012,e))*smoothstep(.10,.30,1.-clamp(dot(normalize(v.xz),normalize(uSun.xz)),0.,1.)+.10)); // the forest
          vec3 gnd=mix(vec3(.40,.38,.50),vec3(.035,.055,.115),uT)*(.55+.45*smoothstep(0.,-.35,v.y))+uKeyCol*.085*pow(clamp(dot(normalize(v.xz),normalize(uSun.xz))*.5+.5,0.,1.),3.);
          c=mix(gnd,c,smoothstep(-.03,.02,v.y));
        }
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  return mesh;
}
