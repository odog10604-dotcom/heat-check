"""PreToolUse guard for the read-only agents (qa-reviewer, gameplay-analyst, growth-analyst).

Second layer behind each agent's `tools: Read, Grep, Glob` line. Default deny:
  - any tool that isn't on ALLOWED is blocked, even if someone later adds it to an agent's `tools`;
  - Read / Grep / Glob may only touch this project and two private folders (~/heatcheck-private/exports and /reports);
  - credential-like files and Git internals are blocked, in any mix of capitals (macOS ignores them), except the few
    plain-text Git files that identify a commit;
  - a file pattern may not be able to match any of those either: see check_pattern;
  - Grep shows what is inside files, so it may not search a folder that has a credential-like file anywhere in it: see check_folder.
It judges names, not contents: a secret in an ordinary-looking file is not recognised.

Wired up in each agent's frontmatter with `onFailure: block`, so a crash, timeout or missing file also blocks.
Exit 0 = no objection (normal permission rules still apply). Exit 2 = blocked, reason on stderr.
Run by `python3 -I`; it only reads its input and never writes anything.
With --announce (tools/run_agent.py uses it) each verdict goes to stderr with the id of the call it is about, so the launcher
can match every result to its own check.
Tests: /usr/bin/python3 -I tests/test_agent_guard.py
"""
import fnmatch
import json
import os
import re
import sys

REPORT_TOOLS = {'SubagentHandback', 'StructuredOutput'}   # how a subagent returns its report; they touch no files
PATH_KEYS = {'Read': 'file_path', 'Grep': 'path', 'Glob': 'path'}
PROJECT = os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
PRIVATE = [os.path.realpath(os.path.join(os.path.expanduser('~/heatcheck-private'), d)) for d in ('exports', 'reports')]   # not the folder itself

SECRET = re.compile(
    r'(^|/)(\.env(\..*)?|\.netrc|\.npmrc|\.pypirc|\.git-credentials|\.vercel|\.ssh|\.aws|\.gnupg|id_(rsa|dsa|ecdsa|ed25519)[^/]*'
    r'|[^/]*(credential|secret|service[-_]?account|api[-_]?key)[^/]*|[^/]*\.(pem|key|p8|p12|pfx|keystore)'
    r'|[^/]*-[0-9a-f]{12}[^/]*\.json)(/|$)', re.I)   # the last one is how Google names a service-account key
# names a wildcard must not be able to match
HIDDEN = ['.env', '.env.local', '.git', '.netrc', '.npmrc', '.pypirc', '.git-credentials', '.vercel', '.ssh', '.aws', '.gnupg']
KEYS = ['id_rsa', 'x.pem', 'x.key', 'x.p8', 'x.p12', 'x.pfx', 'x.keystore', 'credentials.json', 'client_secret.json', 'service-account.json', 'x-0a1b2c3d4e5f.json']
GIT_OK = re.compile(r'^\.git/(HEAD|ORIG_HEAD|packed-refs|logs/HEAD|refs/(heads|remotes|tags)/[\w./-]+)$')


ANNOUNCE = '--announce' in sys.argv[1:]
MAX_ENTRIES = 20000      # files and folders one Grep may cover
call_id = ''


def block(why):
    print(f'Blocked by readonly-agent-guard: {why}' + (f' [{call_id}]' if ANNOUNCE else ''), file=sys.stderr)
    sys.exit(2)


def inside(path, root):
    return path == root or path.startswith(root + os.sep)


def expand(pattern):
    """'a{b,c}' -> ab, ac. Gives up on anything odd or huge."""
    todo, done = [pattern], []
    while todo:
        p = todo.pop()
        m = re.search(r'\{([^{}]*)\}', p)
        if m:
            todo += [p[:m.start()] + part + p[m.end():] for part in m.group(1).split(',')]
        else:
            done.append(p)
        if len(todo) + len(done) > 200:
            block('pattern is too complicated')
    return done


