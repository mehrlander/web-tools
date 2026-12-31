// pages/gist-editor.html: a gist is never written with another's text or half of its
// own, words typed there are not dropped unasked, a new gist starts empty and private,
// and what GitHub refused is said.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/gist-editor.html' });
const said = [], asked = [];
let yes = true;
window.alert = globalThis.alert = (m) => said.push(m);
window.confirm = globalThis.confirm = (m) => { asked.push(m); return yes; };

const f = (content, more = {}) => ({ content, truncated: false, ...more });
// Two private gists, each with one revision before the last, and what is sent to them.
function store(answers = {}) {
  const gists = {
    mine: { id: 'mine', description: 'Diary', history: [{ version: 'm2' }, { version: 'm1' }], files: { 'diary.md': f('private words') } },
    other: { id: 'other', description: 'Other', history: [{ version: 'o2' }], files: { 'other.md': f('other words') } },
  };
  const sent = [], comments = { mine: [], other: [] };
  const gh = fakeGH({ answers: {
    ...answers,
    '/gists': () => Object.values(gists),
    '/gists/mine/m1': () => ({ ...gists.mine, files: { 'diary.md': f('old words') } }),
    '/gists/*': ({ path }) => gists[path.split('/').pop()],
    '/gists/*/comments': ({ path }) => comments[path.split('/').at(-2)],
    'POST /gists': ({ body }) => {
      sent.push(['POST', body]);
      return gists.made = { id: 'made', history: [], description: body.description, files: Object.fromEntries(Object.entries(body.files).map(([n, x]) => [n, f(x.content)])) };
    },
    'PATCH /gists/*': ({ path, body }) => {
      const id = path.split('/').pop();
      sent.push([id, body.files]);
      const files = { ...gists[id].files };
      for (const [n, x] of Object.entries(body.files)) { delete files[n]; files[x.filename || n] = f(x.content); }
      return gists[id] = { ...gists[id], files };
    },
    'POST /gists/*/comments': ({ path, body }) => { const c = { id: comments.mine.length + 1, body: body.body, created_at: 0 }; comments[path.split('/').at(-2)].push(c); return c; },
    ...answers,   // the case's own, and asked first
  } });
  // hold('/gists/other') makes that request wait until it is let go.
  const hold = (end, method = 'GET') => {
    let go; const wait = new Promise((r) => { go = r; }), send = gh.GH.prototype._send;
    gh.GH.prototype._send = async function (url, p, m, init) { if (m === method && url.split('?')[0].endsWith(end)) await wait; return send.call(this, url, p, m, init); };
    return go;
  };
  return { gh, gists, sent, comments, hold };
}
async function open(s) {
  said.length = asked.length = 0; yes = true;
  const p = await openPage(window, 'gist-editor.html', { gh: s.gh });
  const d = p.data();
  return { p, d, menu: () => p.root.querySelector('select[aria-label=Gist]').value, text: () => p.root.querySelector('textarea[placeholder^=Code]').value };
}
const ready = async (s) => { const o = await open(s); await until(() => o.d.listed, 'the first gist'); return o; };

test('New Gist then Save sends nothing of the open gist, and asks for a name', async () => {
  const s = store(), { p, d, text, menu } = await ready(s);
  assert.equal(p.root.querySelector('select[aria-label=Gist]').disabled, false);
  await p.tap('New Gist');
  await p.tap('Save');
  assert.deepEqual([s.sent, said], [[], ['Needs a filename.']]);
  Object.assign(d.file, { name: 'a.md', content: 'new words' });
  await d.save();
  assert.deepEqual(s.sent, [['POST', { description: '', public: false, files: { 'a.md': { content: 'new words' } } }]]);
  await tick();
  assert.deepEqual([text(), menu(), d.gist.id], ['new words', 'made', 'made'], 'the new gist is the one open');
  d.toggleNew();
  assert.equal(d.file.content, '', 'the next new gist starts empty');
});

test('Cancel brings the open gist back, and New Gist the words begun', async () => {
  const s = store(), { d } = await ready(s);
  d.file.content = 'private words, edited';
  d.toggleNew();
  Object.assign(d.file, { name: 'a.md', content: 'begun' });
  d.toggleNew();
  assert.deepEqual([d.isNew, d.file.name, d.file.content], [false, 'diary.md', 'private words, edited']);
  await d.save();
  assert.deepEqual(s.sent[0], ['mine', { 'diary.md': { content: 'private words, edited' } }]);
  d.toggleNew();
  assert.equal(d.file.content, 'begun');
  d.toggleNew();
  d.file.content = 'not saved yet';
  d.toggleNew();
  await d.save();
  assert.equal(d.file.content, 'not saved yet', 'a new gist saved does not put the open one\'s words away');
});

