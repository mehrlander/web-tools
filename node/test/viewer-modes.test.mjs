// What holds for every way the viewer reads a file: the later of two switches
// stands, the same mode chosen again draws afresh, a library that does not load
// is said, what a mode leaves outside its pane goes when the mode does, and a
// file's bytes are asked for under its own name at the ref its text is read at.

import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { makeWindow, startAlpine, mount, runLib, tick, until } from './bootstrap.mjs';
import { joinViewKits } from './viewer-source.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window, problems } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const document = window.document;
const notes = [];
window.__note = (e, about) => notes.push(about.why);
const gh = fakeGH({ files: {} });
window.GH = gh.GH;
window.gh = new gh.GH({ token: 't', repo: 'me/page', ref: 'main' });
let loadLib = async () => {};
window.gh.load = (path) => loadLib(path);
await startAlpine(window, ['lib/alpine-bundle.js', 'lib/alpineComponents/viewer.js']);
await joinViewKits(window);
const R = window.ViewRegistry, realLoadAsset = R.loadAsset;
R.loadAsset = async () => {};
const pane = (v) => v.el.querySelector('[data-view-body]');
const viewer = (opts = '') => mount(window, `viewer({ bindStore: false, ${opts} })`);

test('the later of two switches stands, whichever library arrives first', async () => {
  const v = await viewer();
  let arrive; const held = new Promise((r) => { arrive = r; });
  R.loadAsset = () => held;
  try {
    const slow = v.data.show('a.md', '# a', { local: true, repo: '' }).then(() => v.data.switchMode('preview'));
    await until(() => v.data.viewLoading, 'the slow switch');
    await v.data.show('b.txt', 'plain words', { local: true });
    arrive(); await slow; await tick();
    await v.data.show('b.txt', 'plain words', { local: true });
    assert.equal(v.data.mode, 'raw');
    assert.match(pane(v).textContent, /plain words/);
  } finally { R.loadAsset = async () => {}; v.done(); }
});

test('a library that does not load is said in the pane, and Raw still reads', async () => {
  const v = await viewer("defaultMode: 'code'");
  R.loadAsset = async () => { throw new Error('prism.min.js did not load'); };
  notes.length = 0;
  try {
    await v.data.show('a.js', 'let a = 1;', { local: true });
    assert.equal(v.data.viewLoading, false, 'the spinner ends');
    assert.match(pane(v).textContent, /prism\.min\.js did not load/);
    assert.equal(notes.length, 1);
    await v.data.switchMode('raw');
    assert.match(pane(v).textContent, /let a = 1;/);
  } finally { R.loadAsset = async () => {}; v.done(); }
});

test('the same mode chosen again draws the file afresh, and a store write draws nothing', async () => {
  const v = await viewer();
  let mounts = 0;
  R.modules.unshift({ id: 'probe', label: 'Probe', icon: 'ph-bug', test: (f) => f.ext === 'probe', render: () => '<p></p>',
    after: (f, ctx) => { mounts++; ctx.root.querySelector('p').textContent += 'drawn'; } });
  try {
    await v.data.show('a.probe', 'x', { repo: 'me/a', ref: '' });
    await v.data.switchMode('probe'); await v.data.switchMode('probe');
    assert.equal(pane(v).textContent, 'drawn', 'one drawing, not one over another');
    assert.ok(mounts >= 2);
    window.Alpine.store('browser').defaultRef = 'trunk';
    window.Alpine.store('browser').repo = 'me/a';
    await tick();
    assert.equal(pane(v).textContent, 'drawn', 'the pane stays as the mode left it');
  } finally { R.modules.shift(); v.done(); }
});

