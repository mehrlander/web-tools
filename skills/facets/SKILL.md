---
name: facets
description: "How to organize an unruly set. Use when asked whether a set has regular dimensions, properties, facets or categories, when designing a taxonomy, codebook or classification scheme, when sorting or comparing a set's members, or when category words overlap."
---

# Facets

An unruly set can be organized by finding the simple questions that each member can clearly answer about itself and the answers are sometimes but not always the same.

## Key insights

- Three levels of work, each a separate decision:
  1. Find the facets: the questions.
  2. Set each facet's values: the possible answers.
  3. Assign values: answer each question for each member.

  No one term names each level across fields. Cataloguing calls the designer of a scheme a classificationist and the person applying it a classifier. Qualitative research calls level 3 coding and a value list a codebook.
- One question per facet. A facet whose values answer two questions is two facets.
- A facet's values are mutually exclusive and exhaustive, with room for a new value that redefines none of the others. The size and contents of a residual "other" are evidence of where the scheme fails.
- State a category's principle before naming it.

## Process

```mermaid
flowchart TD
  S[Sample of members] --> F["Find facets<br/>Ranganathan"]
  F --> V["Set each facet's values<br/>Searle, Saldaña, Braun and Clarke"]
  V --> A[Assign values to members]
  A --> T{"Audit<br/>Bowker and Star, Ranganathan, Searle"}
  T -- "a member fits two values or none" --> V
  T -- "a facet answers two questions" --> F
  T -- "fits hold" --> R[Scheme, with residuals and origins recorded]
```

1. **Sample:** the members to work from, enough to show variation.
2. **Facet list:** each facet as a question, with the single principle it divides by.
3. **Value lists:** for each facet, its values, each with a definition and one example member.
4. **Assignment table:** members by facets, a value in each cell, more than one where a member does more than one thing.
5. **Misfit list:** members fitting two values or none, each with the change it forced to step 2 or 3.

## Lenses

Each sheet in [`references/`](references/) describes one authority's approach as a persona: key works, ideas, quotes, a method and blind spots. The diagram names the steps each sheet serves; read a sheet before working its step. To compare lenses, give each sheet to a separate agent with the same sample and compare the schemes they return.

| Sheet | Approach |
| --- | --- |
| [`ranganathan.md`](references/ranganathan.md) | facet analysis: split each member into component ideas, one facet per idea |
| [`searle.md`](references/searle.md) | classes derived from named dimensions of difference |
| [`saldana.md`](references/saldana.md) | coding in cycles: provisional codes, then categories |
| [`braun-clarke.md`](references/braun-clarke.md) | themes as shared meaning, tested against shared subject |
| [`bowker-star.md`](references/bowker-star.md) | classification as infrastructure: what a scheme hides, distorts or cannot hold |

## Extending

- Further lenses as sheets of the same shape, such as conversation analysis for material whose members depend on sequence.
- A record of persona runs on a sample, with the schemes each lens returned.
