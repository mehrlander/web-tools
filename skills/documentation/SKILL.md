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

1. **Route the branch:** Before editing an existing document, run [`doc-route.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/doc-route.py) on the document's path. Commit edits to existing documents on the deterministic folder staging branch the script names (under `docs/`), regardless of agent-specific branch prefixes (such as `gemini/`). Keep a new document on the session's working branch.
2. **Revise and pass the critic:** Remove hard line wraps inside prose paragraphs. Check each edit against `## General Principles` and omit prose summarizing rules owned by another file already linked from the edited document. Run the [`portable:peeves-critic`](https://github.com/mehrlander/web-tools/blob/main/skills/agents/peeves-critic.md) agent on each changed document until a run returns `PASS`. State in the reply how many critic runs each document took.
3. **Prepare and record critic runs on the user call:** Draft one documentation user call per changed document using the [`user-calls`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/SKILL.md) skill (`kind: documentation`) under the [`user-call/1` contract](https://github.com/mehrlander/web-tools/blob/main/docs/envelopes/user-call.md). Compute the edit line ranges with [`user-call.py`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/user-call.py) `review --spans`. Record every critic run in the draft's [`review`](https://github.com/mehrlander/web-tools/blob/main/docs/envelopes/user-call.md#review) field with [`user-call.py`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/user-call.py) `review`.
4. **File and present the user calls:** Submit each passing draft with [`user-call.py`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/user-call.py) `add`. Share one link opening the pending user calls on the [session page](https://github.com/mehrlander/web-tools/blob/main/pages/session.html) (`pages/session.html#id=<short>&user-call=<slug>`, where `<short>` is the first eight characters of the session id and `<slug>` is the first changed document's user call slug).

### Holding and landing

- **Single holder per folder:** Until the owner approves, edits to an existing document accumulate on its `docs/` staging branch. [`commit-consent.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/commit-consent.py) refuses commits to an existing document on any other branch unless a `Doc-branch-approved:` trailer quotes the owner's branch choice. When a staging branch is first pushed, open a draft pull request titled `Docs held: <folder>` linking its open documentation user calls in the pull request body.
- **Coupled tests:** Where a test fails unless a document and a code file on another branch change together, base the staging branch on that code branch or commit the code file to the staging branch.
- **Landing order:** Merge only after the owner approves the wording (covering every file [`governing-docs.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/governing-docs.py) marks as documentation). To land approved matters ahead of other pending edits (see [user-call.md](https://github.com/mehrlander/web-tools/blob/main/docs/envelopes/user-call.md#needs-and-matters)), run [`user-call.py`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/user-call.py) `closure <call> <matter>`, verify every printed dependency PR or branch is already on `main`, apply and test the edits on `main`, commit with a `Doc-change-approved:` trailer naming the matters, merge `main` back into the staging branch, and regenerate the call (`review --spans`) after updating `needs`, `matters`, and `materials`. A session merges unrelated code on its working branch without waiting on held documentation user calls.
