// Verifies kits/figure-lanes.js, the HTML lanes a declared diagram (`diagrams`
// in web-tools-private's .web-tools.json) is drawn in: the Lenovo jobs in lanes by what starts each
// one, the daemon tick's steps numbered in order with daemon rows nested
// under their schedule, and the session processing diagram's lanes in stages
// with the material and condition on each arrow, each with its compact form. Loaded via the bootstrap's
// loadKit, so what is tested is what pages run.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadKit } from './bootstrap.mjs';
import { repoRoot } from '../repo-root.mjs';

const win = {};
new Function('window', readFileSync(path.join(repoRoot, 'lib/vanilla-bundle.js'), 'utf8'))(win);
const { FigureLanes: L } = loadKit('figure-lanes.js', { window: { esc: win.esc } });

// A UTC clock time in the rows, as the figure draws it for this machine's zone.
const local = (h, m) => { const d = new Date(); d.setUTCHours(h, m, 0, 0); return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };

const JOBS = [
  { id: 'capture', label: 'Local capture', script: 'o/r:desktop/worker/local_activity.py', starts: 'desktop', cron: 'every 15 min', gate: 'a conversation changed', call: 'script', writes_to: 'main;background', confirmed: 'yes' },
  { id: 'poller', label: 'Daemon poller', script: 'o/r:tools/poll_followup.py', starts: 'tick', tick_order: '0', gate: 'main moved', call: 'script', confirmed: 'yes' },
  { id: 'step1', label: 'Turn summaries', script: 'o/r:tools/gemini_followup.py', starts: 'tick', tick_order: '1', gate: 'record changed', call: 'text', writes_to: 'background', note: 'ph-stack up to 5 records', confirmed: 'yes' },
  { id: 'flags', label: 'Preference flags', within: 'step1', starts: 'inside', tick_order: '1', call: 'text', confirmed: 'yes' },
  { id: 'step2', label: 'Title and topics', starts: 'tick', tick_order: '1', call: 'text', writes_to: 'background', confirmed: 'yes' },
  { id: 'cache', label: 'Sessions cache', starts: 'tick', tick_order: '2', call: 'script', writes_to: 'main', confirmed: 'yes' },
  { id: 'rows', label: 'Daemon rows', starts: 'tick', tick_order: '3', call: 'script', confirmed: 'yes' },
  { id: 'news', label: 'News <connections>', starts: 'schedule', tick_order: '3', cron: 'daily 04:10 UTC', call: 'text', writes_to: 'home', confirmed: 'yes' },
  { id: 'threads', label: 'Workthreads', starts: 'hand', call: 'agent', writes_to: 'background', confirmed: 'no' },
  { id: '', label: 'no id' },
];
const EDGES = [
  { from: 'poller', to: 'step1', via: 'runs per record' },
  { from: 'step1', to: 'step2', via: 'turn summaries' },
  { from: 'step2', to: 'threads', via: '14 days of companions' },
  { from: 'rows', to: 'news', via: 'daemon row' },
  { from: 'capture', to: 'poller', via: 'records on main' },
];
const LANES = { by: 'starts', rows: [{ key: 'tick', label: 'Each daemon tick' }, { key: 'desktop', label: 'Desktop app' }, { key: 'hand', label: 'By hand', icon: 'ph-hand' }] };

test('jobs: lanes by what starts each job, the tick lane in numbered steps', () => {
  const m = L.jobs(JOBS, EDGES, LANES);
  assert.deepEqual(m.lanes.map(l => [l.key, l.label, l.head?.id || '', l.steps.map(s => s.n + ':' + s.rows.map(r => r.id).join('+')), l.boxes.map(r => r.id)]), [
    ['tick', 'Each daemon tick', 'poller', ['1:step1+step2', '2:cache', '3:rows'], []],
    ['desktop', 'Desktop app', '', [], ['capture']],
    ['hand', 'By hand', '', [], ['threads']],
  ]);
  assert.deepEqual(m.runs.get('rows').map(r => r.id), ['news'], 'a scheduled row in a step nests under the step\'s tick box');
  assert.deepEqual(m.inside.get('step1').map(r => r.id), ['flags'], 'a within row nests inside its host');
  assert.deepEqual(m.order.map(o => o.id), ['poller', 'step1', 'flags', 'step2', 'cache', 'rows', 'news', 'capture', 'threads'], 'reading order follows the lanes');
  assert.deepEqual(m.legend.call, ['text', 'agent', 'script']);
  assert.ok(m.legend.dashed && m.legend.gate && m.legend.cron);
});

