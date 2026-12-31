// The Program view (lib/alpineComponents/program.js): one declared program in
// a space of its own, at ?view=program&program=<name>. It was a page inside the
// Map's Programs tab until 2026-11-18, and these checks moved with it from
// map-research.test.mjs: the masthead, the tabs and which of them a program
// gets, the count each carries as a badge, the charter's Plots table, the
// commits joined by sha, the open inquiries naming the program, the notes on the
// charter, the measures drawn in their tab, and the signed-out read limits.
// Also window.Programs, the one reading of a declaration that the Map's list,
// this view and the shell's sidebar share, and the Areas tab drawn from the
// charter and the manifest: a tile an area, its icon (declared, else its Map
// view's), the files its Covers cell links less those a panel names, what it
// covers in a panel-tip, the panels its declaration names (a measure attached
// by the area's exact name, a registry broken down by a column, a gallery of
// a registry's rows, a run of registries as one row of chips that open their
// rows, a breakdown folded to one line that opens its groups),
// its width from its panels (half the pane on a phone, side by side) and the
// rows packed in order, its height its own, and its heat grid: four weeks of
// commits matched by path, a row a week, in its top line. The views that display it open
// from the masthead in the shell's anchored menu. On a wide pane the tiles stand
// beside a side panel of the commits both reads found, by day and marked with
// their areas, the open inquiries and the notes; a picked tile narrows the commits
// and rides the address as &area=, and a commit and its tiles mark each other.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, tick, repoRoot, captureAlpineErrors } from './bootstrap.mjs';
import { openProgramParts, PROGRAM_FILES } from './program-source.mjs';
import { makeShell } from './shell.mjs';
import { marked } from 'marked';
import createDOMPurify from 'dompurify';
import { MAP_FILES } from './map-source.mjs';
import { print, toData } from '../build/inquiry-data.mjs';

const { window, problems } = makeWindow({ html: '<div id="program" x-data="program()"></div>' });
// A declaration outside web-tools-private is ignored with one console warning
// per repository (Programs.rows); the fixture holds some on purpose, so
// those warnings are checked on their own and set aside here.
const strayWarning = ([level, msg]) => level === 'warn' && /^Programs: \S+ declares programs/.test(msg);
const unexpected = () => problems.filter(p => !strayWarning(p));
const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
captureAlpineErrors(Alpine);
window.Alpine = Alpine;
const menus = [], maps = [], picks = [];
window.__app = Alpine.reactive({
  _authState: 'auth', programName: 'surfacing', programTab: '', programArea: '', estateConfigs: {}, estateHidden: [],
  REGISTRY_REPO: 'mehrlander/web-tools-private',
  hasToken(){ return this._authState === 'auth'; },
  goProgramTab(k){ this.programTab = k === 'areas' ? '' : k; },
  goProgramArea(a){ picks.push(a); this.programArea = a; },
  linkRoute: href => ({ kind: 'app', here: true, href }), openLinkRoute(r){ maps.push(new URL(r.href).searchParams.get('tab')); return true; },
  toggleRepoMenu(repo, el, kind, opts){ menus.push({ repo, kind, opts }); },
});
window.history.replaceState({}, '', '?view=program&program=surfacing&use=codex/program-preview');
window.TOKEN = 'fixture-token';
window.marked = marked;
window.DOMPurify = createDOMPurify(window);
// Every program is declared in web-tools-private (Programs.HOME); the site's
// own manifest declares none.
const hub = 'mehrlander/web-tools-private', site = 'mehrlander/web-tools', home = 'mehrlander/home';
const manifests = {
  [site]: { tracker: 'tracker/board.md' },
  [hub]: { tracker: 'tracker/board.md',
    programs: [{ name: 'surfacing', label: 'Surfacing', icon: 'ph-megaphone', path: 'programs/surfacing',
      scope: 'replies and render links', governs: ['docs/CONVERSATION.md', 'python/showing.py'],
      measures: ['owner/private@background:state/closings.json'],
      reviewers: ['portable:owner-proxy'], views: ['?view=map&tab=showing', '?view=waiting'],
      areas: [
        { name: 'Reply', icon: 'ph-chat-circle-text', panels: [{ kind: 'measure' },
          { kind: 'breakdown', registry: 'docs/portable.csv', by: 'kind', icons: { skill: 'ph-sparkle', doc: 'not-a-glyph' } }] },
        { name: 'Showing', icon: 'showing.svg', panels: [{ kind: 'measure' },
          { kind: 'gallery', registry: 'docs/showing-mechanisms.csv', label: 'label', glyph: 'glyph' },
          { kind: 'breakdown', registry: 'docs/harness.csv', by: 'invocation', split: ':', only: ['hook', 'ci', 'git'] },
          { kind: 'gallery', registry: 'docs/docs.csv', where: { path: '^docs/envelopes/(?!README)' }, label: 'path' },
          { kind: 'gallery', registry: 'pages/pages.csv', label: 'label', thumb: 'thumb', href: 'href', repo: site },
          { kind: 'views', views: ['?view=waiting'] }] },
        { name: 'Resources', icon: 'ph-toolbox', panels: [
          { kind: 'groups', registry: 'skills/manifest.csv', by: 'group', label: 'name', text: 'description', file: 'skills/{name}/SKILL.md',
            icons: { session: 'ph-terminal-window', prose: 'ph-pen-nib' } },
          { kind: 'groups', registry: 'docs/agents.csv', by: 'kind', only: ['definition', 'retired'], label: 'id', text: 'role', file: '{path}', icon: 'icon',
            labels: { definition: 'agents' }, icons: { definition: 'ph-robot' } },
          { kind: 'breakdown', registry: 'docs/context-sources.csv', by: 'arrives', fold: true, labels: { hook: 'hook output' }, icons: { hook: 'ph-lightning' } }] },
        { name: 'Not in the charter', panels: [{ kind: 'measure' }] }] },
    { name: 'plain', label: 'Plain', path: 'programs/plain' }, { label: 'unnamed' }] },
  [home]: { estate: true, programs: [{ name: 'budget', label: 'Budget', path: 'projects/budget/program' }] },
  'mehrlander/hidden': { estate: true, programs: [{ name: 'secret', label: 'Secret' }] },
  'mehrlander/outside': { estate: false, programs: [{ name: 'outside', label: 'Outside' }] },
};
const commit = (sha, date, message) => ({ sha, html_url: 'https://github.com/' + hub + '/commit/' + sha,
  commit: { message, committer: { date } } });
// Days back from now, at local noon, so the fortnight's cells hold them
// whatever day the suite runs.
const ago = d => { const t = new Date(); t.setDate(t.getDate() - d); t.setHours(12, 0, 0, 0); return t.toISOString(); };
const commits = {
  'docs/CONVERSATION.md': [commit('c3c3c3c3c3', '2026-11-10T12:00:00Z', 'Both files at once\n\nBody'), commit('c1c1c1c1c1', '2026-11-01T12:00:00Z', 'The oldest')],
  'python/showing.py': [commit('c3c3c3c3c3', '2026-11-10T12:00:00Z', 'Both files at once\n\nBody'), commit('c2c2c2c2c2', '2026-11-05T12:00:00Z', 'The middle one')],
  // The Forms area's two links: one commit under both, one under the folder
  // alone, one twenty days back, inside the heat grid's four weeks whatever
  // the weekday and past a fortnight, and one older than the grid.
  'docs/forms': [commit('a1a1a1a1a1', ago(1), 'Forms and envelopes'), commit('a2a2a2a2a2', ago(3), 'A form'),
    commit('a4a4a4a4a4', ago(20), 'Three weeks back'), commit('a3a3a3a3a3', ago(60), 'Long ago')],
  // One file the Reply area links, touched inside the grid's weeks.
  'docs/portable.md': [commit('a5a5a5a5a5', ago(2), 'What the plugin carries')],
  'docs/envelopes/README.md': [commit('a1a1a1a1a1', ago(1), 'Forms and envelopes')],
  // A busy file, past a page of a hundred inside the grid's weeks: the last
  // twenty days, which the four weeks hold whatever the weekday.
  'docs/a0.md': Array.from({ length: 130 }, (_, i) => commit('b' + String(i).padStart(9, '0'), ago(1 + i % 20), 'Busy ' + i)),
};
const charterAbout = hub + ':programs/surfacing/README.md';
// A charter whose Plots table the page lists: links resolve from the charter's
// folder, code stays code, and the table under Measures is not read.
// Its Measures table attaches a row by the plot's exact name, and a measure by
// the file its Measure cell names.
const charterMd = ['# Surfacing', '', 'The charter, *rendered*.', '', '## Plots', '',
  '| Plot | Covers |', '| --- | --- |',
  '| Reply | what a reply hands over, in [`CONVERSATION.md`](../../docs/CONVERSATION.md), counted in [`portable.csv`](../../docs/portable.csv) and framed in [`portable.md`](../../docs/portable.md) |',
  '| Showing | the link, from `showing.py` and the [Map](https://example.com/?view=map) |',
  '| Forms | the forms in [`docs/forms/`](../../docs/forms/) and the [envelopes](../../docs/envelopes/README.md "Envelopes"), again [here](../../docs/forms/) |',
  '| Resources | what a session is given, in [`MARKETPLACE.md`](../../docs/MARKETPLACE.md), [`context-sources.csv`](../../docs/context-sources.csv) and the [skills](../../skills/manifest.csv) |', '',
  '## Measures', '', '| Area | Measure | Working means |', '| --- | --- | --- |',
  '| Reply | web-tools-private `state/closings.json` on the `background` branch | the share of *Open* falls |',
  '| Showing | none yet; a candidate is `state/closings.json.bak` | every turn hands over a link |',
  '| Forms and more | `state/closings.json` | not this area |', ''].join('\n');
// The program's brief.json: a line for two of the charter's plots, out of
// its order, one the charter lacks, and reading rows of which two are kept.
const briefJson = { mission: 'Every reply hands the reader what it made.',
  plots: { Showing: 'Which link shows the reader a change?', Reply: 'What does a reply hand over?', Extra: 'A plot the charter lacks.', Forms: 7 },
  reading: [{ repo: 'mehrlander/web-tools', path: 'docs/CONVERSATION.md', gloss: 'How a reply reaches the reader.' },
    { path: 'programs/surfacing/README.md', gloss: 'The charter.', private: true },
    { path: 'a:b', gloss: 'not a path' }, 'not a row'] };
const notes = [
  { id: 'n1', at: '2026-11-02T10:00:00Z', author: 'owner', about: charterAbout, text: 'The first note' },
  { id: 'n2', at: '2026-11-03T10:00:00Z', author: 'claude', about: charterAbout + '#measures', text: 'On a section' },
  { id: 'n3', at: '2026-11-04T10:00:00Z', author: 'owner', about: 'note:n1', text: 'A reply' },
  { id: 'n4', at: '2026-11-05T10:00:00Z', author: 'owner', about: hub + ':docs/APP.md', text: 'Another file' },
  // Run notes: one marked, one read by its opening; both go to Log.
  { id: 'n5', at: '2026-11-06T10:00:00Z', author: 'claude:abc', about: charterAbout, text: 'The report showed two commits.', kind: 'run' },
  { id: 'n6', at: '2026-11-07T10:00:00Z', author: 'claude:abc', about: charterAbout, text: 'Run of 2026-11-07: nothing moved.' },
  { id: 'n7', at: '2026-11-04T11:00:00Z', author: 'invited:claude:x', about: 'note:n3', text: 'A reply to the reply' },
];
// The store as the fake API holds it; a PUT must name its sha, as GitHub's does.
// The registry's progress digests (python/progress-digest.py): an index and
// two days, each item already attributed to its programs.
const progressFiles = {
  'progress/index.json': { schema: 'progress-index/1',
    daily: [{ label: '2026-12-02', path: 'progress/daily/2026-12-02.json', counts: { surfacing: 3, other: 1 } },
            { label: '2026-12-01', path: 'progress/daily/2026-12-01.json', counts: { other: 1 } }],
    weekly: [{ label: '2026-W49', path: 'progress/weekly/2026-W49.json', counts: { surfacing: 3 } }] },
  'progress/daily/2026-12-02.json': { schema: 'progress-digest/1', items: [
    { kind: 'pr-merged', at: '2026-12-02T18:16:00Z', ref: 'web-tools#1727', title: 'Accept a charter', url: 'https://github.com/x/pull/1727',
      programs: ['surfacing'], why: { surfacing: ['watches docs/CONVERSATION.md'] } },
    { kind: 'pr-merged', at: '2026-12-02T19:00:00Z', ref: 'web-tools#1728', title: 'Reprint the conventions', url: 'https://github.com/x/pull/1728',
      programs: ['surfacing', 'other'], why: { surfacing: ['standing session'] } },
    { kind: 'call-answered', at: '2026-12-02T20:00:00Z', title: 'Keep the wording?', answer: 'Approved', url: 'https://example.com/call',
      programs: ['surfacing'], why: {} },
    { kind: 'note', at: '2026-12-02T21:00:00Z', title: 'x', text: 'not ours', author: 'claude/x', url: 'https://example.com/n', programs: ['other'], why: {} }] },
  'progress/daily/2026-12-01.json': { schema: 'progress-digest/1', items: [
    { kind: 'note', at: '2026-12-01T21:00:00Z', title: 'x', text: 'not ours', url: 'https://example.com/n', programs: ['other'], why: {} }] },
};
const store = { text: notes.map(n => JSON.stringify(n)).join('\n') + '\n', sha: 's0', puts: 0, race: null };
const closings = { generated: '2026-11-14T00:00:00Z', states: { ok: 'Closed', open: 'Open' },
  summary: { columns: ['week', 'from', 'turns', 'Closed'] }, caveats: ['A caveat'],
  days: [{ day: '2026-11-03', closings: { ok: 3, open: 1 } }, { day: '2026-11-10', closings: { ok: 2, open: 2 } }] };
// The registries the fixture's tiles read.
const csvs = {
  'docs/portable.csv': 'kind,path\nskill,a\nscript,b\nskill,c\ndoc,d\nskill,e\nscript,f\n',
  'docs/showing-mechanisms.csv': 'key,glyph,label\nhosted,diamond,Deployed page\ntoss,disc,Toss\nnone,x,No link\n',
  'docs/harness.csv': 'path,invocation\na.sh,hook:SessionStart\nb.sh,hook:Stop\nc.yml,ci:push\nd.mjs,driver\ne.py,argv\n',
  'docs/docs.csv': 'path,status\ndocs/envelopes/README.md,living\ndocs/envelopes/approval.md,living\ndocs/envelopes/audit.md,\ndocs/APP.md,living\n',
  'pages/pages.csv': 'top,label,thumb,href\n' + Array.from({ length: 5 }, (_, i) => `main,p${i},thumbs/p${i}.png,p${i}.html`).join('\n') + '\n',
  'skills/manifest.csv': 'name,group,description\nbake-page,web,Bakes a page.\ncaveman,prose,Says less.\ndefault,session,The conventions.\n'
    + 'session-logging,session,Sets up session logging.\ntasks,session,Runs the tracker.\n',
  'docs/agents.csv': 'id,kind,path,icon,role\nportable:closer,definition,skills/agents/closer.md,skills/agents/icons/closer.svg,Weighs the findings.\n'
    + 'portable:owner-proxy,definition,skills/agents/owner-proxy.md,,Gives the owner\'s view.\ngold-set:reader,inline,skills/gold-set/SKILL.md,,Labels rows.\n',
  'docs/context-sources.csv': 'id,arrives\n' + ['hook', 'hook', 'hook', 'instructions', 'install', 'message', 'none', 'settings', 'skill', 'tool']
    .map((a, i) => 's' + i + ',' + a).join('\n') + '\n',
};
// The inquiry store's records: two of surfacing's open, one closed, one seed,
// one another program's.
const inq = (id, title, status, program) => `---\nid: ${id}\ntitle: ${title}\nstatus: ${status}\nprogram: ${program}\n---\n\n# ${title}\n`;
const inquiries = { 'a.md': inq('a', 'A', 'open', 'surfacing'), 'b.md': inq('b', 'B', 'closed', 'surfacing'),
  'c.md': inq('c', 'C', 'open', 'app'), 's.md': inq('s', 'S', 'seed', 'surfacing'),
  'e.json': print(toData(inq('e', 'Draft the page', 'open', 'surfacing'))) };
