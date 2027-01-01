// alpineComponents/docs-held.js — the Calls view's Docs list: grouped by
// matter by default (kits/matters.js), and by repo then folder on request, the head speaking for the folder's staging branch, and
// a call held anywhere else not flagged on its row (user-call.py refuses it at
// filing). The grouping is drawn through kits/list-facets.js: folder a
// removable label, up to two facets, flat as none, all in the address.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until, STATE_FILES } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const call = (id, file, extra = {}) => ({ id, kind: 'documentation', open: true, file, base: 'main',
  question: 'Apply edits to ' + file + '?', created: '2026-11-30T09:00:00Z', edits: [{ from: 'a b', to: 'a b c' }], ...extra });
const CALLS = [
  call('c1', 'mehrlander/web-tools@docs/docs.forms:docs/forms/README.md'),
  call('c2', 'mehrlander/web-tools@claude/docs-old-topic:docs/forms/kinds.md'),
  call('c3', 'mehrlander/web-tools@docs/root:CLAUDE.md'),
  call('c4', 'mehrlander/web-tools@claude/some-feature:skills/x/SKILL.md'),
  call('c5', 'acme/other@claude/whatever:README.md'),
];
const ACTIVITY = { 'mehrlander/web-tools': {
  openPRs: [{ head: 'docs/docs.forms', number: 12, draft: true, title: 'Docs held: docs/forms', aheadBy: 2, behindBy: 5, firstDate: '2026-11-30T08:00:00Z' },
            { head: 'claude/some-feature', number: 30, draft: false, title: 'A feature' }],
  branchPRs: [] } };

const { window } = makeWindow({ html: `<!doctype html><html><body><div id="d" x-data="docsHeld(window.cfg)"></div></body></html>` });
window.TOKEN = 'tkn';
window.cfg = { registry: () => 'me/store', select: () => {}, onAnswer: (id) => window.cfgAnswer(id) };
window.UserCalls = { list: async () => CALLS, href: (c) => 'page#' + c.id };
// The Docs view's held items are doc-release records (kits/doc-releases.js).
window.DocReleases = { list: async () => CALLS, href: (c) => 'page#' + c.id };
const released = [], answered = [];
window.cfgAnswer = (id) => answered.push(id);
const gh = fakeGH({ files: { 'me/store:.web-tools.json': {}, 'me/store:state/activity.json': { repos: ACTIVITY } }, answers: { 'compare/**': 404 } });
window.GH = gh.GH;
window.RepoAddress = { github: { pull: (r, n) => 'https://github.com/' + r + '/pull/' + n } };
// Two matters: one covers c1 whole and c2's one edit, the other c4; the
// rest name none.
const MATTERS = [
  { schema: 'matter/1', id: 'forms-wording-aaaaaa', title: 'Forms wording', why: 'The forms README and kinds page say the same thing two ways.',
    status: 'open', created: '2026-12-15T00:00:00Z', updated: '2026-12-15T00:00:00Z', drafted: true,
    releases: [{ id: 'c1', edits: [1] }, { id: 'c2', edits: [1] }], sessions: ['abcd1234'] },
  { schema: 'matter/1', id: 'skill-x-bbbbbb', title: 'Skill x', why: 'Skill x gained a step its page does not name.',
    status: 'open', created: '2026-12-15T00:00:00Z', updated: '2026-12-15T00:00:00Z',
    releases: [{ id: 'c4' }], sessions: ['abcd1234'] },
];
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', ...STATE_FILES, 'lib/alpine-bundle.js', 'lib/kits/list-facets.js', 'lib/kits/pill-drag.js', 'lib/kits/matters.js', 'lib/kits/call-answer.js', 'lib/alpineComponents/docs-held.js']);
window.CallAnswer.releaseCall = async (c) => {
  released.push(c.id);
  if (c.id === 'c7') throw new Error('the file moved');
  return { answer: '1 confirmed' };
};
window.Matters.list = async () => MATTERS;
const el = window.document.getElementById('d');
const data = Alpine.$data(el);
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 50 && (data.loading || !el.querySelector('[data-docs-row]')); i++) await tick();

test('a folder maps to its staging branch as doc-route.py names it', () => {
  const D = window.DocsHeld;
  assert.equal(D.folderBranch('docs/forms'), 'docs/docs.forms');
  assert.equal(D.folderBranch(''), 'docs/root', 'the repo root');
  assert.equal(D.kindOf('docs/docs.forms'), 'folder');
  assert.equal(D.kindOf('claude/docs/docs.forms'), 'other', 'the retired prefix is not a folder branch');
  assert.equal(D.kindOf('claude/docs-old-topic'), 'held');
});

