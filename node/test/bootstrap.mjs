// node/test/bootstrap.mjs — shared bootstrap for `npm test` (node --test).
//
// Two halves, matching the two kinds of code under lib/:
//
//  • loadKit(name, …) — run a lib/kits/*.js file in the Node realm against a
//    plain `window` object. Kits lazy-load third-party libraries via
//    `await import('<CDN url>')`; the loader rewrites those calls to pull the
//    npm-vendored copy through window.__testImport instead. One exception is
//    masked off first: compression.js's text.templates embeds the same URL
//    inside a template string that emits user-facing snippets, which must
//    reach the output byte-intact. Mappings live in KIT_IMPORTS. Same tactic
//    as node/render/preview.mjs's __pvImport shim, pared down for unit tests.
//
//  • makeWindow() + startAlpine() — the reusable jsdom + Alpine bootstrap that
//    docs/environment/testing.md ("Logic-testing Alpine components with jsdom")
//    previously derived by hand in each test: the cross-realm Event/CustomEvent
//    fix, the DOM globals Alpine reaches for, matchMedia (flippable) and
//    requestAnimationFrame polyfills, and startup warning/error capture.
//
// Each *.test.mjs runs in its own process under `node --test`, so the global
// patches makeWindow applies can't leak between test files.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { atEnd } from './at-end.mjs';

const require = createRequire(import.meta.url);
// Held before a test can fake the clock, so tick() and until() go on working.
const realTimeout = setTimeout;

// jsdom loads on the first makeWindow() call, not with this file: about a
// tenth of the files importing it need no window, and a warm import of jsdom
// costs each of them about 340 ms.
//
// jsdom's MutationObserver.disconnect() keeps the observer's list of nodes,
// and observe() appends to it. Alpine disconnects and observes again around
// every DOM write, and each disconnect walks the whole list. No node is
// observed after disconnect(), and the patch empties the list there.
// jsdom-observer.test.mjs fails if the patch stops applying.
export let observerPatched = false;
let JSDOM;
function loadJsdom() {
  if (JSDOM) return JSDOM;
  ({ JSDOM } = require('jsdom'));
  try {
    const { implementation: Observer } = require('jsdom/lib/jsdom/living/mutation-observer/MutationObserver-impl.js');
    const disconnect = Observer.prototype.disconnect;
    Observer.prototype.disconnect = function () { disconnect.call(this); this._nodeList = []; };
    observerPatched = true;
  } catch {}
  return JSDOM;
}
// Re-exported, not defined: it lives in node/repo-root.mjs so a consumer that
// needs no window, such as a git merge driver or a test, can have it without
// this file's other imports.
import { repoRoot } from '../repo-root.mjs';
export { repoRoot };
import { FRAME, KIT_FILES } from './fab-source.mjs';
export { deckGeometry, fakeLayout, fakeSpeech, fakeClock } from './fake-browser.mjs';

// gh-api.js's base64 statics, the real ones. The kits read them off window.GH
// (GH.toBase64, GH.toBase64url, GH.decode, GH.decodeBytes), which is on every
// page; a test whose window.GH is a fake of its own gives the fake these, so
// what it encodes is what a page would. Importing gh-api.js in Node is inert:
// it boots only where a page has set window.__ghBlobBoot. It is imported as a
// data: module, which Node reads as ESM without the "module type not specified"
// warning a plain import prints, since that warning would land in every test
// that asserts a quiet startup. The sourceURL is what a stack trace shows in
// place of the encoded file.
export const { default: RealGH } = await import('data:text/javascript;base64,'
  + Buffer.from(readFileSync(path.join(repoRoot, 'lib/gh-api.js'), 'utf8') + '\n//# sourceURL=lib/gh-api.js').toString('base64'));
export const GH_BASE64 = {
  toBase64: RealGH.toBase64, toBase64url: RealGH.toBase64url,
  decode: RealGH.decode, decodeBytes: RealGH.decodeBytes,
};
// Give a fake GH (a class or a plain object) whichever of them it lacks.
export const withBase64 = (fake) => {
  for (const [k, v] of Object.entries(GH_BASE64)) if (!(k in fake)) fake[k] = v;
  return fake;
};

