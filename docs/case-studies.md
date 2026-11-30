# Case studies

A case study is a short account of one finished episode in the owner's own work, kept so that a document, skill or agent can state the lesson in one line and link the evidence instead of recounting it. It is filed as [research](CONSTELLATION.md#projects-and-research), the third kind beside the [probe](probes.md), which asks an open question, and the exploration, which gathers outside material.

## When to file one

File a case study in the same commit, or the same pull request, as the first document, skill or agent that links it. Do not file one that nothing links to. A friction that is still recurring belongs in the Snag list (`lists/snag.json` in web-tools-private); a case study may cite a snag once the episode has ended.

## The account

One file, `YYYY-MM-DD-slug.md`, dated by the day the episode ended, in web-tools-private's `research/case-studies/` unless a project keeps its own. It fits on one screen:

- the title, and under it the lesson in bold: one sentence a later session can act on;
- **Situation**: what was asked or attempted, by whom and when, and what it cost while it stood, measured where a record allows;
- **Turn**: the check or fact that ended the episode.

Correct an error in place. A later episode is a new case study, not an addition to the old one.

## Declaration

Declare each case study under `research` in the repository's [`.web-tools.json`](manifest.md#research-declarations), with `"kind": "case-study"` and `"status": "record"`. The Map's Probes tab lists case studies with the probes.