test('the list opens grouped by matter: the title heads each group, its documents under it with their covered edits behind a flair, no matter last', async () => {
  await data.readMatters();
  await tick();
  assert.equal(data.group, 'matter');
  assert.deepEqual(Array.from(data.groups, (g) => g.label),
    ['Forms wording', 'Skill x', 'No proposition']);
  const forms = data.groups[0];
  assert.deepEqual(Array.from(forms.rows, (r) => r.id).sort(), ['c1', 'c2']);
  assert.equal(forms.why, 'The forms README and kinds page say the same thing two ways.');
  assert.equal(forms.drafted, true);
  await tick();
  const head = el.querySelector('[data-docs-matter="forms-wording-aaaaaa"]');
  assert.ok(head.querySelector('[data-docs-matter-drafted]'), 'a drafted matter is marked');
  assert.equal(data.matterEdits('forms-wording-aaaaaa', data.rows.find((r) => r.id === 'c1')).head, '', 'no head when the matter takes every edit: the numbered lines say so');
  assert.equal(data.matterEdits('skill-x-bbbbbb', data.rows.find((r) => r.id === 'c4')).head, '', 'nor over the whole release');
  assert.equal(el.querySelector('[data-docs-row="c1"] [data-docs-matter-edits]'), null, 'the row is one line until its flair is tapped');
  assert.equal(head.querySelector('[data-docs-matter-peek]').dataset.titleTip, forms.why, 'the why is the title\'s tip');
  assert.equal(head.querySelector('[data-docs-matter-peek] .ph-caret-down'), null, 'no expander caret on the title');
  head.querySelector('[data-docs-matter-peek]').click();
  await tick();
  const peek = window.document.querySelector('[data-matter-peek-panel]');
  assert.ok(peek && !peek.hidden, 'tapping the title opens the in-place peek panel');
  assert.match(peek.textContent, /Forms wording/);
  assert.match(peek.textContent, /The forms README and kinds page say the same thing two ways\./);
  assert.ok(peek.querySelector('[data-matter-peek-open]'), 'peek panel offers Go to proposition');
  assert.ok(peek.querySelector('[data-matter-peek-tab]'), 'peek panel offers New tab');
  head.querySelector('[data-docs-matter-peek]').click();
  await tick();
  assert.ok(peek.hidden, 'tapping the title again closes the peek panel');
  el.querySelector('[data-docs-row="c1"] [data-docs-matter-flair]').click();
  await tick();
  assert.ok(el.querySelector('[data-docs-row="c1"] [data-docs-matter-edits]'), 'the flair opens the edits its matter covers');
  data.editsOpen = '';
  assert.deepEqual(Array.from(data.groups[2].rows, (r) => r.id).sort(), ['c3', 'c5']);
});

test('a proposition uses its animal as the sole leading mark without n. prefix, shows summary and animal_name in peek, and keeps view=props in matterLink', async () => {
  const prevList = window.Matters.list;
  const prevApp = window.__app;
  const prevHref = window.location.href;
  const routed = [];
  window.__app = {
    linkRoute: (href) => ({ kind: 'app', here: true, href }),
    openLinkRoute: (r) => routed.push(r.href),
  };
  window.history.replaceState(null, '', '/app/?view=props&use=gemini/props-peek-panel');
  window.Matters.list = async () => [
    {
      schema: 'matter/1', id: '129', title: 'Peeves cleanup',
      summary: 'Consolidate peeves into 28 single-word p: slugs across 4 areas.',
      why: 'Replaces P## IDs, 22 merged_into rows and 7 guidance rows.',
      status: 'open', created: '2026-12-30T00:00:00Z', updated: '2026-12-30T00:00:00Z',
      releases: [{ id: 'c1', edits: [1] }], sessions: ['f4a498f9'],
      proposition: { n: 129, animal: '🐆', animal_name: 'leopard' },
    },
  ];
  try {
    await data.readMatters(); await tick();
    const g = data.groups.find((x) => x.matter === '129');
    assert.equal(g.label, 'Peeves cleanup', 'label omits both animal emoji and n. prefix');
    assert.match(g.mark, /🐆/, 'animal sits in mark slot');
    const head = el.querySelector('[data-docs-matter="129"]');
    assert.ok(head.querySelector('.ph-target') === null || getComputedStyle(head.querySelector('.ph-target')).display === 'none', 'target icon is hidden when animal mark renders');
    const fallbackHead = data.groups.find((x) => !x.matter);
    assert.equal(fallbackHead.mark || '', '', 'No proposition keeps empty mark so ph-target shows');
    head.querySelector('[data-docs-matter-peek]').click();
    await tick();
    const peek = window.document.querySelector('[data-matter-peek-panel]');
    assert.match(peek.textContent, /leopard/, 'peek panel shows animal_name');
    assert.match(peek.textContent, /Consolidate peeves into 28 single-word p: slugs/, 'peek panel shows summary');
    head.querySelector('[data-docs-matter-peek]').click();
    await tick();
    const ev = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, prevented: false, preventDefault() { this.prevented = true; } };
    data.matterLink(ev, '129');
    assert.equal(ev.prevented, true);
    assert.match(routed[0], /view=props/);
    assert.doesNotMatch(routed[0], /view=inquiries/);
    assert.match(routed[0], /floor=matters/);
    assert.match(routed[0], /floor\.matter=129/);
  } finally {
    window.Matters.list = prevList;
    window.__app = prevApp;
    window.history.replaceState(null, '', prevHref);
    await data.readMatters(); await tick();
  }
});

// A matter head's copy button: a plain-text reference to the matter's held
// edits, to paste where they are discussed (owner, 2026-12-22).
test('a matter\'s copy button copies its title, page and each held document, a new one marked, and stays on the line', async () => {
  const c2 = CALLS.find((c) => c.id === 'c2');
  c2.new = true;
  const copied = [];
  let allowed = false;
  window.copy.text = async (t) => allowed && !!copied.push(t);
  try {
    await data.readMatters(); await tick();
    const forms = data.groups.find((g) => g.matter === 'forms-wording-aaaaaa');
    const text = data.matterReference(forms).split('\n');
    assert.equal(text[0], 'Forms wording');
    assert.equal(text[1], 'https://mehrlander.github.io/web-tools/app/?view=inquiries&floor=matters&floor.matter=forms-wording-aaaaaa');
    assert.deepEqual(text.slice(2).sort(), [
      '- mehrlander/web-tools:docs/forms/README.md · c1 · page#c1',
      '- mehrlander/web-tools:docs/forms/kinds.md (new document) · c2 · page#c2',
    ]);
    const head = el.querySelector('[data-docs-matter="forms-wording-aaaaaa"]');
    const peekBtn = head.querySelector('[data-docs-matter-peek]');
    const link = head.querySelector('[data-docs-matter-page]');
    assert.ok(link && link.querySelector('.ph-cards-three'), 'the right-edge link wears ph-cards-three');
    let followed = 0, peeked = 0;
    link.addEventListener('click', () => { followed++; });
    peekBtn.addEventListener('click', () => { peeked++; });
    const btn = head.querySelector('[data-docs-matter-copy]');
    assert.ok(btn, 'the head has the button');
    assert.equal(btn.dataset.titleTip, 'Copy reference to these edits');
    btn.click(); await tick();
    assert.equal(data.copiedMatter, '', 'a browser that refuses the clipboard is not called copied');
    allowed = true;
    btn.click(); await tick();
    assert.deepEqual(copied, [data.matterReference(forms)], 'the reference is copied once');
    assert.equal(followed, 0, 'the matter link is not followed');
    assert.equal(peeked, 0, 'the peek panel does not open on copy');
    assert.equal(data.copiedMatter, 'forms-wording-aaaaaa');
    assert.ok(head.querySelector('[data-docs-matter-copy] .ph-check'), 'the button shows it copied');
    assert.ok(el.querySelector('[data-docs-row="c1"]') && el.querySelector('[data-docs-row="c2"]'), 'the group stays open');
  } finally { delete window.io; delete c2.new; data.copiedMatter = ''; }
});

