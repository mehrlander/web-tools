# Testing HTML/JS in the sandbox

*(verified 2026-09-29)*

How to exercise a page or component in the Claude Code web sandbox. Supersede
in place, don't append. Builds on the browser and network facts in
[capabilities.md](capabilities.md).

Reach for the lightest tool that proves the thing:

- **real pixels / layout / gesture** → `npm run shot` (pre-installed Chromium
  via Playwright)
- **boot logic / component state, no pixels** → `npm run preview` (jsdom with
  the real Alpine runtime)
- **unit logic for kits and components** → `npm test` (node:test +
  `node/test/bootstrap.mjs`)
- **static traversal only** → cheerio / linkedom / a Python parser (table at
  the end)

## Choose which tests to rerun while making changes

Running every automated test after each small edit takes time. These commands can rerun the existing test files connected to the files you changed. The method is being tried out. Before a pull request, still run `npm run preflight`, which updates automatically produced files and runs the full `npm test` collection.

A test file can contain many test cases, each checking a particular result. Selection is by file: if a file contains ten cases, all ten run. The commands cover the JavaScript test files normally run by `npm test`. Browser checks and other separately run commands still need their own assessment.

Run these commands from the repository folder:

| Command | What it does |
| --- | --- |
| `npm run test:observe` | Runs all the tests and records which files each test reads and how long each test file takes. |
| `npm run test:diff -- --list` | Shows which test files would run for your changes and explains each choice, without running tests. |
| `npm run test:diff` | Runs the selected test files. |

Use an already needed full run to collect the record. A complete, successful recorded run started without uncommitted changes becomes the reference for later selections. Records stay on your machine in `node/.test-observations/`, a folder Git does not upload. A failed run or a run of selected files does not replace that reference.

For example, if you change code that reads comma-separated values (CSV) files, the tool includes test files previously recorded reading that code. Tests that enforce rules across the repository always run, such as checks that a list of files matches the files actually present. New or changed test files also run, along with tests whose file access is unknown or could not be fully recorded, such as tests that launch another program.

When the tool cannot use its saved record or determine which test files to rerun for a change, the tool runs all tests. Changes to shared setup also cause a full run: for example, [node/test/bootstrap.mjs](../../node/test/bootstrap.mjs) contains helpers used by many tests. The record identifies the code version used for that run. A change to the test-running software (Node.js), operating system, processor type or installed libraries can require a new recorded full run.

A test can read a file without checking the behavior you changed. The [Testing program](../../programs/testing/README.md) organizes the project's checking rules, evidence and follow-up work. One Claude session, the program's standing session, runs the program's processes. For a change, the standing session follows the [Cost and selection](../../programs/testing/README.md#cost-and-selection) steps to assess which checks and additional cases the change needs. The program reviews the results of the [selection pilot](https://github.com/mehrlander/web-tools-private/blob/main/tracker/tasks/test-selection-by-reach-p2xtc5.md) before proposing wider use of selective runs.

## npm run shot: real pixels from the working tree

```bash
npm run shot -- pages/<page>.html [--ref <ref>] [--query "k=v&..."] \
  [--script <file>] [--build] [--out <png>] [--width N] [--height N] [--full]
```

[`node/render/screenshot.mjs`](../../node/render/screenshot.mjs) serves the
working tree over loopback and intercepts every external request through
[`node/render/cdn.mjs`](../../node/render/cdn.mjs), which resolves three
kinds of traffic:

- **Own code** (the `lib/entry.js` import from Pages, the raw `gh-api.js` it
  fetches, then every contents-API `gh.load`) → local files, so the render shows branch edits, committed or not.
- **Own data**: `cdn.mjs` impersonates the GitHub API *for this repo only*.
  Contents listings, file reads, `/repos/<repo>` metadata, `git/trees`, and
  `commits` and `commits/<sha>` (from `git log`, `main` meaning HEAD) are
  answered from the on-disk checkout. No token is involved at any step.
  The `git/trees` blobs carry real byte sizes (2026-07: added for
  repo-atlas, which maps by them). Two fidelity gaps to remember: the
  metadata match is exact-path, so `gh.req('')`'s trailing slash misses it
  (request `https://api.github.com/repos/<repo>` in full), and the walk
  serves the *working tree*, so gitignored files (`node/.preview`, an
  un-gitignored scratch dir) appear in local renders but not in the live
  API's response.
  Identity endpoints (`/user`, `/user/repos`) are not impersonated; "who am I"
  has no local answer. Other repos' API calls pass through to the network and
  fail on the sandbox's spent anonymous quota. In the app shell a rate-limit
  403 replaces the view with the "GitHub token needed" screen, so a check
  that times out waiting for its view has usually met that screen.
