# Claude Code extension model

Claude Code supports [skills](https://code.claude.com/docs/en/skills), [subagents](https://code.claude.com/docs/en/sub-agents), [MCP servers](https://code.claude.com/docs/en/mcp), [hooks](https://code.claude.com/docs/en/hooks), [LSP servers](https://code.claude.com/docs/en/plugins-reference#lsp-servers), and [plugins](https://code.claude.com/docs/en/plugins). This file covers the hooks this repository and its `portable` plugin run, the settings they depend on, and what the plugin costs in context.

## Hooks

Hooks come from three places: git hooks in `.githooks/`, which `npm run setup` activates; this repo's `.claude/hooks/session-*.sh` scripts, which the plugin's [dispatcher](#the-session-dispatcher) runs; and the plugin's own hooks, registered in [`skills/hooks/hooks.json`](../../skills/hooks/hooks.json). Each script's header comment is its full account.

The Map view's [Harness › Events](https://mehrlander.github.io/web-tools/app/?view=map&tab=events) tab lists every registration under its event. [`docs/harness.csv`](../harness.csv) gives each file's role. [`hook-events.test.mjs`](../../node/test/hook-events.test.mjs) checks that every registration names an event in [`docs/hook-events.csv`](../hook-events.csv).

### SessionStart checkout delegates

Git does not discover a committed hooks folder or a custom merge driver on
clone. `npm run setup` is now the owner of those checkout settings and the
development dependencies; `npm run ready` checks them without writing.
`session-githooks.sh` calls [`node/checkout-setup.mjs`](../../node/checkout-setup.mjs)
with `--git-only` in every Claude session; `session-start.sh` exits unless
[`CLAUDE_CODE_REMOTE`](https://code.claude.com/docs/en/env-vars) is `true`
(set in cloud sessions, so local sessions install nothing) and calls it with
`--dependencies-only`. The two halves are separate so the dispatcher's parallel
runs cannot race two full setups. Both wrappers stay silent on success, print
the failure plus `npm run setup` / `npm run ready` recovery on failure, and
always exit zero, so a setup problem never stops a session from opening.

The packages are repository `devDependencies` in `package.json`, not supplied
by the environment. `jsdom`, `alpinejs`, `fake-indexeddb` and `idb-keyval`
support browser-logic tests under Node; `playwright` is pinned to `1.56.0` to
match the Chromium build the web environment supplies
([capabilities.md](capabilities.md)); most of the rest are local copies of the
libraries pages load at runtime, which the render tools serve in place of CDN
requests ([testing.md](testing.md)). Installation needs package-registry
access, which Claude Code's default
[Trusted network configuration](https://code.claude.com/docs/en/claude-code-on-the-web#network-access-and-security)
permits. A resumed session reuses `node_modules` only when npm reports it
usable. A cloud [setup script](https://code.claude.com/docs/en/claude-code-on-the-web#environment-caching)
is the cached alternative ([container.md](container.md)). The delegates apply
only to sessions on a branch that contains them.

#### What no hook covers

A clone whose setup was skipped runs no committed hooks,
`git commit --no-verify` is the deliberate local bypass, and a GitHub API, MCP,
or server-side merge has no local checkout in which a hook can run. So
`node/test/derived-artifacts.test.mjs` re-runs the generators in `--check` mode
inside `npm test`, and a stale artifact fails the suite wherever it runs.

To leave a check for a future session, add a `session-*.sh` script that runs
every session and prints only while its condition is unmet. A one-time check
also prints once on success, saying it is finished and naming itself for
deletion.

### Stop: the session recorder

A plugin install is the only channel that repeats in every container, because
the platform performs it at session start; a hook written by hand into
`~/.claude/settings.json` lasts only as long as its container. So a hook that
must run in *every* session, rather than in one repo's, belongs in the plugin.

Stop fires when the session idles, not once per assistant message, and a turn
the harness auto-continues produces no Stop. A record is therefore at risk
until the next idle, and a long autonomous run can end its container before it
idles once. A session with something worth keeping should end a turn
deliberately.

### SessionStart: the environment report

`environment-report.sh` reads `~/.claude/environment-setup.ran`, which the
setup script writes ([container.md](container.md)), and prints a line such as
`Environment built 2026-10-03T02:23:58Z from .claude/environment-setup.sh at 701b3ef.`
When the saved script differs from the one on `main`, it says to edit the
environment settings to rebuild.

### Adding a plugin hook

- **Every plugin hook is found by default discovery**: `hooks/hooks.json` in
  the plugin root, which is the marketplace entry's `source`. **The marketplace
  entry declares nothing, and must not**: a `hooks` key there in file-path or
  array form refuses the whole plugin, and the suite pins the key's absence.
- Give the hook its own command in `hooks.json`, rather than folding its
  output into another hook's script. The harness caps each hook command's
  output, not the event's, so a line folded into another hook's output is the
  first thing truncated on a heavy session
  ([capabilities.md](capabilities.md#sessionstart-hooks-a-per-hook-size-ceiling-and-where-the-cut-lands)
  has the measurement).
- **The delivered copy is not executable.** The plugin is installed by copy
  into `~/.claude/plugins/cache/<marketplace>/<plugin>/<sha>/` with files
  `rw-r--r--`, so the declaration invokes the interpreter explicitly
  (`bash "${CLAUDE_PLUGIN_ROOT}/..."`).
- **`claude plugin list` is the command that shows a load failure.** `claude
  plugin validate` does not read the hooks file (it passes `--strict` with a
  missing or wrongly shaped one), and `claude plugin details` reports the
  declared inventory, not the loader's verdict. Its skill count still confirms
  that `hooks/` is not picked up as an extra skill.
- Status is per directory, so run the check where the plugin is meant to be
  enabled.
- `refresh-plugin.sh` moves the pin during the session: skills from the new pin
  appear at once, but hooks that already fired at session start ran from the
  old pin. It cannot recover a pin that fails to load;
  [container.md](container.md#what-the-accounts-setup-script-must-do) has the
  recovery.

### The session dispatcher

A Claude Code hook has to be named individually in `.claude/settings.json`,
and that file is read **only when the session's project root is that repo**.
A session spanning several checkouts has its root above all of them (primary
working directory `/home/user`, repos below it), so none of their declared
hooks fire, and nothing reports it; `ls ~/.claude/projects/` names the root a
session is using. This is why the commit rules run from a git hook and why the
plugin carries every hook that must run everywhere.

The dispatcher supplies the missing glob. The plugin registers it once, at user
scope, for every session; discovery is then by filename:

```
.claude/hooks/session-*.sh   ->  runs at session start
anything else in that folder ->  ignored
```

So a repo adopts it by **naming a file**, with nothing declared anywhere, and
opts a script out the same way, by calling it something else. The executable
bit is not required, so a lost mode bit does not quietly turn a script off. An
inline command has no filename, so it needs a file of its own.

Each script runs with its own checkout as both cwd and `CLAUDE_PROJECT_DIR`, so
a script written for `.claude/settings.json` moves under the dispatcher
unchanged. Scripts run in parallel under a per-script timeout of 120s
(`WEB_TOOLS_SESSION_BUDGET` overrides it), and a script that hangs is stopped
and named.

**Adopting it is a migration, not an addition.** A repo renames its scripts to
`session-*.sh` **and drops the `SessionStart` block from its own
`.claude/settings.json`**; keeping both runs each script twice whenever that
repo is the project root. Keep the `settings.json` entry only where a repo
disables the plugin. Entries that were an ordered list now run in parallel, so
a script that depends on another has to do that work itself. The dispatcher
reports both mistakes at session start: a `SessionStart` declaration with no
`session-*.sh` to discover, and scripts present alongside the declaration.

**Keeping session start cheap is the script's job**: gate on file reads, do
expensive work only when the gate says it is due, and background anything that
needs minutes. Every dispatched script gets **`$WEB_TOOLS_HOOKS`**, the
directory the plugin's own hooks live in; no dispatched script uses it today.

## Settings

[`settings.json`](https://code.claude.com/docs/en/settings) configures permissions, environment variables, hooks, model selection, plugins, and MCP servers.

This setup uses:

- [`.claude/settings.json`](../../.claude/settings.json): denies `AskUserQuestion` and registers no hooks. A session rooted above the checkouts does not read it (see [the dispatcher](#the-session-dispatcher)), so there the plugin's `ask-question-guard.sh` is the only guard.
- `~/.claude/settings.json`: registers the `web-tools` marketplace, enables `portable@web-tools` and `h@web-tools`, and allows `mcp__claude-code-remote__add_repo`. [`.claude/environment-setup.sh`](../../.claude/environment-setup.sh) adds that permission entry.

## Context cost

Skill and agent descriptions consume context even when their full contents are not invoked. Full skill contents enter the conversation when the skill runs and remain there for the session.

`claude plugin details <plugin>` reports the plugin inventory and two cost estimates: **always-on** (listing text in every session: skill and agent descriptions, command names) and **on-invoke** (context added when a component runs).

Measured 2026-09-27: `portable`, carrying every skill, costs about 10,400 always-on tokens, against about 3,700 for the two plugins it replaced.