// Owner, 2026-12-22: "whether it's a net add or a net removal of content.
// As a pill?"
test('a matter head shows its net words over the edits it covers, a new document counted as added', async () => {
  const c1 = CALLS.find((c) => c.id === 'c1'), c2 = CALLS.find((c) => c.id === 'c2'), was = [c1.edits, c2.edits], origMatterNet = data.matterNet;
  c1.edits = [{ from: 'one two three four five', to: 'one two' }, { from: 'a', to: 'a b c d e f g h' }];
  c2.edits = [{ from: 'x', to: 'x y' }];
  try {
    const m = MATTERS[0];
    assert.equal(data.matterNet(m).n, -2, 'the edit the matter does not cover is left out');
    assert.equal(data.matterNet(m).text, '−2');
    assert.match(data.matterNet(m).tip, /3 out, 1 in, across 2 documents/);
    assert.equal(data.matterNet({ releases: [{ id: 'c1' }] }).text, '+4', 'a matter naming no edits covers them all');
    c2.new = true; c2.content = '# T\n\nfour more words here';
    assert.equal(data.matterNet(m).text, '+3');
    assert.equal(data.matterNet({ releases: [{ id: 'gone' }] }), null);
    data.matters = [...MATTERS]; await tick();
    const pill = el.querySelector('[data-docs-matter="forms-wording-aaaaaa"] [data-docs-matter-net]');
    assert.equal(pill.textContent, '+3');
    // Owner, 2026-12-22: the rows below show how many there are.
    const head = el.querySelector('[data-docs-matter="forms-wording-aaaaaa"]');
    assert.ok(![...head.querySelectorAll('span')].some((s) => /^\d+$/.test(s.textContent.trim())), 'no count on the head');
    // Owner, 2026-12-29: the copy button follows the net pill;
    // owner, 2026-12-30: the cards link follows the copy button at the far right.
    const copyBtn = head.querySelector('[data-docs-matter-copy]');
    const cardsLink = head.querySelector('[data-docs-matter-page]');
    assert.ok(pill.compareDocumentPosition(copyBtn) & 4, 'copy button follows the net pill');
    assert.ok(copyBtn.compareDocumentPosition(cardsLink) & 4, 'cards link follows the copy button');
    // own way: right-edge flex alignment is expressed only through ml-auto
    assert.ok(!copyBtn.classList.contains('ml-auto'), 'net pill pushes the pair right when shown');
    data.matterNet = () => null;
    data.matters = [...MATTERS]; await tick();
    const copyAlone = el.querySelector('[data-docs-matter="forms-wording-aaaaaa"] [data-docs-matter-copy]');
    // own way: right-edge flex alignment is expressed only through ml-auto
    assert.ok(copyAlone.classList.contains('ml-auto'), 'copy button aligns right when no net pill shows');
  } finally { data.matterNet = origMatterNet; [c1.edits, c2.edits] = was; delete c2.new; delete c2.content; data.matters = [...MATTERS]; await tick(); }
});

test('a tap anywhere on a row selects it; its controls keep their own tap, and a modified click on the name is left to the link', async () => {
  const picked = [];
  data.cfg.select = (id) => picked.push(id);
  try {
    await tick();
    const row = el.querySelector('[data-docs-row="c1"]');
    row.querySelector('[data-docs-delta]').click();
    assert.deepEqual(picked, ['c1']);
    row.click();
    assert.deepEqual(picked, ['c1', 'c1']);
    row.querySelector('[data-docs-matter-flair]').click();
    assert.equal(picked.length, 2, 'the edits flair opens its panel only');
    await tick();
    row.querySelector('[data-docs-matter-edits]').click();
    assert.equal(picked.length, 2, 'the opened panel selects nothing');
    row.querySelector('[data-part="title"]').click();
    assert.equal(picked.length, 3, 'the name selects once, not twice');
    const ev = new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
    row.querySelector('[data-part="title"]').dispatchEvent(ev);
    assert.equal(picked.length, 3);
    assert.equal(ev.defaultPrevented, false, 'the browser opens the link');
  } finally { delete data.cfg.select; data.editsOpen = ''; await tick(); }
});

test('an address naming a matter marks its group and keeps the list grouped by matter', async () => {
  data.setGroup('repo');
  await tick();
  window.document.dispatchEvent(new window.CustomEvent('web-tools:props-matter', { detail: { matter: 'skill-x-bbbbbb' } }));
  await tick();
  assert.equal(data.group, 'matter,repo', 'matter put first');
  assert.equal(data.focusMatter, 'skill-x-bbbbbb');
  assert.match(el.querySelector('[data-docs-matter="skill-x-bbbbbb"]').className, /bg-primary\/10/);
  data.focusMatter = '';
});

test('by repo then folder, the folder heads leaving the repo to the head above', async () => {
  data.setGroup('repo,folder');
  await tick();
  assert.equal(data.group, 'repo,folder');
  const hub = data.groups.find((g) => g.label === 'web-tools');
  assert.ok(hub.groups.length && hub.groups.every((g) => !g.repoShort), 'an inner folder head names no repo');
  assert.ok(el.querySelector('[data-docs-list-head] [data-docs-group-row]'), 'the grouping line heads the list');
  assert.ok(el.querySelector('[data-docs-list-head] [data-docs-sort]'), 'the row order sits at its right');
  assert.equal(el.querySelector('[data-docs-controls] [data-docs-sort]'), null, 'and not among the filters');
  data.setGroup('folder');
  await tick();
});

