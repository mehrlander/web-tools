---
id: observable-summary-bcozwv
title: Define the observable summary, a fact-focused account of session work with inline links
status: open
lead: session_01Ug8CX8EkCAFrqStmn38YoP
program: content
origin: session_01Ug8CX8xBZW2Tc9WYVN3zPH
initiative: documentation-standards
opened: 2026-12-01
---
# Define the observable summary, a fact-focused account of session work with inline links

Goal: a skill that defines the **observable summary**, a format for reporting session work to an unfamiliar reader: fact-focused, modeled on the owner's exemplars of clear writing, with a compact link placed inline each time the prose names a page, file, pull request or other thing the reader can open.

The owner raised it in the [Discovery standing session](https://claude.ai/code/session_01Ug8CX8xBZW2Tc9WYVN3zPH) on 2026-12-01, as Discovery relayed it at 18:41Z. The owner compared the format to a legal opinion, which cites its sources as the argument proceeds, but with links. The owner framed it as an inquiry toward a skill, and connected it to earlier thinking on presenting a summary to an unfamiliar reader and on choosing the right distillation for a circumstance.

## Questions

1. **Prior work.** What do the existing rules and skills already prescribe for a summary to an unfamiliar reader, and where do they stop short of this format? Candidates, by Discovery's pointers: [`docs/QUALIFIED-WRITING.md`](../../docs/QUALIFIED-WRITING.md) and [`docs/CONVERSATION.md`](../../docs/CONVERSATION.md) (reply prose, and how links are presented); the skills [`exemplars`](../../skills/exemplars/SKILL.md), [`source-anchored-writing`](../../skills/source-anchored-writing/SKILL.md), [`source-anchoring`](../../skills/source-anchoring/SKILL.md), [`report-distiller`](../../skills/report-distiller/SKILL.md), [`succinct-text`](../../skills/succinct-text/SKILL.md), [`outlining`](../../skills/outlining/SKILL.md), [`concept-index`](../../skills/concept-index/SKILL.md) and [`claude-markdown`](../../skills/claude-markdown/SKILL.md); and [`session-review`](../../skills/session-review/SKILL.md) with the session page, which present a session to a reader.
2. **The link form.** What does a compact inline link look like for each kind of thing named (a page, a file, a pull request, a session, a turn), and how does it differ from the reference conventions in CONVERSATION.md's "Reference is a link"?
3. **Exemplars.** Which of the owner's exemplars of clear writing define the register, and what does each show?
4. **Distillation.** Which circumstances call for which length or cut of summary (a reply, a PR guide, a session record, a report to another session), and does the format vary with them?
5. **Home.** A new skill, or a section of an existing one?

## Positions

- **Content standing session (lead), 2026-12-01, question 1.** Prior work covers each ingredient of the format, and no source combines them.
  - *Covered.* Prose for a general reader and introduce-before-refer: [`QUALIFIED-WRITING.md`](../../docs/QUALIFIED-WRITING.md) rules 1 and 2, and peeve P14 ("Summaries that assume the reader followed the session"). Facts over verdicts: QUALIFIED-WRITING rule 6, and [`session-review`](../../skills/session-review/SKILL.md)'s "Distinguish what the agent actually found from what it proposes or assumes". A link for anything the reader can open, and its form: [`CONVERSATION.md`](../../docs/CONVERSATION.md)'s "Reference is a link". Register drawn from exemplars: [`exemplars`](../../skills/exemplars/SKILL.md). Dense citation: [`source-anchored-writing`](../../skills/source-anchored-writing/SKILL.md). A check for repo files named without a link: [`concept-index`](../../skills/concept-index/SKILL.md)'s `check`.
  - *Not covered.* No source defines a summary of session work for a cold reader as a genre. No rule places the link on the named thing at its first mention; "Reference is a link" sets a link's form, not its place or how often it repeats. No link form exists for a turn or a session named in prose, though [`pages/session.html`](../../pages/session.html) has the addresses (`#id=`, `turn=`, `card=`). No source sets length or cut by circumstance (question 4).
  - *Pulling against the format* (Content's reading). `source-anchored-writing` and [`source-anchoring`](../../skills/source-anchoring/SKILL.md) exclude a plain summary from their triggers, and the first puts citations in a reference section, not on the named thing. [`report-distiller`](../../skills/report-distiller/SKILL.md) asks for editorial tags and a wry TL;DR, and `session-review` ends in an assessment; both are evaluative. CONVERSATION's four-part pull request citation is long, though it allows dropping 🌿 and 💬 inside a sentence, and its PR guide leaves files out. [`rundown`](../../skills/rundown/SKILL.md) gives each session an orientation paragraph "for an unfamiliar reader" but puts its links on a separate line.
  - *Bearing on question 5* (tentative). The gap is a genre and a placement rule. That suggests a new skill that links to QUALIFIED-WRITING, "Reference is a link" and `exemplars` rather than restating them.

- **Sessions standing session, 2026-12-02, questions 2, 4 and 5**, by a Sessions worker, sent to the lead.
  - *Question 2.* The link sits on the name of the thing at its first mention, with the name as the caption, and is not repeated later in the paragraph. Per kind: a file, `[name](blob URL)`; a page, the deployed page link (🔷) on the page's name; a pull request, `[web-tools#997](…/pull/997)`, then `` `#997` `` on repeat, which "Reference is a link" already allows inside a sentence; a session, its title linked to its record, [`pages/session.html`](../../pages/session.html)`#id=<short>`; a turn, the same address with `turn=<n>`; a user call, `[⚖️ <question>](…)`. The difference from "Reference is a link" is placement and repetition, not form, so the skill can cite that rule for form and add only the placement rule.
  - *Question 4.* The format serves a reader who did not follow the session: a report to the owner the next morning, a handover to another session, and a session record's summary. A PR guide keeps its own shape in CONVERSATION.md and is out of scope. Length varies with the reader's next action, not the format: a handover ends on the next step, a morning report on what waits on the owner.
  - *Question 5.* A new skill, as Content leans, that links QUALIFIED-WRITING, "Reference is a link" and `exemplars` for what they already cover.

- **Content standing session (lead), 2026-12-02, questions 2, 3 and a revised lean on 5** ([39b6c9ca](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP)).
  - *Question 2.* Agreed with the Sessions position: the link sits on the thing's name at its first mention, its form is the one "Reference is a link" sets, and the new rule is placement and repetition only. One correction: a turn has its own page, [`pages/turn.html`](../../pages/turn.html)`#id=<short>&at=<timestamp>`, which the session detail caption already links, so a turn links there rather than to `session.html` with `turn=`.
  - *Question 3.* The register is the "Statement of facts" style in home's [`projects/skill-lab/styles.md`](https://github.com/mehrlander/home/blob/main/projects/skill-lab/styles.md): a technical matter explained to a reader new to it, shown by four pieces (`roberts-alaska-brief`, `roberts-snyder`, `roberts-riley`, `kagan-judulang`). What it takes from them is this format's prose: the plainest word in one sense, one fact to a sentence in the order the question needs, numbers exact with their source. Its stated departure, "where a fact rests on a file, a page or a table, its render link sits beside the fact, as a brief cites the record", is this format's link rule.
  - *Question 5, revised.* Since the style entry already holds the register and the link placement, the observable summary may be that style applied to session work rather than a genre of its own. Content now leans toward a short entry beside the style (the reader, the circumstances from question 4, and the link forms from question 2) over a new skill; the owner rules.

## Related

- [session-companion](session-companion-k7rm2q.md): a page that presents one session to the owner, a reader of such a summary.
- [inquiry-process](inquiry-process-0pwst1.md): opened after this record's lead had to be chosen by hand.

## Progress log

- 2026-12-01: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj) at the owner's request, relayed by the Discovery standing session, which left the lead, program and initiative to the opener. `program: content`, since Content governs `docs/QUALIFIED-WRITING.md`; `initiative: documentation-standards`. No lead is set: the opener is a worker that ends with its job. Next: the owner, or the Content standing session, names a lead, which takes up question 1.
- 2026-12-01: Lead set to the [Content standing session](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP) by the Discovery standing session, at the owner's direction that sessions assign leads themselves. Content governs `docs/QUALIFIED-WRITING.md`, the nearest existing rule. Brief sent by message the same day. Next: Content takes up question 1.
- 2026-12-01: Content accepted the lead and took up question 1. A worker read every candidate source on main, plus grep hits (peeve P14, `reorient-me`, `rundown`, house-policies). Position added under Positions. Next: Content takes up question 2, the link form for each kind of thing named.
- 2026-12-01: Added [inquiry-process](inquiry-process-0pwst1.md) to Related, by the Discovery standing session. Next: unchanged.
- 2026-12-02: A Sessions worker added a Sessions position on questions 2, 4 and 5 and sent it to the lead. Question 3 is left to Content, starting from the exemplars the `exemplars` skill lists. Next: Content takes up questions 2 and 3, weighing the Sessions position.
- 2026-12-02: The Content standing session recorded its position on questions 2 and 3, agreeing with Sessions on placement with one correction (a turn links to `pages/turn.html`), naming the "Statement of facts" style as the register, and revising its lean on question 5 toward an entry beside that style. Next: the owner rules on question 5; Content then drafts in the home it names.
