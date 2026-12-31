// The Map's Connections tab over a small index: its Graph, Links and Gaps, read and tapped as a reader does.

import test from 'node:test';
import assert from 'node:assert/strict';
import { runLib, until } from './bootstrap.mjs';
import { mapPage, REGISTRY } from './map-page.mjs';
import { print, toData } from '../build/inquiry-data.mjs';

const { window, gh, problems, shown, open } = await mapPage();
runLib(window, 'lib/kits/traffic.js', 'lib/alpineComponents/connections-map.js');
window.document.dispatchEvent(new window.CustomEvent('alpine:init'));
Object.defineProperty(window.document, 'scrollingElement', { value: window.document.documentElement });

const Q = 'web-tools-private:inquiries/', T = 'home:chron/threads/', INDEX = REGISTRY + ':state/connected-web/explore.json';
const alpha = Q + 'alpha-aaa111.md', beta = Q + 'beta-bbb222.json', gamma = Q + 'gamma-ccc333.md', old = Q + 'old-ddd444.md';
const tools = T + 'tools.md', other = T + 'other.md', third = T + 'third.md', lab = 'home:projects/lab/README.md', den = 'home:projects/den/README.md';
const script = 'web-tools:lib/a.js', table = 'web-tools:data/x.csv', session = 'session:28cc5a0f', charter = 'web-tools-private:programs/Code/README.md';
const docs = Array.from({ length: 28 }, (_, i) => `home:docs/d${String(i + 10)}.md`);
const NODES = [
  [alpha, 'inquiry', 'Alpha question'], [beta, 'inquiry', 'Beta question'], [gamma, 'inquiry', 'Gamma question'], [old, 'inquiry', 'Old question'],
  [charter, 'file:md', 'Code'], [tools, 'thread', 'Tools'], [other, 'thread', 'Other'], [third, 'thread', 'Third'],
  [lab, 'file:md', 'README.md'], [den, 'file:md', 'README.md'], [script, 'file:script', ''], [table, 'file:csv', ''], [session, 'session', ''],
  ['home:gone.md', 'file:md', ''], ['web-tools:lost.md', 'file:md', ''], ['note:1', 'note', 'A note'], ['task:7', 'task', 'A task'],
  ['home:lone.md', 'file:md', ''], ['home:lone.json', 'file:json', ''], ['web-tools:odd.bin', 'file:other', ''],
  ...docs.map((k) => [k, 'file:md', '']),
];
const at = (k) => NODES.findIndex((n) => n[0] === k);
const link = (a, b, field, why = '', { tier = 2, state = 'direct' } = {}) => [at(a), at(b), tier, field, state, why];
const LINKS = [
  link(alpha, beta, 'inquiry ## Related', 'what **Beta** covers', { tier: 1 }), link(beta, alpha, 'inquiry ## Related', 'what Alpha covers', { tier: 1 }),
  link(alpha, old, 'inquiry ## Related', 'an old one', { tier: 1 }),
  ...docs.map((k) => link(alpha, k, 'Markdown link')),
  link(tools, lab, 'thread manifest link'), link(other, lab, 'thread manifest link'), link(tools, den, 'thread manifest link'), link(other, den, 'thread manifest link'),
  link(tools, script, 'thread manifest link'), link(third, script, 'thread manifest link'), link(tools, session, 'thread manifest link'),
  link(script, table, 'code-map loads', '4', { tier: 1 }), link(table, script, 'registry x.path', '', { tier: 1, state: 'moved' }), link(gamma, charter, 'Markdown link'),
  link('task:7', script, 'Markdown link'),
  ...['one', 'one', 'two', 'three', 'four'].map((why) => link(lab, 'home:gone.md', 'Markdown link', why, { state: 'missing' })),
  link('note:1', 'web-tools:lost.md', 'note about', '', { state: 'missing' }),
];
const SNAPSHOT = { schema: 'connected-web-map/1', nodes: NODES, links: LINKS, isolated: ['home:lone.md', 'home:lone.json', 'web-tools:odd.bin'].map(at), folders: [[at(lab), at('home:lone.md')]],
  refs: { home: 'a'.repeat(40), 'web-tools': 'b'.repeat(40), 'web-tools-private': 'c'.repeat(40) }, dates: { home: 1764979200, 'web-tools': 1764979200, 'web-tools-private': 1764979200 },
  subjects: { [tools]: 'What the tools do' }, skipped: ['home:big.bin'] };
