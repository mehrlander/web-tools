// kits/lists.js: the registry's lists/ folder as one kind of file. What breaks
// without these: a write that drops the keys describing a list, a dropped
// connection read as an empty list and saved over the real one, a stray file
// (the dictate page's autocorrect table) shown as a list, a created list
// claiming a capability the pane cannot render for it, a list created over an
// existing file, a list deleted with its items still in it, a built-in list
// lost or left behind in its old file when it moved to its new name, two
// quick writes where a lagging read drops the first, a row titled by a
// statement two lines long where the item has a short name, and an ask whose
// row loses where it was asked or where its answer stands, and a find whose
// rows in the Lists view differ from the block finds.py prints for the reply.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, runLib, withReads } from './bootstrap.mjs';
import { py } from './python.mjs';

const win = runLib(withReads({ GH: { FRESH: { cache: 'no-store' } } }), 'lib/kits/repo-address.js', 'lib/kits/last-write.js', 'lib/kits/lists.js');
const L = win.Lists;

const notFound = () => Object.assign(new Error('404'), { status: 404 });

// A registry folder: path -> file text. `fail` makes a read throw a non-404.
function registry(files = {}, { fail = new Set() } = {}) {
  const S = { files: { ...files }, saves: [], reads: [], dels: [] };
  return {
    S,
    async get(p, opts) {
      S.reads.push({ path: p, opts });
      if (fail.has(p)) throw Object.assign(new Error('Load failed'), { status: 0 });
      if (!(p in S.files)) throw notFound();
      return { text: S.files[p] };
    },
    async req(p, opts) {
      S.reads.push({ path: p, opts });
      assert.equal(p, 'contents/lists');
      return Object.keys(S.files).filter(f => f.startsWith('lists/'))
        .map(f => ({ type: 'file', name: f.slice('lists/'.length), path: f }));
    },
    async save(p, value, message) { S.saves.push({ path: p, value, message }); S.files[p] = JSON.stringify(value, null, 2); },
    async del(p, message, opts) { S.dels.push({ path: p, message, opts }); delete S.files[p]; return { deleted: true }; },
  };
}
const json = (v) => JSON.stringify(v);

test('mutate keeps every top-level key and reads fresh', async () => {
  const reg = registry({ 'lists/aphorisms.json': json({ title: 'Aphorisms', icon: 'quotes', extra: 7, items: [{ id: 'l1', text: 'a' }] }) });
  const res = await L.append(reg, 'lists/aphorisms.json', { id: 'l2', text: 'b' }, 'msg');
  assert.deepEqual(reg.S.saves[0].value, { title: 'Aphorisms', icon: 'quotes', extra: 7, items: [{ id: 'l1', text: 'a' }, { id: 'l2', text: 'b' }] });
  assert.deepEqual(res.items.map(i => i.id), ['l1', 'l2']);
  assert.deepEqual(reg.S.reads[0].opts, { cache: 'no-store' });
});

test('a missing file reads as empty, and any other read failure aborts the write', async () => {
  const reg = registry();
  await L.append(reg, 'lists/notes-to-self.json', { id: 'j1', text: 'first' }, 'msg');
  assert.deepEqual(reg.S.saves[0].value, { items: [{ id: 'j1', text: 'first' }] });

  const down = registry({ 'lists/jot.json': json({ items: [{ id: 'j0', text: 'keep me' }] }) }, { fail: new Set(['lists/jot.json']) });
  await assert.rejects(L.append(down, 'lists/jot.json', { id: 'j1', text: 'new' }, 'msg'), /Load failed/);
  assert.equal(down.S.saves.length, 0, 'nothing saved over the pile it could not read');
});

test('mutate can change the header, and the header comes back described', async () => {
  const reg = registry({ 'lists/words.json': json({ title: 'Words', items: [] }) });
  const res = await L.mutate(reg, 'lists/words.json', (items, header) => ({ items, header: { ...header, title: 'Useful words', icon: 'book-open-text' } }), 'msg');
  assert.deepEqual(reg.S.saves[0].value, { title: 'Useful words', icon: 'book-open-text', items: [] });
  assert.equal(L.describe('lists/words.json', res.header).title, 'Useful words');
});

