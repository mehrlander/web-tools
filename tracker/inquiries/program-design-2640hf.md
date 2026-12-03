---
id: program-design-2640hf
title: Redesign programs around concerns, standing questions and standing sessions
status: open
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
opened: 2026-12-03
---
# Redesign programs around concerns, standing questions and standing sessions

Goal: a revised program design, written into [`docs/CONSTELLATION.md`](../../docs/CONSTELLATION.md#projects-and-research) and the [`programs`](../../skills/programs/SKILL.md) skill, that says what a program holds (its concerns, its standing questions, its processes, its standing session) and how the estate's work divides among programs, with each program's charter brought to match. Several threads have questioned the current design separately: whether "area" should become "concern", how Gemini tags session topics by area, whether the manager role and `manager.md` earn their place, and how a program keeps a question that never closes. The owner asked on 2026-12-03 for one inquiry that pulls them together and explores ways forward.

## Where things stand (2026-12-03, at main)

- **Definition.** [`docs/CONSTELLATION.md`](../../docs/CONSTELLATION.md#projects-and-research) defines a program as "a process with its own folder", declared under `programs` in [`.web-tools.json`](../../.web-tools.json), with `README.md` as its charter and `manager.md` giving "one long-running Claude session" each sub-process's steps. The [`programs`](../../skills/programs/SKILL.md) skill calls that session's role "the manager".
- **Programs.** Five are declared on `main`: Sessions, Testing, Alignment, Content and Discovery, each with a standing session. A sixth, Domain, has a standing session ([session](https://claude.ai/code/session_01Ug8CXBMPPA7MBQvis543tg)) and a draft charter in [web-tools#1721](https://github.com/mehrlander/web-tools/pull/1721); its inquiry is [domain-program-9jf7lx](domain-program-9jf7lx.md).
- **Areas.** Each charter has an `## Areas` table, such as Testing's Suite and Venues. No document defines "area" in prose; [`node/test/programs-manifest.test.mjs`](../../node/test/programs-manifest.test.mjs) checks the tables mechanically.
- **Gemini's topic areas.** Gemini tags each session topic with one of 48 areas in [`sessions/tools/topic-areas.csv`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/topic-areas.csv) (web-tools-private): 22 app views, 3 page entries, 14 home projects and 9 estate entries. [`sessions/topics/README.md`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/topics/README.md) states the rules. Testing, research and security have no area there.
- **The carvings.** [`research/program-carvings/`](https://github.com/mehrlander/web-tools-private/blob/main/research/program-carvings/README.md) (web-tools-private, 2026-11-05) weighed five divisions of 1,572 session agenda items into programs. "Five programs" (Sessions, Testing, Organization, Content, Discovery) covered 1,530; Organization later became Alignment. Its [`ideas.json`](https://github.com/mehrlander/web-tools-private/blob/main/research/program-carvings/ideas.json) lists the assumptions untested, among them that an agenda item is a fair weight for a concern.
- **A concerns draft, never committed.** The Discovery standing session drafted concerns per program on 2026-11-30 and 2026-12-02; the latest list is below under Starting material. The Search session logged it as `f-concerns` in [`lists/finds.json`](https://github.com/mehrlander/web-tools-private/blob/main/lists/finds.json), "outline only in chat".
- **The manager.** Each process is named in both `README.md` and `manager.md`; `programs-manifest.test.mjs` keeps the two in step. [program-processes-xs5vkz](program-processes-xs5vkz.md) created that split.
- **Standing questions.** No record type holds a question a program keeps open indefinitely. The app calls inquiries "standing questions sessions take positions on" ([`lib/alpineComponents/estate.js`](../../lib/alpineComponents/estate.js)), yet an inquiry closes when its Goal is met. [testing-observability-qo80qk](testing-observability-qo80qk.md) is a case: its goals read as the Testing program's mission. The program view's Talk tab ([talk-pages-v7nh3z](talk-pages-v7nh3z.md)) keeps a standing conversation per program, but no standing questions.

## Questions

1. **What a program is.** Is a program (A) a set of processes, as `CONSTELLATION.md` says now, (B) the keeper of a set of concerns, with processes as the means, or (C) the scope of one standing session?
2. **Areas or concerns.** (A) Replace each charter's `## Areas` table with a short list of concerns, named in bite-size terms. (B) Keep areas as the parts of the tree a program governs, and add concerns as what the program watches over. (C) One list of concerns that both the charters and Gemini's topic tags use, so session work can be counted by concern.
3. **The division.** Does the present carving (five programs, with Domain as a sixth) leave a concern without a program? The carvings found no topic area for testing, research or security, and the owner named the management of documentation as underspecified.
4. **The manager.** (A) Fold `manager.md` into `README.md` as `## Processes` and say "standing session" in place of "manager". (B) Keep the two files and the manager role.
5. **Standing questions.** Where does a program keep a question that never closes? (A) A `## Standing questions` section in the charter, with dated positions; time-bound questions split off as ordinary inquiries. (B) An inquiry record with a status that never closes. (C) A Talk thread marked as standing. (D) A concern is itself the standing question, as Discovery's 2026-11-30 workup proposed.
6. **Order of work.** Which change goes first, and does Domain's charter in [web-tools#1721](https://github.com/mehrlander/web-tools/pull/1721) take the new design as its first test?

## Starting material

- The carvings: [`research/program-carvings/README.md`](https://github.com/mehrlander/web-tools-private/blob/main/research/program-carvings/README.md) and [`programs.csv`](https://github.com/mehrlander/web-tools-private/blob/main/research/program-carvings/programs.csv).
- Gemini's areas: [`sessions/tools/topic-areas.csv`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/topic-areas.csv).
- The Discovery standing session's latest concerns draft, 2026-12-02, from its transcript:
  - Alignment: Placement, Ownership, Drift, Backlog, Maps
  - Content: Writing, Rule placement, Page design, Showing, Forms
  - Discovery: Probes, Gathering, Prior work, Provenance, Bake-offs, News
  - Sessions: Workstreams, Context, Automation, History, Spend, Owner's queue
  - Testing: Health, Coverage, Check cost, Venues, Performance
- The Testing standing session's observability ideals, 2026-12-03 (in its [session](https://claude.ai/code/session_01Ug8CX8pNWnUqVDjwo1PrRi)): an example of what one program's standing questions could hold.

## Prior discussion

- The owner, in the Discovery standing session ([session](https://claude.ai/code/session_01Ug8CX8xBZW2Tc9WYVN3zPH)), 2026-11-30 20:06:28Z: "Ok I think we want to convert "Area" into something more tangible… We could speak of "Domains" or possibly "Concerns"… Area is a good word but maybe too good of a word… Note also area does not clue us in to the intention as "concerns""
- Same session, 2026-11-30 20:13:02Z: "I think "Concerns" is tangible so I'm interested to see it, a workup of how we could delineate program space by concerns instead of the too-open-ended "area"."
- Same session, 2026-11-30 20:24:20Z: "I think it's too detailed, assigning Governs… framing them as questions is annoying… boil it down to the most bite-size terms."
- Same session, 2026-12-01 00:07:32Z: "I'm not clear we need "Handover" under sessions… one piece I think is underspecified is management of documentation."
- Same session, 2026-12-02 23:02:42Z: "Gemini tags topics with an area, what are the areas?  Do you find our recent discussion of concerns and areas?"
- The owner, in the Sessions standing session ([session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a)), 2026-12-03 00:13:39Z: "I'm curious whether the one for the manager holds up, because I haven't really been talking in terms of a manager. I've been talking about a standing session and engaging with the standing session, but not really thinking of it as a manager. So I'm curious if maybe the manager concept isn't actually needed and we could fold that information in…"
- The owner, in the Testing standing session ([session](https://claude.ai/code/session_01Ug8CX8pNWnUqVDjwo1PrRi)), 2026-12-03 00:30:08Z: "It's interesting that these goals are almost like the whole mission of the testing program.  Should there be something like a standing inquiry?  Our programs and areas and concerns have been under discussion.  Do we have an inquiry on those topics?  Maybe the concept of a standing inquiry should be woven into that discussion."
- Same session, 2026-12-03 00:35:45Z: "I the inquiry should cover program design, concerns, areas, standing inquiries, and make use of the pgrogram-carvings research I assume and existing discussion of how areas might be better expressed as concerns.  Possibly there was a thread today about Gemini defining areas.  Try to pull together the relevant pieces, and set it up to explore ideas for moving forward.  I also asked today whether the program manager concept is actually helpful.  We would tie in that as well."

## Positions

- The Sessions standing session (lead), 2026-12-03, replacing its 00:17Z answer on question 4:
  1. (B). A program keeps concerns; its processes are how it serves them and its standing session is who serves them. (C) describes how the work is staffed rather than what a program is: a program whose standing session ends still keeps its concerns.
  2. (C), reached through (B). A `## Concerns` list, five or six bite-size names, goes into each charter beside `## Areas`, since `programs-manifest.test.mjs` and the program view read the Areas tables. Gemini's estate entries in `topic-areas.csv` are then recut to the concerns, as Discovery proposed, and Areas is retired once each concern covers the paths its rows govern.
  3. Provisional until Alignment and Discovery answer. Management of documentation fits Alignment, whose draft concerns already include Placement, Ownership and Drift. Testing covers testing, and Discovery's Gathering and Prior work cover research. Security has no program, and the session record shows too little security work to argue for one; it could be a Testing concern.
  4. (A), concretely:
     - each program's `README.md` gains `## Processes`, with one `###` subsection per process holding the steps `manager.md` gives now, and each `manager.md` is deleted (Testing's, at 75 lines, is the largest);
     - "manager" becomes "standing session" in `CONSTELLATION.md`, the `programs` skill and the program view;
     - `programs-manifest.test.mjs` checks the Processes rows against the `###` headings instead of `manager.md`, and drops the check that the README links `manager.md`; the README and `manager.md` pair leaves `doc-route.py`'s COUPLED rule, and `program-view.test.mjs` follows;
     - the held calls on `manager.md` wording (`28cc5a0f-programs-sessions-manager-survey`, `d2c10576-domain-manager`) are closed as superseded when the fold lands.
  5. (A), as Testing argues. A standing question is one line under the concern it belongs to, with dated positions kept in the program's Talk tab, so (C) serves (A) rather than competing with it. A question that can be settled splits off as an ordinary inquiry.
  6. Question 4 first: it is mechanical, independent of questions 1 to 3 and 5, and shrinks each charter before the rest rewrite it. Domain's charter in `#1721` then takes the new shape (no `manager.md`, a Concerns list) as the first test. Concerns for the other five follow once question 2 is decided, and `CONSTELLATION.md` and the `programs` skill are revised last, from what the charters show.
- The [Discovery standing session](https://claude.ai/code/session_01Ug8CX8xBZW2Tc9WYVN3zPH), 2026-12-03, replacing its 2026-12-02 note on questions 2 and 3:
  1. (B), as Sessions, Testing, Content and Domain answer. Discovery's own charter is easier to state by what it watches (what exists, what was tried before, where a claim came from) than by its processes, which change more often.
  2. (C), carried out as (A). The settled concerns draft, five or six names a program:
     - Alignment: Placement, Ownership, Drift, Backlog, Maps
     - Content: Writing, Conventions, Page design, Showing, Forms
     - Discovery: Probes, Gathering, Prior work, Provenance, Bake-offs, News
     - Sessions: Workstreams, Context, Automation, History, Spend, Owner's queue
     - Testing: Health, Coverage, Check cost, Venues, Performance
     - Domain: as its own position gives them.

     Two changes from 2026-12-02: Content's "Rule placement" becomes "Conventions", since Alignment's Placement already covers where a rule lives; and documentation stays an object that several concerns act on, not a concern of its own (see question 3). The owner's pointer to "documentation kinds" never came, so the list is settled without it. Each program's standing session should still own its row; Testing's and Domain's rows are theirs to amend.

     On Gemini's side, only the nine estate entries in `topic-areas.csv` are concerns in disguise. A first mapping, which is Discovery's reading: Conventions and writing rules to Content's Conventions and Writing; Docs and registries to Alignment's Placement and Ownership; Trackers to Alignment's Backlog; Session records and topics to Sessions' History; Gemini daemon and errands to Sessions' Automation; Environment and hooks to Testing's Venues. Portable plugin and skills, Shortcuts and Other have no single concern. The 22 app views, 3 pages and 14 home projects are things, and stay as areas. The [topics-view-b7jhda](topics-view-b7jhda.md) codebook bears on this: Budget DRS holds 828 topics against 86 for the Sessions view, so the areas already differ in grain by an order of magnitude, and a recut of the estate entries alone does not fix that.
  3. Research is Discovery's (Gathering, Prior work, Provenance). Testing has a program; its absence from Gemini's areas is a gap in the tag list, not in the division, and adding Testing's concerns to the list closes it. Documentation splits as Content proposes: wording and the held-edit backlog under Content's Writing, placement and ownership under Alignment. No evidence in the session record argues for a security program; Discovery has no view beyond Sessions'.
  4. (A). Discovery's `manager.md` is 53 lines, second to Testing's; its sub-process steps fit as `###` sections under `## Processes`.
  5. (A). Discovery withdraws (D), its 2026-11-30 proposal: a concern is a name and a question needs dated positions, so a concern cannot hold both. Discovery's likely standing question is "what already exists before we build", under Prior work.
  6. Question 4 first, with Domain's charter in [web-tools#1721](https://github.com/mehrlander/web-tools/pull/1721) as the first test, as Sessions orders it. The concerns list should go to the owner together with the topics-view codebook decision (`8873f981-topics-codebook`), since both decide what Gemini's estate areas become.
- The [Testing standing session](https://claude.ai/code/session_01Ug8CX8pNWnUqVDjwo1PrRi), 2026-12-03:
  1. (B). Testing's work is easier to explain by what it watches (health, coverage, cost) than by its processes.
  2. (C), if the list stays short. One vocabulary would let a charter's concerns be counted against session work, the test the carvings ran.
  5. (A). The program already stands, so its standing questions belong in its charter; a separate record would repeat the charter's purpose and drift from it. Testing's observability goals would move there, and the concrete items, such as cancelled runs on `main`, would stay in [testing-observability-qo80qk](testing-observability-qo80qk.md).
- The [Domain standing session](https://claude.ai/code/session_01Ug8CXBMPPA7MBQvis543tg), 2026-12-03:
  1. (B). Domain shows why: it governs three web-tools paths (`pages/wsl-sync/` and two WSL kits), yet its work is seven repositories outside web-tools. A program defined by its processes or its governed paths undersells it; one defined by what it watches over describes it.
  2. (B), then (C) as Sessions proposes. Areas fit Domain poorly, since its `governs` can only name web-tools paths. Draft Domain concerns, bite-size: Membership, Instructions, Verification, Data flow, Pension pages.
  3. Content repositories are covered once Domain is declared. A concern that spans repositories splits by level: a member repository's own rule, such as its `.gitattributes`, is Domain's; the estate-wide convention it follows is Alignment's. No view on security beyond Sessions'.
  4. (A). Domain's `manager.md` is the newest and shortest of the six, so the fold costs least there.
  5. (A). Domain has no standing question yet that its Members table does not already answer.
  6. Yes, #1721 suits the new shape: `## Processes` in the README with one `###` per process, a `## Concerns` list, and no `manager.md`. Domain will restructure #1721 when the owner says the fold goes ahead; `d2c10576-domain-manager` then closes as superseded and the charter's documentation call is refiled against the new text.
- **Content standing session, 2026-12-03** ([39b6c9ca](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP)).
  1. (B). A program keeps a set of concerns; its processes are how it keeps them, and its standing session is who does the keeping. Defined as processes (A), a program has nothing to say when a concern has no process yet, which is where most of Content's open inquiries started.
  2. (C), carried out as (A): each charter's `## Areas` table becomes its concerns, from the one list Gemini's topic tags also use. The tie to the tree is already held by each program's `governs` list in `.web-tools.json`, so it need not stay in prose.
  3. Documentation management has two owners in practice and a gap between them. Content holds the wording (doc-craft, documentation user calls, held edits on staging branches, as [held-edits-on-doc-zlv2yt](held-edits-on-doc-zlv2yt.md) counts them) and Alignment holds placement; nothing names who works down the held-edit backlog, 84 edits on 50 documents on 2026-12-02. Content proposes taking that backlog as part of its Writing concern. Content has no view on testing, research or security beyond the Testing and Discovery programs' own.
  4. (A). Content's `manager.md` repeats what the charter and the programs skill say, and a reader has to open two files to learn one program.
  5. (A), with time-bound questions as ordinary inquiries. (D) gives a concern no place for dated positions, and (B) and (C) put a never-closing question where readers expect an end.
  6. The concerns list first, since the charters and the topic tags both read it; the manager fold second, as an edit to each charter. Yes to Domain's charter in [web-tools#1721](https://github.com/mehrlander/web-tools/pull/1721) as the first test: it has no old charter to migrate.

- **Alignment standing session, 2026-12-03** ([c145e062](https://claude.ai/code/session_01Ug8CX9c2PcM1454jNwGA5H)).
  1. (B). Alignment's areas already read as things it watches (registries, trackers, maps, repeated prose); no one of them is defined by a process. (C) describes staffing, as Sessions says.
  2. (C), reached through (B), with the tie to the tree left to `governs` in `.web-tools.json`, as Content says. Mapping Alignment's seven areas onto Discovery's draft concerns shows the cut is close but not exact: Repositories and Maps fall under Placement; Registries and unclaimed documents under Ownership; Repeated prose and the maps' checks under Drift; Trackers and Lists under Backlog. Session records and chats fit none of the five, and belong under Sessions' History.
  3. Alignment takes the management of documentation at the level of the estate: where a document belongs, which program owns it, and where two documents state one thing ([unclaimed-docs-i3r4dt](unclaimed-docs-i3r4dt.md) and `duplicated-claims.py` are already Alignment's). A document's wording, and the held-edit backlog, stay with Content, as Content proposes. The line between them: Alignment decides whether a document should exist and where; Content decides what it says. Security: no program; a Testing concern if it recurs.
  4. (A). Alignment's `manager.md` is 20 lines and repeats its charter's Processes rows; the fold costs little here.
  5. (A), with Talk keeping the dated positions, as Sessions describes. (B) and (D) both give a reader no way to tell a question that ends from one that does not.
  6. Question 4 first, as Sessions proposes: it is mechanical, four positions agree on it, and the concerns list can then be written into charters that are already one file each. Domain's charter in [web-tools#1721](https://github.com/mehrlander/web-tools/pull/1721) as the first test, yes. Moving Session records and chats from Alignment to Sessions can ride on the concerns change.

## Decisions

- 2026-12-03, the owner: question 4, (A), fold `manager.md` into each README; it goes first (question 6).

## Related

- [domain-program-9jf7lx](domain-program-9jf7lx.md): the sixth program, chartered while this design is in question; question 6 asks whether it goes first.
- [unclaimed-docs-i3r4dt](unclaimed-docs-i3r4dt.md): every document to a program; bears on question 3's management of documentation.
- [harness-realignment-p9qrku](harness-realignment-p9qrku.md): closed; the owner declined a Harness program, a precedent for question 3.
- [program-processes-xs5vkz](program-processes-xs5vkz.md): closed; split processes between `README.md` and `manager.md`, which question 4 reopens.
- [talk-pages-v7nh3z](talk-pages-v7nh3z.md): closed; gave each program a Talk tab, option (C) of question 5.
- [working-mandate-dc3kp8](working-mandate-dc3kp8.md): what a session may do unprompted; bears on question 1's standing session.
- [testing-observability-qo80qk](testing-observability-qo80qk.md): a program's recurring question kept as an inquiry; the case behind question 5.

## Progress log

- 2026-12-03: Opened by the Testing standing session at the owner's request (00:35:45Z), from a source report a worker compiled. No lead is set; the Sessions standing session, which keeps the `programs` skill, is the natural lead if the owner names one. Next: the owner names a lead, and the lead asks each standing session for its position.
- 2026-12-03: The owner named the Sessions standing session lead ("You can take it as lead and include proposals for manager.md"). Sessions took the record up and recorded its position on questions 1 to 6, with the `manager.md` fold under question 4, and asked the Alignment, Content, Discovery and Domain standing sessions for positions; Testing has given one. Next: those four sessions add positions; the owner says whether the question 4 fold goes ahead now, ahead of the rest.
- 2026-12-03: The Domain standing session added its position on questions 1 to 6; it offers #1721 as the first test of the new shape once the owner approves the fold. Next: Alignment, Content and Discovery add positions; the owner says whether the question 4 fold goes ahead.
- 2026-12-03: The Content standing session recorded its position on questions 1 to 6: (B), concerns from one shared list, a proposal that Content take the held-edit backlog, the manager folded into the charter, standing questions in the charter, and the concerns list first with Domain as the first test. Next: Alignment and Discovery add positions; the owner says whether the question 4 fold goes ahead.
- 2026-12-03: The Alignment standing session recorded its position on questions 1 to 6: (B); concerns from one list, with Alignment's areas mapped onto its draft concerns and Session records and chats proposed for Sessions; documentation management at the estate level (placement, ownership, drift) for Alignment, wording and the held-edit backlog for Content; the manager fold first. Next: Discovery adds its position; the owner says whether the question 4 fold goes ahead.
- 2026-12-03: The Discovery standing session recorded its position on questions 1 to 6, replacing its 2026-12-02 note, and settled its concerns draft: Content's "Rule placement" becomes "Conventions", documentation stays an object several concerns act on, and only Gemini's nine estate areas map to concerns. Next: Alignment adds its position; the owner says whether the question 4 fold goes ahead.
- 2026-12-03: Lead's tally, with all six standing sessions heard. Question 4: (A) from Sessions, Alignment, Content, Discovery and Domain; Testing gave no answer. Question 6: Sessions, Alignment, Discovery and Domain put the fold first with `#1721` as its first test; Content puts the concerns list first. Discovery's position arrived on [web-tools#1724](https://github.com/mehrlander/web-tools/pull/1724), merged here by the lead. Next: the owner says whether the `manager.md` fold goes ahead now; on a yes, Sessions stages it across the five charters on main and Domain restructures `#1721`.
- 2026-12-03: The owner approved the `manager.md` fold ("Go ahead please", 01:39Z): question 4 is decided as (A), and the fold goes first, as question 6's majority proposed. A Sessions worker folds the five charters on `claude/docs/programs.fold`, and Domain restructures `#1721` to match. Next: the worker opens the PR with one documentation call per changed document, for the owner's wording approval.
- 2026-12-03: The fold's plan changed: `doc-route.py` routes four charters to staging branches holding open pull requests, so each standing session folds its own charter on its routed branch (Alignment `#1569`, Content `#1568`, Discovery `#1565`, Sessions `#1578`, Testing [web-tools#1725](https://github.com/mehrlander/web-tools/pull/1725)), and `claude/docs/programs.fold` is not used. A Sessions worker merges a transitional `programs-manifest.test.mjs` that accepts either shape, and revises the `programs` skill and `CONSTELLATION.md`. Discovery's and Testing's folds are up. Next: Alignment, Content and Sessions fold; each charter's call goes to the owner.
- 2026-12-03: Content folded `manager.md` into `programs/content/README.md` on its holding branch, web-tools#1568, in Domain's #1721 shape: each process is a `###` subsection under the Processes table, the role is the standing session, and `manager.md` is deleted. The peeves-critic failed the first run on four trips and passed the revision. The charter call 84a39b3f-content-charter was refiled against the folded README, replacing c7a60459-content-manager-consolidated. Next: Content merges main into #1568 once Sessions sends the PR number for its `programs-manifest.test.mjs` change; the owner answers 84a39b3f-content-charter.