test('jobsHtml: chips, amber conditions, dashes, escaping and selection', () => {
  const m = L.jobs(JOBS, EDGES, LANES);
  const links = new Map([['step2', { fig: 'session-flow', id: 'topics', label: 'Session processing' }]]);
  const html = L.jobsHtml(m, { sel: 'cache', links });
  assert.match(html, /data-node="cache"[^>]*aria-selected="true"/);
  assert.match(html, /data-node="step1"[^>]*aria-selected="false"/);
  assert.equal((html.match(/data-part="step"/g) || []).length, 3, 'one numbered badge a step');
  assert.match(html, /data-part="gate"><i [^>]*><\/i><span[^>]*>if record changed</, 'a condition is an amber chip');
  assert.match(html, /News &lt;connections&gt;/, 'text is escaped');
  assert.ok(html.includes('daily ' + local(4, 10)), 'a nested daemon row shows its schedule, in the reader\'s time');
  assert.match(html, /data-fig-link="session-flow" data-fig-item="topics"/, 'a shared job links to the other figure');
  assert.match(html, /data-node="threads"[^>]*class="[^"]*border-dashed/, 'an unconfirmed job is dashed');
  assert.match(html, />home</, 'another repository is named on its chip');
  assert.ok(!/To Title and topics/.test(html), 'an edge drawn as a step arrow is not repeated as a line');
  assert.match(html, /From Title and topics: 14 days of companions/, 'an edge across lanes is a line on the box');
  assert.ok(!/no id/.test(html), 'a row without an id is dropped');
});

const FLOW = [
  { id: 'cloud', stage: 'sources', kind: 'lane', label: 'Cloud sessions', starts: 'stop', when: 'each Stop hook', confirmed: 'yes', evidence: 'on-stop.sh:44' },
  { id: 'cloud-from', lane: 'cloud', kind: 'input', label: 'A cloud session', items: 'ph-info The only copy' },
  { id: 'cloud-step', lane: 'cloud', kind: 'step', label: 'Record writer', call: 'script', script: 'o/r:tools/on-stop.sh;o/r:tools/record.py' },
  { id: 'cloud-out', lane: 'cloud', kind: 'output', items: 'sessions/YYYY/MM/x.json', writes_to: 'main' },
  { id: 'record', stage: 'record', kind: 'lane', label: 'The session record', items: 'ph-folder sessions/ on main', writes_to: 'main' },
  { id: 'record-1', lane: 'record', kind: 'field', group: 'What the owner typed', icon: 'ph-user', label: 'prompts' },
  { id: 'topics', stage: 'processing', kind: 'lane', label: 'Topics', starts: 'tick', when: 'each daemon tick', jobs: 'step1;step2;missing' },
  { id: 'topics-in', lane: 'topics', kind: 'input', label: 'Recent records' },
  { id: 'topics-step', lane: 'topics', kind: 'step', label: 'Two calls', call: 'text', script: 'o/r:tools/gemini_followup.py' },
  { id: 'topics-out', lane: 'topics', kind: 'output', items: 'sessions/topics/x.json|state/session-topics.json', writes_to: 'background' },
  { id: 'topics-read', lane: 'topics', kind: 'reader', icon: 'ph-rows', label: 'Sessions view' },
  { id: 'gap', stage: 'processing', kind: 'note', group: 'Found while checking', icon: 'ph-bug', label: 'A <wrapper> stays' },
];
const FLOW_EDGES = [
  { from: 'cloud-from', to: 'cloud-step', via: 'transcript lines', icon: 'ph-file-text', gate: 'the session idles' },
  { from: 'cloud-step', to: 'cloud-out', via: 'record JSON' },
  { from: 'cloud-out', to: 'record' },
  { from: 'record', to: 'topics-in', via: 'record JSON' },
  { from: 'topics-in', to: 'topics-step', via: 'exchange text', gate: 'record changed', confirmed: 'no' },
];
const STAGES = { by: 'stage', rows: [{ key: 'sources', label: 'Sources', cols: ['From', 'Step', 'Writes', 'Goes to'] }, { key: 'record', label: 'The record' }, { key: 'processing', label: 'Processing' }] };

