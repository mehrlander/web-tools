// A userscript stub, its bookmarklet twin and the body they load are generated
// together by python/userscript-stub.py, and two of the three are the kind of
// artifact nobody re-reads. The failures they invite:
//
//   - The stub re-pinned and the bookmarklet left behind, so two routes claim
//     to run one body and run different ones, silently.
//   - A body edited without re-stamping, so the launcher reports a build id
//     that was true yesterday. That is worse than no id: an unlooked-up answer
//     reading as a good one is the failure the stamp exists to prevent.
//   - The published manifest disagreeing with the body, which would make an
//     up-to-date launcher announce that it is behind, or a stale one keep
//     quiet. The manifest is the one thing a reader on the phone cannot check
//     for themselves, so it is the one that most needs checking here.
//
// The pin is deliberately a BRANCH here, which an earlier version of this file
// refused. A commit pin made every edit a reinstall on the phone, and the
// install is the one step that costs a person something. The stamp is what
// makes the branch pin safe to read.
import { test } from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import * as acorn from 'acorn';
import { JSDOM } from 'jsdom';
import { repoRoot as ROOT } from '../repo-root.mjs';
import { py } from './python.mjs';
import { fakeClock, fakeLayout, tick, until } from './bootstrap.mjs';
import { makeShell } from './shell.mjs';

const stubs = fs.readdirSync(path.join(ROOT, 'userscripts'))
  .filter(f => f.endsWith('.user.js'));

const LAUNCHER = fs.readFileSync(path.join(ROOT, 'userscripts', 'lib', 'launcher.js'), 'utf8');
const LAUNCHER_SCRIPT = new vm.Script(LAUNCHER, { filename: 'launcher.js' });
const STAMP = /^const BUILD = '([^']*)';$/m;
const BUILT = /^const BUILT = '([^']*)';$/m;
const REF = /^const REF = '([^']*)';$/m;
const fnName = lib => 'wt' + lib.split('-').map(p => p[0].toUpperCase() + p.slice(1)).join('');
const stampOf = text => crypto.createHash('sha256').update(
  text.replace(/\r\n/g, '\n')
      .replace(STAMP, "const BUILD = '#BUILD#';")
      .replace(BUILT, "const BUILT = '#BUILT#';")
      .replace(REF, "const REF = '#REF#';")).digest('hex').slice(0, 7);
const manifest = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'userscripts', 'builds.json'), 'utf8'));

test('every stub loads a body that exists and defines what the stub calls', () => {
  assert.ok(stubs.length, 'no stubs found; this test would pass vacuously');
  for (const stub of stubs) {
    const lib = stub.replace('.user.js', '');
    const src = fs.readFileSync(path.join(ROOT, 'userscripts', stub), 'utf8');

    const req = src.match(/@require\s+(\S+)/);
    assert.ok(req, `${stub}: no @require`);
    assert.ok(req[1].split('?')[0].endsWith(`/userscripts/lib/${lib}.js`),
      `${stub}: @require does not point at userscripts/lib/${lib}.js`);

    const body = path.join(ROOT, 'userscripts', 'lib', `${lib}.js`);
    assert.ok(fs.existsSync(body), `${stub}: body ${lib}.js is missing`);
    const bodyCode = fs.readFileSync(body, 'utf8');
    assert.match(bodyCode, new RegExp(`window\\.${fnName(lib)}\\s*=`),
      `${lib}.js must define window.${fnName(lib)}; the stub calls it`);
    assert.doesNotThrow(() => new vm.Script(bodyCode, { filename: `${lib}.js` }),
      `${lib}.js has a syntax error that will break dynamic evaluation in loader`);
    assert.match(src, new RegExp(`window\\.${fnName(lib)}\\(`),
      `${stub} must call window.${fnName(lib)}`);
  }
});

// The two routes deliberately load the same file from DIFFERENT hosts: raw
// serves text/plain with nosniff, which a script tag will not execute, so the
// bookmarklet uses GitHub Pages while the userscript uses raw for its five
// minute cache. What has to match is the path, since that decides WHICH body
// runs; getting only one of them re-pointed is the drift.
test('the two routes load the same body from their own hosts', () => {
  for (const stub of stubs) {
    const lib = stub.replace('.user.js', '');
    const req = fs.readFileSync(path.join(ROOT, 'userscripts', stub), 'utf8')
      .match(/@require\s+(\S+)/)[1];
    assert.match(req, /^https:\/\/raw\.githubusercontent\.com\//,
      `${stub}: @require must read raw, whose cache is five minutes and which ` +
      'follows the ref the stub pins');

    const twin = path.join(ROOT, 'bookmarklets', `${lib}.js`);
    assert.ok(fs.existsSync(twin), `${stub}: no bookmarklet twin at bookmarklets/${lib}.js`);
    const src = fs.readFileSync(twin, 'utf8');
    assert.ok(src.includes(`https://mehrlander.github.io/web-tools/userscripts/lib/${lib}.js`),
      `bookmarklets/${lib}.js must read ${lib}.js from GitHub Pages: raw serves ` +
      'text/plain with nosniff, which a script tag refuses to execute. ' +
      'Re-run python/userscript-stub.py, which writes both.');
  }
});

test('every body carries a stamp matching its own contents', () => {
  for (const stub of stubs) {
    const lib = stub.replace('.user.js', '');
    const text = fs.readFileSync(path.join(ROOT, 'userscripts', 'lib', `${lib}.js`), 'utf8');
    const m = text.match(STAMP);
    assert.ok(m, `${lib}.js has no BUILD line for the generator to stamp`);
    assert.equal(m[1], stampOf(text),
      `${lib}.js was edited without re-stamping, so it would report build ` +
      `${m[1]} while running something else: python3 python/userscript-stub.py ${lib} …`);
  }
});

test('the published manifest agrees with every body it names', () => {
  for (const stub of stubs) {
    const lib = stub.replace('.user.js', '');
    const text = fs.readFileSync(path.join(ROOT, 'userscripts', 'lib', `${lib}.js`), 'utf8');
    const row = manifest[lib];
    assert.ok(row, `userscripts/builds.json has no row for ${lib}`);
    assert.equal(row.build, text.match(STAMP)[1],
      `builds.json says ${lib} is at ${row.build} and the body says ` +
      `${text.match(STAMP)[1]}, so a current launcher would report itself stale`);
    assert.equal(row.built, text.match(BUILT)[1], `${lib}: build times disagree`);
    assert.ok(!Number.isNaN(Date.parse(row.built)),
      `${lib}: built is not a date the launcher can subtract from now`);
  }
});

test('the manifest names nothing that has no body', () => {
  const libs = new Set(stubs.map(f => f.replace('.user.js', '')));
  const orphans = Object.keys(manifest).filter(k => !libs.has(k));
  assert.deepEqual(orphans, [],
    'these rows outlived their script and would answer for a build nobody ' +
    'ships: ' + orphans.join(', '));
});