const record = (id, title, program, status = 'open') => `---\nid: ${id}\ntitle: ${title}\n${program ? 'program: ' + program + '\n' : ''}status: ${status}\nopened: 2026-12-01\n---\n# ${title}\n`;
const RECORDS = {
  [REGISTRY + ':inquiries/alpha-aaa111.md']: record('alpha-aaa111', '"Alpha question"', 'Code'), [REGISTRY + ':inquiries/beta-bbb222.json']: print(toData(record('beta-bbb222', 'Beta question', 'Testing'))),
  [REGISTRY + ':inquiries/gamma-ccc333.md']: record('gamma-ccc333', 'Gamma question', ''), [REGISTRY + ':inquiries/old-ddd444.md']: record('old-ddd444', 'Old question', 'Code', 'closed'),
};

const visible = (el) => { for (let n = el; n?.nodeType === 1; n = n.parentElement) if (n.style.display === 'none') return false; return true; };
// What an element says, its hidden parts left out, a space between one part and the next.
const words = (el) => {
  const out = [], walk = (n) => { if (n.nodeType === 3) out.push(n.textContent); else if (n.nodeName !== 'TEMPLATE' && n.style?.display !== 'none') n.childNodes.forEach(walk); };
  if (el) walk(el);
  return out.join(' ').replace(/\s+/g, ' ').trim();
};
async function connections({ tab = 'connections', ctx = {}, files = {}, ready = true, app = {} } = {}) {
  const m = await open(tab, { host: '', token: true, files: { [INDEX]: SNAPSHOT, ...RECORDS, ...files }, app: {
    sidebarPrograms: [{ name: 'Code', label: 'Code program' }, { name: 'Testing' }], programIconSrc: (p) => p.name === 'Code' ? 'data:image/svg+xml,code' : '',
    goMapTab(t) { this.mapTab = t; }, mapCtx: ctx, ...app } });
  const root = await until(() => m.el.querySelector('[data-at="connections"]'), 'the tab');
  const all = (sel) => [...root.querySelectorAll(sel)].filter(visible);
  const button = (text, sel = 'button, a') => until(() => all(sel).find((b) => words(b) === text || b.getAttribute('aria-label') === text), 'the control ' + text);
  const tap = async (text, sel) => (await button(text, sel)).click();
  const set = (label, value, type = 'change') => { const el = root.querySelector(`[aria-label="${label}"]`); el.value = value; el.dispatchEvent(new window.Event(type, { bubbles: true })); };
  const shows = (re, what) => until(() => re.test(m.sees()), what || String(re));
  const list = () => all('[data-neighbor]').map((r) => words(r.querySelector('.font-medium')));
  if (ready) await until(() => root.querySelector('[data-connections]'), 'the index');
  return { ...m, root, all, button, tap, set, shows, list, search: (q) => set('Search connections', q, 'input') };
}

