---
name: work-caster
description: "Write the brief for delegated work, a worker session started with create_session or a subagent started with the Agent tool. Use when starting a worker session, when a subagent needs governing documents, a scope or an authority beyond a one-line ask, or when asked to draft or review such a brief."
---

# work-caster

## Premise

A worker session or a subagent knows only what its brief gives it. A rule restated from memory can drift from the document that states it.

## Goal and output

One brief, ready to pass as the `prompt` of `create_session` or of the Agent tool, with these parts in this order. Leave out a part the work has no content for.

1. **Who and to whom.** The caller, by role and session id. For a worker session, also an `append_system_prompt` telling the worker that it does one job and reports only to the caller.
2. **Report.** When to report (drafts, blocked, done), by `send_message` to the session id, and what the caller needs back. The caller does not watch the worker's own chat.
3. **The ask**, in the owner's words, quoted, with its time in UTC. Where the caller has no quote, say so in the brief rather than paraphrase.
4. **Goal**, in one sentence naming the resulting capability. Give each worker one goal.
5. **Read**: the documents and policies that govern the work, each as a link with the clause it is for. Where the repository's main branch lacks a governing document, link it on the branch that holds it.
6. **Evidence already checked**, by file and line.
7. **Scope**: what is out, why, and who holds it (another worker, another program, the owner). Beyond those exclusions, the recipient may extend the work toward the Goal. It reports what it chose and why.
8. **Record**: the tracker task the work serves ([TRACKER.md](https://github.com/mehrlander/web-tools/blob/main/docs/TRACKER.md)), or the inquiry in [`tracker/inquiries/`](https://github.com/mehrlander/web-tools-private/tree/main/tracker/inquiries), and what to log there.
9. **Branch, PR and authority**: the branch name, the draft PR, and what the worker may merge, close or approve, with the owner's authorization quoted where it exists.

## Process

1. **Choose a subagent or a worker session.** Use a subagent (Agent tool) for a read, a review or a search whose conclusion the caller needs this turn and that needs no branch. Use a worker session (`create_session`) for work that needs a branch or a PR, runs long, or would fill the caller's context.
2. **Draft** the brief in the order above.
3. **Replace restatements.** For each rule in the draft, link the document that states it instead:
   - the [house policies](https://github.com/mehrlander/web-tools/blob/main/docs/house-policies.md), cited as `h:<key>`;
   - [CONVERSATION.md](https://github.com/mehrlander/web-tools/blob/main/docs/CONVERSATION.md), for the PR guide and how a reply ends;
   - [documentation](../documentation/SKILL.md) and [user-calls](../user-calls/SKILL.md), for documentation;
   - the repository's `CLAUDE.md` (in web-tools, [CLAUDE.md](https://github.com/mehrlander/web-tools/blob/main/CLAUDE.md)), for setup, the commit hook and tests.

   Where no document states a rule, keep the rule in the brief and tell the owner which rule has no document.
4. **Hand over.** Send the brief. For a worker session, record its session id in the record from part 8.
