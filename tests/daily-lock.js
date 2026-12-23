// The official Daily is saved the moment the shot that ends it is released, and can't be replayed (QA-daily-retry).
// Drives the real game in an iframe, through its real buttons. No dependencies. It wipes the game's save, so it only
// runs on its own port (its own localStorage), never on the usual one:
//
//     python3 serve.py 5199      then open http://localhost:5199/tests/daily-lock.html
//
// ?part=1/4 runs every 4th test, so parts can run side by side (in separate browser profiles: they share the save).
// "Another tab" here is a second frame: its own page and memory, and real `storage` events, but the same process.
// Real tabs are in two_tabs.py. Neither can do a tab crash, a browser kill or (on serve.py) a real back/forward-cache
// restore. See CLAUDE.md, "Officiality".
import { verifyRun } from '/js/engine/rules.js';

const KEY = 'heatcheck.v1', CHOICE = 'heatcheck.consent.v1', SET = 'heatcheck.consent.set', frame = document.getElementById('game'), log = document.getElementById('log');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0, failed = 0, w, app, services, clock, visits = [];

function line(text, bad) { const s = document.createElement('div'); s.textContent = text; if (bad) s.className = 'bad'; log.append(s); }
function check(name, ok, detail = '') { if (ok) passed++; else failed++; line(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : '  ' + detail}`, !ok); }
async function until(fn, what, ms = 8000) { const end = Date.now() + ms; while (!fn()) { if (Date.now() > end) throw new Error('timed out: ' + what); await sleep(20); } }

const $ = (s) => w.document.querySelector(s);
const stored = () => JSON.parse(localStorage.getItem(KEY) || '{}');
const choice = () => localStorage.getItem(CHOICE);
// As another tab would. null: never chosen. forget(): the choice is deleted, and nothing else.
const choose = (v) => { for (const [k, x] of [[SET, '1'], [CHOICE, v]]) { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, x); } };
const forget = () => localStorage.removeItem(CHOICE);
const today = () => services.daily.today().date;
const official = () => (stored().daily || {})[today()] || null;            // what a reload would find
// Events of every page load in a test. The last look at a page is taken by a listener added after the game's own
// `pagehide` listener, so what the game sends while it is being unloaded is seen too.
const look = (v) => { v.events = v.recent().map((e) => e.name); };
const count = (name) => { look(visits[visits.length - 1]); return visits.flatMap((v) => v.events).filter((n) => n === name).length; };

/** Load (or reload) the game. `live` keeps its frame loop running; otherwise the test steps the clock itself. */
async function load(live = false, query = '', early = null) {
  await sleep(60);                                                           // a real reload is a later task: lets a quit's history.back() go first
  for (let tries = 1; ; tries++) {                                           // serve.py sometimes drops a module request in the burst; load again
    const url = '/?test=' + Math.random() + (/region=/.test(query) ? '' : '&region=on') + query; frame.src = url;   // a US visitor, unless the test says otherwise
    if (early) { let hit = false; const old = frame.contentWindow.document; while (!hit) { await sleep(0); const d = frame.contentWindow.document; if (d !== old && frame.contentWindow.location.href.endsWith(url)) { hit = true; early(frame.contentWindow); if (frame.contentWindow.__app) throw new Error('too late to prepare the page'); } } }
    w = frame.contentWindow;                                                 // the same proxy for every page the frame shows, so check which one it is
    try { await until(() => w.location.href.endsWith(url) && w.__hcReady && w.__app, 'game to load', 3000); break; } catch (err) { line(`note the game did not load, try ${tries}`); if (tries === 6) throw err; }
  }
  app = w.__app; services = (await w.eval("import('/js/services/index.js')")).services; if (!early) await services.consent.ready;
  const visit = { recent: services.analytics.recent, events: [], unloaded: false }; visits.push(visit);
  w.addEventListener('pagehide', (e) => { look(visit); if (e.isTrusted) visit.unloaded = true; });
  if (!live) w.requestAnimationFrame = () => 0;
  clock = w.performance.now();
}
async function fresh(live, query) {
  if (w) await load();                                                       // leave any run first, so nothing writes after the wipe
  localStorage.setItem(KEY, JSON.stringify({ games: 1 })); choose(null); visits = [];   // games: 1 = no warm-up offer
  await load(live, query);
}
async function start(button = '#btn-daily') {
  $(button).click(); $('#btn-go').click();
  await until(() => app.screen === 'play' && app.contest, 'run to start');
  return app.contest;
}
const tick = (c) => { clock += 20; c.update(0.02, clock); };
function step(c, phase) { for (let i = 0; i < 2000; i++) { if (c.phase === phase) return; if (c.phase === 'ready') c.input(clock); tick(c); } throw new Error(`never reached ${phase} (in ${c.phase})`); }
/** A release that is certain to go in: inside the perfect sliver. */
function sure(c) { for (let p = 0; p <= 1; p += 0.0002) if (Math.abs(p - c.targetAt(p * c.sweep)) < c.windows().perfect * 0.5) return p; throw new Error('no perfect release'); }
const miss = (c) => { step(c, 'meter'); c.release(0.01, clock + 7); };        // + 7: a tap lands between frames
const make = (c) => { step(c, 'meter'); c.release(sure(c), clock + 7); };
const GA4 = '&ga4=G-TEST000000', gaOff = () => w['ga-disable-G-TEST000000'] === true, googleAsked = () => !!w.document.querySelector('script[src*="googletagmanager"]');
const popup = () => ($('#modal').classList.contains('hidden') ? '' : $('#modal-body').dataset.privacy || 'other');   // 'ask', 'settings' or ''
const settled = () => sleep(320);                                              // Daily events wait 250 ms (SETTLE in main.js)
const put = (o) => localStorage.setItem(KEY, JSON.stringify(o));             // written by this page, so the frame hears of it only as a later `storage` event
const event = (name) => services.analytics.recent().filter((e) => e.name === name).pop();
const gaEvents = () => Array.from(w.dataLayer || []).map((a) => Array.from(a)).filter((a) => a[0] === 'event');

/** Another tab: a second frame with its own copy of the game. Returns what a test needs to drive it. */
async function otherTab(query = '') {
  const f = document.createElement('iframe'); f.style.cssText = 'width:390px;height:300px;float:none'; document.body.append(f);
  const ow = f.contentWindow;
  for (let tries = 1; ; tries++) {                                           // same retry as load()
    const url = '/?other=' + Math.random() + (/region=/.test(query) ? '' : '&region=on') + query; f.src = url;
    try { await until(() => ow.location.href.endsWith(url) && ow.__hcReady && ow.__app, 'the other tab to load', 3000); break; } catch (err) { line(`note the other tab did not load, try ${tries}`); if (tries === 6) throw err; }
  }
  ow.requestAnimationFrame = () => 0;
  const sv = (await ow.eval("import('/js/services/index.js')")).services; await sv.consent.ready; const q = (s) => ow.document.querySelector(s);
  return { w: ow, app: ow.__app, services: sv, $: q, close: () => f.remove(), event: (name) => sv.analytics.recent().filter((e) => e.name === name),
    async start() { q('#btn-daily').click(); q('#btn-go').click(); await until(() => ow.__app.screen === 'play' && ow.__app.contest, 'the other run to start'); return ow.__app.contest; } };
}
const quit = () => { $('#btn-pause').click(); $('#m-quit').click(); };

async function nextIsPractice(label) {
  const left = visits[visits.length - 1]; await load();
  check(`${label}: the real unload was observed`, left.unloaded);
  check(`${label}: still saved after a reload`, !!official());
  check(`${label}: home says completed`, /COMPLETED/.test($('#daily-kicker').textContent), $('#daily-kicker').textContent);
  const c = await start();
  check(`${label}: next attempt is practice`, c.practice && !app.attempt.official);
  const before = JSON.stringify(official()); miss(c); step(c, 'finish'); await settled();
  check(`${label}: practice leaves the official result alone`, JSON.stringify(official()) === before);
  check(`${label}: exactly one daily_completed`, count('daily_completed') === 1, String(count('daily_completed')));
  check(`${label}: no daily_abandoned, no game_abandoned`, count('daily_abandoned') === 0 && count('game_abandoned') === 0);
}

const tests = {
  async 'quit before release'() {
    await fresh(); let c = await start(); step(c, 'meter'); quit();
    check('nothing saved', !official()); check('daily_abandoned sent', count('daily_abandoned') === 1);
    await load(); c = await start(); step(c, 'meter'); await load(); check('a reload before release sends daily_abandoned while unloading', count('daily_abandoned') === 2);
    await load(); c = await start(); check('still official', !c.practice && app.attempt.official);
    make(c); check('a make mid-run saves nothing', !official() && !c.decided);
    step(c, 'move'); step(c, 'meter'); quit(); await load(); c = await start();
    check('still official after quitting before stage 2', !c.practice); check('no daily_completed', count('daily_completed') === 0);
  },
  async 'miss, saved at release'() {
    await fresh(); const c = await start(); make(c); step(c, 'move'); miss(c);
    const s = official(), text = JSON.stringify(s);                          // synchronous: no await since the release
    check('saved in the same tick', !!s && c.phase === 'flight'); check('stage 1, not completed', s && s.stage === 1 && !s.completed && s.shots.length === 2);
    check('the live run knows nothing yet', c.shots.length === 1 && c.streak === 1 && c.balls.length > 0);
    const v = verifyRun(s.record, { seed: services.daily.today().seed, format: 'distance' }); check('record verifies', v.ok, v.problems.join('; '));
    await sleep(50); check('no message while the ball is in the air', $('#toast').classList.contains('hidden'));
    step(c, 'finish');
    check('landing agrees with the saved result', c.makes === s.makes && c.shots.length === s.shots.length && c.maxHeat === s.maxHeat && c.bestStreak === s.bestStreak && c.perfects === s.perfects);
    check('landing writes nothing new', JSON.stringify(official()) === text);
    await nextIsPractice('miss');
  },
  async 'full court, saved at release'() {
    await fresh(); const c = await start();
    for (let i = 0; i < 18; i++) { make(c); step(c, 'move'); }
    step(c, 'meter'); check('18 makes: nothing saved', c.makes === 18 && !official()); make(c);
    const s = official(); check('saved in the same tick, completed', !!s && s.completed && s.stage === 19 && s.distance === 88 && c.phase === 'flight');
    check('no celebration before the rim', !c.finishExtra && c.makes === 18);
    const v = verifyRun(s.record, { seed: services.daily.today().seed, format: 'distance' }); check('record verifies', v.ok, v.problems.join('; '));
    step(c, 'finish'); check('celebration plays on landing', c.finishExtra > 0 && c.makes === 19); await settled();
    check('one daily_full_court_made', count('daily_full_court_made') === 1);
    await nextIsPractice('full court');
  },
  async 'sweep never released'() { await fresh(); const c = await start(); step(c, 'flight'); check('saved', !!official() && official().stage === 0); },
  async 'reload in flight'() { await fresh(); const c = await start(); miss(c); tick(c); check('in flight', c.phase === 'flight'); await nextIsPractice('reload in flight'); },
  async 'reload in settle'() { await fresh(); const c = await start(); miss(c); step(c, 'settle'); await nextIsPractice('reload in settle'); },
  async 'pause and quit in flight'() { await fresh(); const c = await start(); miss(c); tick(c); quit(); check('home', app.screen === 'home'); await nextIsPractice('quit in flight'); },
  async 'pause and quit in settle'() { await fresh(); const c = await start(); miss(c); step(c, 'settle'); quit(); await nextIsPractice('quit in settle'); },
  async 'browser back, then quit'() {
    await fresh(); const c = await start(); miss(c); tick(c); w.history.back(); await until(() => c.paused, 'back to pause'); $('#m-quit').click();
    await sleep(100); await nextIsPractice('back');
  },
  async 'tab hidden in flight, then closed'() {
    await fresh(); const c = await start(); miss(c); w.dispatchEvent(new w.Event('pagehide')); await nextIsPractice('pagehide');
  },
  async 'real time: animation and results'() {
    await fresh(true); const c = await start(), seen = [], set = c.setPhase; c.setPhase = function (p) { seen.push(p); set.call(this, p); };
    await until(() => { if (c.phase === 'ready') c.input(w.performance.now()); return c.phase === 'meter'; }, 'meter');
    const t0 = w.performance.now(); c.release(0.01, t0);
    await until(() => app.screen === 'results', 'results'); const took = w.performance.now() - t0;
    check('flight, settle, finish, done all play', seen.slice(-4).join() === 'flight,settle,finish,done', seen.join());
    check('results wait for the finish beat', took > 1500, `${Math.round(took)} ms`);
    check('results show the locked result', app.results.r === c.decided && app.lock.r === c.decided);
    await until(() => $('#res-title').textContent, 'title');
    check('wording', $('#res-title').textContent === 'NO SHOTS SURVIVED' && /OFFICIAL/.test($('#res-best').textContent), $('#res-title').textContent + ' / ' + $('#res-best').textContent);
    check('one game_completed, one daily_completed, one daily_official', ['game_completed', 'daily_completed', 'daily_official'].every((n) => count(n) === 1));
  },
  async 'storage refuses to save'() {
    await fresh(); const c = await start(), proto = w.Storage.prototype, real = proto.setItem; proto.setItem = () => { throw new Error('refused'); };
    miss(c); await sleep(50); check('nothing shown before the rim', $('#toast').classList.contains('hidden'));
    step(c, 'done'); await until(() => app.screen === 'results', 'results');
    check('the player is told', /won't save/.test($('#toast').textContent) && !$('#toast').classList.contains('hidden'));
    $('#res-home').click(); const again = await start(); check('same page: practice', again.practice);
    await load(); proto.setItem = real; const c2 = await start(); check('KNOWN LIMIT: after a reload it is official again', !c2.practice);
  },
  async 'storage refuses to save, then quit'() {
    for (const [label, answer] of [['refused', null], ['no receipt', () => Promise.reject(new Error('no answer'))], ['submit never answers', () => new Promise(() => {})]]) {   // the real submit still runs: only its answer is lost
      await fresh(); const c = await start(), proto = w.Storage.prototype, real = proto.setItem; proto.setItem = () => { throw new Error('refused'); };
      if (answer) { const submit = services.daily.submit; services.daily.submit = (...a) => { submit.apply(services.daily, a); return answer(); }; }
      miss(c); await sleep(50); tick(c);
      const text = () => $('#toast').textContent + $('#daily-meta').textContent;
      check(`${label}: nothing said in flight`, $('#toast').classList.contains('hidden') && !/SAVE/i.test(text()), text());
      $('#btn-pause').click(); check(`${label}: nothing said in the pause menu`, $('#toast').classList.contains('hidden') && !/SAVE/i.test($('#modal').textContent));
      $('#m-quit').click();
      check(`${label}: Home says so`, !$('#toast').classList.contains('hidden') && /won't save/.test($('#toast').textContent) && /NOT SAVED/.test($('#daily-meta').textContent), text());
      check(`${label}: the card shows the result and that it isn't saved`, /COMPLETED/.test($('#daily-kicker').textContent), $('#daily-kicker').textContent);
      $('#btn-mute').click(); check(`${label}: another refused save doesn't clear the warning`, !official() && /NOT SAVED/.test($('#daily-meta').textContent));
      proto.setItem = real; check(`${label}: storage working again is not enough on its own`, !official() && /NOT SAVED/.test($('#daily-meta').textContent));
      if (!answer) { $('#btn-mute').click(); check('saved by the next write: the warning goes at once, still on Home', !!official() && app.screen === 'home' && !/NOT SAVED/.test($('#daily-meta').textContent) && !/won't save/.test($('#toast').textContent), text()); }
      else { await until(() => !/NOT SAVED/.test($('#daily-meta').textContent), 'the warning to go by itself', 5000); check(`${label}: retried and cleared by itself, once really stored`, !!official() && app.screen === 'home'); }
    }
    await fresh(); const c = await start(); miss(c); tick(c); quit(); check('saved: no warning', $('#toast').classList.contains('hidden') && !/NOT SAVED/.test($('#daily-meta').textContent));
  },
  async 'an old copy of the page'() {
    // A real result, then a page whose memory is from before it. Storage is written in the same task each time, so the
    // `storage` event (which would also bring the page up to date) can't have arrived.
    await fresh(); let c = await start(); make(c); step(c, 'move'); miss(c); await sleep(20); const played = localStorage.getItem(KEY), run = official().record.runId;
    const old = async () => { await fresh(); check('old page thinks today is unplayed', !services.daily.myResult(today())); };
    const same = (label) => check(`${label}: the saved result stands`, !!official() && official().record.runId === run, JSON.stringify(official()).slice(0, 80));

    await old(); localStorage.setItem(KEY, played); w.dispatchEvent(new w.PageTransitionEvent('pageshow', { persisted: false })); check('ordinary pageshow does nothing', !/COMPLETED/.test($('#daily-kicker').textContent));
    w.dispatchEvent(new w.PageTransitionEvent('pageshow', { persisted: true })); check('restored on Home: shows completed', /COMPLETED/.test($('#daily-kicker').textContent));

    await old(); $('#btn-daily').click(); localStorage.setItem(KEY, played); w.dispatchEvent(new w.PageTransitionEvent('pageshow', { persisted: true }));
    check('restored on Daily setup: offers practice', /PRACTICE/.test($('#btn-go .big').textContent)); same('setup');

    await old(); localStorage.setItem(KEY, played); const begun = services.daily.begin(services.daily.today()); check('begin() checks storage: not official', (await begun).official === false); same('begin');
    await old(); localStorage.setItem(KEY, played); $('#btn-mute').click(); same('any other write (mute)'); check('and that write happened', stored().muted === true);

    await old(); c = await start(); check('run starts as official', !c.practice); step(c, 'meter'); localStorage.setItem(KEY, played); c.release(0.01, clock + 7); same('release after another page saved');
    await settled(); check('that run became practice', c.decided.practice && count('daily_completed') === 0);

    await old(); choose('denied'); $('#btn-mute').click(); check('a newer opt-out survives an old page', stored().muted === true && choice() === 'denied');

    await old(); c = await start(); step(c, 'meter'); w.dispatchEvent(new w.PageTransitionEvent('pageshow', { persisted: true })); quit(); check('quit before release still leaves it available', !official());
    c = await start(); check('and official', !c.practice);
  },
  async 'receipt lost but the result stored: no false warning'() {
    await fresh(); const c = await start(), submit = services.daily.submit; services.daily.submit = (...a) => { submit.apply(services.daily, a); return Promise.reject(new Error('no answer')); };
    miss(c); await sleep(30); quit(); check('stored, and no warning', !!official() && $('#toast').classList.contains('hidden') && !/NOT SAVED/.test($('#daily-meta').textContent));
    await settled(); check('one daily_completed', count('daily_completed') === 1);
  },
  async 'storage can be neither read nor written'() {
    await fresh(); const c = await start(), proto = w.Storage.prototype, set = proto.setItem, get = proto.getItem; proto.setItem = proto.getItem = () => { throw new Error('blocked'); };
    miss(c); await sleep(30); check('nothing said in flight', $('#toast').classList.contains('hidden')); quit();
    check('Home warns', /won't save/.test($('#toast').textContent) && /NOT SAVED/.test($('#daily-meta').textContent));
    const again = await start(); check('same page: practice', again.practice); check('a consent click reports failure', services.consent.setAnalytics(false) === false);
    proto.setItem = set; proto.getItem = get;
  },
  async 'consent: a click on a page that missed a newer choice'() {
    // Storage is rewritten and the click made in one task: the `storage` event can't have told the page yet.
    for (const mem of ['granted', 'denied', null]) for (const now of ['granted', 'denied', null]) for (const on of [false, true]) {
      await load(); choose(mem); await load(); choose(now);
      const want = on ? 'granted' : 'denied', ok = services.consent.setAnalytics(on);
      check(`page has ${mem}, stored ${now}, ${on ? 'ALLOW' : 'TURN OFF'}: the click wins`, ok === true && choice() === want && services.consent.analytics === want, `${ok} ${choice()}`);
      put({ games: 1, analytics: now }); $('#btn-mute').click(); check('  and no save undoes it', choice() === want && services.consent.analytics === want);
    }
  },
  async 'consent: nothing but a click writes the choice'() {
    for (const [mem, now] of [['granted', 'denied'], [null, 'denied'], ['denied', 'granted'], ['granted', null], [null, null]]) {
      await fresh(); choose(mem); await load(); choose(now); const writes = [], proto = w.Storage.prototype, real = proto.setItem; proto.setItem = function (k, v) { writes.push(k); real.call(this, k, v); };
      $('#btn-mute').click(); const c = await start(); miss(c); step(c, 'done'); await until(() => app.screen === 'results', 'results');   // every kind of save a game makes
      check(`page has ${mem}, stored ${now}: a whole game leaves it alone`, writes.includes(KEY) && !writes.includes(CHOICE) && !writes.includes(SET) && choice() === now && !('analytics' in stored()), writes.join());
    }
  },
  async 'consent: missing or damaged values'() {
    await fresh(); choose('denied'); await load(); forget(); check('missing: a page that knows of an opt-out keeps to it', services.consent.allowed() === false && services.consent.analytics === 'denied');
    for (const bad of ['', 'GRANTED', '{"a":1}', 'null']) { choose('granted'); await load(); choose(bad); check(`damaged (${JSON.stringify(bad)}): off in an open page`, services.consent.allowed() === false); await load(); check('  and after a reload', services.consent.allowed() === false); }
    check('ALLOW repairs it', services.consent.setAnalytics(true) && choice() === 'granted' && services.consent.allowed());
  },
  async 'consent: a deleted choice stays off until chosen again'() {
    const isOff = (label) => check(label, services.consent.analytics === 'denied' && services.consent.allowed() === false && services.consent.lost === true && choice() === null, `${services.consent.analytics} ${choice()}`);
    for (const was of ['granted', 'denied']) for (const from of ['a click', 'an old save']) {
      await fresh(); if (from === 'a click') services.consent.setAnalytics(was === 'granted'); else { put({ games: 1, analytics: was }); await load(); }
      check(`${was} from ${from}: stored`, choice() === was && services.consent.analytics === was && !services.consent.lost);
      forget(); isOff('  deleted: off in the open page'); $('#btn-mute').click(); isOff('  after a save');
      const c = await start(); miss(c); step(c, 'done'); await until(() => app.screen === 'results', 'results'); isOff('  after a whole game'); check('  the save says nothing about it', !('analytics' in stored()));
      await load(); isOff('  after a reload');
      put({ games: 1, analytics: 'granted' }); $('#btn-mute').click(); isOff('  an old copy of the save says ALLOW: ignored'); put({ games: 1, analytics: 'granted' }); await load(); isOff('  and at the next load');
      w.dispatchEvent(new w.PageTransitionEvent('pageshow', { persisted: true })); isOff('  and on a restored page');
      await load(false, '&privacy'); await until(() => $('#m-allow'), 'the privacy choice'); check("  the popup says why it's off", /can't be read/.test($('#modal').textContent));
      check('  a new choice counts again', services.consent.setAnalytics(true) && services.consent.allowed() && !services.consent.lost && choice() === 'granted');
    }
    await fresh(); check('never chosen is not deleted: the regional default', services.consent.analytics === null && services.consent.allowed() && !services.consent.lost);
    choose('granted'); localStorage.removeItem(SET); await load(); forget(); await load(); isOff('a choice stored before the marker existed, then deleted');
  },
  async 'consent: storage that cannot be read, or fails half way'() {
    for (const was of ['granted', null]) {
      await fresh(); choose(was); await load(); const proto = w.Storage.prototype, get = proto.getItem; proto.getItem = () => { throw new Error('blocked'); };
      check(`unreadable (was ${was}): off, and ALLOW isn't reported as saved`, !services.consent.allowed() && services.consent.lost && services.consent.setAnalytics(true) === false && !services.consent.allowed());
      proto.getItem = get; check('  readable again: as before', services.consent.analytics === was && choice() === was);
    }
    for (const [bad, how] of [[SET, 'throws'], [CHOICE, 'throws'], [SET, 'is dropped'], [CHOICE, 'is dropped']]) for (const was of [null, 'denied', 'deleted']) {
      await fresh(); choose(was === 'deleted' ? 'granted' : was); if (was === 'deleted') forget(); if (was !== null && bad === SET) localStorage.removeItem(SET); await load(false, '&privacy'); await until(() => $('#m-allow'), 'the privacy choice');
      if (bad === SET) localStorage.removeItem(SET);
      const now = () => [choice(), localStorage.getItem(SET), services.consent.analytics].join(), before = now(), proto = w.Storage.prototype, real = proto.setItem;
      proto.setItem = function (k, v) { if (k === bad) { if (how === 'throws') throw new Error('full'); return; } real.call(this, k, v); };
      $('#m-allow').click(); check(`ALLOW, was ${was}, writing ${bad === SET ? 'the marker' : 'the choice'} ${how}: told, nothing changed`, /Not saved/.test($('#toast').textContent) && now() === before, `${before} -> ${now()}`); proto.setItem = real;
    }
  },
  async 'consent: a choice from before it had its own key'() {
    for (const was of ['granted', 'denied']) {
      await fresh(); put({ games: 3, analytics: was }); await load(); check(`old save says ${was}: moved once, out of the save`, services.consent.analytics === was && choice() === was && stored().games === 3 && !('analytics' in stored()));
      const other = was === 'granted' ? 'denied' : 'granted'; choose(other); $('#btn-mute').click(); put({ games: 3, analytics: was }); $('#btn-mute').click(); check(`  a newer ${other} stands`, services.consent.analytics === other && choice() === other);
      put({ games: 3, analytics: was }); await load(); check('  also at the next load', services.consent.analytics === other && choice() === other);
    }
    for (const odd of ['yes', true, 1, {}]) { await fresh(); put({ games: 1, analytics: odd }); await load(); check(`old save says ${JSON.stringify(odd)}: no choice, nothing granted`, services.consent.analytics === null && choice() === null); }
    await fresh(); put({ games: 1, analytics: 'granted' }); choose('??'); await load(); check('old ALLOW and a damaged new value: off', services.consent.allowed() === false);
    await fresh(); put({ games: 1, analytics: 'granted' }); $('#btn-mute').click(); check('an ALLOW from an old page still open is not taken over by a save', choice() === null && services.consent.analytics === null);
    await fresh(); put({ games: 1, analytics: 'denied' }); $('#btn-mute').click(); check('its opt-out is', choice() === 'denied' && !services.consent.allowed());
    // an opt-out that can't be moved: kept in the save, and still off. The page's own module is loaded again with writes refused.
    for (const was of ['denied', 'granted']) {
      await fresh(); put({ games: 1, analytics: was }); const proto = w.Storage.prototype, real = proto.setItem; proto.setItem = function (k, v) { if (k === CHOICE) throw new Error('full'); real.call(this, k, v); };
      const again = await w.eval(`import('/js/services/storage.js?again=${Math.random()}')`); check(`old ${was} can't be moved: ${was === 'denied' ? 'still off, and kept' : 'the regional default, not ALLOW'}`, again.latestChoice() === (was === 'denied' ? 'denied' : null) && (stored().analytics || null) === (was === 'denied' ? 'denied' : null) && localStorage.getItem(SET) === null);
      again.persist(); proto.setItem = real; if (was === 'denied') { await load(); check('  and moved at the next load', choice() === 'denied' && !('analytics' in stored())); }
    }
  },
  async 'consent: a choice that could not be saved'() {
    for (const [mem, on, newer] of [[null, true, 'denied'], ['denied', true, 'denied']]) {
      await fresh(); choose(mem); await load(false, '&privacy'); await until(() => $('#m-allow'), 'the privacy choice');
      const url = w.location.href, proto = w.Storage.prototype, real = proto.setItem; proto.setItem = () => { throw new Error('full'); };
      $(on ? '#m-allow' : '#m-deny').click(); const label = `${on ? 'ALLOW' : 'TURN OFF'} refused (was ${mem})`;
      check(`${label}: says it wasn't saved, and stays`, /Not saved/.test($('#toast').textContent) && !$('#toast').classList.contains('hidden') && w.location.href === url && !!$('#m-allow'), $('#toast').textContent);
      check(`${label}: the page is back to its old choice`, services.consent.analytics === mem && choice() === mem);
      proto.setItem = real; choose(newer); $('#btn-mute').click();
      check(`${label}: once storage works, the newer choice stands`, stored().muted === true && choice() === newer && services.consent.analytics === newer, String(choice()));
    }
    await fresh(); const proto = w.Storage.prototype, real = proto.setItem; proto.setItem = () => {};   // accepts the write and drops it
    check('a write that silently does nothing is not reported as saved', services.consent.setAnalytics(true) === false && services.consent.analytics === null); proto.setItem = real; check('and leaves nothing behind', localStorage.getItem(SET) === null && choice() === null);
  },
  async 'consent: TURN OFF counts for this visit even if it could not be saved'() {
    const id = 'G-TEST000000', off = () => w['ga-disable-' + id] === true, track = () => services.analytics.track('replay_clicked', { mode: 'quick' }), FILL = 'test.fill';
    const dead = (label) => { track(); check(label, off() && gaEvents().length === 0 && !services.consent.allowed() && services.consent.analytics === 'denied'); };
    const full = () => { let left = ''; for (let n = 4e6; n >= 1; n = Math.floor(n / 2)) for (;;) { try { localStorage.setItem(FILL, left + 'x'.repeat(n)); left += 'x'.repeat(n); } catch { break; } } };   // really full, to the last character
    for (const [was, how] of [[null, 'storage full'], [null, 'every write throws'], ['granted', 'every write throws'], ['granted', 'only the choice throws'], [null, 'writes are dropped'], ['granted', 'writes are dropped']]) {
      await fresh(); choose(was); await load(false, '&privacy&ga4=' + id); await until(() => $('#m-deny'), 'the privacy choice'); track(); track(); const n = gaEvents().length, url = w.location.href, before = [choice(), localStorage.getItem(SET)].join();
      const proto = w.Storage.prototype, real = proto.setItem; if (how === 'storage full') full(); else proto.setItem = function (k, v) { if (how === 'only the choice throws' && k !== CHOICE) return real.call(this, k, v); if (how !== 'writes are dropped') throw new Error('full'); };
      w.document.cookie = '_ga_TEST=1; path=/'; $('#m-deny').click(); const said = $('#toast').textContent, t = `${how} (was ${was})`;
      check(`${t}: off at once, ${n} waiting events discarded`, n >= 2 && off() && gaEvents().length === 0 && !services.consent.allowed() && !/_ga_TEST/.test(w.document.cookie));
      check('  the message: off for this visit, not saved, may need choosing again', /off for this visit/.test(said) && /couldn't be saved/.test(said) && /again after reloading/.test(said) && /couldn't save your choice/.test($('#modal').textContent) && w.location.href === url, said);
      check('  storage is as it was', [choice(), localStorage.getItem(SET)].join() === before); dead('  a new event is not queued');
      for (const [target, name] of [[w, 'storage'], [w, 'pageshow'], [w.document, 'visibilitychange'], [w, 'pagehide']]) target.dispatchEvent(new w.Event(name)); dead('  nor after coming back to the page');
      if (how !== 'writes are dropped' || was !== 'granted') { $('#m-allow').click(); check('  a refused ALLOW does not turn it on', /Not saved/.test($('#toast').textContent) && !services.consent.allowed()); dead('  and nothing is queued'); }   // (left out: ALLOW is what storage already says, so it isn't refused)
      localStorage.removeItem(FILL); proto.setItem = real; $('#modal').classList.add('hidden'); const c = await start('#btn-quick'); c.input(clock); dead('  a new game sends nothing, even once storage works'); choose('granted'); dead('  nor when another tab allows it'); choose(was);
      await load(false, '&privacy&ga4=' + id); await until(() => $('#m-deny'), 'the privacy choice'); check(`  after a reload: back to what is stored (${was}), and the popup claims nothing else`, services.consent.analytics === was && services.consent.allowed() && !services.consent.unsaved && !/turned analytics off|off for this visit/.test($('#modal').textContent));
      services.consent.setAnalytics(false); check('  turned off again, this time saved', choice() === 'denied' && !services.consent.unsaved); await load(false, '&ga4=' + id); check('  and off after the next reload', !services.consent.allowed() && !w.dataLayer);
    }
    await fresh(); const proto = w.Storage.prototype, real = proto.setItem; proto.setItem = () => { throw new Error('full'); }; services.consent.setAnalytics(false); proto.setItem = real; check('once storage works, ALLOW counts again', services.consent.setAnalytics(true) && services.consent.allowed() && !services.consent.unsaved);
    choose('denied'); await load(); const p2 = w.Storage.prototype; p2.setItem = () => { throw new Error('full'); }; check('already saved as off: not called unsaved', services.consent.setAnalytics(false) === true && !services.consent.unsaved);
    // the /events queue of PUBLIC MODE, through the real services
    for (const press of [false, true]) {
      await fresh(); await load(false, '&api=' + encodeURIComponent(w.location.origin + '/no-api')); const sent = [], proto = w.Storage.prototype; w.navigator.sendBeacon = (url) => { sent.push(url); return true; }; track(); proto.setItem = () => { throw new Error('full'); };
      if (press) services.consent.setAnalytics(false); track(); w.dispatchEvent(new w.Event('pagehide')); check(press ? 'API events: the waiting ones are discarded, none is sent' : 'API events are sent while analytics is on', services.mode === 'public' && sent.length === (press ? 0 : 1), String(sent.length));
    }
  },
  async 'region: a US visitor is never asked'() {
    await fresh(true, GA4); await sleep(100); check('first visit: no popup, analytics on', !popup() && services.consent.region === 'on' && services.consent.allowed() && !!w.dataLayer);
    check('no choice is stored for them', choice() === null && localStorage.getItem(SET) === null);
    await start('#btn-quick'); check('straight into a game', app.screen === 'play' && !popup() && gaEvents().some((e) => e[1] === 'game_started'));
    await load(false, GA4); check('returning: no popup, still on', !popup() && services.consent.allowed());
    $('#home-privacy').click(); check('Privacy settings opens, and says it is on', popup() === 'settings' && /on unless you turn it off/.test($('#modal').textContent)); $('#m-close').click(); check('and closes', !popup());
    $('#home-privacy').click(); const old = w.document; $('#m-deny').click(); check('TURN OFF: at once', !services.consent.allowed() && gaEvents().length === 0 && choice() === 'denied'); await until(() => w.document !== old && w.__hcReady, 'the reload');
    await load(false, GA4); check('saved opt-out: off, Google never contacted, no popup', !popup() && !services.consent.allowed() && services.consent.analytics === 'denied' && !w.dataLayer && !googleAsked());
    await start('#btn-quick'); check('and a game sends nothing', !w.dataLayer);
    choose('granted'); await load(false, GA4); forget(); await load(false, GA4); check('a deleted choice does not fall back to the US default', !services.consent.allowed() && !w.dataLayer && !popup());
    await fresh(); const p = w.Storage.prototype, get = p.getItem; p.getItem = () => { throw new Error('blocked'); }; check('unreadable storage: off in the US too', !services.consent.allowed()); p.getItem = get;
  },
  async 'region: Global Privacy Control'() {
    const gpc = (win) => Object.defineProperty(win.navigator, 'globalPrivacyControl', { configurable: true, get: () => true });
    for (const [region, was] of [['on', null], ['on', 'granted'], ['ask', null], ['ask', 'granted'], ['unknown', null]]) {
      await fresh(); choose(was); await load(false, `${GA4}&region=${region}`, gpc); await services.consent.ready; await sleep(20); await start('#btn-quick');
      check(`region ${region}, stored ${was}: off, Google never contacted, no question`, !services.consent.allowed() && !w.dataLayer && !googleAsked() && !popup() && choice() === was);
    }
    await load(false, `${GA4}&region=on`, gpc); await services.consent.ready; $('#home-privacy').click(); check('the settings say why', /Global Privacy Control/.test($('#modal').textContent) && !$('#m-allow'));
    await fresh(false, GA4); await start('#btn-quick'); check('on in the US', gaEvents().length > 0); gpc(w); services.analytics.track('replay_clicked', { mode: 'quick' }); check('switched on while the page is open: off at the next event, the queue emptied', gaOff() && gaEvents().length === 0);
  },
  async 'region: where consent is needed first'() {
    const EU = GA4 + '&region=ask', none = (label) => check(label, !services.consent.allowed() && !w.dataLayer && !googleAsked());
    await fresh(false, EU); await until(() => popup() === 'ask', 'the question'); none('first visit: asked, and nothing loaded or sent'); check('accept and decline look the same', $('#m-allow').className === $('#m-deny').className && /DECLINE/.test($('#m-deny').textContent));
    $('#modal').click(); check('it can be left unanswered', !popup() && choice() === null); await start('#btn-quick'); none('playing without an answer: nothing'); check('no question during a game', !popup());
    $('#btn-pause').click(); $('#m-quit').click(); await sleep(50); check('nor again in this visit', !popup() && app.screen === 'home'); await load(false, EU); await until(() => popup() === 'ask', 'the question at the next visit');
    $('#m-deny').click(); check('decline: saved, the popup closes', choice() === 'denied' && !popup()); none('declined: nothing'); await start('#btn-quick'); none('nor in a game'); await load(false, EU); check('declined, next visit: not asked again', !popup()); none('and still nothing');
    $('#home-privacy').click(); check('it can be changed later', /You turned analytics off/.test($('#modal').textContent)); $('#m-allow').click(); check('allowed: Google starts now', choice() === 'granted' && !!w.dataLayer && !popup());
    await fresh(false, EU); await until(() => popup() === 'ask', 'the question'); const before = services.analytics.recent().length; $('#m-allow').click(); check(`accepted: on, and none of the ${before} earlier events is sent`, choice() === 'granted' && services.consent.allowed() && before > 0 && gaEvents().length === 0 && !w.dataLayer.some((e) => e[0] === 'consent' && e[2].region));
    await start('#btn-quick'); check('new events are', gaEvents().some((e) => e[1] === 'game_started')); await load(false, EU); check('accepted, next visit: not asked, on', !popup() && services.consent.allowed() && !!w.dataLayer);
    $('#home-privacy').click(); $('#m-deny').click(); check('withdrawn: off at once, the queue emptied', choice() === 'denied' && gaEvents().length === 0); await sleep(100); await load(false, EU); none('and at the next visit');
    choose('granted'); await load(false, EU); forget(); await load(false, EU); none('a deleted ALLOW is not restored'); put({ games: 1, analytics: 'granted' }); await load(false, EU); none('nor by an old save');
    await fresh(false, EU); await until(() => popup() === 'ask', 'the question'); const other = await otherTab(EU); other.services.consent.setAnalytics(false); await until(() => !popup(), 'the question to close'); none('answered in another tab: the question goes away, nothing starts'); other.close();
    await fresh(false, EU); await until(() => popup() === 'ask', 'the question'); const p = w.Storage.prototype, set = p.setItem; p.setItem = () => { throw new Error('full'); }; $('#m-allow').click(); none('accepted but not saved: stays off'); $('#m-deny').click(); none('declined but not saved: off'); p.setItem = set;
  },
  async 'region: unknown, or the lookup fails'() {
    for (const [region, why] of [['unknown', 'no rule'], ['missing', '404'], ['broken', 'not JSON']]) {
      await fresh(false, `${GA4}&region=${region}`); await sleep(30); await start('#btn-quick'); check(`${why}: off, not asked, the game plays`, services.consent.region === 'unknown' && !services.consent.allowed() && !w.dataLayer && !googleAsked() && !popup() && app.screen === 'play');
    }
    await load(false, GA4 + '&region=missing'); $('#home-privacy').click(); check('the settings say so', /can't tell which rules/.test($('#modal').textContent)); $('#m-allow').click(); check('an explicit ALLOW counts', services.consent.allowed() && !!w.dataLayer);
    const { detectRegion } = await w.eval("import('/js/services/region.js')"), say = (body, ok = true) => () => Promise.resolve({ ok, json: () => Promise.resolve(body) });
    for (const [label, f] of [['network error', () => Promise.reject(new Error('offline'))], ['throws', () => { throw new Error('no fetch'); }], ['never answers', () => new Promise(() => {})], ['body never ends', () => Promise.resolve({ ok: true, json: () => new Promise(() => {}) })], ['server error', say({ analytics: 'on' }, false)], ['empty', say({})], ['odd value', say({ analytics: 'yes' })], ['a list', say(['on'])]]) check(`lookup ${label}: unknown`, await detectRegion({ fetchFn: f, ms: 60 }) === 'unknown');
    check('lookup: the two rules', await detectRegion({ fetchFn: say({ analytics: 'on' }), ms: 60 }) === 'on' && await detectRegion({ fetchFn: say({ analytics: 'ask' }), ms: 60 }) === 'ask');
  },
  async 'region: nothing is sent before it is known'() {
    let answer; const slow = (win) => { const real = win.fetch.bind(win); win.fetch = (url, o) => (/region/.test(url) ? new Promise((ok) => { answer = (rule) => ok({ ok: true, json: () => Promise.resolve({ analytics: rule }) }); }) : real(url, o)); };
    for (const rule of ['on', 'ask', 'nonsense']) {
      await fresh(); await load(false, GA4, slow); await until(() => answer, 'the lookup'); await start('#btn-quick'); check(`waiting for "${rule}": the game plays, nothing is loaded`, app.screen === 'play' && !w.dataLayer && !googleAsked() && !services.consent.allowed() && !popup());
      answer(rule); await services.consent.ready; const names = gaEvents().map((e) => e[1]); check(rule === 'on' ? '  the US: the events that waited go out' : '  otherwise they are thrown away', rule === 'on' ? names.includes('game_started') : !w.dataLayer);
      if (rule === 'ask') { check('  no question during the game', !popup()); $('#btn-pause').click(); $('#m-quit').click(); await until(() => popup() === 'ask', 'the question on Home'); $('#m-allow').click(); check('  accepted later: they stay gone', !gaEvents().some((e) => e[1] === 'game_started')); }
      answer = null;
    }
    await fresh(); await load(false, GA4, slow); await until(() => answer, 'the lookup'); await start('#btn-quick'); choose('denied'); answer('on'); await services.consent.ready; check('opted out in another tab while waiting: nothing starts', !w.dataLayer && !services.consent.allowed()); answer = null;
    await fresh(); await load(false, GA4, slow); await until(() => answer, 'the lookup'); await start('#btn-quick'); w.eval("Object.defineProperty(navigator,'globalPrivacyControl',{get:()=>true})"); answer('on'); await services.consent.ready; check('Global Privacy Control while waiting: nothing starts', !w.dataLayer);
  },
  async 'region: travelling, or a restored page'() {
    const move = (to) => w.history.replaceState(w.history.state, '', w.location.href.replace(/region=\w+/, 'region=' + to)), back = () => w.dispatchEvent(new w.PageTransitionEvent('pageshow', { persisted: true })), track = () => services.analytics.track('replay_clicked', { mode: 'quick' });
    await fresh(false, GA4); check('on in the US', services.consent.allowed()); w.document.cookie = '_ga_TEST=1; path=/'; await load(false, GA4 + '&region=ask'); await until(() => popup() === 'ask', 'the question'); check('next visit from the EU: asked, off, old cookies cleared', !services.consent.allowed() && !w.dataLayer && !/_ga_TEST/.test(w.document.cookie));
    for (const to of ['ask', 'missing']) {
      await fresh(false, GA4); track(); check('US again', gaEvents().length > 0); move(to); back(); check(`restored in "${to}": off while asking`, gaOff() && !services.consent.allowed() && gaEvents().length === 0); track(); await services.consent.ready; await sleep(20); track();
      check('  and off once known, nothing kept', gaOff() && !services.consent.allowed() && gaEvents().length === 0 && popup() === (to === 'ask' ? 'ask' : ''));
    }
    await fresh(false, GA4); back(); track(); await services.consent.ready; check('restored in the US: on again, the event that waited is sent', !gaOff() && gaEvents().filter((e) => e[1] === 'replay_clicked').length === 1);
    await fresh(false, GA4); move('ask'); const now = w.Date.now; w.Date.now = () => now() + 2 * 3600e3; w.document.dispatchEvent(new w.Event('visibilitychange')); check('back in view after two hours: asks again', !services.consent.allowed()); await services.consent.ready; check('  and follows the new rule', services.consent.region === 'ask' && !services.consent.allowed());
    await fresh(); choose('denied'); await load(false, GA4 + '&region=ask'); move('on'); back(); await services.consent.ready; track(); check('an opt-out made in the EU holds in the US', !services.consent.allowed() && !w.dataLayer); choose('denied'); await load(false, GA4 + '&region=on'); check('and at the next visit', !services.consent.allowed() && !w.dataLayer);
  },
  async 'consent: analytics follows another tab at once'() {
    const id = 'G-TEST000000', off = () => w['ga-disable-' + id] === true;   // never a real property; nothing here depends on Google answering
    await fresh(false, '&ga4=' + id); await start('#btn-quick'); check('allowed: events are queued', gaEvents().some((e) => e[1] === 'game_started') && !off());
    const n = gaEvents().length, other = await otherTab('&privacy'); await until(() => other.$('#m-deny'), 'the privacy choice'); other.$('#m-deny').click();
    services.analytics.track('replay_clicked', { mode: 'quick' }); check('opted out in the other tab: nothing is queued, even before the storage event', n > 0 && gaEvents().length === 0);
    await until(off, "Google's own switch to turn off"); other.close(); check('and what was still waiting for Google is thrown away', n > 0 && gaEvents().length === 0);
    $('#btn-pause').click(); $('#m-quit').click(); await start('#btn-quick'); check('a whole new game queues nothing', gaEvents().length === 0 && count('game_started') === 2);
    choose('granted'); await until(() => !off(), 'the switch to turn back on'); check('allowed again: what was dropped is not sent', gaEvents().length === 0);
    services.analytics.track('replay_clicked', { mode: 'quick' }); check('only new events are', gaEvents().length === 1);
    // an old page restored from the back/forward cache: no storage event ever reached it
    choose('denied'); w.dispatchEvent(new w.PageTransitionEvent('pageshow', { persisted: true })); check('a restored page switches off', off() && app.screen === 'play');
    services.analytics.track('replay_clicked', { mode: 'quick' }); check('and queues nothing', gaEvents().length === 0);
    await load(false, '&ga4=' + id); check('opted out at load: Google never started', !w.dataLayer && !w.document.querySelector('script[src*="googletagmanager"]'));
    choose('granted'); await sleep(50); services.analytics.track('replay_clicked', { mode: 'quick' }); check('and stays off until the next load', !w.dataLayer);
  },
  async 'consent: events waiting for the API are discarded'() {              // the /events queue of PUBLIC MODE, with a fake network
    await fresh(); const { createHttpServices } = await w.eval("import('/js/services/http.js')"), sent = []; w.navigator.sendBeacon = (url) => { sent.push(url); return true; };
    const http = createHttpServices({ api: 'http://api.invalid', player: services.player, local: {}, flags: {}, fetchFn: () => Promise.reject(new Error('no network')), allowed: services.consent.allowed });
    http.sink('x', {}); http.flush(); check('allowed: sent', sent.length === 1); http.sink('x', {}); choose('denied'); http.flush(); check('opted out while waiting: not sent', sent.length === 1);
    choose('granted'); http.flush(); check('and not sent later either', sent.length === 1);
    http.sink('x', {}); forget(); http.flush(); choose('granted'); http.flush(); check('the choice deleted while waiting: not sent', sent.length === 1);
  },
  async 'consent: a deleted choice stops Google too'() {
    const id = 'G-TEST000000', off = () => w['ga-disable-' + id] === true;
    for (const signal of ['an event', 'storage', 'pageshow', 'visibilitychange', 'pagehide']) {
      await fresh(); choose('granted'); await load(false, '&ga4=' + id); await start('#btn-quick'); check(`before (${signal}): queued`, gaEvents().length > 0 && !off()); forget();
      if (signal === 'an event') services.analytics.track('replay_clicked', { mode: 'quick' }); else (signal === 'visibilitychange' ? w.document : w).dispatchEvent(new w.Event(signal));
      check(`  deleted, then ${signal}: switched off, the queue emptied`, off() && gaEvents().length === 0);
    }
    await load(false, '&ga4=' + id); await start('#btn-quick'); check('after a reload Google is never started', !w.dataLayer && !w.document.querySelector('script[src*="googletagmanager"]'));
  },
  async 'two tabs: whichever finishes first is official'() {
    for (const firstHere of [true, false]) {
      const label = firstHere ? 'this tab first' : 'the other tab first'; await fresh(); const other = await otherTab();
      const here = await start(), there = await other.start(); step(here, 'meter'); step(there, 'meter');
      check(`${label}: both start as official`, !here.practice && !there.practice && app.attempt.official && other.app.attempt.official);
      const [a, b] = firstHere ? [here, there] : [there, here];
      a.release(0.01, clock); await settled(); const kept = official().record.runId; step(a, 'done');
      check(`${label}: the loser plays on undisturbed`, b.phase === 'meter' && !b.paused && b.shots.length === 0);
      b.release(0.01, clock); step(b, 'done'); await until(() => app.screen === 'results' && other.app.screen === 'results', 'both results');
      const names = (n) => [services.analytics.recent().filter((e) => e.name === n), other.event(n)], [h, o] = names('game_completed'), [win, lose] = firstHere ? [h, o] : [o, h];
      check(`${label}: the first run is kept`, official().record.runId === kept && kept === a.decided.record.runId);
      check(`${label}: game_completed says official for the winner, practice for the loser`, win.length === 1 && lose.length === 1 && win[0].data.practice === false && lose[0].data.practice === true);
      const [dh, dn] = names('daily_completed'); check(`${label}: one daily_completed between them, from the winner`, (firstHere ? dh : dn).length === 1 && (firstHere ? dn : dh).length === 0);
      const text = (firstHere ? other.$ : $)('#res-context').textContent; check(`${label}: the loser's results say practice`, /Practice/.test(text), text);
      check(`${label}: the losing run itself is unchanged`, b.decided.stage === 0 && b.decided.shots.length === 1);
      (firstHere ? other.$ : $)('#res-again').click(); await sleep(50); const rep = (firstHere ? other.event('replay_clicked') : [event('replay_clicked')])[0]; check(`${label}: its replay is counted as practice`, rep && rep.data.practice === true);
      other.close();
    }
  },
  async 'two tabs: the loser quits instead'() {
    await fresh(); const other = await otherTab(), here = await start(), there = await other.start(); step(here, 'meter'); step(there, 'meter');
    there.release(0.01, clock); await settled(); quit();
    check('its abandon says practice, and no daily_abandoned', event('game_abandoned').data.practice === true && count('daily_abandoned') === 0); check('Home shows the kept result', /COMPLETED/.test($('#daily-kicker').textContent)); other.close();
  },
  async 'left in the first moments after release'() {                          // before the events' short wait is over
    await fresh(); const c = await start(); miss(c); await load(); check('daily_completed still sent, once', visits[0].events.filter((n) => n === 'daily_completed').length === 1, visits[0].events.join()); check('and saved', !!official());
  },
  async 'hidden, left, finished: one report between them'() {
    const hide = (on) => { Object.defineProperty(w.document, 'hidden', { configurable: true, get: () => on }); w.document.dispatchEvent(new w.Event('visibilitychange')); };
    const gone = (persisted = true) => w.dispatchEvent(new w.PageTransitionEvent('pagehide', { persisted })), daily = () => ['daily_completed', 'daily_official'].map((n) => services.analytics.recent().filter((e) => e.name === n).length).join();
    await fresh(); let c = await start(); miss(c); await sleep(20); check('nothing sent yet', daily() === '0,0'); hide(true); check('hidden 20 ms after release: sent at once', daily() === '1,1');
    check('and nothing shown', $('#toast').classList.contains('hidden') && !/MISSED|COMPLETED/.test($('#modal').textContent)); gone(); hide(false); hide(true); gone(); await settled(); hide(false);
    $('#m-resume').click(); step(c, 'done'); await until(() => app.screen === 'results', 'results'); check('hidden, left, back, finished: still one of each', daily() === '1,1' && count('game_completed') === 1 && count('game_abandoned') === 0);
    await fresh(); c = await start(); step(c, 'meter'); hide(true); gone(); check('before release: no Daily result reported', daily() === '0,0' && !official());
    // Started twice on this device (the player quit once, or another tab is playing): leaving must not guess who won
    await fresh(); c = await start(); step(c, 'meter'); quit(); await sleep(50); c = await start(); check('second start is still official', !c.practice && services.daily.contested(today())); miss(c); await sleep(20); hide(true); gone();
    check('hidden and left inside the wait: says nothing yet', daily() === '0,0' && !!official()); await settled(); check('the page survived: reported once the wait is over', daily() === '1,1');
  },
  async 'leaving in a race never claims the other run'() {
    // The other tab's result arrives just after this page is left; then the page comes back and finishes.
    await fresh(); const other = await otherTab(), here = await start(), there = await other.start(); step(here, 'meter'); step(there, 'meter');
    here.release(0.01, clock); await sleep(10); w.dispatchEvent(new w.PageTransitionEvent('pagehide', { persisted: true })); check('left: no claim', count('daily_completed') === 0);
    const s = stored(); s.daily[today()].record.runId = 'the-other-run'; put(s); await settled(); $('#m-resume').click(); step(here, 'done'); await until(() => app.screen === 'results', 'results');
    const names = services.analytics.recent().map((e) => e.name).filter((n) => /completed|official/.test(n)).join(); check('events: only game_completed, as practice', names === 'game_completed' && event('game_completed').data.practice === true, names); other.close();
  },
  async 'run ids: which run is the stored one'() {
    const other = (id) => ({ score: 5, makes: 5, total: 19, format: 'distance', stage: 5, stages: 19, distance: 20, mode: 'daily', record: id === 'no record' ? null : { runId: id, shots: [[1, 1]], format: 'distance' } });
    const seq = () => services.analytics.recent().filter((e) => /completed|official/.test(e.name)).map((e) => e.name + (e.name === 'game_completed' ? (e.data.practice ? ':practice' : ':official') : '')).join(' ');
    const WON = 'daily_completed daily_official game_completed:official', LOST = 'game_completed:practice';
    const play = async (mine, theirs, when) => {
      await fresh(); const c = await start(), submit = services.daily.submit; step(c, 'meter'); if (mine === null) services.daily.submit = (d, a, r) => { r.record.runId = null; return submit.call(services.daily, d, a, r); };
      const inject = () => put({ games: 1, daily: { [today()]: other(theirs) }, boards: { ['distance:' + today()]: { name: 'Other', score: 5, perfects: 0 } } });
      if (when === 'before') inject(); c.release(0.01, clock); await sleep(20); if (when === 'during') inject(); await settled(); if (when === 'after') inject(); step(c, 'done'); await until(() => app.screen === 'results', 'results'); await sleep(20); $('#btn-mute').click();
    };
    const theirs = () => official().stage === 5 && stored().boards['distance:' + today()].name === 'Other';
    await play('id', null, 'never'); check('no other run: official', seq() === WON && official().stage === 0, seq());
    for (const [label, mine, id] of [['both ids, different', 'id', 'X'], ['this run has no id', null, 'X'], ['the stored one has no id', 'id', null], ['the stored one has no record', 'id', 'no record'], ['neither has an id', null, null]]) {
      for (const when of ['before', 'during']) { await play(mine, id, when); check(`${label}, stored ${when === 'before' ? 'before release' : 'during the wait'}: it stands, this one is practice`, seq() === LOST && theirs(), `${seq()} / stage ${official().stage}`); }
      if (mine !== null) { await play(mine, id, 'after'); check(`${label}, replaced after the report: it stands, and game_completed says practice`, seq() === 'daily_completed daily_official ' + LOST && theirs(), seq()); }
    }
    await play(null, null, 'never'); check('this run has no id, nothing else stored: saved, but not claimed as official', !!official() && seq() === LOST, seq());
  },
  async 'left mid-run, restored, finished'() {
    await fresh(); const c = await start(); step(c, 'meter'); w.dispatchEvent(new w.PageTransitionEvent('pagehide', { persisted: true })); w.dispatchEvent(new w.PageTransitionEvent('pageshow', { persisted: true }));
    check('back in the same run, paused', c.paused && app.contest === c && !c.practice); $('#m-resume').click(); miss(c); step(c, 'done'); await until(() => app.screen === 'results', 'results');
    const names = services.analytics.recent().map((e) => e.name).filter((n) => /abandon|completed|started|official/.test(n)).join();
    check('events as documented in ANALYTICS.md', names === 'game_started,daily_started,game_abandoned,daily_abandoned,daily_completed,daily_official,game_completed', names);
  },
  async 'midnight UTC passes on the setup screen'() {
    const later = () => { const D = w.Date; w.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + 864e5); } static now() { return D.now() + 864e5; } }; };
    for (const [label, restored] of [['button', false], ['restored page', true]]) {
      await fresh(); let c = await start(); miss(c); step(c, 'done'); await until(() => app.screen === 'results', 'results'); $('#res-home').click(); await sleep(150); $('#btn-daily').click(); const day = today();   // the wait: going home steps the browser history back, a moment later
      check(`${label}: setup offers practice`, /PRACTICE/.test($('#btn-go .big').textContent)); later(); check(`${label}: it is the next day`, today() > day);
      if (restored) w.dispatchEvent(new w.PageTransitionEvent('pageshow', { persisted: true })); else $('#btn-go').click();
      await sleep(50); check(`${label}: shows the new Daily instead of starting it`, app.screen === 'setup' && !app.contest && /ENTER THE ARENA/.test($('#btn-go .big').textContent), app.screen);
      c = await start('#btn-go'); check(`${label}: which is official`, !c.practice && app.daily.date === today());
    }
  },
  async 'older 25-shot results and their leaderboard rows'() {
    await fresh(); const d = today(), run = (id, score, format) => ({ score, makes: score, total: format === 'distance' ? 19 : 25, format, stage: score, stages: 19, distance: 4, mode: 'daily', record: { runId: id, shots: [[1, 1]], format } });
    const row = (name) => ({ name, score: 1, perfects: 0 }), dist = 'distance:' + d;
    const both = async (mine, theirs, rowMine, rowTheirs) => { put({ games: 1, daily: { [d]: mine }, boards: rowMine ? { [dist]: row(rowMine) } : {}, tries: { [d]: 2 } }); await load(); put({ games: 1, daily: { [d]: theirs }, boards: rowTheirs ? { [dist]: row(rowTheirs) } : {}, tries: { [d]: 5 } }); $('#btn-mute').click(); return stored(); };
    let s = await both(run('old', 20, 'contest'), run('new', 3, 'distance'), '', 'New'); check('page has 25-shot, stored distance: distance stays', s.daily[d].record.runId === 'new' && s.boards[dist].name === 'New' && s.tries[d] === 5);
    s = await both(run('new', 3, 'distance'), run('old', 20, 'contest'), 'New', ''); check('page has distance, stored 25-shot: distance wins', s.daily[d].record.runId === 'new' && s.boards[dist].name === 'New');
    s = await both(run('a', 9, 'distance'), run('b', 3, 'distance'), 'Aaa', 'Bbb'); check('two distance runs: the stored one stands, with its row', s.daily[d].record.runId === 'b' && s.boards[dist].name === 'Bbb' && s.tries[d] === 5);
    s = await both(run('new', 3, 'distance'), { ...run('', 20, 'contest'), record: null }, 'New', ''); check('stored 25-shot from before run ids: distance still wins', s.daily[d].record.runId === 'new');
    put({ games: 1, daily: { [d]: { ...run('', 20, 'contest'), record: null } } }); await load(); check('and it still loads: shown in the history, today still playable', services.daily.history(d, 7).days.pop().score === 20 && !services.daily.myResult(d));
  },
  async 'watchdog: the ball never lands'() {
    await fresh(); let c = await start(); miss(c); c.balls.length = 0; step(c, 'finish'); check('locked miss stays a miss', c.makes === 0 && c.decided.makes === 0 && c.shots[0].tier === 'miss');
    await fresh(); c = await start(); for (let i = 0; i < 18; i++) { make(c); step(c, 'move'); }
    make(c); c.balls.length = 0; step(c, 'finish'); check('locked full court stays made', c.makes === 19 && c.finishExtra > 0 && official().completed && c.decided.makes === 19); await settled();
    check('one daily_completed', count('daily_completed') === 1);
    await fresh(); c = await start('#btn-quick'); make(c); c.balls.length = 0; step(c, 'settle'); check('Quick Play: still a miss, as before', c.makes === 0 && c.shots[0].tier === 'miss');
  },
  async 'Quick Play is not saved early'() {
    await fresh(); const c = await start('#btn-quick');
    for (let i = 0; i < 25; i++) { miss(c); if (c.decided) break; if (i < 24) { step(c, 'settle'); tick(c); } }
    check('25th ball in the air: not decided', c.shots.length === 24 && !c.decided); step(c, 'finish'); check('decided on landing', c.decided && c.decided.total === 25);
    check('no Daily result', !official() && count('daily_completed') === 0);
  },
};