test('compact: a row per job in px, bands by what starts it, the steps numbered in order', () => {
  const m = L.jobs(JOBS, EDGES, LANES), c = L.compact(m);
  const at = Object.fromEntries(c.rows.map(t => [t.id, t]));
  assert.deepEqual(c.rows.map(t => t.id), ['capture', 'poller', 'step1', 'flags', 'step2', 'cache', 'rows', 'news', 'threads'], 'one row per job, top to bottom');
  assert.deepEqual(c.bands.map(l => l.key), ['desktop', 'tick', 'hand'], 'the lane that feeds the head is above the tick lane, the other below');
  assert.deepEqual(c.rows.filter(t => t.n).map(t => t.n + ' ' + t.id), ['1 step1', '2 cache', '3 rows'], 'a step has one number');
  assert.equal(at.poller.name, 'Each daemon tick', 'the head is its band\'s heading');
  // A row that belongs to a step is indented under it.
  assert.deepEqual(c.rows.filter(t => t.host).map(t => t.id + '<' + t.host), ['flags<step1', 'step2<step1', 'news<rows']);
  for (const id of ['flags', 'step2', 'news']) assert.ok(at[id].x > at[at[id].host].x, id + ' is indented');
  // No two rows overlap, and each is inside its band and the frame.
  c.rows.forEach((t, i) => {
    const b = c.bands.find(l => l.key === t.lane);
    assert.ok(t.y >= b.y && t.y + t.h <= b.y + b.h && t.y + t.h <= c.h, t.id + ' is inside its band');
    if (i) assert.ok(t.y >= c.rows[i - 1].y + c.rows[i - 1].h, t.id + ' is below the row before it');
  });
  assert.ok(c.w <= 350, 'fits a phone\'s width: ' + c.w);
  // What starts a row: its own words, else its schedule, else its condition.
  assert.deepEqual([at.capture.when, at.step1.when, at.cache.when], ['every 15 min', 'if record changed', '']);
  const own = L.compact(L.jobs(JOBS.map(r => r.id === 'step1' ? { ...r, short: 'Summaries', when: 'if changed' } : r), EDGES, LANES)).rows.find(t => t.id === 'step1');
  assert.deepEqual([own.name, own.when, own.label], ['Summaries', 'if changed', 'Turn summaries']);
  assert.deepEqual(at.threads.trade, { to: false, name: 'Title and topics' }, 'a row nothing starts names its partner');
  // An arrow per edge between bands, each on its own rail where they overlap.
  assert.deepEqual(c.arrows.map(a => a.from + '>' + a.to).sort(), ['capture>poller', 'step2>threads']);
  for (const a of c.arrows) assert.match(a.d, /^M[\d.]+ [\d.]+([HV][\d.]+)+$/, 'an arrow is straight segments: ' + a.d);
  const more = L.compact(L.jobs(JOBS, [...EDGES, { from: 'threads', to: 'cache' }], LANES)).arrows.filter(a => a.from === 'threads' || a.to === 'threads');
  assert.equal(new Set(more.map(a => a.rail)).size, 2, 'arrows that overlap take separate rails');
});

test('compact: steps are drawn, and their arrows, where no row is the one they run under', () => {
  const c = L.compact(L.jobs(JOBS.map(r => r.id === 'poller' ? { ...r, tick_order: '', starts: 'elsewhere' } : r), EDGES, LANES));
  assert.deepEqual(c.rows.filter(t => t.n).map(t => t.id), ['step1', 'cache', 'rows']);
  assert.deepEqual(c.arrows.map(a => a.from + '>' + a.to).sort(), ['capture>poller', 'poller>step1', 'step2>threads']);
});

