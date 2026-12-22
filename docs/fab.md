# The FAB

The FAB is the draggable floating button every page and app view carries ([`lib/alpineComponents/fab.js`](../lib/alpineComponents/fab.js)). The FAB's gestures:

- **Tap:** opens the FAB sidebar. While the sidebar or floor panel is open, a tap closes it.
- **Long press or right-click:** opens a radial ring of surfaces: Floor panel, Paste, Note, and Arrow pad. A Header circle joins when the page declares a `header` toggle. A Walkthrough circle joins when the page declares walkthroughs. Pages add circles via a `menu` row with `place: 'radial'`.
- **During a walkthrough:** the FAB stands in the walkthrough's bar ([`kits/look.js`](../lib/kits/look.js)). There the ring opens as a fan above the FAB, and an X that ends the walkthrough takes the Arrow pad's place.
- **Drag into a corner:** the bottom-right corner hides the FAB. The bottom-left corner raises the arrow pad.

The off-site FAB has its own account in [`userscripts/README.md`](../userscripts/README.md).

## What the FAB says

The FAB doubles as an indicator. Its colour, the glyph at its centre and two corner badges say which version of the view is on screen and whether a newer one exists, whether this browser holds a GitHub token, and whether selected text can become a note. Each signal is a row of [`fab-signals.csv`](fab-signals.csv): when it shows, what it means and what a tap does. The Map view's FAB tab renders every row, and [`fab-signals.test.mjs`](../node/test/fab-signals.test.mjs) checks the live ones against the FAB's markup, so a glyph added to `fab.js` fails the suite until its row exists.

The check for newer commits runs when the view changes, when the tab comes back into view, and every two minutes while a view whose address names a commit stays visible. It runs only where a token is saved. The anonymous rate limit is shared by the whole browser.

## The FAB sidebar

