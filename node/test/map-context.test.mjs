// The Map view's Context tab (Harness > Context): the source table, the questions
// over it, the inspector, and the addresses Context reads and writes. Split from
// map-view.test.mjs on 2026-12-01 so the two run at once; the shared stub and
// mount are in map-fixture.mjs. Each test mounts its own map() component, so this
// window has no #map of its own.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, tick, repoRoot, captureAlpineErrors } from './bootstrap.mjs';
import { mountMap } from './map-fixture.mjs';
import { mapScope } from './map-source.mjs';

const { window } = makeWindow();

const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
captureAlpineErrors(Alpine);
window.Alpine = Alpine;
await mountMap(window, Alpine);

const rowsOf = p => window.Csv.rows(readFileSync(path.join(repoRoot, 'docs', p), 'utf8'));

test('Context opens under Harness and derives question membership from the public inventory', async () => {
  window.__app = { mapTab: 'context', goMapTab: () => {} };
  const el = window.document.createElement('div');
  el.setAttribute('x-data', 'map()');
  window.document.body.appendChild(el);
  Alpine.initTree(el);
  await tick(3);
  const state = await mapScope(el, Alpine, tick);
  assert.equal(state.displayTab, 'harness', 'Context is a Harness subview, still addressed as ?tab=context');
  assert.ok(state.ctxReg, 'the public registry loaded on the deep link');
  const rows = rowsOf('context-sources.csv');
  assert.equal(state.ctxReg.rows.length, rows.length, 'every public row is in the model');

  assert.equal(state.ctxAll.filter(r => r.circle === 'account').length, 0);
  assert.equal(state.ctxSourceTable.length, rows.length, 'the table projects the complete loaded inventory');
  assert.match(el.textContent, /private sources need a token/);

  // Overlap membership is derived from the rows, never authored on the topic.
  const ask = state.ctxQuestions.find(o => o.topic === 'askuserquestion');
  assert.ok(ask && ask.rows.length >= 2, 'the AskUserQuestion ban is spoken to by more than one source');
  assert.ok(ask.rows.every(r => r.topicList.includes('askuserquestion')));
  assert.equal(state.ctxQuestion, null, 'with no question picked the table holds every source');
  assert.equal(state.ctxGroupedSources.length, rows.length);
  state.openCtxDeliveryTopic('askuserquestion');
  assert.equal(state.ctxQuestion.topic, 'askuserquestion');
  assert.equal(state.ctxGroupedSources.length, ask.rows.length);
  state.ctxTopic = '';

  // The tally joins by key, and "not measured" never reads as zero.
  const wt = state.ctxReg.rows.find(r => r.tally === 'startup:web-tools/CLAUDE.md');
  assert.equal(state.ctxUsage(wt).sessions, null, 'no cache, no count');
  state.docStartup = { 'web-tools/CLAUDE.md': { path: 'web-tools/CLAUDE.md', sessions: 12, receipt: 0, reconstructed: 12, last: '2026-09-27T00:00:00Z' },
                       'stray/CLAUDE.md': { path: 'stray/CLAUDE.md', sessions: 3, receipt: 0, reconstructed: 3, last: '2026-09-20T00:00:00Z' } };
  assert.equal(state.ctxUsageLabel(state.ctxUsage(wt)), '12 sessions');
  const measured = state.ctxMeasuredStartup;
  assert.equal(measured[0].row.id, 'wt-claude', 'a tallied file joins its registry row');
  assert.equal(measured.find(m => m.path === 'stray/CLAUDE.md').row, null, 'an unclaimed file is flagged, not dropped');

  const section = el.querySelector('section[x-show="mapTab===\'context\'"]');
  assert.ok(section, 'the Context section exists');
  assert.equal(section.querySelector('iframe'), null, 'the old embedded page is gone');
  window.__app = undefined;
});

async function contextState(query = '') {
  window.history.replaceState({}, '', '?view=map&tab=context' + query);
  // The shell owns the address; this one records what Context hands it.
  window.__app = { mapTab: 'context', mapCtx: {}, goMapTab: () => {}, setMapCtx(spec) { this.mapCtx = spec; } };
  const host = window.document.createElement('div');
  host.setAttribute('x-data', 'map()');
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  return { state: await mapScope(host, Alpine, tick), host, close() {
    Alpine.destroyTree(host); host.remove(); window.__app = undefined;
    window.history.replaceState({}, '', '/');
  } };
}

