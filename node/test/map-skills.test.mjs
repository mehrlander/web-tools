// The Map's Skills and Agents tabs over a small library: a card says how a skill is used and how its process runs, and a link on a card opens what it names.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readerSees, runLib, tick, until } from './bootstrap.mjs';
import { committed, HUB, mapPage, REGISTRY } from './map-page.mjs';

const { window, notes, refused, open } = await mapPage();
const { document } = window;
window.CSS ??= { escape: (s) => String(s).replace(/[^\w-]/g, (c) => '\\' + c) };
if (!window.Programs) runLib(window, 'lib/kits/programs.js');
window.marked = (await import('marked')).marked;
window.DOMPurify = (await import('dompurify')).default(window);
runLib(window, 'lib/kits/doc-kinds.js', 'lib/kits/md-doc.js');
const HOME = 'mehrlander/home', PLANS = 'mehrlander/plans';
const words = (el) => el ? readerSees(el).replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim() : '';
// Days counted from this week's Monday, so a session's week does not hang on the day the case runs.
const now = new Date(), monday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (now.getUTCDay() + 6) % 7);
const day = (n) => new Date(monday + n * 864e5).toISOString().slice(0, 10);
const session = (n, ...calls) => ({ day: day(n), skillCalls: calls.map((c) => [c, 1]) });
const FILES = {
  [HUB + ':skills/manifest.csv']: 'name,group,description\ndefault,session,The rules\nalpha,prose,Tighten a text\nbeta,prose,Loosen a text\ngamma,web,Draw a page\n',
  [HUB + ':docs/portable.csv']: 'kind,command,path,title,role,use\nskill,/portable:alpha,skills/alpha/SKILL.md,alpha,Makes a text tight.,plugin\n',
  [HUB + ':docs/harness.csv']: 'path,role\n', [HUB + ':docs/upstream-skills.csv']: 'id,author,upstream,status,pinned,digest,rationale,seen,ours,held,group\n',
  [HUB + ':archive/skills/archive.csv']: 'name,retired,reason,successor\nold,2026-10-08,Moved into alpha,skills/alpha/SKILL.md\n', [HUB + ':pages/pages.csv']: 'top,label,title\nskill-demos,alpha,Alpha at work\n',
  [HUB + ':skills/default/SKILL.md']: '# Default\n\nReads [beta](../beta/SKILL.md).\n',
  [HUB + ':skills/alpha/SKILL.md']: '---\nname: alpha\ndescription: Tighten a text.\n---\n# Alpha\n\nCut first.\n\n**The reader.** One who checks each cut.\n', [HUB + ':skills/alpha/notes.md']: 'n', [HUB + ':skills/alpha/tools/cut.py']: 'c',
  [HUB + ':skills/beta/SKILL.md']: '# Beta\n', [HUB + ':skills/gamma/SKILL.md']: '# Gamma\n',
  [HUB + ':data/skill-flows/index.json']: { drawn: [{ skill: 'alpha', path: 'data/skill-flows/alpha.json' }, { skill: 'gamma', path: 'data/skill-flows/gone.json' }] },
  [HUB + ':data/skill-flows/gone.json']: 500,
  [HUB + ':data/skill-flows/alpha.json']: { title: 'Alpha', repo: HUB, steps: [{ id: 'cut', label: 'Cut', gloss: 'Run `cut.py` <once>.', more: 'Then read it.\n- short words\n- `long` ones', artifacts: [{ path: 'skills/alpha/tools/cut.py', label: 'cut.py', kind: 'script' }, { repo: HOME, path: 'a.csv', label: 'The rows', kind: 'data' }] }, { id: 'check', label: 'Check' }] },
  [HUB + ':docs/agents.csv']: 'id,kind,team,path,icon,anchor,model,tools,preloads,memory,role\n'
    + 'portable:critic,definition,critic,skills/agents/critic.md,,,sonnet,Read;Grep,portable:alpha,user,Judges a text.\nalpha:reader,inline,,skills/alpha/SKILL.md,,**The reader.**,haiku,,,,Checks each cut.\n',
  [HUB + ':skills/agents/critic.md']: '---\nname: critic\ndescription: Judges a text. Use when a text is done.\nmodel: sonnet\n---\n# Critic\n\nRead it all.\n',
};
const OUT = REGISTRY + ':skill-outputs/alpha/';
const PRIVATE = {
  [REGISTRY + ':state/sessions.json']: { count: 40, skillAttention: [{ path: 'alpha', sessions: 12, count: 14, last: day(0) }, { path: 'gamma', sessions: 1, count: 1, last: day(-7) }], capped: { ['sessions/2026/12/' + day(-14) + '-abc.json']: 1 },
    rows: [session(0, 'alpha'), session(-7, 'portable:alpha', 'alpha', 'gamma'), session(-3, 'alpha'), session(-14, 'old'), session(-13)] },
  [REGISTRY + ':state/configs.json']: { repos: { [REGISTRY]: { config: { estate: true, programs: [{ name: 'words', label: 'Words', icon: 'programs/words/icon.svg', path: 'programs/words', watches: [HUB + ':skills/agents/'] }] } },
    [HOME]: { config: { estate: true, agents: ['sorter', { name: 'filer' }] } }, [PLANS]: { config: { estate: true, agents: ['sorter'] } } } },
  [REGISTRY + ':programs/words/icon.svg']: '<svg id="words"/>',
  [HOME + ':.claude/agents/sorter.md']: '---\nname: sorter\ndescription: Sorts rows.\nmodel: haiku\n---\nSort.\n', [HOME + ':.claude/agents/filer.md']: '# Filer\n', [PLANS + ':.claude/agents/sorter.md']: '---\ndescription: Sorts plans.\n---\nSort.\n',
  [OUT + '2026-12-02-two/output.json']: { schema: 'skill-output/1', title: 'The second run', entry: 'index.html', status: 'held', artifacts: [{ path: 'index.html' }, { path: 'data.json' }] },
  [OUT + '2026-12-01-one/report.html']: '<p>',
};
const goes = (went) => ({ goPersona(n, tab) { went.push('persona ' + n + ' ' + tab); }, goMapTab(t) { this.mapTab = t; }, goMapItem(...a) { went.push(a.join(' ')); }, goDocs(s) { went.push('docs ' + s); }, goProgram(n) { went.push('program ' + n); } });

