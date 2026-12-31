// NEW YEAR'S 2027: music and sounds, synthesized with the game's own tone() and noise() like everything else.
//
// The loop is two tunes, both long out of copyright (melodies only, arranged here):
//   Auld Lang Syne (Scots traditional, printed 1799), Ode to Joy (Beethoven, 1824; a New Year tradition of its own)
// Same beat, tempo and Heat tiers as the usual music: a music box at Normal, a full party band On Fire.
import { midi, hz, sequence } from './carols.js';

const verse = 'C5 3 C5 1 C5 2 E5 2 | D5 3 C5 1 D5 2 E5 2 | C5 3 C5 1 E5 2 G5 2 | A5 6 A5 2 | G5 3 E5 1 E5 2 C5 2 | D5 3 C5 1 D5 2 E5 2 | C5 3 A4 1 A4 2 G4 2 |';
const chorus = 'G5 3 E5 1 E5 2 C5 2 | D5 3 C5 1 D5 2 A5 2 | G5 3 E5 1 E5 2 G5 2 | A5 6 A5 2 | G5 3 E5 1 E5 2 C5 2 | D5 3 C5 1 D5 2 E5 2 | C5 3 A4 1 A4 2 G4 2 |';
const joy = 'E5 2 E5 2 F5 2 G5 2 | G5 2 F5 2 E5 2 D5 2 | C5 2 C5 2 D5 2 E5 2 |';
const TUNES = [
  { name: 'Auld Lang Syne', tune: `. 6 G4 2 | ${verse} C5 6 A5 2 | ${chorus} C5 8`,
    chords: 'C C C C G G C C F F C C G G F G C F C C G G C C F F C C G G F G C C' },
  { name: 'Ode to Joy', tune: `${joy} E5 3 D5 1 D5 4 | ${joy} D5 3 C5 1 C5 4 | D5 2 D5 2 E5 2 C5 2 | D5 2 E5 1 F5 1 E5 2 C5 2 | D5 2 E5 1 F5 1 E5 2 D5 2 | C5 2 D5 2 G4 4 | ${joy} D5 3 C5 1 C5 4`,
    chords: 'C C G G C C C G C C G G C C G C G C G C G E Am G C C G G C C G C' },
];
const { lead: LEAD, chord: CHORD } = sequence(TUNES);
export const PARTY_STEPS = LEAD.length;

/** One step of the music at Heat level `h` (0-3). `tone`, `noise`, `bus` and `at` come from the sequencer in audio.js. */
export function partyStep(step, at, h, { tone, noise, bus }) {
  const s = step % 16, n = LEAD[step], [root, ...tri] = CHORD[step], T = (o) => tone({ bus, at, ...o }), N = (o) => noise({ bus, at, ...o }), low = root - (root > 45 ? 12 : 0);
  if (n) {   // the tune: a music box, joined by the brass as it heats up
    const f = hz(n.m), d = 0.16 + n.len * 0.11;
    T({ f, type: 'triangle', d: d + 0.25, v: 0.2 }); T({ f: f * 2, d: d + 0.1, v: 0.07 });
    if (h >= 2) T({ f, type: 'square', d, v: 0.035 });
    if (h === 3) { T({ f, type: 'sawtooth', d, v: 0.045 }); T({ f: f * 1.006, type: 'sawtooth', d, v: 0.04 }); }
  }
  if (h >= 2 ? s % 4 === 0 : s === 0 || s === 8) { T({ f: 150, f2: 42, d: 0.16, v: h ? 0.7 : 0.5 }); if (h === 3) T({ f: 55, d: 0.3, v: 0.35 }); }
  if (h >= 1 && (s === 4 || s === 12)) { N({ f: 1800, d: 0.12, v: 0.26, q: 0.7 }); T({ f: 200, f2: 120, d: 0.08, v: 0.18 }); }
  if (h === 3 && (s === 4 || s === 12)) N({ f: 750, q: 2.5, d: 0.16, v: 0.14, a: 0.01 });          // crowd "HEY!"
  if (h ? s % 4 === 2 : s % 8 === 4) N({ f: 8000, type: 'highpass', d: 0.07, v: 0.09 + h * 0.02 });   // open hat on the off-beat
  if (step % 4 === 0 || (h >= 2 && step % 2 === 0)) T({ f: hz(low + (h >= 2 && step % 4 === 2 ? 12 : 0)), type: 'sawtooth', d: h >= 2 ? 0.13 : 0.22, v: 0.23 });   // octave bass once it's a party
  if (step % 4 === 2) for (const k of tri) T({ f: hz(root + k + (root < 43 ? 24 : 12)), type: 'triangle', d: 0.16, v: 0.05 + h * 0.01 });
  if (h >= 1 && (h === 3 || s % 2 === 0)) T({ f: hz(root + tri[(step >> (h === 3 ? 0 : 1)) % 3] + (root < 43 ? 48 : 36)), type: 'square', d: 0.08, v: 0.02 + h * 0.003 });
  if (h >= 2 && step % 32 === 0) N({ f: 5000, type: 'highpass', d: 0.7, v: 0.12 });   // crash
}

