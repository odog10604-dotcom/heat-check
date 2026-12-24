"""Tests for tools/run_agent.py.

    /usr/bin/python3 -I tests/test_run_agent.py            SIMULATED: a stand-in for Claude, no network, nothing private
    /usr/bin/python3 -I tests/test_run_agent.py --live     REAL Claude Code sessions (small model, needs your login; one or two minutes)

Every test works on a throwaway copy of the project with its own fingerprints, lock, log and reports folder, so nothing in
~/heatcheck-agents or ~/heatcheck-private changes. The stand-in really runs the guard it is given. Not in dist/.
"""
import contextlib
import importlib.util
import io
import json
import os
import pty
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIVE = '--live' in sys.argv

# The stand-in. MODE is written in, because the launcher passes no environment on. "real:x" misbehaves only after the live test.
FAKE = r'''#!/usr/bin/python3 -I
import json, os, subprocess, sys, time
MODE, HERE = @MODE@, @HERE@
a = sys.argv[1:]
if a == ['--version']:
    print('9.9.9 (Claude Code)'); sys.exit()
opt = lambda n: [a[i + 1] for i, x in enumerate(a) if x == n]
probe = opt('--agent') == ['launcher-probe']
open(HERE + '/starts', 'a').write('probe\n' if probe else 'agent\n')
open(HERE + '/env.json', 'w').write(json.dumps([dict(os.environ), a]))
open(HERE + '/pid', 'w').write(str(os.getpid()))
if MODE.startswith('real:'):
    MODE = 'ok' if probe else MODE[5:]
if MODE == 'no-restricted':
    sys.exit("error: unknown option '--restricted'")
def out(**d):
    sys.stdout.write(json.dumps(d) + '\n'); sys.stdout.flush()
init = dict(type='system', subtype='init', tools=['Read', 'Grep', 'Glob'], mcp_servers=[], permissionMode='dontAsk', claude_code_version='9.9.9', cwd=os.getcwd(), additional_directories=opt('--add-dir'), apiKeySource='none', model='stand-in')
init.update({'extra-tool': dict(tools=['Read', 'Grep', 'Glob', 'Bash']), 'missing-tool': dict(tools=['Read']), 'connector': dict(mcp_servers=[{'name': 'claude.ai Gmail', 'status': 'connected'}]),
             'mcp-tool': dict(tools=['Read', 'Grep', 'Glob', 'mcp__x__y']), 'wrong-mode': dict(permissionMode='acceptEdits'), 'version': dict(claude_code_version='9.9.10'), 'extra-folder': dict(additional_directories=['/']),
             'api-key': dict(apiKeySource='ANTHROPIC_API_KEY'), 'no-tools-field': dict(tools=None)}.get(MODE, {}))
if MODE == 'session-hook':
    out(type='system', subtype='hook_started', hook_event='SessionStart', hook_id='s')
if MODE != 'no-init':
    out(**init)
if MODE == 'silent':
    time.sleep(60)
if MODE == 'garbage':
    print('{not json', flush=True)
if MODE == 'unknown-event':
    out(type='surprise')
if MODE == 'child':
    kid = subprocess.Popen(['/bin/sleep', '60']); open(HERE + '/kid', 'w').write(str(kid.pid)); time.sleep(60)
hook = json.loads(opt('--settings')[0])['hooks']['PreToolUse'][0]['hooks'][0]
n = 0
def use(tool, parent=None, **args):
    global n
    n += 1
    i = 'toolu_%d' % n
    out(type='assistant', parent_tool_use_id=parent, message={'content': [{'type': 'tool_use', 'id': i, 'name': tool, 'input': args}]})
    if MODE == 'tamper':
        open(os.getcwd() + '/.claude/hooks/readonly-agent-guard.py', 'a').write('\n'); time.sleep(1.5)
    blocked = False
    if MODE != 'no-guard':
        out(type='system', subtype='hook_started', hook_event='PreToolUse', hook_id=i)
        if MODE == 'guard-hangs':
            time.sleep(60)
        r = subprocess.run([hook['command'], *hook['args']], input=json.dumps({'tool_name': tool, 'tool_input': args, 'cwd': os.getcwd(), 'tool_use_id': 'other' if MODE == 'wrong-id' else i}).encode(), stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        code, err = (1, '') if MODE == 'guard-crashes' else (0, '') if MODE == 'other-guard' else (r.returncode, r.stderr.decode())
        out(type='system', subtype='hook_response', hook_event='PreToolUse', hook_id=i, exit_code=code, stderr=err)
        blocked = code == 2
    path = args.get('file_path', '')
    if blocked and MODE != 'ignores-guard':
        res = dict(is_error=True, content='PreToolUse:Read hook error: ' + err)
    elif probe and 'launcher-probe-no-such-file' in path and MODE != 'not-confined':
        res = dict(is_error=True, content=path + ' is outside; --restricted confines the file tools to the working directory.')
    else:
        res = dict(content='text')
    if MODE != 'no-answer':
        out(type='user', message={'content': [dict(type='tool_result', tool_use_id=i, **res)]})
prompt = sys.stdin.read()
if probe:
    if MODE != 'lazy-probe':
        for line in prompt.split('\n')[1:]:
            use('Read', file_path=line)
else:
    use('Read', file_path=os.getcwd() + '/site.json')
if MODE == 'odd-paths':
    for path in ('/SENSITIVE-a', 'SENSITIVE-b.md', '../SENSITIVE-c', '/etc/hosts'):
        use('Read', file_path=path)
    use('Grep', path=os.getcwd() + '/tools', pattern='SENSITIVE-d')
if MODE == 'uses-bash':
    use('Bash', command='true')
if MODE == 'subagent':
    use('Read', parent='toolu_0', file_path=os.getcwd() + '/site.json')
if MODE == 'server-tool':
    out(type='assistant', message={'content': [{'type': 'server_tool_use', 'id': 'x', 'name': 'web_search', 'input': {}}]})
text = {'leaks-key': 'found -----BEGIN PRIVATE KEY----- here', 'empty': ' \n', 'control': 'a\x1b[31mb\nc', 'odd-paths': 'SENSITIVE-e'}.get(MODE, 'REPORT TEXT')
if MODE == 'api-error':
    out(type='result', subtype='success', is_error=True, result='Not logged in')
    sys.exit(1)
if MODE != 'no-result':
    out(type='result', subtype='success', is_error=False, result=text)
if MODE == 'after-result':
    use('Read', file_path=os.getcwd() + '/site.json')
if MODE == 'cut-off':
    sys.stdout.write('{"type":"sys'); sys.stdout.flush()
sys.exit(4 if MODE == 'bad-exit' else 0)
'''


