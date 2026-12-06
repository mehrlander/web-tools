---
name: peeves
description: "The owner's pet peeves: a numbered list (peeves.csv beside this file) of things the owner has corrected an assistant for, again and again, across hundreds of sessions, in writing, chat replies, pages, code, process, git and naming. Read it before handing over prose, a page, a script or a PR body, and when the owner sounds exasperated, says 'again', or asks whether something will annoy them. The peeves-critic agent preloads it and reviews work against it."
---

# Pet peeves

Each peeve names a behavior the owner has corrected an assistant for repeatedly, stated so a reviewer can check work against it.

## Resources

- **The list:** [`lists/peeves.json`](../../lists/peeves.json), one item per peeve. Sessions propose changes to it. The owner makes them.
- **The CSV:** [`peeves.csv`](peeves.csv), written from the list by [`peeves-csv.mjs`](../../node/build/peeves-csv.mjs). The critic agents read it.
- **The view:** the Map view's [Peeves tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=peeves). Adding `&peeve=P05` to its address opens one entry.
- **The evidence:** web-tools-private [`sessions/peeves/evidence.csv`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/peeves/evidence.csv), the owner's quotes behind each row, kept out of this skill because it travels publicly.
- **The reviewers:** the [peeves-critic](../agents/peeves-critic.md) agent checks work against the list, and [owner-proxy](../agents/owner-proxy.md) uses it to predict the owner's view.

## Columns

The CSV's columns that need a gloss:

| Column | Holds |
| --- | --- |
| `owner` | the document where the rule is already written down, when one exists |
| `detector` | what catches a trip: `reader` (judgment, the peeves-critic's job), `lint` (a script), `hook` (refused or flagged at edit or commit time), `measure` (web-tools' page-measures) |
| `sessions` | roughly how many recorded sessions show the owner correcting it, from the 2026-08 to 2026-10 records |
| `status` | active or guidance; the Map shows active entries in one list |
| `merged_into` | the retained peeve ID when this row supplies examples, references and evidence to a consolidation |

Original IDs remain stable. Merged rows keep their historical wording; review the retained entry and its contributing examples together. Guidance rows hold contextual working requirements. The Map's session bar uses the largest source estimate for a consolidation, since the source estimates can overlap.

## Using it

- **Before handing work over**, find rows for the work's area and follow each `merged_into` to its retained entry. The retained statement defines the peeve's scope; check contributing `look_for` examples within that scope. Apply guidance rows in their stated context. Cite the retained ID for a consolidation. Fix what trips; do not report a clean pass row by row.
- **When the owner corrects something** that a row already names, the row failed to fire: say which id. When the correction is new and recurs, propose a row with the quote rather than adding one silently.
- **Where `owner` names a document**, that document's wording wins. A peeve row is the reminder, not the rule.
