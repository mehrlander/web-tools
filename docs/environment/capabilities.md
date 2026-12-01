# Capabilities: what the box can run and reach

What the Claude Code web sandbox can *do*: its toolchain, git transport, what it
can reach, the browser it ships with, and how subagents share it. For what the
box *is* and what persists, see [container.md](container.md); for how to use
these to test HTML and JS, see [testing.md](testing.md). What the **GitHub MCP
layer** does to a call and to the text it carries is
[`../github/mcp.md`](../github/mcp.md).

> **Probing discipline (read first).** Do not let a *status code* or a *failed
> command* stand in for a fact you can observe directly:
> 1. **Allowed vs. denied is told by a header, not a status.** A real proxy
>    denial carries `x-deny-reason: host_not_allowed`. A bare 400/403/404 with no
>    such header means the origin was *reached* and answered: the host is allowed.
>    Always probe with `curl -D -` and look at the header, not just `%{http_code}`.
> 2. **A failed download does not mean a thing is absent.** `npx playwright
>    install` failing (its CDN is blocked) says nothing about whether the binary
>    is already on disk. `ls` the path and read the env before concluding absence.
> 3. **One path's refusal is not the whole host's.** A 403 on a specific bucket
>    path (e.g. a GCS listing) is the origin's, not the proxy's. Don't table the
>    host as blocked from a single path.
> 4. **A reachability note needs its container's boot time.** A host can be
>    reached in one container and refused in the next. The workspace disk
>    survives a container replacement. A new boot time in `/proc/uptime` is the
>    one sign of a replacement. Read `/proc/uptime` before trusting or recording a
>    reachability result.

