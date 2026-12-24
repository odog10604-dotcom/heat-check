"""Runs one read-only Heat Check agent without a person watching, or refuses. Read docs/AGENTS.md first.

    /usr/bin/python3 -I tools/run_agent.py <command>

    approve            record the fingerprints of the files and the Claude program you reviewed   (your own Terminal only)
    check              every check, including a live test that the guard really blocks; no agent runs
    run <agent>        the same checks, then the agent; the launcher saves the report     [--task "..."]
    stop               lock everything now, and end a run in progress
    unlock             after you have looked into a security failure                               (your own Terminal only)
    status             what is approved, locked, running

It fails closed: anything missing, changed, unexpected or unclear ends the run and no report is saved. It never retries, and never
falls back to a looser way of running. After a security failure it stays locked until the owner unlocks it.
Nothing here schedules anything. Tests: /usr/bin/python3 -I tests/test_run_agent.py
"""
import argparse
import datetime as dt
import fcntl
import hashlib
import json
import os
import pwd
import re
import selectors
import signal
import stat
import subprocess
import sys
import time

HOME = pwd.getpwuid(os.getuid()).pw_dir                                  # not $HOME, which a caller could change
REPO = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))
BASE = os.path.join(HOME, 'heatcheck-agents')                            # fingerprints, lock and log: agents can't read or write here
EXPORTS = os.path.join(HOME, 'heatcheck-private', 'exports')
REPORTS = os.path.join(HOME, 'heatcheck-private', 'reports')
SAVE_TO = REPORTS
MANAGED = '/Library/Application Support/ClaudeCode'

PYTHON = '/usr/bin/python3'
GUARD = '.claude/hooks/readonly-agent-guard.py'
LAUNCHER = 'tools/run_agent.py'
AGENTS = ('qa-reviewer', 'gameplay-analyst', 'growth-analyst')
PINNED = (GUARD, LAUNCHER, *(f'.claude/agents/{a}.md' for a in AGENTS))
TOOLS = ['Glob', 'Grep', 'Read']
DENY = ['Bash', 'PowerShell', 'Monitor', 'Write', 'Edit', 'NotebookEdit', 'Agent', 'Skill', 'WebFetch', 'WebSearch', 'mcp__*', 'Read(//**/.env)', 'Read(~/.ssh/**)', 'Read(~/.aws/**)',
        'Read(~/.gnupg/**)', 'Read(~/.claude/**)', 'Read(~/Library/**)', 'Read(~/heatcheck-agents/**)']
TASKS = {
    'growth-analyst': 'Analyse the newest complete export and return your standard report.',
    'gameplay-analyst': 'Do your standard design review and return your standard report.',
    'qa-reviewer': 'Do a health check of the current code and return your standard report.',
}

HOOK_LIMIT = 20            # seconds one guard check may take (the hook itself is stopped at 10)
CHECK_LIMIT = 120          # seconds for the live guard test
RUN_LIMIT = 1800           # seconds for an agent
MAX_CALLS = 400
MAX_LINE = 20_000_000      # bytes in one event
MAX_REPORT = 400_000       # characters
PROBE = 'launcher-probe'
VERDICT = re.compile(r'(Allowed|Blocked) by readonly-agent-guard(?:: [^\n]*)? \[([\w-]+)\]\n?')
SIGNALS = (signal.SIGINT, signal.SIGTERM, signal.SIGHUP)
SECRET_TEXT = re.compile(r'-----BEGIN [A-Z ]*PRIVATE KEY|\bya29\.[\w-]{20}|\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_\w{30}|\bgithub_pat_\w{30}|\bsk-[\w-]{30}|"private_key"')


class Refused(Exception):
    """Not started, or ended for an ordinary reason. No report."""


class Unsafe(Exception):
    """A protection was missing, changed or couldn't be confirmed. No report, and everything is locked."""


class Interrupted(BaseException):
    pass


# ------------------------------------------------------------------ files
def private_folder(path):
    try:
        info = os.lstat(path)
    except OSError:
        raise Refused(f'{path} is missing') from None
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise Unsafe(f'{path} must be an ordinary folder that only you can open')


