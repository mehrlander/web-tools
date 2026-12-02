# Topics by kind and area, for question 1

Read 2026-12-02 from web-tools-private `background:state/session-topics.json` (rollup version 3, 1,200 sessions from 2026-07-29 to 2026-12-02, 4,126 topics). Counts only; whether these are the right dimensions is the owner's ruling.

## Kind

Gemini gives each topic one of four kinds. The newest non-minor examples:

| Kind | Topics | Examples |
| --- | ---: | --- |
| `improve` | 1,485 | Proposals view retirement; Doc-route open PR check; Inquiries walkthrough and tending |
| `new` | 1,356 | Calls panel and badge in Inquiries; PreToolUse merge gate hook; Draft status for inquiry records |
| `explore` | 928 | Claude.ai sidebar vs Gemini topic titles; Search standing session test; Repository-container reorganization status |
| `fix` | 357 | Poller stall and scratch clone bloat; Inquiries chip counts; Runaway Git and Atlas memory leak |

424 topics are marked `minor`.

## Area

The area comes from the closed list in [`sessions/tools/topic-areas.csv`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/topic-areas.csv) (48 areas). Each row: topics in that area, split by kind, and the newest non-minor example.

| Area | Topics | new | improve | fix | explore | Example |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Budget DRS | 828 | 286 | 338 | 52 | 152 | Bill Compare Tool appendix in Budget DRS |
| Docs and registries | 272 | 59 | 123 | 12 | 78 | Doc holding PRs moved to folder branches |
| Conventions and writing rules | 260 | 60 | 121 | 11 | 68 | Pre-triage vs planning terminology |
| Other Web Tools pages | 208 | 96 | 68 | 20 | 24 | Shortcut errand page replacing inquiry |
| Portable plugin and skills | 207 | 71 | 71 | 11 | 54 | Default skill convention read path |
| Map view | 182 | 64 | 69 | 11 | 38 | Program links on Map view Agents tab |
| Session records and topics | 173 | 63 | 42 | 17 | 51 | Claude.ai sidebar vs Gemini topic titles |
| Other | 173 | 51 | 31 | 12 | 79 | Calls panel and badge in Inquiries |
| Environment and hooks | 170 | 37 | 45 | 23 | 65 | PreToolUse merge gate hook |
| App shell | 151 | 39 | 72 | 18 | 22 | Programs tab in Activity |
| Shortcuts | 132 | 59 | 34 | 17 | 22 | Codex thread links on iPhone and web |
| WA budget landscape | 104 | 41 | 26 | 8 | 29 | Bill Compare Tool 2.0 review and study |
| Gemini daemon and errands | 100 | 33 | 22 | 15 | 30 | Poller stall and scratch clone bloat |
| Sessions view | 86 | 20 | 40 | 8 | 18 | Standing WebTools session review |
| Session page | 78 | 30 | 23 | 14 | 11 | Split-screen session companion |
| Stage | 72 | 31 | 25 | 7 | 9 | Stage claims feature ladder |
| Text instruments | 71 | 34 | 18 | 5 | 14 | Sidecar prompt cleanup experiment |
| Toss render | 70 | 21 | 21 | 20 | 8 | Viewer header repo mark and relative path |
| Tending | 55 | 4 | 35 | 2 | 14 | Tending pass on idle sessions |
| Trackers | 53 | 15 | 25 | 1 | 12 | Testing efficiency inquiry and PRs |
| Proposals | 52 | 9 | 26 | 7 | 10 | Proposals view retirement |
| Repos view | 50 | 9 | 21 | 9 | 11 | Safety-warning readings setup and UI checks |
| WPS | 49 | 19 | 10 | 6 | 14 | PowerShell progress and unlanded work |
| Search and Files | 49 | 14 | 22 | 6 | 7 | Search standing session test |
| Doc audit | 47 | 21 | 15 | 1 | 10 | Atomic document sets survey |
| Dictation page | 46 | 14 | 24 | 4 | 4 | Dictate editor list-item undo bug |
| Workbooks | 41 | 14 | 10 | 4 | 13 | Excel AutoRecovered comparison in PowerShell |
| Lists view | 34 | 11 | 14 | 6 | 3 | Jot and Snag mobile bottom gap |
| Branch page | 31 | 10 | 11 | 5 | 5 | Look row description in branch.md |
| State view | 29 | 15 | 8 | 5 | 1 | Compact combined usage layout |
| Strategic writing | 29 | 22 | 5 | 0 | 2 | Program planning review for Sessions |
| Branches view | 26 | 6 | 12 | 4 | 4 | Branch activity improvements |
| Pension landscape | 26 | 14 | 3 | 0 | 9 | Sourced row promotion and wave audits |
| Home log and blog | 24 | 17 | 1 | 1 | 5 | CodePen content capture status |
| Project view | 20 | 5 | 10 | 2 | 3 | Skills, Agents, Context areas split |
| Local models | 19 | 9 | 1 | 4 | 5 | Local vision models for image notes |
| Policy tree | 17 | 7 | 7 | 0 | 3 | Policy-tree project retirement |
| Term migration | 17 | 2 | 13 | 0 | 2 | UI-terms worker proposal |
| Surfacer | 15 | 2 | 6 | 0 | 7 | FlowingData and sentdex feed additions |
| Pages gallery | 15 | 6 | 2 | 2 | 5 | Pages-shots public sibling guard |
| Waiting | 13 | 4 | 7 | 0 | 2 | Waiting view documentation calls support |
| Bills | 11 | 6 | 3 | 1 | 1 | Bill Comparison Tool suite run |
| Config | 7 | 2 | 2 | 2 | 1 | Gh project configuration check |
| Tools gallery | 5 | 3 | 1 | 0 | 1 | Estate page catalog in Tools |
| Atlas | 3 | 0 | 1 | 1 | 1 | Runaway Git and Atlas memory leak |
| Writes view | 3 | 1 | 0 | 2 | 0 | User-call frontmatter blocks |
| Chats view | 3 | 0 | 1 | 1 | 1 | Panel tooltip gutter and fill bounds |

## Mechanical counts bearing on questions 2, 3 and 6

- **Names that cite a file** (a word ending `.md`, `.js`, `.py`, `.html`, `.json`, `.csv` and the like): 97 of 4,126.
- **Name length:** 4 to 6 words for 3,448 topics; 2 or 3 words for 546.
- **The same name in more than one place:** 512 names, compared case-insensitively, occur on two or more topics; the most repeated is "Monthly budget data pipeline", 9 times. Whether those are one thread is question 3.
- **Status (format 7 only):** 274 of the 1,200 companions carry `topic_status`: 472 topics done, 316 open, 6 dropped. The other 926 companions are format 6 and carry none, so the Open filter sees only the newest quarter of sessions.
