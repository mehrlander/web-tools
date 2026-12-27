// toss-fragment.test.mjs — how toss-render.html reads its one fragment param.
//
// The reader lives inline in the page (its critical render path loads no lib on
// purpose), so this test lifts the `readFragment` function out of the page
// source and runs it. Lifting rather than re-implementing is the point: a
// rewrite here would pass while the page kept its own behavior.
//
// What it pins: a page query with bare '&'s survives inside the value. That was
// the bug (task toss-render-multiparam-query-encoding-n9lbcp) — the fragment was
// read with `new URLSearchParams(location.hash.slice(1))`, which splits the whole
// fragment on '&' before it looks at keys, so #gh=…?view=app&appRepo=X reached
// the page as ?view=app and nothing else, silently.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { repoRoot } from '../repo-root.mjs';

const PAGE = 'pages/toss-render.html';
const src = readFileSync(path.join(repoRoot, PAGE), 'utf8');

// Lift the function by its declaration, up to the closing brace at its own
// indentation. A reformat past this reads back nothing and fails here loudly.
const block = src.match(/\r?\n {2}function readFragment\(hash\) \{[\s\S]*?\r?\n {2}\}\r?\n/);
assert.ok(block, 'readFragment not found in ' + PAGE);
const readFragment = new Function(block[0] + '\n  return readFragment;')();

const hashShimBlock = src.match(/\r?\n {2}function hashNavigationShim\(\) \{[\s\S]*?\r?\n {2}\}\r?\n/);
assert.ok(hashShimBlock, 'hashNavigationShim not found in ' + PAGE);
const hashNavigationShim = new Function(hashShimBlock[0] + '\n  return hashNavigationShim;')();

test('the address, its whole page query, and a trailing frag come back intact', () => {
  const addr = 'mehrlander/web-tools@br:app/index.html?view=app&appRepo=X&appPath=Y';
  assert.deepEqual(readFragment('#gh=' + addr), ['gh', addr]);
});

test('%26 keeps working, so links minted for the old reader still resolve', () => {
  const [key, value] = readFragment('#gh=o/r@br:p.html?view=app%26appRepo=X');
  assert.equal(key, 'gh');
  assert.equal(value, 'o/r@br:p.html?view=app&appRepo=X');
});

test('a value that is not valid percent-escaping is used verbatim, not thrown on', () => {
  assert.deepEqual(readFragment('#gh=o/r:100%.html'), ['gh', 'o/r:100%.html']);
});

test('whitespace that decodes at either end of the value is kept', () => {
  assert.deepEqual(readFragment('#gh=o/r:p.html?q=a%20'), ['gh', 'o/r:p.html?q=a ']);
  assert.deepEqual(readFragment('#gh=%20o/r:p.html'), ['gh', ' o/r:p.html']);
});

test("'+' is left alone: the params shim decodes it where it means a space", () => {
  assert.deepEqual(readFragment('#gh=o/r:a+b.html'), ['gh', 'o/r:a+b.html']);
});

test('a trailing #frag stays on the value for splitFrag to take off', () => {
  assert.deepEqual(readFragment('#gz=H4sIAAA#item=2'), ['gz', 'H4sIAAA#item=2']);
});

test('a nested toss keeps its inner address whole', () => {
  const inner = 'mehrlander/web-tools@br:pages/data-view.html?src=o/r:rows.csv&mode=table';
  const [key, value] = readFragment('#gh=mehrlander/web-tools@br:pages/toss-render.html#gh=' + inner);
  assert.equal(key, 'gh');
  assert.equal(value, 'mehrlander/web-tools@br:pages/toss-render.html#gh=' + inner);
});

