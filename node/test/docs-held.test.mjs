// alpineComponents/docs-held.js — the Calls view's Docs list: one group per
// folder, the head speaking for the folder's staging branch, and a call held
// anywhere else marked "Not on its folder branch" and counted as flagged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine } from './bootstrap.mjs';

const call = (id, file, extra = {}) => ({ id, kind: 'documentation', open: true, file, base: 'main',
  question: 'Apply edits to ' + file + '?', created: '2026-11-30T09:00:00Z', edits: [{ from: 'a b', to: 'a b c' }], ...extra });
const CALLS = [
  call('c1', 'mehrlander/web-tools@claude/docs/docs.forms:docs/forms/README.md'),
  call('c2', 'mehrlander/web-tools@claude/docs-old-topic:docs/forms/kinds.md'),
  call('c3', 'mehrlander/web-tools@claude/docs/root:CLAUDE.md'),
  call('c4', 'mehrlander/web-tools@claude/some-feature:skills/x/SKILL.md'),
  call('c5', 'acme/other@claude/whatever:README.md'),
];
const ACTIVITY = { 'mehrlander/web-tools': {
  openPRs: [{ head: 'claude/docs/docs.forms', number: 12, draft: true, title: 'Docs held: docs/forms', aheadBy: 2, behindBy: 5, firstDate: '2026-11-30T08:00:00Z' },
            { head: 'claude/some-feature', number: 30, draft: false, title: 'A feature' }],
  branchPRs: [] } };

const { window } = makeWindow({ html: `<!doctype html><html><body><div id="d" x-data="docsHeld(window.cfg)"></div></body></html>` });
window.TOKEN = 'tkn';
window.cfg = { activity: () => ACTIVITY, registry: () => 'me/store' };
window.UserCalls = { list: async () => CALLS, href: (c) => 'page#' + c.id };
window.GH = class { static FRESH = {}; async get() { throw Object.assign(new Error('no'), { status: 404 }); } async req() { throw new Error('no'); } };
window.RepoAddress = { github: { pull: (r, n) => 'https://github.com/' + r + '/pull/' + n } };
const Alpine = await startAlpine(window, ['lib/alpine-bundle.js', 'lib/alpineComponents/docs-held.js']);
const el = window.document.getElementById('d');
const data = Alpine.$data(el);
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 50 && (data.loading || !el.querySelector('[data-docs-row]')); i++) await tick();

test('a folder maps to its staging branch as doc-route.py names it', () => {
  const D = window.DocsHeld;
  assert.equal(D.folderBranch('docs/forms'), 'claude/docs/docs.forms');
  assert.equal(D.folderBranch(''), 'claude/docs/root', 'the repo root');
});

test('the list groups by folder, with no branch or kind toggle', () => {
  assert.deepEqual(Array.from(data.groups, (g) => g.label).sort(), ['/', '/', 'docs/forms/', 'skills/x/'], 'each repo\'s root its own group');
  assert.equal(el.querySelector('[aria-label="Group by"]'), null, 'no group-by toggle');
  const forms = data.groups.find((g) => g.label === 'docs/forms/');
  assert.deepEqual(Array.from(forms.rows, (r) => r.id).sort(), ['c1', 'c2'], 'a folder holds its calls from every branch');
});

test('a folder head carries its staging branch\'s pull request while a call is held there', () => {
  const forms = data.groups.find((g) => g.label === 'docs/forms/');
  assert.equal(forms.pr?.number, 12);
  assert.equal(forms.drift, '↑2 ↓5');
  const skills = data.groups.find((g) => g.label === 'skills/x/');
  assert.equal(skills.pr, null, 'no call on claude/docs/skills.x, so the head names no branch');
  assert.equal(skills.branchHref, '');
});

test('a call off its folder branch is marked, named in the tip, and flagged', () => {
  const row = (id) => data.rows.find((r) => r.id === id);
  const flag = (id) => row(id).flags.find((f) => f.key === 'offbranch');
  assert.equal(flag('c1'), undefined, 'on its folder branch');
  assert.equal(flag('c3'), undefined, 'the root on claude/docs/root');
  assert.match(flag('c2').tip, /claude\/docs\/docs\.forms.*held on claude\/docs-old-topic/);
  assert.match(flag('c4').tip, /held on claude\/some-feature, pull request #30/, 'its open pull request named');
  assert.equal(flag('c5'), undefined, 'a repo that does not stage by folder is never marked');
  assert.equal(data.flaggedCount, 2, 'Flagged counts the off-branch calls');
  data.flagOnly = true;
  assert.deepEqual(Array.from(data.shown, (r) => r.id).sort(), ['c2', 'c4']);
  data.flagOnly = false;
});
