// alpineComponents/powershell-outpost-view.js — the PowerShell outpost view under real
// Alpine in jsdom, against a stub repository. The derivation is held by
// powershell-outpost.test.mjs; what this holds is the surface's one rule and its
// wiring: the corpus renders grouped with the local areas beside it, a
// selected file becomes the shell's correspondence target, a supplied copy
// becomes a browser check, and NOTHING
// writes to the ledger until the confirm is tapped with the row on screen.
// A reload then reads the row back from the repository, not from memory.

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createHash, webcrypto } from 'node:crypto';
import { captureAlpineErrors, makeWindow, readerSees, repoRoot, runLib, tick, until, withBase64, withReads } from './bootstrap.mjs';

const P = 'projects/wps';
const { window, problems } = makeWindow({
  html: `<!doctype html><html><body><div id="v" x-data="powershellOutpostView({ path: '${P}', powershellOutpost: '${P}/data/outpost.json' })"></div></body></html>`,
});
const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
captureAlpineErrors(Alpine);
window.Alpine = Alpine;
Object.defineProperty(window, 'crypto', { value: webcrypto, configurable: true });

const REV = 'a'.repeat(40);
const sha = c => c.repeat(40);
const gitBlob = text => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0`).update(text).digest('hex');
const files = {
  [`${P}/data/outpost.json`]: JSON.stringify({
    root: 'Documents\\WindowsPowerShell', observations: `${P}/data/observations.csv`,
    correspondence: [
      { repo: 'app/Profile.ps1', area: 'Profile', installs: '' },
      { repo: 'app/Modules/', area: 'Modules', installs: 'Modules/' },
      { repo: 'app/Forms/', area: 'Forms', installs: 'Forms/' },
      { repo: 'app/Scripts/', area: 'Scripts', installs: null },
    ],
    doc: `${P}/docs/OUTPOST.md`,
    local_areas: [{ name: 'Leg', status: 'unresolved', shape: 'reportedly bill collections' },
                  { name: 'ISELog', status: 'local-only', shape: 'ZIP snapshots of editor text' }],
    pending_adoption: [
      { path: 'app/Modules/Forms/Forms.psm1', transfer: 'changed', since: '2026-09-14', limit: 'Module import has not run on the work computer' },
      { path: 'app/Forms/Bookmarks/Bookmarks.ps1', transfer: 'new', since: '2026-09-15', limit: 'Live form has not been exercised' },
    ],
  }),
  [`${P}/data/observations.csv`]: 'date,path,kind,revision,blob_sha,local_sha256,match,method,note\n',
  [`${P}/app/Profile.ps1`]: 'profile\n',
  [`${P}/app/Modules/Forms/Forms.psm1`]: 'function Import-Form {}\n',
  [`${P}/app/Forms/Bookmarks/Bookmarks.ps1`]: 'controller\n',
  [`${P}/app/Forms/Bookmarks/Bookmarks.xaml`]: '<Window/>\n',
  [`${P}/app/Scripts/Demo.ps1`]: 'demo\n',
  [`${P}/docs/OUTPOST.md`]: '# map\n',
};
const tree = snapshot => Object.entries(snapshot).map(([p, t]) => ({ type: 'blob', path: p, sha: gitBlob(t), size: t.length }));
const publications = [], reads = [], requests = [];
const snapshots = new Map([[REV, { ...files }]]), blobs = new Map(), trees = new Map(), commits = new Map(), changedTrees = new Map();
let currentRevision = REV, readGate = null, commitGate = null, history = null;
const snapshotAt = ref => snapshots.get(ref) || files;
const advanceHead = () => {
  currentRevision = gitBlob(JSON.stringify(files));
  snapshots.set(currentRevision, { ...files });
};
let treeReads = 0;
window.TOKEN = 't';
window.GH = class {
  constructor({ repo, ref } = {}) { this.repo = repo; this.ref = ref || ''; }
  async get(p, opts = {}) {
    const t = snapshotAt(this.ref)[p];
    reads.push({ path: p, ref: this.ref, cache: opts.cache });
    await readGate?.(p, this.ref);
    if (t === undefined) { const e = new Error('Not Found'); e.status = 404; throw e; }
    // Decoded as GH.get does: a byte order mark dropped, and what is not UTF-8 replaced.
    return { text: new TextDecoder().decode(Buffer.from(t)), sha: gitBlob(t) };
  }
  async bytes(p) {
    reads.push({ path: p, ref: this.ref });
    const t = snapshotAt(this.ref)[p];
    if (t === undefined) { const e = new Error('Not Found'); e.status = 404; throw e; }
    return { bytes: new Uint8Array(Buffer.from(t)), sha: gitBlob(t) };
  }
  async req(p, opts = {}) {
    const method = opts.method || 'GET', body = opts.body ? JSON.parse(opts.body) : null;
    requests.push({ path: p, method, body, cache: opts.cache });
    if (method === 'GET' && p === 'git/ref/heads/main') return { object: { sha: currentRevision } };
    if (method === 'GET' && p.startsWith('git/commits/')) {
      const revision = p.slice('git/commits/'.length);
      const treeSha = gitBlob('tree at ' + revision);
      trees.set(treeSha, { ...snapshotAt(revision) });
      return { tree: { sha: treeSha } };
    }
    if (method === 'POST' && p === 'git/blobs') {
      const text = Buffer.from(body.content, 'base64').toString('utf8'), sha = gitBlob(text);
      assert.equal(body.encoding, 'base64');
      blobs.set(sha, text);
      return { sha };
    }
    if (method === 'POST' && p === 'git/trees') {
      const snapshot = { ...trees.get(body.base_tree) };
      for (const file of body.tree) snapshot[file.path] = blobs.get(file.sha);
      const sha = gitBlob(JSON.stringify(snapshot));
      trees.set(sha, snapshot); changedTrees.set(sha, body.tree.map(f => f.path));
      return { sha };
    }
    if (method === 'POST' && p === 'git/commits') {
      const sha = gitBlob(JSON.stringify(body));
      commits.set(sha, body); snapshots.set(sha, { ...trees.get(body.tree) });
      return { sha };
    }
    if (method === 'PATCH' && p === 'git/refs/heads/main') {
      assert.equal(body.force, false);
      const commit = commits.get(body.sha);
      if (commit.parents[0] !== currentRevision) throw Object.assign(new Error('branch moved'), { status: 422 });
      currentRevision = body.sha;
      Object.assign(files, snapshotAt(currentRevision));
      publications.push({ body, paths: changedTrees.get(commit.tree), snapshot: { ...files }, confirming: !!(data.pending || data.unitConfirmation) });
      return { object: { sha: currentRevision } };
    }
    if (method === 'GET' && p.startsWith('git/blobs/')) {
      const sha = p.slice('git/blobs/'.length);
      const hit = [...snapshots.values(), files].flatMap(s => Object.entries(s)).find(([, t]) => gitBlob(t) === sha);
      if (!hit) throw Object.assign(new Error('Not Found'), { status: 404 });
      await readGate?.(hit[0], this.ref);
      return { sha, encoding: 'base64', content: Buffer.from(hit[1], 'utf8').toString('base64') };
    }
    if (method === 'GET' && p.startsWith('git/trees/')) {
      treeReads++;
      const revision = p.slice('git/trees/'.length).split('?')[0];
      return { tree: tree(snapshotAt(revision)) };
    }
    // A file's history before a date: answered only for the one file a test
    // declares in `history`, so every other file reads as having none.
    if (method === 'GET' && p.startsWith('commits?') && p.includes('&path=')) {
      const q = new URLSearchParams(p.slice('commits?'.length));
      return history && q.get('path') === history.path && q.get('until') === history.until ? [{ sha: history.revision }] : [];
    }
    if (method === 'GET' && p.startsWith('commits?')) {
      const revision = currentRevision;
      await commitGate?.();
      return [{ sha: revision }];
    }
    throw new Error('unexpected ' + p);
  }
};
window.GH.FRESH = { cache: 'no-store' };
withBase64(window.GH);
withReads(window);
const shellCalls = [];
window.__app = {
  powershellOutpostItem: '', powershellOutpostTab: '',
  syncUrl() { shellCalls.push(['syncUrl']); },
  goStage() { shellCalls.push(['goStage']); },
  pasteAnywhere() { shellCalls.push(['pasteAnywhere', this.powershellOutpostItem]); },
  goProject(...args) { shellCalls.push(['goProject', ...args]); },
  openFile(p) { shellCalls.push(['openFile', p]); },
  // As the app does for the PowerShell outpost view (app/index.html openCorrespondence): the
  // copy goes to the view, which compares it in memory and stores nothing.
  async openCorrespondence(target, text, name, source) {
    shellCalls.push(['compare', target.path, source]);
    await window.Alpine.$data(window.document.getElementById('v')).takeCopy(target, text, name, source);
  },
};
const saves = [], clip = [];
let copies = true;
window.io = { save: (data, name) => saves.push({ data, name }) };
window.copy = { text: async t => { if (copies) clip.push(t); return copies; } };

// Browser drafts live in the app's persistence kit; an in-memory collection
// stands in, observable as `draftStore`.
const draftStore = new Map();
window.persistence = { collection: () => ({
  async find(match) { return [...draftStore.values()].filter(match).map(r => ({ ...r })); },
  async put(record) { draftStore.set(record.id, { ...record }); return { ...record }; },
  async delete(id) { draftStore.delete(id); },
}) };
window.Element.prototype.scrollTo ??= function () {};
window.Element.prototype.scrollIntoView ??= function () {};
runLib(window, 'lib/kits/repo-address.js', 'lib/kits/github-links.js', 'lib/kits/file-correspondence.js', 'lib/kits/csv.js', 'lib/kits/powershell-outpost.js', 'lib/kits/sync-status.js', 'lib/kits/text-diff.js', 'lib/kits/powershell-workspace.js', 'lib/kits/powershell-language.js',
  'lib/kits/swipe-deck.js', 'lib/alpineComponents/powershell-file.js', 'lib/alpineComponents/powershell-outpost-view.js');
const toasts = [];
Alpine.store('browser', { repo: 'mehrlander/home', ref: 'main', defaultRef: 'main', gh: new window.GH({ repo: 'mehrlander/home', ref: 'main' }) });
Alpine.store('toast', (...a) => toasts.push(a));
Alpine.start();
await tick(3);
const el = window.document.getElementById('v');
const data = Alpine.$data(el);
await until(() => !data.loading, 'the outpost to load');
const q = sel => [...el.querySelectorAll(sel)];
// x-show hides on the next animation frame (Alpine's hide cascade), which
// jsdom's pretendToBeVisual clock ticks at 60 Hz, so a visibility assertion
// waits a frame rather than a microtask.
const settle = async () => { await tick(2); await new Promise(r => window.requestAnimationFrame(r)); await tick(2); };
// jsdom has no CodeMirror: an editor kit that records what the pane asks of it.
const fakeEditor = () => {
  const editors = [];
  window.PowerShellEditor = { create: async (host, cfg) => {
    const e = { host, cfg, readOnlyOn: cfg.readOnly, text: cfg.value, commands: [],
      open(key, text) { this.text = text; }, readOnly(v) { this.readOnlyOn = v; }, go() {},
      command(name) { this.commands.push(name); }, focus() {}, refresh() {}, destroy() { this.destroyed = true; } };
    editors.push(e); return e;
  } };
  return editors;
};
// One tree-sitter parser, loaded by the first case that needs it, and the kits
// that take one with it filled in.
let parser;
const useUnits = async (...kits) => {
  if (!parser) {
    const { Parser, Language } = await import('web-tree-sitter');
    await Parser.init(); parser = new Parser();
    parser.setLanguage(await Language.load(path.join(repoRoot, 'node_modules/tree-sitter-powershell/tree-sitter-powershell.wasm')));
  }
  runLib(window, 'lib/kits/powershell-units.js', ...kits);
  const units = window.PowerShellUnits, withParser = o => ({ ...o, parser });
  window.PowerShellUnits = { ...units, inventory: (t, o) => units.inventory(t, withParser(o)), compare: (a, b, o) => units.compare(a, b, withParser(o)),
    prepare: (r, ids, o) => units.prepare(r, ids, withParser(o)), versions: (x, o) => units.versions(x, withParser(o)) };
};
const FORMS = `${P}/app/Modules/Forms/Forms.psm1`;

test('mounts with the corpus grouped by area and the local areas beside it', () => {
  assert.deepEqual(problems, []);
  assert.equal(data.err, '');
  assert.equal(data.items.length, 5, 'docs/ is not outpost material');
  assert.deepEqual([...data.groups.map(g => g.area)], ['Profile', 'Modules', 'Forms', 'Scripts']);
  assert.equal(q('[data-powershell-outpost] section a.text-left').length, 5, 'one row per file');
  const text = el.textContent;
  assert.match(text, /Only on the work computer/); assert.match(text, /Leg/); assert.match(text, /unresolved/);
  assert.equal(q('[data-waiting] a').length, data.waiting.length, 'the pane lists the files waiting on the work computer');
  assert.match(el.querySelector('[data-waiting]').textContent, /Modules \/ Forms/, 'each under its module, since names repeat');
  assert.match(text, /reportedly bill collections/, 'the shape reads on the row');
  // The explanation is linked, not copied onto the pane, and nothing on it
  // parks a fact in a title where a phone and a screenshot cannot reach it.
  // Since 2026-10-16 there is no title at all: a control's label is a title-tip.
  assert.equal(el.querySelectorAll('[title]').length, 0, 'no title anywhere on the pane');
  assert.doesNotMatch(el.textContent, /the outpost map|5 files/, 'no map link and no counts line in the header');
  assert.equal(publications.length, 0);
  assert.ok(reads.every(r => r.ref === REV), 'manifest and ledger are read at the captured revision');
});

test('selecting a file shows its destination and makes it the shell\'s correspondence target', async () => {
  data.select(FORMS);
  await settle();
  assert.equal(window.__app.powershellOutpostItem, FORMS);
  assert.ok(shellCalls.some(c => c[0] === 'syncUrl'));
  assert.match(el.textContent, /Documents\\WindowsPowerShell\\Modules\\Forms\\Forms\.psm1/);
  assert.equal(data.statusOf(FORMS).label, 'Shipped, waiting to be adopted');
  assert.doesNotMatch(el.textContent, /Nothing recorded for this file|local state unknown/, 'no "we do not know" notes on the pane');
  assert.equal(el.querySelector('[data-observations]').style.display, 'none', 'an empty ledger history is not shown');
  const line = () => el.querySelector('[data-status-line]').textContent;
  assert.equal(line(), 'Shipped, waiting to be adopted · since 2026-09-14', 'one status line carries the state and its date');
  assert.doesNotMatch(el.querySelector('[data-adoption]').textContent, /awaiting adoption|Pending since/, 'the pending note is only the entry\'s own words');
  assert.equal(el.querySelector('[data-powershell-outpost] dl'), null, 'no installs-to / GitHub-now field list');
  assert.match(el.querySelector('[data-adoption]').textContent, /Module import has not run on the work computer/);
  data.select(`${P}/app/Forms/Bookmarks/Bookmarks.xaml`);
  await settle();
  assert.match(el.textContent, /with\s+Bookmarks\.ps1/, 'the companion reads as "with <file>"');
  data.select(`${P}/app/Scripts/Demo.ps1`);
  await settle();
  assert.equal(el.querySelector('[data-destination]').textContent, `${P}/app/Scripts/Demo.ps1`, 'repository-only material shows its repository path');
  assert.deepEqual([...data.actionsFor(`${P}/app/Scripts/Demo.ps1`).map(a => a.key)], ['deck'], 'repository-only material offers no placement to confirm');
  data.select(FORMS);
  await settle();
});

const dropped = text => ({ dataTransfer: { files: [], getData: () => text } });

test('a dropped copy becomes a browser check held by the view, stored nowhere and written nowhere', async () => {
  await data.compareDrop(dropped('function Import-Form {}\r\n'));
  await settle();
  assert.deepEqual([...data.checks.map(c => c.path + ' ' + c.source)], [FORMS + ' drop'], 'the copy is held by the view');
  assert.equal(draftStore.size, 0, 'nothing is written to browser storage');
  assert.equal(data.checks.length, 1);
  assert.equal(data.checks[0].lineEndingsOnly, true);
  assert.equal(data.stateOf(FORMS).state, 'pending-changed', 'a check is browser-local; adoption stays pending');
  assert.equal(el.querySelector('[data-checks]'), null, 'no checks section; the menu carries what it offered');
  assert.ok(data.actionsFor(FORMS).some(a => a.key === 'record-check' && a.label === 'Record the match…'));
  assert.equal(publications.length, 0, 'comparing writes nothing');
});

test('copy fetches the GitHub text and writes nothing', async () => {
  await data.copyText();
  assert.match(toasts.at(-1)[1], /then Mark adopted\.$/, 'the toast names the action the file offers');
  assert.equal(clip[0], files[FORMS]);
  assert.equal(data.lastTransfer[FORMS], 'copy');
  assert.equal(publications.length, 0, 'a transfer is not a placement');
});

test('recording shows the exact row and adoption closure before publishing both files together', async () => {
  await data.askInstalled();
  await settle();
  assert.ok(data.pending, 'the confirm is open');
  assert.equal(data.pending.row.kind, 'installed');
  assert.equal(data.pending.row.method, 'copy', 'the method names the transfer that preceded it');
  assert.equal(data.pending.row.blob_sha, gitBlob(files[FORMS]));
  assert.equal(data.pending.row.local_sha256, createHash('sha256').update(files[FORMS], 'utf8').digest('hex'));
  assert.match(el.textContent, /I placed this on the work computer/);
  assert.ok(el.querySelector('pre').textContent.includes(',installed,' + REV + ','), 'the exact line is on screen');
  assert.match(el.textContent, /also removes this file from the pending adoption list/);
  assert.equal(publications.length, 0, 'asking is not writing');
  data.recordNote = 'copied over at lunch'; data.renderPending();
  await data.confirmRecord();
  await settle();
  assert.equal(publications.length, 1);
  assert.deepEqual(publications[0].paths, [`${P}/data/observations.csv`, `${P}/data/outpost.json`]);
  const written = publications[0].snapshot[`${P}/data/observations.csv`];
  assert.match(written, /,installed,a{40},[0-9a-f]{40},[0-9a-f]{64},,copy,copied over at lunch\n$/);
  assert.equal(data.pending, null);
  assert.equal(data.stateOf(FORMS).state, 'reported');
  assert.equal(data.item.pendingAdoption, null, 'the view reloads the manifest as well as its ledger');
  assert.equal(JSON.parse(files[`${P}/data/outpost.json`]).pending_adoption.length, 1);
  assert.equal(data.revision, publications[0].body.sha);
  assert.match(el.textContent, /reported installed/);
  assert.match(el.querySelector('[data-status-line]').textContent, /^Adopted, reported placed · \d{4}-\d{2}-\d{2}$/);
});

test('a browser check can be promoted to a verified row, and then reads as recorded', async () => {
  const check = data.checks[0];
  assert.equal(data.isRecorded(check), false);
  data.askCheck(check);
  await settle();
  assert.equal(data.pending.row.kind, 'verified');
  assert.equal(data.pending.row.match, 'line-endings');
  assert.equal(data.pending.row.method, 'drop');
  await data.confirmRecord();
  await settle();
  assert.equal(publications.length, 2);
  assert.equal(data.isRecorded(check), true);
  assert.equal(data.stateOf(FORMS).state, 'verified');
  assert.equal(data.stateOf(FORMS).history.length, 2, 'the installed row is kept beneath the verification');
  assert.ok(!data.actionsFor(FORMS).some(a => a.key === 'record-check'), 'a recorded check is no longer offered');
});

test('the record survives a reload, and GitHub moving turns it into "changed since"', async () => {
  await data.reload();
  await settle();
  assert.equal(data.stateOf(FORMS).state, 'verified', 'read back from the repository, not remembered');
  files[FORMS] = 'function Import-Form { param($Name) }\n';
  advanceHead();
  await data.reload();
  await settle();
  assert.equal(data.stateOf(FORMS).state, 'changed');
  assert.equal(data.lastTransfer[FORMS], undefined, 'a copy of older bytes is not evidence of transferring the new file');
  assert.equal(data.stateOf(FORMS).label, 'GitHub changed since verification');
  data.select(FORMS); await settle();
  assert.match(el.querySelector('[data-status-line]').textContent, /^Shipped, newer than the adopted copy · last adopted \d{4}-\d{2}-\d{2}$/);
  // A later copy that differs from the new revision contradicts the record.
  await window.__app.openCorrespondence({ repo: 'mehrlander/home', ref: 'main', path: FORMS }, 'something else\n', 'Forms.psm1', 'drop');
  await settle();
  data.askCheck(data.checks.find(c => !c.exact && !c.lineEndingsOnly));
  await data.confirmRecord();
  await settle();
  assert.equal(data.stateOf(FORMS).state, 'differs');
  // The state pill narrows the corpus to that state.
  const pill = [...el.querySelectorAll('[data-state-filter] button')].find(b => b.textContent.includes('Differs'));
  assert.ok(pill, 'a pill for the state the file is in');
  pill.click(); await settle();
  assert.equal(data.filter, 'Differs');
  assert.equal(pill.getAttribute('aria-pressed'), 'true');
  assert.equal(q('[data-powershell-outpost] section a.text-left').length, 1);
  el.querySelector('[data-state-filter] button').click(); await settle();
  assert.equal(data.filter, '', 'All clears it');
});

// The area pills: one per area in the manifest's order, on a labelled row,
// each row counting what the other rows let through.
test('area pills narrow the list to one area, and each row is labelled', async () => {
  const pills = () => [...el.querySelectorAll('[data-area-filter] button')];
  const pill = name => pills().find(b => b.textContent.includes(name));
  const rows = () => q('[data-powershell-outpost] section a.text-left').map(b => b.textContent.trim());
  const localAreas = () => [...el.querySelectorAll('[data-powershell-outpost] section')].find(s => s.textContent.includes('Only on the work computer'));
  assert.deepEqual([...el.querySelectorAll('[data-filter-label]')].map(s => s.textContent), ['Area', 'State'], 'no table, no App row');
  assert.deepEqual(pills().map(b => [...b.querySelectorAll('span')].map(x => x.textContent).join(' ')),
    ['Profile 1', 'Modules 1', 'Forms 2', 'Scripts 1'], 'one pill per area, in the manifest\'s order, with its count');
  const all = rows().length;
  pill('Forms').click(); await settle();
  assert.equal(data.area, 'Forms');
  assert.equal(pill('Forms').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(rows().sort(), ['Bookmarks.ps1', 'Bookmarks.xaml'], 'only that area\'s files');
  assert.equal(localAreas().style.display, 'none', 'the local areas are not an area pill\'s files');
  assert.equal(data.stateTotal, 2, 'the state pills count what the area pill lets through');
  pill('Forms').click(); await settle();
  assert.equal(data.area, '', 'a second tap clears it');
  assert.equal(rows().length, all);
  const short = data.statusOf(FORMS).short;
  [...el.querySelectorAll('[data-state-filter] button')].find(b => b.textContent.includes(short)).click(); await settle();
  const count = name => Number(pill(name).querySelectorAll('span')[1].textContent);
  for (const g of data.groups)
    assert.equal(count(g.area), g.units.flatMap(u => u.files).filter(it => data.statusOf(it.path).short === short).length,
      `the ${g.area} pill counts what the state pill lets through`);
  el.querySelector('[data-state-filter] button').click(); await settle();
  assert.equal(data.filter, '');
});

test('a form\'s controller and XAML are recorded apart', async () => {
  const xaml = `${P}/app/Forms/Bookmarks/Bookmarks.xaml`, ctl = `${P}/app/Forms/Bookmarks/Bookmarks.ps1`;
  data.select(xaml); await settle();
  await data.askInstalled(); await settle();
  assert.equal(data.pending.row.method, 'reported', 'no transfer preceded it, so the row says so');
  await data.confirmRecord(); await settle();
  assert.equal(data.stateOf(xaml).state, 'reported');
  assert.equal(data.stateOf(ctl).state, 'pending-new');
});

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

test('an older file read cannot replace the new selection\'s text or its loading state', async () => {
  const profile = `${P}/app/Profile.ps1`, gate = deferred();
  files[FORMS] += '# later\n'; advanceHead(); await data.reload();
  readGate = p => p === FORMS ? gate.promise : undefined;
  data.select(FORMS);
  await tick(1);
  assert.equal(data.sourceState, 'loading');
  data.select(profile);
  await until(() => data.source === files[profile], 'the new selection to load');
  gate.resolve();
  readGate = null;
  await settle();
  assert.equal(data.selected, profile);
  assert.equal(data.source, files[profile]);
  assert.equal(data.sourceState, 'plain');
  data.select(FORMS);
  await until(() => data.source === files[FORMS], 'the first file to load when it is opened again');
  files[FORMS] = files[FORMS].replace('# later\n', ''); advanceHead(); await data.reload();
});

test('no action places a file on the work computer: the transfer is a paste into the ISE', async () => {
  data.select(FORMS); await settle();
  assert.deepEqual([FORMS, `${P}/app/Scripts/Demo.ps1`].map(p => data.actionsFor(p).map(a => a.key).join()),
    ['install,changes,deck', 'deck']);
});

test('selection changes cancel a pending copy and installed-row preparation', async () => {
  const profile = `${P}/app/Profile.ps1`;
  for (const method of ['copyText', 'askInstalled']) {
    const gate = deferred(), copies = clip.length;
    readGate = p => p === FORMS ? gate.promise : undefined;
    files[FORMS] += '# ' + method + '\n'; advanceHead(); await data.reload();
    data.select(FORMS);
    const pending = data[method]();
    await tick(1);
    data.select(profile);
    gate.resolve();
    await pending;
    readGate = null;
    assert.equal(clip.length, copies, method + ' does not copy stale text');
    assert.equal(data.pending, null, method + ' does not associate old text hashes with the new file');
    assert.equal(data.lastTransfer[profile], undefined);
    files[FORMS] = files[FORMS].replace('# ' + method + '\n', ''); advanceHead(); await data.reload();
  }
});

test('a selected file cannot change while a supplied copy is being read', async () => {
  data.select(FORMS);
  const gate = deferred(), comparisons = data.checks.length, copy = () => data.checks.find(c => c.path === FORMS)?.id, before = copy();
  const pending = data.compareFile({ name: 'Forms.psm1', arrayBuffer: () => gate.promise }, 'file picker');
  data.select(`${P}/app/Profile.ps1`);
  gate.resolve(new TextEncoder().encode(files[FORMS]).buffer);
  await pending;
  assert.equal(data.selected, `${P}/app/Profile.ps1`);
  assert.equal(copy(), before);
  assert.equal(data.checks.length, comparisons);
});

test('a reload reads manifest, inventory, and ledger from the same revision even when the branch moves', async () => {
  const beforeRevision = currentRevision, before = { ...files }, beforeCount = data.rows.length;
  const gate = deferred(), startRead = reads.length;
  readGate = p => p === `${P}/data/outpost.json` ? gate.promise : undefined;
  const pending = data.reload();
  await tick(2);
  const changedManifest = JSON.parse(files[`${P}/data/outpost.json`]);
  changedManifest.root = 'Changed outpost root';
  files[`${P}/data/outpost.json`] = JSON.stringify(changedManifest);
  files[FORMS] = 'function Import-Form { param($DifferentRevision) }\n';
  const row = window.PowerShellOutpost.row({ kind: 'verified', path: FORMS, revision: beforeRevision,
    blobSha: gitBlob(files[FORMS]), sha256: createHash('sha256').update(files[FORMS]).digest('hex'),
    match: 'exact', method: 'paste', date: '2030-01-01T00:00:00Z' });
  files[`${P}/data/observations.csv`] += window.PowerShellOutpost.line(row) + '\n';
  advanceHead();
  readGate = null; gate.resolve();
  await pending;
  assert.equal(data.revision, beforeRevision);
  assert.equal(data.root, JSON.parse(before[`${P}/data/outpost.json`]).root);
  assert.equal(data.items.find(it => it.path === FORMS).blobSha, gitBlob(before[FORMS]));
  assert.equal(data.rows.length, beforeCount);
  assert.ok(reads.slice(startRead).every(r => r.ref === beforeRevision));
  data.select(FORMS);
  assert.equal(data.target().ref, beforeRevision, 'comparison starts from the revision the view shows');
  await until(() => data.source === before[FORMS], 'the text at the revision the view shows');
  await data.reload();
  assert.equal(data.revision, currentRevision);
  assert.equal(data.root, 'Changed outpost root');
  assert.equal(data.rows.length, beforeCount + 1);
  Object.assign(files, before); advanceHead();
  await data.reload();
});

test('a slow older reload cannot replace a newer snapshot or report an obsolete error', async () => {
  for (const fail of [false, true]) {
    const manifestPath = `${P}/data/outpost.json`, before = files[manifestPath];
    const gate = deferred();
    commitGate = () => gate.promise;
    const old = data.reload();
    await tick(1);
    commitGate = null;
    files[manifestPath] = JSON.stringify({ ...JSON.parse(before), root: 'Newest snapshot root' });
    advanceHead();
    await data.reload();
    const revision = data.revision, itemHash = data.items.find(it => it.path === FORMS).blobSha;
    if (fail) gate.reject(new Error('Obsolete request failed')); else gate.resolve();
    await old;
    assert.equal(data.revision, revision);
    assert.equal(data.items.find(it => it.path === FORMS).blobSha, itemHash);
    assert.equal(data.root, 'Newest snapshot root');
    assert.equal(data.err, '');
    assert.equal(data.loading, false);
    files[manifestPath] = before; advanceHead();
    await data.reload();
  }
});

test('empty repository files are cached and can be transferred without inventing content', async () => {
  const profile = `${P}/app/Profile.ps1`, original = files[profile];
  files[profile] = ''; advanceHead();
  await data.reload(); data.select(profile);
  const asked = () => requests.filter(r => r.path === 'git/blobs/' + gitBlob('')).length;
  await data.copyText(); await data.copyText();
  assert.equal(asked(), 1);
  assert.equal(clip.at(-1), '');
  files[profile] = original; advanceHead();
  await data.reload();
});

// jsdom has no CodeMirror, so the pane takes the <pre> fallback; the editor
// path is held by powershell-outpost-source-browser.mjs.
test('the Code tab shows the selected file read-only, keeps one editor across tabs, and swaps on reselect', async () => {
  assert.equal(window.PowerShellEditor, undefined, 'this harness carries no editor kit');
  const profile = `${P}/app/Profile.ps1`, writes = requests.filter(r => r.method !== 'GET').length;
  data.select(FORMS);
  await settle();
  const pane = () => el.querySelector('[data-source]');
  const plain = () => el.querySelector('[data-source-plain]');
  const hidden = node => /(^|\s)hidden(\s|$)/.test(node.className);
  assert.equal(data.sourceState, 'plain');
  assert.equal(plain().textContent, files[FORMS]);
  assert.ok(!hidden(plain()));
  assert.ok(hidden(el.querySelector('[data-source-editor]')));
  assert.equal(data.shownTab, 'code', 'nothing to compare from, so the file opens on its code');
  assert.deepEqual([...el.querySelectorAll('[data-detail-tabs] [role=tab]')].map(b => b.dataset.tab), ['changes', 'code', 'problems', 'outline'],
    'the file component\'s panes are tabs of the one row');
  assert.equal(el.querySelector('[data-source-views]').parentElement.style.display, 'none', 'no second tab row inside the file');
  data.setDetailTab('outline'); await settle();
  assert.equal(data.shownTab, 'outline'); assert.ok(!hidden(pane()), 'Outline shows in the file pane');
  data.setDetailTab('code'); await settle();
  assert.equal(el.querySelector('[data-unit-none]').textContent, data.baselineNote || 'No update for this file.', 'with nothing to compare from, Changes says why');
  // Another tab hides the pane by class, so the one editor view survives.
  data.setDetailTab('changes'); await settle();
  assert.ok(hidden(pane())); assert.ok(!hidden(el.querySelector('[data-unit-review]')));
  assert.ok(el.querySelector('[data-unit-review] [data-copy-zone]'), 'the paste zone is in Changes');
  data.setDetailTab('code'); await settle();
  assert.ok(!hidden(pane())); assert.ok(hidden(el.querySelector('[data-unit-review]')));
  // Where the file goes heads the column, above every tab.
  assert.match(el.querySelector('[data-destination]').textContent, /^Documents\\WindowsPowerShell\\Modules\\Forms\\Forms\.psm1$/);
  const status = [...el.querySelectorAll('[data-status]')].find(b => !b.closest('[data-row]'));
  assert.ok(status.compareDocumentPosition(pane()) & window.Node.DOCUMENT_POSITION_FOLLOWING, 'the header\'s status menu precedes the pane');
  data.select(profile);
  await settle();
  assert.equal(data.tabPicked, false, 'a new selection starts with no tab chosen');
  assert.equal(plain().textContent, files[profile]);
  data.select('');
  await settle();
  assert.equal(data.sourceState, '');
  assert.equal(pane(), null, 'deselecting removes the pane');
  assert.equal(requests.filter(r => r.method !== 'GET').length, writes, 'the pane writes nothing');
  data.select(FORMS); await settle();
});

test('the file bar puts Copy beside Edit and its menu offers Open in the swipe deck; a copy arrives through the paste zone', async () => {
  fakeEditor();
  data.select(''); await settle(); data.select(FORMS); await settle();
  await until(() => el.querySelector('[data-source] [aria-label="Edit"]'), 'the Edit button');
  assert.equal(el.querySelector('[data-source-tools]'), null, 'no second toolbar above the file');
  const bar = el.querySelector('[data-source] [data-file-actions]');
  const labels = [...bar.querySelectorAll(':scope > button[aria-label]')].map(b => b.getAttribute('aria-label'));
  assert.deepEqual(labels, ['Copy GitHub text', 'Edit']);
  const pane = Alpine.$data(el.querySelector('[data-source] [data-ps-file]'));
  assert.ok(pane.menuRows().some(r => r.label === 'Open in the swipe deck'), 'Open in the swipe deck is in the file menu');
  assert.equal(el.querySelector('input[type=file]'), null, 'no file picker: a file is dropped on the zone or the column');
  const rowLabels = q('button.btn-sm').filter(b => !b.closest('[data-source]')).map(b => b.textContent.trim()).filter(Boolean);
  for (const gone of ['Compare copy', 'Copy GitHub text', 'Download']) assert.ok(!rowLabels.includes(gone), gone + ' left the action row');
  assert.equal(el.querySelector('textarea'), null, 'no paste field: the page-wide paste and the clipboard icon take a copy');
  assert.equal(q('select').length, 0, 'filters are pills; encoding is asked for when decoding fails');
  el.querySelector('[data-copy-zone]').click();
  assert.deepEqual(shellCalls.at(-1), ['pasteAnywhere', FORMS], 'a tap on the zone reads the clipboard through the app\'s Paste, aimed at this file');
  delete window.PowerShellEditor;
  data.select(''); await settle(); data.select(FORMS); await settle();
});

test('a file that fails to decode is offered its encoding, and the retry compares it', async () => {
  data.select(FORMS); await settle();
  const before = data.checks.find(c => c.path === FORMS)?.id;
  // “Import” in Windows-1252 quotes: 0x93 and 0x94 are not UTF-8.
  const bytes = Uint8Array.from([0x93, ...Buffer.from('Import'), 0x94, 0x0a]);
  const file = { name: 'Forms.psm1', arrayBuffer: async () => bytes.buffer };
  await data.compareDrop({ dataTransfer: { files: [file], getData: () => '' } });
  await settle();
  assert.equal(data.checks.find(c => c.path === FORMS)?.id, before, 'nothing compared on a failed decode');
  assert.ok(data.compareRetry);
  const box = el.querySelector('[data-compare-error]');
  assert.notEqual(box.style.display, 'none');
  const choices = [...box.querySelectorAll('button')].map(b => b.textContent);
  assert.deepEqual(choices, ['UTF-16 LE', 'UTF-16 BE', 'Windows-1252']);
  [...box.querySelectorAll('button')].find(b => b.textContent === 'Windows-1252').click();
  await until(() => data.checks.find(c => c.path === FORMS)?.id !== before, 'the retried comparison');
  assert.equal(data.checks[0].path, FORMS); assert.equal(data.checks[0].source, 'drop');
  assert.equal(data.checks[0].content, '\u201cImport\u201d\n');
  assert.equal(data.compareRetry, null); assert.equal(data.compareError, '');
  // A retry never lands on a different selection.
  await data.compareDrop({ dataTransfer: { files: [file], getData: () => '' } });
  data.select(`${P}/app/Profile.ps1`); await settle();
  assert.equal(data.compareRetry, null, 'reselecting clears the offer');
  data.select(FORMS); await settle();
});

test('Changes shows what the work computer is known to hold against GitHub now, and opens by default when they differ', async () => {
  const xaml = `${P}/app/Forms/Bookmarks/Bookmarks.xaml`, ctl = `${P}/app/Forms/Bookmarks/Bookmarks.ps1`, original = files[xaml];
  const writes = requests.filter(r => r.method !== 'GET').length;
  const diff = () => el.querySelector('[data-source-diff]');
  // Hidden by its own class or by a pane around it; the view flips these by class, not x-show.
  const shown = node => { for (let n = node; n && n !== el; n = n.parentElement) if (/(^|\s)hidden(\s|$)/.test(n.className)) return false; return true; };
  const tabs = () => data.detailTabs.map(t => t.label);
  // No action row: no Files, no Stage, no Open code workspace, no Mark as installed.
  data.select(xaml); await settle();
  const labels = q('button').map(b => b.textContent.trim());
  for (const gone of ['Files', 'Stage', 'Open code workspace', 'Mark as installed']) assert.ok(!labels.includes(gone), gone + ' is gone');
  // Recorded and unchanged since: nothing to compare, so Code only.
  assert.equal(data.stateOf(xaml).state, 'reported');
  assert.equal(data.shownTab, 'code', 'nothing differs, so the file opens on File');
  // GitHub moves past the recorded version: Changes opens on the update.
  files[xaml] = '<Window>\n  <Grid/>\n</Window>\n'; advanceHead();
  await data.reload(); data.select(xaml); await settle(); await settle();
  assert.equal(data.stateOf(xaml).state, 'changed');
  assert.equal(data.shownTab, 'changes', 'the update is the default view');
  assert.equal(data.changesMode, 'file', 'XAML has no blocks, so Changes is the whole file');
  assert.equal(el.querySelector('[data-changes-mode]'), null, 'no switch: a file the parser cannot split shows its whole-file diff');
  assert.ok(shown(diff()));
  assert.ok(!shown(el.querySelector('[data-source-plain]')));
  assert.match(data.baseline.label, /^reported installed at [0-9a-f]{7}$/);
  assert.deepEqual([...data.diffRows.filter(r => r.type !== 'eq').map(r => r.type + ' ' + r.text)],
    ['del <Window/>', 'add <Window>', 'add   <Grid/>', 'add </Window>']);
  assert.match(diff().textContent, /shipped \(/, 'a known adopted version makes GitHub\'s the shipped one');
  assert.deepEqual([...data.detailTabs.map(t => t.label)], ['Changes', 'Adopted', 'Shipped', 'Problems', 'Outline'],
    'Adopted and Shipped while they differ; no Diff tab, since Changes is the whole-file diff for XAML');
  // File is one tap away and Changes comes back.
  el.querySelector('[data-detail-tabs] [data-tab=code]').click(); await settle();
  assert.equal(data.shownTab, 'code'); assert.ok(shown(el.querySelector('[data-source-plain]'))); assert.ok(!shown(diff()));
  // A copy supplied from the work computer is newer evidence and takes over.
  await data.compareDrop(dropped('<Window>\n</Window>\n')); await settle(); await settle();
  assert.equal(data.copyNote.title, 'This copy differs from GitHub.');
  assert.deepEqual(JSON.parse(JSON.stringify(data.copyNote.notes)), ['No named control or resource key changed; the difference is in layout or values.']);
  assert.equal(data.shownTab, 'changes', 'a copy opens on what it holds, in Changes');
  assert.equal(data.shownTab, 'changes'); assert.equal(data.changesMode, 'file'); assert.ok(shown(diff()));
  assert.equal(data.baseline.label, 'Pasted copy');
  assert.deepEqual([...data.diffRows.filter(r => r.type !== 'eq').map(r => r.type + ' ' + r.text)], ['add   <Grid/>']);
  // The menu's Show changes returns to it from File.
  data.setDetailTab('code'); await settle();
  await data.runAction(xaml, 'changes'); await settle();
  assert.equal(data.shownTab, 'changes'); assert.equal(data.changesMode, 'file');
  // No evidence and nothing to guess: Code. Changes says a new file has no
  // earlier version, and says nothing of an assumed-synced one.
  data.select(ctl); await settle(); await settle();
  assert.equal(data.baseline, null); assert.equal(data.shownTab, 'code'); assert.match(data.baselineNote, /^This file is new to the work computer/);
  data.select(`${P}/app/Profile.ps1`); await settle(); await settle();
  assert.equal(data.baselineNote, '');
  assert.equal(requests.filter(r => r.method !== 'GET').length, writes, 'Changes writes nothing');
  files[xaml] = original; advanceHead(); await data.reload();
  data.select(FORMS); await settle();
});

test('a pending update with no record compares from the version before its change', async () => {
  const profile = `${P}/app/Profile.ps1`, manifestPath = `${P}/data/outpost.json`, manifest = files[manifestPath];
  const older = 'profile v1\n', revision = 'b'.repeat(40);
  snapshots.set(revision, { ...files, [profile]: older });
  const m = JSON.parse(manifest);
  m.pending_adoption.push({ path: 'app/Profile.ps1', transfer: 'changed', since: '2026-09-20', limit: 'one line changed' });
  files[manifestPath] = JSON.stringify(m); advanceHead();
  history = { path: profile, until: '2026-09-20T00:00:00Z', revision };
  await data.reload(); data.select(profile); await settle(); await settle();
  assert.equal(data.stateOf(profile).state, 'pending-changed');
  assert.equal(data.shownTab, 'changes', 'the pending update is the default view');
  assert.equal(data.baseline.label, 'Work set (bbbbbbb)');
  assert.deepEqual([...data.diffRows.map(r => r.type + ' ' + r.text)], ['del profile v1', 'add profile']);
  // No earlier version: say so.
  history = null;
  await data.reload(); data.select(profile); await settle(); await settle();
  assert.equal(data.baseline, null);
  assert.match(data.baselineNote, /No earlier version of this file/);
  files[manifestPath] = manifest; advanceHead(); await data.reload();
  data.select(FORMS); await settle();
});

test('the status icon opens a menu of the actions the file\'s state allows; a differing paste does not recolour it', async () => {
  const profile = `${P}/app/Profile.ps1`, demo = `${P}/app/Scripts/Demo.ps1`;
  const rowOf = path => q('[data-row]').find(r => r.textContent.includes(path.split('/').pop()));
  const writes = publications.length;
  data.select(''); await settle();
  // Nothing observed is a dashed circle in no colour; a ledger confirmation is a filled check.
  assert.equal(data.statusOf(profile).cls, 'ph ph-circle-dashed text-base-content/50');
  assert.equal(data.statusOf(FORMS).cls.split(' ')[0], 'ph-fill');
  const icon = rowOf(profile).querySelector('[data-status]');
  assert.equal(icon.getAttribute('data-title-tip'), 'Work set');
  icon.click(); await settle();
  const menu = rowOf(profile).querySelector('[data-status-menu]');
  assert.notEqual(menu.style.display, 'none');
  assert.deepEqual([...menu.querySelectorAll('li button')].map(b => b.textContent.trim()), ['Mark adopted…', 'Open in the swipe deck']);
  // Right-click opens the same menu; Escape closes it.
  data.menuFor = ''; await settle();
  rowOf(profile).dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await settle();
  assert.equal(data.menuFor, profile);
  window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' })); await settle();
  assert.equal(data.menuFor, '');
  assert.deepEqual([...data.actionsFor(demo).map(a => a.key)], ['deck'], 'repository-only material offers no placement');
  // Mark adopted… selects the file and opens the confirm; nothing writes until it is tapped.
  icon.click(); await settle();
  [...rowOf(profile).querySelectorAll('[data-status-menu] li button')].find(b => /Mark adopted/.test(b.textContent)).click();
  await until(() => data.pending, 'the confirm');
  assert.equal(data.selected, profile); assert.equal(data.pending.kind, 'installed');
  assert.match(el.textContent, /I placed this on the work computer/);
  assert.equal(publications.length, writes, 'the menu opens the confirm; it does not write');
  data.pending = null;
  // A paste that differs, newer than any ledger row, shows as Differs with Record the difference….
  await data.compareDrop(dropped('something else\n')); await settle();
  assert.equal(data.statusOf(profile).short, 'Work set', 'only a recorded difference turns the icon red');
  assert.ok(data.actionsFor(profile).some(a => a.key === 'record-check' && a.label === 'Record the difference…'));
  assert.ok(data.actionsFor(profile).some(a => a.key === 'changes'));
  await data.runAction(profile, 'record-check'); await settle();
  assert.equal(data.pending.kind, 'check'); assert.equal(data.pending.row.kind, 'differs');
  data.pending = null; await settle();
  assert.equal(publications.length, writes);
  data.select(FORMS); await settle();
});

test('the file deck reads one file per slide, edits into a browser draft, and writes nothing to GitHub', async () => {
  const editors = fakeEditor();
  const original = files[FORMS], written = publications.length, writes = requests.filter(r => r.method !== 'GET').length;
  data.filter = ''; data.select(''); await settle();
  assert.ok(data.actionsFor(FORMS).some(a => a.key === 'deck' && a.label === 'Open in the swipe deck'));
  await data.runAction(FORMS, 'deck');
  const deck = window.swipeDeck.stack.at(-1);
  assert.ok(deck, 'the deck opened');
  // jsdom never scrolls, so land the track on the start slide the way the
  // browser's start jump does: a scroll event the deck reads back.
  const order = data.visibleGroups.flatMap(g => g.units.flatMap(u => u.files)).filter(it => it.comparable);
  const start = order.findIndex(it => it.path === FORMS);
  Object.defineProperty(deck.deck.track, 'scrollLeft', { configurable: true, get: () => start });
  deck.deck.track.dispatchEvent(new window.Event('scroll'));
  const card = () => [...deck.el.querySelectorAll('[data-ps-file]')].map(n => Alpine.$data(n)).find(c => c.item?.path === FORMS);
  await until(() => card() && !card().loading && editors.some(e => e.cfg.path === FORMS && deck.el.contains(e.host)), 'the slide to load its source');
  const editor = editors.find(e => e.cfg.path === FORMS && deck.el.contains(e.host));
  await until(() => deck.title === 'Forms.psm1', 'the header to name the chosen file');
  assert.equal(editor.readOnlyOn, true, 'a slide opens read-only');
  assert.equal(card().text, original);
  const button = title => deck.el.querySelector(`[data-title-tip="${title}"]`);
  await until(() => button('Edit'), 'Edit in the header');
  button('Edit').click(); await tick(2);
  assert.equal(editor.readOnlyOn, false, 'Edit unlocks the editor');
  assert.equal(deck.deck.track.style.overflowX, 'hidden', 'and pauses the swipe');
  assert.ok(button('Undo') && button('Redo') && button('Done editing'), 'the header carries the editing actions');
  const moves = [], step = deck.deck.step; deck.deck.step = d => { moves.push(d); return step(d); };
  editor.host.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  editor.host.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight' }));
  await tick(2);
  assert.deepEqual(moves, [1], 'arrow keys and Escape inside the editor stay with the editor; outside, the deck steps');
  assert.equal(window.swipeDeck.stack.at(-1), deck, 'Escape inside the editor does not dismiss the deck');
  deck.deck.step = step;
  button('Undo').click();
  assert.deepEqual(editor.commands, ['undo']);
  editor.cfg.onChange(original + '$x = $a ? 1 : 2\n');
  await until(() => [...draftStore.values()].some(d => d.path === FORMS), 'the browser draft');
  const stored = [...draftStore.values()].find(d => d.path === FORMS);
  assert.equal(stored.baseText, original);
  assert.equal(stored.baseBlob, gitBlob(original));
  assert.equal(card().analysis.diagnostics.map(d => d.rule).join(), 'ps51-ternary', 'Problems follow the draft');
  card().setPane('draft');
  assert.equal(card().diffRows.filter(r => r.type === 'add').length, 1);
  assert.equal(card().diffRows.filter(r => r.type === 'del').length, 0);
  const rows = card().menuRows().map(r => r.label);
  assert.ok(!rows.includes('Download'), 'no Download in the file menu');
  for (const label of ['Find', 'Copy GitHub text', 'Discard draft…', 'Publish drafts…'])
    assert.ok(rows.includes(label), label + ' is in the file menu');
  button('Done editing').click(); await tick(2);
  assert.equal(editor.readOnlyOn, true);
  assert.equal(deck.deck.track.style.overflowX, '', 'Done restores the swipe');
  deck.close(); await settle();
  await until(() => data.drafts[FORMS], 'the draft mark in the list');
  assert.ok(el.querySelector('[data-draft-mark]:not([style*="display: none"])'), 'the mark renders');
  assert.equal(data.draftList.length, 1, 'the PowerShell outpost view lists the draft for publication');
  const W = window.PowerShellWorkspace, realPublish = W.publish; let sent = null;
  W.publish = async args => { sent = args; return { branch: args.branch, url: 'https://example/tree', compareUrl: 'https://example/compare' }; };
  data.reviewPublish();
  assert.ok(data.publishOpen && data.publishBranch && data.publishMessage, 'the panel opens with a branch and message proposed');
  await data.publish();
  W.publish = realPublish;
  assert.equal(data.publishError, '');
  assert.equal(sent.baseRevision, data.revision);
  assert.equal(sent.drafts.length, 1);
  assert.equal(sent.drafts[0].path, FORMS);
  assert.equal(sent.drafts[0].baseRevision, data.revision, 'an unmoved draft is carried onto the current revision');
  assert.equal(data.published.branch, data.publishBranch);
  data.published = null;
  await data.openFileDeck(FORMS);
  const again = window.swipeDeck.stack.at(-1);
  const reopened = () => [...again.el.querySelectorAll('[data-ps-file]')].map(n => Alpine.$data(n)).find(c => c.item?.path === FORMS);
  await until(() => reopened() && !reopened().loading, 'the slide to reload');
  assert.equal(reopened().draft, true, 'a reopened deck restores the draft');
  await reopened().discard();
  assert.equal(draftStore.size, 0, 'Discard removes the browser draft');
  assert.equal(reopened().text, original);
  again.close(); await settle();
  assert.equal(data.drafts[FORMS], undefined);
  assert.equal(publications.length, written, 'the deck publishes nothing');
  assert.equal(requests.filter(r => r.method !== 'GET').length, writes, 'and writes nothing to GitHub');
  delete window.PowerShellEditor;
});

test('a Windows-1252 file opens decoded and read-only', async () => {
  const ANSI = `${P}/app/Modules/Ansi/Ansi.psm1`;
  // "Width)×$(" as Windows PowerShell 5.1 saves it with no BOM: 0xD7 is ×.
  const bytes = Buffer.from([0x57, 0x69, 0x64, 0x74, 0x68, 0x29, 0xd7, 0x24, 0x28, 0x0d, 0x0a]);
  files[ANSI] = bytes; advanceHead(); await data.reload(); await settle();
  fakeEditor();
  await data.openFileDeck(ANSI);
  const deck = window.swipeDeck.stack.at(-1);
  const order = data.visibleGroups.flatMap(g => g.units.flatMap(u => u.files)).filter(it => it.comparable);
  Object.defineProperty(deck.deck.track, 'scrollLeft', { configurable: true, get: () => order.findIndex(it => it.path === ANSI) });
  deck.deck.track.dispatchEvent(new window.Event('scroll'));
  const card = () => [...deck.el.querySelectorAll('[data-ps-file]')].map(n => Alpine.$data(n)).find(c => c.item?.path === ANSI);
  await until(() => card() && !card().loading, 'the Windows-1252 slide to load');
  assert.equal(card().error, '');
  assert.equal(card().text, 'Width)×$(\r\n', 'decoded as Windows-1252');
  assert.equal(card().ansi, true);
  assert.match(card().notice, /Windows-1252.*read-only/);
  await until(() => deck.title === 'Ansi.psm1', 'the header to name the file');
  assert.equal(deck.el.querySelector('[data-title-tip="Edit"]'), null, 'no Edit on a Windows-1252 file');
  card().setEditing(true);
  assert.equal(card().editing, false);
  deck.close(); await settle();
  delete files[ANSI]; advanceHead(); await data.reload(); await settle();
  delete window.PowerShellEditor;
});

test('a pasted copy is described by function before any diff, and can open as a draft in the file line endings', async () => {
  const CTL = `${P}/app/Forms/Bookmarks/Bookmarks.ps1`, original = files[CTL];
  files[CTL] = 'function Get-Mark {\r\n  param($Name)\r\n  $Name\r\n}\r\nfunction Old-One { }\r\n';
  advanceHead(); await data.reload(); await settle();
  data.select(CTL); await settle();
  await data.takeCopy(null, 'function Get-Mark {\n  param($Name, $Count)\n  $ok ? $Name : $Count\n}\nfunction New-One { }\n', 'clip', 'paste');
  await settle();
  const note = data.copyNote;
  assert.equal(note.title, 'This copy differs from GitHub.');
  // In the adopter's direction: what taking GitHub's version would do to this copy.
  assert.deepEqual([...note.rows.map(r => r.name + ': ' + r.label)], ['Get-Mark: Differs from GitHub', 'Old-One: Not in this copy', 'New-One: Only in this copy']);
  assert.deepEqual([...note.notes], ['New 5.1 problem at line 3: The ternary operator (? :) requires PowerShell 7 or later; Windows PowerShell 5.1 needs if and else.']);
  assert.equal(data.shownTab, 'changes', 'the copy reads in Changes');
  const summary = el.querySelector('[data-copy-summary]'), diff = el.querySelector('[data-source-diff]');
  assert.match(readerSees(summary), /New-One\s*Only in this copy/);
  assert.ok(summary.compareDocumentPosition(diff) & window.Node.DOCUMENT_POSITION_FOLLOWING, 'described above the comparison, before any diff is opened');
  fakeEditor();
  await data.copyAsDraft(); await settle();
  const draft = [...draftStore.values()].find(d => d.path === CTL);
  assert.ok(draft, 'the copy became the file\'s browser draft');
  assert.equal(draft.text, 'function Get-Mark {\r\n  param($Name, $Count)\r\n  $ok ? $Name : $Count\r\n}\r\nfunction New-One { }\r\n', 'with the GitHub file\'s CRLF');
  assert.equal(draft.baseText, files[CTL]);
  assert.ok(window.swipeDeck.stack.length, 'and it opened in the file deck');
  window.swipeDeck.stack.at(-1).close(); await settle();
  draftStore.clear(); await data.loadDrafts();
  const signed = '# @file ' + CTL + '\r\n' + files[CTL];
  await data.takeCopy(null, files[CTL], 'clip', 'paste');
  assert.equal(data.copyNote.title, 'This copy matches GitHub exactly.');
  assert.equal(data.copyNote.same, true);
  await data.takeCopy(null, signed, 'clip', 'paste');
  assert.match(data.copyNote.title, /^Signed copy of Bookmarks\.ps1: /);
  files[CTL] = original; advanceHead(); await data.reload(); await settle();
  delete window.PowerShellEditor;
});

test('whitespace a paste can change is a match, and a dropped UTF-8 copy with no BOM is flagged', async () => {
  const CTL = `${P}/app/Forms/Bookmarks/Bookmarks.ps1`, original = files[CTL];
  files[CTL] = '\ufeffWrite-Host "\u00d7"\r\n$a = 1\r\n';
  advanceHead(); await data.reload(); await settle();
  data.select(CTL); await settle();
  await data.takeCopy(null, 'Write-Host "\u00d7"   \n$a = 1\n\n', 'clip', 'paste'); await settle();
  assert.equal(data.copyNote.same, true);
  assert.match(data.copyNote.title, /except for spaces at line ends/);
  const check = data.latestCheck(CTL);
  assert.equal(check.whitespaceOnly, true);
  assert.ok(data.actionsFor(CTL).some(a => a.label === 'Record the match…'));
  assert.equal(window.PowerShellOutpost.fromCheck(check).kind, 'verified');
  assert.equal(window.PowerShellOutpost.fromCheck(check).match, 'whitespace');
  const drop = bytes => ({ name: 'Bookmarks.ps1', arrayBuffer: async () => bytes.buffer });
  const bomless = new Uint8Array(new TextEncoder().encode('Write-Host "\u00d7"\r\n$a = 1\r\n'));
  await data.compareFile(drop(bomless), 'drop'); await settle();
  assert.equal(data.copyNote.same, true, 'a missing BOM is not a difference');
  assert.ok(data.copyNote.notes.some(l => /without a byte order mark.* 1 non-ASCII character /.test(l)), 'but it is flagged');
  await data.compareFile(drop(new Uint8Array([0xef, 0xbb, 0xbf, ...bomless])), 'drop'); await settle();
  assert.ok(!data.copyNote.notes.some(l => /byte order mark/.test(l)), 'a copy saved with its BOM is not flagged');
  await data.compareFile(drop(new Uint8Array(new TextEncoder().encode('$a = 1\r\n'))), 'drop'); await settle();
  assert.ok(!data.copyNote.notes.some(l => /byte order mark/.test(l)), 'an ASCII file needs no BOM');
  files[CTL] = original; advanceHead(); await data.reload(); await settle();
});

test('the PowerShell outpost view reads a Windows-1252 file as Windows-1252 and says so', async () => {
  const ANSI = `${P}/app/Modules/Ansi/Ansi.psm1`;
  files[ANSI] = Buffer.from([0x57, 0x69, 0x64, 0x74, 0x68, 0x29, 0xd7, 0x24, 0x28, 0x0d, 0x0a]);
  advanceHead(); await data.reload(); await settle();
  data.select(ANSI); await settle();
  await until(() => data.source === 'Width)×$(\r\n', 'the decoded text');
  assert.equal(data.textEncoding, 'windows-1252');
  assert.match(el.querySelector('[data-source]').textContent, /Windows-1252/);
  data.select(FORMS); await settle();
  await until(() => data.source === files[FORMS], 'the UTF-8 file');
  assert.equal(data.textEncoding, '');
  delete files[ANSI]; advanceHead(); await data.reload(); await settle();
});

test('the PowerShell outpost view\'s source pane is the file component: Edit, a draft, and the same view across selections', async () => {
  const editors = fakeEditor();
  const writes = requests.filter(r => r.method !== 'GET').length, original = files[FORMS], profile = `${P}/app/Profile.ps1`;
  data.select(''); await settle();
  data.select(FORMS); await settle();
  const card = () => Alpine.$data(el.querySelector('[data-source] [data-ps-file]'));
  await until(() => card()?.ready && !card().loading, 'the inline pane to load');
  assert.equal(data.sourceState, 'editor');
  assert.equal(editors.length, 1); assert.equal(editors[0].readOnlyOn, true, 'read-only until Edit');
  const bar = () => el.querySelector('[data-file-actions]');
  const labels = [...card().menuRows().map(r => r.label)];
  assert.ok(!labels.includes('Copy GitHub text'), 'Copy GitHub text stays on the PowerShell outpost view, not in the pane menu');
  bar().querySelector('[data-title-tip="Edit"]').click(); await tick(2);
  assert.equal(editors[0].readOnlyOn, false);
  assert.ok(bar().querySelector('[data-title-tip="Undo"]') && bar().querySelector('[data-title-tip="Done editing"]'));
  editors[0].cfg.onChange(original + '# edited\n');
  await until(() => data.drafts[FORMS], 'the inline edit in the draft list');
  assert.equal(data.draftList.length, 1);
  assert.ok(card().panes.some(p => p.key === 'draft'), 'a Draft tab appears');
  bar().querySelector('[data-title-tip="Done editing"]').click(); await tick(2);
  data.select(profile); await settle();
  await until(() => card().item?.path === profile && !card().loading, 'the pane to follow the selection');
  assert.equal(editors.length, 1, 'one editor view across selections');
  assert.equal(editors[0].text, files[profile]);
  data.select(FORMS); await settle();
  await until(() => card().item?.path === FORMS && !card().loading, 'the pane to come back');
  assert.equal(card().text, original + '# edited\n', 'the draft is restored on reselect');
  await card().discard();
  await until(() => !data.drafts[FORMS], 'discard to clear the list mark');
  assert.equal(requests.filter(r => r.method !== 'GET').length, writes, 'the pane writes nothing to GitHub');
  data.select(''); await settle();
  assert.equal(editors[0].destroyed, true, 'deselecting tears the editor down');
  delete window.PowerShellEditor;
});

// The workspace's two derived tables, declared in its manifest: the
// PowerShell outpost view gains application pills and a dependency block, and a file whose
// strict dependency is still pending is placed and recorded with it.
const PROFILE = `${P}/app/Profile.ps1`, CTL = `${P}/app/Forms/Bookmarks/Bookmarks.ps1`;
test('with the derived tables, application pills narrow the files and each lists what it loads and what loads it', async () => {
  assert.equal(el.querySelector('[data-app-filter]'), null, 'no table, no application pills');
  const manifest = JSON.parse(files[`${P}/data/outpost.json`]);
  Object.assign(manifest, { loads: `${P}/data/loads.csv`, applications: `${P}/data/office-uses.csv` });
  files[`${P}/data/outpost.json`] = JSON.stringify(manifest);
  files[`${P}/data/loads.csv`] = 'path,loads,how,evidence\n'
    + 'app/Profile.ps1,app/Forms/Bookmarks/Bookmarks.ps1,form,line 1\n'
    + 'app/Profile.ps1,app/Modules/Forms/Forms.psm1,import,line 2\n'
    + 'app/Profile.ps1,app/Modules/Paths/Paths.psm1,import,line 3\n';
  files[`${P}/data/office-uses.csv`] = 'path,app,how,evidence\n'
    + 'app/Forms/Bookmarks/Bookmarks.ps1,Chrome,name,Bookmarks\n'
    + 'app/Forms/Bookmarks/Bookmarks.xaml,Chrome,name,Bookmarks\n'
    + 'app/Profile.ps1,Chrome,loads,app/Forms/Bookmarks/Bookmarks.ps1\n'
    + 'app/Profile.ps1,Excel,loads,app/Modules/ExcelService/ExcelService.psm1\n';
  advanceHead(); await data.reload(); await settle();
  const pills = () => [...el.querySelectorAll('[data-app-filter] button')];
  const pill = name => pills().find(b => b.textContent.includes(name));
  const rows = () => q('[data-powershell-outpost] section a.text-left').map(b => b.textContent.trim());
  assert.deepEqual(pills().map(b => [...b.querySelectorAll('span')].map(x => x.textContent).join(' ')), ['Chrome 3', 'Excel 1'], 'one pill per application, with its count');
  const all = rows().length;
  pill('Chrome').click(); await settle();
  assert.equal(data.app, 'Chrome');
  assert.equal(pill('Chrome').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(rows().sort(), ['Bookmarks.ps1', 'Bookmarks.xaml', 'Profile.ps1'], 'the list keeps its areas and shows only that application');
  assert.equal(data.stateTotal, 3, 'the state pills count what the application pill lets through');
  pill('Excel').click(); await settle();
  assert.deepEqual(rows(), ['Profile.ps1'], 'a file reaching two applications passes either pill');
  pill('Excel').click(); await settle();
  assert.equal(data.app, '', 'a second tap clears it');
  assert.equal(rows().length, all);
  const short = data.statusOf(PROFILE).short;
  [...el.querySelectorAll('[data-state-filter] button')].find(b => b.textContent.includes(short)).click(); await settle();
  const count = name => Number(pill(name).querySelectorAll('span')[1].textContent);
  assert.equal(count('Excel'), 1, 'Profile.ps1 passes the state pill for its own state');
  assert.equal(count('Chrome'), ['Bookmarks.ps1', 'Bookmarks.xaml', 'Profile.ps1']
    .filter(n => data.statusOf(`${P}/app/${n === 'Profile.ps1' ? n : 'Forms/Bookmarks/' + n}`).short === short).length,
    'the application pills count what the state pill lets through');
  el.querySelector('[data-state-filter] button').click(); await settle();
  assert.equal(data.filter, '');
  data.select(PROFILE); await settle();
  const deps = () => el.querySelector('[data-dependencies]');
  assert.notEqual(deps().style.display, 'none');
  assert.match(deps().textContent, /Loads\s+Bookmarks\.ps1\s*form\s+Forms\.psm1\s*import\s+Paths\.psm1\s*not in repository\s*import/);
  data.select(FORMS); await settle();
  assert.match(deps().textContent, /Loaded by\s+Profile\.ps1\s*import/);
  assert.equal(deps().querySelectorAll('a').length, 1, 'a file in the tree is a link to it');
  data.select(`${P}/app/Scripts/Demo.ps1`); await settle();
  assert.equal(deps().style.display, 'none', 'nothing loads it and it loads nothing');
  data.groupBy = 'area';
});

test('a file whose strict dependency is still pending is confirmed with it, in one commit', async () => {
  const written = publications.length;
  data.select(PROFILE); await settle();
  assert.deepEqual([...data.placeable(data.item).map(i => i.path)], [CTL, PROFILE], 'the new form first, then the profile that loads it');
  assert.match(el.querySelector('[data-install-with]').textContent, /Install with\s+Bookmarks\.ps1/);
  assert.ok(data.actionsFor(PROFILE).some(a => a.key === 'install' && a.label === 'Mark all 2 adopted…'));
  data.select(CTL); await settle();
  assert.equal(el.querySelector('[data-install-with]').style.display, 'none', 'what loads a file does not ride with it');
  assert.ok(data.actionsFor(CTL).some(a => a.label === 'Mark adopted…'), 'alone, it is confirmed alone');
  data.select(PROFILE); await settle();
  await data.askInstalled(); await settle();
  assert.deepEqual([...data.pending.rows.map(r => r.path)], [CTL, PROFILE]);
  assert.equal(data.pending.row.path, PROFILE, 'the selected file\'s row heads the confirm');
  assert.ok(data.pending.rows.every(r => r.method === 'reported'), 'a placement by hand is reported');
  assert.equal(data.pending.rows[0].local_sha256, createHash('sha256').update(files[CTL], 'utf8').digest('hex'));
  assert.match(el.textContent, /I placed these on the work computer/);
  assert.match(el.textContent, /also removes these files from the pending adoption list/);
  assert.equal(el.querySelector('pre').textContent.split('\n').length, 2, 'both lines are on screen');
  await data.confirmRecord(); await settle();
  assert.equal(publications.length, written + 1, 'one commit');
  assert.deepEqual(publications.at(-1).paths, [`${P}/data/observations.csv`, `${P}/data/outpost.json`]);
  assert.equal(data.stateOf(CTL).state, 'reported'); assert.equal(data.stateOf(PROFILE).state, 'reported');
  assert.equal(JSON.parse(files[`${P}/data/outpost.json`]).pending_adoption.some(e => e.path === 'app/Forms/Bookmarks/Bookmarks.ps1'), false);
  assert.match(data.recorded, /for 2 files/);
  assert.deepEqual([...data.placeable(data.item).map(i => i.path)], [PROFILE], 'nothing left pending to carry');
});

test('selective review keeps unchecked local code and records only the explicitly confirmed units', async () => {
  await useUnits();
  try {
    const ledger = `${P}/data/unit-observations.json`, mp = `${P}/data/outpost.json`;
    const manifest = JSON.parse(files[mp]); manifest.unit_observations = ledger;
    manifest.pending_adoption = [{ path: 'app/Modules/Forms/Forms.psm1', since: '2026-10-01', transfer: 'changed', limit: 'Not run' }];
    files[mp] = JSON.stringify(manifest); files[ledger] = '{"schema":1,"observations":[]}';
    files[`${P}/data/observations.csv`] = 'date,path,kind,revision,blob_sha,local_sha256,match,method,note\n';
    files[FORMS] = 'function A { "repo" }\r\nfunction B { 2 }\r\n';
    data.checks = []; advanceHead(); await data.reload(); data.select(FORMS); await settle();
    const local = 'function A { "local" }\r\nfunction B { 1 }\r\n';
    await data.takeCopy(data.target(), local, 'Forms.psm1', 'paste'); await settle();
    assert.equal(data.unitReview.units.length, 2);
    const written = publications.length;
    data.goChange(1); await settle();
    const checkbox = el.querySelector('[data-change-head] input');
    assert.equal(checkbox.getAttribute('aria-label'), 'Select B', 'the header row carries the change in view');
    checkbox.click(); await settle();
    await data.prepareUnits(); await settle();
    assert.equal(data.unitPrepared.text, local.replace('B { 1 }', 'B { 2 }'));
    await data.copyPreparedUnits(); data.downloadPreparedUnits();
    assert.equal(clip.at(-1), data.unitPrepared.text); assert.equal(saves.at(-1).data, '\uFEFF' + data.unitPrepared.text);
    await data.askUnitsInstalled(); await settle();
    assert.deepEqual([...data.unitConfirmation.units.map(u => u.name)], ['B']);
    assert.equal(publications.length, written);
    assert.match(el.querySelector('[data-unit-confirm]').textContent, /I placed these selected changes/);
    await data.confirmUnitsInstalled(); await settle();
    assert.equal(publications.length, written + 1);
    assert.deepEqual(publications.at(-1).paths, [ledger]);
    assert.equal(JSON.parse(files[mp]).pending_adoption.length, 1);
    assert.equal(data.stateOf(FORMS).state, 'partial');
    assert.equal(data.hasSuppliedBaseline, false, 'the earlier copy cannot prepare another update after placement');
    assert.deepEqual(problems, []);
    const originalCompare = window.PowerShellUnits.compare;
    let release;
    window.PowerShellUnits.compare = () => new Promise(resolve => { release = resolve; });
    const slow = data.loadUnits(); data.select(PROFILE); release({ units: [], warnings: [] }); await slow;
    assert.equal(data.unitReview, null, 'an older parse cannot follow navigation');
    window.PowerShellUnits.compare = originalCompare;
  } finally { window.PowerShellUnits = null; }
});

test('a pending update opens on Changes, a card per block; a pasted copy reads against the earlier version and GitHub; paste-and-match finds the file', async () => {
  await useUnits('lib/kits/powershell-match.js');
  const mp = `${P}/data/outpost.json`, ledger = `${P}/data/unit-observations.json`, saved = { manifest: files[mp], forms: files[FORMS], ledger: files[ledger] };
  try {
    const earlier = 'function A { 1 }\nfunction B { 1 }\nfunction C { 1 }\n', revision = 'c'.repeat(40);
    snapshots.set(revision, { ...files, [FORMS]: earlier });
    const manifest = JSON.parse(files[mp]);
    manifest.pending_adoption = [{ path: 'app/Modules/Forms/Forms.psm1', since: '2026-10-05', transfer: 'changed', limit: 'Not run' }];
    files[mp] = JSON.stringify(manifest); files[ledger] = '{"schema":1,"observations":[]}';
    const D = 'function D { param($Name); Write-Output ("D for " + $Name) }';
    files[FORMS] = 'function A { 2 }\nfunction B { 1 }\nfunction C { 1 }\n' + D + '\n';
    history = { path: FORMS, until: '2026-10-05T00:00:00Z', revision };
    data.checks = []; advanceHead(); await data.reload(); data.select(FORMS); await settle(); await settle();
    await until(() => data.unitReview, 'the unit review');
    const writes = requests.filter(r => r.method !== 'GET').length;
    // No copy yet: the file opens on its changes, read-only, one card each, diffs open.
    assert.equal(data.shownTab, 'changes');
    assert.deepEqual([...data.visibleUnits.map(u => u.action + ' ' + u.name)], ['Replace A', 'Add D']);
    assert.equal(q('[data-change-strip] [data-unit]').length, 2);
    assert.equal(q('details').length, 0, 'no expanders: every diff is open');
    assert.equal(q('[data-change-strip] [data-unit] input').length, 0, 'a card in the strip draws no header of its own');
    assert.ok(el.querySelector('[data-change-head] input').disabled, 'choosing waits for the work copy');
    assert.match(el.querySelector('[data-copy-zone]').textContent, /copy of Forms\.psm1 from the work computer to compare it and choose changes/);
    assert.match(el.querySelector('[data-change-head]').textContent, /1 · A/, 'the header row numbers and names the change in view');
    assert.ok(data.visibleUnits.every(u => { const r = data.unitDiff(u); return r.length && r[0].text.trim() && r.at(-1).text.trim(); }), 'a card opens and closes on a line with code, not the previous statement\'s line break');
    assert.deepEqual(q('[data-change-row]').map(b => b.textContent.replace(/\s+/g, ' ').trim().split(' ').slice(0, 2).join(' ')), ['1 A', '2 D'], 'the list holds every change, numbered');
    q('[data-change-row]')[1].click(); await settle();
    assert.equal(data.changeAt, 1); assert.match(el.querySelector('[data-change-head]').textContent, /2 · D/, 'a pick in the list moves the strip and the header follows');
    // Left steps the strip once focus is on the panel, and not from elsewhere.
    const panel = el.querySelector('[data-unit-review]'), left = () => document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    const rect = panel.getBoundingClientRect; panel.getBoundingClientRect = () => ({ width: 400, left: 0, right: 400 });
    document.activeElement.blur(); left(); assert.equal(data.changeAt, 1);
    panel.focus(); left(); assert.equal(data.changeAt, 0);
    panel.getBoundingClientRect = rect; panel.blur(); await settle();
    assert.match(el.querySelector('[data-unit-base]').textContent, /^Work set \(ccccccc\) → shipped \(/);
    assert.deepEqual([...data.detailTabs.map(t => t.key)], ['changes', 'adopted', 'code', 'diff', 'problems', 'outline']);
    data.setDetailTab('adopted'); await settle();
    assert.deepEqual([...el.querySelectorAll('[data-adopted-text] pre')].map(p => p.textContent), ['function A { 1 }', 'function B { 1 }', 'function C { 1 }'], 'Adopted shows the known version');
    data.setDetailTab('diff'); await settle();
    assert.match(el.querySelector('[data-whole-diff]').textContent, /\+2 −1 lines/);
    data.setDetailTab('changes'); await settle();
    // The earlier version with one local edit, pasted: read block by block.
    await data.takeCopy(data.target(), 'function A { 1 }\nfunction B { 1 }\nfunction C { 9 }\n', 'clip', 'paste'); await settle();
    await until(() => !data.unitBusy, 'the unit review to settle');
    assert.equal(data.shownTab, 'changes');
    assert.equal(data.copyNote.title, 'This copy has 0 of GitHub\'s 2 changes, and 1 change of its own.');
    assert.deepEqual([...data.copyNote.rows.map(r => r.name + ': ' + r.label)],
      ['A: Earlier version; GitHub changed it', 'D: GitHub adds it', 'C: Edited in this copy', 'B: Same as GitHub']);
    assert.match(data.copyNote.against, /^Earlier: Work set \(ccccccc/);
    // The copy is now the base: every card is choosable, and the strip steps.
    data.setDetailTab('changes'); await settle();
    assert.deepEqual([...data.visibleUnits.map(u => u.name)], ['A', 'C', 'D']);
    assert.ok(!el.querySelector('[data-change-head] input').disabled);
    assert.equal(el.querySelector('[data-change-head] input').getAttribute('aria-label'), 'Select A');
    el.querySelector('[data-change-head] input').click(); await settle();
    assert.equal(data.selectionLine, '1 of 3 chosen');
    data.goChange(5); assert.equal(data.changeAt, 2, 'the strip stops at its last card');
    await data.prepareUnits(); await settle();
    assert.equal(data.unitPrepared.text, 'function A { 2 }\nfunction B { 1 }\nfunction C { 9 }\n', 'the local edit to C survives, and D waits');
    // A fragment says which version its blocks are and becomes neither the base nor a record.
    const check = data.latestCheck(FORMS).id;
    await data.takeCopy(data.target(), 'function A { 1 }\n', 'clip', 'paste'); await settle();
    assert.equal(data.copyNote.fragment, true);
    assert.equal(data.copyNote.title, 'This copy holds 1 of the 4 parts of Forms.psm1. Only those are compared.');
    assert.equal(data.latestCheck(FORMS).id, check, 'the earlier full copy is still the base');
    assert.ok(!q('[data-copy-summary] button').some(b => /Record the/.test(b.textContent) && b.style.display !== 'none'));
    // Paste-and-match: pasted code goes to the file it most resembles.
    await data.matchCopy(D + '\n\n$rows = Import-Csv $env:TEMP\\x.csv | Where-Object { $_.Amount -gt 1000 } | Sort-Object Amount\n', { name: 'ISE tab' });
    assert.equal(data.match.files[0].path, FORMS);
    assert.deepEqual([...data.matchNew.map(u => u.name)], ['$rows']);
    assert.equal(data.matchProgress.done, data.matchProgress.total);
    await data.compareMatch(data.match.files[0]); await settle();
    assert.equal(data.selected, FORMS); assert.equal(data.copyNote.fragment, true);
    assert.equal(requests.filter(r => r.method !== 'GET').length, writes, 'none of this writes');
    // The procedure is the unit: the file counts its changes since the known
    // version, and stays Shipped until each is recorded adopted.
    await until(() => data.adoption[FORMS], 'the adoption count');
    assert.equal(data.statusOf(FORMS).label, 'Shipped, 2 changes pending');
    const sha = async t => Buffer.from(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))).toString('hex');
    const A = (await window.PowerShellUnits.compare(earlier, files[FORMS])).units.find(u => u.name === 'A');
    files[ledger] = JSON.stringify({ schema: 1, observations: [{ date: '2026-10-06T00:00:00.000Z', path: FORMS, revision: revision,
      blob_sha: 'd'.repeat(40), before_sha256: 'e'.repeat(64), result_sha256: 'f'.repeat(64), note: '',
      units: [{ name: 'A', kind: 'Function', action: 'Replace', start: 0, end: 1, after_start: 0, after_end: 1,
        before_sha256: 'e'.repeat(64), after_sha256: await sha(A.after) }] }] });
    data.checks = []; advanceHead(); await data.reload(); await settle();
    await until(() => data.adoption[FORMS], 'the adoption count');
    assert.equal(data.statusOf(FORMS).label, 'Shipped, 1 change pending', 'A is adopted; D is not');
    assert.equal(data.statusOf(FORMS).short, 'Shipped');
    data.select(FORMS); await settle();
    await until(() => data.unitAdopted.length, 'the adopted units');
    assert.match(data.changeMeta(data.visibleUnits.find(u => u.name === 'A')), /^Adopted · /);
    assert.doesNotMatch(data.changeMeta(data.visibleUnits.find(u => u.name === 'D')), /Adopted/);
    assert.equal(data.detailTabs.find(t => t.key === 'changes').count, 1, 'the tab counts what the status line counts: D, not the adopted A');
  } finally {
    window.PowerShellUnits = null; window.PowerShellMatch = undefined; history = null;
    Object.assign(files, { [mp]: saved.manifest, [FORMS]: saved.forms, [ledger]: saved.ledger }); advanceHead(); await data.reload();
  }
});

// A module or form opened whole by its name: the module as its functions by
// how far their callers reach, the form as its window's controls with the
// events its controller wires, and both as files that open where they live.
test('a module or form opens whole from its name, and every name in it opens where it lives', async () => {
  const mp = `${P}/data/outpost.json`, CTL = `${P}/app/Forms/Bookmarks/Bookmarks.ps1`, XAML = `${P}/app/Forms/Bookmarks/Bookmarks.xaml`, PROFILE = `${P}/app/Profile.ps1`;
  const saved = { manifest: files[mp], forms: files[FORMS], ctl: files[CTL], xaml: files[XAML], profile: files[PROFILE] };
  try {
    files[mp] = JSON.stringify({ ...JSON.parse(saved.manifest), loads: `${P}/data/loads.csv` });
    files[`${P}/data/loads.csv`] = 'path,loads,how,evidence\napp/Profile.ps1,app/Modules/Forms/Forms.psm1,import,line 1\napp/Profile.ps1,app/Forms/Bookmarks/Bookmarks.ps1,form,line 2\n';
    files[FORMS] = 'function Import-Form { Get-Helper }\nfunction Get-Helper { 1 }\nfunction Show-Nothing { }\n';
    files[PROFILE] = 'Import-Module Forms\nImport-Form Bookmarks\n';
    files[XAML] = '<Window><Grid><TextBox Name="txtFilter"/><TextBlock Name="txtStatus"/><Border Name="Spare"/></Grid></Window>\n';
    files[CTL] = "$Wrapper.On('txtFilter', 'TextChanged', {})\n$Wrapper.txtStatus.Text = 'ready'\n";
    advanceHead(); await data.reload(); await settle();
    const heads = () => q('[data-resource-head]');
    assert.deepEqual(heads().map(b => b.textContent.trim()), ['Forms', 'Bookmarks'], 'a module and a form, and no heading for a script folder');
    heads()[0].click(); await settle();
    await until(() => data.resource === 'Modules/Forms' && !data.resBusy && data.resReach, 'the module to be read');
    assert.equal(window.__app.powershellOutpostItem, `${P}/app/Modules/Forms/`, 'the address names the folder');
    assert.match(el.querySelector('[data-resource-figure]').textContent, /^1 file · 3 functions( · (1 file|\d+ changes?) to adopt)?$/);
    assert.deepEqual([...data.resReachGroups.map(g => g.key + ':' + g.list.map(f => f.name).join())], ['outside:Import-Form', 'inside:Get-Helper', 'none:Show-Nothing']);
    assert.match(el.querySelector('[data-function] [data-caller]').textContent, /Profile\.ps1/, 'its caller, named');
    assert.match(el.querySelector('[data-resource-neighbours]').textContent, /Loaded by\s+Profile\.ps1\s*import/);
    // Every name is a link to the address that selects it, with the fact a click would find.
    const itemOf = a => new URL(a.getAttribute('href'), 'http://x/').searchParams.get('item');
    assert.equal(itemOf(heads()[0]), `${P}/app/Modules/Forms/`, 'a resource heading links to its folder');
    const fnLink = el.querySelector('[data-function] a');
    assert.equal(itemOf(fnLink), FORMS);
    assert.equal(fnLink.getAttribute('data-title-tip-lead'), 'Forms.psm1, line 1');
    assert.equal(fnLink.getAttribute('data-title-tip'), 'no parameters');
    const caller = el.querySelector('[data-caller]');
    assert.equal(caller.getAttribute('data-title-tip-lead'), 'Profile.ps1, line 2');
    assert.equal(caller.getAttribute('data-title-tip'), 'Import-Form Bookmarks', 'the call itself');
    assert.match(el.querySelector('[data-neighbour] a').getAttribute('data-title-tip'), /^Profile\.ps1 imports Forms\.psm1, line 1/);
    let went = false;
    data.go({ defaultPrevented: false, button: 0, ctrlKey: true, preventDefault() {} }, () => { went = true; });
    assert.equal(went, false, 'a modified click is the browser\'s');
    // Back and Forward: the view follows the item the address names.
    const pop = async search => { window.history.pushState(null, '', search); window.dispatchEvent(new window.PopStateEvent('popstate')); await settle(); };
    await pop('?item=' + encodeURIComponent(FORMS));
    assert.equal(data.selected, FORMS);
    await pop('?item=' + encodeURIComponent(`${P}/app/Modules/Forms/`));
    assert.equal(data.resource, 'Modules/Forms'); assert.equal(data.selected, '');
    await pop('?x=1');
    assert.equal(data.resource, ''); assert.equal(data.selected, '', 'a bare address is the bare list');
    data.select(FORMS); await settle();
    window.dispatchEvent(new window.PopStateEvent('popstate')); await settle();
    assert.equal(data.selected, FORMS, 'a popstate at an unchanged address, as a deck closing makes, is not a move');
    heads()[0].click(); await settle();
    await until(() => data.resource === 'Modules/Forms' && !data.resBusy && data.resReach, 'the module to be read again');
    data.openAt(FORMS, 2); await settle();
    assert.equal(data.selected, FORMS); assert.equal(data.resource, '', 'a file replaces the resource');
    assert.equal(data.shownTab, 'code');
    el.querySelector('[data-resource-link] a').click(); await settle();
    assert.equal(data.resource, 'Modules/Forms', 'the file names its resource and returns to it');
    heads()[1].click(); await settle();
    await until(() => data.resource === 'Forms/Bookmarks' && !data.resBusy && data.resForms.length, 'the form to be read');
    const rows = q('[data-control]').map(r => r.textContent.replace(/\s+/g, ' ').trim());
    assert.deepEqual(rows, ['txtFilter TextBox TextChanged', 'txtStatus TextBlock in code', 'Spare Border'], 'wired, touched in code, and never named');
    assert.ok(q('[data-control] a').find(b => b.textContent === 'Spare').className.includes('text-base-content/40'), 'a control the controller never names is dimmed');
    assert.match(el.querySelector('[data-resource-files]').textContent, /Bookmarks\.xaml\s*\+\s*Bookmarks\.ps1/);
    data.selectResource(''); await settle();
    assert.equal(data.resource, ''); assert.equal(window.__app.powershellOutpostItem, '');
  } finally {
    Object.assign(files, { [mp]: saved.manifest, [FORMS]: saved.forms, [CTL]: saved.ctl, [XAML]: saved.xaml, [PROFILE]: saved.profile });
    delete files[`${P}/data/loads.csv`]; advanceHead(); await data.reload();
  }
});

test('Copy GitHub text leaves a byte-order mark off the clipboard, so a paste into the ISE does not start with U+FEFF', async () => {
  const saved = files[PROFILE];
  try {
    files[PROFILE] = '﻿[PSCustomObject]@{}\r\n';
    advanceHead(); await data.reload(); data.select(PROFILE); await settle();
    await data.copyText();
    assert.equal(clip.at(-1), '[PSCustomObject]@{}\r\n');
    const bar = el.querySelector('[data-source] [data-file-actions]');
    bar.querySelector('[aria-label="Copy GitHub text"]').click(); await settle(); await settle();
    assert.equal(clip.at(-1), '[PSCustomObject]@{}\r\n', 'the bar button copies the same text');
  } finally {
    files[PROFILE] = saved; advanceHead(); await data.reload();
  }
});

const refused = () => Object.assign(new Error('Server Error'), { status: 500 });
const failing = path => p => { if (p === path) throw refused(); };
const opened = async path => { data.select(path); await until(() => data.source, 'the file to open'); await settle(); };
const inlineCard = () => Alpine.$data(el.querySelector('[data-source] [data-ps-file]'));

test('a file saved with a byte order mark shows only the procedures that changed, and one recorded with the mark counts as adopted', async () => {
  await useUnits();
  const mp = `${P}/data/outpost.json`, ledger = `${P}/data/unit-observations.json`, saved = { manifest: files[mp], forms: files[FORMS] }, revision = 'b7'.repeat(20);
  try {
    const earlier = '\ufefffunction A { 1 }\nfunction B { 1 }\n';
    snapshots.set(revision, { ...files, [FORMS]: earlier });
    files[mp] = JSON.stringify({ ...JSON.parse(saved.manifest), unit_observations: ledger,
      pending_adoption: [{ path: 'app/Modules/Forms/Forms.psm1', since: '2026-10-05', transfer: 'changed', limit: 'Not run' }] });
    files[`${P}/data/observations.csv`] = 'date,path,kind,revision,blob_sha,local_sha256,match,method,note\n';
    files[ledger] = '{"schema":1,"observations":[]}';
    files[FORMS] = earlier.replace('B { 1 }', 'B { 2 }');
    history = { path: FORMS, until: '2026-10-05T00:00:00Z', revision };
    data.checks = []; advanceHead(); await data.reload(); await opened(FORMS);
    await until(() => data.unitReview && data.adoption[FORMS], 'the unit review and the count');
    assert.deepEqual([...data.visibleUnits.map(u => u.name)], ['B']);
    assert.equal(data.adoption[FORMS].pending, 1, 'the list counts the same');
    await data.takeCopy(data.target(), 'function A { 1 }\nfunction B { 2 }\n', 'clip', 'paste');
    assert.equal(data.copyNote.title, 'This copy matches GitHub exactly.');
    const hash = t => createHash('sha256').update(t).digest('hex'), Units = window.PowerShellUnits, K = window.PowerShellOutpost;
    const review = await Units.compare('function A { 0 }\nfunction B { 2 }\n', 'function A { 1 }\nfunction B { 2 }\n');
    const marked = [{ date: '2026-10-06T00:00:00Z', units: review.units.map(u => ({ name: u.name, kind: u.kind, after_sha256: hash('\ufeff' + u.after) })) }];
    assert.equal((await K.adoption(review, marked)).adopted, 1);
  } finally {
    window.PowerShellUnits = null; history = null; delete files[ledger]; data.checks = [];
    Object.assign(files, { [mp]: saved.manifest, [FORMS]: saved.forms }); advanceHead(); await data.reload();
  }
});

test('a copy pasted while the earlier version is still being read stays the side compared from', async () => {
  const mp = `${P}/data/outpost.json`, saved = { manifest: files[mp], profile: files[PROFILE] }, revision = 'c7'.repeat(20), gate = deferred();
  try {
    snapshots.set(revision, { ...files, [PROFILE]: 'profile before\n' });
    const manifest = JSON.parse(saved.manifest);
    manifest.pending_adoption = [{ path: 'app/Profile.ps1', transfer: 'changed', since: '2026-11-01', limit: 'Not run' }];
    files[mp] = JSON.stringify(manifest); files[PROFILE] = 'profile after\n'; files[`${P}/data/observations.csv`] = 'date,path,kind,revision,blob_sha,local_sha256,match,method,note\n';
    history = { path: PROFILE, until: '2026-11-01T00:00:00Z', revision };
    data.select(''); advanceHead(); await data.reload();
    const req = window.GH.prototype.req;
    window.GH.prototype.req = async function (p, o) { if (p.includes('&path=')) await gate.promise; return req.call(this, p, o); };
    data.select(PROFILE); await until(() => data.source, 'the file');
    const pasted = data.takeCopy(data.target(), 'profile pasted\n', 'clip', 'paste');
    data.checks = [{ id: 'x', path: PROFILE, checkedAt: new Date().toISOString(), content: 'profile pasted\n' }];
    gate.resolve(); await pasted; await settle();
    window.GH.prototype.req = req;
    assert.equal(data.baseline.label, 'Pasted copy');
    assert.equal(data.baselineBusy, false);
  } finally {
    history = null; data.checks = []; Object.assign(files, { [mp]: saved.manifest, [PROFILE]: saved.profile }); advanceHead(); await data.reload();
  }
});

test('an action that fails says so where the reader is, and names its file', async () => {
  await opened(FORMS);
  const line = () => el.querySelector('[data-record-error]'), K = window.PowerShellOutpost, append = K.append;
  // Mark adopted reads the file; when that fails there is no confirm to hold the reason.
  files[FORMS] += '# unread\n'; readGate = failing(FORMS); advanceHead(); await data.reload();
  await data.askInstalled(); await settle();
  assert.equal(data.pending, null);
  assert.match(readerSees(line()), /Server Error/);
  await data.copyText();
  assert.match(toasts.at(-1)[1], /^Forms\.psm1 was not copied: Server Error/);
  assert.equal(data.err, '', 'and the line at the top is the load\'s alone');
  readGate = null; files[FORMS] = files[FORMS].replace('# unread\n', ''); advanceHead(); await data.reload();
  copies = false; await data.copyText(); copies = true;
  assert.match(toasts.at(-1)[1], /^Copy failed/);
  await data.copyText(); assert.match(toasts.at(-1)[1], /^GitHub text copied/);
  // Two dropped files are refused in Changes, which opens on the message.
  data.setDetailTab('outline'); await settle();
  await data.compareDrop({ dataTransfer: { files: [{}, {}], getData: () => '' } }); await settle();
  assert.equal(data.shownTab, 'changes');
  assert.match(readerSees(el.querySelector('[data-compare-error]')), /Drop one copy/);
  // A record that fails after the reader opened another file.
  const gate = deferred(); K.append = () => gate.promise;
  try {
    await data.askInstalled(); const recording = data.confirmRecord();
    await opened(PROFILE);
    gate.reject(new Error('Conflict')); await recording; await settle();
    assert.match(toasts.at(-1)[1], /^Forms\.psm1: Recording was not confirmed: Conflict/);
    assert.equal(data.recordError, '', 'and nothing is said under the file now open');
  } finally { K.append = append; }
});

test('a file opens on its own tab whichever pane the last one was left on', async () => {
  await opened(FORMS); data.setDetailTab('outline'); await settle();
  assert.equal(data.shownTab, 'outline');
  await opened(PROFILE);
  assert.equal(data.shownTab, data.ownTab);
});

test('Back during a reload is followed when the reload ends', async () => {
  await opened(FORMS);
  const at = item => '?item=' + encodeURIComponent(item);
  window.history.replaceState(null, '', at(FORMS)); await data.reload();
  const reload = data.reload();
  window.history.pushState(null, '', at(PROFILE)); window.dispatchEvent(new window.PopStateEvent('popstate'));
  await reload; await settle();
  assert.equal(data.selected, PROFILE);
  window.history.pushState(null, '', '?x=1');
});

test('the newest of two pastes is the one matched, and files that could not be read are counted and read again', async () => {
  runLib(window, 'lib/kits/powershell-match.js');
  files[FORMS] += '# match\n'; advanceHead(); await data.reload(); data.select(''); await settle();
  try {
    readGate = failing(FORMS);
    const first = data.matchCopy('function Get-First { 1 }'), second = data.matchCopy('function Get-Second { 2 }');
    await first; await second;
    assert.equal(data.match.text, 'function Get-Second { 2 }');
    assert.equal(data.match.unread, 1);
    await until(() => /^1 file could not be read/.test(readerSees(el.querySelector('[data-match-unread]'))), 'the count of unread files');
    readGate = null;
    await data.matchCopy('function Get-Second { 2 }');
    assert.equal(data.match.unread, 0, 'the short index was not kept');
  } finally { readGate = null; data.match = null; window.PowerShellMatch = undefined; files[FORMS] = files[FORMS].replace('# match\n', ''); advanceHead(); await data.reload(); }
});

test('an edit the browser will not save stays with its file and the page says so', async () => {
  const editors = fakeEditor(), W = window.PowerShellWorkspace, collection = window.persistence.collection, original = files[FORMS];
  let finds = 0, full = false, unreadable = false, slow = null;
  window.persistence.collection = () => ({ ...collection(),
    async find(match) { finds++; if (unreadable) throw new Error('storage is locked'); return collection().find(match); },
    async put(record) { await slow; if (full) throw new Error('storage is full'); return collection().put(record); } });
  try {
    data.select(''); await settle(); await opened(FORMS); await until(() => inlineCard().ready, 'the editor');
    const editor = editors.at(-1), type = t => editor.cfg.onChange(original + t);
    inlineCard().setEditing(true);
    finds = 0; for (let i = 0; i < 10; i++) type('# ' + i + '\n');
    await until(() => inlineCard().saveState === 'Saved in this browser', 'the save');
    assert.ok(finds <= 1, 'ten keys read the stored drafts ' + finds + ' times');
    let kept; slow = new Promise(r => { kept = r; });
    type('# held\n');
    await until(() => data.draftList[0].text === original + '# held\n', 'the edit in the list before the browser has it');
    slow = null; kept();
    full = true; type('# kept\n');
    await until(() => inlineCard().saveState === 'Save failed', 'the failed save');
    assert.match(readerSees(el.querySelector('[data-unsaved]')), /could not save the draft of Forms\.psm1/);
    assert.equal(inlineCard().canEdit, true, 'and the reader can go on');
    await opened(PROFILE);
    assert.equal(inlineCard().unsaved, ''); assert.equal(inlineCard().canEdit, true, 'the next file says nothing of it');
    assert.match(readerSees(el.querySelector('[data-unsaved-drafts]')), /Forms\.psm1/, 'the page does');
    await data.reload(); await opened(FORMS); await until(() => !inlineCard().loading, 'the file again');
    assert.equal(inlineCard().text, original + '# kept\n');
    // The view closed and opened again on the same page: a new component.
    const again = window.document.createElement('div');
    again.setAttribute('x-data', window.document.getElementById('v').getAttribute('x-data'));
    window.document.body.append(again);
    try {
      await until(() => Alpine.$data(again)?.draftList?.length, 'the unsaved edit in the view opened again');
      const reopened = Alpine.$data(again);
      assert.equal(reopened.draftList[0].text, original + '# kept\n');
      await until(() => /could not save the draft of Forms\.psm1/.test(reopened.unsavedLine()), 'the save tried again, and its failure said');
    } finally { Alpine.destroyTree(again); again.remove(); }
    full = false; inlineCard().setEditing(true); type('# saved\n');
    await until(() => inlineCard().saveState === 'Saved in this browser', 'the next save'); await settle();
    assert.equal(data.unsavedLine(), '');
    // Drafts that cannot be read: the list stays, and nothing is typed over them.
    unreadable = true; await data.loadDrafts(); await settle();
    assert.equal(data.draftList.length, 1);
    assert.match(readerSees(el.querySelector('[data-drafts-error]')), /could not be read.*storage is locked/);
    assert.equal(inlineCard().canEdit, false);
    unreadable = false; await opened(PROFILE); await until(() => inlineCard().canEdit, 'the next file to read them again');
    assert.equal(data.draftsError, '');
  } finally {
    window.persistence.collection = collection; draftStore.clear(); await data.loadDrafts(); delete window.PowerShellEditor; data.select(''); await settle();
  }
});

test('the file pane reads again after a failure, and makes one editor however quickly files are opened', async () => {
  const editors = fakeEditor(), { create } = window.PowerShellEditor;
  let gate = deferred(), asked = 0;
  window.PowerShellEditor.create = async (...a) => { asked++; await gate.promise; return create(...a); };
  try {
    data.select(''); files[FORMS] += '# pane\n'; advanceHead(); await data.reload(); await settle();
    readGate = failing(FORMS); data.select(FORMS);
    await until(() => inlineCard().error, 'the failed read');
    readGate = null; await data.reload(); await until(() => inlineCard().text === files[FORMS], 'the text after a reload');
    assert.equal(inlineCard().error, '');
    await opened(PROFILE); await opened(CTL);
    gate.resolve(); await until(() => inlineCard().ready, 'the editor'); await settle();
    assert.equal(editors.length, 1); assert.equal(editors[0].text, files[CTL]);
    // An editor that does not load says so, and the next file tries again.
    data.select(''); await settle(); gate = deferred(); asked = 0; data.select(FORMS); await until(() => asked, 'the editor to be asked for'); gate.reject(new Error('offline'));
    await until(() => /editor did not load/.test(inlineCard().notice), 'the reason');
    gate = deferred(); gate.resolve(); data.select(PROFILE); await until(() => inlineCard().ready, 'the editor on the next file');
    // Theme keys: a XAML file whose Theme.xaml cannot be read says they were not checked.
    const theme = `${P}/app/Forms/Theme.xaml`, xaml = `${P}/app/Forms/Bookmarks/Bookmarks.xaml`;
    files[theme] = '<ResourceDictionary/>\n'; advanceHead(); await data.reload(); readGate = failing(theme);
    data.select(xaml); await until(() => /theme keys were not checked/.test(inlineCard().notice), 'the theme line');
    readGate = null; data.select(PROFILE); await settle(); data.select(xaml); await until(() => !inlineCard().loading, 'the file again'); await settle();
    assert.equal(inlineCard().notice, '', 'and the next file reads the theme again');
    delete files[theme];
  } finally { readGate = null; delete window.PowerShellEditor; files[FORMS] = files[FORMS].replace('# pane\n', ''); advanceHead(); data.select(''); await data.reload(); }
});

test('a shut status menu draws nothing, a commit\'s files are not asked for fresh, and a date is the reader\'s day', async () => {
  assert.equal(data.menuFor, ''); assert.equal(q('[data-status-menu] li').length, 0);
  assert.deepEqual(requests.filter(r => r.cache === 'no-store' && /[0-9a-f]{40}/.test(r.path) && r.method === 'GET').map(r => r.path).filter(p => !/^git\/(commits|ref)/.test(p)), []);
  const zone = process.env.TZ;
  try { process.env.TZ = 'America/Los_Angeles'; assert.equal(data.when('2026-10-02T03:00:00Z'), '2026-10-01'); assert.equal(data.when('2026-10-02'), '2026-10-02'); }
  finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
});

// The selected file's own tab rides the address as &itemtab=, beneath &item=.
// Without it a link to a file with changes can only open on Changes.
test('the address names the selected file\'s tab: a link opens it, a click writes it, and Back and Forward follow it', async () => {
  await useUnits();
  const mp = `${P}/data/outpost.json`, saved = { manifest: files[mp], profile: files[PROFILE] }, revision = 'e'.repeat(40), shell = window.__app;
  const loaded = async () => { await settle(); await until(() => !(data.sourceState === 'loading' || data.unitBusy), 'the file and its unit review'); await settle(); };
  const pop = async search => { window.history.pushState(null, '', search); window.dispatchEvent(new window.PopStateEvent('popstate')); await loaded(); };
  const at = (item, tab) => '?item=' + encodeURIComponent(item) + (tab ? '&itemtab=' + tab : '');
  const tab = key => el.querySelector(`[data-detail-tabs] [data-tab=${key}]`);
  try {
    // Profile.ps1 has a pending update over the work set's version, so by itself it opens on Changes.
    snapshots.set(revision, { ...files });
    const manifest = JSON.parse(saved.manifest);
    manifest.pending_adoption.push({ path: 'app/Profile.ps1', transfer: 'changed', since: '2026-11-01', limit: 'Not run' });
    files[mp] = JSON.stringify(manifest); files[PROFILE] = saved.profile + 'function Get-Later { 1 }\n'; advanceHead();
    history = { path: PROFILE, until: '2026-11-01T00:00:00Z', revision };
    data.select(''); await data.reload(); await pop('?x=1');
    await pop(at(PROFILE));
    assert.equal(data.stateOf(PROFILE).state, 'pending-changed');
    assert.ok(data.visibleUnits.length, 'the unit review found the change');
    assert.equal(data.shownTab, 'changes', 'a link naming no tab opens as it did');
    assert.deepEqual([...data.detailTabs.map(t => t.label)], ['Changes', 'Adopted', 'Shipped', 'Diff', 'Problems', 'Outline']);
    // A link naming the tab opens it, in the reader's word or by its key, and
    // neither the baseline nor the unit review moves the reader to Changes.
    await pop('?x=1');
    await pop(at(PROFILE, 'shipped'));
    assert.equal(data.selected, PROFILE); assert.ok(data.hasChanges && data.unitReview);
    assert.equal(data.shownTab, 'code', 'Shipped, though the file has changes');
    assert.equal(tab('code').getAttribute('aria-label'), 'Shipped'); assert.equal(tab('code').getAttribute('aria-selected'), 'true');
    for (const key of ['adopted', 'diff', 'outline', 'code']) {
      await pop('?x=1'); await pop(at(PROFILE, key));
      assert.equal(data.shownTab, key, 'itemtab=' + key);
    }
    // A tab the file does not have leaves it where it opens by itself.
    await pop(at(FORMS, 'adopted'));
    assert.equal(data.selected, FORMS); assert.ok(!data.detailTabs.some(t => t.key === 'adopted'));
    assert.equal(data.shownTab, 'code'); assert.equal(data.tabPicked, false);
    await pop(at(PROFILE, 'nonsense'));
    assert.equal(data.shownTab, 'changes');
    // A click names its tab for the shell to stamp, except the tab the file opens on by itself.
    const stamps = () => shellCalls.filter(c => c[0] === 'syncUrl').length;
    let n = stamps();
    tab('code').click(); await settle();
    assert.equal(shell.powershellOutpostTab, 'code'); assert.equal(stamps(), n + 1); assert.equal(data.shownTab, 'code');
    tab('outline').click(); await settle();
    assert.equal(shell.powershellOutpostTab, 'outline');
    tab('changes').click(); await settle();
    assert.equal(shell.powershellOutpostTab, '', 'Changes is where this file opens, so the address names no tab');
    // Back and Forward between tabs of the one file.
    await pop(at(PROFILE, 'adopted'));
    assert.equal(data.shownTab, 'adopted'); assert.equal(data.tabPicked, true);
    await pop(at(PROFILE));
    assert.equal(data.shownTab, 'changes', 'an address naming no tab is the tab the file opens on');
    assert.equal(data.tabPicked, false);
    await pop(at(PROFILE, 'code'));
    assert.equal(data.shownTab, 'code');
    // Another file starts with no tab named, and a name's link carries none.
    tab('outline').click(); await settle();
    assert.equal(new URL(data.hrefFor(FORMS), 'http://x/').searchParams.get('itemtab'), null);
    data.select(FORMS); await settle();
    assert.equal(shell.powershellOutpostTab, '');
    // A cold link: the shell holds what the address named when the view reads the outpost.
    data.select(''); await settle();
    shell.powershellOutpostItem = PROFILE; shell.powershellOutpostTab = 'shipped';
    await data.reload(); await loaded();
    assert.equal(data.selected, PROFILE); assert.equal(data.shownTab, 'code');
    assert.deepEqual(problems, []);
  } finally {
    window.PowerShellUnits = null; history = null;
    Object.assign(files, { [mp]: saved.manifest, [PROFILE]: saved.profile }); advanceHead(); data.select(''); await data.reload();
  }
});

test('every ledger write in this run went through a confirm', () => {
  assert.equal(publications.length, 6);
  assert.ok(publications.every(p => p.confirming), 'each while its confirm was open');
  assert.deepEqual(problems, []);
});
