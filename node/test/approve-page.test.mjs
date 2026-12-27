// pages/approve.html, one request for a decision: what became of the verdict is
// said over the deck, one already given is shown and never written over, and a
// request that cannot be shown says why.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/approve.html' });
const AT = 'me/store:approvals/r1.request.json', VERDICT = 'me/store:approvals/r1.verdict.json', HASH = '#src=' + AT;
const REQUEST = { context: { id: 'r1', kind: 'documentation', reply_to: 'me/store:approvals', branch: 'b' }, items: [{ title: 'docs/a.md' }] };
let deck = null;
const open = (gh) => {
  deck = null;
  window.Annotate = { items: [], disable() {}, _addressText: () => '' };
  window.fileDeck = { open: (o) => (deck = { ...o, setSubheader(el) { this.sub = el; }, get deck() { return { onSlide: (cb) => { this.turn = cb; } }; } }) };
  return openPage(window, 'approve.html', { gh, hash: HASH, needs: ['kits/repo-address.js'], loads: Object.fromEntries(['swipe-deck', 'subject-channel', 'file-deck', 'cm6-merge', 'annotate'].map((k) => ['kits/' + k + '.js', null]).concat([['alpineComponents/file-review.js', null]])) });
};
const store = (files = {}) => fakeGH({ files: { [AT]: REQUEST, ...files } });
const button = () => deck.actions[0];
const said = (words) => until(() => deck?.sub?.textContent.includes(words), words);

test('an approval is recorded once, and is still shown when the deck is closed and at a reload', async () => {
  const gh = store();
  await open(gh);
  await until(() => deck, 'the deck');
  button().click();
  await said('Recorded as approved.');
  assert.equal(gh.writes[0].value.decision, 'approved');
  deck.onClose();
  await said('Recorded as approved.');
  assert.equal(button().disabled, true);
  await open(gh);
  await said('Recorded as approved.');
  button().click(); await tick();
  assert.equal(gh.writes.length, 1);
});

test('a refused save is said over the deck, and the button works again', async () => {
  const gh = store(), p = await open(gh);
  await until(() => deck, 'the deck');
  gh.answers['PUT contents/**'] = 403;
  button().click();
  await said('Not recorded: ');
  assert.equal(button().disabled, false);
  assert.equal(p.notes.at(-1).why, 'A verdict is not recorded');
  delete gh.answers['PUT contents/**'];
  button().click();
  await said('Recorded as approved.');
});

test('a verdict given elsewhere is not written over, and a commit that lands meanwhile is not taken for one', async () => {
  let gh = store();
  await open(gh);
  await until(() => deck, 'the deck'); await tick();
  gh.files[VERDICT] = { decision: 'approved-with-edits' };
  button().click();
  await said('Not recorded: a verdict given elsewhere is already there, approved-with-edits.');
  assert.deepEqual(gh.writes, []);
  gh = store();
  await open(gh);
  await until(() => deck, 'the deck'); await tick();
  let refused = 0;
  gh.answers['PUT contents/**'] = () => { if (!refused++) return 409; };
  button().click();
  await said('Recorded as approved.');
  assert.equal(gh.writes.length, 1);
});

test('a request that could not be read says why and is read again, and one with no files says so', async () => {
  const gh = store({ [AT]: 503 }), p = await open(gh);
  await p.says('The request could not be read: GitHub had a fault of its own (503)');
  gh.files[AT] = REQUEST;
  await p.tap('Try again');
  await until(() => deck, 'the deck');
  await (await open(store({ [AT]: { ...REQUEST, items: [] } }))).says('This request lists no files.');
});

test('a deck closed on a later file opens again on it', async () => {
  await open(store({ [AT]: { ...REQUEST, items: [{ title: 'docs/a.md' }, { title: 'docs/b.md' }] } }));
  await until(() => deck?.turn, 'the deck');
  deck.turn(1);
  deck.onClose();
  await until(() => deck.start === 1, 'the second file');
});
