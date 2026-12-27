// Each of these Map tabs reads several files. A case fails one and asks what a
// reader is told, or moves something under a tab and asks what it draws.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, readerSees, runLib, tick, until } from './bootstrap.mjs';
import { committed, HUB, mapPage, REGISTRY } from './map-page.mjs';
import { py } from './python.mjs';

const ME = 'mehrlander', at = (repo, p) => ME + '/' + repo + ':' + p;
const { window, gh, shown, open, Alpine } = await mapPage({ answers: {
  'actions/workflows/*/runs': { workflow_runs: [{ created_at: '2026-12-20T09:00:00Z', event: 'schedule', conclusion: 'success' }] },
} });
const { document } = window;
// Patterns dates its markup check by the commits instances.csv names.
gh.answers['commits/*'] = { commit: { committer: { date: '2026-10-02T00:00:00Z' } } };
const configs = repos => ({ [REGISTRY + ':state/configs.json']: { repos: Object.fromEntries(Object.entries(repos).map(([r, config]) => [ME + '/' + r, { config: { estate: true, ...config } }])) } });
const plain = x => JSON.parse(JSON.stringify(x));
const UI = ['dimensions', 'codes', 'units', 'coded', 'parts', 'instances'].map(n => 'data/ui-units/' + n + '.csv');
const words = el => el?.textContent.replace(/\s+/g, ' ').trim();

// ── Tests ──────────────────────────────────────────────────────────────────
const TESTS = { ...committed('docs/tests-authored.csv'), [HUB + ':docs/tests.csv']: 'path,test_count,method,runner,boot_smoke,test_names\nnode/test/csv-one-owner.test.mjs,2,read,suite,,one;two\n',
  [HUB + ':data/tests/reach.json']: 404, [HUB + ':data/checks-reading/explanations.csv']: 'script,kind,term,requirement,a,a_mode,b,b_mode,failure,limit\nnode/test/csv-one-owner.test.mjs,parity,same,holds,a,run,b,read,f,l\n' };
const EXPLAINED = 'script,kind,term,requirement,a,a_mode,b,b_mode,failure,limit\ntools/check.py,parity,same,holds,a,run,b,read,f,l\n';
const TASKS = 'id,keeps,watches,runner,entry,schedule,with,authority,budget,findings_to,status\n';

test('Tests says the other repositories were not read, where it said none declares its checks', async () => {
  const m = await open('tests', { host: '', token: true, files: { ...TESTS, [REGISTRY + ':state/configs.json']: 502, [REGISTRY + ':data/design/scheduled-tasks.csv']: TASKS } });
  await until(() => m.part.testsReg && m.part.estateCheckingErr, 'the list and the failure');
  await until(() => /declarations were not read: GitHub had a fault/.test(m.sees()), 'the words');
  assert.doesNotMatch(m.sees(), /No other repository declares/);
  assert.equal(m.part.estateChecking, null, 'so the next visit asks again');
  Object.assign(gh.files, configs({}));
  await m.frame.loadTab('tests');
  await until(() => /No other repository declares/.test(m.sees()), 'the sentence, once it is known');
  m.done();
});

