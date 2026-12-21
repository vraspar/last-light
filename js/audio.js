// Sound: the party record, the flat six, tyres on snow, wind, horn and bells. Web Audio only.
//
// createAudio() is the live wrapper. buildGraph() holds the whole signal chain and works on any
// BaseAudioContext, so it can also be rendered and measured offline.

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

// Twelve bars from the downbeat. The last 60 ms melt into the 60 ms that lead up to the downbeat,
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

// ----------------------------------------------------------- generated buffers

function noiseBuffer(ctx, seconds, seed, pink) {
  const n = Math.round(seconds * ctx.sampleRate), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0), rand = random(seed);
  if (!pink) {
    for (let i = 0; i < n; i++) d[i] = rand() * 2 - 1;
    return b;
  }
  let a = 0, c = 0, e = 0;
  const run = (store) => {
    for (let i = 0; i < n; i++) {
      const w = rand() * 2 - 1;
      a = 0.99765 * a + w * 0.099046;
      c = 0.963 * c + w * 0.2965164;
      e = 0.57 * e + w * 1.0526913;
      if (store) d[i] = (a + c + e + w * 0.1848) * 0.16;
    }
  };
  run(false);
  run(true);
  // Blend the end into the start, so the loop has no step.
  const f = Math.round(0.05 * ctx.sampleRate), head = d.slice(0, f);
  for (let i = 0; i < f; i++) {
    const t = i / f;
    d[n - f + i] = d[n - f + i] * Math.cos((t * Math.PI) / 2) + head[f - 1 - i] * Math.sin((t * Math.PI) / 2);
  }
  return b;
}

// Snow crunch: thousands of tiny grains that break at random moments. Grains wrap round the end.
function crunchBuffer(ctx, seconds) {
  const rate = ctx.sampleRate, n = Math.round(seconds * rate), b = ctx.createBuffer(1, n, rate), d = b.getChannelData(0), rand = random(77);
  for (let g = 0; g < seconds * 420; g++) {
    // Grains come in clumps, the way packed snow gives way.
    const at = Math.floor(rand() * n), clump = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin((at / n) * Math.PI * 2 * 31 + Math.sin((at / n) * Math.PI * 2 * 7) * 3), 2);
    const amp = Math.pow(rand(), 2.6) * clump, len = Math.round(rate * (0.0012 + rand() * 0.006));
    const w = 2 * Math.PI * (700 + rand() * 2600) / rate, ph = rand() * 6.28;
    for (let i = 0; i < len * 3; i++) d[(at + i) % n] += amp * Math.exp(-i / len) * Math.min(1, i / 12) * (Math.sin(w * i + ph) * 0.55 + (rand() * 2 - 1) * 0.45);
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < n; i++) d[i] *= 0.9 / peak;
  return b;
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

// ------------------------------------------------------------------ engine

// One oscillator period is one full engine cycle, two crank turns, with six exhaust pulses in it.
// Harmonic k is therefore crank order k/2, and k = 6 is the firing frequency, three per turn.
// amps: strength of each pulse in firing order. Alternate pulses come from alternate banks, so a
//   difference between odd and even ones gives the 1.5 and 4.5 orders of a flat six.
// late: how far each pulse is off its place, as a part of the gap between pulses.
// The spectrum of one pulse falls from harmonic `knee` on by `slope`, and `ring` lifts chosen harmonics.
function firingWave(ctx, { amps, late, knee, slope, ring = {}, count }) {
  const real = new Float32Array(count + 1), imag = new Float32Array(count + 1);
  for (let k = 1; k <= count; k++) {
    const size = Math.pow(1 + Math.pow(k / knee, 2), -slope / 2) * (ring[k] || 1), lag = -Math.atan(k / knee) * 1.4;
    for (let i = 0; i < 6; i++) {
      const p = lag - (2 * Math.PI * k * (i + late[i])) / 6;
      real[k] += amps[i] * size * Math.cos(p);
      imag[k] -= amps[i] * size * Math.sin(p);
    }
  }
  return ctx.createPeriodicWave(real, imag);
}

