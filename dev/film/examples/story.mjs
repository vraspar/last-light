// The whole story, told by the game's own scenes: the first half of the heart, the second half, the meeting, the touch, the lights.
// Run it with --size 1920x1080 for X and --size 1080x1920 for TikTok and Instagram; nothing else changes.
const HZ = 5, SPEED = 11; // the game stores a drive as five poses a second: [x, z, heading]

async function half(side) { // drives one half of the heart along the game's own guide line
  const { Guide } = await import(new URL('js/heart.js', location.href).href), P = new Guide(side).P, out = []; const step = SPEED / HZ / 0.5;
  for (let i = 0; i < P.length - 1; i += step) { const a = P[Math.floor(i)], b = P[Math.min(P.length - 1, Math.floor(i) + 2)]; let h = Math.atan2(b[0] - a[0], b[1] - a[1]); const was = out.at(-1)?.[2] ?? h; h = was + Math.atan2(Math.sin(h - was), Math.cos(h - was)); out.push([a[0], a[1], h + 0.25 * side]); }
  return out;
}

export default {
  duration: 34,
  audioFade: { out: 2 },
  async setup(ll) { Object.assign(ll.G, { a: await half(-1), b: await half(1), from: 'Green', to: 'Red', recv: true, reply: true }); ll.playFilm(); },
  overlay(x, t, kit) { // the title over the first shot, as one line of type
    const a = kit.fade(t, 0.4, 3.2, 0.5, 0.6); if (!a) return false;
    x.globalAlpha = a; x.fillStyle = '#fff2d8'; x.font = `500 ${130 * kit.u}px Jost`; x.letterSpacing = `${-3.6 * kit.u}px`; x.fillText('Last light', 0.06 * kit.w, (kit.tall ? 0.8 : 0.88) * kit.h);
  },
};