test('launcher body includes the swipe deck and artifact definitions, and no errand list', async () => {
  assert.doesNotMatch(LAUNCHER, /courier\/errands\.json/, 'errands are private now; the Stage popup runs them');
  assert.doesNotMatch(LAUNCHER, /https:\/\/[a-z0-9.-]+\.ts\.net/i, 'public launcher must not hardcode a .ts.net URL');

  const spoken = [];
  const { dom, window, root } = mountLauncherInJsdom(`<!doctype html><html><body><div id="host"></div>
    <article><p>Too short to be the content of this page.</p></article></body></html>`, {
    before(window) {
      window.document.getElementById('host').attachShadow({ mode: 'open' }).innerHTML = `<article><h1>In a shadow root</h1>
        <p>${'A paragraph the page draws inside an open shadow root. '.repeat(8)}</p>
        <p>With a <a href="https://example.test/link">link in it</a>.</p></article>`;
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
      window.speechSynthesis = { getVoices: () => [], speak: (u) => { spoken.push(u.text); setTimeout(() => u.onend?.()); }, cancel() {}, resume() {} };
    },
  });
  const all = (sel) => [...root.querySelectorAll(sel)];
  const tabs = () => all('.deck-track .deck-slide').filter((s) => !s.hidden).map((s) => s.dataset.slideId);
  const text = (sel) => root.querySelector(sel).textContent;
  try {
    assert.deepEqual(tabs(), ['md', 'shortcuts', 'links', 'html', 'json', 'snap', 'meta'], 'no Selection or Sandbox slide until there is something for it');
    assert.match(text('.md-raw-wrap'), /In a shadow root/, 'content is found through an open shadow root');
    assert.ok(all('.md-preview-wrap [data-tts-block]').length >= 3, 'the preview marks the blocks to read aloud');
    assert.equal(root.querySelector('.jina-ext').getAttribute('href'), 'https://r.jina.ai/https://example.test/article');
    assert.ok(root.querySelector('.deck-tab[data-take-html]'), 'HTML can be copied');
    assert.deepEqual(all('[data-snap-engine]').map((b) => b.dataset.snapEngine), ['canvas', 'svg']);

    root.querySelector('.slide-tools [data-md-engine="text"]').click();
    assert.match(text('.md-text-wrap'), /In a shadow root/);
    root.querySelector('.slide-tools [data-md-engine="local"]').click();

    const menu = root.querySelector('.head-menu');
    assert.equal(menu.hidden, true);
    root.querySelector('.more-btn').click();
    assert.equal(menu.hidden, false, 'the three dots open the one menu');
    assert.ok(root.querySelector('.more-btn svg'));
    assert.deepEqual([...menu.children].map((c) => c.className.match(/btn-\w+/)[0]), ['btn-recapture', 'btn-merge', 'btn-store', 'btn-stage'],
      'Paste, Read aloud and Details are not repeated in it');
    assert.equal(root.querySelector('.head-intro'), null, 'the old button row is gone');

    root.querySelector('.tts-head-btn').click();
    await until(() => spoken.length > 2 && root.querySelector('.tts-play-btn').title === 'Play', 'the page to be read through');
    assert.ok(spoken.includes('In a shadow root') && spoken.includes('With a link in it.'), 'read without its Markdown: ' + spoken);

    // On iOS a paste lands in an offscreen textarea.
    window.document.execCommand = () => { window.document.getElementById('wt-ios-paste-probe').value = 'Pasted text.'; };
    root.querySelector('.paste-head-btn').click();
    await until(() => tabs().includes('sandbox') && all('.sb-unit-preview').length, 'the pasted unit');
    assert.match(text('.sb-unit-preview'), /Pasted text\./);
    root.querySelector('.deck-tab[data-slide-id="json"]').click();
    const json = await until(() => JSON.parse(text('.json-content')), 'the JSON slide');
    assert.deepEqual(json.sandbox.map((r) => r.text), ['Pasted text.']);

    assert.deepEqual(all('[data-wt-dock] .dock-link').map((a) => [a.getAttribute('aria-label'), a.getAttribute('href')]), [
      ['Web Tools', 'https://mehrlander.github.io/web-tools/app/'], ['Bridge', null], ['Antigravity', 'https://antigravity.google.com/'],
      ['Claude Code', 'https://claude.ai/code'], ['Codex', 'https://chatgpt.com/codex'], ['Gemini', 'https://gemini.google.com']]);
    assert.match(LAUNCHER, /\.dock-link svg\s*\{\s*width:\s*20px;\s*height:\s*20px;/, 'launcher dock icons must be 20px');
  } finally { dom.window.close(); }
});

test('stubs include @version, versioned @require, and auto-update storage loader', () => {
  for (const stub of stubs) {
    const lib = stub.replace('.user.js', '');
    const src = fs.readFileSync(path.join(ROOT, 'userscripts', stub), 'utf8');
    const row = manifest[lib];
    assert.match(src, new RegExp(`// @version\\s+${row.build}`), `${stub}: missing @version ${row.build}`);
    assert.match(src, new RegExp(`@require\\s+\\S+\\?v=${row.build}`), `${stub}: @require missing ?v=${row.build}`);
    assert.match(src, /@grant\s+GM\.getValue/, `${stub}: missing @grant GM.getValue`);
    assert.match(src, /@grant\s+GM\.setValue/, `${stub}: missing @grant GM.setValue`);
    assert.match(src, /@grant\s+GM\.xmlHttpRequest/, `${stub}: missing @grant GM.xmlHttpRequest`);
    assert.match(src, new RegExp(`wt_${lib}_code`), `${stub}: missing storage cache key`);
    assert.match(src, new RegExp(`wt_${lib}_built`), `${stub}: must guard cached code with build timestamp`);
    assert.match(src, /@inject-into\s+content/, `${stub}: must declare @inject-into content so Safari Userscripts exposes GM.* APIs`);
  }
});

test('app/index.html wires Bridge registration status and sends missing registrations to Bridge', () => {
  const { shell, doc, fire } = makeShell();
  const root = doc.documentElement = new JSDOM('').window.document.documentElement;
  const page = JSDOM.fragment(fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8'));
  const find = (at, sel) => at.querySelector(sel) || [...at.querySelectorAll('template')].map((t) => find(t.content, sel)).find(Boolean);
  const badge = (state) => find(page, `[data-bridge-gm-status="${state}"]`);
  const it = { isBridge: true, url: 'https://lenovo.fixture.ts.net/' };
  const read = (el, name) => new Function('it', 'bridgeGmSync', 'return ' + el.getAttribute(name))(it, shell.bridgeGmSync);
  const shown = () => ['missing', 'synced'].filter((s) => read(badge(s), 'x-show'));

  shell.publishBridgeForUserscript(it.url);
  assert.equal(root.getAttribute('data-wt-bridge-url'), it.url, 'the userscript reads the address here');
  root.setAttribute('data-wt-bridge-synced', 'https://other.fixture.ts.net/');
  fire('window', 'wt:bridge-synced');
  assert.deepEqual(shown(), ['missing'], 'another address is not this one');
  assert.equal(badge('missing').tagName, 'A');
  assert.equal(read(badge('missing'), ':href'), it.url, 'registration starts with a visit to the declared Bridge');
  assert.match(badge('missing').dataset.titleTip, /^Open Bridge with Userscripts enabled/, 'registration guidance names the browser userscript');
  root.setAttribute('data-wt-bridge-synced', it.url);
  fire('window', 'wt:bridge-synced');
  assert.deepEqual(shown(), ['synced']);
  shell.publishBridgeForUserscript('');
  assert.equal(root.hasAttribute('data-wt-bridge-url'), false);
  assert.deepEqual(shown(), []);
});

test('each stub pins the same ref as its body and both of its auto-update fetches', () => {
  for (const stub of stubs) {
    const lib = stub.replace('.user.js', '');
    const src = fs.readFileSync(path.join(ROOT, 'userscripts', stub), 'utf8');
    const body = fs.readFileSync(path.join(ROOT, 'userscripts', 'lib', `${lib}.js`), 'utf8');
    const req = src.match(new RegExp(
      `^// @require\\s+https://raw\\.githubusercontent\\.com/mehrlander/web-tools/([^/]+)/userscripts/lib/${lib}\\.js`, 'm'));
    assert.ok(req, `${stub}: @require does not match the raw web-tools URL shape`);
    assert.equal(req[1], body.match(REF)[1], `${stub}: @require ref differs from the body's REF`);
    for (const f of [`builds\\.json`, `lib/${lib}\\.js`]) {
      const m = src.match(new RegExp(`https://raw\\.githubusercontent\\.com/mehrlander/web-tools/([^/]+)/userscripts/${f}`));
      assert.ok(m, `${stub}: no auto-update fetch of ${f}`);
      assert.equal(m[1], req[1], `${stub}: auto-update fetch of ${f} reads a different ref than @require`);
    }
  }
});

// The launcher's shadow root is closed, so a page cannot read it. The test keeps
// what attachShadow gave the launcher.
const launcherRoots = new WeakMap();

// A page with what jsdom lacks, for the launcher to run in.
function launcherPage(html, { url, fetch, autoCheck }) {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only' });
  const { window } = dom;
  window.CSSStyleSheet = class { replaceSync(css) { window.sheet = css; } };
  fakeLayout(window);
  const attach = window.Element.prototype.attachShadow;
  window.Element.prototype.attachShadow = function (init) {
    const root = attach.call(this, init);
    launcherRoots.set(this, root);
    return root;
  };
  window.requestAnimationFrame = () => 0;
  window.visualViewport = { width: 390, height: 844, offsetLeft: 0, offsetTop: 0, addEventListener() {} };
  window.fetch = fetch || (async () => ({ ok: false, status: 404, text: async () => '' }));
  window.localStorage.setItem('wt_autocheck_updates', autoCheck ? 'true' : 'false');
  return dom;
}

// Tap the launcher's button; its shadow root, or null where none is mounted.
function openDrawer(window) {
  const root = launcherRoots.get(window.document.getElementById('wt-launcher')) ?? null;
  const btn = root?.querySelector('.btn');
  btn?.dispatchEvent(Object.assign(new window.Event('pointerdown'), { clientX: 10, clientY: 10, pointerId: 1 }));
  btn?.dispatchEvent(new window.Event('pointerup'));
  return root;
}

function mountLauncherInJsdom(html, { url = 'https://example.test/article', gmStore = null, gm = null, xhr = null, passGmArg = false, prompt = null, alert = null, autoCheck = false, fetch = null, localBridgeUrl = null, yieldTimeouts = null, before = null } = {}) {
  const dom = launcherPage(html, { url, fetch, autoCheck });
  const { window } = dom;
  before?.(window);
  if (localBridgeUrl !== null) window.localStorage.setItem('wt_bridge_url', localBridgeUrl);
  if (yieldTimeouts) {
    const setTimeout = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms, ...args) => {
      if (ms === 10000) { yieldTimeouts.push(() => fn(...args)); return 0; }
      return setTimeout(fn, ms, ...args);
    };
  }
  const gmObj = gm || ((gmStore || xhr) ? {
    getValue: gmStore ? (async k => (gmStore.has(k) ? gmStore.get(k) : null)) : null,
    setValue: gmStore ? (async (k, v) => { gmStore.set(k, v); }) : null,
    xmlHttpRequest: xhr || null,
  } : null);
  if (gmObj && !passGmArg) {
    window.GM = gmObj;
  }
  if (prompt) window.prompt = prompt;
  if (alert) window.alert = alert;

  LAUNCHER_SCRIPT.runInContext(dom.getInternalVMContext());
  window.wtLauncher(passGmArg && gmObj ? { gm: gmObj } : {});
  return { dom, window, root: openDrawer(window) };
}

test('combined Markdown tab handles Local links, Text mode, and multi-article Auto/Full scope', () => {
  const { dom, root } = mountLauncherInJsdom(`<!doctype html><html><head><title>Feed Page</title></head><body>
    <nav><a href="https://example.test/nav">Nav Home</a></nav>
    <main>
      <article>
        <h2><a href="https://example.test/posts/one">First Post Heading</a></h2>
        <p>First article body paragraph with enough prose to count as a real article card in a feed layout.</p>
      </article>
      <article>
        <a href="https://example.test/posts/two"><div><h3>Multi-line Card Title</h3><p>Card summary paragraph inside anchor.</p></div></a>
        <p>Second article paragraph with <a href="https://en.wikipedia.org/wiki/Foo_(bar)">[1] Wiki (paren)</a> and bare https://example.test/bare-url.</p>
        <p><a href="https://example.test/img-target"><img src="https://example.test/pic.png" alt="Chart"></a></p>
        <blockquote><p>Quoted <a href="https://example.test/quote-ref">reference inside quote</a>.</p></blockquote>
        <table>
          <tr><th>Col</th><th>Link</th></tr>
          <tr><td>Row 1</td><td><a href="https://example.test/cell-link">Cell Target</a></td></tr>
        </table>
      </article>
    </main>
    <footer><p>Site footer boilerplate text.</p></footer>
  </body></html>`);

  try {
    // Combined tab: no standalone Text tab or slide; 3-way mode + scope toggle present.
    assert.equal(root.querySelector('[data-slide-id="text"]'), null);
    assert.ok(root.querySelector('[data-md-engine="local"]'));
    assert.ok(root.querySelector('[data-md-engine="text"]'));
    assert.ok(root.querySelector('[data-md-engine="jina"]'));
    assert.ok(root.querySelector('[data-md-scope]'));

    // Auto mode keeps both articles in the <main> feed rather than collapsing to one card.
    const rawMd = root.querySelector('.md-raw-wrap').textContent;
    assert.match(rawMd, /First Post Heading/);
    assert.match(rawMd, /Multi-line Card Title/);
    assert.doesNotMatch(rawMd, /Nav Home/);
    assert.doesNotMatch(rawMd, /Site footer boilerplate text/);

    // Links inside headings, multi-line cards, brackets, parens, images, quotes, tables, and bare URLs
    // all render as clickable <a> elements in the Markdown preview.
    const preview = root.querySelector('.md-preview-wrap');
    const hrefs = Array.from(preview.querySelectorAll('a.md-link')).map(a => a.getAttribute('href'));
    for (const expected of [
      'https://example.test/posts/one',
      'https://example.test/posts/two',
      'https://en.wikipedia.org/wiki/Foo_%28bar%29',
      'https://example.test/bare-url',
      'https://example.test/img-target',
      'https://example.test/quote-ref',
      'https://example.test/cell-link',
    ]) {
      assert.ok(hrefs.includes(expected), `expected preview link ${expected} in ${JSON.stringify(hrefs)}`);
    }
    const imgEl = preview.querySelector('a.md-link[href="https://example.test/img-target"] img.md-img');
    assert.ok(imgEl, 'linked image must render <img> inside <a class="md-link">');
    assert.equal(imgEl.getAttribute('src'), 'https://example.test/pic.png');

    // Also verify balanced parentheses in raw Markdown URLs via Sandbox preview.
    root.querySelector('.paste-head-btn').click();
    root.querySelector('.paste-input').value = 'See [Wiki](https://en.wikipedia.org/wiki/Bar_(baz)).';
    root.querySelector('.paste-save-btn').click();
    const sbHref = root.querySelector('.sb-unit-preview a.md-link')?.getAttribute('href');
    assert.equal(sbHref, 'https://en.wikipedia.org/wiki/Bar_(baz)');

    // Return to Markdown slide and switch to Text sub-mode.
    root.querySelector('.deck-tab[data-slide-id="md"]').click();
    root.querySelector('.slide-tools [data-md-engine="text"]').click();
    const textWrap = root.querySelector('.md-text-wrap');
    assert.equal(textWrap.hidden, false);
    assert.equal(preview.hidden, true);
    assert.equal(root.querySelector('.slide-tools .md-view-toggle').hidden, true);
    assert.match(textWrap.textContent, /First Post Heading/);
    assert.match(textWrap.textContent, /Second article paragraph/);
    assert.doesNotMatch(textWrap.textContent, /https:\/\/example\.test\/posts\/one/);

    // Switch back to Local and toggle Full page scope.
    root.querySelector('.slide-tools [data-md-engine="local"]').click();
    root.querySelector('.slide-tools [data-md-scope]').click();
    const fullRaw = root.querySelector('.md-raw-wrap').textContent;
    assert.equal(root.querySelector('.slide-tools [data-md-scope]').classList.contains('on'), true);
    assert.match(fullRaw, /Multi-line Card Title/);
  } finally {
    dom.window.close();
  }
});

test('Bridge dock link auto-registers from .ts.net Bridge DOM, rejects spoofing, and supports manual edit/clear', async () => {
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  const sharedGm = new Map();
  const bridgeDomHtml = `<!doctype html><html><head><title>Now | Bridge</title></head><body>
    <a id="web-tools-link" href="https://example.test/app/">Web Tools</a>
    <nav id="view-menu"></nav>
    <section id="panel-now"><p>Now</p></section>
  </body></html>`;

  // 1. Non-.ts.net origin carrying identical Bridge markers must NOT register Bridge URL.
  const spoofMount = mountLauncherInJsdom(bridgeDomHtml, { url: 'https://evil.test/', gmStore: sharedGm });
  try {
    await flush();
    assert.equal(sharedGm.get('wt_bridge_url'), undefined);
    const link = spoofMount.root.querySelector('[data-bridge-link]');
    assert.equal(link.getAttribute('href'), null);
    assert.equal(link.classList.contains('is-unset'), true);
    assert.ok(spoofMount.root.querySelector('[aria-label="Antigravity"] svg clipPath#wt-ag-clip'));
  } finally {
    spoofMount.dom.window.close();
  }

  // 2. Real https://*.ts.net Bridge page auto-registers location.origin + '/' into GM storage.
  const bridgeMount = mountLauncherInJsdom(bridgeDomHtml, { url: 'https://lenovo.fixture.ts.net/', gmStore: sharedGm });
  try {
    await flush();
    assert.equal(sharedGm.get('wt_bridge_url'), 'https://lenovo.fixture.ts.net/');
    assert.equal(bridgeMount.root.querySelector('[data-bridge-link]').getAttribute('href'), 'https://lenovo.fixture.ts.net/');
  } finally {
    bridgeMount.dom.window.close();
  }

  // 3. Another origin sharing GM storage picks up Bridge link and supports validation/edit/clear.
  let promptReply = null;
  let alertCount = 0;
  const pubMount = mountLauncherInJsdom('<!doctype html><html><body><p>Hello world article body.</p></body></html>', {
    url: 'https://example.test/article',
    gmStore: sharedGm,
    prompt: () => promptReply,
    alert: () => { alertCount += 1; },
  });
  try {
    await flush();
    const link = pubMount.root.querySelector('[data-bridge-link]');
    const disp = pubMount.root.querySelector('[data-bridge-display]');
    const editBtn = pubMount.root.querySelector('[data-edit-bridge]');
    assert.equal(link.getAttribute('href'), 'https://lenovo.fixture.ts.net/');
    assert.equal(link.classList.contains('is-unset'), false);
    assert.equal(disp.textContent, 'https://lenovo.fixture.ts.net/');
    assert.equal(editBtn.textContent, 'Edit');

    // Clearing via Details Edit button removes href and restores unset state.
    promptReply = '';
    editBtn.click();
    await flush();
    assert.equal(sharedGm.get('wt_bridge_url'), '');
    assert.equal(link.getAttribute('href'), null);
    assert.equal(link.classList.contains('is-unset'), true);
    assert.equal(editBtn.textContent, 'Set');

    // Invalid URL when clicking unset dock link triggers alert and remains unset.
    promptReply = 'javascript:alert(1)';
    link.click();
    await flush();
    assert.equal(alertCount, 1);
    assert.equal(link.getAttribute('href'), null);
    assert.equal(link.classList.contains('is-unset'), true);

    // Hostname without scheme normalizes to https://.../ and updates dock + Details.
    promptReply = 'lenovo.fixture.ts.net';
    link.click();
    await flush();
    assert.equal(sharedGm.get('wt_bridge_url'), 'https://lenovo.fixture.ts.net/');
    assert.equal(link.getAttribute('href'), 'https://lenovo.fixture.ts.net/');
    assert.equal(link.classList.contains('is-unset'), false);
    assert.equal(disp.textContent, 'https://lenovo.fixture.ts.net/');
    assert.equal(editBtn.textContent, 'Edit');
  } finally {
    pubMount.dom.window.close();
  }
});

test('Shortcuts slide loads userscripts/links.json, preserves same-tab shortcuts:// links, refreshes, and falls back to GM cache', async () => {
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  const linksPath = path.join(ROOT, 'userscripts', 'links.json');
  assert.ok(fs.existsSync(linksPath), 'userscripts/links.json must exist');
  const committed = JSON.parse(fs.readFileSync(linksPath, 'utf8'));
  assert.ok(Array.isArray(committed.links) && committed.links.length >= 1, 'userscripts/links.json must have at least one link');
  for (const item of committed.links) {
    assert.ok(typeof item.label === 'string' && item.label.trim(), 'each link in links.json must have a non-empty label');
    assert.match(String(item.url || ''), /^(shortcuts:\/\/|https:\/\/)/i, `invalid URL scheme in links.json: ${item.url}`);
  }

  const sharedGm = new Map();
  let mode = 'initial';
  let fetches = 0;
  const mockXhr = req => {
    if (!req.url.includes('/userscripts/links.json')) {
      req.onload({ status: 404, responseText: '' });
      return;
    }
    fetches += 1;
    if (mode === 'fail') {
      req.onload({ status: 500, responseText: 'upstream error' });
      return;
    }
    const baseLinks = committed.links.slice();
    if (mode === 'refreshed') {
      baseLinks.push({
        label: 'Added Later',
        note: 'Freshly committed shortcut',
        url: 'shortcuts://run-shortcut?name=Added-Later',
      });
    }
    const payload = {
      links: [
        ...baseLinks,
        { label: 'Web Tools Home', note: 'HTTPS link', url: 'https://mehrlander.github.io/web-tools/' },
        { label: 'Blocked XSS', note: 'Must be filtered', url: 'javascript:alert(1)' },
      ],
    };
    req.onload({ status: 200, responseText: JSON.stringify(payload) });
  };

  const html = '<!doctype html><html><body><p>Hello world article body.</p></body></html>';
  const mount1 = mountLauncherInJsdom(html, { url: 'https://antigravity.google.com/', gmStore: sharedGm, xhr: mockXhr, passGmArg: true });
  try {
    const shortcutsTab = mount1.root.querySelector('.deck-tab[data-slide-id="shortcuts"]');
    assert.ok(shortcutsTab, 'Shortcuts deck tab must exist');
    shortcutsTab.click();
    await flush();
    await flush();

    assert.equal(fetches, 1);
    const items1 = Array.from(mount1.root.querySelectorAll('[data-shortcut-item]'));
    assert.equal(items1.length, committed.links.length + 1);
    assert.equal(items1.some(a => a.textContent.includes('Blocked XSS')), false, 'javascript: links must be rejected');

    for (const a of items1) {
      const href = a.getAttribute('href');
      if (/^shortcuts:\/\//i.test(href)) {
        assert.equal(a.getAttribute('target'), null, `shortcuts:// anchor ${href} must omit target so Safari does not leave a blank tab`);
      } else {
        assert.equal(a.getAttribute('target'), '_blank', `https:// anchor ${href} should open in a new tab`);
      }
    }

    const cached = JSON.parse(sharedGm.get('wt_shortcut_links'));
    assert.equal(cached.length, committed.links.length + 1);

    mode = 'refreshed';
    mount1.root.querySelector('[data-shortcuts-refresh]').click();
    await flush();
    await flush();
    assert.equal(fetches, 2);
    const items2 = Array.from(mount1.root.querySelectorAll('[data-shortcut-item]'));
    assert.equal(items2.length, committed.links.length + 2);
    assert.ok(items2.some(a => a.textContent.includes('Added Later')));
  } finally {
    mount1.dom.window.close();
  }

  mode = 'fail';
  const mount2 = mountLauncherInJsdom(html, { url: 'https://antigravity.google.com/', gmStore: sharedGm, xhr: mockXhr });
  try {
    mount2.root.querySelector('.deck-tab[data-slide-id="shortcuts"]').click();
    await flush();
    await flush();

    const cachedItems = Array.from(mount2.root.querySelectorAll('[data-shortcut-item]'));
    assert.equal(cachedItems.length, committed.links.length + 2, 'offline fallback should keep cached links visible');
    const errEl = mount2.root.querySelector('.shortcuts-error');
    assert.ok(errEl, 'failed refresh should show a non-fatal error banner');
    assert.match(errEl.textContent, /Refresh failed \(showing cached\): HTTP 500/);
  } finally {
    mount2.dom.window.close();
  }
});

test('Bridge visit registration reaches Web Tools through closure GM without a second FAB or app-to-GM writes', async () => {
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  const sharedGm = new Map();

  // The saved address originates in the Bridge visit, independently of the app.
  const bridgeMount = mountLauncherInJsdom('<!doctype html><html><head><meta name="wt-bridge"></head><body>Bridge</body></html>', {
    url: 'https://lenovo.fixture.ts.net/', gmStore: sharedGm, passGmArg: true,
  });
  await flush();
  assert.equal(sharedGm.get('wt_bridge_url'), 'https://lenovo.fixture.ts.net/');
  bridgeMount.dom.window.close();

  // With closure GM on Web Tools, registration is published before yielding UI.
  const wtMount = mountLauncherInJsdom('<!doctype html><html><body><main>Web Tools</main></body></html>', {
    url: 'https://mehrlander.github.io/web-tools/app/',
    gmStore: sharedGm,
    passGmArg: true,
  });
  try {
    assert.equal(wtMount.window.document.getElementById('wt-launcher'), null, 'must not mount duplicate FAB on Web Tools');
    let syncedEvents = 0;
    wtMount.window.addEventListener('wt:bridge-synced', () => { syncedEvents += 1; });
    await flush();
    assert.equal(wtMount.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), 'https://lenovo.fixture.ts.net/');
    wtMount.window.document.documentElement.setAttribute('data-wt-bridge-url', 'https://lenovo.fixture.ts.net/');
    wtMount.window.dispatchEvent(new wtMount.window.Event('wt:bridge-url'));
    await flush();
    await flush();
    assert.equal(sharedGm.get('wt_bridge_url'), 'https://lenovo.fixture.ts.net/');
    assert.equal(wtMount.window.document.documentElement.getAttribute('data-wt-bridge-synced'), 'https://lenovo.fixture.ts.net/');
    assert.ok(syncedEvents >= 1);

    wtMount.window.document.documentElement.setAttribute('data-wt-bridge-url', 'https://different.fixture.ts.net/');
    wtMount.window.dispatchEvent(new wtMount.window.Event('wt:bridge-url'));
    await flush();
    assert.equal(sharedGm.get('wt_bridge_url'), 'https://lenovo.fixture.ts.net/', 'an app address cannot overwrite the registration');
    assert.equal(wtMount.window.document.documentElement.getAttribute('data-wt-bridge-synced'), null, 'a different app address is not acknowledged');
  } finally {
    wtMount.dom.window.close();
  }

  // Without real GM, ordinary local storage cannot become registration.
  const noGmMount = mountLauncherInJsdom('<!doctype html><html><body><main>Web Tools</main></body></html>', {
    url: 'https://mehrlander.github.io/web-tools/app/',
    localBridgeUrl: 'https://lenovo.fixture.ts.net/',
  });
  try {
    noGmMount.window.document.documentElement.setAttribute('data-wt-bridge-url', 'https://lenovo.fixture.ts.net/');
    noGmMount.window.dispatchEvent(new noGmMount.window.Event('wt:bridge-url'));
    await flush();
    assert.equal(noGmMount.window.document.documentElement.getAttribute('data-wt-bridge-synced'), null);
    assert.equal(noGmMount.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), null);
  } finally {
    noGmMount.dom.window.close();
  }

  // The off-site launcher still reads its own registered address and keeps its dock.
  const offSiteMount = mountLauncherInJsdom('<!doctype html><html><body><p>Article</p></body></html>', {
    url: 'https://example.test/article',
    gmStore: sharedGm,
    passGmArg: true,
  });
  try {
    await flush();
    assert.equal(offSiteMount.root.querySelector('[data-bridge-link]').getAttribute('href'), 'https://lenovo.fixture.ts.net/');
    assert.equal(offSiteMount.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), null, 'ordinary third-party pages do not receive a registration attribute');
    const dock = Array.from(offSiteMount.root.querySelectorAll('.dock .dock-link'));
    assert.deepEqual(dock.map(el => el.querySelector('span')?.textContent), ['Tools', 'Bridge', 'Antigravity', 'Claude Code', 'Codex', 'Gemini'], 'every link wears its name');
  } finally {
    offSiteMount.dom.window.close();
  }
});

