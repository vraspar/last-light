// Sound: the party record, two flat sixes, tyres on snow, wind, horn and bells. Web Audio only.
//
// createAudio() is the live wrapper. buildGraph() holds the whole signal chain and works on any
// BaseAudioContext, so it can also be rendered and measured offline. It never uses a timer: all
// moves are scheduled on the clock of the context.
//
// The story: playMusic() resets it, approach() sinks the band, touch() is the contact,
// drop() lands the chorus. These moves have their own gain nodes, so setParty() and setEngine()
// can run on every frame without undoing them.

import { SONG } from './song.js';

const BPM = SONG.bpm, LOOP_BEATS = SONG.beats, SPB = 60 / BPM;
const DOWNBEAT = SONG.downbeat;         // attack of the first downbeat in the file, by ffmpeg's decoder
const LEAD = 0.004;              // the loop starts this long before the attack, so the fade-in never dulls it
const CROSSFADE = 0.06;
const LIMITER_DELAY = 0.006;     // look-ahead of DynamicsCompressorNode
const clamp01 = (v) => (v > 0 ? (v < 1 ? v : 1) : 0);   // also turns NaN into 0
const lerp = (a, b, t) => a + (b - a) * t;
const db = (v) => Math.pow(10, v / 20);

function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------- music

// Finds the attack of the first downbeat. Decoders trim MP3 padding differently, which shifts the whole
// file, so this takes the median shift of the attacks on the first 32 beats against the known grid.
export function findDownbeat(buffer) {
  const rate = buffer.sampleRate, x = buffer.getChannelData(0), y = buffer.getChannelData(buffer.numberOfChannels - 1);
  const hop = Math.round(rate * 0.0005), span = 6, reach = 0.07, shifts = [];
  for (let k = 0; k < 32; k++) {
    const from = Math.round((DOWNBEAT + k * SPB - reach) * rate), n = Math.round((2 * reach * rate) / hop);
    // Energy of the slope, in half-millisecond steps: attacks stand out, bass notes do not.
    const e = [];
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let j = 0; j < hop; j++) {
        const p = from + i * hop + j, d = p > 0 && p < x.length ? x[p] + y[p] - x[p - 1] - y[p - 1] : 0;
        sum += d * d;
      }
      e.push(sum);
    }
    let best = 0, at = -1;
    for (let i = span; i + span <= n; i++) {
      let rise = 0;
      for (let j = 0; j < span; j++) rise += e[i + j] - e[i - 1 - j];
      if (rise > best) { best = rise; at = i; }
    }
    if (at > 0) shifts.push((from + at * hop) / rate - k * SPB);
  }
  shifts.sort((a, b) => a - b);
  return shifts.length ? shifts[shifts.length >> 1] : DOWNBEAT;
}

// The part of the song that repeats, from the downbeat. The last 60 ms melt into the 60 ms that lead up to the downbeat,
// so the wrap runs straight into the first kick.
export function makeLoop(ctx, source, onset) {
  const rate = source.sampleRate, length = Math.round(LOOP_BEATS * SPB * rate), fade = Math.round(CROSSFADE * rate);
  const start = Math.max(fade, Math.min(Math.round((onset - LEAD) * rate), source.length - length));
  const out = ctx.createBuffer(source.numberOfChannels, length, rate);
  for (let c = 0; c < source.numberOfChannels; c++) {
    const src = source.getChannelData(c), dst = out.getChannelData(c);
    dst.set(src.subarray(start, start + length));
    for (let i = 0; i < fade; i++) {
      const t = ((i + 1) / fade) * Math.PI * 0.5, at = length - fade + i;
      dst[at] = dst[at] * Math.cos(t) + src[start - fade + i] * Math.sin(t);
    }
  }
  return out;
}

// A small wooden room with soft furnishings.
function roomImpulse(ctx, seconds, decay, tone) {
  const rate = ctx.sampleRate, n = Math.round(seconds * rate), b = ctx.createBuffer(2, n, rate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c), rand = random(11 + c * 5);
    let low = 0, sum = 0;
    for (let i = 0; i < n; i++) {
      low += tone * (rand() * 2 - 1 - low);
      d[i] = low * Math.exp((-i / rate) * decay) * Math.min(1, i / (0.004 * rate));
      sum += d[i] * d[i];
    }
    const g = 1 / Math.sqrt(sum);
    for (let i = 0; i < n; i++) d[i] *= g;
  }
  return b;
}

function curve(fn, n = 2049) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) c[i] = fn((i / (n - 1)) * 2 - 1);
  return c;
}

// ------------------------------------------------------------- rendered sounds
// Everything below is computed once in plain numbers, at a fixed rate, and becomes AudioBuffers later.

const RATE = 44100, IDLE = 900, REDLINE = 9000;

function pinkNoise(seconds, seed) {
  const n = Math.round(seconds * RATE), d = new Float32Array(n), rand = random(seed);
  let a = 0, c = 0, e = 0;
  for (let i = -RATE; i < n; i++) {         // one second for the slow filters to settle
    const w = rand() * 2 - 1;
    a = 0.99765 * a + w * 0.099046;
    c = 0.963 * c + w * 0.2965164;
    e = 0.57 * e + w * 1.0526913;
    if (i >= 0) d[i] = (a + c + e + w * 0.1848) * 0.16;
  }
  // Blend the end into the start, so the loop has no step.
  const f = Math.round(0.05 * RATE), head = d.slice(0, f);
  for (let i = 0; i < f; i++) {
    const t = i / f;
    d[n - f + i] = d[n - f + i] * Math.cos((t * Math.PI) / 2) + head[f - 1 - i] * Math.sin((t * Math.PI) / 2);
  }
  return d;
}

function whiteNoise(seconds, seed) {
  const rand = random(seed);
  return new Float32Array(Math.round(seconds * RATE)).map(() => rand() * 2 - 1);
}

function toPeak(d, peak) {
  let m = 1e-9;
  for (const v of d) m = Math.max(m, Math.abs(v));
  return d.map((v) => (v * peak) / m);
}

// One tiny crack in packed snow, added into a loop. Grains wrap round the end.
function grain(d, at, amp, len, hz, rand) {
  const w = (2 * Math.PI * hz) / RATE, ph = rand() * 6.28;
  for (let i = 0; i < len * 3; i++) d[(at + i) % d.length] += amp * Math.exp(-i / len) * Math.min(1, i / 12) * (Math.sin(w * i + ph) * 0.55 + (rand() * 2 - 1) * 0.45);
}

// Snow crunch: thousands of tiny grains that break at random moments.
function crunchLoop(seconds) {
  const n = Math.round(seconds * RATE), d = new Float32Array(n), rand = random(77);
  for (let g = 0; g < seconds * 420; g++) {
    // Grains come in clumps, the way packed snow gives way.
    const at = Math.floor(rand() * n), clump = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin((at / n) * Math.PI * 2 * 31 + Math.sin((at / n) * Math.PI * 2 * 7) * 3), 2);
    const amp = Math.pow(rand(), 2.6) * clump;
    grain(d, at, amp, Math.round(RATE * (0.0012 + rand() * 0.006)), 700 + rand() * 2600, rand);
  }
  return toPeak(d, 0.9);
}