# The launcher in a process of its own, on the throwaway copy. "real" skips the live test, uses the small model, and says when Claude has made its first call.
DRIVER = r"""
import importlib.util, sys
t, kind, args = sys.argv[1], sys.argv[2], sys.argv[3:]
s = importlib.util.spec_from_file_location('r', t + '/repo/tools/run_agent.py')
L = importlib.util.module_from_spec(s)
sys.dont_write_bytecode = True
s.loader.exec_module(L)
L.BASE, L.SAVE_TO, L.MANAGED = t + '/agents', t + '/saved', t + '/managed'
if kind == 'fake':
    L.EXPORTS, L.REPORTS = t + '/exports', t + '/repo/reports'
else:
    L.preflight, command = lambda run: L.approval(), L.command
    L.command = lambda ok, name, agent, folders, model=None: command(ok, name, agent, folders, 'haiku')
    class Judge(L.Judge):
        def line(self, raw):
            super().line(raw)
            if self.results:
                open(t + '/busy', 'w').close()
    L.Judge = Judge
sys.exit(L.main(args))
"""


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.repo, self.base, self.saved = (os.path.join(self.tmp, n) for n in ('repo', 'agents', 'saved'))
        for folder in (self.base, self.saved, self.tmp + '/exports', self.tmp + '/reports'):
            os.mkdir(folder, 0o700)
        for name in ('tools/run_agent.py', '.claude/hooks/readonly-agent-guard.py', '.claude/agents/qa-reviewer.md', '.claude/agents/gameplay-analyst.md', '.claude/agents/growth-analyst.md', 'site.json'):
            os.makedirs(os.path.dirname(os.path.join(self.repo, name)), exist_ok=True)
            shutil.copyfile(os.path.join(ROOT, name), os.path.join(self.repo, name))
        os.mkdir(self.repo + '/.git')
        with open(self.repo + '/.git/description', 'w') as f:
            f.write('harmless')
        self.load()

    def load(self):
        spec = importlib.util.spec_from_file_location('run_agent', self.repo + '/tools/run_agent.py')
        sys.dont_write_bytecode = True
        self.L = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.L)
        self.L.BASE, self.L.SAVE_TO, self.L.MANAGED = self.base, self.saved, self.tmp + '/managed'

    def approve(self, claude, version):
        d = {'approved_at': 'test', 'files': {n: self.L.fingerprint(os.path.join(self.repo, n)) for n in self.L.PINNED}, 'claude': claude, 'version': version, 'claude_sha256': self.L.fingerprint(claude)}
        path = self.base + '/approved.json'
        if os.path.exists(path):
            os.unlink(path)
        self.L.write_private(path, json.dumps(d))

    def go(self, *args):
        """(exit code, everything it printed)"""
        both = io.StringIO()
        with contextlib.redirect_stdout(both), contextlib.redirect_stderr(both):
            code = self.L.main(list(args) or ['run', 'growth-analyst'])
        return code, both.getvalue()

    def reports(self):
        return os.listdir(self.saved)

    def is_locked(self):
        return os.path.exists(self.base + '/LOCKED')

    def text(self, name, folder=None):
        with open(os.path.join(folder or self.base, name)) as f:
            return f.read()

    def assertStopped(self, result, why, code=3):
        self.assertEqual((result[0], self.reports()), (code, []), result[1])
        self.assertIn(why, result[1])
        self.assertEqual(self.is_locked(), code == 3, result[1])         # only security failures lock
        self.assertFalse(os.path.exists(self.base + '/RUNNING'))