// What the page's GH makes of a failed read (gh-api.js, "Found, absent or
// unread"), given to any GH put on window `w`: a fake says what GitHub answers,
// and the real code reads it. A note goes to `w.__note`.
const AGES = new Function('window', readFileSync(path.join(repoRoot, 'lib/gh-fetch.js'), 'utf8'));
const READS = ['path', 'token', 'job', 'failure', 'found', 'why', 'readEach', 'leftOut', 'atLeast', 'prState', 'once', 'sha256', 'gitSha'];
export function withReads(w) {
  w.__job ??= (name, opts, fn = opts) => fn();   // gh-boot.js gives every page one
  const own = new Function('window', 'GH', 'return { ' + READS.map((k) => RealGH[k]).join(', ') + ' }')(w, RealGH);
  // gh-store.js's append and fold, over whatever reads and writes the test's client has.
  const page = Object.create(w, { GH: { value: class {}, configurable: true } });
  // Its ages are gh-fetch.js's; the short one is made from whatever long one the test has.
  AGES(page); new Function('window', readFileSync(path.join(repoRoot, 'lib/gh-store.js'), 'utf8'))(page);
  const { append, fold } = page.GH.prototype, { ago } = page.GH;
  delete page.GH;
  const agoShort = (d, now) => w.GH.ago(d, now).replace(' ago', '').replace('just now', 'now');
  // A client that answers paths alone also gives a file's bytes, and the listing
  // and the blobs of state/, whose files a page reads by sha once it has them
  // (kits/state-files.js). The sha is the text, so it moves with it.
  const encode = (t) => new TextEncoder().encode(t), shaOf = (t) => 'text ' + t, STATE = ['configs', 'activity', 'sessions'].map((k) => k + '.json');
  const extra = { append, fold, readRef() { return this.ref || 'main'; },
    async bytes(p, o) { const f = await this.get(p, o), bytes = encode(f.text); return { ...f, bytes, sha: shaOf(f.text), size: bytes.length }; } };
  const byPath = (proto, req = async () => ({})) => {
    proto._blobBytes = async (sha) => encode(sha.slice(5));
    proto.req = async function (p, o) {
      if (!/^git\/trees\/[^:]+:state$/.test(p)) return req.call(this, p, o);
      const got = await Promise.all(STATE.map((f) => this.get('state/' + f, o).catch((e) => { if (e?.status === 404 || e?.code === 'ENOENT') return null; throw e; })));
      return { tree: STATE.map((path, i) => ({ path, type: 'blob', sha: got[i] && shaOf(got[i].text) })).filter((e) => e.sha) };
    };
  };
  const give = (gh) => {
    if (gh) { gh.ago ??= ago; gh.agoShort ??= agoShort; for (const k of READS) if (!gh[k] || gh[k] === RealGH[k]) gh[k] = own[k]; gh.FRESH ??= RealGH.FRESH; }
    if (gh?.prototype) for (const [k, fn] of Object.entries(extra)) gh.prototype[k] ??= fn;
    if (gh?.prototype?.get && !gh.prototype._blobBytes) byPath(gh.prototype, gh.prototype.req);
    return gh;
  };
  let gh = give(w.GH ?? {});   // every page has one before its first kit
  Object.defineProperty(w, 'GH', { configurable: true, enumerable: true, get: () => gh, set: (v) => { gh = give(v); } });
  return w;
}

// CDN url → vendored loader. Each must return what the kit's `await import()`
// would have resolved to (a module-namespace-like object).
export const KIT_IMPORTS = {
  'https://cdn.jsdelivr.net/npm/idb-keyval@6/+esm': () => import('idb-keyval'),
  // require(), not import — brotli-wasm's `exports.import` points at the
  // wasm-bundler web entry, which Node can't resolve. The CJS entry mirrors
  // the web shape: `.default` is a promise of { compress, decompress }, so
  // the kit's `.then(m => m.default)` chain lands on the same module.
  'https://unpkg.com/brotli-wasm@3.0.0/index.web.js?module': async () => require('brotli-wasm'),
  'https://unpkg.com/acorn@8.11.3/dist/acorn.mjs': () => import('acorn'),
  'https://cdn.jsdelivr.net/npm/fast-xml-parser@4.5.1/+esm': () => import('fast-xml-parser'),
  'https://cdn.jsdelivr.net/npm/flat@6.0.0/+esm': () => import('flat'),
  // JSZip's package has no ESM entry, so `import('jszip')` in Node lands on the
  // CJS interop object whose `.default` is the constructor. That is the same
  // shape the kit's `.then(m => m.default)` expects from the CDN's +esm build,
  // so no wrapper is needed. Vendored so kits/xlsx.js's readZip and readMashup
  // can be tested here rather than browser-side only.
  'https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm': () => import('jszip'),
  // ExcelJS is the WRITER behind kits/xlsx-write.js, and the npm package's
  // main entry is the same bundle jsDelivr serves as `+esm`. Under Node's CJS
  // interop the constructor namespace lands on `.default`, which is the shape
  // the kit's `m.default ?? m` already expects from the CDN build.
  'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/+esm': () => import('exceljs'),
  'https://cdn.jsdelivr.net/npm/pako@2.1.0/+esm': () => import('pako-git'),
};

