// toss-look.test.mjs — withLook, the renderer adding lib/kits/look.js to a
// tossed page whose trailing fragment asks for a look marker.
//
// The renderer is the one page every toss link passes through, so the guard
// that matters most is the one that does nothing: a fragment with no look key
// must leave the page byte for byte as it was, and a page that already loads
// the kit must not get a second copy. After that, the kit has to arrive after
// the page's own scripts, at the Web Tools version the render boots, and a
// failed fetch must cost the marker and nothing else.
//
// Lifted out of the page and run against stubs, the tactic
// toss-inline-deps.test.mjs uses for the inliner beside it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { lift } from './lift.mjs';

const SRC = fs.readFileSync(new URL('../../pages/toss-render.html', import.meta.url), 'utf8');
const shell = new JSDOM(SRC).window;

const KITS = {
  'lib/kits/land.js': 'window.Land = { mark() {} };',
  'lib/kits/look.js': 'window.Look = { start() {} }; var s = "</' + 'script>";',
};
const CHUNKS = ['theme/light.css', 'theme/dark.css', 'base/reset.css', 'base/rootcolor.css',
  'base/rootscrollgutter.css', 'base/rootscrolllock.css', 'base/scrollbar.css', 'base/properties.css', 'base/svg.css',
  'components/button.css', 'components/input.css', 'utilities/join.css', 'colors/states.css']
  .map(p => `@import url(${p});`).join('\n');

function build(files = KITS, manifest = CHUNKS) {
  const fetched = [];
  const styleFetches = [], warnings = [];
  const fn = new Function('ghText', 'document', 'fetch', 'console',
    lift(SRC, 'escapeClose', 'lookEquipment', 'lookThemeHref', 'withLook') + 'return withLook;');
  const ghText = async (owner, name, ref, p) => {
    fetched.push(`${owner}/${name}@${ref}:${p}`);
    if (!(p in files)) throw new Error('HTTP 404');
    return files[p];
  };
  const readStyles = async url => {
    styleFetches.push(url);
    return { ok: manifest !== null, status: manifest === null ? 503 : 200, text: async () => manifest };
  };
  return { withLook: fn(ghText, shell.document, readStyles, { warn: (...args) => warnings.push(args) }), fetched, styleFetches, warnings };
}

function equipment(html = PAGE, state = {}) {
  const w = new JSDOM(html).window;
  Object.assign(w, state);
  const warnings = [];
  const run = new Function('window', 'document', 'console', lift(SRC, 'lookEquipment') + 'return lookEquipment;')(
    w, w.document, { warn: (...args) => warnings.push(args) });
  return { run, w, warnings };
}

const PAGE = '<!doctype html><html><head></head><body><p id="x">x</p><script>window.page = 1;</' + 'script></body></html>';

test('no look key in the fragment: the page is untouched and nothing is fetched', async () => {
  const { withLook, fetched } = build();
  for (const frag of ['', 'tab=x', 'gh=o/r&pr=12', 'showcase=1', 'x=show=y']) {
    assert.equal(await withLook(PAGE, frag, 'main'), PAGE, `frag ${JSON.stringify(frag)}`);
    assert.equal(await withLook(PAGE, frag, 'main', true), PAGE, `top-mode frag ${JSON.stringify(frag)}`);
  }
  assert.deepEqual(fetched, []);
});

test('a look key on a page without the kit brings Land and Look, at the boot version, after the page\'s scripts', async () => {
  const { withLook, fetched } = build();
  const out = await withLook(PAGE, 'tab=x&tap=x&say=hi', 'abc123');
  assert.deepEqual(fetched, ['mehrlander/web-tools@abc123:lib/kits/land.js', 'mehrlander/web-tools@abc123:lib/kits/look.js']);
  const land = out.indexOf('window.Land ='), look = out.indexOf('window.Look ='), own = out.indexOf('window.page = 1');
  assert.ok(own < land && land < look, 'the page runs first, then Land, then Look');
  assert.ok(look < out.lastIndexOf('</body>'), 'inside the body, before it closes');
  assert.ok(!out.includes('"</' + 'script>"'), 'a close tag inside a kit is escaped, so it cannot end its script early');
});

test('a page that already loads the kit is left alone, and one that loads Land gets Look only', async () => {
  let { withLook, fetched } = build();
  const loads = PAGE.replace('<head>', '<head><script src="../lib/kits/look.js"></' + 'script>');
  assert.equal(await withLook(loads, 'show=x', 'main'), loads);
  const inlined = PAGE.replace('window.page = 1;', 'window.Look = {};');
  assert.equal(await withLook(inlined, 'show=x', 'main'), inlined);
  assert.deepEqual(fetched, []);
  ({ withLook, fetched } = build());
  await withLook(PAGE.replace('window.page = 1;', 'window.Land = {};'), 'walkthrough=w', 'main');
  assert.deepEqual(fetched, ['mehrlander/web-tools@main:lib/kits/look.js']);
});