test('by folder alone, until the reader picks branch', async () => {
  data.setGroup('folder');
  await tick();
  assert.equal(data.group, 'folder');
  assert.deepEqual(Array.from(data.groups, (g) => g.label).sort(), ['/', '/', 'docs/forms/', 'skills/x/'], 'each repo\'s root its own group');
  assert.deepEqual(Array.from(el.querySelectorAll('[data-crumb]'), (b) => b.dataset.crumb), ['folder'], 'the grouping line shows only the level in force');
  assert.deepEqual(Array.from(el.querySelectorAll('[data-crumb-add-key]'), (b) => b.dataset.crumbAddKey), ['matter', 'repo', 'program', 'author', 'branch', 'top', 'direction', 'size', 'verdict'], 'the add menu offers the rest');
  assert.deepEqual(Array.from(el.querySelectorAll('[data-crumb-menu="folder"] [data-crumb-swap]'), (b) => b.dataset.crumbSwap), ['matter', 'repo', 'program', 'author', 'branch', 'top', 'direction', 'size', 'verdict'], 'a level\'s menu swaps it for another facet');
  assert.equal(el.querySelector('[data-docs-release-all]'), null, 'a folder head offers no release: its calls sit on several branches');
  const forms = data.groups.find((g) => g.label === 'docs/forms/');
  assert.deepEqual(Array.from(forms.rows, (r) => r.id).sort(), ['c1', 'c2'], 'a folder holds its calls from every branch');
});

test('a folder head carries its staging branch\'s pull request while a call is held there', () => {
  const forms = data.groups.find((g) => g.label === 'docs/forms/');
  assert.equal(forms.pr?.number, 12);
  assert.equal(forms.drift, '↑2 ↓5');
  const skills = data.groups.find((g) => g.label === 'skills/x/');
  assert.equal(skills.pr, null, 'no call on docs/skills.x, so the head names no branch');
  assert.equal(skills.branchHref, '');
  assert.equal(forms.check?.icon, 'ph-seal-question', 'checks unread until a tap on the head\'s mark reads them');
  assert.ok(el.querySelector('[data-docs-check]'), 'the mark is a button');
});

test('a call off its folder branch, or on two branches, carries no flag or branch label on its row', () => {
  const row = (id) => data.rows.find((r) => r.id === id);
  assert.equal(row('c2').off, true, 'off its folder branch, kept for the folder head');
  assert.equal(row('c4').off, true);
  const c2 = CALLS.find((c) => c.id === 'c2');
  c2.new = true;
  assert.equal(row('c2').off, false, 'a new document stays on the branch that adds it');
  delete c2.new;
  for (const r of data.rows) assert.deepEqual(Array.from(r.flags), [], r.id + ' has no flag');
  assert.equal(el.querySelector('[data-docs-flag]'), null, 'none drawn');
  for (const a of el.querySelectorAll('[data-part="title"]')) assert.equal(a.textContent.trim(), a.querySelector('[data-docs-name]').textContent.trim(), 'the name alone, no branch beside it');
  assert.equal(el.querySelector('[data-docs-controls] .ph-flag'), null, 'flags show on rows, with no Flagged filter');
});

test('by branch, one group per repo@branch, largest first, the sort kept inside, and the choice remembered', async () => {
  CALLS.push(call('c6', 'mehrlander/web-tools@claude/docs-old-topic:docs/forms/more.md', { edits: [{ from: 'a', to: 'a b c d e f' }] }),
             call('c7', 'mehrlander/web-tools@claude/docs-old-topic:docs/other.md'));
  await data.load(true);
  el.querySelector('[data-crumb-menu="folder"] [data-crumb-remove]').click();
  await tick();
  assert.equal(data.group, 'none', 'folder taken away leaves the list flat');
  assert.ok(el.querySelector('[data-crumb-none]'), 'a flat list says so on the grouping line');
  assert.equal(el.querySelector('[data-crumb-label]'), null, 'the line heads the list, with no filter-row label');
  assert.ok(el.querySelector('[data-crumb-hint]'), 'the add menu names the drag gesture');
  el.querySelector('[data-crumb-add-key="branch"]').click();
  await tick();
  assert.equal(data.group, 'branch');
  assert.equal(window.localStorage.getItem('web-tools:docs-held:group'), 'branch');
  assert.deepEqual(Array.from(data.groups, (g) => g.label + ' ' + g.rows.length),
    ['docs-old-topic 3', 'docs/docs.forms 1', 'docs/root 1', 'some-feature 1', 'whatever 1'], 'claude/ dropped, largest first, then by name');
  const old = data.groups[0];
  assert.equal(old.tip, 'mehrlander/web-tools@claude/docs-old-topic');
  assert.equal(data.groups.find((g) => g.label === 'some-feature').pr?.number, 30, 'the branch\'s own pull request');
  data.sort = 'small';
  await tick();
  const sized = data.groups.map((g) => g.rows.reduce((n, r) => n + data.sizeOf(r), 0));
  assert.deepEqual([...sized], [...sized].sort((a, b) => (a === b ? 0 : a - b)), 'lightest group first');
  assert.deepEqual(Array.from(data.groups.find((g) => g.label === 'docs-old-topic').rows, (r) => r.id), ['c2', 'c7', 'c6'], 'smallest change first within the group');
  data.sort = 'new';
  await tick();
});