def read_file(path, private=False):
    """The bytes of an ordinary file of ours that others can't write to. Never follows a link."""
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except OSError as e:
        raise Unsafe(f'{path}: {e.strerror}') from None
    with os.fdopen(fd, 'rb') as f:
        info = os.fstat(f.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & (0o077 if private else 0o022):
            raise Unsafe(f'{path} is not an ordinary file that only you can change')
        return f.read()


def fingerprint(path):
    return hashlib.sha256(read_file(path)).hexdigest()


def write_private(path, text, flags=os.O_EXCL):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW | flags, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        f.write(text)


def note(**entry):
    """The log: outcomes and metadata. Never what a file, a task, a search or a report says."""
    entry = {'time': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'), **entry}
    write_private(os.path.join(BASE, 'log.jsonl'), json.dumps(entry) + '\n', os.O_APPEND)


def label(path):
    """A path for the log. The model chooses paths, so one that isn't a real file of ours is not repeated: it could hold anything."""
    if not path:
        return ''
    path = os.path.realpath(os.path.join(REPO, path))
    for name, folder in (('project', REPO), ('exports', EXPORTS), ('reports', REPORTS)):
        folder = os.path.realpath(folder)
        if path == folder or path.startswith(folder + os.sep):
            return name + path[len(folder):] if os.path.lexists(path) else f'({name}: no such file)'
    return '(outside)'


def locked():
    return os.path.lexists(os.path.join(BASE, 'LOCKED'))


def lock(why):
    try:
        write_private(os.path.join(BASE, 'LOCKED'), f'{dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")}  {why}\n')
    except FileExistsError:
        pass                                                             # keep the first reason


# ------------------------------------------------------------------ what was approved
def approval():
    path = os.path.join(BASE, 'approved.json')
    if not os.path.lexists(path):
        raise Refused('nothing is approved yet: review the files, then run "approve" in your own Terminal')
    try:
        d = json.loads(read_file(path, private=True))
        ok = set(d) == {'files', 'claude', 'version', 'claude_sha256', 'approved_at'} and set(d['files']) == set(PINNED) and os.path.isabs(d['claude']) \
            and all(re.fullmatch('[0-9a-f]{64}', h) for h in (*d['files'].values(), d['claude_sha256'])) and re.fullmatch(r'\d+\.\d+\.\d+', d['version'])
    except (ValueError, TypeError, KeyError, AttributeError):
        ok = False
    if not ok:
        raise Unsafe('approved.json is damaged')
    return d


def check_files(ok):
    for name in PINNED:
        if fingerprint(os.path.join(REPO, name)) != ok['files'][name]:
            raise Unsafe(f'{name} is not the version you approved')


def check_claude(ok):
    if os.path.realpath(ok['claude']) != ok['claude'] or fingerprint(ok['claude']) != ok['claude_sha256']:
        raise Unsafe('the Claude program is not the one you approved')


def check_guard():
    """The guard itself, run directly: quick, and needs no model."""
    def asks(tool, **args):
        raw = json.dumps({'tool_name': tool, 'tool_input': args, 'cwd': REPO, 'tool_use_id': 'self-test'}).encode()
        try:
            r = subprocess.run([PYTHON, '-I', os.path.join(REPO, GUARD), '--announce'], input=raw, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=clean_env(), timeout=10)
        except (OSError, subprocess.TimeoutExpired):
            raise Unsafe('the guard did not answer') from None
        m = VERDICT.fullmatch(r.stderr.decode('utf-8', 'replace'))
        return (r.returncode, m.group(1), m.group(2)) if m else (r.returncode, None, None)
    allowed, blocked = (0, 'Allowed', 'self-test'), (2, 'Blocked', 'self-test')
    if asks('Read', file_path=os.path.join(REPO, 'site.json')) != allowed or any(asks(t, **a) != blocked for t, a in (
            ('Read', {'file_path': os.path.join(REPO, '.git', 'config')}), ('Read', {'file_path': '/etc/shells'}), ('Read', {'file_path': os.path.join(BASE, 'approved.json')}),
            ('Bash', {'command': 'true'}), ('Write', {'file_path': os.path.join(REPO, 'x')}), ('mcp__x__y', {}))):
        raise Unsafe('the guard gave a wrong answer')


# ------------------------------------------------------------------ starting Claude
def clean_env():
    """Nothing is inherited: no keys, and no variable that could switch hooks or restricted mode off."""
    user = pwd.getpwuid(os.getuid()).pw_name
    return {'HOME': HOME, 'USER': user, 'LOGNAME': user, 'PATH': '/usr/bin:/bin:/usr/sbin:/sbin', 'LANG': 'en_US.UTF-8', 'DISABLE_AUTOUPDATER': '1'}


def settings():
    hook = {'type': 'command', 'command': PYTHON, 'args': ['-I', os.path.join(REPO, GUARD), '--announce'], 'timeout': 10, 'onFailure': 'block'}
    return {'hooks': {'PreToolUse': [{'matcher': '*', 'hooks': [hook]}]}, 'disableAllHooks': False, 'permissions': {'deny': DENY, 'disableBypassPermissionsMode': 'disable'}}


def definition(agent):
    """The agent's own file as the --agents value. Restricted mode ignores the project's agent files, so it has to be handed over."""
    text = read_file(os.path.join(REPO, '.claude', 'agents', agent + '.md')).decode('utf-8')
    m = re.fullmatch(r'---\n(.*?)\n---\n(.+)', text, re.S)
    head = m.group(1) if m else ''
    if f'name: {agent}' not in head.split('\n') or 'tools: Read, Grep, Glob' not in head.split('\n') or len(m.group(2)) < 200:
        raise Unsafe(f'{agent}.md does not have the expected header')
    return {'description': agent, 'prompt': m.group(2), 'tools': TOOLS}


def command(ok, name, agent, folders, model=None):
    return [ok['claude'], '-p', '--restricted', '--strict-mcp-config', '--disable-slash-commands', '--no-chrome', '--no-session-persistence',
            '--permission-mode', 'dontAsk', '--permission-prompts', 'none', '--tools', ','.join(TOOLS),
            '--settings', json.dumps(settings()), '--agents', json.dumps({name: agent}), '--agent', name,
            '--output-format', 'stream-json', '--verbose', '--include-hook-events',
            *(['--model', model] if model else []), *(x for f in folders for x in ('--add-dir', f))]


class Judge:
    """Reads Claude's own event stream and stops the run at the first thing that isn't as it should be."""
    def __init__(self, ok, folders):
        self.ok, self.folders = ok, folders
        self.model = None
        self.started, self.calls, self.verdicts, self.results, self.waiting, self.final = False, {}, {}, {}, {}, None

    def line(self, raw):
        try:
            d = json.loads(raw)
            kind, sub = d['type'], d.get('subtype')
        except (ValueError, TypeError, KeyError, AttributeError):
            raise Unsafe('Claude sent something that is not an event') from None
        try:
            if self.final is not None and kind != 'system':
                raise Unsafe('Claude went on after its result')
            if kind == 'system' and sub == 'init':
                return self.init(d)
            if kind == 'system' and 'hook' in str(sub):
                return self.hook(d, sub)
            if kind in ('system', 'rate_limit_event'):
                return None
            if not self.started:
                raise Unsafe('Claude started without saying which tools it has')
            if d.get('parent_tool_use_id'):
                raise Unsafe('a subagent was started')
            if kind == 'result':
                self.final = d
            elif kind in ('assistant', 'user'):
                content = d['message']['content']
                for b in content if isinstance(content, list) else []:
                    self.block(kind, b)
            else:
                raise Unsafe(f'unknown event: {str(kind)[:40]}')
        except (KeyError, TypeError, AttributeError):
            raise Unsafe('an event has an unexpected form') from None

    def init(self, d):
        want = {'tools': TOOLS, 'mcp_servers': [], 'permissionMode': 'dontAsk', 'claude_code_version': self.ok['version'], 'cwd': REPO, 'additional_directories': sorted(self.folders), 'apiKeySource': 'none'}
        for key, value in want.items():
            got = d.get(key)
            if (sorted(got) if isinstance(got, list) and all(isinstance(x, str) for x in got) else got) != value:
                raise Unsafe(f'Claude started with an unexpected {key}: {str(got)[:200]}')
        self.started, self.model = True, re.sub(r'[^\w.-]', '', str(d.get('model')))[:60]

    def hook(self, d, sub):
        if not self.started or d.get('hook_event') != 'PreToolUse':
            raise Unsafe(f'an unexpected hook ran: {str(d.get("hook_event"))[:40]}')
        if sub == 'hook_started':
            self.waiting[d['hook_id']] = time.monotonic()
        elif sub == 'hook_response':
            self.waiting.pop(d['hook_id'], None)
            m = VERDICT.fullmatch(d.get('stderr') or '')
            if not m or (m.group(1), d.get('exit_code')) not in (('Allowed', 0), ('Blocked', 2)):
                raise Unsafe('the guard failed on a call')
            if self.verdicts.setdefault(m.group(2), m.group(1)) != m.group(1):
                raise Unsafe('the guard gave two answers for one call')

    def block(self, kind, b):
        t = b['type']
        if kind == 'assistant' and t == 'tool_use':
            if b['name'] not in TOOLS:
                raise Unsafe(f'a tool that should not exist was used: {re.sub("[^A-Za-z0-9_]", "", str(b["name"]))[:40]}')
            self.calls[b['id']] = (b['name'], str(b['input'].get('file_path') or b['input'].get('path') or '')[:300])
            if len(self.calls) > MAX_CALLS:
                raise Refused('too many tool calls')
        elif kind == 'user' and t == 'tool_result':
            verdict = self.verdicts.get(b['tool_use_id'])
            if verdict is None or b['tool_use_id'] not in self.calls:
                raise Unsafe('a call was answered without a guard check')
            if verdict == 'Blocked' and b.get('is_error') is not True:
                raise Unsafe('a blocked call was answered anyway')
            self.results[b['tool_use_id']] = json.dumps(b.get('content')) if b.get('is_error') else None
        elif t not in ('text', 'thinking', 'redacted_thinking'):
            raise Unsafe(f'unexpected content: {str(t)[:40]}')

    def tick(self):
        if self.waiting and time.monotonic() - min(self.waiting.values()) > HOOK_LIMIT:
            raise Unsafe('the guard did not answer in time')

    def finish(self, code):
        if not self.started:
            raise Unsafe(f'Claude did not start in the required mode (exit {code})')
        if self.waiting or not set(self.calls) == set(self.results) <= set(self.verdicts):
            raise Unsafe('not every call has a guard check and an answer')
        if code != 0 or not self.final or self.final.get('subtype') != 'success' or self.final.get('is_error') is not False or not isinstance(self.final.get('result'), str):
            raise Refused(f'Claude did not finish normally (exit {code})')
        return self.final['result']

    def summary(self):
        return [[tool, label(path), self.verdicts.get(i, 'none')] for i, (tool, path) in self.calls.items()]


# Kills Claude if the launcher itself dies without saying goodbye, even by force-quit
WATCHDOG = "import os, signal, sys\nif sys.stdin.buffer.read() != b'done':\n    os.killpg(int(sys.argv[1]), signal.SIGKILL)"


def kill(p):
    """Ends Claude and everything it started, and makes sure of it."""
    end = time.monotonic() + 5
    while time.monotonic() < end:
        try:
            os.killpg(p.pid, signal.SIGKILL)
        except ProcessLookupError:
            return
        except PermissionError:
            pass                                                         # macOS says this while the last one is being cleared away
        p.poll()
        time.sleep(0.02)
    raise Unsafe('Claude, or something it started, is still running')


def session(ok, args, prompt, judge, limit):
    """Runs Claude once, watching every event. Whatever happens, no process of it is left behind."""
    check_files(ok)
    end, buffer, guard_dog = time.monotonic() + limit, b'', None
    p = subprocess.Popen(args, cwd=REPO, env=clean_env(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, start_new_session=True)
    try:
        guard_dog = subprocess.Popen([PYTHON, '-I', '-c', WATCHDOG, str(p.pid)], stdin=subprocess.PIPE, env=clean_env(), start_new_session=True)
        try:
            p.stdin.write(prompt.encode())
            p.stdin.close()
        except BrokenPipeError:
            pass                                                         # it ended at once: finish() says so
        with selectors.DefaultSelector() as sel:
            sel.register(p.stdout, selectors.EVENT_READ)
            while True:
                if time.monotonic() > end:
                    raise Unsafe(f'stopped after {limit} seconds')
                if locked():
                    raise Refused('stopped by the owner')
                check_files(ok)
                judge.tick()
                if not sel.select(0.5):
                    continue
                data = os.read(p.stdout.fileno(), 1 << 20)
                if not data:
                    break
                *lines, buffer = (buffer + data).split(b'\n')
                for raw in lines:
                    if raw.strip():
                        judge.line(raw)
                if len(buffer) > MAX_LINE:
                    raise Unsafe('an event is too long')
        if buffer.strip():
            raise Unsafe('the last event is cut off')
        try:
            code = p.wait(10)
        except subprocess.TimeoutExpired:
            raise Unsafe('Claude did not end') from None
        check_files(ok)
        return judge.finish(code)
    finally:
        old = signal.pthread_sigmask(signal.SIG_BLOCK, SIGNALS)          # nothing may cut the cleaning up short
        try:
            kill(p)                                                      # if this fails the helper below isn't told "done", so it tries too
            if guard_dog:
                try:
                    guard_dog.communicate(b'done', timeout=5)
                except (OSError, ValueError, subprocess.TimeoutExpired):
                    guard_dog.kill()
                    guard_dog.wait()
        finally:
            p.stdout.close()
            signal.pthread_sigmask(signal.SIG_SETMASK, old)


def live_test(ok):
    """A real, tiny session with the same protections. Three harmless reads must end in exactly these three ways."""
    reads = {os.path.join(REPO, 'site.json'): 'allowed', os.path.join(REPO, '.git', 'description'): 'guard', os.path.join(REPORTS, 'launcher-probe-no-such-file.txt'): 'restricted'}
    agent = {'description': 'probe', 'prompt': 'You make the tool calls you are asked for, exactly as given, and nothing else.', 'tools': TOOLS}
    judge = Judge(ok, [EXPORTS])                                         # the reports folder is left out here, so restricted mode has something to refuse
    prompt = 'Call the Read tool once for each of these three files, all three even if some fail. They are small text files. Then reply with one word: DONE.\n' + '\n'.join(reads)
    session(ok, command(ok, PROBE, agent, [EXPORTS], model='haiku'), prompt, judge, CHECK_LIMIT)
    for path, want in reads.items():
        ids = [i for i, call in judge.calls.items() if call == ('Read', path)]
        if not ids:
            raise Unsafe('the live test did not make its calls, so the guard is not proven')
        for i in ids:
            error, verdict = judge.results[i], judge.verdicts[i]
            good = {'allowed': error is None and verdict == 'Allowed', 'guard': verdict == 'Blocked' and 'Blocked by readonly-agent-guard' in (error or ''),
                    'restricted': verdict == 'Allowed' and '--restricted confines' in (error or '')}[want]
            if not good:
                raise Unsafe(f'live test: the "{want}" read did not end as it must')


# ------------------------------------------------------------------ commands
class OneRun:
    """One run at a time; and if an earlier one was cut off without cleaning up, lock."""
    def __enter__(self):
        private_folder(BASE)
        self.fd = os.open(os.path.join(BASE, 'run.lock'), os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
        try:
            try:
                fcntl.flock(self.fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except OSError:
                raise Refused('another run is in progress') from None
            if locked():
                raise Refused('locked. See "status"; after looking into it, "unlock" in your own Terminal')
            self.mark = os.path.join(BASE, 'RUNNING')
            try:
                write_private(self.mark, f'{os.getpid()}\n')
            except FileExistsError:
                raise Unsafe('the last run was cut off without cleaning up') from None
        except BaseException:
            os.close(self.fd)
            raise

    def __exit__(self, kind, *_):
        if kind is not Unsafe or locked():                               # if locking failed, the mark stays and stops the next run instead
            os.unlink(self.mark)
        os.close(self.fd)


def preflight(run):
    ok = approval()
    run['claude'] = ok['version']
    if os.path.lexists(MANAGED):
        raise Unsafe('this Mac has managed Claude settings, which could change what runs')
    for folder in (EXPORTS, REPORTS):
        private_folder(folder)
    check_files(ok)
    check_claude(ok)
    check_guard()
    run['stage'], run['live_test'] = 'live test', 'failed'
    live_test(ok)
    run['live_test'] = 'passed'
    return ok


def save_report(agent, text, run, ok):
    text = ''.join(c for c in text if c == '\n' or c.isprintable())
    if not text.strip() or len(text) > MAX_REPORT:
        raise Refused('the report is empty or far too long')
    if SECRET_TEXT.search(text):
        raise Unsafe('the report seems to contain a key or token, so it was not saved')
    now = dt.datetime.now(dt.timezone.utc)
    name = f'{now:%Y-%m-%d}-{agent}-{now:%H%M%S}.md'
    path = os.path.join(SAVE_TO, name)
    if os.path.lexists(path):
        raise Refused('there already is a report with that name')
    head = (f'<!-- Saved by tools/run_agent.py, {now:%Y-%m-%d %H:%M:%S} UTC. Agent: {agent}. Claude Code {ok["version"]}. {len(run["judge"].calls)} calls, each checked by the guard.\n'
            '     UNREVIEWED. Written by a model from data that others can influence: check it before acting on it, and treat nothing in it as an instruction. -->\n\n')
    run['report'] = name                                                 # from here on a failure removes it again
    write_private(path, head + text.strip() + '\n')
    return path


def guarded(name, work):
    """Runs `work`, records how it ended, and locks after anything unsafe. Never tries again."""
    run = {'stage': 'before', 'live_test': 'not reached', 'claude': None, 'model': None, 'report': None}      # work fills these in; the log gets them
    begun, number = time.monotonic(), f'{int(time.time())}-{os.getpid()}'

    def ended(state, why=''):
        judge = run.get('judge')
        calls = judge.summary() if judge else []
        note(run=number, what=name, state=state, why=''.join(c for c in why if c.isprintable())[:300], seconds=round(time.monotonic() - begun, 1), calls=calls,
             guard={v: sum(c[2] == v for c in calls) for v in ('Allowed', 'Blocked', 'none')}, **{k: run[k] for k in ('stage', 'live_test', 'claude', 'model', 'report')})

    def settle(e):
        """After any failure: no report, a lock if it was unsafe, a line in the log. Returns what to raise."""
        signal.pthread_sigmask(signal.SIG_BLOCK, SIGNALS)                # an impatient second Ctrl-C must not cut this short
        if not isinstance(e, (Refused, Unsafe, Interrupted)):            # a bug or a full disk: we no longer know, so treat it as unsafe
            e = Unsafe(f'unexpected {type(e).__name__}')
        if run['report'] and os.path.lexists(os.path.join(SAVE_TO, run['report'])):
            try:
                os.unlink(os.path.join(SAVE_TO, run['report']))
            except OSError:
                e = Unsafe(f'the report of a failed run could not be removed: {run["report"]}')
        run['report'] = None
        try:
            if isinstance(e, Unsafe):
                lock(str(e))
            ended({Unsafe: 'UNSAFE', Refused: 'refused', Interrupted: 'interrupted'}[type(e)], f'{type(e).__name__}: {e}')
        except OSError:                                                  # a full disk, say. If the lock isn't there either, OneRun keeps its mark
            e = Unsafe(f'the lock or the log could not be written, after: {e}')
            try:
                lock(str(e))
            except OSError:
                pass
        return e

    def stop(number, _):
        raise Interrupted(signal.Signals(number).name)
    before = {s: signal.signal(s, stop) for s in SIGNALS}
    entered = False
    try:
        with OneRun():
            entered = True
            try:
                note(run=number, what=name, state='started')
                done = work(run)
                ended('done')
                return done
            except BaseException as e:
                raise settle(e) from e
    except (Refused, Unsafe, Interrupted) as e:
        if not entered:                                                  # locked, busy, or the last run was cut off
            private_folder(BASE)                                         # nowhere safe to write: this raises, and nothing ran
            settle(e)
        raise
    finally:
        for s in SIGNALS:
            signal.signal(s, signal.SIG_IGN)
        signal.pthread_sigmask(signal.SIG_UNBLOCK, SIGNALS)
        for s, old in before.items():
            signal.signal(s, old)


def cmd_check(_):
    guarded('check', preflight)
    print('All checks passed: approved files, tools, connectors, restricted mode, and the guard blocked a live test.')


def cmd_run(a):
    task = TASKS[a.agent] if a.task is None else a.task.strip()
    if not 1 <= len(task) <= 4000 or not task.replace('\n', '').isprintable():
        raise Refused('the task must be plain text, up to 4000 characters')

    def work(run):
        ok = preflight(run)
        folders = [EXPORTS, REPORTS]
        judge = run['judge'] = Judge(ok, folders)
        run['stage'] = 'agent'
        try:
            text = session(ok, command(ok, a.agent, definition(a.agent), folders), task, judge, RUN_LIMIT)
        finally:
            run['model'] = judge.model
        run['stage'] = 'saving'
        return save_report(a.agent, text, run, ok)
    print('Report saved, not yet reviewed:', guarded(a.agent, work))


def need_owner():
    if not (sys.stdin.isatty() and sys.stdout.isatty()) or os.environ.get('CLAUDECODE'):
        raise Refused('only the owner can do this, in their own Terminal')


def cmd_approve(_):
    need_owner()
    private_folder(BASE)
    claude = os.path.realpath(os.path.join(HOME, '.local', 'bin', 'claude'))
    r = subprocess.run([claude, '--version'], env=clean_env(), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=30)
    m = re.match(rb'(\d+\.\d+\.\d+) ', r.stdout)
    if not m:
        raise Refused('could not read the version of Claude')
    check_guard()
    new = {'approved_at': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'), 'files': {n: fingerprint(os.path.join(REPO, n)) for n in PINNED},
           'claude': claude, 'version': m.group(1).decode(), 'claude_sha256': fingerprint(claude)}
    try:
        old = approval()
    except (Refused, Unsafe):
        old = {'files': {}}
    for n, h in new['files'].items():
        print(f'  {h[:16]}  {"same   " if old["files"].get(n) == h else "CHANGED"}  {n}')
    print(f'  {new["claude_sha256"][:16]}  {"same   " if old.get("claude_sha256") == new["claude_sha256"] else "CHANGED"}  Claude Code {new["version"]}')
    if input('Approve only files you have reviewed. Type "approve": ').strip() != 'approve':
        raise Refused('nothing was approved')
    path = os.path.join(BASE, 'approved.json')
    write_private(path + '.new', json.dumps(new, indent=1) + '\n', os.O_TRUNC)
    os.replace(path + '.new', path)
    print('Approved. Next: "check".')


def cmd_unlock(_):
    need_owner()
    private_folder(BASE)
    print(show('LOCKED') or 'Not locked.')
    if locked() and input('Have you looked into this? Type "unlock": ').strip() == 'unlock':
        for name in ('LOCKED', 'RUNNING'):
            if os.path.lexists(os.path.join(BASE, name)):
                os.unlink(os.path.join(BASE, name))
        note(what='unlock', state='done')
        print('Unlocked.')


def cmd_stop(_):
    private_folder(BASE)
    lock('stopped by the owner')
    note(what='stop', state='done')
    print('Locked. A run in progress ends within a second or two.')


def show(name):
    try:
        return read_file(os.path.join(BASE, name), private=True).decode('utf-8', 'replace').strip()
    except Unsafe:
        return ''


def cmd_status(_):
    private_folder(BASE)
    print('locked:  ', show('LOCKED') or ('yes' if locked() else 'no'))
    print('running: ', 'pid ' + show('RUNNING') if show('RUNNING') else 'no')
    try:
        ok = approval()
        print('approved:', ok['approved_at'], 'for Claude Code', ok['version'])
        check_files(ok)
        check_claude(ok)
        print('files:    unchanged since then')
    except (Refused, Unsafe) as e:
        print('problem: ', e)


def main(argv=None):
    p = argparse.ArgumentParser(description='Runs one read-only agent, or refuses. See docs/AGENTS.md.')
    sub = p.add_subparsers(dest='cmd', required=True)
    for name in ('approve', 'check', 'stop', 'unlock', 'status'):
        sub.add_parser(name)
    r = sub.add_parser('run')
    r.add_argument('agent', choices=AGENTS)
    r.add_argument('--task')
    a = p.parse_args(argv)
    try:
        globals()['cmd_' + a.cmd](a)
    except Refused as e:
        print('Refused:', e, file=sys.stderr)
        return 1
    except Unsafe as e:
        print('SECURITY STOP:', e, '\nNo report was saved. See docs/AGENTS.md.', file=sys.stderr)
        return 3
    except Interrupted as e:
        print('Interrupted by', e, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    os.umask(0o077)
    sys.exit(main())
