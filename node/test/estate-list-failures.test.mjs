// alpineComponents/lists-view.js when GitHub refuses, answers that the file
// changed, or does not answer. Nothing typed into a list may be lost, saved over
// something newer, or said to be saved when it was not; and what could not be
// read is said, not shown as none.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, readerSees, runLib, startAlpine, tapUndo, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const REG = 'me/reg', HUB = 'me/tools', TODO = REG + ':lists/to-do.json';
let put;   // what the next PUTs answer: a status, or a function of the request
const gh = fakeGH({
  files: { 'state/list-names.json': 404, 'state/session-topics.json': 404, 'errands/requests': 404, 'errands/claims': 404, 'errands/results': 404 },
  answers: { 'PUT contents/**': (r) => typeof put === 'function' ? put(r) : put, 'commits': [], '/user': { login: 'me' } },
});
const { window } = makeWindow();
Object.assign(window, { GH: gh.GH, TOKEN: 't', gh: { load: async () => {} } });
window.__app = { REGISTRY_REPO: REG, DEFAULT_REPO: HUB, _authState: 'auth', view: 'lists', tab: 'lists', listsTab: 'to-do', hasToken: () => true,
  goListsTab(k) { this.listsTab = k; } };
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/repo-address.js', 'lib/kits/notes.js', 'lib/kits/errands.js',
  'lib/kits/repo-sessions-cache.js', 'lib/kits/last-write.js', 'lib/kits/lists.js', 'lib/alpineComponents/lists-view.js']);
window.__app = Alpine.reactive(window.__app);
const item = (id, text, more) => ({ id, text, created_at: '2026-12-01T00:00:00Z', ...more });
const inFile = (path) => { const v = gh.files[path]; return (typeof v === 'string' ? JSON.parse(v) : v).items; };
const toasts = () => [...Alpine.store('toasts')].map((t) => t.msg);

