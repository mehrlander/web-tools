# Naming study: a page that draws a naming study

The sample the naming-study page draws when no study is addressed. It names the page itself, and it lays out candidates by the field each comes from, leaving the choice open.

## The concept

A page in web-tools that takes one naming study, the [naming skill](https://github.com/mehrlander/web-tools/blob/claude/docs/skills.naming/skills/naming/SKILL.md)'s Markdown output, and draws its candidates, collisions and contrasts so the reader can weigh them at a glance. The name will appear as the page's file name, its title and its row in the Map view's Pages tab.

The name has to keep three distinctions:
- **Drawing, not doing.** The page shows a study that a session already wrote; it does not run the sweep or the checks.
- **One study at a time.** It opens one document, not a collection of studies.
- **About names.** What it draws are candidate words, which sets it apart from the idea board, whose items are page concepts.

## Candidates

The two counts are Markdown, CSV and JSON files on main that use the word as a whole word, in any sense: web-tools, then web-tools-private. The glossary holds none of these words except **form**.

### Printing and the type foundry

| Candidate | Meaning in its field | Notes |
| --- | --- | --- |
| specimen, specimen sheet | A foundry's printed sheet showing a typeface set large, so a buyer can judge it before ordering. | 7 / 156. Exact for showing words to be judged by their look. Most private uses are biology and test samples. |
| proof | A trial print pulled to check a setting before the run. | 26 / 1228. Crowded: "proof" in the sense of evidence dominates. |
| plate | A full-page illustration printed separately from the text. | 5 / 206. Vivid, but suggests one image rather than a set. |
| type sample | A short setting that shows a face in use. | 0 / 0. Plain and unused, and long. |

### Cartography

| Candidate | Meaning in its field | Notes |
| --- | --- | --- |
| atlas | A bound set of maps of one territory. | 26 / 1157. `pages/repo-atlas.html` already holds the word, a standing collision. |
| gazetteer | An index of place names with where each lies and what it is. | 0 / 83. Exact for a list of names each placed and glossed. Needs a gloss itself. |
| legend | The key that says what each mark on a map means. | 11 / 962. Names a part of a page, not a page. |
| constellation | A named figure of stars seen as one group. | 38 / 1306. CONSTELLATION.md uses it for the estate's repositories, a live sense. |

### Theatre and casting

| Candidate | Meaning in its field | Notes |
| --- | --- | --- |
| audition | A trial where each candidate performs for the people choosing. | 0 / 4. Implies the candidates perform and are judged, which fits names under weighing. |
| callback | A second audition for the candidates kept from the first. | 9 / 729. Collides with the programming sense of a function passed to be called later. |
| casting sheet | The list of parts and the actors being considered for each. | 0 / 1. Close in structure: parts are fields, actors are candidates. |
| lineup | Candidates placed side by side for a choice. | 6 / 314. `docs/forms/README.md` names the lineup form, a live sense in web-tools. |

### Lexicography

| Candidate | Meaning in its field | Notes |
| --- | --- | --- |
| thesaurus | A book of words grouped by meaning. | 0 / 25. Grouping by meaning rather than by source field; close but not the same. |
| lexicon | The vocabulary of a language or a domain. | 2 / 204. Names the words, not a page that weighs them. |
| word list | A plain list of words. | 1 / 82. Plain, and says nothing about weighing. |

### Natural history

| Candidate | Meaning in its field | Notes |
| --- | --- | --- |
| herbarium | A collection of pressed plants, each mounted and labelled with where it was found. | 0 / 1. Vivid: each candidate pressed with its provenance. Arch. |
| field guide | A book for telling similar species apart in the field. | 2 / 75. Exact for telling similar things apart, though it suggests a reference work rather than one study. |

### Ruled out by a standing collision

- **board**: the idea board and the image board.
- **form**: `docs/forms/`, the standard presentations.
- **view**: the app's views.
- **sheet**: the roles sheet, and spreadsheets.
- **key**: keyboard keys and object keys, about 150 files in web-tools alone.

## Contrasts

- **Shown versus placed.** Specimen, proof and type sample set each word alone, to be judged by its look. Gazetteer, atlas and constellation place the words in relation to one another, which is what fields and contrasts do.
- **Judged versus looked up.** Audition, callback and casting sheet imply that a choice is being made among the candidates. Field guide, thesaurus and gazetteer are reference works a reader consults. A naming study leaves the choice open, which leans to the reference side.
- **Unused versus crowded.** Type sample, audition, herbarium and gazetteer are nearly unused here and need no qualifier. Proof, legend and constellation already carry live senses, so every sentence about the page would need one.
