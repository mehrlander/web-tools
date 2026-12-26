// The proposition page's list (alpineComponents/matter-brief.js, rows and
// standing): which records stand beside a proposition's documents, and in what
// state. Fixtures only.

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
const shown = (d, group) => JSON.parse(JSON.stringify(d.items.filter((x) => x.group === group).map((x) => [x.id, x.state || ''])));

const one = hold(1, 1, 'docs/text-tools.md', [{ from: PASSAGE, to: 'Two surfaces.' }]);
const clash = hold(2, 1, 'docs/text-tools.md', [{ from: PASSAGE + ' More.', to: 'x' }]);
const beside = hold(3, 1, 'docs/text-tools.md', [{ from: 'Another passage of the same document.', to: 'y' }]);
const landed = hold(4, 1, 'docs/text-tools.md', [{ from: PASSAGE, to: 'z' }], { status: 'closed', open: false, closed: { at: '2026-12-25', decision: 'released' } });
const elsewhere = hold(5, 1, 'docs/fab.md', [{ from: PASSAGE, to: 'z' }]);
const all = [prop(1, [one]), prop(2, [clash]), prop(3, [beside]), prop(4, [landed], { status: 'released' }), prop(5, [elsewhere])];

test('propositions on the same document: one that edits the same passage first, then open, then landed', () => {
  const d = page(all, [one, clash, beside, landed, elsewhere]);
  assert.deepEqual(shown(d, 'Documents'), [['doc:1-1', '']]);
  assert.deepEqual(shown(d, 'Same documents'), [['prop:2', 'clash'], ['prop:3', 'pending'], ['prop:4', 'done']]);
  assert.equal(d.standing.text, 'Overlaps 1 open proposition');
  assert.equal(d.standing.go, 'prop:2');
});

test('what it needs comes before an overlap at the foot, and a landed need is done', () => {
  const waiting = page([prop(1, [one], { needs: ['3', '4'] }), ...all.slice(1)], [one, clash, beside, landed]);
  assert.deepEqual(shown(waiting, 'Needs'), [['prop:3', 'pending'], ['prop:4', 'done']]);
  assert.deepEqual(shown(waiting, 'Same documents'), [['prop:2', 'clash']], 'a need is not listed twice');
  assert.equal(waiting.standing.text, 'Waits on 1 other change');
  const met = page([prop(1, [one], { needs: ['4'] }), all[3]], [one, landed]);
  assert.equal(met.standing.text, 'What it needs is on main');
  assert.equal(page([prop(1, [one])], [one]).standing.text, 'Waits on nothing');
});

test('related: a proposition waiting on this one, the inquiries, calls and threads that name it, and its pull requests', () => {
  const m = prop(1, [one], { why: 'web-tools#2412 moved the code', links: { inquiry: 'shell-senses-6sb449' }, sessions: ['aaaaaaaa'] });
  const d = page([m, prop(3, [beside], { needs: ['1'] })], [one, beside], {
    back: [{ k: 'inquiry', s: 'web-tools-private:inquiries/critic-runs-fxddkn.md', l: 'Critic runs' }, { k: 'user-call', s: 'web-tools-private:user-calls/closed/aa-q1.json', l: 'Which?' }],
    records: { 'critic-runs-fxddkn': { title: 'Critic runs', status: 'closed' }, 'shell-senses-6sb449': { title: 'Shell', status: 'open' } },
    threads: [{ id: 'wt-1', title: 'A thread', state: 'active' }], titles: { aaaaaaaa: 'Words' },
    pulls: { 'mehrlander/web-tools#2412': { state: 'merged', title: 'Move the tab' } },
  });
  assert.deepEqual(shown(d, 'Related'), [['prop:3', 'pending'], ['inq:shell-senses-6sb449', 'pending'], ['inq:critic-runs-fxddkn', 'done'],
    ['call:aa-q1', 'done'], ['thr:wt-1', 'pending'], ['pr:mehrlander/web-tools#2412', 'done'], ['ses:aaaaaaaa', '']]);
  assert.equal(d.items.find((x) => x.id === 'ses:aaaaaaaa').title, 'Words');
});

test('a skill is listed by its folder', () => {
  const h = hold(1, 1, 'skills/find-session/SKILL.md', [{ from: PASSAGE, to: 'x' }]);
  assert.equal(page([prop(1, [h])], [h]).items[0].title, 'find-session');
});