// A resonance that rings when it is struck.
function ringer(hz, seconds, level = 1) {
  const r = Math.exp(-1 / (seconds * RATE)), c = 2 * r * Math.cos((2 * Math.PI * hz) / RATE), q = r * r, g = level * Math.sin((2 * Math.PI * hz) / RATE);
  let a = 0, b = 0;
  return (x) => { const y = x * g + c * a - q * b; b = a; a = y; return y; };
}

// Cold snow creaks under a tyre that barely turns: it sticks, slips, and sticks again.
function creakLoop(seconds) {
  const n = Math.round(seconds * RATE), hits = new Float32Array(n), d = new Float32Array(n), rand = random(41);
  for (let t = 0.05; t < seconds - 0.5; t += 0.28 + rand() * 0.62) {
    const len = 0.1 + rand() * 0.26, from = 62 + rand() * 45, to = from * (1.15 + rand() * 0.5), amp = 0.35 + rand() * 0.65;
    for (let u = 0; u < 1; u += 1 / ((from + (to - from) * u) * len)) {
      const at = Math.round((t + u * len + (rand() - 0.5) * 0.0011) * RATE);
      if (at >= 0 && at < n) hits[at] += amp * Math.sin(Math.PI * Math.min(1, u * 1.15)) * (0.6 + 0.4 * rand());
    }
    for (let g = 0; g < 26; g++) grain(d, Math.floor((t + rand() * len * 1.5) * RATE), Math.pow(rand(), 2) * 0.5 * amp, 60 + Math.round(rand() * 170), 900 + rand() * 2100, rand);
  }
  const rings = [[540, 0.0035, 1], [980, 0.0026, 0.8], [1720, 0.0017, 0.55]].map((r) => ringer(...r));
  for (let i = -2000; i < n; i++) {
    let v = 0;
    for (const r of rings) v += r(hits[(i + n) % n]);
    if (i >= 0) d[i] += v * 1.6;
  }
  return toPeak(d, 0.9);
}

// Two bumpers meet on packed snow: a padded thud, the skins give, the snow under the tyres takes the rest.
function contactHit() {
  const n = Math.round(0.9 * RATE), d = new Float32Array(n), rand = random(19);
  const skins = [[212, 0.030, 0.5], [337, 0.021, 0.34], [548, 0.012, 0.2], [905, 0.006, 0.1]].map((r) => ringer(...r));
  let phase = 0, soft = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, press = Math.sin(Math.PI * Math.min(1, t / 0.011));      // foam: the force comes and goes in 11 ms
    phase += (2 * Math.PI * (47 + 34 * Math.exp(-t / 0.045))) / RATE;
    soft += 0.09 * ((rand() * 2 - 1) * press - soft);
    let v = Math.sin(phase) * Math.min(1, t / 0.006) * Math.exp(-t / 0.085) * 0.95;
    for (const r of skins) v += r(press * 0.05 + soft * 0.5);
    d[i] = v;
  }
  // The nose dips and comes back: a second, smaller settle after 0.19 s
  for (let g = 0; g < 150; g++) {
    const late = g > 95, t = late ? 0.17 + rand() * 0.2 : Math.pow(rand(), 1.6) * 0.16;
    grain(d, Math.floor(t * RATE), Math.pow(rand(), 2.2) * (late ? 0.1 : 0.2), 40 + Math.round(rand() * 190), 600 + rand() * 2000, rand);
  }
  for (let i = 0; i < 4000; i++) d[n - 1 - i] *= i / 4000;
  return toPeak(d, 0.9);
}

// ------------------------------------------------------------------ engine
//
// A 4.0 litre flat six, revs 900 to 9000. It fires three times per turn: 45 Hz at idle, 450 Hz at the
// top. The two banks take turns and have pipes of their own, which gives the orders in between
// (1.5, 4.5, 7.5): the growl that a straight six does not have. The pipes keep their length while the
// revs climb, so the harmonics sweep through fixed resonances, as in the metal.

// One pipe. The wave comes back from the open end upside down and a little duller.
function pipe(seconds, back, bright) {
  const d = seconds * RATE, n = Math.floor(d), f = d - n, buf = new Float32Array(n + 1);
  let i = 0, low = 0;
  return (x) => {
    const j = i + 1 > n ? 0 : i + 1;
    low += bright * (buf[j] * (1 - f) + buf[i] * f - low);
    const y = x - back * low;
    buf[i] = y;
    i = j;
    return y;
  };
}

// Headers and pipe of each bank, the box where they meet, the twin tips in the middle.
function exhaust(hard) {
  const dull = lerp(0.34, 0.62, hard);
  let far1 = 0, far2 = 0;
  const headA = pipe(0.00148, 0.5, 0.62), headB = pipe(0.00157, 0.5, 0.62), longA = pipe(0.0039, 0.46, 0.34), longB = pipe(0.0043, 0.46, 0.34), tips = pipe(0.00061, 0.42, 0.7);
  const push = lerp(0.9, 2.6, hard), edge = lerp(0.8, 0.9, hard);
  let last = 0;
  return (a, b) => {
    const box = Math.tanh(push * (longA(headA(a)) + lerp(0.56, 0.8, hard) * longB(headB(b))) + 0.12) - 0.1194;
    const v = tips(box), out = v - edge * last;
    last = v;
    far1 += dull * (out - far1);
    far2 += dull * (far1 - far2);
    return far2;
  };
}

// Revs of each loop, and how many engine cycles (two turns, six bangs) it holds before it repeats.
const LAYERS = [[900, 30], [1300, 31], [1900, 29], [2700, 37], [3500, 41], [4300, 43], [5200, 47], [6100, 53], [7000, 59], [7900, 61], [8500, 67], [9100, 71]];

const SEAM = 400;                 // samples

