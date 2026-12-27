// toss-top-mode.test.mjs — the renderer's top mode (?top): the page becomes the
// tab's document, with the prelude a frame gets and two shims of its own.
//
// In a frame the page has no query of its own and the renderer answers its
// reads; at the top level the page's query is the tab's real query, of which
// the renderer owns some keys (`top`, the address `gh` or a route key, and the
// selection `refs`/`lib`). So the params shim hides the renderer's keys from
// the page and answers the defaults, and the history shim keeps them in every
// URL the page writes, which is what lets a view switch, Back and a reload
// keep both the page and its versions. The shipped prelude is lifted out of
// pages/toss-render.html and run in a jsdom realm at a top-mode URL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { lift } from './lift.mjs';

const SRC = fs.readFileSync(new URL('../../pages/toss-render.html', import.meta.url), 'utf8');
const ROUTES = lift(SRC, 'TOSS_ROUTES', 'topHidden');

// addressHtml as showAddress calls it in top mode, with the renderer's own
// query in scope, since its keys are what the shims preserve.
function topPage(rendererUrl, { owner = 'mehrlander', name = 'web-tools', ref = 'br', path = 'app/index.html', lib = 'br' } = {}) {
  const queryParams = new URL(rendererUrl).searchParams;
  // The selection as the renderer parses it from its own query, so a URL the
  // page wrote can be loaded again here and read back as window.__refs.
  const build = new Function('queryParams', 'location', 'window',
    ROUTES + lift(SRC, 'parseRefs', 'refForIn', 'SELECTED', 'refForSource', 'topOwned', 'topKeepSource', 'topHistoryShim', 'topParamsShim',
      'hashNavigationShim', 'fetchShim', 'libRef', 'addressHtml') + 'return addressHtml;');
  const addressHtml = build(queryParams, new URL(rendererUrl), {});
  const html = addressHtml('<!doctype html><html><head></head><body></body></html>',
    { owner, name, ref, path, pageQuery: '', lib, libAsked: '', top: { addr: queryParams.get('gh'), repo: owner + '/' + name, path } });
  return new JSDOM(html, { runScripts: 'dangerously', url: rendererUrl }).window;
}

const R = 'https://mehrlander.github.io/web-tools/pages/toss-render.html';

test('the page reads its own query without the renderer\'s keys, and the defaults a frame answers', () => {
  const w = topPage(R + '?top&gh=mehrlander/web-tools@br:app/index.html&refs=mehrlander/home@h&view=map');
  const q = w.eval('new URLSearchParams(location.search)');
  assert.equal(q.get('gh'), null);
  assert.equal(q.has('top'), false);
  assert.equal(q.get('view'), 'map');
  assert.equal(q.get('use'), 'br', 'use answers the Web Tools ref the page boots');
  assert.equal(w.eval('new URLSearchParams(location.search).toString()'), 'refs=mehrlander%2Fhome%40h&view=map');
  assert.equal(w.eval("new URLSearchParams('a=1').get('use')"), null, 'another params object is left alone');
  assert.deepEqual(JSON.parse(w.eval("JSON.stringify(new URLSearchParams(location.search).getAll('gh'))")), []);
  assert.deepEqual(JSON.parse(w.eval("JSON.stringify([...new URLSearchParams(location.search).keys()])")), ['refs', 'view']);
  assert.equal(w.eval('window.__fabHosted'), undefined, 'no shell on screen: the page mounts its own FAB');
  assert.equal(w.eval('window.__tossTop.repo'), 'mehrlander/web-tools');
  w.close();
});

test('a view switch the page writes keeps top, the address and the selection', () => {
  const w = topPage(R + '?top&gh=mehrlander/web-tools@br:app/index.html&lib=main&refs=mehrlander/home@h&view=map');
  w.eval("history.pushState(null, '', '?view=tools#x=1')");
  assert.equal(w.location.search, '?top&gh=mehrlander/web-tools@br:app/index.html&view=tools&lib=main&refs=mehrlander%2Fhome%40h');
  assert.equal(w.location.hash, '#x=1');
  assert.equal(w.location.pathname, '/web-tools/pages/toss-render.html');
  w.eval("history.replaceState(null, '', '?view=pages&lib=own')");
  assert.match(w.location.search, /&lib=own(&|$)/, 'a lib the page itself writes is the page\'s, and wins');
  assert.doesNotMatch(w.location.search, /lib=main/);
  w.close();
});

test('a routed page keeps its route key, and reads its own envelope', () => {
  const w = topPage(R + '?top&refs=mehrlander/web-tools@v&data=mehrlander/home:a.csv',
    { path: 'pages/data-view.html' });
  w.eval("history.replaceState(null, '', '?mode=table')");
  assert.equal(w.location.search, '?top&data=mehrlander/home:a.csv&mode=table&refs=mehrlander%2Fweb-tools%40v');
  assert.equal(w.eval("new URLSearchParams(location.search).get('data')"), null, 'the route key is the renderer\'s');
  w.close();
});

