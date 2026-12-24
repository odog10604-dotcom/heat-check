#!/usr/bin/python3 -I
"""Save a fixed set of read-only Google Analytics 4 reports as private CSV files for the Growth Analyst.

    /usr/bin/python3 -I tools/ga4_export.py setup --property 123456789   create the private folders and config
    /usr/bin/python3 -I tools/ga4_export.py import-key ~/Downloads/x.json   key file -> Keychain, then delete the file
    /usr/bin/python3 -I tools/ga4_export.py plan                         print every request; no key, no network
    /usr/bin/python3 -I tools/ga4_export.py check                        compare registered custom definitions with EXPECTED
    /usr/bin/python3 -I tools/ga4_export.py export [--days 28] [--end YYYY-MM-DD]
    /usr/bin/python3 -I tools/ga4_export.py status                       what is set up (never reads the key)
    /usr/bin/python3 -I tools/ga4_export.py remove-key                   delete the key from the Keychain

How it stays safe:
  - The service-account key lives only in the macOS login Keychain, saved with no trusted applications, so macOS asks
    before every read. Click Allow, never "Always Allow". The key is passed between programs through pipes: never on a
    command line, in a temporary file, in an environment variable or in any output.
  - Tokens are requested for `analytics.readonly` only and kept in memory. The real limit is the account's role in GA4:
    it must be Viewer on this one property and have no Google Cloud roles.
  - `call()` can reach three addresses: Google's token endpoint, this property's runReport and its metadata. No redirects.
  - Requests are fixed in REPORTS. Nothing here takes a query from outside.
  - Everything is written under ~/heatcheck-private, readable by this user only. The GitHub repository is public:
    never put exports, reports or the config in it.

Standard library and tools that ship with macOS only. Tests: /usr/bin/python3 -I tests/test_ga4_export.py
"""
import argparse
import base64
import csv
import datetime as dt
import json
import os
import pwd
import re
import shutil
import ssl
import stat
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

PRIVATE = os.path.join(pwd.getpwuid(os.getuid()).pw_dir, 'heatcheck-private')
SERVICE, ACCOUNT = 'heatcheck-ga4-reader', 'growth-analyst'
KEYCHAIN = []                       # [] = the login keychain; tests point this at a throwaway one
TRUSTED_APP = '""'                  # "" = no trusted applications, so macOS asks on every read
SECURITY, OPENSSL = '/usr/bin/security', '/usr/bin/openssl'
CLEAN_ENV = {'PATH': '/usr/bin:/bin', 'HOME': os.path.dirname(PRIVATE)}

SCOPE = 'https://www.googleapis.com/auth/analytics.readonly'
TOKEN_URL = 'https://oauth2.googleapis.com/token'
API = 'https://analyticsdata.googleapis.com/v1beta/properties/'
ALLOWED_URL = re.compile(r'https://oauth2\.googleapis\.com/token|https://analyticsdata\.googleapis\.com/v1beta/properties/\d{5,15}(:runReport|/metadata)')
HOST = 'www.gameheatcheck.com'
PAGE = 10000                        # rows per request


class Stop(Exception):
    """A problem to explain to the owner in one message, without a traceback."""


# ------------------------------------------------------------------ custom definitions this project expects in GA4
# parameter -> display name. All event-scoped. docs/ANALYTICS.md explains them; the tests check both against ga4.js.
EXPECTED = {
    'dimension': {
        'run_type': 'Run type', 'format': 'Game format', 'mode': 'Game mode', 'daily_date': 'Daily date',
        'daily_stage_reached': 'Daily stage reached', 'daily_full_court_made': 'Daily full court made',
        'new_personal_best': 'New personal best', 'already_played': 'Daily already played', 'entry': 'Game entry',
        'game_number': 'Game number in visit', 'reason': 'Abandon reason', 'shots': 'Shots taken',
        'previous_run_type': 'Previous run type', 'app_build': 'App build', 'map': 'Court map',
        'heat_level_reached': 'Heat level reached', 'milestone': 'Dark Horse milestone', 'where': 'Error location',
    },
    'metric': {
        'daily_distance_reached': 'Daily distance reached', 'score': 'Game score', 'makes': 'Shots made',
        'duration_seconds': 'Game duration',
    },
}

