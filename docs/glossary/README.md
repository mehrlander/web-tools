# Glossary

The glossary lists the terms of art used in the prose of the owner's repositories (the estate), and the plain English words one of those terms could be confused with. A writer checks it to learn whether a reader will take a word in its plain sense. One glossary, kept here, covers every repository; each sense names its area in a `domain` column. The [Alignment](../../programs/alignment/README.md) program owns it, and the Map view's [Glossary tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=glossary) shows it.

## Files

| File | Holds | Written by |
| --- | --- | --- |
| [`terms.csv`](terms.csv) | one row per term | hand |
| [`senses.csv`](senses.csv) | one row per sense of a term | hand |
| [`stats.csv`](stats.csv) | one row per term, counted from Markdown | [`glossary-stats.py`](../../python/glossary-stats.py), run by the [commit hook](../../.githooks/pre-commit) |

Each column's meaning is in [`properties.csv`](../properties.csv), and the values of `general` and `status` are in [`vocabularies.csv`](../vocabularies.csv). An estate sense's `gloss` is one phrase drawn from the document in its `home` column. When the two differ, the document governs and the row is corrected.

## The entry bar

Add a term when at least one of these holds:

1. **Special sense.** The repositories use the term in a sense a reader could not get from ordinary English, such as "closing state" or "pre-build".
2. **Plain word with a second sense.** A plain word such as "list" or "form" also has an estate sense. A reader could take one sense for the other. Give the plain sense a row with domain `general`.
3. **Retirement.** A sense was renamed or retired. Keep it as a row with `status` `retired`, naming its successor in `replaced_by`.
4. **Use before introduction.** A document uses the term without first saying what it means.

Leave out code identifiers that never appear in prose, named entities such as laws and agencies, terms whose meaning an outside authority sets, and a coinage that appears in one dated record only. When the repositories narrow an outside term, a sense row records the narrowing. The document in its `home` column cites the outside definition.

## Importance

`stats.csv` scores each term by its use in the web-tools Markdown files, by the formula in the `importance` row of [`properties.csv`](../properties.csv). The score is provisional. It ranks a common plain word such as "form" far above a coinage such as "closing state". Do not use it to decide whether a term meets the entry bar.

## Adding terms

Run [`glossary-stats.py`](../../python/glossary-stats.py) with `--candidates 40` to list candidate terms. A candidate is a phrase of one to three words. Two or more files put it in bold where a definition places a term: in "A **term** is", a table row's first cell, or a bullet's label. No existing term matches it. `--also <checkout>` adds another repository's checkout to the scan. Add the candidates that meet the entry bar. The scan finds only defined phrases. It cannot find the terms that the entry bar's second and fourth conditions describe.
