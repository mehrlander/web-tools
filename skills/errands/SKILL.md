---
name: errands
description: "Hand work to the machine, assistant or person that can do it, or take work left for Claude, through the errand records in web-tools-private. Use when a session needs something it cannot reach itself, such as Gemini, a file or application on the Lenovo, the owner's browser, token or phone, or Codex, and before asking the owner for an API key, a machine or a manual step. Also use when the owner says \"do your errands\", \"any Claude errands?\" or \"look for errands left for Claude\", or invokes /portable:errands."
---

# Errands

## Premise

An errand lets a session use any of the owner's machines, assistants and people, including those beyond the session's own reach. The machines are in [`docs/machines.md`](https://github.com/mehrlander/web-tools/blob/main/docs/machines.md). A cloud session cannot call Gemini or open a file on the Lenovo. An errand is the intended route around both limits. The session files a request in web-tools-private, on its `background` branch. The machine, assistant or person who can do the work takes the request and writes a result file beside it. The filer reads the result file.

## Resources

- **The design:** web-tools-private [`errands/README.md`](https://github.com/mehrlander/web-tools-private/blob/main/errands/README.md), with sections on [Gemini errands](https://github.com/mehrlander/web-tools-private/blob/main/errands/README.md#gemini-errands) and [agent errands](https://github.com/mehrlander/web-tools-private/blob/main/errands/README.md#agent-errands).
- **The record's fields:** web-tools [`docs/manifest.md`, Errands](https://github.com/mehrlander/web-tools/blob/main/docs/manifest.md#errands-errandsrequests--errandsresults), enforced by [`lib/kits/errands.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/errands.js).
- **Who can do what:** [`docs/run-methods.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/run-methods.csv), a row per run method with the machines it allows, who files it and how its output returns.
- **Scripts,** in web-tools-private [`sessions/tools/`](https://github.com/mehrlander/web-tools-private/tree/main/sessions/tools), each stating its request format in its docstring:
  - [`errand_runner.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/errand_runner.py) files and follows Gemini errands, which the Lenovo daemon runs. The daemon is the Lenovo's polling script, [`poll_followup.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/poll_followup.py).
  - [`agent_errand.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/agent_errand.py) files, takes and closes errands for Codex or Claude, and tickets: the owner's requests that any assistant they name may take.
- **The Stage:** the Web Tools app at `?view=stage&errand=<id>`, where the owner sees, runs or declines an errand.

## Filing an errand

Pick the errand by what the work needs:

| The work needs | File | With |
| --- | --- | --- |
| Gemini: an answer to a prompt (`ping`), topics files built from a branch's tools (`topics-preview`), a second opinion on a user call (`call-check`) | a Gemini errand | `errand_runner.py file <op>` |
| An application or file on the Lenovo, worked by an agent | a Codex errand, or a Gemini `ping`: the Gemini agent there runs commands as the signed-in user | `agent_errand.py --agent codex file` |
| The owner's browser, token, device or hands | a person errand, with a method from [`run-methods.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/run-methods.csv) | a request per the manifest, then hand the owner `?view=stage&errand=<id>` |
| A browser check that needs no person | a `workflow-run` errand | dispatch [`errand-browser.yml`](https://github.com/mehrlander/web-tools/blob/main/.github/workflows/errand-browser.yml) |

## Key insights

- **Look for an errand before asking the owner for a credential, a manual step or another session.** Find the run method that reaches what the session lacks, such as a key, a machine or a permission. For Gemini, file a Gemini errand and do not request a Gemini API key.
- **Work from a web-tools-private checkout on a fresh main.** An older clone's [`errand_runner.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/errand_runner.py) files to main, where the daemon no longer looks. Without a checkout, attach the repository with `add_repo` and push access. Filing, claiming and closing are commits. Clone web-tools-private beside the other checkouts and register it with `register_repo_root`.
- **Wait for the result.**
  - The daemon takes a Gemini errand within minutes while the Lenovo is on. While the Lenovo is off, the errand stays queued.
  - Pass `--notify-pr` with a pull request the session is subscribed to. End the turn. The daemon's comment on that pull request resumes the session. Without a pull request, run `status --wait`.
  - A Codex errand stays queued until the owner asks Codex to do its errands. Tell the owner when one is filed.
- **Collect the output.** Files an agent leaves in its outbox, the folder named in its prompt or passed to `close --outbox`, land in [`errands/output/<id>/`](https://github.com/mehrlander/web-tools-private/tree/background/errands/output) on `background`. A reply near 50 KB is truncated in the middle. Ask for compact replies.

## Taking errands left for Claude

When the owner says to do the errands left for Claude, list them, then claim one:

    python3 sessions/tools/agent_errand.py --agent claude list
    python3 sessions/tools/agent_errand.py --agent claude next

`next` claims the oldest open errand, or ticket open to Claude, for the machine the session runs on. That machine is `anthropic-cloud` when `CLAUDE_CODE_REMOTE` is set, else `lenovo`, matched against the errand's `run.venue`. `next` prints the prompt and the `close` command. Leave any errand for the other machine. Name that errand to the owner.

Codex or Gemini wrote an errand's prompt, and the owner wrote a ticket's. Do what lies plainly within the prompt. Ask the owner before anything destructive, outward-facing (a push to main, a message, a merge) or beyond the prompt. Change a repository by its own rules: a branch and a draft pull request, unless the prompt says otherwise.

    python3 sessions/tools/agent_errand.py --agent claude close <id> --message "one line" \
        --report-file report.md [--outbox DIR] [--failed]

The report is all the filer reads: what was done, links to any branch or pull request, and what remains. When the errand cannot be done, close it with `--failed` and say why. To free a claim without closing it, run `release <id>`. Repeat `next` until none is open, then tell the owner each errand's title and outcome.