test('compactHtml: names, what starts each job, a key, the pick and its arrow marked', () => {
  const m = L.jobs(JOBS, EDGES, LANES), html = L.compactHtml(m, { sel: 'threads' });
  const row = id => html.match(new RegExp('<button[^>]*data-node="' + id + '"[\\s\\S]*?</button>'))[0];
  assert.match(html, /data-diagram="program-figure-compact"/);
  assert.equal((html.match(/data-part="(job|head)"/g) || []).length, 9);
  for (const name of ['Desktop app', 'Each daemon tick', 'By hand']) assert.ok(html.includes('>' + name + '<'), name + ' heads its band');
  assert.match(row('news'), />News &lt;connections&gt;<[\s\S]*data-part="when">daily \d/, 'a name and a schedule, escaped');
  assert.ok(row('news').includes('daily ' + local(4, 10)), 'the schedule is in the reader\'s time');
  assert.match(row('threads'), /aria-selected="true"/);
  assert.match(row('threads'), /opacity-60/, 'a job not confirmed in code is fainter');
  assert.match(row('threads'), /data-part="trade"><span>from<\/span>[\s\S]*Title and topics/);
  assert.match(html, /<path class="text-primary"[^>]*data-from="step2" data-to="threads"/, 'the picked job\'s arrow is marked');
  assert.doesNotMatch(html, /<path class="text-primary"[^>]*data-from="capture"/);
  const key = html.slice(html.indexOf('data-part="compact-key"'));
  for (const w of ['Gemini text', 'Gemini agent', 'Plain script', 'data']) assert.ok(key.includes(w), 'the key names ' + w);
});

test('a box that runs part of a longer list says how many, and opens the list', () => {
  const m = L.jobs(JOBS, EDGES, LANES), rest = { id: 'rows', total: 23, tab: 'scheduled', noun: 'scheduled jobs' };
  assert.match(L.compactHtml(m, { rest }), /<button[^>]*data-fig-tab="scheduled"[\s\S]*?<span>1 of 23<\/span>/);
  assert.match(L.jobsHtml(m, { rest }), /<button[^>]*data-fig-tab="scheduled"[\s\S]*?<span>1 of 23 scheduled jobs<\/span>/);
  for (const html of [L.compactHtml(m), L.jobsHtml(m)]) assert.doesNotMatch(html, /data-fig-tab/, 'without the total there is no count');
});

test('the cards step in the list\'s order, under the names the list shows', () => {
  const rows = JOBS.map(r => r.id === 'step1' ? { ...r, short: 'Summaries' } : r), m = L.jobs(rows, EDGES, LANES);
  const at = L.order('lanes', rows, EDGES, LANES), list = L.compact(m).rows;
  assert.deepEqual(at.map(x => x.id), list.map(t => t.id));
  assert.equal(at.find(x => x.id === 'step1').label, 'Summaries');
  assert.match(L.jobsHtml(m), />Summaries<\/div>/);
});

test('flow: lanes in stages, lettered, the record a card of fields', () => {
  const m = L.flow(FLOW, FLOW_EDGES, STAGES);
  assert.deepEqual(m.stages.map(s => [s.n, s.key, s.lanes.map(l => (l.letter || '-') + l.id), s.noteGroups.map(g => g.label)]), [
    [1, 'sources', ['Acloud'], []], [2, 'record', ['-record'], []], [3, 'processing', ['Btopics'], ['Found while checking']]]);
  const rec = m.lanesById.get('record');
  assert.ok(rec.record && rec.groups[0].label === 'What the owner typed');
  assert.deepEqual(m.lanesById.get('topics').cols.map(c => c.map(x => x.id)), [['topics-in'], ['topics-step'], ['topics-out'], ['topics-read']]);
  assert.deepEqual(m.order.map(o => o.id), ['cloud', 'record', 'topics']);
});

