// The one boundary between the game and the outside world.
//
//   LOCAL MODE   (GAME.api empty)  -> local.js adapters: everything stays on the device
//   PUBLIC MODE  (GAME.api set)    -> http.js adapters:  same contracts, backed by the API in docs/API.md
//
// The app shell (main.js) only ever talks to `services`. The engine (Contest, rendering, input, scoring) talks to
// nothing: it is handed a seed and a modifier and hands back a result. Switching modes changes no gameplay code.
import { GAME } from '../config.js';
import { player } from './player.js';
import { localDaily, localLeaderboard, createFlags, dailyBoard } from './local.js';
import { createAds, demoProvider } from './ads.js';
import { createHttpServices } from './http.js';
import { setSink } from './telemetry.js';
import { createAnalytics } from './analytics.js';
import { createGa4 } from './ga4.js';
import { consent, CONSENT_REGIONS } from './consent.js';
import { detectRegion, devRegion } from './region.js';

/**
 * @typedef {{ id: string, name: string, sessionId: string, setName(v: string): string }} PlayerService
 *
 * @typedef {{ game: string, date: string, number: number, seed: number, rules: number,
 *             mapId: string, format: 'distance', modifierId: null, stages: number, source: 'local'|'server' }} DailyDef   The Daily is Daily Distance (content/distance.js)
 * @typedef {{ official: boolean, attempt: number, token: string|null }} Attempt
 * @typedef {{ official: boolean, accepted: boolean, score: number, rank: number|null, total: number|null, pending?: boolean }} Receipt
 * @typedef {Object} DailyService
 * @property {() => DailyDef} today                 Sync and instant. Never waits on a network.
 * @property {() => Promise<DailyDef>} refresh      Ask the source of truth again (a no-op locally).
 * @property {(date: string) => object|null} myResult   This player's official result for a date, from the device.
 * @property {(date: string, n?: number) => { days: { date: string, score: number|null, format: 'distance'|'contest'|null, distance: number|null, completed: boolean }[], streak: number, playedToday: boolean, best: number, bestBefore: number, playedBefore: number }} history
 *           The last n days of official results up to `date` (oldest first) and the current streak, from the device.
 * @property {(date: string) => boolean} saved      Is the official result for a date really stored, not just in this page's memory?
 * @property {(date: string) => boolean} contested   Could another tab be playing this date's official run too?
 * @property {(def: DailyDef) => Promise<Attempt>} begin     Call when a daily run starts.
 * @property {(def: DailyDef, attempt: Attempt, result: object) => Promise<Receipt>} submit   Call when it ends.
 *
 * @typedef {{ rank: number, name: string, score: number, perfects: number, you: boolean }} Row
 * @typedef {Object} LeaderboardService
 * @property {(board: string, opts?: { limit?: number, around?: number }) =>
 *            Promise<{ board: string, top: Row[], around: Row[], you: Row|null, total: number, simulated: boolean }>} fetch
 *
 * @typedef {{ track(name: string, data?: object): void, recent(): object[], debug: boolean }} AnalyticsService   Events: see EVENTS in analytics.js
 * @typedef {{ on(name: string): boolean, get(name: string, fallback?: any): any, refresh(): Promise<void> }} FlagsService
 * @typedef {{ isAvailable(placement?: string): boolean,
 *             show(placement: string, opts?: { container?: HTMLElement, room?: { w: number, h: number } }): Promise<{ shown: boolean }>,
 *             hide(placement: string): void, gameCompleted(): void, configure(hooks: object): void }} AdsService   See ads.js
 */

function apiBase() {
  if (GAME.api) return GAME.api;
  try {
    const meta = document.querySelector('meta[name="hc-api"]');
    if (meta && meta.content) return meta.content;
    // development only: point a local copy at a test API with ?api=https://...
    if (/^(localhost$|127\.)/.test(location.hostname)) return new URLSearchParams(location.search).get('api') || '';
  } catch { /* no document */ }
  return '';
}

const api = apiBase();
const flags = createFlags();
const local = { daily: localDaily, leaderboard: localLeaderboard };
const http = api ? createHttpServices({ api, player, local, flags, allowed: consent.allowed }) : null;