test('what a mode leaves outside its pane goes when the mode does, and with the viewer', async () => {
  const v = await viewer();
  let heard = 0, torn = 0;
  R.modules.unshift({ id: 'probe', label: 'Probe', icon: 'ph-bug', test: (f) => f.ext === 'probe', render: () => '',
    after: (f, ctx) => { document.addEventListener('ping', () => heard++, { signal: ctx.signal }); ctx.onLeave(() => torn++); } });
  const ping = () => document.dispatchEvent(new window.Event('ping'));
  try {
    await v.data.show('a.probe', 'x', { local: true });
    await v.data.switchMode('probe');
    ping(); assert.equal(heard, 1);
    await v.data.show('b.txt', 'x', { local: true });
    ping(); assert.equal(heard, 1);
    assert.ok(torn >= 1);
    await v.data.show('a.probe', 'x', { local: true }); await v.data.switchMode('probe');
    const before = heard; ping(); assert.equal(heard, before + 1);
    v.done(); ping(); assert.equal(heard, before + 1, 'the viewer took it along');
  } finally { R.modules.shift(); }
});

test('a table is destroyed when the reader leaves it, and its titles are text', async () => {
  const tables = [];
  window.Tabulator = class {
    constructor(el, config) { this.config = config; this.live = true; tables.push(this); }
    on() {}
    destroy() { this.live = false; }
  };
  const v = await viewer("defaultMode: 'table'");
  try {
    await v.data.show('a.json', '[{"<img src=x>": 1}]', { local: true });
    await until(() => tables.length === 1, 'the grid');
    assert.equal(tables[0].config.autoColumnsDefinitions([{ field: '<img src=x>' }])[0].title, '&lt;img src=x&gt;');
    await v.data.switchMode('raw');
    assert.equal(tables[0].live, false);
  } finally { delete window.Tabulator; v.done(); }
});

test('two readers asking for one library ask the network once, and again after a failure', async () => {
  const asked = [], add = document.head.appendChild;
  document.head.appendChild = (el) => { asked.push(el); return el; };
  try {
    const a = realLoadAsset.call(R, 'https://cdn.example/x.js'), b = realLoadAsset.call(R, 'https://cdn.example/x.js');
    assert.equal(asked.length, 1);
    asked[0].onerror();
    await assert.rejects(a, /x\.js did not load/); await assert.rejects(b);
    const c = realLoadAsset.call(R, 'https://cdn.example/x.js');
    assert.equal(asked.length, 2);
    asked[1].onload(); await c;
  } finally { document.head.appendChild = add; }
});

test('a file is read under its whole name, at the selected ref, and at the default branch when none is named', async () => {
  gh.files['o/r:docs/FY#26?.png'] = 'png'; gh.files['o/r@feature:pic.png'] = 'png';
  const v = await viewer();
  try {
    await v.data.show('docs/FY#26?.png', '', { repo: 'o/r', ref: '' });
    await until(() => v.el.querySelector('[data-img="el"]')?.src, 'the picture');
    const last = () => gh.requests.filter((r) => r.path.startsWith('contents/')).at(-1);
    assert.equal(last().path, 'contents/docs/FY#26?.png');
    assert.equal(last().query.ref || '', '', 'no ref named, so GitHub answers from the default branch');
    assert.match(v.data.fileUrls.find((u) => u.l === 'Raw').u, /docs\/FY%2326%3F\.png$/);
    window.__refFor = (repo) => repo === 'o/r' ? 'feature' : '';
    await v.data.show('pic.png', '', { repo: 'o/r', ref: '' });
    assert.equal(last().query.ref, 'feature', 'where the text of a file there is read');
    assert.match(v.data.fileUrls[0].u, /\/blob\/feature\/pic\.png$/);
  } finally { delete window.__refFor; v.done(); }
});

test('a read that fails is said in the pane, for every kind read as bytes', async () => {
  const v = await viewer();
  window.xlsxKit = {};
  try {
    for (const name of ['a.png', 'a.pdf', 'a.docx', 'a.xlsx', 'a.pptx']) {
      gh.files['o/r:' + name] = 500;
      await v.data.show(name, 'PK', { repo: 'o/r', ref: '' });
      assert.match(pane(v).textContent, /Could not read|500|fault/i, name);
      assert.doesNotMatch(pane(v).textContent, /Reading the|Opening the/, name + ' leaves no spinner');
    }
  } finally { delete window.xlsxKit; v.done(); }
});