const asked = [];
window.GH = class {
  static FRESH = { cache: 'no-store' };
  static refFor(repo){ return repo === hub || repo === site ? 'codex/program-preview' : 'main'; }
  constructor(opts){ this.opts = opts; this.repo = opts.repo; this.ref = opts.ref; }
  static toBase64(t){ return Buffer.from(t, 'utf8').toString('base64'); }
  async req(url, init){
    asked.push({ ...this.opts, file: url });
    if (url === '/user') return { login: 'mehrlander' };
    if (url === 'contents/notes/notes.jsonl' && init?.method === 'PUT') {
      // A writer that lands between this one's read and its write.
      if (store.race) { store.text += store.race + '\n'; store.sha = 's' + (++store.puts); store.race = null; }
      const body = JSON.parse(init.body);
      if (body.sha !== store.sha) { const e = new Error('409 does not match'); e.status = 409; throw e; }
      store.text = Buffer.from(body.content, 'base64').toString('utf8'); store.sha = 's' + (++store.puts);
      return { content: { sha: store.sha } };
    }
    // The inquiry store's folder as a tree, each record's blob named by a sha (InquiryRecords.readAll).
    if (url === 'git/trees/main:inquiries' && this.opts.repo === 'mehrlander/web-tools-private')
      return { tree: Object.keys(inquiries).map(name => ({ type: 'blob', path: name, sha: 'sha-' + name })) };
    if (url.startsWith('commits?')) {
      const q = new URLSearchParams(url.slice(8)), since = q.get('since'), per = +q.get('per_page') || 30, page = +q.get('page') || 1;
      return (commits[q.get('path')] || []).filter(c => !since || c.commit.committer.date >= since).slice((page - 1) * per, page * per);
    }
    return [];
  }
  rawUrl(path){ return 'https://raw.githubusercontent.com/' + this.opts.repo + '/' + this.opts.ref + '/' + path; }
  async _blobBytes(sha){
    asked.push({ ...this.opts, file: 'blob:' + sha });
    const t = this.opts.repo === 'mehrlander/web-tools-private' && inquiries[String(sha).replace(/^sha-/, '')];
    if (t == null || t === false) { const e = new Error('Not found'); e.status = 404; throw e; }
    return new TextEncoder().encode(t);
  }
  async ls(dir){
    if (dir === 'inquiries' && this.opts.repo === 'mehrlander/web-tools-private')
      return Object.keys(inquiries).map(name => ({ type: 'file', name }));
    const e = new Error('Not found'); e.status = 404; throw e;
  }
  async textAt(file){ return (await this.get(file)).text; }
  async get(file, opts){
    asked.push({ ...this.opts, file, cache: opts?.cache });
    if (file.startsWith('inquiries/') && this.opts.repo === 'mehrlander/web-tools-private' && inquiries[file.slice(10)])
      return { text: inquiries[file.slice(10)] };
    if (file === '.web-tools.json') return { text: JSON.stringify(manifests[this.opts.repo]) };
    if (file === 'programs/surfacing/README.md') return { text: charterMd };
    if (file === 'programs/surfacing/brief.json') return { text: JSON.stringify(briefJson) };
    if (csvs[file]) return { text: csvs[file] };
    if (file === 'programs/plain/README.md') return { text: '# Plain\n\nA charter with [no areas](../../docs/APP.md).\n\n## Measures\n\n| A | B |\n| --- | --- |\n| x | y |\n' };
    if (file === 'notes/notes.jsonl' && this.opts.repo === 'mehrlander/web-tools-private')
      return { text: store.text, sha: store.sha };
    if (file === 'state/closings.json') return { text: JSON.stringify(closings) };
    if (file.startsWith('progress/') && this.opts.repo === 'mehrlander/web-tools-private' && progressFiles[file])
      return { text: JSON.stringify(progressFiles[file]) };
    if (file === 'programs/marked/icon.svg') return { text: '<svg viewBox="0 0 32 32"><title>x</title><path fill="#0891b2" d="M0 0h32v32H0z"/></svg>' };
    if (file === 'programs/wide/README.md') return { text: ['## Plots', '', '| Plot | Covers |', '| --- | --- |',
      ...Array.from({ length: 5 }, (_, i) => `| A${i} | [one](../../docs/a${i}.md) and [two](../../docs/b${i}.md) |`)].join('\n') };
    const e = new Error('Not found'); e.status = 404; throw e;
  }
};
// map.js publishes window.MapTabs, which names a program's Map views.
for (const file of ['lib/kits/repo-address.js', 'lib/kits/link-route.js', 'lib/kits/csv.js', 'lib/kits/notes.js', 'lib/kits/inquiry-records.js', 'lib/kits/kept-files.js', 'lib/kits/panel-tip.js', 'lib/kits/map-ui.js', 'lib/kits/guide-render.js', 'lib/vanilla-bundle.js',
  ...PROGRAM_FILES, ...MAP_FILES])
  new window.Function(readFileSync(path.join(repoRoot, file), 'utf8'))();
Alpine.start();
const el = window.document.getElementById('program'), data = Alpine.$data(el);
const frame = async () => { await tick(3); await new Promise(r => window.requestAnimationFrame(() => r())); };
const shown = sel => { const n = el.querySelector(sel); return !!n && n.style.display !== 'none'; };
async function settled(){
  for (let i = 0; i < 40; i++) {
    const p = data.page;
    if (!data.loading && p && data.commitsOf(p).state !== 'loading' && data.charterOf(p).state !== 'loading'
      && data.activityOf(p).state !== 'loading' && (!data.hasToken() || data.notesOf(p).state !== 'loading')) break;
    await tick();
  }
  await frame();
}
await settled();

test('Programs reads every named declaration in web-tools-private alone, as the list, the view and the sidebar do', () => {
  const rows = window.Programs.rows([
    { repo: home, ref: 'main', config: manifests[home] },
    { repo: hub, ref: 'x', config: manifests[hub] },
    { repo: 'mehrlander/none', config: null },
  ]);
  assert.deepEqual(rows.map(p => p.key), [hub + ':surfacing', hub + ':plain'],
    'a program without a name is not a row, and another repository\'s declarations are not read');
  const p = rows[0];
  assert.equal(p.charter, 'programs/surfacing/README.md');
  assert.equal(p.path, 'programs/surfacing');
  assert.equal(p.icon, 'ph-megaphone');
  assert.ok(!('root' in p), 'a leftover tracker key reaches no program');
  assert.equal(window.Programs.rows([{ repo: hub, config: { programs: [{ name: 'x', icon: 'programs/x/icon.svg', path: '../up' }] } }])[0].charter, '',
    'a path that climbs names no charter');
  assert.equal(window.Programs.measureName(p.measures[0]), 'closings.json');
  assert.equal(window.Programs.viewLabel('?view=map&tab=showing'), 'Showing', 'a Map tab by its strip name');
  assert.equal(window.Programs.viewLabel('?view=map&tab=overview'), 'Contents', 'a tab by the subview it lands on');
  assert.equal(window.Programs.viewLabel('?view=waiting'), 'Waiting');
  assert.equal(window.Programs.viewIcon('?view=waiting'), 'ph-arrow-square-out');
});

test('a program declared in web-tools-private keeps the talk at its charter\'s old web-tools address and its former folder', () => {
  const priv = hub, old = site;
  const [p] = window.Programs.rows([{ repo: priv, ref: 'main', config: { programs: [
    { name: 'sessions', path: 'programs/sessions', formerly: ['programs/surfacing/'], repo: old }] } }]);
  assert.deepEqual([...p.charters], [priv + ':programs/sessions/README.md', priv + ':programs/surfacing/README.md',
    old + ':programs/sessions/README.md', old + ':programs/surfacing/README.md']);
  assert.equal(data.charterAbout(p), priv + ':programs/sessions/README.md', 'a new note goes to the current address');
  const at = d => '2026-11-0' + d + 'T10:00:00Z';
  const shaped = data.shapeNotes(p, [
    { id: 'a', at: at(1), author: 'owner', about: old + ':programs/sessions/README.md', text: 'The old address' },
    { id: 'b', at: at(2), author: 'owner', about: old + ':programs/surfacing/README.md#scope', text: 'A former folder, at a section' },
    { id: 'c', at: at(3), author: 'owner', about: priv + ':programs/sessions/README.md', text: 'The current address' },
    { id: 'd', at: at(4), author: 'owner', about: old + ':programs/sessions/README.mdx', text: 'Not the charter' },
    { id: 'e', at: at(5), author: 'owner', about: old + ':programs/testing/README.md', text: 'Another program' },
  ]);
  assert.deepEqual([...shaped.rows].map(t => [t.id, t.fragment]), [['c', ''], ['b', 'scope'], ['a', '']]);
  assert.deepEqual(window.Programs.rows([{ repo: old, config: { programs: [{ name: 's', path: 'programs/s' }] } }]), [],
    'a declaration in web-tools is not read');
});

test('sidebar plots use the declared order and tile icons, including plots without panels', () => {
  const areas = [{ name: 'Files', icon: 'ph-files' }, { name: 'Code', icon: 'ph-code' }];
  const [p] = window.Programs.rows([{ repo: window.Programs.HOME, config: { programs: [
    { name: 'example', path: 'programs/example', areas },
  ] } }]);
  assert.deepEqual(Array.from(p.areas, a => [a.name, window.Programs.areaIcon(p, a.name, a)]),
    [['Files', 'ph-files'], ['Code', 'ph-code']]);
  assert.deepEqual(Array.from(p.areas, a => data.areaIconOf(p, { label: a.name })), areas.map(a => a.icon));
});

test('the hub is read at the selected revision, and the page opens on its masthead and Plots', async () => {
  assert.deepEqual(unexpected(), []);
  assert.ok(asked.some(a => a.repo === hub && a.file === '.web-tools.json' && a.ref === 'codex/program-preview' && a.cache === 'no-store'));
  const page = el.querySelector('[data-program-page]');
  assert.equal(page.dataset.program, 'surfacing');
  assert.equal(page.querySelector('h1').textContent, 'Surfacing');
  assert.ok(page.querySelector('[data-program-charter-open]'), 'the charter opens from beside the name');
  assert.equal(page.querySelector('[data-program-repo]'), null, 'the masthead does not repeat the declaring repository');
  assert.equal(page.querySelector('[data-program-scope]'), null, 'the scope is the Map list\'s, not repeated over the tiles');
  assert.doesNotMatch(page.querySelector('[data-program-body]').textContent, /replies and render links/);
  assert.deepEqual([...page.querySelectorAll('[data-program-tab]')].map(b => b.dataset.programTab),
    ['areas', 'measures', 'changes', 'tasks', 'progress']);
  assert.equal(page.querySelector('[role="tab"][aria-selected="true"]').dataset.programTab, 'areas', 'the page opens on Plots');
  assert.match(page.querySelector('[data-program-tab="areas"]').textContent, /Plots/, 'the first tab is labelled Plots');
  assert.ok(shown('[data-program-areas]'));
  for (const sel of ['[data-program-commits]', '[data-program-tasks]'])
    assert.equal(shown(sel), false, sel + ' waits for its tab');
  assert.equal(page.querySelector('[data-program-measures]'), null, 'the measures mount with their tab');

  const areas = [...page.querySelectorAll('[data-program-area]')];
  assert.deepEqual(areas.map(r => r.dataset.area), ['Reply', 'Showing', 'Forms', 'Resources'],
    'the rows of the table under Plots only; a declared area the charter lacks gets no tile');
  assert.equal(page.querySelector('[data-part="summary"]'), null, 'what an area covers is not printed on its tile');
  // It opens from the icon beside the name, as the charter writes it.
  areas[0].querySelector('[data-area-covers]').click(); await tick(3);
  const tip = el.querySelector('[data-program-chart-tip]'), link = tip.querySelector('a');
  assert.equal(data.chartTip.body.title, 'Reply');
  assert.equal(link.getAttribute('href'), 'https://github.com/' + hub + '/blob/codex/program-preview/docs/CONVERSATION.md',
    'a relative link resolves from the charter\'s folder');
  assert.equal(link.textContent, 'CONVERSATION.md');
  assert.equal(link.querySelector('code'), null, 'a linked file name takes the sentence\'s type');
  data.closeChartTip();
  areas[1].querySelector('[data-area-covers]').click(); await tick(3);
  assert.equal(tip.querySelector('code')?.textContent, 'showing.py', 'inline code stays code');
  assert.equal(tip.querySelector('a').getAttribute('href'), 'https://example.com/?view=map');
  data.closeChartTip(); await tick();

  // The views that display it open from the Map's mark on the masthead, in
  // the shell's anchored menu, rather than taking a line under it.
  assert.equal(page.querySelector('[data-program-views]'), null, 'no row of views under the masthead');
  const mast = page.querySelector('[data-part="title"]');
  assert.ok(mast.querySelector('[data-program-views-open] i.ph-compass'), 'the Map\'s mark, beside the name');
  assert.ok(mast.querySelector('[data-program-refresh]'), 'and the refresh on the same line, so no line holds only it');
  mast.querySelector('[data-program-views-open]').click();
  const viewsMenu = menus.at(-1);
  assert.deepEqual([viewsMenu.repo, viewsMenu.kind, viewsMenu.opts.align], [hub, 'views', 'left']);
  assert.deepEqual([...viewsMenu.opts.extra.map(r => [r.label, r.icon])], [['Showing', 'ph-paper-plane-tilt'], ['Waiting', 'ph-arrow-square-out']],
    'a row a declared view, under its icon');
  viewsMenu.opts.extra[0].run();
  assert.deepEqual(maps.at(-1), 'showing', 'a Map view opens in place');
  assert.equal(new URL(data.viewHref(data.page.views[0])).searchParams.get('use'), 'codex/program-preview', 'a view\'s address keeps the preview');

  page.querySelector('[data-program-switch]').click();
  assert.deepEqual(JSON.parse(JSON.stringify(menus.at(-1))), { repo: hub, kind: 'programs', opts: { align: 'left' } },
    'the mark opens the shell\'s program switcher');
});

test('Programs reads a brief field by field, orders its plots as the charter does, and writes it as Markdown', () => {
  const b = window.Programs.brief(briefJson);
  assert.equal(b.mission, briefJson.mission);
  assert.deepEqual({ ...b.plots }, { Showing: briefJson.plots.Showing, Reply: briefJson.plots.Reply, Extra: briefJson.plots.Extra },
    'a line that is not text drops alone');
  assert.deepEqual(b.reading.map(r => [r.repo, r.path, r.private]),
    [['mehrlander/web-tools', 'docs/CONVERSATION.md', false], ['', 'programs/surfacing/README.md', true]], 'an unsafe path and a non-row are left out');
  assert.deepEqual(JSON.parse(JSON.stringify(window.Programs.brief('junk'))), { mission: '', plots: {}, reading: [] });
  assert.deepEqual([...window.Programs.briefPlots(b, ['Reply', 'Showing', 'Forms']).map(x => x.name)], ['Reply', 'Showing', 'Extra'],
    'the charter\'s order, a plot without a line left out, one the charter lacks last');
  assert.equal(window.Programs.briefMd('Surfacing', b, ['Reply', 'Showing'], r => 'u:' + (r.repo || 'own') + ':' + r.path), [
    '# Surfacing', '', '## Mission', '', 'Every reply hands the reader what it made.', '',
    '## Plots', '', '1. **Reply.** What does a reply hand over?', '2. **Showing.** Which link shows the reader a change?', '3. **Extra.** A plot the charter lacks.', '',
    '## Reading', '', '- [mehrlander/web-tools docs/CONVERSATION.md](u:mehrlander/web-tools:docs/CONVERSATION.md) How a reply reaches the reader.',
    '- [programs/surfacing/README.md](u:own:programs/surfacing/README.md) (private) The charter.', ''].join('\n'));
  assert.equal(window.Programs.briefMd('Empty', window.Programs.brief({ mission: 'Only this.' }), [], String), '# Empty\n\n## Mission\n\nOnly this.\n',
    'a section with nothing is left out');
  assert.equal(window.Programs.briefMd('None', null, [], String), '');
});

