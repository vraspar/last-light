# Last light

Draw on a frozen lake with a GT3 RS before the light goes, then send it to someone.

The drive is stored as poses, five a second, inside the link itself. There is no server and nothing is saved.
The person who opens it sees the drive cut to the music, then drives a second car out to meet the first.
On 26 December the snow covers the tracks.

## Run it

No build step. Run `python3 dev/serve.py`, then open http://localhost:8791

## Files

- `js/link.js` the drive format, the link, and when the snow comes back
- `js/drive.js` the driving
- `js/lake.js` tyre tracks, snow and ice
- `js/sky.js`, `js/world.js` the light, the mountains, the forest
- `js/film.js` picks the best slides and cuts them to the beat
- `js/car.js`, `js/props.js`, `js/audio.js` the GT3 RS, the cabin and robin, the sound
- `js/main.js` the story, the cameras and the buttons
- `dev/` the local server, not deployed

## Credits

- three.js, MIT. Jost, SIL Open Font License. Both licences are beside the files.
- The music is an original instrumental, generated with Google Lyria 3 through Tenjin.
- The car is modelled in code from public reference photos. Not affiliated with Porsche.
