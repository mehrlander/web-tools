---
name: call-buster
description: "Reduce a set of open user calls and errands to the questions only the owner can answer: close what evidence already settles, reduce what is left, and restate each remaining question so a reader new to the work can answer it. Use when the owner asks to bust, reduce or boil down calls, before a session hands the owner a batch of calls, and on a sweep of the open queue or of open inquiry questions."
---

# call-buster

## Premise

A [user call](../user-calls/SKILL.md) is a question filed for the owner; an errand is a request one agent leaves for another, in web-tools-private's `errands/`. Either can wait weeks for an answer that already exists in a record, a merged change or another call. This skill finds that evidence for each call. The owner then answers fewer questions, each smaller. The skill also reads the open `## Questions` of [inquiry records](../inquiries/SKILL.md). For a question that evidence does not settle yet, name the step or the evidence that would produce the answer, by the act-or-ask tests of the [Working mandate](https://github.com/mehrlander/web-tools/blob/main/docs/WORKING-MANDATE.md#act-or-ask). Name who takes that step.

## Scope and authority

- **Input.** A set of open calls, errands and inquiry questions: one session's ([`user-call.py`](../user-calls/user-call.py) `list <session>`), a named list, or the whole queue. Also read the other open calls: Consequence of another call, Twin wording and A question inside a document under review each compare two calls.
- **Output.** A proposal for each call. Close, merge or refile a call only after the owner accepts the proposal, or after the owner rules that a given check may close calls unasked.
- **Reserved.** Leave to the owner, whatever the evidence: new categories and dimensions of classification, names and terms, quality verdicts, documentation wording, and merging or closing a pull request. A reserved question may still be reduced.

## Process

1. **Gather.** For each call, read its JSON and its answers (`user-call.py answers <id>`). Then read what its `file`, `base`, `pr`, `depends_on` and `materials` fields name, as the [user-call contract](../../docs/envelopes/user-call.md) defines them. For each errand, read its request and look for its report and for commits that cite it.
2. **Check.** Run the checks in the table below, cheapest first. Record each finding as the pattern's name, the evidence as links pinned to a commit, and the effect on the call. Where a source could not be read, mark the call `not checked`.
3. **Rule.** Give each call one verdict:
   - **Close**: the evidence answers the call.
   - **Reduce**: the owner still answers part of the call, but a smaller part: fewer edits, a stated default, or a merge with another call.
   - **Owner's**: no check makes the call smaller.
4. **Restate.** Write each question left as a card, as [The card](#the-card) describes.
5. **Hand over.** Give the owner the cards and each call's proposal together, in one message or one user call. One accept then covers the batch.

## Checks

| Pattern | The check | Effect |
| --- | --- | --- |
| Done, not recorded | Look for the call's effect where it would land: a record citing it, a registry row, a later observation. | Close the call |
| Overtaken | Look for a later test, measurement or a declined call or pull request that answers or retires the question. | Close the call |
| Partly answered | Read the answers file and check each item or edit against main. | Reduce to the items left |
| Consequence of another call | Find an open call whose answer fixes this one, such as a renamed heading behind an anchor. | Merge into that call |
| Twin wording | Find the same passage proposed in a parallel document under another call. Where the two differ only by accident, align them. One answer then settles both. | Merge into that call |
| Moved, not rewritten | For an edit that moves approved text, compare it sentence by sentence with its source. | Reduce to the sentences that changed |
| Follows code or a ruling | Compare the edit's new text with the code it describes. For a ruling, compare it with the owner's words where a commit, record or answer quotes them. | Reduce: recommend "take the edit" |
| Shipped without the answer | The call's pull request merged with the session's own choice. The shipped page or feature has not changed since. | Reduce: recommend "keep what shipped" |
| A question inside a document under review | The answer would change a document that another open call shows whole, and no other work waits on it. | Merge into that call |
| Waits on an unasked judgment | The call's own `why` names a judgment the owner has not been asked for. | Merge the judgment into the call |
| Recurring duplicate | Group open items by the session or tool that filed them and by their `why`. | Merge into one item, or fix the session or tool that files them |
| Existing resource serves | For a request for a credential, machine or tool, look for one that another script or repository already uses. | Close the call |
| A guard has a route | For a request to approve a commit past a guard, read what the guard checks and look for a route that meets its purpose. | Close the call |

When a call matches no check, report that. When a run finds a new pattern, add a row for it.

## The card

The owner answers a card wherever it reaches them, without opening anything else. Put on the card the material to judge: the sentence, the edit, the sample. Name each file by what it is, with a link. Define each term coined in the owner's repositories where it first appears. Do not make the card's meaning depend on a call id or a commit hash.

- **The question**, answerable with a word or a pick. Two questions at most, each with its own recommendation.
- **What it is**: the file, page or choice under decision, in one or two sentences.
- **The material**: the text, edit or sample to judge, quoted or listed.
- **Settled already**: what the checks closed. Where counts are given, the parts sum to the whole.
- **Recommended**: the answer and its reason in one clause. A recommended change is concrete enough to answer yes or no.
- **If unanswered**: what stays as it is, and what waits.
