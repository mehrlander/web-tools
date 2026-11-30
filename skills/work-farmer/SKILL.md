---
name: work-farmer
description: "Write the brief for delegated work, a worker session started with create_session or a subagent started with the Agent tool: the goal, the owner's words, what is ruled out, the documents to read, the record it serves, branch and PR rules, authority, and the report back. Use when a session, a standing session above all, is about to hand work to another session or a subagent, or when asked to draft or review such a brief."
---

# work-farmer

## Premise

A worker session or a subagent knows only what its brief gives it. A rule the brief restates from memory can differ from the document that states it. A standing session runs one [program](../../docs/CONSTELLATION.md#projects-and-research) over many days and briefs a worker for each job. Those briefs repeat the same rules, such as holding documentation for the owner's approval ([doc-craft, Review](../doc-craft/SKILL.md#review)). This skill sets the order of a brief's parts. It replaces each repeated rule with a link.

The [`work-farmer`](../agents/work-farmer.md) agent drafts a brief from a fresh context. Its draft shows what a reader without the caller's context needs.

## Goal and output

One brief, ready to pass as the `prompt` of `create_session` or of the Agent tool, with these parts in this order. Include only the parts the work needs.

1. **Who and to whom.** "You are a worker for the <program> program's standing session (<session id>)." For a worker session, also an `append_system_prompt` telling the worker that it does one job and reports only to the standing session.
2. **Report.** When to report (drafts, blocked, done), by `send_message` to the session id, and what the caller needs back. Nobody reads a worker session's own chat.
3. **The ask**, in the owner's words, quoted, with its time in UTC. Where the caller has no quote, say so in the brief rather than paraphrase.
4. **Goal**, in one sentence naming the resulting capability.
5. **Read**: the documents and policies that govern the work, each as a link with the clause it is for.
6. **Evidence already checked**, by file and line.
7. **Scope**: what is out, why, and who holds it (another worker, another program, the owner).
8. **Record**: the tracker task the work serves, or the inquiry record (one question that several sessions hold positions on), in [`tracker/inquiries/`](../../tracker/inquiries/) or [`tracker/tasks/`](../../tracker/tasks/) ([TRACKER.md](../../docs/TRACKER.md)), and what to log there.
9. **Branch, PR and authority**: the branch name, the draft PR, and what the worker may merge, close or approve, with the owner's authorization quoted where it exists.

## Process

1. **Choose a subagent or a worker session.** Use a subagent (Agent tool) for a read, a review or a search whose conclusion the caller needs this turn and that needs no branch. Use a worker session (`create_session`) for work that needs a branch or a PR, runs long, or would fill the caller's context. Name a cheaper model only for a broad sweep or a labeling batch.
2. **Draft** the brief in the order above.
3. **Replace restatements.** For each rule in the draft, link the document that states it instead:
   - the [house policies](../../docs/house-policies.md), cited as `h:<key>`;
   - [CONVERSATION.md](../../docs/CONVERSATION.md), for the PR guide and how a reply ends;
   - [doc-craft](../doc-craft/SKILL.md) and [user-calls](../user-calls/SKILL.md), for documentation;
   - the repository's `CLAUDE.md` ([web-tools](../../CLAUDE.md)), for setup, the commit hook and tests.

   Where no document states a rule, keep the rule and report it to the caller as a gap.
4. **Hand over.** Send the brief. For a worker session, set `tags` to `program:<name>`, and record its session id in the record from part 8.

## Key insights

- **Give each worker one goal.** Two jobs that share no files go to two workers.
- **Link a governing document at its branch when main lacks it.** A document awaiting the owner's approval sits on a branch; give the branch with the path.
