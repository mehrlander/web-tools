---
class: specification
---

# Data view: the payload contract

The `#data=` route in [Toss Render](https://mehrlander.github.io/web-tools/pages/toss-render.html) reads files directly through the shared [viewer](../../lib/alpineComponents/viewer.js): tables, JSON trees, Markdown, source text and supported document previews. [The data-view component](../../lib/alpineComponents/data-view.js) handles payloads and item selection. Existing [data-view.html](https://mehrlander.github.io/web-tools/pages/data-view.html) links forward into Toss Render.

## Delivery

Link forms:

| channel | form | use when |
| --- | --- | --- |
| `#data=<spec>` | `…/toss-render.html#data=<owner>/<repo>[@<ref>]:<path>` | a committed file, read through the contents API |
| `#data=inline#gz=<base64url>` | a gzipped file payload carried in the toss fragment | content with no committed home; the fragment never reaches a server |
| `?src=<spec>` on `data-view.html` | a plain path is this repo, or `owner/repo[@ref]:path` | an existing link; forwards to the `#data=` route |
| `#gz=<base64url>` on `data-view.html` | gzipped payload in the fragment | an existing inline-content link; forwards to the inline route |
| (none) | a built-in demo envelope | schema demo, page development |

At actual width, Toss Render mounts the shared viewer in its own document for `#data=`. Forced-width previews frame the unified host so responsive layout sees the requested viewport. A private source needs the reader's stored token; inline content needs none. Files over 1 MB use the git blobs API when the contents response omits their bytes. Toss Render's plain `#gz=` and `#html=` remain HTML-page delivery modes.

The FAB names the selected file and its source version. An inline item has no repository address. Capture and inspection target the file-viewing area.

## Addressing an item

A multi-item envelope opens on the item the link names, not always the first:

| form | means |
| --- | --- |
| `#item=raw.csv` | the item whose `name` is `raw.csv`, or whose basename is |
| `#item=2` | the third item, by position |
| absent, or a miss | the first item, with no error |

All digits is an index; anything else is a name, matched against the full `name` first and then its basename (the basename is what the item strip shows, so it is what a reader will have copied). Duplicates resolve to the first match. The key is read fragment first and query second like every other input here, so `?item=` works where a context eats the `#`.

Through the toss route it is the trailing fragment, which belongs to the renderer rather than to the envelope address:

    …/toss-render.html#data=<owner>/<repo>:<bundle.json>#item=raw.csv

Selecting an item **writes the address back**, so the URL always names what is on screen and a reader can copy the address of the item they are looking at rather than of the envelope. The write is surgical: it edits the one key and leaves the rest of the fragment byte for byte, which is what lets a `#gz=` payload sit beside it (`UrlParams.withKey`, [`lib/kits/url-params.js`](../../lib/kits/url-params.js)). Two things it deliberately does not do: it adds no history entry, so the back button still leaves the page rather than walking the item strip; and it does not write on load unless the URL already named an item, so arriving at a plain `#gz=` toss never rewrites the payload.

Only the position is written when a name would be ambiguous, and only a name when it reads back as that item, so the address is one the page has verified rather than one it assumed.

The item vocabulary lives in [`lib/kits/data-payload.js`](../../lib/kits/data-payload.js) (`DataPayload.resolveItem`, `.addressItem`). The data-view component reports the selected item, and Toss Render writes its address. Browser scenarios cover [existing Data View links](../../node/render/scenarios/data-view-item.mjs) and [toss links](../../node/render/scenarios/data-view-item-tossed.mjs).

The viewport toggles are not part of this vocabulary. `bleed` is a preference about the reader's screen, not about what is being read, and would ride along on every copied link.

## Two shapes, no declaration

A payload is read by [`lib/kits/data-payload.js`](../../lib/kits/data-payload.js), which decides what it is rather than asking:

**Bare** is any bytes at all: a CSV, a JSON array, a log, a markdown file. One item. The viewer's own module tests decide how to show it, so `rows.csv` opens as a table and `shape.json` opens as a tree with nothing said. An addressed payload keeps its repo path, which gives it a real extension and GitHub and Raw links that resolve; an inline one is named by sniffing its bytes.

**Envelope** is a JSON object carrying an `items` array. Use it for what bare bytes cannot express: several files in one toss, a default view per item, a note per item.

```jsonc
{
  "kind": "data-view/1",         // optional; settles an ambiguous payload outright
  "title": "WebI extract, before and after",
  "note": "the transform's input and its stored shape",
  "items": [
    {
      "name": "raw.csv",         // optional; derived from src or sniffed when absent
      "view": "table",           // optional; a viewer module id (see below)
      "note": "as exported",     // optional
      "content": "a,b\n1,2\n"    // inline...
    },
    { "name": "domains.csv", "src": "mehrlander/budget-drs@main:data/design/domains.csv" }
  ]                              // ...or by reference, per item
}
```

`content` and `src` are alternatives per item, so one envelope can mix inline and addressed items. A `src` item is fetched when you first open it, not up front.

### How the two are told apart

An object is an envelope when it declares `kind: "data-view/1"`, **or** its `items` entries each carry at least one of `content`, `src`, or `name`. Everything else is bare data.

The second half of that rule is what keeps a legitimate payload safe. `{"items": [1, 2, 3], "total": 6}` is data, not an envelope, and so is any config file whose top-level key happens to be `items` while its entries carry none of `content`, `src`, or `name`. When a payload really is ambiguous, `kind` settles it.

## Views

`view` is a module id from the viewer's registry in [`lib/alpineComponents/viewer.js`](../../lib/alpineComponents/viewer.js), such as `raw`, `code`, `preview`, `table` or `tree`. It is a preference, not a demand: the viewer honors it only when that mode is actually available for the file, and otherwise falls back to raw. Nothing validates the id on the way in, so the vocabulary here tracks the viewer's with nothing to keep in sync.

Omit it and the page picks by content, not just extension:

| payload | opens in |
| --- | --- |
| `.csv`, `.tsv` | table |
| `.json` containing a nonempty array of records | table |
| other `.json` | tree |
| `.md` | preview |
| recognized source code | code, with syntax highlighting |
| supported images, PDFs and Office files | the corresponding preview |
| other content | raw text |

Every other available mode stays one tap away in the viewer's own header, so the pick is a starting point rather than a decision made for the reader.

A link carrying `#base=<ref>` opens an addressed Markdown file in the viewer's `changes` mode instead of preview, as in `…/toss-render.html#data=<owner>/<repo>@<branch>:<doc.md>#base=main`. The `changes` mode draws the rendered document with each added, removed or edited passage marked. It compares the file at `<branch>` with the file at the merge base of `<branch>` and `<ref>`. On a link without `#base=`, picking `changes` in the header uses the repository's default branch in place of `<ref>`.

## What this is not

It is not a surface profile and does not validate against [`schemas/`](schemas/). The envelope here is deliberately light: no roles, no context, no versioned profile. When a set of items needs curation, commentary, and cross-repo arrangement, that is a [surface](surface.md); when it is search output over the chat archives, that is [chat-results](chat-results.md). This is the plain case, and it stays plain.