// Three stems that run in step: exhaust, intake, and the metal itself.
function* engineLoop([revs, cycles], index) {
  const P = Math.round((RATE * 120) / revs), n = P * cycles, gap = P / 6, rand = random(100 + index), bell = () => rand() + rand() + rand() - 1.5;
  const x = (revs - IDLE) / (REDLINE - IDLE), loose = Math.pow(1 - x, 3), turn = 60 / revs;
  const ex = new Float32Array(n), air = new Float32Array(n), metals = new Float32Array(n), ticks = new Float32Array(n), knocks = new Float32Array(n);
  // Every cylinder is a little different, most of all at idle, and no two of its strokes are the same.
  const own = [1, 0.62, 0.88, 0.46, 1.12, 0.74], strokes = cycles * 6, size = [], when = [];
  for (let e = 0; e < strokes; e++) {
    size.push(lerp(1 - 0.1 * (e & 1), own[e % 6], 0.35 + 0.65 * loose) * Math.max(0.15, 1 + bell() * lerp(0.05, 0.34, loose)));
    when.push((e + 0.2 + bell() * lerp(0.006, 0.05, loose)) * gap);
  }
  // Valves: twelve small ticks per cycle, each with its own weight. Idle adds loose, dry gears and clutch plates.
  const put = (d, at, v) => { d[((Math.round(at) % n) + n) % n] += v; };
  for (let e = 0; e < strokes; e++) {
    for (const [part, weight] of [[0.31, 1], [0.79, 0.7]]) put(ticks, (e + part) * gap, weight * (0.5 + 0.5 * own[(e * 5 + 2) % 6]) * (0.7 + 0.6 * rand()));
    const count = loose * 2.6 + 0.15;
    for (let k = rand() < count % 1 ? 0 : 1; k <= count; k++) put(knocks, when[e] + (0.0015 - Math.log(1 - rand() * 0.98) * 0.006) * RATE, Math.pow(rand(), 1.7) * (rand() < 0.5 ? -1 : 1) * size[e]);
  }
  const v = lerp(0.55, 1, x), rings = (list) => list.map(([hz, seconds, level]) => ringer(hz, seconds, level));
  const valves = rings([[3300, 0.0007, v], [5100, 0.0005, 0.8 * v], [7400, 0.0003, 0.45 * v]]), gears = rings([[1280, 0.0028, 1.5], [2150, 0.0024, 1.3], [3560, 0.0016, 1]]);
  const fast = Math.exp(-1 / ((0.00007 + turn * lerp(0.0065, 0.004, x)) * RATE)), slow = Math.exp(-1 / ((0.0002 + turn * 0.105) * RATE)), suck = Math.exp(-1 / (turn * 0.16 * RATE));
  const pipes = exhaust(clamp01((revs - 2000) / 5400)), horns = rings([[305, 0.0042, 1], [820, 0.0019, 0.85], [1490, 0.0011, 0.6], [2380, 0.0007, 0.4]]);
  const rise = [0, 0], fall = [0, 0];
  let in1 = 0, in2 = 0, breathed = 0, hiss = 0, dc = 0, prev = 0;
  // A quarter of a second runs in before the loop starts, so its end leads into its beginning.
  const from = -Math.round(0.25 * RATE);
  let turnOf = Math.floor(from / gap);
  const next = () => when[((turnOf % strokes) + strokes) % strokes] + Math.floor(turnOf / strokes) * n;
  const run = (i, end) => {
    for (; i < end; i++) {
      for (let at = next(); at <= i; at = next()) {
        const k = ((turnOf % strokes) + strokes) % strokes, b = k & 1;
        rise[b] += size[k] * Math.pow(fast, i - at);                      // the part of a sample since the valve opened
        fall[b] += size[k] * Math.pow(slow, i - at);
        in1 += size[(k + 3) % strokes];                                   // the cylinder that breathes in now
        turnOf++;
      }
      const w = rand() * 2 - 1, gas = lerp(0.35, 0.6, x);
      hiss += 0.16 * (w - hiss);
      const y = pipes((fall[0] - rise[0]) * (1 + gas * hiss), (fall[1] - rise[1]) * (1 - gas * hiss));
      for (let b = 0; b < 2; b++) { rise[b] = rise[b] * fast + 1e-20; fall[b] = fall[b] * slow + 1e-20; }   // never so small that the processor slows down
      in2 += (1 - suck) * (in1 - in2);
      in1 *= suck;
      const flow = in2 * (1 + 0.5 * hiss), breath = flow - breathed;         // the pressure follows the change of the flow
      breathed = flow;
      let howl = 0, metal = 0;
      for (let k = 0; k < 4; k++) howl += horns[k](breath);
      const j = (i + n) % n;
      for (let k = 0; k < 3; k++) metal += valves[k](ticks[j]) + gears[k](knocks[j]);
      dc = 0.9985 * dc + y - prev;                                        // lets go of the standing pressure, below 10 Hz
      prev = y;
      if (i < 0) continue;
      const fresh = i < n ? 1 : 1 - (i - n) / SEAM;                         // the end runs on over the beginning, so the wrap has no step
      ex[j] += (dc - ex[j]) * fresh;
      air[j] += (howl - air[j]) * fresh;
      metals[j] += (metal - metals[j]) * fresh;
    }
  };
  for (let i = from; i < n + SEAM; i += 2048) { run(i, Math.min(n + SEAM, i + 2048)); yield; }
  return { hz: RATE / P, stems: [ex, air, metals] };
}

// The starter: a solenoid clack, then the pinion whines and strains over each compression.
function starterRun(seconds) {
  const n = Math.round(seconds * RATE), d = new Float32Array(n), rand = random(23), clack = [ringer(940, 0.006, 0.5), ringer(2350, 0.004, 0.5), ringer(3900, 0.002, 0.5)];
  let whine = 0, hiss = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, squeeze = Math.pow(Math.sin(Math.PI * t * 10.5), 2), speed = Math.min(1, t / 0.07) * (1 - 0.2 * squeeze);
    whine += (2 * Math.PI * 455 * speed) / RATE;
    hiss += 0.3 * (rand() * 2 - 1 - hiss);
    const hit = i === 0 ? 1 : i === Math.round(0.034 * RATE) ? 0.8 : 0;
    let v = (0.5 * Math.sin(whine) + 0.34 * Math.sin(2 * whine + 1) + 0.2 * Math.sin(3 * whine) + 0.12 * Math.sin(5 * whine) + hiss * 0.5) * (0.35 + 0.65 * squeeze) * Math.min(1, t / 0.05) * 0.4;
    for (const r of clack) v += r(hit);
    d[i] = v * Math.min(1, (n - i) / (0.06 * RATE));
  }
  return toPeak(d, 0.9);
}

// Fuel that burns late, in the exhaust: a hard crack, coloured by the same pipes as the engine.
function popShot(index) {
  const n = Math.round(0.24 * RATE), d = new Float32Array(n), rand = random(300 + index), pipes = exhaust(0.55), burn = 0.0007 + rand() * 0.002, hard = 0.3 + rand() * 0.5;
  let hiss = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    hiss += 0.45 * (rand() * 2 - 1 - hiss);
    const p = (1 - Math.exp(-t / 0.00009)) * (Math.exp(-t / burn) * 2.2 + hiss * hard * 2.4 * Math.exp(-t / (burn * 5)));
    d[i] = pipes(p, p * 0.25) * Math.min(1, (n - i) / 2000);
  }
  return toPeak(d, 0.9);
}

// How strong each stem of each loop is: exhaust, intake, metal
const STEMS = [
  [0.29, 0.29, 0.3, 0.33, 0.35, 0.38, 0.41, 0.49, 0.53, 0.55, 0.56, 0.57],
  [0.03, 0.04, 0.07, 0.12, 0.17, 0.22, 0.27, 0.33, 0.37, 0.4, 0.42, 0.43],
  [0.075, 0.055, 0.035, 0.028, 0.025, 0.024, 0.024, 0.026, 0.028, 0.03, 0.032, 0.034],
];

