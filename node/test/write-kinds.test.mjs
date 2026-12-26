// kits/write-kinds.js — what wrote a commit, read off the commit.
//
// The classifier's job is to keep two things apart that GitHub does not:
// development history and application state. Three writers in this estate share
// one account identity, so most of these assertions are about the SUBJECT LINE
// conventions the repo writes on purpose, and about the order they are read in,
// since several patterns can match one message and only the first answer ships.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const window = {};
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/write-kinds.js'), 'utf8'))(window);
const K = window.WriteKinds;
const kind = (msg, author = 'mehrlander') => K.classify({ msg, author }).key;

test('the four cache refreshes are the crawl, by the subject the app writes', () => {
  for (const m of ['Update config cache (state/configs.json)',
                   'Update activity cache (state/activity.json)',
                   'Update sessions cache (state/sessions.json)',
                   'Log config crawl calls (state/calls.json)']) {
    assert.equal(kind(m), 'crawl', m);
  }
});

test('the traffic log reads as the app writing its own state, beside the crawl', () => {
  assert.equal(kind('Log tab traffic (logs/traffic)'), 'crawl');
});

// Every subject the app, its node runners and the Lenovo's worker write on
// their own. A new one that a reader would see as a person's commit fails here.
test('each fixed subject a machine writes reads as something other than authored', () => {
  const files = (dir, ext) => readdirSync(path.join(repoRoot, dir), { recursive: true })
    .map(String).filter(f => f.endsWith(ext)).map(f => path.join(dir, f));
  const text = (f) => readFileSync(path.join(repoRoot, f), 'utf8');
  const found = [];
  for (const f of [...files('lib', '.js'), 'app/index.html', 'node/activity-crawl.mjs', 'node/sessions-crawl.mjs']) {
    // A literal, or one with its path or its label put in.
    const src = text(f).replace(/\$\{[^}]*\}/g, 'x').replace(/' \+ [\w.()]+ \+ '/g, 'x');
    for (const m of src.matchAll(/['`]((?:Update|Log|Store) [^'`\n]*\((?:state|logs|x)[^)'`\n]*\))/g)) found.push([f, m[1].replace('(x)', '(state/x.json)')]);
  }
  for (const f of files('desktop/worker', '.py')) for (const m of text(f).matchAll(/'main', '([^']+ [^']+)'/g)) found.push([f, m[1]]);
  assert.ok(found.length >= 12, 'the subjects were found: ' + found.length);
  assert.deepEqual(found.filter(([, msg]) => kind(msg) === 'authored'), []);
  for (const msg of ['Update session titles (state/session-titles.json)', 'Log load timing (logs/load-timing)', 'Capture local conversations'])
    assert.ok(found.some(([, m]) => m === msg || kind(m) === kind(msg)) && kind(msg) !== 'authored', msg);
});

test('the trailer means a person tapped, under either name the app has had', () => {
  assert.equal(kind('Jot "try the lightbulb" via Web Tools'), 'tap');
  assert.equal(kind('Add 3 files to me/dest:pkg via show-repo'), 'tap',
    'the old trailer still reads, since 608 commits carry it');
});

test('a trailer only counts at the end, or a message quoting one reclassifies', () => {
  assert.equal(kind('Explain what via Web Tools used to mean in the docs'), 'authored');
});

test('a Claude session is known by the author the platform sets, not the subject', () => {
  assert.equal(kind('sessions: 2026-09-06-e4654c9e', 'Claude'), 'session');
  assert.equal(kind('anything at all', 'Claude'), 'session');
});

test('both merge shapes land as a merge', () => {
  assert.equal(kind('Merge pull request #607 from mehrlander/claude/x'), 'merge');
  assert.equal(kind('Merge branch main into topic'), 'merge');
  assert.equal(kind('sessions: capture the fan-out half (#49)'), 'merge', 'the squash shape');
});

test('a bot is CI, whatever it says', () => {
  assert.equal(kind('WSL data snapshot 2026-09-01T09:22Z', 'github-actions[bot]'), 'ci');
});

test('the phone reads as a device, and says it is a guess', () => {
  assert.equal(kind('page report: peek.html'), 'device');
  assert.equal(kind('probe-unattended: js'), 'device');
  assert.equal(K.classify({ msg: 'page report: peek.html', author: 'x' }).sure, false,
    'an observed vocabulary is not a contract, and the pane may say so');
});