test('flowHtml: material and conditions on the arrows, links across lanes', () => {
  const m = L.flow(FLOW, FLOW_EDGES, STAGES);
  const html = L.flowHtml(m, { sel: 'topics', links: new Map([['topics', { fig: 'gemini', id: 'step1', label: 'Lenovo jobs' }]]) });
  assert.match(html, /data-node="topics"[^>]*aria-selected="true"/);
  assert.match(html, /data-part="arrow"[^]*?transcript lines[^]*?the session idles/, 'an arrow carries its material and condition');
  assert.match(html, /From A\. Cloud sessions/, 'the record shows the lane that feeds it');
  assert.match(html, /From The session record/, 'a processing lane shows the record it reads');
  assert.match(html, /border-dashed"><i [^>]*><\/i><span[^>]*>exchange text</, 'an unconfirmed arrow is dashed');
  assert.doesNotMatch(html, /border-dashed"><i [^>]*><\/i><span[^>]*>transcript lines</, 'and a confirmed one is not');
  assert.match(html, />Goes to</, 'a stage names its own columns');
  assert.match(html, /A &lt;wrapper&gt; stays/);
  assert.match(html, /data-fig-link="gemini" data-fig-item="step1"/);
});

// Two sources into the record, which three lanes read; a correction feeds the
// first of them, that one feeds a fourth, and a fifth has no edge.
const WIDE = [
  { id: 'a', stage: 'sources', kind: 'lane', order: '1', label: 'Cloud', starts: 'stop', when: 'each Stop hook' },
  { id: 'a-step', stage: 'sources', kind: 'step', lane: 'a', call: 'script', label: 'record.py' },
  { id: 'b', stage: 'sources', kind: 'lane', order: '2', label: 'Local' },
  { id: 'record', stage: 'record', kind: 'lane', order: '1', label: 'The <record>', icon: 'ph-file-text' },
  { id: 'record-1', lane: 'record', kind: 'field', label: 'prompts' },
  ...['topics', 'fix', 'cache', 'questions', 'threads', 'lone'].map((id, i) => ({ id, stage: 'processing', kind: 'lane', order: String(i + 1), label: id, confirmed: id === 'lone' ? 'no' : 'yes' })),
];
const WIDE_EDGES = [
  { from: 'a-step', to: 'record', gate: 'the session idles' }, { from: 'b', to: 'record' },
  { from: 'record', to: 'topics', gate: 'record changed' }, { from: 'record', to: 'cache' }, { from: 'record', to: 'questions' },
  { from: 'fix', to: 'topics' }, { from: 'topics', to: 'threads', confirmed: 'no' },
];

test('flowCompact: a tile per lane in a band per stage, the lanes that cross a stage nearest it', () => {
  const m = L.flow(WIDE, WIDE_EDGES, STAGES), c = L.flowCompact(m);
  const at = Object.fromEntries(c.tiles.map(t => [t.id, t]));
  assert.deepEqual(c.lanes.map(l => [l.key, l.n, l.rows]), [['sources', 1, 1], ['record', 2, 1], ['processing', 3, 2]]);
  assert.equal(c.tiles.length, m.order.length, 'every lane once');
  assert.deepEqual(['topics', 'cache', 'questions'].map(id => at[id].row), [0, 0, 0], 'the lanes the record feeds stand nearest it');
  assert.deepEqual(['fix', 'threads', 'lone'].map(id => at[id].row), [1, 1, 1]);
  assert.equal(at.fix.x, at.topics.x, 'a lane that feeds another stands under it');
  const boxes = c.tiles.map(t => [t.x, t.y, t.x + t.size, t.y + t.size]);
  boxes.forEach((p, i) => boxes.slice(i + 1).forEach(q => assert.ok(p[2] <= q[0] || q[2] <= p[0] || p[3] <= q[1] || q[3] <= p[1], 'no two tiles overlap')));
  assert.ok(c.tiles.every(t => t.x + t.size <= c.w && t.y + t.size <= c.h) && c.w <= 340 && c.h <= 300, 'inside a phone\'s width: ' + c.w + 'x' + c.h);
  assert.equal(c.arrows.length, 7, 'an arrow per pair of lanes');
  assert.ok(at.a.gate === '' && at.record.gate === 'the session idles' && at.topics.gate === 'record changed');
  assert.equal(c.arrows.find(a => a.to === 'threads').dashed, true);
  assert.equal(at.a.call, 'script', 'a tile\'s engine is its step\'s');
  // No arrow runs over a tile it does not touch.
  for (const a of c.arrows) {
    let x = 0, y = 0; const seg = [];
    for (const [, k, v] of a.d.matchAll(/([MVH ])(-?[\d.]+)/g)) { const p = [x, y]; if (k === 'M' || k === 'H') x = +v; else y = +v; if (k === 'H' || k === 'V') seg.push([...p, x, y]); }
    for (const t of c.tiles) if (t.id !== a.from && t.id !== a.to) for (const [x1, y1, x2, y2] of seg)
      assert.ok(Math.max(x1, x2) < t.x || Math.min(x1, x2) > t.x + t.size || Math.max(y1, y2) < t.y || Math.min(y1, y2) > t.y + t.size, `${a.from} to ${a.to} crosses ${t.id}`);
  }
  assert.equal(L.flowCompact(L.flow([], [], STAGES)), null);
});

test('flowCompactHtml: tiles without words, a tip per tile, the caption names the pick', () => {
  const m = L.flow(WIDE, WIDE_EDGES, STAGES);
  const none = L.flowCompactHtml(m, {}), picked = L.flowCompactHtml(m, { sel: 'a' });
  assert.match(none, /data-diagram="program-figure-stages-compact"/);
  assert.match(none, /Tap a tile/);
  const tiles = [...none.matchAll(/<button[^>]*data-part="tile"[^>]*>(.*?)<\/button>/gs)].map(t => t[1].replace(/<[^>]*>/g, '').trim());
  assert.deepEqual(tiles, m.order.map(() => ''));
  assert.match(none, /data-title-tip="The &lt;record&gt;"/);
  assert.match(none, /border-dashed[^>]*>(?:(?!<button).)*<\/button>/, 'an unconfirmed lane is dashed');
  assert.match(picked, /data-node="a"[^>]*aria-selected="true"/);
  assert.match(picked, /data-part="compact-caption"[\s\S]*A\. Cloud[\s\S]* · each Stop hook/);
  const stage = L.flowCompactHtml(m, { sel: 'a', lane: 'record' });
  assert.match(stage, /data-lane-pick="record"[^>]*aria-pressed="true"/);
  assert.match(stage, /data-node="a"[^>]*aria-selected="false"/, 'a picked stage takes the caption from the selected lane');
});

test('flowDetail: a lane card with scripts as links, its arrows and its evidence', () => {
  const d = L.flowDetail('cloud', FLOW, FLOW_EDGES, STAGES);
  assert.equal(d.title, 'A. Cloud sessions');
  const row = k => d.rows.find(r => r.k === k);
  assert.equal(row('From').v, 'A cloud session; The only copy', 'a stage\'s own name for the reading column');
  assert.deepEqual(JSON.parse(JSON.stringify(row('Scripts').links)), [
    { v: 'o/r:tools/on-stop.sh', repo: 'o/r', path: 'tools/on-stop.sh' }, { v: 'o/r:tools/record.py', repo: 'o/r', path: 'tools/record.py' }]);
  assert.equal(row('Writes').v, 'sessions/YYYY/MM/x.json (main)');
  assert.equal(row('To').v, 'The session record');
  assert.match(row('Carries').v, /transcript lines, only if the session idles/);
  assert.equal(row('Evidence').v, 'on-stop.sh:44');
  assert.equal(L.flowDetail('nope', FLOW, FLOW_EDGES, STAGES), null);
});

test('crossLinks: a shared job links each way; usable needs the layout\'s columns', () => {
  const jobs = { key: 'gemini', label: 'Lenovo jobs', layout: 'lanes', rows: JOBS };
  const flow = { key: 'session-flow', label: 'Session processing', layout: 'stages', rows: FLOW };
  assert.deepEqual([...L.crossLinks(jobs, flow)].map(([k, v]) => [k, v.fig, v.id]), [['step1', 'session-flow', 'topics'], ['step2', 'session-flow', 'topics']]);
  assert.deepEqual([...L.crossLinks(flow, jobs)].map(([k, v]) => [k, v.fig, v.id]), [['topics', 'gemini', 'step1']]);
  assert.equal(L.crossLinks(jobs, jobs).size, 0);
  assert.ok(L.usable('lanes', JOBS) && L.usable('stages', FLOW));
  assert.ok(!L.usable('lanes', [{ id: 'a', label: 'A', level: 'turn' }]), 'rows without starts or tick_order have no lanes to draw');
  assert.ok(!L.usable('', JOBS));
});