test('a page that only names the kit, as a link to its source does, still gets it', async () => {
  const { withLook, fetched } = build();
  const mentions = PAGE.replace('<p id="x">x</p>', '<a href="https://github.com/mehrlander/web-tools/blob/main/lib/kits/look.js">look.js</a>');
  const out = await withLook(mentions, 'show=x', 'main');
  assert.equal(fetched.length, 2);
  assert.ok(out.includes('window.Look ='));
});

test('a failed fetch costs the marker and nothing else', async () => {
  const { withLook } = build({});
  assert.equal(await withLook(PAGE, 'show=x', 'main'), PAGE);
});

test('a page with no closing body still gets the kit, at the end', async () => {
  const { withLook } = build();
  const out = await withLook('<p>bare fragment of html', 'steps=W10', 'main');
  assert.ok(out.startsWith('<p>bare fragment of html<script>window.Land'));
});

test('of two addresses asked for, the later is shown, whichever is read first', async () => {
  const out = [], come = {};
  const { showAddress, showHtml } = new Function('out', 'come', `
    const SELECTED = {}, OWNERS = ['o'], RAW_MEDIA = '', forcedWidth = 0, window = {}, TOP = false, document = {};
    const parse = a => ({ repo: 'o/r', ref: 'b', path: a.split(':')[1] });
    const refusal = async () => '', refForIn = () => '', repoContentsUrl = (o, n, p) => p, ghHeaders = () => ({}), libRef = () => 'v1';
    const read = p => new Promise(r => { come[p] = () => r({ ok: true, p }); }), readContents = async res => res.p, inlineRelativeDeps = async t => t;
    const setSubject = () => {}, addressHtml = t => t, withLook = async t => t, showEmpty = m => { throw new Error(m); }, say = () => {}, note = () => {};
    const guardHtml = t => t, mountFrame = h => out.push(h), adoptPayloadIcon = () => {}, reveal = () => {}, showTrusted = h => out.push(h);
    let tossLinkFn;
    ${/let turns = 0;\n.*\n/.exec(SRC)[0]}
    ${lift(SRC, 'showAddress', 'showHtml')} return { showAddress, showHtml };`)(out, come);
  const first = showAddress('o/r@b:a.html'), second = showAddress('o/r@b:b.html');
  come['b.html'](); await second;
  come['a.html'](); await first;
  assert.deepEqual(out, ['b.html']);
  const slow = showAddress('o/r@b:c.html');
  showHtml('<p>pasted</p>');
  come['c.html'](); await slow;
  assert.deepEqual(out, ['b.html', '<p>pasted</p>'], 'nor does a slow address replace what was pasted meanwhile');
});

test('showAddress adds the look kit to addressHtml\'s output, not addressHtml to the kit\'s', async () => {
  const shown = async (TOP) => {
    const looked = [], out = [];
    const showAddress = new Function('TOP', 'withLook', 'out', `
      const SELECTED = {}, OWNERS = ['o'], RAW_MEDIA = '', forcedWidth = 0, window = {};
      const parse = () => ({ repo: 'o/r', ref: 'b', path: 'a.html#show=x' });
      const refusal = async () => '', refForIn = () => '', repoContentsUrl = () => 'u', ghHeaders = () => ({}), libRef = () => 'v1';
      const fetch = async () => ({ ok: true }), readContents = async () => 'page', inlineRelativeDeps = async t => t + ' inlined';
      const topHidden = () => ['gh'], param = () => 'o/r:a.html', topAddressInQuery = () => {}, setSubject = () => {};
      const addressHtml = t => 'prelude + ' + t, showEmpty = m => { throw new Error(m); };
      const say = () => {}, note = () => {}, read = fetch;
      ${/let turns = 0;\n.*\n/.exec(SRC)[0]}
      const writeTop = h => out.push(['top', h]), showTrusted = h => out.push(['frame', h]);
      ${lift(SRC, 'showAddress')} return showAddress;`)(TOP, async (...a) => { looked.push(a); return a[0] + ' + look'; }, out);
    await showAddress('o/r@b:a.html#show=x');
    return { looked, out };
  };
  const top = await shown(true), framed = await shown(false);
  assert.deepEqual(top.out, [['top', 'prelude + page inlined + look']]);
  assert.deepEqual(framed.out, [['frame', 'prelude + page inlined + look']]);
  assert.deepEqual(top.looked, [['prelude + page inlined', 'show=x', 'v1', true, 'page inlined']],
    'top mode asks for standing equipment based on the original page');
  assert.deepEqual(framed.looked, [['prelude + page inlined', 'show=x', 'v1']]);
});