test('Programs hold their inquiries, and a program, a pair of programs and the closed ones each change the list', async () => {
  const m = await connections();
  const blocks = () => m.all('[data-block]').map((b) => [b.dataset.block, ...[...b.querySelectorAll('[data-inquiry]')].map(words)]);
  await until(() => blocks().length === 3, 'a block a program');
  assert.deepEqual(blocks(), [['Code', 'Alpha question'], ['Testing', 'Beta question'], ['', 'Gamma question']]);
  await m.shows(/3 inquiries, 1 without a program · 1 related pairs/);
  assert.equal((await m.button('1 related pairs between Code program and Testing')).textContent.trim(), '1');
  assert.ok(m.root.querySelector('[data-cell="Code+Code"]').disabled, 'no pair within Code while the closed one is out');
  const lit = () => m.all('[data-inquiry]').filter((a) => /bg-primary/.test(a.className)).map(words);
  m.root.querySelector(`[data-inquiry="${alpha}"]`).dispatchEvent(new window.Event('mouseenter'));
  await until(() => lit().join() === 'Beta question', 'the pointed-at inquiry lights the one it is related to');

  window.__app.sidebarPrograms = [{ name: 'Testing', label: 'Tests' }, { name: 'Code', label: 'Code program' }];
  await until(() => blocks()[0][0] === 'Testing', 'the programs in the order the sidebar now has them');
  window.__app.sidebarPrograms = [{ name: 'Code', label: 'Code program' }, { name: 'Testing' }];
  await until(() => blocks()[0][0] === 'Code', 'and back');

  const closed = m.root.querySelector('.toggle');
  closed.checked = true; closed.dispatchEvent(new window.Event('change'));
  await until(() => blocks()[0].length === 3, 'the closed one');
  assert.ok(m.all('[data-inquiry]').some((a) => words(a) === 'Old question closed'));
  assert.ok(!m.root.querySelector('[data-cell="Code+Code"]').disabled);

  await m.tap('Code program', '[data-group]');
  await until(() => blocks().length === 1, 'the program picked');
  assert.equal(m.root.querySelector('a[href^="?view=program"]').getAttribute('href'), '?view=program&program=Code');
  await until(() => m.all('[data-pair]').length, 'its pairs');
  const ends = () => m.all('[data-pair] button').map((b) => [words(b.querySelector('.font-medium')), words(b.querySelector('.text-sm.flex'))]);
  assert.deepEqual(ends(), [['Alpha question', '“what Beta covers”'], ['Beta question', '“what Alpha covers”']], 'the pair with the other program, each side in its own words');
  await m.tap('All programs');
  await until(() => blocks().length === 3, 'all of them');
  await m.tap('1 related pairs between Code program and Testing');
  await m.shows(/^1 related pairs$/m);
  await until(() => m.all('[data-pair]').length === 1, 'the pair');
  assert.equal(blocks().length, 0);
  await m.tap('All programs');
  // Under a finger the first touch names the pair, and the button opens it.
  const media = window.matchMedia;
  window.matchMedia = (q) => ({ ...media.call(window, q), matches: q === '(hover: none)' });
  try {
    await until(() => blocks().length === 3, 'every program');
    m.root.querySelector('[data-cell="Code+Testing"]').click();
    await until(() => words(m.root.querySelector('[data-cell-at]')) === 'Open 1 related pairs between Code program and Testing', 'the pair named');
    assert.equal(blocks().length, 3, 'and nothing opened');
    m.root.querySelector('[data-cell-at] button').click();
    await until(() => m.all('[data-pair]').length === 1, 'the pair opened');
    await m.tap('All programs');
    // A mark goes with the grid it was made in.
    await until(() => blocks().length === 3, 'every program again');
    m.root.querySelector('[data-cell="Code+Testing"]').click();
    await until(() => window.Alpine.$data(m.root.querySelector('[data-cell-at]')).cellAt, 'a cell marked');
    window.Alpine.$data(m.root.querySelector('[data-cell-at]')).navigate({ nearby: '' });
    assert.equal(window.Alpine.$data(m.root.querySelector('[data-cell-at]')).cellAt, null);
  } finally { window.matchMedia = media; }

  (await until(() => m.root.querySelector(`[data-inquiry="${alpha}"]`), 'the inquiry')).click();
  await until(() => words(m.root.querySelector('[data-picked]')) === 'Alpha question', 'the inquiry in the middle');
  await m.tap('Code program');
  await until(() => blocks().length === 1, 'its program again');
  await m.tap('Charter');
  await until(() => words(m.root.querySelector('[data-picked]')) === 'Code', 'the charter');
  m.done();
});

