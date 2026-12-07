## Where the rest of the system lives

[docs/CONVERSATION.md](docs/CONVERSATION.md), [docs/QUALIFIED-WRITING.md](docs/QUALIFIED-WRITING.md) and [documentation](skills/documentation/SKILL.md) are the whole cross-repo contract: how a session's work reaches a reader, how the prose carrying it is written, and how documentation is edited. Everything below is web-tools-specific.

**Delivery is the plugin, here as everywhere.** At startup and compaction, the `portable` plugin's `invoke-default` hook adds one instruction to the session's context, to invoke `/portable:default`, which loads all three, unless a checkout's CLAUDE.md already imports them. This file imports none of them, on purpose: an import would make the hub the one repo that could not notice the plugin path failing. If the conventions are missing from a session here, either the hook did not add its instruction or the session did not act on it, and that is worth knowing rather than papering over. Two one-line defaults: this sandbox is one machine among several ([docs/machines.md](docs/machines.md)); before adding to a doc, ask whether the app derives it, the suite enforces it, or another document owns it, and link instead. What travels to other repos is indexed in [`docs/portable.csv`](docs/portable.csv); the distribution channel is the plugin marketplace ([docs/MARKETPLACE.md](docs/MARKETPLACE.md)).

## The Web Tools app

[docs/APP.md](docs/APP.md) is the product frame and the app's reference: mission, goals, boundary, addresses, and what every view shares. The product is **Web Tools**, or the Web Tools app.

## Showing: which link shows what

The mechanisms, what each reaches and misses, and the rule for picking one are **not restated here**. They live as data in [`docs/showing-mechanisms.csv`](docs/showing-mechanisms.csv) and render in the app's **Map view, Showing tab**; the frame and the record are in [`docs/showing.md`](docs/showing.md).

**So do not decide it by reading. Run it:** `npm run session-render-links`. It runs [`python/showing.py`](python/showing.py) in each repository checkout it discovers in the workspace whose branch is ahead of main. It prints a render link for each page those branches changed. The 🌿 mark in the [session detail caption](skills/hooks/session-detail-caption.py) opens the branches themselves in the app's Branches view. Where no link reaches a change, it prints a `No render link:` line with the reason. For that change, also send a headless screenshot. The script is [`python/session-render-links.py`](python/session-render-links.py).

## Per-session refresh: thumbnails

Before a merge, if any `pages/*.html` changed this session (`git diff main...HEAD --name-only`), regenerate just those pages' thumbnails (`npm run pages-shots -- <page…>`) and commit them in [web-tools-private](https://github.com/mehrlander/web-tools-private). Thumbs are refreshed once per session, not per commit, because screenshots are slow and not byte-deterministic; the commit hook only warns about them. The hook regenerates the catalogs with each commit.

## Guide-PR support: platform auto-create is on

The account's Claude Code web settings ("Create pull requests automatically" with "Create as draft") create a draft PR on a session's first push. A session working in an added repo opens the draft itself through the GitHub MCP. The guide in the PR body follows "The PR guide" in [docs/CONVERSATION.md](docs/CONVERSATION.md); no hook or CI tracks it. `BRANCH-GUIDE.md` files are retired; delete any stray one on sight.

## The pre-build & the build-on-commit hook

`dist/web-tools.js` is **the pre-build**: the whole `lib/` frozen into one self-booting offline artifact, so a page adopts the library with one import instead of a `gh.load` chain. `dist/app.js` is the app's own: only what `app/index.html` reaches. Both are tracked. See [`node/README.md`](node/README.md#the-pre-build).

The `gh.load` chain it replaces is the repo's default, not a legacy path. [`docs/loader.md`](docs/loader.md) is the only statement of the contract a file must honor to be loadable that way, plus the timing invariants the boot sequence depends on. Read it before adding a file to `lib/` or changing how a page boots. Which folder the file belongs in is answered in [`docs/code-layers.md`](docs/code-layers.md) and measured by `npm run code-scan`.

