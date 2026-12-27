// audit-render-edits.test.mjs: what a reader of pages/audit-render.html decides
// about a document is not lost. The page's own component runs here over the real
// kits/standoff.js and the real GitHub client, with a made-up document.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadKit, repoRoot } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const SRC = readFileSync(path.join(repoRoot, 'pages/audit-render.html'), 'utf8');
const start = SRC.indexOf('  // One hue per label.'), stop = SRC.indexOf("  await gh.load('alpine-bundle.js');", start);
assert.ok(start > 0 && stop > start, 'the page\'s component is where this test reads it');
const { Standoff } = loadKit('standoff.js'), { RepoAddress } = loadKit('repo-address.js');

const ME = 'mehrlander/web-tools', AT = 'notes/made.audit.json';
const TEXT = '# Made up\n\nFirst sentence here. Second sentence here. Third sentence here.\n\nLast paragraph.\n';
const PARTS = ['# Made up', 'First', 'Second', 'Third', 'Last'];
const from = (i) => TEXT.indexOf(PARTS[i]);
const units = () => PARTS.map((_, i) => ({ uid: 'u' + i, start: from(i), end: i < 4 ? from(i + 1) : TEXT.length, kind: i ? 'sent' : 'h1', words: 3, label: i % 2 ? 'WHAT' : 'WHY', verdict: 'KEEP' }));
const standoff = (o = {}) => ({ kind: 'standoff/1', target: { path: 'notes/made.md' }, self: { path: AT },
  vocabulary: [{ label: 'WHAT', side: 'a' }, { label: 'WHY', side: 'b' }], verdicts: [{ verdict: 'KEEP' }, { verdict: 'DROP' }], units: units(), ...o });
const file = (so) => Standoff.serialize(so);

