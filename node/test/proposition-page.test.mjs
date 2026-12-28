// The proposition page (alpineComponents/matter-brief.js, rows, flairs and
// standing): which records its flairs count, in what state, and what the foot
// says is outstanding. Fixtures only.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib } from './bootstrap.mjs';

const { window } = makeWindow();
let make;
Object.assign(window, { Alpine: { data: (name, f) => { if (name === 'matterBrief') make = f; } }, DocReleases: { href: () => '#' } });
runLib(window, 'lib/vanilla-bundle.js', 'lib/kits/repo-address.js', 'lib/kits/word-counts.js', 'lib/kits/matters.js', 'lib/alpineComponents/matter-brief.js');

const PASSAGE = 'Three surfaces read prose where it is displayed.';
const hold = (n, i, file, edits, o = {}) => ({ id: n + '-' + i, proposition: { n, document: i }, status: 'held', file: 'mehrlander/web-tools:' + file, created: '2026-12-2' + n % 10, session: 'aaaaaaaa', edits, decisions: [], open: true, ...o });
const prop = (n, holds, o = {}) => ({ id: String(n), title: 'Title ' + n, why: '', status: 'open', sessions: [], releases: holds.map((h) => ({ id: h.id })), proposition: { n, was: {}, pulls: [] }, ...o });

function page(props, holds, near = {}) {
  const d = make({ id: props[0].id });
  d.all = props; d.rels = new Map(holds.map((r) => [r.id, r]));
  Object.assign(d.near, near);
  d.build(props[0]); d.m = props[0];
  return d;
}
const shown = (d, key) => JSON.parse(JSON.stringify(d.items.filter((x) => x.kindKey === key).map((x) => [x.id, x.state || ''])));
const counts = (d) => JSON.parse(JSON.stringify(d.flairs.map((f) => [f.key, f.n, !!f.warn])));

const one = hold(1, 1, 'docs/text-tools.md', [{ from: PASSAGE, to: 'Two surfaces.' }]);
const clash = hold(2, 1, 'docs/text-tools.md', [{ from: PASSAGE + ' More.', to: 'x' }]);
const beside = hold(3, 1, 'docs/text-tools.md', [{ from: 'Another passage of the same document.', to: 'y' }]);
const landed = hold(4, 1, 'docs/text-tools.md', [{ from: PASSAGE, to: 'z' }], { status: 'closed', open: false, closed: { at: '2026-12-25', decision: 'released' } });
const elsewhere = hold(5, 1, 'docs/fab.md', [{ from: PASSAGE, to: 'z' }]);
const all = [prop(1, [one]), prop(2, [clash]), prop(3, [beside]), prop(4, [landed], { status: 'released' }), prop(5, [elsewhere])];

test('propositions on the same document: the open ones, then the landed, and an edit to the same passage is no warning', () => {
  const d = page(all, [one, clash, beside, landed, elsewhere]);
  assert.deepEqual(shown(d, 'doc'), [['doc:1-1', '']]);
  assert.deepEqual(shown(d, 'props'), [['prop:3', 'pending'], ['prop:2', 'pending'], ['prop:4', 'done']]);
  assert.equal(d.standing.text, '');
  assert.deepEqual(counts(d), [['props', 3, false], ['history', d.history.length, false]]);
});

test('the foot names what it needs, and a landed need is done', () => {
  const waiting = page([prop(1, [one], { needs: ['3', '4'] }), ...all.slice(1)], [one, clash, beside, landed]);
  assert.deepEqual(shown(waiting, 'needs'), [['prop:3', 'pending'], ['prop:4', 'done']]);
  assert.deepEqual(shown(waiting, 'props'), [['prop:2', 'pending']], 'a need is not listed twice');
  assert.equal(waiting.standing.text, 'Waits on Title 3');
  const met = page([prop(1, [one], { needs: ['4'] }), all[3]], [one, landed]);
  assert.equal(met.standing.text, '', 'nothing outstanding says nothing');
});

test('related: a proposition waiting on this one, the inquiries, calls and threads that name it, and its pull requests', () => {
  const m = prop(1, [one], { why: 'web-tools#2412 moved the code', links: { inquiry: 'shell-senses-6sb449' }, sessions: ['aaaaaaaa'] });
  const d = page([m, prop(3, [beside], { needs: ['1'] })], [one, beside], {
    back: [{ k: 'inquiry', s: 'web-tools-private:inquiries/critic-runs-fxddkn.md', l: 'Critic runs' }, { k: 'user-call', s: 'web-tools-private:user-calls/closed/aa-q1.json', l: 'Which?' }],
    records: { 'critic-runs-fxddkn': { title: 'Critic runs', status: 'closed' }, 'shell-senses-6sb449': { title: 'Shell', status: 'open' } },
    threads: [{ id: 'wt-1', title: 'A thread', state: 'active' }], titles: { aaaaaaaa: 'Words' },
    pulls: { 'mehrlander/web-tools#2412': { state: 'merged', title: 'Move the tab' } },
  });
  assert.deepEqual(shown(d, 'props'), [['prop:3', 'pending']]);
  assert.deepEqual(shown(d, 'inquiry'), [['inq:shell-senses-6sb449', 'pending'], ['inq:critic-runs-fxddkn', 'done']]);
  assert.deepEqual(['call', 'thread', 'pr', 'session'].flatMap((k) => shown(d, k)), [['call:aa-q1', 'done'], ['thr:wt-1', 'pending'], ['pr:mehrlander/web-tools#2412', 'done'], ['ses:aaaaaaaa', '']]);
  assert.equal(d.items.find((x) => x.id === 'ses:aaaaaaaa').title, 'Words');
});