test('The source table uses every registry source, including later additions and the legacy private schema', async () => {
  const { state, host, close } = await contextState();
  try {
    assert.deepEqual([...state.ctxSpectraMechanisms.map(m => m.id)], [...state.ctxAll.map(r => r.id)]);
    const r = state.ctxReg.rows.find(r => r.id === 'plugin-default');
    r.item = 'Updated skill title'; r.gloss = 'A changed registry description';
    state.ctxPrivate = [state.ctxRow({ id: 'private-preferences', item: 'Private preferences', circle: 'account',
      arrives: 'instructions', when: 'start', reach: 'every', evidence: 'none', topics: 'writing-rules',
      defined_in: 'Account settings', status: 'current', gloss: 'Private registry fixture' }, 'test/private')];
    const skill = state.ctxSpectraMechanisms.find(m => m.id === r.id);
    assert.equal(skill.title, r.item); assert.equal(skill.gloss, r.gloss);
    const legacy = state.ctxSpectraMechanisms.find(m => m.id === 'private-preferences');
    assert.equal(legacy.env, 'claude');
    assert.equal(state.ctxRoleLabel(legacy.source.role), 'Role not classified');
    // The labels are the vocabulary's, not a copy kept in the component.
    await state.loadPropsReg();
    const vocab = (property, value) => state.propsReg.vocab.find(x => x.registry === 'context-sources'
      && x.property === property && x.value === value).label;
    assert.equal(state.ctxRoleLabel('automation'), vocab('role', 'automation'));
    assert.deepEqual([...state.ctxSourceTable.map(m => m.id)].sort(), [...state.ctxAll.map(r => r.id)].sort());
    assert.ok(state.ctxQuestions.find(t => t.topic === 'writing-rules').rows.some(r => r.id === legacy.id));
    await tick(2);
    assert.equal(host.querySelectorAll('[data-context-source-row]').length, state.ctxAll.length);
    assert.equal(host.querySelector('[data-context-matrix]'), null);
    await state.showCtxTip(legacy.id, host.querySelector('[data-context-source="' + legacy.id + '"]'), true);
    await tick(2);
    const panel = host.querySelector('[data-context-inspector]');
    assert.equal(window.__app.mapCtx.ctxsource, legacy.id, 'a pinned panel is the source the address names');
    // Each property is drawn as its whole scale, the source's own value lit.
    const lit = key => [...panel.querySelectorAll('[data-context-scale="' + key + '"] [aria-current="true"]')].map(e => e.textContent);
    assert.deepEqual(lit('evidence'), [vocab('evidence', 'none')]);
    assert.equal(panel.querySelectorAll('[data-context-scale="evidence"] .rounded').length,
      state.propsReg.vocab.filter(x => x.registry === 'context-sources' && x.property === 'evidence').length, 'the other evidence values are drawn unlit');
    assert.deepEqual(lit('circle'), ['claude.ai account']);
    assert.deepEqual(lit('discretion'), [], 'an unclassified source lights nothing rather than a guess');
    assert.equal(panel.querySelector('[data-context-scale="sessions"]'), null, 'a source with no tally key has no sessions row');
    assert.doesNotMatch(panel.textContent, /tokens|Footprint/);
    state.closeCtxTip();
    assert.equal(window.__app.mapCtx.ctxsource, '', 'closing a pinned panel clears the address');
  } finally { close(); }
});

