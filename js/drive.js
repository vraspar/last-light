// Rear-engined, on ice, on purpose. The nose turns first; the car follows when it feels like it.
import { SUN_AZ } from './place.js';
import { HZ } from './link.js';
const cl = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), ease = (r, dt) => 1 - Math.exp(-r * dt);
export const VMAX = 17;

export class Drive {
  constructor(x, z, h) { Object.assign(this, { x, z, h, vx: 0, vz: 0, yaw: 0, st: 0, slip: 0, speed: 0, gear: 1, rpm: 0.05, load: 0, t: 0, rec: [], acc: 0, parkT: -1, brake: 0, calm: 1, to: null }); this.sample(); }
  sample() { this.rec.push([this.x, this.z, this.h]); }
  park(to) { if (this.parkT >= 0) return; this.parkT = 0; if (to) { this.to = to; this.parkH = this.h + wrap(to.h - this.h); this.parkH0 = this.h; return; } const e = SUN_AZ + Math.PI / 2, a = wrap(e - this.h), b = wrap(e + Math.PI - this.h); this.parkH = this.h + (Math.abs(a) < Math.abs(b) ? a : b); this.parkH0 = this.h; } // stops side-on to the sunset
  get parked() { return this.parkT > 1.25 && this.speed < 0.15; }
  step(dt, inp) {
    const parking = this.parkT >= 0; let { steer, throttle, brake } = inp; if (parking) { steer = 0; throttle = 0; brake = 1; }
    this.st += (steer - this.st) * ease(8, dt); this.brake = brake; const sp = Math.hypot(this.vx, this.vz);
    let yt = -this.st * (3.0 - 1.35 * cl(sp / VMAX, 0, 1)) * cl(sp / 3.5, 0, 1) * (brake && !parking ? 1.35 : this.calm);
    if (sp > 3 && !brake && !parking) yt += wrap(Math.atan2(this.vx, this.vz) - this.h) * 1.5 * Math.max(0, 1 - Math.abs(this.st) * 1.5); // hands off: the tail comes back in line
    const R = Math.hypot(this.x, this.z);
    if (R > 47 && !parking) { // deep snow at the shore turns you back toward the middle
      const k = cl((R - 47) / 10, 0, 1), inx = -this.x / R, inz = -this.z / R; this.vx += inx * k * 26 * dt; this.vz += inz * k * 26 * dt; const want = Math.atan2(inx, inz); yt += wrap(want - this.h) * k * 2.2;
    }
    if (parking) { this.parkT += dt; const k = cl(this.parkT / 1.15, 0, 1), e = k * k * (3 - 2 * k), nh = this.parkH0 + (this.parkH - this.parkH0) * e; this.yaw = (nh - this.h) / dt; this.h = nh; }
    else { this.yaw += (yt - this.yaw) * ease(5.5, dt); this.h += this.yaw * dt; }
    const fx = Math.sin(this.h), fz = Math.cos(this.h), rx = -fz, rz = fx; let vf = this.vx * fx + this.vz * fz, vl = this.vx * rx + this.vz * rz; const ang = Math.atan2(Math.abs(vl), Math.max(0.1, Math.abs(vf)));
    if (parking) { const d = Math.exp(-(1.5 + 2.2 * cl(this.parkT, 0, 1)) * dt); vf *= d; vl *= d; if (sp < 0.4) { vf *= 0.8; vl *= 0.8; } }
    else {
      vf += 12.5 * (1 - vf / VMAX) * throttle * dt; vf *= Math.exp(-dt * (0.10 + (1 - throttle) * 0.55 + brake * 0.9));
      const grip = brake ? 0.65 : 1.35 + 2.4 * cl((ang - 0.75) / 0.6, 0, 1), dl = vl * (1 - Math.exp(-grip * dt)); vl -= dl; vf += Math.abs(dl) * 0.62 * throttle;
    }
    this.vx = fx * vf + rx * vl; this.vz = fz * vf + rz * vl; const s2 = Math.hypot(this.vx, this.vz); if (s2 > 18) { this.vx *= 18 / s2; this.vz *= 18 / s2; }
    this.x += this.vx * dt; this.z += this.vz * dt; if (parking && this.to) { const k = ease(1.1 + this.parkT * 2.6, dt); this.x += (this.to.x - this.x) * k; this.z += (this.to.z - this.z) * k; } this.speed = Math.min(s2, 18); this.slip = s2 > 1.2 ? Math.atan2(vl, Math.max(0.2, vf)) : 0;
    this.motor(dt, throttle); this.t += dt; this.acc += dt; while (this.acc >= 1 / HZ) { this.acc -= 1 / HZ; this.sample(); }
  }
  motor(dt, throttle) { // four short gears, and wheelspin adds revs when it slides
    const w = this.speed + Math.abs(Math.sin(this.slip)) * this.speed * 0.45 + (throttle ? 1.5 : 0), top = [0, 6.5, 11, 16.5, 27];
    if (w > top[this.gear] * 0.97 && this.gear < 4) this.gear++; else if (this.gear > 1 && w < top[this.gear - 1] * 0.66) this.gear--;
    this.rpm += (cl(0.06 + 0.92 * w / top[this.gear], 0.03, 1) - this.rpm) * ease(14, dt); this.load += (throttle - this.load) * ease(10, dt);
  }
}

// Turns any motion (live or replayed) into what the body does: roll, pitch, counter-steer, wheel spin.
export class Body {
  constructor(car) { this.car = car; this.r = 0; this.p = 0; this.sf = 0; this.sr = 0; this.st = 0; this.pv = 0; this.py = 0; this.lights = 1; this.flash = 0; this.brake = 0; this.dip = 0; }
  place(o, dt, load = 0) {
    const c = this.car, fx = Math.sin(o.h), fz = Math.cos(o.h), vf = o.vx * fx + o.vz * fz, vl = -o.vx * fz + o.vz * fx, sp = Math.hypot(o.vx, o.vz), slip = sp > 1 ? Math.atan2(vl, Math.max(0.3, vf)) : 0;
    c.group.position.set(o.x, 0, o.z); c.group.rotation.y = o.h; if (dt > 0) {
      const k = ease(7, dt), roll = cl(-Math.sin(slip) * sp * 0.0075, -0.075, 0.075), ac = (vf - this.pv) / dt; this.pv = vf; this.r += (roll - this.r) * k; this.p += (cl(-ac * 0.0022, -0.03, 0.03) - this.p) * ease(5, dt);
      this.st += (cl(slip * 0.85 - (o.vh ?? o.yaw ?? 0) * 0.10, -0.62, 0.62) - this.st) * ease(10, dt); this.sf += vf * dt / 0.35; this.sr += (vf + Math.abs(vl) * 0.7 + load * 2) * dt / 0.36;
    }
    c.set({ steer: this.st, spinF: this.sf, spinR: this.sr, roll: this.r, pitch: this.p + this.dip, heave: -Math.abs(this.r) * 0.12, brake: this.brake, lights: this.lights, flash: this.flash }); this.slip = slip; this.speed = sp;
  }
}
