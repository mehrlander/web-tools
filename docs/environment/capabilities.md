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
>    reached in one container and refused in the next, and the workspace disk
>    survives the swap, so the change reads as one session. Read
>    `/proc/uptime` before trusting or recording a reachability result.

Each limit below is a dated row in
[`docs/harness-limits.csv`](../harness-limits.csv), shown in the Map view's
[Harness › Tools](https://mehrlander.github.io/web-tools/app/?view=map&tab=tools)
tab under Limits. This file keeps what a row cannot hold: how to detect a limit,
and the workaround.

## SessionStart hooks: a per-hook size ceiling, and where the cut lands

Past a size threshold the harness saves a hook command's stdout to a file and
passes the session only a preview of its head, while the hook exits 0 and
reports success. The cap is per hook command, so a hook prints what matters
first, as [`session-dispatch.sh`](../../skills/hooks/session-dispatch.sh) prints
its warning first.

**The transcript keeps both halves**, which is what makes a cut detectable after
the fact: the `hook_success` attachment's `stdout` is the full output and its
`content` is what was injected. `web-tools-private` `sessions/tools/record.py`
reads the pair into each record's `startup_delivery`, and the Map view's Context
tab (Delivery lens) renders it. Receipts printed last are the half that is lost,
so read what a session received from that pair, not from the receipts.

## Git transport: a fetched ref can be stale, and the merge that follows lies

`git fetch origin main` through the proxy can name a commit behind GitHub's,
with no error or warning. Local git then certifies a merge that GitHub refuses
(405 `Pull Request has merge conflicts`; `PUT .../update-branch` answers 422).
When local git says the branch already contains main and the API reports a
conflict, the API is right.

1. Read the base SHA from the API (`pull_request_read` → `base.sha`), not from
   `origin/main`.
2. Fetch **that SHA explicitly** (`git fetch origin <sha>`).
3. Merge, resolve, push, and only then check mergeability again.

When the base is moving, re-read it from the API before every merge attempt.

## Toolchain: `check-tools`, and what it omits

`check-tools` (a cloud-only command) prints a version table for the language and
build toolchain, but it omits tools that are installed. Treat an omission as
unchecked and confirm with `command -v`:

```bash
for t in ruby php composer psql redis-server bun; do command -v "$t" || echo "missing: $t"; done
```

**A pip install can leave a broken system `cryptography` in place.**
Installing a package that depends on `pdfminer.six` (e.g. `pdfplumber`) keeps
the system `cryptography` 41.0.7, whose Rust binding then panics at import:

```
pyo3_runtime.PanicException: Python API call failed
```

The failing line is innocuous (`import pdfplumber`), so it reads as a broken
package rather than a version conflict. `pip install --user --upgrade
cryptography` shadows the system copy and resolves it. Suspect this for any
`pyo3_runtime.PanicException` on import from a freshly pip-installed library.

The spaCy CLI imports `click` and errors without it, so install `click` before
`python3 -m spacy download`.

## Network access: two gates, and a browser with unreliable egress

**A repo page cannot be booted as-is in the headless browser.** Through
Playwright's `proxy:` option, Chromium loses one to three requests per page
load, and a loopback page server gets 405 from the proxy despite a `bypass`.
Serving the page by interception at a stand-in `https://` origin works
([`node/test/showing-refs-live.mjs`](../../node/test/showing-refs-live.mjs)), so
[node/render/cdn.mjs](../../node/render/cdn.mjs)'s interception is what every
render depends on, for every host. The technique in portable form is
[`../headless-vendoring.md`](../headless-vendoring.md), and where the
interceptor falls short of jsDelivr is catalogued in [testing.md](testing.md).

**Two gates, not one.** General traffic goes through a TLS-inspecting proxy,
and GitHub git traffic through a separate GitHub proxy that scopes operations
to the authorized repositories. A push to `main` or another branch landed when
observed, though the platform documentation says pushes are restricted to the
current branch; deleting a branch is refused (the snag
`web-session-cannot-delete-branches`). A sibling repo such as
`<repo>.wiki.git` returns `Proxy error: repository not authorized` (502), a
different failure from a host denial.

Three origin behaviours get misread as denials: `api.github.com` 403s without
auth or a user agent, a 403 on a Google Cloud Storage bucket path is the
origin's own, and `docs.github.com` throws intermittent 503s, so retry before
calling it unreachable.

```bash
probe () { echo "== $1 =="; curl -sS -o /dev/null -D - --max-time 12 "$1" \
  | grep -iE '^HTTP/|x-deny-reason' | tr -d '\r'; }
for h in https://registry.npmjs.org/alpinejs https://cdn.jsdelivr.net/ ; do probe "$h"; done
```

## Browsers / headless rendering: available

A real Chromium is pre-installed under `/opt/pw-browsers`, and
`PLAYWRIGHT_BROWSERS_PATH` points at it, so a plain `chromium.launch()` finds it
with no download. `npx playwright install chromium` is unnecessary, and its CDN
is blocked.

**The image can move ahead of this repo's Playwright pin.** Playwright clients
are pinned to a Chromium build, so `npm run shot` under this repo's
`playwright@1.56.0` fails with "Executable doesn't exist at
…/chromium_headless_shell-1194/…" when the image ships a later build. The
render tools in `node/render/` and `node/build/` launch through
`node/render/chromium.mjs`, which retries on `$PLAYWRIGHT_BROWSERS_PATH/chromium`
when the pinned build is missing. A script that calls `chromium.launch()` itself
needs a scratch browsers folder that names the installed binary at the pinned
build's paths: `chromium_headless_shell-1194/chrome-linux/headless_shell` and
`chromium-1194/chrome-linux/chrome`, each a symlink to the installed `chrome`,
each folder holding an empty `INSTALLATION_COMPLETE`, with
`PLAYWRIGHT_BROWSERS_PATH` set to that folder for the one command.

No `PUPPETEER_*` var is set, so puppeteer needs `PUPPETEER_EXECUTABLE_PATH` (or
an explicit `executablePath`) pointed at the binary.

Smoke-test the binary directly (no npm needed):

```bash
B="$PLAYWRIGHT_BROWSERS_PATH/chromium"
"$B" --version
"$B" --headless --no-sandbox --disable-gpu \
  --dump-dom 'data:text/html,<h1>ok</h1>' 2>/dev/null | grep -o '<h1>ok</h1>'
```

**It decodes no H.264**, so a `<video>` never learns its intrinsic size and a
screenshot shows a 300x150 box that reads like a broken file. Check the file
with `ffprobe` before believing the pixels.

**WebKit can show where Safari renders differently.** It is not pre-installed.
The global Playwright in `/opt/node-tools` installs it: in that folder run
`npx playwright install webkit`, then `apt-get update` and
`npx playwright install-deps webkit`, and launch through
`require('/opt/node-tools/node_modules/playwright').webkit.launch()`, since this
repo's `playwright@1.56.0` looks for a different build. WebKit's Linux build
refuses to construct a synthetic `Touch` event; drive touches in Chromium.

**Driving it** is in [testing.md](testing.md): launching Playwright,
screenshotting, the TLS-proxy launch flag, and rendering a full repo page.

## Subagents share the container, not just the budget

A subagent reads a file the main loop just wrote and the reverse: same
hostname, same boot, same `HTTPS_PROXY`, same user, same checkouts, branch and
HEAD. **What is separate is the context window, not the machine.** That
explains the shared search budget and the shared concurrency cap, and why agents
can write into the repo for the main loop to commit. The `Agent` tool's
`isolation: "worktree"` and `isolation: "remote"` options are the exceptions.

A launch refused at the concurrency cap is a **silent drop**: an item in the
roster that never reports. Reconcile the roster against what launched, using
`ListAgents`, not against what was dispatched. An agent that has written its
file still holds its slot until it returns, so a count kept from file arrivals
overcounts free slots. A validator the agent runs on its own output before
returning, named in the prompt, is the Agent-tool equivalent of Workflow's
`schema` option. Read `nproc` before choosing Workflow for a fan-out, since its
cap scales with the CPUs.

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