test('A question filters the one source table, and clearing it restores the complete inventory', async () => {
  const { state, close } = await contextState();
  try {
    const count = state.ctxSourceTable.length;
    assert.equal(state.ctxQuestion, null, 'an address with no question lands on every source');
    assert.equal(state.ctxGroupedSources.length, count);
    state.selectCtxSource('wt-claude');
    state.setCtxAssistant('gemini');
    assert.equal(state.ctxSpectraActive, null, 'empty results have no unrelated selection');
    state.openCtxDeliveryTopic('askuserquestion');
    assert.equal(state.ctxSpectraEnv, 'all');
    assert.equal(state.ctxSourceTable.length, count, 'the underlying inventory remains complete');
    const members = state.ctxAll.filter(r => r.topicList.includes('askuserquestion'));
    assert.deepEqual([...state.ctxSpectraVisible.filter(m => m.topics.includes('askuserquestion')).map(m => m.id)], [...members.map(r => r.id)]);
    assert.deepEqual([...state.ctxGroupedSources.map(m => m.id)].sort(), [...members.map(r => r.id)].sort());
    assert.equal(state.ctxSpectraActive, null, 'picking a question does not select an arbitrary source');
    state.selectCtxSource(members[0].id);
    const id = state.ctxSpectraActive.id;
    const address = window.__app.mapCtx;
    assert.equal(address.ctxtopic, 'askuserquestion'); assert.equal(address.ctxsource, id);
    assert.equal(address.ctxlens, '', 'the retired grouping key is cleared from the address');
    state.openCtxDeliveryTopic('askuserquestion');
    assert.equal(state.ctxQuestion, null, 'picking the picked question again clears the filter');
    assert.equal(state.ctxGroupedSources.length, count);
    assert.equal(state.ctxSpectraActive.id, id, 'clearing the filter preserves the selection');
    state.openCtxDeliveryTopic('askuserquestion', true);
    state.openCtxDeliveryTopic('askuserquestion', true);
    assert.equal(state.ctxQuestion.topic, 'askuserquestion', 'a forced pick never toggles off');
    const outsider = state.ctxAll.find(r => !r.topicList.includes('askuserquestion'));
    state.selectCtxSource(outsider.id);
    assert.equal(state.ctxQuestion, null, 'a source outside the question drops the filter so its row stays in the table');
    assert.equal(state.ctxSpectraActive.id, outsider.id);
  } finally { close(); }
});

test('Retired grouping addresses land on the one table', async () => {
  for (const lens of ['sources', 'circles', 'when', 'delivery', 'overlaps']) {
    const { state, close } = await contextState('&ctxlens=' + lens);
    try {
      assert.equal(state.ctxQuestion, null, lens + ': no question is picked');
      assert.equal(state.ctxGroupedSources.length, state.ctxSourceTable.length, lens + ': every source is listed');
    } finally { close(); }
  }
});

test('Question paths separate a request from its material and never turn shared topics into arrows', async () => {
  const { state, host, close } = await contextState('&ctxtopic=conventions-delivery');
  try {
    const paths = [...state.ctxQuestionPaths], prompt = paths.find(p => p.kind === 'prompts'), reading = paths.find(p => p.from.id === 'plugin-default');
    assert.ok(paths.indexOf(prompt) < paths.indexOf(reading), 'a request comes before what it leads to');
    assert.equal(prompt.from.id, 'hook-invoke-default');
    assert.equal(prompt.triggers[0].event, 'SessionStart');
    assert.ok(prompt.triggers.some(t => /compact/.test(t.matcher)), 'it fires again after a compaction');
    assert.equal(reading.kind, 'asks to read');
    assert.deepEqual([...reading.targets.map(r => r.id)].sort(),
      [...rowsOf('context-links.csv')].filter(l => l.from === 'plugin-default' && l.kind === reading.kind).map(l => l.to).sort());
    assert.ok(reading.targets.length > 1, 'one path holds every document it asks for');
    assert.ok(state.ctxGroupedSources.some(r => r.id === 'wt-claude'), 'related instructions remain in the table without an invented delivery edge');
    state.skillUses = { default: { sessions: 7 } };
    assert.equal(state.ctxMeasurement(reading.targets[0]), 'No joined tally', 'a skill invocation does not prove a document was read');
    await tick(2);
    host.querySelector('[data-context-path-source="plugin-writing"]').click();
    await tick(2);
    assert.equal(state.ctxSpectraActive.id, 'plugin-writing');
    assert.equal(window.__app.mapCtx.ctxsource, 'plugin-writing');
    state.openCtxDeliveryTopic('askuserquestion');
    assert.equal(state.ctxQuestionPaths.length, 0, 'a shared topic supplies no causal edges');
    assert.equal(state.ctxGroupedSources.length, state.ctxQuestion.rows.length);
    state.openCtxDeliveryTopic('repo-hooks');
    const before = state.ctxQuestionPaths[0].triggers.length;
    state.ctxReg.hooks.TestEvent = [{ matcher: 'a second trigger', hooks: [{ command: 'bash /plugin/hooks/session-dispatch.sh' }] }];
    assert.equal(state.ctxQuestionPaths[0].triggers.length, before + 1, 'every registration condition survives');
  } finally { close(); }
});

