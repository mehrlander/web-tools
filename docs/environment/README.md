# Environment

The execution environments and harnesses this estate is developed in, split by
concern so each page answers one question.

Three tabs in the Map view's Harness area list dated facts from registries:

* **[Tools](https://mehrlander.github.io/web-tools/app/?view=map&tab=tools)**
  lists the tools each assistant harness offers, from
  [`docs/harness-tools.csv`](../harness-tools.csv). Its
  [Limits](https://mehrlander.github.io/web-tools/app/?view=map&tab=tools) view lists the
  ceilings and refusals observed in the cloud environment, from
  [`docs/harness-limits.csv`](../harness-limits.csv).
* **[Events](https://mehrlander.github.io/web-tools/app/?view=map&tab=events)**
  lists every event a hook can run on, from
  [`docs/hook-events.csv`](../hook-events.csv), and the hooks registered on each.
* **[Lifetimes](https://mehrlander.github.io/web-tools/app/?view=map&tab=lifetimes)**
  shows what each event does to each layer a cloud session runs on, citing
  [container.md](container.md).

The pages below record how to detect each limit in `docs/harness-limits.csv`,
the workaround for it, and the reasoning behind the setup.

## Claude Code Cloud Environment

The remote container sandbox running on Anthropic infrastructure:

* **[container.md](container.md)**: what the box is and what carries across
  sessions: the ephemeral container, the baked-image working tree, resource
  ceilings, and the provenance of state (what persists, what is isolated).
* **[capabilities.md](capabilities.md)**: what the box can run and reach:
  the toolchain, git transport, network egress, the pre-installed Chromium, and
  the session and subagent mechanics. The **GitHub MCP layer** is in
  [`../github/mcp.md`](../github/mcp.md).
* **[testing.md](testing.md)**: the sensible way to test HTML and JS in the container:
  choosing the lightest tool that proves the claim, driving Chromium for
  screenshots, rendering a repo page, and the jsdom and Alpine logic recipe.
* **[extending.md](extending.md)**: how Claude Code itself is extended: the
  component model (skills, agents, MCP, hooks, plugins, LSP) and the hooks this
  repo and its plugin run.

## Antigravity Local Host Environment

The persistent local machine environment running on the developer workstation:

* **[antigravity-local.md](antigravity-local.md)**: what the local host is, how its
  `language_server.exe` daemon and SQLite databases operate, the `brain/` workspace
  trajectory model, and the tombstone protocol.

## Harness Comparison

* **[harness-comparison.md](harness-comparison.md)**: what a harness is, and a
  matrix comparing the Claude Code cloud harness with the Antigravity local
  harness.

---

## Updating these docs

* Record a limit that has a value and a date as a row in
  [`docs/harness-limits.csv`](../harness-limits.csv). Record its detection and
  workaround in [`capabilities.md`](capabilities.md). Don't spawn a parallel capabilities doc; edit these.
* Keep them **succinct**: the key facts, not a transcript.
* **Date every claim** (`*(verified YYYY-MM-DD)*`) in `container.md`,
  `capabilities.md`, and `testing.md` (and `antigravity-local.md` on the host): the sandbox and
  host tooling shift over time. When a finding changes, **edit it in place** and
  update the date. Do not stack stale entries; git holds the history. In a limit
  row, set `checked` to the date of the last probe that found the limit, and
  set `retired` when a probe finds it no longer holds; the row stays.
* Prefer a **re-runnable probe** over a bare assertion, and observe facts
  directly (`ls` the path, read the env, inspect the header) rather than
  inferring them from a status code or a failed command.
