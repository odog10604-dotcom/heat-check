# Running the agents without a person watching

The three agents (`qa-reviewer`, `gameplay-analyst`, `growth-analyst`) can only read. While you are in a Claude Code session, just ask for one. **Any other way of running one goes through `tools/run_agent.py`.** Nothing is scheduled today.

## Rules

1. **Never schedule or script plain `claude -p`.** Here it starts with every tool and connector the account has (139 tools when measured), and no guard on the main session.
2. **Never use** `--bare`, `--safe-mode`, `disableAllHooks`, `bypassPermissions` or `acceptEdits` for an unattended run. The first three turn the guard off.
3. **No cloud scheduled tasks for these agents.** According to Claude Code's documentation a cloud session starts in an untrusted folder, where an agent file's guard is skipped, with a shell and all connectors by default.
4. **A security stop is not retried.** Find out why first.
5. **Agents read and report.** Committing, pushing, deploying, publishing and spending stay with the owner.
6. **GA4 exports stay manual.** The Keychain question is a protection: never click "Always Allow".
7. **Reports are unreviewed text** by a model that read data others can influence. Nothing may act on one automatically.

## Commands

From the project folder, `/usr/bin/python3 -I tools/run_agent.py <command>`:

| Command | What it does |
| --- | --- |
| `approve` | Records the fingerprints of the guard, the launcher, the three agent files and the Claude program. **You, in your own Terminal, after reviewing them** |
| `check` | Every check, including the live test. Starts no agent |
| `run <agent> [--task "…"]` | The checks, then the agent. Saves the report in `~/heatcheck-private/reports/` |
| `stop` | Locks everything and ends a run in progress |
| `unlock` | After a security stop. Your own Terminal only |
| `status` | What is approved, locked or running |

After any change to a fingerprinted file, or when you want to move to a newer Claude Code, review and `approve` again. Until then it refuses, or keeps using the approved version if that is still installed.

Exit codes: 0 done, 1 refused or failed for an ordinary reason, 3 security stop.

## What happens in a run

1. **Before:** not locked, nothing else running, the last run ended cleanly, `~/heatcheck-agents` private, no managed Claude settings file, every fingerprint equal, and the guard gives the right answers when asked directly.
2. **Live test:** a tiny real session with the same protections tries three harmless reads. One must work, one must be blocked by the guard, one must be refused by restricted mode.
3. **The agent** starts with `--restricted`, exactly Read, Grep and Glob, no connectors, no inherited environment, and the guard supplied by the launcher. The project, `exports/` and `reports/` are all it can reach.
4. **While it runs,** the launcher reads Claude's event stream. It ends the run if the tools, connectors, mode, folders or version differ from what is expected, if any result arrives without the guard's own verdict for that call, if the guard fails or takes too long, if a fingerprinted file changes, or after 30 minutes.
5. **After:** the launcher, not the agent, saves the report. Any failure means no report.

If the launcher itself is force-quit, a small helper ends Claude, and the next run refuses and locks.

Ctrl-C, closing the window, `stop` and a timeout all end Claude and everything in its process group, and the launcher makes sure they are gone before it finishes. While it cleans up, further Ctrl-Cs are held back, apart from a brief moment at the start (see "Known gaps in cleaning up"). If the log can't be written, the report is removed and the launcher locks. A timeout locks too, because it can't tell a slow run from a stuck one. Ctrl-C doesn't lock.

`~/heatcheck-agents/` holds `approved.json`, `log.jsonl`, and `LOCKED` or `RUNNING` when they apply. Agents can't read or write there.

### The log

`~/heatcheck-agents/log.jsonl` gets one line when a run starts and one when it ends, also for a run that was refused:

| Field | Meaning |
| --- | --- |
| `time`, `seconds`, `run` | When it ended (UTC), how long it took, and a number shared by the two lines |
| `what` | The agent, or `check` |
| `state`, `why` | `done`, `refused`, `interrupted` or `UNSAFE`, and the reason |
| `stage` | How far it got: `before`, `live test`, `agent`, `saving` |
| `claude`, `model` | Claude Code's version and the model it said it used |
| `live_test` | `passed`, `failed`, or `not reached`. An interruption during it also reads `failed` |
| `guard` | How many of the agent's calls the guard allowed and blocked. `none` counts calls without a verdict: a call that was in progress when the run ended, or the reason it was stopped |
| `report` | The saved report's file name, or nothing if none was saved |
| `calls` | Tool, file and verdict for each call of the agent |

It records outcomes and metadata only: never the task, search terms, what a file or report says, or a path the model made up (`(outside)`, `(project: no such file)`). A `started` line with no second line means the launcher was force-quit, or a second Ctrl-C came at just the wrong moment.

### Known gaps in cleaning up

These are limits of the cleanup and the audit trail. They don't change what an agent can access or do.

- **A second Ctrl-C can still interrupt the cleanup** if it arrives in the brief interval after the first one and before signals are blocked. The helper process then attempts to end Claude when the launcher exits, but the final log line may be missing and a report may remain. The next run may not notice, because this doesn't always leave a lock or a `RUNNING` mark. Press Ctrl-C once and wait.
- **A force-quit between saving the report and logging it** leaves the report. The `RUNNING` mark stays too, so the next run should refuse and lock.

So trust a report saved by the launcher (its first line says so) only if the log has a `done` line that names it. Reports from before the launcher aren't in the log.

## After a security stop

1. `status` shows the reason; the end of `~/heatcheck-agents/log.jsonl` shows the calls.
2. "Not the version you approved": look at `git diff` and `git log` for that file. If you didn't expect the change, don't approve it.
3. A guard, tool or connector problem usually follows a Claude Code update. Run both test suites, including `--live`, before you approve the new version.
4. Then `unlock`, and `check`.

## What this does not protect against

- **It all runs as you.** Another program on your account, including a normal Claude session with a shell, could change the launcher or the fingerprints. The Terminal requirement stops accidents, not a determined program. A separate macOS account without admin rights would be the real wall.
- **Detection is not prevention.** If the guard vanished in the middle of a run, the first unguarded call would already have happened when the launcher ends it. Restricted mode still limits that call to the same folders, and no report is saved.
- **Secrets in ordinary-looking files.** The guard judges names. Don't keep secrets in this project, `exports/` or `reports/`. The launcher refuses to save a report that contains a few well-known key formats, nothing more.
- **Text written to mislead the agent** can still make a report wrong. It can't give the agent more tools.
- **It believes Claude Code's own event stream,** which is why the program's version and fingerprint are pinned.
- **Settings installed by a device-management profile** are not looked for; the live test should catch one that affects the guard.
- **A process that leaves Claude's process group** would outlive it. Nothing the agents can do starts one, and the tests with real Claude Code found none left.

## Not tested yet

A full-length report, a real macOS background job (including sign-in there), sleep in the middle of a run, Claude Desktop's scheduled tasks, cloud sessions, and `--bare`. Test the exact setup before scheduling anything.

## Tests

| Command | What it is |
| --- | --- |
| `/usr/bin/python3 -I tests/test_agent_guard.py` | The real guard, called directly |
| `/usr/bin/python3 -I tests/test_run_agent.py` | **Simulated:** a stand-in for Claude that misbehaves in many ways. Also locking, unlocking, the log and interruptions |
| `/usr/bin/python3 -I tests/test_run_agent.py --live` | **Real** Claude Code sessions on a small model: broken guards, extra tools and connectors, search, timeout, and every kind of interruption. Needs your login |
