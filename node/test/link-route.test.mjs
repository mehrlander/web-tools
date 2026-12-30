// lib/kits/link-route.js: the one rule list a dropped or pasted link is read
// by. One table of example links to the route each resolves to, run under both
// gestures unless a case names one, so drop and paste cannot drift apart again
// (inquiries/app-link-drop-jur75f.md in web-tools-private, question 7).
// The opening half (pushState, decks, the Stage) is the shell's, and
// shell-intake.test.mjs and paste-session-branch.test.mjs hold it.
//
// The last tests hold docs/routes-paste.csv to the kit's RULES: one row per
// rule, in order, with the rule's gesture.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadKit, repoRoot } from './bootstrap.mjs';

const w = {};
for (const kit of ['repo-address', 'assistant-mark', 'link-route', 'csv']) loadKit(kit, { window: w });
const { LinkRoute: LR, Csv } = w;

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
const map = (q) => app(APP + '?view=map&' + q);
// A document's entry: the Docs view's Documents tab since 2026-12-06.
const docs = (q) => app(APP + '?view=docs&' + q);
// The branch names the shell publishes from the activity cache.
const branches = { 'mehrlander/web-tools': ['main', 'docs/skills.naming', 'claude/x-1', 'feat'] };
const CASES = [
  // document: a link naming a hub document at main opens its Map entry
  [TOSS + '#data=mehrlander/web-tools:skills/showing/SKILL.md', { rule: 'document', ...map('tab=skills&skill=showing') }, {}, 'a toss #data= link to a skill'],
  [TOSS + '#gh=mehrlander/web-tools@main:docs/APP.md', { rule: 'document', ...docs('doc=docs/APP.md') }, {}, 'a #gh= toss naming a document, at main'],
  [TOSS + '#data=mehrlander/web-tools:skills/agents/closer.md', { rule: 'document', ...map('tab=agents&agent=closer') }],
  [ORIGIN + '/web-tools/pages/data-view.html#src=python/showing.py', { rule: 'document', ...map('tab=harness&tool=python/showing.py') }, {}, 'a bare src is the hub\'s'],
  [ORIGIN + APP + '?view=app&appRepo=mehrlander/web-tools&appPath=pages/data-view.html#src=mehrlander/web-tools:skills/README.md',
    { rule: 'document', ...map('tab=skills') }, {}, 'the app framing data-view'],
  [ORIGIN + APP + '?app=mehrlander/web-tools:pages/toss-render.html#data=mehrlander/web-tools:docs/loader.md', { rule: 'document', ...docs('doc=docs/loader.md') }],
  ['https://github.com/mehrlander/web-tools/blob/main/docs/registries.md', { rule: 'document', ...docs('doc=docs/registries.md') }, {}, 'a GitHub blob URL on main'],
  ['https://example.org/web-tools/pages/toss-render.html#data=mehrlander/web-tools:docs/APP.md', { rule: 'document', ...docs('doc=docs/APP.md') }, {}, 'another origin\'s toss'],
  // document: what the Map cannot show keeps the document page
  [ORIGIN + APP + '?view=app&appPath=pages/data-view.html#src=mehrlander/web-tools@docs/skills.naming@6571d1009:skills/naming/SKILL.md',
    { rule: 'app-address', ...app(APP + '?view=app&appPath=pages/data-view.html#src=mehrlander/web-tools@docs/skills.naming@6571d1009:skills/naming/SKILL.md') },
    {}, 'a link pinned to a commit keeps the framed page'],
  [TOSS + '#data=mehrlander/web-tools@feat:docs/APP.md', { rule: 'toss-link', ...app(hub('pages/toss-render.html', 'data=mehrlander/web-tools@feat:docs/APP.md')) }, {}, 'pinned to a branch'],
  [TOSS + '#data=mehrlander/web-tools:README.md', { rule: 'toss-link', ...app(hub('pages/toss-render.html', 'data=mehrlander/web-tools:README.md')) }, {}, 'a file no Map tab holds'],
  [TOSS + '#data=owner/repo:docs/a.md', { rule: 'toss-link', ...app(hub('pages/toss-render.html', 'data=owner/repo:docs/a.md')) }, {}, 'another repo\'s file'],
  ['https://github.com/mehrlander/web-tools/blob/feat/docs/APP.md',
    { rule: 'github', kind: 'address', addr: { repo: 'mehrlander/web-tools', ref: 'feat', path: 'docs/APP.md', query: '' } }, {}, 'a blob URL off main opens the file at its ref'],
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
  [ORIGIN + '/web-tools/pages/session.html#id=56f0064f&at=2026-12-02T17:55:01Z',
    { rule: 'repo-page', ...app(APP + '?view=sessions&item=56f0064f&itemtab=turns&at=2026-12-02T17:55:01Z') }, {}, 'a session page naming an instant opens the panel at that turn'],
  [ORIGIN + '/web-tools/pages/session.html?id=ab&use=feat',
    { rule: 'repo-page', ...app(hub('pages/session.html', 'id=ab', 'feat'), false) }, {}, 'the page query rides in the fragment; ?use= picks the build'],
  [ORIGIN + '/web-tools/pages/branch.html#gh=mehrlander/web-tools@claude/x&show=.pane&say=Here',
    { rule: 'repo-page', ...app(hub('pages/branch.html', 'gh=mehrlander/web-tools@claude/x&show=.pane&say=Here')) }, {}, 'a look fragment is kept whole'],
  [ORIGIN + '/web-tools/pages/session.html#id=56F0064F',
    { rule: 'repo-page', kind: 'session-short', id: '56f0064f', report: false, fallback: app(hub('pages/session.html', 'id=56F0064F')) },
    {}, 'a session page naming a record opens its deck, else frames'],
  [ORIGIN + '/web-tools/pages/session.html#id=56f0064f&user-call=x',
    { rule: 'repo-page', ...app(APP + '?view=props&item=56f0064f-x&session=56f0064f') }, {}, 'a user call opens where the page forwards it, Props'],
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
  // github: an estate repo's URL opens the view that shows it
  ['https://github.com/mehrlander/shortcut-tools', { rule: 'github', ...app(APP + '?repo=mehrlander/shortcut-tools') }, {}, 'a repo root opens its landing'],
  ['https://github.com/mehrlander/wa-bills/blob/main/projects/a/notes.md', { rule: 'github', kind: 'address', addr: { repo: 'mehrlander/wa-bills', ref: '', path: 'projects/a/notes.md', query: '' } }, {}, 'main is no pin'],
  ['https://github.com/mehrlander/web-tools/blob/claude/x-1/lib/kits/csv.js', { rule: 'github', kind: 'address', addr: { repo: 'mehrlander/web-tools', ref: 'claude/x-1', path: 'lib/kits/csv.js', query: '' } }, {}, 'an assistant ref takes two segments'],
  ['https://raw.githubusercontent.com/mehrlander/wa-bills/refs/heads/main/a/b.json', { rule: 'github', kind: 'address', addr: { repo: 'mehrlander/wa-bills', ref: '', path: 'a/b.json', query: '' } }],
  ['https://raw.githubusercontent.com/mehrlander/web-tools/main/skills/peeves/SKILL.md', { rule: 'document', ...map('tab=skills&skill=peeves') }, {}, 'a raw hub document is the document rule\'s'],
  ['https://github.com/mehrlander/web-tools/blob/docs/skills.naming/skills/naming/SKILL.md', { rule: 'github', kind: 'address', addr: { repo: 'mehrlander/web-tools', ref: 'docs/skills.naming', path: 'skills/naming/SKILL.md', query: '' } }, {}, 'a known three-segment ref'],
  ['https://github.com/mehrlander/web-tools/blob/feat/lib/kits/csv.js', { rule: 'github', kind: 'address', addr: { repo: 'mehrlander/web-tools', ref: 'feat', path: 'lib/kits/csv.js', query: '' } }, {}, 'a known one-segment ref'],
  ['https://github.com/mehrlander/web-tools/tree/docs/skills.naming/docs', { rule: 'github', ...app(APP + '?repo=mehrlander/web-tools&ref=docs/skills.naming&view=files&path=docs') }, {}, 'a folder on a known slashed branch'],
  ['https://github.com/mehrlander/web-tools/tree/docs/skills.naming', { rule: 'branch', kind: 'branch', repo: 'mehrlander/web-tools', name: 'docs/skills.naming' }, {}, 'the bare branch stays a deck'],
  ['https://github.com/mehrlander/wa-bills/tree/main/projects', { rule: 'github', ...app(APP + '?repo=mehrlander/wa-bills&view=files&path=projects') }, {}, 'a folder opens in Files'],
  ['https://github.com/mehrlander/wa-bills/tree/feat/projects/a', { rule: 'github', ...app(APP + '?repo=mehrlander/wa-bills&ref=feat&view=files&path=projects/a') }],
  ['https://github.com/mehrlander/web-tools/pull/1814', { rule: 'github', ...app(hub('pages/branch.html', 'gh=mehrlander/web-tools&pr=1814')) }],
  ['https://github.com/mehrlander/web-tools/pull/1814/files', { rule: 'github', ...app(hub('pages/branch.html', 'gh=mehrlander/web-tools&pr=1814&pane=files')) }],
  ['https://github.com/mehrlander/web-tools/compare/main...claude/doc-link-route', { rule: 'github', ...app(hub('pages/branch.html', 'gh=mehrlander/web-tools@claude/doc-link-route&base=main')) }],
  ['https://github.com/mehrlander/web-tools/commits/claude/doc-link-route', { rule: 'github', kind: 'branch', repo: 'mehrlander/web-tools', name: 'claude/doc-link-route' }],
  ['https://github.com/acme/tools', { rule: 'github', ...app(APP + '?repo=acme/tools') }, {}, 'a repo ctx.estate lists'],
  ['https://github.com/other/thing/blob/main/a.md', null, {}, 'outside the estate stages, as before'],
  ['https://github.com/mehrlander/web-tools/issues/12', null, {}, 'no view shows an issue'],
  ['https://github.com/mehrlander/web-tools/commit/9a038ac2765a', null, {}, 'no view shows one commit'],
  // an inquiry record on the registry's main opens in the Inquiries view, whichever extension the link names
  ...[`https://github.com/mehrlander/${'web-tools-private'}/blob/main/inquiries/tiles-ab12cd.md`, `https://github.com/mehrlander/${'web-tools-private'}/blob/main/inquiries/tiles-ab12cd.json`,
    'mehrlander/web-tools-private@main:inquiries/tiles-ab12cd.md', TOSS + '#data=mehrlander/web-tools-private@main:inquiries/tiles-ab12cd.md']
    .map((t) => [t, { rule: 'document', ...app(APP + '?view=inquiries&item=tiles-ab12cd') }]),
  [`https://github.com/mehrlander/${'web-tools-private'}/blob/claude/x-1/inquiries/tiles-ab12cd.md`, { rule: 'github', kind: 'address', addr: { repo: 'mehrlander/web-tools-private', ref: 'claude/x-1', path: 'inquiries/tiles-ab12cd.md', query: '' } }, {}, 'a branch copy opens as the file it is'],
  // session
  ['https://claude.ai/code/session_01Xqmvcv6DYk3xkw5zWHZqR7', { rule: 'session', kind: 'session', agent: 'session_01Xqmvcv6DYk3xkw5zWHZqR7' }],
  ['session_01Xqmvcv6DYk3xkw5zWHZqR7', { rule: 'session', kind: 'session', agent: 'session_01Xqmvcv6DYk3xkw5zWHZqR7' }],
  ['## 👉 Approve one rule for skill descriptions [8fbc1397]', { rule: 'session', kind: 'session-short', id: '8fbc1397', report: true }],
  ['## 👉 Approve one rule [8FBC1397]()', { rule: 'session', kind: 'session-short', id: '8fbc1397', report: true }],
  ['https://example.org/web-tools/pages/session.html#branch=x&id=56f0064f', { rule: 'session', kind: 'session-short', id: '56f0064f', report: true }, {}, 'another origin\'s session page'],
  // branch
  ['https://github.com/someone/else/tree/main/lib', null, {}, 'another repository stages, folder or branch'],
  ['https://github.com/acme/tools/tree/feat-x', { rule: 'branch', kind: 'branch', repo: 'acme/tools', name: 'feat-x' }, {}, 'one the estate lists opens'],
  ['https://github.com/mehrlander/web-tools/tree/claude/active-work', { rule: 'branch', kind: 'branch', repo: 'mehrlander/web-tools', name: 'claude/active-work' }],
  ['web-tools@claude/my-test-branch', { rule: 'branch', kind: 'branch', repo: 'web-tools', name: 'claude/my-test-branch' }, {}, 'the shell places a short repo'],
  ['claude/quick-patch-1234', { rule: 'branch', kind: 'branch', repo: '', name: 'claude/quick-patch-1234' }],
  // short-id
  // a page that forwards into the app (PAGE_FORWARDS) opens where it would send
  // the reader, so the app never frames a page that loads the app
  [ORIGIN + APP + '?view=app&appRepo=mehrlander/web-tools&appPath=pages/session.html&appLabel=session.html&appIcon=ph-app-window#id=99670af5&user-call=walkthrough',
    { rule: 'app-address', ...app(APP + '?view=props&item=99670af5-walkthrough&session=99670af5') }, {}, 'the app framing a session page that names a user call'],
  [ORIGIN + APP + '?app=mehrlander/web-tools:pages/session.html#id=99670AF5&call=99670af5-walkthrough',
    { rule: 'app-address', ...app(APP + '?view=props&item=99670af5-walkthrough&session=99670af5') }, {}, 'the ?app= spelling, a prefixed call'],
  [ORIGIN + '/web-tools/pages/session.html#id=99670af5&user-call=walkthrough',
    { rule: 'repo-page', ...app(APP + '?view=props&item=99670af5-walkthrough&session=99670af5') }, {}, 'the session page itself'],
  [ORIGIN + APP + '?view=app&appRepo=acme/tools&appPath=pages/session.html#id=99670af5&user-call=walkthrough',
    { rule: 'app-address', ...app(APP + '?view=app&appRepo=acme/tools&appPath=pages/session.html#id=99670af5&user-call=walkthrough') }, {}, 'another repo\'s page is framed'],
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
      const got = LR.resolve(text, { loc, hub: 'mehrlander/web-tools', appViews, estate: ['acme/tools'], branches, gesture });
      assert.deepEqual(got && plain(got), want, `${gesture} ${JSON.stringify(text)}${note ? ' (' + note + ')' : ''}`);
    }
  }
});

