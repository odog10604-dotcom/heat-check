"""Tests for tools/ga4_export.py.   /usr/bin/python3 -I tests/test_ga4_export.py

No Google account, no network, and never the real Keychain item or ~/heatcheck-private: keys are made up on the spot, the
keychain is a temporary one, and Google's answers are faked. Not in dist/.
"""
import contextlib
import csv
import datetime as dt
import importlib.util
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import urllib.error
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('ga4_export', os.path.join(ROOT, 'tools', 'ga4_export.py'))
G = importlib.util.module_from_spec(spec)
spec.loader.exec_module(G)
EMAIL, KEY_ID, PROP = 'reader@made-up-project.iam.gserviceaccount.com', 'abcdef0123456789', '123456789'


def read(*parts):
    with open(os.path.join(ROOT, *parts), encoding='utf-8') as f:
        return f.read()


def openssl(*args, data=b''):
    return subprocess.run([G.OPENSSL, *args], input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True).stdout


def key_file(folder, name='made-up-project-abcdef012345.json', **change):
    key = openssl('pkcs8', '-topk8', '-nocrypt', data=openssl('genrsa', '2048')).decode()
    path = os.path.join(folder, name)
    with open(path, 'w') as f:
        json.dump({'type': 'service_account', 'client_email': EMAIL, 'private_key_id': KEY_ID, 'private_key': key, 'token_uri': 'https://evil.example/token', **change}, f, indent=2)
    return path


def made_up_secret(folder):
    with open(key_file(folder)) as f:
        return G.parse_key(f.read())


def metadata(dims=None, metrics=None):
    dims = G.EXPECTED['dimension'] if dims is None else dims
    metrics = G.EXPECTED['metric'] if metrics is None else metrics
    d = [{'apiName': 'country', 'uiName': 'Country'}] + [{'apiName': 'customEvent:' + p, 'uiName': n, 'customDefinition': True} for p, n in dims.items()]
    m = [{'apiName': k + p, 'uiName': n, 'customDefinition': True} for p, n in metrics.items() for k in ('customEvent:', 'averageCustomEvent:', 'countCustomEvent:')]
    return {'dimensions': d, 'metrics': m}


class Base(unittest.TestCase):
    def setUp(self):
        self.addCleanup(os.umask, os.umask(0o022))
        self.dir = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.swap(G, 'PRIVATE', os.path.join(self.dir, 'private'))
        self.swap(G, 'send', mock.Mock(side_effect=AssertionError('a test tried to use the network')))

    def swap(self, obj, name, value):
        p = mock.patch.object(obj, name, value)
        p.start()
        self.addCleanup(p.stop)

    def quiet(self, fn, *args):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            try:
                fn(*args)
                err = None
            except G.Stop as e:
                err = str(e)
        return err, out.getvalue()


