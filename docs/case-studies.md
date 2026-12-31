---
class: specification
---

# Case studies

A case study is a short account of one finished episode in the owner's own work. A document, skill or agent states the episode's lesson in one line and links the case study for the evidence. A case study is filed as [research](CONSTELLATION.md#projects-and-research), beside the [probe](probes.md).

## When to file one

File a case study no later than the first document, skill or agent that links it. Link it only once it is on its repository's main branch. A friction that is still recurring belongs in the [Snag list](https://github.com/mehrlander/web-tools-private/blob/main/lists/snag.json) instead; a case study may cite a snag by its `id` once the episode has ended.

## The account

One file, `YYYY-MM-DD-slug.md`, dated by the day the episode ended, in web-tools-private's [`research/case-studies/`](https://github.com/mehrlander/web-tools-private/tree/main/research/case-studies) unless a project keeps its own. It fits on one screen:

- the title, and under it the lesson in bold: one sentence a later session can act on;
- **Situation**: what was asked or attempted, and what it cost until it ended, measured where a record allows;
- **Turn**: the check or fact that ended the episode.

A case study is a record. Correct it with a note. File a later episode as a new case study.

## Declaration

Declare each case study under `research` in the repository's [`.web-tools.json`](manifest.md#research-declarations), with `"kind": "case-study"` and `"status": "record"`. The Map's [Probes tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=research) lists case studies with the probes.