test('Web Tools cannot promote an app URL or origin-local cache into an absent GM registration', async () => {
  const gmStore = new Map();
  const m = mountLauncherInJsdom('<!doctype html><html data-wt-bridge-url="https://app-cache.fixture.ts.net/"><body>Web Tools</body></html>', {
    url: 'https://mehrlander.github.io/web-tools/app/', gmStore, passGmArg: true,
    localBridgeUrl: 'https://local-cache.fixture.ts.net/',
  });
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    m.window.dispatchEvent(new m.window.Event('wt:bridge-registration-request'));
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(gmStore.has('wt_bridge_url'), false);
    assert.equal(m.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), null);
    assert.equal(m.window.document.documentElement.getAttribute('data-wt-bridge-synced'), null);
    assert.equal(m.root, null);
  } finally { m.dom.window.close(); }
});

test('a standalone prebuild FAB requests registration after the yield observer expires and refreshes on return', async () => {
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  const gmStore = new Map([['wt_bridge_url', 'https://lenovo.fixture.ts.net/']]);
  const yieldTimeouts = [];
  const m = mountLauncherInJsdom('<!doctype html><html><head><script type="module">import("https://mehrlander.github.io/web-tools/dist/web-tools.js")</script></head><body><p>A repository page boots later.</p></body></html>', {
    url: 'https://example.test/repo/page.html', gmStore, passGmArg: true, yieldTimeouts,
  });
  try {
    await flush();
    assert.ok(m.window.document.getElementById('wt-launcher'));
    assert.equal(m.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), null);
    assert.equal(yieldTimeouts.length, 1);
    yieldTimeouts[0]();
    const fab = m.window.document.createElement('div');
    fab.setAttribute('x-data', 'fab()');
    fab.setAttribute('data-web-tools-fab', '');
    fab.setAttribute('aria-label', 'Note the selected text');
    m.window.document.body.append(fab);
    await flush();
    assert.ok(m.window.document.getElementById('wt-launcher'), 'the expired observer no longer scans page mutations');
    m.window.dispatchEvent(new m.window.Event('wt:bridge-registration-request'));
    await flush();
    assert.equal(m.window.document.getElementById('wt-launcher'), null, 'late normal FAB owns the UI');
    assert.equal(m.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), 'https://lenovo.fixture.ts.net/');
    const events = [];
    m.window.addEventListener('wt:bridge-registration', event => events.push(event));

    gmStore.set('wt_bridge_url', '');
    m.window.dispatchEvent(new m.window.Event('wt:bridge-registration-request'));
    await flush();
    assert.equal(m.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), null, 'reopening the normal FAB observes a clear');
    assert.ok(events.length > 0 && events.every(event => !('detail' in event)), 'announcements carry no storage or credential payload');

    gmStore.set('wt_bridge_url', 'http://localhost:8787/bridge?discard=1#fragment');
    m.window.dispatchEvent(new m.window.Event('pageshow'));
    await flush();
    assert.equal(m.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), 'http://localhost:8787/bridge');

    gmStore.delete('wt_bridge_url');
    Object.defineProperty(m.window.document, 'visibilityState', { value: 'visible', configurable: true });
    m.window.document.dispatchEvent(new m.window.Event('visibilitychange'));
    await flush();
    assert.equal(m.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), null, 'returning to the tab observes a remote clear');
  } finally { m.dom.window.close(); }
});