test('a gist that arrives while a new one is being written does not replace the new one', async () => {
  const s = store(), go = s.hold('/gists/mine'), { d } = await open(s);
  d.toggleNew();
  Object.assign(d.file, { name: 'a.md', content: 'begun' });
  go();
  await until(() => d.gist, 'the gist');
  assert.equal(d.file.content, 'begun');
  d.toggleNew();
  assert.equal(d.file.content, 'private words');
});

test('an old revision that answers after another gist was picked is dropped', async () => {
  const s = store(), { d, text, menu } = await ready(s), go = s.hold('/gists/mine/m1');
  const late = d.loadSha('m1');
  await d.load('other');
  go();
  await late;
  await tick();
  assert.deepEqual([text(), menu()], ['other words', 'other']);
  await d.save();
  assert.deepEqual(s.sent, [['other', { 'other.md': { content: 'other words' } }]]);
});

test('a gist that cannot be read leaves the menu, the text and Save on the one before, and says why', async () => {
  const s = store({ '/gists/other': 500 }), { d, p, text, menu } = await ready(s);
  await d.load('other');
  await tick();
  assert.deepEqual([text(), menu(), d.gist.id], ['private words', 'mine', 'mine']);
  assert.ok(p.shows('The gist could not be opened: GitHub had a fault of its own (500)') && p.button('Try again'));
});

test('typed words are asked about before another gist or a revision takes their place', async () => {
  const s = store(), { d, menu, text } = await ready(s);
  d.file.content = 'typed';
  yes = false;
  await d.load('other');
  await d.loadSha('m1');
  await tick();
  assert.deepEqual([asked.length, text(), menu(), d.gist.id], [2, 'typed', 'mine', 'mine']);
  yes = true;
  await d.load('other');
  assert.equal(d.file.content, 'other words');
});

test('a save GitHub refuses keeps the words and says why, and what is typed during a save stays', async () => {
  const s = store({ 'PATCH /gists/*': 422 }), { d, p } = await ready(s);
  d.file.content = 'typed';
  await d.save();
  await tick();
  assert.equal(d.file.content, 'typed');
  assert.ok(p.shows('Not saved: Unprocessable Entity (422)'));

  const s2 = store(), o = await ready(s2), go = s2.hold('/gists/mine', 'PATCH');
  o.d.file.content = 'sent';
  const saving = o.d.save();
  await tick();
  o.d.file.content = 'sent, and more';
  go();
  await saving;
  assert.deepEqual([s2.gists.mine.files['diary.md'].content, o.d.file.content, o.d.edited(o.d.file)], ['sent', 'sent, and more', true]);
});

test('a file that came cut short is not saved over the whole', async () => {
  const s = store();
  s.gists.mine.files = { 'big.csv': f('the first part', { truncated: true }) };
  const { p } = await ready(s);
  assert.ok(p.shows('Only the first part of this file is here'));
  assert.equal(p.button('Save').disabled, true);
});

test('every file of a gist can be read and edited, and one save sends the edited ones', async () => {
  const s = store();
  s.gists.mine.files = { 'a.md': f('A'), 'b.md': f('B'), 'c.md': f('C') };
  const { d, p } = await ready(s);
  await until(() => p.shows('1 of 3: a.md'), 'the menu of files');
  d.at = 1; d.file.content = 'B2';
  d.at = 2; d.file.name = 'd.md';
  await d.save();
  assert.deepEqual(s.sent, [['mine', { 'b.md': { content: 'B2' }, 'c.md': { filename: 'd.md', content: 'C' } }]]);
  assert.deepEqual([d.file.orig, d.files.some(d.edited)], ['d.md', false]);
});

test('a list that cannot be read is said and can be read again', async () => {
  let down = true;
  const s = store({ '/gists': () => down ? 500 : [{ id: 'mine', files: {} }] }), { d, p } = await open(s);
  await p.says('The list of gists could not be read');
  assert.equal(p.button('Save').disabled, true);
  down = false;
  await p.tap('Try again');
  await until(() => d.listed, 'the list');
  assert.equal(d.file.content, 'private words');
});

test('two taps on Post send one comment, and a refused one stays in the box', async () => {
  const s = store(), { d, p } = await ready(s), go = s.hold('/gists/mine/comments', 'POST');
  d.newComment = 'hello';
  await tick();
  p.button('Post').click();
  await tick();
  p.button('Post').click();
  go();
  await until(() => d.comments.length, 'the comment');
  assert.deepEqual([s.comments.mine.length, d.newComment], [1, '']);

  const no = await ready(store({ 'POST /gists/*/comments': 500 }));
  no.d.newComment = 'hello';
  await no.d.addComment();
  await tick();
  assert.ok(no.d.newComment === 'hello' && no.p.shows('The comment was not posted'));
});

test('Copy says whether the browser took it', async () => {
  const { p } = await ready(store());
  for (const [answer, word] of [[true, 'Copied'], [false, 'Not copied']]) {
    window.copy.text = async () => answer;
    p.button('Cop').click();
    await p.says(word);
  }
});