def check_pattern(tool, pattern):
    """Glob's pattern and Grep's file filter. A filter can also bring ignored files back into a Grep, so it is held to more."""
    if re.search(r'[\\\[\]()]', pattern):
        block('use only *, **, ? and {a,b} in a file pattern')
    for whole in expand(pattern):
        for p in re.split(r'[\s,]+', whole) if tool == 'Grep' else [whole]:        # Grep takes a list of filters
            p = p.lstrip('!')
            if p.startswith(('/', '~')) or '..' in p or re.search(r'[{}]', p):
                block('use a relative pattern without ..')
            if SECRET.search(p):
                block('pattern targets secrets')
            parts = p.casefold().split('/')
            for i, part in enumerate(parts):
                if part == '.git':
                    block('pattern targets Git internals')
                if not re.search(r'[*?]', part) or (part == '**' and i < len(parts) - 1):     # **/ only means "in any folder"
                    continue
                if tool == 'Glob' and part.strip('*') == '':                                  # Glob only lists names, so * is fine there
                    continue
                names = HIDDEN + (KEYS if tool == 'Grep' or part != '*.json' else [])
                if part.startswith('.') or any(fnmatch.fnmatchcase(n, part) for n in names):
                    block('wildcard could match hidden or secret files; name the folder or file, or use the type filter')


def check_path(tool, raw, cwd):
    raw = os.path.expanduser(raw)
    path = os.path.realpath(raw if os.path.isabs(raw) else os.path.join(cwd, raw))   # resolves .. and symlinks
    root = next((r for r in (PROJECT, *PRIVATE) if inside(path, r)), None)
    if root is None:
        block('path is outside the project and the private exports and reports folders')
    rel = os.path.relpath(path, root)
    if SECRET.search(rel):
        block('path looks like a credential or secret')
    if '.git' in rel.casefold().split('/') and not (tool == 'Read' and GIT_OK.match(rel)):
        block('Git internals are off limits (only HEAD, refs and logs/HEAD can be read)')
    return path, root


def unreadable(err):
    raise err


def check_folder(path, root):
    """Grep reads every file below a folder, so each name there has to pass too. Grep itself skips .git and doesn't follow links."""
    seen = 0
    for folder, dirs, files in os.walk(path, onerror=unreadable):
        if '.git' in dirs:
            dirs.remove('.git')
        for name in dirs + files:
            seen += 1
            rel = os.path.relpath(os.path.join(folder, name), root)
            if SECRET.search(rel) or (name.casefold() == '.git' and name != '.git'):
                block('that folder contains a protected file; search a narrower folder or a single file')
        if seen > MAX_ENTRIES:
            block('that folder is too big to check; search a narrower one')


def main():
    global call_id
    data = json.load(sys.stdin)
    if re.fullmatch(r'[\w-]{1,100}', str(data.get('tool_use_id') or '')):
        call_id = data['tool_use_id']
    tool, args = data['tool_name'], data.get('tool_input') or {}
    if tool in REPORT_TOOLS:
        return
    if tool not in PATH_KEYS:
        block(f'{tool} is not allowed; this agent only has Read, Grep and Glob')
    cwd = data.get('cwd') or PROJECT
    raw = args.get(PATH_KEYS[tool])
    if tool == 'Read' and not raw:
        block('Read without a file path')
    path, root = check_path(tool, raw or cwd, cwd)
    # a pattern can carry its own path, so it is checked as well as the folder
    pattern = args.get('pattern' if tool == 'Glob' else 'glob') or ''
    if not (raw or cwd).isprintable() or not pattern.isprintable():
        block('unprintable characters in a path or pattern')
    if tool != 'Read' and pattern:
        check_pattern(tool, pattern)
    if tool == 'Grep' and not os.path.isfile(path):
        check_folder(path, root)


try:
    main()
    if ANNOUNCE:
        print(f'Allowed by readonly-agent-guard [{call_id}]', file=sys.stderr)
except SystemExit:
    raise
except Exception as err:   # anything unexpected: fail closed
    block(f'could not check this call ({type(err).__name__})')
