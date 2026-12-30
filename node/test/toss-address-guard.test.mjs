// toss-address-guard.test.mjs — repoContentsUrl and showAddress's path guard in
// pages/toss-render.html.
//
// Address mode renders same-origin (with token access) because it checks that
// the addressed owner is in OWNERS. Before repoContentsUrl, the API URL was
// assembled by string concatenation (`apiBase + '/contents/' + path`), so dot
// segments (`..`, `%2e%2e`), backslashes, or traversal in `name` or `path`
// were normalized by fetch()'s URL parser and climbed out of
// `/repos/<owner>/<name>/contents/` into another repository on api.github.com.
//
// The page's own functions are run, lifted out of it by lift.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lift } from './lift.mjs';

const SRC = fs.readFileSync(new URL('../../pages/toss-render.html', import.meta.url), 'utf8');

// The address grammar node/build/toss-inline.mjs writes into the page.
const ADDRESS = (SRC.match(/\/\/ <toss-inline:address from [^>]+>\n([\s\S]*?)\n {2}\/\/ <\/toss-inline:address>/) || [])[1];
assert.ok(ADDRESS, 'the address region not found in toss-render.html');

const repoContentsUrl = new Function(`${lift(SRC, 'repoContentsUrl')}; return repoContentsUrl;`)();

test('ordinary repository paths resolve under the repository contents endpoint', () => {
  assert.equal(
    repoContentsUrl('mehrlander', 'web-tools', 'pages/index.html', 'main'),
    'https://api.github.com/repos/mehrlander/web-tools/contents/pages/index.html?ref=main'
  );
  assert.equal(
    repoContentsUrl('mehrlander', 'web-tools', 'pages/drop/json-viewers.html', 'claude/branch-name'),
    'https://api.github.com/repos/mehrlander/web-tools/contents/pages/drop/json-viewers.html?ref=claude%2Fbranch-name'
  );
});

test('dot segments, encoded traversal, backslashes, and empty segments are refused', () => {
  const hostile = [
    ['mehrlander', 'web-tools', '../../../stranger/repo/contents/page.html'],
    ['mehrlander', 'web-tools', 'pages/../../../../stranger/repo/contents/page.html'],
    ['mehrlander', 'web-tools', '%2e%2e/%2e%2e/%2e%2e/stranger/repo/contents/page.html'],
    ['mehrlander', 'web-tools', '..\\..\\..\\stranger\\repo\\contents\\page.html'],
    ['mehrlander', 'web-tools', './pages/index.html'],
    ['mehrlander', 'web-tools', '/pages/index.html'],
    ['mehrlander', 'web-tools', 'pages//index.html'],
    ['mehrlander', '..', 'pages/index.html'],
    ['mehrlander', 'web-tools%2f..%2fstranger', 'pages/index.html'],
    ['mehrlander', '', 'pages/index.html'],
    ['mehrlander', 'web-tools', ''],
  ];
  for (const [owner, name, p] of hostile) {
    assert.equal(repoContentsUrl(owner, name, p, 'main'), null,
      `expected null for ${owner}/${name}:${p}`);
  }
});

test('showAddress refuses a traversal path before calling fetch', async () => {
  const fetched = [];
  const empties = [];
  const scope = `
    const OWNERS = ['mehrlander'];
    const SELECTED = {};
    const RAW_MEDIA = 'application/vnd.github.raw+json';
    const TOP = false;
    function ghHeaders() { return {}; }
    function showEmpty(msg) { empties.push(msg); }
    function say() {} function note() {}
    ${/let turns = 0;\n.*\n/.exec(SRC)[0]}
    ${lift(SRC, 'read')}
    ${lift(SRC, 'refForIn')}
    ${ADDRESS}
    ${lift(SRC, 'repoContentsUrl')}
    ${lift(SRC, 'showAddress')}
    return showAddress;
  `;
  const showAddress = new Function('fetch', 'empties', scope)(
    async (u) => { fetched.push(u); throw new Error('unexpected fetch: ' + u); },
    empties
  );

  await showAddress('mehrlander/web-tools:../../../stranger/repo/contents/page.html');
  await showAddress('mehrlander/web-tools:%2e%2e/%2e%2e/%2e%2e/stranger/repo/contents/page.html');

  assert.deepEqual(fetched, [], 'fetch is never called for a traversal address');
  assert.equal(empties.length, 2, 'each refused address surfaces through showEmpty');
  assert.match(empties[0], /Invalid repository or file path/);
});
