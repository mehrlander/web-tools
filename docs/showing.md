# Showing: how content reaches a viewer

Showing follows the conversation rules ([CONVERSATION.md](CONVERSATION.md)): they decide
what a reply hands over; showing is what makes it openable.

**The reference is the app, not this file.** Each way of showing (a 🥏 toss, the
deployed page's own URL, content carried in the link, and others) is a row in
[`showing-mechanisms.csv`](showing-mechanisms.csv), with the address to write,
what it reaches and misses, and when to use it. The app's **Map view, Showing
tab** renders those rows, with the `showing` block of [`routes.json`](routes.json)
as its About text, and `npm run showing` ([`python/showing.py`](../python/showing.py))
picks the link for a branch's changes.

## The toss, framed or as the tab

A 🥏 toss is the preview link for anything the deployed page does not already
show, a library change included, since a page tossed at a ref boots its library
at that ref. A `?use=` link, a deployed page pinned to a ref, still works where
one was handed over, and nothing mints a new one
([showing-consolidation.md](showing-consolidation.md)).

|  | What runs | Reaches | Misses |
| --- | --- | --- | --- |
| **🥏 toss** | the page file at the ref, inside a frame | the page's inline code and its library | what the page does to the top-level document, and the FAB, which is the renderer's at main |
| **🥏 toss with `?top`** | the page as the tab's own document | the same, plus the tab and the page's own FAB at its ref | not available with `?w=` or a `#gz=` payload, which keep the frame |

`npm run showing` adds `?top` to every link to the app. For any other page it adds
`?top` when the page's diff touches the tab, when the FAB's own code changed, or when a
look link's steps name other pages. `--top` asks for it otherwise. [`loader.md`](loader.md)
documents how a toss hands a page its versions.

## Landing on a place

A 🥏 link on any route can carry a look marker in the rendered page's own
fragment, which makes it a look link: `--intro` greets the reader, and `--at`
scrolls to one element, tints it and says why, or walks through several.
`npm run showing` puts the fragment on whichever route it chose. The
grammar is in the header of [`lib/kits/look.js`](../lib/kits/look.js);
[`skills/look-markers/SKILL.md`](../skills/look-markers/SKILL.md) says how to
make one and which pages it reaches.

## Nesting

Main's [`toss-render.html`](../pages/toss-render.html) (Toss Render) serves
every 🥏 link and parses its address. To preview a branch change to Toss Render
itself, nest it: address the branch's `toss-render.html` as the page, and pass
the page to show as a trailing fragment. Main's Toss Render runs the branch's
Toss Render in a frame. The page then renders two frames deep. A `?query`
reaches the inner Toss Render through Toss Render's params shim, the code that
hands a framed page its query. A trailing `#frag` arrives as a real
`location.hash`.

The inner Toss Render is a nested document. Its changes to
`document.title`, the favicon, `history.replaceState` or top-level navigation run
without visible effect. At depth 2 the icon is dimmed twice, and the tab's icon
and label describe different levels; both are correct.

In a nested preview, the FAB (the floating action button every lib page carries)
lists actions from both the framed page and the outer Toss Render. The outer
Toss Render's rows show a stacked-windows icon.
[`node/test/subject-actions.mjs`](../node/test/subject-actions.mjs) tests how an
action is invoked across the frame boundary.

## Picking versions inside a toss

`#gh=` picks the displayed file. `refs=owner/repo@ref` on Toss Render's query sets
the version of each repository the page's code reads; it can repeat, and
`@ref:path` narrows it to one file. `?lib=<ref>` does the same for web-tools.
Writes, and the reads pinned to main by design, ignore these selections. `?top`
makes the page the top-level document.
[loader.md](loader.md#the-selection) states the full rules.

## Changes that resist preview

- **The bootstrap.** `lib/gh-api.js` fetches files at a ref, so it cannot be
  fetched that way itself; each page loads it by explicit URL in a hand-written
  boot preamble. A toss reaches a change to a page's preamble, since it serves the
  branch's page file whole. No link previews a change to Toss Render's preamble.
  Toss Render always runs from main.
- **The document boundary.** A framed toss is two documents: Toss Render, the
  top-level document, and the framed page. Each creates its own `gh` loader. Every
  later load in that document uses the loader's ref. The framed page's
  `gh` uses the Web Tools ref Toss Render resolved; Toss Render's uses main. The
  parts Toss Render contributes to the view, today the FAB and the Alpine
  bundle, come from main for any ref in the address. A branch change to those
  parts shows through `?top`, where the page mounts its own FAB.
- **Never pin both documents.** `?use=` on Toss Render alongside an `@ref` in the
  fragment pins two documents in one view. On an iPhone, that pairing kills
  Safari's web process on the first tap of the FAB, for any pair of refs. The cause is
  unknown; the record is the snag `shell-pin-kills-the-tab`.
- **Toss Render itself.** `pages/toss-render.html` cannot render itself at the top
  level. A branch change to it previews by nesting (above).

## The FAB's ref check

Every page that boots lib honors `?use=`, and every one carries the FAB. A page
that pins the ref in its own boot block and ignores the parameter loads
default-branch code under a preview banner. The FAB compares `window.gh.ref` with
the address and says when `?use=` was ignored. Inside a toss it checks the framed
page against the ref Toss Render resolved, and marks any document that booted a
different one.

A wrong link renders something plausible and reports no error, which the
mechanism table cannot catch, so two checks remain: CLAUDE.md's honesty rule
("where no link reaches a change, say so") and a headless screenshot.

## Viewer context

A toss reads a private repo with the GitHub token saved in the viewer's browser,
and the Claude app's in-app browser may not have one. Without a token, carry the
content in the link: a 🥏
`#gz=` toss carries a page, and the app's `#gz=` carries text files
([stage.md](stage.md#content-the-gz-param)). Or bake the page and publish a 📦
artifact ([artifacts.md](artifacts.md)).

## Subjects and kinds

[`subjects.csv`](subjects.csv) lists the types of subject a viewer can have on
screen: the estate, a repo, a project, a branch, a session, a page, a file, data,
or a fileset. Its `needs` column says whether a subject renders itself or needs a
renderer, and the FAB's layer strip reads its `detect` column to label each layer
by type. A view (`group` in `app-routes.csv`) is not a subject type; it appears as
the label under the subject. Promotion (`appView`) is an attribute of a page, not
a type.

[`routes-kinds.csv`](routes-kinds.csv) lists, for each kind of file, the renderer
that opens it and what a note can be pinned to once it is open. A kind is neither
a subject type nor a route: markdown has no route, and several kinds share the
`data` route. The kinds table joins the subject, mechanism and route tables by
key, and `routes-manifest.test.mjs` checks every join.
