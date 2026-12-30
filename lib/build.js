// build.js — the single source of truth for "the build": a page's gh.load
// chain frozen into one self-resolving, offline artifact.
//
// Two consumers share this one emitter so the format can't drift:
//   - node/build/build.mjs (Node) feeds it a statically-walked cache (node/build/graph.mjs)
//     and writes dist/<page>.js.
//   - kits/export.js (browser) feeds it the runtime __loadedScripts cache and
//     bakes the result into a downloadable, fully-offline page.
//
// The build is the real gh-api.js loader with GH.prototype.get overridden by an
// inlined path -> source cache. The actual loader runs (same wrap+execute,
// gh-boot registry, read() tracking); only the bytes come from memory. Third-party
// libs are untouched — they stay on the page's CDN tags.
//
// window.buildKit:
//   emit({ ghApiSrc, cache, data?, repo, defaultRef, header?, extraBoot?, bare?, defer?, later? }) -> string
//       Assemble the build JS. `cache` is { 'lib/<path>': source }, keyed by what
//       GH.prototype.get receives. `ghApiSrc` is raw lib/gh-api.js (emit strips its
//       auto-bootstrap tail + `export default`). Optional `data` is
//       { '<read path>': value }, which overrides read() the way `cache` overrides
//       get(): the zip export can lay data beside the HTML as sibling files, but a
//       single-file copy has nowhere to put them, so the values ride inside.
//       Optional `extraBoot` is a list of gh.load paths run after gh-boot.js; the
//       pre-build and the app build use it to load their components and
//       alpine-bundle.js. Default []. `bare` says the cache's files carry no
//       comments (node/build/bundle-text.mjs): such a build answers a read that
//       will RUN the text, get(path, { run: true }), and leaves every other read
//       of the same path to the repository, whose copy is whole. A viewer, a
//       hover card, the Map's Comments tab and an editor that writes the file
//       back all read through get().
//       `defer` is { 'lib/<path>': [globals, components] }, the files that do
//       nothing when they run but set those names on window and register those
//       Alpine components (node/build/registrations.mjs reads which). Loading
//       one then holds it back: the names answer as if it had run, and the first
//       that is asked for runs it, from the cache, before it answers. So a page
//       may load a file for everyone and pay for it only where it is used.
//       `later` is { file, paths }: the build is in two, and `file`, beside it, holds
//       those paths. load() of one waits for that file, and the page calls GH.rest()
//       to have it ahead of time, once what the reader came for is on screen.
//   emitLater({ cache, header? }) -> string
//       That second file, from the texts of those paths.
//   bake(pageHtml, buildJs) -> string
//       Carry the build in the page and point its entry.js import at it, so the
//       page boots from the inlined cache with no network. The build rides
//       verbatim in a text/plain <script> and becomes a blob: URL; the page's own
//       import() loads that. Works for both boot styles (the import's return is
//       `export default GH`, and the build also sets window.gh/GH + runs gh-boot
//       via top-level await).
//   bakeable(pageHtml) -> boolean
//       Whether bake() has an import to rewrite. A page with no lib chain at all is
//       already self-contained, so a caller should pass its source through untouched
//       rather than treat the missing import as a failure.
//   collectCache(gh, opts?) -> { ghApiSrc, cache, bare, missed } (browser; async)
//       Gather the cache at runtime: fetch lib/gh-api.js, then lib/<path> for every
//       own-code entry in window.__loadedScripts (gh-api.js excluded — it's the
//       loader, not a cached file). `bare` is emit's, true when the files came
//       out of a bare build. `missed` names the files that could not be read,
//       which the build fetches when it runs.
//   stripLoader(ghApiSrc) -> string
//       The step emit() applies to `ghApiSrc`: cut the auto-bootstrap tail and
//       turn `export default class GH` into a plain class declaration.
(() => {
  const LOADER_CUT = '// Auto-bootstrap when loaded';

  // gh-api.js minus its auto-bootstrap tail and `export default`,
  // leaving the console-capture IIFE + the GH class as a plain declaration.
  const stripLoader = (ghApiSrc) => {
    if (!/export\s+default\s+class\s+GH/.test(ghApiSrc)) return ghApiSrc;   // already done
    const cut = ghApiSrc.indexOf(LOADER_CUT);
    if (cut < 0) throw new Error('gh-api.js has no line "' + LOADER_CUT + '", where its own start-up begins');
    return ghApiSrc.slice(0, cut).trimEnd().replace(/export\s+default\s+class\s+GH/, 'class GH') + '\n';
  };

  // A text as a string literal whose lines are lines of the build, each line
  // break written as \n and continued with a backslash. Git then merges two
  // edits to one file here as it does in lib/, where one line would hold the
  // whole file. A template literal does the same and takes V8 twice as long to
  // read (52 ms against 26 for the app's build).
  const quote = (text) => JSON.stringify(text).replace(/\\\\|\\n/g, m => (m === '\\n' ? '\\n\\\n' : m));

  const entriesOf = (cache) => Object.keys(cache).map(k => `  ${JSON.stringify(k)}: ${quote(cache[k])},`).join('\n');

  // The second file of a build in two: the files `later` names, as a module.
  const emitLater = ({ cache, header = '' }) => `${header}export default {\n${entriesOf(cache)}\n};\n`;

  const emit = ({ ghApiSrc, cache, data = null, repo, defaultRef, header = '', extraBoot = [], bare = false, defer = null, later = null }) => {
    const loader = stripLoader(ghApiSrc);
    const entries = entriesOf(cache);
    // Extra boot steps run after gh-boot.js, inside the same window block. The
    // pre-build (node/build/build-lib.mjs) uses this to register every Alpine
    // component and boot alpine-bundle.js. Per-page builds pass none, so their
    // emitted output is unchanged.
    const extra = extraBoot.length
      ? '\n' + extraBoot.map(p => `  await window.gh.load(${JSON.stringify(p)});`).join('\n')
      : '';
    // read() is the data twin of get(), so it gets the same treatment: values
    // inlined, checked before the local <script src> probe (which would 404 in a
    // paste-and-render context) and before any network call. Installed ahead of
    // gh-boot, so gh-boot's __reads recorder still wraps the outermost read.
    const dataBlock = data && Object.keys(data).length ? `
// path -> resolved value for every read() the page performed. Consulted before
// read()'s local probe and before the network, so the data travels in the file.
const __DATA = {
${Object.keys(data).map(k => `  ${JSON.stringify(k)}: ${JSON.stringify(data[k])},`).join('\n')}
};

// The same rule as the code cache: a baked value is that build's, so a read
// that resolves to another repository or ref goes to the network.
const __read = GH.prototype.read;
GH.prototype.read = async function (p) {
  if (Object.prototype.hasOwnProperty.call(__DATA, p) && this.repo === __REPO &&
      (typeof this.readRef === 'function' ? this.readRef(p) : this.ref) === __BUNDLE_REF) return __DATA[p];
  return __read.call(this, p);
};
` : '';
    // A build with nothing to defer carries none of this.
    const deferBlock = defer && Object.keys(defer).length ? `
// path -> [globals, components]: the files load() holds back. The rule is that
// nothing can tell, so each name stands in for the file: a getter on window,
// and a component that registers under the real one's name. The first use of
// any of them runs the file, at once, since its text is already here.
const __DEFER = {
${Object.keys(defer).map(k => `  ${JSON.stringify(k)}: ${JSON.stringify(defer[k])},`).join('\n')}
};
// Alpine has asked for registrations: what comes later registers at once.
let __alpineUp = typeof window !== 'undefined' && !!window.Alpine?.data;
if (typeof document !== 'undefined') document.addEventListener('alpine:init', () => { __alpineUp = true; }, { once: true });
const __holdBack = (globals, components, run) => {
  let ran = false;
  const made = {};
  const now = () => {
    if (ran) return;
    ran = true;
    for (const g of globals) delete window[g];
    if (!__alpineUp) return void run();
    // The file registers in an alpine:init listener, and that moment is past:
    // its listener is called here, and what it registers is kept for the
    // component that stood in for it.
    const Alpine = window.Alpine, data = Alpine.data, listen = document.addEventListener;
    const mine = Object.getOwnPropertyDescriptor(document, 'addEventListener');
    Alpine.data = (name, make) => { made[name] = make; return data.call(Alpine, name, make); };
    document.addEventListener = function (type, fn, ...rest) { return type === 'alpine:init' ? void fn.call(document) : listen.call(this, type, fn, ...rest); };
    try { run(); } finally {
      Alpine.data = data;
      if (mine) Object.defineProperty(document, 'addEventListener', mine); else delete document.addEventListener;
    }
  };
  // A name already taken: the file has the last word on it, so it runs.
  if (globals.some(g => g in window)) return now();
  for (const g of globals) Object.defineProperty(window, g, { configurable: true, enumerable: true,
    get() { now(); return window[g]; }, set(v) { now(); window[g] = v; } });
  const standIn = () => { if (!ran) for (const c of components) window.Alpine.data(c, function (...args) { now(); return made[c].apply(this, args); }); };
  if (__alpineUp) standIn(); else document.addEventListener('alpine:init', standIn, { once: true });
};
const __run = GH.prototype.run, __held = new Set();
GH.prototype.run = function (path, text) {
  const file = this.loadBase + path;
  if (typeof window === 'undefined' || __held.has(file) || !Object.prototype.hasOwnProperty.call(__DEFER, file) || text !== __CACHE[file]) return __run.call(this, path, text);
  __held.add(file);
  __holdBack(...__DEFER[file], () => __run.call(this, path, text));
};
` : '';
    // A build in one file carries none of this.
    const laterBlock = later ? `
// The rest of the files, in a second file beside this one. It is fetched when
// load() is asked for any of them, or when the page has nothing better to do and
// says so (GH.rest). A build run from a blob: address has no neighbour, so it
// asks GitHub for the second file of its own ref.
const __LATER = new Set([
${later.paths.map(p => `  ${JSON.stringify(p)},`).join('\n')}
]);
let __rest = null;
const __restOf = async () => {
  const name = ${JSON.stringify(later.file)}, here = String(import.meta.url);
  let m;
  if (/^(https?|file):/.test(here)) m = await import(new URL(name, here).href);
  else {
    const res = await fetch('https://raw.githubusercontent.com/' + __REPO + '/' + __BUNDLE_REF + '/dist/' + name, { cache: 'no-store' });
    if (!res.ok) throw new Error(name + '@' + __BUNDLE_REF + ' answered HTTP ' + res.status);
    const url = URL.createObjectURL(new Blob([await res.text()], { type: 'text/javascript' }));
    try { m = await import(url); } finally { URL.revokeObjectURL(url); }
  }
  for (const p of __LATER) if (Object.prototype.hasOwnProperty.call(m.default, p)) __CACHE[p] = m.default[p];
  __LATER.clear();
};
// One that fails is noted, asked for again by the next load, and leaves this one
// to the network, a file at a time.
GH.rest = () => __rest ||= __restOf().catch((e) => {
  __rest = null;
  if (typeof window !== 'undefined') window.__note?.(e, { where: 'lib/build.js', why: 'The second file of this page\\'s code did not come, so each part it holds is read from GitHub by itself' });
});
` : '';
    return `${header}${loader}
const __REPO = ${JSON.stringify(repo)};
const __DEFAULT_REF = ${JSON.stringify(defaultRef)};

// path -> source for every own-repo file the page can reach. Keyed by what
// GH.prototype.get receives (loadBase 'lib/' + the gh.load path).
const __CACHE = {
${entries}
};

// Serve cached own-code from memory, but only for a read that resolves to the
// ref this build was loaded at (__BUNDLE_REF, set by the bootstrap below). The
// cache IS that ref's code and nothing else, so every selection rule a network
// read obeys has to be asked here too, or an explicit choice silently gets the
// build's copy: a client for another repository, a client pinned to another
// ref (measured 2026-09-29: ref 'other-branch' reported that branch from
// readRef() and got main's cached text from get()), a read forced by opts.ref,
// and a path the page's selection names at another ref (refs=owner/repo@ref:path,
// which is how one changed file is previewed over an unchanged build). Anything
// that resolves elsewhere falls through to the real network get(). So does a
// read that will show the text rather than run it, where __BARE says the cache
// was written without comments.
let __BUNDLE_REF = __DEFAULT_REF;
const __BARE = ${JSON.stringify(!!bare)};
const __servesFromBuild = (gh, p, opts) =>
  ${later ? '(Object.prototype.hasOwnProperty.call(__CACHE, p) || __LATER.has(p))' : 'Object.prototype.hasOwnProperty.call(__CACHE, p)'} && gh.repo === __REPO && (!__BARE || !!(opts && opts.run)) &&
  ((opts && opts.ref) || (typeof gh.readRef === 'function' ? gh.readRef(p) : gh.ref)) === __BUNDLE_REF;
const __get = GH.prototype.get;
GH.prototype.get = async function (p, opts) {
  if (__servesFromBuild(this, p, opts)${later ? ' && (Object.prototype.hasOwnProperty.call(__CACHE, p) || (await GH.rest(), Object.prototype.hasOwnProperty.call(__CACHE, p)))' : ''}) {
    const text = __CACHE[p];
    return { text, sha: 'build:' + __BUNDLE_REF, size: text.length, url: '', bare: __BARE };
  }
  return __get.call(this, p, opts);
};
${dataBlock}${deferBlock}${laterBlock}
// Reproduce gh-api.js's bootstrap, offline: honor ?use=<ref> (so a built page can
// still be re-pinned), expose window.gh, and run the gh-boot chain from cache.
// __bundleRef is the gh-api.js/fab.js contract name, kept verbatim.
if (typeof window !== 'undefined') {
  // The same order lib/entry.js reads: an explicit ask stamped by a renderer
  // (__lib), the selection's web-tools entry, the page's ?use=, the build's
  // own. gh-api.js above has already installed window.__refs from ?refs= and
  // ?use= on a deployed page.
  // Except that a build GitHub Pages served is the default branch's bytes,
  // whatever was asked: an importer whose resolve failed and fell back to the
  // deployed build (home's surfacer does) would otherwise label main's code
  // with the asked ref, in gh.ref, the FAB's layer strip and the cache above.
  // Measured in the harness, 2026-09-29, case X4b. A blob or data import is
  // the bytes the importer chose, so the ask stands.
  const deployed = String(import.meta.url).startsWith('https://' + __REPO.split('/')[0] + '.github.io/');
  const ref = deployed ? __DEFAULT_REF : (window.__lib || (window.__refs || {})[__REPO]
    || new URLSearchParams(location.search).get('use') || __DEFAULT_REF);
  __BUNDLE_REF = ref;
  window.GH = GH;
  window.gh = new GH({ repo: __REPO, ref, follow: true, loadBase: 'lib/' });
  window.__bundleRef = ref;
  window.__builtOffline = true;
  await window.gh.load('gh-boot.js');${extra}
}

export default GH;
`;
  };

  // Rewrite the page's entry.js import to the carried build. The import's
  // `await` then drives the build's top-level await (gh-boot runs), and
  // `export default GH` satisfies a caller that reads mod.default.
  //
  // Match the import CALL, not a literal URL: `[^()]*` holds it to one call with
  // no nesting, and stays blind to quoting. Every loader page boots through the
  // one lib/entry.js import since 2026-09-26; before that, two idioms spelled the
  // specifier differently and a literal pattern missed the larger half.
  const GH_IMPORT_RE = /import\(\s*[^()]*lib\/entry\.js[^()]*\)/g;
  const bakeable = (pageHtml) => { GH_IMPORT_RE.lastIndex = 0; return GH_IMPORT_RE.test(pageHtml); };

  const BUILD_ID = '__wt-build';

  // The build rides in a text/plain <script>, verbatim, and a one-line classic
  // script turns it into a blob: URL the page's own import() then loads.
  //
  // It used to be a data: URL, which meant percent-encoding the whole build:
  // measured at 1.71x, so on a page with a real chain roughly a third of the
  // output was `%20` and `%3D` and nothing else. Encoding also destroys the one
  // property a baked page should keep, which is that you can open it and read
  // what it does. A text/plain script is not executed and its content is not
  // HTML-parsed, so the source survives byte for byte.
  //
  // The import call is still the page's own, still awaited in the same place, so
  // the loader runs exactly as it did: only the specifier changed. A classic
  // script executes during parsing while module scripts are deferred, so the
  // blob URL always exists by the time the import runs, whatever the page's
  // script order.
  const preamble = (buildJs) => {
    // `</script` is the one sequence a text/plain element cannot hold. `\/` is
    // an escaped `/` inside a JS string and a no-op in a comment or a regex, and
    // raw `</script` cannot appear anywhere else in valid JS, so this is safe
    // wherever it lands. (Zero occurrences in the current chain; defensive.)
    const safe = buildJs.replace(/<\/script/gi, '<\\/script');
    return '<script id="' + BUILD_ID + '" type="text/plain">' + safe + '<\/script>\n' +
           '<script>window.__wtBuild=URL.createObjectURL(new Blob(' +
           '[document.getElementById("' + BUILD_ID + '").textContent],' +
           '{type:"text/javascript"}));<\/script>\n';
  };

  const bake = (pageHtml, buildJs) => {
    GH_IMPORT_RE.lastIndex = 0;
    if (!GH_IMPORT_RE.test(pageHtml)) {
      throw new Error('bake: no entry.js import call found in page to rewrite');
    }
    GH_IMPORT_RE.lastIndex = 0;
    const rewritten = pageHtml.replace(GH_IMPORT_RE, 'import(window.__wtBuild)');
    // After <head> when there is one, else at the top: anywhere before the end of
    // the document would do, but the head keeps it out of the page's own markup.
    // The tag must end or take attributes after its name, or a <header> matches.
    const head = /<head(\s[^>]*)?>/i.exec(rewritten);
    return head
      ? rewritten.slice(0, head.index + head[0].length) + '\n' + preamble(buildJs) + rewritten.slice(head.index + head[0].length)
      : preamble(buildJs) + rewritten;
  };

  const collectCache = async (gh, opts = {}) => {
    if (!gh?.get) throw new Error('collectCache: window.gh with get() required');
    const loaded = opts.scripts || (typeof window !== 'undefined' ? window.__loadedScripts : null);
    if (!loaded) throw new Error('collectCache: no __loadedScripts to read');
    // Plus the lib files a page READ to run elsewhere (vanilla-demo's proof-frame
    // injects): not loaded here, but served from the same cache in a baked copy.
    // And the launcher's kits, which it loads on first use (fab.js, FAB_KITS), so
    // it opens in a copy with no network.
    const fab = loaded.some(s => s.path === 'alpineComponents/fab.js') && typeof window !== 'undefined' && window.FabParts?.kits || [];
    const scripts = [...loaded, ...(typeof window !== 'undefined' && window.__frameScripts || []), ...fab.map(path => ({ path }))];

    const ghApiSrc = (await gh.get('lib/gh-api.js')).text;
    // Loader and other repositories' code aside, each file once, in load order.
    const keys = [...new Set(scripts.filter(s => s.path && s.path !== 'gh-api.js' && !/^https?:/i.test(s.path) && (!s.status || s.status === 'ok')).map(s => 'lib/' + s.path))];
    const { got, unread } = await gh.constructor.readEach(keys, async key => [key, await gh.get(key, { run: true })], { where: 'build.js', what: 'file' });
    return { ghApiSrc, cache: Object.fromEntries(got.map(([key, f]) => [key, f.text])), bare: got.some(([, f]) => f.bare), missed: unread.map(u => u.id) };
  };

  window.buildKit = { emit, emitLater, bake, bakeable, collectCache, stripLoader };
})();