// The review finding, 2026-09-29: a page that writes its query without the
// selection's entries got back only the first `refs` entry, so a reload lost
// every other repository. Several repositories, a file entry and a folder
// entry, with `lib`, as a link would carry them.
const SEL = ['mehrlander/home@home-br', 'mehrlander/web-tools-private@data-br',
  'mehrlander/home@tenant-br:projects/budget-drs/submittal/link-rewrite.js',
  'mehrlander/web-tools@comp-br:lib/alpineComponents/'];
const SEL_URL = R + '?top&gh=mehrlander/web-tools@br:app/index.html&lib=main&' +
  SEL.map(v => 'refs=' + v).join('&') + '&view=map';
const SEL_REFS = {
  'mehrlander/home': 'home-br', 'mehrlander/web-tools-private': 'data-br',
  'mehrlander/home:projects/budget-drs/submittal/link-rewrite.js': 'tenant-br',
  'mehrlander/web-tools:lib/alpineComponents/': 'comp-br', 'mehrlander/web-tools': 'main',
};
// What the tab's URL says, read without the page's shim.
const urlRefs = w => new URL(w.location.href).searchParams.getAll('refs');

test('a page write that carries no selection keeps every entry, and a reload reads all of them back', async () => {
  const w = topPage(SEL_URL);
  assert.deepEqual(JSON.parse(w.eval('JSON.stringify(window.__refs)')), SEL_REFS, 'loaded');
  w.eval("history.pushState(null, '', '?view=tools')");
  assert.deepEqual(urlRefs(w), SEL, 'every repository, file and folder entry survives the write');
  assert.equal(new URL(w.location.href).searchParams.get('lib'), 'main');
  assert.equal(new URL(w.location.href).searchParams.get('view'), 'tools');
  const again = topPage(w.location.href);
  assert.deepEqual(JSON.parse(again.eval('JSON.stringify(window.__refs)')), SEL_REFS, 'reloaded from the written URL');
  again.close();
  w.eval("history.replaceState(null, '', '?view=pages#top')");
  assert.deepEqual(urlRefs(w), SEL, 'replaceState, the same');
  // Back is two chained timer tasks in jsdom, and the URL moves in the second.
  // A fixed wait raced them: an event-loop stall longer than the wait let the
  // wait's timer run in the same pass as the first task, before the second.
  // popstate fires after the URL moves, so wait for it, bounded.
  const popped = new Promise((ok, no) => {
    const late = setTimeout(() => no(new Error('no popstate after history.back()')), 5000);
    w.addEventListener('popstate', () => { clearTimeout(late); ok(); }, { once: true });
  });
  w.eval('history.back()');
  await popped;
  assert.equal(new URL(w.location.href).searchParams.get('view'), 'map', 'Back reached the loaded entry');
  assert.deepEqual(urlRefs(w), SEL, 'and it carries the whole selection');
  w.close();
});

test('an entry the page writes for a target is the page\'s; the link\'s other entries still come back', () => {
  const w = topPage(SEL_URL);
  w.eval("history.pushState(null, '', '?view=tools&refs=mehrlander/home@page-own')");
  assert.deepEqual(urlRefs(w), ['mehrlander/home@page-own', ...SEL.slice(1)],
    'the page\'s repository entry replaces the link\'s for that repository only; the file entry in the same repository is another target');
  w.eval("history.pushState(null, '', '?view=tools&' + " + JSON.stringify(SEL.map(v => 'refs=' + v).join('&')) + ")");
  assert.deepEqual(urlRefs(w), SEL, 'a page that carries its query forward is not given duplicates');
  w.close();
});

// The launcher (pages/scratch/toss-top-probe.html, the device-test route
// before this renderer is deployed) restores the selection with its own copy
// of the function. Both copies, as each file ships them, against one table.
test('the launcher restores the selection exactly as the renderer does', () => {
  const LAUNCHER = fs.readFileSync(new URL('../../pages/scratch/toss-top-probe.html', import.meta.url), 'utf8');
  const launcherSrc = new Function((LAUNCHER.match(/const keepSource = [\s\S]*?;\n/) || [''])[0] + 'return keepSource;')();
  const rendererSrc = new Function(lift(SRC, 'topKeepSource') + 'return topKeepSource();')();
  assert.match(launcherSrc, /function keep\(q\)/, 'the launcher\'s keepSource moved');
  const K = [['lib', 'main'], ...SEL.map(v => ['refs', v])];
  const run = src => written => {
    const q = new URLSearchParams(written);
    new Function('K', 'q', src + 'keep(q);')(K, q);
    return q.toString();
  };
  const cases = ['view=tools', '', 'view=tools&lib=own', 'refs=mehrlander/home@page-own',
    'refs=mehrlander/home@x:projects/budget-drs/submittal/link-rewrite.js&view=a', SEL.map(v => 'refs=' + v).join('&') + '&lib=main'];
  for (const c of cases) assert.equal(run(launcherSrc)(c), run(rendererSrc)(c), 'written: ' + c);
  assert.deepEqual(new URLSearchParams(run(launcherSrc)('view=tools')).getAll('refs'), SEL);
});

