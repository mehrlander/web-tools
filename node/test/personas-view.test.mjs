// The Personas view (lib/alpineComponents/personas.js, lib/kits/personas.js) mounted
// against a stub registry: a persona is listed once, a pick shows its card without
// leaving the list, a program's session has its charter, resources and memory, a cabinet member's page has a tab
// for each file its folder holds, and a file that cannot be read is named.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, startAlpine, runLib, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const HOME = 'mehrlander/web-tools-private', HUB = 'mehrlander/web-tools';
const hand = { name: 'hand', motto: 'Rules and reason.', figure: 'Learned Hand (1872 to 1961), American federal judge.', programs: ['words'],
  sheet: HOME + ':personas/orwell.md', agent: 'portable:critic',
  resources: [{ at: HUB + ':docs/house-policies.md', for: 'the policies' }, { at: HUB + ':skills/facets/SKILL.md', for: 'the procedure' }] };
const readme = ['## Roster', '| Group | First | Second |', '| --- | --- | --- |', '| Scrutinize | [George Orwell](orwell.md) | [Carl Sagan](sagan.md) |',
  '### Data display', '| Persona | Sheet | Best for |', '| --- | --- | --- |', '| Darrell Huff | [huff.md](huff.md) | Misleading charts |'].join('\n');
const agents = 'id,kind,team,path,icon,role,model,tools,preloads,called_by\nportable:critic,definition,critic,skills/agents/critic.md,,Criticizes,sonnet,Read;Grep;Glob,portable:facets,review-panel\n'
  + 'portable:closer,definition,panel,skills/agents/closer.md,i.svg,Closes\nx:reader,inline,,skills/x/SKILL.md,,Reads\n';
const config = { programs: [{ name: 'words', label: 'Words', emoji: '🖋️', session: 'session_01Words', scope: 'the words', context: ['facets', HOME + ':programs/words/memory.json'] },
    { name: 'idle', label: 'Idle' }],
  standing: [{ name: 'hand', label: 'Hand', emoji: '📜', session: 'session_01Cast', page: 'personas/hand/role.md', context: [HUB + ':docs/house-policies.md'] }] };
const tree = ['hand/persona.json', 'hand/role.md', 'diderot/persona.json', 'README.md', 'sparks.md', 'sagan.md'];
const gh = fakeGH({
  files: { [HOME + ':personas/hand/persona.json']: JSON.stringify(hand), [HOME + ':personas/README.md']: readme,
    [HOME + ':personas/diderot/persona.json']: JSON.stringify({ name: 'diderot', label: 'Diderot', emoji: '🗄️', figure: 'An editor.' }),
    [HOME + ':personas/sparks.md']: '# Sparks\n\n## Sagan\n\n*Wonder, then the evidence.*\n\nSheet: [sagan.md](sagan.md)\n', [HOME + ':personas/short-names.csv']: 'persona,short\nsagan,Carl\n', [HUB + ':docs/agents.csv']: agents,
    [HUB + ':skills/agents/critic.md']: '---\ndescription: Criticizes. Use when reviewing.\n---\n# Review', [HUB + ':skills/agents/closer.md']: '# Close',
    ...Object.fromEntries(['personas/hand/role.md', 'personas/sagan.md', 'programs/words/README.md'].map(p => [HOME + ':' + p, '# A document'])),
    [HOME + ':programs/words/memory.json']: JSON.stringify({ insights: [], owner: [{ id: 'a1', text: 'Likes `short` rows.', seen: ['2026-12-24'] }], mistakes: [] }) },
  answers: { 'GET git/trees/main:personas': { tree: tree.map(path => ({ type: 'blob', path })) } },
});
const { window } = makeWindow({ url: 'https://localhost/web-tools/app/' });
Object.assign(window, { TOKEN: 't', GH: gh.GH, // No strip: the kit then draws the picked card alone, which jsdom can lay out.
  gh: { load: async (p) => p === 'kits/swipe-deck.js' || runLib(window, 'lib/' + p) } });