- **Third-party libs** (Tailwind / daisyUI / Phosphor / Alpine, jsDelivr +
  unpkg) → npm-vendored copies under `node_modules`. The portable, repo-agnostic
  write-up of this vendor-and-intercept technique (with a standalone Playwright
  interceptor) is [`../headless-vendoring.md`](../headless-vendoring.md); this
  section owns the web-tools harness specifics.

Output is a PNG plus a log (intercepts, `__loadedScripts`, console, errors)
under `node/.preview/`. `--script` runs an async `(page) => {}` to drive the
page into a state first. `--build` renders through `dist/<page>.js` instead of
the live chain; see [`node/README.md`](../../node/README.md) for the build /
verify-build companions.

**A scenario that re-loads the page at a new fragment has to reload.** Inside a
`--script`, `page.goto(url + '#other')` is a same-document navigation when only
the fragment differs: nothing re-fetches, no boot code re-runs, and the page
keeps the state it already had. So every assertion afterwards reads the
*previous* case and passes or fails for the wrong reason, silently, since the
navigation itself succeeded. Follow the goto with `page.reload()` when the point
is what the page does *on load* at that fragment, as
[`node/render/scenarios/data-view-item.mjs`](../../node/render/scenarios/data-view-item.mjs)
does.

### What renders: three page categories

| Category | First paint needs | Headless result |
|---|---|---|
| self-contained | code only | full render |
| repo-content | this repo's files / tree | full render, served from the checkout |
| identity-bound | "who am I" (e.g. `gh.repos()`) | gh-auth token wall |

The containment pattern for identity-bound pages: boot identity-free when the
URL names a repo. `repo.js pickByName()` picks it without listing anyone's
repos, and `setup(gh, { quiet: true })` fills the picker in the background
(gh-auth's per-request `quiet` flag keeps a 401/403 from taking over the
page). That drops the page into the repo-content category. Worked example:

```bash
npm run shot -- pages/repo-atlas.html --query "repo=mehrlander/web-tools"
```

### Limits

- `esm.sh` / `cdnjs` modules aren't vendored, so `kits/cm6.js` (CodeMirror)
  doesn't mount in any harness.
- **The typography plugin resolves through an alias.** No version of
  `@tailwindcss/typography` since 0.5.0 publishes `dist/typography.min.css`, and
  jsDelivr answers the versionless URL with 0.5.0's copy. So a browser loads
  0.5.0 while `node_modules` holds the current plugin, and without the alias
  every shot of a prose surface renders **unstyled prose**. package.json
  installs 0.5.0 a second time as `typography-dist`, and `PKG_ALIAS` in
  `node/render/cdn.mjs` maps the CDN path onto it; `npm run setup` installs it.
  The log line for a page loading it should read `combine N/N` with no `MISS`
  (snag `headless-shot-prose-flat`). `readSpec` falls back to a package's
  declared entry only when that entry is the same kind of file the request
  asked for, so a mismatch reads `MISS` rather than serving a Node module as a
  stylesheet.
- If you're tempted to skip shot and open the live URL instead: GitHub
  **Pages serves `main`**. `?use=<ref>` swaps which ref a page's *loaded
  code* comes from, not the HTML shell, so a brand-new page has no live Pages
  URL until it merges. For branch HTML on a live origin, use toss-render's
  `#gh=` address mode or the FAB's Render tab.

### Measuring horizontal overflow, not looking for it

A viewport screenshot crops whatever sits past the frame, so horizontal overflow
is invisible to the exact check most likely to be run. At phone width, compare
`documentElement.scrollWidth` against `clientWidth`. When listing offending
elements, skip any inside a horizontally scrollable ancestor, or every carousel
slide reports as a fault.

