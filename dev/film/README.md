# Film renderer for Last light

Renders the game frame by frame, on its own clock, and makes the sound separately from the same events. Nothing is captured from the screen, so a slow laptop only makes it slower, never worse.

    cd last-light && python3 dev/serve.py 8791                      # any local address of the game; it must be localhost or 127.0.0.1
    node render.mjs http://localhost:8791/ examples/story.mjs film.mp4
    node render.mjs http://localhost:8791/ examples/story.mjs tall.mp4 --size 1080x1920
    node render.mjs http://localhost:8791/ examples/story.mjs look.png --from 21.7       # one finished frame, to judge a shot
    node render.mjs ... draft.mp4 --size 640x360 --sub 2 --sub-max 4 --preset veryfast  # a draft with exactly the same motion and cuts
    node upload.mjs film.mp4                                        # a smaller copy for posting: presets x, tall, small

It writes `film.mp4` (full mix), `film-nomusic.mp4` (car, ice, wind and bells, for posts where the song is added in the app), both mixes as `.wav`, `film.json` (cuts, states, speed, a hash of every frame) and `film.calls.json` (every sound the game asked for, with its time).

## Options

| option | default | |
|---|---|---|
| `--size WxH` | 1920x1080 | the width must be a multiple of 8. Also `--width`, `--height` |
| `--fps` | 24 | whole numbers |
| `--from`, `--to` | whole show | seconds. Everything before `--from` is simulated, not drawn |
| `--sub`, `--sub-max` | 8, 32 | sub-frames in each frame. More are used when the picture moves fast, so that nothing jumps more than 3 pixels between two of them. For a fixed number make them equal |
| `--shutter` | 180 | degrees |
| `--steps` | 64 | simulation steps in each frame. Keep it the same for drafts and finals: it is part of the motion |
| `--crf`, `--preset` | 14, slow | x264 |
| `--grain` | 1 | 0 is none |
| `--msaa` | the game's | samples of the scene |
| `--segment` | 4 | seconds in each piece |
| `--budget` | none | seconds this run may take. It stops cleanly after a whole segment with exit code 75; the same command goes on |
| `--sound-only`, `--no-sound`, `--fresh`, `--keep` | | `--fresh` throws old segments away, `--keep` leaves them |
| `--date` | 2026-12-24T17:00:00 | the day in the game. After 26 December old links are snowed over |

If a run is stopped or crashes, give the same command again. It keeps the whole segments and simulates up to the first missing one. Old segments are dropped by themselves when the game, the show or an option has changed.

## A show

A show is a module that runs **inside the page**. Time is in seconds from the first frame.

    export default {
      duration: 12,                                   // the only thing that must be there
      seed: 7,                                        // optional, for another spray of snow
      audioFade: { in: 0.2, out: 1.5 },
      async setup(ll, kit) { ll.drive(); },           // once, at 0
      cues: {                                         // once each, at the exact time
        2: ll => { ll.G.a = ll.D.rec.slice(); ll.playFilm(true); },
        7.5: ll => ll.audio.horn(),
      },
      step(t, ll, kit) { ll.keys.add('u'); },         // before every simulation step, 64 in each frame
      camera(t, camera, ll, kit) {                    // after the game's camera, before the picture. Return nothing to keep the game's
        if (t < 7) return;
        return { pos: [6, 2.2, 8], at: [0, 0.6, -2], fov: 40, roll: 3, focus: 9, aperture: 0.4 };
      },
      overlay(x, t, kit) {                            // a 2D canvas in output pixels, on top of the blur, under the grain. Return false for nothing
        const a = kit.fade(t, 0.5, 3, 0.4, 0.6); if (!a) return false;
        x.globalAlpha = a; x.fillStyle = '#fff2d8'; x.font = `500 ${120 * kit.u}px Jost`; x.fillText('Last light', 0.06 * kit.w, 0.86 * kit.h);
      },
    };

- `camera`: every field is optional. `fov` is vertical, in degrees; `roll` in degrees; `focus` in metres (default: the distance to `at`); `aperture` 0 to about 1 is the blur of the far distance (default: the game's). You can also change `camera` directly.
- `kit`: `w`, `h`, `u` (short side / 1080, multiply sizes by it), `tall`, `fps`, `THREE`, `sm(x)` (smooth 0 to 1), `fade(t, from, to, in, out)`, `cut()` (tells the tool this step is a new shot; normally it sees that by itself), `await kit.image('logo.svg')` (a file next to the show; load it in `setup`).
- Cuts always fall on a whole frame. A cut while the shutter is open starts that frame again, so two shots never mix.
- `Math.random`, `performance.now`, `Date` and timers all follow the film, also inside the show.
- `examples/story.mjs` plays the game's whole story. `examples/pair.mjs` places both cars by hand; that one needs the patch below.

## What it needs from the game

`globalThis.ll` with `renderer, scene, camera, post, mirror, tick, audio, cam, cars, bodies` (the game has these on localhost), and `post.focus()` as the last thing the game's camera does. A game without `post.focus` must call `ll.lens?.()` there instead. `post.comp` must be an EffectComposer; passes before `post.bloom` run for every sub-frame, bloom and grade run once on the finished exposure. The sound comes from `createAudio()` in `js/audio.js`; new methods are picked up by themselves.

Only for shows that place the cars themselves, two small changes in `js/main.js`:

1. in `tick`, on its own line before `if (S === 'sign' || S === 'finale') { if (S === 'sign')`:
   `else if (S === 'show') ll.show?.(dt, live);`
2. at the start of `globalThis.ll = {`:
   `stamps, spray, live, go,`

## Files

`render.mjs` (options, browser, ffmpeg, segments), `shim.js` (runs before the game: clock, dice, timers, sound recorder), `runtime.js` (runs in the page: exposure, blur, titles, grain, YUV, sound replay), `upload.mjs`. It uses Google Chrome, ffmpeg and puppeteer-core (looked for next to it and in `../shot/node_modules`, or set `PUPPETEER`).