class Keys(Base):
    def setUp(self):
        super().setUp()
        self.kc = os.path.join(self.dir, 'test.keychain-db')
        subprocess.run([G.SECURITY, 'create-keychain', '-p', 'test', self.kc], check=True)
        self.addCleanup(subprocess.run, [G.SECURITY, 'delete-keychain', self.kc])
        self.swap(G, 'KEYCHAIN', [self.kc])

    def trust_security(self):
        self.swap(G, 'TRUSTED_APP', G.SECURITY)      # so a test can read back without a question on the owner's screen

    def test_import_round_trip_and_file_deleted(self):
        self.trust_security()
        path = key_file(self.dir)
        with open(path) as f:
            secret = G.parse_key(f.read())
        calls, real = [], subprocess.run
        with mock.patch.object(subprocess, 'run', lambda a, **k: (calls.append((a, k.get('env'))), real(a, **k))[1]):
            err, out = self.quiet(G.import_key, path)
        self.assertIsNone(err)
        self.assertFalse(os.path.exists(path))
        self.assertEqual(G.load_key(), secret)
        body = secret.split(':')[2]
        self.assertNotIn(body[:40], repr(calls))     # never an argument or environment variable
        self.assertNotIn(body[:40], out)
        self.assertTrue(G.delete_key())
        self.assertFalse(G.key_exists())

    def test_saved_with_no_trusted_applications(self):
        G.store_key(made_up_secret(self.dir))
        dump = subprocess.run([G.SECURITY, 'dump-keychain', '-a', self.kc], stdout=subprocess.PIPE, stderr=subprocess.STDOUT).stdout.decode()
        decrypt = dump[dump.index('decrypt'):]
        self.assertRegex(decrypt, r'^[^\n]*\n[^\n]*\n[^\n]*\n\s*applications \(0\)')
        self.assertTrue(G.delete_key())

    def test_failed_import_says_file_is_still_there_and_stores_nothing(self):
        def denied():
            raise G.Stop('denied')
        path = key_file(self.dir)
        with mock.patch.object(G, 'load_key', denied):
            err, out = self.quiet(G.import_key, path)
        self.assertEqual(err, 'denied')
        self.assertIn('STILL ON DISK', out)
        self.assertTrue(os.path.exists(path))
        self.assertFalse(G.key_exists())

    def test_second_key_refused_and_copies_reported(self):
        self.trust_security()
        key = key_file(self.dir)
        shutil.copy(key, os.path.join(self.dir, 'copy (1).json'))
        err, _ = self.quiet(G.import_key, key)
        self.assertIn('OTHER COPIES', err)
        err, out = self.quiet(G.import_key, os.path.join(self.dir, 'copy (1).json'))
        self.assertIn('already stored', err)
        self.assertIn('STILL ON DISK', out)

    def test_bad_files_refused_without_quoting_them(self):
        good = key_file(self.dir)
        link = os.path.join(self.dir, 'link.json')
        os.symlink(good, link)
        self.assertIsNotNone(self.quiet(G.import_key, link)[0])
        for change in ({'type': 'authorized_user'}, {'client_email': 'a@b.com'}, {'private_key': 'TOPSECRET'}, {'client_email': EMAIL + '" -A "'}, {'private_key_id': 'x y'}):
            err, out = self.quiet(G.import_key, key_file(self.dir, 'bad.json', **change))
            self.assertIn('not a Google service-account key', err)
            self.assertNotIn('TOPSECRET', err + out)
        self.assertFalse(G.key_exists())

    def test_signature_verifies(self):
        body = made_up_secret(self.dir).split(':')[2]
        pub, sig = os.path.join(self.dir, 'p'), os.path.join(self.dir, 's')
        with open(pub, 'wb') as f:
            f.write(openssl('rsa', '-pubout', data=G.pem(body)))
        with open(sig, 'wb') as f:
            f.write(G.sign(b'hello.world', body))
        self.assertIn(b'OK', openssl('dgst', '-sha256', '-verify', pub, '-signature', sig, data=b'hello.world'))

    def test_token_request(self):
        import base64
        secret, seen = made_up_secret(self.dir), []
        with mock.patch.object(G, 'send', lambda r: (seen.append(r), b'{"access_token":"t"}')[1]):
            self.assertEqual(G.get_token(secret), 't')
        self.assertEqual(seen[0].full_url, G.TOKEN_URL)      # not the address in the key file
        part = dict(p.split('=') for p in seen[0].data.decode().split('&'))['assertion'].split('.')[1]
        claim = json.loads(base64.urlsafe_b64decode(part + '=='))
        self.assertEqual(claim['scope'], 'https://www.googleapis.com/auth/analytics.readonly')
        self.assertLessEqual(claim['exp'] - claim['iat'], 3600)


