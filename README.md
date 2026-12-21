# Last light

Draw half a heart on a frozen lake with a GT3 RS, before the light goes. Send it to the one who can finish it.

The person who opens it sees the drive cut to the music, then draws the other half with a second car. The cars meet at the tip.
Any other drawing works too. Names and a line of your own are optional.

The drive is stored as poses, five a second, inside the link itself. There is no server and nothing is saved.
On 26 December the snow covers the tracks.

## Run it

No build step. Run `python3 dev/serve.py`, then open http://localhost:8791

## Files

- `js/link.js` the drive format, the link, and when the snow comes back
- `js/drive.js` the driving
- `js/heart.js` the two halves of the heart, and the help that keeps a driver on the line
- `js/lake.js` tyre tracks, snow and ice
- `js/letters.js` the tyre-track lettering, for headings and for names carved in the snow
- `js/sky.js`, `js/world.js`, `js/trees.js` the light, the mountains, the forest
- `js/post.js` the lens: focus, glow, grain
- `js/song.js` the one place to change the song. Give any new file in `audio/` a new name, because browsers keep the old one for a week
- `js/film.js` picks the best slides and cuts them to the beat
- `js/car.js`, `js/props.js`, `js/audio.js` the GT3 RS, the cabin and mistletoe, the sound
- `js/main.js` the story, the cameras and the buttons
- `dev/` the local server, and `dev/film/`, which renders the clips frame by frame (`heart.mjs` is the one that was posted). Not deployed

## Credits

- three.js, MIT. Jost, SIL Open Font License. Both licences are beside the files.
- The music is an original instrumental, generated with Google Lyria 3 through Tenjin.
- The car is modelled in code from public reference photos. Not affiliated with Porsche.
