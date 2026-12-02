---
id: domain-program-9jf7lx
title: Start a Domain program, with a standing session, for subject-matter repositories such as budget-drs
status: open
program: sessions
lead: session_01Ug8CXBMPPA7MBQvis543tg
opened: 2026-12-02
---
# Start a Domain program, with a standing session, for subject-matter repositories such as budget-drs

Goal: a declared Domain program, with its charter, its entry in `.web-tools.json` and a standing session running, that keeps the repositories whose work is a subject area (a budget, a body of law, a dataset) rather than the estate's tooling.

The owner proposed the program in the Sessions standing session on 2026-12-02. The five programs declared today (Sessions, Testing, Alignment, Content, Discovery) each govern files in web-tools. No program governs a subject-matter repository such as budget-drs, though sessions work there daily.

## Where things stand (2026-12-02, at main)

- **Programs.** `.web-tools.json` declares each program with a `name`, `scope`, standing `session`, `path` (its folder under `programs/`, holding `README.md` and `manager.md`), `governs` (web-tools paths), `measures`, `reviewers`, `views` and `areas`. [`programs/testing/`](https://github.com/mehrlander/web-tools/tree/main/programs/testing) is the most recently started.
- **Repositories.** Of the 26 repositories this account reaches, the subject-matter candidates by name are budget-drs, budget-drs-acfr, budget-wa, budget-wa-osa, budget-wa-abr, budget-wa-lbn, spend-wa, wa-bills, fn-data, legal-data and art-of-memory. No registry in web-tools classifies a repository as subject matter or tooling; this list is the lead's reading of the names, not a checked classification.
- **Recent sessions.** "Budget-DRS agency 740 submittal" ran on 2026-12-02 in budget-drs. No standing session oversees such sessions.

## Questions

1. **Scope.** Which repositories does the program keep?
   (A) budget-drs and its sibling budget, spending and legislative repositories, the area the owner named.
   (B) Every subject-matter repository, art-of-memory and legal-data included.
   (C) One Domain program now, splitting into one program per subject area once two areas each carry steady work.
2. **What it governs.** A program's `governs` list names web-tools paths. Domain files live in other repositories. Does the list take cross-repository locators (`owner/repo:path`), or does each domain repository declare its own governed files in its own `.web-tools.json`?
3. **The standing session's work.** Which duties go in `manager.md`? Candidates: keeping each domain repository's `CLAUDE.md` and rebuild commands current, watching its verification suite, overseeing worker sessions on domain repositories, and carrying the estate's conventions (`/portable:default`, session logging) into those repositories.
4. **Boundary with other programs.** Where does Domain stop and Content (pages and house style), Testing (suites) and Sessions (sessions in general) begin, for a page or a suite inside a domain repository?
5. **Name.** "Domain", or a more specific name if question 1 settles on (A).
6. **Membership.** Which repositories are content repositories? A code search for "pension" across the account finds it in budget-drs, budget-wa, budget-wa-osa, spend-wa, wa-bills, legal-data, home, chat-histories and web-tools; the last three hold tooling or records, not pension content. The answer is a list the owner can check, with the test that admits a repository.

## Starting material

- [`programs/testing/README.md`](https://github.com/mehrlander/web-tools/blob/main/programs/testing/README.md) and [`manager.md`](https://github.com/mehrlander/web-tools/blob/main/programs/testing/manager.md): the shape a charter takes.
- The `programs` portable skill: how a program is managed and how a charter change is proposed.
- Each candidate repository's `CLAUDE.md`, for what its sessions already must do.

## Prior discussion

- The owner, in the Sessions standing session, 2026-12-02 23:19 UTC: "I think we should create a Domain program which would also have a standing session.  It would focus on domain areas like budget-drs.  I expect we should create an inquiry to get it started.  Can you set that up?"

## Positions

- **Sessions (lead), 2026-12-02.**
  1. (C): one program now, starting with the budget-drs family the owner named; split later only if a second area carries steady work.
  2. Unsettled. Cross-repository locators keep one list in one place; a declaration in each repository lets that repository's sessions see their governing program. The lead will check whether `python/doc-catalog.py` and the program view read other repositories before taking a side.
  3. All four candidates, with overseeing worker sessions first, since that work runs today with no program behind it.
  4. Domain keeps the subject matter and the repository's own instructions; a page follows Content's house style and a suite follows Testing's rules, wherever it sits.
  5. "Domain" fits (C).

## Decisions

- **Question 1, scope.** The owner, in the Sessions standing session, 2026-12-02 23:37 UTC: "It would be all content repositories I think.  But maybe there would be some question as to what that is.  I think it's largely pension and budget content." Scope is (B), every subject-matter repository, centred on pension and budget content; which repositories count is open as question 6.
- **Question 5, name.** The owner named it the Domain program in the opening message; the lead takes "Domain" as settled unless the owner says otherwise.

## Related

- [unclaimed-docs-i3r4dt](unclaimed-docs-i3r4dt.md): gives every governed document in web-tools a program; this record would give subject-matter repositories one.

## Progress log

- 2026-12-02: Opened by the Sessions standing session at the owner's request, with Sessions as lead and the lead's position. `inquiry_check.py related` found no open record containing the question; unclaimed-docs-i3r4dt is linked both ways. Next: the owner answers questions 1 and 5; Sessions then drafts `programs/domain/` and the `.web-tools.json` entry on a branch, starts the standing session, and hands it the lead of this record.
- 2026-12-02: The owner answered question 1 (all content repositories, largely pension and budget) and, by the opening message, question 5; recorded under Decisions, with membership added as question 6. Next: Sessions starts the Domain standing session and hands it the lead; the new lead answers question 6 first, then drafts `programs/domain/` and the `.web-tools.json` entry for the owner's sign-off.
- 2026-12-02: Lead handed from the Sessions standing session (session_01Ug8CX9xPk1ZyngCSXmxb2a) to the Domain standing session (session_01Ug8CXBMPPA7MBQvis543tg), started at the owner's request with a brief to answer question 6, take positions on questions 2 to 4, and draft `programs/domain/` for sign-off. Next: the Domain lead reads each candidate repository and records its membership position.
