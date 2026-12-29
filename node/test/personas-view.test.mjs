// The Personas view (lib/alpineComponents/personas.js, lib/kits/personas.js) mounted
// against a stub registry: a persona is listed once, a cabinet member's page has a tab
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
const agents = 'id,kind,team,path,icon,role\nportable:critic,definition,critic,skills/agents/critic.md,,Criticizes\n'
  + 'portable:closer,definition,panel,skills/agents/closer.md,i.svg,Closes\nx:reader,inline,,skills/x/SKILL.md,,Reads\n';
const config = { programs: [{ name: 'words', label: 'Words', emoji: '🖋️' }],
  standing: [{ name: 'hand', label: 'Hand', emoji: '📜', session: 'session_01Cast', page: 'personas/hand/role.md', context: [HUB + ':docs/house-policies.md'] }] };
const tree = ['hand/persona.json', 'hand/role.md', 'diderot/persona.json', 'README.md', 'sparks.md', 'sagan.md'];
const gh = fakeGH({
  files: { [HOME + ':personas/hand/persona.json']: JSON.stringify(hand), [HOME + ':personas/README.md']: readme,
    [HOME + ':personas/diderot/persona.json']: JSON.stringify({ name: 'diderot', label: 'Diderot', emoji: '🗄️', figure: 'An editor.' }),
    [HOME + ':personas/sparks.md']: '# Sparks\n\n## Sagan\n\n*Wonder, then the evidence.*\n\nSheet: [sagan.md](sagan.md)\n', [HUB + ':docs/agents.csv']: agents },
  answers: { 'GET git/trees/main:personas': { tree: tree.map(path => ({ type: 'blob', path })) } },
});
const { window } = makeWindow({ url: 'https://localhost/web-tools/app/' });
Object.assign(window, { TOKEN: 't', GH: gh.GH, gh: { load: async (p) => runLib(window, 'lib/' + p) } });
const Alpine = await startAlpine(window, ['lib/alpine-bundle.js', 'lib/kits/csv.js', 'lib/kits/repo-address.js', 'lib/kits/programs.js', 'lib/alpineComponents/personas.js']);
const app = window.__app = Alpine.reactive({ personaName: '', personaTab: '', hasToken: () => true, estateConfigs: { [HOME]: config },
  goPersona(name, tab = '') { this.personaName = name; this.personaTab = tab; } });
const { el, data: view } = await mount(window, 'personas()');
view.mountFile = (at, box) => { const d = window.document.createElement('div'); d.dataset.personaFile = at; box.append(d); };
await view.load();
await until(() => el.querySelector('[data-persona-row]'), 'the list');
const names = (key) => [...el.querySelectorAll(`[data-persona-group="${key}"] [data-persona-row]`)].map(b => b.dataset.personaRow);

test('a persona is listed once, in the group its record puts it in', () => {
  assert.deepEqual(names('cabinet'), ['diderot', 'hand']);
  assert.deepEqual(names('voices'), ['sagan'], 'the sheet Hand names is on Hand\'s page');
  assert.deepEqual(names('lenses'), ['huff']);
  assert.deepEqual(names('agents'), ['closer'], 'the subagent Hand names is on Hand\'s page, and an inline one has no document');
  assert.match(el.querySelector('[data-persona-row="sagan"]').textContent, /Wonder, then the evidence\./);
});

test('a cabinet member opens on its role, with a tab for each record it has', async () => {
  el.querySelector('[data-persona-row="hand"]').click();
  await until(() => el.querySelector('[data-persona-file]'), 'the role page');
  assert.equal(app.personaName, 'hand');
  assert.deepEqual([...el.querySelectorAll('[data-persona-tab]')].map(b => b.dataset.personaTab), ['role', 'resources', 'sheet', 'agent'], 'no memory tab without the file');
  assert.equal(el.querySelector('[data-persona-file]').dataset.personaFile, HOME + ':personas/hand/role.md');
  assert.equal(el.querySelector('[data-persona-session]').getAttribute('href'), 'https://claude.ai/code/session_01Cast');
  assert.match(el.querySelector('[data-persona-program="words"]').textContent, /Words/);
  el.querySelector('[data-persona-tab="resources"]').click();
  await until(() => view.tab === 'resources', 'the resources');
  const [first, second] = view.p.resources;
  assert.deepEqual([first.label, first.reloads, second.label, second.reloads], ['house-policies', true, 'facets', false]);
});

test('an unknown tab is drawn as the first, and an unknown name says so', async () => {
  app.goPersona('sagan', 'nope');
  await until(() => el.querySelector('[data-persona-file]')?.dataset.personaFile === HOME + ':personas/sagan.md', 'the sheet');
  app.goPersona('nobody');
  await until(() => !view.p, 'no persona');
  assert.match(el.textContent, /No persona has this name\./);
});

test('a record that cannot be read is named, and the rest still show', async () => {
  gh.files[HOME + ':personas/sparks.md'] = 500;
  await view.load('refresh');
  await until(() => view.left, 'the note');
  assert.match(view.left, /^Not read: personas\/sparks\.md$/);
  assert.deepEqual([...view.groups.map(g => g.key)], ['cabinet', 'voices', 'lenses', 'agents']);
});