test('a plain top-mode walkthrough gets the shared loader and the shell\'s styling stack', async () => {
  const { withLook, fetched, styleFetches } = build();
  const out = await withLook(PAGE, 'steps=W10', 'codex/preview', true);
  assert.deepEqual(fetched, ['mehrlander/web-tools@codex/preview:lib/kits/land.js', 'mehrlander/web-tools@codex/preview:lib/kits/look.js']);
  assert.ok(out.includes('lookEquipment("codex/preview")'), 'equipment follows the same effective library version as Look');
  assert.ok(out.includes('type="module"'), 'the loader entry remains a module');
  const rendered = new JSDOM(out, { runScripts: 'dangerously' }).window;
  try {
    const theme = rendered.document.querySelector('[data-toss-equipment="theme"]').href;
    assert.match(theme, /\/combine\/npm\/daisyui@5\/themes\.css,/);
    assert.match(theme, /components\/button\.css/);
    assert.match(theme, /utilities\/join\.css/);
    assert.match(theme, /colors\/states\.css/);
    assert.match(theme, /base\/properties\.css/);
    assert.match(theme, /base\/svg\.css/);
    assert.doesNotMatch(theme, /reset\.css|rootcolor\.css|rootscrollgutter\.css|rootscrolllock\.css|scrollbar\.css/);
    assert.deepEqual(styleFetches, ['https://cdn.jsdelivr.net/npm/daisyui@5/chunks.css']);
    const utilities = shell.document.querySelector('[data-toss-equipment="utilities"]');
    assert.ok(out.includes(utilities.outerHTML), 'the existing utility compiler and icons are reused');
    const config = rendered.document.querySelector('style[type="text/tailwindcss"]');
    assert.match(config.textContent, /@import "tailwindcss\/theme\.css" layer\(theme\)/);
    assert.match(config.textContent, /@import "tailwindcss\/utilities\.css" layer\(utilities\)/);
    assert.doesNotMatch(config.textContent, /preflight|@import "tailwindcss";/);
    assert.ok(!out.includes('<style type="text/tailwindcss">'), 'the HTML preload scanner never receives virtual CSS import markup');
    const init = [...rendered.document.scripts].find(s => s.textContent.includes('tailwindcss/theme.css'));
    assert.ok(init && out.indexOf(init.outerHTML) < out.indexOf(utilities.outerHTML), 'the reset-free configuration is created before the compiler');
  } finally { rendered.close(); }
  assert.ok(out.indexOf('window.page = 1') < out.indexOf('lookEquipment("codex/preview")'), 'the page runs before its optional equipment');
});

test('framed pages keep the shell\'s equipment instead of booting another copy', async () => {
  const { withLook, styleFetches } = build();
  const out = await withLook(PAGE, 'steps=W10', 'main');
  assert.ok(!out.includes('lookEquipment('));
  assert.ok(!out.includes('data-toss-equipment'));
  assert.deepEqual(styleFetches, []);
});

test('an address prelude naming a selected loader file is not mistaken for the page booting it', async () => {
  const { withLook } = build();
  // Exercise the real address prelude. Its history, params and fetch shims
  // are unrelated to the equipment decision and can be empty here.
  const wrap = new Function('SELECTED', 'refForSource', 'topHistoryShim', 'topParamsShim', 'hashNavigationShim', 'fetchShim',
    lift(SRC, 'addressHtml') + 'return addressHtml;');
  for (const path of ['lib/gh-api.js', 'dist/app.js']) {
    const addressHtml = wrap({ ['mehrlander/web-tools:' + path]: 'preview' }, 'function(){}', () => '', () => '', () => '', () => '');
    const html = addressHtml(PAGE, { owner: 'mehrlander', name: 'web-tools-private', ref: 'private-pin', path: 'research/map.html',
      lib: 'main', pageQuery: '', libAsked: '', top: { repo: 'mehrlander/web-tools-private', path: 'research/map.html' } });
    assert.ok(html.includes('mehrlander/web-tools:' + path), 'the selection is in the actual address metadata');
    const out = await withLook(html, 'steps=W10', 'main', true, PAGE);
    assert.ok(out.includes('lookEquipment("main")'), 'the original plain page still needs equipment');
    assert.ok(out.includes('window.__tossTop='), 'subject addressing is preserved');
  }
});