test('An item stands between what links to it and what it links to, and Back returns to the search and page left', async () => {
  const m = await connections({ ctx: { groupby: 'items' } });
  await m.shows(/items with a link/);
  const side = (id) => m.all(`[data-side="${id}"] [data-neighbor]`);
  m.search('d');
  await m.shows(/^1 \/ 2$/m, 'two pages of matches');
  await m.tap('Next');
  await m.shows(/^2 \/ 2$/m);
  const left = m.list();
  assert.ok(left.length > 0 && left.length < 20);
  await m.tap('Previous'); await m.shows(/^1 \/ 2$/m); await m.tap('Next'); await m.shows(/^2 \/ 2$/m);
  m.all('[data-neighbor] button')[0].click();
  await until(() => m.root.querySelector('[data-picked]'), 'the item');
  assert.equal(words(side('in')[0].querySelector('.font-medium')), 'Alpha question');
  const name = m.root.querySelector('[data-picked]');
  name.getBoundingClientRect = () => ({ top: -900 });
  shown.length = 0;
  side('in')[0].click();
  await until(() => words(m.root.querySelector('[data-picked]')) === 'Alpha question', 'the item that links to it');
  await until(() => shown.includes(name), 'its name, off the screen before');
  delete name.getBoundingClientRect;

  assert.deepEqual([side('in').length, side('out').length], [1, 12], 'a long side opens in part');
  assert.match(words(side('in')[0]), /^Beta question “what Alpha covers”/, 'the reason, quoted from the item that gives it');
  assert.ok(side('out').some((r) => /^Beta question what Beta covers/.test(words(r))), 'and its own, plain');
  await m.shows(/^30 linked items$/m); await m.shows(/^1 both ways$/m);
  await m.tap('All 30');
  await until(() => side('out').length === 30, 'the rest');
  await m.tap('Inquiries 2');
  await until(() => side('out').length === 2, 'one type alone');
  m.search('old');
  await until(() => side('out').length === 1 && !side('in').length, 'and one name');
  assert.equal(m.root.querySelector('[data-connections] .btn-primary[href]').getAttribute('href').split('?')[1], 'view=inquiries&item=alpha-aaa111');
  side('out')[0].dispatchEvent(new window.Event('mouseenter'));
  await until(() => /bg-primary/.test(side('out')[0].className), 'the pointed-at row');
  side('out')[0].dispatchEvent(new window.Event('mouseleave'));
  await m.tap('All 31 references');
  await until(() => m.root.querySelector('[data-at="connection-links"]'), 'its references');
  assert.equal(window.__app.mapTab, 'links');
  window.__app.mapTab = 'connections';
  await m.tap('Back');
  await until(() => m.root.querySelector('[data-at="connection-groups"]'), 'the list');
  m.done();

  const again = await connections({ ctx: { groupby: 'items' } });
  again.search('d');
  await again.shows(/^1 \/ 2$/m); await again.tap('Next'); await again.shows(/^2 \/ 2$/m);
  again.all('[data-neighbor] button')[0].click();
  await again.tap('Back');
  await until(() => again.root.querySelector('[data-find-input]').value === 'd' && /^2 \/ 2$/m.test(again.sees()), 'the search and the page');
  assert.deepEqual(again.list(), left);
  again.done();

  const gone = await connections({ ctx: { focus: 'home:nowhere.md' } });
  await gone.shows(/absent from the current index/);
  gone.done();
});

test('View by counts the references between two groups, and a group picked is the list beside them', async () => {
  const m = await connections();
  const grid = () => m.all('[data-group]').map((b) => [words(b), words(b.closest('tr').children[1])]);
  const choose = async (lens, head) => { m.set('View by', lens); await until(() => m.all('th').some((t) => words(t) === head), head); };
  await choose('type', 'Type');
  assert.deepEqual(grid().slice(0, 2), [['Markdown', '31'], ['Inquiries', '4']]);
  assert.equal(words(await m.button('29 references between Markdown and Inquiries')), '29');
  await m.tap('Threads', '[data-group]');
  await m.shows(/^3 in Threads$/m);
  assert.deepEqual(m.list().sort(), ['Other', 'Third', 'Tools']);
  await m.tap('Threads', '[data-group]');
  await m.shows(/items with a link/);
  await choose('repo', 'Repository');
  assert.deepEqual(grid().map((r) => r[0]), ['home', 'web-tools-private', 'web-tools']);
  await m.shows(/40 of 43 linked items are in one/);
  await choose('project', 'Project');
  assert.deepEqual(grid(), [['den', '1'], ['lab', '1']]);
  assert.deepEqual(m.list(), ['den/README.md', 'lab/README.md'], 'two of one name each have their folder');
  assert.equal(m.root.querySelector('option[value="role"]'), null, 'no inferred roles in the menu');
  m.set('View by', 'items');
  await m.tap('Sessions 1');
  await until(() => m.list().join() === 'Session cc5a0f', 'the one session, by the end of its id');
  await m.tap('Scripts 1');
  await m.shows(/^1 in Scripts$/m);
  const cell = await m.button('1 Tables');
  assert.match(cell.getAttribute('style'), /primary\) \d+%/, 'a cell is shaded by its share');
  cell.click();
  await until(() => m.root.querySelector('[data-picked]'), 'the script');
  await until(() => m.all('[data-side] [data-neighbor]').length === 2, 'its table, on both sides, and nothing else');
  await m.tap('Back');
  await m.tap('All');
  assert.equal(window.__app.mapCtx.bucket, '');
  m.done();
});