// Run lib/kits/<name>.js against `window` (a plain object is fine for kits —
// they only assign their global onto it). Bare identifiers in the kit source
// (btoa, Blob, CompressionStream, indexedDB, DOMParser, …) resolve in the Node
// global scope: Node 22 provides all but DOMParser natively; tests that need
// DOMParser or indexedDB set globalThis.DOMParser (from jsdom) or import
// 'fake-indexeddb/auto' themselves. `console` is shadowed by a parameter so a
// kit that wraps console methods (kits/console.js) can't touch the real one.
// An async kit body (gh.load shape: `return (async () => …)()`) finishes
// registering after its awaits; callers await `w.__kitReturn` for that.
export function loadKit(name, { window: w = {}, imports = KIT_IMPORTS, console: cons = console } = {}) {
  const file = path.join(repoRoot, 'lib', 'kits', name.endsWith('.js') ? name : `${name}.js`);
  let src = readFileSync(file, 'utf8');
  // Mask the template-literal import (it must survive byte-intact), rewrite
  // every real call site for a mapped URL, then unmask.
  const MASK = '@@KEEP_IMPORT@@';
  src = src.split("await(await import(").join(`await(await ${MASK}(`);
  for (const url of Object.keys(imports)) {
    src = src.split(`import('${url}')`).join(`window.__testImport('${url}')`);
  }
  src = src.split(MASK).join('import');
  w.__testImport ??= (url) => {
    const loader = imports[url];
    if (!loader) return Promise.reject(new Error(`bootstrap: no KIT_IMPORTS mapping for ${url}`));
    return Promise.resolve(loader());
  };
  // The address grammar is standing equipment for kits as it is for
  // components (STANDING, below): gh-boot loads it before any page chain. So
  // is gh-api.js's base64, on whatever window.GH the test has, or a bare one,
  // and the byte-count rule, window.Traffic.fmtBytes.
  if (!w.RepoAddress && file !== ADDRESS_KIT) new Function('window', readFileSync(ADDRESS_KIT, 'utf8'))(w);
  if (!w.DocKinds && file !== DOC_KINDS_KIT) new Function('window', readFileSync(DOC_KINDS_KIT, 'utf8'))(w);
  if (file !== TRAFFIC_KIT) withTraffic(w);
  withReads(w);
  withMarkdown(w);
  withBase64(w.GH ??= {});
  w.__kitReturn = new Function('window', 'console', src)(w, cons);
  return w;
}
const ADDRESS_KIT = path.join(repoRoot, 'lib', 'kits', 'repo-address.js');
const DOC_KINDS_KIT = path.join(repoRoot, 'lib', 'kits', 'doc-kinds.js');
const TRAFFIC_KIT = path.join(repoRoot, 'lib', 'kits', 'traffic.js');

// The byte-count rule a view or kit reads at call time (window.Traffic.fmtBytes),
// installed the way gh-boot does it, before any page chain. makeWindow and
// loadKit call it; a test that builds its own bare window calls it on that.
export function withTraffic(w) {
  if (!w.Traffic) new Function('window', readFileSync(TRAFFIC_KIT, 'utf8'))(w);
  return w;
}