test('every other kind is sure, so an unsure row means exactly one thing', () => {
  for (const k of K.KINDS) {
    assert.equal(k.sure, k.key !== 'device', k.key);
  }
});

test('the app signals beat the author, since a tap and a crawl are also committed by a person', () => {
  assert.equal(kind('Update activity cache (state/activity.json)', 'Claude'), 'crawl',
    'a subject the app writes settles it outright');
  assert.equal(kind('Pin "x" via Web Tools', 'Claude'), 'tap');
});

test('a session beats a merge, or every squash-merged session commit reads as a merge', () => {
  assert.equal(kind('sessions: capture the fan-out half (#49)', 'Claude'), 'session');
});

test('what claims nothing is named as claiming nothing', () => {
  assert.equal(kind('Initial commit'), 'authored');
  assert.equal(kind('sectors: backfill the 165 confirmed skeptic notes'), 'authored',
    'session work pushed from a local CLI is indistinguishable, and is not guessed at');
});

test('the state split is the accent, and only five kinds carry it', () => {
  const state = K.KINDS.filter(k => k.state).map(k => k.key);
  assert.deepEqual(state, ['crawl', 'tap', 'device', 'workflow', 'daemon']);
});

test('the Gemini daemon is told by its trailer, ahead of the crawl subject its cache refresh shares', () => {
  assert.equal(kind('topics: 2026-10-13-0852af41 via Gemini daemon'), 'daemon');
  assert.equal(kind('topics: 2026-10-12-8fbc1397 (+2 more) via Gemini daemon'), 'daemon');
  assert.equal(kind('errands: claim daemon-2026-10-13-ping-d4e983 via Gemini daemon'), 'daemon');
  assert.equal(kind('Update sessions cache (state/sessions.json) via Gemini daemon'), 'daemon');
  assert.equal(kind('topics: 2026-10-13-0852af41'), 'authored', 'daemon writes from before the trailer');
  assert.equal(kind('errands: file daemon-2026-10-13-ping-d4e983', 'Claude'), 'session', 'a session files an errand; the daemon answers it');
});

test('a workflow run is told from the browser by its trailer, ahead of the crawl subject it shares', () => {
  assert.equal(kind('Update activity cache (state/activity.json) via Actions', 'mehrlander'), 'workflow');
  assert.equal(kind('Update session search index (state/sessions-index/2026-10.json) via Actions'), 'workflow');
  assert.equal(kind('Update session search index (state/sessions-index/2026-10.json)'), 'crawl');
  assert.equal(kind('scheduled-tasks: statutes-rcw baseline via Actions'), 'workflow');
  assert.equal(kind('Update activity cache (state/activity.json)'), 'crawl', 'the browser, and run writes from before the trailer');
  assert.equal(K.BY_KEY.workflow.state, true, 'a run refreshing state is application state, not development');
});

test('a malformed row is classified rather than thrown on', () => {
  assert.equal(K.classify(null).key, 'authored');
  assert.equal(K.classify({}).key, 'authored');
  assert.equal(K.classify({ msg: 42 }).key, 'authored');
});

test('only the first line is read, so a body cannot reclassify a commit', () => {
  assert.equal(kind('Add 2 files to me/x via Web Tools\n\n- a.txt\n- b.txt'), 'tap');
  assert.equal(kind('Fix the parser\n\nMerge pull request #1 is quoted here'), 'authored');
});

test('tally keeps every kind, in KINDS order, zeros included', () => {
  const t = K.tally([{ msg: 'Initial commit', author: 'x' }]);
  assert.deepEqual(Object.keys(t), K.KINDS.map(k => k.key));
  assert.equal(t.authored, 1);
  assert.equal(t.crawl, 0, 'an absent category and an empty one read differently');
});

test('stateShare is the share of application state, and an empty set is zero not NaN', () => {
  assert.equal(K.stateShare([]), 0);
  assert.equal(K.stateShare([
    { msg: 'Update activity cache (state/activity.json)', author: 'x' },
    { msg: 'Initial commit', author: 'x' },
  ]), 0.5);
});
