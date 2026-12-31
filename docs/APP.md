---
class: reference
---

# The Web Tools app

🔷 **Open it:** [Web Tools](https://mehrlander.github.io/web-tools/app/) (append `?repo=owner/repo` to open a repo)

Web Tools is one place to find, understand, and continue work across the development estate: its repositories, branches, sessions, pages, and tools. GitHub holds the content and history. The page is `app/index.html`. [Map → Overview → Structure](https://mehrlander.github.io/web-tools/app/?view=map&tab=structure) charts the app's views, their tabs and the floating action button ([FAB](fab.md)). To add or change one of the app's diagrams, follow [diagrams.md](diagrams.md).

## Durable goals

A feature belongs in the app when it serves one of these goals:

- **One entry point.** Find work without first knowing which repo holds it.
- **Content stays with its owner.** Bring work into view while keeping it in the repo that owns it.
- **Direct access to GitHub.** Every view keeps a one-tap link to GitHub's presentation of its subject.
- **Continuity.** Keep work understandable across sessions, branches, repos, and venues.
- **Action.** Continue the work: stage and transfer files, edit repo configuration, and maintain lists.

The estate's goals are in [`aims.json`](aims.json), shown in Map → Overview → Purpose.

## Product boundary

Views of the estate are built into the app. Views of repository content are app views, declared by the owning repo in `.web-tools.json` ([manifest.md](manifest.md)). A page with its own header and navigation, such as the [budget-drs app](https://github.com/mehrlander/budget-drs/tree/main/app), is a full app ([`fullApp`](manifest-fields.csv)): it fills the window with the app header and sidebar hidden and the [FAB](fab.md) kept.

The app browses and transfers files. `toss-render` runs pages. Artifacts publish snapshots to claude.ai ([artifacts.md](artifacts.md)).

Keep the redirect at `pages/show-repo/show-repo.html`; saved links depend on it.

## Token requirement

Stage links (`#stage=`) and private-repo access require the browser's stored `ghToken`. The Claude app's browser may lack that token. A stage holding only pasted text mints as `#gz=`, which carries the text in the link and needs no token ([stage.md](stage.md)). For repo files and a reader without a token, download the stage's concatenated bundle and send the file.

When GitHub rejects the token, the app opens **This browser** (`?view=here`), which shows the saved token's record and takes a new one. Tokens are stored per browser: the one saved in Safari is not the one an iOS home-screen app reads.

## Addresses

- `?repo=owner/repo[&ref=…]` opens a repo on its Overview. `?ref=` is repo-scoped and stamps beside `repo`.
- `?view=<key>` opens a view. The keys, their labels, nav stops, groups, files and docs are rows of [app-routes.csv](app-routes.csv).
- A view leaves its default second key out of the URL.
- `&header=0|1`, `&sidebar=0|1` and `&footer=0` are display options (below).

The app's `VIEWS` table is the router: each row names a key, how a link opens it, and what it stamps back. `routeFromUrl` dispatches through it and `deepLinkParams` stamps through it. **Adding a row is the whole of adding an addressable view**, plus its `app-routes.csv` row. [`shell-routing.test.mjs`](../node/test/shell-routing.test.mjs) forbids comparing a view name inside the routing functions and re-parses every row's own stamp; [`app-routes.test.mjs`](../node/test/app-routes.test.mjs) holds `VIEWS` and `app-routes.csv` to each other both ways. The default repo's `repo` key is dropped from addresses as redundant, except on its landing, which would otherwise have no address.

## Navigation

**Filter.** A view whose container carries `data-find-hoist` hides its own filter input (`data-find-input`). The header's find pill drives it instead. The pill is a magnifier in the header that opens a bar over the top of the view, at every width. Each input's placeholder names what its filter matches, as "<rows> by <fields>".

**Display options.** `?header=`, `?sidebar=` and `?footer=` control the header, the sidebar and the standing footer. The standing footer is the [floor panel](fab.md#the-floor-panel)'s header, kept along the foot of the window while the panel is put away. They accompany the view's address and have no `VIEWS` row. The app leaves a default out of the URL and reads any value other than `0` or `1` as absent.

| Parameter | Absent | `1` | `0` |
| --- | --- | --- | --- |
| `header` | Shown | Shown | Hidden; the [FAB](fab.md)'s Render tab and its long-press menu bring it back |
| `sidebar` | Starts open on wide screens and closed on phones; closed on app views and with the header hidden | Starts open | Starts closed |
| `footer` | Shown | Shown | Hidden; the FAB's Floor panel button still opens the panel |

`?sidebar=` sets only how the sidebar starts: the header's menu button toggles it without changing the URL. The menu button sits in the header and hides with it. [`shell-routing.test.mjs`](../node/test/shell-routing.test.mjs) checks these rules.

**The `?shell=` alias.** `?shell=full|nav|none`, the preset that `?header=` and `?sidebar=` replace, still opens and is rewritten to them at the next URL update. Its code carries `SUNSET(2027-02-01)` markers, which `npm run sunset` lists; remove the alias when they come due.

## Page controls

The floating action button (FAB) reads four optional fields from page components:

- `about`: what the page in view is and reads, shown on the FAB sidebar's About tab and read on each paint: `{ title, lede, sources, notes, sections, links, record, subject, selection }`. The Map supplies it per address; a page without one shows its components' `description` lines. Optional `subject` and `selection` identify the page and selected item for notes: `{ about, label, aliases? }`, with stable note locators in `about` and any consolidated addresses in `aliases`. Without `subject`, notes address the displayed file.
- `actions`: actions shown in the FAB sidebar.
- `toggles`: `[{ key, label, icon, on, title, set }]`, controls on the Render tab's width row, read on each paint.
- `menu`: `[{ label, icon, run }]`, rows in the FAB's long-press menu, read when opened (`readPageMenu()`). No description field.

Read each element's own scope. `Alpine.$data(el)` merges scopes and makes nested components report the app's controls.

## GitHub links

Every new view must include its GitHub link.

| Destination | Control |
| --- | --- |
| Repo menu (`lib/kits/github-links.js`) | Icon opens a list |
| Repo or branch | Plain icon |
| Manifest for a whole view | Icon and label at the header's far edge |
| Exact file | Plain icon with source preview |

Use `x-blob` with an `owner/repo[@ref]:path` address for exact files. It derives the link and hover preview from the same address. The preview is `lib/kits/source-peek.js`, loaded by `gh-boot.js`; `SourcePeek.seed` supplies bytes already held. Previews do not open on touch. Checks: `x-blob.test.mjs` and `npm run test:peek-link`.

## Drop and paste

Dropped or pasted links open by the rules in [`lib/kits/link-route.js`](../lib/kits/link-route.js) ([`routes-paste.csv`](routes-paste.csv)). Other dropped or pasted content stages through `window.StageIntake` and opens Stage.

**A page's own drops.** The app yields a drop to the page when a page handler prevents default, when a non-file drag lands on an `input`, `textarea`, `select`, or `contenteditable` field, or when a drag lands inside an element whose `data-own-drop` attribute matches the drag (`files`, `link`, `text`, or empty for all drags).

## Transfer

"Copy to repo" writes the staged fileset through `gh-transfer.js`.

- **Destination:** `owner/repo`, `owner/repo:dir`, or `owner/repo@ref:dir`. Omitted refs use the default branch.
- **Confirmation:** two taps; copying onto the source is refused.
- **Commit:** one Git Data API commit, base64 end to end, with up to twenty paths in its message.
- **Failures:** report and omit unreadable files; retry a moved ref three times against its new tip.
- **Limits:** files above the Contents API's 1 MB cap use `git/blobs/<sha>` (`getRaw`). File modes are not preserved.