// window.markdownHtml, vanilla-bundle.js's one route from Markdown to HTML,
// window.esc, its one way to escape text, window.h, its element builder,
// window.mountTemplate, which places a component's markup, window.viewParts and window.partSeat, which
// opens a component's parts, window.plural, a count and its noun, window.loadAsset, a library by its address, window.saveFile, a download, window.hasWords, a filter box's test,
// and window.copy,
// which every page has before its first kit. Only those are given:
// a test that needs another of the bundle's helpers runs the bundle. The bundle runs
// on a stand-in that reads through to `w`, so marked and DOMPurify are the
// ones `w` has at call time.
const VANILLA = path.join(repoRoot, 'lib', 'vanilla-bundle.js');
export function withMarkdown(w) {
  if (w.markdownHtml) return w;
  const own = Object.create(w, { __vanilla_bundle_loaded: { value: false, writable: true } });
  // Its timers are the window's, as on a page, so closing the window cancels
  // them. On Node's own, a download's minute held the test file open.
  const timers = ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'];
  new Function('window', 'document', ...timers, readFileSync(VANILLA, 'utf8'))(own, w.document,
    ...timers.map((k) => (...a) => (w[k] ?? globalThis[k])(...a)));
  w.markdownHtml = own.markdownHtml;
  for (const k of ['esc', 'plural', 'h', 'copy', 'mountTemplate', 'viewParts', 'partSeat', 'loadAsset', 'saveFile', 'hasWords']) w[k] ??= own[k];
  return w;
}

// Once the file's last test has ended, every window makeWindow() handed out is
// checked and closed. A timer still pending in an open window (a toast's 8 s, a
// poll's 15 s) would keep the process alive until it fired, with nothing left
// to test. An error raised after the last test is reported as before, except
// one inside a page timer the close cancelled, which no longer runs. The list
// is weak: a pending timer holds its own window, and a window nothing holds
// needs no closing.
//
// The check: a binding that throws leaves its part of the page blank, and a test
// that asserts on another part stays green. So an Alpine expression error still
// in `problems` fails the file. A case that means to cause one takes it out,
// with problems.splice(0), and asserts on what it took.
// jsdom-window-close.test.mjs checks both.
const windows = [], printed = [];
atEnd(async () => {
  // Work the last test left in flight (a $nextTick, a faked read) finishes on
  // the page as it was.
  await new Promise((r) => realTimeout(r, 20));
  await tick(3);
  // A file with two windows has the error in both lists; out of one is taken.
  const errors = [...new Set(printed.flatMap(({ all }) => [...all]))].filter((text) => text.startsWith('Alpine Expression Error')
    && printed.every(({ all, problems }) => !all.has(text) || problems.some((p) => p[1] === text)));
  const open = windows.map((ref) => ref.deref()).filter((w) => w?.document);
  // Empty the page first, so components run destroy() while it has a document.
  for (const w of open) w.document.body?.replaceChildren();
  await tick(1);
  for (const w of open) w.close();
  if (errors.length) assert.fail(`Alpine printed ${errors.length} different expression error(s) that no case looked at. Give the page what it `
    + 'reads, or, where the error is what a case is about, take it out with problems.splice(0).\n' + errors.slice(0, 5).map((e) => e.replace(/\s+/g, ' ').trim()).join('\n'));
});

// A browser runs the promises a frame's callback left before it calls the next
// callback. jsdom calls them all in one go, so Alpine's x-show, whose hide waits on
// a promise and whose show does not, could draw a hide over the show after it. Each
// callback gets a task of its own here, which puts them in a browser's order.
function framesInOrder(window) {
  const { requestAnimationFrame: ask, cancelAnimationFrame: cancel, setTimeout: soon, clearTimeout: never } = window;
  const waiting = new Map();
  window.requestAnimationFrame = (fn) => {
    const id = ask.call(window, (t) => waiting.set(id, soon.call(window, () => { waiting.delete(id); fn(t); }, 0)));
    return id;
  };
  window.cancelAnimationFrame = (id) => { cancel.call(window, id); never.call(window, waiting.get(id)); waiting.delete(id); };
}