const Alpine = await startAlpine(window, ['lib/alpine-bundle.js', 'lib/kits/csv.js', 'lib/kits/repo-address.js', 'lib/kits/programs.js', 'lib/kits/source-peek.js', 'lib/kits/map-ui.js', 'lib/alpineComponents/personas.js']);
Alpine.data('viewer', () => ({}));
const app = window.__app = Alpine.reactive({ peersOf: {}, personaName: '', personaItem: '', personaGroup: '', personaTab: '', hasToken: () => true, estateConfigs: { [HOME]: config },
  goPersona(name, tab = '') { this.personaName = name; this.personaTab = tab; },
  goPersonas(item) { if (item) this.personaItem = item; this.personaName = ''; }, setPersonaItem(name) { this.personaItem = name; }, setPersonaGroup(key) { this.personaGroup = key; } });
const { el, data: view } = await mount(window, 'personas()');
await view.load();
await until(() => el.querySelector('[data-persona-row]'), 'the list');
const names = (key) => [...el.querySelectorAll(`[data-persona-group="${key}"] [data-persona-row]`)].map(b => b.dataset.personaRow);

test('the sidebar uses four short group names and leaves the full labels in the directory', () => {
  const groups = [...window.MapUi.personaGroups].filter(g => g.shortcut);
  assert.deepEqual(groups.map(g => g.shortcut), ['Sessions', 'Voices', 'Lenses', 'Subagents']);
  assert.deepEqual(groups.map(g => g.key), ['programs', 'voices', 'lenses', 'agents']);
  for (const g of groups) assert.ok(el.querySelector(`[data-persona-filter="${g.key}"]`).textContent.includes(g.label));
});

test('a persona is listed once, in the group its record puts it in', () => {
  assert.deepEqual(names('cabinet'), ['diderot', 'hand']);
  assert.deepEqual(names('voices'), ['sagan'], 'the sheet Hand names is on Hand\'s page');
  assert.deepEqual(names('lenses'), ['huff']);
  assert.deepEqual(names('agents'), ['closer'], 'the subagent Hand names is on Hand\'s page, and an inline one has no document');
  assert.match(el.querySelector('[data-persona-group="agents"] h2').textContent, /Other subagents/);
  assert.match(el.querySelector('[data-persona-row="sagan"]').textContent, /Wonder, then the evidence\./);
});

test('a pill holds the list to one group, and an unknown group shows every one', async () => {
  const listed = () => [...el.querySelectorAll('[data-persona-row]')].map(b => b.dataset.personaRow);
  const every = listed();
  assert.deepEqual([...el.querySelectorAll('[data-persona-filter]')].map(b => b.dataset.personaFilter), ['', 'cabinet', 'programs', 'voices', 'lenses', 'agents']);
  el.querySelector('[data-persona-filter="cabinet"]').click();
  await until(() => listed().length === 2, 'the cabinet alone');
  assert.deepEqual([listed(), app.personaGroup, view.item], [['diderot', 'hand'], 'cabinet', 'diderot']);
  assert.equal(view.rowOf('sagan').name, 'sagan', 'a page outside the group still opens');
  app.personaGroup = 'nope';
  await until(() => listed().length === every.length, 'every group');
  app.setPersonaGroup('');
});