async function harness(tab, o = {}) {
  const went = [], m = await open(tab, { host: '', token: true, files: { ...FILES, ...PRIVATE }, app: goes(went), ...o });
  const root = () => m.el.querySelector(`[data-harness-root="${tab}"]`);
  const card = (id) => m.el.querySelector(`[data-harness-card="${id}"]`);
  await until(() => root()?.querySelector('[data-harness-card]'), 'the cards');
  // Picks a row of the list and gives its card once it says `re`.
  const pick = async (id, re) => {
    (await until(() => root().querySelector(`[data-row="${id}"]`), 'the row ' + id)).click();
    await until(() => re.test(words(card(id))), id + ' to say ' + re).catch(() => assert.match(words(card(id)), re));
    return card(id);
  };
  return { ...m, went, root, card, pick };
}
const press = (el, type = 'click', init = {}) => el.dispatchEvent(new window.MouseEvent(type, { bubbles: true, cancelable: true, ...init }));

test('a skill\'s card says how often it was used and what it holds, and draws its process a step at a time', async () => {
  const m = await harness('skills');
  await until(() => m.part.skillsReg && m.part.skillUses && m.part.skillExtras, 'the skills');
  const card = await m.pick('yours:alpha', /Cut first\..*Outputs The second run.*Files notes\.md tools\/cut\.py/);
  await until(() => m.card('yours:alpha').querySelector('iframe'), 'its page, running');
  assert.equal(words(card), '/portable:alpha 12 sessions Makes a text tight. Process 2 steps 1 Cut 2 2 Check Tighten a text. Alpha Cut first. The reader. One who checks each cut. '
    + 'Page Alpha at work Outputs The second run held 2026-12-02-two data.json 2026-12-01-one 2026-12-01-one Files notes.md tools/cut.py');
  const app = (repo, path, label) => '?' + new URLSearchParams({ view: 'app', appRepo: repo, appPath: path, appLabel: label }), hosted = (repo, kind, path) => `https://github.com/${repo}/${kind}/main/${path}`;
  assert.deepEqual([...card.querySelectorAll('a')].map((a) => a.getAttribute('href')), ['../pages/flow.html#src=' + HUB + ':data/skill-flows/alpha.json', app(HUB, 'skills/alpha/demo.html', 'alpha'),
    app(REGISTRY, 'skill-outputs/alpha/2026-12-02-two/index.html', 'The second run'), hosted(REGISTRY, 'tree', 'skill-outputs/alpha/2026-12-02-two'), hosted(REGISTRY, 'blob', 'skill-outputs/alpha/2026-12-02-two/data.json'),
    app(REGISTRY, 'skill-outputs/alpha/2026-12-01-one/report.html', '2026-12-01-one'), hosted(REGISTRY, 'tree', 'skill-outputs/alpha/2026-12-01-one'), hosted(HUB, 'blob', 'skills/alpha/notes.md'), hosted(HUB, 'blob', 'skills/alpha/tools/cut.py')]);
  const step = () => m.card('yours:alpha').querySelector('[data-at="skill-step"]');
  const node = (id) => m.card('yours:alpha').querySelector(`[data-skill-process] [data-node="${id}"]`);
  press(node('cut'));
  await until(step, 'the step');
  assert.equal(words(step()), '1 Cut Run cut.py <once>. Then read it. short words long ones cut.py The rows');
  assert.deepEqual([...step().querySelectorAll('code, li')].map((e) => e.textContent), ['cut.py', 'short words', 'long ones', 'long']);
  assert.deepEqual([...step().querySelectorAll('a')].map((a) => a.getAttribute('href')), [hosted(HUB, 'blob', 'skills/alpha/tools/cut.py'), hosted(HOME, 'blob', 'a.csv')]);
  assert.equal(window.__app.mapCtx.step, 'cut', 'the address names the step');
  node('check').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await until(() => /2 Check/.test(words(step())), 'the second');
  press(step().querySelector('[data-skill-step-close]'));
  await until(() => !step(), 'the step to close');
  assert.equal(window.__app.mapCtx.step, '');
  await m.pick('yours:gamma', /Could not read the process: GitHub had a fault/);
  await m.pick('retired:old', /^retired 2026-10-08 succeeded by skills\/alpha\/SKILL\.md Moved into alpha Could not read archive\/skills\/old\/SKILL\.md/);
  await m.pick('yours:default', /Bundle/).then((c) => press(c.querySelector('[data-skill-bundle]')));
  assert.deepEqual(m.went, ['docs default']);
  m.done();
});

