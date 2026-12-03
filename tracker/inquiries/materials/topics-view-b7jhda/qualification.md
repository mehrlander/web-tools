# Whether a topic name can be read alone, for question 2

Read 2026-12-03 from web-tools-private `background:state/session-topics.json` at `73e852f1` (rollup version 3, 1,200 sessions) and the 1,200 companions it lists, at the same commit. Every count below re-derives with [`topics_q24.py`](topics_q24.py). This file presents names for the owner to judge; it gives no verdict on which names are understandable.

## The unit counted

A **topic** here is one distinct pair of session and topic name: 3,488 topics. [codebook.md](codebook.md) counts 4,126, which is the number of agenda stretches; a topic that owns several stretches counts once here. 418 of the 3,488 are `minor` on every stretch.

## Part A: the names alone

A sample of 40 non-minor topics, drawn reproducibly. The draw: for each kind in the order `new`, `improve`, `fix`, `explore`, the topics of that kind are sorted by session and name, shuffled with Python's `random.Random("20261203-<kind>")`, and taken in order, skipping any whose area was already taken for that kind, until ten areas are covered. So each kind gives ten topics from ten different areas.

Read these before Part B.

1. Data view split links on note surfaces
2. Cloud environment check
3. Benefits view with ACFR reader
4. Page building guide in showing.md
5. Design sprint skill
6. Fab claims extraction in pilot
7. Fifty-state pension catalog
8. Custom touch selection handles
9. Slug addressing and fragment routing
10. Watch tab in Map view
11. Constellation repo roles and PR readiness
12. Showing runtime boundaries and versioning
13. Tending principles
14. Canonical vocabulary and diverges flag
15. Markdown aim icon and header layout
16. Authored rubric and intake files
17. Single change containers in md-diff
18. Idle session prods
19. Em-dash rule moved from policy to peeve
20. PDF inspect pinch-zoom and touch
21. Life journal export dates clamp
22. Stale guidance crosswalk comments
23. Pages-shots public sibling guard
24. Gemini summary reliability
25. Wide table horizontal scroll
26. Shallow clone guidance in in-flight skill
27. Source manifest untracked PDF handling
28. Budget DRS build defect fixes
29. Orphan detection in shortcut tools
30. Tend skill diff comments instruction
31. Budget-drs submittal package status
32. Playwright session closure approval
33. UI codebook jobs hierarchy
34. Usage reset time
35. Shell parameter and chrome naming
36. ButtonsLinks tool definition
37. CORE PAM decision package scripts
38. Proposals mode for documentation diffs
39. CFL adjustments for CL FT and RDX
40. SEIU 775 Secure Retirement Trust slides

## Part B: the same names beside their session

Each entry gives the topic's kind, area, day and session, then four things from the data: the session's title and summary (both made by Gemini for the whole session), the step-1 headlines of the turns the topic spans (the first three), and the closing line of its last stretch. The rollup has no summary for a single topic: not found. The turn headlines and the closing line are the nearest fields that describe the topic alone.

