// dist/app.css, the app's Tailwind utilities compiled ahead of time
// (node/build/build-app-css.mjs), and kits/app-css-probe.js, which loads the
// browser compiler when a class reaches the page that the stylesheet lacks.
// Freshness against the sources is derived-artifacts.test.mjs's; held here:
//   - every class literal in the app's markup that Tailwind compiles has a rule
//     in dist/app.css, the guarantee the build exists to give;
//   - the build's @theme names equal lib/gh-boot.js's, so a colour the browser
//     compiler knew is one the build knows;
//   - every SAFELIST entry is a class Tailwind compiles (no dead entries);
//   - the probe tells a Tailwind class and a daisyUI class from a Phosphor one.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { loadKit, makeWindow, until } from './bootstrap.mjs';
import { THEME_NAMES, SAFELIST, derived, designSystem, cutRootHas } from '../build/build-app-css.mjs';

const read = (f) => readFileSync(path.join(repoRoot, f), 'utf8');
const css = read('dist/app.css');
const vocabJson = JSON.parse(read('dist/app-css.json'));
const vocab = { static: new Set(vocabJson.static), functional: new Set(vocabJson.functional), variants: new Set(vocabJson.variants), daisy: new Set(vocabJson.daisy) };

const w = { CSS: { escape: (s) => s } };
loadKit('app-css-probe', { window: w });
const { AppCssProbe } = w;

const ds = await designSystem();
// The class names a stylesheet's selectors hold, escaped as written there.
const named = new Set([...css.matchAll(/\.((?:\\[0-9a-f]+ |\\.|[\w-]|[^\x00-\x7f])+)/g)].map((m) => m[1]));
// Whether Tailwind compiles each candidate: its CSS, or null for one it does not know.
const compiles = (list) => ds.candidatesToCss(list).map((c) => c != null);

test('every compiled class literal in the app\'s markup has a rule in dist/app.css', () => {
  // class="…" in the page and in every template string dist/app.js carries,
  // and the quoted strings of :class bindings: the classes an author wrote.
  const text = read('app/index.html') + '\n' + read('dist/app.js') + read('dist/app-later.js');
  const literals = new Set();
  const add = (v) => { for (const t of v.split(/\s+/)) if (t && !/[${}]/.test(t)) literals.add(t); };
  for (const m of text.matchAll(/\bclass=\\?"([^"\\]*)\\?"/g)) add(m[1]);
  for (const m of text.matchAll(/:class="([^"]*)"/g)) for (const q of m[1].matchAll(/'([^']*)'/g)) add(q[1]);
  assert.ok(literals.size > 1000, `found ${literals.size} class literals; the pattern no longer matches the sources`);
  const list = [...literals];
  const ok = compiles(list);
  const missing = list.filter((t, i) => ok[i] && !named.has(cssEscape(t)));
  assert.deepEqual(missing, [], 'run npm run build:app-css and commit dist/app.css');
});

test('every Phosphor weight the app names has its stylesheet in the page', () => {
  const page = read('app/index.html');
  const text = page + '\n' + read('dist/app.js') + read('dist/app-later.js');
  const used = new Set(['regular']);
  for (const [cls, w] of Object.entries(AppCssProbe.WEIGHT)) if (new RegExp(`\\b${cls}\\b`).test(text)) used.add(w);
  const linked = new Set([...page.matchAll(/data-phosphor-weight="([a-z]+)"/g)].map((m) => m[1]));
  assert.deepEqual([...used].filter((w) => !linked.has(w)), [], 'add a <link data-phosphor-weight> for each weight the app names');
});

test('the build registers the colours lib/gh-boot.js registers', () => {
  const m = read('lib/gh-boot.js').match(/const NAMES = \[([^\]]*)\]/);
  assert.ok(m, 'gh-boot.js NAMES not found');
  assert.deepEqual([...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]), THEME_NAMES);
});

test('every SAFELIST and derived entry is a class Tailwind compiles, and is built', () => {
  const list = [...SAFELIST, ...derived()];
  const ok = compiles(list);
  assert.deepEqual(list.filter((c, i) => !ok[i]), []);
  assert.deepEqual(list.filter((c) => !named.has(cssEscape(c))), []);
});

test('the app\'s :root:has() rules go, and what they stood beside stays', () => {
  assert.equal(cutRootHas(':where(:root),:root:has(input.theme-controller[value=winter]:checked),[data-theme=winter] {\n  color: red;\n}'),
    ':where(:root),[data-theme=winter] {\n  color: red;\n}');
  assert.equal(cutRootHas('.modal {\n  .open {\n    opacity: 1;\n  }\n  :root:has(&) {\n    --lock:  ;\n  }\n}'), '.modal {\n  .open {\n    opacity: 1;\n  }\n}');
  assert.throws(() => cutRootHas(':root:has(.a) .b {}'), /does not know/);
});