// Where analytics events go: Google Analytics 4 when the page carries a measurement id (dist/ built with
// GA4_MEASUREMENT_ID, see ga4.js), plus the API's /events in PUBLIC MODE. With neither, nowhere.
// ?analytics prints every event to the console. A sink that fails is skipped; the game never notices.
function ga4Id() {
  try {
    const meta = document.querySelector('meta[name="hc-ga4"]');
    if (meta && meta.content) return meta.content.trim();
    // development only: try a test property on a local copy with ?ga4=G-XXXXXXXXXX
    if (/^(localhost$|127\.)/.test(location.hostname)) return new URLSearchParams(location.search).get('ga4') || '';
  } catch { /* no document */ }
  return '';
}
const gaId = ga4Id();
let ga4 = null;
/** Google's script is created only once analytics may run, so a visitor who hasn't agreed (where that is needed) never contacts Google. */
function startGa4() {
  if (ga4 || !gaId || !consent.allowed()) return;
  try { ga4 = createGa4(gaId, { choice: consent.analytics, deniedRegions: CONSENT_REGIONS, allowed: consent.allowed, debug: /[?&]analytics\b/.test(location.search) }); } catch { /* analytics never breaks the game */ }
}
const send = (name, data) => { for (const to of [http && http.sink, ga4]) { try { if (to) to(name, data); } catch { /* next sink */ } } };
// The saved privacy choice is read again before every event, so an opt-out in another tab stops this one too. An event
// refused here is dropped, not kept: allowing analytics later never sends the past. Until the region is known, events
// wait here in memory; they go out only if it turns out that analytics may run without asking.
let held = [];
setSink((name, data) => {
  if (consent.waiting) { if (held.length < 100) held.push([name, data]); return; }
  if (!consent.allowed()) { syncConsent(); return; }
  send(name, data);
});
// Google's script also sends things on its own (time on page, leaving), so it is switched off as soon as this page can know:
// a choice made here, one made in another tab, an old page coming back from the back/forward cache, or a page being left.
// Events still waiting to be sent are thrown away at the same moment.
function syncConsent() {
  if (ga4) ga4.sync();
  if (consent.waiting || consent.allowed()) return;
  held = []; if (http) http.flush();
}
/** The region is known, or the visitor chose: start or stop, and let go of the events that waited. */
function settle() { syncConsent(); startGa4(); if (consent.allowed()) for (const e of held.splice(0)) send(...e); }
let asked = 0, askedAt = 0;
function askRegion() {
  const n = ++asked; askedAt = Date.now(); consent.setRegion('wait'); syncConsent();
  consent.ready = detectRegion().then((r) => { if (n === asked) { consent.setRegion(r); settle(); } });
}
settle();                                                     // a saved ALLOW doesn't have to wait for the region
if (gaId || http || devRegion()) {
  consent.onChange = settle; askRegion();
  // A page can outlive a trip: ask again when it comes back from the back/forward cache, or into view after an hour.
  try {
    for (const e of ['storage', 'pagehide']) window.addEventListener(e, syncConsent);
    window.addEventListener('pageshow', (e) => { if (e.persisted) askRegion(); else syncConsent(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - askedAt > 3600e3) askRegion(); else syncConsent(); });
  } catch { /* no window */ }
} else consent.setRegion('unknown');                          // nowhere to send events: nothing to ask about

// Advertising. There is no ad provider, so this is a no-op service: nothing is available and nothing renders.
// Later: pass a provider adapter here (see docs/ADS.md). `?ads=demo` draws placeholder boxes to judge the layout.
const adsDemo = (() => { try { return new URLSearchParams(location.search).get('ads') === 'demo'; } catch { return false; } })();
const ads = createAds({ provider: adsDemo ? demoProvider : null, enabled: () => adsDemo || (flags.on('ads') && consent.ads()) });

/** @type {{ mode: 'local'|'public', player: PlayerService, daily: DailyService, leaderboard: LeaderboardService,
 *           analytics: AnalyticsService, flags: FlagsService, ads: AdsService,
 *           consent: { readonly analytics: 'granted'|'denied'|null, readonly lost: boolean, readonly unsaved: boolean, readonly region: string, readonly gpc: boolean, readonly mustAsk: boolean, ready: Promise<void>, allowed(): boolean, setAnalytics(on: boolean): boolean, ads(): boolean, setAds(on: boolean): void } }} */
export const services = {
  mode: http ? 'public' : 'local',
  player,
  daily: http ? http.daily : localDaily,
  leaderboard: http ? http.leaderboard : localLeaderboard,
  analytics: Object.defineProperty(createAnalytics({ sessionId: player.sessionId }), 'provider', { get: () => (ga4 ? 'ga4' : null) }),
  flags,
  ads,
  consent,
};

export { dailyBoard };
