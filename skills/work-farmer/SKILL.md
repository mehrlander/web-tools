---
name: work-farmer
description: "Write the brief for delegated work, a worker session started with create_session or a subagent started with the Agent tool, in the house's shape: the goal, the owner's words, what is ruled out, the documents to read, the inquiry record it serves, branch and PR rules, authority, and the report back. Use when a session, a standing session above all, is about to hand work to another session or a subagent, or when asked to draft or review such a brief."
---

# work-farmer

## Premise

A worker starts with nothing but its brief. Whatever the brief leaves out, the
worker rediscovers at a cost or gets wrong; whatever the brief restates, it
restates from memory, and the copy drifts from the document it came from. A
standing session (one that runs one program over many days) briefs a worker
for each job, so the same rules travel in every brief: the documentation hold,
the no-em-dash rule, the REST-only limit on `gh`. This skill fixes the shape
and replaces those restatements with pointers.

The [`work-farmer`](../agents/work-farmer.md) agent drafts a brief from a
fresh context, so the brief is tested against a reader who lacks the
caller's context.

## Goal and output

One brief, as text ready to pass as `create_session`'s `prompt` or the Agent
tool's `prompt`, with these parts in this order. Leave out a part that would
say nothing.

1. **Who and to whom.** "You are a worker for the <program> program's standing
   session (<session id>)." For a worker session, also the
   `append_system_prompt` line: a one-off worker, not a standing session; does
   not message the owner.
2. **Report.** When to send (drafts, blocked, done), by which tool
   (`send_message` to the session id), and the list of what the report holds.
   A worker session's own chat goes unread.
3. **The ask**, in the owner's words, quoted, with its time in UTC.
4. **Goal**, in one sentence naming the resulting capability.
5. **First steps:** `/portable:default`; `add_repo` and a clone for each other
   repository the work writes to; `npm run setup`.
6. **Read**: the documents and policies that govern the work, as paths or
   links, each with the clause it is for. Do not restate them.
7. **Evidence already checked**: file and line, so the worker starts past it.
8. **Scope and ruled out**: what is out, why, and who holds it (another worker,
   another program, the owner).
9. **Record**: the inquiry record or tracker task the work serves
   (`tracker/inquiries/<id>.md`, `tracker/tasks/<id>.md`) and what to log there.
10. **Branch and PR**: the branch name, draft PR, and what may merge.
11. **Authority**: what the worker may merge, close or approve, quoting the
    owner's authorization where it exists.

## Process

1. **Choose the vehicle.** Use a subagent (Agent tool) for a read, a review or
   a search whose conclusion the caller needs this turn, with no branch. Use a
   worker session (`create_session`) for work that needs a branch, a PR, a
   long run, or that would fill the caller's context. Name the model only when
   the work suits a cheaper one: a broad sweep, a labeling batch.
2. **Draft** the brief in the shape above.
3. **Cut restatements.** For each rule in the draft, find the document that
   states it and replace the rule with a pointer: the house policies
   (`docs/house-policies.md`, cited as `h:<key>`), `docs/CONVERSATION.md` (PR
   guide, closing states), [doc-craft](../doc-craft/SKILL.md) (documentation
   review and holds), [user-calls](../user-calls/SKILL.md), the repository's
   `CLAUDE.md` (setup, the commit hook, tests). A rule no document states is a
   finding: keep it in the brief and report it to the caller as a gap.
4. **Hand over.** Send the brief, set `tags` to `program:<name>` for a worker
   session, and record the worker's session id in the record from part 9.

## Key insights

- **Quote the owner; paraphrase nothing that grants authority.** A worker acts
  on what it can show the owner said.
- **One brief, one goal.** Two jobs that share no files go to two workers.
- **Name what others hold.** A worker that knows which PRs and files another
  worker has open can avoid them.
- **A pointer beats a copy, except at the edge.** Where a document is held on
  a branch and not yet on main, give the branch with the path.