test('Saved Role links retain the chosen group until the reader changes views', async () => {
  const m = await connections({ctx:{groupby:'role', bucket:'Knowledge'}});
  await m.shows(/in Knowledge/);
  const select = m.root.querySelector('[aria-label="View by"]');
  assert.equal(select.value, 'role');
  const knowledge = m.root.querySelector('[data-group="Knowledge"]').closest('th');
  assert.deepEqual([...knowledge.querySelectorAll('[data-title-tip]')].map((i) => i.dataset.titleTip), ['Markdown', 'Threads']);
  m.set('View by','subject');
  await m.shows(/3 threads/);
  assert.equal(select.value, 'subject');
  assert.equal(select.querySelector('[value="role"]'), null);
  assert.equal(words(select.querySelector('[value="subject"]')), 'Home threads');
  assert.equal(window.__app.mapCtx.bucket, '');
  m.done();
});

test('A turned page opens at its heading, in Links, in Connections and in the shared items', async () => {
  const both = Array.from({ length: 9 }, (_, i) => `home:docs/s${i}.md`);
  const nodes = [...NODES, ...both.map((k) => [k, 'file:md', ''])], at = (k) => nodes.findIndex((n) => n[0] === k);
  const files = { [INDEX]: { ...SNAPSHOT, nodes, links: [...LINKS, ...both.flatMap((k) => [tools, other].map((t) => [at(t), at(k), 2, 'thread manifest link', 'direct', '']))] } };
  const turned = async (opts, heading, ready) => {
    const m = await connections(opts);
    await ready?.(m);
    await m.shows(/^1 \/ 2$/m);
    for (const [way, page] of [['Next', /^2 \/ 2$/m], ['Previous', /^1 \/ 2$/m]]) {
      shown.length = 0;
      await m.tap(way);
      await m.shows(page);
      await until(() => shown.length, 'the turned page brought into view after ' + way);
      assert.deepEqual(shown.map((el) => el === m.root ? 'the whole tab' : words(el)), [words(m.root.querySelector(heading))], way);
    }
    m.done();
  };
  await turned({ tab: 'links' }, '[data-at="connection-links"] h2');
  await turned({ ctx: { groupby: 'items' } }, '[data-results] strong', (m) => m.search('d'));
  await turned({ ctx: { groupby: 'subject', bucket: '*' }, files }, '[data-overlap-results] > p');
});

test('A link that names a role alone opens the roles, and one that names a program its program', async () => {
  let m = await connections({ctx:{bucket:'Knowledge'}});
  await m.shows(/in Knowledge/);
  assert.equal(m.root.querySelector('[aria-label="View by"]').value, 'role');
  await m.tap('Inquiry', '[data-group]');
  await m.shows(/in Inquiry/);
  await m.tap('Inquiry', '[data-group]');
  await m.shows(/items with a link/);
  assert.equal(m.root.querySelector('[aria-label="View by"]').value, 'role', 'no role picked, and still by role');
  m.done();
  m = await connections({ctx:{bucket:'Knowledge'},app:{sidebarPrograms:[{name:'Knowledge',label:'Known'}]}});
  await until(() => m.root.querySelector('a[href^="?view=program"]'), 'the program of that name');
  m.done();
});

test('An item can be filtered by the description on its own source link', async () => {
  const files = {[INDEX]:{...SNAPSHOT, links:[...LINKS,link(alpha,beta,'Markdown link','the cost estimate')]}};
  const m = await connections({ctx:{focus:alpha},files});
  m.search('cost estimate');
  await until(() => m.all('[data-side="out"] [data-neighbor]').length === 1, 'one matching source');
  assert.deepEqual(m.list(), ['Beta question']);
  assert.match(words(m.all('[data-side="out"] [data-neighbor]')[0]),/the cost estimate/);
  assert.equal(m.all('[data-side="in"] [data-neighbor]').length, 0, 'the incoming link has a different description');
  m.done();
});