test('top-mode pages that boot themselves, own a FAB or opt out keep their equipment choice', async () => {
  const { withLook } = build();
  const pages = [
    PAGE.replace('window.page = 1;', 'await import("https://mehrlander.github.io/web-tools/lib/entry.js");'),
    PAGE.replace('window.page = 1;', 'import { start } from "../lib/start.js"; await start();'),
    PAGE.replace('window.page = 1;', 'await import("../dist/app.js");'),
    PAGE.replace('window.page = 1;', 'window.__ghBlobBoot = { ref: "own" };'),
    PAGE.replace('window.page = 1;', 'window.gh = new GH();'),
    PAGE.replace('<body>', '<body><div x-data="fab()"></div>'),
    PAGE.replace('<body>', '<body><div x-data="fab"></div>'),
    PAGE.replace('<html>', '<html data-no-fab>'),
    PAGE.replace('<body>', '<body data-no-fab>'),
  ];
  for (const html of pages) {
    const out = await withLook(html, 'steps=W10', 'main', true);
    assert.ok(!out.includes('lookEquipment('), 'no second boot for ' + html);
    assert.ok(!out.includes('data-toss-equipment'));
    assert.ok(out.includes('window.Look ='), 'Look remains available');
  }
});

test('existing page styles are reused, and mentioning a loader does not suppress equipment', async () => {
  const { withLook, styleFetches } = build();
  const theme = shell.document.querySelector('[data-toss-equipment="theme"]').outerHTML;
  const utilities = shell.document.querySelector('[data-toss-equipment="utilities"]').outerHTML;
  const ownConfig = '<style type="text/tailwindcss">@theme { --color-custom: red; }</style>';
  const own = PAGE.replace('<head>', '<head>' + theme + ownConfig + utilities)
    .replace('<p id="x">x</p>', '<a href="https://github.com/mehrlander/web-tools/blob/main/lib/entry.js">Loader source</a>');
  const out = await withLook(own, 'steps=W10', 'main', true);
  assert.equal(out.split(theme).length - 1, 1);
  assert.equal(out.split(utilities).length - 1, 1);
  assert.ok(out.includes(ownConfig), 'the page keeps its own compiler configuration');
  assert.ok(!out.includes('@import "tailwindcss/theme.css"'), 'no alternate compiler configuration is added');
  assert.deepEqual(styleFetches, []);
  assert.ok(out.includes('lookEquipment("main")'));
});

test('a plain page on a prebuilt stylesheet gets neither half of the equipment', async () => {
  const { withLook, styleFetches } = build();
  const own = PAGE.replace('<head>', '<head><link href="../dist/pages.css" rel="stylesheet" data-app-css="../dist/app-css.json" />');
  const out = await withLook(own, 'steps=W10', 'main', true);
  assert.ok(!out.includes('data-toss-equipment'), 'no compiler or daisyUI sheet over the prebuilt one');
  assert.deepEqual(styleFetches, []);
  assert.ok(out.includes('lookEquipment("main")'), 'the walkthrough still boots');
});

// The installed daisyUI's own list, so a new release can fail this case alone.
test('the official chunk manifest is read once and stays below the CDN combine address limit', async () => {
  const official = fs.readFileSync(new URL('../../node_modules/daisyui/chunks.css', import.meta.url), 'utf8');
  const { withLook, styleFetches } = build(KITS, official);
  const outputs = await Promise.all([withLook(PAGE, 'steps=W10', 'main', true), withLook(PAGE, 'steps=W10', 'main', true)]);
  assert.equal(styleFetches.length, 1, 'one cacheable manifest read serves repeated requests');
  const w = new JSDOM(outputs[0]).window;
  try {
    const href = w.document.querySelector('[data-toss-equipment="theme"]').href;
    assert.ok(href.length < 8000, 'the combined official stylesheet remains a usable CDN address');
    assert.doesNotMatch(href, /\/base\/(?:reset|rootcolor|rootscrollgutter|rootscrolllock|scrollbar)\.css/);
  } finally { w.close(); }
});

test('unavailable or unreadable style manifests leave the compact walkthrough without adding equipment', async () => {
  for (const manifest of [null, '<html>Not a stylesheet</html>']) {
    const { withLook, warnings } = build(KITS, manifest);
    const out = await withLook(PAGE, 'steps=W10', 'main', true);
    assert.ok(out.includes('window.Look ='), 'the walkthrough still loads');
    assert.ok(!out.includes('lookEquipment('), 'no unstyled FAB boot');
    assert.ok(!out.includes('data-toss-equipment'), 'no partial stack that could restyle the page');
    assert.equal(warnings.length, 1);
  }
});