/**
 * Party layers on the usual sounds, by the same rule as the Christmas ones: each plays after the original, at the moment the
 * game already chose, so no sound can give a shot away. `rest(seconds)` holds the music while a finishing tune plays.
 */
export function dressPartySounds(sfx, { tone, noise, rest }) {
  const clink = (t = 0, v = 0.06) => { tone({ f: 2637, t, d: 0.45, v }); tone({ f: 3980, t: t + 0.004, d: 0.3, v: v * 0.5 }); };
  const cork = (t = 0, v = 0.2) => { tone({ f: 260, f2: 820, t, d: 0.05, v }); noise({ f: 900, t, d: 0.06, v: v * 0.8, q: 1.5 }); noise({ f: 6000, type: 'highpass', t: t + 0.06, d: 0.45, v: v * 0.2 }); };
  const burst = (t = 0, v = 0.12) => { tone({ f: 120, f2: 45, t, d: 0.28, v }); noise({ f: 700, f2: 200, type: 'lowpass', t, d: 0.35, v }); for (let i = 0; i < 7; i++) noise({ f: 4200 + i * 350, q: 3, t: t + 0.18 + i * 0.055, d: 0.03, v: v * 0.45 }); };
  const blower = (t = 0, d = 0.22, v = 0.035, up = true) => { for (const k of [1, 1.03]) tone({ f: (up ? 370 : 392) * k, f2: (up ? 440 : 165) * k, type: 'sawtooth', t, d, v, a: 0.02 }); };
  const brass = (f, t, d) => { tone({ f, type: 'sawtooth', t, d, v: 0.07, a: 0.015 }); tone({ f: f / 2, type: 'sawtooth', t, d, v: 0.04, a: 0.015 }); tone({ f: f * 2, t, d: d + 0.3, v: 0.04 }); };
  const also = (name, extra) => { const was = sfx[name]; sfx[name] = (...a) => { was(...a); extra(...a); }; };
  also('click', () => clink(0.02, 0.035));
  also('rack', () => blower(0.08));
  also('swish', (tier, heat = 0) => { clink(0.08, 0.05); if (tier === 'perfect') burst(0.12, 0.09 + heat * 0.02); });
  also('money', () => { cork(0.1); clink(0.26); });
  also('onFire', () => { [0.25, 0.55, 0.8].forEach((t) => burst(t, 0.15)); blower(0.3, 0.5, 0.04); });
  also('unlock', () => { cork(0.15); blower(0.3, 0.5); });
  also('arenaEnter', () => { [0.25, 0.85].forEach((t) => { tone({ f: 262, t, d: 2, v: 0.12 }); tone({ f: 262 * 2.76, t, d: 0.8, v: 0.035 }); }); });   // a clock striking, somewhere above the brass
  // the end of a game: "...for auld lang syne", or a party blower running out of party
  const line = (notes, gap, voice) => { let t = 0; for (const [n, len] of notes) { voice(hz(midi(n)), t, len * gap * 0.95); t += len * gap; } return t; };
  sfx.fanfare = (good) => {
    rest(good ? 2.8 : 2.2);
    if (good) { line([['D5', 3], ['C5', 1], ['D5', 2], ['E5', 2], ['C5', 3], ['A4', 1], ['A4', 2], ['G4', 2], ['C5', 8]], 0.105, brass); burst(1.7, 0.14); sfx.cheer(0.9); }
    else { line([['E4', 3], ['D4', 1], ['C4', 4]], 0.14, (f, t, d) => tone({ f, f2: f * 0.97, type: 'sawtooth', t, d, v: 0.09 })); blower(1.15, 0.9, 0.05, false); }
  };
  // beating the Daily: the whole chorus line, and the fireworks budget
  sfx.arenaJackpot = () => {
    rest(4.6);
    line([['G5', 3], ['E5', 1], ['E5', 2], ['C5', 2], ['D5', 3], ['C5', 1], ['D5', 2], ['E5', 2], ['C5', 3], ['A4', 1], ['A4', 2], ['G4', 2], ['C5', 8]], 0.13, brass);
    [262, 330, 392].forEach((f) => tone({ f, type: 'triangle', t: 3.1, d: 1.3, v: 0.07, a: 0.05 })); [0.1, 1.1, 2.1, 3.1, 3.4, 3.7].forEach((t) => burst(t, 0.13)); cork(0); sfx.cheer(1);
  };
}