test('an unrelated Alpine fab component does not receive registration or displace the userscript launcher', async () => {
  const m = mountLauncherInJsdom('<!doctype html><html><body><div x-data="fab()"><button>Site actions</button></div></body></html>', {
    url: 'https://example.test/article', gmStore: new Map([['wt_bridge_url', 'https://lenovo.fixture.ts.net/']]),
    passGmArg: true,
  });
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.ok(m.window.document.getElementById('wt-launcher'), 'the unrelated component does not own the Web Tools UI');
    m.window.dispatchEvent(new m.window.Event('wt:bridge-registration-request'));
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.ok(m.window.document.getElementById('wt-launcher'), 'a request without a Web Tools host does not make the launcher yield');
    assert.equal(m.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), null);
  } finally { m.dom.window.close(); }
});

test('an older asynchronous GM read cannot restore a registration after a newer clear', async () => {
  const pending = [];
  const m = mountLauncherInJsdom('<!doctype html><html><body>Web Tools</body></html>', {
    url: 'https://mehrlander.github.io/web-tools/app/', passGmArg: true,
    gm: {
      getValue: key => key === 'wt_bridge_url' ? new Promise(resolve => pending.push(resolve)) : Promise.resolve(null),
      setValue: async () => {},
    },
  });
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  try {
    await flush();
    pending.splice(0).forEach(resolve => resolve('https://lenovo.fixture.ts.net/'));
    await flush();
    assert.equal(m.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), 'https://lenovo.fixture.ts.net/');
    m.window.dispatchEvent(new m.window.Event('wt:bridge-registration-request'));
    await flush();
    const oldRead = pending.shift();
    m.window.dispatchEvent(new m.window.Event('wt:bridge-registration-request'));
    await flush();
    const clearRead = pending.shift();
    assert.equal(typeof oldRead, 'function');
    assert.equal(typeof clearRead, 'function');
    clearRead('');
    await flush();
    assert.equal(m.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), null);
    oldRead('https://lenovo.fixture.ts.net/');
    await flush();
    assert.equal(m.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), null);
  } finally { m.dom.window.close(); }
});

test('registration validates saved URLs and respects explicit no-FAB pages', async () => {
  const cases = [
    ['javascript:alert(1)', null], ['data:text/plain,secret', null],
    ['http://outside.example/bridge', null], ['not an address', null],
    ['https://user:secret@bridge.fixture.ts.net/', null],
    ['https://bridge.fixture.ts.net/now?discard=1#fragment', 'https://bridge.fixture.ts.net/now'],
    ['http://127.0.0.1:8787/', 'http://127.0.0.1:8787/'],
  ];
  for (const [saved, expected] of cases) {
    const gmStore = new Map([['wt_bridge_url', saved]]);
    const m = mountLauncherInJsdom('<!doctype html><html><body><div aria-label="Web-tools panel"></div></body></html>', {
      url: 'https://example.test/repo/page.html', gmStore,
    });
    try {
      await new Promise(resolve => setTimeout(resolve, 0));
      assert.equal(m.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), expected, saved);
      assert.equal(gmStore.get('wt_bridge_url'), saved, 'reading a registration does not rewrite it');
      assert.equal(m.root, null);
    } finally { m.dom.window.close(); }
  }
  const optedOut = mountLauncherInJsdom('<!doctype html><html data-no-fab><body>Web Tools</body></html>', {
    url: 'https://mehrlander.github.io/web-tools/app/', gmStore: new Map([['wt_bridge_url', 'https://bridge.fixture.ts.net/']]),
  });
  try {
    optedOut.window.dispatchEvent(new optedOut.window.Event('wt:bridge-registration-request'));
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(optedOut.root, null);
    assert.equal(optedOut.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), null);
  } finally { optedOut.dom.window.close(); }
});

test('sidebar update banner prompts one-tap wrapper reinstall when real GM bridge is missing', async () => {
  const currentBuild = LAUNCHER.match(STAMP)[1];
  const { dom, root } = mountLauncherInJsdom('<!doctype html><html><body><p>Article</p></body></html>', {
    url: 'https://example.test/article',
    gmStore: null,
    autoCheck: true,
    fetch: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ launcher: { build: currentBuild } }) }),
  });
  try {
    const banner = root.querySelector('.stale');
    await until(() => !banner.hidden, 'the banner');
    const link = banner.querySelector('a');
    assert.equal(banner.hidden, false);
    assert.ok(link);
    assert.match(link.textContent, /Wrapper update available/);
    assert.match(link.getAttribute('href'), /\/userscripts\/launcher\.user\.js\?_=/);
  } finally {
    dom.window.close();
  }
});

const stubSrc = fs.readFileSync(path.join(ROOT, 'userscripts', 'launcher.user.js'), 'utf8');
const stubExpr = stubSrc.slice(stubSrc.indexOf('(async () =>')).replace(/;\s*$/, '');

async function runRealStubInJsdom(html, { url = 'https://example.test/article', gmStore = new Map(), cspEvalBlock = false, fetch = null, autoCheck = false } = {}) {
  const dom = launcherPage(html, { url, fetch, autoCheck });
  const { window } = dom;
  const ctx = dom.getInternalVMContext();
  // Simulate @require running launcher.js before the stub IIFE, with window.GM undefined.
  LAUNCHER_SCRIPT.runInContext(ctx);

  const closureGm = {
    getValue: async k => (gmStore.has(k) ? gmStore.get(k) : null),
    setValue: async (k, v) => { gmStore.set(k, v); },
    xmlHttpRequest: req => fetch?.(req.url).then(async r => req.onload({ status: r.status, responseText: await r.text() })),
  };
  const fnCtor = cspEvalBlock
    ? function BlockedFunction() {
        throw new window.EvalError("Refused to evaluate a string as JavaScript because 'unsafe-eval' is not an allowed source of script");
      }
    : vm.runInContext('Function', ctx);

  await vm.runInContext(`(GM, Function) => (${stubExpr})`, ctx, { filename: 'launcher.user.js' })(closureGm, fnCtor);
  return { dom, window, root: openDrawer(window) };
}

test('real generated launcher.user.js stub passes closure GM across fresh install, cached eval, and strict CSP', async () => {
  const currentBuild = LAUNCHER.match(STAMP)[1];
  const gmStore = new Map();

  // 1. Fresh reinstall ignores older stale cache and publishes the existing GM registration.
  gmStore.set('wt_bridge_url', 'https://lenovo.fixture.ts.net/');
  gmStore.set('wt_launcher_code', 'window.wtLauncher = () => { window.__ranStaleCache = true; };');
  gmStore.set('wt_launcher_built', '2020-01-01T00:00:00Z');
  const wtMount = await runRealStubInJsdom('<!doctype html><html><body><main>Web Tools</main></body></html>', {
    url: 'https://mehrlander.github.io/web-tools/app/',
    gmStore,
  });
  try {
    assert.equal(wtMount.window.__ranStaleCache, undefined);
    wtMount.window.document.documentElement.setAttribute('data-wt-bridge-url', 'https://lenovo.fixture.ts.net/');
    wtMount.window.dispatchEvent(new wtMount.window.Event('wt:bridge-url'));
    await until(() => wtMount.window.document.documentElement.hasAttribute('data-wt-bridge-synced'), 'the page to be told');
    assert.equal(gmStore.get('wt_bridge_url'), 'https://lenovo.fixture.ts.net/');
    assert.equal(wtMount.window.document.documentElement.getAttribute('data-wt-bridge-registered-url'), 'https://lenovo.fixture.ts.net/');
    assert.equal(wtMount.window.document.documentElement.getAttribute('data-wt-bridge-synced'), 'https://lenovo.fixture.ts.net/');
  } finally {
    wtMount.dom.window.close();
  }

  // 2. Newer cached code runs via new Function, still receives real { gm }, reads Bridge URL, and hides .stale.
  const cachedBody = LAUNCHER + '\nwindow.__ranCache = true;';
  gmStore.set('wt_launcher_code', cachedBody);
  let asked = false;
  gmStore.set('wt_launcher_built', '2099-01-01T00:00:00Z');
  const offSiteMount = await runRealStubInJsdom('<!doctype html><html><body><p>Article</p></body></html>', {
    url: 'https://example.test/article',
    gmStore,
    autoCheck: true,
    fetch: async () => ({ ok: true, status: 200, text: async () => { asked = true; return JSON.stringify({ launcher: { build: currentBuild } }); } }),
  });
  try {
    assert.equal(offSiteMount.window.__ranCache, true, 'the cached body ran, not only the one @require loaded');
    await until(() => asked && offSiteMount.root.querySelector('[data-bridge-link]').hasAttribute('href'), 'the build check and the Bridge address');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(offSiteMount.root.querySelector('[data-bridge-link]').getAttribute('href'), 'https://lenovo.fixture.ts.net/');
    assert.equal(offSiteMount.root.querySelector('[data-gm-status]').textContent, `Active · ${currentBuild}`);
    assert.equal(offSiteMount.root.querySelector('.stale').hidden, true);
  } finally {
    offSiteMount.dom.window.close();
  }

  // 3. Strict CSP EvalError preserves cached code and still mounts launcher with real GM.
  const cspMount = await runRealStubInJsdom(`<!doctype html><html><body>
    <a id="web-tools-link" href="https://example.test/app/">Web Tools</a>
    <nav id="view-menu"></nav>
    <section id="panel-now"><p>Now</p></section>
  </body></html>`, {
    url: 'https://lenovo.fixture.ts.net/',
    gmStore,
    cspEvalBlock: true,
  });
  try {
    await until(() => cspMount.root.querySelector('[data-bridge-link]').hasAttribute('href'), 'the Bridge address');
    assert.equal(cspMount.window.__ranCache, undefined);
    assert.equal(gmStore.get('wt_launcher_code'), cachedBody);
    assert.equal(cspMount.root.querySelector('[data-gm-status]').textContent, `Active · ${currentBuild}`);
    assert.equal(cspMount.root.querySelector('[data-bridge-link]').getAttribute('href'), 'https://lenovo.fixture.ts.net/');
  } finally {
    cspMount.dom.window.close();
  }
});

test('a stub is pinned to main unless a branch is named', () => {
  const [ref] = py('python/userscript-stub.py', `
import pathlib, re, shutil, tempfile
at = pathlib.Path(tempfile.mkdtemp())
(at / 'userscripts/lib').mkdir(parents=True); (at / 'bookmarklets').mkdir()
(at / 'userscripts/lib/demo.js').write_text("const BUILD = 'x';\\nconst REF = 'x';\\nwindow.wtDemo = 1;\\n")
m.ROOT = at
sys.argv = ['x', 'demo', '--name', 'n', '--description', 'd', '--match', '*']
m.main()
got = re.findall(r"REF = '(.*)'", (at / 'userscripts/lib/demo.js').read_text())
shutil.rmtree(at)
got`);
  assert.equal(ref, 'main');
});