const KIT = {};
const rendering = (function* () {
  KIT.loops = [];
  for (let i = 0; i < LAYERS.length; i++) {
    const loop = yield* engineLoop(LAYERS[i], i);
    loop.stems.forEach((d, s) => {
      let sum = 0;
      for (const v of d) sum += v * v;
      const g = STEMS[s][i] / Math.sqrt(sum / d.length);
      for (let k = 0; k < d.length; k++) d[k] *= g;
    });
    KIT.loops.push(loop);
    yield;
  }
  KIT.pink = pinkNoise(4.7, 2); yield;
  KIT.white = whiteNoise(3.1, 1); yield;
  KIT.crunch = crunchLoop(3.7); yield;
  KIT.creak = creakLoop(7.3); yield;
  KIT.contact = contactHit(); yield;
  KIT.starter = starterRun(0.6); yield;
  KIT.pops = [];
  for (let i = 0; i < 8; i++) { KIT.pops.push(popShot(i)); yield; }
})();

// Renders the kit for at most `ms`. True when it is complete. buildGraph() finishes what is left.
export function prepareSounds(ms = Infinity) {
  const until = performance.now() + ms;
  while (!KIT.ready && performance.now() < until) KIT.ready = rendering.next().done;
  return !!KIT.ready;
}

// One car. All loops follow a single signal, the revs (1 = 9000), so they stay in step and a flare,
// a blip or a start-up is one move on one parameter.
function buildEngine(ctx, loops, out, hunting) {
  const gain = (v = 0) => { const n = ctx.createGain(); n.gain.value = v; return n; };
  const signal = (v) => { const n = ctx.createConstantSource(); n.offset.value = v; return n; };
  const revs = signal(IDLE / REDLINE), flare = signal(0), sum = ctx.createWaveShaper(), hunt = gain(0.003), stems = gain(1), split = ctx.createChannelSplitter(3), sources = [revs, flare];
  sum.curve = new Float32Array([-1, 0, 1]);      // the rev limiter: nothing takes it past 9000
  revs.connect(sum);
  flare.connect(sum);
  hunting.connect(hunt).connect(sum);
  loops.forEach((loop, i) => {
    const s = ctx.createBufferSource(), speed = gain(REDLINE / 120 / loop.hz), blend = ctx.createWaveShaper(), level = gain(0);
    s.buffer = loop.buffer;
    s.loop = true;
    s.playbackRate.value = 0;
    sum.connect(speed).connect(s.playbackRate);
    // Each loop fades into the next one, evenly in pitch
    const at = Math.log(loop.hz * 120), low = i ? Math.log(loops[i - 1].hz * 120) : -99, high = i < loops.length - 1 ? Math.log(loops[i + 1].hz * 120) : 99;
    blend.curve = curve((v) => {
      const p = Math.log(Math.max(1, v * REDLINE));
      const t = p < at ? (i ? clamp01((p - low) / (at - low)) : 1) : i < loops.length - 1 ? clamp01((high - p) / (high - at)) : 1;
      return Math.pow(Math.sin((t * Math.PI) / 2), 1.4);
    }, 4097);
    sum.connect(blend).connect(level.gain);
    s.connect(level).connect(stems);
    sources.push(s);
  });
  const tone = ctx.createBiquadFilter(), body = gain(1), intake = gain(0), metal = gain(1), clean = ctx.createBiquadFilter(), torque = gain(1), fire = gain(1), level = gain(0);
  tone.type = 'lowpass'; tone.frequency.value = 4200; tone.Q.value = 0.5;
  clean.type = 'highpass'; clean.frequency.value = 650; clean.Q.value = 0.5;
  stems.connect(split);
  split.connect(tone, 0).connect(body).connect(torque);
  split.connect(intake, 1).connect(torque);
  split.connect(clean, 2).connect(metal).connect(torque);
  torque.connect(fire).connect(level).connect(out);
  return { revs: revs.offset, flare: flare.offset, tone, body, intake, metal, torque: torque.gain, fire: fire.gain, level: level.gain, sources };
}

// ------------------------------------------------------------------- graph

// The game rests at 0.06 and shifts up just past 0.95. This makes the first a real idle and the second the redline.
export const revsOf = (rpm) => IDLE + (REDLINE - IDLE) * clamp01((clamp01(rpm) - 0.06) / 0.89);

const KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const pitch = (name) => 440 * Math.pow(2, (KEYS.indexOf(name.slice(0, -1)) + 12 * name.slice(-1) - 57) / 12);