test('Release all asks first, then releases each call in turn, leaving a failure on its row', async () => {
  const head = () => el.querySelector('[data-docs-group="mehrlander/web-tools@claude/docs-old-topic"]');
  head().querySelector('[data-docs-release-all]').click();
  await tick();
  assert.deepEqual(released, [], 'nothing is released on the first tap');
  head().querySelector('[data-docs-release-confirm]').click();
  for (let i = 0; i < 50 && data.rel['mehrlander/web-tools@claude/docs-old-topic']?.busy !== false; i++) await tick();
  assert.deepEqual(released.sort(), ['c2', 'c6', 'c7'], 'each call in the group, once');
  assert.deepEqual(answered.sort(), ['c2', 'c6'], 'the host hears each answered call');
  assert.deepEqual(Array.from(data.calls, (c) => c.id).filter((id) => ['c2', 'c6', 'c7'].includes(id)), ['c7'], 'released calls leave the list');
  await tick();
  assert.match(el.querySelector('[data-docs-row="c7"] [data-docs-release-err]').textContent, /Not released: the file moved/);
  assert.match(head().querySelector('[data-docs-release]').textContent, /2 released, 1 failed/);
  data.setGroup('folder');
});

test('flat, the list is one group with no head, the rows in the sort\'s order', async () => {
  data.setGroup('none');
  await tick();
  assert.deepEqual(Array.from(data.by), []);
  assert.equal(data.groups.length, 1);
  assert.equal(data.groups[0].facet, '');
  assert.equal(el.querySelector('[data-docs-head]'), null, 'no head drawn');
  assert.equal(el.querySelectorAll('[data-docs-row]').length, data.shown.length, 'every row drawn');
  data.setGroup('folder');
  await tick();
});

test('two levels: branch then folder, inner heads indented, a third facet replacing the inner', async () => {
  CALLS.push(call('c8', 'mehrlander/web-tools@claude/docs-old-topic:docs/forms/again.md'));
  await data.load(true);
  data.setGroup('branch,folder');
  await tick();
  assert.deepEqual(Array.from(data.by), ['branch', 'folder']);
  const outer = data.groups.find((g) => g.key === 'mehrlander/web-tools@claude/docs-old-topic');
  assert.ok(outer && outer.branch, 'the outer head is the branch');
  assert.deepEqual(Array.from(outer.groups, (h) => h.label + ' ' + h.rows.length).sort(), ['docs/ 1', 'docs/forms/ 3']);
  assert.equal(outer.groups[0].level, 1);
  assert.ok(el.querySelector('[data-docs-group="mehrlander/web-tools@claude/docs-old-topic > mehrlander/web-tools:docs/forms"] [data-docs-head="folder"]'), 'an inner head drawn under its outer group');
  assert.deepEqual(Array.from(data.order).sort(), Array.from(data.shown, (r) => r.id).sort(), 'the order holds every row once');
  data.toggleGroup('repo');
  assert.deepEqual(Array.from(data.by), ['branch', 'repo'], 'a third level replaces the inner one');
  data.setGroup('folder');
  await tick();
});

test('the filter rows are drawn from the facet declaration, narrow the list, and their labels group', async () => {
  const rows = data.filterRows;
  assert.deepEqual(Array.from(rows, (f) => f.key), ['repo', 'author'], 'Author always shows; Program has one value, so none');
  assert.deepEqual(Array.from(rows[0].options, (o) => o.label + ' ' + o.n), ['web-tools 7', 'other 1']);
  data.setPick('repo', 'acme/other');
  await tick();
  assert.deepEqual(Array.from(data.shown, (r) => r.id), ['c5']);
  data.setPick('repo', '');
  el.querySelector('[data-facet-label="repo"]').click();
  await tick();
  assert.deepEqual(Array.from(data.by), ['folder'], 'a filter row\'s label is its header and takes no tap');
  assert.equal(el.querySelector('[data-facet-label="repo"]').tagName, 'SPAN');
  data.setBy(['folder', 'repo']);
  await tick();
  assert.ok(el.querySelector('[data-docs-head="repo"]'));
  assert.ok(el.querySelector('[data-crumb="repo"][data-pill-from="group"]'), 'a level is a drag pill');
  assert.ok(el.querySelector('[data-facet-label="repo"][data-pill-from="row"]'), 'a filter row\'s label is a drag pill');
  el.querySelector('[data-crumb-menu="folder"] [data-crumb-swap="repo"]').click();
  await tick();
  assert.deepEqual(Array.from(data.by), ['repo', 'folder'], 'swapping in a facet already in force trades the two levels');
  data.setBy(['folder', 'repo']);
  await tick();
  assert.ok(el.querySelector('[data-group-drop][data-pill-zone="list"]'), 'the list is a drop zone');
  data.dropPill({ key: 'repo', from: 'group', zone: '' });
  assert.deepEqual(Array.from(data.by), ['folder'], 'a level dropped outside the list ungroups');
  data.dropPill({ key: 'branch', from: 'row', zone: 'list' });
  assert.deepEqual(Array.from(data.by), ['folder', 'branch'], 'a label dropped on the list groups');
  data.setGroup('folder');
  await tick();
});

test('the grouping rides in the Props address, the browser\'s choice only the default', async () => {
  const synced = [];
  window.__app = { view: 'props', propsGroup: '', syncUrl: () => synced.push(window.__app.propsGroup) };
  data.setGroup('branch');
  assert.equal(window.__app.propsGroup, 'branch', 'the toggle writes the address');
  assert.deepEqual(synced, ['branch'], 'and the shell restamps it');
  assert.equal(window.localStorage.getItem('web-tools:docs-held:group'), 'branch', 'kept as the default too');
  window.document.dispatchEvent(new window.CustomEvent('web-tools:props-group', { detail: { group: 'folder' } }));
  assert.equal(data.group, 'folder', 'an address naming a grouping switches the mounted list');
  window.document.dispatchEvent(new window.CustomEvent('web-tools:props-group', { detail: { group: 'inquiry' } }));
  assert.equal(data.group, 'folder', 'the Calls view\'s own grouping leaves the list as it is');
  data.setGroup('branch,folder');
  assert.equal(window.__app.propsGroup, 'branch,folder', 'two levels in the address, outer first');
  data.setGroup('none');
  assert.equal(window.__app.propsGroup, 'none', 'flat written as none');
  data.setGroup('branch');
  // A list mounted on an address that names one follows the address, not the browser.
  window.localStorage.setItem('web-tools:docs-held:group', 'folder');
  window.__app.propsGroup = 'branch';
  const two = window.document.createElement('div');
  two.setAttribute('x-data', 'docsHeld(window.cfg)');
  window.document.body.append(two);
  Alpine.initTree(two);
  assert.equal(Alpine.$data(two).group, 'branch');
  // With none in the address, the browser's choice.
  window.__app.propsGroup = '';
  const three = window.document.createElement('div');
  three.setAttribute('x-data', 'docsHeld(window.cfg)');
  window.document.body.append(three);
  Alpine.initTree(three);
  assert.equal(Alpine.$data(three).group, 'folder');
  Alpine.destroyTree(two); Alpine.destroyTree(three); two.remove(); three.remove();
  delete window.__app;
});