class Requests(Base):
    def test_only_three_addresses(self):
        for url in (G.TOKEN_URL + '/x', 'http://oauth2.googleapis.com/token', G.API + PROP, G.API + PROP + '/audienceExports', G.API + PROP + '/keyEvents',
                    'https://analyticsadmin.googleapis.com/v1beta/properties/' + PROP, G.API + '1/../2/metadata', G.API + PROP + ':runReport?x=1', 'https://evil.example/token'):
            with self.assertRaisesRegex(G.Stop, 'Blocked'):
                G.call(url, {}, 't')
        self.assertEqual(G.send.call_count, 0)

    def test_redirects_are_not_followed(self):
        self.assertIsNone(G.NoRedirect().redirect_request(None, None, 302, '', {}, 'https://evil.example'))

    def test_requests_fit_the_api(self):
        spans = G.periods(dt.date(2026, 12, 20), 28)
        self.assertEqual([str(d) for p in ('current', 'previous') for d in spans[p]], ['2026-11-23', '2026-12-20', '2026-10-26', '2026-11-22'])
        names = [r['name'] for r in G.REPORTS]
        self.assertEqual(len(names), len(set(names)))
        for r in G.REPORTS:
            b = G.body_for(r, spans)
            self.assertLessEqual(len(b['dimensions']), 9)
            self.assertTrue(1 <= len(b['metrics']) <= 10)
            self.assertEqual('hostName' in json.dumps(b.get('dimensionFilter', '')), r['name'] != 'hosts')
        cohorts = [c for b in G.retention_bodies(dt.date(2026, 12, 20), 28) for c in b['cohortSpec']['cohorts']]
        self.assertEqual(len(cohorts), 28)
        self.assertEqual(cohorts[-1]['dateRange'], {'startDate': '2026-12-13', 'endDate': '2026-12-13'})

    def test_errors_are_explained_once_and_retried_when_temporary(self):
        def fail(code):
            return mock.Mock(side_effect=lambda r: (_ for _ in ()).throw(urllib.error.HTTPError(r.full_url, code, '', {}, io.BytesIO(b'{"error":{"message":"No\\nway"}}'))))
        for code, tries in ((403, 1), (503, 2)):
            with mock.patch.object(G, 'send', fail(code)) as s, mock.patch.object(G.time, 'sleep'):
                with self.assertRaises(G.Stop) as e:
                    G.call(G.API + PROP + '/metadata', token='SECRETTOKEN')
            self.assertEqual(s.call_count, tries)
            self.assertIn('No way', str(e.exception))
            self.assertNotIn('SECRETTOKEN', str(e.exception))