test('More groups than the table holds are shown ten at a time, and a pick turns to the ten it is in', async () => {
  const project = (i) => `home:projects/p${String(i + 10)}/a.md`;
  const nodes = [...Array.from({ length: 12 }, (_, i) => [project(i), 'file:md', '']), ['home:top.md', 'file:md', '']];
  const m = await connections({ ctx: { groupby: 'project' }, files: { [INDEX]: { ...SNAPSHOT, nodes, isolated: [], folders: [], subjects: {},
    links: nodes.slice(0, 12).map((_, i) => [12, i, 2, 'Markdown link', 'direct', '']) } } });
  const groups = () => m.all('[data-group]').map((b) => words(b));
  await m.shows(/^1 to 10 of 12 groups · 12 of 13 linked items are in one$/m);
  assert.deepEqual([groups()[0], groups().length], ['p10', 10]);
  m.set('Choose a group', 'p21');
  await m.shows(/^11 to 12 of 12 groups/m);
  assert.deepEqual(groups(), ['p20', 'p21']);
  await m.shows(/^1 in p21$/m);
  m.done();
});

test('Subjects show what they share: a subject, a line and an item each open their own', async () => {
  const m = await connections({ ctx: { groupby: 'subject' } });
  const node = (k) => m.root.querySelector(`[data-subject-node="${k}"]`);
  const pairs = () => m.all('[data-overlap-pair]').map(words);
  await until(() => pairs().length === 2, 'the pairs');
  await m.shows(/3 threads · 2 pairs · 3 shared items/);
  const bars = () => m.all('[data-overlap-pair] [style*="width"]').map((b) => b.style.width);
  assert.deepEqual(bars(), ['100%', '50%'], 'a bar as long as what the pair shares');
  assert.match(pairs()[0], /2$/); assert.match(pairs()[0], /Tools/); assert.match(pairs()[0], /Other/);
  const lines = () => [...m.root.querySelectorAll('[data-pair-index] title')].map((t) => t.textContent);
  assert.deepEqual(lines().sort(), ['Other × Tools · 2 shared items', 'Third × Tools · 1 shared item']);
  assert.deepEqual(m.all('[data-subject-node]').map((e) => words(e) + ' ' + e.style.top), ['Other 0px', 'Tools 0px', 'Third 36px'], 'two banks of names, in reading order');
  const toThird = () => [...m.root.querySelectorAll('[data-pair-index]')].find((p) => /Third/.test(p.textContent));
  toThird().dispatchEvent(new window.Event('click', { bubbles: true }));
  await m.shows(/^Third × Tools$/m); await m.shows(/^1 shared item$/m);
  await m.tap('Show all');
  await until(() => pairs().length === 2, 'all again');
  // The row tapped goes with the list, and what the two share comes into view all the same.
  const results = m.root.querySelector('[data-overlap-results]'), place = results.getBoundingClientRect;
  results.getBoundingClientRect = () => ({ top: 5000 });
  shown.length = 0;
  m.all('[data-overlap-pair]').find((b) => /Third/.test(words(b))).click();
  await until(() => shown.includes(results), 'the results of the pair');
  results.getBoundingClientRect = place;
  await m.tap('Show all');
  await until(() => pairs().length === 2, 'and all once more');

  node(tools).click();
  await until(() => node(tools).getAttribute('aria-pressed') === 'true', 'the subject');
  assert.deepEqual(pairs(), ['Other 2', 'Third 1']);
  await m.tap('Shared items · 3');
  const items = () => m.all('[data-shared-item]').map((b) => words(b.firstElementChild));
  await until(() => items().length === 3, 'its shared items');
  m.search('a.js');
  await until(() => items().join() === 'a.js', 'the one searched for');
  m.search('nothing like it');
  await m.shows(/No matches\. Clear the search/);
  m.search('');
  await m.tap('Pairs · 2');
  await until(() => pairs().length === 2, 'its pairs');
  node(other).click();
  await m.shows(/^Other × Tools$|^Tools × Other$/m);
  await until(() => items().length === 2, 'what the two share');
  await m.tap('View source links');
  await until(() => m.root.querySelector('[data-at="connection-links"]'), 'the links');
  await m.shows(/^4 thread links for shared items, including repeated citations$/m);
  window.__app.mapTab = 'connections';
  await m.tap('Related threads');
  await until(() => pairs().length === 2, 'back to the one subject');
  toThird().dispatchEvent(new window.Event('click', { bubbles: true }));
  await until(() => items().join() === 'a.js', 'the line tapped from one of its ends');
  m.all('[data-shared-item]')[0].click();
  await until(() => words(m.root.querySelector('[data-picked]')) === 'a.js', 'the item');
  const mark = m.root.querySelector('[data-picked] i');
  assert.ok(mark.outerHTML.includes(window.ConnectionIndex.icon(mark.getAttribute('aria-label'))), 'the mark of its type');
  await m.tap('Third');
  await until(() => m.root.querySelector('[data-subject-card]'), 'its subject');
  await m.shows(/^Third$/m);

  assert.deepEqual([...m.root.querySelector('[aria-label="Choose a Home thread"]').options].map(words).slice(-3), ['Other', 'Third', 'Tools'], 'the subjects by name');
  m.set('Choose a Home thread', tools);
  await m.shows(/^What the tools do$/m); await m.shows(/^5 items including the thread$/m);
  assert.match(m.root.querySelector('[data-subject-card] a').href, /file=chron%2Fthreads%2Ftools\.md$/);
  m.root.querySelector('.checkbox').dispatchEvent(new window.Event('change'));
  await m.shows(/^5 items including the thread · 4 one step away$/m);
  await m.shows(/^Linked from README\.md$|^Linked from a\.js$/m, 'why each is there');
  m.set('View by', 'type');
  // Its list stands under the screen, so the pick brings it up.
  const list = m.root.querySelector('[data-results]');
  list.getBoundingClientRect = () => ({ top: 5000 });
  shown.length = 0;
  await m.tap('Threads 3');
  await until(() => window.__app.mapCtx.bucket === 'Threads', 'the group in the card');
  await until(() => shown.includes(list), 'its list');
  delete list.getBoundingClientRect;
  await m.tap('Clear thread');
  await until(() => !visible(m.root.querySelector('[data-subject-card]')), 'no subject');
  m.search('readme');
  await m.tap('Map matches');
  await m.shows(/^\d+ name or address matches$/m); await m.shows(/Name or address matches “readme”/);
  m.done();

  const bad = await connections({ ctx: { groupby: 'subject', subjectkey: 'home:none.md' } });
  await bad.shows(/This selection is unavailable in the current index/);
  bad.done();
});