// One device: its files on GitHub and its localStorage, which outlive a page.
function device(files = {}) {
  const g = fakeGH({ files: { 'notes/made.md': TEXT, [AT]: file(standoff()), ...files } });
  const held = new Map(), notes = [];
  const localStorage = { getItem: (k) => held.get(k) ?? null, setItem: (k, v) => held.set(k, String(v)), removeItem: (k) => held.delete(k) };
  const open = async (query, { payload = null } = {}) => {
    const gh = new g.GH({ repo: ME, ref: 'claude/x' });
    gh.load = async () => {};
    const window = { GH: g.GH, RepoAddress, plural: (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, __audit: payload, __note: (e, about) => notes.push(about.why) };
    window.window = window;
    const document = { addEventListener() {}, getElementById: () => null, body: {} };
    const args = { window, document, gh, localStorage, Standoff, addEventListener() {}, console: { error() {}, warn() {} },
      p: new URLSearchParams(query), location: { hash: '' }, mdDoc: { split: () => [] }, ResizeObserver: class { observe() {} } };
    new Function(...Object.keys(args), SRC.slice(start, stop))(...Object.values(args));
    const page = window.auditPage();
    Object.assign(page, { $nextTick() {}, $watch() {}, $refs: {} });
    await page.init();
    return page;
  };
  return { g, held, notes, open, now: () => JSON.parse(g.files[AT]) };
}
const drop = (uid) => ({ op: 'verdict', uid, verdict: 'DROP' });
const verdicts = (us) => us.map((u) => u.verdict).join(' ');

test('an address names a repository, and an edit made during a save stays for the next one', async () => {
  const d = device(), page = await d.open(`src=${ME}:${AT}`);
  assert.equal(page.unread, '');
  page.push(drop('u1'));
  const put = page.src.req;
  page.src.req = async function (at, o) {
    if (o?.method === 'PUT') { page.push(drop('u2')); page.undo(); page.redo(); }
    return put.call(this, at, o);
  };
  await page.save();
  assert.equal(page.saveErr, '');
  assert.equal(verdicts(d.now().units), 'KEEP DROP KEEP KEEP KEEP');
  assert.equal(verdicts(page.units), 'KEEP DROP DROP KEEP KEEP');
  assert.deepEqual(page.patch, [drop('u2')], 'the later edit is still to be saved');
  page.src.req = put;
  await page.save();
  assert.equal(verdicts(d.now().units), 'KEEP DROP DROP KEEP KEEP', 'and a second save of the sitting goes through');
});

test('a save does not go over another person\'s, and after a reload both are there', async () => {
  const d = device(), page = await d.open('src=' + AT);
  page.push(drop('u1'));
  const theirs = standoff();
  theirs.units[3].note = 'theirs';
  d.g.files[AT] = file(theirs);
  await page.save();
  assert.match(page.saveErr, /^Not saved: .* has changed on claude\/x since this page read it/);
  assert.equal(d.now().units[3].note, 'theirs');
  const again = await d.open('src=' + AT);
  assert.deepEqual(again.patch, [drop('u1')]);
  await again.save();
  assert.equal(verdicts(d.now().units), 'KEEP DROP KEEP KEEP KEEP');
  assert.equal(d.now().units[3].note, 'theirs');
});

test('unsaved edits come back after a reload, and go once saved or undone', async () => {
  const d = device();
  (await d.open('src=' + AT)).push(drop('u1'));
  const page = await d.open('src=' + AT);
  assert.equal(verdicts(page.units), 'KEEP DROP KEEP KEEP KEEP');
  assert.match(page.notices[0].says, /^Put back: 1 unsaved edit from /);
  page.undo();
  assert.equal(d.held.size, 0);
  page.redo();
  await page.save();
  assert.equal(d.held.size, 0);
  assert.deepEqual((await d.open('src=' + AT)).patch, []);
});

test('edits made to another text of the document are offered, and new ones do not replace them', async () => {
  const d = device();
  (await d.open('src=' + AT)).push(drop('u1'));
  d.g.files['notes/made.md'] = TEXT.replace('Last', 'Final');
  const page = await d.open('src=' + AT);
  assert.deepEqual(page.patch, []);
  assert.deepEqual(page.notices[0].patch, [drop('u1')]);
  page.push(drop('u2'));
  assert.equal(Object.keys(JSON.parse(d.held.get('audit:edits'))).length, 2);
});

test('an audit that came in a link is saved over the copy it was made from, and over no other', async () => {
  const payload = () => ({ schema: 'audit/1', title: 't', text: TEXT, standoff: standoff() });
  const d = device(), page = await d.open('', { payload: payload() });
  page.push(drop('u1'));
  await page.save();
  assert.equal(page.saveErr, '');
  const other = await d.open('', { payload: payload() });
  other.push(drop('u2'));
  await other.save();
  assert.match(other.saveErr, /has changed/);
  assert.equal(verdicts(d.now().units), 'KEEP DROP KEEP KEEP KEEP');
  const foreign = await d.open('', { payload: { ...payload(), standoff: standoff({ self: { repo: 'someone/private', path: AT } }) } });
  assert.equal(foreign.target, null, 'an annotation of another repository is not written here');
});

test('an audit that cannot be read says so', async () => {
  const d = device({ [AT]: 503 }), page = await d.open('src=' + AT);
  assert.equal(page.unread, `Could not read ${AT}: GitHub had a fault of its own (503)`);
  assert.deepEqual(d.notes, ['The audit is not shown']);
});

test('a refused edit leaves the whole annotation as it was', async () => {
  const page = await device().open('src=' + AT);
  assert.equal(page.push({ op: 'insert', after: 'u1', text: '  ' }), false);
  assert.equal(page.so.insertions, undefined);
  assert.equal(page.push(drop('u2')), true, 'and the next edit is taken');
});

test('a boundary that cannot reach where it was tapped merges nothing on the way', async () => {
  const page = await device().open('src=' + AT);
  Object.assign(page, { view: 'read', sel: { ...page.units[1] }, armed: 'end', lastTapOffset: TEXT.length });
  page.hit(page.units[4]);
  assert.deepEqual(page.units.map((u) => u.uid), ['u0', 'u1', 'u2', 'u3', 'u4']);
  assert.deepEqual(page.patch, []);
  assert.match(page.opErr, /a boundary moves within the two spans/);
});

test('only a web address in the payload becomes a link', async () => {
  const at = async (url) => (await device().open('', { payload: { text: TEXT, standoff: standoff({ target: { path: 'a.md', url } }) } })).docUrl;
  assert.equal(await at('javascript:alert(1)'), null);
  assert.equal(await at('https://github.com/a'), 'https://github.com/a');
  assert.doesNotMatch(SRC, /:href="so\.target\.url"/);
});