test('Every question is listed above one detail and the shared table, with no Context subtab row', async () => {
  const { state, host, close } = await contextState();
  try {
    const workspace = host.querySelector('[data-context-workspace]');
    assert.equal(workspace.querySelector('[data-slot="frame:subtabs"]'), null);
    assert.equal(workspace.querySelector('[role="tablist"]'), null);
    assert.equal(workspace.querySelector('select[aria-label="Context question"]'), null);
    assert.equal(workspace.querySelectorAll('[data-context-question]').length, state.ctxQuestions.length);
    workspace.querySelector('[data-context-question="house-style"]').click();
    await tick(3);
    assert.equal(state.ctxQuestion.topic, 'house-style');
    assert.equal(workspace.querySelectorAll('[data-context-question-detail]').length, 1);
    assert.equal(workspace.querySelectorAll('[data-context-table]').length, 1);
    const topic = rowsOf('context-topics.csv').find(t => t.topic === 'house-style'), detail = workspace.querySelector('[data-context-question-detail]').textContent;
    for (const k of ['label', 'verdict', 'gloss']) assert.ok(detail.includes(topic[k]), 'its ' + k);
    assert.equal(window.document.activeElement, workspace.querySelector('[data-context-question-heading]'));
    assert.equal(workspace.querySelectorAll('[data-context-source-row]').length, state.ctxQuestion.rows.length);
    assert.equal(workspace.querySelectorAll('[data-context-show-all]').length, 1);
    workspace.querySelector('[data-context-source="plugin-skill-list"]').click();
    await tick(3);
    assert.equal(state.ctxSpectraActive.id, 'plugin-skill-list');
    assert.equal(host.querySelectorAll('[data-context-inspector]').length, 1, 'a click pins the source panel');
    assert.equal(workspace.querySelectorAll('[data-context-source-row]').length, state.ctxQuestion.rows.length, 'a panel never changes the table');
    workspace.querySelector('[data-context-question="house-style"]').click();
    await tick(3);
    assert.equal(state.ctxQuestion, null, 'picking the picked question again shows every source');
    assert.equal(workspace.querySelectorAll('[data-context-source-row]').length, state.ctxAll.length);
    assert.equal(workspace.querySelectorAll('[data-context-question-detail]').length, 0);
  } finally { close(); }
});