test('the probe strips variants, the important mark and a modifier', () => {
  const u = AppCssProbe.utilityOf;
  assert.equal(u('hover:bg-primary/50'), 'bg-primary');
  assert.equal(u('md:!-mt-2'), 'mt-2');
  assert.equal(u('[&_ul]:pl-5'), 'pl-5');
  assert.equal(u('grid-cols-[minmax(0,1fr)_6rem]'), 'grid-cols-[minmax(0,1fr)_6rem]');
  assert.equal(u('w-1/2'), 'w-1');
});

test('the probe knows daisyUI\'s classes, under variants too', () => {
  for (const t of ['btn', 'btn-primary', 'md:badge', 'card-body', '!menu']) assert.ok(AppCssProbe.isDaisy(t, vocab), t);
  for (const t of ['ph-bold', 'ph', 'flex', 'language-js', 'prose-pre:bg-base-200']) assert.ok(!AppCssProbe.isDaisy(t, vocab), t);
});

test('the probe counts Tailwind classes and passes daisyUI, Phosphor, plugin variants and markers', () => {
  const tw = (t) => AppCssProbe.isTailwind(t, vocab);
  for (const t of ['flex', 'hidden', 'bg-teal-700', 'hover:text-primary', 'group-hover:flex', 'md:max-lg:hidden', 'data-[open]:block', '[&_ul]:pl-5', '[mask:url(x)_center]', 'translate-y-full', 'w-[42%]', '-top-0.5']) assert.ok(tw(t), t);
  for (const t of ['btn', 'btn-primary', 'badge', 'ph', 'ph-bold', 'ph-x', 'prose', 'language-js', 'menu', 'card-body', 'prose-pre:bg-base-200']) assert.ok(!tw(t), t);
});

test('prebuilt stylesheets eliminate document-wide Blink invalidation selectors', () => {
  for (const [name, sheet] of [['dist/app.css', css], ['dist/pages.css', read('dist/pages.css')]]) {
    assert.ok(!sheet.includes('[class*="'), `${name} must rewrite daisyUI [class*=] selectors`);
    assert.ok(!sheet.includes('[class~="not-prose"]'), `${name} must rewrite [class~="not-prose"] to .not-prose`);
    assert.ok(!/,\s*::backdrop(?=[\s,{])/.test(sheet) && !/(^|[{\n\s])::backdrop\s*,/.test(sheet),
      `${name} must not include bare universal ::backdrop in reset rules`);
    assert.ok(sheet.includes('.modal::backdrop'), `${name} must keep scoped .modal::backdrop rules`);
  }
  assert.ok(!css.includes(':root:has('), 'dist/app.css carries no :root:has(), which restyles the page on any change');
});

// CSS.escape as the CSSOM defines it, for the characters Tailwind's classes use.
function cssEscape(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (i === 0 && /[0-9]/.test(c)) out += '\\3' + c + ' ';
    else if (/[A-Za-z0-9_-]/.test(c) || c.charCodeAt(0) >= 0x80) out += c;
    else out += '\\' + c;
  }
  return out;
}

test('a class list that cannot be read is asked for twice in all, and the page says so', async () => {
  const { window } = makeWindow({ html: '<!doctype html><style data-app-css="x.json">.a{}</style><body><i class="odd"></i></body>' });
  const notes = [], jobs = [];
  let asked = 0, idle = [];
  window.requestIdleCallback = (fn) => { idle.push(fn); return idle.length; };
  window.CSS = { escape: (s) => s };
  window.fetch = async () => { asked++; return { ok: false, status: 503, json: async () => ({}) }; };
  window.__note = (e, about) => notes.push([e.message, about.where]);
  window.__job = (name, opts, fn) => { jobs.push(name); return fn(); };
  window.eval(read('lib/kits/app-css-probe.js'));
  window.AppCssProbe.start();
  for (let i = 0; i < 4; i++) {
    window.document.body.insertAdjacentHTML('beforeend', '<i class="odd' + i + '"></i>');
    await until(() => idle.length);
    await idle.shift()();
  }
  assert.deepEqual([asked, notes.length, jobs[0]], [2, 2, 'stylesheet class check']);
  assert.deepEqual(notes[0], ['HTTP 503', 'kits/app-css-probe.js']);
});