// jsdom window prepared for the real Alpine runtime. Returns:
//   window   — the jsdom window (runScripts: 'dangerously')
//   setMedia(matches) — flip every matchMedia query the page has made and fire
//              their 'change' listeners (single-breakpoint semantics: every
//              query flips together, which fits components watching one query)
//   problems — [level, message] pairs captured from window+global console
//              warn/error and window 'error' events; assert it stays empty to
//              catch eager-binding startup throws (see testing.md)
// `url` sets the document's location, which matters for any component that
// reads its own query string (?use= being the one that pins a preview ref).
export function makeWindow({ html = '<!doctype html><html><body></body></html>',
                             url = 'https://localhost/test/' } = {}) {
  const dom = new (loadJsdom())(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true, // provides requestAnimationFrame + performance
    url,
  });
  const { window } = dom;
  windows.push(new WeakRef(window));
  framesInOrder(window);

  // Node ships its own global Event/CustomEvent; Alpine (imported in the Node
  // realm) mints events with them and dispatches on jsdom nodes, which throws
  // cross-realm. Point the globals at the jsdom realm's constructors.
  global.Event = window.Event;
  global.CustomEvent = window.CustomEvent;

  // DOM globals Alpine dereferences bare.
  for (const k of ['ShadowRoot', 'Node', 'HTMLElement', 'DocumentFragment',
                   'MutationObserver', 'Element', 'customElements']) {
    global[k] = window[k];
  }
  global.window = window;
  global.document = window.document;

  // The streams/fetch surface, which jsdom ships none of: no CompressionStream,
  // no ReadableStream, no Response, and a Blob whose .stream() is missing. Every
  // real browser has all four, so a component that compresses (the stage's
  // gz link payload) would be untestable here for a reason that has nothing to
  // do with the component. Node's own implementations are copied in, together,
  // so they stay in ONE realm: mixing jsdom's Blob with Node's CompressionStream
  // is what fails first. Same rationale as the matchMedia polyfill below.
  for (const name of ['ReadableStream', 'WritableStream', 'TransformStream',
                      'CompressionStream', 'DecompressionStream', 'Response']) {
    if (!window[name] && globalThis[name]) window[name] = globalThis[name];
  }
  if (!window.crypto?.subtle && globalThis.crypto?.subtle) {
    try {
      Object.defineProperty(window, 'crypto', { value: globalThis.crypto, configurable: true });
    } catch {}
  }
  try {
    if (typeof new window.Blob(['x']).stream !== 'function') window.Blob = globalThis.Blob;
  } catch { window.Blob = globalThis.Blob; }

  // The reader is on the page and it is served over https, as a copy needs.
  window.document.hasFocus = () => true;
  window.isSecureContext ??= true;

  // matchMedia polyfill with settable matches + change events.
  const mqls = [];
  window.matchMedia = (query) => {
    const listeners = new Set();
    const mql = {
      media: query,
      matches: false,
      onchange: null,
      addEventListener: (t, fn) => { if (t === 'change') listeners.add(fn); },
      removeEventListener: (t, fn) => { listeners.delete(fn); },
      addListener: (fn) => listeners.add(fn),
      removeListener: (fn) => listeners.delete(fn),
      dispatch: () => { for (const fn of [...listeners]) fn({ matches: mql.matches, media: query }); },
    };
    mqls.push(mql);
    return mql;
  };
  const setMedia = (matches) => { for (const m of mqls) { m.matches = matches; m.dispatch(); } };

  window.requestAnimationFrame ??= (cb) => setTimeout(() => cb(Date.now()), 0);
  // Alpine's x-show transitions call these bare in the Node realm.
  global.requestAnimationFrame = window.requestAnimationFrame.bind(window);
  global.cancelAnimationFrame = window.cancelAnimationFrame?.bind(window) ?? clearTimeout;
  // x-transition reads getComputedStyle (bare) to time transitions; jsdom's
  // returns empty durations, so Alpine treats them as instantaneous.
  global.getComputedStyle = window.getComputedStyle.bind(window);

  // Startup warning/error capture: window console (component code) AND the
  // Node-global console (Alpine itself runs in the Node realm).
  const problems = [], all = new Set();
  printed.push({ problems, all });
  window.addEventListener('error', (e) => problems.push(['error', e.error?.message ?? e.message]));
  for (const cons of [window.console, console]) {
    for (const level of ['warn', 'error']) {
      const orig = cons[level].bind(cons);
      cons[level] = (...args) => { const text = args.map(String).join(' '); all.add(text); problems.push([level, text]); orig(...args); };
    }
  }

  withReads(withMarkdown(withTraffic(window)));
  runLib(window, 'lib/kits/repo-mark.js', 'lib/kits/authored-tip.js');   // loaded ahead of every view
  return { dom, window, setMedia, problems };
}