test('a document link carries the app\'s build to the Docs view', () => {
  const pinned = { ...loc, href: ORIGIN + APP + '?view=map&use=feat', search: '?view=map&use=feat' };
  assert.deepEqual(plain(LR.resolve(TOSS + '#data=mehrlander/web-tools:docs/APP.md', { loc: pinned, gesture: 'drop' })),
    { rule: 'document', ...docs('doc=docs/APP.md&use=feat') });
});

// ── the placement rule against the registries it reads the Map through ─────
const csvRows = (p) => Csv.rows(readFileSync(path.join(repoRoot, p), 'utf8'));

test('place() puts each registry\'s files on the Map tab that lists them', () => {
  for (const r of csvRows('docs/docs.csv')) assert.equal(LR.place(r.path)?.tab, 'docs', r.path);
  for (const r of csvRows('docs/agents.csv').filter(r => r.kind === 'definition'))
    assert.deepEqual([LR.place(r.path)?.tab, LR.place(r.path)?.value], ['agents', r.id.split(':').pop()], r.path);
  for (const r of csvRows('docs/harness.csv'))
    assert.equal(LR.place(r.path)?.tab, r.path.startsWith('skills/') ? 'skills' : 'harness', r.path);
});

test('place() keeps the Set\'s cross-reference: kind first, then the skill a script ships in', () => {
  for (const r of csvRows('docs/portable.csv')) {
    const want = r.kind === 'agent' ? 'agents' : r.kind === 'skill' || r.path === 'skills' || r.path.startsWith('skills/') ? 'skills'
      : r.kind === 'script' ? 'harness' : 'docs';
    assert.equal(LR.place(r.path)?.tab, want, r.kind + ' ' + r.path);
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
    assert.equal(row.gesture, 'both', r.id);
    assert.equal(row.gate, 'node/test/link-route.test.mjs', r.id);
  }
});

