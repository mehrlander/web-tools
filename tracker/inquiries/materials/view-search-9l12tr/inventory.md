# Search by view, for the Questions

Read 2026-12-02 at `main` 9afb128e7 (no change to `app/index.html` or `lib/alpineComponents/` through c7ac9f094). One row per view, and per tab where a view's tabs hold different content.

## How each column was read

- **Pattern:** the `data-pattern` values visible on the rendered view, besides the shell's own `host`, checked against the markup. "undeclared" means the main region carries none. A value in parentheses is nested inside the main region rather than declared on it. Vocabulary: [`data/ui-units/codes.csv`](../../../../data/ui-units/codes.csv), `body` axis.
- **Search today:** *filter* is a `data-find-input` box; *find* is a view's own highlight-and-scroll find; *query* is a box that runs a search and lists results.
- **Hoists:** "yes" where the box sits in a `data-find-hoist` container and a `data-slot="frame:search"` label, so the header magnifier (`findPill()` in [`app/index.html`](../../../../app/index.html)) drives it.
- **Ctrl+F:** measured headless at 1280x700 with `npm run -s shot -- app/index.html --query … --wait 10000 --eval …`, dispatching a cancelable Ctrl+F keydown on `window` and reading the focus 600 ms later. *pill* means the key was taken and focus went to the find pill's box; *box* means it went to the view's own box; *browser* means the key was not taken. The renderer has no token. Where a scenario in `node/render/scenarios/` seeds a signed-in pane, the run used it, and the row says which. "token-gated" marks a view that rendered signed out with no scenario to seed it; its Ctrl+F result is still a real measurement of the signed-out page, and its pattern comes from the markup.
- **Refresh:** a control on the view that re-reads its data, and what it re-reads. "age pill" is the Activity row's cache-age button, which opens that cache's row on the State pane, where Refresh runs the crawl.
- **Implied (A):** the kind Question 1's option (A) assigns: list, card grid, list and detail, linked list and swiper, or grid → filter; document → find; a search page → query; anything else (figure, fields, tool, host) → none.
- **Gap:** where today's kind differs from the implied one. *no filter*, *no find*, *unreachable* (a box exists but neither Ctrl+F nor the magnifier reaches it), *differs* (a different kind is present), *undeclared* (no pattern, so (A) assigns nothing).

## Views