// Stop Alpine turning an expression error into a process-level throw.
//
// Alpine's normalErrorHandler warns AND rethrows asynchronously
// (`setTimeout(() => { throw error }, 0)`), so the console line is a copy and
// the throw itself lands wherever the event loop happens to be by then. Under
// `node --test` that is fatal and its victim is arbitrary: a test still
// running takes the failure, and if none is running the runner reports
// "generated asynchronous activity after the test ended" and fails the WHOLE
// FILE with every subtest green.
//
// That is what made branch-brief-groups.test.mjs flaky at roughly one full
// suite run in seven, here and on CI. Collapsing a registry group removes the
// `x-if` holding its cards, and Alpine re-evaluates those cards' bindings once
// against the scope it has already popped: `tab is not defined` and 239 of its
// kin, all on a timer nobody awaits. Nothing decided pass or fail but whether
// that timer beat the test to the exit, which is why it moved with machine
// load and why the file failed with all its assertions passing.
//
// The errors are not silenced. The handler still warns, so the `problems`
// array collects them exactly as before and any test can assert on them. Only
// the rethrow goes, because a throw on an unawaited timer is not a test
// result: it fails whichever test it lands on, which may be one that has
// nothing to do with it.
export function captureAlpineErrors(Alpine) {
  Alpine.setErrorHandler((error, el, expression) => {
    const msg = error?.message ?? String(error ?? 'No error message given.');
    console.warn(`Alpine Expression Error: ${msg}\n\n`
      + (expression ? `Expression: "${expression}"\n\n` : ''), el);
  });
}

// What gh-boot's BOOT manifest puts on every loader page before Alpine starts,
// and which a component may therefore read without loading it itself. A unit
// harness that omits it is not a smaller page, it is a page that cannot exist:
// the component reads `window.claudeMark` in an `x-html`, so leaving it out
// turns every mount into an Alpine expression error and a test asserting
// "mounting is quiet" fails for a reason that is the harness's, not the code's.
// Kept to what a component actually reaches for, so a test still fails when a
// real dependency goes missing (see the `stub-hides-the-wiring` snag). The
// address grammar is another: components read window.RepoAddress at call
// time, since lib/kits/repo-address.js owns the owner/repo[@ref]:path grammar,
// a document's kind is window.DocKinds', the assistant prefixes a branch label drops are window.AssistantMark's, a
// repository's mark is window.RepoMark's, and every byte count a view shows is
// window.Traffic.fmtBytes'.
const STANDING = ['lib/kits/repo-address.js', 'lib/kits/doc-kinds.js', 'lib/kits/claude-mark.js', 'lib/kits/assistant-mark.js', 'lib/kits/repo-mark.js', 'lib/kits/traffic.js'];

// The registry's three crawl caches as a page holds them (lib/kits/state-files.js),
// for a test's list of files. forgetFiles drops the page's copies, so the next
// read asks the test's GitHub again.
export const STATE_FILES = ['lib/kits/last-write.js', 'lib/kits/kept-files.js', 'lib/kits/state-files.js'];
export const forgetFiles = (window) => window.dispatchEvent(new window.Event('web-tools:token-changed'));

// Import the real Alpine, register it on the window, run each component file
// in the window realm (they hook 'alpine:init'), start Alpine, and let the
// first effects flush. Component paths are repo-relative; the standing
// equipment above is prepended, exactly as gh-boot orders it.
// `plugins` names Alpine plugins a page registers itself: ['collapse'].
export async function startAlpine(window, componentPaths = [], { kits = true, plugins = [] } = {}) {
  // The ESM file, not the package root: the package has no `exports` map, so
  // bare 'alpinejs' resolves to the CJS build, whose default export arrives
  // double-wrapped under Node's interop (and it news a MutationObserver at
  // import time, so makeWindow must already have run either way).
  const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
  captureAlpineErrors(Alpine);
  window.Alpine = Alpine;
  // The launcher's parts run ahead of it, so one under test holds them all from
  // the start; `kits: false` leaves them to be loaded on first use, as a page does.
  const parts = kits && componentPaths.includes(FRAME) ? KIT_FILES.filter(f => !componentPaths.includes(f)) : [];
  for (const p of plugins) Alpine.plugin((await import(`@alpinejs/${p}/dist/module.esm.js`)).default);
  runLib(window, ...STANDING, ...parts, ...componentPaths);
  Alpine.start();
  await tick(3);
  return Alpine;
}

// Run files of this repository in the window, in the order given, as a page's
// loader does: runLib(window, 'lib/kits/csv.js', 'lib/vanilla-bundle.js'). For a
// lib/kits file that imports a library from a CDN, use loadKit. A plain object
// will do for a window, for a file that touches no document.
export function runLib(window, ...paths) {
  const F = window.Function ?? Function;
  for (const p of paths) new F('window', readFileSync(path.join(repoRoot, p), 'utf8'))(window);
  return window;
}

