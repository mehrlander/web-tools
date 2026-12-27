// The Map's figures and row targets: a count says what its list holds, and a
// row opens the thing it names. Forms (map-units.js) counts pages from the
// coding, and Agents (map-skills.js) opens an inline reader's skill at the
// block docs/agents.csv quotes. Real Alpine under jsdom, through the fixture
// map-view.test.mjs mounts.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';
import createDOMPurify from 'dompurify';
import { makeWindow, repoRoot, captureAlpineErrors } from './bootstrap.mjs';
import { mountMap } from './map-fixture.mjs';
import { parseCsv } from '../build/registries-load.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body><div id="map" x-data="map()"></div></body></html>' });
const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
captureAlpineErrors(Alpine);
window.Alpine = Alpine;
window.DOMPurify = createDOMPurify(window);
window.marked = marked;
const { data } = await mountMap(window, Alpine);
const read = p => readFileSync(path.join(repoRoot, p), 'utf8');

const forms = () => {
  data.formJob = '';
  data.formsReg = {
    readme: { jobs: { follow: { forms: 'the branch; an inbox' } }, inbox: 'An **inbox**',
      answers: { approval: { reader: 'authorizes', form: 'a', lands: 'b' }, inspection: { reader: 'notes each output', form: 'c', lands: 'd' } } },
    subjects: [{ key: 'branch', label: 'Branch', gloss: 'a `git` branch' }, { key: 'program', label: 'Program', gloss: 'p' }, { key: 'topic', label: 'Topic', gloss: 't' }],
  };
  data.patReg = {
    codes: [{ axis: 'answer', code: 'approval', name: 'Approval' }, { axis: 'answer', code: 'questionnaire', name: 'Questionnaire' },
      { axis: 'job', code: 'respond', name: 'Respond' }, { axis: 'job', code: 'follow', name: 'Follow' }, { axis: 'job', code: 'read', name: 'Read' }],
    rows: [
      { unit: 'a', job: 'respond', answer: 'approval', form: '' },
      { unit: 'b', job: 'follow', answer: '', form: 'program?' },
      { unit: 'c', job: 'follow', answer: '', form: 'branch' },
      { unit: 'd', job: 'respond', answer: '', form: 'inspection?' },
      { unit: 'e', job: 'follow;read', answer: '', form: 'no-such-form?' },
    ].map(r => ({ label: r.unit, app_ring: '', frameList: [], ...r })),
  };
  return id => data.formRows.find(r => r.id === id);
};

test('Forms lists forms only: every answer the codes or the README name, and every subject', () => {
  const row = forms();
  assert.deepEqual([...data.formRows].map(r => r.id),
    ['answer:approval', 'answer:questionnaire', 'answer:inspection', 'subject:branch', 'subject:program', 'subject:topic', 'inbox'].sort((a, b) => !row(a).all.length - !row(b).all.length), 'those no page is coded for last');
  assert.equal(row('subject:program').units.length, 1, 'a type marked ? is still its subject');
  assert.equal(row('answer:inspection').units.length, 1, 'an answer only the README names finds its page');
  assert.ok(row('answer:inspection').named && !row('answer:questionnaire').named);
  assert.match(data.formCard(row('subject:branch')), /<code[^>]*>git<\/code>/, 'a gloss renders its Markdown');
});

test('a Forms job chip counts the pages it leaves, and leaves only forms that have one', () => {
  forms();
  const n = Object.fromEntries([...data.formJobs].map(j => [j.code, j.n]));
  assert.deepEqual(n, { respond: 2, follow: 2, read: 0 }, 'a page with no form is not counted');
  for (const job of ['respond', 'follow']) {
    data.formJob = job;
    assert.equal(data.formTally.pages, n[job], job + ': the head agrees with the chip');
    assert.ok(data.formRows.length && data.formRows.every(r => r.units.length), job + ': no empty row');
    assert.equal([...data.formJobs].find(j => j.code === job).n, n[job], job + ': the chip holds still when picked');
  }
  data.formJob = '';
});

test('every inline agent opens its skill at the block its anchor quotes', () => {
  const inline = parseCsv(read('docs/agents.csv')).filter(r => r.anchor);
  assert.ok(inline.length > 5);
  for (const r of inline) {
    const doc = window.document.createElement('div');
    doc.innerHTML = marked.parse(read(r.path));
    data.harnessAnchor(doc, r.anchor);
    const hit = doc.querySelector('.bg-primary\\/10');
    assert.ok(hit, `${r.id}: "${r.anchor}" marks no block of ${r.path}`);
  }
});

test('an agent two repositories declare names its twin, and one alone does not', () => {
  const old = data.estateAgents, sel = data.agentSel;
  try {
    data.estateAgents = [
      { repo: 'o/one', short: 'one', agents: [{ name: 'critic', repo: 'o/one', about: 'x', model: 'opus' }, { name: 'solo', repo: 'o/one', about: '', model: '' }] },
      { repo: 'o/two', short: 'two', agents: [{ name: 'critic', repo: 'o/two', about: 'y', model: 'sonnet' }] },
    ];
    data.agentSel = 'estate:o/one:critic';
    const it = (repo, name) => ({ id: `estate:${repo}:${name}`, repo, name });
    assert.deepEqual([...data.agentTwins(it('o/one', 'critic'))].map(t => t.repo), ['o/two']);
    assert.equal(data.agentTwins(it('o/one', 'solo')).length, 0);
    assert.ok(data.agentTwin(it('o/two', 'critic')));
    assert.ok(!data.agentTwin(it('o/one', 'critic')) && !data.agentTwin(it('o/one', 'solo')));
  } finally { data.estateAgents = old; data.agentSel = sel; }
});