test('a row marks its document\'s kind and goes by its bare name, the file name where a folder head names it', async () => {
  const row = (id) => el.querySelector('[data-docs-row="' + id + '"]');
  const shown = (id) => row(id).querySelector('[data-docs-name]').textContent;
  const mark = (id) => row(id).querySelector('[data-docs-kind]');
  data.setGroup('none');
  await tick();
  assert.equal(mark('c4').dataset.kind, 'skills');
  assert.equal(mark('c4').getAttribute('data-title-tip'), 'Skill', 'the mark names the kind in words');
  assert.equal(mark('c4').getAttribute('data-title-tip-lead'), 'skills/x/SKILL.md', 'the path leads the tip');
  assert.equal(shown('c4'), 'x', 'flat, a skill goes by its folder\'s name');
  assert.doesNotMatch(shown('c4'), /skill/i, 'and not by the word');
  assert.equal(mark('c1').dataset.kind, 'readmes');
  assert.equal(shown('c1'), 'forms');
  assert.equal(mark('c2').dataset.kind, 'docs');
  assert.equal(shown('c2'), 'kinds');
  assert.equal(mark('c3').dataset.kind, 'instructions');
  data.setGroup('folder');
  await tick();
  assert.equal(shown('c1'), 'README.md', 'under its folder\'s head, a README goes by its file name');
  assert.equal(shown('c2'), 'kinds', 'a document not named by its folder keeps its name');
  data.setGroup('top');
  await tick();
  assert.equal(shown('c4'), 'x/SKILL.md', 'under a Top folder head, the path below the top folder');
  assert.equal(shown('c2'), 'forms/kinds');
  assert.equal(shown('c3'), 'CLAUDE.md', 'a root file keeps its name');
  assert.equal(row('c4').querySelector('[data-part="title"]').getAttribute('data-title-tip-lead'), 'skills/x/SKILL.md', 'the full path stays in the tip');
  for (const part of ['[data-part="title"]', '[data-docs-kind]']) assert.equal(row('c4').querySelector(part).getAttribute('data-title-tip-repo'), CALLS.find((c) => c.id === 'c4').file.split(/[@:]/)[0], 'whose path it is');
  data.setGroup('repo,top');
  await tick();
  assert.equal(shown('c4'), 'x/SKILL.md', 'the innermost head that names a folder decides');
  data.setGroup('top,folder');
  await tick();
  assert.equal(shown('c4'), 'SKILL.md', 'a Folder head states more than a Top folder head');
  data.setGroup('repo');
  await tick();
  assert.equal(shown('c4'), 'x', 'a head that names no folder leaves the bare name');
  data.setGroup('folder');
  await tick();
});

test('branch-free doc-release/1 records load as kind "release" with ref "" and group under "Held (no branch)"', async () => {
  CALLS.push({
    schema: 'doc-release/1', id: 'rel-bf', status: 'held', open: true,
    _source: 'doc-release', kind: 'documentation', question: 'Branch-free guide edit',
    created: '2026-12-12T10:00:00Z',
    file: 'mehrlander/web-tools:docs/bf.md',
    edits: [{ from: 'old', to: 'new' }],
  });
  try {
    await data.load(true);
    const row = data.heldRows.find((r) => r.id === 'rel-bf');
    assert.ok(row, 'branch-free doc-release is in heldRows');
    assert.equal(window.DocsHeld.kindOf(row.ref), 'release');
    assert.equal(row.ref, '');
    assert.equal(row.off, false);
    data.setGroup('branch');
    await tick();
    assert.ok(data.groups.some((g) => g.label === 'Held (no branch)' && g.rows.some((r) => r.id === 'rel-bf')));
  } finally {
    CALLS.pop();
    data.setGroup('folder');
    await data.load(true);
  }
});

test('a hold in doc-holds/ names that folder, and its about line shows under its call in the sessions panel', async () => {
  CALLS.push({
    schema: 'doc-hold/1', id: 'ab12cd34-hold', status: 'held', open: true, session: 'ab12cd34',
    _source: 'doc-release', _path: 'doc-holds/ab12cd34-hold.json', kind: 'documentation', question: 'Rename the hold store',
    about: 'The doc-hold rename', created: '2026-12-14T10:00:00Z',
    file: 'mehrlander/web-tools:docs/hold.md', edits: [{ from: 'old', to: 'new' }],
  });
  try {
    await data.load(true);
    const facts = data.callFacts(CALLS.at(-1));
    assert.equal(facts.about, 'The doc-hold rename');
    assert.equal(facts.branch, 'doc-holds');
    assert.equal(facts.branchTip, 'held in web-tools-private doc-holds/');
    const row = data.heldRows.find((r) => r.id === 'ab12cd34-hold');
    data.sessOpen = row.id;
    let line;
    for (let i = 0; i < 20 && !(line = el.querySelector('[data-docs-session-about]')); i++) await tick();
    assert.equal(line?.textContent, 'The doc-hold rename');
    assert.equal(data.callFacts({ ...CALLS.at(-1), about: undefined }).about, '');
  } finally {
    data.sessOpen = '';
    CALLS.pop();
    await data.load(true);
  }
});

