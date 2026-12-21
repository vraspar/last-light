// The film for X, TikTok and Instagram: one half, the other half, the touch, the heart.
const A = ['wheel', 'gate', 'lens', 'orbit'], B = ['lead', 'orbit', 'gate', 'chase']; // a different run of angles for each driver
let end = 1e9, high = null, title = null, link = null;
export default {
  duration: 36.4, audioFade: { in: 0.05, out: 1.2 },
  async setup(ll, kit) {
    const at = p => new URL(p, document.baseURI).href, { Guide, CLEFT, REST } = await import(at('js/heart.js')), { Drive } = await import(at('js/drive.js'));
    const { svg } = await import(at('js/letters.js')), pic = (s, size, weight) => kit.image('data:image/svg+xml,' + encodeURIComponent(svg(s, { size: size * kit.u, weight }).replaceAll('currentColor', '#fff2d8').replace('max-width:100%;height:auto', '')));
    title = await pic('Last light', kit.tall ? 124 : 88, 1.1);
    const half = s => { const D = new Drive(CLEFT[0] + 0.3 * s, CLEFT[1], Math.PI), g = new Guide(s); while (D.t < 30 && !D.parked) { D.step(1 / 60, g.help(D, { steer: 0, throttle: 1, brake: 0 })); if (s < 0 ? g.home : g.left < 11) { if (s < 0) D.park(REST); else break; } } D.rec.push([D.x, D.z, D.h]); return D.rec; };
    Object.assign(ll.G, { a: half(-1), b: half(1), to: '', from: '', note: '', recv: true, reply: true }); ll.full = true; ll.playFilm(); ll.film.shots.forEach((s, i, l) => { s.type = i === l.length - 1 ? 'orbit' : A[i]; });
  },
  step(t, ll) { const F = ll.film; if (F?.second && !F.mine) { F.mine = true; F.shots.forEach((s, i) => { s.type = B[i % B.length]; }); } if (ll.S === 'finale' && end > 1e8) end = t; },
  camera(t, k, ll) { // the last shot of the first half: straight up, to see what it was
    const F = ll.film; if (ll.S !== 'film' || F.i !== F.shots.length - 1) { high = null; return; } high ??= t; const u = Math.min(1, (t - high) / 2.26), tall = k.aspect < 1; k.up.set(0, 1, 0);
    const H = tall ? 168 - u * 8 : 92 - u * 5; return { pos: [0, H, 1 + H * 0.02], at: [0, 0, 0], fov: 38, aperture: 0 }; // the empty side is the point
  },
  overlay(x, t, kit) {
    const a = kit.fade(t, end + 2.6, 1e6, 1.4); if (!a) return false; const { w, h, u, tall } = kit, X = tall ? 0.08 * w : 0.06 * w, W = '#fff2d8';
    const g = tall ? x.createLinearGradient(0, h * 0.5, 0, h) : x.createLinearGradient(0, 0, w * 0.6, 0); g.addColorStop(tall ? 0 : 1, '#0a0f1e00'); g.addColorStop(tall ? 1 : 0, '#0a0f1ed0'); x.globalAlpha = a; x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = W; x.textBaseline = 'alphabetic'; let y = tall ? h * 0.655 : h * 0.47; x.drawImage(title, X, y - title.height * 0.77); y += (tall ? 110 : 96) * u;
    const say = (s, px, wt, dy) => { x.font = `${wt} ${px * u}px Jost`; x.fillText(s, X + 4 * u, y); y += dy * u; };
    say('Draw half a heart.', tall ? 50 : 42, 400, tall ? 62 : 54); say('Send it to the one who can finish it.', tall ? 50 : 42, 400, tall ? 104 : 92); say('snow.vraspar.com', tall ? 50 : 42, 500, 0);
  },
};
