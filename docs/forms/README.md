---
class: readme
---

# Forms

A **form** is the standard layout for one type of content, so that a reader recognizes it before reading. A **display form** shows a fixed set of fields for reading (such as [branch](../../pages/branch.html)); a **call form** opens one request a session or run filed and writes the reader's answer back (a page can hold both, as [session](../../pages/session.html) does). Rows of [coded.csv](../../data/ui-units/coded.csv) with an `answer` code mark pages holding call forms. Before building a page, reuse a form that serves its job, or propose one when none fits.

## Jobs

Every page and view is tagged with the jobs it does for the reader. A page
that does two jobs carries both tags, and neither is primary.

| Job | The reader | Forms |
| --- | --- | --- |
| respond | judges a request that a session or a run made | a call form per answer, below |
| follow | keeps track of a branch, a session or a queue as it changes | the [branch](../../pages/branch.html); the [session](../../pages/session.html); an inbox |
| read | takes in a document or a result | none named yet |
| explore | finds their way through a repo, a dataset or a collection | none named yet |
| make | works on something they bring or own | none named yet |

An **inbox** lists the requests waiting on the reader (both respond and follow): the [Calls](https://mehrlander.github.io/web-tools/app/?view=calls) and [Tending](https://mehrlander.github.io/web-tools/app/?view=tending) views.

The test for each tag is its row in
[data/ui-units/codes.csv](../../data/ui-units/codes.csv), and each page's tags
are in [coded.csv](../../data/ui-units/coded.csv). The Map view's Pages tab groups
the pages by any one tag, listing a page under each of its tags. Read, explore
and make have pages but no named form yet; the Pages tab puts each job's pages
side by side, which is where one gets chosen.

## Call forms

Each request follows a contract: an [envelope](../envelopes/README.md), the [user call](../../skills/user-calls/SKILL.md) (`user-call/1`), or an [errand](../manifest.md#errands-errandsrequests--errandsresults).

| Answer | The reader | Form | The answer lands in |
| --- | --- | --- | --- |
| approval | authorizes one proposal or returns it | the [Approve page](../../pages/approve.html) (`approval/1`); a user call that recommends an answer | a verdict file beside the request; the call's `answers.jsonl` |
| choice | picks one or more of several alternatives | for found images, the [image board](../../pages/image-board.html), and for a design sprint's concepts, the [idea board](../../pages/idea-board.html), each opened on a pick call (a user call of kind `pick`) | the call's `answers.jsonl` |
| change | keeps or discards each proposed edit | the Docs view's [Held tab](https://mehrlander.github.io/web-tools/app/?view=docs&held=all), for a held [document release](../envelopes/doc-release.md) | the release's [`decisions.jsonl`](../envelopes/doc-release.md#decisions); the target file |
| label | gives each item one label from a fixed set | the audit render (`audit/1`) | the standoff file, saved back to its path |
| inspection | notes each output a model or a script made from its input and gives each a verdict where the payload declares verdicts | the [Inspection page](../../pages/inspection.html) (`inspection/1`) | the payload's answers file |
| reaction | votes or comments, closing nothing | Text Lab; the Tending view | home's `reviews.jsonl`; the notes store |
| observation | runs each step and says what happened, with a screenshot where one helps | the [Shortcut errand page](../../pages/shortcut-errand.html), opened from the errand's card on the app's Stage for a [`step-form`](../run-methods.csv) errand | the [errand's result](../manifest.md#errands-errandsrequests--errandsresults), with its screenshots beside it |

The **lineup** and the [Review page](../../pages/review.html) collect a decision without writing an answer, so both count as **display forms** (decisions reach the session only through chat). A lineup renders one working version of a page per option under a tab strip; [`docs/prototypes/lists-options.html`](../prototypes/lists-options.html) shows how one is built.

A diff is a way of drawing a change, not a kind of form: a diff of a proposed
edit belongs to a change form, and a diff of two pasted texts is a make tool.
