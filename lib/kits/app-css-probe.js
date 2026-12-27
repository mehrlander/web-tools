// kits/app-css-probe.js — the app's prebuilt stylesheet (dist/app.css), watched
// for a Tailwind class it does not hold; on the first one, the browser compiler
// is loaded as a fallback.
//
// dist/app.css is compiled ahead of time from every token in the app's sources
// (node/build/build-app-css.mjs). A class assembled at run time, or one in
// content the app did not write, can reach the page without a rule. The probe
// reads each class an element carries, at idle, and sets aside the ones the
// stylesheet has no rule for. Most of those are daisyUI's (btn), Phosphor's
// (ph-bold) or the app's own markers, which Tailwind does not know either; a
// class is MISSING only when Tailwind would compile it and no other stylesheet
// in the page names it (daisyUI's rounded-box has a Tailwind shape and its own
// rule). Tailwind's side is judged by the names in dist/app-css.json: a static
// utility by its full name, a functional one by its root (bg for bg-teal-700),
// and each variant (hover:, group-hover:, [&_ul]:) by its name, so a variant
// only a plugin defines (typography's prose-pre:) is not Tailwind's. A false
// MISSING costs what every load paid before the prebuilt stylesheet: the
// compiler runs.
//
// daisyUI compiles into the same stylesheet, so a daisyUI class the build
// missed (btn-${size} named only at run time) is MISSING too, by its name in
// the json's daisy list.
//
// Phosphor's weights load as stylesheets, one per weight the app names
// (link[data-phosphor-weight]). A class naming another weight (thin or light)
// adds that weight's stylesheet and is not logged as missing.
//
// On a missing class the probe logs `[app.css] missing <class>` once, keeps the
// list on window.__appCssMissing, and stops watching. For a Tailwind class it
// loads @tailwindcss/browser@4 (which compiles the whole document,
// lib/gh-boot.js's @theme block included); for a daisyUI one, daisyUI's whole
// stylesheet from the CDN, with its :root:has() rules pruned
// (kits/root-has-prune.js), which the app's own is built without. Add the class to SAFELIST in node/build/build-app-css.mjs, with
// where it is built, to keep the compiler away next time.
//
// The fallback is a safety net, not a style-identical replacement: the
// compiler's stylesheet layered over the prebuilt one can draw some elements
// differently from either alone (measured on pages/inspection.html, where a
// count span showed that main hides). What keeps it from firing is coverage:
// node/test/app-css.test.mjs, the build's SAFELIST and DERIVED entries, and
// node/build/build-pages-css.mjs's page-derived classes.
(() => {
  const COMPILER = 'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4';
  const DAISY = 'https://cdn.jsdelivr.net/npm/daisyui@5';
  const PHOSPHOR = 'https://cdn.jsdelivr.net/npm/@phosphor-icons/web@2.1.2/src/';
  // Each weight's class (ph- and the weight), built here so this file names
  // none of them literally and the page's weight check reads only real uses.
  const WEIGHT = Object.fromEntries(['thin', 'light', 'bold', 'fill', 'duotone'].map((w) => ['ph-' + w, w]));
  // A Phosphor weight's stylesheet, added once where the page has none.
  function weight(w) {
    if (document.querySelector(`link[data-phosphor-weight="${w}"], link[href*="@phosphor-icons/web"][href*="/${w}/"]`)) return;
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = `${PHOSPHOR}${w}/style.css`;
    l.setAttribute('data-phosphor-weight', w);
    document.head.appendChild(l);
  }

  // Every class a selector names, in its escaped form (CSS.escape's), so a
  // lookup escapes the token instead of the probe unescaping selectors.
  const CLASS = /\.((?:\\[0-9a-fA-F]{1,6} ?|\\[^0-9a-fA-F]|[\w-])+)/g;
  function selectorClasses(sheet, into = new Set()) {
    const walk = (rules) => {
      for (const r of rules || []) {
        if (typeof r.selectorText === 'string') for (const m of r.selectorText.matchAll(CLASS)) into.add(m[1]);
        if (r.cssRules) walk(r.cssRules);
      }
    };
    try { walk(sheet.cssRules); } catch (e) { /* unreadable: nothing known */ }
    return into;
  }

  // A class's variants and its utility, split at colons outside brackets.
  function parts(token) {
    const out = [];
    let depth = 0, from = 0;
    for (let i = 0; i < token.length; i++) {
      const c = token[i];
      if (c === '[' || c === '(') depth++;
      else if (c === ']' || c === ')') depth--;
      else if (c === ':' && depth === 0) { out.push(token.slice(from, i)); from = i + 1; }
    }
    return { variants: out, utility: token.slice(from) };
  }

  // The utility a class names: variants and the important mark removed, then
  // a modifier (/50) outside brackets.
  function utilityOf(token) {
    let u = parts(token).utility.replace(/^!|!$/g, '').replace(/^-/, '');
    let depth = 0;
    for (let i = 0; i < u.length; i++) {
      const c = u[i];
      if (c === '[' || c === '(') depth++;
      else if (c === ']' || c === ')') depth--;
      else if (c === '/' && depth === 0) { u = u.slice(0, i); break; }
    }
    return u;
  }

  // Whether `name`, or its part before some dash, is in `set`.
  const named = (set, name) => {
    if (set.has(name)) return true;
    for (let i = name.indexOf('-'); i > 0; i = name.indexOf('-', i + 1)) if (set.has(name.slice(0, i))) return true;
    return false;
  };
  const isVariant = (v, vocab) => v.startsWith('[') || v.startsWith('@') || named(vocab.variants, v);

  function isTailwind(token, vocab) {
    const u = utilityOf(token);
    if (!u) return false;
    if (!parts(token).variants.every((v) => isVariant(v, vocab))) return false;
    // An arbitrary property ([mask:url(…)]) is Tailwind's whatever it names.
    return (u.startsWith('[') && u.includes(':')) || vocab.static.has(u) || named(vocab.functional, u);
  }

  // A daisyUI class, after its variants and important mark.
  const isDaisy = (token, vocab) => {
    const { variants, utility } = parts(token);
    return vocab.daisy.has(utility.replace(/^!|!$/g, '')) && variants.every((v) => isVariant(v, vocab));
  };

  function start({ link = document.querySelector('[data-app-css]'), vocabUrl, compiler = COMPILER, daisy = DAISY } = {}) {
    if (!link || start.running) return;
    start.running = true;
    // A page that does not boot through lib/gh-boot.js starts the probe itself
    // with no arguments: its stylesheet is the [data-app-css] element (a <link>,
    // or the <style> toss-render inlines in its place), and that attribute
    // names the vocabulary.
    vocabUrl = vocabUrl || link.getAttribute('data-app-css');
    const missing = window.__appCssMissing = [];
    const seen = new Set(), unknown = new Set();
    let built = null, vocab = null, reading = null, elsewhere = null, refused = 0, queue = [[document.documentElement, true]], walk = null, timer = 0, done = false;
    const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 200));
    const schedule = () => { if (!timer && !done) timer = idle(drain); };
    const note = (el) => {
      const list = el.classList;
      if (!list) return;
      for (const t of list) if (!seen.has(t)) {
        seen.add(t);
        if (WEIGHT[t]) weight(WEIGHT[t]);
        else if (!built.has(CSS.escape(t))) unknown.add(t);
      }
    };
    const fallback = ({ tailwind = true, daisyui = true } = {}) => {
      done = true;
      observer.disconnect();
      if (daisyui && !document.querySelector('link[data-app-css-fallback]')) {
        const l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = daisy;
        l.crossOrigin = 'anonymous';
        l.setAttribute('data-app-css-fallback', '');
        const prune = () => { try { window.RootHasPrune?.prune(l.sheet); } catch (e) {} };
        l.addEventListener('load', () => (window.RootHasPrune ? prune() : window.gh?.load?.('kits/root-has-prune.js').then(prune, () => {})), { once: true });
        // After the app's stylesheet: placed first, daisyUI's `@layer base`
        // would order the base layer ahead of Tailwind's theme layer.
        link.after(l);
      }
      if (tailwind && !document.querySelector('script[data-app-css-fallback]')) {
        const s = document.createElement('script');
        s.src = compiler;
        s.setAttribute('data-app-css-fallback', '');
        document.head.appendChild(s);
      }
    };
    const readVocab = () => {
      const run = async () => {
        const r = await fetch(vocabUrl);
        if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
        const j = await r.json();
        return { static: new Set(j.static), functional: new Set(j.functional), variants: new Set(j.variants), daisy: new Set(j.daisy || []) };
      };
      return window.__job ? window.__job('stylesheet class check', { cause: 'arrival' }, run) : run();
    };
    async function drain(deadline) {
      timer = 0;
      built ||= selectorClasses(link.sheet);
      // In the time the browser has to spare, and the rest at its next: on a page
      // still being drawn a whole pass would hold up what the reader is waiting for.
      const until = deadline?.timeRemaining ? performance.now() + Math.max(deadline.timeRemaining(), 4) : Infinity;
      for (let n = 0; walk || queue.length; n++) {
        if (!(n % 40) && performance.now() > until) return schedule();
        if (!walk) {
          const [root, inside] = queue.shift();
          if (root.nodeType !== 1) continue;
          note(root);
          if (inside && root.firstElementChild) walk = document.createTreeWalker(root, 1);
        } else if (walk.nextNode()) note(walk.currentNode);
        else walk = null;
      }
      if (!unknown.size || done) return;
      if (!vocab) {
        // One read, however many passes wait for it, and one more try where it
        // failed.
        if (refused > 1) return;
        const asked = reading ||= readVocab();
        try { vocab = await asked; } catch (e) {
          if (reading === asked) {
            reading = null; refused++;
            window.__note?.(e, { where: 'kits/app-css-probe.js', why: 'classes missing from the stylesheet are not reported' });
          }
          return;
        }
      }
      const shaped = [...unknown].filter((t) => isTailwind(t, vocab) || isDaisy(t, vocab));
      unknown.clear();
      if (!shaped.length) return;
      // The page's other readable stylesheets (daisyUI's is CORS-mode), read
      // once, the first time a class has a Tailwind shape.
      if (!elsewhere) {
        elsewhere = new Set();
        for (const sheet of document.styleSheets) if (sheet !== link.sheet) selectorClasses(sheet, elsewhere);
      }
      for (const t of shaped) if (!elsewhere.has(CSS.escape(t)) && !missing.includes(t)) {
        missing.push(t);
        console.warn('[app.css] missing', t);
      }
      if (missing.length) fallback({ tailwind: missing.some((t) => isTailwind(t, vocab)), daisyui: missing.some((t) => isDaisy(t, vocab)) });
    }
    const observer = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'attributes') queue.push([r.target, false]);
        else for (const n of r.addedNodes) queue.push([n, true]);
      }
      schedule();
    });
    const begin = () => {
      observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
      schedule();
    };
    // A stylesheet that failed to load leaves every utility unstyled: the
    // compiler is loaded at once. One still loading is waited for.
    if (link.sheet) begin();
    else {
      link.addEventListener('load', begin, { once: true });
      link.addEventListener('error', () => { console.warn('[app.css] did not load'); fallback(); }, { once: true });
      setTimeout(() => { if (!link.sheet && !done) { console.warn('[app.css] did not load'); fallback(); } }, 10000);
    }
  }

  window.AppCssProbe = { start, isTailwind, isDaisy, utilityOf, parts, selectorClasses, WEIGHT };
})();