const ARTICLE = '<!doctype html><html><head><title>Article</title></head><body><p>Article</p></body></html>';
const FAR = '2099-01-01T00:00:00Z';
const bodyOf = (build, text = LAUNCHER) => text.replace(STAMP, `const BUILD = '${build}';`);
// GitHub, with one build published: `body` is what its launcher.js holds.
const publishes = (build, body) => {
  const asked = [];
  const fetch = async url => {
    asked.push(String(url));
    return { ok: true, status: 200, text: async () => /builds\.json/.test(url) ? JSON.stringify({ launcher: { build, built: FAR } }) : body };
  };
  return Object.assign(fetch, { bodies: () => asked.filter(u => /lib\/launcher\.js/.test(u)).length, asked });
};

test('a stored build that throws as it mounts leaves the installed launcher, and its repair still arrives', async () => {
  const gmStore = new Map([['wt_launcher_code', 'window.wtLauncher = () => { throw new Error("broken at mount"); };'],
    ['wt_launcher_build', 'badbad1'], ['wt_launcher_built', '2098-01-01T00:00:00Z']]);
  const repaired = bodyOf('eeeeeee');
  const { dom, root } = await runRealStubInJsdom(ARTICLE, { gmStore, fetch: publishes('eeeeeee', repaired) });
  try {
    assert.ok(root, 'the copy the stub came with is on the page');
    await until(() => gmStore.get('wt_launcher_build') === 'eeeeeee', 'the repaired build');
    assert.equal(gmStore.get('wt_launcher_code'), repaired);
  } finally { dom.window.close(); }
});

// A stub installed before 2026-12-27 calls the body with nothing round it, so
// the body answers for its own mistakes.
test('the body lets no throw out, and starts the copy it replaced', async () => {
  const dom = launcherPage(ARTICLE, { url: 'https://example.test/article' });
  const { window } = dom;
  const ctx = dom.getInternalVMContext();
  const gmStore = new Map();
  const gm = { getValue: async k => gmStore.get(k) ?? null, setValue: async (k, v) => { gmStore.set(k, v); } };
  try {
    LAUNCHER_SCRIPT.runInContext(ctx);
    window.Function(bodyOf('badbad1').replace("const ID = 'wt-launcher';", "throw new Error('broken at https://box.fixture.ts.net/now');"))();
    window.wtLauncher({ gm });
    assert.ok(window.document.getElementById('wt-launcher'), 'the older copy is on the page');
    const [kept] = await until(() => JSON.parse(gmStore.get('wt_launcher_failures') || 'null'), 'the failure to be kept');
    assert.equal(kept.build, 'badbad1');
    assert.equal(kept.why, 'broken at (address)', 'no address goes into the record');
  } finally { window.close(); }
});

test('the stub stores a body only under its own build, and does nothing in a frame', async () => {
  const gmStore = new Map();
  const fetch = publishes('eeeeeee', LAUNCHER);
  const { dom } = await runRealStubInJsdom(ARTICLE, { gmStore, fetch });
  try {
    await until(() => fetch.bodies() === 1, 'the file to be read');
    await tick();
    assert.equal(gmStore.has('wt_launcher_code'), false, 'an old body is not kept under the new name');
  } finally { dom.window.close(); }

  const calls = [];
  const gm = { getValue: async k => { calls.push(k); }, setValue: async k => { calls.push(k); }, xmlHttpRequest: q => { calls.push(q.url); } };
  await vm.runInNewContext(`(GM, window) => (${stubExpr})`)(gm, { top: 1, self: 2, wtLauncher: () => { calls.push('mounted'); } });
  assert.deepEqual(calls, []);
});

test('the update check says how it ended, and asks for a build once', async () => {
  const mountWith = (store, xhr) => mountLauncherInJsdom(ARTICLE, { passGmArg: true, gmStore: store, xhr });
  const answer = (fetch) => req => { fetch(req.url).then(async r => req.onload({ status: r.status, responseText: await r.text() })); };
  const check = async root => {
    root.querySelector('[data-menu-update]').click();
    await until(() => !root.querySelector('[data-menu-update]').disabled, 'the check to end');
    return [root.querySelector('.head-sub-host').textContent, root.querySelector('[data-menu-update]').textContent];
  };

  let store = new Map(), away = mountWith(store, req => req.onload({ status: 500, responseText: '' }));
  try {
    assert.deepEqual(await check(away.root), ['Check failed (HTTP 500)', 'Check failed (HTTP 500)']);
    await until(() => store.has('wt_launcher_failures'), 'the failure to be kept');
  } finally { away.dom.window.close(); }

  away = mountWith(new Map(), req => req.onload({ status: 200, responseText: '{"other":{"build":"1234567"}}' }));
  try { assert.match((await check(away.root))[0], /^Check failed \(the list of builds has no launcher row\)$/); } finally { away.dom.window.close(); }

  // A newer build is read once, then waits for a reload.
  store = new Map();
  let fetch = publishes('eeeeeee', bodyOf('eeeeeee'));
  away = mountWith(store, answer(fetch));
  try {
    for (let i = 0; i < 3; i++) assert.match((await check(away.root))[0], /Build eeeeeee ready/);
    assert.equal(fetch.bodies(), 1);
  } finally { away.dom.window.close(); }

  // An old body that an earlier updater kept under the new name is replaced.
  store = new Map([['wt_launcher_code', LAUNCHER], ['wt_launcher_build', 'eeeeeee']]);
  fetch = publishes('eeeeeee', bodyOf('eeeeeee'));
  away = mountWith(store, answer(fetch));
  try {
    assert.match((await check(away.root))[0], /ready/);
    assert.equal(store.get('wt_launcher_code'), bodyOf('eeeeeee'));
  } finally { away.dom.window.close(); }

  // The build was in the store before this page and did not run: a reload will not help.
  store = new Map([['wt_launcher_code', bodyOf('eeeeeee')], ['wt_launcher_build', 'eeeeeee']]);
  fetch = publishes('eeeeeee', bodyOf('eeeeeee'));
  away = mountWith(store, answer(fetch));
  try {
    await check(away.root);
    assert.match(away.root.querySelector('.stale').textContent, /installed build · Reinstall for build eeeeeee/);
    assert.equal(fetch.bodies(), 0);
  } finally { away.dom.window.close(); }
});

test('the bookmarklet is not told to update a wrapper it does not have', async () => {
  const currentBuild = LAUNCHER.match(STAMP)[1];
  const { dom, root } = mountLauncherInJsdom(ARTICLE.replace('</body>', '<script src="https://mehrlander.github.io/web-tools/userscripts/lib/launcher.js"></script></body>'), {
    fetch: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ launcher: { build: currentBuild } }) }),
  });
  try {
    root.querySelector('[data-menu-update]').click();
    await until(() => /is current/.test(root.querySelector('.stale').textContent), 'the check');
    assert.equal(root.querySelector('.stale a'), null);
  } finally { dom.window.close(); }
});

const BRIDGE = 'https://box.fixture.ts.net/';

const awake = window => Object.defineProperty(window.document, 'hidden', { value: false, configurable: true });
const settleStrip = () => new Promise(resolve => setTimeout(resolve, 0));

test('the launcher keeps subscription readings private and switches one detail above the dock', async () => {
  const now = Date.now(), requests = [];
  const period = (durationMinutes, usedPercent, left, label = 'All models') => ({
    durationMinutes, usedPercent, label, resetsAt: new Date(now + left * 60000).toISOString(),
  });
  const usage = [
    { provider: 'claude', observedAt: new Date(now).toISOString(), status: 'available',
      windows: [period(300, 22, 100), period(10080, 99, 3000, 'Model'), period(10080, 62, 3000)] },
    { provider: 'codex', observedAt: new Date(now - 900000).toISOString(), status: 'available',
      windows: [period(300, 0, 100)] },
    { provider: 'gemini', status: 'available', observedAt: new Date(now).toISOString(),
      windows: [period(300, 70, -4), period(300, 101, 20)] },
  ];
  const { dom, window, root } = mountLauncherInJsdom(ARTICLE, {
    before: awake, gmStore: new Map([['wt_bridge_url', BRIDGE]]), xhr: opts => { requests.push(opts); },
  });
  try {
    await settleStrip();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, BRIDGE + 'api/v1/now');
    const host = root.querySelector('[data-wt-allowances]');
    assert.ok(host.nextElementSibling.matches('[data-wt-dock]'));
    assert.equal(host.shadowRoot, null);
    const box = launcherRoots.get(host), panel = box.querySelector('.panel');
    requests[0].onload({ status: 200, responseText: JSON.stringify({ usage, items: [{ title: 'private thread' }] }) });
    const [claude, codex, gemini] = box.querySelectorAll('.meter');
    assert.equal(claude.querySelector('strong').textContent, '62%');
    assert.ok(claude.querySelector('.tick'));
    assert.equal(codex.querySelector('strong').textContent, 'Stale');
    assert.equal(codex.querySelector('.rail'), null);
    assert.equal(codex.querySelector('.tick'), null);
    assert.equal(gemini.querySelector('.fill'), null);
    assert.equal(panel.hidden, true);
    claude.click();
    assert.equal(panel.querySelectorAll('.info').length, 3);
    assert.match(panel.textContent, /22% used/);
    codex.click();
    assert.match(panel.textContent, /Codex allowance.*Last reading/);
    assert.equal(claude.getAttribute('aria-expanded'), 'false');
    codex.click();
    assert.ok(panel.hidden);
    gemini.click();
    assert.match(panel.textContent, /Waiting for a new reading/);
    gemini.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    assert.ok(panel.hidden);
    assert.equal(host.hidden, false);
    assert.doesNotMatch(box.textContent, /private thread/);
    assert.doesNotMatch(window.document.body.textContent, /62%/);
    openDrawer(window);
    assert.ok(host.hidden);
    assert.doesNotMatch(box.textContent, /62%/);
  } finally { dom.window.close(); }
});

test('the app requests allowances only on open and ignores a response after close', async () => {
  const calls = [];
  const { dom, window } = mountLauncherInJsdom('<html data-wt-bridge-url="https://wrong.fixture.ts.net/"><body></body></html>', {
    url: 'https://mehrlander.github.io/web-tools/app/', before: awake,
    gmStore: new Map([['wt_bridge_url', BRIDGE]]), xhr: req => { calls.push(req); },
  });
  try {
    await settleStrip();
    const slot = window.document.createElement('div');
    slot.setAttribute('data-fab-allowances', '');
    window.document.body.append(slot);
    const toggle = active => {
      slot.toggleAttribute('data-active', active);
      window.dispatchEvent(new window.Event('wt:allowance-drawer'));
    };
    assert.equal(calls.length, 0);
    toggle(true);
    assert.equal(calls[0].url, BRIDGE + 'api/v1/now');
    toggle(false);
    calls[0].onload({ status: 200, responseText: '{"usage":[]}' });
    assert.ok(slot.hidden);
    toggle(true);
    calls[1].onerror();
    const box = launcherRoots.get(slot);
    assert.equal(box.querySelector('.retry').hidden, false);
    box.querySelector('.retry').click();
    calls[2].onload({ status: 200, responseText: '{"usage":[]}' });
    assert.equal(box.querySelectorAll('.meter').length, 3);
    assert.equal(box.querySelector('.fill'), null);
    assert.equal(slot.shadowRoot, null);
    assert.equal(slot.textContent, '');
  } finally { dom.window.close(); }
});

test('a bookmarklet, non-tailnet shortcut or imitation app cannot request allowances', async () => {
  for (const [url, saved] of [['https://example.org/', null], ['https://example.org/', 'https://other.example/'],
    ['https://fake.example/web-tools/', BRIDGE]]) {
    const calls = [];
    const { dom } = mountLauncherInJsdom(saved === BRIDGE
      ? '<body><div data-web-tools-fab><div data-fab-allowances data-active></div></div></body>' : ARTICLE, {
      url, before: awake, localBridgeUrl: BRIDGE, gmStore: saved ? new Map([['wt_bridge_url', saved]]) : null,
      xhr: req => { calls.push(req.url); },
    });
    try {
      await settleStrip();
      assert.ok(!calls.some(path => path.endsWith('/api/v1/now')));
    } finally { dom.window.close(); }
  }
});