# ------------------------------------------------------------------ the reports
# Dimensions and metrics starting with "c:" / "avg:" are custom definitions; a report that needs an unregistered one is
# skipped and listed in the manifest. `where` is an exact match on dimensions. span: one range covering both periods.
AUDIENCE = ['activeUsers', 'newUsers', 'sessions', 'engagedSessions', 'engagementRate', 'averageSessionDuration', 'userEngagementDuration']
COUNTS = ['eventCount', 'totalUsers']
GAMES = ['game_started', 'game_completed', 'game_abandoned']
DAILY = ['daily_viewed', 'daily_started', 'daily_completed', 'daily_abandoned']


def report(name, about, dims, metrics, events=None, where=None, span=False, any_host=False):
    return {'name': name, 'about': about, 'dims': dims, 'metrics': metrics, 'events': events, 'where': where or {}, 'span': span, 'any_host': any_host}


REPORTS = [
    report('hosts', 'Traffic by site address. The only report not limited to the live site: shows what the others leave out.', ['hostName'], ['activeUsers', 'sessions', 'eventCount'], any_host=True),
    report('overview', 'Users, sessions and engagement for each period.', [], ['totalUsers', 'sessionsPerUser', 'screenPageViews'] + AUDIENCE),
    report('by_date', 'The same by day (property time zone), both periods.', ['date'], AUDIENCE, span=True),
    report('channels', 'Sessions by channel.', ['sessionDefaultChannelGroup'], AUDIENCE),
    report('sources', 'Sessions by source, medium and campaign. Share links are campaign daily / quick.', ['sessionSource', 'sessionMedium', 'sessionCampaignName'], AUDIENCE),
    report('new_vs_returning', 'New and returning users. Browsers, not people.', ['newVsReturning'], AUDIENCE),
    report('devices', 'Device type and operating system.', ['deviceCategory', 'operatingSystem'], AUDIENCE),
    report('countries', 'Country. From Dec 23, 2026, outside the US only people who pressed ALLOW are counted: do not compare countries, or dates before and after.', ['country'], AUDIENCE),
    report('events', 'Every event: how often, and by how many users.', ['eventName'], COUNTS),
    report('games', 'Quick Play against Daily Distance: starts, completions, abandons.', ['eventName', 'c:run_type', 'c:format'], COUNTS, GAMES),
    report('games_by_build', 'The same by app build, to separate periods with different tracking rules.', ['c:app_build', 'eventName', 'c:run_type'], COUNTS, GAMES),
    report('games_by_device', 'The same by device type.', ['deviceCategory', 'eventName', 'c:run_type'], COUNTS, GAMES),
    report('daily_funnel', 'Official Daily: viewed, started, completed, abandoned, plus the warm-up. daily_full_court_made also counts practice and warm-up runs.', ['eventName'], COUNTS, DAILY + ['daily_warmup_started', 'daily_warmup_to_official', 'daily_full_court_made']),
    report('daily_by_date', 'The Daily funnel by daily_date (UTC). Use totalUsers of daily_completed for players per day.', ['c:daily_date', 'eventName'], COUNTS, DAILY, span=True),
    report('daily_stages', 'Stage an official run ended on. Unbeaten runs: the stage that was missed.', ['c:daily_stage_reached', 'c:daily_full_court_made'], COUNTS, ['daily_completed']),
    report('daily_averages', 'Official runs: average distance (feet), stages made and seconds.', [], ['eventCount', 'totalUsers', 'avg:daily_distance_reached', 'avg:makes', 'avg:duration_seconds'], ['daily_completed']),
    report('daily_abandons', 'Where and how official runs were given up.', ['c:daily_stage_reached', 'c:reason'], COUNTS, ['daily_abandoned']),
    report('quick_averages', 'Quick Play: average score (of 30), makes (of 25) and seconds.', [], ['eventCount', 'totalUsers', 'avg:score', 'avg:makes', 'avg:duration_seconds'], ['game_completed'], {'c:run_type': 'quick'}),
    report('quick_abandons', 'Quick Play: shots taken before giving up, and how.', ['c:shots', 'c:reason'], COUNTS, ['game_abandoned'], {'c:run_type': 'quick'}),
    report('dark_horse', 'Progress toward the Dark Horse unlock (best makes crossing 5, 10, 15, 20).', ['c:milestone'], COUNTS, ['dark_horse_progress']),
    report('characters', "Games started by character (GA4's built-in dimension: mostly \"(not set)\" means it is not filled).", ['character'], COUNTS, ['game_started']),
    report('share_methods', "Share steps by method (GA4's built-in dimension). Opens and attempts, not proof of posting.", ['method'], COUNTS, ['share_clicked']),
]
RETENTION = 'First-visit cohorts, one per day, and how many were active 0 to 7 days later. Visitors, not players. Add cohorts up before dividing.'
COHORTS_PER_REQUEST = 10


