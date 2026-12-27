// pages/branch.html, the page of one branch: an address or a base that could not
// be read is said, not taken for an address that names nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/branch.html' });
let deck = null;
const PR = { number: 7, title: 'x', state: 'open', head: { ref: 'claude/x', repo: { full_name: 'me/store' } }, base: { ref: 'trunk' }, body: '' };
const open = (gh, hash) => {
  deck = null;
  window.swipeDeck = { open: (o) => (deck = { ...o, sub: null, setSubheader(el) { this.sub = el; }, setLink() {} }) };
  return openPage(window, 'branch.html', { gh, hash, needs: ['kits/repo-address.js', 'kits/csv.js', 'kits/branch-status.js', 'kits/route-activity.js', 'kits/branch-brief.js'],
    loads: { 'kits/cm6-merge.js': null, 'alpineComponents/file-review.js': null, 'alpineComponents/branch-brief.js': null } });
};
const target = () => window.__branchTarget;

test('a pull request that could not be read is said above the form, and read again at a tap', async () => {
  const gh = fakeGH({ answers: { 'pulls/7': 503, '': { default_branch: 'trunk' } } });
  const p = await open(gh, '#gh=me/store&pr=7');
  await p.says('Pull request #7 of me/store could not be read: GitHub had a fault of its own (503)');
  assert.equal(deck, null);
  assert.equal(p.notes[0].why, 'The pull request in the address is not opened');
  gh.answers['pulls/7'] = PR;
  await p.tap('Try again');
  await until(() => deck, 'the branch');
  assert.deepEqual([target().branch, target().base], ['claude/x', 'trunk']);
});

test('a base that had to be guessed is said over the comparison', async () => {
  const p = await open(fakeGH({ answers: { '': 503 } }), '#gh=me/store@one');
  await until(() => deck?.sub, 'the line in the deck');
  assert.equal(target().base, 'main');
  assert.match(deck.sub.textContent, /^The default branch of me\/store could not be read, so this compares with main: /);
  assert.equal(p.notes[0].why, 'The branch is compared with main');
  await open(fakeGH({ answers: { '': { default_branch: 'trunk' } } }), '#gh=me/store@one');
  await until(() => deck, 'the branch');
  assert.deepEqual([target().base, deck.sub], ['trunk', null]);
});

test('Open says what the field lacks', async () => {
  const p = await open(fakeGH(), ''), box = p.visible('input')[0];
  const type = async (v) => { box.value = v; box.dispatchEvent(new window.Event('input', { bubbles: true })); await tick(); await p.tap('Open'); };
  await type('mehrlander/web-tools');
  await p.says('Which branch? Write mehrlander/web-tools@branch');
  await type('web-tools');
  await p.says('Not a branch. Write owner/repo@branch');
});
