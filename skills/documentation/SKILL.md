---
name: documentation
description: Authoring and review rules for documentation changes across repositories: minimal edits, doc holds (proposed wording held in web-tools-private), and critic review.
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

Make the edit locally in the repository before asking the owner to review its wording, even when the owner raised the change only as a possibility. Hold proposed wording as a doc hold, one document's entry in a numbered [proposition](https://github.com/mehrlander/web-tools/blob/main/docs/envelopes/proposition.md) in web-tools-private's `propositions/` store.

1. **Check routing:** Before editing or adding a document, run [`doc-route.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/doc-route.py) on the document's path. On `main`, feature branches, or unapproved branches, hold changes with [`doc-hold.py`](https://github.com/mehrlander/web-tools/blob/main/skills/documentation/doc-hold.py).
2. **Revise and pass the critic:** Remove hard line wraps inside prose paragraphs. Check each edit against `## General Principles` and against the authoring guide for the document's kind, where one exists: [`skill-prefs`](https://github.com/mehrlander/web-tools/blob/main/skills/skill-prefs/SKILL.md) for a skill. Omit prose summarizing rules owned by another file already linked from the edited document. Run the [`portable:peeves-critic`](https://github.com/mehrlander/web-tools/blob/main/skills/agents/peeves-critic.md) agent on each changed document until a run returns `PASS`. State in the reply how many critic runs each document took.
3. **Draft, record critic runs, and hold:** Draft one [doc hold](https://github.com/mehrlander/web-tools/blob/main/docs/envelopes/doc-release.md) per changed document with `doc-hold.py draft <path>` (pass `--new` for a new document, and `--about "<one line>"` to name what the hold is about). Compute edit spans with `doc-hold.py review <draft> <path> --spans` and record each critic run with `doc-hold.py review <draft> <path> <report>`. Submit each passing draft with `doc-hold.py hold` (pass `--replaces <old id>` when updating an existing held change for the same document).
4. **Discard working-tree edits and present link:** Once held, restore the working copy (`git checkout -- <path>`, or remove an untracked new file) unless the owner explicitly approved landing it on the current branch. Share one link to the held record in the reply's [holding line](https://github.com/mehrlander/web-tools/blob/main/docs/CONVERSATION.md#every-reply). The link opens the record on the [session page](https://github.com/mehrlander/web-tools/blob/main/pages/session.html) as `pages/session.html#id=<short>&user-call=<slug>`. `<short>` is the first eight characters of the session id. `<slug>` is the part of the first doc hold's id after `<short>-`.

### Holding and landing

- **Hold record:** Each doc hold stores its edits diffed against `main` (or the full `content` of a `--new` document).
- **Coupled tests:** A test can fail unless a document and a code file on a feature branch land together. For such a pair, pass a `Doc-branch-approved:` trailer quoting the owner's instruction with the code commit.
- **Landing:** When the owner records a decision on the held document in the [Docs view](https://mehrlander.github.io/web-tools/app/?view=docs), read it with `doc-hold.py decisions <id>`. Then, in a checkout of the document's repository on `main`, run `doc-hold.py apply <id>`. The script writes the confirmed and amended edits and prints a `Doc-change-approved:` trailer. Commit with that trailer. Then run `doc-hold.py close <id> released`. A session merges unrelated code on its working branch without waiting on doc holds.
- **Landing one document of several:** Each doc hold in a proposition lands separately. For example, `44-2` is the second doc hold of proposition 44. Before landing a doc hold, read the `needs` of its proposition and the `needs` of its edits. Check that every pull request, branch, proposition and other doc hold they name is already on `main`.
- **Reading held edits:** Treat the held edits a hook shows with a document as pending the owner's approval.
- **Bulk release under a grant:** When the owner lets one assistant release or discard several doc holds, record the owner's words with `doc-hold.py grant --to <assistant>:<session> --ids <id>,<id> --words "<owner's words>" --said "<session or chat>, <UTC time>"`. The grant covers only the listed holds. It expires after 48 hours unless `--hours` sets another span.
- **Deciding under a grant:** The assistant a grant names reviews each hold the grant lists. It records each decision with `doc-hold.py decide <id> released|discarded --grant <grant id> --by <assistant>:<session>`. For a discard, the assistant adds `--note` with the reason. It lands each hold it decided `released` by the steps in the Landing bullet. It closes each hold it decided `discarded` with `doc-hold.py close <id> discarded`. `apply` refuses a hold unless it has an owner decision from the [Docs view](https://mehrlander.github.io/web-tools/app/?view=docs), a decision under a current grant, or the owner's words quoted with `--owner-words` and `--said`.