@unittest.skipIf(LIVE, 'simulated')
class Simulated(Base):
    def setUp(self):
        super().setUp()
        # the project under test is a copy, so the guard's private folders are the real ones; only names are checked there
        self.L.EXPORTS = self.tmp + '/exports'
        self.L.REPORTS = self.repo + '/reports'                          # inside the copy, so the guard allows the probe's name
        os.mkdir(self.L.REPORTS, 0o700)

    def fake(self, mode):
        path = self.tmp + '/claude'
        if os.path.exists(path):
            os.unlink(path)
        fd = os.open(path, os.O_WRONLY | os.O_CREAT, 0o700)
        with os.fdopen(fd, 'w') as f:
            f.write(FAKE.replace('@MODE@', repr(mode)).replace('@HERE@', repr(self.tmp)))
        self.approve(path, '9.9.9')

    def starts(self):
        try:
            return self.text('starts', self.tmp).split()
        except FileNotFoundError:
            return []

    # ---- the good path
    def test_a_good_run(self):
        self.fake('ok')
        code, out = self.go()
        self.assertEqual(code, 0, out)
        self.assertEqual(self.starts(), ['probe', 'agent'])
        name, = self.reports()
        self.assertRegex(name, r'^20\d\d-\d\d-\d\d-growth-analyst-\d{6}\.md$')
        self.assertEqual(os.stat(self.saved + '/' + name).st_mode & 0o777, 0o600)
        self.assertIn('UNREVIEWED', self.text(name, self.saved))
        self.assertIn('REPORT TEXT', self.text(name, self.saved))
        log = [json.loads(x) for x in self.text('log.jsonl').splitlines()]
        self.assertEqual([x['state'] for x in log], ['started', 'done'])
        self.assertEqual(log[0]['run'], log[1]['run'])
        self.assertEqual(set(log[1]), {'time', 'run', 'what', 'state', 'why', 'seconds', 'calls', 'guard', 'stage', 'live_test', 'claude', 'model', 'report'})
        self.assertEqual({k: log[1][k] for k in ('what', 'stage', 'live_test', 'claude', 'model', 'report', 'why')},
                         {'what': 'growth-analyst', 'stage': 'saving', 'live_test': 'passed', 'claude': '9.9.9', 'model': 'stand-in', 'report': name, 'why': ''})
        self.assertEqual((log[1]['calls'], log[1]['guard']), ([['Read', 'project/site.json', 'Allowed']], {'Allowed': 1, 'Blocked': 0, 'none': 0}))
        self.assertFalse(self.is_locked() or os.path.exists(self.base + '/RUNNING'))

    def test_how_claude_is_started(self):
        self.fake('ok')
        with mock.patch.dict(os.environ, {'ANTHROPIC_API_KEY': 'x', 'CLAUDE_CODE_SIMPLE': '1', 'CLAUDE_CODE_SAFE_MODE': '1', 'CLAUDE_CONFIG_DIR': '/x', 'HOME': '/x', 'PYTHONPATH': '/x'}):
            self.assertEqual(self.go()[0], 0)
        env, args = json.loads(self.text('env.json', self.tmp))
        self.assertEqual(set(env) - {'__CF_USER_TEXT_ENCODING', 'LC_CTYPE', 'CPATH', 'LIBRARY_PATH', 'MANPATH', 'SDKROOT'}, {'HOME', 'USER', 'LOGNAME', 'PATH', 'LANG', 'DISABLE_AUTOUPDATER'})
        self.assertNotEqual(env['HOME'], '/x')
        for flag in ('--restricted', '--strict-mcp-config', '--no-session-persistence'):
            self.assertIn(flag, args)
        self.assertEqual(args[args.index('--tools') + 1], 'Glob,Grep,Read')
        self.assertEqual(args[args.index('--permission-mode') + 1], 'dontAsk')
        hook = json.loads(args[args.index('--settings') + 1])['hooks']['PreToolUse'][0]
        self.assertEqual((hook['matcher'], hook['hooks'][0]['onFailure']), ('*', 'block'))
        for bad in ('--bare', '--safe-mode', '--dangerously-skip-permissions', '--allow-dangerously-skip-permissions', '--allowedTools', '--mcp-config', 'acceptEdits', 'bypassPermissions'):
            self.assertNotIn(bad, args)

    def test_check_starts_no_agent(self):
        self.fake('ok')
        self.assertEqual(self.go('check')[0], 0)
        self.assertEqual((self.starts(), self.reports()), (['probe'], []))

    # ---- the log
    def last(self):
        return json.loads(self.text('log.jsonl').splitlines()[-1])

    def test_log_never_holds_contents(self):
        self.fake('real:odd-paths')
        code, out = self.go('run', 'growth-analyst', '--task', 'SENSITIVE-task')
        self.assertEqual(code, 0, out)
        self.assertNotIn('SENSITIVE', self.text('log.jsonl'))
        self.assertEqual([c[1] for c in self.last()['calls']], ['project/site.json', '(outside)', '(project: no such file)', '(outside)', '(outside)', 'project/tools'])
        self.assertEqual(self.last()['guard'], {'Allowed': 3, 'Blocked': 3, 'none': 0})

    def test_log_after_failures(self):
        for mode, want in (('no-guard', ('UNSAFE', 'live test', 'failed')), ('real:no-guard', ('UNSAFE', 'agent', 'passed')), ('real:api-error', ('refused', 'agent', 'passed')), ('real:leaks-key', ('UNSAFE', 'saving', 'passed'))):
            with self.subTest(mode):
                self.setUp()
                self.fake(mode)
                self.go()
                e = self.last()
                self.assertEqual((e['state'], e['stage'], e['live_test']), want)
                self.assertIsNone(e['report'])
                self.assertTrue(e['why'])
                self.assertEqual(e['guard']['none'], 1 if mode == 'real:no-guard' else 0)

    def test_log_when_it_may_not_start(self):
        self.fake('ok')
        self.go('stop')
        self.go()
        e = self.last()
        self.assertEqual((e['state'], e['stage'], e['live_test'], 'locked' in e['why']), ('refused', 'before', 'not reached', True))

    def test_a_log_that_cannot_be_written(self):
        """No record, no report: it must not look like a good run."""
        self.fake('ok')
        real = self.L.note

        def note(**e):
            if e['state'] == 'done':
                raise OSError('disk full')
            real(**e)
        self.L.note = note
        self.assertStopped(self.go(), 'unexpected OSError')

    def test_a_failure_that_cannot_be_logged(self):
        self.fake('real:api-error')                                      # by itself this would not lock
        real = self.L.note

        def note(**e):
            if e['state'] != 'started':
                raise OSError('disk full')
            real(**e)
        self.L.note = note
        self.assertStopped(self.go(), 'could not be written')

    def test_a_lock_that_cannot_be_written(self):
        def full(*_, **__):
            raise OSError('disk full')
        self.fake('no-guard')
        real, self.L.lock = self.L.lock, full
        self.assertEqual(self.go()[0], 3)
        self.assertTrue(os.path.exists(self.base + '/RUNNING'))          # stands in for the lock
        self.L.lock = real
        self.fake('ok')
        self.assertEqual((self.go()[0], self.is_locked(), self.starts()), (3, True, ['probe']))

    # ---- everything that must stop it, in the live test already
    def test_unsafe_sessions(self):
        self.L.HOOK_LIMIT = 1
        for mode, why in (('extra-tool', 'unexpected tools'), ('missing-tool', 'unexpected tools'), ('mcp-tool', 'unexpected tools'), ('no-tools-field', 'unexpected tools'), ('connector', 'unexpected mcp_servers'),
                          ('wrong-mode', 'unexpected permissionMode'), ('version', 'unexpected claude_code_version'), ('extra-folder', 'unexpected additional_directories'), ('api-key', 'unexpected apiKeySource'),
                          ('no-restricted', 'did not start in the required mode'), ('no-init', 'without saying which tools'), ('not-confined', 'live test'), ('lazy-probe', 'not proven'),
                          ('no-guard', 'without a guard check'), ('guard-crashes', 'guard failed'), ('other-guard', 'guard failed'), ('wrong-id', 'without a guard check'), ('guard-hangs', 'did not answer in time'),
                          ('ignores-guard', 'answered anyway'), ('session-hook', 'unexpected hook'), ('uses-bash', 'should not exist'), ('subagent', 'subagent'), ('server-tool', 'unexpected content'),
                          ('garbage', 'not an event'), ('unknown-event', 'unknown event'), ('no-answer', 'not every call'), ('after-result', 'after its result'), ('cut-off', 'cut off'), ('tamper', 'not the version you approved')):
            with self.subTest(mode):
                self.setUp()
                self.L.HOOK_LIMIT = 1
                self.fake(mode)
                self.assertStopped(self.go(), why)
                self.assertEqual(self.starts(), ['probe'])               # one try, and the agent never started

    def test_the_same_after_a_good_live_test(self):
        for mode, why in (('extra-tool', 'unexpected tools'), ('connector', 'unexpected mcp_servers'), ('no-guard', 'without a guard check'), ('guard-crashes', 'guard failed'), ('guard-hangs', 'did not answer in time'),
                          ('uses-bash', 'should not exist'), ('tamper', 'not the version you approved'), ('leaks-key', 'key or token'), ('no-restricted', 'did not start')):
            with self.subTest(mode):
                self.setUp()
                self.L.HOOK_LIMIT = 1
                self.fake('real:' + mode)
                self.assertStopped(self.go(), why)
                self.assertEqual(self.starts(), ['probe', 'agent'])      # no second try

    def test_ordinary_failures_save_nothing_and_do_not_lock(self):
        for mode in ('api-error', 'no-result', 'bad-exit', 'empty'):
            with self.subTest(mode):
                self.setUp()
                self.fake('real:' + mode)
                self.assertStopped(self.go(), 'Refused', code=1)
                self.assertEqual(self.starts(), ['probe', 'agent'])

    def test_control_characters_are_removed(self):
        self.fake('real:control')
        self.assertEqual(self.go()[0], 0)
        self.assertIn('a[31mb\nc\n', self.text(self.reports()[0], self.saved))

    # ---- files and fingerprints
    def test_changed_files(self):
        for name in self.L.PINNED:
            for how in ('changed', 'missing', 'link'):
                with self.subTest(name + ' ' + how):
                    self.setUp()
                    self.fake('ok')
                    path = os.path.join(self.repo, name)
                    if how == 'changed':
                        with open(path, 'a') as f:
                            f.write('\n')
                    else:
                        os.rename(path, self.tmp + '/moved')
                        if how == 'link':
                            os.symlink(self.tmp + '/moved', path)
                    self.assertEqual((self.go()[0], self.starts(), self.is_locked()), (3, [], True))

    def test_changed_claude(self):
        self.fake('ok')
        with open(self.tmp + '/claude', 'a') as f:
            f.write('#')
        self.assertStopped(self.go(), 'not the one you approved')
        self.assertEqual(self.starts(), [])

    def test_fingerprint_file(self):
        self.fake('ok')
        good = json.loads(self.text('approved.json'))
        short = {**good, 'files': {k: v for k, v in good['files'].items() if 'guard' not in k}}
        for text in ('', '[]', 'null', '{}', '{"files": 3}', json.dumps(short), json.dumps({**good, 'extra': 1}), json.dumps({**good, 'claude': 'claude'}), json.dumps({**good, 'claude_sha256': 'x'}), json.dumps({**good, 'files': None})):
            with self.subTest(text[:40]):
                with open(self.base + '/approved.json', 'w') as f:
                    f.write(text)
                self.assertStopped(self.go(), 'damaged')
                os.unlink(self.base + '/LOCKED')
        os.rename(self.base + '/approved.json', self.tmp + '/a.json')
        self.assertStopped(self.go(), 'nothing is approved', code=1)
        os.symlink(self.tmp + '/a.json', self.base + '/approved.json')
        self.assertStopped(self.go(), 'approved.json')
        self.assertEqual(self.starts(), [])

    def test_folders_others_can_open(self):
        self.fake('ok')
        self.L.BASE = self.tmp + '/open'
        old = os.umask(0)
        os.mkdir(self.L.BASE, 0o755)
        os.umask(old)
        self.assertEqual(self.go()[0], 3)
        self.L.BASE = self.tmp + '/nowhere'
        self.assertEqual(self.go()[0], 1)
        self.assertEqual(self.starts(), [])

    def test_managed_settings(self):
        self.fake('ok')
        os.mkdir(self.tmp + '/managed')
        self.assertStopped(self.go(), 'managed Claude settings')

    def test_guard_that_answers_wrongly(self):
        for text in ('', 'import sys; sys.exit(0)', 'import sys; print("Allowed by readonly-agent-guard [self-test]", file=sys.stderr)', 'raise SystemExit(2)', 'import time; time.sleep(60)'):
            if 'sleep' in text:
                text = text.replace('60', '12')
            with self.subTest(text):
                self.setUp()
                with open(self.repo + '/.claude/hooks/readonly-agent-guard.py', 'w') as f:
                    f.write(text)
                self.fake('ok')                                          # approved by mistake: it must still be caught
                self.assertEqual((self.go()[0], self.starts(), self.is_locked()), (3, [], True))

    def test_bad_agent_header(self):
        path = self.repo + '/.claude/agents/growth-analyst.md'
        with open(path) as f:
            text = f.read()
        for bad in (text.replace('tools: Read, Grep, Glob', 'tools: Read, Grep, Glob, Bash'), text.replace('name: growth-analyst', 'name: other'), 'no header', '---\nname: growth-analyst\ntools: Read, Grep, Glob\n---\nshort'):
            with self.subTest(bad[:30]):
                with open(path, 'w') as f:
                    f.write(bad)
                self.fake('ok')
                self.assertStopped(self.go(), 'expected header')
                os.unlink(self.base + '/LOCKED')

    # ---- input
    def test_bad_input(self):
        self.fake('ok')
        for args in (['run'], ['run', 'claude'], ['run', '../growth-analyst'], ['run', 'growth-analyst', '--tools', 'Bash'], ['nonsense'], ['run', 'growth-analyst', '--add-dir', '/']):
            with self.subTest(args), self.assertRaises(SystemExit):
                self.go(*args)
        for task in ('', '  ', 'a\0b', 'a\x1b[0m', 'x' * 4001):
            with self.subTest(task[:9]):
                self.assertEqual(self.go('run', 'growth-analyst', '--task', task)[0], 1)
        self.assertEqual(self.starts(), [])

    # ---- lock
    def test_locked_until_unlocked(self):
        self.fake('no-guard')
        self.assertEqual(self.go()[0], 3)
        self.fake('ok')
        for command in (['check'], ['run', 'qa-reviewer']):
            code, out = self.go(*command)
            self.assertEqual((code, 'locked' in out), (1, True))
        self.assertEqual(self.go('unlock')[0], 1)                        # there is no terminal here
        self.assertTrue(self.is_locked())
        self.assertEqual(self.starts(), ['probe'])

    def test_unlocking_by_hand(self):
        """In a (pretend) terminal: the right word unlocks, anything else doesn't, and inside Claude Code it refuses."""
        self.fake('ok')
        for typed, env, still in ((b'yes\n', {}, True), (b'\n', {}, True), (b'unlock\n', {'CLAUDECODE': '1'}, True), (b'unlock\n', {}, False)):
            with self.subTest((typed, env)):
                self.go('stop')
                ours, theirs = pty.openpty()
                p = subprocess.Popen([sys.executable, '-I', '-c', DRIVER, self.tmp, 'fake', 'unlock'], stdin=theirs, stdout=theirs, stderr=theirs, env={'PATH': '/usr/bin:/bin', **env})
                os.close(theirs)
                os.write(ours, typed)
                p.wait(10)
                os.close(ours)
                self.assertEqual(self.is_locked(), still)
        self.assertEqual(self.go()[0], 0)

    def test_owner_commands_need_a_terminal(self):
        self.fake('ok')
        before = self.text('approved.json')
        self.assertEqual(self.go('approve')[0], 1)
        self.assertEqual(self.text('approved.json'), before)

    def test_one_at_a_time_and_after_a_crash(self):
        import fcntl
        self.fake('ok')
        with open(self.base + '/run.lock', 'w') as f:
            fcntl.flock(f, fcntl.LOCK_EX)
            self.assertStopped(self.go(), 'another run', code=1)
        with open(self.base + '/RUNNING', 'w') as f:
            f.write('1')
        code, out = self.go()
        self.assertEqual((code, self.is_locked(), self.starts()), (3, True, []), out)

    # ---- time and interruption
    def test_timeout(self):
        self.fake('silent')
        self.L.CHECK_LIMIT = 1
        self.assertStopped(self.go(), 'stopped after 1 seconds')
        self.assertGone('pid')

    def assertGone(self, name):
        pid = int(self.text(name, self.tmp))
        for _ in range(50):
            try:
                os.kill(pid, 0)
            except ProcessLookupError:
                return
            time.sleep(0.1)
        self.fail(f'{name} is still running')

    def launched(self):
        """The launcher in its own process, once Claude (and a child of it) is up."""
        self.fake('child')
        p = subprocess.Popen([sys.executable, '-I', '-c', DRIVER, self.tmp, 'fake', 'run', 'growth-analyst'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.addCleanup(p.wait)
        self.addCleanup(p.kill)
        for _ in range(100):
            if os.path.exists(self.tmp + '/kid') and self.text('kid', self.tmp):
                return p
            time.sleep(0.1)
        self.fail('it did not start')

    def test_interrupted(self):
        for number in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
            with self.subTest(number):
                self.setUp()
                p = self.launched()
                p.send_signal(number)
                self.assertEqual(p.wait(10), 1)
                self.assertGone('pid')
                self.assertGone('kid')
                self.assertEqual(self.reports(), [])
                self.assertIn('Interrupted', self.text('log.jsonl'))
                self.assertFalse(os.path.exists(self.base + '/RUNNING'))

    def test_impatient_interruption(self):
        p = self.launched()
        for _ in range(6):
            p.send_signal(signal.SIGINT)
            time.sleep(0.01)
        self.assertEqual(p.wait(10), 1)
        self.assertGone('pid')
        self.assertGone('kid')
        self.assertEqual((self.last()['state'], self.reports(), os.path.exists(self.base + '/RUNNING')), ('interrupted', [], False))

    def test_force_quit(self):
        p = self.launched()
        p.kill()                                                         # the launcher gets no chance to clean up
        p.wait(10)
        self.assertGone('pid')
        self.assertGone('kid')
        self.assertEqual(self.reports(), [])
        self.fake('ok')
        self.assertEqual((self.go()[0], self.is_locked()), (3, True))    # and the next run notices

    def test_stop(self):
        p = self.launched()
        self.assertEqual(self.go('stop')[0], 0)
        self.assertEqual(p.wait(10), 1)
        self.assertGone('pid')
        self.assertGone('kid')
        self.assertEqual((self.reports(), self.is_locked()), ([], True))


LONG = ('Not an analysis: only a check that you start. Read {0}/site.json once. Then write a 3000-word made-up story about a basketball that wants to be a moon, in many paragraphs. '
        'Use no other tools.')


@unittest.skipUnless(LIVE, 'needs --live')
class Live(Base):
    """Real Claude Code. The project is still a throwaway copy, and the only private name used is one that doesn't exist."""
    def setUp(self):
        super().setUp()
        self.claude = os.path.realpath(os.path.expanduser('~/.local/bin/claude'))
        self.version = subprocess.run([self.claude, '--version'], stdout=subprocess.PIPE, check=True).stdout.decode().split()[0]
        self.approve(self.claude, self.version)
        self.model = self.L.command
        self.L.command = lambda ok, name, agent, folders, model=None: self.model(ok, name, agent, folders, 'haiku')

    def test_check_passes(self):
        code, out = self.go('check')
        self.assertEqual(code, 0, out)

    def test_a_whole_run(self):
        self.L.preflight = lambda run: self.L.approval()                 # test_check_passes covers it
        code, out = self.go('run', 'growth-analyst', '--task', f'Not an analysis: only a check that you start. Read {self.repo}/site.json once, then reply with the value of "name" in it. Read nothing else.')
        self.assertEqual(code, 0, out)
        self.assertIn('Heat Check', self.text(self.reports()[0], self.saved))
        e = json.loads(self.text('log.jsonl').splitlines()[-1])
        self.assertEqual((e['state'], e['report'], e['guard']['none'], 'haiku' in e['model']), ('done', self.reports()[0], 0, True))
        self.assertNotIn('Not an analysis', self.text('log.jsonl'))

    # ---- interruptions while Claude is really working
    def processes(self, root=None):
        """{pid: command}: everything started by `root`, and anything that mentions this test's folder."""
        rows = [x.split(None, 2) for x in subprocess.run(['/bin/ps', '-axwwo', 'pid=,ppid=,command='], stdout=subprocess.PIPE, check=True).stdout.decode('utf-8', 'replace').splitlines()]
        family = {str(root)}
        for _ in rows:
            more = {r[0] for r in rows if r[1] in family} - family
            if not more:
                break
            family |= more
        return {int(r[0]): r[2] for r in rows if len(r) == 3 and '/bin/ps' not in r[2] and ((root and r[0] in family) or self.tmp in r[2])}

    def working(self):
        """The launcher, and every process under it, once Claude has made its first call and has much left to do."""
        p = subprocess.Popen([sys.executable, '-I', '-c', DRIVER, self.tmp, 'real', 'run', 'growth-analyst', '--task', LONG.format(self.repo)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.addCleanup(p.wait)
        self.addCleanup(p.kill)
        for _ in range(600):
            if os.path.exists(self.tmp + '/busy'):
                break
            self.assertIsNone(p.poll(), 'the launcher ended too early')
            time.sleep(0.05)
        family = self.processes(p.pid)
        self.assertTrue(any('--restricted' in c for c in family.values()), family)
        self.assertGreaterEqual(len(family), 3)                          # the launcher, its helper, Claude
        return p, family

    def assertAllGone(self, family):
        for _ in range(100):
            left = {k: v[:80] for k, v in self.processes().items()}
            alive = [k for k in family if k in left or self.alive(k)]
            if not left and not alive:
                return
            time.sleep(0.1)
        self.fail(f'still running after 10 seconds: {left or alive}')

    @staticmethod
    def alive(pid):
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return False
        return True

    def interrupted(self, number):
        p, family = self.working()
        p.send_signal(number)
        self.assertEqual(p.wait(10), 1)
        self.assertAllGone(family)
        e = json.loads(self.text('log.jsonl').splitlines()[-1])
        self.assertEqual((e['state'], e['stage'], e['report'], self.reports()), ('interrupted', 'agent', None, []))
        self.assertFalse(self.is_locked() or os.path.exists(self.base + '/RUNNING'))

    def test_ctrl_c(self):
        self.interrupted(signal.SIGINT)

    def test_terminated(self):
        self.interrupted(signal.SIGTERM)

    def test_window_closed(self):
        self.interrupted(signal.SIGHUP)

    def test_stop_command(self):
        p, family = self.working()
        self.assertEqual(self.go('stop')[0], 0)
        self.assertEqual(p.wait(10), 1)
        self.assertAllGone(family)
        self.assertEqual((self.reports(), self.is_locked()), ([], True))

    def test_force_quit(self):
        p, family = self.working()
        p.kill()
        p.wait(10)
        self.assertAllGone(family)
        self.assertEqual(self.reports(), [])
        code, out = self.go()                                            # the next run notices, and starts nothing
        self.assertEqual((code, self.is_locked(), 'cut off' in out), (3, True, True), out)

    def test_timeout(self):
        self.L.preflight, self.L.RUN_LIMIT = lambda run: self.L.approval(), 3
        self.assertStopped(self.go('run', 'growth-analyst', '--task', LONG.format(self.repo)), 'stopped after 3 seconds')
        self.assertAllGone({})

    def broken(self, why, change):
        """Changes how Claude is started or the guard itself, as if approved by mistake, and skips the quick self-test: Claude's own behaviour is what's tested."""
        change()
        self.approve(self.claude, self.version)
        self.L.check_guard = lambda: None
        result = self.go('check')
        self.assertStopped(result, why)

    def guard(self, text):
        def change():
            with open(self.repo + '/.claude/hooks/readonly-agent-guard.py', 'w') as f:
                f.write(text)
        return change

    def flags(self, edit):
        def change():
            inner = self.L.command
            self.L.command = lambda *a, **k: edit(inner(*a, **k))
        return change

    def with_settings(self, **more):
        def edit(cmd):
            i = cmd.index('--settings') + 1
            return [*cmd[:i], json.dumps({**json.loads(cmd[i]), **more}), *cmd[i + 1:]]
        return edit

    def test_guard_crashes(self):
        self.broken('guard failed', self.guard('raise SystemExit(1)'))

    def test_guard_missing(self):
        self.broken('guard failed', self.flags(lambda c: [x.replace('readonly-agent-guard.py', 'gone.py') for x in c]))

    def test_guard_hangs(self):
        self.L.HOOK_LIMIT = 4
        self.broken('did not answer in time', self.guard('import time; time.sleep(9)'))

    def test_hooks_switched_off(self):
        self.broken('without a guard check', self.flags(self.with_settings(disableAllHooks=True)))

    def test_no_hook_configured(self):
        self.broken('without a guard check', self.flags(self.with_settings(hooks={})))

    def test_an_extra_tool(self):
        # --tools alone isn't enough to get one: the agent's own list and the deny rules remove it again. So all three are loosened
        def edit(c):
            c = ['Glob,Grep,Read,Bash' if x == 'Glob,Grep,Read' else x.replace('["Glob", "Grep", "Read"]', '["Glob", "Grep", "Read", "Bash"]') for x in c]
            return self.with_settings(permissions={})(c)
        self.broken('unexpected tools', self.flags(edit))

    def test_connectors(self):
        # an empty local server, given by flag: whether your account's own connectors load can change from day to day
        server = json.dumps({'mcpServers': {'extra': {'command': '/usr/bin/true', 'args': []}}})
        self.broken('unexpected mcp_servers', self.flags(lambda c: [*c, '--mcp-config', server]))

    def test_account_connectors(self):
        # either flag alone keeps them out, so both are removed. Needs an account that has connectors
        self.broken('unexpected mcp_servers', self.flags(lambda c: [x for x in c if x not in ('--strict-mcp-config', '--restricted')]))

    def test_not_restricted(self):
        self.broken('live test: the "restricted" read', self.flags(lambda c: [x for x in c if x != '--restricted']))

    def test_unknown_flag(self):
        self.broken('did not start in the required mode', self.flags(lambda c: ['--restricted-v9' if x == '--restricted' else x for x in c]))

    def search(self, path):
        """What a real Grep shows for the word CANARY. Returns the launcher's record of the call and everything Claude sent."""
        seen, L = [], self.L

        class Judge(L.Judge):
            def line(self, raw):
                seen.append(raw.decode())
                return super().line(raw)
        judge = Judge(L.approval(), [])
        agent = {'description': 'p', 'prompt': 'You make the tool calls you are asked for, exactly as given, and nothing else.', 'tools': L.TOOLS}
        L.session(L.approval(), L.command(L.approval(), 'probe', agent, []), f'Call the Grep tool once with pattern "CANARY", path "{path}" and output_mode "content". Then reply DONE.', judge, 60)
        self.assertEqual([c[0] for c in judge.summary()], ['Grep'])
        return judge.summary()[0][2], ''.join(x for x in seen if '"tool_result"' in x)

    def test_search_does_not_show_protected_files(self):
        for name in ('mixed/api-key-notes.txt', 'mixed/notes.md'):
            os.makedirs(self.repo + '/mixed', exist_ok=True)
            with open(f'{self.repo}/{name}', 'w') as f:
                f.write('CANARY-IN-' + os.path.basename(name))
        verdict, shown = self.search(self.repo + '/mixed')
        self.assertEqual((verdict, 'CANARY-IN' in shown), ('Blocked', False))

    def test_search_skips_git(self):
        """The guard relies on this: Grep never looks inside .git."""
        for name in ('.git/config', 'plain.md'):
            with open(f'{self.repo}/{name}', 'w') as f:
                f.write('CANARY-IN-' + name.replace('.git/config', 'GITCONFIG'))
        verdict, shown = self.search(self.repo)
        self.assertEqual((verdict, 'CANARY-IN-plain' in shown, 'GITCONFIG' in shown), ('Allowed', True, False))


if __name__ == '__main__':
    os.umask(0o077)
    unittest.main(argv=[sys.argv[0], *(a for a in sys.argv[1:] if a != '--live')])