test('a brief leads Plots with its mission, gives a tile its line, and shows in full in place of the tiles, copied as Markdown', async () => {
  const p = data.page, page = el.querySelector('[data-program-page]');
  assert.equal(data.briefOf(p).state, 'ok');
  assert.ok(asked.some(a => a.repo === hub && a.file === 'programs/surfacing/brief.json' && a.ref === 'codex/program-preview'), 'read at the selected revision');
  assert.ok(shown('[data-program-brief-lead]'));
  assert.equal(page.querySelector('[data-program-mission]').textContent, briefJson.mission);
  const line = a => page.querySelector(`[data-program-area][data-area="${a}"] [data-area-line]`);
  assert.equal(line('Reply').textContent, briefJson.plots.Reply);
  assert.equal(line('Showing').textContent, briefJson.plots.Showing);
  assert.equal(line('Forms').style.display, 'none', 'a plot without a line shows none');
  assert.ok(line('Reply').closest('header'), 'the line sits in the tile\'s header');
  assert.ok(page.querySelector('[data-program-area][data-area="Reply"] [data-area-covers]'), 'the Covers tip stays');
  assert.equal(page.querySelector('[data-program-brief]'), null, 'the brief in full waits for its switch');

  page.querySelector('[data-brief-mode="Brief"]').click(); await frame();
  const brief = page.querySelector('[data-program-brief]');
  assert.ok(brief, 'the brief shows');
  assert.equal(page.querySelector('[data-program-tiles]').closest('[x-show]').style.display, 'none', 'in place of the tiles');
  assert.equal(shown('[data-program-mission]'), false, 'the mission is not said twice');
  assert.deepEqual([...brief.querySelectorAll('[data-brief-plot]')].map(li => li.dataset.plot), ['Reply', 'Showing', 'Extra']);
  const reading = [...brief.querySelectorAll('[data-brief-reading] a')].map(a => a.getAttribute('href'));
  assert.deepEqual(reading, ['https://github.com/mehrlander/web-tools/blob/main/docs/CONVERSATION.md',
    'https://github.com/' + hub + '/blob/codex/program-preview/programs/surfacing/README.md'], 'another repository at main, the program\'s own at its revision');
  const wrote = [];
  window.copy = { text: async t => !!wrote.push(t) };
  page.querySelector('[data-program-brief-copy]').click(); await tick(3);
  assert.equal(wrote.length, 1);
  assert.match(wrote[0], /^# Surfacing\n\n## Mission\n\nEvery reply hands the reader what it made\.\n\n## Plots\n\n1\. \*\*Reply\.\*\* /);
  assert.equal(data.copied, 'brief');
  page.querySelector('[data-brief-mode="Tiles"]').click(); await frame();
  assert.equal(page.querySelector('[data-program-brief]'), null);
  assert.ok(shown('[data-program-mission]'), 'back to the tiles under the mission');

  page.querySelector('[data-brief-mode="Brief"]').click(); await frame();
  await openProgramParts(data, 'search');
  data.sfQ = 'x';
  window.dispatchEvent(new window.CustomEvent('sidebar-plot')); await frame();
  assert.equal(page.querySelector('[data-program-brief]'), null, 'a sidebar plot returns to the tiles');
  assert.equal(data.sfQ, '', 'a previous search cannot hide the chosen plot');

  const plain = data.rows.find(q => q.name === 'plain');
  await data.loadBrief(plain);
  assert.deepEqual({ ...data.briefOf(plain) }, { state: 'none', brief: null }, 'a program without brief.json has none, and its tab is as it was');
});

test('the comparison exposes scope, watched paths, measures, reviewers and inquiry navigation', async () => {
  const opened = [];
  window.__app.goProgram = (...a) => opened.push(a);
  const prev = window.__app.programName;
  try {
    window.__app.programName = '';
    await frame();
    const row = el.querySelector('[data-compare-program="surfacing"]');
    assert.match(row.textContent, /replies and render links/);
    const tap = async key => { row.querySelector('[data-compare-metric="' + key + '"]').click(); await frame(); };
    await tap('watches');
    assert.deepEqual([...row.querySelectorAll('[data-compare-folder]')].map(f => f.dataset.folder.split(':').pop() + ' ' + [...f.querySelectorAll('a')].map(a => a.textContent)),
      ['docs/ CONVERSATION.md', 'python/ showing.py'], 'each folder named once, its paths beside it');
    assert.equal(row.querySelector('[data-compare-folder] a').getAttribute('href'), 'https://github.com/' + hub + '/blob/codex/program-preview/docs/CONVERSATION.md');
    await tap('reviewers');
    assert.match(row.querySelector('[data-compare-detail]').textContent, /owner-proxy/);
    await tap('measures');
    row.querySelector('[data-compare-detail] button').click();
    assert.deepEqual(opened.at(-1), ['surfacing', 'measures']);
    await tap('inquiries');
    assert.deepEqual(opened.at(-1), ['surfacing', 'tasks']);
    assert.deepEqual(unexpected(), []);
  } finally {
    delete window.__app.goProgram;
    window.__app.programName = prev;
    await settled();
  }
});

test('Programs reads a charter cell\'s links, resolves them as repository paths, and matches a commit to an area by path', async () => {
  assert.deepEqual([...window.Programs.mdLinks('in [`a.md`](../../docs/a.md) and [b](../b/ "B") and [c](https://x.y/z)').map(l => l.href)],
    ['../../docs/a.md', '../b/', 'https://x.y/z'], 'every link as written, a title dropped');
  const from = 'programs/sessions/README.md';
  assert.equal(window.Programs.repoPath(from, '../../docs/CONVERSATION.md'), 'docs/CONVERSATION.md');
  assert.equal(window.Programs.repoPath(from, '../../docs/forms/'), 'docs/forms/', 'a folder keeps its slash');
  assert.equal(window.Programs.repoPath(from, 'survey.md#processes'), 'programs/sessions/survey.md', 'an anchor is not the path');
  assert.equal(window.Programs.repoPath(from, 'https://example.com/a.md'), '', 'a link with a scheme leaves the repository');
  assert.equal(window.Programs.repoPath(from, '#scope'), '');

  const { touches, areaDays } = window.Programs;
  assert.equal(touches(['docs/forms/'], ['docs/forms/']), true, 'the same path');
  assert.equal(touches(['docs/envelopes/README.md'], ['docs/envelopes/']), true, 'a path under a linked folder');
  assert.equal(touches(['docs/envelopes/'], ['docs/envelopes/README.md']), false, 'a folder does not stand for one file in it');
  assert.equal(touches(['docs/formsx/a.md'], ['docs/forms']), false, 'a linked file is not a folder');
  const now = new Date(2026, 10, 18, 9).getTime();
  const at = (y, m, d) => new Date(y, m, d, 12).toISOString();
  const pool = [{ sha: 'a', date: at(2026, 10, 18), paths: ['docs/x.md'] }, { sha: 'b', date: at(2026, 10, 18), paths: ['docs/f/'] },
    { sha: 'c', date: at(2026, 10, 5), paths: ['docs/x.md'] }, { sha: 'd', date: at(2026, 10, 4), paths: ['docs/x.md'] },
    { sha: 'e', date: at(2026, 10, 10), paths: ['docs/y.md'] }];
  const r = areaDays(pool, ['docs/x.md', 'docs/f/'], now, 14);
  assert.equal(r.days.length, 14);
  assert.equal(r.days[0].day, '2026-11-05', 'the first of the fortnight');
  assert.equal(r.days[13].day, '2026-11-18', 'ending today');
  assert.equal(r.count, 3, 'two today and one on the first day; a day before it and another file do not count');
  assert.equal(r.days[13].n, 2);
  assert.deepEqual([...r.days[13].commits.map(c => c.sha)], ['a', 'b']);

  // The heat grid as a calendar: four rows of a week, Monday to Sunday along
  // each, the newest at the bottom, so on a Wednesday the last four cells are
  // to come.
  const { heatStart, heatDays } = window.Programs;
  assert.equal(new Date(2026, 10, 18).getDay(), 3, 'the 18th is a Wednesday');
  assert.equal(heatStart(now, 4).getTime(), new Date(2026, 9, 26).getTime(), 'the Monday three weeks before this week\'s');
  assert.equal(heatStart(now).getTime(), heatStart(now, 4).getTime(), 'four weeks unless told otherwise');
  const g = heatDays([...pool, { sha: 'f', date: at(2026, 9, 26), paths: ['docs/x.md'] }, { sha: 'g', date: at(2026, 9, 25), paths: ['docs/x.md'] }],
    ['docs/x.md', 'docs/f/'], now, 4);
  assert.equal(g.days.length, 28, 'four rows of seven');
  assert.deepEqual([g.first, g.last], ['2026-10-26', '2026-11-18']);
  assert.deepEqual([0, 7, 14, 21].map(i => new Date(g.days[i].day + 'T12:00:00').getDay()), [1, 1, 1, 1], 'each row opens on a Monday');
  assert.equal(g.days[23].day, '2026-11-18', 'today, the Wednesday of the last row');
  assert.deepEqual([...g.days.slice(24).map(d => d.day + (d.future ? '+' : ''))], ['2026-11-19+', '2026-11-20+', '2026-11-21+', '2026-11-22+'],
    'the rest of this week, blank');
  assert.equal(g.days.filter(d => d.future).length, 4);
  assert.equal(g.count, 5, 'the window\'s first Monday counts and the Sunday before it does not');
  assert.equal(heatDays([], ['a'], new Date(2026, 10, 22, 9).getTime(), 4).days.filter(d => d.future).length, 0, 'on a Sunday the last row is full');
  assert.equal(heatDays([], ['a'], new Date(2026, 10, 16, 9).getTime(), 4).days.filter(d => d.future).length, 6, 'on a Monday one cell is today');
});

test('a program\'s colour is its drawn mark\'s first fill, read with its icon', async () => {
  const p = { repo: hub, ref: 'main', iconFile: 'programs/marked/icon.svg' };
  window.Programs.color(p);
  for (let i = 0; i < 10 && !window.Programs.color(p); i++) await tick();
  assert.equal(window.Programs.color(p), '#0891b2');
  assert.ok(window.Programs.iconSrc({ ...p, ref: '' }), 'and one named with no ref is the same file, read once');
  assert.equal(window.Programs.color({ repo: hub, icon: 'ph-gauge', iconFile: '' }), '', 'a glyph has none');
  assert.equal(data.programColor({ repo: hub, iconFile: '' }), 'var(--color-primary)', 'and the view falls back to primary');
  assert.equal(el.querySelector('[data-program-areas]').style.getPropertyValue('--program'), 'var(--color-primary)',
    'the tab carries the colour as --program');
});

test('Programs reads an area declaration, keeping only panels it can draw', () => {
  const [p] = window.Programs.rows([{ repo: hub, config: { programs: [{ name: 'x', areas: [
    { name: 'A', icon: 'ph-books', panels: [
      { kind: 'breakdown', registry: 'docs/a.csv', by: 'kind', icons: { a: 'ph-x', b: 'url(x)' }, where: { k: '^a$', bad: '(' } },
      { kind: 'breakdown', registry: 'docs/a.csv' }, { kind: 'breakdown', registry: '../up.csv', by: 'kind' },
      { kind: 'gallery', registry: 'docs/a.json', label: 'name' }, { kind: 'gallery', registry: 'docs/a.csv' },
      { kind: 'gallery', source: 'research', where: { kind: '^probe$' } }, { kind: 'gallery', source: 'elsewhere' },
      { kind: 'chart' }, { kind: 'views', views: ['?view=sessions', 3] }, { kind: 'measure' },
      { kind: 'groups', registry: 'skills/manifest.csv', by: 'group', label: 'name', text: 'description', file: 'skills/{name}/SKILL.md' },
      { kind: 'groups', registry: 'skills/manifest.csv', by: 'group' }, { kind: 'groups', registry: 'skills/manifest.csv', label: 'name' },
      { kind: 'breakdown', registry: 'docs/a.csv', by: 'kind', fold: true }, { kind: 'gallery', registry: 'docs/a.csv', label: 'name', fold: true }] },
    { icon: 'ph-x' }, { name: 'B', icon: 'not-a-glyph' }] }] } }]);
  assert.deepEqual([...p.areas.map(a => a.name)], ['A', 'B'], 'an area names itself');
  assert.equal(p.areas[1].icon, '', 'an icon is a ph- glyph or nothing');
  const kinds = [...p.areas[0].panels.map(pn => pn.kind)];
  assert.deepEqual(kinds, ['breakdown', 'gallery', 'views', 'measure', 'groups', 'breakdown', 'gallery'],
    'a breakdown needs a CSV and a column, a gallery a CSV and a label or a source, groups a CSV, a column and a label, and the kind must be one of five');
  const [bd, gal, views] = p.areas[0].panels, [grp, folded, notFolded] = p.areas[0].panels.slice(4);
  assert.deepEqual([grp.registry, grp.by, grp.label, grp.text, grp.file], ['skills/manifest.csv', 'group', 'name', 'description', 'skills/{name}/SKILL.md']);
  assert.deepEqual([bd.fold, folded.fold, notFolded.fold], [false, true, false], 'only a breakdown folds');
  assert.deepEqual({ ...bd.icons }, { a: 'ph-x' }, 'group icons are glyphs');
  assert.deepEqual({ ...bd.where }, { k: '^a$' }, 'a pattern that does not compile is dropped');
  assert.equal(gal.source, 'research');
  assert.equal(gal.repo, '', 'a research gallery reads its own repository unless it names another');
  const [named, bad] = window.Programs.rows([{ repo: hub, config: { programs: [{ name: 'z', areas: [{ name: 'R', panels: [
    { kind: 'gallery', source: 'research', repo: 'owner/other' }, { kind: 'gallery', source: 'research', repo: '../x' }] }] }] } }])[0].areas[0].panels;
  assert.deepEqual([named.repo, bad.repo], ['owner/other', ''], 'the repository is owner/repo or nothing');
  assert.deepEqual([...views.views], ['?view=sessions']);
  assert.ok(bd.sig && bd.sig !== gal.sig, 'each panel carries its own signature');
  assert.equal(window.Programs.rows([{ repo: hub, config: { programs: [{ name: 'y' }] } }])[0].areas.length, 0, 'no declaration, no areas');
});

test('Programs breaks a registry down, packs tiles in order, counts the columns a width holds, and finds an area its icon', () => {
  const rows = window.Csv.rows(csvs['docs/harness.csv']);
  const all = window.Programs.breakdown(rows, { by: 'invocation', split: ':' });
  assert.deepEqual([...all.groups.map(g => [g.key, g.n])], [['hook', 2], ['argv', 1], ['ci', 1], ['driver', 1]],
    'by the part before the split, largest first, then by name');
  assert.equal(all.total, 5);
  assert.equal(all.groups[1].pct, 50, 'a bar against the largest group');
  const only = window.Programs.breakdown(rows, { by: 'invocation', split: ':', only: ['hook', 'ci', 'git'], labels: { ci: 'workflows' }, icons: { hook: 'ph-lightning' } });
  assert.deepEqual([...only.groups.map(g => [g.label, g.n, g.icon])], [['hook', 2, 'ph-lightning'], ['workflows', 1, ''], ['git', 0, '']],
    'the groups named, in their order, a missing one at nought');
  assert.deepEqual([only.total, only.of], [3, 5]);
  const many = window.Programs.breakdown(Array.from({ length: 9 }, (_, i) => ({ k: 'g' + i })), { by: 'k' });
  assert.equal(many.groups.length, 6);
  assert.deepEqual({ ...many.rest }, { groups: 3, n: 3 }, 'past six groups, the rest summed');
  assert.deepEqual([...window.Programs.pick([{ a: 'x1' }, { a: 'y' }], { a: '^x' })], [{ a: 'x1' }]);
  // groups: every group, largest first, its rows in the registry's order, or
  // those `only` names, in its order, a missing one at nought.
  const skills = window.Csv.rows(csvs['skills/manifest.csv']);
  const g = window.Programs.groups(skills, { by: 'group', icons: { session: 'ph-terminal-window' } });
  assert.deepEqual([...g.groups.map(x => [x.key, x.n, x.icon])], [['session', 3, 'ph-terminal-window'], ['prose', 1, ''], ['web', 1, '']],
    'all of them, ties by name, none summed as the rest');
  assert.deepEqual([...g.groups[0].rows.map(r => r.name)], ['default', 'session-logging', 'tasks']);
  assert.deepEqual([g.total, g.of], [5, 5]);
  const named = window.Programs.groups(window.Csv.rows(csvs['docs/agents.csv']), { by: 'kind', only: ['definition', 'retired'], labels: { definition: 'agents' } });
  assert.deepEqual([...named.groups.map(x => [x.label, x.n])], [['agents', 2], ['retired', 0]]);
  assert.deepEqual([named.total, named.of], [2, 3]);
  assert.equal(window.Programs.groups(Array.from({ length: 9 }, (_, i) => ({ k: 'g' + i })), { by: 'k' }).groups.length, 9,
    'a chip each, where a breakdown sums past six');
  // rowFile: a template over the row's columns, whole or nothing.
  const { rowFile } = window.Programs;
  assert.equal(rowFile('skills/{name}/SKILL.md', { name: 'caveman' }), 'skills/caveman/SKILL.md');
  assert.equal(rowFile('{path}', { path: 'skills/agents/closer.md' }), 'skills/agents/closer.md');
  assert.equal(rowFile('skills/{name}/SKILL.md', { name: '' }), '', 'an empty value opens nothing');
  assert.equal(rowFile('{path}', { path: '../up.md' }), '', 'nor a path that climbs');
  assert.equal(rowFile('', { name: 'x' }), '');

  const spans = (w, c) => window.Programs.tileSpans(w, c).map(t => t.i + ':' + t.span).join(' ');
  assert.equal(spans([2, 3, 2, 1, 1], 3), '0:3 1:3 2:2 3:1 4:2',
    'in order: a gap the next tile does not fit widens the row\'s tile, and no later tile is pulled forward into it');
  assert.equal(spans([2, 2], 3), '0:3 1:3', 'a gap nothing fits goes to the row\'s tile');
  assert.equal(spans([1, 1], 3), '0:2 1:1', 'shared out from the first');
  assert.equal(window.Programs.tileSpans([1, 1], 3, [false, true]).map(t => t.span).join(), '1,2', 'a tile of views alone grows last');
  assert.equal(spans([1, 1, 1, 1, 1], 4), '0:1 1:1 2:1 3:1 4:2', 'a last tile alone grows to twice its ask, not across the row');
  assert.equal(spans([3, 2], 1), '0:1 1:1', 'one column: every tile one wide, in order');
  for (const c of [1, 2, 3, 4]) {
    const wants = [2, 1, 3, 1, 2, 1, 1], out = window.Programs.tileSpans(wants, c);
    assert.deepEqual([...out.map(t => t.i)], [0, 1, 2, 3, 4, 5, 6], c + ' columns: in the order given');
    assert.ok(out.every(t => t.span <= c));
    assert.ok(out.every(t => t.span <= 2 * Math.min(c, wants[t.i])), c + ' columns: no tile past twice its ask');
  }
  // Two half-width tiles wherever two can stand, a 360px phone included;
  // a wide pane holds as many 13rem tracks as fit.
  assert.deepEqual([200, 328, 358, 600, 881, 1400].map(P => window.Programs.tileCols(P)), [1, 2, 2, 2, 4, 6]);
  const P = window.Programs;
  assert.equal(P.panelWeight({ kind: 'measure' }, { measure: { addr: 'x' } }), 1, 'a drawn measure fits a half-width tile');
  assert.equal(P.panelWeight({ kind: 'measure' }, { measure: { addr: '' } }), 1);
  assert.equal(P.panelWeight({ kind: 'gallery', thumb: 'thumb' }), 2);
  assert.equal(P.panelWeight({ kind: 'gallery', source: 'research' }, null, 2), 1, 'two research rows fit a narrow tile');
  assert.equal(P.panelWeight({ kind: 'gallery', source: 'research' }, null, 3), 2);
  assert.equal(P.panelWeight({ kind: 'breakdown' }), 1);
  assert.equal(P.panelWeight({ kind: 'groups' }), 1);
  assert.equal(P.panelWeight({ kind: 'breakdown', fold: true }), 0, 'a folded breakdown is one line, and asks for no width');
  assert.equal(P.tileWant([{ w: 1 }, { w: 0 }]), 1, 'so a tile of chips and a folded line stays one column wide');
  assert.equal(P.tileWant([{ w: 0 }]), 1);
  assert.equal(P.tileWant([{ w: 2 }, { w: 1 }, { w: 2 }]), 2, 'at most two');
  assert.equal(P.tileWant([]), 1);

  const prog = { views: ['?view=map&tab=showing', '?view=waiting'] };
  assert.equal(P.areaIcon(prog, 'Showing', { icon: 'ph-books' }), 'ph-books', 'a declared icon first');
  assert.equal(P.areaIcon(prog, 'Showing', null), 'ph-paper-plane-tilt', 'else its Map view\'s');
  assert.equal(P.areaIcon(prog, 'Waiting', null), 'ph-circle-dashed', 'a view outside the Map has only the door, which is no icon');
});

test('Areas draws a tile an area: its icon and files, its declared panels, its width and its heat grid', async () => {
  const p = data.page, page = el.querySelector('[data-program-page]');
  for (let i = 0; i < 30 && (data.measureState(p.measures[0]) !== 'ok' || Object.values(data.registries).some(r => r.state === 'loading')); i++) await tick();
  await frame();
  assert.ok(page.querySelector('[data-program-areas] [data-pattern="card-grid"] [data-part="list"]'), 'a card grid, declared');
  assert.equal(page.querySelector('[data-program-spine]'), null, 'no spine');
  const tile = key => page.querySelector(`[data-program-area][data-area="${key}"]`);

  // The header: the icon in the program's colour, declared or its view's,
  // and the files its Covers cell links, each once, a folder to its tree.
  const icon = key => tile(key).querySelector('[data-area-icon]').dataset.icon;
  assert.deepEqual(['Reply', 'Showing', 'Forms'].map(icon), ['ph-chat-circle-text', 'ph-paper-plane-tilt', 'ph-circle-dashed'],
    'declared; else the Showing view\'s, since a path is no glyph; else a dashed circle');
  assert.match(tile('Reply').querySelector('[data-area-icon]').className, /var\(--program\)/, 'drawn in the program\'s colour');
  assert.equal(tile('Reply').querySelector('[data-part="title"]').textContent.trim(), 'Reply');
  const docs = key => [...tile(key).querySelectorAll('[data-area-doc]')];
  assert.deepEqual(docs('Reply').map(a => a.textContent.trim()), ['CONVERSATION.md', 'portable.md'],
    'a file a panel\'s head names (its breakdown\'s portable.csv) is not named again; another file of that name is');
  assert.deepEqual(docs('Forms').map(a => a.textContent.trim()), ['docs/forms/', 'envelopes/README.md'],
    'a folder by its path, an index file with its folder, and a second link to one path dropped');
  assert.equal(docs('Forms')[0].getAttribute('href'), 'https://github.com/' + hub + '/tree/codex/program-preview/docs/forms');
  assert.equal(docs('Forms')[0].hasAttribute('data-peek'), false, 'a folder has no peek');
  assert.ok(docs('Forms')[1].querySelector('i').classList.contains('ph-file-text'));
  assert.equal(tile('Showing').querySelector('[data-area-docs]').style.display, 'none', 'no repository link, no chips');
  // A chip marks under the pointer, as a panel's file does.
  const chip = docs('Reply')[0];
  chip.dispatchEvent(new window.Event('mouseenter')); await tick();
  assert.ok(chip.classList.contains('bg-primary/10'));
  chip.dispatchEvent(new window.Event('mouseleave')); await tick();
  const opened = [], was = window.open;
  window.open = (u) => { opened.push(u); };
  try { docs('Reply')[0].click(); await tick(3); } finally { window.open = was; }
  assert.deepEqual(opened, ['https://github.com/' + hub + '/blob/codex/program-preview/docs/CONVERSATION.md'],
    'a file opens as the charter does: the deck, or GitHub without it');

  // The panels, as declared; an area the manifest leaves out keeps its
  // measure, and Forms, whose Measures row names another area, has none.
  const panels = key => [...tile(key).querySelectorAll('[data-panel]')].map(s => s.dataset.panel);
  assert.deepEqual(panels('Reply'), ['measure', 'breakdown']);
  assert.deepEqual(panels('Showing'), ['measure', 'gallery', 'breakdown', 'gallery', 'gallery', 'views']);
  assert.deepEqual(panels('Forms'), [], 'no declaration and no Measures row of its own: header and fortnight only');
  assert.equal(tile('Forms').querySelector('[data-part="body"]').style.display, 'none');

  // measure: the declared file as a sparkline, a bar a week, the marked
  // category and its share at its end, the months it runs over in its head
  // in place of an axis, its Working means from the target beside them.
  const m = tile('Reply').querySelector('[data-area-measure]');
  assert.equal(m.dataset.measure, 'closings.json');
  const spark = m.querySelector('[data-area-spark]');
  assert.equal(spark.querySelectorAll('[data-week]').length, 2, 'a bar a week');
  assert.ok(spark.querySelector('[data-week]').parentElement.classList.contains('h-6'), 'word-sized, on its own line under the share');
  assert.match(spark.textContent, /Closed\s*50%/, 'the marked category, then its share of the last week after the bars');
  assert.match(m.querySelector('[data-panel-head]').textContent.replace(/\s+/g, ' '), /closings Nov\b/, 'one month: its name; no axis under the bars');
  assert.equal(data.measureRange(p.measures[0]), 'Nov');
  assert.deepEqual([...data.tileWeeks(p.measures[0]).map(w => w.week)], ['2026-11-02', '2026-11-09']);
  assert.doesNotMatch(m.textContent, /share of Open falls/, 'working means is not printed');
  m.querySelector('[data-area-means]').click(); await tick(3);
  assert.equal(data.chartTip.body.title, 'Working means');
  assert.deepEqual([...data.chartTip.body.notes], ['the share of Open falls']);
  data.closeChartTip();
  const none = tile('Showing').querySelector('[data-area-measure="none"]');
  assert.match(none.textContent, /No measure yet/);
  assert.match(none.textContent, /none yet; a candidate is state\/closings\.json\.bak/);
  none.querySelector('[data-area-means]').click(); await tick(3);
  assert.deepEqual([...data.chartTip.body.notes], ['every turn hands over a link']);
  data.closeChartTip();

  // breakdown: a bar a group against the largest, its icon where declared.
  const bd = tile('Reply').querySelector('[data-area-breakdown]');
  assert.equal(bd.dataset.registry, 'docs/portable.csv');
  const groups = [...bd.querySelectorAll('[data-breakdown-group]')];
  assert.deepEqual(groups.map(g => g.dataset.group + ' ' + g.dataset.n), ['skill 3', 'script 2', 'doc 1']);
  assert.ok(groups[0].querySelector('i.ph-sparkle'), 'a declared group icon');
  assert.match(groups[1].querySelector('[data-bar]').getAttribute('style'), /width:\s*66\.7%/);
  assert.match(bd.querySelector('[data-panel-head]').textContent.replace(/\s+/g, ' '), /portable by kind 6/);
  const head = bd.querySelector('[data-panel-file="docs/portable.csv"]');
  head.dispatchEvent(new window.Event('mouseenter')); await tick();
  assert.ok(head.classList.contains('bg-primary/10'), 'a panel\'s file marks under the pointer, as its chip would');
  head.dispatchEvent(new window.Event('mouseleave')); await tick();
  const split = tile('Showing').querySelector('[data-area-breakdown][data-registry="docs/harness.csv"]');
  assert.deepEqual([...split.querySelectorAll('[data-breakdown-group]')].map(g => g.dataset.group + ' ' + g.dataset.n), ['hook 2', 'ci 1', 'git 0']);
  assert.match(split.querySelector('[data-panel-head]').textContent, /3 of 5/, 'the rows it counts, of the registry\'s');

  // gallery: chips, a chip with its mark through the Map's marker words, a
  // path as its file's name peeking the file, small thumbnails from raw at
  // the selected revision, and what is left out as a count.
  const galleries = [...tile('Showing').querySelectorAll('[data-area-gallery]')];
  assert.deepEqual(galleries.map(g => g.dataset.layout), ['icons', 'chips', 'thumbs']);
  const icons = [...galleries[0].querySelectorAll('[data-gallery-item]')];
  assert.deepEqual(icons.map(i => i.lastElementChild.textContent), ['Deployed page', 'Toss', 'No link']);
  assert.deepEqual(icons.map(i => i.querySelector('span[x-html]').textContent.trim()), ['🔷', '🥏', ''], 'the Map\'s marker for each word');
  assert.ok(icons[2].querySelector('.ph-minus'), 'a word with no marker draws a dash');
  const chips = [...galleries[1].querySelectorAll('[data-gallery-item]')];
  assert.deepEqual(chips.map(c => c.textContent), ['approval', 'audit'], 'README left out by its pattern');
  const thumbs = [...galleries[2].querySelectorAll('[data-gallery-item]')];
  assert.equal(thumbs.length, 2, 'a tile one column wide shows one row of two');
  assert.equal(thumbs[0].querySelector('img').getAttribute('src'), 'https://raw.githubusercontent.com/' + site + '/main/pages/thumbs/p0.png');
  assert.equal(thumbs[0].getAttribute('href'), 'https://mehrlander.github.io/web-tools/pages/p0.html');
  assert.equal(galleries[2].querySelector('[data-gallery-more]').textContent, '+3');
  assert.deepEqual([...tile('Showing').querySelectorAll('[data-area-view]')].map(a => a.textContent.trim()), ['Waiting']);

  // Width: on a phone's two columns every tile takes one, side by side;
  // where the pane holds more, a tile asks for its panels' weight and the
  // grid packs the rows in the charter's order, with no dense reflow. Height:
  // a tile is its own.
  assert.deepEqual(['Reply', 'Showing', 'Forms'].map(k => tile(k).dataset.want), ['2', '2', '1']);
  const grid = page.querySelector('[data-program-tiles]');
  assert.doesNotMatch(grid.className, /dense/);
  assert.ok(grid.classList.contains('items-start'));
  for (const k of ['Reply', 'Showing', 'Forms'])
    // own way: the classes that stretch a tile are all that shows its height here, with no layout
    assert.doesNotMatch(tile(k).className, /(^| )(self-stretch|h-full)( |$)/, k + ' is its own height, whatever it draws');
  assert.equal(page.querySelector('[data-program-tiles]').dataset.cols, '1', 'a pane jsdom gives no width holds one column');
  const spansNow = () => [...page.querySelectorAll('[data-program-area]')].map(t => t.dataset.area + ':' + t.dataset.span);
  data.areaCols = 2; await frame();
  assert.deepEqual(spansNow(), ['Reply:1', 'Showing:1', 'Forms:1', 'Resources:1'], 'two columns: every tile half the width, whatever it asked for');
  data.areaCols = 3; await frame();
  assert.deepEqual(spansNow(), ['Reply:3', 'Showing:2', 'Forms:1', 'Resources:2']);
  assert.equal(tile('Showing').querySelectorAll('[data-area-gallery][data-layout="thumbs"] [data-gallery-item]').length, 4,
    'two columns wide, one row of four');
  data.areaCols = 1; await frame();

  // The heat grid: in the top line beside the name, the icon's height; a
  // row a week and a column a weekday, each day shaded by its commits to
  // what the area links, a commit under two of its links counted once, one
  // before the grid's four weeks not at all, and no footer or count.
  const c = data.charterOf(p);
  assert.equal(c.areas[0].measure.addr, p.measures[0]);
  assert.equal(c.areas[1].measure.addr, '', 'a longer file name is not the declared file');
  assert.equal(c.areas[2].measure, null, 'only an exact name attaches a row');
  const act = data.activityOf(p);
  assert.deepEqual([...act.read].sort(), ['docs/CONVERSATION.md', 'docs/MARKETPLACE.md', 'docs/context-sources.csv', 'docs/envelopes/README.md', 'docs/forms/',
    'docs/portable.csv', 'docs/portable.md', 'skills/manifest.csv'],
    'every file an area links, a chip left out for its panel included');
  assert.equal(page.querySelector('[data-program-fortnight], [data-program-count-scope]'), null, 'no line over the tiles says what they count');
  assert.equal(page.querySelector('[data-area-activity], [data-area-count], [data-program-area] footer'), null, 'no footer and no count');
  const areaReads = asked.filter(a => a.file.startsWith('commits?') && new URLSearchParams(a.file.slice(8)).get('since'));
  assert.ok(areaReads.length && areaReads.every(a => new URLSearchParams(a.file.slice(8)).get('per_page') === '100'));
  const start = window.Programs.heatStart(Date.now(), 4);
  assert.ok(areaReads.every(a => new URLSearchParams(a.file.slice(8)).get('since') === start.toISOString()), 'read from the grid\'s first Monday');
  const forms = data.areaDays(p, c.areas[2]);
  assert.equal(forms.count, 3, 'twenty days back counts, past the old fortnight; long ago does not');
  const heat = tile('Forms').querySelector('[data-area-heat]');
  assert.ok(heat.closest('[data-part="title"]'), 'on the top line, with the icon and the name');
  assert.ok(heat.classList.contains('h-7') && tile('Forms').querySelector('[data-area-icon]').classList.contains('size-7'), 'the icon\'s height');
  assert.ok(heat.classList.contains('grid-cols-[repeat(7,6px)]') && heat.classList.contains('grid-rows-[repeat(4,6px)]')
    && !heat.classList.contains('grid-flow-col'), 'seven columns of a weekday and four rows of a week, filled a row at a time');
  const name = tile('Forms').querySelector('[data-part="title"] h3');
  // The name is authored, so its tip (areaTip, kits/authored-tip.js) leads
  // with the whole name before the kind and source, cut short or not.
  assert.ok(name.classList.contains('truncate') && (name.getAttribute('data-title-tip') || '').startsWith('Forms · '), 'the name cut short before the grid gives way, whole in a title-tip');
  assert.ok(heat.classList.contains('shrink-0'));
  assert.equal(heat.dataset.areaState, 'ok');
  const cells = [...heat.querySelectorAll('[data-day]')];
  assert.equal(cells.length, 28, 'four weeks of seven days');
  assert.equal(new Date(cells[0].dataset.day + 'T12:00:00').getDay(), 1, 'the oldest row opens on a Monday');
  assert.equal(cells[0].dataset.day, [start.getFullYear(), start.getMonth() + 1, start.getDate()].map(n => String(n).padStart(2, '0')).join('-'),
    'at the top left, the window\'s first day');
  assert.deepEqual(cells.map(b => +b.dataset.n).filter(Boolean), [1, 1, 1]);
  const dk = d => { const t = new Date(); t.setDate(t.getDate() - d); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
  const yesterday = cells.find(b => b.dataset.day === dk(1));
  assert.equal(yesterday.dataset.n, '1', 'yesterday');
  assert.match(yesterday.getAttribute('style'), /color-mix\(in oklab, var\(--program\) \d+%/, 'shaded in the program\'s colour');
  assert.match(cells.find(b => b.dataset.n === '0' && !b.hasAttribute('data-future')).getAttribute('style'), /var\(--color-base-content\)/, 'a quiet day faint and neutral');
  const future = cells.filter(b => b.hasAttribute('data-future'));
  assert.equal(future.length, 6 - (new Date().getDay() + 6) % 7, 'the days still to come this week');
  assert.ok(future.every(b => /transparent/.test(b.getAttribute('style'))), 'and left blank');
  assert.equal(cells.indexOf(cells.find(b => b.dataset.day === dk(0))), 27 - future.length, 'today, before them, in the bottom row');
  assert.match(heat.dataset.titleTip, /^[A-Z][a-z]+ \d+ → ([A-Z][a-z]+ )?\d+ · 3 commits$/, 'its span and count in a title-tip');
  assert.equal(data.areaDays(p, c.areas[1]), null, 'an area that links no file has no grid');
  assert.equal(tile('Showing').querySelector('[data-area-heat]'), null);
  assert.equal(data.areaDays(p, c.areas[0]).count, 1, 'Reply\'s one commit inside the four weeks');
  yesterday.click(); await tick(3); await frame();
  assert.deepEqual([...(data.chartTip?.body?.rows || []).map(r => r.label)], ['Forms and envelopes'], 'a day opens its commits');
  assert.equal(heat.hasAttribute('data-title-tip'), false, 'and the span\'s title-tip stands aside while it is open');
  data.closeChartTip();
  assert.equal(page.querySelector('[data-program-areas-read]').style.display, 'none', 'every linked path read');
  assert.ok(asked.some(a => a.file === 'docs/portable.csv' && a.ref === 'codex/program-preview'), 'a registry is read at the selected revision');
  assert.equal(asked.filter(a => a.file === 'docs/harness.csv').length, 1, 'once, however many panels read it');
  assert.deepEqual(unexpected(), []);
});

test('a run of groups panels draws one row of chips that open their rows, and a folded breakdown one line that opens its groups', async () => {
  const page = el.querySelector('[data-program-page]');
  for (let i = 0; i < 30 && Object.values(data.registries).some(r => r.state === 'loading'); i++) await tick();
  await frame();
  const tile = page.querySelector('[data-program-area][data-area="Resources"]');
  assert.deepEqual([...tile.querySelectorAll('[data-panel]')].map(s => s.dataset.panel), ['groups', 'breakdown'],
    'two groups panels one after the other draw as one');
  assert.equal(tile.dataset.want, '1', 'chips and a folded line ask for one column');
  assert.deepEqual([...tile.querySelectorAll('[data-area-doc]')].map(a => a.textContent.trim()), ['MARKETPLACE.md'],
    'the registries the chips\' head and the folded line name are not named again');

  // The chips: each registry named once in the head with its count, a
  // manifest by its folder; then a chip a group across both, in one row.
  const groups = tile.querySelector('[data-area-groups]');
  assert.equal(groups.querySelector('[data-panel-head]').textContent.replace(/\s+/g, ' ').trim(), 'skills 5 · agents 2');
  const chips = [...groups.querySelectorAll('[data-groups-chip]')];
  assert.deepEqual(chips.map(c => c.dataset.registry.split('/').pop() + ':' + c.dataset.group + ' ' + c.textContent.trim()),
    ['manifest.csv:session 3', 'manifest.csv:prose 1', 'manifest.csv:web 1', 'agents.csv:definition 2', 'agents.csv:retired 0'],
    'largest first, ties by name, then the next registry\'s in the order its only names');
  assert.equal(new Set(chips.map(c => c.parentElement)).size, 1, 'one row');
  assert.ok(chips[0].querySelector('i.ph-duotone.ph-terminal-window'), 'its declared icon');
  assert.ok(chips[2].querySelector('i.ph-circle'), 'a plain circle where none is declared');
  assert.equal(chips[4].disabled, true, 'a group at nought is drawn, dimmed, and opens nothing');
  assert.deepEqual([chips[0].getAttribute('aria-haspopup'), chips[0].getAttribute('aria-label')], ['dialog', 'session: 3']);

  // A chip opens its group's rows in the chart panel-tip: a name each in
  // bold, which opens its file, and its text.
  chips[0].click(); await tick(3);
  const tip = el.querySelector('[data-program-chart-tip]');
  assert.equal(chips[0].getAttribute('aria-expanded'), 'true');
  assert.deepEqual([data.chartTip.body.title, data.chartTip.body.sub], ['Session', '3 of 5 in skills']);
  assert.equal(data.chartTip.body.sourceTip, 'Open skills/manifest.csv', 'the registry, peeked from beside the title');
  const items = [...tip.querySelectorAll('[data-chart-tip-item]')];
  assert.deepEqual(items.map(li => li.querySelector('button').textContent + ' | ' + li.querySelector('p').textContent),
    ['default | The conventions.', 'session-logging | Sets up session logging.', 'tasks | Runs the tracker.'], 'the registry\'s order');
  assert.ok(items[0].querySelector('button').classList.contains('font-semibold'), 'a name in bold');
  assert.ok(items[0].querySelector('p').classList.contains('line-clamp-2'), 'its text two lines at most');
  assert.equal(items[0].dataset.file, 'skills/default/SKILL.md', 'the file the declaration\'s template names');
  const opened = [], was = window.open;
  window.open = u => { opened.push(u); };
  try { items[1].querySelector('button').click(); await tick(3); } finally { window.open = was; }
  assert.deepEqual(opened, ['https://github.com/' + hub + '/blob/codex/program-preview/skills/session-logging/SKILL.md'],
    'a name opens its file as the charter does: the deck, or GitHub without it');
  assert.equal(data.chartTip, null, 'and the panel-tip closes');

  chips[3].click(); await tick(3);
  assert.deepEqual([data.chartTip.body.title, data.chartTip.body.sub], ['Agents', '2 of 3 in agents'], 'against the registry\'s rows');
  const agents = [...tip.querySelectorAll('[data-chart-tip-item]')];
  assert.deepEqual(agents.map(li => li.querySelector('button').textContent), ['closer', 'owner-proxy'], 'a namespaced name by its last part');
  assert.equal(agents[0].dataset.file, 'skills/agents/closer.md');
  assert.equal(agents[0].querySelector('img').getAttribute('src'), 'https://raw.githubusercontent.com/' + hub + '/codex/program-preview/skills/agents/icons/closer.svg',
    'its own mark, where its row names one');
  assert.equal(agents[1].querySelector('img').style.display, 'none');
  data.closeChartTip(); await tick();

  // The folded breakdown: its head line alone, which opens every group.
  const fold = tile.querySelector('[data-area-breakdown][data-fold]');
  assert.equal(fold.dataset.registry, 'docs/context-sources.csv');
  assert.equal(fold.querySelectorAll('[data-breakdown-group]').length, 0, 'no line a group');
  const line = fold.querySelector('button[data-panel-head]');
  assert.equal(line.textContent.replace(/\s+/g, ' ').trim(), 'context-sources by arrives 10');
  line.click(); await tick(3);
  assert.equal(line.getAttribute('aria-expanded'), 'true');
  assert.deepEqual([data.chartTip.body.title, data.chartTip.body.sub], ['context-sources', 'by arrives · 10']);
  assert.deepEqual([...data.chartTip.body.rows.map(r => r.label + ' ' + r.n + ' ' + r.share)],
    ['hook output 3 30%', 'install 1 10%', 'instructions 1 10%', 'message 1 10%', 'none 1 10%', 'settings 1 10%', 'skill 1 10%', 'tool 1 10%'],
    'every group, where a drawn breakdown sums past six');
  assert.ok(tip.querySelector('i.ph-lightning'), 'a group\'s icon beside its label');
  data.closeChartTip(); await tick();
  assert.deepEqual(unexpected(), []);
});

test('Programs joins commits read under several sets of paths by sha, by local day, with the areas each touched', () => {
  const { commitDays } = window.Programs;
  const at = (d, h = 12) => new Date(2026, 10, d, h).toISOString();
  const areas = [{ key: 'Forms', docs: [{ path: 'docs/forms/' }, { path: 'docs/envelopes/README.md' }] },
    { key: 'Reply', docs: [{ path: 'docs/CONVERSATION.md' }] }, { key: 'Bare', docs: [] }];
  const governed = [{ sha: 'a', date: at(18), subject: 'A', url: 'u-a', paths: ['docs/CONVERSATION.md'] },
    { sha: 'b', date: at(18, 9), subject: 'B', paths: ['python/x.py'] }, { sha: 'old', date: at(1), subject: 'Old', paths: ['docs/CONVERSATION.md'] }];
  const linked = [{ sha: 'a', date: at(18), subject: 'A', paths: ['docs/forms/'] },
    { sha: 'c', date: at(17), subject: 'C', paths: ['docs/forms/', 'docs/envelopes/README.md'] }];
  const r = commitDays([governed, linked], areas, new Date(2026, 10, 10).getTime());
  assert.equal(r.count, 3, 'joined by sha, and one before the window left out');
  assert.deepEqual([...r.days.map(d => d.day)], ['2026-11-18', '2026-11-17'], 'the newest day first');
  assert.deepEqual([...r.days[0].commits.map(c => c.sha)], ['a', 'b'], 'and the newest first within it');
  const [a, b] = r.days[0].commits;
  assert.deepEqual([...a.paths], ['docs/CONVERSATION.md', 'docs/forms/'], 'every path it was read under, a file before a folder');
  assert.deepEqual([...a.areas], ['Forms', 'Reply'], 'the areas whose links it touched, in the charter\'s order');
  assert.equal(a.url, 'u-a', 'a link either read carried');
  assert.equal(a.short, 'a');
  assert.deepEqual([...b.areas], [], 'a watched path no area links marks none');
  assert.deepEqual([...r.days[1].commits[0].paths], ['docs/envelopes/README.md', 'docs/forms/']);
  const none = commitDays([], areas);
  assert.deepEqual([none.days.length, none.count], [0, 0]);
});

test('on a wide pane the tiles stand beside a side panel of the commits by day, marked with their areas, and the open inquiries', async () => {
  const p = data.page, page = el.querySelector('[data-program-page]');
  for (let i = 0; i < 30 && Object.values(data.registries).some(r => r.state === 'loading'); i++) await tick();
  await frame();
  // The layout is the pane's container query: below 60rem inside its padding
  // the tiles stand alone as they did, and above it they take two thirds
  // beside the panel, each column the pane's height and scrolling on its own.
  const areas = page.querySelector('[data-program-areas]'), body = page.querySelector('[data-program-body]');
  assert.ok(body.classList.contains('@container') && body.classList.contains('overflow-y-auto'));
  assert.equal(body.classList.contains('pb-8'), false, 'each tab ends on its own padding, so a wide Areas tab fills the pane');
  for (const c of ['pb-8', '@min-[60rem]:grid', '@min-[60rem]:h-full', '@min-[60rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]', '@min-[60rem]:grid-rows-[minmax(0,1fr)]', '@min-[60rem]:pb-3'])
    assert.ok(areas.classList.contains(c), 'the Areas tab: ' + c);
  const col = areas.querySelector(':scope > [data-program-tiles-col]'), rail = areas.querySelector(':scope > [data-program-rail]');
  assert.ok(col.querySelector('[data-program-tiles]'), 'the tiles in the first column');
  assert.ok(['@min-[60rem]:overflow-y-auto', '@min-[60rem]:min-h-0'].every(c => col.classList.contains(c)), 'which scrolls on its own beside the panel');
  assert.ok(rail.classList.contains('hidden') && rail.classList.contains('@min-[60rem]:flex'), 'the panel only where the pane is wide');
  assert.equal(data.railOn, false, 'jsdom lays nothing out, so it stands as a narrow pane does');
  assert.equal(rail.querySelector('section'), null, 'which draws nothing in it');
  await openProgramParts(data, 'rail'); await frame();

  // Two sections, each named by the tab it shortens, which its name opens.
  assert.deepEqual([...rail.querySelectorAll('[data-rail-tab]')].map(b => b.dataset.railTab), ['changes', 'tasks']);
  rail.querySelector('[data-rail-tab="tasks"]').click(); await frame();
  assert.equal(window.__app.programTab, 'tasks');
  page.querySelector('[data-program-tab="areas"]').click(); await frame();
  assert.ok(rail.querySelector('[data-rail-changes]').classList.contains('flex-1'), 'the commits take what the inquiries leave');
  assert.ok(rail.querySelector('[data-rail-tasks]').classList.contains('max-h-[32%]'));

  // The commits: both reads joined over the heat grids' four weeks, a day a
  // heading in the label tier, newest first.
  const all = data.railOf(p), days = [...rail.querySelectorAll('[data-rail-day]')];
  assert.deepEqual(days.map(d => d.dataset.day), [...all.days.map(d => d.day)]);
  assert.deepEqual(days.map(d => d.dataset.day), days.map(d => d.dataset.day).slice().sort().reverse(), 'newest day first');
  const dk = d => { const t = new Date(); t.setDate(t.getDate() - d); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
  const row = sha => rail.querySelector(`[data-rail-commit][data-sha="${sha}"]`);
  assert.ok(row('a1a1a1a1a1') && row('a2a2a2a2a2') && row('a4a4a4a4a4'), 'the commits the tiles read');
  assert.equal(!!row('a3a3a3a3a3'), false, 'none older than the heat grids\' four weeks');
  const day = row('a1a1a1a1a1').closest('[data-rail-day]');
  assert.equal(day.dataset.day, dk(1));
  const head = day.querySelector('h4');
  assert.ok(head.classList.contains('text-xs') && head.classList.contains('sticky'), 'a day\'s heading in the label tier, held while its commits scroll');
  assert.match(head.firstElementChild.textContent, /^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}$/);
  assert.equal(head.lastElementChild.textContent, String(all.days.find(d => d.day === dk(1)).commits.length));
  assert.equal(data.railOf(p), all, 'drawn again without joining again');
  assert.equal(rail.querySelector('[data-rail-head] .tabular-nums').textContent, String(all.count));

  // A commit: its areas' icons in a gutter of their own, its subject at
  // content size, then its short sha and the file it touched as labels.
  const a1 = row('a1a1a1a1a1');
  assert.equal(a1.dataset.areas, 'Forms', 'a folder and a file Forms links, one area');
  const mark = a1.querySelector('[data-rail-mark]');
  assert.equal(mark.dataset.area, 'Forms');
  assert.ok(mark.querySelector('i').classList.contains(data.tilesOf(p).find(t => t.a.key === 'Forms').icon), 'the area\'s own icon, as its tile wears it');
  assert.match(mark.className, /var\(--program\)/, 'in the program\'s colour');
  assert.deepEqual([data.duotone('ph-books'), data.duotone('inline-block bg-current')], ['ph-duotone ph-books', 'inline-block bg-current'],
    'a Map view\'s drawn mark as it comes, as a tile draws it');
  assert.ok(a1.querySelector('p').classList.contains('text-sm'), 'the subject at the tiles\' content size');
  assert.equal(a1.querySelector('p').textContent, 'Forms and envelopes');
  const [sha, file] = a1.querySelectorAll('a');
  assert.deepEqual([sha.textContent, sha.getAttribute('href')], ['a1a1a1a', 'https://github.com/' + hub + '/commit/a1a1a1a1a1'],
    'a commit only the tiles read still links its commit');
  assert.equal(file.textContent, 'envelopes/README.md', 'the file before the folder, named as a tile names it');
  assert.equal(file.dataset.titleTip, 'docs/envelopes/README.md');
  assert.equal(file.getAttribute('href'), 'https://github.com/' + hub + '/blob/codex/program-preview/docs/envelopes/README.md', 'which opens that file');
  // A watched path is often another repository's: its file opens there, and a
  // folder opens as a folder, which no preview can draw.
  const far = { repo: 'mehrlander/web-tools' };
  assert.equal(data.commitHref(p, far, 'docs/kits.csv'), 'https://github.com/mehrlander/web-tools/blob/main/docs/kits.csv');
  assert.equal(data.commitHref(p, far, 'docs/forms/'), 'https://github.com/mehrlander/web-tools/tree/main/docs/forms');
  assert.equal(data.commitPeek(p, far, 'docs/forms/'), null);
  assert.equal(data.commitsOf(p).rows[0].repo, hub, 'a commit row keeps the repository it was read from');
  assert.match(a1.textContent, /\+1/, 'and how many more it touched');

  // The open inquiries (closed and seed excluded) as their tab lists them.
  assert.deepEqual([...rail.querySelectorAll('[data-rail-task]')].map(t => t.dataset.status + ' ' + t.textContent.trim()), ['open A', 'open Draft the page']);
  assert.deepEqual([...rail.querySelectorAll('[data-rail-task] i')].map(i => i.style.display), ['none', 'none'], 'no mark on open inquiries');
  assert.deepEqual(unexpected(), []);
});

test('beside the panel a tile picks its area, which narrows the commits under a chip that clears it, and a commit and its tiles mark each other', async () => {
  const p = data.page, page = el.querySelector('[data-program-page]'), rail = page.querySelector('[data-program-rail]');
  const tile = key => page.querySelector(`[data-program-area][data-area="${key}"]`);
  const shas = () => [...rail.querySelectorAll('[data-rail-commit]')].map(r => r.dataset.sha);
  const forms = tile('Forms'), name = forms.querySelector('[data-part="title"] h3');
  picks.length = 0;

  // Below the threshold nothing picks, and the name is a heading as before.
  forms.click(); await frame();
  assert.deepEqual(picks, [], 'no panel, nothing to narrow');
  assert.deepEqual([name.getAttribute('role'), name.getAttribute('tabindex')], [null, null]);
  const whole = shas();

  data.railOn = true; await frame();
  assert.deepEqual([name.getAttribute('role'), name.getAttribute('tabindex'), name.getAttribute('aria-pressed')], ['button', '0', 'false']);
  forms.querySelector('[data-area-covers]').click(); await tick(3);
  assert.deepEqual(picks, [], 'a tile\'s own control does its own thing');
  data.closeChartTip();
  forms.click(); await frame();
  assert.deepEqual(picks, ['Forms'], 'a tap elsewhere on the tile picks it, by its name');
  assert.ok(forms.hasAttribute('data-picked'));
  assert.match(forms.className, /(?:^| )ring-2(?: |$)/, 'a linked plot stays visible even without a side panel');
  assert.equal(name.getAttribute('aria-pressed'), 'true');
  const chip = rail.querySelector('[data-rail-chip]');
  assert.equal(chip.dataset.area, 'Forms');
  assert.match(chip.textContent, /Forms/);
  assert.ok(chip.closest('[data-rail-changes] [data-rail-head]'), 'at the panel\'s top, on the commits it narrows');
  const forms3 = data.areaDays(p, data.charterOf(p).areas[2]);
  assert.deepEqual(shas(), [...forms3.days.flatMap(d => d.commits).sort((a, b) => b.date.localeCompare(a.date)).map(c => c.sha)],
    'its commits, as its heat grid counts them');
  assert.ok([...rail.querySelectorAll('[data-rail-commit]')].every(r => r.dataset.areas.split('|').includes('Forms')));
  assert.equal(rail.querySelector('[data-rail-head] .tabular-nums').textContent, String(forms3.count));
  assert.equal(rail.querySelectorAll('[data-rail-task]').length, 2, 'the inquiries name no file, so they stay whole');

  rail.querySelector('[data-rail-clear]').click(); await frame();
  assert.deepEqual(picks.at(-1), '', 'the chip\'s cross clears it');
  assert.equal(!!rail.querySelector('[data-rail-chip]'), false, 'and the chip goes');
  assert.deepEqual(shas(), whole);
  name.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await frame();
  assert.equal(picks.at(-1), 'Forms', 'the name answers Enter');
  rail.querySelector('[data-rail-commit][data-sha="a1a1a1a1a1"] [data-rail-mark]').click(); await frame();
  assert.equal(picks.at(-1), '', 'a commit\'s mark picks its area, and again clears it');
  rail.querySelector('[data-rail-commit][data-sha="a1a1a1a1a1"] [data-rail-mark]').click(); await frame();
  assert.equal(picks.at(-1), 'Forms');
  window.__app.programArea = ''; await frame();

  // Hover: a commit marks its areas' tiles and its day in each one's heat
  // grid; a tile marks its commits.
  const a1 = rail.querySelector('[data-rail-commit][data-sha="a1a1a1a1a1"]');
  a1.dispatchEvent(new window.Event('mouseenter')); await frame();
  assert.deepEqual([...page.querySelectorAll('[data-program-area][data-hot]')].map(t => t.dataset.area), ['Forms']);
  assert.match(forms.className, /ring-\[var\(--program\)\]\/40/);
  assert.deepEqual([...page.querySelectorAll('[data-area-heat] [data-hot]')].map(b => b.closest('[data-program-area]').dataset.area + ' ' + b.dataset.day),
    ['Forms ' + a1.closest('[data-rail-day]').dataset.day]);
  a1.dispatchEvent(new window.Event('mouseleave')); await frame();
  assert.deepEqual([...page.querySelectorAll('[data-program-area][data-hot], [data-area-heat] [data-hot]')].map(n => n.dataset.area || n.dataset.day), []);
  forms.dispatchEvent(new window.Event('mouseenter')); await frame();
  const hot = [...rail.querySelectorAll('[data-rail-commit][data-hot]')].map(r => r.dataset.sha);
  assert.deepEqual(hot, shas().filter(s => rail.querySelector(`[data-rail-commit][data-sha="${s}"]`).dataset.areas.split('|').includes('Forms')));
  assert.ok(hot.includes('a1a1a1a1a1') && hot.length >= 3);
  forms.dispatchEvent(new window.Event('mouseleave')); await frame();
  assert.equal(rail.querySelectorAll('[data-rail-commit][data-hot]').length, 0);
  data.railOn = false; await frame();
  assert.deepEqual(unexpected(), []);
});

test('a picked area rides the address on the Areas tab: a link reopens it, Back clears it, and a tab or another program leaves it', async () => {
  const { shell, history, location } = makeShell({ search: '?view=program&program=sessions&area=Showing' });
  const calls = [];
  for (const op of ['pushState', 'replaceState']) history[op] = (_s, _t, href) => { calls.push(op); location.search = new URL(href, 'https://localhost').search; };
  await shell.routeFromUrl(shell.parseUrl());
  assert.deepEqual([shell.view, shell.programName, shell.programArea], ['program', 'sessions', 'Showing'], 'a link opens on its area');
  assert.equal(new URLSearchParams(location.search).get('area'), 'Showing');
  shell.goProgramArea('Reply');
  assert.equal(calls.at(-1), 'pushState', 'a pick is a history entry');
  assert.equal(new URLSearchParams(location.search).get('area'), 'Reply');
  shell.goProgramArea('Reply');
  assert.equal(calls.length, 2, 'picking the picked area again moves nothing');
  // Back, as the browser restores the address before the pick.
  shell._restoring = true;
  location.search = '?view=program&program=sessions';
  await shell.routeFromUrl(shell.parseUrl());
  shell._restoring = false;
  assert.equal(shell.programArea, '', 'Back clears it');
  assert.equal(calls.at(-1), 'replaceState');
  shell.goProgramArea('Reply');
  shell.goProgramTab('areas');
  assert.equal(shell.programArea, 'Reply', 'the tab it is on keeps it');
  shell.goProgramTab('changes');
  assert.equal(shell.programArea, '', 'another tab leaves it');
  assert.deepEqual([new URLSearchParams(location.search).get('tab'), new URLSearchParams(location.search).has('area')], ['changes', false]);
  await shell.routeFromUrl({ ...shell.parseUrl(), view: 'program', program: 'sessions', tab: 'changes', area: 'Reply' });
  assert.equal(shell.programArea, '', 'an area names nothing on another tab');
  await shell.routeFromUrl({ ...shell.parseUrl(), view: 'program', program: 'sessions', tab: 'areas', area: 'Forms' });
  assert.equal(shell.programArea, 'Forms', 'Areas named outright is still the first tab');
  assert.deepEqual([new URLSearchParams(location.search).has('tab'), new URLSearchParams(location.search).get('area')], [false, 'Forms']);
  shell.goProgram('testing');
  assert.equal(shell.programArea, '', 'an area is one program\'s');
  shell.goProgramArea('Suite');
  shell.view = 'map';
  assert.equal(shell.deepLinkParams(new URLSearchParams(location.search)).has('area'), false, 'and rides no other view');
});

test('each tab carries its count as a badge, and the tabs hold the changes, tasks and measures', async () => {
  const p = data.page, page = el.querySelector('[data-program-page]');
  assert.equal(page.querySelector('[data-program-marks], [data-program-mark]'), null, 'no row of counts apart from the tabs');
  const badges = Object.fromEntries([...page.querySelectorAll('[data-program-tab]')].map(b => {
    const n = b.querySelector('[data-program-badge]');
    return [b.dataset.programTab, n && n.style.display !== 'none' ? n.textContent.trim() : null];
  }));
  assert.equal(badges.tasks, '2', 'the open inquiries');
  assert.equal(badges.changes, '4', 'the commits of the last four weeks, each once');
  assert.equal(badges.areas, null, 'a tab with no count has no badge');
  assert.equal(badges.measures, null);
  assert.equal(page.querySelector('[data-program-badge="changes"]').dataset.titleTip, data.railTip(p),
    'the one count whose window its tab does not say, as the side panel says it');
  const picked = data.charterOf(p).areas.find(a => { window.__app.programArea = a.label; return data.railOf(p).count < 4; });
  assert.ok(picked, 'a plot with fewer commits than the program');
  await frame();
  assert.match(page.querySelector('[data-program-badge="changes"]').dataset.titleTip, / · 4 commits$/, 'a plot picked narrows the side panel, not the badge or what it says');
  window.__app.programArea = ''; await frame();

  page.querySelector('[data-program-tab="changes"]').click(); await frame();
  assert.equal(window.__app.programTab, 'changes', 'the tab is the shell\'s, so the address carries it');
  assert.ok(shown('[data-program-commits]'));
  assert.equal(shown('[data-program-areas]'), false);
  const shas = [...page.querySelectorAll('[data-program-commit]')].map(li => li.dataset.sha);
  assert.deepEqual(shas, [...data.changesShown(p).days.flatMap(d => d.commits).map(c => c.sha)], 'joined by sha, newest first');
  assert.deepEqual(shas.filter(s => s.startsWith('c')), ['c3c3c3c3c3', 'c2c2c2c2c2', 'c1c1c1c1c1'], 'the older ones the read found, past the badge\'s four weeks');
  assert.deepEqual([...page.querySelectorAll('[data-program-day]')].map(d => d.dataset.day), [...data.changesShown(p).days.map(d => d.day)], 'a day a heading');
  const top = page.querySelector('[data-program-commit][data-sha="c3c3c3c3c3"]');
  assert.match(top.textContent, /Both files at once/);
  assert.doesNotMatch(top.textContent, /Body/, 'the subject line only');
  assert.equal(top.querySelector('a').getAttribute('href'), 'https://github.com/' + hub + '/commit/c3c3c3c3c3');
  assert.equal(top.querySelector('a').textContent, 'Both files at once', 'the subject opens the commit');
  assert.equal(top.querySelector('[data-part="meta"]').textContent, 'c3c3c3c');
  assert.deepEqual([...data.commitsOf(p).rows[0].paths], ['docs/CONVERSATION.md', 'python/showing.py']);
  const reads = asked.filter(a => a.file.startsWith('commits?') && !new URLSearchParams(a.file.slice(8)).get('since'));
  assert.ok(reads.length && reads.every(a => a.repo === hub && new URLSearchParams(a.file.slice(8)).get('per_page') === '5'),
    'the Changes tab reads five a watched path');

  page.querySelector('[data-program-tab="tasks"]').click(); await frame();
  assert.equal(window.__app.programTab, 'tasks');
  assert.ok(shown('[data-program-tasks]'));
  assert.equal(shown('[data-program-commits]'), false);
  const tasks = [...page.querySelectorAll('[data-program-task]')];
  assert.deepEqual(tasks.map(t => t.querySelector('a').textContent), ['A', 'Draft the page'], 'open inquiry titles');
  assert.deepEqual(tasks.map(t => t.dataset.status), ['open', 'open']);
  assert.deepEqual([...data.taskRows(p).map(t => [t.repo, t.path])], [['mehrlander/web-tools-private', 'inquiries/a.md'], ['mehrlander/web-tools-private', 'inquiries/e.json']]);
  assert.equal(page.querySelector('[data-program-inquiries-link]').getAttribute('href'),
    'https://mehrlander.github.io/web-tools/app/?use=codex/program-preview&view=inquiries&program=surfacing', 'in the version this page runs at');

  page.querySelector('[data-program-tab="areas"]').click(); await frame();
  assert.ok(shown('[data-program-talk]'), 'the messages stand under the plots');
  assert.deepEqual([...page.querySelectorAll('[data-program-talk] [data-part="item"]')].map(t => t.dataset.id).sort(),
    [...data.notesOf(p).rows, ...data.notesOf(p).runs].map(t => t.id).sort(), 'talk and run notes in one list');
  const lasts = data.notesOf(p).all.map(t => t.last);
  assert.deepEqual([...lasts], [...lasts].sort().reverse(), 'the latest activity first');
  page.querySelector('[data-talk-sub="rows"]').click(); await frame();
  assert.equal(page.querySelector('[data-talk-run]'), null, 'Talk leaves the run notes out');
  assert.equal(page.querySelectorAll('[data-talk-thread] [data-talk-reply]').length, 1, 'a thread opens on its newest reply alone');
  assert.match(page.querySelector('[data-talk-earlier]').textContent, /1 earlier reply/);
  page.querySelector('[data-talk-thread] [data-talk-open]').click(); await frame();
  const threads = [...page.querySelectorAll('[data-talk-thread]')];
  assert.deepEqual(threads.map(t => t.dataset.id), ['n1', 'n2'],
    'threads on the charter and its sections, the latest activity first; not other files, replies or run notes');
  assert.deepEqual([...threads[0].querySelectorAll('[data-talk-reply]')].map(r => [...r.querySelectorAll('span, p')].map(e => e.textContent).join(' ')),
    ['owner Wed, Nov 4 A reply', 'invited:claude:x Wed, Nov 4 A reply to the reply'], 'replies nested, in order');
  assert.ok(threads[0].querySelectorAll('[data-talk-reply] i')[1].classList.contains('ph-envelope-open'), 'an invited voice is marked');
  assert.ok(threads[0].querySelectorAll('[data-talk-reply] i')[0].classList.contains('ph-user-circle'), 'the owner is marked');
  assert.ok(threads[1].querySelector('i').classList.contains('ph-robot'), 'and a session');
  assert.equal(threads[1].querySelector('[data-talk-section]').textContent, '§ Measures', 'a section by its charter heading');
  page.querySelector('[data-talk-sub="runs"]').click(); await frame();
  assert.deepEqual([...page.querySelectorAll('[data-talk-run]')].map(r => r.querySelector('p').textContent),
    ['Run of 2026-11-07: nothing moved.', 'The report showed two commits.'], 'run notes, by kind or by opening, under Runs');
  page.querySelector('[data-talk-sub="all"]').click(); await frame();

  page.querySelector('[data-program-tab="measures"]').click(); await frame();
  for (let i = 0; i < 20 && data.measureState(p.measures[0]) === 'loading'; i++) await tick();
  await frame();
  const m = page.querySelector('[data-program-measures] [data-program-measure="closings.json"]');
  assert.ok(m, 'the measures draw in their tab');
  assert.equal(m.querySelector('[data-measure-title]').textContent, 'How do assistant turns close?', 'a plain question leads the measure');
  assert.equal(m.querySelector('[data-measure-source]').textContent, 'closings.json', 'the file name sits in the subtle source line');
  assert.match(m.querySelector('[data-measure-means]').textContent, /the share of Open falls/, 'working means comes from the charter table');
  assert.equal(m.querySelector('[data-measure-series-label]').textContent, 'Weekly share of recorded turn closings');
  assert.equal(data.measureState(p.measures[0]), 'ok');
  assert.equal(data.measureWeeks(p.measures[0]).length, 2, 'one column per week');
  const last = data.measureWeeks(p.measures[0]).at(-1), day = new Date(last.week + 'T00:00:00Z').toLocaleString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  assert.equal(m.querySelector('[data-measure-week]').textContent, 'Week of ' + day);
  assert.equal([...m.querySelectorAll('[data-chart-tip]')].at(-1).getAttribute('aria-label'), 'Week of ' + day + ': ' + last.share);
  assert.equal(data.measureMarkOf(p.measures[0]), 'ok', 'the summary\'s lead category is marked');

  page.querySelector('[data-program-tab="areas"]').click(); await frame();
  assert.equal(window.__app.programTab, '', 'Areas is the first tab, so the address leaves it out');
  assert.deepEqual(unexpected(), []);
});

test('a charter without a Plots table gives its first paragraph, and a tab a program lacks falls back', async () => {
  const plain = data.rows.find(p => p.name === 'plain');
  await data.loadCharter(plain);
  const c = data.charterOf(plain);
  assert.equal(c.state, 'ok');
  assert.deepEqual([...c.areas], [], 'a table under another heading is not the areas');
  assert.match(c.lead, /^A charter with <a href="https:\/\/github\.com\/mehrlander\/web-tools-private\/blob\/codex\/program-preview\/docs\/APP\.md"/);
  assert.equal([...data.tabs({ ...plain, charter: '' }).map(t => t.k)].includes('areas'), false,
    'a program without a charter has no Areas tab');
  assert.equal([...data.tabs(plain).map(t => t.k)].includes('measures'), false, 'nor Measures without measures');
  window.__app.programTab = 'measures';
  assert.equal(data.tabOf(plain), 'areas', 'an asked tab the program lacks falls back to its first');
  window.__app.programTab = '';
});

test('signed in, the estate repositories add no programs, and a hidden one and a non-member are not read', async () => {
  window.__app.estateConfigs = { [home]: manifests[home], 'mehrlander/hidden': manifests['mehrlander/hidden'],
    'mehrlander/outside': manifests['mehrlander/outside'], [hub]: { programs: [{ name: 'stale', label: 'Stale' }] } };
  window.__app.estateHidden = ['mehrlander/hidden'];
  await tick(3);
  assert.deepEqual([...data.estateRepos()], [home]);
  assert.deepEqual([...data.rows.map(p => p.key)], [hub + ':surfacing', hub + ':plain'],
    'web-tools-private at its selected revision, not the cache\'s copy, and no other repository\'s declarations');
  window.__app.programName = 'budget';
  await frame();
  assert.equal(el.querySelector('[data-program-page]'), null);
  assert.ok(shown('[data-program-missing]'), 'a name web-tools-private does not declare says so, though another repository does');
  window.__app.programName = 'surfacing';
  window.__app.estateConfigs = {}; window.__app.estateHidden = [];
  await settled();
});

test("signed out, a program's page reads fewer paths and leaves out the notes", async () => {
  // A registry signed out comes from raw.githubusercontent, which spends none
  // of the anonymous API calls the commit reads need.
  const fetched = [];
  window.fetch = async u => { fetched.push(u); const f = Object.keys(csvs).find(k => u.endsWith('/' + k));
    return f ? { ok: true, status: 200, text: async () => csvs[f] } : { ok: false, status: 404, text: async () => '' }; };
  window.TOKEN = ''; window.__app._authState = 'public';
  try {
    await settled();
    assert.equal(data.page, null, 'signed out, web-tools-private\'s declarations are not read');
    // The page's reads, driven on the row web-tools-private declares.
    const p = window.Programs.rows([{ repo: hub, ref: 'codex/program-preview', config: manifests[hub] }])[0];
    assert.equal(data.commitsOf(p).state, 'loading', 'a sign-out lets go of what was read signed in');
    const from = asked.length;
    await data.loadCommits(p);
    assert.equal(data.commitsOf(p).state, 'ok');
    assert.ok(asked.slice(from).every(q => !q.token), 'and reads the changes again unauthenticated');
    assert.equal(data.notesOf(p).all.length, 0, 'signed out, no messages');
    const big = { ...p, key: 'x:big', watches: Array.from({ length: 12 }, (_, i) => ({ repo: p.repo, path: 'docs/f' + i + '.md' })) };
    await data.loadCommits(big);
    assert.equal(data.commitsOf(big).read, 8, 'signed out, the first eight watched paths');
    data.loadMeasures(p);
    assert.equal(data.measureState(p.measures[0]), 'locked', 'another repository\'s measure needs a token');
    // The areas read their linked paths to the same limit, in the charter's
    // order, and an area past it reads as unread rather than quiet.
    const wide = { ...p, key: hub + ':wide', name: 'wide', charter: 'programs/wide/README.md', measures: [] };
    await data.loadCharter(wide);
    await data.loadActivity(wide);
    const act = data.activityOf(wide), areas = data.charterOf(wide).areas;
    assert.equal(act.total, 10);
    assert.equal(act.read.length, 8, 'signed out, the first eight linked paths');
    assert.ok(data.areaDays(wide, areas[3]), 'an area whose links were read');
    assert.equal(data.areaDays(wide, areas[0]).count, 130, 'a busy file read past its first page');
    assert.ok(asked.some(a => a.file.includes('path=docs%2Fa0.md') && a.file.includes('&page=2')));
    assert.equal(data.areaDays(wide, areas[4]), null, 'one whose links were not is unread, not quiet');
    // A registry in web-tools-private is locked signed out; one in web-tools
    // comes from raw.githubusercontent.
    await data.readRegistry(p, 'docs/portable.csv');
    assert.equal(data.regOf(p, 'docs/portable.csv').state, 'locked', 'a private registry needs a token');
    await data.readRegistry(p, 'docs/portable.csv', site);
    assert.ok(fetched.includes('https://raw.githubusercontent.com/' + site + '/main/docs/portable.csv'));
    assert.equal(data.regOf(p, 'docs/portable.csv', site).state, 'ok');
    assert.equal(data.galleryOf(p, { source: 'repos' }).state, 'locked', 'the estate\'s repositories need a token');
    assert.equal(data.galleryOf(p, { source: 'research', repo: 'owner/unread' }).state, 'locked', 'another repository\'s research needs a token');
  } finally {
    delete window.fetch;
    window.TOKEN = 'fixture-token'; window.__app._authState = 'auth';
    await settled();
  }
  assert.deepEqual(unexpected(), []);
});

test('Progress shows this program\'s items in the latest day\'s digest by kind, and a week or an earlier day on request', async () => {
  window.__app.programTab = 'progress'; await frame();
  for (let i = 0; i < 20 && data.progressDigest()?.state !== 'ok'; i++) await tick();
  await frame();
  assert.ok(shown('[data-program-progress]'));
  const sec = el.querySelector('[data-program-progress]');
  assert.deepEqual([...sec.querySelectorAll('[data-progress-group]')].map(g => g.dataset.kind), ['pr-merged', 'call-answered'],
    'the kinds in the digest\'s order, and only this program\'s items: the other program\'s note is left out');
  assert.equal(sec.querySelectorAll('[data-progress-item]').length, 3);
  assert.match(sec.querySelector('[data-progress-item] a').textContent, /^web-tools#1727 Accept a charter$/);
  assert.equal(sec.querySelector('[data-progress-item] a').dataset.titleTip, 'watches docs/CONVERSATION.md', 'why the item is this program\'s');
  assert.match(sec.querySelector('[data-kind="call-answered"] a').textContent, /Keep the wording\?: Approved/);
  assert.deepEqual([...sec.querySelectorAll('[data-progress-pick] option')].map(o => o.textContent), ['2026-12-02 (3)', '2026-12-01 (0)']);
  assert.match(sec.querySelector('[data-progress-file]').href, /web-tools-private\/blob\/main\/progress\/daily\/2026-12-02\.md$/);

  data.pickProgress('daily', '2026-12-01');
  for (let i = 0; i < 20 && data.progressDigest()?.state !== 'ok'; i++) await tick();
  await frame();
  assert.equal(sec.querySelectorAll('[data-progress-group]').length, 0);
  assert.notEqual(sec.querySelector('[data-progress-empty]')?.style.display, 'none');

  data.pickProgress('weekly');
  assert.equal(data.progressRow().label, '2026-W49', 'a week opens on the latest');
  window.__app.programTab = ''; await frame();
  assert.deepEqual(unexpected(), []);
});

test('Talk posts a topic and a reply through the notes kit, and a write race keeps the other writer\'s note', async () => {
  const p = data.page, page = el.querySelector('[data-program-page]');
  window.__app.programTab = ''; await frame();
  page.querySelector('[data-talk-new]').click(); await frame();
  const form = page.querySelector('[data-talk-compose="new"]');
  assert.ok(form, 'New topic opens a composer');
  assert.equal(data.composing({ key: 'another' }, 'new'), false, 'on this program alone');
  data.showTalk('runs');
  assert.deepEqual([...form.querySelectorAll('option')].map(o => o.value), ['', 'plots', 'measures'], 'the whole charter, or a section of it');
  data.compose.text = 'Should this charter count page load?'; data.compose.section = 'measures';
  // Another writer appends after this one reads and before it writes.
  store.race = JSON.stringify({ id: 'nrace', at: '2026-11-08T10:00:00Z', author: 'claude:other', about: hub + ':docs/APP.md', text: 'Elsewhere' });
  await data.post(p); await frame();
  const lines = store.text.trim().split('\n').map(l => JSON.parse(l));
  assert.ok(lines.some(n => n.id === 'nrace'), 'the racing note survives');
  const mine = lines.find(n => n.text === 'Should this charter count page load?');
  assert.ok(mine, 'and the post lands after a retry');
  assert.deepEqual([mine.author, mine.about], ['mehrlander', charterAbout + '#measures'], 'signed by the login, about the section');
  assert.equal(data.compose.open, '', 'the composer closes');
  assert.equal(data.talkSub, 'all', 'and the new topic is in view, though Runs was picked');
  assert.equal(page.querySelector('[data-talk-thread]').dataset.id, mine.id, 'the new topic leads');

  page.querySelector('[data-talk-thread] [data-talk-reply-open]').click(); await frame();
  data.compose.text = 'A first answer.';
  const sending = data.post(p);
  data.openCompose('new'); data.compose.text = 'Next thought';
  await sending; await frame();
  assert.equal(data.compose.text, 'Next thought', 'a draft begun while a post is on its way stays');
  data.openCompose('new');
  const reply = store.text.trim().split('\n').map(l => JSON.parse(l)).find(n => n.text === 'A first answer.');
  assert.equal(reply.about, 'note:' + mine.id);

  const prompt = data.invitePrompt(p);
  assert.match(prompt, /Surfacing program/);
  assert.match(prompt, new RegExp(charterAbout.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')));
  assert.match(prompt, /- n2 \(§ Measures\)/, 'names the unanswered threads');
  assert.doesNotMatch(prompt, /- n1 /, 'not an answered one');
  assert.match(prompt, /--author invited:claude:<short>/);
  window.__app.programTab = '';
  await frame();
});

test('a panel repo reads from the named repository', async () => {
  const cross = {
    key: hub + ':cross', repo: hub, ref: 'codex/program-preview', name: 'surfacing', label: 'Cross',
    root: { kind: 'repo', repo: hub, ref: 'codex/program-preview', tracker: 'example/private-repo:tracker/board.md' },
    areas: [{ name: 'Trackers', icon: 'ph-kanban', panels: [{ kind: 'breakdown', repo: 'example/private-repo',
      registry: 'tracker/board.csv', by: 'status', only: ['in-progress', 'backlog'], labels: {}, icons: {}, where: {},
      sig: '{"kind":"breakdown","repo":"example/private-repo","registry":"tracker/board.csv","by":"status"}' }] }],
  };
  const origGet = window.GH.prototype.get;
  window.GH.prototype.get = async function (file, opts) {
    if (this.opts.repo === 'example/private-repo' && file === 'tracker/board.csv') {
      return { text: 'id,title,status,project,href\nx,Cross task,in-progress,surfacing,tasks/x.md\n' };
    }
    return origGet.call(this, file, opts);
  };
  try {
    data.loadPanels(cross);
    await tick(3);
    assert.equal(data.breakdownOf(cross, cross.areas[0].panels[0]).state, 'ok');
    assert.equal(data.breakdownOf(cross, cross.areas[0].panels[0]).total, 1);
  } finally {
    window.GH.prototype.get = origGet;
  }
});

test('a measure with per-day figures and a latest run draws a bar a day and the run beside it', async () => {
  const m = 'owner/private@background:data/tests/daily.json';
  data.measureData[m] = { state: 'ok', authed: true, data: {
    generated: '2026-11-26T10:00:00Z', outcomes: { passed: 'Passed', failed: 'Failed' },
    values: { wall_s: 'Median suite wall time (s)', files: 'Median test files' },
    days: [{ day: '2026-11-23', runs: { passed: 2, failed: 1 }, values: { wall_s: 400, files: 470 } },
      { day: '2026-11-25', runs: { passed: 1 }, values: { wall_s: 200, files: 480 } }],
    latest: { title: 'Latest full run', at: '2026-11-25T10:00:00Z', path: 'data/tests/runs/2026-11/9-1.json',
      rows: [['Suite wall time', '200.00 s'], ['Accumulated process time', '600.00 s']] },
    summary: { columns: ['Day', 'Median test files', 'Full runs', 'Passed', 'Failed'] } } };
  const v = data.measureView(m), plain = x => JSON.parse(JSON.stringify(x));
  assert.equal(v.kind, 'categorical');
  assert.deepEqual(plain(v.cats.map(c => c.key)), ['passed', 'failed']);
  assert.equal(v.unit, 'full runs');
  assert.equal(data.measureTitle(data.page, m), "Do main's full test runs pass, and how fast are they?");
  assert.equal(data.measureSeriesLabel(m), 'Weekly pass share of full test runs on main');
  assert.equal(data.measureDailyLabel(m), 'Daily suite medians');
  assert.equal(data.measureMarkOf(m), 'passed');
  assert.deepEqual(plain(data.measureWeeks(m).map(w => w.n)), [4], 'runs count by week, both days in one');
  assert.deepEqual(plain(data.measureDays(m).map(d => [d.day, d.n, d.pct])),
    [['2026-11-23', 400, 100], ['2026-11-24', null, 0], ['2026-11-25', 200, 50]], 'every day, a missing one empty');
  assert.deepEqual(plain(data.measureDays(m).map(d => [d.mon, d.date])), [['Nov', '23'], ['', ''], ['', '']], 'only a Monday is dated');
  const held = data.measureData[m];
  data.measureData[m] = { ...held, data: { ...plain(held.data), days: [{ day: '2026-11-28', runs: { passed: 1 }, values: { wall_s: 1, files: 1 } }] } };
  assert.deepEqual(plain(data.measureDays(m).map(d => [d.mon, d.date])), [['Nov', '28']], 'a span with no Monday dates its first day');
  data.measureData[m] = held;
  data.measureValue[m] = 'files';
  assert.equal(data.measureDays(m)[2].label, '480');
  assert.equal(data.measureDayLast(m, 'wall_s'), '200');
  assert.deepEqual(plain(v.latest.rows), [['Suite wall time', '200.00 s'], ['Accumulated process time', '600.00 s']]);
  delete data.measureData[m]; delete data.measureValue[m];
});

test('a daily series holding an incomplete run draws it, with no figure for what is unknown', async () => {
  const { dailyFromRecords } = await import('../testing/daily.mjs');
  const m = 'owner/private@background:data/tests/daily.json', plain = x => JSON.parse(JSON.stringify(x));
  const row = (n, complete = true) => ({ path: `node/test/${n}.test.mjs`, complete, exit_code: complete ? 0 : null, elapsed_ms: complete ? 100 : null });
  const run = (id, day, more) => ({ schema: 'web-tools-test-run/1', mode: 'full', complete: true, exit_code: 0, run: { id, attempt: '1' },
    finished_at: `2026-11-${day}T10:00:00.000Z`, wall_ms: 200000, sum_process_wall_ms: 400000, tests: [row('a'), row('b')], ...more });
  const short = { complete: false, sum_process_wall_ms: 100, tests: [row('a'), row('b', false)] };
  data.measureData[m] = { state: 'ok', authed: true, data: plain(dailyFromRecords([run('1', 23), run('2', 24, short), run('3', 25, { ...short, exit_code: 1 })])) };
  try {
    assert.deepEqual(plain(data.measureWeeks(m)[0].counts), { passed: 2, failed: 1 });
    data.measureValue[m] = 'process_s';
    assert.deepEqual(plain(data.measureDays(m).map(d => [d.day, d.n, d.pct])), [['2026-11-23', 400, 100], ['2026-11-24', null, 0], ['2026-11-25', null, 0]]);
    data.measureValue[m] = 'wall_s';
    assert.deepEqual(plain(data.measureDays(m).map(d => d.n)), [200, 200, null]);
    const latest = Object.fromEntries(plain(data.measureView(m).latest.rows));
    assert.deepEqual([latest['Accumulated process time'], latest['Failing files'], latest['Worker observations']], ['unknown', 'unknown', 'incomplete']);
  } finally { delete data.measureData[m]; delete data.measureValue[m]; }
});

test('a measure with only per-day figures draws a bar a day, in the tab and on a tile', () => {
  const m = 'owner/private@background:state/held-wording.json', plain = x => JSON.parse(JSON.stringify(x));
  data.measureData[m] = { state: 'ok', authed: true, data: {
    generated: '2026-12-08T09:00:00Z', question: 'How much wording waits?', daily_label: 'At the end of each day',
    values: { held: 'Held changes', median_age: 'Median age in days' },
    days: [{ day: '2026-12-06', values: { held: 0, median_age: null } }, { day: '2026-12-08', values: { held: 4, median_age: 1.5 } }] } };
  const v = data.measureView(m);
  assert.equal(v.kind, 'daily');
  assert.equal(data.measureTitle(data.page, m), 'How much wording waits?');
  assert.equal(data.measureDailyLabel(m), 'At the end of each day');
  assert.deepEqual(plain(data.measureWeeks(m)), [], 'no weekly chart');
  assert.deepEqual(plain(data.measureDays(m).map(d => [d.day, d.n, d.pct])),
    [['2026-12-06', 0, 0], ['2026-12-07', null, 0], ['2026-12-08', 4, 100]]);
  data.measureValue[m] = 'median_age';
  assert.equal(data.measureDays(m)[2].label, '1.5');
  assert.equal(data.tileDays(m)[2].label, '4', 'a tile keeps the first figure');
  assert.equal(data.measureDayLast(m, 'held'), '4');
  data.measureData[m] = { state: 'ok', authed: true, data: { days: [{ day: '2026-12-08' }] } };
  assert.equal(data.measureView(m), null, 'days that name no figures are not a shape');
  delete data.measureData[m]; delete data.measureValue[m];
});

test('a weekly rate measure and a file snapshot measure draw their shapes with filters, tooltips and metadata', async () => {
  const rateM = 'owner/private@background:state/landings.json';
  const snapM = 'owner/private@background:state/vendored.json';
  const prevPeek = window.SourcePeek;
  window.SourcePeek = { addr: (repo, ref, p) => `${repo}@${ref}:${p}` };
  try {
  data.measureData[rateM] = { state: 'ok', authed: true, data: {
    generated: '2026-12-08T00:00:00Z',
    weeks: [
      { week: '2026-11-23', sessions: 20, opens: 5, asks: 10, messages: 30 },
      { week: '2026-12-07', sessions: 4, opens: 0, asks: 1, messages: 4 },
    ],
    summary: { columns: ['Week of', 'Sessions', 'Open on landing', 'Open, share', 'Ask at any point', 'Ask, share'] },
    caveats: ['The current week is partial.'],
  } };
  data.measureData[snapM] = { state: 'ok', authed: true, data: {
    checked_at: '2026-12-08T12:00:00Z',
    question: 'Do copied skills still match home?',
    working_means: 'Every copy stays in sync with its upstream source',
    summary: { files: 3, copies_edited: 1, copies_missing: 0, sources_ahead: 1, sources_missing: 0, unreadable: 0, lists_stale: 0 },
    files: [
      { copy: 'owner/wt:a.py', source: 'owner/home:a.py', copy_state: 'ok', source_state: 'ok' },
      { copy: 'owner/wt:b.md', source: 'owner/home:b.md', copy_state: 'edited', source_state: 'ahead' },
      { copy: 'owner/wt:c.md', source: 'owner/home:c.md', copy_state: 'ok', source_state: 'ok' },
    ],
  } };

  const rv = data.measureView(rateM), plain = x => JSON.parse(JSON.stringify(x));
  assert.equal(rv.kind, 'rate');
  assert.deepEqual(plain(rv.cats.map(c => [c.key, c.label])), [['opens', 'Open on landing'], ['asks', 'Ask at any point']]);
  const rWeeks = data.measureWeeks(rateM);
  assert.equal(rWeeks.length, 3, 'missing intermediate week kept as a gap');
  assert.deepEqual([rWeeks[0].share, rWeeks[1].share, rWeeks[2].share], ['25%', '', '0%']);
  assert.equal(rWeeks[0].segs.length, 1, 'rate bars draw only the marked rate segment rather than stacking overlapping rates');
  assert.equal(rWeeks[2].partial, true, 'last week marked partial from caveat');
  assert.deepEqual(plain(data.tileWeeks(rateM).map(w => w.week)), ['2026-11-23', '2026-11-30', '2026-12-07']);
  assert.equal(data.markedPct(rateM, rWeeks[0]), 25);
  assert.equal(data.measureTip(rateM, rWeeks[2]).rows.length, 2, 'hovering a 0% week still lists both rate series');
  data.measureMark[rateM] = 'asks';
  assert.equal(data.measureWeeks(rateM)[0].share, '50%');

  const sv = data.measureView(snapM);
  assert.equal(sv.kind, 'snapshot');
  assert.equal(sv.generatedVerb, 'checked');
  assert.equal(data.measureTitle(data.page, snapM), 'Do copied skills still match home?');
  assert.equal(data.measureMeans(data.page, snapM), 'Every copy stays in sync with its upstream source');
  assert.equal(sv.snapshot.inSync, 2);
  assert.equal(sv.snapshot.drifted, 1);
  assert.equal(data.measureSnapshotFilterOf(snapM), 'drifted', 'defaults to out-of-sync files when any exist');
  assert.deepEqual(plain(data.measureSnapshotRows(snapM).map(r => r.copyLabel)), ['wt:b.md']);
  assert.equal(data.measureSnapshotRows(snapM)[0].copyPeek, 'owner/wt@main:b.md');
  data.measureFilter[snapM] = 'all';
  assert.deepEqual(plain(data.measureSnapshotRows(snapM).map(r => r.copyLabel)), ['wt:b.md', 'wt:a.py', 'wt:c.md'], 'drifted rows stay first');
  assert.deepEqual(plain(data.measureSnapshotFilters(snapM).map(f => [f.key, f.n])), [['drifted', 1], ['in_sync', 2], ['all', 3]]);
  } finally {
    if (prevPeek === undefined) delete window.SourcePeek;
    else window.SourcePeek = prevPeek;
    delete data.measureData[rateM]; delete data.measureMark[rateM];
    delete data.measureData[snapM]; delete data.measureFilter[snapM];
  }
});

test('a program declared outside web-tools-private is ignored with one console warning per repository', () => {
  const names = from => problems.slice(from).filter(strayWarning).map(([, msg]) => msg.split(' ')[1]);
  const at = problems.length, stray = repo => ({ repo, config: { programs: [{ name: 'x' }] } });
  const read = () => [...window.Programs.rows([stray('acme/one'), stray('acme/two'), stray(hub)]).map(p => p.key)];
  assert.deepEqual(read(), [hub + ':x']);
  assert.deepEqual([...new Set(names(at))], ['acme/one', 'acme/two']);
  assert.ok(!names(0).includes(hub), 'web-tools-private, the one place they are read from, is never warned about');
  const said = problems.length;
  read();
  assert.equal(problems.length, said, 'nor again for either');
});

// Programs.detailOf: a jobs diagram's row as the card the Map's Lenovo tab shows.
test('a job\'s card carries its agent, model, clickable prompt, told and resources', () => {
  const bands = { by: 'level', rows: [{ key: 'turn', label: 'One turn' }] };
  const rows = [
    { id: 'plumb', label: 'Poller', level: 'none', engine: 'none', agent: 'ignored', model: 'ignored' },
    {
      id: 'step1', label: 'Step 1', level: 'turn', script: 'mehrlander/web-tools-private:sessions/tools/gemini_followup.py',
      trigger: 'poller pass', reads: 'exchanges', writes: 'turns', engine: 'gemini', owner: 'sessions', confirmed: 'yes',
      agent: 'text-only worker (synthesize_text, no tools)', model: 'gemini-4-hydrogen-low',
      prompt: 'mehrlander/web-tools-private:sessions/tools/turn_prompt.md',
      told: 'Summarize each exchange into JSON.',
      resources: 'mehrlander/web-tools-private:sessions/topics/README.md; inline note',
    },
    {
      id: 'flags', label: 'Flags', level: 'turn', within: 'step1', engine: 'gemini',
      agent: 'same call as Step 1', model: 'gemini-4-hydrogen-low',
    },
  ];
  const plain = x => JSON.parse(JSON.stringify(x));
  const d = window.Programs.detailOf(rows[1], rows, [{ from: 'plumb', to: 'step1', via: 'tick', confirmed: 'yes' }], { sessions: 'Sessions' }, bands);
  assert.equal(d.title, 'Step 1');
  assert.deepEqual(plain(d.rows.find(r => r.k === 'Prompt')), {
    k: 'Prompt', v: 'mehrlander/web-tools-private:sessions/tools/turn_prompt.md',
    repo: 'mehrlander/web-tools-private', path: 'sessions/tools/turn_prompt.md',
  });
  assert.deepEqual(plain(d.rows.find(r => r.k === 'Agent')), { k: 'Agent', v: 'text-only worker (synthesize_text, no tools)' });
  assert.deepEqual(plain(d.rows.find(r => r.k === 'Model')), { k: 'Model', v: 'gemini-4-hydrogen-low' });
  assert.deepEqual(plain(d.rows.find(r => r.k === 'Told')), { k: 'Told', v: 'Summarize each exchange into JSON.' });
  assert.deepEqual(plain(d.rows.find(r => r.k === 'Resources')?.links), [
    { v: 'mehrlander/web-tools-private:sessions/topics/README.md', repo: 'mehrlander/web-tools-private', path: 'sessions/topics/README.md' },
    { v: 'inline note', repo: '', path: '' },
  ]);
});

test('a job\'s card names its schedule and the condition it runs on', () => {
  const plain = x => JSON.parse(JSON.stringify(x));
  const r = { id: 'q', label: 'Owner questions', trigger: 'daemon row', cron: 'hourly at :50', gate: 'prompts changed', starts: 'schedule' };
  const d = window.Programs.detailOf(r, [r], []);
  assert.deepEqual(plain(d.rows.filter(x => ['Runs', 'Schedule', 'Only if'].includes(x.k))),
    [{ k: 'Runs', v: 'daemon row' }, { k: 'Schedule', v: 'hourly at :50' }, { k: 'Only if', v: 'prompts changed' }]);
});

test('a declaration\'s own diagrams add no tab: the Map draws them', () => {
  const own = { name: 'x', path: 'programs/x' }, diagrams = [{ key: 'gemini', nodes: 'a.csv', edges: 'b.csv' }];
  const [some, none] = [{ ...own, diagrams }, own].map(d => data.tabs(window.Programs.rows([{ repo: hub, config: { programs: [d] } }])[0]).map(t => t.k));
  assert.deepEqual(some, none);
});

// ── Per-path reads kept between opens ───────────────────────────────────────
// The Sessions program read 77 paths' commits on every open. pathReads keeps
// them by head sha: at the kept head no path is read, past it only the paths
// a compare names, and where no compare answers, every path, as before.
test('Programs.pathReads reads a path again only when the files between two heads touch it', async () => {
  const kept = new Map();
  const store = {
    async getMany(keys) { return new Map(keys.filter(k => kept.has(k)).map(k => [k, kept.get(k)])); },
    async putMany(entries) { for (const [k, v] of entries) kept.set(k, v); },
  };
  let head = 'h1', files = [];
  const read = [];
  const run = () => window.Programs.pathReads({
    key: 'heat:o/r@main', paths: ['docs/a.md', 'lib/', 'pages/x.html'], store,
    head: async () => head, changed: async () => files,
    read: async p => { read.push(p); return [{ sha: p + '@' + head }]; },
  });
  let got = await run();
  assert.equal(got.reads, 3, 'a first open reads every path');
  read.length = 0;
  got = await run();
  assert.equal(got.reads, 0, 'at the kept head no path is read');
  assert.equal(JSON.stringify(got.rows.get('lib/')), JSON.stringify([{ sha: 'lib/@h1' }]));
  head = 'h2'; files = ['lib/kits/x.js'];
  got = await run();
  assert.deepEqual(read, ['lib/'], 'a file under a folder path stales the folder, and nothing else');
  assert.equal(JSON.stringify(got.rows.get('docs/a.md')), JSON.stringify([{ sha: 'docs/a.md@h1' }]));
  read.length = 0; head = 'h3'; files = null;
  got = await run();
  assert.equal(got.reads, 3, 'a compare that cannot list the files reads every path');
  read.length = 0;
  got = await window.Programs.pathReads({ key: 'x', paths: ['a'], store, head: async () => '', changed: async () => [], read: async () => [] });
  assert.equal(got.reads, 1, 'no head: read, and nothing kept');
  assert.equal(kept.has('x'), false);
});

test('Programs.readInquiries prefers InquiryRecords.readAll when GH supports tree and blob reads', async () => {
  const savedGH = window.GH;
  const savedInq = window.InquiryRecords;
  const seenFresh = [];
  let blobReads = 0;
  let lsCalls = 0;
  try {
    window.GH = class {
      constructor(opts) { this.opts = opts; }
      async req(u) { return u; }
      async _blobBytes() { blobReads++; return new Uint8Array(); }
      async ls() { lsCalls++; return []; }
    };
    window.InquiryRecords = {
      async readAll(gh, opts) {
        seenFresh.push(opts?.fresh);
        return {
          dir: 'inquiries',
          records: [
            { name: 'open-123abc.md', text: '---\nid: open-123abc\ntitle: Open Item\nstatus: open\nprogram: surfacing\n---\n' },
            { name: 'closed-456def.md', text: '---\nid: closed-456def\ntitle: Closed Item\nstatus: closed\nprogram: surfacing\n---\n' },
          ],
        };
      },
      parse(name, text, dir) {
        const id = name.replace(/\.md$/, '');
        const title = /title: (.+)/.exec(text)?.[1] || '';
        const status = /status: (.+)/.exec(text)?.[1] || '';
        const program = /program: (.+)/.exec(text)?.[1] || '';
        return { id, title, status, program, file: dir + '/' + name };
      },
    };
    const res = await window.Programs.readInquiries('o/private', 'tok', true);
    assert.deepEqual(seenFresh, [true]);
    assert.equal(lsCalls, 0);
    assert.equal(res.byProgram.surfacing.length, 1);
    assert.equal(res.byProgram.surfacing[0].id, 'open-123abc');
    assert.equal(blobReads, 0, 'InquiryRecords.readAll owns tree and blob batching');
  } finally {
    window.GH = savedGH;
    window.InquiryRecords = savedInq;
  }
});

test('a hidden tab reads nothing for the page until it is shown, and then reads it', async () => {
  const p = data.page;
  assert.ok(p, 'a program is open');
  let hid = true;
  Object.defineProperty(window.document, 'hidden', { configurable: true, get: () => hid });
  try {
    window.document.dispatchEvent(new window.Event('visibilitychange'));
    const before = asked.length;
    data.clear();
    await tick(3);
    assert.equal(asked.length, before, 'no read while hidden');
    hid = false;
    window.document.dispatchEvent(new window.Event('visibilitychange'));
    await settled();
    assert.ok(asked.slice(before).some(a => String(a.file).startsWith('commits?')), 'the watched paths are read once shown');
  } finally { delete window.document.hidden; }
});

// Each read the page starts runs as a job (gh-boot.js, the job ledger). A
// loader checks its guards before it opens one, since the page's effect
// re-runs on every write. The ledger's credit by stack is not checked here:
// jsdom runs the component in a realm of its own, and V8's async frames do
// not cross into it, so view-jobs.test.mjs checks that half in Node's realm.
test('the page\'s reads run as named jobs, a guarded loader opens none, and no read runs outside a job', async () => {
  const p = data.page;
  assert.ok(p, 'a program is open');
  await settled();
  const jobs = [], outside = [];
  let running = 0;
  window.__job = (name, opts, fn) => {
    jobs.push({ name, cause: opts.cause });
    running++;
    return (async () => { try { return await fn(); } finally { running--; } })();
  };
  const origGet = window.GH.prototype.get, origReq = window.GH.prototype.req;
  window.GH.prototype.get = function (file, opts) { if (!running) outside.push(file); return origGet.call(this, file, opts); };
  window.GH.prototype.req = function (url, init) { if (!running) outside.push(url); return origReq.call(this, url, init); };
  try {
    data.loadPage(p); data.loadInquiries();
    await tick(3);
    assert.deepEqual(jobs, [], 'every loader already holds its page: no job opens');
    await data.refresh();
    await settled();
    const names = jobs.map(j => j.name);
    for (const want of ['Program: charter', 'Program: brief', 'Program: path history', 'Program: notes', 'Program: measures', 'Program: inquiries', 'Program: declarations'])
      assert.ok(names.includes(want), want + ' runs as a job');
    assert.ok(!names.includes('Program: progress'), 'the digest waits for its tab');
    assert.ok(names.some(n => n.startsWith('Program: registry ')), 'a panel\'s registry runs as a job');
    assert.ok(jobs.every(j => j.cause === 'tap'), 'what Read again reads is a tap\'s');
    assert.deepEqual(outside, [], 'no read runs while no job does');
  } finally {
    delete window.__job;
    window.GH.prototype.get = origGet;
    window.GH.prototype.req = origReq;
  }
});