test('a skill is listed by its folder', () => {
  const h = hold(1, 1, 'skills/find-session/SKILL.md', [{ from: PASSAGE, to: 'x' }]);
  assert.equal(page([prop(1, [h])], [h]).items[0].title, 'find-session');
});

test('pages: those the wording names and the program whose charter it edits, not a link to a record', () => {
  const to = 'See [the study](https://mehrlander.github.io/web-tools/pages/naming-study.html), `pages/standing.html`, the [Tests tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=tests), '
    + '[💬](https://mehrlander.github.io/web-tools/pages/turn.html#id=x) and https://example.com/pages/other.html.';
  const h = hold(1, 1, 'docs/fab.md', [{ from: PASSAGE, to }]);
  const charter = { ...hold(1, 2, 'x', [{ from: PASSAGE, to: 'Bare pages/annotate.html.' }]), file: 'mehrlander/web-tools-private:programs/testing/README.md' };
  const d = page([prop(1, [h, charter])], [h, charter]);
  assert.deepEqual(JSON.parse(JSON.stringify(d.items.filter((x) => x.kindKey === 'page').map((x) => [x.title, x.sub]))), [
    ['Naming study', 'Named in fab.md'], ['Standing', 'Named in fab.md'], ['Map view, Tests tab', 'Named in fab.md'],
    ['Testing program', 'Its charter is programs/testing/README.md']]);
});

test('each category pill explains its own word', () => {
  const d = page([prop(1, [one], { pairs: ['prescriptive-new', 'descriptive-correct'] })], [one]);
  assert.equal(d.tags.map((t) => t.word).join(), 'rule,new,fix');
  assert.equal(new Set(d.tags.map((t) => t.tip)).size, 3);
  assert.equal(d.tags[0].tip, 'The text says what someone should do');
});

// The card shows the document whole, so each edit is placed in the document's
// text (texts): main's for an open hold, the version it was written against
// where main no longer fits, and main with the edits taken out once landed.
const BEFORE = '# Tools\n\nThe reader keeps this line.\n\n' + PASSAGE + '\n';
const AFTER = BEFORE.replace(PASSAGE, 'Two surfaces.');
async function placed(o, { main, blob }) {
  runLib(window, 'lib/kits/call-answer.js');
  const was = window.GH, asked = [];
  window.GH = class {
    static token() { return 't'; }
    static async found(p) { try { return await p; } catch (e) { if (e.status === 404) return null; throw e; } }
    async get(path) { asked.push(path); return { text: main }; }
    async req(path) { asked.push(path.split('/').pop()); return { content: blob }; }
    decode(s) { return s; }
  };
  try {
    const h = { ...one, base_blob_sha: 'b10b', ...o }, d = page([prop(1, [h], o.status ? { status: 'released' } : {})], [h]);
    const got = await d.texts(d.held[0]).catch((e) => ({ unplaced: !!e.unplaced }));
    return { ...got, asked };
  } finally { window.GH = was; }
}
const LANDED = { status: 'closed', open: false, closed: { at: '2026-12-25', decision: 'released' } };

test('an open edit is placed in the whole document as main has it', async () => {
  assert.deepEqual(await placed({}, { main: BEFORE, blob: 'unread' }), { was: BEFORE, now: AFTER, asked: ['docs/text-tools.md'] });
});

test('an open edit main no longer fits is placed on the version it was written against', async () => {
  assert.deepEqual(await placed({}, { main: '# Rewritten\n', blob: BEFORE }), { was: BEFORE, now: AFTER, asked: ['docs/text-tools.md', 'b10b'] });
});

test('a landed edit whose own version does not fit is taken back out of main', async () => {
  assert.deepEqual(await placed(LANDED, { main: AFTER, blob: '# Other\n' }), { was: BEFORE, now: AFTER, asked: ['b10b', 'docs/text-tools.md'] });
});

test('an edit no version holds is said to have no place, so the card shows its passage alone', async () => {
  assert.equal((await placed({}, { main: '# A\n', blob: '# B\n' })).unplaced, true);
});