def api_name(field):
    kind, _, param = field.rpartition(':')
    return {'': param, 'c': 'customEvent:' + param, 'avg': 'averageCustomEvent:' + param}[kind]


def column(field):
    return field.replace('avg:', 'avg_').replace('c:', '')


def exactly(name, value):
    return {'filter': {'fieldName': api_name(name), 'stringFilter': {'matchType': 'EXACT', 'value': value}}}


def live_site():
    return exactly('hostName', HOST)


def periods(end, days):
    day = dt.timedelta(days=1)
    start = end - (days - 1) * day
    return {'current': (start, end), 'previous': (start - days * day, start - day)}


def body_for(r, spans):
    parts = [] if r['any_host'] else [live_site()]
    if r['events']:
        parts.append({'filter': {'fieldName': 'eventName', 'inListFilter': {'values': r['events']}}})
    parts += [exactly(k, v) for k, v in r['where'].items()]
    if r['span']:
        ranges = [{'startDate': str(spans['previous'][0]), 'endDate': str(spans['current'][1])}]
    else:
        ranges = [{'name': n, 'startDate': str(a), 'endDate': str(b)} for n, (a, b) in spans.items()]
    body = {'dateRanges': ranges, 'dimensions': [{'name': api_name(d)} for d in r['dims']], 'metrics': [{'name': api_name(m)} for m in r['metrics']],
            'limit': str(PAGE), 'returnPropertyQuota': True}
    if parts:
        body['dimensionFilter'] = {'andGroup': {'expressions': parts}}
    if r['span']:
        body['orderBys'] = [{'dimension': {'dimensionName': api_name(r['dims'][0])}}]
    return body


def retention_bodies(end, days):
    """One cohort per day; only days whose 7-day window is already complete."""
    last = end - dt.timedelta(days=7)
    dates = [str(last - dt.timedelta(days=n)) for n in reversed(range(days))]
    for i in range(0, len(dates), COHORTS_PER_REQUEST):
        yield {'cohortSpec': {'cohorts': [{'name': 'first_' + d, 'dimension': 'firstSessionDate', 'dateRange': {'startDate': d, 'endDate': d}} for d in dates[i:i + COHORTS_PER_REQUEST]],
                              'cohortsRange': {'granularity': 'DAILY', 'startOffset': 0, 'endOffset': 7}},
               'dimensions': [{'name': 'cohort'}, {'name': 'cohortNthDay'}], 'metrics': [{'name': 'cohortActiveUsers'}, {'name': 'cohortTotalUsers'}],
               'dimensionFilter': live_site(), 'limit': str(PAGE), 'returnPropertyQuota': True}


