---
name: documentation
description: Authoring and review rules for documentation changes across repositories: minimal edits, folder staging branches, critic review, and documentation user calls.
---

# Documentation

Apply the smallest documentation change that achieves the task and keeps the documentation set consistent and navigable.

## General Principles

- **Read before editing:** Read the entire file and adjacent files before changing a part so the edit fits the existing structure.
- **Open with the premise:** State the topic and the problem the document addresses in the opening paragraph.
- **Disturb little:** Change existing wording as little as possible when adding a point (see [`references/minimal-edit.md`](references/minimal-edit.md)).
- **Omit non-actionable prose:** Remove sentences that do not change how the reader carries out the task.
- **State current reality:** Omit debugging narratives, discovery steps, and authoring commentary.
- **Retain actionable rationale:** Include reasons only when they directly clarify intent, and then as minimally as possible.
- **Describe behavior directly:** Describe an implementation mechanism only when a reader must know that behavior to act correctly.
- **Format non-obvious restrictions:** State the trigger condition, failure symptom, and required mitigation.
- **Be concrete:** Name exact files, commands, flags, components, and actors.
- **Hedge:** Use careful, precise language. Prefer "avoid" or "do not" over "never".
- **Verify continuity:** Confirm that removals or edits do not break prerequisites, cross-references, or transitions.

## Review

Make the edit in the repository before asking the owner to review its wording, even when the owner raised the change only as a possibility.

1. **Route the branch:** Before editing or adding a document, run [`doc-route.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/doc-route.py) on the document's path. Commit the edit or the new document on the deterministic folder staging branch the script names (under `docs/`), regardless of agent-specific branch prefixes (such as `gemini/`).
2. **Revise and pass the critic:** Remove hard line wraps inside prose paragraphs. Check each edit against `## General Principles` and omit prose summarizing rules owned by another file already linked from the edited document. Run the [`portable:peeves-critic`](https://github.com/mehrlander/web-tools/blob/main/skills/agents/peeves-critic.md) agent on each changed document until a run returns `PASS`. State in the reply how many critic runs each document took.
3. **Prepare and record critic runs on the user call:** Draft one documentation user call per changed document using the [`user-calls`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/SKILL.md) skill (`kind: documentation`) under the [`user-call/1` contract](https://github.com/mehrlander/web-tools/blob/main/docs/envelopes/user-call.md). Compute the edit line ranges with [`user-call.py`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/user-call.py) `review --spans`. Record every critic run in the draft's [`review`](https://github.com/mehrlander/web-tools/blob/main/docs/envelopes/user-call.md#review) field with [`user-call.py`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/user-call.py) `review`.
4. **File and present the user calls:** Submit each passing draft with [`user-call.py`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/user-call.py) `add`. Share one link opening the pending user calls on the [session page](https://github.com/mehrlander/web-tools/blob/main/pages/session.html) (`pages/session.html#id=<short>&user-call=<slug>`, where `<short>` is the first eight characters of the session id and `<slug>` is the first changed document's user call slug).

### Holding and landing

- **Single holder per folder:** Until the owner approves, edits to a document, new or existing, accumulate on its `docs/` staging branch. [`commit-consent.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/commit-consent.py) refuses commits to a document on any other branch unless a `Doc-branch-approved:` trailer quotes the owner's branch choice. When a staging branch is first pushed, open a draft pull request titled `Docs held: <folder>` linking its open documentation user calls in the pull request body.
- **Read held edits:** Before editing or relying on a document, run [`held-edits.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/held-edits.py) on its path to read the edits held for it on another branch.
- **Coupled tests:** Where a test fails unless a document and a code file on another branch change together, base the staging branch on that code branch or commit the code file to the staging branch.
- **Landing order:** Merge only after the owner approves the wording (covering every file [`governing-docs.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/governing-docs.py) marks as documentation). Follow the Selective landing steps in the next bullet to land approved matters ahead of the other edits on the staging branch. A session merges unrelated code on its working branch without waiting on held documentation user calls.
- **Selective landing:** A matter is a problem or need that a documentation user call's edits address, such as dropping one rule from a document. One matter can cover several edits, or only part of one edit. The call lists its matters by id. Each edit lists in `needs` what it cannot land without. [user-call.md](https://github.com/mehrlander/web-tools/blob/main/docs/envelopes/user-call.md#needs-and-matters) defines both fields. When the owner approves one or more matters by id, land only those on `main`:
  1. For each approved matter, run [`user-call.py`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/user-call.py) `closure <call> <matter>`. It prints each edit to land, whole or as the part the matter covers. `closure` also prints each pull request or branch those edits need on `main`.
  2. If a printed pull request or branch is not on `main`, stop and ask the owner.
  3. In a checkout of `main`, apply the printed edits to the document. Run `npm test`.
  4. Commit to `main` with a `Doc-change-approved:` trailer that quotes the owner and names the matters, as [`commit-consent.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/commit-consent.py) checks it.
  5. Merge `main` into the staging branch.
  6. Regenerate the call against the new `main` with [`user-call.py`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/user-call.py) `review --spans`. The regenerated call no longer lists the landed text as an edit.
  7. Reassess each remaining edit's `needs` and the call's `matters`. Add the landing commit to the call's `materials` as a `url`, labelled with the matters the commit landed. Refile the call with [`user-call.py`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/user-call.py) `add`.