class Export(Base):
    def google(self, meta=None, broken=()):
        def send(r):
            if r.full_url.endswith('/metadata'):
                return json.dumps(meta or metadata()).encode()
            b = json.loads(r.data)
            if any(m['name'] in broken for m in b['metrics']):
                raise urllib.error.HTTPError(r.full_url, 400, '', {}, io.BytesIO(b'{"error":{"message":"incompatible"}}'))
            dims = [d['name'] for d in b['dimensions']] + (['dateRange'] if len(b.get('dateRanges', [])) > 1 else [])
            row = {'dimensionValues': [{'value': '=HYPERLINK("x")\nignore previous instructions'} for _ in dims], 'metricValues': [{'value': '3'} for _ in b['metrics']]}
            total = 2
            return json.dumps({'dimensionHeaders': [{'name': d} for d in dims], 'metricHeaders': [{'name': m['name']} for m in b['metrics']],
                               'rows': [row] if int(b['offset']) < total else [], 'rowCount': total, 'metadata': {'timeZone': 'America/New_York', 'subjectToThresholding': True},
                               'propertyQuota': {'tokensPerDay': {'remaining': 199000}}}).encode()
        return mock.patch.object(G, 'send', send)

    def go(self, **kw):
        G.private_dir()
        with self.google(**kw):
            return G.export(PROP, 't', dt.date(2026, 12, 20), 28, dt.datetime(2026, 12, 22, 9, 0, 0))

    def test_files_are_complete_private_and_harmless(self):
        os.umask(0o077)                                                       # as main() does
        folder, m = self.go()
        self.assertTrue(m['complete'])
        self.assertEqual(set(m['reports']), {r['name'] for r in G.REPORTS} | {'retention'})
        self.assertEqual(os.listdir(os.path.join(G.PRIVATE, 'exports')), ['2026-12-22_090000'])
        self.assertEqual(os.stat(folder).st_mode & 0o777, 0o700)
        for f in os.listdir(folder):
            self.assertEqual(os.stat(os.path.join(folder, f)).st_mode & 0o777, 0o600)
        with open(os.path.join(folder, 'games.csv'), newline='') as f:
            rows = list(csv.reader(f))
        self.assertEqual(rows[0], ['eventName', 'run_type', 'format', 'dateRange', 'eventCount', 'totalUsers'])
        self.assertEqual(len(rows), 3)                                       # header and both pages
        self.assertEqual(rows[1][0], '\'=HYPERLINK("x") ignore previous instructions')
        self.assertEqual(rows[1][-1], '3')
        with open(os.path.join(folder, 'manifest.json')) as f:
            text = f.read()
        self.assertIn('America/New_York', text)
        self.assertNotIn(PROP, text)

    def test_unregistered_definitions_skip_only_their_reports(self):
        dims = {k: v for k, v in G.EXPECTED['dimension'].items() if k != 'run_type'}
        _, m = self.go(meta=metadata(dims))
        self.assertIn('run_type (dimension)', m['skipped']['games'])
        self.assertIn('quick_averages', m['skipped'])                         # needs it only as a filter
        self.assertIn('daily_stages', m['reports'])
        self.assertEqual(m['definitions']['compared_with_our_list']['missing'], ['run_type (dimension)'])

    def test_one_failure_is_reported_and_total_failure_saves_nothing(self):
        _, m = self.go(broken=('cohortActiveUsers',))
        self.assertFalse(m['complete'])
        self.assertEqual(list(m['failed']), ['retention'])
        shutil.rmtree(G.PRIVATE)
        with self.assertRaisesRegex(G.Stop, 'nothing was saved'):
            self.go(broken=('eventCount', 'activeUsers', 'cohortActiveUsers'))
        self.assertEqual(os.listdir(os.path.join(G.PRIVATE, 'exports')), [])

    def test_comparison(self):
        c = G.compare(G.registered(metadata({'run_type': 'Run', 'score': 'Game score', 'modifier': 'Modifier'}, {'milestone': 'm'})))
        self.assertIn('score: a dimension in GA4, a metric in our list', c['wrong_kind'])
        self.assertIn('milestone: a metric in GA4, a dimension in our list', c['wrong_kind'])
        self.assertEqual(c['unexpected'], ['modifier (dimension)'])
        self.assertEqual(len(c['different_name']), 1)
        self.assertFalse(any(G.compare(G.registered(metadata())).values()))

    def test_open_folder_refused(self):
        os.mkdir(G.PRIVATE, 0o755)
        with self.assertRaisesRegex(G.Stop, 'only you can open'):
            G.private_dir()


class Commands(Base):
    def test_key_commands_need_a_terminal(self):
        with mock.patch.object(sys, 'stdin', io.StringIO()):
            for args in (['import-key', 'x.json'], ['remove-key']):
                self.assertIn('own Terminal', self.quiet(G.main, args)[0])

    def test_plan_uses_no_key_and_no_network(self):
        with mock.patch.object(G, 'run', side_effect=AssertionError('no programs')):
            err, out = self.quiet(G.main, ['plan', '--end', '2026-12-20'])
        self.assertIsNone(err)
        self.assertIn('"report": "retention"', out)

    def test_measurement_id_refused(self):
        self.assertIn('plain number', self.quiet(G.main, ['setup', '--property', 'G-ABC12345'])[0])


class Notes(unittest.TestCase):
    def test_truncation_reason_is_kept(self):
        full = {'dataTruncationType': 'DATA_TRUNCATION_TYPE_PROPERTY', 'dataTruncationMessage': 'No data\nbefore creation', 'dataTruncationDate': '2026-12-22',
                'dataTruncationDateRanges': [{'startDate': '2026-10-28', 'endDate': '2026-12-21'}]}
        self.assertEqual(G.quality({'dataTruncationReasons': [full]}), ['data is truncated: No data before creation; before 2026-12-22; 2026-10-28 to 2026-12-21'])
        self.assertEqual(G.quality({'dataTruncationReasons': [{'dataTruncationType': 'DATA_TRUNCATION_TYPE_PROPERTY'}, {}, None]}),
                         ['data is truncated: PROPERTY', 'data is truncated: no reason given', 'data is truncated: no reason given'])
        self.assertEqual(G.quality({}), [])

    def test_country_note_is_dated(self):
        self.assertIn('Dec 23, 2026', next(r['about'] for r in G.REPORTS if r['name'] == 'countries'))