# ------------------------------------------------------------------ the key: file -> Keychain -> signature
def run(args, **kw):
    return subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=CLEAN_ENV, **kw)


def pem(body):
    lines = [body[i:i + 64] for i in range(0, len(body), 64)]
    return '\n'.join(['-----BEGIN PRIVATE KEY-----', *lines, '-----END PRIVATE KEY-----', '']).encode()


def parse_key(raw):
    """A service-account JSON file -> 'email:key id:key body'. Its URLs are ignored: ours are fixed. Errors never quote it."""
    try:
        d = json.loads(raw)
        email, key_id, key = d['client_email'], d['private_key_id'], d['private_key']
        body = ''.join(re.fullmatch(r'\s*-----BEGIN PRIVATE KEY-----(.+)-----END PRIVATE KEY-----\s*', key, re.S).group(1).split())
        good = d['type'] == 'service_account' and re.fullmatch(r'[a-z0-9.-]+@[a-z0-9.-]+\.iam\.gserviceaccount\.com', email) \
            and re.fullmatch(r'[0-9a-f]{8,64}', key_id) and re.fullmatch(r'[A-Za-z0-9+/]{800,3000}={0,2}', body)
    except Exception:
        good = False
    if not good:
        raise Stop('That is not a Google service-account key file (JSON).')
    return f'{email}:{key_id}:{body}'


def key_exists():
    return run([SECURITY, 'find-generic-password', '-s', SERVICE, '-a', ACCOUNT, *KEYCHAIN]).returncode == 0   # no -w: never reads the key


def store_key(secret):
    # `security -i` takes the command on stdin, so the key never shows up in the process list
    where = ''.join(f' "{k}"' for k in KEYCHAIN)
    run([SECURITY, '-i'], input=f'add-generic-password -s {SERVICE} -a {ACCOUNT} -T {TRUSTED_APP} -w {secret}{where}\n'.encode())
    if not key_exists():
        raise Stop('The Keychain did not accept the key.')


def load_key():
    if not key_exists():
        raise Stop('There is no key in the Keychain yet. See "import-key" (docs/ANALYTICS.md, "Reading GA4 data").')
    print('macOS will ask to use the key: enter your Mac password and click Allow (not "Always Allow").', file=sys.stderr)
    try:
        r = run([SECURITY, 'find-generic-password', '-s', SERVICE, '-a', ACCOUNT, '-w', *KEYCHAIN], timeout=180)
    except subprocess.TimeoutExpired:
        raise Stop('Nobody answered the Keychain question.') from None
    if r.returncode or r.stdout.count(b':') != 2:
        raise Stop('The Keychain did not release the key (denied, or the item is damaged).')
    return r.stdout.decode().strip()


def delete_key():
    run([SECURITY, 'delete-generic-password', '-s', SERVICE, '-a', ACCOUNT, *KEYCHAIN])
    return not key_exists()


def sign(data, body):
    """RS256. The key goes in on stdin and the data on another pipe, so neither touches the disk."""
    rd, wr = os.pipe()
    try:
        os.write(wr, data)
        os.close(wr)
        r = run([OPENSSL, 'dgst', '-sha256', '-sign', '/dev/stdin', f'/dev/fd/{rd}'], input=pem(body), pass_fds=(rd,))
    finally:
        os.close(rd)
    if r.returncode or not r.stdout:
        raise Stop('The key could not be used to sign a request.')
    return r.stdout