Each limit below is a dated row in
[`docs/harness-limits.csv`](../harness-limits.csv), shown in the Map view's
[Harness › Tools](https://mehrlander.github.io/web-tools/app/?view=map&tab=tools)
tab under Limits. This file keeps what a row cannot hold: how to detect a limit,
and the workaround.

## SessionStart hooks: a per-hook size ceiling, and where the cut lands

When a hook command's stdout passes a size threshold, the harness saves it to a
file. The session then receives only a 1,997-byte preview of the output's head.
The threshold is undocumented; the smallest saved output in the session records
is 29.4 KB (measured 2026-08-30). The hook still exits 0 and reports success.
The threshold applies to each hook command separately. A hook therefore prints
its most important line first, as
[`session-dispatch.sh`](../../skills/hooks/session-dispatch.sh) prints its
warning first.

The transcript records both versions of the output. The `hook_success`
attachment's `stdout` field holds the full output, and its `content` field holds
what the session received.
[`sessions/tools/record.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/record.py)
in web-tools-private reads the pair into each session record's
`startup_delivery`, and the Map view's
[Context](https://mehrlander.github.io/web-tools/app/?view=map&tab=context) tab
shows it under its Delivery lens.
A cut removes the end of the output. To learn what a session received, read the
`content` field.

## Git transport: a fetched ref can be stale, and the merge that follows lies

`git fetch origin main` through the proxy can name a commit older than the one
GitHub has, with no error or warning. A local merge check then passes. GitHub
refuses the merge with 405 `Pull Request has merge conflicts`. `PUT
.../update-branch` answers 422. When local git reports that the branch contains main
and the API reports a conflict, trust the API.

1. Read the base SHA from the API (`pull_request_read` → `base.sha`).
2. Fetch that SHA explicitly with `git fetch origin <sha>`.
3. Merge, resolve, push, and then check mergeability again.

When the base is moving, repeat step 1 before every merge attempt.

## Toolchain: `check-tools`, and what it omits

`check-tools` (a cloud-only command) prints a version table for the language and
build toolchain. It omits some installed tools. Treat an omission as unchecked
and confirm with `command -v`:

```bash
for t in ruby php composer psql redis-server bun; do command -v "$t" || echo "missing: $t"; done
```

**A pip install can leave a broken system `cryptography` in place.**
Installing a package that depends on `pdfminer.six` (e.g. `pdfplumber`) keeps
the system `cryptography` 41.0.7. Its Rust binding panics at import:

```
pyo3_runtime.PanicException: Python API call failed
```

The failing line is innocuous (`import pdfplumber`), so it reads as a broken
package rather than a version conflict. `pip install --user --upgrade
cryptography` shadows the system copy and resolves it. Suspect this for any
`pyo3_runtime.PanicException` on import from a freshly pip-installed library.

Install `click` before running `python3 -m spacy download`. The spaCy CLI
imports it and fails without it.

## Network access: two gates, and a browser with unreliable egress

**Booting a repo page in the headless browser requires interception.** Through
Playwright's `proxy:` option, Chromium loses one to three requests per page
load. A page served from a loopback server gets 405 from the proxy, even with a
`bypass` set. Serving the page by interception, at an `https://` address the
script answers itself, works
([`node/test/showing-refs-live.mjs`](../../node/test/showing-refs-live.mjs)).
Every render depends on [node/render/cdn.mjs](../../node/render/cdn.mjs)'s
interception, for every host. [`../headless-vendoring.md`](../headless-vendoring.md)
describes the technique for use outside this repo, and [testing.md](testing.md)
lists where the interceptor differs from jsDelivr.

**Traffic passes two proxies.** General traffic goes through a TLS-inspecting
proxy. GitHub git traffic goes through a separate GitHub proxy, which limits
operations to the authorized repositories. On 2026-08-05 a push to `main` or
another branch landed, though the platform documentation says pushes are
restricted to the current branch. Deleting a branch is refused (the snag
`web-session-cannot-delete-branches`). A sibling repo such as `<repo>.wiki.git`
returns `Proxy error: repository not authorized` (502), which differs from a
host denial.

Two origin behaviours read like denials. `api.github.com` answers 403 without
authentication or a user agent. `docs.github.com` returns intermittent 503s;
retry before recording it as unreachable.

```bash
probe () { echo "== $1 =="; curl -sS -o /dev/null -D - --max-time 12 "$1" \
  | grep -iE '^HTTP/|x-deny-reason' | tr -d '\r'; }
for h in https://registry.npmjs.org/alpinejs https://cdn.jsdelivr.net/ ; do probe "$h"; done
```

## Browsers / headless rendering: available

A Chromium build is pre-installed under `/opt/pw-browsers`.
`PLAYWRIGHT_BROWSERS_PATH` points at that folder, and a plain
`chromium.launch()` finds the binary with no download. Do not run
`npx playwright install chromium`; its CDN is blocked.

**The installed build can be newer than the one this repo's Playwright
expects.** Each Playwright version looks for one Chromium build number.
This repo pins `playwright@1.56.0`, which looks for build 1194. When the image
ships a later build, `npm run shot` fails with "Executable doesn't exist at
…/chromium_headless_shell-1194/…". The render tools in [`node/render/`](../../node/render/) and
[`node/build/`](../../node/build/) launch through
[`node/render/chromium.mjs`](../../node/render/chromium.mjs). That module falls
back to `$PLAYWRIGHT_BROWSERS_PATH/chromium`. A script that calls `chromium.launch()`
itself needs a scratch folder:

1. Create `chromium_headless_shell-1194/chrome-linux/headless_shell` and
   `chromium-1194/chrome-linux/chrome`, each a symlink to the installed `chrome`.
2. Put an empty `INSTALLATION_COMPLETE` file in each build folder.
3. Set `PLAYWRIGHT_BROWSERS_PATH` to the scratch folder for that one command.

Puppeteer needs `PUPPETEER_EXECUTABLE_PATH`, or an explicit `executablePath`,
pointed at the binary.

Smoke-test the binary directly (no npm needed):

```bash
B="$PLAYWRIGHT_BROWSERS_PATH/chromium"
"$B" --version
"$B" --headless --no-sandbox --disable-gpu \
  --dump-dom 'data:text/html,<h1>ok</h1>' 2>/dev/null | grep -o '<h1>ok</h1>'
```

**The Chromium build decodes no H.264.** A `<video>` element playing an H.264
file never gets its intrinsic size. A screenshot then shows an empty 300x150 box that looks like
a broken file. Check the file with `ffprobe` before drawing a conclusion from
the screenshot.

**WebKit shows where Safari renders differently.** It is not pre-installed. To
install it with the global Playwright in `/opt/node-tools`:

1. In that folder, run `npx playwright install webkit`.
2. Run `apt-get update`, then `npx playwright install-deps webkit`.
3. Launch with `require('/opt/node-tools/node_modules/playwright').webkit.launch()`.
   This repo's `playwright@1.56.0` looks for a different WebKit build.

WebKit's Linux build refuses to construct a synthetic `Touch` event; drive
touches in Chromium.

[testing.md](testing.md) covers driving the browser: launching Playwright,
screenshotting, the TLS-proxy launch flag, and rendering a full repo page.

## Subagents share the container, not just the budget

A subagent runs on the same machine as the main loop: same hostname, boot,
`HTTPS_PROXY`, user, checkouts, branch and HEAD. A file one writes, the other can
read. Each has its own context window. The shared machine accounts for the
shared search budget and the shared concurrency cap. It also lets agents write
into the repo for the main loop to commit. The `Agent` tool's
`isolation: "worktree"` and `isolation: "remote"` options give an agent its own
copy.

The Agent tool refuses a launch past its concurrency cap. An agent whose launch
was refused never reports. Check which agents launched with `ListAgents`, and
compare that list with the agents dispatched. An agent keeps its slot until it
returns, even after it has written its output file. To check each agent's
output, name a validator script in the prompt for the agent to run before it
returns. For the Workflow tool, read `nproc` first: its cap scales with the CPU
count.

## Subagent transcripts are durable, greppable, and outside every repo

Every subagent's full turn-by-turn transcript is a real file at
`~/.claude/projects/<session>/subagents/agent-<id>.jsonl`, holding every tool
call with its arguments, and the set survives a container swap. Mining them
recovers what written output dropped: a corpus whose files preserved a URL in
7 of 776 yielded 1,734 fetches across 511 hosts. What transcripts do **not** carry
is page link structure, because WebFetch returns a small model's answer rather
than the page's markdown; a check of `tool_result` blocks found zero markdown
links.

Because they sit outside every repo and die with the environment, distil what
matters into a committed artifact while the environment is alive.

**One contaminant worth knowing:** the WebFetch summarizer sometimes returns
`Anthropic` or `Anthropic's Claude Agent SDK` as page content on unrelated
pages; exclude it.
