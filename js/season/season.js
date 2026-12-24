// CHRISTMAS EDITION: the one switch, and the words.
//
// Everything seasonal in the game asks `XMAS`. With it off, every scene, character and screen is drawn exactly as before.
//   Turn it off        set ENABLED to false and deploy. It has no end date: it stays up until the owner says so.
//                      Also put the usual title, share image and icons back in site.json (see CLAUDE.md) and run build.py
//   Remove it for good delete js/season/ and css/christmas.css, then follow the compile errors: every use says XMAS
// It is looks, words and sound only. Nothing here may touch the rules, the Daily schedule, storage or analytics.
// On localhost, ?season=off or ?season=on forces it, to compare the two.
const ENABLED = true;

function active() {
  try {
    if (/^(localhost$|127\.|\[::1\])/.test(location.hostname)) { const q = new URLSearchParams(location.search).get('season'); if (q === 'on' || q === 'off') return q === 'on'; }
  } catch { /* no location */ }
  return ENABLED;
}
export const XMAS = active();

export const COPY = {
  tagline: 'One button. No aiming. No silent nights.',
  quickSub: 'Snow on the roof. Heat on the court.',
  pause: 'The ball will wait. The cocoa will not.',
  titles: [[30, 'A CHRISTMAS MIRACLE'], [26, 'ABSOLUTELY SLEIGHED IT'], [22, 'TOP OF THE NICE LIST'], [18, 'NICE LIST, BARELY'], [14, 'STOCKING STUFFER'], [9, 'BRICKS FOR THE CHIMNEY'], [0, 'COAL. JUST COAL.']],
  // extra shot calls, mixed in with the usual ones
  calls: { perfect: ['SLEIGHED IT!', "UNWRAPPED!"], good: ['JOLLY GOOD!', 'NICE LIST!'], ok: ['REGIFTED'], rim: ['BAH, HUMBUG'], air: ['SNOWBALL?'], board: ['COAL'], long: ['HIT THE SLEIGH'] },
};