test('direction, size and critic group the held rows from facts each row already carries (calls-docs-list-2cdqyz question 7)', async () => {
  CALLS.push(call('d-shrink', 'mehrlander/web-tools@docs/docs.forms:docs/forms/b.md', {
    edits: [{ from: 'a b c d', to: 'a' }], review: { runs: [{ verdict: 'pass' }] } }));
  CALLS.push(call('d-trip', 'mehrlander/web-tools@docs/docs.forms:docs/forms/c.md', {
    edits: [{ from: 'a b', to: 'c d' }], review: { runs: [{ verdict: 'pass' }, { verdict: 'fail' }] } }));
  try {
    await data.load(true);
    const keyOf = (g) => g.label + ' ' + g.rows.map((r) => r.id).filter((id) => id.startsWith('d-')).join(',');
    data.setGroup('direction');
    await tick();
    const dir = Array.from(data.groups, (g) => g.label);
    assert.deepEqual(dir.slice(0, 3), ['Grows', 'Shrinks', 'Even'], 'groups run in the facet\'s order, not by count');
    assert.ok(data.groups.some((g) => keyOf(g) === 'Shrinks d-shrink'));
    assert.ok(data.groups.some((g) => keyOf(g) === 'Even d-trip'));
    data.setGroup('verdict');
    await tick();
    assert.ok(data.groups.some((g) => keyOf(g) === 'Critic passed d-shrink'));
    assert.ok(data.groups.some((g) => keyOf(g) === 'Critic tripped d-trip'));
    assert.ok(data.groups.some((g) => g.label === 'No critic run' && g.rows.some((r) => r.id === 'c1')));
    data.setGroup('size');
    await tick();
    assert.ok(data.groups.every((g) => g.label), 'every size group is named');
    assert.ok(data.groups.some((g) => g.label === 'Size unknown'), 'a held row with no word count on main has no band');
    assert.ok(data.groupable.includes('direction') && data.groupable.includes('size') && data.groupable.includes('verdict'));
  } finally {
    CALLS.splice(CALLS.findIndex((c) => c.id === 'd-shrink'), 2);
    data.setGroup('folder');
    await data.load(true);
  }
});

test('Newest first is the order a reader sees: a marked row leads, then the latest filed', () => {
  const r = (id, created, flags = []) => ({ id, path: id, call: { created }, flags, landed: null });
  data.sort = 'new';
  assert.deepEqual(Array.from(data.sortRows([r('a', '2026-01-01'), r('b', '2026-12-01'), r('c', '2025-01-01', [1])]), (x) => x.id), ['c', 'b', 'a']);
});

test('a file the row\'s own branch adds is not called ahead of main, nor is one whose branch could not be read, until a refresh asks again', async () => {
  const c4 = CALLS.find((c) => c.id === 'c4'), was = c4.edits;
  c4.edits = [{ from: 'a', to: 'see [the new page](../new.md)' }];
  let asked = 0, answer = 500;
  gh.files['me/store:state/docs.json'] = { repos: { 'mehrlander/web-tools': { dirs: { 'skills/x': { 'SKILL.md': [5, 's'] } } } } };
  gh.answers['compare/**'] = () => { asked++; return answer; };
  const flags = () => data.heldRows.find((x) => x.id === 'c4').flags.length;
  try {
    await data.load(true);
    await until(() => /which files a branch adds/.test(data.leftOut), 'the failure to be said');
    assert.deepEqual([flags(), asked], [0, 1]);
    answer = { files: [] };
    await data.load(true);
    await until(() => flags() === 1, 'the flag, once the branch is known to lack it');
    assert.equal(asked, 2);
  } finally { c4.edits = was; delete gh.files['me/store:state/docs.json']; gh.answers['compare/**'] = 404; await data.load(true); }
});

test('a held row carries its program mark, the empty mark without one, and no run count or age (calls-docs-list-2cdqyz questions 1 and 4)', async () => {
  CALLS[0].review = { runs: [{ verdict: 'fail' }, { verdict: 'fail' }] };
  await data.load(true);
  data.setGroup('folder');
  await tick();
  assert.equal(data.rows.find((r) => r.id === 'c1').verdict.text, '×2', 'the count the row leaves out');
  const row = el.querySelector('[data-docs-program]');
  assert.ok(row, 'a held row draws the program slot');
  assert.match(row.innerHTML, /ph-circle-dashed/, 'no program reads as the empty mark');
  for (const r of el.querySelectorAll('[data-docs-row]')) assert.doesNotMatch(r.textContent, /\b\d+\s?(d|w|mo|days?|weeks?)\b|2026-/, 'the filing age leaves the row');
  for (const v of el.querySelectorAll('[data-docs-verdict]')) assert.equal(v.textContent.trim(), '', 'the critic shows its icon alone');
  assert.match(el.querySelector('[data-docs-verdict]').getAttribute('data-title-tip-lead'), /^Filed 2026-11-30, \d+(d|w|mo|y) ago$/, 'the filing date leads the critic mark\'s tip');
  delete CALLS[0].review;
  data.progs = { content: { name: 'content', label: 'Content', icon: 'ph-pen' } };
  assert.match(data.programMark('content'), /ph-pen/, 'a program without an SVG yet draws its glyph');
  assert.match(data.programMark('content'), /data-title-tip="Content"/);
});

