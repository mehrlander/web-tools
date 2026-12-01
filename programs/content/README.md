# Content

Content governs how the owner's writing and pages read, the forms pages follow, the links that show them, and what the Web Tools app's views show and how they lay it out. The files the content program governs are declared under `programs` in [`.web-tools.json`](../../.web-tools.json) and listed in the Map view's [Programs tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=programs); a program is defined in [CONSTELLATION.md](../../docs/CONSTELLATION.md#projects-and-research).

## Areas

| Area | Covers |
| --- | --- |
| Writing | the prose rules in [`QUALIFIED-WRITING.md`](../../docs/QUALIFIED-WRITING.md) and the approval of documentation wording under [doc-craft](../../skills/doc-craft/SKILL.md) |
| Documents | each document's words and edits over time, in [`data/doc-growth/`](../../data/doc-growth/). The document audit's [process model](https://github.com/mehrlander/home/blob/main/projects/text/doc-audit/process/index.html), in home, sets the steps that check a document's wording |
| Pages | how a page looks, in the [html-style](../../skills/html-style/SKILL.md) skill, and what a page is built from. The UI codebook in [`data/ui-units/`](../../data/ui-units/codebook.md) names each page's parts and the layout its main region takes. The browser modules in [`lib/kits/`](../../lib/kits/) are indexed in [`kits.csv`](../../docs/kits.csv). Observations about page design that are not yet rules collect in the Lists view's [UI insights](https://mehrlander.github.io/web-tools/app/?view=lists&tab=ui-insights) list |
| Showing | the link that opens a page or file for its reader: each way of showing, in [`showing.md`](../../docs/showing.md) and [`showing-mechanisms.csv`](../../docs/showing-mechanisms.csv), and [`showing.py`](../../python/showing.py), which picks the link for a branch's changes |
| Forms | the forms defined in [`docs/forms/`](../../docs/forms/README.md) and the envelope formats defined in [`docs/envelopes/`](../../docs/envelopes/README.md) |
| App views | what each view of the [Web Tools app](../../docs/APP.md) shows and how it lays that out: the shell in [`app/index.html`](../../app/index.html), the estate views in [`estate.js`](../../lib/alpineComponents/estate.js), and the list of views in [`app-routes.csv`](../../docs/app-routes.csv) |

## Processes

A process is a recurring question or duty the program answers for; [`manager.md`](manager.md) says how the manager answers each one.

| Process | Starts when |
| --- | --- |
| Rule placement | a session is about to add a rule, convention or UI pattern to a living document and asks where that statement or unit already lives |
| Pending sign-off | a session or the owner asks which documentation wording waits on the owner's approval |

## Measures

| Area | Measure | Working means |
| --- | --- | --- |
| Showing | web-tools-private [`state/render-links.json`](https://github.com/mehrlander/web-tools-private/blob/background/state/render-links.json) on the `background` branch: each day's turns that changed a page, sorted by what a reply after the edit gave | every turn that changed a page hands over a render link to it, or says why none reaches and sends a screenshot |

## Reviewers

A proposed change to a governed file goes to [owner-proxy](../../skills/agents/owner-proxy.md) and [peeves-critic](../../skills/agents/peeves-critic.md) before the owner sees it; a change to a page also goes to [house-style-critic](../../skills/agents/house-style-critic.md).

## Not this program's

- What a reply must hand over: the [Sessions](../sessions/README.md) program. Which link reaches a change is this program's Showing area.
- A page about session activity, such as the [session page](../../pages/session.html), the [branch page](../../pages/branch.html) and the [Calls view](https://mehrlander.github.io/web-tools/app/?view=calls): the Sessions program. The form such a page follows is this program's Forms area.
- How the app routes an address, loads its library and builds `dist/`, described in [`APP.md`](../../docs/APP.md), [`loader.md`](../../docs/loader.md) and the [pre-build](../../node/README.md#the-pre-build): no program. A change to a governed file that touches only these mechanics needs no Content review.
- Which documents exist and what each is for, kept in [`docs.csv`](../../docs/docs.csv), and the prose two files repeat, kept in [`themes.csv`](../../docs/themes.csv): the [Alignment](../alignment/README.md) program.