test('Usage sorting keeps missing measurements distinct from zero and retains unclaimed session records', async () => {
  const { state, host, close } = await contextState('&ctxlens=measured');
  try {
    assert.equal(state.ctxQuestion, null, 'an old Measured address opens the whole table');
    assert.equal(state.ctxSort, 'usage');
    const row = id => state.ctxAll.find(r => r.id === id);
    assert.equal(state.ctxUsage(row('plugin-default')).sessions, null);
    state.docStartup = {
      'web-tools/CLAUDE.md': { path: 'web-tools/CLAUDE.md', sessions: 12, receipt: 5, reconstructed: 7, last: '2026-10-01' },
      'stray/CLAUDE.md': { path: 'stray/CLAUDE.md', sessions: 3, reconstructed: 3, last: '2026-09-30' },
    };
    state.skillUses = Object.fromEntries(Array.from({ length: 27 }, (_, i) =>
      ['outside-' + i, { path: 'outside-' + i, sessions: i + 1, last: '2026-10-01' }]));
    state.skillUses.default = { path: 'default', sessions: 7, last: '2026-10-01' };
    state.skillsReg = [{ name: 'default' }];
    assert.equal(state.ctxSourceTable[0].id, 'wt-claude');
    assert.equal(state.ctxSourceTable[1].id, 'plugin-default');
    assert.equal(state.ctxUsage(row('wt-claude')).basis, 'At session start');
    assert.equal(state.ctxUsage(row('plugin-default')).basis, 'Skill invoked');
    assert.equal(state.ctxUsage(row('plugin-writing')).sessions, null, 'invoking default is not evidence of reading its documents');
    const startup = state.docStartup['web-tools/CLAUDE.md'];
    delete state.docStartup['web-tools/CLAUDE.md'];
    assert.equal(state.ctxUsage(row('wt-claude')).sessions, 0, 'an absent entry in a loaded tally is a measured zero');
    const firstUnknown = state.ctxSourceTable.findIndex(m => m.usage.sessions === null);
    assert.ok(state.ctxSourceTable.slice(0, firstUnknown).every(m => m.usage.sessions >= 0));
    assert.ok(state.ctxSourceTable.slice(firstUnknown).every(m => m.usage.sessions === null));
    state.docStartup['web-tools/CLAUDE.md'] = startup;
    assert.equal(state.ctxMeasuredSkills.length, 28, 'records beyond the old 24-row limit remain available');
    assert.equal(state.ctxMeasuredStartup.find(m => m.path === 'stray/CLAUDE.md').row, null);
    await tick(2);
    const records = host.querySelector('[data-context-session-records]');
    assert.match(records.textContent, /stray\/CLAUDE.md/);
    assert.match(records.textContent, /outside-0/);
    assert.match(records.textContent, /5 receipt · 7 reconstructed/);
    state.selectCtxSource('plugin-default');
    state.setCtxSort('name');
    state.setCtxSort('usage');
    assert.equal(state.ctxSpectraActive.id, 'plugin-default');
    assert.equal(window.__app.mapCtx.ctxsort, 'usage');
    state.setCtxSort('when');
    assert.equal(window.__app.mapCtx.ctxsort, '', 'the default order writes nothing in the address');
    assert.equal(window.__app.mapCtx.ctxlens, '', 'the retired grouping key is never written');
  } finally { close(); }
});

test('Source panels close in place and never carry an unrelated selection into a question', async () => {
  const { state, host, close } = await contextState('&ctxlens=sources');
  try {
    assert.equal(state.ctxSpectraActive, null, 'the inventory opens with no panel');
    const count = state.ctxSourceTable.length;
    const button = host.querySelector('[data-context-source="session-messages"]');
    button.click();
    await tick(2);
    assert.equal(host.querySelectorAll('[data-context-inspector]').length, 1);
    assert.equal(window.__app.mapCtx.ctxsource, 'session-messages');
    button.click();
    await tick(2);
    assert.equal(host.querySelectorAll('[data-context-inspector]').length, 0, 'a second click closes the pinned panel');
    assert.equal(host.querySelectorAll('[data-context-source-row]').length, count);
    assert.equal(window.__app.mapCtx.ctxsource, '');
    state.selectCtxSource('session-messages');
    state.openCtxDeliveryTopic('conventions-delivery');
    assert.equal(state.ctxSpectraActive, null, 'a source with no matching topic is not shown as part of a question');
    state.selectCtxSource('env-setup');
    assert.equal(state.ctxQuestion, null, 'following a source outside the question drops the filter');
    assert.equal(state.ctxSpectraActive.id, 'env-setup');
  } finally { close(); }
});

test('Context connections navigate source identity and keep registration separate from delivery receipts', async () => {
  const { state, host, close } = await contextState('&ctxsource=plugin-default');
  try {
    await tick(2);
    assert.equal(state.ctxTip?.id, 'plugin-default', 'a ?ctxsource= address opens that source pinned');
    const prompts = state.ctxTipConnections.find(e => e.kind === 'prompts');
    assert.equal(prompts.from.id, 'hook-invoke-default');
    assert.equal(prompts.to.id, 'plugin-default');
    assert.equal(prompts.basis, 'skills/hooks/invoke-default.sh');
    await tick(2);
    [...host.querySelectorAll('[data-context-connections] button')].find(b => b.textContent === 'Conventions directive').click();
    await tick(2);
    assert.equal(state.ctxSpectraActive.id, prompts.from.id);
    assert.equal(state.ctxTip.id, prompts.from.id, 'a connection opens its source in the same panel');
    const registration = state.ctxTipConnections.find(e => e.kind === 'registers');
    assert.equal(registration.from.id, 'plugin-package');
    assert.equal(registration.basis, 'skills/hooks/hooks.json');
    assert.equal(state.ctxSpectraActive.source.evidence, 'receipt', 'a connection never rewrites the source evidence');
    let opened;
    state.openFileDeck = rows => { opened = rows[0].path; };
    state.openCtxConnectionBasis(registration);
    assert.equal(opened, 'skills/hooks/hooks.json');
    // New registrations are derived, including their actual matcher, without
    // needing another row in the curated connection table.
    state.ctxReg.rows.push(state.ctxRow({ id: 'new-hook', item: 'New hook', repo: 'mehrlander/web-tools',
      path: 'skills/hooks/new-hook.sh', circle: 'plugin', arrives: 'hook', discretion: 'reactive' }));
    state.ctxReg.hooks.TestEvent = [{ matcher: 'example', hooks: [{ command: 'bash /plugin/hooks/new-hook.sh' }] }];
    await state.showCtxTip('new-hook', host.querySelector('[data-context-source="plugin-default"]'), true);
    assert.equal(state.ctxTipConnections[0].from.id, 'plugin-package');
    assert.equal(state.ctxTipConnections[0].gloss, 'TestEvent: example');
    state.ctxReg.links.push({ from: 'missing', to: 'plugin-default', kind: 'prompts', gloss: 'Unavailable endpoint' });
    assert.ok(state.ctxConnections.every(e => e.from && e.to));
  } finally { close(); }
});