test('full screen, a skill\'s page runs in the open card alone, and without their kit no card shows outputs', async () => {
  const kit = window.SkillOutputs;
  delete window.SkillOutputs;
  refused.add('kits/skill-outputs.js');
  const m = await harness('skills');
  try {
    await until(() => m.part.skillExtras && m.card('yours:alpha')?.querySelector('iframe'), 'the page, running');
    assert.ok(notes.includes('Skill outputs are left out'), notes.join());
    await m.pick('yours:alpha', /Could not list outputs: GitHub had a fault/);
    // Where the skill's page runs: its card in the strip, or the one full screen.
    const runs = () => [...document.querySelectorAll('[data-harness-frame] iframe')].map((f) => f.closest('[data-harness-root]') ? 'strip' : 'full screen').join();
    assert.equal(runs(), 'strip');
    m.root().querySelector('[data-swipe-cards]').click();
    await until(() => runs() === 'full screen', 'the page to move');
    window.history.back();
    await until(() => runs() === 'strip', 'the page to come back');
  } finally { refused.clear(); window.SkillOutputs = kit; m.done(); }
});

test('a run that does not read is listed by its folder, and the others in full', async () => {
  const m = await harness('skills', { files: { ...FILES, ...PRIVATE, [OUT + '2026-12-02-two/output.json']: 500 } });
  try {
    const card = await m.pick('yours:alpha', /Outputs .*2026-12-01-one/);
    assert.match(words(card), /Outputs 2026-12-02-two 2026-12-02-two Not read: GitHub had a fault of its own \(500\) 2026-12-01-one 2026-12-01-one Files/);
  } finally { m.done(); }
});