async function lists(files, tab = 'to-do') {
  put = undefined;
  for (const k of Object.keys(gh.files)) if (/lists\//.test(k)) delete gh.files[k];
  Object.assign(gh.files, files);
  Alpine.store('toasts').splice(0);
  window.__app.listsTab = tab;
  const m = await mount(window, '<div x-data="{ tab: \'lists\', hasToken: () => true }"><div x-data="listsView()"></div></div>');
  const el = m.el.firstElementChild, data = Alpine.$data(el);
  await until(() => !data.todoLoading && !data.snagLoading && !data.pinLoading && !data.jotLoading && !data.createdLoading && !data.pingLoading && !data.noteLoading, 'the lists');
  return { data, el, done: m.done };
}

test('two saves that are refused take back their own rows, and the words go back in the box', async () => {
  const { data, done } = await lists({ [TODO]: { items: [item('a', 'kept')] } });
  let refuse;
  const held = new Promise((r) => { refuse = r; });
  put = async () => { await held; return 403; };
  data.todoDraft = 'one'; const first = data.addTodo();
  await until(() => data.todoItems.length === 2, 'the row to show at once');
  data.todoDraft = 'two'; const second = data.addTodo();
  await until(() => data.todoItems.length === 3, 'both rows');
  data.todoDraft = 'typed since';
  refuse();
  await first; await second;
  assert.deepEqual([...data.todoItems.map((x) => x.text)], ['kept']);
  assert.equal(data.todoDraft, 'two one typed since');
  assert.equal(toasts().filter((t) => /^To-do save failed: .*403/.test(t)).length, 2);
  done();
});

test('a save that lands and is not answered is one row, and is not called a failure', async () => {
  const { data, done } = await lists({ [TODO]: { items: [] } });
  put = (r) => { gh.files[TODO] = Buffer.from(r.body.content, 'base64').toString(); return 0; };
  data.todoDraft = 'only once';
  await data.addTodo();
  assert.deepEqual(inFile(TODO).map((x) => x.text), ['only once']);
  assert.deepEqual([data.todoItems.length, data.todoDraft, toasts().join()], [1, '', '']);
  done();
});

test('an open list takes what another page changed, and a closed one does not', async () => {
  const { data, el, done } = await lists({ [TODO]: { items: [item('a', 'first')] } });
  const changed = () => window.document.dispatchEvent(new window.CustomEvent('web-tools:configs-refreshed'));
  gh.files[TODO] = { items: [item('a', 'first'), item('b', 'second')] };
  changed();
  await until(() => /second/.test(readerSees(el)), 'the new row');
  window.dispatchEvent(new window.CustomEvent('notes:changed', { detail: { repo: REG, notes: [{ id: 'n1' }] } }));
  window.dispatchEvent(new window.CustomEvent('notes:changed', { detail: { repo: 'me/other', notes: [] } }));
  assert.deepEqual([...data.noteItems].map((n) => n.id), ['n1'], 'its own repository\'s notes alone');
  done();
  const next = await lists({ [TODO]: { items: [item('a', 'first')] } });
  gh.files[TODO] = { items: [item('c', 'third')] };
  changed();
  await until(() => /third/.test(readerSees(next.el)), 'the row in the list that is open');
  assert.deepEqual([...data.todoItems].map((x) => x.text), ['first', 'second'], 'the closed list is as it was');
  next.done();
});

test('a save that meets a newer file keeps both', async () => {
  const { data, done } = await lists({ [TODO]: { items: [item('a', 'mine')] } });
  put = () => { put = undefined; gh.files[TODO] = { items: [item('a', 'mine'), item('b', 'from a session')] }; return 409; };
  await data.toggleTodo(data.todoItems[0]);
  assert.deepEqual(inFile(TODO).map((x) => [x.text, !!x.done]), [['mine', true], ['from a session', false]]);
  assert.equal(data.todoItems.length, 2);
  done();
});

test('an edit writes only what was changed, and is not saved over words written elsewhere', async () => {
  const SNAG = REG + ':lists/snag.json';
  const { data, done } = await lists({ [SNAG]: { items: [item('s', 'old title', { note: 'old note', seen: ['2026-12-01'] })] } }, 'snag');
  gh.files[SNAG] = { items: [item('s', 'old title', { note: 'a longer note', seen: ['2026-12-01', '2026-12-02'] })] };
  data.startEdit(data.SNAG_PATH, data.snagItems[0]);
  data.editDraft = 'my title';
  await data.commitEdit(data.snagItems[0]);
  assert.deepEqual([inFile(SNAG)[0].text, inFile(SNAG)[0].note, inFile(SNAG)[0].seen.length], ['my title', 'a longer note', 2]);
  await tapUndo(Alpine, gh.writes);
  assert.deepEqual([inFile(SNAG)[0].text, inFile(SNAG)[0].note], ['old title', 'a longer note'], 'the undo puts back that field alone');

  gh.files[SNAG] = { items: [item('s', 'their title')] };
  data.startEdit(data.SNAG_PATH, data.snagItems[0]);
  data.editDraft = 'my other title';
  await data.commitEdit(data.snagItems[0]);
  assert.equal(inFile(SNAG)[0].text, 'their title');
  assert.match(toasts().at(-1), /its text was changed elsewhere, to "their title"/);
  assert.deepEqual([data.editId, data.editDraft, data.snagItems[0].text], ['s', 'my other title', 'their title'], 'the form is open on the words typed, over the list as it is now');
  await data.commitEdit(data.snagItems[0]);
  assert.equal(inFile(SNAG)[0].text, 'my other title', 'saved again, knowingly');
  done();
});

test('an edit that is refused is opened again on what was typed, there or when its item is next edited', async () => {
  const { data, done } = await lists({ [TODO]: { items: [item('a', 'first'), item('b', 'second')] } });
  put = 500;
  data.startEdit(data.TODO_PATH, data.todoItems[0]);
  data.editDraft = 'first, longer';
  await data.commitEdit(data.todoItems[0]);
  assert.deepEqual([data.editId, data.editDraft, data.todoItems[0].text], ['a', 'first, longer', 'first']);
  data.startEdit(data.TODO_PATH, data.todoItems[1]);
  await until(() => toasts().length === 2, 'the save made on moving on to be refused too');
  assert.equal(data.editId, 'b', 'the reader is not pulled back');
  put = undefined;
  data.startEdit(data.TODO_PATH, data.todoItems[0]);
  assert.equal(data.editDraft, 'first, longer');
  data.cancelEdit();
  data.startEdit(data.TODO_PATH, data.todoItems[0]);
  assert.equal(data.editDraft, 'first', 'until it is discarded');
  data.cancelEdit();
  done();
});

test('an edit of an item deleted elsewhere brings it back; an undo that is refused is offered again', async () => {
  const { data, done } = await lists({ [TODO]: { items: [item('a', 'first')] } });
  gh.files[TODO] = { items: [] };
  data.startEdit(data.TODO_PATH, data.todoItems[0]);
  data.editDraft = 'still wanted';
  await data.commitEdit(data.todoItems[0]);
  assert.deepEqual(inFile(TODO).map((x) => [x.id, x.text]), [['a', 'still wanted']]);
  await data.deleteItem(data.TODO_PATH, data.todoItems[0]);
  put = 403;
  [...Alpine.store('toasts')].at(-1).action.run();
  await until(() => toasts().filter((t) => /Deleted "still wanted"/.test(t)).length === 1 && /save failed/.test(toasts().join()), 'the offer again');
  put = undefined;
  await tapUndo(Alpine, gh.writes);
  assert.equal(inFile(TODO).length, 1);
  done();
});

test('a snag takes an id no snag in the file has, not only none on screen', async () => {
  const SNAG = REG + ':lists/snag.json';
  const { data, done } = await lists({ [SNAG]: { items: [] } }, 'snag');
  gh.files[SNAG] = { items: [item('the-hook-drops-its-output', 'theirs')] };
  data.snagDraft = 'The hook drops its output';
  await data.addSnag();
  assert.deepEqual(inFile(SNAG).map((x) => x.id), ['the-hook-drops-its-output', 'the-hook-drops-its-output-2']);
  assert.equal(data.snagOpen, 'the-hook-drops-its-output-2');
  done();
});

test('a pin with no title keeps the note typed for it', async () => {
  const PIN = REG + ':lists/pin.json';
  const { data, done } = await lists({ [PIN]: { items: [{ id: 'p', target: 'me/tools:docs/a.md' }] } }, 'pin');
  data.startEdit(data.PIN_PATH, data.pinItems[0]);
  data.editNote = 'why it is here';
  await data.commitEdit(data.pinItems[0]);
  assert.deepEqual(inFile(PIN), [{ id: 'p', target: 'me/tools:docs/a.md', note: 'why it is here' }]);
  done();
});

test('a new list may not take the name of one shown from the other repository', async () => {
  const PEEVES = HUB + ':lists/peeves.json';
  const { data, done } = await lists({ [PEEVES]: { title: 'Peeves', items: [item('P1', 'a peeve')] } });
  const n = gh.writes.length;
  data.createdNewTitle = 'Peeves';
  await data.createList();
  assert.equal(gh.writes.length, n);
  assert.match(toasts().at(-1), /List not created: the list Peeves in tools has that name/);
  assert.equal(data.createdLists.length, 1);
  done();
});

test('a due date is saved when its field is left, once, whatever was typed on the way', async () => {
  const { data, el, done } = await lists({ [TODO]: { items: [item('a', 'dated', { due: '2026-12-30' })] } });
  const box = await until(() => el.querySelector('input[type="date"]'), 'the date field');
  const n = gh.writes.length;
  for (const v of ['0002-01-15', '', '2027-01-15']) { box.dispatchEvent(new window.KeyboardEvent('keydown', { key: '5' })); box.value = v; box.dispatchEvent(new window.Event('change', { bubbles: true })); }
  assert.equal(gh.writes.length, n, 'nothing while it is being typed');
  box.dispatchEvent(new window.Event('blur'));
  await until(() => gh.writes.length > n, 'the save');
  assert.deepEqual([gh.writes.length - n, inFile(TODO)[0].due], [1, '2027-01-15']);
  done();
});

test('a date picked in the calendar is saved and shown at once, though the field keeps the focus', async (t) => {
  t.after(() => { delete window.BrowserKind; });
  const { el, done } = await lists({ [TODO]: { items: [item('a', 'dated')] } });
  const box = await until(() => [...el.querySelectorAll('input[type="date"]')].at(-1), 'the date in the row\'s menu');
  const pick = (v) => { box.dispatchEvent(new window.Event('pointerdown')); box.value = v; box.dispatchEvent(new window.Event('change', { bubbles: true })); };
  let n = gh.writes.length;
  pick('2027-01-15');
  await until(() => gh.writes.length > n, 'the save');
  assert.equal(inFile(TODO)[0].due, '2027-01-15');
  // An iPhone's wheels report each date they pass, and its picker leaves the field as it closes.
  window.BrowserKind = { detect: () => ({ os: 'iPhone' }) };
  n = gh.writes.length;
  pick('2027-02-15'); pick('2027-03-15');
  await tick(5);
  assert.equal(gh.writes.length, n);
  box.dispatchEvent(new window.Event('blur'));
  await until(() => gh.writes.length > n, 'the save when it is left');
  assert.deepEqual([gh.writes.length - n, inFile(TODO)[0].due], [1, '2027-03-15']);
  done();
});

test('lists that could not be read are not called empty, and rows already shown stay', async () => {
  const { data, el, done } = await lists({});
  for (const [tab, load, file, empty] of [['to-do', 'loadTodos', 'lists/to-do.json', 'Nothing on the list'], ['jot', 'loadJots', 'lists/jot.json', 'Nothing in the pile'],
    ['pin', 'loadPins', 'lists/pin.json', 'Nothing pinned'], ['snag', 'loadSnags', 'lists/snag.json', 'No snags yet'],
    ['ping', 'loadPings', 'errands/requests', 'No pings yet'], ['note', 'loadNotes', 'notes/notes.jsonl', 'No notes yet']]) {
    window.__app.listsTab = tab;
    await until(() => readerSees(el).includes(empty), tab + ' to be called empty, while it is');
    const key = tab === 'ping' ? file : REG + ':' + file, was = gh.files[key];
    gh.files[key] = 500;
    await data[load](...(tab === 'ping' ? [] : [data.regGH()]));
    await until(() => /Load failed: .*500/.test(readerSees(el)) && !readerSees(el).includes(empty), 'the failure on ' + tab + ', in place of ' + empty);
    if (was === undefined) delete gh.files[key]; else gh.files[key] = was;
  }
  gh.files[TODO] = { items: [item('a', 'here')] };
  await data.loadTodos(data.regGH());
  gh.files[TODO] = 500;
  await data.loadTodos(data.regGH());
  assert.deepEqual([data.todoItems.length, /500/.test(data.todoErr)], [1, true]);
  done();
});

test('a question to Gemini that cannot be read is counted, and a poll that fails polls again', async () => {
  const { data, el, done } = await lists({}, 'ping');
  Object.assign(gh.files, { 'errands/requests': undefined, 'errands/requests/daemon-2026-12-24-ping-aaaa.json': 500,
    'errands/requests/daemon-2026-12-25-ping-bbbb.json': { createdAt: '2026-12-25T00:00:00Z', run: { args: { prompt: 'Is it so?' } } } });
  delete gh.files['errands/requests'];
  await data.loadPings();
  assert.deepEqual([...data.pingItems.map((p) => [p.prompt, p.stage].join())], ['Is it so?,sent']);
  await until(() => /1 question could not be read/.test(readerSees(el)), 'the unread question');
  assert.ok(data.pingTimer, 'a poll is set');
  clearTimeout(data.pingTimer); data.pingTimer = null;
  gh.files['errands/claims'] = 500;
  await data.loadPings({ quiet: true });
  assert.ok(data.pingTimer, 'and set again after one that failed');
  assert.equal(data.pingItems.length, 1);
  for (const k of Object.keys(gh.files)) if (/^errands/.test(k)) delete gh.files[k];
  Object.assign(gh.files, { 'errands/requests': 404, 'errands/claims': 404, 'errands/results': 404 });
  done();
});

test('the daemon is not called quiet when what it leaves could not be read', async () => {
  const { data, el, done } = await lists({}, 'ping');
  await until(() => data.daemon.read, 'the first reading');
  assert.equal(data.daemonText, 'Daemon not heard from yet');
  gh.files['state/session-topics.json'] = 500;
  await data.loadDaemon(data.regGH());
  await until(() => /Could not read whether the daemon is running: GitHub had a fault of its own \(500\)\s*Check/.test(readerSees(el)), 'the reason, and Check beside it');
  assert.equal(data.daemonDot, '');
  gh.files['state/session-topics.json'] = 404;
  done();
});

test('a board whose kit does not load says so once and asks again when a tab is opened; a picture that fails can be asked for again', async () => {
  let asked = 0;
  window.gh.load = async (p) => { if (p === 'kits/board.js') { asked++; throw new Error('no kit'); } };
  const pic = 'lists/board/b1/1-a.png';
  const { data, el, done } = await lists({ [REG + ':lists/board.json']: { title: 'Board', items: [{ id: 'b1', title: 'A post', images: [pic], author: { name: 'me' }, created_at: '2026-12-01T00:00:00Z' }] } }, 'board');
  await until(() => /Load failed: no kit/.test(readerSees(el)), 'the failure');
  assert.equal(asked, 1);
  assert.doesNotMatch(readerSees(el), /No posts yet/);
  window.gh.load = async () => {};
  runLib(window, 'lib/kits/board.js');
  gh.files[REG + ':' + pic] = 500;
  window.__app.listsTab = 'jot';
  await until(() => data.boardKitReady, 'the kit');
  window.__app.listsTab = 'board';
  const again = await until(() => [...el.querySelectorAll('button')].find((b) => /Picture not read/.test(readerSees(b))), 'the picture that did not come');
  gh.files[REG + ':' + pic] = new Uint8Array([1, 2]);
  window.URL.createObjectURL = () => 'blob:pic';
  again.click();
  await until(() => el.querySelector('img[src="blob:pic"]'), 'the picture');
  done();
});

test('a link to a list item keeps the version the page runs', async () => {
  const { data, done } = await lists({ [REG + ':lists/snag.json']: { items: [item('s', 'a snag')] } }, 'note');
  const pill = data.aboutPill(REG + ':lists/snag.json#s');
  assert.equal(pill.href, 'https://mehrlander.github.io/web-tools/app/?view=lists&tab=snag');
  const refFor = window.GH.refFor;
  window.GH.refFor = () => 'claude/x';
  assert.equal(data.aboutPill(REG + ':lists/snag.json#s').href, 'https://mehrlander.github.io/web-tools/app/?use=claude/x&view=lists&tab=snag');
  window.GH.refFor = refFor;
  done();
});