test('launcher embeds into header plaque on open, yields to native allowances, and falls back to account-usage.json', async () => {
  const token = 'ghp_testtoken1234567890abcdefghij';
  const now = new Date().toISOString();
  const reset = new Date(Date.now() + 3600000).toISOString();
  const calls = [];
  const away = mountLauncherInJsdom(ARTICLE, {
    before: awake,
    gmStore: new Map([['wt_gh_token', token]]),
    xhr: req => {
      calls.push(req);
      if (req.url.includes('state/account-usage.json')) {
        req.onload({
          status: 200,
          responseText: JSON.stringify({
            schema: 1,
            observedAt: now,
            providers: [
              { provider: 'claude', status: 'stale', notice: 'Sign in to Claude Code on the Lenovo to connect usage.',
                observedAt: new Date(Date.now() - 86400000).toISOString(),
                windows: [{ id: 'five_hour', label: 'All models', usedPercent: 41, resetsAt: new Date(Date.now() - 60000).toISOString(), durationMinutes: 300 }] },
              { provider: 'codex', status: 'available', observedAt: now, windows: [{ id: 'codex:primary', label: 'Codex', usedPercent: 12, resetsAt: reset, durationMinutes: 300 }] },
              { provider: 'gemini', status: 'available', observedAt: now, windows: [{ id: 'gemini-weekly', label: 'Gemini', usedPercent: 60, resetsAt: reset, durationMinutes: 10080 }] },
            ],
          }),
        });
      }
    },
  });
  try {
    assert.doesNotMatch(away.window.sheet, /padding:\s*\.3rem\s+5\.25rem/, 'dock removes reserved corner gutter');
    await settleStrip();
    assert.ok(away.root.querySelector('.wrap').classList.contains('embedded'), 'wrap embeds on open');
    assert.ok(away.root.querySelector('.btn').classList.contains('embedded'), 'button switches to embedded state');
    assert.ok(away.root.querySelector('.plaque').classList.contains('hosted'), 'plaque hides duplicate glyph');
    assert.ok(calls.some(r => r.url.includes('state/account-usage.json')), 'falls back to published account-usage.json');
    const host = away.root.querySelector('[data-wt-allowances]');
    assert.equal(host.hidden, false);
    const box = launcherRoots.get(host);
    const claude = box.querySelector('.meter');
    assert.match(claude.textContent, /Sign in/);
    assert.equal(claude.querySelector('.rail'), null);
    claude.click();
    assert.match(box.querySelector('.panel').textContent, /Sign in to Claude Code on the Lenovo.*Last reading/);
    assert.doesNotMatch(box.textContent, /41%/);
    assert.match(box.textContent, /12%/);
    away.root.querySelector('.btn').dispatchEvent(new away.window.Event('pointerdown'));
    away.root.querySelector('.btn').dispatchEvent(new away.window.Event('pointerup'));
    assert.equal(away.root.querySelector('.wrap').classList.contains('embedded'), false, 'wrap unembeds on close');
  } finally { away.dom.window.close(); }

  const nativeCalls = [];
  const hub = mountLauncherInJsdom('<body><div data-web-tools-fab><div data-fab-allowances data-native="1" data-active></div></div></body>', {
    url: 'https://mehrlander.github.io/web-tools/app/',
    before: w => { w.localStorage.setItem('ghToken', token); },
    gmStore: new Map([['wt_bridge_url', BRIDGE]]),
    xhr: req => { nativeCalls.push(req.url); },
  });
  try {
    await settleStrip();
    hub.window.dispatchEvent(new hub.window.Event('wt:allowance-drawer'));
    await settleStrip();
    assert.equal(hub.window.document.querySelector('[data-fab-allowances]').shadowRoot, null, 'yields to native allowance slot');
    assert.ok(!nativeCalls.some(u => u.endsWith('/api/v1/now')), 'does not attach competing Bridge strip on native slot');
  } finally { hub.dom.window.close(); }
});

test('GitHub document propositions surface badge, minimal icon-led slide, surgical redline preview, and keep token private', async () => {
  const token = 'ghp_testtoken1234567890abcdefghij';
  const propDoc = {
    schema: 'proposition/1',
    n: 108,
    animal: '🐰',
    role: 'background',
    title: 'Job placement rule',
    why: 'Keep placement concise.',
    status: 'open',
    needs: [{ pull: 'mehrlander/web-tools#2500' }],
    documents: [{
      status: 'held',
      draft: 2,
      file: 'mehrlander/web-tools:docs/machines.md',
      base: 'main',
      summary: 'Clarify Lenovo daemon placement.',
      edits: [{
        from: [
          '- First bullet stays identical in the rendered document.',
          '- The Lenovo daemon polls `main`: errands and scheduled rows wait while asleep.',
          '- No machine is the default for unattended work today.',
          '- Last bullet also stays completely untouched.',
        ].join('\n'),
        to: [
          '- First bullet stays identical in the rendered document.',
          '- The Lenovo daemon polls `main`: errands and the scheduled jobs it runs wait while asleep.',
          '- Choose the `runner` in order ([Reserved decisions](WORKING-MANDATE.md#reserved-decisions)).',
          '- Added guidance bullet for future jobs.',
          '- Last bullet also stays completely untouched.',
        ].join('\n'),
        why: 'Matches current practice.',
      }],
    }],
  };
  const ghHtml = [
    '<!doctype html><html><head><title>machines.md</title></head><body><article class="markdown-body"><ul>',
    '<li>First bullet stays identical in the rendered document.</li>',
    '<li>The Lenovo daemon polls <code>main</code>: errands and scheduled rows wait while asleep.</li>',
    '<li>No machine is the default for unattended work today.</li>',
    '<li>Last bullet also stays completely untouched.</li>',
    '</ul></article></body></html>',
  ].join('');
  const away = mountLauncherInJsdom(ghHtml, {
    url: 'https://github.com/mehrlander/web-tools/blob/main/docs/machines.md',
    gmStore: new Map([['wt_gh_token', token]]),
    xhr: req => {
      if (req.url.includes('/git/trees/main:propositions')) {
        req.onload({ status: 200, responseText: JSON.stringify({ tree: [{ type: 'blob', path: '108.json', sha: 'sha108' }] }) });
      } else if (req.url.includes('/git/blobs/sha108')) {
        req.onload({ status: 200, responseText: JSON.stringify(propDoc) });
      } else {
        req.onload({ status: 404, responseText: '' });
      }
    },
  });
  try {
    await until(() => away.root.querySelector('.fab-prop-badge') && !away.root.querySelector('.fab-prop-badge').hidden, 'prop badge visible');
    assert.equal(away.root.querySelector('.fab-prop-badge').textContent, '1');
    assert.doesNotMatch(JSON.stringify({ ...away.window.localStorage }), /ghp_testtoken/, 'token never enters github.com localStorage');
    openDrawer(away.window);
    await settleStrip();
    const slide = away.root.querySelector('.props-body');
    assert.match(slide.textContent, /#108 · Job placement rule/);
    assert.equal(slide.querySelector('.props-diff-wrap'), null, 'sidebar omits inline diff box');
    const hrefs = [...slide.querySelectorAll('a')].map(a => a.getAttribute('href') || '');
    assert.ok(hrefs.some(h => h.includes('view=props&item=108-1')), 'Web Tools diff link');
    assert.ok(hrefs.some(h => h.includes('pages/matter.html#id=108')), 'Web Tools matter link');
    assert.ok(hrefs.some(h => h.includes('propositions/108.json')), 'GitHub record JSON link');
    assert.ok(hrefs.some(h => h.includes('/pull/2500')), 'GitHub coupled PR link');

    const docRef = away.window.document;
    const origItems = [...docRef.querySelectorAll('article li')].map(li => li.textContent);
    slide.querySelector('[data-prop-preview="108-1"]').click();
    assert.ok(docRef.getElementById('wt-prop-preview-style'), 'preview stylesheet mounts');
    const liveLis = [...docRef.querySelectorAll('article ul > li')];
    assert.equal(liveLis[0].hasAttribute('data-wt-prop-preview'), false, 'unchanged first bullet left untouched');
    assert.equal(liveLis[liveLis.length - 1].hasAttribute('data-wt-prop-preview'), false, 'unchanged last bullet left untouched');
    assert.ok(docRef.querySelector('del.wt-rl-del'), 'word-level deletion rendered');
    assert.ok(docRef.querySelector('ins.wt-rl-ins'), 'word-level insertion rendered');
    assert.deepEqual([...docRef.querySelectorAll('del.wt-rl-del')].map(el => el.textContent.trim()), ['rows'], 'only changed word struck');
    assert.deepEqual([...docRef.querySelectorAll('ins.wt-rl-ins')].map(el => el.textContent.trim()), ['the', 'jobs it runs'], 'only inserted words highlighted while keeping scheduled equal');
    assert.ok(docRef.querySelector('li.wt-rl-removed'), 'rewritten bullet marked removed');
    const addedLis = [...docRef.querySelectorAll('li.wt-rl-added')];
    assert.equal(addedLis.length, 2, 'two added bullets rendered as native list items');
    assert.equal(addedLis[0].querySelector('code')?.textContent, 'runner', 'added bullet renders inline code');
    assert.equal(
      addedLis[0].querySelector('a')?.getAttribute('href'),
      'https://github.com/mehrlander/web-tools/blob/main/docs/WORKING-MANDATE.md#reserved-decisions',
      'relative link resolves against GitHub file URL'
    );
    assert.ok(docRef.querySelector('.wt-rl-pill'), 'quiet Web Tools pill attached');

    away.root.querySelector('[data-prop-preview="108-1"]').click();
    assert.equal(docRef.querySelector('[data-wt-prop-preview="108-1"]'), null, 'restore reverts DOM');
    assert.equal(docRef.querySelector('.wt-rl-pill'), null, 'restore removes pill');
    assert.equal(docRef.getElementById('wt-prop-preview-style'), null, 'restore removes stylesheet');
    assert.deepEqual([...docRef.querySelectorAll('article li')].map(li => li.textContent), origItems, 'exact original list restored');
  } finally { away.dom.window.close(); }
});
// Everything the page itself can read of the launcher and the Bridge address.
const pageSees = ({ document, localStorage }) => {
  const host = document.getElementById('wt-launcher');
  return [document.documentElement.outerHTML, host?.shadowRoot?.innerHTML, JSON.stringify({ ...localStorage })].join('\n');
};

test('a visited page cannot read the Bridge address or the Sandbox', async () => {
  // Ours are told by what a stranger can have by chance too: an element with id="gh".
  for (const html of [ARTICLE, ARTICLE.replace('<p>', '<p id="gh">'), ARTICLE.replace('<p>', '<p id="__fabHosted">')]) {
    const { dom, window, root } = mountLauncherInJsdom(html, { gmStore: new Map([['wt_bridge_url', BRIDGE]]) });
    try {
      assert.ok(root, 'the launcher is there');
      await until(() => root.querySelector('[data-bridge-link]').hasAttribute('href'), 'the address');
      root.querySelector('.sb-compose-btn').click();
      root.querySelector('.paste-input').value = 'words from another app';
      root.querySelector('.paste-save-btn').click();
      assert.match(root.querySelector('.sb-list').textContent, /words from another app/);
      assert.doesNotMatch(pageSees(window), /fixture\.ts\.net|words from another app/);
    } finally { dom.window.close(); }
  }
});

test('without extension storage the Bridge address stays out of the site and is said to be temporary', async () => {
  const { dom, window, root } = mountLauncherInJsdom(ARTICLE, { localBridgeUrl: 'https://older.fixture.ts.net/', prompt: () => BRIDGE });
  try {
    assert.doesNotMatch(pageSees(window), /fixture\.ts\.net/, 'what an earlier build left there is taken out');
    root.querySelector('[data-bridge-link]').click();
    await tick();
    assert.equal(root.querySelector('[data-bridge-link]').getAttribute('href'), BRIDGE);
    assert.match(root.querySelector('[data-bridge-display]').textContent, /kept until this page is reloaded/);
    assert.doesNotMatch(pageSees(window), /fixture\.ts\.net/);
  } finally { dom.window.close(); }
});

test('Jina is sent an address only when it opens nothing private, and its answer stays in its own view', async () => {
  const ask = (url, answer) => {
    const sent = [];
    const xhr = req => { if (/r\.jina\.ai/.test(req.url)) { sent.push(req.url); answer?.(req); } else req.onload({ status: 404, responseText: '' }); };
    const away = mountLauncherInJsdom(ARTICLE, { url, gmStore: new Map(), xhr });
    const pick = engine => away.root.querySelector(`.slide-tools [data-md-engine="${engine}"]`).click();
    return { ...away, sent, pick, shows: () => away.root.querySelector('.md-raw-wrap').textContent };
  };
  for (const url of ['https://raw.example.test/x.md?token=ABC', 'https://files.example.test/f?X-Amz-Signature=1', 'https://example.test/?accessToken=1', BRIDGE, 'http://192.168.1.4/']) {
    const away = ask(url);
    try {
      away.pick('jina');
      assert.deepEqual(away.sent, [], url);
      assert.match(away.shows(), /not sent to r\.jina\.ai/);
      assert.equal(away.root.querySelector('.jina-ext').hidden, true);
    } finally { away.dom.window.close(); }
  }

  let reply;
  const away = ask('https://example.test/a?page=2&keyword=x#part', req => { reply = req; });
  try {
    away.pick('jina');
    assert.deepEqual(away.sent, ['https://r.jina.ai/https://example.test/a?page=2&keyword=x']);
    away.pick('local');
    reply.onload({ status: 200, responseText: 'FROM THE SERVICE' });
    await tick();
    assert.match(away.shows(), /Article/, 'Local still shows the page');
    away.pick('jina');
    assert.equal(away.shows(), 'FROM THE SERVICE');
    assert.equal(away.sent.length, 1);
  } finally { away.dom.window.close(); }

  const no = ask('https://example.test/a', req => req.onload({ status: 503, responseText: '' }));
  try {
    no.pick('jina');
    await until(() => /HTTP 503/.test(no.shows()), 'the reason');
    for (const id of ['links', 'md', 'links', 'md']) no.root.querySelector(`.deck-tab[data-slide-id="${id}"]`).click();
    assert.equal(no.sent.length, 1, 'a refusal is kept until Jina is tapped again');
    no.pick('jina');
    assert.equal(no.sent.length, 2);
    await until(() => /HTTP 503/.test(no.shows()), 'the second reason');
  } finally { no.dom.window.close(); }
});

// Mounted with a clipboard that keeps what it is given, or refuses it.
function mountWithClipboard(html, { refuse = false, before, ...options } = {}) {
  const copied = [];
  const away = mountLauncherInJsdom(html, { gmStore: new Map(), ...options, before(window) {
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: {
      writeText: async text => { if (refuse) throw new Error('refused'); copied.push(text); } } });
    before?.(window);
  } });
  const q = sel => away.root.querySelector(sel);
  return { ...away, copied, q, all: sel => [...away.root.querySelectorAll(sel)], click: sel => q(sel).click(), slide: id => q(`.deck-tab[data-slide-id="${id}"]`).click() };
}
const plain = away => away.q('.md-text-wrap').textContent;
const linked = a => JSON.parse(new URL(a.href).searchParams.get('text'));
const row = n => `<p class="row">Row number ${n} of the feed, long enough to be collected.</p>`;

