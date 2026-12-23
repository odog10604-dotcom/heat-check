// Local persistence for THIS GAME's progress. One JSON blob in localStorage. (Who the player is lives in player.js.)
// Everything read back is treated as untrusted (it can be hand-edited, truncated, or written by an older build):
// load() rebuilds a clean object field by field, so a bad value can never crash the game or reach the page.
const KEY = 'heatcheck.v1';
// The privacy choice has a key of its own: 'granted' or 'denied'. The save above is written whole, so a tab a few ms out of
// date would put an old choice back; saving a game never touches this one. SET_KEY says that a choice was stored here once,
// which is how a deleted choice (off, until chosen again) differs from one never made (the rule for the region).
const CHOICE_KEY = 'heatcheck.consent.v1', SET_KEY = 'heatcheck.consent.set';
const KEEP_DAILIES = 60;                      // days of Daily history kept on the device
const ADJ = ['Sweaty', 'Clutch', 'Wobbly', 'Greasy', 'Humble', 'Spicy', 'Sleepy', 'Turbo', 'Crusty', 'Soggy', 'Big', 'Lil'];
const NOUN = ['Pickle', 'Pigeon', 'Noodle', 'Bucket', 'Sandal', 'Waffle', 'Goblin', 'Dad', 'Biscuit', 'Walrus', 'Kneepad', 'Meatball'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const int = (v, lo, hi, d = lo) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, Math.round(+v))) : d);
const str = (v, d, max = 32) => (typeof v === 'string' && v.length <= max ? v : d);

/** Player-chosen display name: plain text, no markup or control characters, 16 chars max. */
export function cleanName(v) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16) : ''; }

export function newId() {
  try { return crypto.randomUUID(); } catch { return 'p-' + Math.random().toString(36).slice(2) + Date.now().toString(36); }
}
export const randomName = () => `${ADJ[(Math.random() * ADJ.length) | 0]}${NOUN[(Math.random() * NOUN.length) | 0]}${10 + ((Math.random() * 89) | 0)}`;

const TIERS = ['perfect', 'good', 'ok', 'miss'];
const MAX_SHOTS = 40;                         // 25 in a contest; a Daily Distance run has one per stage (19 today)
const format = (v) => (v === 'distance' ? 'distance' : 'contest');
/** A stored game result, rebuilt so later readers (share card, home screen, a future upload) can rely on its shape. */
function cleanResult(r) {
  const shots = Array.isArray(r.shots) ? r.shots.slice(0, MAX_SHOTS).map((s) => ({ tier: TIERS.includes(s && s.tier) ? s.tier : 'miss', money: !!(s && s.money), pos: Number.isFinite(+(s && s.pos)) ? Math.max(0, Math.min(1, +s.pos)) : 0 })) : [];
  const fmt = format(r.format);
  return {
    score: int(r.score, 0, fmt === 'distance' ? MAX_SHOTS : 30), makes: int(r.makes, 0, MAX_SHOTS), total: int(r.total, 1, MAX_SHOTS, 25), perfects: int(r.perfects, 0, MAX_SHOTS), moneyMade: int(r.moneyMade, 0, 5),
    maxHeat: int(r.maxHeat, 0, 3), bestStreak: int(r.bestStreak, 0, MAX_SHOTS), shots, format: fmt,
    // Daily Distance only: stages made, how many there were, feet of the last one made, and whether the run beat it
    ...(fmt === 'distance' ? { stage: int(r.stage, 0, MAX_SHOTS), stages: int(r.stages, 1, MAX_SHOTS, 19), distance: int(r.distance, 0, 200), completed: !!r.completed } : {}),
    mode: r.mode === 'daily' ? 'daily' : 'quick', practice: !!r.practice, mapId: str(r.mapId, 'gym'), characterId: str(r.characterId, 'knight'),
    modifierId: typeof r.modifierId === 'string' ? str(r.modifierId, null, 40) : null,
    seed: int(r.seed, 0, 4294967295, 0), rules: int(r.rules, 0, 9999, 0), attempt: int(r.attempt, 1, 999, 1),
    record: cleanRecord(r.record),
  };
}