test('every route key the page registers is readable as a fragment key', () => {
  const routes = [...src.matchAll(/^\s*'([\w-]+)':\s*\{\s*repo:/gm)].map(m => m[1]);
  assert.ok(routes.length >= 3, 'expected the TOSS_ROUTES literal to parse');
  for (const key of routes) {
    assert.deepEqual(readFragment(`#${key}=o/r:x.json`), [key, 'o/r:x.json'],
      `route key ${key} does not match the fragment key pattern`);
  }
});

test('no key, an empty fragment, and a bare value read as nothing', () => {
  assert.deepEqual(readFragment(''), [null, null]);
  assert.deepEqual(readFragment('#'), [null, null]);
  assert.deepEqual(readFragment('#o/r:page.html'), [null, null]);
});

test('an empty value reads as empty, so the page falls through to the panel', () => {
  assert.deepEqual(readFragment('#gh='), ['gh', '']);
});

test('the page reads its fragment by slice, not URLSearchParams', () => {
  assert.doesNotMatch(src, /new URLSearchParams\(location\.hash/,
    'the fragment must not go through URLSearchParams: it splits the value on "&"');
  assert.match(src, /const \[hashKey, hashValue\] = readFragment\(location\.hash\)/);
  assert.match(src, /const queryParams = new URLSearchParams\(location\.search\)/,
    'the query string keeps URLSearchParams, where "&" really does delimit');
});

test('address mode keeps fragment-only links on the rendered blob', () => {
  const shim = hashNavigationShim();
  assert.match(src, /prelude \+= hashNavigationShim\(\)/,
    'addressHtml must install the fragment-link shim');
  // The page's <base> is the deployed page, so a resolved href would leave the blob.
  const { window: w } = new JSDOM(`<base href="https://x.github.io/p/">${shim}<a id="in" href="#part">a</a><a id="out" href="b.html">b</a>`,
    { url: 'https://blob.test/doc', runScripts: 'dangerously' });
  const click = (id) => {
    const e = new w.MouseEvent('click', { bubbles: true, cancelable: true });
    let handled;
    w.addEventListener('click', () => { handled = e.defaultPrevented; e.preventDefault(); }, { once: true });
    w.document.getElementById(id).dispatchEvent(e);
    return handled;
  };
  assert.equal(click('out'), false, 'a link to a page is left to the browser');
  assert.equal(w.location.href, 'https://blob.test/doc');
  assert.equal(click('in'), true);
  assert.equal(w.location.href, 'https://blob.test/doc#part', 'a fragment link moves the blob document itself');
});

const tokenHrefBlock = src.match(/\r?\n {2}function tokenHref\(\) \{[\s\S]*?\r?\n {2}\}\r?\n/);
const savedTokenBlock = src.match(/\r?\n {2}function savedToken\(\) \{[\s\S]*?\r?\n {2}\}\r?\n/);
const ghHeadersBlock = src.match(/\r?\n {2}function ghHeaders\(accept\) \{[\s\S]*?\r?\n {2}\}\r?\n/);
const explainBlock = src.match(/\r?\n {2}async function explainAddressFailure\(res\) \{[\s\S]*?\r?\n {2}\}\r?\n/);
assert.ok(tokenHrefBlock && savedTokenBlock && ghHeadersBlock && explainBlock,
  'tokenHref, savedToken, ghHeaders, or explainAddressFailure not found in ' + PAGE);

test('tokenHref points to This browser (?view=here) and carries the toss address as ?next=', () => {
  const fn = new Function('location', tokenHrefBlock[0] + '\n  return tokenHref;')({
    search: '?w=390',
    hash: '#gh=mehrlander/home@c3cf462ebbec:created/2026-10-18-constellation-atlas/atlas.html',
  });
  assert.equal(
    fn(),
    '../app/?view=here&next=' + encodeURIComponent(
      'pages/toss-render.html?w=390#gh=mehrlander/home@c3cf462ebbec:created/2026-10-18-constellation-atlas/atlas.html'
    ),
  );
});

test('the token link sends no text that came in the fragment to the server', () => {
  // own way: one function of the page's inline script
  const back = (hash) => decodeURIComponent(new Function('location', tokenHrefBlock[0] + '\n  return tokenHref;')({ search: '', hash })().split('&next=')[1]);
  const TEXT = 'H4sIAAAAAAAAA8tIzcnJVyjPL8pJAQCFEUoNCwAAAA';
  for (const hash of ['#gz=' + TEXT, '#html=' + TEXT, '#data=inline#gz=' + TEXT, '#data=inline%23gz=' + TEXT, '#url=' + TEXT])
    assert.equal(back(hash), 'pages/toss-render.html', hash);
  for (const own of ['#gz=' + TEXT, '%23gz=' + TEXT, '?text=' + TEXT, '&d=' + TEXT])
    assert.equal(back('#gh=o/r@main:pages/a.html' + own), 'pages/toss-render.html#gh=o/r@main:pages/a.html', own);
  assert.equal(back('#audit=o/r:a.json'), 'pages/toss-render.html#audit=o/r:a.json', 'a route is an address too');
});

test('explainAddressFailure distinguishes no token, rejected token, missing repo scope, and a real 404', async () => {
  const makeExplain = (token, userRes) => new Function(
    'localStorage', 'fetch',
    savedTokenBlock[0] + ghHeadersBlock[0] + explainBlock[0] + '\n  return explainAddressFailure;'
  )(
    { getItem: (k) => (k === 'ghToken' ? token : null) },
    async () => userRes,
  );
  const res404 = { status: 404, headers: { get: () => null } };

  // 1. No token saved
  const noTok = await makeExplain('', null)(res404);
  assert.equal(noTok.tokenHint, true);
  assert.match(noTok.why, /no GitHub token is saved in this browser/);

  // 2. Classic token saved, /user rejects with 401
  const expired = await makeExplain('ghp_' + 'a'.repeat(32) + 'Gc56', {
    status: 401, ok: false, headers: { get: () => null },
  })(res404);
  assert.equal(expired.tokenHint, true);
  assert.match(expired.why, /saved token …Gc56 was rejected by GitHub/);

  // 3. Classic token saved, /user accepts (200) with empty x-oauth-scopes
  const noScope = await makeExplain('ghp_' + 'a'.repeat(32) + '1ysY', {
    status: 200, ok: true, headers: { get: (h) => (h === 'x-oauth-scopes' ? '' : null) },
  })(res404);
  assert.equal(noScope.tokenHint, true);
  assert.match(noScope.why, /saved token …1ysY has no repo scope/);

  // 4. Classic token saved, /user accepts (200) with repo scope -> real 404, no token prompt
  const real404 = await makeExplain('ghp_' + 'a'.repeat(32) + 'XV4W', {
    status: 200, ok: true, headers: { get: (h) => (h === 'x-oauth-scopes' ? 'repo, read:org' : null) },
  })(res404);
  assert.equal(real404.tokenHint, false);
  assert.match(real404.why, /saved token …XV4W has repo access; check the repository, ref, or path/);

  // 5. GitHub asks for a pause, or fails itself: the token is not the matter
  const pause = { status: 403, headers: { get: () => '4321' }, json: async () => ({ message: 'You have exceeded a secondary rate limit' }) };
  for (const res of [pause, { status: 429, headers: { get: () => '4321' } }, { status: 503, headers: { get: () => null } }]) {
    const said = await makeExplain('ghp_' + 'a'.repeat(32) + 'XV4W', null)(res);
    assert.equal(said.tokenHint, false, String(res.status));
    assert.match(said.why, res.status === 503 ? /fault of its own \(503\)/ : /too many requests at once/);
  }
  const used = await makeExplain('ghp_' + 'a'.repeat(32) + 'XV4W', null)({ status: 429, headers: { get: () => '0' } });
  assert.match(used.why, /hourly rate limit reached/);
});

test("a walkthrough's keys joined with & are the address's fragment, not its path", () => {
  assert.deepEqual(readFragment('#data=o/r@main:docs/a.md&look=261224-plefzc'), ['data', 'o/r@main:docs/a.md#look=261224-plefzc']);
  assert.deepEqual(readFragment('#gh=o/r:docs/a.md&steps=W3siYXQi&stop=2'), ['gh', 'o/r:docs/a.md#steps=W3siYXQi&stop=2']);
  assert.deepEqual(readFragment('#data=o/r:a.md&stop=2#look=261224-plefzc'), ['data', 'o/r:a.md#stop=2&look=261224-plefzc'], 'a stop written before the nested fragment joins it');
  assert.deepEqual(readFragment('#gh=o/r:a.md&show=x&say=a%20%26%20b'), ['gh', 'o/r:a.md#show=x&say=a%20%26%20b'], "a message's own & stays escaped");
  assert.deepEqual(readFragment('#gh=o/r:p.html?view=a&tab=b&look=261224-plefzc'), ['gh', 'o/r:p.html?view=a&tab=b#look=261224-plefzc']);
});

test("a page query's own keys stay in it, whatever they are called", () => {
  for (const a of ['o/r:p.html?q=1&show=all', 'o/r:p.html?look=back&steps=3', 'o/r:p.html?a=1&look=back'])
    assert.deepEqual(readFragment('#gh=' + a), ['gh', a]);
  const nested = 'o/r:p.html#src=o/r:x.json&look=261224-plefzc';
  assert.deepEqual(readFragment('#gh=' + nested), ['gh', nested], "a nested fragment's keys are already in place");
});