test('discover finds titled files only, leaves out the built-ins and the lists read elsewhere, and sorts by title', async () => {
  const reg = registry({
    'lists/finds.json': json({ title: 'Finds', icon: 'binoculars', capabilities: ['asked'], items: [{ id: 'f1', text: 'x' }] }),
    'lists/to-do.json': json({ title: 'To-do', items: [] }),
    'lists/jot.json': json({ items: [] }),
    'lists/pin.json': json({ title: 'Pin', items: [] }),
    'lists/autocorrect.json': json({ note: 'find and replace', items: [{ from: 'a', to: 'b' }] }),
    'lists/useful-words.json': json({ title: 'Useful words and phrases', icon: 'book-open-text', items: [{ id: 'l1', text: 'appurtenance' }] }),
    'lists/aphorisms.json': json({ title: 'Aphorisms', icon: 'quotes', items: [] }),
    'lists/broken.json': '{"title": "Broken", "items": [',
  });
  const found = await L.discover(reg);
  assert.deepEqual(found.map(l => l.path), ['lists/aphorisms.json', 'lists/useful-words.json']);
  assert.equal(found[1].items.length, 1);
  assert.equal(found[1].icon, 'book-open-text');
  assert.ok(found[1].text.includes('appurtenance'), 'carries the bytes it read, for the peek');
  assert.deepEqual([...found.unread].map(u => u.id), ['lists/broken.json'], 'and the file that did not parse is named beside the lists');
  assert.match(found.unread[0].error, /could not be parsed/);
});

test('a list file that cannot be read is named with its reason and noted, and a folder that reads whole names none', async () => {
  const files = { 'lists/a.json': json({ title: 'A', items: [] }), 'lists/b.json': json({ title: 'B', items: [] }) };
  const noted = [];
  win.__note = (e, at) => noted.push([e.message, at.where, at.why]);
  try {
    const found = await L.discover(registry(files, { fail: new Set(['lists/b.json']) }));
    assert.deepEqual(found.map(l => l.title), ['A']);
    assert.deepEqual(found.unread, [{ id: 'lists/b.json', error: 'GitHub did not answer' }]);
    assert.deepEqual(noted, [['Load failed', 'kits/lists.js', 'The list lists/b.json is left out']]);
    assert.equal((await L.discover(registry(files))).unread, undefined);
    assert.equal(noted.length, 1);
  } finally { delete win.__note; }
});

test('a folder that does not exist yet is no lists, not an error', async () => {
  const reg = registry();
  reg.req = async () => { throw notFound(); };
  assert.deepEqual(await L.discover(reg), []);
});

test('a created list keeps only the capabilities the pane can render for it', () => {
  const d = L.describe('lists/groceries.json', { title: 'Groceries', capabilities: ['done', 'due', 'link', 'kind'] });
  assert.deepEqual(d.capabilities, ['done', 'kind']);
  assert.equal(d.builtIn, false);
  assert.deepEqual(L.describe('lists/to-do.json', {}).capabilities, ['done', 'due']);
  assert.equal(L.describe('lists/to-do.json', {}).title, 'To-do');
  for (const c of L.OPEN) assert.ok(c in L.CAPABILITIES, c);
  for (const b of L.BUILT_IN) for (const c of b.capabilities) assert.ok(c in L.CAPABILITIES, b.path + ' ' + c);
});

test('icon names normalize, and anything else falls back to the plain list icon', () => {
  assert.equal(L.icon('Quotes'), 'quotes');
  assert.equal(L.icon('ph-book-open-text'), 'book-open-text');
  assert.equal(L.icon(''), L.DEFAULT_ICON);
  assert.equal(L.icon('two words'), L.DEFAULT_ICON);
  assert.equal(L.icon('<b>'), L.DEFAULT_ICON);
});