function buildEngine(ctx, out, noise) {
  const g = (v = 0) => { const n = ctx.createGain(); n.gain.value = v; return n; };
  const filter = (type, f, q = 0.7, gain = 0) => {
    const n = ctx.createBiquadFilter();
    n.type = type; n.frequency.value = f; n.Q.value = q; n.gain.value = gain;
    return n;
  };
  const waves = [
    // Idle: loose, every cylinder a little different
    firingWave(ctx, { amps: [1, 0.7, 0.92, 0.58, 1.06, 0.8], late: [0, 0.05, -0.04, 0.07, 0.02, -0.06], knee: 12, slope: 1.5, count: 200 }),
    // Middle: the flat-six growl, one bank stronger than the other
    firingWave(ctx, { amps: [1, 0.66, 0.96, 0.62, 1.04, 0.68], late: [0, 0.02, 0, 0.03, -0.01, 0.02], knee: 13, slope: 1.7, count: 96 }),
    // Top: the howl, even firing with the second and third multiples ringing in the metal
    firingWave(ctx, { amps: [1, 0.86, 0.99, 0.84, 1.01, 0.87], late: [0, 0, 0, 0.01, 0, 0], knee: 15, slope: 2.1, ring: { 12: 1.5, 18: 1.5, 24: 1.3 }, count: 60 }),
  ];
  const sum = g(1), oscs = [], mixes = [];
  for (const w of waves) {
    const o = ctx.createOscillator(), m = g(0);
    o.setPeriodicWave(w);
    o.frequency.value = 7.5;
    o.connect(m).connect(sum);
    oscs.push(o);
    mixes.push(m);
  }
  // Combustion is never twice the same: slow random drift of pitch and level, strongest at idle.
  const drift = ctx.createBufferSource();
  drift.buffer = noise; drift.loop = true; drift.playbackRate.value = 0.02;
  const driftLow = filter('lowpass', 9), wobble = g(0), shake = g(0), lumpy = g(1);
  drift.connect(driftLow);
  driftLow.connect(wobble);
  driftLow.connect(shake).connect(lumpy.gain);
  for (const o of oscs) wobble.connect(o.detune);

  const drive = g(0.7), shaper = ctx.createWaveShaper();
  shaper.curve = curve((x) => Math.tanh(1.7 * x + 0.22) - Math.tanh(0.22));
  shaper.oversample = '2x';
  const block = filter('highpass', 38);
  sum.connect(lumpy).connect(drive).connect(shaper).connect(block);

  // Exhaust body, intake howl and metal ring, over a little direct sound
  const mix = g(1), direct = g(0.4);
  const bands = [filter('bandpass', 170, 1.5), filter('bandpass', 620, 2.2), filter('bandpass', 1500, 2.6)];
  const bandGain = bands.map(() => g(0));
  block.connect(direct).connect(mix);
  bands.forEach((f, i) => block.connect(f).connect(bandGain[i]).connect(mix));

  // Induction noise, chopped by the engine itself
  const air = ctx.createBufferSource();
  air.buffer = noise; air.loop = true;
  const airBand = filter('bandpass', 700, 0.9), airChop = g(0.5), airLevel = g(0), chop = g(0.5);
  air.connect(airBand).connect(airChop).connect(airLevel).connect(mix);
  sum.connect(chop).connect(airChop.gain);

  const pops = g(1), popTone = filter('lowpass', 1500, 0.5);
  const top = filter('lowpass', 900, 0.5), top2 = filter('lowpass', 2400, 0.5), level = g(0), power = g(0);
  mix.connect(top).connect(top2).connect(power).connect(level);
  pops.connect(popTone).connect(level);
  level.connect(out);

  return { oscs, mixes, wobble, shake, drive, bands, bandGain, airBand, airLevel, top, top2, power, level, pops, sources: [...oscs, drift, air] };
}

// ------------------------------------------------------------------- graph

