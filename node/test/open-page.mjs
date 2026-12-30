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
// null leaves it out: { 'kits/cm6-merge.js': null }. A page that takes the whole
// library in one file (dist/web-tools.js) names the ones the case needs of it:
// needs: ['kits/user-calls.js'].
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, runLib, startAlpine, tick, until } from './bootstrap.mjs';

export const PAGES = 'https://mehrlander.github.io/web-tools/pages/';
// lib/start.js as a page's own script has it, with the library found here.
const START = `const { start } = await (async () => {\n${readFileSync(path.join(repoRoot, 'lib/start.js'), 'utf8').replace(/^export /gm, '')
  .replace("import('../dist/web-tools.js')", 'window.__bundle()')}\nreturn { start }; })();`;
const loaded = new WeakMap();   // window -> the library files it has
const heard = new WeakMap();    // window -> takes back what the page before listened for

export async function openPage(window, name, { gh, search = '', hash = '', token = 'tkn', loads = {}, needs = [] } = {}) {
  const src = readFileSync(path.join(repoRoot, 'pages', name), 'utf8'), { document } = window;
  const files = loaded.get(window) || new Set(), notes = [], prompts = [];
  loaded.set(window, files);
  window.history.replaceState(null, '', PAGES + name + search + hash);
  const body = /<body\b[^>]*>[\s\S]*<\/body>/i.exec(src)[0].replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/g, '');
  const next = new window.DOMParser().parseFromString('<!doctype html><html>' + body + '</html>', 'text/html').body;
  const quietly = (fn) => window.Alpine ? window.Alpine.mutateDom(fn) : fn();
  window.Alpine?.destroyTree(document.body);
  quietly(() => {
    for (const a of [...document.body.attributes]) document.body.removeAttribute(a.name);
    for (const a of [...next.attributes]) document.body.setAttributeNode(a.cloneNode());
    document.body.replaceChildren(...next.childNodes);
  });

  window.GH = gh.GH;
  window.TOKEN = token;
  if (token) window.localStorage.setItem('ghToken', token); else window.localStorage.removeItem('ghToken');
  window.ghAuth = { resolve: () => window.localStorage.getItem('ghToken') || '', prompt: (says) => { prompts.push(says); }, bootDone() {} };
  window.__note = (e, about) => notes.push({ why: about?.why, where: about?.where, message: String(e?.message ?? e) });
  heard.get(window)?.();
  const taken = [], hear = window.addEventListener;
  const listenAs = (fn) => { window.addEventListener = fn; };
  const own = function (...args) { taken.push(args); return hear.apply(this ?? window, args); };
  heard.set(window, () => { listenAs(hear); for (const args of taken) window.removeEventListener(...args); });
  listenAs(own);
  const lib = async (file) => {
    if (file in loads) return loads[file]?.();
    if (/^gh-(auth|store|fetch|api)\.js$/.test(file) || files.has(file)) return;
    files.add(file);
    listenAs(hear);
    try { runLib(window, 'lib/' + file); } finally { listenAs(own); }
  };
  // The components the last page registered are not this one's.
  const mine = [], listen = document.addEventListener;
  document.addEventListener = function (type, fn, o) { if (type === 'alpine:init') mine.push(fn); else listen.call(this, type, fn, o); };
  let started = false;
  const start = async () => {
    started = true;
    document.addEventListener = listen;
    await lib('vanilla-bundle.js');
    // Alpine reads x-data="shorter()" in the test's own scope.
    for (const [, n] of body.matchAll(/x-data="(\w+)/g)) if (window[n]) globalThis[n] = window[n];
    if (window.Alpine) {
      for (const fn of mine) fn();
      return window.Alpine.initTree(document.body);
    }
    for (const fn of mine) document.addEventListener('alpine:init', fn, { once: true });
    await startAlpine(window);
  };
  window.__bundle = async () => { for (const file of needs) await lib(file); await start(); };
  window.gh = Object.assign(new gh.GH({ token }), { load: (file) => file === 'alpine-bundle.js' ? start() : lib(file) });

  // Its scripts, a module after the others as in a browser; the one that brings
  // the library in finds it here.
  const module = (attrs) => /type="module"/.test(attrs);
  const scripts = [...src.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].sort((a, b) => module(a[1]) - module(b[1]));
  for (const [, attrs, code] of scripts) {
    if (/\bsrc=/.test(attrs) || !code.trim() || /type="(?!module|text\/javascript)/.test(attrs)) continue;
    if (code.includes('modulepreload')) continue;   // fetches the library ahead, which is found here
    const run = code.replace(/await import\('https:\/\/mehrlander[^']*entry\.js'\)/g, 'await null').replace(/^\s*import \{ start \} from '[^']*';/m, () => START);
    if (module(attrs)) await new window.Function('return (async () => {' + run + '\n})()')();
    else runs(window, run);
  }
  if (!started) await start();
  await tick(3);

  const Alpine = window.Alpine, root = document.body.matches('[x-data]') ? document.body : document.body.querySelector('[x-data]');
  const seen = (el) => { for (let p = el; p; p = p.parentElement) if (window.getComputedStyle(p).display === 'none') return false; return true; };
  const visible = (sel = '*') => [...document.body.querySelectorAll(sel)].filter(seen);
  const shows = (text) => visible().some((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.data.includes(text)));
  const button = (text) => visible('button, a').find((el) => ((el.getAttribute('aria-label') || '') + ' ' + el.textContent).includes(text));
  return {
    notes, prompts, root, visible, shows, button, data: () => Alpine.$data(root),
    says: (text) => until(() => shows(text), JSON.stringify(text) + ' on the page'),
    tap: async (what) => {
      if (typeof what === 'string') await until(() => button(what), 'a button that says ' + what);
      (typeof what === 'string' ? button(what) : what).click();
      await tick(3);
    },
  };
}
// A classic script, whose functions are the window's.
function runs(window, code) {
  const names = [...code.matchAll(/^\s{0,2}(?:async\s+)?function\s+(\w+)/gm)].map((m) => m[1]);
  new window.Function(code + '\n' + names.map((n) => `window.${n} = ${n};`).join(''))();
}
