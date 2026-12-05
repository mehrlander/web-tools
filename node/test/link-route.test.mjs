// lib/kits/link-route.js: the one rule list a dropped or pasted link is read
// by. One table of example links to the route each resolves to, run under both
// gestures unless a case names one, so drop and paste cannot drift apart again
// (tracker/inquiries/app-link-drop-jur75f.md in web-tools-private, question 7).
// The opening half (pushState, decks, the Stage) is the shell's, and
// shell-intake.test.mjs and paste-session-branch.test.mjs hold it.
//
// The last tests hold docs/routes-paste.csv to the kit's RULES: one row per
// rule, in order, with the rule's gesture.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const w = {};
for (const kit of ['repo-address', 'assistant-mark', 'link-route'])
  new Function('window', readFileSync(path.join(repoRoot, 'lib/kits', kit + '.js'), 'utf8'))(w);
const LR = w.LinkRoute;
const Csv = (() => { const x = {}; new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/csv.js'), 'utf8'))(x); return x.Csv; })();

const ORIGIN = 'https://mehrlander.github.io';
const APP = '/web-tools/app/';
const TOSS = ORIGIN + '/web-tools/pages/toss-render.html';
const loc = { href: ORIGIN + APP + '?view=map', pathname: APP, search: '?view=map' };
const appViews = [
  { repo: 'mehrlander/budget-drs', ref: '', path: 'app/view/app.html', slug: 'budget-drs', query: '' },
  { repo: 'mehrlander/web-tools', ref: '', path: 'pages/doc-growth.html', slug: 'growth', query: 'data=x' },
];
const app = (href, here = true) => ({ kind: 'app', href, here });
const hub = (page, frag = '', use = '') =>
  APP + '?app=mehrlander/web-tools:' + page + (use ? '&use=' + use : '') + (frag ? '#' + frag : '');

// [text, expected route (rule included) or null, { gesture } when only one applies, note]
const CASES = [
  // app-address
  [ORIGIN + APP + '?view=sessions#x=1', { rule: 'app-address', ...app(APP + '?view=sessions#x=1') }],
  [ORIGIN + APP + 'index.html?view=branches', { rule: 'app-address', ...app(APP + 'index.html?view=branches') }],
  [ORIGIN + APP + '?view=map&use=feat', { rule: 'app-address', ...app(APP + '?view=map&use=feat', false) }, {}, 'another build cannot route in place'],
  [ORIGIN + APP + '#stage=owner/repo:a.md', null, { gesture: 'drop' }, 'a dropped stage link stages'],
  [ORIGIN + APP + '#stage=owner/repo:a.md', { rule: 'app-address', ...app(APP + '#stage=owner/repo:a.md') }, { gesture: 'paste' }, 'a pasted one replays as the address'],
  // repo-page
  [ORIGIN + '/web-tools/pages/turn.html#id=01AB23CD&at=2026-12-02T17:55:01.118Z',
    { rule: 'repo-page', ...app(APP + '?view=sessions&item=01ab23cd&itemtab=turns&at=2026-12-02T17:55:01.118Z') },
    {}, 'a turn named by its instant opens the Sessions view at that turn'],
  [ORIGIN + '/web-tools/pages/turn.html#id=01ab23cd&turn=3',
    { rule: 'repo-page', ...app(hub('pages/turn.html', 'id=01ab23cd&turn=3')) }, {}, 'a turn named by number frames the page'],
  [ORIGIN + '/web-tools/pages/session.html#id=56f0064f&pane=turns',
    { rule: 'repo-page', ...app(APP + '?view=sessions&item=56f0064f&itemtab=turns') }, {}, 'a session page naming a tab opens the panel on it'],
  [ORIGIN + '/web-tools/pages/session.html?id=ab&use=feat',
    { rule: 'repo-page', ...app(hub('pages/session.html', 'id=ab', 'feat'), false) }, {}, 'the page query rides in the fragment; ?use= picks the build'],
  [ORIGIN + '/web-tools/pages/branch.html#gh=mehrlander/web-tools@claude/x&show=.pane&say=Here',
    { rule: 'repo-page', ...app(hub('pages/branch.html', 'gh=mehrlander/web-tools@claude/x&show=.pane&say=Here')) }, {}, 'a look fragment is kept whole'],
  [ORIGIN + '/web-tools/pages/session.html#id=56F0064F',
    { rule: 'repo-page', kind: 'session-short', id: '56f0064f', report: false, fallback: app(hub('pages/session.html', 'id=56F0064F')) },
    {}, 'a session page naming a record opens its deck, else frames'],
  [ORIGIN + '/web-tools/pages/session.html#id=56f0064f&user-call=x',
    { rule: 'repo-page', ...app(hub('pages/session.html', 'id=56f0064f&user-call=x')) }, {}, 'more than a record frames the page'],
  // toss-link
  [TOSS + '#gh=mehrlander/budget-drs@claude/sharp-faraday-vldker@6167b67b:app/view/app.html?view=revenue&tab=fund-882',
    { rule: 'toss-link', ...app(APP + '?app=mehrlander/budget-drs@claude/sharp-faraday-vldker@6167b67b:app/view/app.html#view=revenue&tab=fund-882') }],
  [TOSS + '#gh=mehrlander/budget-drs:app/view/app.html?view=revenue', { rule: 'toss-link', ...app(APP + '?app=budget-drs#view=revenue') }, {}, 'a declared view opens by its slug'],
  [TOSS + '#gh=mehrlander/budget-drs@feat:app/view/app.html', { rule: 'toss-link', ...app(APP + '?app=mehrlander/budget-drs@feat:app/view/app.html') }, {}, 'a slug cannot carry a ref'],
  [TOSS + '#gh=mehrlander/web-tools:pages/doc-growth.html', { rule: 'toss-link', ...app(APP + '?app=mehrlander/web-tools:pages/doc-growth.html') }, {}, 'a view with a manifest query would ignore the link\'s'],
  [TOSS + '?lib=feat#gh=owner/repo:a.html', { rule: 'toss-link', ...app(APP + '?app=owner/repo:a.html&use=feat', false) }],
  [TOSS + '?w=390#gh=owner/repo:a.html', { rule: 'toss-link', ...app(hub('pages/toss-render.html', 'w=390&gh=owner/repo:a.html')) }, {}, 'a width frames the renderer'],
  [TOSS + '#gz=H4sI', { rule: 'toss-link', ...app(hub('pages/toss-render.html', 'gz=H4sI')) }],
  [TOSS + '#audit=owner/repo:a.md', { rule: 'toss-link', ...app(hub('pages/toss-render.html', 'audit=owner/repo:a.md')) }, {}, 'a typed route keeps its renderer'],
  ['https://example.org/web-tools/pages/toss-render.html#gh=me/proj@feat:a/b.md?x=1',
    { rule: 'toss-link', kind: 'address', addr: { repo: 'me/proj', ref: 'feat', path: 'a/b.md', query: 'x=1' } }, {}, 'another origin opens the named file'],
  // repo-address
  ['mehrlander/home:projects/app/view/app.html?data=sub_packages',
    { rule: 'repo-address', kind: 'address', addr: { repo: 'mehrlander/home', ref: '', path: 'projects/app/view/app.html', query: 'data=sub_packages' } }],
  // session
  ['https://claude.ai/code/session_01Xqmvcv6DYk3xkw5zWHZqR7', { rule: 'session', kind: 'session', agent: 'session_01Xqmvcv6DYk3xkw5zWHZqR7' }],
  ['session_01Xqmvcv6DYk3xkw5zWHZqR7', { rule: 'session', kind: 'session', agent: 'session_01Xqmvcv6DYk3xkw5zWHZqR7' }],
  ['## 👉 Approve one rule for skill descriptions [8fbc1397]', { rule: 'session', kind: 'session-short', id: '8fbc1397', report: true }],
  ['## 👉 Approve one rule [8FBC1397]()', { rule: 'session', kind: 'session-short', id: '8fbc1397', report: true }],
  ['https://example.org/web-tools/pages/session.html#branch=x&id=56f0064f', { rule: 'session', kind: 'session-short', id: '56f0064f', report: true }, {}, 'another origin\'s session page'],
  // branch
  ['https://github.com/mehrlander/web-tools/tree/claude/active-work', { rule: 'branch', kind: 'branch', repo: 'mehrlander/web-tools', name: 'claude/active-work' }],
  ['web-tools@claude/my-test-branch', { rule: 'branch', kind: 'branch', repo: 'web-tools', name: 'claude/my-test-branch' }, {}, 'the shell places a short repo'],
  ['claude/quick-patch-1234', { rule: 'branch', kind: 'branch', repo: '', name: 'claude/quick-patch-1234' }],
  // short-id
  ['9F4D4F00', { rule: 'short-id', kind: 'session-short', id: '9f4d4f00', report: false }],
  // null: stage it
  ['', null], ['just some text', null], ['claude/branch\nother/line', null],
  ['a note that ends [draft]', null], ['[8fbc139]', null], ['[8fbc1397] then more text', null],
  ['https://example.com/a.md', null], [ORIGIN + '/other/thing.html', null], [ORIGIN + '/web-tools/lib/kits/csv.js', null],
];

const plain = (x) => JSON.parse(JSON.stringify(x));

test('every example link resolves to its route, under each gesture it names', () => {
  for (const [text, want, only = {}, note = ''] of CASES) {
    for (const gesture of only.gesture ? [only.gesture] : ['drop', 'paste']) {
      const got = LR.resolve(text, { loc, hub: 'mehrlander/web-tools', appViews, gesture });
      assert.deepEqual(got && plain(got), want, `${gesture} ${JSON.stringify(text)}${note ? ' (' + note + ')' : ''}`);
    }
  }
});

test('the table reaches every rule', () => {
  const hit = new Set(CASES.map(c => c[1]?.rule).filter(Boolean));
  for (const r of LR.RULES) assert.ok(hit.has(r.id), 'no example resolves by ' + r.id);
});

test('a uri-list yields its first link, past comments and blank lines', () => {
  assert.equal(LR.firstUri('# a comment\r\n\r\n https://a.example/x \nhttps://b.example/'), 'https://a.example/x');
  assert.equal(LR.firstUri(''), '');
});

test('away from an app/ directory, only the app\'s own address is a place', () => {
  const flat = { href: ORIGIN + '/tools/index.html', pathname: '/tools/index.html', search: '' };
  assert.equal(LR.resolve(ORIGIN + '/tools/pages/turn.html', { loc: flat, gesture: 'drop' }), null);
  assert.deepEqual(plain(LR.resolve(ORIGIN + '/tools/?view=x', { loc: flat, gesture: 'drop' })),
    { rule: 'app-address', ...app('/tools/?view=x') });
});

// ── the record ─────────────────────────────────────────────────────────────
const rows = Csv.rows(readFileSync(path.join(repoRoot, 'docs/routes-paste.csv'), 'utf8'));

test('docs/routes-paste.csv has one row per rule, in the kit\'s order, with its gesture', () => {
  const mine = rows.filter(r => r.path === 'lib/kits/link-route.js');
  assert.deepEqual(mine.map(r => r.surface), LR.RULES.map(r => r.label));
  for (const r of LR.RULES) {
    const row = mine.find(x => x.surface === r.label);
    assert.equal(row.gesture, r.gesture, r.id);
    assert.equal(row.gate, 'node/test/link-route.test.mjs', r.id);
  }
});

test('every row of docs/routes-paste.csv names its gesture', () => {
  for (const r of rows) assert.match(r.gesture || '', /^(paste|drop|both)$/, r.surface);
});