test('A link the code map and a registry both report counts under each, and either filter finds it', async () => {
  const twin = link(table, script, 'registry kits.used_by', '', { tier: 1 });
  const m = await connections({ tab: 'links', files: { [INDEX]: { ...SNAPSHOT, links: [...LINKS, twin] } } });
  const chip = (k) => m.root.querySelector(`[data-record="${k}"]`);
  await until(() => chip('registry'), 'the records');
  assert.deepEqual(['code-map', 'registry'].map((k) => words(chip(k))), ['Code map 1', 'Registry 2']);
  chip('registry').click();
  await m.shows(/^2 references$/m); await m.shows(/^Code map: loads · Registry: kits used by$/m);
  m.done();
});

test('Links filter by state and by the record that states them, and an item\'s own name what links to it', async () => {
  const m = await connections({ tab: 'links' });
  const heads = () => m.all('[data-end]').map((b) => [b.dataset.end, words(b.firstElementChild)]);
  const chip = (k) => m.root.querySelector(`[data-record="${k}"]`);
  await until(() => heads().length === 50, 'a page of links');
  await m.tap('Next');
  await until(() => heads().length < 50, 'the rest');
  assert.equal(words(chip('inquiry')), 'Inquiry 3');
  chip('code-map').click();
  await m.shows(/^1 reference$/m); await m.shows(/^Code map: loads$/m); await m.shows(/^Clause 4$/m);
  assert.deepEqual(heads(), [['From', 'a.js'], ['To', 'x.csv']]);
  assert.equal(words(chip('inquiry')), 'Inquiry 3', 'the others keep their counts');
  chip('code-map').click();
  await until(() => heads().length === 50, 'every record');
  m.set('Filter references', 'moved');
  await m.shows(/^1 reference$/m); await m.shows(/^Moved$/m);
  m.set('Filter references', 'missing');
  await m.shows(/^6 references$/m);
  assert.ok(m.all('[data-end="To"]').every((b) => b.disabled), 'a target that is not there does not open');
  m.search('three');
  await m.shows(/^1 reference$/m);
  await m.tap('All');
  await until(() => heads().length === 50, 'all again');
  window.__app.setMapCtx({ focus: script });
  await m.shows(/^Linked from$/m);
  assert.deepEqual(heads().filter((h) => h[1] === 'x.csv').map((h) => h[0]).sort(), ['Linked from', 'Links to'], 'each way named from the item in focus');
  assert.deepEqual(heads().filter((h) => h[0] === 'Links to').map((h) => h[1]), ['x.csv']);
  assert.ok(heads().some((h) => h[0] === 'Linked from' && h[1] === 'Tools'));
  await m.tap('Tools', '.btn-xs');
  await until(() => window.__app.mapCtx.subjectkey === tools, 'the subject it belongs to');
  m.done();
});

