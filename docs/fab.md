# The FAB

The FAB is the draggable floating button every page and app view carries ([`lib/alpineComponents/fab.js`](../lib/alpineComponents/fab.js)). A tap opens a radial ring of surfaces: Sidebar, Floor panel, Hide, [Peek](../lib/kits/peek.js), Probe, and Arrow pad; pages add items via a `menu` row with `place: 'radial'`. A second tap opens the sidebar; tapping while the sidebar or floor panel is open closes it; dragging to the bottom or right edge zone toggles the floor panel or sidebar, and corner releases hide or raise the arrow pad. The off-site FAB has its own account in [`userscripts/README.md`](../userscripts/README.md).

## What the FAB says

The FAB doubles as an indicator. Its colour, the glyph at its centre and two corner badges say which version of the view is on screen and whether a newer one exists, whether this browser holds a GitHub token, and whether selected text can become a note. Each signal is a row of [`fab-signals.csv`](fab-signals.csv): when it shows, what it means and what a tap does. The Map view's FAB tab renders every row, and [`fab-signals.test.mjs`](../node/test/fab-signals.test.mjs) checks the live ones against the FAB's markup, so a glyph added to `fab.js` fails the suite until its row exists.

The check for newer commits runs when the view changes and when the tab comes back into view, never on a timer, and only where a token is saved, since the anonymous rate limit is shared by the whole browser.

## The FAB sidebar

A tap on the Ring's Sidebar item (or a second tap on the FAB, or a drag to the right edge zone) opens the FAB sidebar on the right, with five tabs (About, Render, Inspect, Traffic, and Text), under a one-line READOUT strip carried on all but Text (what this page load cost, how many calls browsing has added, what is left of the rate limit) which is also the way to reach the Traffic tab. The sidebar opens on About, which shows what the page says through its `about` declaration (what it is and what it reads), its notes, and a Write button that opens the composer in the [floor panel](#the-floor-panel)'s Notes tool.

## The layer strip

Above the tabs, not inside one, sits the LAYER strip naming the frame stack this view arrived through (a toss is renderer over page, the app view is app over renderer over page, a nested toss four), one row each, outermost first, the selected one ringed and every row carrying its own off-ref mark, so a layer on branch code cannot hide behind a neutral FAB two levels up. The layer is the FAB sidebar's subject and every tab is a lens on it, so picking a row re-points the whole sidebar, and a lone page renders as a one-line label. It is derived by walking the live frames each time the sidebar opens, and a cross-origin layer is listed as sealed rather than omitted.

## Render: the ref bar

Render's ref bar names the branch in its first row, with ↑/↓ commit counts against the default branch; off the default branch, the row adds 🌿 for the branch page and ✕ to return to the default branch. A link that names a commit pins the view to it, and the bar adds a row with ↓ for the branch's commits since, or "latest", and ✕ to unpin. The branch name opens a dropdown of the branches carrying a different version of this page, and one tap renders that version.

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

Text reads what the page says, as against Render, Inspect and Traffic, which report how it was delivered. [`node/test/fab-text.test.mjs`](../node/test/fab-text.test.mjs) states what the tab reports and which of its figures are gated.

## Notes and the annotator

