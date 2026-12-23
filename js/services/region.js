// Which analytics rule applies where this visitor is. The host decides from the connection's country (Vercel, see
// region_rewrites() in build.py) and answers /region.json with a rule, never the country itself:
//   'on'       analytics may run unless the visitor turns it off (the countries in site.json "analyticsOnByDefault": the US)
//   'ask'      nothing before the visitor says yes (every other known country)
//   'unknown'  no answer, a broken one or a late one: nothing runs, and nobody is asked
// Never guess from language or time zone. The answer is not stored: it is asked again at every load.
export function detectRegion({ fetchFn = (...a) => fetch(...a), ms = 4000 } = {}) {
  const late = new Promise((ok) => setTimeout(ok, ms, 'unknown'));
  const ask = async () => {
    const r = await fetchFn(regionUrl(), { cache: 'no-store', credentials: 'omit' });
    const rule = r.ok ? (await r.json()).analytics : null;
    return rule === 'on' || rule === 'ask' ? rule : 'unknown';
  };
  return Promise.race([ask().catch(() => 'unknown'), late]);
}

/** Development only: ?region=on|ask|unknown plays a visitor from there (tests/region/*.json). Null anywhere else. */
export function devRegion() {
  try { return /^(localhost$|127\.)/.test(location.hostname) && (new URLSearchParams(location.search).get('region') || '').replace(/[^a-z]/g, '') || null; } catch { return null; }
}
const regionUrl = () => { const d = devRegion(); return d ? `/tests/region/${d}.json` : '/region.json'; };