| View (tab) | Address | Pattern | Search today | Hoists | Ctrl+F | Refresh | Implied (A) | Gap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Overview (repo landing) | `?repo=owner/name` | document | none | no | browser | none | find | no find |
| Pages | `?view=pages` | card-grid | filter «Pages by name, title or note» | yes | pill | none | filter | |
| Atlas | `?view=atlas` | figure (framed page) | none | no | browser | none | none | |
| Config | `?view=config` | tool | filter «filter keys», in a reference panel that starts closed | no | browser | none | none | differs |
| Files | `?view=files` | linked-swiper | none | no | browser | none | filter | no filter |
| Project, Overview | `?view=project&project=<path>&tab=overview` | document | none | no | browser | none | find | no find |
| Project, App | `…&tab=app` | host (code) | none | no | not measured: the measured folder declares no landing | none | none | |
| Project, Outpost | `…&tab=outpost` | list-detail (code, `powershell-outpost-view.js`) | none | no | not measured: no outpost declared | Reload (the outpost manifest) | filter | no filter |
| Project, Board | `…&tab=board` | list (code) | none | no | browser | none | filter | no filter |
| Project, Pages | `…&tab=pages` | card-grid | none | no | browser | none | filter | no filter |
| Project, Files | `…&tab=files` | linked-swiper | none | no | browser | none | filter | no filter |
| Project, Docs | `…&tab=docs` | list-detail | filter «Docs by path» | yes | pill | none | filter | |
| Repos | `?view=repos` | card-grid | none | no | browser (seeded: `repos-abandoned-badge.mjs`) | age pill: repo configs | filter | no filter |
| Stage | `?view=stage` | tool | none | no | browser | Refresh (rebuild the bundle); Refresh recent | none | |
| Stage, errands | `?view=stage&tab=errands` | tool, list-detail | none | no | browser | as Stage | filter | no filter |
| Tools | `?view=tools` | list-detail | none | no | browser | none | filter | no filter |
| Search | `?view=search` | list-detail | query «Search this repo…», one box for the Names, Contents, Sessions and Chats lanes | no | box | Refresh caches (forgets fetched trees, session records and chat shards) | query | |
| Activity, Sessions (List) | `?view=sessions` | list (seeded) | filter, the Activity box «Sessions by ask, branch or file»; Enter runs a session search | yes | pill (also seeded: `estate-sessions.mjs`) | age pill: "check both now" re-reads the sessions and activity caches | filter | |
| Activity, Sessions (Table, Repos, Counts, Topics, Programs) | `?view=sessions&tab=table` (and `repos`, `counts`, `topics`, `programs`) | undeclared | filter, same box | yes | pill on all five | as List | | undeclared (5) |
| Activity, Branches | `?view=branches` | list | filter «Branches by name, commit or PR» | yes | pill | age pill: branches | filter | |
| Activity, Local work | `?view=local` | undeclared | filter, the Activity box with the generic placeholder «Search activity» | yes | pill (also seeded: `local-work.mjs`) | Read latest (the observation) | | undeclared |
| Activity, Writes | `?view=writes` | list (code) | filter «Commits by message, repo or SHA» | yes | pill | none of its own | filter | |
| Activity, Chats | `?view=chats` | list (code) | filter «Chats by title, summary or tag» | yes | pill | retry, on a failed read only | filter | |
| Activity, Compactions | `?view=compactions` | list | none (the Activity box's slot is off here) | no | browser | none | filter | no filter |
| Activity, Walkthroughs | `?view=looks` | list (code) | none (slot off) | no | browser | none | filter | no filter |
| Activity, Inquiries | `?view=inquiries` | undeclared (a list beside the reader) | filter «Inquiries by word», hidden: its label has no `frame:search` slot, so the pane's hoist class hides it and the pill does not find it | no | browser | Read the records again | | unreachable; undeclared |
| Activity, Usage | `?view=usage` | figure | none (slot off) | no | browser (also seeded: `usage-view.mjs`) | Read the usage files again | none | |
| Activity, State | `?view=state` | list (code) | none (slot off) | no | browser (also seeded: `state-view.mjs`) | per cache row and per group (runs the crawl); Re-read the ages; Reload (hard refresh); GraphQL query | filter | no filter |
| Activity, Traffic | `?view=traffic` | undeclared | none (slot off) | no | browser | none (reads memory) | | undeclared |
| Activity, Tending | `?view=tending` | list (code) | none | no | browser | Reload findings | filter | no filter |
| Lists, To-do | `?view=lists` | list (seeded) | none | no | browser (seeded: `estate-lists.mjs`) | none | filter | no filter |
| Lists, Jot | `?view=lists&tab=jot` | list-detail (code) | none | no | browser (seeded: `estate-jots.mjs`) | none | filter | no filter |
| Lists, Pin | `?view=lists&tab=pin` | list (code) | none | no | browser (seeded: `estate-pins.mjs`) | none | filter | no filter |
| Lists, Snag | `?view=lists&tab=snag` | list-detail | none | no | browser (seeded: `estate-snags.mjs`) | none | filter | no filter |
| Lists, Ping | `?view=lists&tab=ping` | list (code) | none | no | browser; token-gated | none ("Check" pings the daemon) | filter | no filter |
| Lists, Note | `?view=lists&tab=note` | list-detail (code) | none | no | browser; token-gated | none | filter | no filter |
| Lists, a created list | `?view=lists&tab=<file>` | list (code) | none | no | browser (seeded: `estate-lists.mjs` shows Aphorisms) | none | filter | no filter |
| Calls, Docs | `?view=calls` | linked-swiper, list | none | no | browser (seeded: `calls-docs.mjs`) | Read the calls again; Read check runs | filter | no filter |
| Calls, Decisions / Merges / Other | `?view=calls&tab=decision` (`merge`, `other`) | linked-swiper (code) | none | no | browser; token-gated | none | filter | no filter (3) |
| Program, any tab (Areas, Measures, Changes, Tasks, Notes) | `?view=program&program=<name>&tab=areas` | undeclared main; (card-grid) inside an area tile's gallery; (list) in the side rail | none | no | browser on all five, program `content` | Read again (re-reads the program) | | undeclared (5) |
| Program `sessions` | `?view=program&program=sessions` | as above | query «Find a session: words, id, link or sha» (web-tools#1704) | no | box (also seeded: `app-program-search.mjs`) | Read again | | undeclared; a query where no pattern says so |
| Public browse | `?view=public` | list-detail | filter «Files by path» | yes | pill | none | filter | |
| This browser, Token | `?view=here` | undeclared | none | no | browser | none | | undeclared |
| This browser, Stored | `?view=here&tab=stored` | linked-swiper | none | no | browser | Refresh (re-reads this origin's storage) | filter | no filter |
| This browser, Page | `?view=here&tab=page` | | | | not measured: appears only in a courier popup | | | |
| App view | `?app=<slug>` | host | the framed page's own | no | not measured | none | none | |

## Map tabs

All Map tabs hoist their box when they have one; Ctrl+F was measured on each. The Map has no view-wide refresh.

| Tab | Address | Pattern | Search today | Ctrl+F | Refresh | Implied (A) | Gap |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Overview (contents) | `?view=map&tab=overview` | undeclared | filter «Tabs by name, or a file they read» | pill | none | | undeclared |
| Aims | `…&tab=aims` | fields | none | browser | none | none | |
| Programs | `…&tab=programs` | list | none | browser | Refresh (workspace declarations) | filter | no filter |
| Icons | `…&tab=icons` | undeclared | filter «Icons by name or glyph» | pill | none | | undeclared |
| Reach | `…&tab=reach` | undeclared (a graph) | none | browser | none | | undeclared |
| Projects | `…&tab=projects` | list | filter «Projects by name, path or repo» | pill | Refresh (workspace declarations) | filter | |
| Distribution | `…&tab=distribution` | list | filter «Artifacts by title, path or command» | pill | none | filter | |
| Outposts | `…&tab=outposts` | card-grid | none | browser | none | filter | no filter |
| Research | `…&tab=research` | undeclared | filter «Research by title, path, repo or status» | pill | Refresh (workspace declarations) | | undeclared |
| Exploration | `…&tab=exploration` | undeclared | filter, Research's box | pill | as Research | | undeclared |
| Harness (Automation) | `…&tab=harness` | list | none | browser | none | filter | no filter |
| Tools | `…&tab=tools` | undeclared | filter «Tools by name or text» («Limits…» on Limits) | pill | none | | undeclared |
| Set | `…&tab=set` | undeclared | none | browser | none | | undeclared |
| Tests | `…&tab=tests` | list | none | browser | Refresh (test execution); Refresh (test observations) | filter | no filter |
| Skills | `…&tab=skills` | card-grid | filter «Skills by name or trigger text» | pill | none | filter | |
| Agents | `…&tab=agents` | card-grid | filter «Agents by name, role or model» | pill | none | filter | |
| Peeves | `…&tab=peeves` | linked-swiper | filter «Peeves by name or text» | pill | none | filter | |
| Context | `…&tab=context` | figure (code, the question paths); the sources table undeclared | none | browser | none | none | |
| Lifetimes | `…&tab=lifetimes` | list-detail | none | browser | none | filter | no filter |
| Model | `…&tab=model` | figure | none | browser | none | none | |
| Units (Pages) | `…&tab=units` | card-grid | none | browser | none | filter | no filter |
| Forms | `…&tab=forms` | linked-swiper | none | browser | none | filter | no filter |
| Patterns | `…&tab=patterns` | list | none | browser | none | filter | no filter |
| Dimensions | `…&tab=dimensions` | list | none | browser | none | filter | no filter |
| Views | `…&tab=views` | list (code); token-gated, rendered "Could not read the routes" | none | browser | Retry, on a failed read | filter | no filter |
| Kits | `…&tab=kits` | list | none | browser | none | filter | no filter |
| Components | `…&tab=components` | linked-swiper | none | browser | none | filter | no filter |
| Showing | `…&tab=showing` | linked-swiper | none | browser | none | filter | no filter |
| FAB | `…&tab=fab` | linked-swiper | none | browser | none | filter | no filter |
| Docs (Inventory) | `…&tab=docs` | list | filter «Docs by path or subject» | pill | none | filter | |
| Growth | `…&tab=growth` | list, figure | none | browser | none | filter | no filter |
| Policy | `…&tab=policy` | linked-swiper | filter «Policies by name, shortcut or text» | pill | none | filter | |
| Themes | `…&tab=themes` | linked-swiper | none | browser | none | filter | no filter |
| Glossary | `…&tab=glossary` | undeclared | filter «Terms by word or meaning» | pill | none | | undeclared |
| Comments | `…&tab=comments` | linked-swiper | filter «Document or topic», hidden: its label (`data-at="comments-lookup"`) has no `frame:search` slot, so the Map's hoist class hides it and the pill does not find it | browser | none | filter | unreachable |
| Categories | `…&tab=categories` | linked-swiper (code); token-gated | none | browser | none | filter | no filter |
| Data (Tables) | `…&tab=data` | figure, list | filter «Tables by path, column or definition» | pill | Refresh / Retry (the registry reads) | filter | |
| Relations | `…&tab=relations` | undeclared (a graph) | none | browser | none | | undeclared |
| Attributes | `…&tab=attributes` | undeclared | filter «Files by path» | pill | none | | undeclared |
| Watch (Triggers) | `…&tab=watch` | not read: token-gated | none | browser | none | | token-gated, not measured |
| Public | `…&tab=public` | undeclared | filter «Files by path or marked text» | pill | none | | undeclared |
| Names | `…&tab=names` | undeclared | filter «Addresses by text or file» | pill | none | | undeclared |
| Events | `…&tab=events` | undeclared | none | browser | none | | undeclared |
| Scheduled | `…&tab=scheduled` | not read: token-gated | none | browser | none | | token-gated, not measured |
| Registries | `…&tab=registries` | figure, list | filter, Data's box | pill | as Data | filter | |

## Decks and takeovers

`wireAppTypeahead` returns without acting while `window.swipeDeck.stack` is non-empty, so inside a deck Ctrl+F goes to whatever the deck does itself, else to the browser.

| Deck | Opened from | Own search | Ctrl+F |
| --- | --- | --- | --- |
| Branch takeover ([`branch-brief.js`](../../../../lib/alpineComponents/branch-brief.js)) | a Branches or Sessions row | none | browser, measured (seeded: `DETAIL=1 estate-open.mjs`). The header magnifier stays visible above the takeover, but Ctrl+F skips it. |
| Session reader ([`session-brief.js`](../../../../lib/alpineComponents/session-brief.js)) | a session row, the Search view's Sessions lane | find: `findKey` takes Ctrl or Cmd+F on `window` when the reader is in front, and opens its find bar, which highlights and steps through matches | not measured (needs a session record the renderer cannot reach); read from the code |
| File viewer ([`viewer.js`](../../../../lib/alpineComponents/viewer.js)), Markdown and text | the Files view's deck door, file hits, pins | none | browser, measured on `docs/README.md` |
| File viewer, PDF | as above | find: its own find bar | read from the code: the keydown listener is on the PDF stage, so it answers only while the stage has focus; otherwise the browser |

## Counts

- Rows: 46 view rows, covering 56 addresses once the grouped Sessions, Calls and Program tabs are counted one by one; 45 Map tabs; so 101 addresses, 4 of them not measured (Project App and Outpost, This browser Page, App view). Plus 4 deck rows.
- Gaps, counting each address once:
  - *no filter*: 41 (17 Map tabs; 24 elsewhere: Files; Project Outpost, Board, Pages and Files; Repos; Stage errands; Tools; Compactions; Walkthroughs; State; Tending; 7 Lists tabs; 4 Calls tabs; This browser Stored).
  - *no find*: 2 (the repo Overview and the Project Overview).
  - *unreachable*: 2 (Inquiries; Map Comments).
  - *differs*: 1 (Config: a filter where the tool pattern implies none). The Sessions program's query sits on an undeclared main region, so it is counted under *undeclared*.
  - *undeclared*: 28 (13 Map tabs; 5 Sessions tabs; 5 Program tabs and the Sessions program; Local work, Inquiries, Traffic, This browser Token), plus Map Watch and Scheduled, token-gated, whose pattern was not read.
- Ctrl+F reaches a box on 32 addresses: 30 through the pill (18 Map tabs, 12 elsewhere) and 2 to a view's own query box (Search and the Sessions program). On every other measured address it goes to the browser.