The FAB sidebar opens on the right, with four tabs: Render, Inspect, Traffic, and Text. A one-line READOUT strip heads all but Text. It gives what this page load cost, how many calls browsing has added, and what is left of the rate limit. A tap on the strip opens the Traffic tab. The sidebar opens on Render. Below the [branch guide](#render-the-branch-guide), the About this page section shows what the page says through its `about` declaration: what it is and what it reads. The section also lists the page's notes and has a Write button, which opens the composer in the [floor panel](#the-floor-panel)'s Notes tool.

## The layer strip

Above the tabs, not inside one, sits the LAYER strip naming the frame stack this view arrived through (a toss is renderer over page, the app view is app over renderer over page, a nested toss four), one row each, outermost first, the selected one ringed and every row carrying its own off-ref mark, so a layer on branch code cannot hide behind a neutral FAB two levels up. The layer is the FAB sidebar's subject and every tab is a lens on it, so picking a row re-points the whole sidebar, and a lone page renders as a one-line label. It is derived by walking the live frames each time the sidebar opens, and a cross-origin layer is listed as sealed rather than omitted.

## Render: the ref bar

Render's ref bar names the branch in its first row, with ↑/↓ commit counts against the default branch; off the default branch, the row adds 🌿 for the branch page and ✕ to return to the default branch. A link that names a commit pins the view: it shows that commit, not the branch's newest one. The bar then adds a row with ↓ for the branch's commits since (or "latest"), the time the view last checked, and ✕ to unpin. The branch name opens a dropdown of the branches that hold a different version of this page. One tap renders that version.

## Render: the width bar

Under it a WIDTH bar answers the sibling question, what shape the view is rendered at: Actual / Phone 390 / Tablet 820 / Desktop 1280, each resolving to a frame of that width, since a frame is the only thing in a browser that is a viewport to media queries and a boot-time innerWidth read alike (pointer and hover are what no width can fake, and the bar says so). Inside a toss it moves the frame in place through the shell's window.__tossWidth; outside one it navigates to toss-render carrying ?w=, so the page boots fresh at the target width. It tints itself warning off actual; the FAB's mark stays reserved for the off-ref state.

## Render: page toggles

Sharing that row, past a hairline, are the page's own `toggles`, the state counterpart to `actions`: a page declares { key, label, icon, on, title, set } and each becomes one on/off control beside the presets. The presets go icon-only under a single Width label so the row holds one line in the FAB sidebar on a phone. The app contributes HEADER there, the way to an unframed view and back; the app's sidebar is not offered, having two owners already (the header's hamburger, and ?sidebar= in the address).

## Render: the repo and path block

Above it the repo/path block carries two controls: the PATH is a picker (alpineComponents/path-picker, trigger-less, rooted at this repo and ref) so any file in the repo can be chosen and rendered from the FAB sidebar, and the github mark is a MENU (this file, its commits, then the repo rows lib/kits/github-links.js gives the app's sidebar). The ref bar sits under that block rather than above it.

## Render: the branch guide

The body of the tab is the branch's GUIDE, its PR body rendered as markdown, with the links inside re-aimed at what can show them (a blob link to a page becomes a toss of that page, one to markdown or data becomes a data-view read) and lifted into a chip strip deduped by file; arrows step through every PR the branch has had, newest first, since a merge ends a PR but not the branch. With no PR the pane reports the ref's standing instead (the commit it is at, the PR that code came from, how long ago) and the file's own last change on that ref; the guide reads with one REST call on open and never waits on the branch scan, which is the dropdown's and runs when it opens.

## Inspect

Inspect merges the page scripts (loaded via gh.load(), with per-entry status) and Alpine components (tap to outline in place) into one scroll; in a #gh= toss it scans the subject frame too, listing the tossed page first and badging the rows that belong to the shell; each script row carries what it cost, reading "inlined" for a module the pre-build served from its cache rather than a byte figure that would imply a fetch nobody made.

## Traffic

Traffic answers the size question in three bands that do not share a unit: BOOT is what this one page load cost (Resource Timing, weight by role with a bar, then every resource, each marked network / cached / size-not-disclosed), API is what browsing has spent since (the fetch wrapper reading content-length, grouped by endpoint shape since a browser has no honest async caller context, with the rate limit remaining), and a collapsed STORAGE line reports what the origin keeps (Web Storage plus navigator.storage.estimate, which is quota-managed storage only: the HTTP cache is not counted there and shows up as the cached rows under Boot instead), opening itself only where there is mass to look at.

## Text

Text reads what the page says, as against Render, Inspect and Traffic, which report how it was delivered. It reads the selection, or the whole page when nothing is selected, in three sections:

- **Figures:** words, sentences, reading time, the longest sentence, and two counts drawn from the house writing rules ([`QUALIFIED-WRITING.md`](QUALIFIED-WRITING.md)): em dashes, and file paths written outside a link. The counts read the rendered page.
- **Retained variants:** alternative wordings from the [Text collection](https://github.com/mehrlander/home/tree/main/projects/text) in `mehrlander/home` whose passage equals the selection exactly, each with its author and kind of edit. The tab lists them for reading. Reading them needs read access to that repository.
- **Registered files:** the files the text names, with what their registry says about each, and a second list of named paths that no registry holds. The tab matches paths against the five registries keyed by path: [`docs.csv`](docs.csv), [`tests.csv`](tests.csv), [`harness.csv`](harness.csv), [`portable.csv`](portable.csv) and [`pages.csv`](../pages/pages.csv).

The tab treats a page as an app when its text runs, the pieces of text between tags, average fewer than 6 words. On an app it withholds those two counts. [`node/test/fab-text.test.mjs`](../node/test/fab-text.test.mjs) checks what each section reports and when the counts are withheld.

A setting on the tab, stored in this browser, shows or hides the variant marks. [`kits/md-variants.js`](../lib/kits/md-variants.js) draws a mark beside each paragraph of a previewed markdown document that has a retained variant.

A filled mark means a proposal is queued: a variant filed for one file, with the PR or commit that makes the old text wrong. [Dictate](../pages/dictate.html), opened with `&proposed`, applies the proposals the reader confirms. [`kits/text-collection.js`](../lib/kits/text-collection.js) reads variants and proposals.

The file viewer's History mode ([`kits/md-history.js`](../lib/kits/md-history.js)) shows each paragraph's earlier wordings from git, paired between versions by shared words.

## Notes and the annotator

Notes for the page or selected item (and replies) appear in Render's About this page and in the [floor panel](#the-floor-panel)'s Notes tool. The Notes tool holds the composer and docks the [`kits/annotate.js`](../lib/kits/annotate.js) annotator; the toolbar's Note / Set switch moves between the composer (Note) and the annotator (Set), and without the FAB the annotator floats. Item / Page chooses the subject. Each subject keeps its own draft. Save note appends to the private [notes store](../skills/notes/SKILL.md).

Selecting text lights the FAB with a highlighter icon. A tap opens the Notes tool with the passage quoted from the page (including a page framed by [`pages/toss-render.html`](../pages/toss-render.html)). Saving keeps the highlight for the session. Leaving before saving restores the selection and keeps the draft. [Peek](../lib/kits/peek.js)'s **Note** button does the same for the element Peek shows. The note quotes the element's text.

## The header circle and the token card

The ring's **Header** circle shows or hides the page's header, through the page's `toggles` entry keyed `header`. The circle appears only on a page that declares that entry.

- **The token card** opens from the no-token badge. Its field takes a pasted token, and a clipboard button beside it fills the field. Save checks the token's shape before it writes.
- **"Get token"** on the card is a link to `shortcuts://run-shortcut` that runs the `Route-Gesture` shortcut with the label `web-token`. `Route-Gesture` runs the shortcut that its table ([`workflows/route-gesture.json`](https://github.com/mehrlander/shortcut-tools/blob/main/workflows/route-gesture.json) in shortcut-tools) lists for that label. The FAB reopens the card when the reader returns from Shortcuts.
- **Why a field:** iOS asks for a system Paste confirmation before `navigator.clipboard.read()` runs. The Shortcuts-bridge comments in [`fab.js`](../lib/alpineComponents/fab.js) give the details.
- **"Test the bridge"** is a verb on the floor panel's Probe tool. It fires a Shortcuts link at the Log-Repo shortcut. Log-Repo commits what it is handed. A working bridge therefore leaves an entry in the device log. A link to a scheme with no registered app does not open and shows no error. Each Shortcuts link watches for the page going to the background. When the page stays in front, the link reports the exact URL it tried.

## Paste

The ring's **Paste** puts the clipboard on the app's Stage view. A page showing the Stage takes it in place. Any other page stores it through [`kits/stage-handoff.js`](../lib/kits/stage-handoff.js) and opens the Stage, which reads it at boot.

## The take menu

A take menu sits under the render tab in every context the FAB sidebar appears in, toss included, with six named outputs: a rendering copy (one pasteable HTML string carrying the page plus its own code and read() data inlined, for CodePen or any bare HTML preview), a review brief (sized before it is taken, and refused over a token cap rather than silently copying megabytes), a picked REGION (Peek armed on its Render reading: tap an element, step to the ancestor you mean, and copy it wrapped as a page that renders alone, with the theme and vendor tags carried and the framework attributes stripped, proved in a frame before the copy), a stage link, and the two zips. Inside a toss it aims at the subject rather than the shell.

## The floor panel

A bottom panel leaves the page above it in view. Its swipeable pages:

- **Page**, named for the page in view: its branches and what this page load cost. The panel opens here when no other page is named.
- **New**, each page that an open pull request, or one merged in the last two weeks, changed.
- **Search**, a search's results. A tapped result opens above the panel.
- **Files**, one repository's folders, a level at a time.
- **Threads**, each open inquiry record in web-tools-private's [`inquiries/`](https://github.com/mehrlander/web-tools-private/tree/main/inquiries).
- **Matters**, the open [matters](https://github.com/mehrlander/web-tools-private/tree/main/matters): why each documentation edit awaiting the owner's approval (a doc hold) was made.
- **Standing**, [`pages/standing.html`](../pages/standing.html).
- **Finds** and **Questions**, the newest 20 entries of web-tools-private's [`lists/finds.json`](https://github.com/mehrlander/web-tools-private/blob/main/lists/finds.json) and [`lists/questions.json`](https://github.com/mehrlander/web-tools-private/blob/main/lists/questions.json).
- **Stage**, the app's staged files.
- **Traffic**, below.

Its tools row holds **Console**, **Probe**, **Notes** and **Peek**.

The Probe tool shows the live condition readout and guard trace of [`kits/probe.js`](../lib/kits/probe.js), with **Send** (to the log repo or share sheet) and **Hold** (leaving Probe disarms it unless held). `?probe=on` or `?probe=1` arms the probe and opens the Probe tool at load (on framed pages, inside the frame via `gh.load()`).

Dragging the panel's header resizes the panel and keeps its height. A fling down closes it.

Traffic lists the network calls this page has made since it loaded. Each row is a job or a view. A job is work the page started on its own, such as a crawl; a view row holds the calls a view made for itself. A link at the top of the Traffic page opens the app's [Traffic view](https://mehrlander.github.io/web-tools/app/?view=traffic). That view shows the calls behind each row. The floor header shows a **Home on main** button when the page runs off the default branch; it opens the app on main.

## Other controls

A header hard-refresh button reloads bypassing the browser cache, for Safari on iOS.

## One per viewport

Singleton per viewport: toss-render stamps __fabHosted so a fab booting under it declines to mount (handing the rendered subject up via __tossSubject/__tossFrame for the shell fab to adopt), and a fab booting inside an iframe declines on its own (data-allow-framed opts back in). The host page offers the bust-out instead.

