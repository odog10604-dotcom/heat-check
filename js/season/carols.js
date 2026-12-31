// CHRISTMAS EDITION: music and sounds. Everything is synthesized with the game's own tone() and noise(): no audio files.
//
// The music is a loop of three traditional carols, all long out of copyright (melodies only, arranged here):
//   Jingle Bells (James Pierpont, 1857), Deck the Halls (Welsh traditional), God Rest Ye Merry, Gentlemen (English traditional)
// It plays on the usual beat and tempo, and builds with Heat the way the usual music does: a music box at Normal,
// a drum and jingles at Heating Up, a band at Hot, everything On Fire.
//
// A step is a sixteenth of the game's bar; 8 steps are one bar of the carol, so its quarter note is 2 steps.
// Tunes are "note length" pairs, `.` is a rest and `|` only marks the bars. Chords change every 4 steps.
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const midi = (s) => 12 * (+s[s.length - 1] + 1) + NOTE[s[0]] + (s[1] === '#' ? 1 : 0);
const CHORDS = { C: [48, 0, 4, 7], F: [41, 0, 4, 7], G: [43, 0, 4, 7], D: [38, 0, 4, 7], E: [40, 0, 4, 7], Am: [45, 0, 3, 7], Dm: [38, 0, 3, 7], Em: [40, 0, 3, 7] };

const jingleA = 'E5 2 E5 2 E5 4 | E5 2 E5 2 E5 4 | E5 2 G5 2 C5 3 D5 1 | E5 8 | F5 2 F5 2 F5 3 F5 1 | F5 2 E5 2 E5 2 E5 1 E5 1 |';
const deckA = 'G5 3 F5 1 E5 2 D5 2 | C5 2 D5 2 E5 2 C5 2 | D5 1 E5 1 F5 1 D5 1 E5 3 D5 1 | C5 2 B4 2 C5 4 |';
const restA = 'A4 2 E5 2 E5 2 D5 2 | C5 2 B4 2 A4 2 G4 2 | A4 2 B4 2 C5 2 D5 2 |';
export const CAROLS = [
  { name: 'Jingle Bells',
    tune: `${jingleA} E5 2 D5 2 D5 2 E5 2 | D5 4 G5 4 | ${jingleA} G5 2 G5 2 F5 2 D5 2 | C5 8`,
    chords: 'C C C C C C C C F F C C D D G G C C C C C C C C F F C C G G C C' },
  { name: 'Deck the Halls',
    tune: `${deckA} ${deckA} D5 3 E5 1 F5 2 D5 2 | E5 3 F5 1 G5 2 D5 2 | E5 1 F#5 1 G5 2 A5 1 B5 1 C6 2 | B5 2 A5 2 G5 4 | G5 3 F5 1 E5 2 D5 2 | C5 2 D5 2 E5 2 C5 2 | A5 1 A5 1 A5 1 A5 1 G5 3 F5 1 | E5 2 D5 2 C5 4`,
    chords: 'C C C C G C G C C C C C G C G C G G C G C D D G C C C C F C G C' },
  { name: 'God Rest Ye Merry, Gentlemen',
    tune: `. 6 A4 2 | ${restA} E5 6 A4 2 | ${restA} E5 6 E5 2 | F5 2 D5 2 E5 2 F5 2 | G5 2 A5 2 E5 2 D5 2 | C5 2 A4 2 B4 2 C5 2 | D5 4 C5 2 D5 2 | E5 4 F5 2 E5 2 | E5 2 D5 2 C5 2 B4 2 | A4 4 C5 1 B4 1 A4 2 | D5 4 C5 2 D5 2 | E5 2 F5 2 G5 2 A5 2 | E5 2 D5 2 C5 2 B4 2 | A4 8`,
    chords: 'Am Am Am Am F E Am Dm E E Am Am F E Am Dm E E Dm Dm C G Am Am G G C C Am E Am Am G G C C Am E Am Am' },
];

// tunes end to end, one entry per step (also used by auld.js)
export function sequence(tunes) {
  const LEAD = [], CHORD = [];
  for (const c of tunes) {
    const p = c.tune.replace(/\|/g, ' ').trim().split(/\s+/);
    for (let i = 0; i < p.length; i += 2) { const len = +p[i + 1]; LEAD.push(p[i] === '.' ? null : { m: midi(p[i]), len }); for (let k = 1; k < len; k++) LEAD.push(null); }
    for (const n of c.chords.split(' ')) for (let k = 0; k < 4; k++) CHORD.push(CHORDS[n]);
  }
  return { lead: LEAD, chord: CHORD };
}
const { lead: LEAD, chord: CHORD } = sequence(CAROLS);
export const CAROL_STEPS = LEAD.length;

