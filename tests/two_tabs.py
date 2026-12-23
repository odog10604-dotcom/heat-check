#!/usr/bin/env python3
"""Two real browser tabs on one save: consent, which run is official, leaving in a race, closing.

Start `python3 serve.py 5199`, then run `python3 tests/two_tabs.py`. Needs Google Chrome (CHROME=/path to override).
Options: address, DevTools port, then the sections to run (default: all). Run sections side by side with different ports.
It uses a throwaway browser profile, so no real save is touched, and blocks every address except localhost: it shows
what the game hands to Google's queue (dataLayer), never that Google received anything.
"""
import base64, json, os, shutil, socket, struct, subprocess, sys, tempfile, time, urllib.request

SECTIONS = ('consent', 'collide', 'order', 'race', 'leave', 'close')
wanted = sys.argv[3:] or list(SECTIONS)
if not set(wanted) <= set(SECTIONS): sys.exit(f'FAILED: no such section: {" ".join(x for x in wanted if x not in SECTIONS)} (there are {" ".join(SECTIONS)})')
BASE, PORT = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5199'), int(sys.argv[2]) if len(sys.argv) > 2 else 9777
CHROME = os.environ.get('CHROME', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
GA, KEY, CHOICE, tabs, passed, failed = 'G-TEST000000', 'heatcheck.v1', 'heatcheck.consent.v1', {}, 0, 0


def evaluate(target, expression):
    """One DevTools `Runtime.evaluate` over a bare WebSocket (standard library only)."""
    s = socket.create_connection(('127.0.0.1', PORT)); s.settimeout(30); f = s.makefile('rb')
    s.sendall((f'GET /devtools/page/{target} HTTP/1.1\r\nHost: 127.0.0.1:{PORT}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
               f'Sec-WebSocket-Key: {base64.b64encode(os.urandom(16)).decode()}\r\nSec-WebSocket-Version: 13\r\n\r\n').encode())
    while f.readline() != b'\r\n': pass
    m = json.dumps({'id': 1, 'method': 'Runtime.evaluate', 'params': {'expression': expression, 'returnByValue': True, 'awaitPromise': True}}).encode()
    mask = os.urandom(4); head = b'\x81' + (bytes([128 | len(m)]) if len(m) < 126 else b'\xfe' + struct.pack('>H', len(m)))
    s.sendall(head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(m)))
    f.read(1); n = f.read(1)[0] & 127
    n = struct.unpack('>H', f.read(2))[0] if n == 126 else struct.unpack('>Q', f.read(8))[0] if n == 127 else n
    reply = json.loads(f.read(n)); s.close()
    if 'exceptionDetails' in reply.get('result', {}): raise RuntimeError(json.dumps(reply['result']['exceptionDetails'])[:400])
    return reply['result']['result'].get('value')


def ev(tab, x): return evaluate(tabs[tab], x)


def wait(tab, x, what, limit=12):
    end = time.time() + limit
    while time.time() < end:
        try:
            if ev(tab, x) is True: return
        except Exception: pass   # the page is between two loads
        time.sleep(.05)
    raise SystemExit(f'timed out in tab {tab}: {what}')


def check(name, ok, detail=''):
    global passed, failed
    passed += bool(ok); failed += not ok
    print(('ok   ' if ok else 'FAIL ') + name + ('' if ok else f'  {detail}'), flush=True)


