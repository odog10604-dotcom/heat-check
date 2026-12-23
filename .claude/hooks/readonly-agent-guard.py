"""PreToolUse guard for the read-only agents (qa-reviewer, gameplay-analyst, growth-analyst).

Second layer behind each agent's `tools: Read, Grep, Glob` line. Default deny:
  - any tool that isn't on ALLOWED is blocked, even if someone later adds it to an agent's `tools`;
  - Read / Grep / Glob may only touch this project and the private folder (~/heatcheck-private);
  - credential-like files and Git internals are blocked, except the few plain-text Git files that identify a commit.

Wired up in each agent's frontmatter with `onFailure: block`, so a crash, timeout or missing file also blocks.
Exit 0 = no objection (normal permission rules still apply). Exit 2 = blocked, reason on stderr.
Run by `python3 -I`; it only reads its input and never writes anything.
"""
import json
import os
import re
import sys

REPORT_TOOLS = {'SubagentHandback', 'StructuredOutput'}   # how a subagent returns its report; they touch no files
PATH_KEYS = {'Read': 'file_path', 'Grep': 'path', 'Glob': 'path'}
PROJECT = os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
PRIVATE = os.path.realpath(os.path.expanduser('~/heatcheck-private'))

SECRET = re.compile(
    r'(^|/)(\.env(\..*)?|\.netrc|\.npmrc|\.pypirc|\.git-credentials|\.vercel|\.ssh|\.aws|\.gnupg|id_(rsa|dsa|ecdsa|ed25519)[^/]*'
    r'|[^/]*(credential|secret|service[-_]?account|api[-_]?key)[^/]*|[^/]*\.(pem|key|p12|pfx|keystore))(/|$)', re.I)
GIT_OK = re.compile(r'^\.git/(HEAD|ORIG_HEAD|packed-refs|logs/HEAD|refs/(heads|remotes|tags)/[\w./-]+)$')


def block(why):
    print(f'Blocked by readonly-agent-guard: {why}', file=sys.stderr)
    sys.exit(2)


def inside(path, root):
    return path == root or path.startswith(root + os.sep)


def check_path(tool, raw, cwd):
    raw = os.path.expanduser(raw)
    path = os.path.realpath(raw if os.path.isabs(raw) else os.path.join(cwd, raw))   # resolves .. and symlinks
    root = next((r for r in (PROJECT, PRIVATE) if inside(path, r)), None)
    if root is None:
        block('path is outside the project and the private reports folder')
    rel = os.path.relpath(path, root)
    if SECRET.search(rel):
        block('path looks like a credential or secret')
    if (rel == '.git' or rel.startswith('.git/')) and not (tool == 'Read' and GIT_OK.match(rel)):
        block('Git internals are off limits (only HEAD, refs and logs/HEAD can be read)')


def main():
    data = json.load(sys.stdin)
    tool, args = data['tool_name'], data.get('tool_input') or {}
    if tool in REPORT_TOOLS:
        return
    if tool not in PATH_KEYS:
        block(f'{tool} is not allowed; this agent only has Read, Grep and Glob')
    cwd = data.get('cwd') or PROJECT
    raw = args.get(PATH_KEYS[tool])
    if tool == 'Read' and not raw:
        block('Read without a file path')
    check_path(tool, raw or cwd, cwd)
    # a pattern can carry its own path: keep Glob patterns and Grep file filters relative, inside the checked folder
    pattern = args.get('pattern' if tool == 'Glob' else 'glob') or ''
    if tool != 'Read' and pattern:
        if pattern.startswith(('/', '~')) or '..' in pattern:
            block('use a relative pattern without ..')
        if SECRET.search(pattern) or SECRET.search(re.sub(r'[*?\[\]{}]', '', pattern)) or re.search(r'(^|[/{,])\.git(/|$)', pattern):
            block('pattern targets secrets or Git internals')


try:
    main()
except SystemExit:
    raise
except Exception as err:   # anything unexpected: fail closed
    block(f'could not check this call ({type(err).__name__})')