/** The run record (format: engine/rules.js), rebuilt field by field. Returns null if it isn't one. */
function cleanRecord(c) {
  if (!isObj(c) || !Array.isArray(c.shots)) return null;
  const idOrNull = (v, max = 64) => (typeof v === 'string' && v.length <= max ? v : null);
  const claim = isObj(c.claim) ? c.claim : {}, ch = isObj(c.challenge) ? c.challenge : null;
  return {
    v: int(c.v, 0, 999), game: str(c.game, ''), mode: c.mode === 'daily' ? 'daily' : 'quick', format: format(c.format),
    rules: int(c.rules, 0, 9999), rulesHash: str(c.rulesHash, '', 16), build: idOrNull(c.build, 40),
    seed: int(c.seed, 0, 4294967295), dice: c.dice == null ? null : int(c.dice, 0, 4294967295), modifierId: idOrNull(c.modifierId, 40),
    mapId: str(c.mapId, 'gym'), characterId: str(c.characterId, 'knight'),
    runId: idOrNull(c.runId), challenge: ch ? { id: str(ch.id, '', 64), date: DATE.test(ch.date) ? ch.date : '', number: int(ch.number, 0, 1e6) } : null,
    attempt: int(c.attempt, 1, 999, 1), token: idOrNull(c.token, 512),
    startedAt: c.startedAt == null ? null : int(c.startedAt, 0, 1e14), wallMs: int(c.wallMs, 0, 86400000), gameMs: int(c.gameMs, 0, 86400000), pauses: int(c.pauses, 0, 9999),
    shots: c.shots.slice(0, MAX_SHOTS).map((s) => [int(s && s[0], 0, 1e6), int(s && s[1], 0, 86400000)]),
    claim: { score: int(claim.score, 0, MAX_SHOTS), makes: int(claim.makes, 0, MAX_SHOTS), perfects: int(claim.perfects, 0, MAX_SHOTS), moneyMade: int(claim.moneyMade, 0, 5), maxHeat: int(claim.maxHeat, 0, 3), bestStreak: int(claim.bestStreak, 0, MAX_SHOTS) },
  };
}

const choiceOf = (s) => (isObj(s) && (s.analytics === 'granted' || s.analytics === 'denied') ? s.analytics : null);
function sanitize(raw) {
  const s = isObj(raw) ? raw : {};
  const out = {
    v: 1,
    unlocked: Array.isArray(s.unlocked) ? [...new Set(s.unlocked.filter((x) => typeof x === 'string').map((x) => (x === 'mystery' ? 'darkhorse' : x)))].slice(0, 50) : [],
    best: int(s.best, 0, 30), games: int(s.games, 0, 1e9), muted: !!s.muted,
    bestMakes: int(s.bestMakes, 0, 25),          // most makes in one game, any mode: progress toward a 'makes' unlock
    lastChar: str(s.lastChar, 'knight') === 'mystery' ? 'darkhorse' : str(s.lastChar, 'knight'),   // a retired character id is replaced in main.js (openSetup)
    lastMap: str(s.lastMap, 'random'),
    daily: {}, tries: {}, boards: {},
  };
  const days = isObj(s.daily) ? Object.keys(s.daily).filter((k) => DATE.test(k) && isObj(s.daily[k]) && Number.isFinite(+s.daily[k].score)).sort().slice(-KEEP_DAILIES) : [];
  for (const k of days) out.daily[k] = cleanResult(s.daily[k]);
  // saves from before bestMakes existed: the daily results kept on the device are the only makes we still know about
  for (const k of days) if (out.daily[k].format === 'contest') out.bestMakes = Math.max(out.bestMakes, out.daily[k].makes);   // a distance run's makes aren't "of 25"
  if (isObj(s.tries)) for (const k of Object.keys(s.tries).filter((x) => DATE.test(x)).sort().slice(-KEEP_DAILIES)) out.tries[k] = int(s.tries[k], 0, 999);
  if (isObj(s.boards)) for (const k of days) for (const pre of ['daily:', 'distance:']) { const b = s.boards[pre + k]; if (isObj(b)) out.boards[pre + k] = { name: cleanName(b.name), score: int(b.score, 0, MAX_SHOTS), perfects: int(b.perfects, 0, MAX_SHOTS) }; }
  return out;
}

function read() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } }

const raw = read();
/** Identity an older build kept inside the game save. player.js adopts it once, then owns identity. */
export const legacyIdentity = { id: isObj(raw) ? str(raw.id, '', 64) : '', name: isObj(raw) ? cleanName(raw.name) : '' };
export const save = sanitize(raw);
let known = false;                            // has this page ever seen that a choice was stored? Then a missing one was deleted
let owed = false;                             // an opt-out from an old save that this browser wouldn't let us move

