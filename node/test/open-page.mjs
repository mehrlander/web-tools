// Open one of pages/*.html in the test's window, as a browser would: its body,
// its own scripts, and the library files it loads with gh.load. Alpine starts
// where the page asks for it.
//
//   const p = await openPage(window, 'links.html', { gh, search: '?edit=1' });
//   p.data()          the data of the page's component
//   await p.says('x') once an element a reader can see holds the text x
//   await p.tap('x')  a tap on the button that says x
//   p.notes           what the page recorded with window.__note
//   p.prompts         what it asked a token for (ghAuth.prompt)
//   openPage() again is a reload, or the next page: the storage stays.
//
// `gh` is fakeGH()'s. `loads` answers for a file in place of the real one, and
// null leaves it out: { 'kits/cm6-merge.js': null }.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, runLib, startAlpine, tick, until } from './bootstrap.mjs';

export const PAGES = 'https://mehrlander.github.io/web-tools/pages/';
const loaded = new WeakMap();   // window -> the library files it has

export async function openPage(window, name, { gh, search = '', hash = '', token = 'tkn', loads = {} } = {}) {
  const src = readFileSync(path.join(repoRoot, 'pages', name), 'utf8'), { document } = window;
  const files = loaded.get(window) || new Set(), notes = [];
  loaded.set(window, files);
  if (window.Alpine) window.Alpine.destroyTree(document.body);
  window.history.replaceState(null, '', PAGES + name + search + hash);
  const body = /<body\b[^>]*>[\s\S]*<\/body>/i.exec(src)[0].replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/g, '');
  const next = new window.DOMParser().parseFromString('<!doctype html><html>' + body + '</html>', 'text/html').body;
  for (const a of [...document.body.attributes]) document.body.removeAttribute(a.name);
  for (const a of next.attributes) document.body.setAttribute(a.name, a.value);

  window.GH = gh.GH;
  window.TOKEN = token;
  if (token) window.localStorage.setItem('ghToken', token); else window.localStorage.removeItem('ghToken');
  const prompts = [];
  window.ghAuth = { resolve: () => window.localStorage.getItem('ghToken') || '', prompt: (says) => { prompts.push(says); }, bootDone() {} };
  window.__note = (e, about) => notes.push({ why: about?.why, where: about?.where, message: String(e?.message ?? e) });
  // The components the last page registered are not this one's.
  const mine = [], listen = document.addEventListener;
  document.addEventListener = function (type, fn, o) { if (type === 'alpine:init') mine.push(fn); else listen.call(this, type, fn, o); };
  const start = async () => {
    if (!window.Alpine) {
      document.addEventListener = listen;
      for (const fn of mine) document.addEventListener('alpine:init', fn, { once: true });
      document.body.replaceChildren(...next.childNodes);
      await startAlpine(window, files.has('vanilla-bundle.js') ? [] : ['lib/vanilla-bundle.js']);
      files.add('vanilla-bundle.js');
    } else {
      for (const fn of mine) fn();
      document.body.replaceChildren(...next.childNodes);
      window.Alpine.initTree(document.body);
      document.addEventListener = listen;
    }
  };
  window.gh = Object.assign(new gh.GH({ token }), { async load(file) {
    if (file in loads) return loads[file]?.();
    if (file === 'alpine-bundle.js') return start();
    if (/^gh-(auth|store|fetch|api)\.js$/.test(file) || files.has(file)) return;
    files.add(file);
    runLib(window, 'lib/' + file);
  } });

  // Its scripts, a module after the others as in a browser; the one that brings
  // the library in finds it here.
  const module = (attrs) => /type="module"/.test(attrs);
  const scripts = [...src.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].sort((a, b) => module(a[1]) - module(b[1]));
  for (const [, attrs, code] of scripts) {
    if (/\bsrc=/.test(attrs) || !code.trim() || /type="(?!module|text\/javascript)/.test(attrs)) continue;
    const run = code.replace(/await import\((?:'https:\/\/mehrlander[^']*entry\.js'|'\.\.\/dist\/web-tools\.js')\)/g, 'await null');
    if (module(attrs)) await new window.Function('return (async () => {' + run + '\n})()')();
    else runs(window, run);
  }
  if (!document.body.contains(document.body.firstElementChild)) await start();
  await tick(3);

  const Alpine = window.Alpine, root = document.body.matches('[x-data]') ? document.body : document.body.querySelector('[x-data]');
  const seen = (el) => { for (let p = el; p; p = p.parentElement) if (window.getComputedStyle(p).display === 'none') return false; return true; };
  const visible = (sel = '*') => [...document.body.querySelectorAll(sel)].filter(seen);
  const shows = (text) => visible().some((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.data.includes(text)));
  const button = (text) => visible('button, a').find((el) => ((el.getAttribute('aria-label') || '') + ' ' + el.textContent).includes(text));
  return {
    notes, prompts, root, visible, data: () => Alpine.$data(root),
    shows,
    says: (text) => until(() => shows(text), JSON.stringify(text) + ' on the page'),
    button,
    tap: async (what) => {
      if (typeof what === 'string') await until(() => button(what), 'a button that says ' + what);
      (typeof what === 'string' ? button(what) : what).click();
      await tick(3);
    },
  };
}
// A classic script, whose functions are the window's, and the test's too, since
// Alpine reads x-data="shorter()" there.
function runs(window, code) {
  const names = [...code.matchAll(/^\s{0,2}(?:async\s+)?function\s+(\w+)/gm)].map((m) => m[1]);
  new window.Function(code + '\n' + names.map((n) => `window.${n} = ${n};`).join(''))();
  for (const n of names) globalThis[n] = window[n];
}