export function buildGraph(ctx, music = null) {
  prepareSounds();
  const now = () => ctx.currentTime, rand = random(2026), born = now();
  const gain = (v = 0) => { const n = ctx.createGain(); n.gain.value = v; return n; };
  const filter = (type, f, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const pan = (v) => { const n = ctx.createStereoPanner(); n.pan.value = v; return n; };
  const buffer = (...channels) => {
    const b = ctx.createBuffer(channels.length, channels[0].length, RATE);
    channels.forEach((d, c) => b.getChannelData(c).set(d));
    return b;
  };
  // Glide to a value. Skips repeats, so calling a setter each frame does not pile up events.
  const last = new Map();
  const glide = (param, v, tau, at = now()) => {
    const old = last.get(param);
    if (old !== undefined && Math.abs(old - v) <= Math.abs(v) * 0.002 + 1e-5) return;
    last.set(param, v);
    param.cancelScheduledValues(at);
    param.setTargetAtTime(v, at, tau);
  };
  // For the story's own nodes: drop what was planned, then glide.
  const move = (param, v, tau, at = now()) => {
    param.cancelScheduledValues(at);
    param.setTargetAtTime(v, at, tau);
  };

  // Master: high-pass, limiter, then a soft ceiling that only touches what the limiter lets through
  const bus = gain(1), sub = filter('highpass', 24), limiter = ctx.createDynamicsCompressor(), trim = gain(LIMITER_TRIM), ceiling = ctx.createWaveShaper(), mute = gain(1);
  limiter.threshold.value = -5;
  limiter.knee.value = 5;
  limiter.ratio.value = 14;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.16;
  ceiling.curve = curve((x) => {
    const a = Math.abs(x), k = 0.66, top = 0.82;
    return Math.sign(x) * (a < k ? a : k + (top - k) * Math.tanh((a - k) / (top - k)));
  }, 4097);
  bus.connect(sub).connect(limiter).connect(trim).connect(ceiling).connect(mute).connect(ctx.destination);

  const white = buffer(KIT.white), pink = buffer(KIT.pink), sources = [];
  const loop = (b, rate = 1) => {
    const s = ctx.createBufferSource();
    s.buffer = b; s.loop = true; s.playbackRate.value = rate;
    sources.push(s);
    return s;
  };
  const once = (b, at, level, out, rate = 1) => {
    const s = ctx.createBufferSource(), g = gain(level);
    s.buffer = b;
    s.playbackRate.value = rate;
    s.connect(g).connect(out);
    s.start(at);
    return s;
  };

  // ---- the far shore: sound comes back from the trees, late, dull and from both sides
  const shore = gain(1);
  for (const [time, tone, level, side] of [[0.29, 1500, 0.8, -0.6], [0.46, 1000, 0.6, 0.7]]) {
    const d = ctx.createDelay(1);
    d.delayTime.value = time;
    shore.connect(d).connect(filter('lowpass', tone, 0.5)).connect(gain(level)).connect(pan(side)).connect(bus);
  }

  // ---- music: through the open door, or through the logs and the glass of the cabin
  const musicIn = gain(1), door = filter('lowpass', 220, 0.6), door2 = filter('lowpass', 260, 0.5), wide = gain(1), narrow = gain(0), side = pan(0), musicLevel = gain(0.8);
  const room = ctx.createConvolver(), roomLevel = gain(0.3), boom = filter('peaking', 92, 1.1), glass = filter('bandpass', 720, 0.55), leak = gain(0.06), away = gain(0);
  const band = gain(1), bandTone = filter('lowpass', 21000, 0.5);
  room.buffer = roomImpulse(ctx, 0.7, 7.5, 0.35);
  narrow.channelCount = 1;                      // far away, a room full of music is one point on the shore
  narrow.channelCountMode = 'explicit';
  boom.gain.value = 0;
  musicIn.connect(door).connect(door2).connect(boom);
  boom.connect(wide).connect(musicLevel);
  boom.connect(narrow).connect(side).connect(musicLevel);
  boom.connect(room);
  // Glass lets a little of the middle through. Without it a phone speaker would play nothing at all.
  musicIn.connect(glass).connect(leak);
  leak.connect(room);
  leak.connect(narrow);
  room.connect(roomLevel).connect(musicLevel);
  musicLevel.connect(bandTone).connect(band).connect(bus);
  band.connect(away).connect(shore);
  let player = null, clock = null;

  function playAt(t, fromBeat) {
    const spb = music ? music.duration / LOOP_BEATS : SPB;
    if (player) {
      player.env.gain.setTargetAtTime(0, Math.max(now(), t - 0.035), 0.006);
      player.source.stop(t + 0.04);
      player = null;
    }
    clock = { t, beat: fromBeat, spb, high: fromBeat };
    if (!music) return;               // no file yet: the beat still runs, so the film does too
    const source = ctx.createBufferSource(), env = gain(0);
    source.buffer = music;
    source.loop = true;
    source.connect(env).connect(musicIn);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + 0.004);
    source.start(t, (((fromBeat % LOOP_BEATS) + LOOP_BEATS) % LOOP_BEATS) * spb);
    player = { source, env };
  }
  // Starts the song and a new story.
  function playMusic(fromBeat = 0) {
    resetStory();
    playAt(now() + 0.02, fromBeat);
  }
  // The file can arrive late. It then joins in at the beat that is running.
  function setMusic(b) {
    music = b;
    if (!clock || player || !b) return;
    const t = Math.max(now() + 0.02, clock.t), { high } = clock;
    playAt(t, clock.beat + (t - clock.t) / clock.spb);
    clock.high = high;
  }
  function musicBeat() {
    if (!clock) return 0;
    const late = (ctx.outputLatency || ctx.baseLatency || 0) + LIMITER_DELAY + LEAD;
    clock.high = Math.max(clock.high, clock.beat + (now() - clock.t - late) / clock.spb);
    return clock.high;
  }
  let partyOpen = 1;
  // open: 0 is a closed cabin across the lake, 1 is the full band. from: where it comes from, -1 left to 1 right.
  function setParty(open, level = 1, from = 0) {
    if (story === 'drop' && now() < storyAt) return;                       // the chorus is on its way, at full level
    // Called right after playMusic(), it is in place before the first beat sounds.
    if (clock && now() < clock.t) party(open, level, from, 0.0015, clock.t - 0.008);
    else party(open, level, from, 0.09, now());
  }
  function party(open, level, from, tau, at) {
    const o = clamp01(open), k = Math.pow(o, 0.8), shut = 1 - Math.min(1, o * 1.6);
    glide(door.frequency, 220 * Math.pow(20000 / 220, k), tau, at);
    glide(door2.frequency, 260 * Math.pow(21000 / 260, k), tau, at);
    glide(boom.gain, 5 * shut, tau, at);
    glide(roomLevel.gain, lerp(0.42, 0, o), tau, at);
    glide(leak.gain, 0.8 * shut, tau, at);
    glide(away.gain, 0.3 * shut, tau, at);
    glide(wide.gain, 1 - shut, tau, at);
    glide(narrow.gain, shut, tau, at);
    glide(side.pan, Math.max(-1, Math.min(1, +from || 0)) * 0.8, tau, at);
    glide(musicLevel.gain, Math.max(0, +level || 0) * lerp(0.24, 0.72, Math.min(1, o * 1.25)), tau, at);
    partyOpen = o;
    balance(tau, at);
  }

  // ---- engine
  const engineBus = gain(1), mix = gain(1), scene = gain(1), push = gain(1), pops = gain(1), popTone = filter('lowpass', 5200, 0.5);
  const loops = KIT.loops.map((l) => ({ hz: l.hz, buffer: buffer(...l.stems) })), popShots = KIT.pops.map((p) => buffer(p));
  const hunting = filter('lowpass', 2, 0.5);
  loop(pink, 0.05).connect(hunting);
  engineBus.connect(filter('highpass', 30)).connect(scene).connect(mix).connect(push).connect(bus);
  pops.connect(popTone).connect(engineBus);
  push.connect(gain(0.13)).connect(shore);
  const engine = buildEngine(ctx, loops, engineBus, hunting);
  let other = null, story = 'drive', storyAt = 0;
  let running = false, seen = null, hot = -1, quiet = 0;
  // With the full band on, the band leads. Between the two cars, the engines are the scene.
  function balance(tau, at) {
    glide(mix.gain, story === 'approach' || story === 'touch' ? 1 : lerp(1, 0.62, partyOpen), tau, at);
  }

  function pop(at, strength) {
    once(popShots[Math.floor(rand() * popShots.length)], at, strength * 0.36, pops, 0.85 + rand() * 0.4);
  }
  // Throttle shut at high revs: unburnt fuel cracks in the pipes, fast at first, then in ones and twos
  function crackle(at, strength) {
    const n = 5 + Math.floor(rand() * 5);
    for (let i = 0, t = at + 0.05; i < n; i++) {
      pop(t, strength * (0.55 + 0.6 * rand()) * (1 - (0.6 * i) / n));
      t += rand() < 0.4 ? 0.022 + rand() * 0.02 : 0.05 + rand() * (0.07 + i * 0.022);
    }
  }
  // Clutch out, clutch in: the drive drops out for a twentieth of a second, the revs flare, the next gear bites.
  function shift(at, up, r) {
    const f = engine.flare, q = engine.torque;
    f.cancelScheduledValues(at);
    q.cancelScheduledValues(at);
    if (up) {
      f.setTargetAtTime(0.05, at, 0.01);
      f.setTargetAtTime(0, at + 0.045, 0.022);
      q.setTargetAtTime(0.22, at, 0.005);
      q.setTargetAtTime(1.18, at + 0.055, 0.008);
      q.setTargetAtTime(1, at + 0.12, 0.06);
      if (r > 0.6) pop(at + 0.05, 0.9);
    } else {
      f.setTargetAtTime(0.075, at, 0.018);
      f.setTargetAtTime(0, at + 0.09, 0.05);
      q.setTargetAtTime(0.5, at, 0.006);
      q.setTargetAtTime(1, at + 0.06, 0.02);
      pop(at + 0.075, 0.5);
    }
  }

  function setEngine({ on = true, rpm = 0, load = 0 } = {}) {
    const t = now(), r = clamp01(rpm), l = clamp01(load);
    let turns = revsOf(r);
    // The last metres are on the clutch: the revs fall to idle, a hair above the other car, so the two beat.
    if (story === 'approach' || story === 'touch') turns = IDLE + 11 + (turns - IDLE) * (story === 'touch' ? 0 : Math.max(0.006, 1 - (t - storyAt) / 2.2));
    const x = (turns - IDLE) / (REDLINE - IDLE), w = Math.min(1, x * 3);
    glide(engine.revs, turns / REDLINE, 0.03);
    glide(engine.tone.frequency, lerp(lerp(4600, 1500, w), 15000, l), 0.05);
    glide(engine.body.gain, lerp(lerp(1, 0.5, w), 1, l), 0.05);
    glide(engine.intake.gain, l * l, 0.05);
    glide(engine.metal.gain, lerp(1, 0.6, l), 0.08);
    glide(engine.level, on ? ENGINE : 0, on ? 0.12 : 0.22);
    running = !!on;
    if (!on) endOther(0.25);
    // Gearshifts and lift-off are read from how the revs and the throttle move.
    // A step that no engine can make in one frame is a cut in the film.
    if (seen && Math.abs(r - seen.r) > 0.2) { seen = null; hot = -1; }
    if (seen && on && story === 'drive' && t > seen.t) {
      const speed = (r - seen.r) / Math.max(0.008, t - seen.t);
      if (t > quiet && l > 0.45 && speed < -1.6) { shift(t, true, r - speed * 0.02); quiet = t + 0.25; }
      else if (t > quiet && l > 0.6 && seen.l > 0.55 && seen.r > 0.3 && speed > 2) { shift(t, false, r); quiet = t + 0.25; }
      if (r > 0.5 && l > 0.45) hot = t;
      else if (r > 0.4 && l < 0.2 && hot >= 0 && t - hot < 0.4) { crackle(t, 0.6 + r * 0.7); hot = -1; }
    }
    if (!seen || t > seen.t) seen = { t, r, l };
  }

  // The start-up: starter, first fire, a bark to 3200, a fast cold idle, then rest. 2.5 s in all, 0.5 s to the bark.
  const starter = buffer(KIT.starter);
  function ignition() {
    const t = Math.max(now() + 0.005, born + 0.08), bang = t + 0.5;      // a new limiter needs a moment before it passes everything
    if (!running) setEngine({ on: true, rpm: 0.06, load: 0 });
    once(starter, t, 0.2, engineBus);
    const { flare, fire, level } = engine;
    level.cancelScheduledValues(now());
    level.setTargetAtTime(ENGINE, now(), 0.02);
    fire.cancelScheduledValues(now());
    fire.setTargetAtTime(0, now(), 0.004);
    fire.setTargetAtTime(2.7, bang, 0.012);
    fire.setTargetAtTime(1, bang + 0.3, 0.32);
    flare.cancelScheduledValues(now());
    flare.setTargetAtTime(-0.06, t, 0.01);
    flare.setTargetAtTime(0.28, bang, 0.06);
    flare.setTargetAtTime(0.035, bang + 0.24, 0.17);
    flare.setTargetAtTime(0, bang + 1, 0.35);
    pop(bang, 1.5);
    pop(bang + 0.07, 0.8);
    pop(bang + 0.52, 0.5);
    pop(bang + 0.66, 0.35);
    quiet = bang + 0.6;
  }

  // A cut in the film: a breath of air, and the engine leans in for a tenth of a second.
  let cuts = 0;
  function cut() {
    const t = now(), pushed = t >= quiet;
    seen = null;                                 // the next shot has revs of its own: that is no gearshift
    hot = -1;
    quiet = Math.max(quiet, t + 0.15);
    const air = ctx.createBufferSource(), f = filter('bandpass', 1500, 0.7), e = gain(0), p = pan((cuts++ & 1 ? 1 : -1) * 0.35);
    air.buffer = white;
    air.connect(f).connect(e).connect(p).connect(bus);
    f.frequency.setValueAtTime(2300, t);
    f.frequency.setTargetAtTime(650, t, 0.06);
    e.gain.setValueAtTime(0, t);
    e.gain.linearRampToValueAtTime(0.2, t + 0.012);
    e.gain.setTargetAtTime(0, t + 0.012, 0.045);
    air.start(t, rand() * 2.5, 0.4);
    if (!running) return;
    move(push.gain, 2.4, 0.012);
    push.gain.setTargetAtTime(1, t + 0.09, 0.07);
    if (!pushed) return;
    move(engine.flare, 0.035, 0.015);
    engine.flare.setTargetAtTime(0, t + 0.08, 0.05);
  }

  // ---- tyres
  const slide = gain(0), slideTone = filter('lowpass', 2600, 0.5), scrape = filter('bandpass', 330, 0.8), hiss = filter('bandpass', 2700, 0.6), crunch = filter('peaking', 1500, 0.8);
  const scrapeLevel = gain(1), hissLevel = gain(0.16), crunchLevel = gain(0.8);
  const crunchSource = loop(buffer(KIT.crunch)), scrapeSource = loop(pink), hissSource = loop(white, 0.9);
  crunch.gain.value = 3;
  // The grains also shake the scrape, which keeps it from sounding like wind
  const grit = gain(0.9), scrapeAm = gain(0.55);
  crunchSource.connect(crunch).connect(crunchLevel).connect(slideTone);
  crunchSource.connect(grit).connect(scrapeAm.gain);
  scrapeSource.connect(scrape).connect(scrapeAm).connect(scrapeLevel).connect(slideTone);
  hissSource.connect(hiss).connect(hissLevel).connect(slideTone);
  slideTone.connect(slide).connect(bus);
  function setSlide(v) {
    const s = clamp01(v);
    glide(slide.gain, 0.36 * s, 0.05);
    glide(slideTone.frequency, lerp(1300, 5200, s), 0.06);
    glide(scrape.frequency, lerp(230, 460, s), 0.06);
    glide(crunchSource.playbackRate, lerp(0.65, 1.2, s), 0.08);
  }

  // ---- wind: two bands that swell at unrelated speeds
  const wind = gain(0), windSource = loop(pink, 0.7);
  for (const [f, q, rate, depth, level] of [[260, 0.8, 0.07, 0.4, 0.75], [620, 2.2, 0.113, 0.5, 0.3]]) {
    const pass = filter('bandpass', f, q), amp = gain(level), lfo = ctx.createOscillator(), sweep = gain(f * 0.3), swell = gain(level * depth);
    lfo.frequency.value = rate;
    lfo.connect(sweep).connect(pass.frequency);
    lfo.connect(swell).connect(amp.gain);
    windSource.connect(pass).connect(amp).connect(wind);
    sources.push(lfo);
  }
  wind.connect(bus);

  // ---- bells, in a hall as wide as the lake
  const hall = ctx.createConvolver(), hallLevel = gain(0.5);
  hall.buffer = roomImpulse(ctx, 3.2, 1.7, 0.22);
  hall.connect(hallLevel).connect(bus);
  const bells = gain(1);
  bells.connect(bus);
  bells.connect(hall);
  // A glass bowl more than a bell: a round tone, a little shine that fades first. Returns how to take it back.
  function bell(t, hz, amp, { soft = 0.02, ring = 1.5, side: s = 0 } = {}) {
    const out = pan(s), made = [];
    out.connect(bells);
    for (const [ratio, a, decay] of [[1, 1, 1], [2, 0.24, 0.6], [3.01, 0.07, 0.32], [4.17, 0.035, 0.18]]) {
      const f = hz * ratio;
      if (f > 6500) continue;
      for (const cents of [-3, 3]) {
        const o = ctx.createOscillator(), e = gain(0);
        o.frequency.value = f;
        o.detune.value = cents;
        o.connect(e).connect(out);
        e.gain.setValueAtTime(0, t);
        e.gain.setTargetAtTime(amp * a * 0.5, t, soft * (ratio === 1 ? 1 : 0.5));
        e.gain.setTargetAtTime(0, t + soft * 4, ring * decay);
        o.start(t);
        o.stop(t + soft * 4 + ring * decay * 7);
        made.push(o);
      }
    }
    return { t, cancel: () => made.forEach((o) => o.stop()) };
  }

  function horn() {
    const t0 = now() + 0.01, out = gain(0.3), body = filter('bandpass', 900, 0.5), soft = filter('lowpass', 2400, 0.6);
    body.connect(soft).connect(out).connect(bus);
    out.connect(gain(0.25)).connect(shore);
    for (const [at, len] of [[0, 0.1], [0.19, 0.16]]) {
      for (const hz of SONG.horn.map(pitch)) {
        const o = ctx.createOscillator(), e = gain(0);
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(hz * 0.985, t0 + at);
        o.frequency.linearRampToValueAtTime(hz, t0 + at + 0.03);
        o.connect(e).connect(body);
        e.gain.setValueAtTime(0, t0 + at);
        e.gain.linearRampToValueAtTime(0.5, t0 + at + 0.012);
        e.gain.setValueAtTime(0.5, t0 + at + len);
        e.gain.setTargetAtTime(0, t0 + at + len, 0.018);
        o.start(t0 + at);
        o.stop(t0 + at + len + 0.2);
      }
    }
  }

  // ---- the story
  const creak = gain(0), creakSource = loop(buffer(KIT.creak)), contact = buffer(KIT.contact), hush = gain(0);
  creakSource.connect(creak).connect(bus);
  hush.connect(bus);
  hush.connect(hall);
  let planned = [], held = [];

  function startOther(at, tau) {
    if (!other) {
      other = buildEngine(ctx, loops.slice(0, 2), engineBus, hunting);
      // Another car: a touch duller, and it starts elsewhere in the loop, so no two strokes match
      other.tone.frequency.value = 3400;
      other.revs.value = IDLE / REDLINE;
      for (const s of other.sources) s.start(at, s.buffer ? (13 / 30) * s.buffer.duration : undefined);
    }
    other.level.setTargetAtTime(ENGINE * 0.9, at, tau);
  }
  function endOther(tau) {
    if (!other) return;
    const t = now();
    other.level.cancelScheduledValues(t);
    other.level.setTargetAtTime(0, t, tau);
    for (const s of other.sources) s.stop(t + tau * 9);
    other = null;
  }
  // Bells that have not sounded yet are taken back; the ones that ring, ring on.
  function quietBells() {
    for (const b of planned) if (b.t > now()) b.cancel();
    planned = [];
  }
  function releaseAir(at, tau) {
    hush.gain.cancelScheduledValues(at);
    hush.gain.setTargetAtTime(0, at, tau);
    for (const o of held) o.stop(at + tau * 9);
    held = [];
  }
  function resetStory() {
    if (story === 'drive') return;
    const t = now();
    story = 'drive';
    move(band.gain, 1, 0.05);
    move(bandTone.frequency, 21000, 0.05);
    move(scene.gain, 1, 0.1);
    move(creak.gain, 0, 0.1);
    endOther(0.15);
    quietBells();
    releaseAir(t, 0.2);
    seen = null;
    balance(0.1, t);
  }

  // The last metres. Over 2.5 s the band goes away and leaves two engines, the snow and a few bells.
  function approach() {
    if (story === 'approach') return;
    resetStory();
    const t = now(), step = 2 * SPB;
    story = 'approach';
    storyAt = t;
    move(band.gain, 0.01, 0.62);
    move(bandTone.frequency, 260, 0.7);
    move(scene.gain, 0.85, 0.9);
    balance(0.6, t);
    startOther(t + 0.05, 0.8);
    move(creak.gain, 0.05, 0.5, t + 0.5);
    // One bell every two beats of the song, so its pulse goes on under the quiet. Good for 45 s, far longer than it takes.
    for (let i = 0; i < 40; i++) {
      const names = SONG.lean[i % SONG.lean.length];
      if (names) for (const name of names.split(' ')) planned.push(bell(t + (i + 0.5) * step, pitch(name), 0.05, { soft: 0.03, ring: 1.1, side: i & 1 ? 0.3 : -0.3 }));
    }
    seen = null;
    if (running) glide(engine.revs, (IDLE + 11) / REDLINE, 0.9);
  }

  // Contact. A soft knock, the engines sink, and the air stays: a held breath of three notes and a little wind.
  function touch() {
    if (story === 'touch') return;
    const t = now(), on = running || story === 'approach';
    story = 'touch';
    storyAt = t;
    once(contact, t + 0.005, 0.6, bus);
    move(band.gain, 0.004, 0.12);
    move(bandTone.frequency, 260, 0.12);
    move(scene.gain, 0.2, 0.22);
    balance(0.1, t);
    move(creak.gain, 0, 0.05);
    quietBells();
    if (on) startOther(t, 0.2);
    for (const e of [engine, other]) {
      if (!e) continue;                          // both engines feel it, dip and recover
      e.flare.cancelScheduledValues(t);
      e.flare.setTargetAtTime(-0.009, t + 0.01, 0.03);
      e.flare.setTargetAtTime(0, t + 0.16, 0.12);
    }
    move(hush.gain, 1, 0.35);
    SONG.air.forEach((name, i) => {
      const o = ctx.createOscillator(), g = gain(0.017 / (1 + i * 0.5)), lfo = ctx.createOscillator(), depth = gain(0.006 / (1 + i * 0.5));
      o.frequency.value = pitch(name);
      lfo.frequency.value = 0.23 + i * 0.09;
      lfo.connect(depth).connect(g.gain);
      o.connect(g).connect(hush);
      for (const n of [o, lfo]) { n.start(t); held.push(n); }
    });
    glide(wind.gain, 0.14, 0.4);
  }

  // After `delay` seconds the chorus lands on its first beat, at full level. musicBeat() stays at 0 until then.
  function drop(delay = 0) {
    const t = now() + Math.max(0.012, +delay || 0);
    story = 'drop';
    storyAt = t;
    quietBells();
    playAt(t, 0);
    for (const [param, v] of [[band.gain, 1.22], [bandTone.frequency, 21000]]) param.setTargetAtTime(v, t - 0.008, 0.0015);
    party(1, 1, 0, 0.0015, t - 0.008);
    scene.gain.setTargetAtTime(0.75, t, 0.1);
    creak.gain.setTargetAtTime(0, t, 0.05);
    releaseAir(t, 0.25);
    glide(wind.gain, 0.09, 1.2, t);
    // The hit: a warm push on the bass note of the song, with its octave for small speakers
    const low = pitch(SONG.root), out = gain(1);
    out.connect(bus);
    for (const [ratio, amp, decay] of [[1, 0.34, 0.42], [2, 0.12, 0.3], [4, 0.04, 0.2]]) {
      const o = ctx.createOscillator(), e = gain(0);
      o.frequency.setValueAtTime(low * ratio * 1.6, t);
      o.frequency.setTargetAtTime(low * ratio, t, 0.03);
      o.connect(e).connect(out);
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(amp, t + 0.008);
      e.gain.setTargetAtTime(0, t + 0.03, decay);
      o.start(t);
      o.stop(t + 3);
      planned.push({ t, cancel: () => o.stop() });
    }
    // The light climbs the trees: the chord opens from the bottom up, faster and faster
    SONG.glow.forEach((name, i) => planned.push(bell(t + 0.06 + 1.15 * Math.pow(i / SONG.glow.length, 0.8), pitch(name), 0.12 * Math.pow(0.88, i), { soft: 0.02, ring: 1.3, side: (i & 1 ? 1 : -1) * 0.12 * Math.min(5, i) })));
    const air = ctx.createBufferSource(), shine = filter('bandpass', 3200, 0.8), e = gain(0);
    air.buffer = white;
    air.connect(shine).connect(e).connect(bus);
    e.connect(hall);
    shine.frequency.setValueAtTime(2600, t);
    shine.frequency.exponentialRampToValueAtTime(8200, t + 1.3);
    e.gain.setValueAtTime(0, t);
    e.gain.linearRampToValueAtTime(0.036, t + 0.75);
    e.gain.setTargetAtTime(0, t + 0.8, 0.28);
    air.start(t, 0, 3);
    planned.push({ t, cancel: () => air.stop() });
  }
  const kiss = () => drop(0);

  function startAmbience() {
    glide(wind.gain, 0.09, 1.2);
  }
  const setMuted = (b) => glide(mute.gain, b ? 0 : 1, 0.04);

  for (const s of [...sources, ...engine.sources]) s.start();
  setParty(1, 1);
  return { playMusic, setMusic, musicBeat, setParty, setEngine, setSlide, horn, ignition, cut, approach, touch, drop, kiss, startAmbience, setMuted, limiter };   // limiter: for meters in tests
}

