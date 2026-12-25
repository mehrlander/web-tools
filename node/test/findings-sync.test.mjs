// Activity and the Tending view mounted on one page: a resolution or a
// reopening written in Tending reaches Activity's finding lines and card
// counts without a reload, through the notes kit's notes:changed event.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';

const ROOT = { id: 'nf', at: '2026-10-01T00:00:00Z', author: 'claude/tend', about: 'acme/widget@claude/env-check',
  text: 'An environment report never reached main',
  finding: { kind: 'unreached', subjects: ['acme/widget@claude/env-check'], why: 'w', next: 'Fold the facts in.' } };

const gh = fakeGH({ files: { 'me/registry:notes/notes.jsonl': JSON.stringify(ROOT) + '\n' },
  answers: { '/user': { login: 'mehrlander' }, '/user/repos': [], '': { default_branch: 'main', private: true } } });

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="es" x-data="estate()"></div><div x-data="reposView()"></div><div id="t" x-data="tending()"></div></body></html>`,
});
window.TOKEN = 'tkn';
window.GH = gh.GH;
window.__app = { REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'me/tools', quickLinks: [], hasToken: () => true,
                   _authState: 'auth', tendingTab: '', tendingItem: '', tendingRepo: '', goTending() {} };
const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js', 'lib/kits/branch-status.js', 'lib/kits/surface.js',
  'lib/kits/notes.js', 'lib/kits/findings.js',
  ...ESTATE_FILES, 'lib/alpineComponents/repos-view.js', 'lib/alpineComponents/repo-folders.js', 'lib/alpineComponents/tending.js',
]);
const activity = Alpine.$data(window.document.getElementById('es'));
await openEstateParts(activity);
// The Repos grid is its own component, mounted inside the estate.
const repos = await until(() => Alpine.$data(window.document.querySelector('[x-data^="reposView"]')), 'the Repos pane mounts');
const tending = Alpine.$data(window.document.getElementById('t'));
await until(() => !tending.loading && tending.notes.length, 'the notes load');
activity.activity = { 'acme/widget': { defaultBranch: 'main', openPRs: [], branchPRs: [], prReach: '',
  scan: { branches: [{ name: 'claude/env-check', group: 'active', date: '2026-09-08T15:33:21Z' }] } } };
activity.noteItems = window.Notes.parse(gh.files['me/registry:notes/notes.jsonl']);
const row = () => activity.allBranchRows.find(r => r.name === 'claude/env-check');

test('a resolution written in Tending leaves Activity\'s row and card at once', async () => {
  assert.equal(activity.rowFindings(row()).length, 1);
  assert.equal(repos.cardFindings('acme/widget'), 1);
  await tending.resolve(tending.findings.find(f => f.id === 'nf'));
  assert.equal(activity.rowFindings(row()).length, 0);
  await until(() => repos.cardFindings('acme/widget') === 0, 'the card follows');
});

test('a reopening written in Tending puts it back', async () => {
  await tending.reopen(tending.findings.find(f => f.id === 'nf'));
  assert.equal(activity.rowFindings(row()).length, 1);
  await until(() => repos.cardFindings('acme/widget') === 1, 'the card follows');
});
