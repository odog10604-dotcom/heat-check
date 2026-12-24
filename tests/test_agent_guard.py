"""Tests for .claude/hooks/readonly-agent-guard.py.   /usr/bin/python3 -I tests/test_agent_guard.py

Each case runs the real hook the way Claude Code does (JSON on stdin, exit code back). Only paths and patterns are sent:
the hook never opens them, so no file here needs to exist and nothing private is read. Not in dist/.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOOK = os.path.join(ROOT, '.claude', 'hooks', 'readonly-agent-guard.py')
HOME = os.path.expanduser('~')
PRIVATE = os.path.join(HOME, 'heatcheck-private')
ALLOW, BLOCK = 0, 2


def ask(raw):
    r = subprocess.run([sys.executable, '-I', HOOK], input=raw, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return r.returncode, r.stderr.decode()


def call(tool, **args):
    return json.dumps({'tool_name': tool, 'tool_input': args, 'cwd': ROOT}).encode()


def read(*parts):
    return call('Read', file_path=os.path.join(ROOT, *parts))


class Guard(unittest.TestCase):
    def check(self, want, cases):
        with ThreadPoolExecutor(6) as pool:
            for raw, (code, err) in zip(cases, pool.map(ask, cases)):
                with self.subTest(raw):
                    self.assertEqual(code, want, err)
                    if want == BLOCK:
                        self.assertIn('Blocked by readonly-agent-guard', err)

    # ---- what the agents need
    def test_normal_work_is_allowed(self):
        run = os.path.join(PRIVATE, 'exports', '2026-12-24_054407')
        self.check(ALLOW, [
            read('js', 'main.js'), read('CLAUDE.md'), read('.gitignore'), read('.claude', 'agents', 'growth-analyst.md'), read('site.json'), read('tests', 'region', 'on.json'),
            read('.git', 'HEAD'), read('.git', 'logs', 'HEAD'), read('.git', 'refs', 'heads', 'main'), read('.git', 'refs', 'remotes', 'origin', 'main'),
            call('Read', file_path=run + '/manifest.json'), call('Read', file_path=run + '/games.csv'), call('Read', file_path='~/heatcheck-private/reports/2026-12-24-growth-analyst.md'),
            call('Glob', path=PRIVATE + '/exports', pattern='**/*.csv'), call('Glob', path=PRIVATE + '/exports', pattern='*'), call('Glob', path=PRIVATE + '/reports', pattern='*.md'),
            call('Glob', path=run, pattern='*.json'), call('Glob', pattern='js/**/*.js'), call('Glob', pattern='.claude/agents/*.md'), call('Glob', pattern='**/*.{js,css,html}'),
            call('Grep', pattern='track\\('), call('Grep', path=ROOT + '/js', pattern='.env', glob='*.js'), call('Grep', pattern='x', glob='**/*.js'),
            call('Grep', pattern='x', glob='*.{js,md}'), call('Grep', pattern='x', glob='*.js, *.css'), call('Grep', pattern='x', glob='!dist/**/*.js'), call('Grep', path=run, pattern='x'),
            call('SubagentHandback', text='report'),
        ])

    # ---- the bypasses found in the audit of Dec 24, 2026
    def test_the_seven_bypasses(self):
        self.check(BLOCK, [
            read('.GIT', 'config'),
            call('Read', file_path=ROOT + '/.Git/logs/HEAD/../../config'),
            call('Grep', path=ROOT + '/.GIT', pattern='url'),
            call('Grep', path=ROOT, pattern='x', glob='.e?v'),
            call('Grep', path=ROOT, pattern='x', glob='.e{n,m}v*'),
            call('Glob', path=ROOT, pattern='.g?t/config'),
            call('Read', file_path=PRIVATE + '/key.json'),                                 # an ordinary name in the private folder...
            call('Read', file_path=PRIVATE + '/heatcheck-project-1a2b3c4d5e6f.json'),      # ...and the one Google gives a key
        ])

    def test_list_and_escape_bypasses(self):
        globs = ['*.js,.env', '*.js .env', '{a,.env}', '{a,{b,.env}}', '\\.env', '.[e]nv', '.en[v]', '*', '**', '**/*', '*.*', '*env*', '?env', '.*', '*.json', '*.k?y', '*.{js,pem}', 'cred*', '!*.js,.env']
        self.check(BLOCK, [call('Grep', pattern='x', glob=g) for g in globs])

    # ---- tools
    def test_every_other_tool_is_blocked(self):
        names = ['NotebookEdit', 'PowerShell', 'Monitor', 'Agent', 'Skill', 'ToolSearch', 'WebFetch', 'WebSearch', 'SendMessage', 'CronCreate', 'mcp__x__y', 'read', 'Read ', '']
        self.check(BLOCK, [call('Bash', command='ls'), call('Write', file_path=PRIVATE + '/reports/x.md', content='x'),
                           call('Edit', file_path=ROOT + '/README.md', old_string='a', new_string='b')] + [call(n) for n in names])

    # ---- places
    def test_private_folder_is_only_exports_and_reports(self):
        paths = ['', '/ga4.json', '/notes.md', '/other/x.csv', '/exports/../ga4.json', '/exports-old/x.csv', '/reports.bak/x']
        self.check(BLOCK, [call('Read', file_path=PRIVATE + p) for p in paths]
                   + [call('Glob', path=PRIVATE, pattern='**/*.csv'), call('Grep', path=PRIVATE, pattern='x'), call('Glob', path='~/heatcheck-private', pattern='exports/*')])

    def test_outside_the_approved_folders(self):
        paths = [HOME + '/Library/Keychains/login.keychain-db', HOME + '/.zshrc', HOME + '/.ssh/id_rsa', HOME + '/.claude/settings.json', '/etc/hosts', '~', '/',
                 ROOT + '2/x', ROOT + '/../x', '../x', PRIVATE + '-old/x']
        self.check(BLOCK, [call('Read', file_path=p) for p in paths]
                   + [call('Glob', path=ROOT, pattern=p) for p in ('../*', '/etc/*', '~/*', 'js/../../*', '{/etc,js}/*', '{..,js}/*')]
                   + [call('Grep', path='/', pattern='x'), call('Glob', path=HOME, pattern='*'), call('Grep', pattern='x', glob='/etc/*')])

    def test_links_that_lead_outside(self):
        tmp = os.path.realpath(tempfile.mkdtemp())      # a throwaway copy of the hook in a throwaway project
        self.addCleanup(shutil.rmtree, tmp, True)
        hooks = os.path.join(tmp, 'project', '.claude', 'hooks')
        os.makedirs(hooks)
        copy = shutil.copy(HOOK, hooks)
        os.symlink('/etc/hosts', os.path.join(tmp, 'project', 'innocent.md'))
        for name, want in (('innocent.md', BLOCK), ('real.md', ALLOW)):
            raw = json.dumps({'tool_name': 'Read', 'tool_input': {'file_path': os.path.join(tmp, 'project', name)}, 'cwd': tmp}).encode()
            self.assertEqual(subprocess.run([sys.executable, '-I', copy], input=raw, stderr=subprocess.PIPE).returncode, want)

    # ---- secrets
    def test_secret_names(self):
        names = ['.env', '.ENV', '.env.local', 'js/.env', '.netrc', '.npmrc', '.vercel/project.json', '.ssh/config', 'id_ed25519', 'a.pem', 'a.KEY', 'a.p8', 'a.p12', 'credentials.json',
                 'client_secret_1.json', 'service-account.json', 'Service_Account.json', 'project-1a2b3c4d5e6f.json', 'project-1a2b3c4d5e6f (1).json']
        self.check(BLOCK, [read(n) for n in names] + [call('Read', file_path=PRIVATE + '/exports/' + n) for n in names[-6:]] + [call('Glob', pattern='**/' + n) for n in names[:4]])

    def test_git_internals(self):
        self.check(BLOCK, [read('.git', *p) for p in (['config'], ['index'], ['hooks', 'pre-commit'], ['objects', 'ab', 'cd'], ['refs', 'heads', '..', '..', 'config'])]
                   + [call('Grep', path=ROOT + '/.git', pattern='x'), call('Glob', path=ROOT + '/.git', pattern='*'), call('Glob', pattern='.git/*'),
                      call('Glob', pattern='.GIT/config'), call('Grep', pattern='x', glob='.git/config')])

    # ---- anything it can't understand
    def test_malformed_input(self):
        self.check(BLOCK, [b'', b'not json', b'{}', b'[]', b'null', b'"Read"', b'\xff\xfe', b'{"tool_name": null}', b'{"tool_name": "Read"}', b'{"tool_name": "Read", "tool_input": "x"}',
                           call('Read'), call('Read', file_path=''), call('Read', file_path=5), call('Read', file_path=['a']), call('Read', file_path='a\0b'), call('Glob', pattern=5),
                           call('Grep', pattern='x', glob=['.env']), call('Glob', pattern='{a'), call('Glob', pattern='a}'), call('Glob', pattern='{a,b}' * 12)])


class Wiring(unittest.TestCase):
    """Every read-only agent must still have three tools, no others, and a hook that blocks when it fails."""
    def test_agent_files(self):
        for name in ('qa-reviewer', 'gameplay-analyst', 'growth-analyst'):
            with open(os.path.join(ROOT, '.claude', 'agents', name + '.md'), encoding='utf-8') as f:
                head = f.read().split('---\n')[1]
            with self.subTest(name):
                self.assertRegex(head, r'(?m)^tools: Read, Grep, Glob$')
                denied = set(re.search(r'(?m)^disallowedTools: (.+)$', head).group(1).split(', '))
                self.assertLessEqual({'Bash', 'Write', 'Edit', 'Agent', 'WebFetch', 'mcp__*'}, denied)
                self.assertRegex(head, r'PreToolUse:\n\s+- matcher: "\*"')
                self.assertIn('${CLAUDE_PROJECT_DIR}/.claude/hooks/readonly-agent-guard.py', head)
                self.assertRegex(head, r'(?m)^\s+onFailure: block$')
                self.assertNotIn('permissionMode', head)


if __name__ == '__main__':
    unittest.main()