This is what catches the two failures the house style prescribes against
(`skills/html-style/SKILL.md`):
a scroll track without `min-w-0` claiming one viewport per slide, and a form
control that stops short of its column.

### Measuring the rendered ink (2026-08-10)

A screenshot answers "does it look right" only if you can see it, and precise
vertical alignment is the case where looking fails: the difference between an
icon set well and an icon sagging is one or two pixels, and it does not survive
being described. Two techniques settle it, and the second is the one that
decides.

**Measure the ink, not the boxes.** `getBoundingClientRect` returns a font's box,
which carries leading, ascent, and descent the glyphs do not fill, so comparing
box centres says nothing about what the eye compares. Take a clipped screenshot
inside the scenario, decode it back into the page, and report which rows each
element actually darkens:

```js
const shot = (await page.screenshot({ clip })).toString('base64');
const ink = await page.evaluate(async ({ shot, clip, band }) => {
  const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + shot)).blob());
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, c.width, c.height).data;
  const hit = [];
  for (let y = 0; y < c.height; y++) {
    for (let x = band[0]; x < band[1]; x++) {
      const i = (y * c.width + x) * 4;
      if (0.299 * px[i] + 0.587 * px[i+1] + 0.114 * px[i+2] < 210) { hit.push(y); break; }
    }
  }
  return { top: hit[0], bottom: hit.at(-1) };
}, { shot, clip, band });
```

Sweep the candidate offsets in one run (set `style.top`, re-measure, repeat)
and read the value off the table. Only integers matter: at DPR 1, `-0.5px`
renders identically to `0`.

**Then look at it, magnified.** The measurement needs a target, and choosing the
wrong target is the failure the numbers cannot catch. Redraw the clip 6x to 10x
with `imageSmoothingEnabled = false` and write it out with `writeFileSync`. A
wide, low-profile glyph is centred in its own em box and reads against the
x-height, not against cap-to-baseline, so arithmetic that lowers a mark onto the
baseline can leave it floating above the cap line. The numbers say how far;
only the picture says from what.

## npm run preview: boot logic under jsdom

`npm run preview` runs a page's full `gh.load` chain and mounts Alpine under
jsdom, then reports each `x-data` container and a `boot:` line. Use it for
"did the components mount, what state" questions; it has no pixels.

jsdom executes neither module scripts nor dynamic `import()`, so preview
rewrites the page before running it:

- the module boot becomes a classic async IIFE;
- the `import(gh-api.js)` call is shimmed with the `import.meta.url`
  self-bootstrap intact;
- persistence's idb-keyval import is rewritten to the vendored copy, so
  persistence round-trips for real over `fake-indexeddb`.

Other remote imports are left alone because some sit inside template strings
that emit user-facing snippets, where a rewrite would corrupt the output. A
page that calls a live non-repo API endpoint gets an empty JSON array and
renders its empty state. Internals: the header comment of
[`node/render/preview.mjs`](../../node/render/preview.mjs).

## npm test: unit suites

`npm test` runs one `*.test.mjs` per kit / component on `node --test`, offline
via npm-vendored libs.

[`node/test/bootstrap.mjs`](../../node/test/bootstrap.mjs) does the heavy
lifting: `makeWindow()` applies the jsdom globals and polyfills below and
captures warnings/errors into a `problems` array (assert it stays empty, with
`setMedia(bool)` for breakpoint flips); `startAlpine(window, [paths])` loads
components and boots the real Alpine; `loadKit()` runs a `lib/kits/*.js` file
with its lazy CDN imports rewritten to vendored copies.

Component-test lessons that generalize:

- **Test the eager path.** A test slot holding only lazy bindings (`@click`)
  never exercises init-time evaluation; include an eagerly evaluated binding
  (`x-text` / `:class` / `x-effect`) or the test gives false confidence.