// More than one page can hold this save: other tabs, and an old page the browser brings back whole from its back/forward
// cache, with the memory it had when it was left. So what is stored is folded in before every write and before anything
// that depends on it, and an older copy can never undo a newer result.
const isDist = (r) => r.format === 'distance', runId = (r) => (r.record && r.record.runId) || null;
/** Same date on both sides: does the stored result replace ours? A Daily Distance result beats an old 25-shot one. Otherwise the stored one stands, unless both carry the same run id: without one we can't tell them apart, and never overwrite what we don't know. */
const storedWins = (mine, theirs) => !mine || (isDist(mine) !== isDist(theirs) ? isDist(theirs) : !runId(theirs) || runId(theirs) !== runId(mine));
function merge(other) {
  save.best = Math.max(save.best, other.best); save.games = Math.max(save.games, other.games); save.bestMakes = Math.max(save.bestMakes, other.bestMakes);
  for (const id of other.unlocked) if (!save.unlocked.includes(id)) save.unlocked.push(id);
  for (const k of Object.keys(other.daily)) if (storedWins(save.daily[k], other.daily[k])) { save.daily[k] = other.daily[k]; delete save.boards['distance:' + k]; }   // its board row comes with it
  for (const k of Object.keys(other.boards)) if (!save.boards[k]) save.boards[k] = other.boards[k];
  for (const k of Object.keys(other.tries)) save.tries[k] = Math.max(save.tries[k] || 0, other.tries[k]);
}
/** Bring this page's copy up to date with what is stored. Never throws. */
export function refresh() {
  try { const text = localStorage.getItem(KEY), old = text && JSON.parse(text); if (old) { migrate(choiceOf(old), false); merge(sanitize(old)); } } catch { /* unreadable: keep what we have */ }
}
/** Is a Daily Distance result for this date really on the device (not just in this page's memory)? */
export function hasStoredDaily(date) { const d = sanitize(read()).daily[date]; return !!d && isDist(d); }

let warned = false;
function write() {
  // an old opt-out that couldn't be moved yet stays in the save, or it would be lost. An old ALLOW never does.
  try { readChoice(); localStorage.setItem(KEY, JSON.stringify(owed && !known ? { ...save, analytics: 'denied' } : save)); return true; }
  catch (err) { if (!warned) { warned = true; console.warn('[storage] progress cannot be saved on this browser', err); } return false; }
}
/** Write the save. Returns false if the browser refused (private mode, storage full, storage disabled). */
export function persist() {
  refresh();
  return write();
}
/**
 * The privacy choice, always from storage: this page's memory can only turn analytics off, never on.
 * `lost`: there was a choice, but it is deleted or damaged, or storage can't be read at all. All of those mean off.
 */
function readChoice() {
  try {
    const v = localStorage.getItem(CHOICE_KEY);
    known = known || v !== null || localStorage.getItem(SET_KEY) !== null;
    if (v === 'granted' || v === 'denied') return { choice: v, lost: false };
    return known ? { choice: 'denied', lost: true } : { choice: owed ? 'denied' : null, lost: false };
  } catch { return { choice: 'denied', lost: true }; }
}
/** 'granted', 'denied', or null = never chosen: the rule for the region. */
export const latestChoice = () => readChoice().choice;
export const choiceLost = () => readChoice().lost;
/** Save a choice the visitor made. Returns true only if it can be read back; otherwise storage is put back as it was. */
export function saveChoice(next) {
  let before, marked;
  try { before = localStorage.getItem(CHOICE_KEY); marked = localStorage.getItem(SET_KEY) !== null; } catch { return false; }
  try {
    localStorage.setItem(SET_KEY, '1'); localStorage.setItem(CHOICE_KEY, next);
    if (localStorage.getItem(SET_KEY) !== null && localStorage.getItem(CHOICE_KEY) === next) return true;
  } catch { /* refused: undo below */ }
  try {   // only what we wrote: another tab may have saved a choice of its own meanwhile
    if (localStorage.getItem(CHOICE_KEY) === next && before !== next) { if (before === null) localStorage.removeItem(CHOICE_KEY); else localStorage.setItem(CHOICE_KEY, before); }
    if (!marked && localStorage.getItem(CHOICE_KEY) === null) localStorage.removeItem(SET_KEY);
  } catch { /* a marker without a choice means off */ }
  return false;
}
/**
 * Before it had its own key, the choice was a field of the save. Move it over once, and never after a choice was stored here
 * (even if it has been deleted since). ALLOW only moves while the page loads; an opt-out can move at any time.
 */
function migrate(old, loading) {
  if (!old || (old === 'granted' && !loading)) return;
  readChoice();
  if (!known && !saveChoice(old)) owed = old === 'denied';
}
migrate(choiceOf(raw), true);
try { if (localStorage.getItem(CHOICE_KEY) !== null && localStorage.getItem(SET_KEY) === null) localStorage.setItem(SET_KEY, '1'); } catch { /* tried again at the next load */ }
persist();

// Another tab finished a game: fold its progress in so the two tabs don't overwrite each other.
try {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) refresh();   // not e.newValue: by now that can be older than what is stored
  });
} catch { /* no window (tests) */ }
