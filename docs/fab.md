# The FAB

The FAB is the draggable floating button every page and app view shows ([`lib/alpineComponents/fab.js`](../lib/alpineComponents/fab.js)). A tap on it opens a ring of choices, the FAB sidebar among them. The off-site FAB, a separate program that draws the same button on pages Web Tools does not serve, is described in [`userscripts/README.md`](../userscripts/README.md).

## What the FAB says

The FAB doubles as an indicator. Its colour, the glyph at its centre and two corner badges say which version of the view is on screen and whether a newer one exists, whether this browser holds a GitHub token, and whether selected text can become a note. Each signal is a row of [`fab-signals.csv`](fab-signals.csv): when it shows, what it means and what a tap does. The Map view's FAB tab renders every row, and [`fab-signals.test.mjs`](../node/test/fab-signals.test.mjs) checks the live ones against the FAB's markup, so a glyph added to `fab.js` fails the suite until its row exists.

The check for newer commits runs when the view changes and when the tab comes back into view, never on a timer, and only where a token is saved, since the anonymous rate limit is shared by the whole browser.

## The ring and the edge zones

A tap on the FAB opens the ring: small circles round it, each placed toward the surface it opens.

- **Sidebar**, to the right, opens [the FAB sidebar](#the-fab-sidebar).
- **Floor panel**, below, opens [the floor panel](#the-floor-panel).
- **Hide**, toward the bottom-right corner, moves the FAB into that corner as a small tab, which a tap brings back.
- **Peek**, at the bottom left, starts [Peek](../lib/kits/peek.js), which names any element tapped on the page.
- **Probe**, to the left and a little above, arms the probe described under [the floor panel](#the-floor-panel).
- **Arrow pad**, at the top left, puts arrow-key chevrons round the FAB.

A circle drawn filled marks a surface already open. A page adds circles through a `menu` row with `place: 'radial'`. The app adds Dock below. On a window 640px or wider it also adds Dock beside.

A Dock circle opens the app's dock, a second view beside or below the main one. The dock shows the floor panel's Renders view while the panel shows it. Otherwise it shows the view the panel showed last, if that view can dock. Failing both, it shows Front, an overview of open calls, summaries, renders and standing sessions. The dock's header holds the docked view's name and a close button.

A second tap on the FAB while the ring is open opens the sidebar. With the sidebar or the floor panel open, a tap closes whichever is open instead of opening the ring. A tap elsewhere or Escape closes the ring. Enter or Space on the focused FAB acts as a tap.

The FAB rests 62px in from the right and bottom edges, where the ring fits on every side. A FAB dragged nearer an edge slides in while the ring is open and back when it closes.

During a drag, a 16px band along the bottom edge and one along the right edge are zones. The FAB entering the bottom zone opens or closes the floor panel without a release. Entering the right zone opens or closes the sidebar the same way. A release inside a zone that fired returns the FAB to where the drag began.

The zones stop 48px short of the corners. A drag released in the bottom-right corner hides the FAB, as Hide does. One released in the bottom-left corner raises the arrow pad.

While the ring is open or a drag is under way, a line along each of the two edges marks its zone.

## The FAB sidebar

The FAB sidebar sits on the right, with five tabs: About, Render, Inspect, Traffic and Text. Every tab but Text sits under a one-line READOUT strip that shows what this page load cost, how many calls browsing has added and what is left of the rate limit. The strip is also the way to reach the Traffic tab. The sidebar opens on About, which shows what the page in view says about itself through its `about` declaration: what it is and what it reads.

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

About lists the notes for the page or the selected item. Its Write button, like the long-press menu's Note row Page button, opens the composer in the [floor panel](#the-floor-panel)'s Notes tool. Item / Page chooses the subject named above the field. Each subject keeps its own draft. Save note appends a signed, dated note to the private [notes store](../skills/notes/SKILL.md); a failed save keeps the draft. The notes in About follow that subject, including replies and notes on entries consolidated into it.

Selecting text lights the FAB with a highlighter icon. A tap on the lit FAB opens the Notes tool and focuses the note field with the passage quoted above it. The passage comes from the page's document, including a page framed by [`pages/toss-render.html`](../pages/toss-render.html). It stays highlighted while the note is written. Leaving the tool before saving restores the page's selection and keeps the draft. A successful save keeps the quote as the note's anchor and highlights the passage for the current session.

The annotator ([`kits/annotate.js`](../lib/kits/annotate.js)) collects a working set: several annotations gathered before they are filed. The long-press menu's Element, Section and Region buttons start it. Its card docks in the Notes tool in place of the composer. The tool's Note / Set switch moves between the two. The card can copy or export the set. Its Save notes files annotations that have not already been saved through the composer. On a page that starts the annotator without the FAB, the card floats over the page.

## The FAB menu

A LONG PRESS or right-click on the FAB opens a short menu. Every row is one line with a label and an icon. The release that follows a right-click is ignored.

- **Credential rows**, only where the token is missing. "Get token" hands the browsing context to Shortcuts through the device's gesture router (`shortcuts://run-shortcut`, an anchor carrying the label `web-token`), and "Paste token" raises a small card with one field, a clipboard button that fills it, and a Save that checks the shape before it writes. The card raises itself on the way back from Shortcuts. It is a field rather than a silent clipboard read because iOS gates `navigator.clipboard.read()` behind a system Paste confirmation; the Shortcuts-bridge comments in `fab.js` give the rest.
- **"Latest version"** heads the menu while the arrow badge is up and does what a tap on the badge does; the branch rides in its tooltip.
- **"Test the bridge"** appears in every token state and fires the same kind of link at Log-Repo, which commits what it is handed, so a positive answer lands in the device log. A scheme nothing is registered for fails silently, so every Shortcuts row watches for this document being backgrounded and reports the exact URL it tried when the document stays put.
- **"Note"** has four icon buttons beside one label, one for each subject a note can have: the page, an element, a section and a region. The Section button shows only on a page whose declared document type has sections, such as a rendered markdown file. [Notes and the annotator](#notes-and-the-annotator) says what each button opens.
- **"Hide notes"**, shown only while the annotator's card is up, puts that card away and keeps the notes.
- **"Paste"** puts the clipboard on the Stage, the app's view for files brought in. A page showing the Stage takes the paste in place. Any other page stores it through [`kits/stage-handoff.js`](../lib/kits/stage-handoff.js) and leaves for the app's Stage, which picks it up at boot.
- **"Home"** leaves for the deployed app at the default branch. Its address is fixed.
- **"Walkthrough"** starts one of the page's [look walkthroughs](../skills/look-markers/SKILL.md).
- **The page's own rows**, contributed through a `menu` list in the page's component, beside its `actions` and `toggles` ([Render: page toggles](#render-page-toggles)). The app contributes a row that hides or shows its header. The rows are read when the menu opens.

## The take menu

A take menu sits under the render tab in every context the FAB sidebar appears in, toss included, with six named outputs: a rendering copy (one pasteable HTML string carrying the page plus its own code and read() data inlined, for CodePen or any bare HTML preview), a review brief (sized before it is taken, and refused over a token cap rather than silently copying megabytes), a picked REGION (Peek armed on its Render reading: tap an element, step to the ancestor you mean, and copy it wrapped as a page that renders alone, with the theme and vendor tags carried and the framework attributes stripped, proved in a frame before the copy), a stage link, and the two zips. Inside a toss it aims at the subject rather than the shell.

## The floor panel

A panel along the bottom of the window leaves the page above it in view. Its dark header bar holds the time, a pill for each of the panel's pages (listed below), a refresh, a gear and a close. The gear opens a row of tools under the bar, as icon buttons: Console (the page's console output), Probe, Notes ([Notes and the annotator](#notes-and-the-annotator)), and [Peek](../lib/kits/peek.js) while it is on. A tool's own buttons sit at the end of that row. Putting the panel away ends Peek.

The panel's pages sit side by side. A sideways swipe on the panel's body moves to the next one, and each page scrolls up and down on its own.

- **New** lists recent headlines of features that started working, read by [`kits/headlines.js`](../lib/kits/headlines.js) from the private registry and grouped by the area of work each belongs to. A headline stays marked until it is acknowledged.
- **Calls** lists the [user calls](../skills/user-calls/SKILL.md) still open.
- **Topics** lists the newest topic summaries.
- **Renders** has a row for each page, document or data file that open pull requests changed, newest push first, in bands by the day of the push: Today, Yesterday, This week and Earlier. A file changed on two branches is one row. A file rendered since its branch's last push is ticked.
- **Standing** lists the standing sessions, the long-running sessions listed on [`pages/standing.html`](../pages/standing.html).

The Probe tool shows the probe's readout of live conditions and its trace of recent events. Its **Send** button files the capture (the readout and trace as JSON) to the log repo, or hands it to the share sheet where there is no token. Its **Hold** button pauses the trace so it can be read. Leaving the Probe tool takes the probe off unless the trace is held.

`?probe=on` or `?probe=1` in the view's address arms [`kits/probe.js`](../lib/kits/probe.js) and opens the Probe tool when the page loads. On a framed page, the probe runs inside that page, loaded by the page's own `gh.load()` calls.

Dragging the panel's header up or down sets the panel's height. A fling down puts the panel away. A tap on a pill opens its page. The height is kept in this browser's local storage.

## Other controls

A header hard-refresh button reloads bypassing the browser cache, for Safari on iOS.

## One per viewport

Singleton per viewport: toss-render stamps __fabHosted so a fab booting under it declines to mount (handing the rendered subject up via __tossSubject/__tossFrame for the shell fab to adopt), and a fab booting inside an iframe declines on its own (data-allow-framed opts back in). The host page offers the bust-out instead.
