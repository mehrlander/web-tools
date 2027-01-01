// alpineComponents/inquiries.js as the app mounts it: the list beside the record,
// over a fake GitHub holding the records, their user calls and the sessions index.
// The list's grouping and its words are inquiries-grouping.test.mjs's.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, mount, readerSees, runLib, startAlpine, tick, until } from './bootstrap.mjs';
import { blobSha, fakeGH } from './fake-gh.mjs';
import { later } from './lists-github.mjs';
import { print, toData } from '../build/inquiry-data.mjs';

const record = (id, { status = 'open', program = 'content', body = '' } = {}) =>
  `---\nid: ${id}\ntitle: Title of ${id}\nstatus: ${status}\nprogram: ${program}\nopened: 2026-12-01\n---\n\n## Goal\n\nKnow about ${id}.\n${body}`;
const call = (id, more) => JSON.stringify({ schema: 'user-call/1', id, kind: 'decision', status: 'open', created: '2026-12-01T00:00:00Z', question: 'Question ' + id, options: ['Yes', 'No'], recommend: 'Yes', ...more });

const { window, problems } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
fakeLayout(window);
window.TOKEN = 'tkn';
window.CSS = globalThis.CSS = { escape: (x) => String(x).replace(/["\\]/g, '\\$&') };
const said = [];
window.__app = { hasToken: () => true, inquiriesItem: 'maps', inquiriesPicks: {}, setInquiriesGroup() {},
  setInquiriesItem(id) { this.inquiriesItem = id; said.push(id); }, setInquiriesPicks(p) { said.push(JSON.stringify(p)); } };
window.document.addEventListener('alpine:init', () => { window.__app = window.Alpine.reactive(window.__app); });
let down = null;
const calls = later();   // the store of calls, read after the records
const { GH, files } = fakeGH({ files: {
  'inquiries/maps.md': record('maps', { body: '\n## Questions\n\n1. **Which tiles?** The open one.\n2. **Which colors?** Settled.\n\nSee [the closed one](old.md) and [a call](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/c1-tiles.json).\n' }),
  'inquiries/speed.json': print(toData(record('speed', { program: 'domain', body: '\n## Questions\n\n1. **How fast?** The open one.\n' }))),   // one kept as data
  'inquiries/old.md': record('old', { status: 'closed' }),
  'user-calls/c1-tiles.json': call('c1-tiles', { inquiry_record: { id: 'maps', questions: [1] } }),
}, answers: { '/graphql': 404, 'git/trees/main:*': async (r) => {
  if (down != null) return down;
  const dir = r.path.slice('git/trees/main:'.length) + '/'; if (dir === 'user-calls/') await calls.wait;
  const at = Object.keys(files).filter((f) => f.startsWith(dir));
  return at.length ? { tree: at.map((f) => ({ path: f.slice(dir.length), type: 'blob', sha: blobSha(files[f]) })) } : 404;
} } });
window.GH = GH;
const shown = [];
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/repo-address.js', 'lib/kits/list-facets.js', 'lib/kits/pill-drag.js', 'lib/kits/panel-tip.js',
  'lib/kits/swipe-deck.js', 'lib/kits/notes.js', 'lib/kits/findings.js', 'lib/kits/last-write.js', 'lib/kits/user-calls.js', 'lib/kits/kept-files.js', 'lib/kits/inquiry-records.js', 'lib/kits/title-tip.js', 'lib/kits/drag-splitter.js', 'lib/kits/lists.js', 'lib/kits/linked-swiper.js', 'lib/alpineComponents/inquiries.js']);
// The record's own page has its own suite (inquiry-page.test.mjs); here it shows what it was handed.
Alpine.data('inquiryBrief', (o) => ({ opts: o, init() { shown.push(o.id); this.$el.innerHTML = '<div class="head" x-html="opts.headHtml"></div><div class="text"></div>'; this.$el.querySelector('.text').innerHTML = o.text.replace(/\[([^\]]*)\]\(([^)]*)\)/g, '<a href="$2">$1</a>'); } }));
const { el, data } = await mount(window, 'inquiries()');
const row = (id) => el.querySelector('[data-inq="' + id + '"]');
const listed = () => [...el.querySelectorAll('[data-inq]')].map((n) => n.dataset.inq);
const lists = (...ids) => until(() => listed().sort().join() === ids.join(), 'the list to hold ' + (ids.join() || 'nothing'));
const card = () => [...el.querySelectorAll('[data-calls-for]')].map((n) => n.dataset.callsFor);
await until(() => listed().length && !data.loading, 'the rows');

test('a card drawn before the calls are read has their count in its head once they are', async () => {
  const head = await until(() => el.querySelector('[data-calls-for="maps"] + div .head'), 'the card the address names');
  calls.go();
  const badge = await until(() => head.querySelector('.badge-warning'), 'the count');
  assert.equal(badge.textContent.trim(), '1');
  assert.match(badge.href, /user-calls\/c1-tiles\.json$/);
});

test('each row shows how its questions stand once its record is read, though nobody opens it', async () => {
  const said = (id) => row(id).querySelector('[data-row-card="questions"]')?.getAttribute('aria-label') || '';
  await until(() => /^1 question: 1 \w+/.test(said('speed')) && /^2 questions: /.test(said('maps')), 'the states in both rows');
});