def import_key(path):
    path = os.path.abspath(os.path.expanduser(path))
    done = False
    try:
        try:
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
        except OSError as e:
            raise Stop(f'Could not open the key file: {e.strerror}.') from None
        with os.fdopen(fd, 'rb') as f:
            info = os.fstat(f.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > 20000:
                raise Stop('The key file must be an ordinary small file, with no other links to it.')
            secret = parse_key(f.read())
        if key_exists():
            raise Stop('A key is already stored. Run remove-key first, then import again.')
        sign(b'test', secret.split(':')[2])
        store_key(secret)
        try:
            ok = load_key() == secret          # also shows the owner the question every export will ask
        except BaseException:
            delete_key()
            raise
        if not ok:
            delete_key()
            raise Stop('The stored key did not match the file, so it was removed from the Keychain.')
        os.remove(path)                        # deleted, not moved to the Trash
        done = not os.path.lexists(path)
    finally:
        if not done and os.path.lexists(path):
            print(f'\n*** THE KEY FILE IS STILL ON DISK: {path}\n*** Fix the problem and import again, or delete it and revoke the key in Google Cloud.', file=sys.stderr)
    folder, key_id, copies = os.path.dirname(path), secret.split(':')[1].encode(), []
    for name in os.listdir(folder):
        p = os.path.join(folder, name)
        if name.lower().endswith('.json') and os.path.isfile(p) and os.path.getsize(p) < 20000:
            with open(p, 'rb') as f:
                if key_id in f.read():
                    copies.append(p)
    print(f'Key for {secret.split(":")[0]} is in the Keychain. The file has been deleted.')
    if copies:
        raise Stop('OTHER COPIES of this key are still on disk. Delete them:\n  ' + '\n  '.join(copies))


# ------------------------------------------------------------------ Google
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


def send(request):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect, urllib.request.HTTPSHandler(context=ssl.create_default_context()))
    with opener.open(request, timeout=60) as r:
        return r.read()