def opened(known): return [t['id'] for t in json.load(urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json')) if t['type'] == 'page' and t['id'] not in known]


def load(tab, query='', **save):
    """Load the game in a tab. With `save`, the stored save (and privacy choice, `analytics`) is replaced first."""
    if save:
        now = save.pop('analytics', None); ev(tab, f"localStorage.setItem('{KEY}',{json.dumps(json.dumps(save))});" + (f"localStorage.setItem('{CHOICE}','{now}')" if now else f"localStorage.removeItem('{CHOICE}');localStorage.removeItem('heatcheck.consent.set')"))
    where = '' if 'region=' in query else '&region=on'   # a US visitor
    for left in range(5, -1, -1):   # serve.py sometimes drops a request in the burst of modules: load again
        ev(tab, f"window.__old=1;setTimeout(()=>location.href='/?t={time.time()}{where}{query}',0);1")
        try: wait(tab, '!window.__old&&!!(window.__hcReady&&window.__app)', 'the game to load', 4); break
        except SystemExit:
            print(f'note the game did not load in tab {tab}, trying again')
            if not left: raise
    ev(tab, "import('/js/services/index.js').then(m=>{window.S=m.services;return S.consent.ready}).then(()=>1)")


STEP = "window.step=p=>{const c=__app.contest;window.T=window.T||performance.now();for(let i=0;i<4000&&c.phase!==p;i++){if(c.phase==='ready')c.input(T);T+=20;c.update(.02,T)}};"
SEEN = "JSON.stringify(S.analytics.recent().filter(e=>/^(game|daily)_(completed|official|abandoned)$/.test(e.name)).map(e=>e.name+(e.data.practice===undefined?'':e.data.practice?':practice':':official')))"
QUEUE = "S.analytics.track('replay_clicked',{mode:'quick'});1"
SENT = "Array.from(window.dataLayer||[]).map(a=>Array.from(a)).filter(a=>a[0]==='event').length"


def together(*jobs):
    """Run [(tab, ms, code)] at the same clock moment plus ms, in each tab's own process."""
    at = time.time() * 1000 + 250 + max(0, -min(ms for _, ms, _ in jobs))
    for t, ms, code in jobs: ev(t, f"setTimeout(()=>{{while(performance.timeOrigin+performance.now()<{at + ms});{code}}},Math.max(0,{at + ms}-Date.now()-15));1")
    time.sleep(max(0, at / 1000 - time.time()) + max(0, max(ms for _, ms, _ in jobs)) / 1000)


def chosen(tab): return ev(tab, f"localStorage.getItem('{CHOICE}')")
def kept(tab): return ev(tab, f"Object.values(JSON.parse(localStorage.getItem('{KEY}')).daily||{{}}).map(d=>d.record.runId).join()")


# The last thing heard from a page that leaves: what it had tracked, and which signal was the last. Written to a key of
# its own, and also spoken to the other tab. Added after the game's own listeners, so what they send is included.
SPY = "(()=>{const c=new BroadcastChannel('spy'),f=k=>{const m=JSON.stringify({last:k,events:JSON.parse(" + "%s" + ")});localStorage.setItem('spy',m);c.postMessage(m)};addEventListener('pagehide',()=>f('pagehide'));document.addEventListener('visibilitychange',()=>f('hidden'))})();1"


def official(tab):
    ev(tab, STEP + "document.querySelector('#btn-daily').click();document.querySelector('#btn-go').click()"); wait(tab, "!!__app.contest&&__app.screen==='play'", 'the run to start')
    ev(tab, "window.requestAnimationFrame=()=>0;step('meter')"); return ev(tab, '!__app.contest.practice')


profile = tempfile.mkdtemp()
browser = subprocess.Popen([CHROME, '--headless=new', '--no-first-run', '--mute-audio', '--disable-background-networking', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
                            '--process-per-tab', '--blink-settings=allowScriptsToCloseWindows=true', '--remote-allow-origins=*', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', f'--user-data-dir={profile}', f'--remote-debugging-port={PORT}',
                            '--window-size=500,900', BASE + '/'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(100):
        try: tabs['a'] = opened([])[0]; break
        except Exception: time.sleep(.1)
    wait('a', f"location.href.startsWith({json.dumps(BASE)})", 'the first tab')
    urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{PORT}/json/new?{BASE}/', method='PUT')); tabs['b'] = opened([tabs['a']])[0]; wait('b', f"location.href.startsWith({json.dumps(BASE)})", 'the second tab')

    ev('b', "window.HEARD=[];1")
    if 'consent' in wanted:
        # Consent, with the real buttons, in both directions
        for start, click, want in ((None, 'deny', 'denied'), ('granted', 'deny', 'denied'), ('denied', 'allow', 'granted')):
            load('a', '&privacy', games=1, analytics=start); load('b', '&ga4=' + GA); wait('a', "!!document.querySelector('#m-deny')", 'the privacy choice')
            ev('b', QUEUE); n = ev('b', SENT); ev('a', f"document.querySelector('#m-{click}').click()"); time.sleep(.5)
            ev('b', "document.querySelector('#btn-quick').click();document.querySelector('#btn-go').click()"); wait('b', "__app.screen==='play'", 'Quick Play')
            left, got = ev('b', SENT), chosen('b')   # events that were still waiting for Google are thrown away too
            check(f'consent {start} -> {want} in tab a: tab b had {n} events waiting, now {left}, and keeps the choice', left == 0 and got == want and (n > 0 or start == 'denied'), f'{n} {left} {got}')
            if want == 'denied': check("  Google's own switch is off in tab b", ev('b', f"window['ga-disable-{GA}']===true"))

        # The choice alone is deleted in tab a
        for start in ('granted', 'denied'):
            load('a', games=1, analytics=start); load('b', '&ga4=' + GA); ev('b', QUEUE); n = ev('b', SENT); ev('a', f"localStorage.removeItem('{CHOICE}');1"); time.sleep(.5)
            check(f'{start}, then deleted in tab a: tab b is off by itself, {n} waiting events thrown away', ev('b', 'S.consent.allowed()') is False and ev('b', SENT) == 0 and (n > 0) == (start == 'granted') and (start == 'denied' or ev('b', f"window['ga-disable-{GA}']===true")))
            ev('b', "document.querySelector('#btn-mute').click();1"); load('a'); load('b')
            check('  and in both tabs after a save and a reload', all(ev(t, 'S.consent.allowed()') is False for t in 'ab') and chosen('b') is None)

    if 'collide' in wanted:
        # A click in one tab while the other saves the game or clicks too, n ms apart (negative: the other goes first).
        GAPS = (-25, -15, -10, -5, -2, 0, 2, 5, 10, 15, 20, 25); BTN = {'denied': "document.querySelector('#m-deny').click()", 'granted': "document.querySelector('#m-allow').click()"}
        for want, was in (('denied', 'granted'), ('granted', 'denied')):
            lost = []
            for gap in GAPS:
                load('a', '&privacy', games=1, analytics=was); load('b'); wait('a', "!!document.querySelector('#m-deny')", 'the privacy choice')
                together(('a', 0, BTN[want]), ('b', gap, "document.querySelector('#btn-mute').click()")); time.sleep(.5)
                if not (chosen('b') == want and ev('b', 'S.consent.analytics') == want and ev('b', f"JSON.parse(localStorage.getItem('{KEY}')).muted") is True): lost.append(gap)
            check(f'{was} -> {want} while the other tab saves, at {GAPS} ms: the click and the save are both kept', not lost, f'lost at {lost}')
            wrong = []
            for gap in GAPS:   # b clicks the opposite; both pages started from the same old choice
                load('a', '&privacy', games=1, analytics=was); load('b', '&privacy')
                for t in 'ab': wait(t, "!!document.querySelector('#m-deny')", 'the privacy choice')
                together(('a', 0, BTN[want]), ('b', gap, BTN[was])); time.sleep(.6); last = was if gap > 0 else want
                got = chosen('b'); wait('a', '!!window.__app', 'tab a'); wait('b', '!!window.__app', 'tab b')
                if got not in (want, was) or (abs(gap) >= 25 and got != last): wrong.append((gap, got))
                for t in 'ab':
                    if ev(t, "import('/js/services/index.js').then(m=>m.services.consent.analytics)") != got: wrong.append((gap, 'tabs disagree'))
            check(f'a clicks {want}, b clicks {was}, at {GAPS} ms: one of the two clicks stands and both tabs agree (the later one, from 25 ms)', not wrong, wrong)

    if 'order' in wanted:
        # Both start as official; one finishes, then the other, which stays open throughout
        for first, last in ('ab', 'ba'):
            load('a', games=1); load('b')
            check(f'{first} then {last}: both start as official', official('a') and official('b'))
            for t in (first, last): ev(t, "__app.contest.release(.01);step('done')"); wait(t, "__app.screen==='results'", 'results')
            w, l, line = json.loads(ev(first, SEEN)), json.loads(ev(last, SEEN)), ev(last, "document.querySelector('#res-context').textContent")
            check(f'{first} then {last}: the first is official', sorted(w) == ['daily_completed', 'daily_official', 'game_completed:official'], w)
            check(f'{first} then {last}: the second is practice, on screen and in game_completed', l == ['game_completed:practice'] and 'Practice' in line, f'{l} {line}')

    if 'race' in wanted:
        # Released in both tabs at (nearly) the same moment. Client storage can't lock across tabs, so this measures, and
        # checks only what must always hold: one run is kept. The counts are printed for the record.
        doubled = 0; gaps = (0, 0, 0, 0, 0, 1, 1, 2, 2, 5, 5, 30)
        for gap in gaps:
            load('a', games=1); load('b'); official('a'); official('b'); at = time.time() * 1000 + 300
            for t, late in (('a', 0), ('b', gap)): ev(t, f"setTimeout(()=>{{while(performance.timeOrigin+performance.now()<{at + late});__app.contest.release(.01);step('done')}},Math.max(0,{at + late}-Date.now()-15));1")
            for t in 'ab': wait(t, "__app.screen==='results'", 'results')
            both = [json.loads(ev(t, SEEN)) for t in 'ab']; flat = both[0] + both[1]
            kept = ev('a', f"Object.values(JSON.parse(localStorage.getItem('{KEY}')).daily).map(d=>d.record.runId).join()"); ids = [ev(t, '__app.contest.decided.record.runId') for t in 'ab']
            clean = flat.count('daily_completed') == 1 and flat.count('game_completed:official') == 1 and flat.count('game_completed:practice') == 1
            doubled += not clean; check(f'released {gap} ms apart: one run kept' + ('' if clean else f'  (labels doubled: {both})'), kept in ids, f'{kept} {ids}')
        print(f'note simultaneous releases with doubled or missing labels: {doubled} of {len(gaps)}')

    LABELS = "JSON.stringify(S.analytics.recent().filter(e=>/completed$|abandoned$/.test(e.name)).map(e=>e.name+(e.data.practice===undefined?'':e.data.practice?':practice':':official')))"
    if 'leave' in wanted:
        # Both tabs release in a race and tab a leaves at once. b n ms after a (negative: before). Never may both, or the wrong one, claim the day.
        for way, code in (('stays', ''), ('navigates', "location.href='/tests/daily-lock.html?part=0/0'"), ('reloads', 'location.reload()'), ('goes back', 'history.go(-2)')):
            bad, silent, n, wins = [], 0, 0, {'a': 0, 'b': 0}
            for gap in (-30, -12, -8, -3, 0, 0, 3, 5, 8, 12, 30):
                if way == 'goes back': ev('a', "window.__app=0;location.href='/tests/daily-lock.html?part=0/0';1"); wait('a', "!window.__app&&document.title==='FAILED'", 'another page')
                load('a', games=1); load('b'); official('a'); official('b'); ev('a', "localStorage.removeItem('spy');" + SPY % LABELS); ev('a', "sessionStorage.id=__app.contest.runId;1"); mine, theirs = ev('a', '__app.contest.runId'), ev('b', '__app.contest.runId')
                together(('a', 0, '__app.contest.release(.01);' + code), ('b', gap, '__app.contest.release(.01)')); time.sleep(.8)
                ev('b', "step('done');1"); wait('b', "__app.screen==='results'", 'results')
                if way == 'stays': ev('a', "step('done');1"); wait('a', "__app.screen==='results'", 'results'); A = json.loads(ev('a', LABELS))
                else: A = json.loads(ev('b', "localStorage.getItem('spy')"))['events']
                B, k = json.loads(ev('b', LABELS)), kept('b'); n += 1; win = 'a' if k == mine else 'b' if k == theirs else '?'
                claims = [t for t, e in (('a', A), ('b', B)) if 'daily_completed' in e]
                if win == '?' or any(t != win for t in claims) or A.count('daily_completed') > 1 or B.count('daily_completed') > 1 or ('game_completed:official' in B) != (win == 'b'): bad.append((gap, win, A, B))
                else: wins[win] += 1; silent += not claims
            check(f'race, tab a {way}: {n} trials, one run kept (a {wins["a"]}, b {wins["b"]}), no false claim', not bad, bad)
            print(f'note race, tab a {way}: the winner sent no daily_completed in {silent} of {n}')

    if 'close' in wanted:
        # One tab, one run. The result must always be kept; the event is best effort and only counted. Never twice.
        for way, code in (('closes itself', 'window.close()'), ('reloads', 'location.reload()'), ('navigates', "location.href='/tests/daily-lock.html?part=0/0'")):
            sent = {}
            for ms in (0, 25, 50, 100, 150, 250, 400):
                for _ in range(3 if way == 'closes itself' else 1):
                    load('a', games=1); ev('b', "window.HEARD=[];window.EAR=window.EAR||new BroadcastChannel('spy');EAR.onmessage=e=>HEARD.push(e.data);1")
                    official('a'); ev('a', "localStorage.removeItem('spy');" + SPY % LABELS); old = tabs['a']
                    ev('a', f"__app.contest.release(.01);setTimeout(()=>{{{code}}},{ms});1"); time.sleep(ms / 1000 + .5)
                    heard = [json.loads(x) for x in ev('b', "HEARD.concat(localStorage.getItem('spy')||[])")]; most = max([h['events'].count('daily_completed') for h in heard] or [0]); sent.setdefault(ms, []).append(most)
                    if not kept('b') or most > 1: check(f'{way} {ms} ms after release: result kept, at most one event', False, heard)
                    if way == 'closes itself':
                        if old in opened([]): check('the tab really closed', False)
                        urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{PORT}/json/new?{BASE}/', method='PUT')); time.sleep(.2); tabs['a'] = opened([tabs['b']])[0]; wait('a', f"location.href.startsWith({json.dumps(BASE)})", 'a new tab')
            check(f'{way}: result kept and never two events', all(x <= 1 for v in sent.values() for x in v))
            print(f'note {way}, daily_completed sent (ms after release: sent/tried): ' + ', '.join(f'{ms}: {sum(v)}/{len(v)}' for ms, v in sent.items()))
finally:
    browser.terminate(); browser.wait(); shutil.rmtree(profile, ignore_errors=True)   # the throwaway profile made above
skipped = [x for x in SECTIONS if x not in wanted]
print(f'{"FAILED" if failed or not passed else "PASSED"}: {passed} ok, {failed} failed; sections run: {" ".join(wanted)}' + (f'; NOT run: {" ".join(skipped)}' if skipped else '')); sys.exit(1 if failed or not passed else 0)
