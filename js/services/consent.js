// Privacy choices (owner's decision, Dec 2026). What applies depends on where the visitor is (region.js):
// - US: analytics runs by default. No question is ever asked; Privacy settings on Home turns it off.
// - Any other known country: nothing runs before the visitor accepts. Asked once, on Home.
// - Unknown: nothing runs, nobody is asked.
// A choice the visitor made counts everywhere. A browser sending Global Privacy Control means off, whatever else is saved.
// The choice has its own storage key (storage.js).
import { latestChoice, choiceLost, saveChoice } from './storage.js';

/** Where Google is also told to keep cookies off unless the visitor allowed them (a second safety net, see ga4.js): EEA (and EU territories with their own code), UK, Switzerland. */
export const CONSENT_REGIONS = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
  'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'AX', 'GF', 'GP', 'MQ', 'MF', 'RE', 'YT', 'GB', 'CH'];

let region = 'wait';   // until the host has answered: 'wait' | 'on' | 'ask' | 'unknown'
const gpc = () => { try { return navigator.globalPrivacyControl === true; } catch { return false; } };
let adsOk = false, off = latestChoice() === 'denied' || gpc();
let offHere = false;   // TURN OFF was clicked but couldn't be saved: off until this page is loaded again, whatever storage says
export const consent = {
  /** 'granted' | 'denied' if this visitor chose, else null (the rule for the region applies). A choice that was lost is 'denied'. */
  get analytics() { return offHere ? 'denied' : latestChoice(); },
  /** The rule where this visitor is. index.js sets it; 'wait' while the host is being asked. */
  get region() { return region; },
  setRegion(r) { region = r; },
  /** Settled once the region is known (index.js). */
  ready: Promise.resolve(),
  /** Does the browser send Global Privacy Control? Asked every time: it can be switched on while the page is open. */
  get gpc() { return gpc(); },
  /** Should the visitor be asked now? Never in the US, never when the region is unknown, never once anything is decided. */
  get mustAsk() { return region === 'ask' && !gpc() && consent.analytics === null; },
  /** Too early to say: events wait (index.js) until the region is known. */
  get waiting() { return region === 'wait' && !gpc() && consent.analytics === null; },
  /** Is it off only because the choice was deleted or can't be read? */
  get lost() { return choiceLost(); },
  /** Is it off only for this visit, because the browser wouldn't save the opt-out? */
  get unsaved() { return offHere; },
  /**
   * Save a choice. Returns false if the browser didn't keep it. An ALLOW that wasn't kept
   * changes nothing. A TURN OFF counts at once either way: if it wasn't kept, analytics is off for the rest of this visit.
   */
  setAnalytics(on) {
    const ok = saveChoice(on ? 'granted' : 'denied') || (!on && latestChoice() === 'denied' && !choiceLost());   // or it was saved as off already
    if (ok) offHere = false; else if (!on) offHere = true;
    if ((ok || !on) && consent.onChange) consent.onChange();
    if (!on) clearGaCookies();
    return ok;
  },
  /** May an analytics event go out right now? Asks storage every time: another tab may have opted out since this page loaded. */
  allowed() {
    const choice = consent.analytics, stop = gpc() || choice === 'denied' || (choice === null && region === 'ask');
    if (stop && !off) clearGaCookies();
    off = stop;
    return !stop && (choice === 'granted' || region === 'on');
  },
  /** Called after a choice is made on this page (services/index.js starts Google's script, or switches it off). */
  onChange: null,
  /** Gate for ads (`enabled` in createAds). Stays false until a certified CMP (Google Privacy & messaging) reports consent. */
  ads: () => adsOk,
  setAds(on) { adsOk = !!on; },
};

/** Remove GA4's first-party cookies. They are set on the registrable domain, so every parent domain is tried. */
function clearGaCookies() {
  try {
    const parts = location.hostname.split('.');
    for (const c of document.cookie.split(';')) {
      const name = c.split('=')[0].trim();
      if (!/^_ga(_|$)/.test(name)) continue;
      const kill = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
      document.cookie = kill;
      for (let i = 0; i < parts.length - 1; i++) document.cookie = `${kill}; domain=.${parts.slice(i).join('.')}`;
    }
  } catch { /* cookies unavailable */ }
}

// gtag.js writes its session cookie once more while the page unloads, after an opt-out has cleared it. So an opted-out
// visitor's cookies are also cleared at load, when Google's script is no longer there to put them back.
if (off) clearGaCookies();
