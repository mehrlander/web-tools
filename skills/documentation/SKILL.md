---
name: documentation
description: Authoring and review rules for documentation changes across repositories: minimal edits, branch-free doc-release records in web-tools-private, and critic review.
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

Make the edit locally in the repository before asking the owner to review its wording, even when the owner raised the change only as a possibility. Hold proposed wording in web-tools-private's `doc-releases/` store rather than on `docs/*` branches.

1. **Check routing:** Before editing or adding a document, run [`doc-route.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/doc-route.py) on the document's path. On `main`, feature branches, or unapproved branches, hold changes in `doc-releases/` using [`doc-release.py`](https://github.com/mehrlander/web-tools/blob/main/skills/documentation/doc-release.py).
2. **Revise and pass the critic:** Remove hard line wraps inside prose paragraphs. Check each edit against `## General Principles` and omit prose summarizing rules owned by another file already linked from the edited document. Run the [`portable:peeves-critic`](https://github.com/mehrlander/web-tools/blob/main/skills/agents/peeves-critic.md) agent on each changed document until a run returns `PASS`. State in the reply how many critic runs each document took.
3. **Draft, record critic runs, and hold:** Draft one [`doc-release/1`](https://github.com/mehrlander/web-tools/blob/main/docs/envelopes/doc-release.md) record per changed document with `doc-release.py draft <path>` (pass `--new` for a new document). Compute edit spans with `doc-release.py review <draft> <path> --spans` and record each critic run with `doc-release.py review <draft> <path> <report>`. Submit each passing draft with `doc-release.py hold` (pass `--replaces <old id>` when updating an existing held change for the same document).
4. **Discard working-tree edits and present link:** Once held, restore the working copy (`git checkout -- <path>`, or remove an untracked new file) unless the owner explicitly approved landing it on the current branch. Share one link opening the held record on the [session page](https://github.com/mehrlander/web-tools/blob/main/pages/session.html) (`pages/session.html#id=<short>&user-call=<slug>`, where `<short>` is the first eight characters of the session id and `<slug>` is the first held document release slug).

### Holding and landing

- **Single holder per document:** Held changes live as branch-free `doc-release/1` records in web-tools-private's `doc-releases/` directory, diffed against `main` (or storing full `content` for `--new` documents).
- **Coupled tests:** Where a test fails unless a document and a code file on a feature branch land together, pass a `Doc-branch-approved:` trailer quoting the owner's instruction alongside the code commit.
- **Landing:** When the owner records a decision on the held document in the Docs view, read it with `doc-release.py decisions <id>`. Then, in a checkout of the document's repository on `main`, run `doc-release.py apply <id>`. The script writes the confirmed and amended edits and prints a `Doc-change-approved:` trailer. Commit with that trailer. Then run `doc-release.py close <id> released`. A session merges unrelated code on its working branch without waiting on held documentation releases.
- **Landing one matter:** When the owner approves one matter ahead of the release's other edits, run `doc-release.py closure <id> <matter>`. Check that every pull request or branch it prints is already on `main`. Then apply with `doc-release.py apply <id> --matter <matter>`.
