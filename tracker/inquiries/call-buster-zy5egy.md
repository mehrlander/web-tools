---
id: call-buster-zy5egy
title: Dissolve the owner's open calls before they reach the owner
status: open
initiative: process-structures
opened: 2026-11-30
branch: claude/call-buster-inquiry
---
# Dissolve the owner's open calls before they reach the owner

Goal: settle what a call-buster skill and agent would do. Two records queue decisions and actions for the owner: [user calls](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/SKILL.md) and [errands](https://github.com/mehrlander/web-tools/blob/main/docs/manifest.md#errands-errandsrequests--errandsresults). A call-buster reads both and tries to show that an item does not need the owner. A call may be unnecessary, already answered, moot, or answerable from evidence. This record surveys a sample of the open queue. The skill and the agent come later.

The sessions below are named as [Sessions program](https://github.com/mehrlander/web-tools/blob/main/programs/sessions/README.md) records name them: a standing session runs one program over many days, and a worker is a session a standing session starts for one job.

## The question

Of the calls and errands open on 2026-11-30, how many need the owner at all? For those that do not, what check would have shown it, and could an agent run that check before the owner sees the call?

## The case that prompted it

The errand [`registry-write-token-2026-11-30`](https://github.com/mehrlander/web-tools-private/blob/background/errands/requests/registry-write-token-2026-11-30.json) asked the owner to create a fine-grained GitHub token, `REGISTRY_WRITE_TOKEN`, that writes only to web-tools-private, and to store it as an Actions secret in web-tools. The token was first asked for in session [87617fa7](https://github.com/mehrlander/web-tools-private/blob/main/sessions/2026/09/2026-09-19-87617fa7.json) on 2026-09-19, which already offered one broad token as an alternative. `REGISTRY_WRITE_TOKEN` appears in 100 session records in web-tools-private's `sessions/` between then and 2026-11-30.

- [`activity-cache.yml`](https://github.com/mehrlander/web-tools/blob/main/.github/workflows/activity-cache.yml) and [`scheduled-tasks.yml`](https://github.com/mehrlander/web-tools/blob/main/.github/workflows/scheduled-tasks.yml) already ran on `ESTATE_CRAWL_TOKEN`, a broad token the owner had made, and their commits landed in web-tools-private.
- Only [`test.yml`](https://github.com/mehrlander/web-tools/blob/main/.github/workflows/test.yml) lacked a fallback to it.
- The narrow token's purpose was least privilege. That purpose was void while the broad token kept write access and the same jobs held it.

[web-tools#1588](https://github.com/mehrlander/web-tools/pull/1588) added the one-line fallback and merged on 2026-11-30.

Four things went wrong, and each is a check an agent can run:

1. The call asked for a new credential when an existing one already served.
2. The protection it bought was nominal.
3. The errand did not state the cost of not acting. That cost was small: without either token, the test record stays a 30-day workflow artifact instead of a private record. Every pattern below should report the same cost.
4. The request was not compared with its sibling workflows. A read of them would have shown `ESTATE_CRAWL_TOKEN` already writing to web-tools-private.

## Survey

The open queue on 2026-11-30 held 64 open user calls in web-tools-private's [`user-calls/`](https://github.com/mehrlander/web-tools-private/tree/main/user-calls) on main and 14 open errands in [`errands/requests/`](https://github.com/mehrlander/web-tools-private/tree/background/errands/requests) on its `background` branch, counted as requests without a result. The sample below takes 15 rows across kinds (decision, pick, documentation, errand) and across repositories. The verdicts rest on reads of main, the `background` branch, the pull requests and the call files. The survey was read-only.

Verdicts:

- **Dissolvable**: evidence already on record answers the call, so a rule that allows it could close the call without the owner.
- **Reducible**: the owner still has a part, but less of it: a default can be stated, the call can be merged with another, or an agent can do the step.
- **Owner's**: the decision is the owner's under the reserved decisions drafted in the [Working mandate](https://github.com/mehrlander/web-tools/blob/claude/docs/skills.default/skills/default/SKILL.md#working-mandate).

| # | Call or errand | Kind | Verdict | Evidence |
| --- | --- | --- | --- | --- |
| 1 | Errand [`account-html-style-2026-10-12`](https://github.com/mehrlander/web-tools-private/blob/background/errands/requests/account-html-style-2026-10-12.json) | errand, claude.ai account | Dissolvable | The work is done and only the result file is missing. web-tools-private's [`environment/account.md`](https://github.com/mehrlander/web-tools-private/blob/main/environment/account.md) records the preferences copy "taken 2026-10-13, after the paste from errand `account-html-style-2026-10-12`". [`environment/account-skills.csv`](https://github.com/mehrlander/web-tools-private/blob/main/environment/account-skills.csv) observed daisy-alpine and safe-html-templating "off, as declared" on 2026-10-15. Step 1, uploading html-style, was reversed later: web-tools's [`docs/account-skills.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/account-skills.csv) now declares html-style `off`, "never uploaded; the plugin carries it". |
| 2 | Errand [`test-2026-09-24-courier`](https://github.com/mehrlander/web-tools-private/blob/background/errands/requests/test-2026-09-24-courier.json) | errand, test-script | Dissolvable | Its sibling [`test-2026-09-26-bookmarklet-routes`](https://github.com/mehrlander/web-tools-private/blob/background/errands/requests/test-2026-09-26-bookmarklet-routes.json) was declined on 2026-10-15 because "the decision this test served has moved": headless Chrome measured the courier routes on 2026-10-13. The courier is the bookmarklet that hands a page to the Web Tools app. No later record names this test. |
| 3 | Errand [`test-2026-09-24-signed`](https://github.com/mehrlander/web-tools-private/blob/background/errands/requests/test-2026-09-24-signed.json) | errand, test-script | Reducible | The errand asks the owner to paste a signed result on the Stage, the app's errand page. [`stage.test.mjs`](https://github.com/mehrlander/web-tools/blob/main/node/test/stage.test.mjs) now tests that a pasted signed result is staged and graded, and [`errands.test.mjs`](https://github.com/mehrlander/web-tools/blob/main/node/test/errands.test.mjs) tests the result file's fields. The part left, a paste in a real browser, fits the `workflow-run` method. That method runs a script on a GitHub-hosted runner, without the owner. |
| 4 | Errands [`codex-2026-11-23-4146ba`](https://github.com/mehrlander/web-tools-private/blob/background/errands/requests/codex-2026-11-23-4146ba.json) to [`codex-2026-11-30-b8afa6`](https://github.com/mehrlander/web-tools-private/blob/background/errands/requests/codex-2026-11-30-b8afa6.json), eleven of them | errand, Codex (the assistant on the owner's Lenovo machine that takes capture errands) | Reducible | All eleven name washingtonstatestandard.com and the same reason, "HTTP 403 Forbidden (challenge: challenge-platform, just a moment)". [`capture_news.py`](https://github.com/mehrlander/web-tools-private/blob/main/captures/tools/capture_news.py) runs hourly and files an errand for any blocked URL that no open errand names. The check matches by URL, not by source. Each new article from a blocked source therefore files its own errand: eleven in eight days. Codex captured 16 of 18 such articles in one earlier errand, [`codex-2026-11-18-9560a2`](https://github.com/mehrlander/web-tools-private/blob/background/errands/requests/codex-2026-11-18-9560a2.json). One errand, or a route that sends this source to the browser directly, would replace eleven. |
| 5 | [`bb564bb3-forms-tab-picks`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/bb564bb3-forms-tab-picks.json) | pick | Reducible | The brief says the stars "decide whether it stays or is redrawn on web-tools #1151". [web-tools#1151](https://github.com/mehrlander/web-tools/pull/1151) merged on 2026-11-09 with the built concept, and the Map's `forms` tab is on main. After three weeks the useful question is only whether to redraw. Its default is to keep what shipped. |
| 6 | [`b84d82f0-repos-orbit-picks`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/b84d82f0-repos-orbit-picks.json) | pick | Reducible | A pick that shipped without the answer. The brief says the stars decide whether the orbit concept "stays or is redrawn on web-tools #1353". [web-tools#1353](https://github.com/mehrlander/web-tools/pull/1353) merged on 2026-11-19 with the orbit built, and it is still drawn by [`session-repos.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/session-repos.js). The default is to keep what shipped. |
| 7 | [`c915d6b2-web-tools-follow-ups`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/c915d6b2-web-tools-follow-ups.json) | decision | Reducible | Of its eleven items, both "Do it" items are already done on main: [`.gitattributes`](https://github.com/mehrlander/web-tools/blob/main/.gitattributes) line 39 puts `docs/aims-reading.csv` on the merge driver, and [`docs/context-sources.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/context-sources.csv) marks `session-continuity` recorded. One "Drop" item, a harnesses registry, is moot because [`docs/harness.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/harness.csv) now exists. Five of the other eight items are drops of work that the filing session, c915d6b2, proposed for itself. |
| 8 | [`ed54de6c-root-claude-md`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/ed54de6c-root-claude-md.json) | documentation | Reducible | [CLAUDE.md](https://github.com/mehrlander/web-tools/blob/main/CLAUDE.md) on main says the command prints a link per page. The docstring of [`session-render-links.py`](https://github.com/mehrlander/web-tools/blob/main/python/session-render-links.py) says it prints one walkthrough link, as "the owner asked for one link on 2026-11-27". The edit makes the document state what the code does and what the owner already ruled. |
| 9 | [`a9612d47-skills-user-calls`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/a9612d47-skills-user-calls.json) | documentation | Reducible | The edit adds `held` to the skill's command list. [`user-call.py`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/user-call.py) on main already prints `held` in its usage. |
| 10 | [`ed54de6c-idea-board-call-forms`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/ed54de6c-idea-board-call-forms.json) | documentation | Dissolvable | The edit changes a link anchor from `#respond-forms` to `#call-forms`. Main's [`docs/forms/README.md`](https://github.com/mehrlander/web-tools/blob/main/docs/forms/README.md) still has "Respond forms"; the rename is the edit of [`a9612d47-docs-forms`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/a9612d47-docs-forms.json). If the owner takes that call, the anchor must follow. If the owner declines it, the anchor must stay. The answer to row 10 follows from the answer to `a9612d47-docs-forms`. |
| 11 | [`ed54de6c-design-sprint-call-forms`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/ed54de6c-design-sprint-call-forms.json) | documentation | Dissolvable | The same anchor edit as row 10, in [`skills/design-sprint/SKILL.md`](https://github.com/mehrlander/web-tools/blob/main/skills/design-sprint/SKILL.md). |
| 12 | [`1d2b60e1-initiative-rows`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/1d2b60e1-initiative-rows.json) | decision | Owner's | The call adds two rows to [`docs/aims-initiatives.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/aims-initiatives.csv), which still has five keys. New categories are reserved for the owner. |
| 13 | [`d7afc756-list-detail-one-code`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/d7afc756-list-detail-one-code.json) | decision | Owner's | [web-tools#1472](https://github.com/mehrlander/web-tools/pull/1472) merged, but [`data/ui-units/codes.csv`](https://github.com/mehrlander/web-tools/blob/main/data/ui-units/codes.csv) on main still has `list-detail` and `linked-swiper` as rows 16 and 17. The merge did not decide the question, and codes are categories. |
| 14 | [`733d0e57-errands-readme-compact`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/733d0e57-errands-readme-compact.json) | documentation | Owner's | [web-tools-private#225](https://github.com/mehrlander/web-tools-private/pull/225) merged, but [`errands/README.md`](https://github.com/mehrlander/web-tools-private/blob/main/errands/README.md) on main is still the long text, and the edits wait on branch [`claude/docs-errands-tickets`](https://github.com/mehrlander/web-tools-private/tree/claude/docs-errands-tickets). The owner asked for this compaction, and documentation wording is reserved. |
| 15 | [`202ab211-writing-sprint-skill`](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/202ab211-writing-sprint-skill.json) | documentation | Owner's | [web-tools#1457](https://github.com/mehrlander/web-tools/pull/1457) merged, but main has no `skills/writing-sprint/`; the [text](https://github.com/mehrlander/web-tools/tree/claude/docs-writing-sprint/skills/writing-sprint) waits on branch [`claude/docs-writing-sprint`](https://github.com/mehrlander/web-tools/tree/claude/docs-writing-sprint). The call is a choice between two drafted texts. |

Counts by row: 4 dissolvable, 7 reducible, 4 the owner's. Counted by item, with row 4 as eleven errands: 4, 17 and 4.

The sample was drawn toward candidates: older items, items whose pull request had merged, and items that name another call. The sample does not estimate the share of the whole queue that dissolves.

## Dissolution patterns

| Pattern | Rows | The check that finds it |
| --- | --- | --- |
| Done, not recorded | 1 | Look for the call's effect in the place it would land: a record that cites the errand, a registry row, a later observation. |
| Overtaken | 2, 3 | Look for a sibling result that declined the same purpose, and for a test or measurement on main that now answers the question. |
| Consequence of another call | 10, 11 | Find an open call whose edit creates the text this call changes, such as a renamed heading behind an anchor. |
| Document follows code | 8, 9 | Compare the edit's new text with the code or recorded owner ruling it describes. If they agree, the edit corrects the document rather than choosing wording. |
| Shipped without the answer | 5, 6 | The call's pull request merged with the session's own choice, the shipped thing is unchanged, and the call is weeks old. The check states "keep it" as the default answer. |
| Recurring duplicate | 4 | Group open items by source and reason. A group with one cause needs one item, or a fix to the filer. |
| Partly answered by later work | 7 | Check each item of a list call against main. |
| An existing means already serves | the token case | For a request to create a credential, a secret, a machine or a tool, search for one already in use by sibling code, and ask whether the new one would protect anything the old one leaves open. |

Rows 12 to 15 match no pattern. In rows 13 to 15 the call's pull request had merged, yet the call was live. Documentation is staged on its own `claude/docs/*` branch, apart from the code. A call-buster must check the call's `file` ref, not the pull request's state.

## What a call-buster needs

**Inputs.** The open calls ([`user-call.py`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/user-call.py) `list`) and open errands (requests on `background` without a result), each call's `file`, `base`, `pr`, `materials` and `depends_on`, and read access to main and the named branches in every repository they cite. The buster also needs the standing rulings: the Working mandate's reserved decisions, the owner's recorded rulings (docstrings and commit messages that cite them, [`docs/house-policies.md`](https://github.com/mehrlander/web-tools/blob/main/docs/house-policies.md)), and the closed calls, whose answers set precedent.

**Checks per pattern.** One check per row of the pattern table above, run in that order, cheapest first. Each check returns a verdict, the evidence as links at commits, the pattern's name, and what happens if the owner never answers. When a check cannot read its evidence, the buster marks the item as not checked and leaves it in the queue.

**What it may close, and what it proposes.**

- The buster closes no item on its own until the owner rules that it may. The first version should only propose: a list, in one user call, of the items it would close, each with its evidence. The call offers one Take for the batch: Take is the user-call page's button that accepts the session's recommendation.
- Once the owner has taken three such batches, two patterns are safe candidates for closing outright, with the evidence in the closing note: "done, not recorded" and "consequence of another call" folded into its parent. In both kinds the evidence fixes the answer.
- "Document follows code" and "shipped without the answer" touch reserved ground, documentation wording and design picks. They stay proposals: the buster states the default ("keep what shipped", "take the edit") and the owner answers once for the batch. Silence does not close them.
- The buster does not close a call in a reserved category (facets, meaning the dimensions a registry, list or page sorts its items by; quality criteria; documentation wording; merging or closing a PR).

**How it is invoked.**

- **Before filing.** [`user-call.py`](https://github.com/mehrlander/web-tools/blob/main/skills/user-calls/user-call.py) `add` and the errand filers ([`agent_errand.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/agent_errand.py), [`capture_news.py`](https://github.com/mehrlander/web-tools-private/blob/main/captures/tools/capture_news.py)) run the checks on the new item. A dissolvable item is not filed, and the session gets the evidence. A recurring duplicate is merged into the open item. Filing time is the cheapest point for a check, and a sibling-workflow check there would have stopped the token errand.
- **As a sweep.** The Testing standing session, or a scheduled task, runs the checks over the whole open queue, for example daily, and files the one batch call above.
- **On demand.** The owner, or a session about to hand over a call, summons the agent on one call.

## Settled by the survey

**The news filer.** [`capture_news.py`](https://github.com/mehrlander/web-tools-private/blob/main/captures/tools/capture_news.py) should skip filing while an open news-capture errand names the same source and reason, as well as the same URL. Each run looks back seven days (`DEFAULT_DAYS = 7`). A URL skipped while that errand is open therefore comes up again on the first run after the errand closes. The change needs no owner decision.

**Order of work.**

1. The source-and-reason check in `capture_news.py`. The change is small, and it would have stopped ten of the eleven errands in row 4.
2. The sweep, proposing only. A proposal closes nothing, and the owner already reviews calls in batches.
3. The check inside `user-call.py add`, after the owner answers the question below.

## Open question for the owner

**May the buster close "done, not recorded" items, and consequent calls folded into their parent, without asking?** Rows 1, 10 and 11 show both kinds settled by evidence alone. Recommendation: yes, after the owner has taken three batches of such proposals, with the evidence in each closing note.

## Positions
- The [Testing standing session](https://claude.ai/code/session_01Ug8CX8pNWnUqVDjwo1PrRi): asked a worker for this survey on the owner's request.

## Decisions
- Owner, 2026-11-30: declined the errand `registry-write-token-2026-11-30` in favor of the fallback in [web-tools#1588](https://github.com/mehrlander/web-tools/pull/1588).

## Progress log
- 2026-11-30: Opened by a worker of the Testing standing session, with the survey above. Next: the owner answers the open question, then the skill and the agent are drafted.