// Mount a component on the page startAlpine() started, and return its element,
// its data, and done(), which destroys and removes it. `what` is markup whose
// first element is the component, or the x-data expression alone:
//   await mount(window, '<div x-data="fab()" data-path="pages/index.html"></div>')
//   await mount(window, 'viewer()')
//   await mount(window, 'sessionBrief', { props: { repo, record } })   its argument
//   await mount(window, 'branchBrief', { props, parent: host })        inside `host`
// Its first drawing is done by then; `until` whatever it still has to read.
export async function mount(window, what, { props, parent = window.document.body } = {}) {
  const { Alpine, document } = window;
  let el;
  if (what.trim().startsWith('<')) {
    const t = document.createElement('template');
    t.innerHTML = what;
    el = document.importNode(t.content.firstElementChild, true);
  } else {
    el = document.createElement('div');
    const n = props === undefined ? 0 : (window.__props ??= []).push(props);
    el.setAttribute('x-data', n ? `${what}(window.__props[${n - 1}])` : what);
  }
  parent.append(el);
  Alpine.initTree(el);
  await tick(3);
  return { el, data: Alpine.$data(el), done() { Alpine.destroyTree(el); el.remove(); } };
}

// Let queued microtasks / $nextTick callbacks flush before asserting.
export const tick = async (n = 2) => {
  for (let i = 0; i < n; i++) await new Promise((r) => realTimeout(r, 0));
};

// Wait for a CONDITION, not a count. tick(n) guesses how many flushes a chain
// of dependent effects takes, and the guess ages: one more binding lengthens
// the chain, and under `npm test` the files share a machine and every flush
// stretches, so a count that held on its own file fails beside another (snag
// tick-count-guesses-a-chain). until() polls `read` until it returns something
// truthy, within a bound of time rather than of flushes, and returns what it
// read, so the assertion after it fails on the real value. Given `what`, a
// timeout fails here instead, naming what never arrived. A read that throws
// (the element is not drawn yet) counts as not yet, except the last one.
export async function until(read, what, ms = 8000) {
  const t0 = performance.now();
  // A look can be slow, a whole tab's text on a busy machine. The page then gets
  // as long as the look took, to draw in, and time alone does not end the wait.
  for (let looks = 0; ; looks++) {
    const began = performance.now(), late = began - t0 > ms && looks > 40;
    let v;
    try { v = read(); } catch (e) { if (late && !what) throw e; v = undefined; }
    if (v) return v;
    if (late) {
      if (what) assert.fail('timed out waiting for ' + what);
      return v;
    }
    await new Promise((r) => realTimeout(r, Math.max(10, performance.now() - began)));
  }
}

// Taps the newest toast that offers an undo, and waits for the save it makes:
// `saves` is the test's own list of them.
export async function tapUndo(Alpine, saves) {
  const n = saves.length;
  [...Alpine.store('toasts')].filter((t) => t.action?.label === 'Undo').at(-1).action.run();
  await until(() => saves.length > n, 'the undo to be saved');
}

// What a reader can see of a mounted element, for a test that asks whether two
// states can be told apart: the text of everything not hidden by x-show,
// `hidden` or the `hidden` class, with each tip and label. Two states that read
// the same here look the same on the page, whatever the component knows.
export function readerSees(el) {
  const out = [];
  const walk = (n) => {
    if (n.nodeType === 3) { const t = n.textContent.replace(/\s+/g, ' ').trim(); if (t) out.push(t); return; }
    if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE)$/.test(n.tagName)) return;
    if (n.style?.display === 'none' || n.hidden || n.classList.contains('hidden')) return;
    for (const a of ['data-title-tip', 'aria-label', 'title', 'placeholder']) {
      const v = n.getAttribute(a);
      if (v) out.push('[' + v.replace(/\s+/g, ' ').trim() + ']');
    }
    n.childNodes.forEach(walk);
  };
  walk(el);
  return out.join('\n');
}

// The same once the element has stopped changing: x-show and the lazy parts of
// a view land some frames after the data does, so a fixed pause would compare
// one state half drawn with another finished.
export async function readerSettles(el, { quiet = 200, most = 4000 } = {}) {
  let was = readerSees(el), since = Date.now();
  for (const end = since + most; Date.now() < end && Date.now() - since < quiet;) {
    await new Promise((r) => setTimeout(r, 20));
    const now = readerSees(el);
    if (now !== was) { was = now; since = Date.now(); }
  }
  return was;
}