test('a header folds its group to a row of names, and a swipe folds or opens every group', async () => {
  const pills = (key) => [...el.querySelectorAll(`[data-persona-group="${key}"] [data-persona-pills] [data-persona-row]`)].map(b => b.dataset.personaRow);
  const fold = (key) => el.querySelector(`[data-persona-fold="${key}"]`), list = el.querySelector('[role="listbox"]');
  const open = () => [...el.querySelectorAll('[data-persona-fold]')].map(b => b.getAttribute('aria-expanded'));
  const drag = (on, from, to, down = 0) => {
    for (const [type, x, y] of [['touchstart', from, 0], ['touchmove', to, down], ['touchend', to, down]]) {
      const ev = new window.Event(type, { bubbles: true, cancelable: true }), at = [{ clientX: x, clientY: y }];
      on.dispatchEvent(Object.assign(ev, { touches: type === 'touchend' ? [] : at, changedTouches: at }));
    }
  };
  fold('cabinet').click();
  await until(() => pills('cabinet').length === 2, 'the cabinet as names');
  assert.deepEqual(names('cabinet'), ['diderot', 'hand'], 'each name is there once');
  assert.deepEqual(pills('voices'), [], 'the other groups stay open');
  el.querySelector('[data-persona-pills] [data-persona-row="hand"]').click();
  await until(() => app.personaItem === 'hand', 'a name picks its persona');
  el.querySelector('[data-persona-pills] [data-persona-row="hand"]').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  await until(() => app.personaItem === 'diderot', 'the left arrow steps to the name before');
  assert.equal(fold('cabinet').getAttribute('aria-expanded'), 'false', 'a pick leaves the group folded');
  assert.ok(list.hasAttribute('data-no-swipe'), 'the shell leaves the list its swipes');
  drag(fold('voices'), 300, 100);
  await until(() => open().every(v => v === 'false'), 'a leftward swipe folds every group');
  drag(fold('voices'), 100, 160, 200);
  assert.ok(view.allShut, 'a vertical scroll is no swipe');
  const strip = el.querySelector('[data-persona-pills]');
  Object.defineProperty(strip, 'scrollWidth', { value: 500 });
  strip.scrollLeft = 40; drag(strip, 100, 300);
  assert.ok(view.allShut, 'a scrolled row of names keeps a rightward drag');
  strip.scrollLeft = 0; drag(strip, 100, 300);
  await until(() => open().every(v => v === 'true'), 'from its start, the same drag opens every group');
  el.querySelector('[data-persona-filter=""]').click();
  await until(() => view.allShut, 'a press of All folds every group');
  await until(() => /Carl$/.test(el.querySelector('[data-persona-pills] [data-persona-row="sagan"]')?.textContent.trim()), 'a folded group shows the short name');
  app.setPersonaGroup('cabinet');
  await until(() => !list.hasAttribute('data-no-swipe') && el.querySelector('[data-persona-group="cabinet"] > [data-persona-row]'), 'one group alone is listed in full');
  assert.equal(el.querySelector('[data-persona-pills]'), null, 'with no names left behind it');
  app.setPersonaGroup(''); view.foldAll(false); app.setPersonaItem('');
  // The cards are rebuilt a tick after the rows, and their counter says when.
  await until(() => !el.querySelector('[data-persona-pills]') && el.querySelector('[data-ls="head"]').textContent.includes('/' + view.all.length), 'every group open again, and its cards');
});

test('the shell steps along the group a persona is listed in, or every persona where it is in none shown', () => {
  const peers = () => { const p = app.peersOf.personas(); return [[...p.list].map(r => r.name).join(), p.i]; };
  app.personaName = 'hand'; app.personaGroup = 'cabinet';
  assert.deepEqual(peers(), ['diderot,hand', 1]);
  app.personaName = 'sagan';
  assert.ok(peers()[0].split(',').length > 2 && peers()[1] >= 0);
  app.personaName = ''; app.personaGroup = '';
});

const card = () => el.querySelector('[data-ls="body"]');
test('a pick shows the persona under the list, and its card opens it as a page', async () => {
  await until(() => card()?.querySelector('[data-persona="diderot"]'), 'the first card');
  el.querySelector('[data-persona-row="words"]').click();
  await until(() => card().querySelector(`[data-persona-file="${HOME}:programs/words/README.md"]`), 'the charter');
  assert.deepEqual([app.personaItem, app.personaName], ['words', ''], 'the address keeps the list');
  assert.ok(el.querySelector('[data-persona-row="hand"]'), 'the list stays');
  assert.deepEqual(names('programs'), ['words'], 'a program with no session is not listed');
  const shown = card().querySelector('[data-persona="words"]');
  assert.deepEqual([...shown.querySelectorAll('[data-persona-tab]')].map(b => b.dataset.personaTab), ['role', 'resources', 'memory']);
  shown.querySelector('[data-persona-tab="memory"]').click();
  await until(() => shown.querySelector('[data-memory-entry="a1"]'), 'the memory');
  assert.match(shown.querySelector('[data-memory-list="owner"]').textContent, /The owner\s+Likes short rows\.\s+Dec 24/);
  assert.equal(shown.querySelectorAll('[data-memory-list]').length, 1, 'an empty list is left out');
  assert.equal(app.personaTab, '', 'a card\'s tab stays out of the address');
  assert.match(el.querySelector('[data-persona-open]').getAttribute('href'), /view=personas&persona=words$/);
  el.querySelector('[data-persona-open]').click();
  assert.equal(app.personaName, 'words', 'the page opens without a page load');
  assert.equal(app.personaTab, 'memory', 'the page keeps the open tab');
});