test('an item is named by its own name, and without one by its id read as words', () => {
  assert.equal(L.itemName({ id: 'a-count-off-by-one', text: 'the row count was off by one after a sort' }), 'A count off by one');
  assert.equal(L.itemName({ id: 'a-count-off-by-one', name: '  Off by one  ' }), 'Off by one', 'its own name, trimmed');
  assert.equal(L.itemName({ id: 'a-count-off-by-one', name: '   ' }), 'A count off by one', 'a blank name is no name');
  assert.equal(L.itemName({ id: 'a-count-off-by-one', name: 7 }), 'A count off by one', 'nor is one that is not text');
  assert.equal(L.itemName({ id: '404-read-as-empty' }), '404 read as empty', 'a digit has no capital');
  assert.equal(L.itemName({ id: 'a-gate--skipped-2' }), 'A gate skipped 2', 'a doubled hyphen is one space');
  assert.equal(L.itemName({ id: 'lmf3k2a9' }), 'Lmf3k2a9', 'an id that is no slug reads as it is');
  assert.equal(L.itemName({ id: 12 }), '12');
  assert.equal(L.itemName({}), '');
  assert.equal(L.itemName(null), '');
});

test('create names the file from the title, refuses a taken path, and refuses a built-in', async () => {
  const reg = registry({ 'lists/aphorisms.json': json({ title: 'Aphorisms', items: [] }) });
  const list = await L.create(reg, { title: 'Useful words & phrases', icon: 'book-open-text', capabilities: ['done', 'link'] });
  assert.equal(list.path, 'lists/useful-words-phrases.json');
  assert.deepEqual(reg.S.saves[0].value, { title: 'Useful words & phrases', icon: 'book-open-text', capabilities: ['done'], items: [] });
  await assert.rejects(L.create(reg, { title: 'Aphorisms' }), /already stored/);
  await assert.rejects(L.create(reg, { title: 'To-do' }), /built-in/);
  await assert.rejects(L.create(reg, { title: '   ' }), /needs a title/);
  await assert.rejects(L.create(reg, { title: '!!!' }), /letter or a digit/);
});

test('move writes the new file before deleting the old, and refuses a taken or built-in path', async () => {
  const reg = registry({
    'lists/aphorisms.json': json({ title: 'Aphorisms', icon: 'quotes', items: [{ id: 'l1', text: 'x' }] }),
    'lists/words.json': json({ title: 'Words', items: [] }),
  });
  const order = [];
  const save = reg.save, del = reg.del;
  reg.save = async (...a) => { order.push('save ' + a[0]); return save(...a); };
  reg.del = async (...a) => { order.push('del ' + a[0]); return del(...a); };
  const res = await L.move(reg, 'lists/aphorisms.json', 'lists/sayings.json',
    (items, header) => ({ items, header: { ...header, title: 'Sayings' } }), 'msg');
  assert.deepEqual(order, ['save lists/sayings.json', 'del lists/aphorisms.json']);
  assert.equal(res.path, 'lists/sayings.json');
  assert.deepEqual(JSON.parse(reg.S.files['lists/sayings.json']), { title: 'Sayings', icon: 'quotes', items: [{ id: 'l1', text: 'x' }] });
  await assert.rejects(L.move(reg, 'lists/sayings.json', 'lists/words.json', i => i, 'msg'), /already stored/);
  await assert.rejects(L.move(reg, 'lists/sayings.json', 'lists/to-do.json', i => i, 'msg'), /built-in/);
  assert.ok('lists/sayings.json' in reg.S.files, 'a refused move leaves the list where it was');
});

test('remove deletes an empty list and refuses one with items', async () => {
  const reg = registry({
    'lists/empty.json': json({ title: 'Empty', items: [] }),
    'lists/full.json': json({ title: 'Full', items: [{ id: 'l1', text: 'x' }] }),
  });
  await L.remove(reg, 'lists/empty.json', 'msg');
  assert.deepEqual(reg.S.dels.map(d => d.path), ['lists/empty.json']);
  await assert.rejects(L.remove(reg, 'lists/full.json', 'msg'), /only an empty list/);
  await assert.rejects(L.remove(reg, 'lists/jot.json', 'msg'), /built-in/);
});