test('Skills by use: a square says how often its skill was invoked and opens its card, and a subject\'s name keeps its rows', async () => {
  const m = await harness('skills');
  const box = () => m.el.querySelector('[data-at="diagram-map-skills-use"]');
  await until(() => m.part.skillUses && m.part.skillExtras && /none 1 /.test(words(box())), 'the squares');
  assert.equal(words(box()), 'Latest 40 sessions 10 or more 1 2 to 9 0 1 1 none 1 read with default or an agent 1 Prose 2 Web 1 Session 1');
  const tip = () => m.el.querySelector('[data-map-node-tip]');
  // A strip still taking its place scrolls, and a scroll closes the panel.
  await until(() => /Cut first/.test(words(m.card('yours:alpha'))), 'the strip');
  await tick(2);
  const says = { alpha: 'alpha Invoked in 12 of the latest 40 sessions, last ' + day(0) + ' Makes a text tight. Show its card', beta: 'beta Read with the default skill Show its card',
    default: 'default Not invoked in the latest 40 sessions Show its card', gamma: 'gamma Invoked in 1 of the latest 40 sessions, last ' + day(-7) + ' Show its card' };
  for (const [name, want] of Object.entries(says)) { press(box().querySelector(`[data-node="yours:${name}"]`)); await until(() => words(tip()) === want, want); }
  press([...tip().querySelectorAll('button')].find((b) => /Show its card/.test(b.textContent)));
  await until(() => m.part.skillSel === 'yours:gamma', 'its card');
  press(box().querySelector('[data-pick="prose"]'));
  await until(() => !m.root().querySelector('[data-row="yours:gamma"]'), 'the rows of Prose');
  assert.deepEqual([...m.root().querySelectorAll('[data-row]')].map((r) => r.dataset.row), ['yours:alpha', 'yours:beta']);
  // The squares of the other subjects are dimmed, and their cards still open.
  await until(() => m.card('yours:alpha'), 'a card of Prose');
  await tick(2);
  press(box().querySelector('[data-node="yours:gamma"]'));
  await until(() => words(tip()) === says.gamma, 'the panel');
  press([...tip().querySelectorAll('button')].find((b) => /Show its card/.test(b.textContent)));
  await until(() => m.root().querySelector('[data-row="yours:gamma"]')?.getAttribute('aria-selected') === 'true' && m.card('yours:gamma'), 'gamma\'s card');
  assert.equal(window.__app.mapCtx.skill, 'gamma');
  press(box().querySelector('[data-pick="prose"]'));
  await until(() => !m.root().querySelector('[data-row="yours:gamma"]'), 'Prose again');
  press(box().querySelector('[data-pick="prose"]'));
  await until(() => m.root().querySelector('[data-row="yours:gamma"]'), 'every row');
  m.done();
});

test('By week counts the sessions that invoked each skill, in the order picked, and names those none did', async () => {
  const m = await harness('skills');
  await until(() => m.part.skillWeekly && m.part.skillExtras, 'the weeks');
  m.part.skillLens = 'weeks';
  const weeks = () => m.el.querySelector('[data-map-skill-weeks]');
  const month = (n) => new Date(monday + n * 864e5).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  // A skill's line, from its name to its total, and the names in the order drawn.
  const said = () => readerSees(weeks()).split('\n'), names = () => said().filter((l) => ['alpha', 'gamma', 'old'].includes(l));
  await until(() => said().includes('alpha'), 'the grid');
  const line = (name) => { const at = said(); return at.slice(at.indexOf(name) + 1, at.indexOf(name) + 5); };
  assert.deepEqual(line('alpha'), [`[alpha: 2 of 2 sessions in the week of ${month(-7)}]`, '2', `[alpha: 1 of 1 sessions in the week of ${month(0)}]`, '1']);
  assert.match(words(weeks()), / sessions 2 2 1 5 alpha 2 1 3 gamma 1 1 old 1 1 Not in the latest 40 sessions 2 default beta/);
  assert.ok(said().includes('[Retired 2026-10-08]'));
  assert.deepEqual(names(), ['alpha', 'gamma', 'old']);
  const order = (text) => [...weeks().querySelectorAll('[role="radio"]')].find((b) => b.textContent === text).click();
  order('First invoked');
  await until(() => names().join() === 'old,alpha,gamma', 'the first first');
  order('Last invoked');
  await until(() => names().join() === 'alpha,gamma,old', 'the last first');
  // A cell takes the shade the key above gives its share of the week's sessions.
  const shade = (el) => (/bg-[\w/-]+/.exec(el.outerHTML) || [])[0], keyed = (text) => shade([...weeks().querySelectorAll('[aria-hidden] span')].find((e) => e.textContent === text));
  const cell = (text) => [...weeks().querySelectorAll('[data-title-tip]')].find((e) => e.dataset.titleTip.startsWith(text));
  assert.equal(new Set(['1%', '6%', '15%', '30%', '60%'].map(keyed)).size, 5);
  assert.deepEqual([shade(cell('alpha: 2')), shade(cell('gamma: 1'))], [keyed('60%'), keyed('30%')]);
  m.done();
});