Notes for the page or selected item (and replies) appear in About and in the [floor panel](#the-floor-panel)'s Notes tool, where both the composer and the [`kits/annotate.js`](../lib/kits/annotate.js) annotator dock (switched via Note / Set; without the FAB, the annotator floats). Item / Page chooses the subject, each keeping its own draft, and Save note appends to the private [notes store](../skills/notes/SKILL.md).

Selecting text lights the FAB with a highlighter icon. A tap opens the Notes tool with the passage quoted from the page (including a page framed by [`pages/toss-render.html`](../pages/toss-render.html)); saving keeps the highlight for the session, while leaving before save restores the selection and keeps the draft.

## The FAB menu

A LONG PRESS or right-click on the FAB opens a short menu (a right-click's release does not toggle the sidebar).

- **Credential rows**, only where the token is missing. "Get token" hands the browsing context to Shortcuts through the device's gesture router (`shortcuts://run-shortcut`, an anchor carrying the label `web-token`), and "Paste token" raises a small card with one field, a clipboard button that fills it, and a Save that checks the shape before it writes. The card raises itself on the way back from Shortcuts. It is a field rather than a silent clipboard read because iOS gates `navigator.clipboard.read()` behind a system Paste confirmation; the Shortcuts-bridge comments in `fab.js` give the rest.
- **"Latest version"** heads the menu while the arrow badge is up and does what a tap on the badge does; the branch rides in its tooltip.
- **"Test the bridge"** appears in every token state and fires the same kind of link at Log-Repo, which commits what it is handed, so a positive answer lands in the device log. A scheme nothing is registered for fails silently, so every Shortcuts row watches for this document being backgrounded and reports the exact URL it tried when the document stays put.
- **"Note"** has four aim buttons (Page opens the Notes tool composer; Element, Section (only when the page declares sections), and Region start the annotator). **"Hide notes"** hides an open annotator card while keeping its notes.
- **"Paste"** puts the clipboard on the Stage: a page showing the Stage takes it in place, and any other page parks it through [`kits/stage-handoff.js`](../lib/kits/stage-handoff.js) and leaves for the app's Stage, which picks it up at boot.
- **"Home"** leaves for the deployed app at the default branch: a fixed address, so it reaches the app from a toss, from a ?use= pin, and from a page that was never part of it.
- **"Walkthrough"** starts one of the page's [look walkthroughs](../skills/look-markers/SKILL.md).
- **The page's own rows**, contributed through a `menu` list beside `actions` and `toggles` (read when the menu opens). The app contributes the HEADER row here.

## The take menu

A take menu sits under the render tab in every context the FAB sidebar appears in, toss included, with six named outputs: a rendering copy (one pasteable HTML string carrying the page plus its own code and read() data inlined, for CodePen or any bare HTML preview), a review brief (sized before it is taken, and refused over a token cap rather than silently copying megabytes), a picked REGION (Peek armed on its Render reading: tap an element, step to the ancestor you mean, and copy it wrapped as a page that renders alone, with the theme and vendor tags carried and the framework attributes stripped, proved in a frame before the copy), a stage link, and the two zips. Inside a toss it aims at the subject rather than the shell.

## The floor panel

A bottom panel leaves the page above it in view, with five swipeable pages (**New**, **Branches**, **Calls**, **Topics**, and **Standing** for [`pages/standing.html`](../pages/standing.html)) and a gear-toggled tools row (**Console**, **Probe**, **Notes**, and **Peek** while active). The Probe tool shows the live condition readout and guard trace of [`kits/probe.js`](../lib/kits/probe.js), with **Send** (to the log repo or share sheet) and **Hold** (leaving Probe disarms it unless held). `?probe=on` or `?probe=1` arms the probe and opens the Probe tool at load (on framed pages, inside the frame via `gh.load()`). Dragging the header resizes and persists panel height; a fling down closes it.

**New** lists the pages and app views that an open PR or a recently merged PR changed, one row each. The rows run newest first, under Today / Yesterday / This week / Earlier. Each row carries its PR's one-line summary. A row opens the PR's [walkthrough](../skills/look-markers/SKILL.md) of the change where the PR has one. Recently merged means merged in the last 14 days.

**Calls** lists the open [user calls](../skills/user-calls/SKILL.md), the questions sessions put to the owner. A documentation call asks the owner to approve an edit to a document. Calls also lists the documentation calls whose edit landed in the last 14 days.

## Other controls

A header hard-refresh button reloads bypassing the browser cache, for Safari on iOS.

## One per viewport

Singleton per viewport: toss-render stamps __fabHosted so a fab booting under it declines to mount (handing the rendered subject up via __tossSubject/__tossFrame for the shell fab to adopt), and a fab booting inside an iframe declines on its own (data-allow-framed opts back in). The host page offers the bust-out instead.
