// gh-boot.js's pageLoads: the files a page's boot block names, which the boot
// requests together with its own. Run against a stand-in for the document, and
// against every page here that boots through lib/entry.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { until } from './bootstrap.mjs';
import { repoRoot } from '../repo-root.mjs';
import { AHEAD } from '../build/registrations.mjs';

const boot = readFileSync(path.join(repoRoot, 'lib/gh-boot.js'), 'utf8');
const src = /^function pageLoads\(doc\) \{[\s\S]*?^\}/m.exec(boot)?.[0];
const pageLoads = new Function(`${src}; return pageLoads;`)();
const read = (html) => pageLoads(new JSDOM(html).window.document);

test('it reads the boot block, in order, and leaves out what may not run', () => {
  assert.deepEqual(read(`<script type="module">
  await gh.load('before/entry.js');
  await import('https://mehrlander.github.io/web-tools/lib/entry.js');
  await gh.load('kits/a.js');   // a note
  await gh.load("alpineComponents/b.js");
  await gh.load('kits/a.js');
  // await gh.load('kits/commented.js');
  if (!gh.save) await gh.load('gh-store.js');
  async function later() {
    await gh.load('kits/later.js');
  }
  await gh.load(\`kits/\${name}.js\`);
  await gh.load('alpine-bundle.js');
</script>`), ['kits/a.js', 'alpineComponents/b.js', 'alpine-bundle.js']);
});

test('a page with no boot block gives nothing', () => {
  assert.deepEqual(read('<script>await gh.load("kits/a.js")</script><script type="module" src="x.js"></script>'), []);
  assert.deepEqual(pageLoads(null), []);
});

// The whole of gh-boot.js, run on a page whose loads and reads are recorded.
async function bootOn(html, { load = async () => {}, get = async () => ({ text: '', sha: 's', size: 0 }), fetch, extra = {} } = {}) {
  const { window: w } = new JSDOM(html, { url: 'https://localhost/web-tools/pages/x.html', runScripts: 'outside-only' });
  const log = [];
  class FakeGH {
    loadBase = 'lib/';
    async load(p) { log.push('load ' + p); return load(p, w); }
    // `run`, or a pre-build whose files carry no comments would leave each to the network.
    async get(p, { run } = {}) { log.push((run ? 'get ' : 'get without run ') + p); return get(p); }
    async read() {}
  }
  Object.assign(w, { gh: new FakeGH(), ...extra });
  if (fetch) w.fetch = fetch;
  await new w.Function('gh', 'fetch', boot)(w.gh, fetch);
  return { w, log };
}

test('the boot requests them once gh-auth.js has loaded, and never waits on them', async () => {
  const { log, w } = await bootOn(`<!doctype html><html data-no-fab><body><script type="module">
  await import('https://mehrlander.github.io/web-tools/lib/entry.js');
  await gh.load('kits/own.js');
  </script></body></html>`, { get: (p) => p.endsWith('own.js') ? Promise.reject(new Error('404')) : new Promise(() => {}) });
  assert.ok(log.indexOf('load gh-auth.js') < log.indexOf('get lib/kits/own.js'), log.join(', '));
  // The boot also takes look links.
  w.location.hash = 'show=row';
  await until(() => log.includes('load kits/look.js'), 'the look kit');
  w.close();
});

test('a page\'s boot asks for its remaining files at once, right after sign-in, and runs them in order', async () => {
  let installs = 0;
  const { log, w } = await bootOn(`<!doctype html><html data-no-fab><body><script type="module">
  await import('https://mehrlander.github.io/web-tools/lib/entry.js');
  await gh.load('kits/own.js');
  </script></body></html>`, { load: async (p, w) => {
    if (p === 'kits/source-peek.js') w.SourcePeek = { install: () => { installs++; } };
  } });
  const loads = log.filter((l) => l.startsWith('load ')).map((l) => l.slice(5));
  const auth = loads.indexOf('gh-auth.js');
  assert.ok(auth > 0 && loads.length > auth + 2, loads.join(', '));
  assert.deepEqual(log.filter((l) => l.startsWith('get ')).map((l) => l.slice(4)),
    [...loads.slice(auth + 1), 'kits/own.js'].map((p) => 'lib/' + p));
  assert.ok(log.lastIndexOf('get lib/kits/own.js') < log.indexOf('load ' + loads[auth + 2]), 'before the boot has worked through its own');
  assert.equal(installs, 1, 'and the hover card over a file link is switched on');
  w.close();
});