test('an agent\'s card says when to use it, and its links open its skill, its program and its double in another repository', async () => {
  const m = await harness('agents');
  await until(() => m.part.agentsReg && m.part.estateAgents && m.part.programRows.length, 'the agents');
  const critic = await m.pick('portable:critic', /Read it all/);
  assert.equal(words(critic), 'Words Persona Judges a text. preloads alpha model sonnet memory user tools read only summon when a text is done. Critic Read it all. File header name critic description Judges a text. Use when a text is done. model sonnet');
  // The card stands as it was drawn, and the program's own icon takes the stock one's place once read.
  const mark = (sel) => critic.isConnected && critic.querySelector('[data-harness-program] ' + sel);
  await until(() => /<svg id="words"/.test(decodeURIComponent(mark('img')?.src)) && mark('i')?.style.display === 'none' && mark('img').style.display !== 'none', 'the program\'s own icon');
  m.root().querySelector('[data-swipe-cards]').click();
  const full = (sel) => [...document.querySelectorAll('[data-harness-card="portable:critic"] [data-harness-program] ' + sel)].find((e) => !e.closest('[data-harness-root]'));
  await until(() => /<svg id="words"/.test(decodeURIComponent(full('img')?.src)) && full('img').style.display !== 'none' && full('i').style.display === 'none', 'its icon full screen');
  window.history.back();
  await until(() => !full('img'), 'the cards to close');
  // Held down, Ctrl leaves the link to the browser, which would open it in a tab.
  let taken = null;
  window.addEventListener('click', (e) => { taken = e.defaultPrevented; e.preventDefault(); }, { once: true });
  press(critic.querySelector('[data-harness-skill="alpha"]'), 'click', { ctrlKey: true });
  assert.deepEqual([taken, m.went], [false, []]);
  press(critic.querySelector('[data-harness-skill="alpha"]'));
  press(critic.querySelector('[data-harness-program]'));
  const profile = critic.querySelector('[data-harness-persona="critic"]');
  assert.equal(profile.getAttribute('href'), '?view=personas&persona=critic&tab=agent');
  press(profile);
  m.part.agentSet = 'inline';
  const reader = await m.pick('alpha:reader', /One who checks each cut/);
  assert.match(words(reader), /^Checks each cut\. in alpha model haiku /);
  assert.equal(reader.querySelector('[data-harness-persona]'), null);
  assert.deepEqual([...reader.querySelectorAll('[data-harness-doc] [class~="rounded-sm"]')].map(words), ['The reader. One who checks each cut.'], 'its own paragraph is marked');
  m.part.agentSet = 'estate';
  const sorter = await m.pick('estate:' + HOME + ':sorter', /Sort\./);
  assert.match(words(sorter), /^Sorts rows\. model haiku also in plans Sort\./);
  press(sorter.querySelector('[data-harness-agent]'));
  assert.deepEqual(m.went, ['skills alpha', 'program words', 'persona critic agent', 'agents ' + PLANS + ':sorter']);
  m.part.agentSet = 'critic';
  m.part.agentQ = 'nobody';
  await until(() => /Nothing in this tab matches/.test(m.sees()), 'the words');
  m.done();
});
