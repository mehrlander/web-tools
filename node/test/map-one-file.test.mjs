// A Map tab draws from several files. With one of them unread, the tab draws
// what the others gave, and says on the page or in About what is missing and
// why. This opens every tab docs/map-tabs.csv lists, finds what it reads, and
// opens it again with each of those files failing alone, so a new tab, or a new
// file on an old one, is held to it without a case of its own.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import * as jsyaml from 'js-yaml';
import { readerSees, repoRoot, runLib, tick, until } from './bootstrap.mjs';
import { committed, HUB, mapPage, REGISTRY } from './map-page.mjs';

let failing = '';
const nameOf = r => r.repo + ':' + r.path.replace(/^contents\//, '');
const { window, gh, open } = await mapPage({ answers: {
  '**': r => nameOf(r) === failing ? 500 : undefined,
  '': r => ({ full_name: r.repo, private: false }), '/user/repos': [], '/user': { login: 'me' }, 'POST /graphql': 404,
  'commits': [], 'commits/**': 404, 'actions/**': 404, 'git/trees/**': 404,
} });
globalThis.ResizeObserver ||= window.ResizeObserver ||= class { observe() {} unobserve() {} disconnect() {} };
window.jsyaml = jsyaml;
window.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => k in t ? t[k] : () => ({ width: 0, data: [0, 0, 0, 0], addColorStop() {} }) });
window.FabParts = { sidebar: [], floorViews: [], floorTools: [] };
// The components the Map mounts and does not own.
runLib(window, 'lib/kits/crosswalk.js', 'lib/kits/figure-lanes.js', ...['connections-map', 'floor-anatomy', 'records-map', 'diagram-map', 'lenovo-map', 'repos-view', 'code-map', 'local-work'].map(f => 'lib/alpineComponents/' + f + '.js'));
window.document.dispatchEvent(new window.CustomEvent('alpine:init'));

// A table's first records are enough to draw, and a long one is slow to.
const tops = {}, top = p => tops[p] ??= window.Csv.cells(readFileSync(path.join(repoRoot, p), 'utf8')).slice(0, 9).map(window.Csv.line).join('\n') + '\n';
const files = { ...Object.fromEntries(execFileSync('git', ['ls-files'], { cwd: repoRoot, encoding: 'utf8', maxBuffer: 1e8 }).split('\n')
  .filter(p => p && existsSync(path.join(repoRoot, p))).map(p => [HUB + ':' + p, () => /^(docs|data|skills|pages)\/.*\.csv$/.test(p) && !p.endsWith('map-tabs.csv') ? top(p) : readFileSync(path.join(repoRoot, p))])),
  [HUB + ':data/comments/web-tools.json']: () => ({ files: JSON.parse(readFileSync(path.join(repoRoot, 'data/comments/web-tools.json'), 'utf8')).files.slice(0, 3) }),
  [REGISTRY + ':data/design/scheduled-task-stages.csv']: 'task,order,stage\npoll,1,gate\n',
  [REGISTRY + ':state/configs.json']: { repos: {} },
  [REGISTRY + ':data/design/scheduled-tasks.csv']: 'id,keeps,watches,runner,entry,schedule,with,authority,budget,findings_to,status\npoll,k,w,daemon,x,50 11 * * *,,observe,,none,on\n' };
const rows = window.Csv.rows(committed('docs/map-tabs.csv')[HUB + ':docs/map-tabs.csv']);
const SAID = /fault of its own \(500\)|could not be read/i;
let docs;
const show = async tab => { gh.requests.length = 0; return open(tab, { host: docs.includes(tab) ? 'docs' : '', token: true, files }); };
// Where a tab puts such words is looked at first, since a whole tab is slow to read.
const says = m => SAID.test([...m.el.querySelectorAll('[data-map-left-out], [role="alert"], p.text-error, div.text-error, [x-text="patNote"]')].map(readerSees).join(' ') + m.frame.about.notes.join(' '));

