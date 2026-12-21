// Free choreography: both cars placed by the show, the show's own camera with roll and focus, an exact cut at 1 s, a horn at 1.5 s.
const V = 9, pose = (t, side) => { const a = t * V / 14 * side; return { x: side * (14 - 14 * Math.cos(a * side)) + side * 1.6, z: 6 - 14 * Math.sin(Math.abs(a)), h: Math.PI + (side > 0 ? -1 : 1) * Math.abs(a), vx: side * V * Math.sin(Math.abs(a)), vz: -V * Math.cos(a) }; };
export default {
  duration: 2, audioFade: { in: 0.2, out: 0.3 },
  setup(ll) {
    ll.go('show'); ll.dusk = 0.45; ll.cars.forEach(c => { c.group.visible = true; }); ll.audio.playMusic(0); ll.audio.setParty(1, 1);
    ll.show = (dt, live) => { for (const i of [0, 1]) { const o = live[i] = pose(ll.filmTime, i ? 1 : -1); ll.bodies[i].lights = 1; ll.bodies[i].place(o, dt, 0.6); ll.stamps[i].to(o.x, o.z, o.h); ll.spray.from(o, dt, 1); } ll.audio.setEngine({ on: true, rpm: 0.5, load: 0.7 }); };
  },
  cues: { 1.5: ll => ll.audio.horn() },
  step(t, ll) { ll.filmTime = t; },
  camera: (t, cam, ll, kit) => t < 1 ? { pos: [0, 0.6, -14 + t * 2], at: [0, 0.8, 4], fov: kit.tall ? 60 : 38, roll: 4 * t, focus: 18, aperture: 0.6 } : { pos: [6, 2.2, 8], at: [0, 0.6, -2], fov: 40, aperture: 0.3 },
};