test('an address opens its record, and picking a row opens that one and moves the address', async () => {
  assert.deepEqual(problems, []);
  assert.deepEqual(listed().sort(), ['maps', 'speed'], 'a closed record waits behind the Status pill');
  await until(() => card().includes('maps'), 'the record the address names');
  row('speed').click();
  await until(() => card().includes('speed'), 'the row picked');
  assert.equal(said.at(-1), 'speed');
  assert.equal(row('speed').getAttribute('aria-selected'), 'true');
});

test('the search box keeps the records that hold every word, and says when none does', async () => {
  const box = el.querySelector('input[type=search]');
  const type = async (words) => { box.value = words; box.dispatchEvent(new window.Event('input', { bubbles: true })); };
  await type('which TILES');
  await lists('maps');
  assert.equal(box.dataset.findCount, '1');
  await type('nothing like it');
  await lists();
  assert.match(readerSees(el.querySelector('[data-part="detail"]')), /No record matches/);
  await type('');
  await lists('maps', 'speed');
});

test('a row\'s question dots open the questions with their states, and leave the row unpicked', async () => {
  await until(() => /Which tiles|open/.test(row('maps').querySelector('[data-row-card="questions"]')?.getAttribute('aria-label') || ''), 'the states');
  const was = data.sel, dots = row('maps').querySelector('[data-row-card="questions"]');
  const panel = () => { const p = window.document.querySelector('[data-row-card-panel]'); return p && !p.hidden ? p : null; };
  dots.click();
  assert.match(readerSees(panel()), /2[\s\S]*questions[\s\S]*Which tiles\?[\s\S]*Which colors\?/);
  assert.equal(data.sel, was);
  row('maps').querySelector('[data-row-card="calls"]').click();
  assert.match(readerSees(panel()), /1[\s\S]*open call[\s\S]*Question c1-tiles[\s\S]*Yes/, 'one card at a time');
  row('maps').querySelector('[data-row-card="calls"]').click();
  assert.equal(panel(), null, 'the same mark closes it');
  dots.click();
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(panel(), null, 'and so does Escape');
});

test('the Status pill\'s card takes records in and out, and puts the default back', async () => {
  const v = () => data.facetValues('status');
  v().onAll();
  await lists('maps', 'old', 'speed');
  assert.match(said.at(-1), /"status":"all"/);
  v().onOnly('closed');
  await lists('old');
  v().onNone();
  await lists();
  v().onReset();
  await lists('maps', 'speed');
  assert.match(said.at(-1), /"status":""/);
});

test('a pill dropped on the list groups it, and dropped off it ungroups', async () => {
  const heads = () => [...new Set([...el.querySelectorAll('[data-group-head]')].map((h) => h.dataset.groupHead))];
  assert.deepEqual(heads(), ['status']);
  data.dropPill({ key: 'program', from: 'row', zone: 'list' });
  await until(() => heads().join() === 'status,program', 'both groups');
  data.dropPill({ key: 'program', from: 'group', zone: '' });
  await until(() => heads().join() === 'status', 'the one group');
});

test('a record carries its open calls above its text, and a link to a hidden record brings that one into the list', async () => {
  row('maps').click();
  const box = await until(() => el.querySelector('[data-calls-for="maps"]')?.parentElement, 'the card');
  const line = box.querySelector('[data-call="c1-tiles"]');
  assert.match(readerSees(line), /Question c1-tiles[\s\S]*Yes/);
  assert.match(line.href, /user-call\.html#src=mehrlander\/web-tools-private:user-calls\/c1-tiles\.json$/);
  box.querySelector('a[href="old.md"]').click();
  await until(() => card().includes('old'), 'the closed record');
  assert.ok(listed().includes('old'), 'though the pill hid it');
  assert.equal(said.at(-1), 'old');
});

test('a refresh that fails keeps the records and says so, and the next good one takes it away', async () => {
  const unread = () => { const p = el.querySelector('[data-inquiries-unread]'); return p.style.display === 'none' ? 'nothing' : p.textContent; };
  const was = listed();
  down = 403;
  await data.load(true);
  await until(() => /^Could not refresh: .*403/.test(unread()), 'the reason');
  assert.deepEqual(listed(), was);
  down = null;
  await data.load(true);
  await until(() => unread() === 'nothing', 'the reason gone');
});

test('a signed-out arrival offers the token form in place and a save restores the list', async () => {
  runLib(window, 'lib/kits/fab-token.js');
  const token = 'ghp_' + 'x'.repeat(36);
  window.ghAuth = {
    resolve: () => window.TOKEN,
    looksLikeToken: value => value === token,
    save(value) {
      window.TOKEN = value;
      window.dispatchEvent(new window.Event('web-tools:token-changed'));
      return value;
    },
  };
  window.io = { pasteItems: async () => [] };
  window.__app.view = 'inquiries';
  window.TOKEN = '';
  await data.load();
  const form = await until(() => el.querySelector('[data-inquiries-sign-in]'), 'inline sign-in');
  const field = form.querySelector('input[type=password]');
  assert.ok(form.querySelector('[data-fab-create-token]'));
  assert.equal(data.err, '');
  const submit = value => {
    field.value = value;
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
    form.querySelector('button.btn-primary').click();
  };
  submit('not a token');
  await until(() => form.querySelector('[role=alert]').textContent.includes('does not look'), 'the validation message');
  assert.equal(window.GH.token(), '');
  // The app refreshes the current view on this event.
  window.addEventListener('web-tools:token-changed', () => data.load(true), { once: true });
  submit(token);
  await until(() => listed().length && !el.querySelector('[data-inquiries-sign-in]'), 'records in place of the form');
  assert.deepEqual(problems, []);
});