// Which tests to run. Anything but a real part fails: a run that tested nothing must never read as a pass.
const all = Object.entries(tests), asked = new URLSearchParams(location.search).get('part') || '1/1', m = /^([1-9]\d*)\/([1-9]\d*)$/.exec(asked), part = m ? +m[1] : 0, parts = m ? +m[2] : 0;
const picked = part && part <= parts ? all.filter((_, i) => i % parts === part - 1) : []; let ran = 0;
if (location.port === '5173' || !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) check('not here: this test wipes the save. Run python3 serve.py 5199 and open it on that port', false);
else if (!picked.length) check(`?part=${asked} selects no tests: use 1/1 up to ${all.length}/${all.length}`, false);
else for (const [name, run] of picked) { line(`\n${name}`); const before = passed + failed; ran++; try { await run(); } catch (err) { check('ran to the end', false, err.stack || String(err)); } if (passed + failed === before) check('checked something', false); }
line(`\n${ran} of ${all.length} tests run${ran < all.length ? `, ${all.length - ran} NOT run: ${all.filter((t) => !picked.includes(t)).map(([n]) => n).join('; ')}` : ''}`);
document.getElementById('summary').textContent = `${failed ? `FAILED: ${failed} of ${passed + failed} checks` : `PASSED: ${passed} checks`}, ${ran} of ${all.length} tests run`;
document.title = failed ? 'FAILED' : 'PASSED';
