---
name: doc-craft
description: Revise documentation so each edit serves its critical objective and keeps the whole system recognizable, navigable, and maintainable.
---

# Doc Craft

Documentation guides a living system. Its value is direction and insight for completing tasks; its costs are attention and upkeep. Misfires can be costly and hard to discern.

Restraint is vital for any edit. Advice for entering a newsgroup or an open source project applies. Read the whole doc, and related docs. Identify the critical objective of any edit, and the minimal route to achieve it while keeping the whole recognizable, navigable, and maintainable.

Content should only be included where behavior depends on it. For a basic test: If we expect the assistant to succeed without it, leave it unsaid.

## General Principles

- **Consider the context**: Read the entire file and adjacent files before changing a part, to ensure that any change is aligned and exactly where it should be.
- **Open with the premise**: Establish the topic and the problem up front. The reader should grasp the motive quickly, not wonder what situation the document serves.
- **Wire it in**: An update to existing content should disturb as little as possible. Use a deft hand and look for the finesse move ([example](references/minimal-edit.md)).
- **Earn each sentence**: If material can be removed and it is unlikely to affect future assistant behavior, it likely should be.
- **State current reality**: Omit debugging narratives, discovery steps, and authoring commentary.
- **Retain actionable rationale**: Include reasons only when they directly clarify intent, and then as minimally as possible.
- **Describe with a purpose**: Describe a mechanism only to state an insight or to tell the assistant about behavior it needs.
- **Format non-obvious restrictions**: State the trigger condition, failure symptom, and required mitigation.
- **Be concrete**: Name exact files, commands, flags, components, and actors.
- **Hedge**: Use careful, precise language. Prefer "avoid" or "do not" over "never".
- **Verify continuity**: Confirm that removals or edits do not break prerequisites, cross-references, or transitions.

## Review

Make an edit before putting its wording to the owner, even when the owner raised the change only as a possibility.

Before editing a document, run [`doc-route.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/doc-route.py) on its path. Check changes against the principles above, make any needed revisions, and commit them on the staging branch the script names for the document's folder. Ask especially if new content is really needed in the given file. Do not recount details of other files or other context that a session would know where to find. Then run the `portable:peeves-critic` agent on each changed document and fix what it finds, until a run returns PASS, and say how many runs that took.

Each changed document then goes to the owner as a user call of kind `documentation`, one per document, each edit with its background, its proposal and, where it fixes wrong text or poor wording, a `correct` or `clarify` note, filed with the [`user-calls`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/SKILL.md) skill; a document the main branch does not hold yet is marked new. A call's `file` names the document on the branch that holds its edits, as `owner/repo@branch:path`, and its `base` names the ref the edits were made against, normally `main`. The chat message offers all of them in one link that opens the deck of calls on the [session page](https://github.com/mehrlander/web-tools/blob/main/pages/session.html) at the first, `pages/session.html#id=<short>&user-call=<slug>`, where `<short>` is the session id's first eight characters; the reader swipes from each call to the next.

Record every critic run in the [`review`](https://github.com/mehrlander/web-tools/blob/main/docs/envelopes/user-call.md#review) field of the document's call with the `user-calls` skill's `review` command. Give the critic the line ranges that `review --spans` prints. Fix the document's line breaks before the critic's first run.

Revise on request. Merge only after the owner approves the wording. Approval covers each file that [`governing-docs.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/governing-docs.py) counts as documentation.

Until the owner approves, a document's edits wait on one staging branch for its folder. Later edits to that document join the same branch. A new document stays on the session's working branch. A test can fail unless a document and a file on a different branch change together. In that case, base the staging branch on the branch that holds the file. Committing the file to the staging branch instead also works.

An approved edit can land ahead of the staging branch's other edits. Commit it to main alone, with the `Approved:` or `Doc-change-approved:` trailer that [`commit-consent.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/commit-consent.py) checks. Then merge main into the staging branch. When a staging branch is first pushed, open a draft pull request titled `Docs held: <folder>` and link the documentation calls in the pull request's body. Merge the code on the session's working branch without waiting for the documentation calls.