// topAddressInQuery, run in the renderer's own window before the page is
// written: an address in the fragment moves to the query.
function moved(url, pageFrag = '') {
  const w = new JSDOM('', { url }).window;
  const run = new Function('window', 'history', 'location',
    'const queryParams = new URLSearchParams(location.search);\n' +
    ROUTES + lift(SRC, 'readFragment', 'topAddressInQuery') +
    'const [hashKey, hashValue] = readFragment(location.hash);\n' +
    'topAddressInQuery(' + JSON.stringify(pageFrag) + ');');
  run(w, w.history, w.location);
  const out = w.location.search + w.location.hash;
  w.close();
  return out;
}

test('an address given in the fragment moves to the query, and its own #frag becomes the hash', () => {
  assert.equal(moved(R + '?top&refs=mehrlander/home@h#gh=mehrlander/web-tools@br:app/index.html?view=map#sec', 'sec'),
    '?top&gh=mehrlander/web-tools@br:app/index.html%3Fview%3Dmap&refs=mehrlander/home@h#sec');
  assert.equal(moved(R + '?top#data=mehrlander/home:a.csv'), '?top&data=mehrlander/home:a.csv');
  assert.equal(moved(R + '?top&gh=mehrlander/web-tools:pages/x.html#sec'), '?top&gh=mehrlander/web-tools:pages/x.html#sec',
    'an address already in the query is left alone, and so is a hash that is the page\'s');
});

// The renderer's own decisions about top mode, run in one window: whether the
// address asks for it, what showAddress does with the page it read, and the
// module at the end of the page that boots the renderer's launcher.
const BOOT = [...new JSDOM(SRC).window.document.querySelectorAll('script[type="module"]')].at(-1).textContent;
async function renderer(search, { pasted = false } = {}) {
  const log = [], queryParams = new URLSearchParams(search);
  const win = { gh: { load: async (p) => { log.push('load ' + p); } } };
  win.self = win.top = win;
  const document = { open() {}, write: () => log.push('written'), close() {}, querySelector: () => null };
  const showAddress = new Function('window', 'document', 'queryParams', 'log', `
    ${lift(SRC, 'TOP', 'window.__tossTopMode', 'TOSS_ROUTES', 'topHidden', 'writeTop', 'showAddress')}
    const forcedWidth = Number(queryParams.get('w')) || 0, param = k => queryParams.get(k);
    const SELECTED = {}, OWNERS = ['mehrlander'], RAW_MEDIA = '', PAGE = '<body>page</body>';
    const parse = a => ({ repo: 'mehrlander/home', ref: 'h', path: a.split(':')[1] });
    const refusal = async () => '', refForIn = () => '', repoContentsUrl = () => 'u', ghHeaders = () => ({}), libRef = () => 'main';
    const fetch = async () => ({ ok: true }), readContents = async () => PAGE, inlineRelativeDeps = async t => t;
    const say = () => {}, note = () => {}, read = fetch;
    ${/let turns = 0;\n.*\n/.exec(SRC)[0]}
    const topAddressInQuery = () => {}, addressHtml = t => t, withLook = async t => t, setSubject = () => {};
    const showTrusted = () => log.push('framed'), showEmpty = m => { throw new Error(m); };
    return showAddress;`)(win, document, queryParams, log);
  if (pasted) queryParams.delete('gh');
  await showAddress('mehrlander/home:a.html');
  const AsyncFunction = (async () => {}).constructor;
  await new AsyncFunction('window', 'document', 'gh', 'load', BOOT.replaceAll('import(', 'load('))(
    win, document, win.gh, async (u) => { log.push('import ' + u.split('/').pop()); });
  return log;
}

test('the renderer never boots its own FAB in top mode', async () => {
  const own = ['import entry.js?ref=main', 'load alpineComponents/fab.js', 'load alpine-bundle.js'];
  assert.deepEqual(await renderer('?top&gh=mehrlander/home:a.html'), ['written'], 'the page is the document and boots its own');
  assert.deepEqual(await renderer('?gh=mehrlander/home:a.html'), ['framed', ...own], 'a framed page has the renderer\'s');
  assert.deepEqual(await renderer('?top&w=390&gh=mehrlander/home:a.html'), ['framed', ...own], 'a forced width keeps its frame');
  assert.equal((await renderer('?top&gh=x', { pasted: true }))[0], 'framed', 'only an address the link carries runs top-level');
});