test('Context sources remain usable when connection files are unavailable or malformed', async () => {
  const { state, close } = await contextState('&ctxsource=plugin-default');
  const get = window.GH.prototype.get;
  try {
    const count = state.ctxAll.length;
    for (const failure of ['missing', 'malformed']) {
      window.GH.prototype.get = async function (name, ...args) {
        if (failure === 'missing' && name === 'docs/context-links.csv') throw new Error('Not found');
        if (failure === 'malformed' && name === 'skills/hooks/hooks.json') return { text: '{' };
        return get.call(this, name, ...args);
      };
      state.ctxReg = null;
      await state.loadContextReg();
      assert.equal(state.ctxAll.length, count);
      assert.equal(state.ctxSpectraActive.id, 'plugin-default');
      assert.equal(state.ctxErr, '');
      assert.match(state.ctxConnectionsErr, /unavailable/);
      assert.equal(state.ctxConnections.length, 0, 'an unavailable graph cannot leave partial connections behind');
    }
  } finally { window.GH.prototype.get = get; close(); }
});

test('Context ignores retired lens addresses, restores source/topic links and joins real measurements', async () => {
  const { state, host, close } = await contextState('&ctxlens=unknown&ctxtopic=conventions-delivery&ctxsource=plugin-default');
  try {
    assert.equal(state.ctxSpectraActive.id, 'plugin-default');
    assert.equal(state.ctxTopic, 'conventions-delivery');
    const source = state.ctxSpectraActive.source;
    state.skillUses = null;
    assert.equal(state.ctxMeasurement(source), 'Measurements not loaded');
    state.skillUses = { default: { sessions: 7 } };
    assert.equal(state.ctxUsageLabel(state.ctxUsage(source)), '7 sessions');
    let opened;
    state.openCtxDeck = row => { opened = row.id; };
    await tick(2);
    [...host.querySelectorAll('[data-context-inspector] button')].find(b => b.textContent === 'Read source').click();
    assert.equal(opened, 'plugin-default');
    const go = query => { window.history.replaceState({}, '', '?view=map&tab=context&' + query); Alpine.$data(host.querySelector('[data-map-part=context]')).addressed(Object.fromEntries(new URLSearchParams(query))); };
    go('ctxlens=spectra&ctxsource=wt-claude');
    assert.equal(state.ctxQuestion, null); assert.equal(state.ctxSpectraActive.id, 'wt-claude');
    assert.equal(state.ctxTopic, '');
    for (const [lens, sort] of [['overlaps', 'when'], ['measured', 'usage'],
      ['circles', 'when'], ['when', 'when'], ['unknown', 'when']]) {
      go('ctxlens=' + lens + '&ctxsort=invalid&ctxtopic=writing-rules&ctxsource=plugin-writing');
      assert.equal(state.ctxSort, sort, lens + ' sort');
      assert.equal(state.ctxSpectraActive.id, 'plugin-writing');
      assert.equal(state.ctxQuestion.topic, 'writing-rules');
    }
  } finally { close(); }
});