test('every row of docs/routes-paste.csv names its gesture', () => {
  for (const r of rows) assert.match(r.gesture || '', /^(paste|drop|both)$/, r.surface);
});

// describe: what the reception card shows for a dropped link (the FAB's disc,
// inquiries/drop-reception-ty6mwn.md, question 2 (A)). It reads the
// route resolve() gave, so the card says where Open here goes, and fetches
// nothing.
test('describe reads a link\'s kind, repository, ref and path from the address alone', () => {
  const ctx = { loc, appViews, branches, gesture: 'drop' };
  const d = (text) => { const r = LR.describe(text, LR.resolve(text, ctx), ctx); return JSON.parse(JSON.stringify(r)); };
  const D = (kind, o = {}) => ({ kind, repo: '', ref: '', path: '', pr: '', opens: 'the Stage', where: '', view: '', ...o });
  assert.deepEqual(d('https://github.com/mehrlander/web-tools/pull/12'),
    D('pull request', { repo: 'mehrlander/web-tools', pr: '12', opens: hub('pages/branch.html', 'gh=mehrlander/web-tools&pr=12'),
      where: 'Branch page, mehrlander/web-tools pull request #12', view: 'Branch page' }));
  assert.deepEqual(d('https://github.com/someone/else/pull/3'), D('pull request', { repo: 'someone/else', pr: '3' }), 'outside the estate: read, and staged');
  assert.deepEqual(d('https://github.com/mehrlander/web-tools/blob/feat/docs/APP.md'),
    D('repository file', { repo: 'mehrlander/web-tools', ref: 'feat', path: 'docs/APP.md', opens: 'mehrlander/web-tools@feat:docs/APP.md in Repos, or its app view',
      where: 'Repos, mehrlander/web-tools@feat:docs/APP.md', view: 'Repos' }));
  assert.deepEqual(d('https://github.com/mehrlander/web-tools/blob/main/docs/registries.md'),
    D('repository file', { repo: 'mehrlander/web-tools', path: 'docs/registries.md', opens: APP + '?view=docs&doc=docs/registries.md',
      where: 'Context view, docs/registries.md', view: 'Context' }));
  assert.deepEqual(d('https://github.com/mehrlander/web-tools/tree/main/lib'),
    D('repository', { repo: 'mehrlander/web-tools', path: 'lib', opens: APP + '?repo=mehrlander/web-tools&view=files&path=lib',
      where: 'Files view, mehrlander/web-tools:lib', view: 'Files' }));
  assert.deepEqual(d(ORIGIN + '/web-tools/pages/look.html?x=1'),
    D('page', { repo: 'mehrlander/web-tools', path: 'pages/look.html', opens: hub('pages/look.html', 'x=1'), where: 'Look page', view: 'Look page' }));
  assert.deepEqual(d(ORIGIN + APP + '?view=sessions'), D('app address', { opens: APP + '?view=sessions', where: 'Sessions view', view: 'Sessions' }));
  assert.deepEqual(d(ORIGIN + APP + '?view=program&program=content'),
    D('app address', { opens: APP + '?view=program&program=content', where: 'Program view, Content', view: 'Program' }), 'the destination in words: the view and its subject');
  assert.deepEqual(d('https://github.com/mehrlander/web-tools/blob/main/skills/naming/SKILL.md'),
    D('repository file', { repo: 'mehrlander/web-tools', path: 'skills/naming/SKILL.md', opens: APP + '?view=map&tab=skills&skill=naming', where: 'Map view, Skills: naming', view: 'Map' }));
  assert.deepEqual(d('https://claude.ai/code/session_01ABCdef'), D('session', { opens: 'its deck in Sessions (session_01ABCdef)', where: 'Sessions view, session_01ABCdef', view: 'Sessions' }));
  assert.deepEqual(d('mehrlander/web-tools@claude/x-1'),
    D('branch', { repo: 'mehrlander/web-tools', ref: 'claude/x-1', opens: 'the branch deck (mehrlander/web-tools@claude/x-1)',
      where: 'Branches view, mehrlander/web-tools@claude/x-1', view: 'Branches' }));
  assert.deepEqual(d('https://example.com/a'), D('other'));
  assert.deepEqual(d(''), D('other'));
});

test('a view is named by its label in docs/app-routes.csv, under an old key too', () => {
  const name = (key) => { const text = ORIGIN + APP + '?view=' + key, ctx = { loc }; return LR.describe(text, LR.resolve(text, ctx), ctx).view; };
  for (const { key, label } of Csv.rows(readFileSync(path.join(repoRoot, 'docs/app-routes.csv'), 'utf8'))) {
    if (!['landing', 'app'].includes(key)) assert.equal(name(key), label.replace(/ view$/, ''), key);
  }
  assert.deepEqual(['usage', 'waiting', 'looks', 'content', 'context'].map(name), ['Token usage', 'Calls', 'Rendered', 'Content', 'Context']);
});
