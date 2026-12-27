// pages/links.html, the board of bookmarks: what a person typed there is never
// counted as saved when it was not, never dropped, and never put over what
// another device saved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { marked } from 'marked';
import createDOMPurify from 'dompurify';
import { makeWindow, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/links.html' });
const AT = 'mehrlander/home:links/board.json', NOTES = 'mehrlander/home:links/a.md';
const board = (...titles) => ({ areas: [{ id: 'a1', label: 'Area', dossier: 'links/a.md', items: titles.map((t) => ({ id: 'i' + t, title: t, kind: 'link', url: 'https://example.com/' + t })) }] });
const store = (files = { [AT]: board('One', 'Two'), [NOTES]: 'The notes.' }) => fakeGH({ files: { ...files } });
const open = (gh, o) => openPage(window, 'links.html', { gh, ...o });
const items = (gh) => JSON.parse(typeof gh.files[AT] === 'string' ? gh.files[AT] : JSON.stringify(gh.files[AT])).areas[0].items;
const titles = (gh) => items(gh).map((i) => i.title);
const shown = (d) => [...d.board.areas[0].items].map((i) => i.title).join();
const fresh = () => window.localStorage.clear();
// A save that waits until it is let go.
function held(gh) {
  let go; const wait = new Promise((r) => { go = r; }), save = gh.GH.prototype._send;
  gh.GH.prototype._send = async function (url, p, method, init) { if (method === 'PUT') await wait; return save.call(this, url, p, method, init); };
  return go;
}

test('a word typed while a save is under way stays, and is saved by the next one', async () => {
  fresh();
  const gh = store(), p = await open(gh), d = p.data();
  for (const [edit, saved] of [[(v) => { d.board.areas[0].items[1].title = v; }, () => titles(gh)[1]],
    [(v) => { d.dossiers['links/a.md'].text = v; }, () => gh.files[NOTES]]]) {
    if (!d.open) await d.toggleDossier(d.board.areas[0]);
    d.editing = true;
    edit('Sent');
    const go = held(gh), saving = d.commit();
    await tick();
    edit('Typed during the save');
    go();
    await saving;
    assert.deepEqual([saved(), d.dirty, d.editing], ['Sent', true, true]);
    await d.commit();
    assert.deepEqual([saved(), d.dirty, d.editing], ['Typed during the save', false, false]);
    await until(() => !p.button('commit'), 'the bar to go');
  }
});

test('an entry shows its note, is marked with its copy in the rail, and an area\'s notes keep their headings and lists', async () => {
  fresh();
  const b = board('One'); Object.assign(b.areas[0].items[0], { note: 'What it is for', rail: true });
  const p = await open(store({ [AT]: b, [NOTES]: '# Top\n\n## Costs\n\n- first' })), d = p.data();
  await p.says('What it is for');
  d.hot = 'iOne';
  await until(() => [...window.document.querySelectorAll('span.underline')].filter((e) => e.textContent === 'One').length === 2, 'both copies marked');
  assert.match(d.render('# Top\n\n## Costs\n\n- first'), /## Costs\n\n- first/, 'as written until the parser is here');
  Object.assign(window, { marked, DOMPurify: createDOMPurify(window) });
  d.toggleDossier(d.board.areas[0]);
  await until(() => d.drawn, 'the parser');
  assert.match(d.render('# Top\n\n## Costs\n\n- first'), /^<h2[^>]*>Costs<\/h2>\s*<ul>/);
  assert.match(d.render('[x](https://github.com/a/b/blob/main/c.md)'), /<a href="https:\/\/github\.com\/a\/b\/blob\/main\/c\.md" target="_blank"/, 'a link opens beside the board');
});

test('what another device saved since the page was read stays, beside this one\'s edits', async () => {
  fresh();
  const gh = store(), d = (await open(gh)).data();
  d.board.areas[0].items[0].note = 'mine';
  d.board.areas[0].items.push({ id: 'new', title: 'Mine', kind: 'link', url: 'https://example.com/m' });
  const theirs = board('One', 'Two', 'Theirs');
  theirs.areas[0].items[0].title = 'One, renamed there';
  gh.files[AT] = theirs;
  await d.commit();
  assert.equal(d.commitError, '');
  assert.equal(titles(gh).join(), 'One, renamed there,Two,Theirs,Mine');
  assert.equal(items(gh)[0].note, 'mine');
  assert.equal(shown(d), titles(gh).join(), 'and the page shows what was saved');
});

test('an entry removed here goes, and one removed elsewhere does not come back', async () => {
  fresh();
  const gh = store({ [AT]: board('One', 'Two', 'Three') }), d = (await open(gh)).data();
  d.remove(d.board.areas[0], d.board.areas[0].items[0]);
  gh.files[AT] = board('One', 'Two');
  await d.commit();
  assert.deepEqual(titles(gh), ['Two']);
});

test('notes changed on GitHub meanwhile are not written over, and the words stay in the box', async () => {
  fresh();
  const gh = store(), p = await open(gh), d = p.data();
  await d.toggleDossier(d.board.areas[0]);
  d.dossiers['links/a.md'].text = 'My notes.';
  gh.files[NOTES] = 'Written elsewhere.';
  await d.commit();
  await tick();
  assert.equal(gh.files[NOTES], 'Written elsewhere.');
  assert.equal(d.dossiers['links/a.md'].text, 'My notes.');
  await p.says('was changed on GitHub after it was read here');
  assert.equal(p.notes.length, 1);
});

test('edits not committed are there again after a reload, over the board as it is then', async () => {
  fresh();
  const gh = store(), d = (await open(gh)).data();
  await d.toggleDossier(d.board.areas[0]);
  d.board.areas[0].items[0].title = 'Edited';
  d.dossiers['links/a.md'].text = 'Edited notes.';
  await tick();
  gh.files[AT] = board('One', 'Two', 'Theirs');
  const again = (await open(gh)).data();
  assert.equal(shown(again), 'Edited,Two,Theirs');
  assert.deepEqual([again.dirty, again.dossiers['links/a.md'].text], [true, 'Edited notes.']);
  await again.commit();
  await tick();
  assert.deepEqual([titles(gh), gh.files[NOTES]], [['Edited', 'Two', 'Theirs'], 'Edited notes.']);
  assert.equal((await open(gh)).data().dirty, false, 'and nothing is kept once it is saved');
});

test('Discard asks first, and then goes back to the board as it is on GitHub', async () => {
  fresh();
  const gh = store(), p = await open(gh), d = p.data();
  d.board.areas[0].items[0].title = 'Edited';
  await tick();
  await p.tap('discard');
  assert.equal(d.board.areas[0].items[0].title, 'Edited');
  await p.tap('discard all edits?');
  assert.deepEqual([d.board.areas[0].items[0].title, d.dirty], ['One', false]);
  assert.equal((await open(gh)).data().dirty, false);
});

test('a board and notes that could not be read say so, are recorded, and are read again at a tap', async () => {
  fresh();
  const gh = store({ [AT]: 500, [NOTES]: 503 }), p = await open(gh), d = p.data();
  await p.says('could not be read: GitHub had a fault of its own (500)');
  assert.deepEqual(p.notes.map((n) => n.why), ['The board is not shown']);
  gh.files[AT] = board('One');
  await p.tap('Try again');
  await p.says('One');
  await d.toggleDossier(d.board.areas[0]);
  await tick();
  await p.says('could not be read: GitHub had a fault of its own (503)');
  gh.files[NOTES] = 'The notes.';
  await p.tap('Try again');
  await p.says('The notes.');
});

test('no token asks for one, and a board GitHub does not show is not taken for an empty one', async () => {
  fresh();
  const gh = store({ [AT]: 404 }), none = await open(gh, { token: '' });
  assert.equal(none.prompts.length, 1);
  assert.deepEqual(gh.requests, []);
  const p = await open(gh), d = p.data();
  await p.says('is not there, or this token cannot see it');
  assert.equal(d.editing, false);
  delete gh.files[AT];
  await p.tap('Start a board');
  d.board.areas[0].label = 'First';
  await d.commit();
  assert.equal(gh.writes[0].value.areas[0].label, 'First');
});

test('entries with no id of their own are all drawn, and stay one entry over a save', async () => {
  fresh();
  const gh = store({ [AT]: { areas: [{ label: 'Area', items: [{ title: 'A', url: 'u' }, { title: 'B', url: 'v' }, { id: 'x', title: 'C' }, { id: 'x', title: 'D' }] }] } });
  const p = await open(gh), d = p.data();
  for (const t of 'ABCD') assert.ok(p.visible('[data-part="title"]').some((el) => el.textContent === t), t);
  assert.equal(d.dirty, false);
  d.board.areas[0].items[0].title = 'A2';
  await d.commit();
  assert.deepEqual(titles(gh), ['A2', 'B', 'C', 'D']);
});

test('a pinned snippet copies, as its row does', async () => {
  fresh();
  const one = board('One');
  one.areas[0].items.push({ id: 's', title: 'Snip', kind: 'snippet', url: 'javascript:1', rail: true });
  const p = await open(store({ [AT]: one })), copied = [];
  window.copy.text = async (t) => { copied.push(t); return true; };
  const pins = p.visible('button[aria-label="Snip"]');
  assert.equal(pins.length, 2);
  await p.tap(pins[0]);
  assert.deepEqual(copied, ['javascript:1']);
});