export function buildGraph(ctx, music) {
  const now = () => ctx.currentTime;
  const gain = (v = 0) => { const n = ctx.createGain(); n.gain.value = v; return n; };
  const filter = (type, f, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  // Glide to a value. Skips repeats, so calling a setter each frame does not pile up events.
  const last = new Map();
  const glide = (param, v, tau) => {
    const old = last.get(param);
    if (old !== undefined && Math.abs(old - v) <= Math.abs(v) * 0.002 + 1e-5) return;
    last.set(param, v);
    param.setTargetAtTime(v, now(), tau);
  };

  // Master: high-pass, limiter, then a soft ceiling that only touches what the limiter lets through
  const bus = gain(1), sub = filter('highpass', 24), limiter = ctx.createDynamicsCompressor(), trim = gain(1), ceiling = ctx.createWaveShaper(), mute = gain(1);
  limiter.threshold.value = -5;
  limiter.knee.value = 5;
  limiter.ratio.value = 14;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.16;
  trim.gain.value = LIMITER_TRIM;
  ceiling.curve = curve((x) => {
    const a = Math.abs(x), k = 0.8;
    return Math.sign(x) * (a < k ? a : k + (0.95 - k) * Math.tanh((a - k) / (0.95 - k)));
  }, 4097);
  bus.connect(sub).connect(limiter).connect(trim).connect(ceiling).connect(mute).connect(ctx.destination);

  const white = noiseBuffer(ctx, 3.1, 1, false), pink = noiseBuffer(ctx, 4.7, 2, true);
  const sources = [];
  const loop = (buffer, rate = 1) => {
    const s = ctx.createBufferSource();
    s.buffer = buffer; s.loop = true; s.playbackRate.value = rate;
    sources.push(s);
    return s;
  };

  // ---- music: one path through the open door, one through the logs
  const musicIn = gain(1), door = filter('lowpass', 220, 0.6), door2 = filter('lowpass', 260, 0.5), musicLevel = gain(0.8);
  const room = ctx.createConvolver(), roomLevel = gain(0.3), leakBand = filter('bandpass', 640, 0.6), leak = gain(0.06), duck = gain(1);
  room.buffer = roomImpulse(ctx, 0.7, 7.5, 0.35);
  musicIn.connect(door).connect(door2).connect(musicLevel);
  door2.connect(room);
  // Glass lets a little of the middle through. Without it a phone speaker would play nothing at all.
  musicIn.connect(leakBand).connect(leak);
  leak.connect(room);
  leak.connect(musicLevel);
  room.connect(roomLevel).connect(musicLevel);
  musicLevel.connect(duck).connect(bus);
  let player = null, clock = null;

  function playMusic(fromBeat = 0) {
    const t = now() + 0.02, seconds = music ? music.duration : LOOP_BEATS * SPB, spb = seconds / LOOP_BEATS;
    if (player) {
      player.env.gain.setTargetAtTime(0, t - 0.015, 0.006);
      player.source.stop(t + 0.06);
      player = null;
    }
    clock = { t, beat: fromBeat, spb, high: fromBeat };
    if (!music) return;               // the file did not load: the beat still runs, so the film does too
    const source = ctx.createBufferSource(), env = gain(0);
    source.buffer = music;
    source.loop = true;
    source.connect(env).connect(musicIn);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + 0.004);
    source.start(t, (((fromBeat % LOOP_BEATS) + LOOP_BEATS) % LOOP_BEATS) * spb);
    player = { source, env };
  }
  function musicBeat() {
    if (!clock) return 0;
    const late = (ctx.outputLatency || ctx.baseLatency || 0) + LIMITER_DELAY + LEAD;
    clock.high = Math.max(clock.high, clock.beat + (now() - clock.t - late) / clock.spb);
    return clock.high;
  }
  function setParty(open, level = 1) {
    const o = clamp01(open), k = Math.pow(o, 0.8);
    glide(door.frequency, 220 * Math.pow(20000 / 220, k), 0.09);
    glide(door2.frequency, 260 * Math.pow(21000 / 260, k), 0.09);
    glide(roomLevel.gain, lerp(0.42, 0, o), 0.09);
    glide(leak.gain, lerp(0.42, 0, Math.min(1, o * 1.6)), 0.09);
    glide(musicLevel.gain, Math.max(0, +level || 0) * lerp(0.7, 0.8, o), 0.09);
  }

  // ---- engine
  const engineBus = gain(1);
  engineBus.connect(bus);
  const engine = buildEngine(ctx, engineBus, pink);
  let hot = -1, popReady = 0;
  function pop(t, strength) {
    const s = ctx.createBufferSource(), e = gain(0), f = filter('bandpass', 260 + Math.random() * 420, 0.8);
    s.buffer = white;
    s.connect(f).connect(e).connect(engine.pops);
    e.gain.setValueAtTime(0, t);
    e.gain.linearRampToValueAtTime(strength, t + 0.002);
    e.gain.exponentialRampToValueAtTime(0.0008, t + 0.05 + Math.random() * 0.04);
    s.start(t, Math.random() * 2.5, 0.12);
  }
  function setEngine({ on = true, rpm = 0, load = 0 } = {}) {
    const r = clamp01(rpm), l = clamp01(load), f = lerp(900, 9000, r) / 120;
    for (const o of engine.oscs) glide(o.frequency, f, 0.03);
    // Equal-power blend of the three tables
    const a = clamp01((r - 0.05) / 0.3), b = clamp01((r - 0.42) / 0.4);
    glide(engine.mixes[0].gain, Math.cos((a * Math.PI) / 2) * 0.5, 0.05);
    glide(engine.mixes[1].gain, Math.sin((a * Math.PI) / 2) * Math.cos((b * Math.PI) / 2) * 0.5, 0.05);
    glide(engine.mixes[2].gain, Math.sin((b * Math.PI) / 2) * 0.5, 0.05);
    const loose = Math.pow(1 - r, 3);
    glide(engine.wobble.gain, lerp(14, 130, loose), 0.1);
    glide(engine.shake.gain, lerp(0.15, 1.6, loose), 0.1);
    glide(engine.drive.gain, lerp(0.75, 1.5, l) * lerp(1.1, 0.85, r), 0.05);
    glide(engine.bands[0].frequency, lerp(150, 330, r), 0.05);
    glide(engine.bands[1].frequency, lerp(430, 1150, r), 0.05);
    glide(engine.bands[2].frequency, lerp(1150, 2700, r), 0.05);
    glide(engine.bandGain[0].gain, lerp(0.9, 0.55, r), 0.05);
    glide(engine.bandGain[1].gain, lerp(1.5, 1.2, r) * lerp(0.7, 1, l), 0.05);
    glide(engine.bandGain[2].gain, lerp(0.9, 1.9, r) * lerp(0.45, 1, l), 0.05);
    glide(engine.top.frequency, lerp(1500, 5000, r) * lerp(0.7, 1, l), 0.05);
    glide(engine.top2.frequency, lerp(2600, 6500, r) * lerp(0.75, 1, l), 0.05);
    glide(engine.airBand.frequency, lerp(420, 1500, r), 0.05);
    glide(engine.airLevel.gain, l * l * lerp(0.25, 1.1, r), 0.05);
    glide(engine.power.gain, lerp(0.42, 0.62, l) * lerp(2.7, 1.25, Math.pow(r, 0.35)), 0.05);
    glide(engine.level.gain, on ? 0.12 : 0, on ? 0.12 : 0.22);
    // Lift-off at high revs: unburnt fuel cracks in the exhaust
    const t = now();
    if (on && r > 0.5 && l > 0.45) hot = t;
    else if (on && r > 0.5 && l < 0.2 && hot >= 0 && t - hot < 0.4 && t > popReady) {
      popReady = t + 0.7;
      hot = -1;
      const n = 3 + Math.floor(Math.random() * 4);
      for (let i = 0, at = t + 0.05; i < n; i++, at += 0.05 + Math.random() * 0.11) pop(at, (1.5 + Math.random() * 1.4) * (1 - i / (n + 3)) * (0.5 + r * 0.5));
    }
  }

  // ---- tyres
  const slide = gain(0), slideTone = filter('lowpass', 2600, 0.5), scrape = filter('bandpass', 330, 0.8), hiss = filter('bandpass', 2700, 0.6), crunch = filter('peaking', 1500, 0.8);
  const scrapeLevel = gain(1), hissLevel = gain(0.16), crunchLevel = gain(0.8);
  const crunchSource = loop(crunchBuffer(ctx, 3.7)), scrapeSource = loop(pink), hissSource = loop(white, 0.9);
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
    const band = filter('bandpass', f, q), amp = gain(level), lfo = ctx.createOscillator(), sweep = gain(f * 0.3), swell = gain(level * depth);
    lfo.frequency.value = rate;
    lfo.connect(sweep).connect(band.frequency);
    lfo.connect(swell).connect(amp.gain);
    windSource.connect(band).connect(amp).connect(wind);
    sources.push(lfo);
  }
  wind.connect(bus);

  // ---- hall for the bells
  const hall = ctx.createConvolver(), hallLevel = gain(0.5);
  hall.buffer = roomImpulse(ctx, 3.2, 1.7, 0.22);
  hall.connect(hallLevel).connect(bus);

  function horn() {
    const t0 = now() + 0.01, out = gain(0.3), body = filter('bandpass', 900, 0.5), soft = filter('lowpass', 2400, 0.6);
    body.connect(soft).connect(out).connect(bus);
    // F sharp and A: the third and fifth of the song's key
    for (const [at, len] of [[0, 0.1], [0.19, 0.16]]) {
      for (const hz of [370, 440]) {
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

  function kiss() {
    const t0 = now() + 0.02, out = gain(0.3);
    out.connect(bus);
    out.connect(hall);
    // The music steps back a little and returns
    duck.gain.cancelScheduledValues(t0);
    duck.gain.setTargetAtTime(0.62, t0, 0.08);
    duck.gain.setTargetAtTime(1, t0 + 1.3, 0.9);
    // D major, opened from the bottom up
    const notes = [[146.83, 0, 0.55], [293.66, 0, 0.7], [369.99, 0.07, 0.5], [440, 0.14, 0.5], [587.33, 0.22, 0.42], [739.99, 0.34, 0.26], [880, 0.46, 0.2], [1174.66, 0.62, 0.13]];
    for (const [hz, at, amp] of notes) {
      // Struck-metal partials over a round fundamental; upper ones fade first
      for (const [ratio, a, decay] of [[1, 1, 1.5], [2.0, 0.32, 0.95], [3.01, 0.1, 0.5], [4.17, 0.05, 0.28]]) {
        const f = hz * ratio;
        if (f > 5200) continue;
        for (const side of [-1, 1]) {
          const o = ctx.createOscillator(), e = gain(0), t = t0 + at;
          o.frequency.value = f;
          o.detune.value = side * 3.5;
          o.connect(e).connect(out);
          e.gain.setValueAtTime(0, t);
          e.gain.setTargetAtTime(amp * a * 0.3, t, ratio === 1 ? 0.07 : 0.02);
          e.gain.setTargetAtTime(0, t + 0.28, decay * (hz > 500 ? 0.75 : 1));
          o.start(t);
          o.stop(t + 7);
        }
      }
    }
  }

  function startAmbience() {
    glide(wind.gain, 0.09, 1.2);
  }
  const setMuted = (b) => glide(mute.gain, b ? 0 : 1, 0.04);

  for (const s of [...sources, ...engine.sources]) s.start();
  setParty(1, 1);
  return { playMusic, musicBeat, setParty, setEngine, setSlide, horn, kiss, startAmbience, setMuted };
}

// DynamicsCompressorNode adds its own make-up gain, (1 / gain at full scale) ^ 0.6. This takes it out.
const LIMITER_TRIM = db(-0.6 * 5 * (1 - 1 / 14));

// -------------------------------------------------------------------- live

export function createAudio() {
  let ctx = null, graph = null, starting = null, muted = false, file = null;
  // What was asked for before the sound exists
  const want = { party: null, engine: null, slide: null, play: null };

  const fetchFile = () => fetch(new URL('../audio/' + SONG.file, import.meta.url)).then((r) => {
    if (!r.ok) throw new Error(SONG.file + ': HTTP ' + r.status);
    return r.arrayBuffer();
  });
  // Fetch early, so the first beat comes soon after the click. start() tries again if this fails.
  file = fetchFile().catch(() => null);

  async function begin() {
    // Up to the first await this runs inside the click, which Safari needs.
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    // Plays with the ring switch on silent, as a video would.
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    ctx = new Context({ latencyHint: 'interactive' });
    ctx.resume().catch(() => {});
    let music = null;
    try {
      const decoded = await ctx.decodeAudioData((await file) || (await fetchFile()));
      music = makeLoop(ctx, decoded, findDownbeat(decoded));
    } catch (e) {
      console.warn('No music:', e);
    }
    graph = buildGraph(ctx, music);
    graph.setMuted(muted);
    if (want.party) graph.setParty(...want.party);
    if (want.engine) graph.setEngine(want.engine);
    if (want.slide !== null) graph.setSlide(want.slide);
    graph.startAmbience();
    if (want.play !== null) graph.playMusic(want.play);
  }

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
    setParty(open, gain = 1) {
      want.party = [open, gain];
      if (graph) graph.setParty(open, gain);
    },
    setEngine(state) {
      want.engine = state;
      if (graph) graph.setEngine(state);
    },
    setSlide(v) {
      want.slide = v;
      if (graph) graph.setSlide(v);
    },
    horn() {
      if (graph) graph.horn();
    },
    kiss() {
      if (graph) graph.kiss();
    },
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