test('Lenovo and Processes say that their diagram was not read', async () => {
  const first = await open('kits', { host: '' });
  docs = first.frame.DOCS.map(d => d.k);
  first.done();
  failing = REGISTRY + ':.web-tools.json';
  for (const tab of ['lenovo', 'processes']) {
    const m = await show(tab);
    await until(() => /The diagram did not load: GitHub had a fault of its own \(500\)/.test(m.sees()), tab + ' to say it');
    m.done();
  }
});

test('a failure the tab shows is not said twice, and one it has no words for is said until the file reads', async () => {
  const left = m => m.el.querySelector('[data-map-left-out]');
  failing = HUB + ':docs/kits.csv';
  let m = await show('kits');
  await until(() => SAID.test(m.sees()), 'the tab\'s own words');
  assert.equal(readerSees(left(m)), '');
  m.done();
  failing = HUB + ':docs/vocabularies.csv';
  m = await show('tools');
  await until(() => /Registries did not load: GitHub had a fault/.test(readerSees(left(m))), 'the line above the tab');
  failing = '';
  await m.frame.loadTab('tools');
  await until(() => readerSees(left(m)) === '', 'the line gone');
  m.done();
});

test('FAB stands when a file of Showing does not read', async () => {
  failing = HUB + ':docs/routes-paste.csv';
  const m = await show('fab');
  await until(() => m.part.fabRows.length, 'the signals');
  assert.ok(!gh.requests.some(r => nameOf(r) === failing), 'it asks for its own file alone');
  m.done();
});

test('a tab names the files it reads as its sources, and each one it could not read, and why', async () => {
  const silent = [], unsourced = [], absent = [], tried = {}, shared = new Set();
  // Overview reads only what the Map itself does, whatever the tab, so those
  // files are tried there and on a tab whose sentence is about them.
  for (const { tab, refs } of [...rows].sort((a, b) => (b.tab === 'overview') - (a.tab === 'overview'))) {
    failing = '';
    const m = await show(tab);
    // own way: what is waited for is that the tab asks for nothing more.
    for (let was = -1; was !== gh.requests.length;) { was = gh.requests.length; await tick(12); }
    // A tab that reads what the Map around it does not names a file it read. Model names the document behind its tables, and Peeves the source its table is built from, whose note names the table.
    const sources = m.frame.mapSources.map(s => ({ at: (s.repo || HUB) + ':' + s.path, note: s.note || '' })), isTable = f => /\.(csv|json)$/.test(f);
    const read = [...new Set(gh.requests.filter(r => r.path.startsWith('contents/')).map(nameOf))];
    const named = read.some(f => sources.some(s => s.at === f || s.note.includes(path.basename(f)))) || sources.length && !sources.some(s => isTable(s.at));
    if (read.some(f => !shared.has(f)) && !named) unsourced.push(tab + ': ' + read);
    absent.push(...sources.filter(s => s.at.startsWith(HUB + ':') && !files[s.at]).map(s => tab + ': ' + s.at));
    m.done();
    // Of a folder's drawings or documents, one stands for all, and a file many
    // tabs read is tried on two of them: this is slow enough.
    const kinds = new Set(), alike = f => /\.(csv|json|jsonl)$/.test(f) ? f : f.replace(/[^/]*(?=\.\w+$)/, '');
    const reads = read.filter(f => (!shared.has(f) || refs.includes(f.split(':')[1])) && !kinds.has(alike(f)) && kinds.add(alike(f)) && (tried[f] = (tried[f] || 0) + 1) < 3);
    if (tab === 'overview') reads.forEach(f => shared.add(f));
    for (failing of reads) {
      const f = await show(tab);
      // A file kept from an earlier opening is not asked for again.
      const asked = await until(() => gh.requests.some(r => nameOf(r) === failing), '', 500);
      // Some tabs say it elsewhere, so every tenth look reads the whole tab.
      let looks = 0;
      if (asked && !await until(() => says(f) || ++looks % 10 === 0 && SAID.test(f.sees()), '', 4000)) silent.push(tab + ': ' + failing);
      f.done();
    }
  }
  assert.deepEqual([unsourced, absent], [[], []], 'a tab that names none of its files, and a source that is not there');
  assert.deepEqual(silent, []);
});