test('Tests names a repository\'s list of files that was not read, and calls none of its checks missing from it', async () => {
  const files = { ...TESTS, ...configs({ home: { checking: { files: 'f.csv', comparisons: 'c.csv', as_of: '2026-12-01' } } }), [REGISTRY + ':data/design/scheduled-tasks.csv']: TASKS, [at('home', 'c.csv')]: EXPLAINED };
  const m = await open('tests', { host: '', token: true, files: { ...files, [at('home', 'f.csv')]: 502 } });
  await until(() => /its list of files was not read/.test(m.sees()), 'the words');
  assert.doesNotMatch(m.sees(), /not in this repo's reading/);
  m.done();
  const ok = await open('tests', { host: '', token: true, files: { ...files, [at('home', 'f.csv')]: 'path,stop_sites\ntools/other.py,3\n' } });
  await until(() => /not in this repo's reading/.test(ok.sees()), 'the label, where the list was read');
  ok.done();
});

test('Tests keeps its list and says in About that the comparisons were not read', async () => {
  const m = await open('tests', { host: '', files: { ...TESTS, [HUB + ':data/checks-reading/explanations.csv']: 502 } });
  await until(() => m.part.testsReg && m.part.testExplainErr, 'the list and the failure');
  assert.equal(m.part.testsErr, '');
  assert.match(m.frame.about.notes.join(), /Comparison explanations load failed/);
  m.done();
});

test('a check\'s count opens what the check compares, how each side is had, and what a pass leaves open', async () => {
  const COMPARED = 'script,kind,term,requirement,a,a_mode,b,b_mode,failure,limit\nnode/test/csv-one-owner.test.mjs,parity,same,Both lists agree,the list,run,the folder,read,one is longer,that either is right\n';
  const m = await open('tests', { host: '', files: { ...TESTS, [HUB + ':data/checks-reading/explanations.csv']: COMPARED } });
  (await until(() => m.part.testsReg && m.part.testExplain && m.el.querySelector('[data-test-count]'), 'the count')).click();
  const panel = await until(() => m.el.querySelector('[data-test-tip-panel] [data-test-comparisons]'), 'the comparisons');
  await until(() => words(panel).includes('Both lists agree'), 'the row');
  assert.match(readerSees(panel).replace(/\s+/g, ' '), /parity same .*Both lists agree the list \(run\) against the folder \(read\) fails when one is longer does not establish that either is right/);
  m.done();
});

// ── Scheduled ──────────────────────────────────────────────────────────────
const SCHED = { [REGISTRY + ':data/design/scheduled-tasks.csv']: TASKS + 'poll,k,w,daemon,x,50 11 * * *,,observe,,none,on\nfetch,k,w,hosted,' + HUB + '@main:.github/workflows/test.yml,0 14 * * 1,,ingest,,none,on\n',
  [REGISTRY + ':data/design/scheduled-task-stages.csv']: 'task,order,stage\npoll,1,gate\n', [REGISTRY + ':state/scheduled-tasks.json']: { tasks: {} }, [REGISTRY + '@background:state/scheduled-daemon.json']: { poll: { fired: '2026-12-23T11:50Z' } },
  ...committed('.github/workflows/test.yml', 'docs/harness.csv', 'docs/commit-rules.csv') };

test('Scheduled names a run record it could not read, and a runner that has written none is not a failure', async () => {
  const m = await open('scheduled', { host: '', token: true, files: { ...SCHED, [REGISTRY + '@background:state/scheduled-daemon.json']: 502 } });
  await until(() => /1 run record could not be read: scheduled-daemon\.json/.test(m.sees()), 'the words');
  assert.equal(m.part.schedTasks.length, 2, 'the tasks stand');
  m.done();
  const none = await open('scheduled', { host: '', token: true, files: { ...SCHED, [REGISTRY + '@background:state/scheduled-daemon.json']: 404 } });
  await until(() => none.part.schedRuns, 'the workflow runs');
  assert.equal(none.part.schedLeftOut, null);
  assert.deepEqual([...none.el.querySelectorAll('[data-sched-task]')].map(r => r.dataset.schedTask), ['fetch', 'poll'], 'each under its runner');
  none.done();
});

test('a schedule whose row moved under the editor is read again, and can then be saved', async () => {
  const m = await open('scheduled', { host: '', token: true, files: SCHED });
  await until(() => m.part.schedRuns, 'the tasks');
  const key = REGISTRY + ':data/design/scheduled-tasks.csv', row = () => m.part.schedTasks.find(t => t.id === 'fetch');
  m.part.schedEditOpen(row());
  m.part.schedEdit.freq = 'hourly';
  gh.files[key] = gh.files[key].replace('0 14 * * 1', '0 15 * * 1');
  await m.part.schedSave(row());
  assert.match(m.part.schedEdit.err, /the row changed since this tab read it and has been read again/);
  assert.equal(row().schedule, '0 15 * * 1');
  await m.part.schedSave(row());
  assert.equal(m.part.schedEdit, null);
  assert.match(gh.files[key], /^fetch,.*,0 \* \* \* \*,/m);
  m.done();
});

// The page previews and saves what python/scheduled-tasks.py then runs.
test('the schedule editor takes the cron the runner takes, and refuses what it refuses', () => {
  const crons = ['0 * * * *', '*/5 * * * *', '7,22,37,52 * * * *', '0 9 1 * *', '30 14 * * 1-5', '*/10 15-23 * 1-4,12 1-5', '0 9 * * 7', '5/20 * * * *',
    '*/0 * * * *', '0-9999999999 * * * *', '0 9 * * 8', '0 9,25 * * *', '0,75 9 * * *', '0 9-30 * * *', '0 9 0 * *', '0 12-9 * * *', '0 9 * *', 'x * * * *', ''];
  const runner = py('python/scheduled-tasks.py', 'def sets(e):\n    try: return [sorted(x) for x in m.Cron(e).sets]\n    except ValueError: return None\n[sets(e) for e in args]', { args: crons });
  const js = crons.map(c => { const got = window.MapUi.schedCron(c); return got && got.sets.map(s => [...s].sort((a, b) => a - b)); });
  crons.forEach((c, i) => assert.deepEqual(plain(js[i]), runner[i], c));
});

test('a monthly time that lands on UTC day 29 is not offered to save', async () => {
  const tz = process.env.TZ;
  process.env.TZ = 'America/Phoenix';   // seven hours behind UTC all year
  const m = await open('scheduled', { host: '', token: true, files: SCHED });
  try {
    await until(() => m.part.schedTasks, 'the tasks');
    m.part.schedEditOpen({ id: 'fetch', status: 'on', schedule: '0 14 5 * *' });
    assert.equal(m.part.schedEditPreview().warn, false);
    Object.assign(m.part.schedEdit, { dom: 28, hour: 20 });
    assert.match(m.part.schedEditPreview().text, /in UTC on day 29/);
    assert.equal(m.part.schedEditPreview().warn, true);
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; m.done(); }
});

// ── Automation and Events ──────────────────────────────────────────────────
test('what starts a file does not depend on the order of the registry\'s rows', async () => {
  const [head, ...rows] = committed('docs/harness.csv')[HUB + ':docs/harness.csv'].trimEnd().split('\n');
  const reach = async order => {
    const m = await open('harness', { host: '', files: { ...committed('docs/commit-rules.csv'), [HUB + ':docs/harness.csv']: [head, ...order].join('\n') + '\n' } });
    await until(() => m.part.toolsReg, 'the files');
    const out = Object.fromEntries([...m.part.harnessTriggers].map(([p, k]) => [p, plain(k)]).sort());
    m.done();
    return out;
  };
  const one = await reach(rows);
  assert.ok(Object.values(one).filter(k => 'events' in k).length > 20);
  assert.deepEqual(await reach([...rows].reverse()), one);
});

test('Automation lists its files folder by folder, and the filter pressed is the one marked', async () => {
  const [head, ...rows] = committed('docs/harness.csv')[HUB + ':docs/harness.csv'].trimEnd().split('\n');
  const some = rows.filter(r => /^(python\/|node\/(build|testing|render\/boot)\/)/.test(r)).filter((r, i) => !(i % 5));
  const m = await open('harness', { host: '', files: { ...committed('docs/commit-rules.csv'), [HUB + ':docs/harness.csv']: [head, ...some].join('\n') + '\n' } });
  await until(() => m.part.toolsReg, 'the files');
  const pressed = () => [...m.el.querySelector('[data-automation-trigger]').closest('div').querySelectorAll('[aria-pressed="true"]')].map(b => b.dataset.automationTrigger);
  const folders = () => [...m.el.querySelectorAll('[data-harness-files] [data-part="group"]')].filter(b => b.style.display !== 'none').map(b => words(b.querySelector('span')).slice(0, -1));
  const under = dir => [...new Set(m.part.toolsReg.tools.map(t => t.layer))].filter(l => l.startsWith(dir + '/')).sort();
  assert.deepEqual(pressed(), ['all']);
  m.part.pickHarnessDir('node');
  await until(() => folders().length === under('node').length, 'the folders in it');
  assert.ok(folders().length > 2);
  assert.deepEqual(folders(), under('node'));
  m.el.querySelector('[data-automation-trigger="none"]').click();
  await until(() => m.part.harnessInvoke === 'none', 'the filter');
  await tick();
  assert.deepEqual(pressed(), ['none']);
  m.done();
});

test('Events says the harness registry was not read, where it stood empty', async () => {
  const m = await open('events', { host: '', files: { ...committed('docs/hook-events.csv', 'skills/hooks/hooks.json', 'docs/commit-rules.csv'), [HUB + ':docs/harness.csv']: 502 } });
  await until(() => /Harness registry load failed: GitHub had a fault/.test(m.sees()), 'the words');
  m.done();
});

// ── Diagrams ───────────────────────────────────────────────────────────────
const SHOTS = REGISTRY + ':thumbs/mehrlander/web-tools/diagrams/diagram-shots.json';
test('Structure asks for no picture, and Diagrams says the list of them was not read', async () => {
  const files = committed('docs/figures.csv', 'docs/app-routes.csv', 'docs/fab-signals.csv', 'docs/components.csv');
  const s = await open('structure', { host: '', token: true, files: { ...files, ...configs({}), [SHOTS]: '{}' } });
  await until(() => s.part.structureReg && s.part.figuresReg, 'the chart');
  assert.deepEqual(gh.requests.filter(r => /thumbs\//.test(r.path)).map(r => r.path), []);
  s.done();
  const d = await open('diagrams', { host: '', token: true, files: { ...files, [SHOTS]: 502 } });
  await until(() => /Diagram pictures load failed: GitHub had a fault/.test(d.sees()), 'the words');
  assert.doesNotMatch(d.sees(), /No picture has been taken of it yet/);
  d.done();
});

test('a diagram whose picture is on its way says so by its dots, and one with none by its reason', async () => {
  let send;
  const held = new Promise(r => { send = r; });
  const m = await open('diagrams', { host: '', token: true, files: { ...committed('docs/figures.csv'), [SHOTS]: async () => { await held; return '{}'; } } });
  await until(() => m.part.figuresReg, 'the diagrams');
  const f = m.part.diagramGroups.flatMap(g => g.rows).find(r => r.drawn !== 'no');
  const box = await until(() => [...m.el.querySelectorAll('.line-clamp-2')].map(e => e.closest('span.grid').parentElement).find(b => window.Alpine.$data(b).f?.id === f.id), 'its box');
  const dots = () => readerSees(box) === '' && box.querySelector('.loading').style.display !== 'none';
  await until(dots, 'the dots alone');
  send();
  await until(() => /No picture has been taken of it yet/.test(readerSees(box)), 'the reason');
  assert.equal(dots(), false);
  m.done();
});

test('Diagrams stand under the place each is drawn in, the Map\'s tabs first and in their order', async () => {
  const views = ['?view=sessions', 'pages/inspection.html#src=x', '?view=map&tab=policy', '?view=map&tab=tests', '?view=map&tab=connections'];
  const m = await open('diagrams', { host: '', files: { [HUB + ':docs/figures.csv']: 'id,file,function,view,gloss,source,layout,interactive,drawn,name,phone\n' + views.map((v, i) => `d${i},f,g,${v},,,tree,yes,yes,Drawing ${i},no\n`).join('') } });
  await until(() => m.el.querySelectorAll('[data-diagram-group]').length === 5, 'the places');
  assert.deepEqual([...m.el.querySelectorAll('[data-diagram-group] h3 span:first-child')].map(words), ['Map › Connections', 'Map › Harness', 'Context', 'Sessions', 'Pages']);
  m.part.diagramQ = 'drawing 2';
  await until(() => /1\s+of 5\s+diagrams$/m.test(m.sees()), 'how many a search leaves');
  m.done();
});

test('a link to a diagram opens its card on a tab already drawn, and leaving its address closes it', async () => {
  const m = await open('diagrams', { host: '', files: committed('docs/figures.csv') });
  await until(() => m.part.figuresReg, 'the diagrams');
  const rows = m.part.diagramGroups.flatMap(g => g.rows), opened = [];
  runLib(window, 'lib/kits/swipe-deck.js');
  window.swipeDeck.open = o => { const d = { o, drop: () => o.onClose() }; opened.push(d); return d; };
  window.__app.mapCtx = { diagram: rows[3].id }; window.__app.mapAsked = { diagram: rows[3].id };
  await until(() => opened.length, 'the card');
  assert.equal(opened[0].o.start, 3);
  assert.equal(window.__app.mapCtx.diagram, rows[3].id);
  window.__app.mapAsked = {};
  await until(() => !m.frame.deckAt('diagram'), 'the card to close');
  assert.equal(opened.length, 1);
  m.done();
});

// ── Research ───────────────────────────────────────────────────────────────
test('Refresh on Research reads each repository\'s files again, and one that was not read is named', async () => {
  const entry = { path: 'research/one/README.md', label: 'One', kind: 'probe' };
  const m = await open('research', { host: '', token: true, files: { ...configs({ home: { research: [entry] } }), [at('home', 'research/one/README.md')]: '# One', [at('home', 'research/one/data.csv')]: 'a\n1\n' } });
  const files = () => m.part.researchTrees[ME + '/home@main']?.length;
  await until(() => files() === 2, 'the files beside the account');
  gh.files[at('home', 'research/one/more.csv')] = 'a\n1\n';
  const refresh = [...m.el.querySelectorAll('button')].find(b => b.textContent.trim() === 'Refresh' && b.closest('section').getAttribute('x-show').includes('research'));
  refresh.click();
  await until(() => files() === 3, 'the file added since');
  gh.answers['git/trees/**'] = 500;
  try {
    refresh.click();
    await until(() => /1 file list could not be read: home@main/.test(m.sees()), 'the words');
    assert.equal(files(), 3, 'what was read before stays');
  } finally { delete gh.answers['git/trees/**']; m.done(); }
});

// ── Zoning ─────────────────────────────────────────────────────────────────
const DIR = REGISTRY + ':research/2026-11-22-doc-catalog-codes/';
const group = (key, label, feed, rules = []) => ({ key, label, feeds: feed ? [{ key: feed }] : [], rules: rules.map(rule => ({ rule })) });
const ZONING = {
  [DIR + 'catalog-view.json']: { generated: '2026-12-01', source: 'research/x', hierarchy: { bands: [{ groups: [group('policy', 'Policy'), group('resources', 'Resources', '', ['script-prompts']), group('records', 'Records', 'edit', ['write-once'])] }] },
    repos: { one: { 'CLAUDE.md': { group: 'policy' }, 'skills/a/SKILL.md': { group: 'resources' }, 'skills/b/SKILL.md': { group: 'resources' }, 'log/1.md': { group: 'records', edit: 'write-once' } } } },
  [DIR + 'group-files.json']: { repos: { one: { log: [['2.md', 'write-once']], people: [['x.md', 'write-once']] } } },
  [DIR + 'zoning.csv']: 'repo,folder,prefixes,zoning,reason\none,skills,skills/,garden,tended\none,log,log/,stream,kept\none,root,,garden,\n',
  [DIR + 'first-desks.csv']: 'desk,persona,remit_kind,band,kind_rows,also_by_path,why_this_persona\nSkills,Ada Ash,documentation kind,resources,Skill 2,,w\nRecords,Bo Birch,documentation kind,records,Something else 9,one people/ (1 files the tab files under Records: Write-once),w\n',
};
test('Zoning places a file by its folder, its desk by kind or by path, and counts each once', async () => {
  const m = await open('zoning', { token: true, files: ZONING });
  await until(() => m.part.zoneView.length, 'the zones');
  const seen = m.part.zoneView.map(z => [z.key, z.n, z.desks.map(d => [d.name, d.kinds.map(k => k.label + ' ' + k.n + ' of ' + k.of)])]);
  assert.deepEqual(plain(seen), [
    ['garden', 2, [['Ada Ash', ['Skill 2 of 2']]]],
    ['stream', 2, [['Unstaffed', ['Write-once 2 of 2']]]],
    ['unzoned', 2, [['Bo Birch', ['People 1 of 1']], ['Unstaffed', ['Contract 1 of 1']]]],
  ]);
  const map = await until(() => m.el.querySelector('[data-at="diagram-map-zoning-lots"] .\\@container > div'), 'the map');
  assert.deepEqual([...map.querySelectorAll('[data-node]')].map(b => b.getAttribute('aria-label')).sort(),
    ['log, one, 2 files', 'people, one, 1 file', 'root, one, 1 file', 'skills, one, 2 files'], 'a lot for each folder, with its files');
  const picked = () => m.el.querySelector('[data-zone-pick][aria-pressed="true"]').dataset.zonePick;
  assert.equal(picked(), m.part.zoneLots[0].key, 'the first zone, until one is picked');
  m.el.querySelector('[data-zone-pick="unzoned"]').click();
  await until(() => picked() === 'unzoned', 'the zone pressed');
  await until(() => /Bo Birch/.test(m.sees()) && !/Ada Ash/.test(m.sees()), 'its desks alone');
  m.done();
});
test('Zoning draws a folder as large as its files are many, and a tap on one says which it is', async () => {
  const more = { repos: { one: { log: [2, 3, 4, 5, 6].map((n) => [n + '.md', 'write-once']), people: [['x.md', 'write-once']] } } };
  const m = await open('zoning', { token: true, files: { ...ZONING, [DIR + 'group-files.json']: more } });
  const lot = (name) => m.el.querySelector(`[data-at="diagram-map-zoning-lots"] [data-node][aria-label^="${name}, one"]`);
  await until(() => lot('log') && lot('skills'), 'the map');
  assert.deepEqual([...new Set([...m.el.querySelectorAll('[data-zone-pick]')].map((b) => words(b)))].sort(), ['Garden2 files', 'Garden2 files · edited in place', 'Stream6 files', 'Stream6 files · written once', 'Unzoned2 files']);
  const size = ({ style }) => parseFloat(style.width) * parseFloat(style.height);
  const ratio = size(lot('log')) / size(lot('skills'));
  assert.ok(ratio > 2.8 && ratio < 3.2, 'six files to two: ' + ratio);
  const says = (text) => until(() => text.test(readerSees(m.el.querySelector('[data-map-node-tip]')).replace(/\s+/g, ' ')), 'a panel reading ' + text);
  lot('skills').click();
  await says(/skills one · 2 files Garden: .*tended/);
  // The two folders of one zone.
  lot('people').click();
  await says(/people one · 1 file /);
  lot('root').click();
  await says(/root one · 1 file /);
  m.done();
});
test('Zoning warns of a file marked write-once in a folder that is edited in place', async () => {
  const kept = JSON.parse(ZONING[DIR + 'group-files.json'] && JSON.stringify(ZONING[DIR + 'group-files.json']));
  kept.repos.one.skills = [['c.md', 'write-once']];
  const m = await open('zoning', { token: true, files: { ...ZONING, [DIR + 'group-files.json']: kept } });
  const warned = () => [...m.el.querySelectorAll('[role="img"].ph-warning')].filter(i => i.style.display !== 'none').map(i => i.getAttribute('aria-label'));
  await until(() => m.part.zoneView.length && m.el.querySelector('[data-zone-pick]'), 'the zones');
  const seen = {};
  for (const zone of ['garden', 'stream']) {
    const pick = () => m.el.querySelector(`[data-zone-pick="${zone}"]`);
    if (pick().getAttribute('aria-pressed') !== 'true') pick().click();
    await until(() => pick().getAttribute('aria-pressed') === 'true', 'the zone pressed');
    await tick(2);
    seen[zone] = warned();
  }
  assert.deepEqual(seen, { garden: ['Marked write-once in a folder zoned garden'], stream: [] });
  m.done();
});
test('Zoning names the file it could not read, and draws no count without it', async () => {
  for (const f of ['catalog-view.json', 'group-files.json', 'zoning.csv', 'first-desks.csv']) {
    const m = await open('zoning', { token: true, files: { ...ZONING, [DIR + f]: 502 } });
    await until(() => m.sees().includes('Zoning load failed: ' + f + ': GitHub had a fault'), f + ' in the words');
    assert.equal(m.part.zoneView.length, 0);
    Object.assign(gh.files, ZONING);
    await m.frame.loadTab('zoning');
    assert.equal(m.part.zoneView.length, 3, 'and the next visit reads it');
    m.done();
  }
});

// ── Relations ──────────────────────────────────────────────────────────────
test('Relations names each registry on both sides and each join in words, and a switch names those no cell joins', async () => {
  const m = await open('relations', { host: '', files: {
    [HUB + ':docs/registries.csv']: 'id,title,path,key\npages,Pages,p.csv,path\nkinds,Kinds,k.csv,kind\nroles,Roles,r.csv,role\nloose,Loose,l.csv,id\n',
    [HUB + ':docs/properties.csv']: 'registry,property,references,gloss\npages,kind,kinds,\npages,role,roles,\nkinds,under,kinds,\nroles,title,,\n' } });
  const box = await until(() => m.el.querySelector('[data-diagram="map-relations-matrix"]'), 'the matrix');
  await until(() => /3\s+registries\s*joined by a declared reference\s*1\s*no declared reference/.test(m.sees()), 'how many of them join another');
  const label = b => [words(b), b.dataset.titleTip];
  assert.deepEqual([...box.querySelectorAll('[data-rel^="r:"]')].map(label), [['Kinds', 'k.csv'], ['Roles', 'r.csv'], ['Pages', 'p.csv'], ['Kinds', 'k.csv']], 'the columns, then the rows');
  assert.deepEqual([...box.querySelectorAll('[data-rel^="e:"]')].map(b => b.getAttribute('aria-label')), ['Pages, kind → Kinds', 'Pages, role → Roles', 'Kinds, under → itself']);
  const picked = () => m.el.querySelector('[data-rel][aria-pressed="true"]')?.dataset.rel;
  for (const rel of ['e:kinds:kinds', 'r:pages']) { m.el.querySelector(`[data-rel="${rel}"]`).click(); await until(() => picked() === rel, rel); }
  m.el.querySelector('[data-at="relations-lone"]').click();
  await until(() => words(m.el.querySelector('[data-at="relations-lone-list"]')) === 'Loose', 'the one no cell joins');
  m.done();
});

// ── Attributes ─────────────────────────────────────────────────────────────
test('Attributes shows the files of the value picked under the lines that give it, and a chip cuts them', async () => {
  gh.answers['git/trees/**'] = { tree: ['.gitattributes', 'a.csv', 'b.csv', 'dist/c.js'].map(path => ({ path, type: 'blob' })) };
  try {
    const m = await open('attributes', { host: '', files: { [HUB + ':.gitattributes']: '* text=auto\n*.csv merge=csv\na.csv linguist-generated\ndist/** linguist-generated\n' } });
    const card = () => words(m.el.querySelector('[data-at="attr-detail"]'));
    const lines = () => [...m.el.querySelectorAll('[data-at="attr-detail"] ul:not(ul ul) > li')].map(li => readerSees(li).replace(/\s+/g, ' ').trim());
    await until(() => /merge=csv 2 files/.test(card()), 'the first value');
    assert.deepEqual(lines(), ['[.gitattributes, line 2] :2 *.csv 2 a.csv b.csv']);
    m.el.querySelector('[data-at="attr-linguist-generated=set"] button').click();
    await until(() => /linguist-generated 2 files/.test(card()), 'the value picked');
    assert.deepEqual(lines(), ['[.gitattributes, line 3] :3 a.csv', '[.gitattributes, line 4] :4 dist/** 1 dist/c.js']);
    [...m.el.querySelectorAll('[data-at="attr-shared"] button')].find(b => /not merge=csv/.test(b.textContent)).click();
    await until(() => /linguist-generated 1 file/.test(card()), 'the files left');
    assert.deepEqual(lines(), ['[.gitattributes, line 4] :4 dist/** 1 dist/c.js']);
    m.done();
  } finally { delete gh.answers['git/trees/**']; }
});

// ── Records and Code, components of their own ──────────────────────────────
test('a mark tapped on Records\' coverage strip brings its row into view', async () => {
  runLib(window, 'lib/kits/crosswalk.js', 'lib/alpineComponents/records-map.js');
  document.dispatchEvent(new window.CustomEvent('alpine:init'));
  (await open('glossary')).done();
  window.TOKEN = 'gh_test';
  window.__app = Alpine.reactive({ hasToken: () => true, mapCtx: {}, setMapCtx(s) { this.mapCtx = { ...this.mapCtx, ...s }; } });
  const cols = ['unified', 'concept', 'relation', 'notes', ...window.Crosswalk.PROGRAMS.map(p => p.k)];
  gh.files[REGISTRY + ':sessions/unified/crosswalk.csv'] = [cols.join(','), ...['a', 'b', 'c'].map(id => cols.map(c => c === 'unified' || /_|^codex$|^antigravity$/.test(c) ? id : '').join(','))].join('\n') + '\n';
  const m = await mount(window, 'recordsMap()');
  const marks = await until(() => { const b = m.el.querySelectorAll('[data-part="strips"] button'); return b.length && b; }, 'the marks');
  shown.length = 0;
  marks[2].click();
  await until(() => shown.length, 'the row');
  assert.deepEqual([window.__app.mapCtx.field, shown.map(e => e.dataset.recField)], ['c', ['c']]);
  m.done();
});

test('each Records filter leaves its rows, and the others count what they would leave', async () => {
  // Loaded again, since the component keeps its rows for the life of the page.
  runLib(window, 'lib/kits/crosswalk.js', 'lib/alpineComponents/records-map.js');
  document.dispatchEvent(new window.CustomEvent('alpine:init'));
  window.TOKEN = 'gh_test';
  window.__app = Alpine.reactive({ hasToken: () => true, mapCtx: {}, setMapCtx(s) { this.mapCtx = { ...this.mapCtx, ...s }; } });
  gh.files[REGISTRY + ':sessions/unified/crosswalk.csv'] = ['unified,concept,relation,notes,claude_code,codex,antigravity',
    'title,,same,,title,title,title', 'cost,,same,,cost,,', 'place,,native,,place,,', 'model,,same,,engine,model,', 'branch,,same,,branch,branch,', 'turns,,analog,,turns,turns,'].join('\n') + '\n';
  const m = await mount(window, 'recordsMap()');
  const rows = () => [...m.el.querySelectorAll('[data-rec-field]')].map((r) => r.dataset.recField).join();
  const pills = (name) => [...m.el.querySelectorAll(`[aria-label="${name}"] button`)].map((b) => readerSees(b).replace(/\n/g, ' '));
  await until(() => rows() === 'title,cost,place,model,branch,turns', 'every field');
  assert.deepEqual(pills('Kept by'), ['Claude + Codex 3', 'Claude only 2', 'All three 1'], 'the most fields first');
  const same = m.el.querySelector('[data-rec-rel="same"]');
  assert.equal(pills('Relation')[0], 'same 3', 'a field one program keeps has nothing to be the same as');
  same.click();
  await until(() => rows() === 'title,model,branch', 'the fields that compare as the same');
  assert.deepEqual(pills('Relation'), ['same 3', 'analog 1', "[A provider's own material] native 1"], 'what each of the others would leave');
  assert.deepEqual(pills('Kept by'), ['Claude + Codex 2', 'Claude only 0', 'All three 1']);
  m.el.querySelector('input[type="checkbox"]').click();
  await until(() => rows() === 'model', 'the one renamed');
  m.done();
});

test('leaving the Code tab leaves no listener or observer behind', async () => {
  runLib(window, 'lib/alpineComponents/code-map.js');
  document.dispatchEvent(new window.CustomEvent('alpine:init'));
  const live = new Set(), { addEventListener: add, removeEventListener: remove, ResizeObserver: R, MutationObserver: M } = window;
  let observers = 0;
  const count = Base => class { constructor(fn) { this.o = Base && new Base(fn); observers++; } observe(...a) { this.o?.observe(...a); } disconnect() { observers--; this.o?.disconnect(); } };
  window.addEventListener = function (type, fn, o) { live.add(fn); o?.signal?.addEventListener('abort', () => live.delete(fn)); return add.call(this, type, fn, o); };
  window.removeEventListener = function (type, fn, o) { live.delete(fn); return remove.call(this, type, fn, o); };
  Object.assign(window, { ResizeObserver: count(null), MutationObserver: count(M) });
  gh.files[HUB + ':data/code-map/web-tools.json'] = 404;
  try {
    const m = await mount(window, 'codeMap()');
    await until(() => m.data.err, 'the failure');
    assert.match(m.data.err, /Code map load failed: GitHub has no such file/);
    assert.ok(live.size >= 2 && observers >= 2, live.size + ' listeners, ' + observers + ' observers');
    m.done();
    assert.deepEqual([live.size, observers], [0, 0]);
  } finally { Object.assign(window, { addEventListener: add, removeEventListener: remove, ResizeObserver: R, MutationObserver: M }); }
});

// ── Registries ─────────────────────────────────────────────────────────────
test('a registry\'s column says what it holds, in its panel and in About', async () => {
  const m = await open('registries', { host: '' });
  await until(() => m.part.registryRows.length, 'the registries');
  const about = m.frame.about.sections.flatMap(s => s.rows);
  assert.ok(about.length > 5 && about.every(r => r.gloss), 'each property a row records');
  const table = m.part.tableAll.find(t => t.path === 'docs/registries.csv'), column = table.cols.find(c => c.decl?.gloss);
  m.part.tipShow('tableTip', { t: table, c: column }, m.el);
  await until(() => m.el.querySelector('[data-table-tip-column]')?.textContent.includes(column.decl.gloss), 'its definition');
  m.done();
});

test('Patterns names a private table it could not read, one that is missing included', async () => {
  const HOME = ME + '/home';
  const m = await open('patterns', { host: '', token: true, files: { ...committed(...UI), [HOME + ':data/ui-units/units.csv']: 502, [HOME + ':data/ui-units/coded.csv']: 404, [HOME + ':data/ui-units/instances.csv']: 404,
    [REGISTRY + ':thumbs/' + HUB + '/ui-units/thumbs.csv']: 404, [REGISTRY + ':thumbs/' + HOME + '/ui-units/thumbs.csv']: 'unit,desk,phone\n', [REGISTRY + ':thumbs/' + HUB + '/ui-units/ui-unit-marks.json']: {}, [REGISTRY + ':thumbs/' + HUB + '/ui-units/component-shots.json']: {} } });
  await until(() => m.part.patReg && /thumbs/.test(m.part.patNote), 'the coding and its shots');
  assert.match(m.sees(), /2 budget-drs files could not be read: units\.csv, coded\.csv/);
  assert.match(m.sees(), /1 file could not be read: thumbs\.csv/);
  m.done();
});

test('Forms draws a form for each answer and each object from the files it reads', async () => {
  window.marked ??= (await import('marked')).marked;
  window.DOMPurify ??= (await import('dompurify')).default(window);
  const files = committed(...UI, 'docs/forms/README.md', 'docs/subjects.csv'), units = HUB + ':' + UI[2];
  files[units] = files[units].split('\n').slice(0, 9).join('\n') + '\n';
  const m = await open('forms', { host: '', files });
  await until(() => m.part.formRows.length, 'the forms');
  assert.equal(m.part.formsErr, '');
  const subjects = window.Csv.rows(gh.files[HUB + ':docs/subjects.csv']);
  await until(() => subjects.every(s => m.sees().includes(s.label)), 'each object');
  assert.ok(m.part.formRows.some(r => r.group === 'Call' && r.readme?.reader), 'and an answer with the README\'s words');
  m.done();
});

test('Patterns draws a square per page, checked pages first, and a square opens the deck at its page', async () => {
  const m = await open('patterns', { host: '', files: { ...committed(...UI), [REGISTRY + ':thumbs/' + HUB + '/ui-units/thumbs.csv']: 'unit,desk,phone\n', [REGISTRY + ':thumbs/' + HUB + '/ui-units/ui-unit-marks.json']: {}, [REGISTRY + ':thumbs/' + HUB + '/ui-units/component-marks.json']: {} } });
  await until(() => m.part.patReg && m.el.querySelector('[data-pat-page]'), 'the squares');
  const rows = m.part.patLedger, list = rows.find(r => r.code === 'list'), figure = rows.find(r => r.code === 'figure');
  assert.equal(m.el.querySelectorAll('[data-pat-page]').length, rows.reduce((n, r) => n + r.coded, 0));
  const states = list.units.map(u => m.part.patState(list, u));
  assert.deepEqual([...states], [...states].sort(), 'those that declare it, those that do not, then the rest');
  assert.ok(states.includes(0) && states.includes(2));
  assert.ok(figure.units.some(u => u.inst) && figure.units.every(u => (m.part.patState(figure, u) === 2) === !u.inst), 'only a page the check never loaded is not checked');
  const opened = []; m.part.openPatternDeck = (units, at, name) => opened.push([units[at].unit, name]);
  m.el.querySelectorAll('[data-pat-page="3"]')[rows.indexOf(list)].click();
  assert.deepEqual(opened, [[list.units[3].unit, 'List']]);
  // A press between two squares takes the nearer; one on the name takes the first page.
  const box = m.el.querySelectorAll('[data-pat-pages]')[rows.indexOf(list)];
  [...box.querySelectorAll('[data-pat-page]')].forEach((s, i) => { s.getBoundingClientRect = () => ({ left: i * 15, top: 0, width: 12, height: 12 }); });
  assert.equal(m.part.patPageAt({ target: box, clientX: 43, clientY: 6 }), 2);
  assert.equal(m.part.patPageAt({ target: box.closest('button'), clientX: 43, clientY: 6 }), 0);
  m.done();
});

// ── Outposts ───────────────────────────────────────────────────────────────
test('Outposts opened without a token reads the account\'s skills and each last reading when one lands', async () => {
  const m = await open('outposts', { host: '', files: { ...committed('docs/account-skills.csv'), [HUB + ':docs/outposts.csv']: 'id,title,record\naccount-skills,Account skills,\nphone,Phone,' + REGISTRY + ':phone/\n',
    [REGISTRY + ':environment/account-skills.csv']: 'name,attention\none,yes\ntwo,\n', [REGISTRY + ':phone/2026-12-01-a.json']: '{}', [REGISTRY + ':phone/2026-12-09-b.json']: '{}' } });
  await until(() => m.part.outpostsReg, 'the outposts');
  assert.equal(m.part.accountObs, null);
  window.__app.hasToken = () => true; window.TOKEN = 'gh_test'; window.__app._authState = 'auth';
  await until(() => m.part.accountObs?.length === 2, 'the account\'s skills');
  await until(() => m.part.outpostRead.phone === '2026-12-09', 'the newest reading');
  m.done();
});

// ── Icons ──────────────────────────────────────────────────────────────────
const FAMILIES = 'family,group,label,source,icon_column,name_column,doc\nrepositories,drawn,Repositories,docs/favicons/repos/,,,\nmap,drawn,Map,docs/favicons/map/,,,\nagents,drawn,Agents,docs/agents.csv,icon,id,\n'
  + 'repository-glyphs,phosphor,Repository glyphs,.web-tools.json,,,\nsubjects,phosphor,Subjects,docs/subjects.csv,icon,label,\ntools,phosphor,Tools,docs/tools.csv,icon,path,\n';
const DRAWN = '<svg xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" d="M0 0h1v1z"/></svg>';
const ICONS = { ...Object.fromEntries(['repos/home', 'map/browser', 'map/outpost-phone', 'map/spare', 'apps/critic'].map(p => [HUB + ':docs/favicons/' + p + '.svg', DRAWN])), [HUB + ':lib/favicon.svg']: DRAWN,
  [HUB + ':docs/icon-families.csv']: FAMILIES, [HUB + ':docs/agents.csv']: 'id,icon\nportable:critic,docs/favicons/apps/critic.svg\n',
  [HUB + ':docs/subjects.csv']: 'icon,label\nph-house,Homes\nph-leaf,Leaves\n', [HUB + ':docs/tools.csv']: 'icon,path\nph-leaf,pages/press.html\nph-gear,tools/gear.py\n',
  [HUB + ':pages/pages.csv']: 'href,title,note\npress.html,Flower press,Presses\n', [HUB + ':docs/outposts.csv']: 'id,title,record\nphone,Phone,\n', [HUB + ':docs/CONVERSATION.md']: '# Conversation\n' };
test('Icons names each mark as the app does, pairs a repository\'s mark with its glyph, and counts a shared one once', async () => {
  const m = await open('icons', { host: '', token: true, files: { ...ICONS, ...configs({ home: { icon: 'ph-house' }, bare: { icon: 'ph-cube' } }) } });
  const family = f => m.el.querySelector(`[data-at="icons-${f}"]`);
  const names = f => [...family(f)?.querySelectorAll('[data-part="item"]') || []].filter(b => b.style.display !== 'none').map(b => words(b.querySelector('[data-part="title"]')));
  await until(() => names('tools').length === 2 && names('repositories').length === 2 && names('map').length === 3 && family('repositories').querySelector('[aria-label="home glyph"] .ph-house'), 'the families');
  assert.deepEqual(['repositories', 'map', 'agents', 'subjects', 'tools'].map(names), [['web-tools', 'home'], ['Browser', 'Phone', 'Spare'], ['critic'], ['Homes', 'Leaves'], ['Flower press', 'tools/gear.py']]);
  assert.equal(family('repository-glyphs'), null, 'the glyphs stand beside the marks, not in a list of their own');
  assert.match(readerSees(family('repositories')), /bare/);
  assert.ok(family('repositories').querySelector('[aria-label="bare, no drawn mark"]'));
  assert.match(readerSees(family('repositories')), /2 of 3/, 'the marks there are, of the repositories listed');
  assert.match(readerSees(family('map')).replace(/\s+/g, ' '), /Tabs Browser Outposts Phone/);
  assert.deepEqual([...m.el.querySelectorAll('[data-icon-shared]')].map(r => [...r.querySelectorAll('button')].map(words).sort()),
    [['Homes', 'home'], ['Flower press', 'Leaves']]);
  family('repositories').querySelector('[aria-label="home glyph"]').click();
  await until(() => /home Repository glyphs · ph-house/.test(readerSees(document.querySelector('#map-icon-tip')).replace(/\s+/g, ' ')), "the glyph's own card");
  // The hub's own glyph is the thirteenth, and the leaf and the house are one icon each.
  await until(() => /11 icons 13 uses/.test(readerSees(m.el).replace(/\s+/g, ' ')), 'the count');
  m.done();
});

test('an icon\'s card goes when its tab is left or its glyph is looked for in the code', async () => {
  const asked = [];
  const m = await open('icons', { host: '', token: true, files: { ...ICONS, ...configs({}) }, app: { goSearch: q => asked.push(q.q) } });
  await until(() => m.part.iconShared.length && m.el.querySelector('[data-icon-shared]'), 'the shared icons');
  const card = () => document.querySelector('#map-icon-tip');
  const tap = async () => {
    m.el.querySelector('[data-at="icons-subjects"] [data-part="item"] .ph-leaf').closest('button').click();
    await until(() => /Also used by\s+Tools:\s+Flower press/.test(readerSees(card())), 'its card');
  };
  await tap();
  m.frame.leaveTab();
  await until(() => !readerSees(card()), 'the card to go with the tab');
  await tap();
  [...card().querySelectorAll('button')].find(b => words(b) === 'Find in code').click();
  await until(() => !readerSees(card()), 'the card to give way to the search');
  assert.deepEqual(asked, ['"ph-leaf"']);
  m.done();
});

// ── Model ──────────────────────────────────────────────────────────────────
test('Model draws the page and its kinds with each mark under its name, and a tap says what one is', async () => {
  const m = await open('model', { host: '', files: committed(...UI) });
  const kinds = () => [...m.el.querySelectorAll('[data-diagram="map-model-kinds"] [data-model-term]')];
  await until(() => kinds().length > 10, 'the figures');
  assert.match(words(m.el.querySelector('[data-diagram="map-model-tree"]')), /^Shell.*Page.*Frame.*Body.*Object.*Collection.*Item.*Overlay/);
  for (const g of kinds()) assert.equal(words(g).replace(/^Arrangements/, 'Arrangement'), g.getAttribute('aria-label') + '›', 'a sketch holds shapes alone, and its name stands beside it');
  kinds().find(g => g.dataset.modelTerm === 'body:source-beside').dispatchEvent(new window.Event('click', { bubbles: true }));
  await until(() => m.part.modelSel === 'body:source-beside', 'the mark tapped');
  m.done();
});

// ── Policies ───────────────────────────────────────────────────────────────
test('Policies marks each entry by what backs it, and counts the marks', async () => {
  const backed = { 'Read first': 'the [conversation rules](CONVERSATION.md)', Tested: '`npm run test:habits`', Disliked: 'the peeve [P38](https://example.test/app/?view=map&tab=peeves&peeve=P38)', Written: '[a page](x.md) and [P38](?view=map&tab=peeves)' };
  backed['Read first'] = 'the [conversation rules](docs/CONVERSATION.md)';
  const m = await open('policy', { files: { [HUB + ':docs/house-policies.md']: '# House policies\n\n## Work\n\n' + Object.entries(backed).map(([t, by]) => '### ' + t + '\n\nSay so.\n\n**Backed by:** ' + by + '\n').join('\n') } });
  const rows = await until(() => { const r = m.el.querySelectorAll('[data-policy-list] [data-row]'); return r.length === 4 && [...r]; }, 'the entries');
  assert.deepEqual(rows.map(r => r.querySelector('[data-title-tip^="Backed"], [data-title-tip^="Names nothing"]').dataset.titleTip),
    ['Backed by a document every session loads', 'Backed by a check', 'Backed by peeves', 'Backed by a document']);
  assert.deepEqual(plain(m.part.policyBackings.map(b => b.count)), [1, 1, 1, 1, 0]);
  m.done();
});

test('a group, a mark and a search each cut the policies, and the marks count the group picked', async () => {
  const m = await open('policy', { files: { [HUB + ':docs/house-policies.md']: '# House policies\n\n## Work\n\n### Ask first\n\nSay so.\n\n**Backed by:** `npm run ask`\n\n### Merge late\n\nWait.\n\n## Words\n\n### Plain words\n\nSay so.\n\n**Backed by:** `npm run words`\n' } });
  const listed = () => [...m.el.querySelectorAll('[data-policy-list] [data-row]')].map(r => r.querySelector('i').nextElementSibling).map(words);
  const chip = (at, name) => [...m.el.querySelectorAll(`[data-at="${at}"] button`)].find(b => words(b).startsWith(name));
  await until(() => listed().length === 3, 'the policies');
  assert.equal(words(chip('policy-backing', 'Check')), 'Check2');
  chip('policy-groups', 'Work').click();
  await until(() => words(chip('policy-backing', 'Check')) === 'Check1' && listed().length === 2, 'the group picked');
  chip('policy-backing', 'Check').click();
  await until(() => listed().length === 1, 'the mark picked');
  assert.match(listed()[0], /Ask first/);
  chip('policy-groups', 'All').click();
  await until(() => listed().length === 2, 'the mark alone');
  chip('policy-backing', 'Check').click();
  m.part.policyQ = 'say';
  await until(() => listed().length === 2 && !listed().some(t => /Merge late/.test(t)), 'the search alone');
  m.done();
});

// ── What a tab leaves behind ───────────────────────────────────────────────
test('Components and Skills take their listeners and their open panel with them', async () => {
  const was = { add: document.addEventListener, matches: window.matchMedia }, live = new Set();
  window.matchMedia = q => ({ matches: /hover/.test(q), addEventListener() {}, removeEventListener() {} });
  document.addEventListener = function (type, fn, o) { if (o?.signal) { live.add(fn); o.signal.addEventListener('abort', () => live.delete(fn)); } return was.add.call(this, type, fn, o); };
  try {
    const c = await open('components', { host: '', files: committed('docs/components.csv') });
    await until(() => live.size, 'the listener');
    const chip = await until(() => c.el.querySelector('[data-comp-def], [data-comp-pages]'), 'a chip');
    chip.click();
    await until(() => document.querySelector('[data-comp-def-panel]'), 'its panel');
    c.done();
    assert.deepEqual([live.size, document.querySelectorAll('[data-comp-def-panel]').length], [0, 0], 'Components');
    const s = await open('skills', { host: '', files: committed('skills/manifest.csv') });
    await until(() => live.size, 'the listeners');
    s.done();
    assert.equal(live.size, 0, 'Skills');
  } finally { document.addEventListener = was.add; window.matchMedia = was.matches; }
});

// ── Every tab ──────────────────────────────────────────────────────────────
const said = /load failed|did not load|unavailable|could not be read|Could not read/;
const nothing = { '**': 500, '/**': 500 };
// Overview lists the strip's own names, so it is whole with nothing read. The
// rest here are components of their own: the case after this one has three, and
// the others are tested with their files.
const APART = ['overview', 'connections', 'links', 'coverage', 'anatomy', 'records', 'code', 'estate', 'lenovo', 'processes', 'checkouts'];
test('a tab that could read nothing says so, and none stands empty without a word', async () => {
  const tabs = window.Csv.rows(committed('docs/map-tabs.csv')[HUB + ':docs/map-tabs.csv']).map(r => r.tab).filter(t => !APART.includes(t));
  assert.ok(tabs.length > 30);
  const first = await open('kits', { host: '' }), docs = first.frame.DOCS.map(d => d.k), silent = [];
  first.done();
  Object.assign(gh.answers, nothing);
  try {
    for (const tab of tabs) {
      const m = await open(tab, { host: docs.includes(tab) ? 'docs' : '', token: true });
      await until(() => said.test(m.sees()), '', 4000);
      if (!said.test(m.sees())) silent.push(tab);
      m.done();
    }
  } finally { for (const k in nothing) delete gh.answers[k]; }
  assert.deepEqual(silent, []);
});

test('Connections, Anatomy and Records, components of their own, say so too', async () => {
  runLib(window, 'lib/kits/crosswalk.js', ...['connections-map', 'floor-anatomy', 'records-map'].map(f => 'lib/alpineComponents/' + f + '.js'));
  document.dispatchEvent(new window.CustomEvent('alpine:init'));
  Object.assign(gh.answers, nothing);
  try {
    for (const c of ['connectionsMap()', 'floorAnatomy()', 'recordsMap()']) {
      window.TOKEN = 'gh_test';
      window.__app = Alpine.reactive({ mapTab: 'connections', _authState: 'auth', REGISTRY_REPO: REGISTRY, hasToken: () => true, mapCtx: {}, setMapCtx() {} });
      const m = await mount(window, c);
      await until(() => said.test(readerSees(m.el)), c + ' to say it');
      m.done();
    }
  } finally { for (const k in nothing) delete gh.answers[k]; }
});