test('a page that loads Look directly still gets missing top-mode equipment', async () => {
  const { withLook, fetched } = build();
  const html = PAGE.replace('window.page = 1;', 'window.Look = {};');
  const out = await withLook(html, 'steps=W10', 'main', true);
  assert.deepEqual(fetched, []);
  assert.ok(out.includes('lookEquipment("main")'));
});

test('the equipment boot respects a page\'s published boot and uses the pinned entry point', async () => {
  let release;
  const { run, w } = equipment(PAGE, { __pageBoot: new Promise(r => { release = r; }) });
  const loaded = [];
  try {
    const pending = run('codex/preview', async src => loaded.push(src));
    await Promise.resolve();
    assert.deepEqual(loaded, [], 'the page gets to finish its own boot first');
    release();
    await pending;
    assert.deepEqual(loaded, ['https://mehrlander.github.io/web-tools/lib/entry.js?ref=codex%2Fpreview']);
  } finally { w.close(); }
});

test('equipment that appeared during the page boot is reused, and equipment failures stay optional', async () => {
  const { run, w, warnings } = equipment(PAGE);
  try {
    w.__pageBoot = Promise.resolve().then(() => { w.gh = { load() {} }; });
    await run('main', async () => { throw new Error('should not load twice'); });
    assert.deepEqual(warnings, []);
    delete w.gh;
    await run('main', async () => { throw new Error('offline'); });
    assert.equal(warnings.length, 1);
    assert.equal(w.document.getElementById('x').textContent, 'x', 'the page remains intact');
  } finally { w.close(); }
});

test('runtime equipment guards honor opt-out and an existing FAB without loading dependencies', async () => {
  for (const html of [PAGE.replace('<html>', '<html data-no-fab>'),
    PAGE.replace('<body>', '<body data-no-fab>'),
    PAGE.replace('<body>', '<body><div x-data="fab()"></div>')]) {
    const { run, w, warnings } = equipment(html), loaded = [];
    try {
      await run('main', async (src) => { loaded.push(src); });
      assert.deepEqual([loaded, warnings], [[], []], 'equipment was already supplied or declined: ' + html);
    } finally { w.close(); }
  }
});

test('a failed Look fetch still leaves the page and optional equipment boot in place', async () => {
  const { withLook } = build({});
  const out = await withLook(PAGE, 'steps=W10', 'main', true);
  assert.ok(out.includes('window.page = 1'));
  assert.ok(out.includes('lookEquipment("main")'));
  assert.ok(!out.includes('window.Look ='));
});

function lookPage(record, href = 'https://mehrlander.github.io/web-tools/pages/toss-render.html') {
  const asked = [];
  const ghText = async (...at) => { asked.push(at.join(' ')); if (!record) throw new Error('HTTP 404'); return JSON.stringify(record); };
  const run = new Function('ghText', 'location', lift(SRC, 'lookPage') + 'return lookPage;')(ghText, new URL(href));
  return { run, asked };
}
const SITE = 'https://mehrlander.github.io/web-tools/';

test('a link holding only a walkthrough id opens the page its record names', async () => {
  const id = 'look=261231-ucpjuc';
  const file = lookPage({ page: 'pages/toss-render.html#data=o/r@main:a.csv' });
  assert.equal(await file.run(id + '&stop=2'), SITE + 'pages/toss-render.html#data=o/r@main:a.csv&' + id + '&stop=2');
  assert.deepEqual(file.asked, ['mehrlander web-tools-private main looks/2026/12/261231-ucpjuc.json']);
  assert.equal(await lookPage({ page: 'pages/toss-render.html?top&gh=o/r@b:p.html?x=1' }).run(id), SITE + 'pages/toss-render.html?top&gh=o/r@b:p.html?x=1#' + id);
  assert.equal(await lookPage({ page: 'app/?view=map' }).run(id), SITE + 'app/?view=map#' + id);
});

test('a walkthrough id with no page to go to leaves the renderer where it is', async () => {
  const id = 'look=261231-ucpjuc';
  for (const record of [{}, { page: 'pages/toss-render.html' }, { page: 'https://example.com/x' }, { page: '//example.com/x' }, { page: 'javascript:alert(1)' }])
    assert.equal(await lookPage(record).run(id), '', JSON.stringify(record));
  await assert.rejects(lookPage(null).run(id), /HTTP 404/, 'a failed read reaches the caller, which shows it');
  const bad = lookPage({ page: 'app/' });
  assert.equal(await bad.run('look=../x'), '');
  assert.deepEqual(bad.asked, []);
});
