// Verifies kits/figure-lanes.js, the HTML lanes a program figure is drawn in
// when its declaration names a `layout` (programs[].figures in web-tools-
// private's .web-tools.json): the Lenovo jobs in lanes by what starts each
// one, the daemon tick's steps numbered in order with daemon rows nested
// under their schedule, and the session processing figure's lanes in stages
// with the material and condition on each arrow. Loaded via the bootstrap's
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
  assert.match(html, /data-part="gate"[^]*?record changed/, 'a condition is an amber chip');
  assert.match(html, /News &lt;connections&gt;/, 'text is escaped');
  assert.match(html, /daily 04:10 UTC/, 'a nested daemon row shows its schedule');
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
  assert.match(html, /border-dashed[^>]*>[^]*?exchange text/, 'an unconfirmed arrow is dashed');
  assert.match(html, />Goes to</, 'a stage names its own columns');
  assert.match(html, /A &lt;wrapper&gt; stays/);
  assert.match(html, /data-fig-link="gemini" data-fig-item="step1"/);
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
  assert.ok(!L.usable('lanes', [{ id: 'a', label: 'A', level: 'turn' }]), 'rows without starts or tick_order fall back to the flow');
  assert.ok(!L.usable('', JOBS));
});