test('the built-in paths are the ones the Lists pane writes, each named for its list', () => {
  const src = readFileSync(path.join(repoRoot, 'lib/alpineComponents/lists-view.js'), 'utf8');
  const pane = Object.fromEntries([...src.matchAll(/const (TODO|JOT|PIN|SNAG)_PATH = '([^']+)'/g)].map(m => [m[1], m[2]]));
  assert.deepEqual(L.BUILT_IN.map(b => b.path), [pane.TODO, pane.JOT, pane.PIN, pane.SNAG]);
  for (const b of L.BUILT_IN) assert.equal(b.path, L.pathFor(b.title), b.title);
});

// A registry that answers like GitHub: every save returns the new blob sha,
// and `lag` makes a read return the copy from before the newest save.
function lagging(files = {}) {
  const reg = registry(files);
  const shas = {}, prior = {};
  let n = 0;
  reg.lag = false;
  const get = reg.get, save = reg.save;
  reg.get = async (p, opts) => {
    if (reg.lag && p in prior) { reg.S.reads.push({ path: p, opts }); return prior[p]; }
    const r = await get(p, opts);
    return { ...r, sha: shas[p] || 'base-' + p };
  };
  reg.save = async (p, value, message) => {
    prior[p] = p in reg.S.files ? { text: reg.S.files[p], sha: shas[p] || 'base-' + p } : undefined;
    if (!prior[p]) delete prior[p];
    await save(p, value, message);
    shas[p] = 'sha' + (++n);
    win.LastWrite.wrote(reg.repo, p, { was: prior[p]?.sha, sha: shas[p], text: reg.S.files[p] });   // as gh-store.js says of every save
    return { content: { sha: shas[p] } };
  };
  // A write from another page or tab.
  reg.elsewhere = (p, text) => { reg.S.files[p] = text; shas[p] = 'sha' + (++n); delete prior[p]; };
  return reg;
}

test('two quick writes both land: they queue, and a read that lags behind this page\'s write is not believed', async () => {
  const reg = lagging({ 'lists/to-do.json': json({ items: [{ id: 't1', text: 'a' }] }) });
  const first = L.append(reg, 'lists/to-do.json', { id: 't2', text: 'b' }, 'msg');
  reg.lag = true;   // from here on, a read is served the copy before the newest save
  const second = L.append(reg, 'lists/to-do.json', { id: 't3', text: 'c' }, 'msg');
  await Promise.all([first, second]);
  assert.deepEqual(JSON.parse(reg.S.files['lists/to-do.json']).items.map(i => i.id), ['t1', 't2', 't3']);

  // A newer write from elsewhere carries a sha this page never saw, and wins.
  reg.lag = false;
  reg.elsewhere('lists/to-do.json', json({ items: [{ id: 'tX', text: 'from a phone' }] }));
  const res = await L.append(reg, 'lists/to-do.json', { id: 't4', text: 'd' }, 'msg');
  assert.deepEqual(res.items.map(i => i.id), ['tX', 't4']);
});

// A registry that answers the way GitHub and gh-store do: a save under a sha
// that is no longer current is a 409 when strict, and without a sha gh-store
// fetches the newest one and puts over it. `between` runs once, after the
// first read: a write from elsewhere landing between this read and this save.
function contended(files, between) {
  const reg = registry(files);
  const shas = {};
  let n = 0, armed = true;
  const get = reg.get, save = reg.save;
  reg.opts = [];
  reg.get = async (p, o) => {
    try { const r = await get(p, o); return { ...r, sha: shas[p] || 'base-' + p }; }
    finally { if (armed) { armed = false; between(reg); } }
  };
  reg.save = async (p, value, message, o = {}) => {
    reg.opts.push(o);
    const now = p in reg.S.files ? (shas[p] || 'base-' + p) : undefined;
    if (o.strict && o.sha !== now) throw Object.assign(new Error('conflict'), { status: now && !o.sha ? 422 : 409 });
    await save(p, value, message);
    shas[p] = 'sha' + (++n);
    return { content: { sha: shas[p] } };
  };
  reg.elsewhere = (p, text) => { reg.S.files[p] = text; shas[p] = 'other' + (++n); };
  return reg;
}

test('a write that lands between the read and the save is kept: the save is strict, and a conflict reads again', async () => {
  const P = 'lists/jot.json';
  const reg = contended({ [P]: json({ items: [{ id: 'j1', text: 'a' }] }) },
    (r) => r.elsewhere(P, json({ items: [{ id: 'j1', text: 'a' }, { id: 'jX', text: 'from a phone' }] })));
  const res = await L.append(reg, P, { id: 'j2', text: 'b' }, 'msg');
  assert.deepEqual(JSON.parse(reg.S.files[P]).items.map(i => i.id), ['j1', 'jX', 'j2']);
  assert.deepEqual(res.items.map(i => i.id), ['j1', 'jX', 'j2']);
  assert.deepEqual(reg.opts[0], { sha: 'base-' + P, strict: true }, 'saved under the sha it read');
});

// `contended`, with a delete that answers as GitHub does under a sha.
function movable(files, between) {
  const reg = contended(files, between), del = reg.del;
  reg.del = async (p, message, o = {}) => {
    const now = (await reg.get(p)).sha;
    if (o.sha && o.sha !== now) throw Object.assign(new Error('conflict'), { status: 409 });
    return del(p, message, o);
  };
  return reg;
}
const OLD = 'lists/aphorisms.json', NEW = 'lists/sayings.json';
const aphorisms = (...ids) => json({ title: 'Aphorisms', items: ids.map((id) => ({ id, text: id })) });
const renamed = (items, header) => ({ items, header: { ...header, title: 'Sayings' } });
const idsIn = (reg, p) => JSON.parse(reg.S.files[p]).items.map((i) => i.id);

test('an item another device adds during a rename goes with the list', async () => {
  let reads = 0;
  const reg = movable({ [OLD]: aphorisms('l1') }, () => {});
  const get = reg.get;
  reg.get = async (p, o) => { const r = await get(p, o); if (p === OLD && ++reads === 1) reg.elsewhere(OLD, aphorisms('l1', 'phone')); return r; };
  const res = await L.move(reg, OLD, NEW, renamed, 'msg');
  assert.deepEqual(idsIn(reg, NEW), ['l1', 'phone']);
  assert.deepEqual(res.items.map((i) => i.id), ['l1', 'phone']);
  assert.ok(!(OLD in reg.S.files));
});

test('a write asked for under the old name while a rename runs lands in the renamed list', async () => {
  const reg = movable({ [OLD]: aphorisms('l1') }, () => {});
  const move = L.move(reg, OLD, NEW, renamed, 'msg');
  const add = L.append(reg, OLD, { id: 'l2', text: 'b' }, 'msg');
  await Promise.all([move, add]);
  assert.deepEqual(Object.keys(reg.S.files), [NEW]);
  assert.deepEqual(idsIn(reg, NEW), ['l1', 'l2']);
  await L.move(reg, NEW, 'lists/proverbs.json', (i) => i, 'msg');
  await L.append(reg, OLD, { id: 'l3', text: 'c' }, 'msg');
  assert.deepEqual(idsIn(reg, 'lists/proverbs.json'), ['l1', 'l2', 'l3'], 'through a second rename too');
});

test('an item saved while an empty list is being deleted stops the delete', async () => {
  const P = 'lists/empty.json';
  const reg = movable({ [P]: json({ title: 'Empty', items: [] }) }, (r) => r.elsewhere(P, json({ title: 'Empty', items: [{ id: 'x', text: 'from a phone' }] })));
  await assert.rejects(L.remove(reg, P, 'msg'), /only an empty list/);
  assert.deepEqual(idsIn(reg, P), ['x']);

  // And one this page has asked for goes first.
  const own = movable({ [P]: json({ title: 'Empty', items: [] }) }, () => {});
  const add = L.append(own, P, { id: 'y', text: 'mine' }, 'msg');
  await assert.rejects(L.remove(own, P, 'msg'), /only an empty list/);
  await add;
  assert.deepEqual(idsIn(own, P), ['y']);
});

test('a write another device undid is not held against what GitHub now has', async () => {
  const P = 'lists/undone.json', files = { [P]: json({ title: 'Undone', items: [] }) };
  const reg = contended(files, () => {}), save = reg.save, get = reg.get;
  let undone = false;
  reg.get = async (p, o) => { const r = await get(p, o); return undone ? { ...r, sha: 'base-' + p } : r; };
  reg.save = async (p, value, message, o) => {
    if (undone && o.sha !== 'base-' + p) throw Object.assign(new Error('conflict'), { status: 409 });
    undone = false;
    const res = await save(p, value, message, { ...o, strict: false });
    win.LastWrite.wrote(reg.repo, p, { was: o.sha, sha: res.content.sha, text: reg.S.files[p] });
    return res;
  };
  await L.append(reg, P, { id: 'a', text: 'a' }, 'msg');
  undone = true;                       // the same text again, so the same blob sha as before the append
  reg.S.files[P] = files[P];
  const res = await L.append(reg, P, { id: 'b', text: 'b' }, 'msg');
  assert.deepEqual(res.items.map((i) => i.id), ['b']);
});

test('creating a list over a file that appeared after the check fails rather than replacing it', async () => {
  const P = 'lists/sayings.json';
  const reg = contended({}, (r) => r.elsewhere(P, json({ title: 'Sayings', items: [{ id: 's1', text: 'mine' }] })));
  await assert.rejects(L.create(reg, { title: 'Sayings' }, 'msg'), (e) => e.status === 422);
  assert.deepEqual(JSON.parse(reg.S.files[P]).items.map(i => i.id), ['s1']);
});

test("an item's flair is one icon for each facet value the table marks, and nothing for the rest", () => {
  assert.deepEqual(L.flair({ id: 'a', kind: 'technical', origin: 'owner' }).map(f => [f.facet, f.icon]),
    [['kind', 'ph-bug'], ['origin', 'ph-user']]);
  assert.deepEqual(L.flair({ id: 'a', kind: 'technical' }).map(f => f.icon), ['ph-bug']);
  assert.deepEqual(L.flair({ id: 'a', kind: 'behavior', origin: 'session' }), [], 'the unmarked value of each facet');
  assert.deepEqual(L.flair({ id: 'a', kind: 'behavior', origin: 'owner' }).map(f => f.icon), ['ph-user']);
  assert.equal(L.flair({ id: 'a', kind: 'technical' })[0].tip, 'Technical: something broke');
  assert.deepEqual(L.flair({ id: 'a' }), [], 'an item that declares no facet');
  assert.deepEqual(L.flair({ id: 'a', kind: 'toString', origin: 'elsewhere' }), [], 'a value the table lacks');
  assert.deepEqual(L.flair(null), []);
});

test("a name Gemini gave is used only for the text it was written for, and an item's own name comes first", () => {
  // The key is FNV-1a over UTF-8; web-tools-private's sessions/tools/test-list-names.py holds the same three values.
  assert.equal(L.textKey('abc'), '1a47e90b');
  assert.equal(L.textKey('  abc \n'), '1a47e90b', 'trimmed');
  assert.equal(L.textKey('café, naïve'), 'fbf36113', 'UTF-8 bytes');
  assert.equal(L.textKey(''), '811c9dc5');

  const it = { id: 'j1', text: 'a thought that runs well past four words' };
  const doc = { lists: { jot: { j1: { name: 'A long thought', key: L.textKey(it.text) }, j2: { name: '', key: 'x' } } } };
  assert.equal(L.givenName(doc, 'jot', it), 'A long thought');
  assert.equal(L.givenName(doc, 'jot', { ...it, text: it.text + ', edited' }), '', 'an edited item has no name until it is named again');
  assert.equal(L.givenName(doc, 'jot', { ...it, name: ' Mine ' }), 'Mine', "the item's own name first");
  assert.equal(L.givenName(doc, 'to-do', it), '', 'another list');
  assert.equal(L.givenName(doc, 'jot', { id: 'j2', text: 'short' }), '', 'an item recorded as needing no name');
  assert.equal(L.givenName(null, 'jot', it), '', 'no file');
  assert.equal(L.givenName({ lists: { jot: { j1: { name: 7, key: L.textKey(it.text) } } } }, 'jot', it), '', 'a name that is not text');
});

// fab-finds-page.test.mjs has the page itself.
test('the Lists pane leaves asks to the floor panel\'s Finds page, and no field says where an answer stands', () => {
  assert.ok(!L.OPEN.includes('asked'), 'the Lists pane draws no ask; the floor panel draws Finds');
  for (const f of ['fab.js', ...readdirSync(path.join(repoRoot, 'lib/alpineComponents')).filter((n) => /^floor-/.test(n))]) {
    const src = readFileSync(path.join(repoRoot, 'lib/alpineComponents', f), 'utf8');
    for (const [p] of src.matchAll(/lists\/[a-z-]+\.json/g)) assert.ok(L.isBuiltIn(p) || p in L.ELSEWHERE, `${f} draws ${p}, so the Lists view must not draw it as a list someone made`);
  }
  assert.equal('FOUND' in L, false);
  assert.equal('found' in L, false);
  assert.ok(!L.CAPABILITIES.asked.fields.includes('found'));
});

test('the asking session is named by its seat when it is a standing one, else by its topic title', () => {
  const seat = L.askedIn({ session: 'a5dce315', asked: { title: 'Search and App Finder', standing: 'Search' } });
  assert.equal(seat.standing, 'Search');
  assert.equal(seat.icon, 'ph-armchair');
  assert.equal(seat.full, 'Search standing session: Search and App Finder');
  assert.equal(seat.href, 'https://mehrlander.github.io/web-tools/pages/session.html#id=a5dce315');
  const other = L.askedIn({ session: 'c35df1c1', asked: { title: 'House Policies' } });
  assert.equal(other.standing, '');
  assert.equal(other.icon, 'ph-user-circle');
  assert.equal(other.full, 'House Policies');
  assert.equal(L.askedIn({ session: '5b1e176c' }).full, 'Session 5b1e176c', 'no title stored');
  assert.equal(L.askedIn({ asked: { standing: 'Search' } }), null, 'no session, nothing to name');
  assert.deepEqual(['5b1e176c', 'session_01Ug8CXADM9gNAysPyjTAzMs', ''].map(L.sessionEmoji), ['⛺', '⛺', ''], 'one mark for every session that is not standing');
});

// A find's hits (finds.py writes them): each drawn by kind, the way the
// floor panel's Finds page and finds.py's chat block both draw them.
test('a hit is drawn by its kind: an id where one names it, a glyph where a title does', () => {
  const pr = L.hitOf({ kind: 'pr', url: 'https://github.com/mehrlander/web-tools/pull/1705', title: 'Open a dropped link' });
  assert.equal(pr.lead, 'web-tools#1705');
  assert.equal(pr.glyph, '', 'a PR wears no glyph');
  assert.equal(pr.pane, 'link');
  const c = L.hitOf({ kind: 'commit', url: 'https://github.com/example/notes/commit/729ffa2347b91869b731ee2e87068c492dd4238c', title: 'Apply repairs' });
  assert.equal(c.lead, '729ffa234');
  assert.equal(c.code, true);
  const f = L.hitOf({ kind: 'file', url: 'https://github.com/example/budget/blob/main/data/design/FINDINGS.md' });
  assert.deepEqual({ ...f.file }, { repo: 'example/budget', ref: 'main', path: 'data/design/FINDINGS.md' });
  assert.equal(f.lead, 'data/design/FINDINGS.md');
  assert.equal(f.pane, 'file');
  const inq = L.hitOf({ kind: 'inquiry', url: 'https://github.com/mehrlander/web-tools/blob/main/tracker/inquiries/held-edits.md', title: 'Held edits' });
  assert.equal(inq.glyph, '🎫');
  assert.equal(inq.pane, 'file');
  const s = L.hitOf({ kind: 'session', url: 'https://mehrlander.github.io/web-tools/pages/session.html#id=39b6c9ca', title: 'Content', glyph: '🖋️' });
  assert.equal(s.session, '39b6c9ca');
  assert.equal(s.glyph, '🖋️', "a standing seat's emoji stands in for ⛺");
  assert.equal(s.pane, 'session');
  const local = L.hitOf({ kind: 'session', url: 'https://mehrlander.github.io/web-tools/pages/session.html#id=efdf18ae4d2d6504', title: 'Codex' });
  assert.deepEqual([local.session, local.pane], ['efdf18ae4d2d6504', s.pane], 'a Codex or Antigravity short is sixteen characters');
  assert.equal(L.hitOf({ kind: 'session', url: 'https://example.com/s' }).pane, 'link', 'a session with no id links out');
  assert.equal(L.hitOf({ kind: 'page', url: 'https://mehrlander.github.io/web-tools/app/?view=map', title: 'Map' }).glyph, '🔷');
  assert.equal(L.hitOf({ kind: 'thread', url: 'https://x.y' }), null, 'an unknown kind draws nothing');
  assert.equal(L.hitOf({ kind: 'pr', url: 'http://x.y' }), null, 'nor a URL that is not https');
});

test("a find's flair is one entry per kind of hit present, in a fixed order, with a count", () => {
  const it = { hits: [
    { kind: 'pr', url: 'https://github.com/o/r/pull/1' },
    { kind: 'session', url: 'https://mehrlander.github.io/web-tools/pages/session.html#id=39b6c9ca' },
    { kind: 'pr', url: 'https://github.com/o/r/pull/2' },
  ] };
  assert.deepEqual(L.hitKinds(it).map(k => [k.kind, k.count]), [['session', 1], ['pr', 2]]);
  assert.deepEqual(L.hitKinds({}), []);
});

// The Finds rows (hits) are drawn as skills/find-session/finds.py prints them
// for the reply: each kit row, written back as markdown, must equal finds.py's
// row() for the same hit, so the two can only drift by failing here.
test("a find's hit rows match finds.py's block, glyph by kind, five then +N more", () => {
  const hits = [
    { kind: 'session', url: 'https://mehrlander.github.io/web-tools/pages/session.html#id=39b6c9ca', title: 'Content standing session', glyph: '🖋️' },
    { kind: 'session', url: 'https://mehrlander.github.io/web-tools/pages/session.html#id=5b1e176c' },
    { kind: 'chat', url: 'https://claude.ai/chat/0f3c', title: 'Notes on finds' },
    { kind: 'inquiry', url: 'https://github.com/example/private-repo/blob/main/tracker/inquiries/finds-log-0td19o.md', title: 'Log a find' },
    { kind: 'task', url: 'https://github.com/example/private-repo/blob/main/tracker/tasks/t-1.md' },
    { kind: 'branch', url: 'https://mehrlander.github.io/web-tools/pages/branch.html#gh=mehrlander/web-tools@claude/x' },
    { kind: 'pr', url: 'https://github.com/mehrlander/web-tools/pull/1705', title: 'Link drop' },
    { kind: 'commit', url: 'https://github.com/mehrlander/web-tools/commit/208b1364652fb0b81b9cc3338f88b73ef1b6480f' },
    { kind: 'file', url: 'https://github.com/mehrlander/web-tools/blob/main/lib/kits/lists.js#L10', title: 'the kit' },
    { kind: 'page', url: 'https://mehrlander.github.io/web-tools/app/?view=map', title: 'Map' },
  ];
  const md = (r) => (r.glyph ? r.glyph + ' ' : '') + '[' + (r.code ? '`' + r.label + '`' : r.label) + '](' + r.href + ')' + (r.after ? ' ' + r.after : '');
  const [printed, block] = py('skills/find-session/finds.py', '[[m.row(h) for h in args], m.block({"text": "t", "hits": args})]', { args: hits });
  const all = L.hitRows({ hits }, true);
  // The one row that may differ: a session with no glyph of its own is ⛺ in
  // the app, and finds.py prints 💬 until web-tools#2310 merges.
  assert.deepEqual(all.rows.map(md), printed.map(l => l.replace(/^💬 /, '⛺ ')));
  assert.equal(all.more, 0);
  assert.deepEqual(all.rows.map(r => r.glyph), ['🖋️', '⛺', '🏷️', '🎫', '🎫', '🌿', '', '', '', '🔷']);

  const closed = L.hitRows({ hits });
  assert.equal(closed.rows.length, 5);
  const lines = block.split('\n').slice(1);
  assert.equal(lines.length, 6, 'the reply shows as many, then the count of the rest');
  assert.ok(lines[5].startsWith(`- +${closed.more} more in `), lines[5]);
  assert.deepEqual(L.hitRows({ note: 'older entry' }), { rows: [], more: 0 }, 'an entry without hits draws none');
  assert.equal(L.hitRows({ hits: [{ kind: 'pr', url: 'javascript:alert(1)' }] }).rows.length, 0, 'only https links are drawn');
});