test('collecting keeps what it has until Clear, and says when it stops', () => {
  const away = mountWithClipboard(`<!doctype html><html><body><main>${row(1)}${row(2)}</main></body></html>`);
  const main = away.window.document.querySelector('main'), banner = () => away.q('.head-collect-banner');
  try {
    away.click('.btn-merge');
    away.click('.btn-stop-merge');
    assert.match(banner().textContent, /Collected· 2 blocks/);
    assert.equal(away.q('.btn-stop-merge').hidden, true);
    main.innerHTML = row(3);
    away.click('.btn-collect-now');
    assert.match(banner().textContent, /3 blocks/);
    for (const n of [1, 2, 3]) assert.match(away.q('.md-raw-wrap').textContent, new RegExp(`Row number ${n} `));

    away.click('.btn-merge');
    for (let i = 0; i < 3; i++) { main.innerHTML = `<p>${i} ${'word '.repeat(21000)}</p>`; away.click('.btn-collect-now'); }
    assert.match(banner().textContent, /Stopped at 200,000 characters\. Copy, then Clear, to go on\./);
    away.click('.btn-clear-merge');
    assert.equal(banner().hidden, true);
  } finally { away.dom.window.close(); }
});

test('a slide with nothing on it is not copied over the clipboard or sent', async () => {
  const away = mountWithClipboard(ARTICLE);
  try {
    away.slide('links');
    away.click('.copy-btn');
    assert.match(away.q('.copy-btn').textContent, /Empty/);
    away.click('.more-btn');
    await tick();
    for (const name of ['store', 'stage']) {
      assert.equal(away.q('.btn-' + name).hasAttribute('href'), false);
      assert.match(away.q(`.${name}-menu-sub`).textContent, /Nothing on this slide yet/);
    }
    away.click('.btn-store');
    assert.deepEqual(away.copied, []);
  } finally { away.dom.window.close(); }
});

test('the menu carries the record by the way it names, and copies one no link can carry', async () => {
  let away = mountWithClipboard(ARTICLE);
  try {
    away.click('.more-btn');
    const sent = linked(away.q('.btn-store'));
    assert.match(sent.content, /Article/);
    away.click('.btn-store');
    assert.match(away.q('.store-menu-label').textContent, /^Opening Shortcuts/);
    await until(() => /record copied/.test(away.q('.store-menu-label').textContent), 'the copy');
    assert.deepEqual(JSON.parse(away.copied[0]), sent);
  } finally { away.dom.window.close(); }

  away = mountWithClipboard(`<!doctype html><html><body><main><p>${'word '.repeat(4000)}</p></main></body></html>`);
  try {
    away.click('.more-btn');
    await until(() => /Copy the record/.test(away.q('.store-menu-label').textContent), 'the way out'); // jsdom packs nothing
    assert.equal(away.q('.btn-store').hasAttribute('href'), false);
    assert.equal(away.q('.btn-store').classList.contains('off'), false);
    away.click('.btn-store');
    await until(() => /Record copied/.test(away.q('.store-menu-label').textContent), 'the copy');
    assert.equal(JSON.parse(away.copied[0]).content.length > 20000, true);
  } finally { away.dom.window.close(); }
});

test('a packing that ends late does not fill the menu of the next slide', async () => {
  const waiting = [];
  const away = mountWithClipboard(ARTICLE.replace('<p>', '<p><a href="https://example.test/other">Other</a> '), { before(window) {
    Object.assign(window, { TextEncoder, CompressionStream, Blob, Response: class { constructor(s) { this.s = s; } arrayBuffer() { return new Promise(r => waiting.push(async () => r(await new Response(this.s).arrayBuffer()))); } } });
  } });
  const sub = () => away.q('.stage-menu-sub').textContent;
  try {
    away.click('.more-btn');
    away.slide('links');
    await until(() => waiting.length === 2, 'both packings');
    waiting[1]();
    await until(() => /Send Links/.test(sub()), 'the link for this slide');
    await waiting[0]();
    await tick();
    assert.match(sub(), /Send Links/);
  } finally { away.dom.window.close(); }
});

test('words typed in the Sandbox outlive whatever draws it again', async () => {
  const away = mountWithClipboard(ARTICLE);
  const type = (sel, value) => { const el = away.q(sel); el.value = value; el.dispatchEvent(new away.window.Event('input', { bubbles: true })); };
  const add = value => { if (away.q('.paste-composer').hidden) away.click('.sb-compose-btn'); type('.paste-input', value); away.click('.paste-save-btn'); };
  try {
    add('first'); add('second');
    away.click('[data-sb-edit="0"]');
    type('[data-sb-ta="0"]', 'first, and more');
    away.click('[data-sb-autoname="1"]');
    away.slide('md'); away.slide('sandbox');
    assert.equal(away.q('[data-sb-ta="0"]').value, 'first, and more');
    away.click('[data-sb-edit-cancel="0"]');
    away.click('[data-sb-edit="0"]');
    assert.equal(away.q('[data-sb-ta="0"]').value, 'first', 'Cancel gives the change up');

    // The box for a new unit: closed, opened again, and passed by a paste.
    away.click('.sb-compose-btn');
    type('.paste-input', 'half a thought');
    away.click('.sb-compose-btn'); away.click('.sb-compose-btn');
    assert.equal(away.q('.paste-input').value, 'half a thought');
    away.window.navigator.clipboard.readText = async () => 'pasted';
    Object.defineProperty(away.window, 'isSecureContext', { value: true });
    away.click('.sb-paste-btn');
    await until(() => away.all('.sb-card').length === 3, 'the pasted unit');
    assert.equal(away.q('.paste-input').value, 'half a thought');
    assert.equal(away.q('.paste-composer').hidden, false);
  } finally { away.dom.window.close(); }
});

test('what was gathered comes back after the reload the launcher asks for', async () => {
  const gmStore = new Map();
  const xhr = req => req.onload({ status: 200, responseText: /builds/.test(req.url) ? JSON.stringify({ launcher: { build: 'eeeeeee', built: FAR } }) : bodyOf('eeeeeee') });
  let away = mountWithClipboard(ARTICLE, { gmStore, xhr });
  try {
    away.click('.sb-compose-btn');
    away.q('.paste-input').value = 'kept over the reload';
    away.click('.paste-save-btn');
    away.click('.head-sub');
    await until(() => /reload/.test(away.q('.head-sub').textContent), 'the new build');
    away.click('.head-sub');
    await until(() => gmStore.get('wt_launcher_carried'), 'the Sandbox to be put by');
    await tick();
  } finally { away.dom.window.close(); }
  away = mountWithClipboard(ARTICLE, { gmStore });
  try {
    await until(() => away.all('.sb-card').length || /Sandbox \(1\)/.test(away.q('.deck-tab[data-slide-id="sandbox"]').textContent), 'the Sandbox');
    away.slide('sandbox');
    assert.match(away.q('.sb-list').textContent, /kept over the reload/);
    assert.equal(gmStore.get('wt_launcher_carried'), '', 'and is not kept longer');
  } finally { away.dom.window.close(); }
});

test('a word on a button gives way to its label, however often it is tapped', async t => {
  const away = mountWithClipboard(ARTICLE, { refuse: true, before(window) { window.getSelection = () => ({ toString: () => 'Para one.\n\nPara two.', rangeCount: 0 }); } });
  const clock = fakeClock(t, away.window);
  try {
    assert.equal(away.q('.sel-quote').textContent, 'Para one.\n\nPara two.', 'the breaks of a selection are kept');
    for (let i = 0; i < 2; i++) {
      away.click('.copy-sel-quote');
      await clock.advance(300);
      assert.equal(away.q('.copy-sel-quote').textContent, 'Blocked', 'a refusal is told');
    }
    await clock.advance(2000);
    assert.equal(away.q('.copy-sel-quote').textContent, 'Copy Quote');
  } finally { away.dom.window.close(); }
});

test('the hold menu sends a short selection, and opens the drawer for a long one', () => {
  let words = 'Short.';
  const away = mountWithClipboard(ARTICLE, { before(window) { window.getSelection = () => ({ toString: () => words, rangeCount: 0 }); } });
  const hold = () => away.q('.btn').dispatchEvent(new away.window.Event('contextmenu'));
  try {
    hold();
    assert.match(linked(away.q('[data-capture]')).md, /> Short\./);
    words = 'word '.repeat(3000);
    hold();
    assert.equal(away.q('[data-capture]').hasAttribute('href'), false);
    words = '';
    away.click('[data-capture]');
    assert.ok(away.q('.panel').classList.contains('open'));
    assert.match(away.q('.sel-quote').textContent, /^word word/, 'the selection that was held, though a tap has ended it');
  } finally { away.dom.window.close(); }
});

