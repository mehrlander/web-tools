// lib/kits/turn-view.js: the files one turn changed, each at the commit it stood
// at when the turn ended, and the note bar under them. Held here: a note GitHub
// refused stays a draft and says so; two views of a turn keep each other's
// drafts; a read that failed is said to have failed, and is read again when the
// file is chosen again; and a turn with only files that have no preview lists
// them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow();
runLib(window, 'lib/vanilla-bundle.js', 'lib/kits/repo-address.js');
const TO = '2026-11-01T11:00:00Z';
const doc = (path, x = {}) => ({ key: path, kind: 'doc', repo: 'widget', branch: 'main', path, ...x });
let refuse = null, turn = {};
const gh = fakeGH();
Object.assign(window, { TOKEN: 't', gh: { load: async () => {} }, GH: gh.GH,
  TurnViews: { of: (record, n) => ({ n, from: '2026-11-01T10:00:00Z', to: TO, other: [], files: [], ...turn }) },
  Notes: { load: async () => { if (refuse) throw refuse; return []; }, author: async () => 'me', make: (n) => ({ ...n, id: 'n1', at: TO }),
    append: async (g, notes) => { if (refuse) throw refuse; return notes; } } });
runLib(window, 'lib/kits/linked-swiper.js', 'lib/kits/turn-view.js');

let turns = 0;
const box = () => window.document.body.appendChild(window.document.createElement('div'));
const card = (t, o = {}) => {
  turn = t;
  const el = box();
  window.TurnView.card(el, { record: { short: 'ab12cd34' }, path: 'x', n: o.n || ++turns, store: 'me/private', start: 1, ...o });
  return el;
};
const said = (el) => el.querySelector('[role="status"]')?.textContent || '';
const button = (el, n) => el.querySelector('[data-' + n + ']');
const add = (el, text) => {
  const field = button(el, 'draft');
  field.value = text;
  field.dispatchEvent(new window.Event('input', { bubbles: true }));
  button(el, 'add').click();
};
const pin = (el) => el.querySelector('[data-at="turn-file"] span').textContent;
const listing = (...names) => ({ tree: names.map((path) => ({ path, type: 'blob' })) });
const answers = (o) => { for (const k of Object.keys(gh.answers)) delete gh.answers[k]; Object.assign(gh.answers, o, { 'git/trees/**': listing('a.md', 'p.html') }); };

test('a note that was not sent says so and stays a draft, and one that was sent says that', async () => {
  answers({ commits: [] });
  const el = card({ files: [doc('docs/a.md')] });
  add(el, 'Shorter, please');
  refuse = Object.assign(new Error('GitHub Error 403'), { status: 403 });
  button(el, 'send').click();
  await until(() => !/Sending/.test(said(el)) && !button(el, 'send').querySelector('.loading'), 'the send to end');
  assert.equal(said(el), 'Not sent: GitHub Error 403');
  assert.equal(button(el, 'send').textContent, 'Send 1');
  refuse = null;
  button(el, 'send').click();
  await until(() => button(el, 'send').textContent === 'Send', 'the draft to go');
  assert.equal(said(el), 'Sent 1 note.');
});

test('two views of a turn keep each other\'s drafts', () => {
  const t = { files: [doc('docs/a.md')] }, one = card(t, { n: 90 }), two = card(t, { n: 90 });
  add(one, 'From the first');
  add(two, 'From the second');
  assert.equal(button(two, 'send').textContent, 'Send 2');
  add(one, 'And again');
  assert.equal(button(one, 'send').textContent, 'Send 3');
});

test('a commit that could not be read is said to be unread, and is read again on a tap', async () => {
  answers({ commits: 500 });
  const el = card({ files: [doc('docs/b.md')] });
  await until(() => el.querySelector('[data-at="unread"]'), 'the failure to show');
  assert.match(el.querySelector('[data-at="unread"]').textContent, /Not read: GitHub had a fault of its own \(500\)/);
  assert.equal(pin(el), 'unread', 'and not the branch as it is now, which was never learned');
  answers({ commits: [{ sha: 'abcdef1234', commit: { committer: { date: '2026-11-01T10:30:00Z' } } }] });
  el.querySelector('[data-item="1"]').click();
  await until(() => el.querySelector('iframe'), 'the file to open');
  assert.equal(pin(el), 'abcdef1');
});

test('a file whose branch is gone opens at main, by the rules main shows it with', async () => {
  const asked = [];
  window.GuideRender = { pageTargets: (slug, ref, paths, showing) => { asked.push(ref + ' ' + JSON.stringify(showing)); return [{ url: 'https://example.com/' + paths[0] }]; } };
  answers({ commits: 404, 'git/trees/claude/gone:pages': 404 });
  gh.files['me/widget@main:.web-tools.json'] = { showing: { app: 'main rules' } };
  const el = card({ files: [doc('pages/p.html', { kind: 'page', branch: 'claude/gone' })] });
  await until(() => el.querySelector('iframe'), 'the page to open');
  assert.deepEqual(asked, ['main {"app":"main rules"}']);
  assert.equal(pin(el), 'now');
});

test('a page nothing gives an address to says so', async () => {
  window.GuideRender = { pageTargets: () => [] };
  const el = card({ files: [doc('pages/p.html', { kind: 'page' })] });
  await until(() => el.querySelector('[data-at="missing"]'), 'the line');
  assert.match(el.querySelector('[data-at="missing"]').textContent, /No address opens this page/);
});

test('a turn whose files have no preview lists them, on the full page as on the card', () => {
  turn = { other: [{ repo: 'widget', branch: 'main', path: 'node/tool.mjs' }] };
  const el = box();
  assert.equal(window.TurnView.mount(el, { record: { short: 'ab12cd34' }, path: 'x', n: 95, store: 'me/private' }).count, 1);
  assert.equal(el.querySelector('[data-at="other-files"] a').textContent, 'node/tool.mjs');
});

test('notes already sent that cannot be read are said to be missing', async () => {
  runLib(window, 'lib/kits/turn-view.js');   // a page that has not read the store yet
  answers({ commits: [] });
  refuse = Object.assign(new Error('x'), { status: 500 });
  const el = card({ files: [doc('docs/a.md')] });
  await until(() => said(el), 'the line');
  assert.match(said(el), /^Notes already sent are not shown: GitHub had a fault/);
  refuse = null;
});

test('notes already sent are shown on a page that has not loaded the notes kit', async (t) => {
  const { Notes } = window, { load } = window.gh;
  t.after(() => { window.Notes = Notes; window.gh.load = load; });
  delete window.Notes;
  const sent = { id: 'n9', at: TO, author: 'me', about: 'me/widget@main:docs/a.md', text: 'Sent before\n\nOn turn 96 of session ab12cd34 .' };
  window.gh.load = async (p) => { if (p === 'kits/notes.js') window.Notes = { ...Notes, load: async () => [sent] }; };
  runLib(window, 'lib/kits/turn-view.js');
  answers({ commits: [] });
  const el = card({ files: [doc('docs/a.md')] }, { n: 96 });
  await until(() => /Sent before/.test(el.textContent) || said(el), 'the notes');
  assert.equal(said(el), '');
});
