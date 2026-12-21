// Runs before the page's own scripts. From here on the page's time, chance and sound belong to the renderer.
(() => {
  const real = { setTimeout: setTimeout.bind(window), clearTimeout: clearTimeout.bind(window), now: performance.now.bind(performance), Date };
  const R = globalThis.__film = { real, t: 0, virtual: false, loops: 0, seed: 1, calls: [], timers: [], deaf: true, context: null, date: __DATE__ };

  // ---- time: the page's own frame loop never runs, so nothing steps twice
  window.requestAnimationFrame = () => ++R.loops;
  window.cancelAnimationFrame = () => {};
  performance.now = () => 1000 + R.t * 1000;
  const day = () => real.Date.parse(R.date) + R.t * 1000;
  window.Date = class extends real.Date {
    constructor(...a) { if (a.length) super(...a); else super(day()); }
    static now() { return Math.floor(day()); }
  };

  // ---- timers follow the film as soon as it starts; loading needs the real ones
  let id = 1e9, depth = 0;
  const later = every => (f, ms = 0, ...a) => {
    if (!R.virtual) return (every ? setIntervalReal : real.setTimeout)(f, ms, ...a);
    R.timers.push({ id: ++id, at: R.t + Math.max(0, +ms || 0) / 1000, every: every ? Math.max(1, ms) / 1000 : 0, f: () => f(...a), audio: depth > 0 }); return id;
  };
  const setIntervalReal = setInterval.bind(window), clearIntervalReal = clearInterval.bind(window);
  window.setTimeout = later(false); window.setInterval = later(true);
  window.clearTimeout = window.clearInterval = n => { if (n >= 1e9) R.timers = R.timers.filter(x => x.id !== n); else { real.clearTimeout(n); clearIntervalReal(n); } };
  const first = () => R.timers.reduce((a, b) => (!a || b.at < a.at || (b.at === a.at && b.id < a.id) ? b : a), null);
  R.next = () => first()?.at ?? Infinity;
  R.fire = () => { for (let x; (x = first()) && x.at <= R.t + 1e-9;) { if (x.every) x.at += x.every; else R.timers.splice(R.timers.indexOf(x), 1); if (x.audio) depth++; try { x.f(); } finally { if (x.audio) depth--; } } };

  // ---- chance: seeded, and the state can be read and put back
  Math.random = () => { let t = (R.seed = (R.seed + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // ---- sound: while the picture is drawn the game talks to a silent context that runs on film time, so its own
  // beat clock is right. Every call is written down, and played again later into a real offline context.
  for (const [C, names] of [[AudioParam, ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'setValueCurveAtTime', 'cancelScheduledValues', 'cancelAndHoldAtTime']], [AudioScheduledSourceNode, ['start', 'stop']], [AudioBufferSourceNode, ['start']]])
    for (const n of names) { const f = C.prototype[n]; if (f) C.prototype[n] = function (...a) { return R.deaf ? this : f.apply(this, a); }; }
  window.AudioContext = window.webkitAudioContext = function () {
    const c = R.context ? R.context() : new OfflineAudioContext(2, 4800, 48000);
    for (const [k, get] of Object.entries({ currentTime: () => R.t, state: () => 'running', baseLatency: () => 0, outputLatency: () => 0 })) Object.defineProperty(c, k, { get, configurable: true });
    c.resume = c.suspend = c.close = () => Promise.resolve(); return c;
  };
  const skip = /^(constructor|start|suspend|resume|musicBeat)$/, plain = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
  function record(audio) { // any method, whatever it is called
    const seen = new Set(), said = {};
    for (let o = audio; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) for (const k of Object.getOwnPropertyNames(o)) {
      const f = Object.getOwnPropertyDescriptor(o, k).value; if (typeof f !== 'function' || skip.test(k) || seen.has(k)) continue; seen.add(k);
      audio[k] = (...a) => {
        if (!depth) { const args = a.map(plain), key = JSON.stringify(args), was = said[k]; if (/^set/.test(k) && was) { if (was.key === key) args.same = true; else if (R.t - was.call.t < 0.004) { was.call.args = args; was.key = key; args.same = true; } } if (!args.same) R.calls.push((said[k] = { key, call: { t: R.t, name: k, args } }).call); } // set...() is a state: 250 changes a second are plenty, and the last one always counts
        depth++; try { return f.apply(audio, a); } finally { depth--; }
      };
    }
  }
  let ll; Object.defineProperty(globalThis, 'll', { configurable: true, get: () => ll, set(v) { ll = v; if (v?.audio) record(v.audio); } }); // the game sets ll before its first scene, so no call is missed
})();
