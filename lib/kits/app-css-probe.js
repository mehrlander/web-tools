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
// On a missing class the probe logs `[app.css] missing <class>` once, keeps the
// list on window.__appCssMissing, loads @tailwindcss/browser@4 (which compiles
// the whole document, lib/gh-boot.js's @theme block included) and stops
// watching. Add the class to SAFELIST in node/build/build-app-css.mjs, with
// where it is built, to keep the compiler away next time.
(() => {
  const COMPILER = 'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4';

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

  function start({ link = document.querySelector('link[data-app-css]'), vocabUrl, compiler = COMPILER } = {}) {
    if (!link || start.running) return;
    start.running = true;
    const missing = window.__appCssMissing = [];
    const seen = new Set(), unknown = new Set();
    let built = null, vocab = null, elsewhere = null, queue = [document.documentElement], timer = 0, done = false;
    const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 200));
    const schedule = () => { if (!timer && !done) timer = idle(drain); };
    const note = (el) => {
      const list = el.classList;
      if (!list) return;
      for (const t of list) if (!seen.has(t)) { seen.add(t); if (!built.has(CSS.escape(t))) unknown.add(t); }
    };
    const fallback = () => {
      done = true;
      observer.disconnect();
      if (document.querySelector('script[data-app-css-fallback]')) return;
      const s = document.createElement('script');
      s.src = compiler;
      s.setAttribute('data-app-css-fallback', '');
      document.head.appendChild(s);
    };
    async function drain() {
      timer = 0;
      const batch = queue; queue = [];
      for (const root of batch) {
        if (root.nodeType !== 1) continue;
        note(root);
        for (const el of root.querySelectorAll('[class]')) note(el);
      }
      if (!unknown.size || done) return;
      if (!vocab) {
        try {
          const j = await (await fetch(vocabUrl)).json();
          vocab = { static: new Set(j.static), functional: new Set(j.functional), variants: new Set(j.variants) };
        } catch (e) { return; }
      }
      const shaped = [...unknown].filter((t) => isTailwind(t, vocab));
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
      if (missing.length) fallback();
    }
    const observer = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'attributes') queue.push(r.target);
        else for (const n of r.addedNodes) queue.push(n);
      }
      schedule();
    });
    const begin = () => {
      built = selectorClasses(link.sheet);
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

  window.AppCssProbe = { start, isTailwind, utilityOf, parts, selectorClasses };
})();