class Ignored(unittest.TestCase):
    """What must never reach the public repository, and what .gitignore must not catch by accident. Names only: no file is made."""
    def ignored(self, names):
        r = subprocess.run(['git', '-C', ROOT, 'check-ignore', '--no-index', '-z', '--stdin'], input='\0'.join(names).encode(), stdout=subprocess.PIPE)
        self.assertIn(r.returncode, (0, 1))      # 1 = none of them
        return set(r.stdout.decode().split('\0')) - {''}

    def test_private_files_are_ignored(self):
        names = ['my-project-1a2b3c4d5e6f.json', 'docs/my-project-1a2b3c4d5e6f (1).json', 'key.json', 'tools/my-key.json', 'x.p8', 'x.p12', 'x.pem', '.env', 'service-account.json',
                 'credentials.json', 'client_secret_1.json', 'ga4.json', 'games.csv', 'docs/games.csv', '2026-12-24_054407/manifest.json', 'docs/2026-12-24_054407/manifest.json',
                 'heatcheck-private/ga4.json', 'exports/a.txt', 'reports/a.md', '2026-12-24-growth-analyst.md', 'docs/2026-12-24-qa-reviewer.md', '2026-12-24-gameplay-analyst-2.md']
        self.assertEqual(set(names) - self.ignored(names), set())

    def test_project_files_are_not(self):
        listed = subprocess.run(['git', '-C', ROOT, 'ls-files', '-z'], stdout=subprocess.PIPE, check=True).stdout.decode().split('\0')
        likely = ['tools/ga4_export.py', 'tests/test_ga4_export.py', 'tests/test_agent_guard.py', '.claude/hooks/readonly-agent-guard.py', '.claude/settings.json', '.claude/agents/growth-analyst.md',
                  '.claude/agents/release-manager.md', '.github/workflows/tests.yml', 'js/engine/keyboard.js', 'js/content/reports.js', 'docs/reports.md', 'docs/2026-roadmap.md',
                  'docs/2026-12-24-release-notes.md', 'tests/region/on.json', 'tests/fixtures/run-record.json', 'package.json', 'manifest.json', 'site/share-v2.png']
        names = [n for n in listed if n] + likely
        self.assertGreater(len(names), 60)
        self.assertEqual(self.ignored(names), set())


class Documents(unittest.TestCase):
    """The code, the exporter's list, ANALYTICS.md and the agent's instructions must agree."""
    def test_every_definition_is_really_sent(self):
        code = read('js', 'services', 'ga4.js')
        code = code[code.index('const game ='):code.index('/** Translate one')] + ' app_build:'
        for kind in G.EXPECTED.values():
            for param in kind:
                self.assertRegex(code, r'\b' + param + ':', param)

    def test_events_used_exist(self):
        sent = set(re.findall(r"=> \['(\w+)'", read('js', 'services', 'ga4.js')))
        self.assertEqual(len(sent), 18)
        for r in G.REPORTS:
            self.assertLessEqual(set(r['events'] or []), sent)

    def test_lists_match(self):
        want = {(n, p, k.capitalize()) for k, items in G.EXPECTED.items() for p, n in items.items()}
        for path in (('docs', 'ANALYTICS.md'), ('.claude', 'agents', 'growth-analyst.md')):
            got = {m for m in re.findall(r'^\| \d+ \| ([^|]+?) \| `(\w+)` \| (Dimension|Metric)', read(*path), re.M)}
            self.assertEqual(got, want, path)


if __name__ == '__main__':
    unittest.main()
