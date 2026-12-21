// The song. To change it: put the file in audio/ under a new name, then set these numbers and notes.
// The film cuts, the party in the cabin, the loop and every bell around the song follow them.
export const SONG = {
  file: 'party.mp3',
  bpm: 106,
  downbeat: 0.5145, // seconds from the start of the file to the first beat of the part to play
  beats: 32,        // how long that part is before it loops: the tune comes round every 8 bars; after 10 the file fades out
  // This part is in D sharp minor (F sharp major). Bar 1 stands on A sharp, bar 2 lands on D sharp.
  root: 'A#1',                                                              // bass note under the first beat
  lean: ['A#4', 'F5', 'C#5', 'G#4 F5', '', 'A#4', 'C#5', 'G#5', '', 'F5'],  // bells before the kiss: never the home note, D sharp
  air: ['A#3', 'F4', 'A#4'],                                                // what hangs in the air at the kiss
  glow: ['A#3', 'D#4', 'F4', 'A#4', 'D#5', 'F5', 'A#5', 'D#6', 'F6'],       // rises out of the first beat of the chorus
  horn: ['F#4', 'A#4'],
};