test('a page with a prebuilt stylesheet starts the class probe on it, on the asked ref\'s copy when the link names one', async () => {
  const html = '<!doctype html><html data-no-fab><head><link rel="stylesheet" href="../dist/pages.css" media="all" data-app-css="../dist/pages-css.json"></head><body></body></html>';
  const run = async (extra, fetch) => {
    const started = [];
    const { w } = await bootOn(html, { extra, fetch, load: async (p, w) => {
      if (p === 'kits/app-css-probe.js') w.AppCssProbe = { start: (o) => started.push(o) };
    } });
    for (let i = 0; i < 5; i++) await new Promise(setImmediate);
    assert.equal(started.length, 1, 'the probe started, or a class the stylesheet lacks would stay unstyled');
    return { w, ...started[0] };
  };
  const plain = await run({});
  assert.deepEqual([plain.link.tagName, plain.vocabUrl], ['LINK', '../dist/pages-css.json']);
  const asked = [];
  const RAW = 'https://raw.githubusercontent.com/mehrlander/web-tools/abc123/dist/';
  const extra = { __refs: { 'mehrlander/web-tools': 'abc123' } };
  const pinned = await run(extra, async (u) => { asked.push(u); return { ok: true, status: 200, headers: { get: () => null }, text: async () => '.from-ref{}' }; });
  assert.deepEqual(asked, [RAW + 'pages.css']);
  assert.deepEqual([pinned.link.tagName, pinned.link.textContent, pinned.link.media, pinned.vocabUrl], ['STYLE', '.from-ref{}', 'all', RAW + 'pages-css.json']);
  assert.equal(pinned.w.document.querySelector('link[rel="stylesheet"]'), null, 'in the deployed one\'s place');
  const failed = await run(extra, async () => ({ ok: false, status: 404, headers: { get: () => null } }));
  assert.deepEqual([failed.link.tagName, failed.vocabUrl], ['LINK', '../dist/pages-css.json'], 'a ref without one leaves the deployed stylesheet');
});

test('every path it reads from a page here is a file under lib/', () => {
  const walk = (d) => readdirSync(path.join(repoRoot, d), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(`${d}/${e.name}`) : e.name.endsWith('.html') ? [`${d}/${e.name}`] : []);
  let pages = 0;
  for (const p of [...walk('pages'), ...walk('lib/kits/demos')]) {
    const html = readFileSync(path.join(repoRoot, p), 'utf8');
    if (!html.includes('lib/entry.js')) continue;
    const found = read(html);
    if (found.length) pages++;
    for (const f of found) assert.ok(existsSync(path.join(repoRoot, 'lib', f)), `${p} loads ${f}`);
  }
  assert.ok(pages > 20, `${pages} pages read`);
});

// pages/branch.html read its ?src= through window.DataPayload, a kit it never
// loads, so the address was asked for as a path in web-tools.
test('a page that names a kit loads it, or boots with it', () => {
  const at = (f) => readFileSync(path.join(repoRoot, f), 'utf8');
  const kitOf = new Map(), literals = (t) => [...t.matchAll(/['"`](?:lib\/)?(kits\/[\w-]+\.js)['"`]/g)].map((m) => m[1]);
  for (const f of readdirSync(path.join(repoRoot, 'lib/kits'))) if (f.endsWith('.js'))
    for (const [, name] of at('lib/kits/' + f).matchAll(/^ *window\.([A-Za-z]\w+) *= *[^=]/gm)) if (!kitOf.has(name)) kitOf.set(name, 'kits/' + f);
  const booted = literals(boot), prebuilt = AHEAD;
  const reads = {                            // only where something else has loaded it
    'app/index.html': ['swipeDeck'],         // an open deck's
    'pages/dictate.html': ['TextCollection'],   // md-variants.js's index()
    'pages/guides/code-layers.html': null,   // names every kit, as data
  };
  const pages = execFileSync('git', ['ls-files', 'app/*.html', 'pages/*.html'], { cwd: repoRoot, encoding: 'utf8' }).trim().split('\n');
  const lost = [];
  for (const page of pages) {
    const t = at(page);
    if (reads[page] === null || !/gh\.load\(|lib\/(entry|start)\.js/.test(t)) continue;
    const have = new Set([...booted, ...literals(t), ...(/lib\/start\.js|dist\/[\w-]+\.js/.test(t) ? prebuilt : [])]);
    for (const name of new Set([...t.matchAll(/window\.([A-Za-z]\w+)/g)].map((m) => m[1])))
      if (kitOf.has(name) && !have.has(kitOf.get(name)) && !(reads[page] || []).includes(name) && !new RegExp('window\\.' + name + ' *= *[^=]').test(t)) lost.push(page + ': ' + name);
  }
  assert.ok(prebuilt.length > 3 && kitOf.size > 80, 'the lists were read');
  assert.deepEqual(lost, []);
});