Every **deterministic** generated file is owned by one commit-time hook, [`.githooks/pre-commit`](.githooks/pre-commit). Before a `git commit` it runs the rules in [`docs/commit-rules.csv`](docs/commit-rules.csv), which regenerate and stage, in the same commit, whatever the pending changes touch. [`node/README.md`](node/README.md#the-refresh-model) says what a rule is and why their order matters.

Don't hand-edit a file the hook writes; edit the source and let the hook refresh it.

**Git owns the hook, not Claude:** a `PreToolUse` hook disappears when the session root sits above this repo. Run `npm run setup` once per checkout for hooks, the CSV merge driver, and dependencies; `npm run ready` checks without writing. Claude's startup scripts delegate to that shared path. `--no-verify` bypasses it. Details: [extending.md](docs/environment/extending.md).

**Verification stays independent.** Setup does not rewrite a generated file, and API, MCP, or server-side writes cannot run local hooks. [`node/test/derived-artifacts.test.mjs`](node/test/derived-artifacts.test.mjs) therefore checks every generator under `npm test`. [The refresh model](node/README.md#the-refresh-model) says what refreshes `main`. To repair generated files:

- on a branch, check it out locally, run `npm run artifacts:refresh` and `npm test`, run any further command the test names, then commit and push;
- before a server merge, merge the current base into the branch locally, run `npm test`, and push;
- after a local merge that regenerates files, run the `git -c core.editor=true merge --continue` it prints.

[`.github/workflows/test.yml`](.github/workflows/test.yml) runs `npm test` on every pull request and reports it as a check on the PR, so the test speaks even when no session runs the suite. `page-measures.yml` also runs on pull requests that touch a page and gives advisory output only, so a red result is not expected or intended. The suite is browser-free by construction (`node --test` globs `node/test/**/*.test.mjs`, and every Playwright-driven check is named without `.test.`), so keep it that way or the runner grows a browser install. `package-lock.json` is gitignored, so CI resolves dependency ranges fresh on each run and a green check is not a claim about a pinned tree.

## Project tracker

The tracker for repo-wide work (conventions, build tooling, docs, environment) lives in web-tools-private, at [`tracker/`](https://github.com/mehrlander/web-tools-private/tree/main/tracker): tasks, board, assessments and inquiry records. Follows [`docs/TRACKER.md`](docs/TRACKER.md).

- **Placement:** a single tracker, no registry. Commit tracker changes to web-tools-private's `main`. Do not create `tracker/` in this repo.
- **Board generator:** the [`build-board.py`](skills/tasks/build-board.py) call in the [`tasks`](skills/tasks/SKILL.md) skill's commit recipe, run in the web-tools-private checkout.

## Registries

A committed CSV that inventories or classifies part of the tree is a
**registry**; adding one means adding a row to
[`docs/registries.csv`](docs/registries.csv) in the same commit. The model
and the rules are in
[`docs/registries.md`](docs/registries.md); read it before inventing a registry,
since the answer is usually a row in one that exists. The one trap: **one
property about one target answers to one registry** (gated); resolve a
collision by declaring that one registry **inherits** the other's descriptions,
never by renaming a side, which keeps the duplicate.

## Snags

Snags go in the Lists view's Snag list, `lists/snag.json` in web-tools-private, which holds every repo's. A session adds one, or a date to the item a repeat belongs to, by editing that file and committing to the registry's main. A citation names a snag by its `id`.

## Environment & testing

For visual changes, `npm run shot -- <page>` (`--ref` for `?use=`, `--script` for interactions, `--measure` for phone-width overflow and render health) renders branch pixels headless; send the PNG into chat (conventions: "A screenshot").

[`docs/environment/`](docs/environment/) is a living, dated record of the Claude Code web environment, split by concern: [capabilities](docs/environment/capabilities.md) (network allowlist, headless browser, toolchain), [container](docs/environment/container.md) (what persists across sessions), [testing](docs/environment/testing.md) (the jsdom+Alpine recipe and page-preview constraints), and [extending](docs/environment/extending.md) (the Claude Code component model and the hooks this repo runs). Read it when a task involves testing, verifying, or reaching the network; extend it (edit in place, re-date) when you learn something new.