test('Gaps draw each repository by what is linked, and a part of a bar narrows the list to its files', async () => {
  const m = await connections({ tab: 'coverage' });
  const bar = (k) => m.root.querySelector(`[data-cov="${k}"]`);
  await until(() => bar('home|missing'), 'the bars');
  await m.shows(/Not indexed: home:big\.bin/);
  assert.equal(words(bar('home|missing')), '5 unresolved');
  assert.equal(words(bar('*|missing').parentElement), 'Notes 1 unresolved', 'a source that is no repository has its own line');
  assert.equal(bar('home|file:md').getAttribute('aria-label'), 'home, unlinked Markdown, 1');
  const figure = words(m.root.querySelector('[data-diagram="map-coverage-repos"]'));
  assert.match(figure, /Something links to it 31 Unlinked:.* As of \S+ home 30 of 32 files linked 5 unresolved/);
  assert.deepEqual([...figure.matchAll(/(\d+) of (\d+) files linked/g)].map((r) => r.slice(1).join()), ['30,32', '0,1', '1,1'], 'the largest repository first');
  await m.shows(/^2 missing targets$/m);
  const sources = () => m.all('[data-target]')[0].querySelectorAll('[data-end="Source"]');
  assert.equal(sources().length, 1, 'one line for the record that names it five times');
  assert.match(words(sources()[0]), /×5 Markdown link · one, two, three, four/);
  assert.match(words(m.all('[data-target]')[0]), /home:gone\.md 5 references/, 'the path once');
  bar('*|missing').click();
  await m.shows(/^1 missing target, 1 references in Notes$/m);
  await m.tap('All repositories');
  await m.shows(/^2 missing targets/m);
  bar('home|file:json').click();
  await m.shows(/^1 unlinked files in home, JSON$/m);
  assert.equal(bar('home|file:json').getAttribute('aria-pressed'), 'true');
  bar('home|file:md').click();
  await m.shows(/^1 unlinked files in home, Markdown$/m); await m.shows(/^Folder README$/m);
  bar('home|file:md').click();
  await m.shows(/^2 missing targets/m, 'the same part lets go');
  await m.tap('Unlinked files 3');
  await m.shows(/^3 unlinked files$/m);
  m.search('lone.md');
  await m.shows(/^1 unlinked files$/m);
  m.all('[data-end="File"]')[0].click();
  await until(() => /lone\.md$/.test(words(m.root.querySelector('[data-picked]'))), 'the file, in the Graph');
  assert.equal(window.__app.mapTab, 'connections');
  m.done();
});

test('An index that cannot be read says whether the token, GitHub or the file is at fault, and Retry reads it', async () => {
  let asked = 0;
  const m = await connections({ ready: false, files: { [INDEX]: 403 }, app: { goHere: () => { asked++; } } });
  await m.shows(/This token cannot read web-tools-private/);
  await m.tap('Change the token');
  assert.equal(asked, 1);
  gh.files[INDEX] = { schema: 'other' };
  await m.tap('Retry');
  await m.shows(/was read, and it could not be understood/);
  gh.files[INDEX] = SNAPSHOT;
  await m.tap('Retry');
  await until(() => m.root.querySelector('[data-block]'), 'the index');
  m.done();
});