test('a cabinet member opens on its role, with a tab for each record it has', async () => {
  app.goPersona('hand');
  await until(() => el.querySelector('[data-at="persona-page"][data-persona="hand"] [data-persona-file]') && !el.querySelector('[data-persona-row]'), 'the role page');
  assert.equal(app.personaName, 'hand');
  assert.deepEqual([...el.querySelectorAll('[data-persona-tab]')].map(b => b.dataset.personaTab), ['role', 'resources', 'sheet', 'agent'], 'no memory tab without the file');
  assert.equal(el.querySelector('[data-persona-file]').dataset.personaFile, HOME + ':personas/hand/role.md');
  assert.equal(el.querySelector('[data-persona-session]').getAttribute('href'), 'https://claude.ai/code/session_01Cast');
  assert.match(el.querySelector('[data-persona-program="words"]').textContent, /Words/);
  el.querySelector('[data-persona-tab="resources"]').click();
  await until(() => app.personaTab === 'resources', 'the resources');
  const [first, second] = view.rowOf('hand').resources;
  assert.deepEqual([first.label, first.reloads, second.label, second.reloads], ['house-policies', true, 'facets', false]);
});

test('an unknown tab is drawn as the first, and an unknown name says so', async () => {
  app.goPersona('sagan', 'nope');
  await until(() => el.querySelector('[data-persona-file]')?.dataset.personaFile === HOME + ':personas/sagan.md', 'the sheet');
  app.goPersona('nobody');
  await until(() => el.querySelector('[data-persona="nobody"]'), 'no persona');
  assert.match(el.textContent, /No persona has this name\./);
});

test('Subagents includes the cabinet definitions and opens the same profile on its agent tab', async () => {
  app.goPersonas('hand');
  app.setPersonaGroup('agents');
  await until(() => card()?.querySelector('[data-persona="hand"] [data-persona-agent]'), 'agent information');
  assert.deepEqual(names('agents'), ['closer', 'hand']);
  assert.equal(view.all.filter(r => r.name === 'hand').length, 1);
  const facts = card().querySelector('[data-persona-agent]');
  assert.match(facts.textContent, /sonnet/);
  assert.match(facts.textContent, /read only/);
  assert.deepEqual([...facts.querySelectorAll('[data-persona-skill]')].map(a => a.dataset.personaSkill), ['facets', 'review-panel']);
  assert.equal(new URL(facts.querySelector('[data-show-agent]').href).searchParams.get('agent'), 'portable:critic');
  el.querySelector('[data-persona-open="hand"]').click();
  assert.deepEqual([app.personaName, app.personaTab], ['hand', 'agent']);
  app.goPersona('critic', 'agent');
  await until(() => el.querySelector('[data-persona="critic"] [data-persona-tab="agent"]'), 'agent name resolves to the cabinet profile');
  await until(() => /when reviewing/.test(el.querySelector('[data-persona-agent]')?.textContent), 'the same guidance as Harness');
  assert.equal(view.rowOf('critic').name, 'hand');
  el.querySelector('[aria-label="All personas"]').click();
  assert.equal(app.personaItem, 'hand', 'the list selects the canonical name');
  app.setPersonaGroup('');
});

test('a record that cannot be read is named, and the rest still show', async () => {
  gh.files[HOME + ':personas/sparks.md'] = 500;
  await view.load('refresh');
  await until(() => view.left, 'the note');
  assert.match(view.left, /^Not read: personas\/sparks\.md$/);
  assert.deepEqual([...view.groups.map(g => g.key)], ['cabinet', 'programs', 'voices', 'lenses', 'agents']);
});