def call(url, data=None, token=None, form=False):
    if not ALLOWED_URL.fullmatch(url):
        raise Stop('Blocked: this script may only call the token, runReport and metadata addresses.')
    headers = {'Content-Type': 'application/x-www-form-urlencoded' if form else 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    payload = None if data is None else (urllib.parse.urlencode(data) if form else json.dumps(data)).encode()
    for attempt in (1, 2):
        try:
            return json.loads(send(urllib.request.Request(url, data=payload, headers=headers)))
        except urllib.error.HTTPError as e:
            if e.code in (500, 503) and attempt == 1:
                time.sleep(3)
                continue
            raise Stop(explain(e.code, e.read())) from None
        except (urllib.error.URLError, OSError) as e:
            raise Stop(f'Could not reach Google: {getattr(e, "reason", e)}') from None


def explain(code, raw):
    try:
        err = json.loads(raw).get('error')
        text = err.get('message', '') if isinstance(err, dict) else f"{err}: {json.loads(raw).get('error_description', '')}"
    except Exception:
        text = ''
    hint = {403: '\nCheck that the Google Analytics Data API is enabled in the project, and that the service account is a Viewer on this property.',
            429: '\nThe GA4 quota is used up. Try again in an hour.'}.get(code, '')
    return f'Google answered {code}. {clean(text, 400)}{hint}'


def get_token(secret):
    email, key_id, body = secret.split(':')
    b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b'=')
    now = int(time.time())
    claim = {'iss': email, 'scope': SCOPE, 'aud': TOKEN_URL, 'iat': now, 'exp': now + 300}
    unsigned = b64(json.dumps({'alg': 'RS256', 'typ': 'JWT', 'kid': key_id}).encode()) + b'.' + b64(json.dumps(claim).encode())
    assertion = (unsigned + b'.' + b64(sign(unsigned, body))).decode()
    return call(TOKEN_URL, {'grant_type': 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion': assertion}, form=True)['access_token']


def fetch(prop, body, token):
    """All pages of one report -> (header names, rows, metadata, quota)."""
    rows, first = [], None
    while True:
        page = call(f'{API}{prop}:runReport', {**body, 'offset': str(len(rows))}, token)
        first = first or page
        got = page.get('rows', [])
        rows += [[v.get('value', '') for v in r.get('dimensionValues', [])] + [v.get('value', '') for v in r.get('metricValues', [])] for r in got]
        if not got or len(rows) >= page.get('rowCount', 0):
            break
    header = [h['name'] for h in first.get('dimensionHeaders', [])] + [h['name'] for h in first.get('metricHeaders', [])]
    return header, rows, first.get('metadata', {}), page.get('propertyQuota', {})


# ------------------------------------------------------------------ custom definitions
def registered(metadata):
    """GA4's metadata -> {'dimension': {parameter: display name}, 'metric': {...}, 'other': [...]} for custom definitions."""
    out = {'dimension': {}, 'metric': {}, 'other': []}
    for kind, items in (('dimension', metadata.get('dimensions', [])), ('metric', metadata.get('metrics', []))):
        for m in items:
            if not m.get('customDefinition'):
                continue
            scope, _, param = m.get('apiName', '').partition(':')
            if scope == 'customEvent':
                out[kind][clean(param)] = clean(m.get('uiName', ''))
            elif scope not in ('averageCustomEvent', 'countCustomEvent'):
                out['other'].append(clean(m.get('apiName', '')))
    return out


def compare(reg):
    out = {'missing': [], 'unexpected': [], 'wrong_kind': [], 'different_name': []}
    for kind, other in (('dimension', 'metric'), ('metric', 'dimension')):
        for param, name in EXPECTED[kind].items():
            if param in reg[kind]:
                if reg[kind][param] != name:
                    out['different_name'].append(f'{param}: "{reg[kind][param]}" in GA4, "{name}" in our list')
            elif param in reg[other]:
                out['wrong_kind'].append(f'{param}: a {other} in GA4, a {kind} in our list')
            else:
                out['missing'].append(f'{param} ({kind})')
        out['unexpected'] += [f'{p} ({kind})' for p in reg[kind] if p not in EXPECTED['dimension'] and p not in EXPECTED['metric']]
    out['unexpected'] += reg['other']
    return out


def lacks(r, reg):
    """The custom fields a report needs that GA4 doesn't have."""
    need = [(f[2:], 'dimension') for f in [*r['dims'], *r['where']] if f.startswith('c:')] + [(f[4:], 'metric') for f in r['metrics'] if f.startswith('avg:')]
    return [f'{p} ({k})' for p, k in need if p not in reg[k]]


# ------------------------------------------------------------------ files
def clean(value, limit=200):
    """Text from GA4 can be written by anyone (campaign names, referrers): one line, printable, short."""
    return ''.join(c if c.isprintable() else ' ' for c in str(value))[:limit]


def cell(value):
    v = clean(value)
    return "'" + v if v[:1] in ('=', '+', '-', '@') else v      # never a formula if opened in a spreadsheet


def write_csv(path, header, rows, dims):
    with open(path, 'x', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows([[cell(v) if i < dims else clean(v) for i, v in enumerate(row)] for row in rows])


def private_dir(*parts):
    path = os.path.join(PRIVATE, *parts)
    os.makedirs(path, mode=0o700, exist_ok=True)
    info = os.lstat(path)
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise Stop(f'{path} must be a real folder that only you can open (drwx------).')
    return path


def config():
    try:
        with open(os.path.join(PRIVATE, 'ga4.json'), encoding='utf-8') as f:
            prop = json.load(f)['property_id']
    except FileNotFoundError:
        raise Stop('Not set up yet. Run: setup --property <numeric property ID>') from None
    except (ValueError, KeyError, TypeError):
        prop = ''
    return check_property(prop)


def check_property(prop):
    if not re.fullmatch(r'\d{5,15}', str(prop)):
        raise Stop('The property ID is a plain number (GA4 > Admin > Property details), not the G-... measurement ID.')
    return str(prop)


def quality(meta):
    notes = []
    if meta.get('samplingMetadatas'):
        notes.append('SAMPLED: numbers are estimates')
    if meta.get('dataLossFromOtherRow'):
        notes.append('some values are folded into "(other)"')
    if meta.get('subjectToThresholding'):
        notes.append('small groups may be hidden by Google')
    for r in meta.get('dataTruncationReasons') or []:
        r = r if isinstance(r, dict) else {}
        why = [r.get('dataTruncationMessage') or str(r.get('dataTruncationType', '')).replace('DATA_TRUNCATION_TYPE_', '') or 'no reason given']
        if r.get('dataTruncationDate'):
            why.append('before ' + str(r['dataTruncationDate']))
        why += [f"{d.get('startDate')} to {d.get('endDate')}" for d in r.get('dataTruncationDateRanges') or [] if isinstance(d, dict)]
        notes.append('data is truncated: ' + clean('; '.join(why), 400))
    if meta.get('emptyReason'):
        notes.append('empty: ' + clean(meta['emptyReason']))
    return notes


def export(prop, token, end, days, now):
    folder = private_dir('exports')
    reg = registered(call(f'{API}{prop}/metadata', token=token))
    spans, name = periods(end, days), now.strftime('%Y-%m-%d_%H%M%S')
    partial, final = os.path.join(folder, '.partial-' + name), os.path.join(folder, name)
    manifest = {
        'schema': 1, 'generated_utc': now.strftime('%Y-%m-%dT%H:%M:%SZ'), 'complete': True,
        'periods': {n: {'start': str(a), 'end': str(b)} for n, (a, b) in spans.items()},
        'property_time_zone': None, 'filter': f'hostName = {HOST}, in every report except hosts',
        'notes': ['A row with a zero count is left out by GA4, so a missing row means none.',
                  'totalUsers and activeUsers cannot be added up across rows: one user can be in several.',
                  "A leading ' before = + - @ was added by the exporter."],
        'definitions': {'registered': reg, 'compared_with_our_list': compare(reg)}, 'reports': {}, 'skipped': {}, 'failed': {},
    }
    os.mkdir(partial, 0o700)
    try:
        jobs = [(r['name'], r['about'], [body_for(r, spans)], lacks(r, reg)) for r in REPORTS]
        jobs.append(('retention', RETENTION, list(retention_bodies(end, days)), []))
        quota = {}
        for rname, about, bodies, missing in jobs:
            if missing:
                manifest['skipped'][rname] = 'not registered in GA4: ' + ', '.join(missing)
                continue
            try:
                rows, notes = [], []
                for body in bodies:
                    header, got, meta, quota = fetch(prop, body, token)
                    rows += got
                    notes += [n for n in quality(meta) if n not in notes]
                    manifest['property_time_zone'] = manifest['property_time_zone'] or meta.get('timeZone')
            except Stop as e:
                manifest['failed'][rname], manifest['complete'] = str(e), False
                continue
            names = [h.replace('averageCustomEvent:', 'avg_').replace('customEvent:', '') for h in header]
            write_csv(os.path.join(partial, rname + '.csv'), names, rows, len(header) - len(bodies[0]['metrics']))
            manifest['reports'][rname] = {'file': rname + '.csv', 'about': about, 'rows': len(rows), 'data_quality': notes}
        manifest['quota_left_today'] = quota.get('tokensPerDay', {}).get('remaining')
        if not manifest['reports']:
            raise Stop('Every report failed, so nothing was saved. First problem: ' + next(iter(manifest['failed'].values()), 'unknown'))
        with open(os.path.join(partial, 'manifest.json'), 'x', encoding='utf-8') as f:
            json.dump(manifest, f, indent=2, ensure_ascii=False)
            f.write('\n')
        os.rename(partial, final)
    finally:
        shutil.rmtree(partial, ignore_errors=True)
    return final, manifest


# ------------------------------------------------------------------ commands
def show_definitions(reg):
    print(f"Registered in GA4: {len(reg['dimension'])} event dimensions, {len(reg['metric'])} metrics. Our list: {len(EXPECTED['dimension'])} and {len(EXPECTED['metric'])}.")
    found = {k: v for k, v in compare(reg).items() if v}
    for kind, items in found.items():
        print(f"\n{kind.replace('_', ' ')}:")
        for i in items:
            print('  ' + i)
    if not found:
        print('They match.')


def main(argv=None):
    ap = argparse.ArgumentParser(description='Save fixed, read-only GA4 reports to ~/heatcheck-private/exports.')
    sub = ap.add_subparsers(dest='cmd', required=True)
    sub.add_parser('setup').add_argument('--property', help='numeric GA4 property ID')
    sub.add_parser('import-key').add_argument('file')
    for c in ('plan', 'export'):
        p = sub.add_parser(c)
        p.add_argument('--days', type=int, default=28, choices=range(1, 91), metavar='1-90')
        p.add_argument('--end', type=dt.date.fromisoformat, help='last day (default: two days ago, because GA4 takes up to 48 hours)')
    for c in ('check', 'status', 'remove-key'):
        sub.add_parser(c)
    a = ap.parse_args(argv)
    os.umask(0o077)
    if not sys.flags.isolated:
        raise Stop('Run it as: /usr/bin/python3 -I tools/ga4_export.py ...   (-I stops Python loading code from elsewhere)')
    if a.cmd in ('import-key', 'remove-key') and not sys.stdin.isatty():
        raise Stop(f'{a.cmd} must be run by the owner in their own Terminal window.')

    if a.cmd == 'setup':
        for d in ((), ('exports',), ('reports',)):
            print('ready:', private_dir(*d))
        if a.property:
            with open(os.path.join(PRIVATE, 'ga4.json'), 'w', encoding='utf-8') as f:
                json.dump({'property_id': check_property(a.property)}, f)
            print('ready:', f.name)
    elif a.cmd == 'import-key':
        import_key(a.file)
    elif a.cmd == 'remove-key':
        if not delete_key():
            raise Stop('The key is still in the Keychain. Delete "heatcheck-ga4-reader" in Keychain Access.')
        print('No key in the Keychain. To cancel it everywhere, also delete it in Google Cloud (service account > Keys).')
    elif a.cmd == 'status':
        try:
            prop = 'set (' + config() + ')'
        except Stop as e:
            prop = str(e)
        print('property:', prop)
        print('key in Keychain:', 'yes' if key_exists() else 'no')
    else:
        end = getattr(a, 'end', None) or dt.date.today() - dt.timedelta(days=2)
        if end >= dt.date.today():
            raise Stop('--end must be before today: today is not finished.')
        if a.cmd == 'plan':
            for r in REPORTS:
                print(json.dumps({'report': r['name'], 'about': r['about'], 'request': body_for(r, periods(end, a.days))}, indent=1))
            for body in retention_bodies(end, a.days):
                print(json.dumps({'report': 'retention', 'about': RETENTION, 'request': body}, indent=1))
            return
        prop = config()
        if a.cmd == 'export':
            private_dir()
            private_dir('exports')
        token = get_token(load_key())
        if a.cmd == 'check':
            show_definitions(registered(call(f'{API}{prop}/metadata', token=token)))
            return
        folder, m = export(prop, token, end, a.days, dt.datetime.utcnow())
        print(f"Saved {len(m['reports'])} reports to {folder}")
        for word in ('skipped', 'failed'):
            for name, why in m[word].items():
                print(f'  {word}: {name} ({why})')
        if m['failed']:
            raise Stop('Some reports failed: this export is incomplete.')


if __name__ == '__main__':
    try:
        main()
    except Stop as e:
        sys.exit(f'ga4_export: {e}')
    except KeyboardInterrupt:
        sys.exit('ga4_export: stopped')