**1. Data view split links on note surfaces**  
`new` · WA budget landscape · 2026-08-27 · session [`877bbdb2`](https://mehrlander.github.io/web-tools/pages/session.html#id=877bbdb2)

- Session title: Submittal View Layout and Guidance Viewer Links
- Session summary: Restructured the off-checklist section and note surfaces in the Submittal view, adding split-dock table navigation and scrubbing obsolete ABS references. Replaced coarse General tab chapter citations with a granular location crosswalk and anchored viewer links. Merged all changes into main through PR #521 after resolving conflicts with incoming PR #524.
- The topic's turn headlines: Authored notes annotations and Data view navigation links; Docked split view buttons for table references
- Closing line of its last stretch: ⚪ **Clean exit.** The split rides beside the follow everywhere a table is referenced, and every check passes. Want me to wrap up (per-session refreshes, then mark the PR ready)?

**2. Cloud environment check**  
`new` · Environment and hooks · 2026-09-29 · session [`01895c91`](https://mehrlander.github.io/web-tools/pages/session.html#id=01895c91)

- Session title: Cloud Environment Check in Web Tools Private
- Session summary: The owner requested a cloud environment check captured in a markdown report on a dedicated branch without opening a pull request. The assistant generated and pushed env-check.md, removed an extraneous file flagged by a stop hook, and verified no open action items remained before closing the session.
- The topic's turn headlines: Cloud environment check recorded in env-check.md and pushed; Session closeout review and plugin update status; SURFACING.md closing state confirmation and session completion
- Closing line of its last stretch: ⚫ **Done:** The environment check is on `claude/env-check-2026-09-29` with no pull request, and nothing else is open.

**3. Benefits view with ACFR reader**  
`new` · Budget DRS · 2026-09-03 · session [`66f87f03`](https://mehrlander.github.io/web-tools/pages/session.html#id=66f87f03)

- Session title: Fund 600 Transform Recipes and Benefits View ACFR Reader in Budget DRS
- Session summary: The owner and assistant developed data transform recipes and an AEF05 replica function to delineate Fund 600 rows in budget-drs, shipping the changes in PR #574. After investigating cost allocation ratios in decision package DPML8Y against ACFR reports, they built a new Benefits view featuring a side-by-side ACFR document reader with synchronized page highlights. PR #575 was verified and merged to main with pipeline lineage updates.
- The topic's turn headlines: Benefits view placeholder and PR #575 for ACFR allocation snippets; ACFR snippet extraction and page image rendering for PR #575; Benefits view swipe deck integration with document figure highlighting; and 9 more
- Closing line of its last stretch: 🟣 **Merged:** [PR #575](https://github.com/mehrlander/home/pull/575) shipped the Benefits view (tables beside per-page ACFR PDFs in two swipe decks, data stage and page manifest ch

**4. Page building guide in showing.md**  
`new` · Docs and registries · 2026-09-26 · session [`d1d6b816`](https://mehrlander.github.io/web-tools/pages/session.html#id=d1d6b816)

- Session title: Retiring Google Clarity Skill and Planning Page Documentation
- Session summary: The session drafted page building guidance for web-tools, evaluated reviews from Opus subagents, and agreed to condense the material into showing.md rather than maintaining a standalone document. It prepared a handoff prompt for another session to fold show-repo.md into APP.md, and drafted replacement text for the owner's personal coding preferences. The assistant then removed google-style-clarity across repositories, merging web-tools PR #820 and home PR #740 while leaving showing.md drafts and plugin restructuring open.
- The topic's turn headlines: docs/building-a-page.md proposal for page-building guidance; PR #820 opened for docs/building-a-page.md; Opus 5.5 reviewers launched for docs/building-a-page.md; and 9 more
- Closing line of its last stretch: ✴️ **Needs you:** Answer yes to land your `showing.md` draft on [PR #820](https://github.com/mehrlander/web-tools/pull/820) with the three fixes and the build paragraph, or send ed

**5. Design sprint skill**  
`new` · Portable plugin and skills · 2026-10-12 · session [`664985e5`](https://mehrlander.github.io/web-tools/pages/session.html#id=664985e5)

- Session title: Design Sprint Skill and Colocated Skill Demos
- Session summary: The owner and assistant designed a creative design sprint skill adapted from Google's Design Sprint Kit, relocated skill demos beside their skill directories with updated test scanner coverage, and fixed missing vocab hubs in concept-index. PR #930, PR #931, and PR #933 were merged into main, leaving follow-up tasks for a Skills tab demo flag and a second sprint test run.
- The topic's turn headlines: Design Sprint Kit methods adapted for a page concept skill; `page-concept` Markdown outline draft; Three-phase `page-concept` skill structure with a pause; and 6 more
- Closing line of its last stretch: 🟡 **Pending:** Waiting on your yes or no to the two-line concept-index change above.

**6. Fab claims extraction in pilot**  
`new` · Strategic writing · 2026-11-08 · session [`6f724c82`](https://mehrlander.github.io/web-tools/pages/session.html#id=6f724c82)

- Session title: Fab Claims Extraction Pilot as Reader B
- Session summary: The owner tasked the assistant with serving as reader B on fab.md for a time-boxed claims extraction pilot. The assistant extracted 162 claims, validated them with check.py, and pushed the results to claude/detail-fanout-fab-b. It then cloned web-tools-private to answer subsequent review questions.
- The topic's turn headlines: fab.md pilot reading on claude/detail-fanout-fab-b and session setup
- Closing line of its last stretch: none

**7. Fifty-state pension catalog**  
`new` · Pension landscape · 2026-09-29 · session [`38119f6c`](https://mehrlander.github.io/web-tools/pages/session.html#id=38119f6c)

- Session title: Fifty-State Pension Landscape Catalog and Explorer Interface
- Session summary: The session planned and established a fifty-state pension landscape catalog in home, defining a relational schema and collecting statewide pension plan data across all fifty states using parallel subagents. The resulting catalog was integrated into Budget DRS with a dedicated appendix, the explorer interface was redesigned with mobile layouts and a flag system, and PR #748 was merged. In addition, the owner and assistant reviewed and merged PR #90 in chat-histories for earlier pension research.
- The topic's turn headlines: Pension administration funding 50-state research plan assessment; Plan outline for the multi-state pension administration funding project; Scope expansion to map statewide pension structures before administrative funding; and 53 more
- Closing line of its last stretch: 🟡 **Pending:** Three batch 1 agents are still running.

**8. Custom touch selection handles**  
`new` · Dictation page · 2026-08-09 · session [`30d163a3`](https://mehrlander.github.io/web-tools/pages/session.html#id=30d163a3)

- Session title: Dictation Extraction and Touch Selection Handles
- Session summary: Extracted the speech engine from annotate into a reusable dictate kit and added custom touch selection with pin handles and nudge arrows across annotate and stage. Shipped PR #385 with automated Chromium gesture tests after refining selection hit testing and edit mode transitions. Concluded by evaluating round-trip note reloading to prepare a follow-up proposal.
- The topic's turn headlines: Swipe suppression on stage and custom selection design; Custom long-press selection kit and tap-to-place handles for PR #385; Out-of-flow selection handles and double-tap activation in dictate.js; and 9 more
- Closing line of its last stretch: 🟡 **Decision needed:** everything is prepared and CI is green. Mark #385 ready for review? And say if you want the round-trip thread filed as a tracker task on the way out.

**9. Slug addressing and fragment routing**  
`new` · App shell · 2026-08-25 · session [`96c637ea`](https://mehrlander.github.io/web-tools/pages/session.html#id=96c637ea)

- Session title: Slug Addressing and Table Route Copy Buttons
- Session summary: Shortened budget DRS funding flow tooltips and added table route copy buttons across the app and data explorer in home PR #509. Designed and implemented slug addressing with URL fragment routing for framed apps in web-tools PR #505. Added automated search index generation to pre-commit hooks and merged both changes alongside home PR #511.
- The topic's turn headlines: Tooltip single-sentence cut and slug routing proposal; URL fragment forwarding design for app slug deep links; URL fragment routing clarification and shell forwarding plan; and 1 more
- Closing line of its last stretch: 🟡 **Decision needed:** both PRs are ready and neither is marked ready for review, which is yours to call. Say **merge** and I will run the wrap-up on both, mark them ready, and mer

**10. Watch tab in Map view**  
`new` · Map view · 2026-10-15 · session [`1fd50ebd`](https://mehrlander.github.io/web-tools/pages/session.html#id=1fd50ebd)

- Session title: Watch Tab in Map View, Security Hardening, and Documentation Updates
- Session summary: The owner and the assistant developed a private Watch tab in the Map view to monitor exposures and trigger paths, drafted assistant cautions, and investigated security risks surrounding Markdown rendering and toss-render frame checks. During the session, the owner decided to keep policy quotes public in the documentation catalog, deferred the toss-render security fix to a dedicated session after tool safety filters intervened, and declined default cautions. Pull requests web-tools-private#117, web-tools-private#121, web-tools#985, home#841, and web-tools#1029 were merged, while the toss-render path traversal vulnerability remained open.
- The topic's turn headlines: Map view Public tab for an atlas of public web-tools files; Atlas location in web-tools-private and alignment with CAUTIONS.md; Private Cautions page structure aligned with four CAUTIONS.md sections; and 8 more
- Closing line of its last stretch: ⚪ **Clean exit:** Nothing from this session remains open apart from that one known issue.

**11. Constellation repo roles and PR readiness**  
`improve` · Docs and registries · 2026-08-01 · session [`6fb73781`](https://mehrlander.github.io/web-tools/pages/session.html#id=6fb73781) · status done

- Session title: Budget-WA, Spend-WA, and FN-Data Repo Migration and PR Wrap-Up
- Session summary: The session migrated Budget DRS appendices, fiscal notes, budget highlights, and trackers across home, budget-wa, spend-wa, and fn-data, ending with pull request merge errors for the assistant to resolve.
- The topic's turn headlines: Constellation repositories and home project relationships review; Constellation repositories cleanup approval; Pull requests readiness and session wrap-up request; and 1 more
- Closing line of its last stretch: none

**12. Showing runtime boundaries and versioning**  
`improve` · Toss render · 2026-09-05 · session [`12bd459d`](https://mehrlander.github.io/web-tools/pages/session.html#id=12bd459d)

- Session title: Universal Userscript Launcher, FAB Drawer Crashes, and Showing Links
- Session summary: Built and merged an iOS Safari Userscripts universal launcher and sidebar drawer in PR #601 to capture page text and links. Ported standoff materialization to audit-render and investigated mobile touch crashes in the FAB drawer across peek and audit pages using diagnostic test matrices. Documented runtime preview boundaries, updated showing script versioning, and merged PR #616, PR #614, and home PR #604.
- The topic's turn headlines: Showing mechanism link rules and two-axis versioning; Showing script review, doc cleanup, and branch render glyphs; `showing.py` static byte diffs and live comparison limits; and 7 more
- Closing line of its last stretch: 🟣 **Merged.** `web-tools` [#616](https://github.com/mehrlander/web-tools/pull/616) ships the wring kit normalization, the standoff projection with `ops.py` parity, the boundary edi

**13. Tending principles**  
`improve` · Tending · 2026-10-25 · session [`1fe05867`](https://mehrlander.github.io/web-tools/pages/session.html#id=1fe05867)

- Session title: Tending Principles, Map Policy Registry, and JSON Lines Terminology
- Session summary: The session reviewed unlanded work across repositories, refined the tend skill's principles for sidestepping recommendations, and integrated a policy registry into the Map view. Work then focused on writing conventions, establishing peeve P66 against bespoke list terms and standardizing JSON Lines units across the estate. Multiple pull requests landed across home, web-tools, and web-tools-private, including policy alignment updates and automated edit policy verification via git attributes.
- The topic's turn headlines: Tending principles revamp held as a patch for web-tools #1108; skills/tend/SKILL.md: test removal and docs/policies.csv on web-tools #1108; Web-tools #1109 and #1107 merges, and the tend skill review on #1108; and 8 more
- Closing line of its last stretch: 🟢 **Ready to continue:** On your go, I'll take up home #863: the daily design in its entry, plus the fetcher and source fixes, brought to a mergeable state.

**14. Canonical vocabulary and diverges flag**  
`improve` · Budget DRS · 2026-08-17 · session [`1807bf2b`](https://mehrlander.github.io/web-tools/pages/session.html#id=1807bf2b)

- Session title: Budget Submittal Checklist Viewer and Canonical Vocabulary Audit
- Session summary: The session consolidated the Budget DRS submittal checklist into skeleton.html, replaced markdown crosswalks with checklist-arguments.csv before condensing arguments into checklist-brief.csv, and audited conflicting senses of canonical across schema designs. Changes delivered jots.csv validation, split-panel file viewing for filings and Office documents on the submittal page, and a diverges flag replacing the layer column in entities.csv. Work merged PR #460 and PR #464 in home as well as PR #444 in web-tools, leaving an explanation of the text-carriers.py name gate open for a future session.
- The topic's turn headlines: Table sidebar role badges in SCHEMA.md and app.html; Sidebar badge coverage across views and overloaded blank status; Table badge naming, manifest discrepancies, and divergence category renaming; and 13 more
- Closing line of its last stretch: none

**15. Markdown aim icon and header layout**  
`improve` · Dictation page · 2026-09-06 · session [`02760db1`](https://mehrlander.github.io/web-tools/pages/session.html#id=02760db1)

- Session title: Dictation Card Layout, Target Resolution, and Tree Pane Removal
- Session summary: The session refined the Dictation page annotation controls and card presentation, fixing multi-render painting and target resolution bugs across document types. After evaluating whether the structure tree pane duplicated general DOM inspection tools, the owner directed its complete removal from annotate.js. All layout updates, text target fixes, and pane deletions were consolidated and squash-merged to main in PR #613.
- The topic's turn headlines: Markdown annotation icons and multi-render structure rules; Annotation launcher icons and heading menus in PR #613
- Closing line of its last stretch: 🟢 **Ready to continue:** the branch is green and mergeable, so say wrap up or merge when you have looked at it. If you would rather push further first: (1) give the whole-document

**16. Authored rubric and intake files**  
`improve` · WA budget landscape · 2026-08-31 · session [`410ed5af`](https://mehrlander.github.io/web-tools/pages/session.html#id=410ed5af)

- Session title: Guidance Tabs Unnesting and Requirement Navigation
- Session summary: The session overhauled the Guidance tabs in the WA budget landscape tool by unnesting row hierarchies, replacing verbose requirement lists with badge counts and native tooltips, and migrating Appendix B items into Decision Packages. Authored markdown files were removed in favor of direct upstream links, and the `#piece=` deep link reader was implemented. All changes were consolidated and squashed into main under PR home#560.
- The topic's turn headlines: Review of authored markdown guidance and scoring rubric documentation; Removal of authored markdown files and rubric relinking on PR home#560
- Closing line of its last stretch: 🟢 **Ready to continue.** Three small things left over, none of them started:

**17. Single change containers in md-diff**  
`improve` · Other · 2026-10-29 · session [`7674990d`](https://mehrlander.github.io/web-tools/pages/session.html#id=7674990d)

- Session title: House Policies Evaluation and Call Page Refinements
- Session summary: The owner and assistant evaluated eight candidate house policies using a swipe deck and a documentation call viewer, refining the diff presentation and review controls. They redesigned change containers in md-diff, added dual book and bulb badge icons for background and proposal blurbs, and resolved styling snags. The session concluded by committing three approved policies to docs/house-policies.md and merging pull request #1159.
- The topic's turn headlines: Change container grouping for consecutive paragraphs in md-diff; Paragraph grouping in `md-diff` for call containers and PR #1159; Call page link removal and all-new container style mockups; and 1 more
- Closing line of its last stretch: 👁️‍🗨️ **Have a look:** The policy call on the branch's code: hover an all-new container to see the effect, then Keep, Discard or Note each edit.

**18. Idle session prods**  
`improve` · Waiting · 2026-10-19 · session [`406ef7d9`](https://mehrlander.github.io/web-tools/pages/session.html#id=406ef7d9)

- Session title: Tend Skill Revision and Thirteen-Session Tending Run
- Session summary: The owner and assistant investigated an errant tending instruction directing sessions to comment diffs on pull requests, resolving merge conflicts and revising `skills/tend/SKILL.md` to eliminate negations, remove rationale clauses, and drop restore-alone rules. After merging pull request #996, the assistant dispatched a tending run across thirteen sessions, distributing doc-review corrections and hook rules to resolve drift across branches. The session also progressed the Lists view across pull requests #993 and #999, inspected unmerged risk analysis work in pull request #985, and monitored a reparse harvest on home #830 before closing.
- The topic's turn headlines: Idle session assessment across ten candidates for tending prods; Budget offices harvest prod and review triage for five pending sessions; Progress check, Budget offices harvest on home #830, and session wrap-up
- Closing line of its last stretch: ⚪ **Clean exit:** nothing remains here except the optional QSR record call.

**19. Em-dash rule moved from policy to peeve**  
`improve` · Conventions and writing rules · 2026-11-18 · session [`b84d82f0`](https://mehrlander.github.io/web-tools/pages/session.html#id=b84d82f0) · status done

- Session title: Repos Lens Redesign, Navigation Fixes, and Policy Cleanup
- Session summary: The session redesigned the Repos lens, fixed tab and routing bugs, moved writing rules into peeves, and merged the work with three follow-ups open.
- The topic's turn headlines: h:dash retirement plan and peeve overlap assessment; h:dash retirement and house-policies.md line on web-tools#1353; web-tools#1353 sign-off recorded and PR readied to merge; and 1 more
- Closing line of its last stretch: 🟣 **Merged:** The Repos lens with its orbit and day chart, single-line tab rows, a working Back button, and the retirement of the two "avoid" policies are now on main.

**20. PDF inspect pinch-zoom and touch**  
`improve` · Other Web Tools pages · 2026-11-16 · session [`bebe60d7`](https://mehrlander.github.io/web-tools/pages/session.html#id=bebe60d7) · status done

- Session title: Errand Queue, Doc Sign-Off Rules, and PDF Pinch-Zoom
- Session summary: The session cleared the errand queue, refined doc-craft review rules, fixed editor undo and sign-off labelling bugs, and shipped PDF pinch-zoom with long-press selection. A doc-craft sign-off and README trim remain open.
- The topic's turn headlines: web-tools#1328 status check for phone testing and main conflicts; web-tools#1328 background on pdf-inspect mobile pinch-zoom; pdf-inspect touch model proposal for long-press selection; and 2 more
- Closing line of its last stretch: 🟣 **Merged:** `#1328` shipped pinch-zoom and long-press selection on pdf-inspect.

**21. Life journal export dates clamp**  
`fix` · Home log and blog · 2026-08-21 · session [`dff2f7cd`](https://mehrlander.github.io/web-tools/pages/session.html#id=dff2f7cd)

- Session title: Fix Life Journal Dates From ChatGPT Export Timestamps
- Session summary: The owner investigated incorrect dates in the life journal caused by backfilled timestamps from ChatGPT exports. The assistant modified tools/life_evidence.py to clamp timestamps to the first message date and relocated affected entries. Pull request #82 was finalized and squashed into main as commit 13973dd.
- The topic's turn headlines: Life journal date bug traced to export stamps and patched in PR #82; PR #82 merged to main to fix life journal timestamp handling
- Closing line of its last stretch: 🟣 **Merged:** the life journal, the machine summaries, and the harvester agree on chat dates; the export snapshot is unedited and its `SCHEMA.md` records why.

**22. Stale guidance crosswalk comments**  
`fix` · Conventions and writing rules · 2026-08-28 · session [`a7f9d31b`](https://mehrlander.github.io/web-tools/pages/session.html#id=a7f9d31b)

- Session title: Workbook Viewer Mount Contract and Crosswalk Comments
- Session summary: The owner and assistant investigated workbook viewer polling issues in submittal.html and cleaned up stale guidance crosswalk comments. They established a show() readiness contract in web-tools with behavioral tests, updated home to eliminate polling waits, and fixed a workbook deck door. Changes were verified and merged across web-tools#538 and home#535 alongside a jsDelivr cache purge.
- The topic's turn headlines: Guidance crosswalk comments and viewer readiness contract investigation
- Closing line of its last stretch: 🟢 **Ready to continue.** Say "go" for all, or a subset:

**23. Pages-shots public sibling guard**  
`fix` · Pages gallery · 2026-11-23 · session [`e4921c89`](https://mehrlander.github.io/web-tools/pages/session.html#id=e4921c89) · status done

- Session title: Pages-Shots Public Guard and Private Screenshot Store
- Session summary: The session guarded pages-shots against leaking private siblings, audited historical images, and moved screenshots to web-tools-private, merging all three pull requests.
- The topic's turn headlines: pages-shots.mjs guard, thumbnail history audit, and PR #1429
- Closing line of its last stretch: ⚖️ **Choice needed:** Rewrite history to remove the old compactions thumbnails, or leave history alone and merge #1429? Recommended: leave it and merge, because the one serious ser

**24. Gemini summary reliability**  
`fix` · Gemini daemon and errands · 2026-11-16 · session [`75c6b9a8d51a9336`](https://mehrlander.github.io/web-tools/pages/session.html#id=75c6b9a8d51a9336) · status done

- Session title: CodePen Captures, Pen Field Guide, and Gemini Worker Reliability
- Session summary: The session checked repository sync, captured 528 CodePens into The Pen Field Guide, and fixed Antigravity worker authentication and summary reliability; the guide PR and daemon reload remain open.
- The topic's turn headlines: Overnight worker authentication and errand queue health; PR 196 summary and worker reliability fixes
- Closing line of its last stretch: 🟣 **Merged:** The reliability repairs are on `main`.

**25. Wide table horizontal scroll**  
`fix` · Session page · 2026-08-09 · session [`48b162a6`](https://mehrlander.github.io/web-tools/pages/session.html#id=48b162a6)

- Session title: Session Outline View and Local Runner Spike
- Session summary: The session built an export picker on the session page and expanded it into an outline view with inline turn expansion, role styling, and card deck scrolling fixes. It also investigated triggering local jobs via Dispatch and documented execution environments in a self-hosted runner spike. All session page and render enhancements were merged to main in pull request #384.
- The topic's turn headlines: Table horizontal scroll wrapper in chat-render.js
- Closing line of its last stretch: ⚪ **Natural stopping point.**

**26. Shallow clone guidance in in-flight skill**  
`fix` · Portable plugin and skills · 2026-09-10 · session [`5e310f92`](https://mehrlander.github.io/web-tools/pages/session.html#id=5e310f92)

- Session title: Surfacing Course Split and In-Flight Shallow Clone Guidance
- Session summary: The owner and assistant investigated surplus closing states from CI churn, splitting docs/SURFACING.md to create a separate lifecycle course and adding surplus tracking to search.py. They reconciled shallow clone detection across in-flight.py and in-flight/SKILL.md, cleaning up stale branches and tasks. All changes landed across web-tools#646, home#628, and web-tools-private#52.
- The topic's turn headlines: Wrap verification and in-flight/SKILL.md merge blocker; in-flight/SKILL.md draft text and statistical fortnight baseline; in-flight/SKILL.md update and three-repo merge completion
- Closing line of its last stretch: ⚫ **Done:** web-tools#646, home#628 and web-tools-private#52 are all merged, subscriptions closed, the check-in routine deleted, and the two follow-ups filed on main.

**27. Source manifest untracked PDF handling**  
`fix` · Docs and registries · 2026-09-04 · session [`9be96ead`](https://mehrlander.github.io/web-tools/pages/session.html#id=9be96ead)

- Session title: Scaling Budget DRS Charts and Source Manifest PDF Cache Handling
- Session summary: The owner improved the Funding view chart in budget-drs by adding dynamic frame scaling in PR home#577, which was merged after resolving conflicts. An aside examined unifying drag splitters across budget-drs before returning to the main task. When verification failed on source manifests due to cached PDFs, the assistant investigated fixes until discovering PR #578 had already resolved the builder issue, leaving ACFR PDF storage options open.
- The topic's turn headlines: Source manifest builder root-cause assessment and fix options; Cold summary of the source manifest builder issue; Alignment check with ongoing ACFR work and flapping risk; and 2 more
- Closing line of its last stretch: 🟢 **Ready to continue.** Go for the cheap tier and I will draft it against your Benefits branch rather than a branch of my own, since it lands in `pages/manifest.json` and the two

**28. Budget DRS build defect fixes**  
`fix` · Budget DRS · 2026-09-05 · session [`35739385`](https://mehrlander.github.io/web-tools/pages/session.html#id=35739385)

- Session title: Prose Claim Census Pipeline and Documentation Drift Fixes
- Session summary: The owner and assistant ran a four-stage census pipeline across 247 documentation files in home and web-tools to detect prose drift and measure claim recall. After optimizing execution costs and surviving usage resets, they committed the pipeline tooling to projects/doc-audit/fact-census/ in home PR #599. They also resolved build defects surfaced in Budget DRS scripts and corrected drift across studies READMEs and registry contracts in web-tools PR #624 before merging both pull requests.
- The topic's turn headlines: PR #599 six budget-drs defects resolved on branch; PR #599 test suite repairs and gate-2 code-span evaluation
- Closing line of its last stretch: ⚪ **Clean exit.** The census, its instrument, the six defects, the four verify-suite repairs and the gate-2 finding are all on the branch; it is mergeable with no conflicts and the

**29. Orphan detection in shortcut tools**  
`fix` · Shortcuts · 2026-08-26 · session [`d0aaedcc`](https://mehrlander.github.io/web-tools/pages/session.html#id=d0aaedcc)

- Session title: Double Back Tap Revisions and Sheet Web Views
- Session summary: The session overhauled iOS shortcuts on branch PR #22, replacing legacy file helpers with Describe-Input and moving Dictate into modal web view sheets. It also defined the orange Needs you closing state in SURFACING.md on web-tools PR #514 and improved orphan detection in shortcut-tools tooling on PR #23. Both PR #22, PR #23, and web-tools PR #514 merged into main, while an experimental Ask Grok integration was discarded.
- The topic's turn headlines: shortcut-tools orphan pruning and PR #23
- Closing line of its last stretch: ⚪ **Clean exit: the pruning gap is assessed, fixed, and gated.** [#23](https://github.com/mehrlander/shortcut-tools/pull/23) is a draft with green tests and nothing open in it. Say

**30. Tend skill diff comments instruction**  
`fix` · Tending · 2026-10-19 · session [`406ef7d9`](https://mehrlander.github.io/web-tools/pages/session.html#id=406ef7d9)

- Session title: Tend Skill Revision and Thirteen-Session Tending Run
- Session summary: The owner and assistant investigated an errant tending instruction directing sessions to comment diffs on pull requests, resolving merge conflicts and revising `skills/tend/SKILL.md` to eliminate negations, remove rationale clauses, and drop restore-alone rules. After merging pull request #996, the assistant dispatched a tending run across thirteen sessions, distributing doc-review corrections and hook rules to resolve drift across branches. The session also progressed the Lists view across pull requests #993 and #999, inspected unmerged risk analysis work in pull request #985, and monitored a reparse harvest on home #830 before closing.
- The topic's turn headlines: Tending process assessment and pull requests #994 and #995; Pull requests ready to merge across four sessions; Status of landed pull requests and tending process additions; and 5 more
- Closing line of its last stretch: ✴️ **Needs you:** Send the run to those 13 sessions with the lines shown? Reply "send" here, or name a session or line to change.

**31. Budget-drs submittal package status**  
`explore` · Budget DRS · 2026-09-10 · session [`ae445da7`](https://mehrlander.github.io/web-tools/pages/session.html#id=ae445da7)

- Session title: CORE PAM Reappropriation and Budget Submission Review
- Session summary: The session audited budget-drs submittal packages, updated CORE Portals fixes, and reconciled figures for CORE PAM into PR #632. Work focused on restructuring CORE PAM carry-forward and project completion narratives, designing an object breakout table with orientation toggles, and fixing bill tab test hangs. PR #632 merged to main with 31 blocking issues and unresolved Historical Funding FTE details cataloged for follow-up.
- The topic's turn headlines: Budget-drs submittal status and open items review across registers
- Closing line of its last stretch: 🟡 **Pending:** Waiting on your clarifications against the 22 loops and the fix list. Nothing changed on the branch.

**32. Playwright session closure approval**  
`explore` · Environment and hooks · 2026-11-09 · session [`d1c4f59c5f15e36f`](https://mehrlander.github.io/web-tools/pages/session.html#id=d1c4f59c5f15e36f)

- Session title: Approval Review for Closing Playwright Browser Session
- Session summary: The owner submitted a Codex agent history delta requesting review to close an isolated Playwright browser session. The assistant assessed the command as low risk with high authorization and approved the closure.
- The topic's turn headlines: Playwright session closure approval for calendar preview verification
- Closing line of its last stretch: none

**33. UI codebook jobs hierarchy**  
`explore` · Docs and registries · 2026-10-22 · session [`51652025`](https://mehrlander.github.io/web-tools/pages/session.html#id=51652025)

- Session title: Review Form Patterns and Text Proposal Updates
- Session summary: The session standardized review forms across the estate and cleared outstanding documentation edits from text proposals. The owner and assistant classified pages using job tags instead of a rigid hierarchy, updating both the codebook and the forms documentation. All six session pull requests merged into main across home, web-tools, and shortcut-tools, including the forms pull requests and the documentation updates, leaving no unfinished work.
- The topic's turn headlines: Job hierarchy proposal for page forms across PR #1060 and home #858; Job tags to replace occasion on PR #1060 and home PR #858
- Closing line of its last stretch: 🟢 **Ready to continue:** I'll replace occasion with job tags on the #1060 and #858 branches, recode every page, rewrite the README as the forms list by job, and bring you the wordi

**34. Usage reset time**  
`explore` · Other · 2026-11-29 · session [`c516d10d`](https://mehrlander.github.io/web-tools/pages/session.html#id=c516d10d) · status done

- Session title: Usage Reset Time Check
- Session summary: The session checked when usage had reset from rate-limit records, confirming the weekly rollover on Saturday at 5:00pm Pacific and 1% current usage.
- The topic's turn headlines: Usage reset timing from session rate-limit records; Weekly usage reset timing confirmed through December 5
- Closing line of its last stretch: ⚪ **Standing by:** Nothing else is open in this session.

**35. Shell parameter and chrome naming**  
`explore` · App shell · 2026-08-14 · session [`5f09f94e`](https://mehrlander.github.io/web-tools/pages/session.html#id=5f09f94e)

- Session title: Central File Viewer, Nav-Repo Retirement, and Shell Redesign
- Session summary: The session rebuilt the Search view into a central scoped file browser with reader support (PR #418), retired the legacy nav-repo page alongside file size additions (PR #424), and removed manifest migration fallbacks (PR #425). Prompted by undefined jargon in an assessment, the owner and assistant ran a reader comprehension survey and terminology audit across documentation and SNAGS.md. The session concluded by designing a plan to replace the overloaded shell parameter with separate header and sidebar controls, merging PR #425 while leaving the status of an unapproved shell retirement tracker task open.
- The topic's turn headlines: Show-repo shell scope across URL parameters and window.__shell; Shell replacement strategy and four-sense breakdown; App-chrome evaluation and existing style guide definitions; and 7 more
- Closing line of its last stretch: 🟡 **Decision needed.** Say the word and I will revert `d41aecc`. Or, if you want the task kept, say so and I will leave it and stop treating a blanket "proceed" as assent for the n

**36. ButtonsLinks tool definition**  
`explore` · WPS · 2026-10-31 · session [`d56a08b2`](https://mehrlander.github.io/web-tools/pages/session.html#id=d56a08b2)

- Session title: PowerShell Outpost Adoption Model and UI
- Session summary: The session modernized the Links ISE vertical tool, removed its reload button, and moved form launches out of process in home PR #913. It also redesigned Web Tools Outpost tab navigation, created the outposts mark, and built a procedure-level adoption lifecycle across web-tools PR #1181 and PR #1205. All pull requests merged successfully after doc-call reviews and OUTPOST.md documentation updates.
- The topic's turn headlines: ButtonsLinks tool definitions in home and chat-histories; ButtonsLinks.ps1 comparison against the home repository copy; ButtonsLinks.ps1 reload button sizing adjustment; and 1 more
- Closing line of its last stretch: 🔵 **How do I remove the refresh button?** Delete the button from the XAML and delete the `_btnRefresh.Click` line in the C#, or the tool won't compile. To make a single edit instea

**37. CORE PAM decision package scripts**  
`explore` · Session records and topics · 2026-09-10 · session [`bd517c72`](https://mehrlander.github.io/web-tools/pages/session.html#id=bd517c72)

- Session title: Locating Uncommitted CORE PAM PowerShell Scripts
- Session summary: The owner investigated whether recent PowerShell scripts for CORE PAM decision package tables had been committed to the repository. The assistant located the scripts within a prior session archive and provided the link to the original Claude Code web session. Script recovery to the repository was left open.
- The topic's turn headlines: CORE PAM PowerShell scripts located in archive after omitted repository commit; Claude Code web session link provided for CORE PAM script recovery
- Closing line of its last stretch: 🟢 **Ready to continue:** the offer from the last turn stands, to recover `New-CorePamSheet.ps1` and the console version onto the branch.

**38. Proposals mode for documentation diffs**  
`explore` · Proposals · 2026-09-19 · session [`87617fa7`](https://mehrlander.github.io/web-tools/pages/session.html#id=87617fa7)

- Session title: Automatic Activity View Cache Refresh on Main
- Session summary: The owner and the assistant configured an automated GitHub Actions workflow to refresh the Activity view cache upon merging to main, while also exploring documentation proposal presentation tools. The team selected a joystick glyph (🕹️) for the approval closing state in surfacing conventions, and the owner configured a classic personal access token secret to grant cross-repository estate permissions. Web-tools pull requests #731 and #738 merged alongside commit 89e8572 updating surfacing documentation, successfully running the crawler to populate state/activity.json while leaving the approval verdict on three prose paragraphs open.
- The topic's turn headlines: Documentation proposals mechanism and viewer mode in PR #724; Documentation proposals review page using md-diff; Rendered document page screenshot review; and 4 more
- Closing line of its last stretch: 🟡 **Pending:** the verdict on the three paragraphs, and the two token secrets.

**39. CFL adjustments for CL FT and RDX**  
`explore` · WA budget landscape · 2026-11-03 · session [`b2cdc8ac`](https://mehrlander.github.io/web-tools/pages/session.html#id=b2cdc8ac)

- Session title: Budget DRS Item Backstories, Documentation Trimming, and Route Retention
- Session summary: Researched carry-forward level adjustments for CL FT and RDX, then prototyped and shipped interactive item backstories with footnotes and Excel tables in Budget DRS via home#928. Audited and trimmed documentation across view and item-page READMEs, built deck links for user call review, and implemented address route tracking across web-tools#1263 and home#954.
- The topic's turn headlines: CFL adjustments for CL FT (-$36K) and CL RDX (+$739K); Evidence images and draft email for FT Object J and RDX adjustments; Draft email shortened to two sentences with source document exhibits; and 21 more
- Closing line of its last stretch: 🔵 **Does the summary hold up?** Yes, it's accurate. It would gain from three points: TAP's step-up was also left unscaled, so the CFL applied DRS's out-year changes at face value g

**40. SEIU 775 Secure Retirement Trust slides**  
`explore` · Pension landscape · 2026-10-28 · session [`227025b9`](https://mehrlander.github.io/web-tools/pages/session.html#id=227025b9)

- Session title: SEIU 775 Secure Retirement Trust Board View in Budget DRS
- Session summary: After analyzing SEIU 775 Secure Retirement Trust meeting slides covering ERISA fee disclosures and custodian transition considerations, the owner requested a new meeting tracking view in Budget DRS. The assistant added a Diligent navigation link to `app.html`, created `projects/srt-board/` with a dual-lane timeline for board and committee meetings, and curated categorized reference links. Both `chat-histories#106` and `home#886` merged to main to ship the board page and committee search records, while filing a home chron entry remained open for after the meeting.
- The topic's turn headlines: SEIU 775 Secure Retirement Trust board archive search; SEIU 775 SRT slides on unclaimed benefits and Graceland admission; SEIU 775 SRT slide on Empower acquisition of Milliman; and 1 more
- Closing line of its last stretch: 🟢 **Ready to continue:** After the meeting, I can file all four slides, the plan-document findings and your notes as one dated chron entry in home.
## Mechanical counts across all 3,488 topics

Each rule is a regular expression or a token test applied to the topic name as Gemini wrote it, after any corrections the poller applied. A name can meet several rules. The patterns are the ones in `topics_q24.py`, under `RULES`.

| Rule | Exactly what is counted | Topics | Share | Examples |
| --- | --- | ---: | ---: | --- |
| File name | a token ending in a dot and one of md, mjs, js, ts, py, html, json, jsonl, csv, sh, ps1, psm1, yml, yaml, css, svg, txt, xlsx, docx, pdf, png, toml, bas, vba, ics (case-insensitive) | 84 | 2.4% | CONSTELLATION.md compact recast; Owner quotes in docs/policies.csv; Manager.md read-only premise contradiction |
| Slash path | any run of non-space characters containing `/` | 15 | 0.4% | Claims ladder in artifacts/b; Now/Usage validation call approvals |
| Pull request or issue number | `#` followed by digits, or `PR` with a number | 21 | 0.6% | Ideas from PR #1123; Parallel session coordination on fun#8 |
| Session short id | a standalone run of eight lowercase hex characters | 3 | 0.1% | Work division with session 1fe05867 |
| Code characters | an underscore, backtick or `=`, a dot between two word characters, `--` or `()` | 118 | 3.4% | Plan_Shares Power Query; Chromium fallback in chromium.mjs |
| **Any of the five rows above** | the union: the name cites a file, path, number, session or code token | **152** | **4.4%** | |
| Internal capital | a word with a lowercase letter followed by an uppercase one | 121 | 3.5% | New-OsaGrowthWorkbook script; jsDelivr combine bundle resolution |
| All-caps token | two or more capitals together, optionally followed by digits and an `s` | 650 | 18.6% | CORE PAM sheet layout; UI codebook dimensions and facets |
| Capitalized after the first word | any word after the first that begins with a capital letter | 924 | 26.5% | Image redaction in Stage; Web Tools fan-out review |
| Hyphenated compound | two word runs joined by `-` | 691 | 19.8% | Test-selection savings measurement |
| House glossary term | the name contains a term or variant from web-tools [`docs/glossary/terms.csv`](../../../../docs/glossary/terms.csv) (22 terms), with an optional plural `s` | 396 | 11.4% | Closing state dot markers on turns; Walkthrough look link for draft PRs |
| Glossary term marked not general | as above, for a term whose `general` column is `no` | 76 | 2.2% | |

Name length, in words split on spaces:

| Words | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Topics | 42 | 389 | 1,024 | 1,225 | 691 | 113 | 4 |

So 431 topics (12.4%) have three words or fewer, and 2,940 (84.3%) have four to six.

The capitalized tokens that occur most often after a name's first word, which mark where a capital is a product, place or acronym rather than a coinage: DRS 129, Map 54, Budget 39, PR 26, README 22, PAM 21, Tools 18, Activity 17, Lab 17, CSV 17, FAB 15, UI 14, Sessions 13, Gemini 13. The glossary terms found most: card 60, list 51, program 48, panel 40, form 35, registry 30, toss 29, inquiry 29.

## What these counts cannot say

- "A coined term not in plain English" has no mechanical test here: no English word list is installed in this environment, so it is not counted. The capital, hyphen and glossary rows stand in for it, and each over-counts in its own way: "Budget DRS" is an area name, not a coinage, and "web-tools" is a repository, not a compound.
- The glossary holds 22 terms, so a house coinage outside it is caught only if it carries a capital, a hyphen or a code character.
- [codebook.md](codebook.md) counts 97 file-citing names over 4,126 stretches with its own extension list; this file counts 84 over 3,488 topics. The difference is the unit and the list, and neither figure is the other's correction.
