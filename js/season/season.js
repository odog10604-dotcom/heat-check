// SEASONAL EDITIONS: the one switch, and the words.
//
// SEASON picks what the game is dressed as. Everything seasonal asks `NYE` or `XMAS` (or `SEASONAL` for either).
//   'newyear'    New Year's 2027: newyear.js, balldrop.js, auld.js, css/newyear.css
//   'christmas'  Christmas Edition: festive.js, winter.js, carols.js, css/christmas.css
//   'off'        no season: every scene, character and screen is drawn exactly as it is without any of this
// To end a season set 'off' and deploy. No season has an end date: it stays up until the owner says so.
// Also put the title, share image and icons back in site.json (see "Seasonal editions" in CLAUDE.md) and run build.py.
// It is looks, words and sound only. Nothing here may touch the rules, the Daily schedule, storage or analytics.
// On localhost, ?season=newyear, ?season=christmas or ?season=off forces one, to compare them (?season=on = this one).
const SEASON = 'newyear';

function active() {
  try {
    if (/^(localhost$|127\.|\[::1\])/.test(location.hostname)) { const q = new URLSearchParams(location.search).get('season'); if (q === 'newyear' || q === 'christmas' || q === 'off') return q; }
  } catch { /* no location */ }
  return SEASON;
}
const NOW = active();
export const XMAS = NOW === 'christmas', NYE = NOW === 'newyear', SEASONAL = XMAS || NYE;

const CHRISTMAS = {
  cls: 'xmas', css: 'christmas.css', edition: 'Christmas Edition',   // the page: a class on <html>, its stylesheet, the ribbon under the logo
  tagline: 'One button. No aiming. No silent nights.',
  quickSub: 'Snow on the roof. Heat on the court.',
  pause: 'The ball will wait. The cocoa will not.',
  titles: [[30, 'A CHRISTMAS MIRACLE'], [26, 'ABSOLUTELY SLEIGHED IT'], [22, 'TOP OF THE NICE LIST'], [18, 'NICE LIST, BARELY'], [14, 'STOCKING STUFFER'], [9, 'BRICKS FOR THE CHIMNEY'], [0, 'COAL. JUST COAL.']],
  // extra shot calls, mixed in with the usual ones
  calls: { perfect: ['SLEIGHED IT!', "UNWRAPPED!"], good: ['JOLLY GOOD!', 'NICE LIST!'], ok: ['REGIFTED'], rim: ['BAH, HUMBUG'], air: ['SNOWBALL?'], board: ['COAL'], long: ['HIT THE SLEIGH'] },
};
const NEW_YEAR = {
  cls: 'nye', css: 'newyear.css', edition: "New Year's 2027",
  tagline: 'One button. No aiming. One ball drop.',
  quickSub: 'New year. Same jump shot.',
  pause: 'The ball will wait. Midnight will not.',
  titles: [[30, 'NEW YEAR, NO NOTES'], [26, 'RESOLUTION: NEVER MISS'], [22, 'ALREADY WINNING 2027'], [18, 'KEPT IT UNTIL FEBRUARY'], [14, 'GYM MEMBERSHIP, UNUSED'], [9, 'YOU DROPPED THE BALL'], [0, "LET'S BLAME 2026"]],
  calls: { perfect: ['MIDNIGHT!', 'FIREWORKS!'], good: ['CHEERS!', 'HELLO, 2027!'], ok: ['RESOLUTION BENT'], rim: ['SO LAST YEAR'], air: ['DROPPED THE BALL'], board: ["THAT WAS 2026'S"], long: ['SEE YOU IN 2028'] },
};
export const COPY = NYE ? NEW_YEAR : CHRISTMAS;