test('Comments, History and an HTML preview: a kit that fails is said, a longer read that fails loses nothing, no address is made', async () => {
  const v = await viewer();
  loadLib = async (path) => { throw new Error('no ' + path); };
  try {
    await v.data.show('a.js', '// one', { local: true });
    await v.data.switchMode('comments');
    assert.match(pane(v).textContent, /comments could not be drawn: no kits\/comment-view\.js/);
    let more; let fail = false;
    window.mdHistory = { LIMIT: 20, gitSource: () => ({}), render: async (host, md, o) => {
      if (fail) throw new Error('HTTP 502');
      host.append('the history'); more = o.onMore; return { count: 1 };
    } };
    await v.data.show('a.md', '# a', { repo: 'o/r', ref: 'main' });
    await v.data.switchMode('history');
    fail = true; await more(40);
    assert.match(pane(v).textContent, /the history.*Could not read further back \(HTTP 502\)/s);
    let made = 0; window.URL.createObjectURL = () => 'blob:' + ++made;
    await v.data.show('a.html', '<p title="x">é</p>', { local: true });
    await v.data.switchMode('preview');
    assert.ok(pane(v).querySelector('iframe').getAttribute('srcdoc').endsWith('</script><p title="x">é</p>'));
    assert.equal(made, 0);
  } finally { loadLib = async () => {}; delete window.mdHistory; v.done(); }
});

// Found by a review of the rewrite: with the file in srcdoc, a tap on a contents
// link showed the page holding the viewer in the file's place. jsdom does not
// follow links, so this runs the script the file is given and reads where it goes.
test('a link to a place in a previewed HTML file stays in the file', async () => {
  const preview = R.modules.find((m) => m.id === 'preview');
  const doc = (content) => {
    const box = document.createElement('div');
    box.innerHTML = preview.render({ ext: 'html', content });
    return box.querySelector('iframe').getAttribute('srcdoc');
  };
  const html = '<!-- mine -->\n<!DOCTYPE html>\n<html lang="fr"><body><a href="#far"><b>go</b></a><a href="#own">own</a><a href="b.html">b</a></body></html>';
  const src = doc(html), script = /<script>([^]*?)<\/script>/.exec(src);
  assert.equal(src.replace(script[0], ''), html, 'the file itself is unchanged');
  assert.ok(src.startsWith('<!-- mine -->\n<!DOCTYPE html><script>'), 'and its doctype still comes first');

  const { window: w } = new JSDOM(html, { runScripts: 'outside-only' });
  const location = { href: '' };
  new w.Function('addEventListener', 'location', script[1])(w.addEventListener.bind(w), location);
  const tap = (sel) => w.document.querySelector(sel).dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(tap('a[href="b.html"]'), true, 'any other link is left alone');
  assert.equal(location.href, '');
  w.document.querySelector('a[href="#own"]').addEventListener('click', (e) => e.preventDefault());
  tap('a[href="#own"]');
  assert.equal(location.href, '', 'and so is one the file answers itself');
  assert.equal(tap('b'), false, 'the browser does not follow it');
  assert.equal(location.href, 'about:srcdoc#far');
});

test('every extension Code takes is one Prism knows, and the code this estate holds is among them', async () => {
  const { default: components } = await import('prismjs/components.js');
  const known = new Set(Object.entries(components.languages).flatMap(([id, l]) => [id, ...[l.alias || []].flat()]));
  const code = R.modules.find((m) => m.id === 'code');
  for (const ext of ['js', 'mjs', 'cjs', 'jsx', 'ts', 'py', 'sh', 'ps1', 'psm1', 'html', 'md', 'json', 'yml', 'yaml', 'css', 'rs', 'bas', 'sql', 'xml']) {
    assert.ok(code.test({ ext }), ext);
    const lang = /language-([\w-]+)/.exec(code.render({ ext, content: '' }))[1];
    assert.ok(known.has(lang), `${ext} asks for ${lang}`);
  }
});

test('nothing above printed an error', () => {
  assert.equal(problems.filter(([, m]) => !/failed to mount/.test(String(m))).length, 0, JSON.stringify(problems));
});