export const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** One step of the music at Heat level `h` (0-3). `tone`, `noise`, `bus` and `at` come from the sequencer in audio.js. */
export function carolStep(step, at, h, { tone, noise, bus }) {
  const s = step % 16, n = LEAD[step], [root, ...tri] = CHORD[step], T = (o) => tone({ bus, at, ...o }), N = (o) => noise({ bus, at, ...o });
  if (n) {   // the tune: a music box, joined by brighter voices as it heats up
    const f = hz(n.m), d = 0.16 + n.len * 0.11;
    T({ f, type: 'triangle', d: d + 0.25, v: 0.2 }); T({ f: f * 2, d: d + 0.1, v: 0.07 }); T({ f: f * 4, d: 0.09, v: 0.035 });
    if (h >= 2) T({ f, type: 'square', d, v: 0.035 });
    if (h === 3) { T({ f, type: 'sawtooth', d, v: 0.045 }); T({ f: f * 1.006, type: 'sawtooth', d, v: 0.04 }); }
  }
  if (h >= 2 ? s % 4 === 0 : s === 0 || s === 8) { T({ f: 150, f2: 42, d: 0.16, v: h ? 0.7 : 0.5 }); if (h === 3) T({ f: 55, d: 0.3, v: 0.35 }); }
  if (h >= 1 && (s === 4 || s === 12)) { N({ f: 1800, d: 0.12, v: 0.26, q: 0.7 }); T({ f: 200, f2: 120, d: 0.08, v: 0.18 }); }
  if (h === 3 && (s === 4 || s === 12)) N({ f: 750, q: 2.5, d: 0.16, v: 0.14, a: 0.01 });   // crowd "HEY!"
  if (s % 2 === 0 || h === 3) N({ f: 7200, q: 2.5, d: 0.06, v: (s % 4 === 0 ? 0.24 : 0.13) + h * 0.02 });   // sleigh bells keep the hats' time
  // bass: root and fifth, the oom of the oom-pah; the pah is the chord on the off-beats
  if (step % 4 === 0) T({ f: hz(root - (root > 45 ? 12 : 0) + (s % 8 === 4 && CHORD[step] === CHORD[step - 4] ? 7 : 0)), type: 'sawtooth', d: 0.22, v: 0.24 });
  else if (h === 3 && step % 2 === 0) T({ f: hz(root), type: 'sawtooth', d: 0.1, v: 0.14 });
  if (step % 4 === 2) for (const k of tri) T({ f: hz(root + k + (root < 43 ? 24 : 12)), type: 'triangle', d: 0.16, v: 0.05 + h * 0.01 });
  if (h >= 2 && (h === 3 || s % 2 === 0)) T({ f: hz(root + tri[(step >> (h === 3 ? 0 : 1)) % 3] + (root < 43 ? 48 : 36)), type: 'square', d: 0.08, v: 0.028 });
  if (h >= 2 && step % 32 === 0) N({ f: 5000, type: 'highpass', d: 0.7, v: 0.12 });   // crash
}

/**
 * Christmas layers on the usual sounds. Each addition plays after the original, at the moment the game already chose,
 * so nothing is heard earlier than before and no sound can give a shot away. `rest(seconds)` holds the music back so a
 * finishing tune isn't played over a carol.
 */
export function dressSounds(sfx, { tone, noise, rest }) {
  const bells = (t = 0, n = 2, v = 0.1) => { for (let i = 0; i < n; i++) { const at = t + i * 0.11; noise({ f: 7000, q: 3, t: at, d: 0.08, v }); tone({ f: 4186, t: at, d: 0.07, v: v * 0.14 }); tone({ f: 5274, t: at, d: 0.06, v: v * 0.1 }); } };
  const chime = (f, t = 0, v = 0.08, d = 0.9) => { tone({ f, t, d, v }); tone({ f: f * 2.76, t, d: d * 0.4, v: v * 0.3 }); tone({ f: f * 5.4, t, d: d * 0.2, v: v * 0.12 }); };
  const brass = (f, t, d) => { tone({ f, type: 'sawtooth', t, d, v: 0.07, a: 0.015 }); tone({ f: f / 2, type: 'sawtooth', t, d, v: 0.04, a: 0.015 }); chime(f * 2, t, 0.05, d + 0.3); };
  const also = (name, extra) => { const was = sfx[name]; sfx[name] = (...a) => { was(...a); extra(...a); }; };
  also('click', () => chime(2093, 0.02, 0.05, 0.35));
  also('rack', () => bells(0.05, 3, 0.09));                                                      // the new rack arrives by sleigh
  also('swish', (tier, heat = 0) => bells(0.08, tier === 'perfect' ? 3 : 2, 0.07 + heat * 0.02));
  also('money', () => { chime(1568, 0.1, 0.07); chime(2093, 0.22, 0.07); });
  also('onFire', () => bells(0.2, 8, 0.16));
  also('unlock', () => bells(0.1, 6, 0.12));
  also('arenaEnter', () => { chime(262, 0.25, 0.14, 2.2); chime(392, 0.7, 0.08, 1.8); });          // a church bell over the brass
  // the end of a game: the last line of Jingle Bells, or its sorry minor-key cousin
  const play = (tune, voice) => tune.forEach(([f, t, d]) => voice(f, t, d));
  sfx.fanfare = (good) => {
    rest(good ? 2.6 : 2.2);
    if (good) { play([[784, 0, 0.2], [784, 0.2, 0.2], [698, 0.4, 0.2], [587, 0.6, 0.2], [523, 0.8, 1]], brass); bells(0, 9, 0.12); sfx.cheer(0.9); }
    else play([[311, 0, 0.2], [311, 0.24, 0.2], [311, 0.48, 0.4], [294, 0.96, 0.3], [262, 1.26, 0.8]], (f, t, d) => { tone({ f, f2: f * 0.96, type: 'sawtooth', t, d, v: 0.1 }); });
  };
  // beating the Daily: Joy to the World (Lowell Mason, 1839), whose first line is one glorious falling scale
  sfx.arenaJackpot = () => {
    rest(4.4);
    play([[1047, 0, 0.45], [988, 0.45, 0.32], [880, 0.77, 0.14], [784, 0.91, 0.62], [698, 1.55, 0.25], [659, 1.8, 0.42], [587, 2.24, 0.42], [523, 2.68, 1.2]], brass);
    [262, 330, 392].forEach((f) => tone({ f, type: 'triangle', t: 2.68, d: 1.4, v: 0.07, a: 0.05 }));
    bells(0, 24, 0.1); sfx.cheer(1);
  };
}