// Owner report, 2026-12-16: under a matter, each row's edit excerpts read as
// raw Markdown ("### Where things go - **`chron/YYYY/MM/`**: the r…").
test('a matter row\'s edit excerpts read as text, not Markdown', () => {
  const L = window.DocsHeld.mdLine;
  assert.equal(L("### Where things go\n\n- **`chron/YYYY/MM/`**: the record of each session.\n- **`lists/`**: the lists."),
    'Where things go · chron/YYYY/MM/: the record of each session. lists/: the lists.', 'heading, list markers, bold and code; a heading ends at a dot');
  assert.equal(L('Related records: [local LLM setup](../../chron/2026/05/local-llm.md).'), 'Related records: local LLM setup.', 'a link keeps its text');
  assert.equal(L('## Structure\n```\nhome/\n├── README.md # this doc\n```'), 'Structure · home/ ├── README.md # this doc', 'a fence goes, its lines stay');
  assert.equal(L('---\ndescription: Go through the calls.\n---'), 'Go through the calls.', 'front matter: fences and key');
  assert.equal(L('`id` (`<session>-<slug>`) and snake_case and *one* word'), 'id (<session>-<slug>) and snake_case and one word',
    'code is kept as written; an underscore inside a word is not emphasis');
  assert.equal(L('description: >-\n  Cultivate a workspace.'), 'Cultivate a workspace.', 'a YAML block indicator goes with its key');
  assert.equal(L('Run:\n```\n- not a list\n```'), 'Run: - not a list', 'a fenced line is kept whole');
  assert.equal(L('## Repo review'), 'Repo review', 'a heading alone keeps no trailing dot');
  const r = { id: 'c2', call: { edits: [{ to: '- **`mehrlander/wa-bills`** is the bills & docs repo.', why: 'w' }] } };
  const line = data.matterEdits('forms-wording-aaaaaa', r).lines[0];
  assert.equal(line.text, 'mehrlander/wa-bills is the bills & docs repo.');
  assert.match(line.html, /^<code [^>]*>mehrlander\/wa-bills<\/code> is the bills &amp; docs repo\.$/, 'code is set as code, the rest escaped');
});

test('Docs facets support exclusion filtering, badges, and keeping filtered ungrouped facets visible', async () => {
  data.setPick('repo', '');
  data.setBy(['folder']);
  await tick();
  data.excludeGroup('repo', 'acme/other');
  await tick();
  assert.equal(data.picks.repo, '!acme/other');
  assert.equal(data.facetBadge('repo'), '1/2');
  assert.ok(data.filteredUngrouped().includes('repo'));
  assert.ok(!data.shown.some((r) => r.repo === 'acme/other'));
  data.setPick('repo', '');
  await tick();
  assert.equal(data.facetBadge('repo'), '');
  assert.ok(!data.filteredUngrouped().includes('repo'));
});

test('readLanded() flushes landed in batches while keeping results and cache intact', async () => {
  const extra = Array.from({ length: 6 }, (_, i) => call(`batch-${i}`, `mehrlander/web-tools:docs/batch-${i}.md`, {
    edits: [{ from: `old-${i}`, to: `new-${i}` }],
  }));
  const origCalls = data.calls;
  const text = (i, t) => { gh.files[`mehrlander/web-tools:docs/batch-${i}.md`] = `before ${t}-${i} after`; };
  extra.forEach((_, i) => text(i, 'old'));
  let landedUpdates = 0;
  const stopLanded = Alpine.watch(() => data.landed, () => { landedUpdates++; });
  try {
    data.calls = extra;
    data.landed = {};
    gh.files['me/store:state/docs.json'] = { repos: { 'mehrlander/web-tools': { dirs: { docs: Object.fromEntries(extra.map((_, i) => [`batch-${i}.md`, [3, 'sha' + i]])) } } } };
    await data.readDocIndex(true);
    window.localStorage.removeItem('web-tools:docs-held:landed');
    // Reset update counters after clearing.
    await tick(1);
    landedUpdates = 0;

    await data.readLanded(true);
    await tick(1);

    assert.equal(landedUpdates, 0, 'unlanded edits left landed untouched');

    // Now simulate all 6 edits already landed on main.
    for (let i = 0; i < 6; i++) text(i, 'new');
    landedUpdates = 0;
    await data.readLanded(true);
    await tick(1);

    assert.equal(landedUpdates, 1, 'six landed documents flushed landed once instead of six times');
    for (let i = 0; i < 6; i++) {
      assert.deepEqual(Array.from(data.landed[`batch-${i}`]), [0], `landed index kept for batch-${i}`);
    }
    const kept = JSON.parse(window.localStorage.getItem('web-tools:docs-held:landed'));
    assert.deepEqual(kept['mehrlander/web-tools:docs/batch-5.md'], { sha: 'sha5', calls: { 'batch-5': [0] } });
    assert.equal(Object.keys(kept).length, 6);
  } finally {
    stopLanded();
    data.calls = origCalls;
    for (const k of Object.keys(gh.files)) if (/docs\/batch-|docs\.json/.test(k)) delete gh.files[k];
    await data.load(true);
  }
});

test('deltaOf matches WordCounts.count on Markdown links and large edits', async () => {
  const prevWC = window.WordCounts;
  const from = 'Read [the guide](https://example.com/a) and keep this sentence intact.';
  const to = 'Read [the guide](https://example.com/b) and keep this sentence intact.';
  window.WordCounts = {
    count: () => ({ removed: 1, added: 1, net: 0 }),
    edits: () => [{ removed: 1, added: 1, net: 0 }],
    tool: () => null,
  };
  const origCalls = data.calls;
  const origMatters = window.Matters.list;
  try {
    data.calls = [{ id: 'wc-link', kind: 'documentation', open: true, file: 'mehrlander/web-tools:docs/a.md', base: 'main', edits: [{ from, to }] }];
    window.Matters.list = async () => [{ schema: 'matter/1', id: 'wc-check-aaaaaa', title: 'Word count check', why: 'Verify parity.', status: 'open', created: '2027-01-01T00:00:00Z', updated: '2027-01-01T00:00:00Z', releases: [{ id: 'wc-link', edits: [1] }], sessions: ['abcd1234'] }];
    await data.readMatters();
    await tick();
    const row = data.heldRows.find((r) => r.id === 'wc-link');
    assert.deepEqual([row.delta.del, row.delta.add], [1, 1]);
  } finally {
    window.WordCounts = prevWC;
    data.calls = origCalls;
    window.Matters.list = origMatters;
    await data.readMatters();
    await tick();
  }
});