test('a page that changes its address without a load is captured under its new name', () => {
  const away = mountWithClipboard('<!doctype html><html><head><title>One</title></head><body><main><p>Words of one.</p></main></body></html>');
  const { window } = away;
  const tapButton = () => { for (const type of ['pointerdown', 'pointerup']) away.q('.btn').dispatchEvent(Object.assign(new window.Event(type), { clientX: 1, clientY: 1, pointerId: 1 })); };
  try {
    tapButton();
    window.history.pushState({}, '', '/two');
    window.document.title = 'Two';
    window.document.querySelector('main').innerHTML = '<p>Words of two.</p>';
    tapButton();
    away.click('.more-btn');
    const sent = linked(away.q('.btn-store'));
    assert.deepEqual([sent.title, sent.url, sent.meta.slug], ['Two', 'https://example.test/two', 'example-test-two-md']);
    assert.match(sent.content, /^# Two\n\nhttps:\/\/example\.test\/two[\s\S]*Words of two\.$/);
    away.click('.slide-tools [data-md-engine="text"]');
    assert.equal(plain(away), 'Words of two.');
  } finally { away.dom.window.close(); }
});

// One page of the shapes a capture has to carry, and what it comes to.
const SHAPES = `<!doctype html><html><head><title>Shapes</title></head><body>
<header><p>The site's own header.</p></header>
<article>
<header><h1>The headline</h1><p>By the writer</p></header>
<p>${'An opening paragraph long enough to be the content. '.repeat(5)}</p>
<pre>def f(x):
    if x:

        return 1</pre>
<ul><li>A<ul><li>B<ol start="3"><li>C</li><li>D</li></ol></li></ul></li><li>E</li></ul>
<table><thead><tr><th>Key</th><th>Value</th></tr></thead><tbody><tr><td>x</td><td>9</td></tr></tbody></table>
<table><tr><td><table><tr><td>Laid out once.</td></tr></table></td></tr></table>
<p style="display:none">Words the page hides.</p>
<div style="visibility:hidden"><p>A closed menu.</p></div>
${'<div>'.repeat(45)}<p>Words forty-five deep.</p>${'</div>'.repeat(45)}
<footer>Share this.</footer>
</article></body></html>`;
const opening = 'An opening paragraph long enough to be the content. '.repeat(5).trim();

test('an article is captured as it is written: code, outlines, tables, its header and its depth', () => {
  const away = mountWithClipboard(SHAPES);
  try {
    assert.equal(away.q('.md-raw-wrap').textContent, ['# Shapes', '', 'https://example.test/article', '', '---', '',
      '# The headline', '', 'By the writer', '', opening, '',
      '```', 'def f(x):', '    if x:', '', '        return 1', '```', '',
      '- A', '  - B', '    3. C', '    4. D', '- E', '',
      '| Key | Value |', '| --- | --- |', '| x | 9 |', '',
      '| Laid out once. |', '| --- |', '',
      'Words forty-five deep.'].join('\n'));

    const list = away.q('.md-preview-wrap ol');
    assert.equal(list.getAttribute('start'), '3', 'the preview keeps the numbers');
    assert.deepEqual([...list.children].map(li => li.textContent), ['C', 'D']);
    assert.equal(list.parentElement.closest('ul').parentElement.closest('ul').children.length, 2, 'and the depth');
    assert.equal(away.q('.md-preview-wrap pre').textContent, 'def f(x):\n    if x:\n\n        return 1');

    away.click('.slide-tools [data-md-engine="text"]');
    assert.equal(plain(away), ['The headline', 'By the writer', opening,
      'def f(x):\n    if x:\n\n        return 1', 'A', 'B', 'C', 'D', 'E', 'Key Value', 'x 9', 'Laid out once.', 'Words forty-five deep.'].join('\n\n'));
    away.click('.slide-tools [data-md-scope]');
    assert.match(plain(away), /Words the page hides\./, 'Full takes what the page hides');
    assert.doesNotMatch(plain(away), /The site's own header/);
  } finally { away.dom.window.close(); }

  const long = mountWithClipboard(`<!doctype html><html><body><main><p>${'word '.repeat(24000)}the end</p></main></body></html>`);
  try {
    long.click('.slide-tools [data-md-engine="text"]');
    assert.match(plain(long), /the end$/);
  } finally { long.dom.window.close(); }
});

test('collecting takes every sentence once, whatever it stands in, and lets one grow', () => {
  const says = n => `Sentence ${n} is long enough to be collected.`;
  const away = mountWithClipboard(`<!doctype html><html><body><header><p>The header of the whole site.</p></header><main>
    <header><h1>${says(6)}</h1></header>
    <blockquote><p>${says(1)}</p><p>${says(2)}</p>Said without a paragraph.</blockquote>
    <ul><li>Outer item<ul><li>${says(3)}</li><li>Short one</li></ul></li></ul>
    <p id="grows">An answer that is</p><p id="row">${says(4)}</p></main></body></html>`);
  const at = id => away.window.document.getElementById(id);
  const collected = () => { away.click('.btn-collect-now'); return away.q('.md-raw-wrap').textContent; };
  const count = (text, words) => text.split(words).length - 1;
  try {
    away.click('.btn-merge');
    for (const grown of [' still being written', ' still being written, and now is done.']) { at('grows').textContent = 'An answer that is' + grown; collected(); }
    at('row').textContent = says(5);
    const found = collected();
    for (const words of [says(1), says(2), says(3), says(4), says(5), says(6), 'Said without a paragraph.', 'Outer item', 'Short one', 'An answer that is']) assert.equal(count(found, words), 1, words);
    assert.match(found, /and now is done\./);
    assert.doesNotMatch(found, /whole site/);
  } finally { away.dom.window.close(); }
});

test('settings are the same on every site, and are not written into one', async () => {
  const gmStore = new Map([['wt_autocheck_updates', false], ['wt_tts_rate', 1.75], ['wt_tts_code', 'read']]);
  const away = mountWithClipboard(ARTICLE, { gmStore, autoCheck: true, xhr: () => assert.fail('the check is off') });
  try {
    await until(() => away.q('.tts-rate-btn').textContent === '1.75x', 'the settings');
    assert.equal(away.q('.meta-pref-btn[data-toggle-autocheck]').textContent, 'OFF');
    assert.ok(away.q('[data-code="read"]').classList.contains('on'));
    away.click('.tts-rate-btn');
    assert.equal(gmStore.get('wt_tts_rate'), 2);
    assert.equal(away.window.localStorage.getItem('wt_tts_rate'), null);
  } finally { away.dom.window.close(); }
});

test('a shortcut list that comes broken leaves the kept one', async () => {
  const kept = JSON.stringify([{ label: 'Kept', url: 'shortcuts://run-shortcut?name=Kept' }]);
  for (const responseText of ['{"links": [{"label": "Cut', '<html>Sign in to this network</html>', '{"message":"moved"}']) {
    const gmStore = new Map([['wt_shortcut_links', kept]]);
    const away = mountWithClipboard(ARTICLE, { gmStore, xhr: req => req.onload({ status: 200, responseText }) });
    try {
      away.slide('shortcuts');
      await until(() => away.q('.shortcuts-error'), 'the reason');
      assert.match(away.q('[data-shortcuts-list]').textContent, /Refresh failed \(showing cached\).*Kept/);
      assert.equal(gmStore.get('wt_shortcut_links'), kept);
    } finally { away.dom.window.close(); }
  }
});

test('a request that is never answered ends, and the slide can be tried again', async t => {
  const away = mountWithClipboard(ARTICLE, { xhr: () => {} });
  const clock = fakeClock(t, away.window);
  try {
    away.slide('shortcuts');
    await clock.advance(16000);
    assert.match(away.q('.shortcuts-error').textContent, /no answer in 15 s/);
    assert.equal(away.q('[data-shortcuts-refresh]').disabled, false);
  } finally { away.dom.window.close(); }
});

test('reading aloud says why it could not, and reads names and sums as they stand', async () => {
  const spoken = [];
  let fails = true;
  const away = mountWithClipboard(`<!doctype html><html><body><main><p>Run build_index_file, then 4 * 6 or 2 * 12.</p><p>${'word '.repeat(80)}</p></main></body></html>`, { before(window) {
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    window.speechSynthesis = { getVoices: () => [], cancel() {}, speak(u) { if (fails) setTimeout(() => u.onerror({ error: 'synthesis-failed' })); else { spoken.push(u.text); setTimeout(() => u.onend()); } } };
  } });
  try {
    away.click('.tts-head-btn');
    await until(() => /Could not read aloud: synthesis-failed\. Tap play again\./.test(away.q('.tts-status').textContent), 'the reason');
    fails = false;
    away.click('.tts-play-btn');
    await until(() => spoken.length > 3 && away.q('.tts-play-btn').title === 'Play', 'the page to be read');
    assert.ok(spoken.includes('Run build_index_file, then 4 * 6 or 2 * 12.'), String(spoken));
    assert.ok(spoken.every(s => s.length <= 180), 'no piece is longer than a voice takes');
  } finally { away.dom.window.close(); }
});

test('the button answers the keyboard, a touch taken over opens nothing, and a tap on the page closes the menu', async t => {
  const away = mountWithClipboard(ARTICLE);
  const clock = fakeClock(t, away.window);
  const btn = away.q('.btn'), menu = away.q('.menu'), open = () => away.q('.panel').classList.contains('open');
  const { document, KeyboardEvent } = away.window;
  const send = (el, type, more = {}) => el.dispatchEvent(Object.assign(new away.window.Event(type, { bubbles: true, composed: true }), { clientX: 1, clientY: 1, pointerId: 1 }, more));
  try {
    assert.equal(open(), true);
    for (const [key, then] of [['Enter', false], [' ', true]]) { btn.dispatchEvent(new KeyboardEvent('keydown', { key })); assert.equal(open(), then); }

    send(btn, 'pointerdown'); send(btn, 'pointercancel');
    await clock.advance(700);
    assert.equal(menu.hidden, true);
    send(btn, 'pointerdown');
    await clock.advance(700);
    assert.equal(menu.hidden, false, 'a held finger opens it');
    send(menu, 'pointerdown');
    assert.equal(menu.hidden, false);
    send(document.body, 'pointerdown');
    assert.equal(menu.hidden, true);

    // What is typed in the launcher's boxes stays there, but for Escape.
    const heard = [];
    document.addEventListener('keydown', e => heard.push(e.key));
    away.click('.sb-compose-btn');
    for (const key of ['s', '/', 'Escape']) away.q('.paste-input').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true }));
    assert.deepEqual(heard, ['Escape']);
  } finally { away.dom.window.close(); }
});

test('the launcher uses no name and no colour that it does not have', () => {
  const away = mountWithClipboard(ARTICLE);
  try {
    // What jsdom has not and a browser has.
    const browser = 'GM GM_getValue GM_setValue GM_xmlhttpRequest Blob TextEncoder CompressionStream Response ClipboardItem fetch SpeechSynthesisUtterance Highlight CSS XMLSerializer'.split(' ');
    // own way: the names in the file are what is held
    assert.deepEqual([...freeNames(LAUNCHER)].filter(([name]) => !(name in away.window) && !(name in globalThis) && !browser.includes(name)), []);
    const css = away.window.sheet;
    const has = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map(x => x[1]));
    assert.deepEqual([...css.matchAll(/var\((--[\w-]+)\)/g)].map(x => x[1]).filter(name => !has.has(name)), []);
  } finally { away.dom.window.close(); }
});

// The names a script uses where it has not declared them, with a line for each.
// A misplaced one is found only when its line runs, which here was on the phone.
function freeNames(src) {
  const free = new Map();
  const bound = p => !p ? [] : p.type === 'Identifier' ? [p.name] : p.type === 'ObjectPattern' ? p.properties.flatMap(x => bound(x.value || x.argument))
    : p.type === 'ArrayPattern' ? p.elements.flatMap(bound) : bound(p.left || p.argument);
  const inside = n => Object.entries(n).filter(([k]) => k !== 'loc').flatMap(([k, v]) => [v].flat().filter(x => x?.type).map(x => [k, x]));
  const declared = (n, top = true) => inside(n).flatMap(([, c]) => {
    if (/^(Function|Class)/.test(c.type)) return top && c.id ? [c.id.name] : [];
    if (c.type === 'ArrowFunctionExpression') return [];
    return [...(c.type === 'VariableDeclaration' && (top || c.kind === 'var') ? c.declarations.flatMap(d => bound(d.id)) : []), ...declared(c, false)];
  });
  const walk = (n, scopes, key, up) => {
    if (n.type === 'Identifier') {
      const isLabel = (up.type === 'MemberExpression' && key === 'property' && !up.computed) || (up.type === 'Property' && key === 'key' && !up.computed && !up.shorthand);
      if (!isLabel && !scopes.some(s => s.has(n.name))) free.set(n.name, n.loc.start.line);
      return;
    }
    const own = /Function/.test(n.type) ? [...n.params.flatMap(bound), n.id?.name, 'arguments'] : n.type === 'CatchClause' ? bound(n.param) : declared(n);
    for (const [k, c] of inside(n)) walk(c, [new Set(own), ...scopes], k, n);
  };
  walk(acorn.parse(src, { ecmaVersion: 'latest', locations: true }), [], '', {});
  return free;
}