- **Don't rebuild slotted children from a string.** `$el.innerHTML =
  shell($el.innerHTML)` detaches nodes Alpine has queued effects on, and the
  orphaned effects throw on flush. Move the existing children with
  `appendChild` (preserves node identity), assemble chrome synchronously, then
  `initTree` only the new chrome.
- Read state back with `Alpine.$data(el)`; let `$nextTick` callbacks flush
  with a couple of awaited timer ticks before asserting.
- **A green logic test proves state, not visibility.** A component can mount,
  hold correct state, and dispatch the right events while its panel renders at
  zero size; only a render (`npm run shot`) shows it. One known cause:
  `x-collapse` on an element with no companion `x-show` sets `el.hidden = true`
  (the plugin keys on `_x_isShown`, which only `x-show` sets). Pair
  `x-collapse` with an `x-show`, or, when you only need presence toggling and
  not the height animation, mount with a plain `x-if` and no `x-collapse`.
- **Stub a data file with its bytes, never with an object.** A test that hands a
  reader `JSON.stringify(fixture)` supplies the shape the reader already
  expects, so it cannot notice when the real file stops having that shape (four
  readers stayed green while parsing JSON against registries that had become
  CSV). Give the reader the file's text, or a string built by the same writer
  the generator uses, and let its own parse run. The cousin is the snag
  `stub-hides-the-wiring`: a stub that supplies exactly what the thing under
  test exists to obtain.
- **Reactive values fail `deepStrictEqual`.** `Alpine.$data(el)` and anything
  read through it are `@vue/reactivity` proxies; a strict structural compare
  rejects the proxy prototype ("same structure but not reference-equal"). Strip
  to plain first: `JSON.parse(JSON.stringify(v))`.

### Rolling jsdom + Alpine by hand

`bootstrap.mjs` encodes all of this; the list exists for when you're outside
it.

- **Node's own `Event` / `CustomEvent` globals** break cross-realm
  `dispatchEvent`: assign `global.Event = window.Event`, same for
  `CustomEvent`.
- **Expose the DOM globals Alpine reaches for:** `ShadowRoot`, `Node`,
  `HTMLElement`, `DocumentFragment`, `MutationObserver`, `Element`,
  `customElements`.
- **Polyfill `matchMedia`** (with a settable `matches`) and
  **`requestAnimationFrame`**, the latter on both the window and `global`;
  Alpine's `x-show` transitions call it bare in the Node realm.
- **Bind `getComputedStyle`** onto `global` (`window.getComputedStyle.bind(window)`):
  `x-transition` reads it bare to time transitions. Without it, a component
  carrying an `x-transition` throws on mount (`getComputedStyle is not defined`)
  in a `requestAnimationFrame` callback; jsdom's returns empty durations, so the
  transition resolves instantly.

## Gotchas

- On a partial render, check the intercept log for `MISS` before suspecting
  resolver semantics; an unvendored spec in a `/combine/` URL serves as empty.
- A package with no `jsdelivr`/`browser` field needs a `CDN_DEFAULT` entry in
  `cdn.mjs`, else the fallback picks `module`, an ESM file that throws inside
  a classic `<script>`.
- `cdn.mjs` mirrors jsDelivr's value-adds: `/+esm` imports get the package's
  ESM entry, and a requested `.min.*` falls back to the unminified file when
  the tarball ships none. One gap is in principle unfixable locally: real
  jsDelivr bundles a CJS dependency graph into ESM server-side, so a CJS-only
  package's `/+esm` import misses; no rendered page currently hits it.
- Import `alpinejs/dist/module.esm.js`, never bare `alpinejs`: the package has
  no `exports` map, CJS interop double-wraps the default export, and the
  symptom is `Alpine.start is not a function`.

## x-show hides on a tick and shows on a frame (2026-09-15)

`Alpine.nextTick()` is not enough to witness an element coming back. Alpine's
`x-show` is asymmetric: hiding writes `display: none` as the reactive queue
flushes, while showing runs through `toggleAndCascadeWithTransitions`, which
defers the restore to `requestAnimationFrame`. Under jsdom that frame lands on
a timer turn `nextTick` has already returned from.

The symptom is a test that passes on every hide and fails on every show, with
the element still carrying `style="display: none"` and the expression itself
evaluating true. That reads exactly like a dead reactive effect, which is the
wrong repair: `Alpine.evaluate(el, '<the x-show expression>')` returning the
right answer while the element stays hidden is the tell that the effect ran and
the frame did not.

Await a frame as well:

```js
const settle = async () => { await Alpine.nextTick(); await new Promise(r => setTimeout(r, 30)); };
```

`bootstrap.mjs` already installs `global.requestAnimationFrame`, so nothing is
missing; the callback simply has not run yet. Both directions land within a
frame in real Chromium, so a failure here is the harness reporting on itself
rather than a defect in the page (`node/test/estate-list-edit.test.mjs` uses
the settle above).

## Fallback: driving Chromium directly

For HTML that isn't a repo page (a scratch file, a `data:` URL, a non-gh.load
site), drive the pre-installed Chromium yourself; the binary inventory is in
[capabilities.md](capabilities.md#browsers--headless-rendering-available).

```js
import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--no-sandbox', '--ignore-certificate-errors'] });
const p = await b.newPage();
await p.goto('file:///tmp/site/page.html');
await p.screenshot({ path: '/tmp/shot.png', fullPage: true });
await b.close();
```

Chromium ships its own trust store and doesn't trust the sandbox's TLS
inspection CA, so any `https://` URL fails with
`net::ERR_CERT_AUTHORITY_INVALID` without `--ignore-certificate-errors`
(curl / Node / Python use the system bundle and don't need it). The flag
doesn't bypass the allowlist; denied hosts still return the proxy's 403 page,
just as page content.

## Parsing / testing HTML without a browser

| Tool | Lang | Runs `<script>`? | Use when |
|---|---|---|---|
| **cheerio** | Node | No | jQuery-style traversal of static markup |
| **linkedom** | Node | No | DOM API on static markup |
| **happy-dom** | Node | Sometimes (construction-dependent) | lighter DOM, partial JS |
| **jsdom** | Node | Yes (`runScripts: 'dangerously'`) | inline scripts must execute |
| **BeautifulSoup / lxml / selectolax / parsel** | Python | No | Python-side traversal |

## Tailwind generates a toggled utility lazily, not never (2026-07-26)

`@tailwindcss/browser@4` emits a utility's rule **the moment the class appears in
the DOM**, including when Alpine toggles it onto an element that was already
there. It watches the document and regenerates. A toggle-only utility therefore
works, and needs no workaround: a rule absent from the stylesheets before the
class appears is not yet generated, not missing. Measured on the Web Tools app,
before and after toggling `animate-spin rotate-180` onto a live
element:

| | `.truncate` | `.animate-spin` | `@keyframes spin` | `.rotate-180` |
|---|---|---|---|---|
| before the toggle | present | absent | absent | absent |
| after the toggle | present | present | present | present |

with `getComputedStyle(el).animationName === 'spin'` and `rotate === '180deg'`
after, against both the vendored `@tailwindcss/browser@4.3.3` and the bytes
jsDelivr serves the deployed page.

**The baked path does not change this.** A page built by the `bake-page` skill
has its CSS compiled ahead of time with no runtime observer, but that compiler
scans **source as text**, so a literal in `:class="open && 'rotate-180'"` is
found and kept. What breaks under baking is a class *assembled* from fragments
(`'ph-' + name`), which no text scan can see. That, not toggling, is the hazard
worth designing around, and it is the same hazard in both builds.

- **Two static glyphs swapped with `x-show`** (`ph-caret-down` / `ph-caret-up`,
  as `crumb-bar.js`, `repo-menu.js`, and `path-picker.js` do) is a fine way to
  build a caret, and is what a Phosphor icon swap needs anyway, since the glyph
  itself is a class. Read it as a style choice, not as a workaround for a
  Tailwind limitation that does not exist.
- **Assert on computed effect, not on the class attribute**, and not on
  stylesheet text. `getComputedStyle(el).animationName` is the honest check;
  `className.includes('animate-spin')` passes either way. Stylesheet text is
  worse than it looks: cross-origin sheets (daisyUI, Phosphor) throw on
  `cssRules` and silently contribute nothing, and Tailwind nests its output in
  `@layer`, so a naive `startsWith('.truncate')` scan reports absent for rules
  that are plainly there.

`isVisible` is separately misleading for a bottom sheet, which parks itself
off-screen with a transform rather than hiding, so it reads as visible when
closed; compare `getBoundingClientRect()` against the viewport instead.