// How loud the engine is on its own
const ENGINE = 0.15;
// DynamicsCompressorNode adds its own make-up gain, (1 / gain at full scale) ^ 0.6. This takes it out.
const LIMITER_TRIM = db(-0.6 * 5 * (1 - 1 / 14));

// -------------------------------------------------------------------- live

export function createAudio() {
  let ctx = null, graph = null, starting = null, muted = false;
  // What was asked for before the sound exists
  const want = { party: null, engine: null, slide: null, play: null };

  const fetchFile = () => fetch(new URL('../audio/' + SONG.file, import.meta.url)).then((r) => {
    if (!r.ok) throw new Error(SONG.file + ': HTTP ' + r.status);
    return r.arrayBuffer();
  });
  // Fetch early, so the first beat comes soon after the click. start() tries again if this fails.
  const file = fetchFile().catch(() => null);
  // Render the engine in small bites while the title is up. A click before the end does the rest at once.
  const bite = () => { if (!prepareSounds(6)) setTimeout(bite, 8); };
  setTimeout(bite, 400);

  async function begin() {
    // Up to the first await this runs inside the click, which Safari needs.
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    // Plays with the ring switch on silent, as a video would.
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    ctx = new Context({ latencyHint: 'interactive' });
    ctx.resume().catch(() => {});
    // The cars and the lake sound at once. The song joins when it is decoded.
    graph = buildGraph(ctx);
    graph.setMuted(muted);
    if (want.party) graph.setParty(...want.party);
    if (want.engine) graph.setEngine(want.engine);
    if (want.slide !== null) graph.setSlide(want.slide);
    graph.startAmbience();
    if (want.play !== null) graph.playMusic(want.play);
    try {
      const decoded = await ctx.decodeAudioData((await file) || (await fetchFile()));
      graph.setMusic(makeLoop(ctx, decoded, findDownbeat(decoded)));
    } catch (e) {
      console.warn('No music:', e);
    }
  }
  // One-shots and story moves: nothing to do before start(), and a sound must never stop the game.
  const tell = (name) => (...args) => {
    if (!graph) return;
    try { graph[name](...args); } catch (e) { console.warn('Sound:', name, e); }
  };

  return {
    async start() {
      if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
      starting = starting || begin();
      return starting;
    },
    playMusic(fromBeat = 0) {
      want.play = fromBeat;
      if (graph) graph.playMusic(fromBeat);
    },
    musicBeat: () => (graph ? graph.musicBeat() : 0),
    setParty(open, gain = 1, from = 0) {
      want.party = [open, gain, from];
      if (graph) graph.setParty(open, gain, from);
    },
    setEngine(state) {
      want.engine = state;
      if (graph) graph.setEngine(state);
    },
    setSlide(v) {
      want.slide = v;
      if (graph) graph.setSlide(v);
    },
    horn: tell('horn'),
    ignition: tell('ignition'),
    cut: tell('cut'),
    approach: tell('approach'),
    touch: tell('touch'),
    drop: tell('drop'),
    kiss: tell('kiss'),
    setMuted(b) {
      muted = !!b;
      if (graph) graph.setMuted(muted);
    },
    get muted() {
      return muted;
    },
    suspend: () => (ctx ? ctx.suspend() : Promise.resolve()),
    resume: () => (ctx ? ctx.resume() : Promise.resolve()),
  };
}
