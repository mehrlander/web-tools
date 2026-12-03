# When one phrase names topics in two sessions, for question 3

Read 2026-12-03 from web-tools-private `background` at `73e852f1`: the rollup `state/session-topics.json` and the 1,200 companions it lists. Counts re-derive with [`topics_q24.py`](topics_q24.py). The unit is a topic as [qualification.md](qualification.md) defines it, one distinct pair of session and name: 3,488 topics.

## What a topic carries that could link it to another

Three keys, each taken mechanically from the companion:

- **Pull requests:** the union of the stretch field `prs` (format 7 only) and the `prs` fact of every turn the topic spans (all formats), as `repo#n`. 1,470 topics carry at least one; 1,964 distinct pull requests appear.
- **Files:** the `edited` fact of every turn the topic spans, as `repo/path`. 1,073 topics carry at least one.
- **Branches:** the `pushed` fact of every turn the topic spans, as `repo branch`. 877 topics carry at least one; 978 distinct branches appear, 31 of them in two or more sessions.

A turn's facts belong to the whole turn, so a topic sharing a turn with another inherits the same keys. No topic in the data mixes kinds across its stretches.

## Recurring names

Four normalizations, each stated exactly:

- **exact:** the name as written.
- **casefold:** Python `str.casefold()`, trimmed.
- **n1:** lowercased, every run of characters other than a to z and 0 to 9 replaced by one space. "Web-tools-private session logging setup" and "Web tools private session logging setup" meet here.
- **n2:** n1, then the words a, an, the, and, or, of, for, in, on, to, with, vs, via, by, from, into, at, as and its dropped, a final `ies`, `es` or `s` stripped from words over four letters (not `ss`), and the remaining words taken as a sorted set. "Submittal view open loops" and "Open loops in submittal view" meet here.

| Normalization | Names on topics in 2+ sessions | Topics in those names | Cross-session topic pairs | Pairs where both topics carry any key | Pairs sharing a PR | sharing a file | sharing a branch |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| exact | 20 | 51 | 51 | 4 | 1 | 0 | 0 |
| casefold | 20 | 52 | 57 | 4 | 1 | 0 | 0 |
| n1 | 20 | 54 | 68 | 4 | 1 | 0 | 0 |
| n2 | 24 | 70 | 145 | 6 | 1 | 0 | 0 |

Of 3,488 topics, 3,457 distinct exact names exist; recurrence across sessions is rare under every normalization. The one name pair with shared evidence is the same under all four.

**A correction of scale to [codebook.md](codebook.md).** It reports 512 names occurring on two or more topics, the most repeated being "Monthly budget data pipeline", 9 times. That count is over agenda stretches. All 9 stretches of "Monthly budget data pipeline" are in one session, `0ba49ee7`, and the 512 are mostly one topic returning within its own session. Across sessions, the figure is the 20 above.

### Shared evidence (1 pair under every normalization)

- "Harness program plan": session [`39b6c9ca`](https://mehrlander.github.io/web-tools/pages/session.html#id=39b6c9ca) (2026-11-26) and [`15ca9911`](https://mehrlander.github.io/web-tools/pages/session.html#id=15ca9911) (2026-11-28) both touch web-tools#1535. No file or branch is shared.

### Wording only, with keys on both sides (3 pairs under n1, 5 under n2)

In 2 of the 3 n1 pairs the only key on one side is a pushed branch. The one pair with a PR or file on both sides:

- "Budget DRS tracker cleanup": [`bf534e5a`](https://mehrlander.github.io/web-tools/pages/session.html#id=bf534e5a) (2026-08-06) edited five files and touched no PR; [`63870c66`](https://mehrlander.github.io/web-tools/pages/session.html#id=63870c66) (2026-09-04) touched home#578 and edited none. Nothing is shared.

### Wording only, a key missing on at least one side (64 pairs under n1)

The largest group is one thread repeated across many sessions under shifting names. On 2026-11-08 and 2026-11-09, 57 sessions each carry one topic about setting up session logging; 54 of those sessions have two turns, the first a fan-out reading task and the second the logging setup. The 57 topics use 35 exact names, 32 under n1 and 24 under n2, and none carries a PR, file or branch. Examples:

- "Web-tools-private session logging setup" (`1bd245b2`, `1d069509`, `94787cea`, `04ef592f`, and others)
- "Session logging via web-tools-private" (`94873c80`, `0103caaa`, `9456b829`, `c63f1ea2`)
- "Session logging registration" (`185632b1`, `2306a193`)
- "Portable session logging attachment" and "Session logging portable attachment", which meet only under n2

Inference, not checked against the records: these look like worker sessions fanned out from one parent, each asked to attach session logging, so the 57 topics are one setup step repeated, not one thread continued.

Other examples, n1: "Test selection savings measurement" (2 sessions), "Toss render preview links" (2), "Conversation claims practice ladder" (2), "Capabilities claims on inquiry ladder" (2). Variant wordings that n2 adds: "Session detail caption link" with "Session detail links in captions"; "Surfacing and testing program status" with "Surfacing status and testing program"; "Open loops in submittal view" with "Submittal view open loops".

## Shared evidence without shared wording

Read the other way, from the keys to the names:

- 63 of the 1,964 pull requests appear on topics in two or more sessions. They make 76 cross-session topic pairs, and 1 of the 76 has the same name under n1 (the "Harness program plan" pair).
- Examples of pairs that share a PR under different names: "Unlanded work across repositories" (`1fe05867`) with "Shortcuts status and ideas fan-out" (`caacee4e`); "Stalled web-tools PRs landed" (`1c252020`) with "Heading sizes and tags in diff viewer" (`c145e062`); "Branch activity improvements" (`698af169`) with "Delegated Claude errands session" (`b805c26a`). Several look like one session landing or reviewing another's pull request (inference from the names).

A baseline for comparison: 20,000 random pairs of topics from different sessions in the same area, with different n1 names, drawn with seed 20261203. 7,276 have keys on both sides; 389 share something: 380 a file, 9 a PR, 0 a branch. So within one area, about 5% of pairs with keys on both sides share one, nearly all through a file. The files edited in the most sessions are web-tools `lib/alpineComponents/estate.js` (45 sessions), home `projects/budget-drs/app/view/app.html` (35), web-tools `lib/alpineComponents/map.js` (34) and home `tools/verify-artifacts.sh` (31), so a shared file often means a shared busy file rather than a shared thread.

## What a link could rest on

- **Wording:** 20 names recur across sessions (24 under n2), and the largest cluster is a repeated setup step, not a continued thread. Wording alone yields few links, and the one large group it finds would need the owner's ruling on whether a repeated step counts as one thread.
- **Shared pull request:** 76 cross-session pairs, all but one under different names. This is the only key that links topics in numbers, and a PR is a narrow unit (one change), so it joins work that one session handed to another.
- **Shared file:** frequent but diffuse: 380 of 20,000 random same-area pairs share a file, led by a handful of files edited in 30 to 45 sessions. A file link would need a rule that discounts busy files, which is a choice for the owner.
- **Shared branch:** 0 pairs in every count above. 31 branches are pushed in two or more sessions, but none joins two topics with a shared name, and none joins a random same-area pair in the baseline.
