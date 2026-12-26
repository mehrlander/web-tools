// The Sessions row's "!" for a session holding an older copy of the default
// skill files than main's (estate.js sessionDefaultChanged, sessionDefaultStale). The row carries the
// plugin commit of the session's last load (RepoSessionsCache.defaultAtOf); the
// view compares skills/default/'s listing at that commit with main's by blob
// sha. Driven through the real component against a stub GH whose contents
// reads answer per ref.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, readerSees, startAlpine, until } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';

const LISTING = {
  main: { 'SKILL.md': 's1', 'CONVERSATION.md': 'c2', 'QUALIFIED-WRITING.md': 'q1' },
  aaaaaaaaaaa1: { 'SKILL.md': 's1', 'CONVERSATION.md': 'c1', 'QUALIFIED-WRITING.md': 'q1' },
  bbbbbbbbbbb2: { 'SKILL.md': 's1', 'CONVERSATION.md': 'c2', 'QUALIFIED-WRITING.md': 'q1' },
  ddddddddddd4: { 'SKILL.md': 's0', 'CONVERSATION.md': 'c1', 'QUALIFIED-WRITING.md': 'q1' },
  eeeeeeeeeee5: { 'SKILL.md': 's1', 'CONVERSATION.md': 'c2', 'QUALIFIED-WRITING.md': 'q1' },
  fffffffffff6: { 'SKILL.md': 's0', 'CONVERSATION.md': 'c1', 'QUALIFIED-WRITING.md': 'q0' },
  ggggggggggg7: { 'SKILL.md': 's1', 'CONVERSATION.md': 'c1', 'QUALIFIED-WRITING.md': 'q1' },
  hhhhhhhhhhh8: { 'SKILL.md': 's1', 'CONVERSATION.md': 'c2', 'QUALIFIED-WRITING.md': 'q1' },
  iiiiiiiiiii9: { 'SKILL.md': 's1', 'CONVERSATION.md': 'c2', 'QUALIFIED-WRITING.md': 'q1' },
  jjjjjjjjjj10: { 'SKILL.md': 's1', 'CONVERSATION.md': 'c2', 'QUALIFIED-WRITING.md': 'q1' },
};
// documentation's SKILL.md, which /portable:default loads, read beside the folder.
const CRAFT = { main: 'd2', aaaaaaaaaaa1: 'd2', bbbbbbbbbbb2: 'd2', ddddddddddd4: 'd2', eeeeeeeeeee5: 'd1', fffffffffff6: 'd2', ggggggggggg7: 'd2', jjjjjjjjjj10: 'd2' };
// What reading documentation's SKILL.md at a commit is refused with, by commit.
const CRAFT_FAILS = {
  hhhhhhhhhhh8: Object.assign(new Error('403: API rate limit exceeded'), { status: 403 }),
  iiiiiiiiiii9: Object.assign(new Error('404: Not Found'), { status: 404 }),
};
const reads = [];
class StubGH {
  constructor(conf = {}) { this.repo = conf.repo || ''; this.ref = conf.ref || 'main'; }
  ago() { return 'recently'; }
  async get() { throw new Error('404'); }
  async ls() { throw new Error('404'); }
  async req(p) {
    const c = /^contents\/skills\/documentation\/SKILL\.md\?ref=(.+)$/.exec(p);
    if (c && CRAFT_FAILS[decodeURIComponent(c[1])]) throw CRAFT_FAILS[decodeURIComponent(c[1])];
    if (c) return { type: 'file', name: 'SKILL.md', sha: CRAFT[decodeURIComponent(c[1])] };
    const m = /^contents\/skills\/default\?ref=(.+)$/.exec(p);
    if (!m) return { default_branch: 'main', description: '', private: true, pushed_at: '' };
    reads.push(decodeURIComponent(m[1]));
    const files = LISTING[decodeURIComponent(m[1])];
    if (!files) throw new Error('404');
    return Object.entries(files).map(([name, sha]) => ({ type: 'file', name, sha }));
  }
}

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="es" x-data="estate()"></div></body></html>`,
});
window.TOKEN = 'tkn';
window.GH = StubGH;
// A listing an earlier version stored after its documentation read had failed.
window.localStorage.setItem('wt:defaultFilesAt:3', JSON.stringify({ jjjjjjjjjj10: LISTING.jjjjjjjjjj10 }));
const noted = [];
window.__note = (e, at) => noted.push([e.message, at.where]);
window.__app = { REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'me/tools',
                   quickLinks: [], hasToken: () => true, _authState: 'auth' };
const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/branch-status.js',
  'lib/kits/surface.js',
  ...ESTATE_FILES,
]);
const data = Alpine.$data(window.document.getElementById('es'));
await openEstateParts(data);
const settle = () => new Promise(r => setTimeout(r, 0));
const recent = new Date(Date.now() - 3600e3).toISOString();
const row = (defaultAt, ended = recent) => ({ id: 'x', defaultAt, started: ended, ended });

test('a recent session whose copy differs from main is marked once the listings arrive', async () => {
  assert.equal(data.sessionDefaultStale(row('aaaaaaaaaaa1')), false, 'nothing is claimed before the reads land');
  await settle(); await settle();
  assert.equal(data.sessionDefaultStale(row('aaaaaaaaaaa1')), true);
  assert.deepEqual([...data.sessionDefaultChanged(row('aaaaaaaaaaa1'))], ['CONVERSATION.md'], 'only the file that differs');
  assert.equal(data.sessionDefaultNote(row('aaaaaaaaaaa1')),
    'CONVERSATION.md has changed on main since this session loaded the default skill files at aaaaaaa. '
    + 'Its next prompt tells it to load them again.', 'the tip names what is stale');
});

test('the tip names every file that differs', async () => {
  data.sessionDefaultStale(row('ddddddddddd4'));
  await settle(); await settle();
  assert.deepEqual([...data.sessionDefaultChanged(row('ddddddddddd4'))], ['CONVERSATION.md', 'SKILL.md']);
  assert.match(data.sessionDefaultNote(row('ddddddddddd4')), /^CONVERSATION\.md and SKILL\.md have changed on main since/);
});

test('the tip lists three differing files with commas and a final and', async () => {
  data.sessionDefaultStale(row('fffffffffff6'));
  await settle(); await settle();
  assert.match(data.sessionDefaultNote(row('fffffffffff6')), /^CONVERSATION\.md, QUALIFIED-WRITING\.md and SKILL\.md have changed on main since/);
});

test('repeated synchronous asks about an unread commit start one read', async () => {
  for (let i = 0; i < 3; i++) data.sessionDefaultStale(row('ggggggggggg7'));
  await settle(); await settle();
  assert.equal(reads.filter(r => r === 'ggggggggggg7').length, 1);
});

test('a change to documentation marks the session, as the hint that clears it watches documentation too', async () => {
  data.sessionDefaultStale(row('eeeeeeeeeee5'));
  await settle(); await settle();
  assert.deepEqual([...data.sessionDefaultChanged(row('eeeeeeeeeee5'))], ['documentation/SKILL.md']);
});

test('a session holding main\'s copy is not marked', async () => {
  data.sessionDefaultStale(row('bbbbbbbbbbb2'));
  await settle(); await settle();
  assert.equal(data.sessionDefaultStale(row('bbbbbbbbbbb2')), false);
});

test('each commit is read once, and kept for the next page', async () => {
  const before = reads.length;
  for (let i = 0; i < 3; i++) data.sessionDefaultStale(row('aaaaaaaaaaa1'));
  await settle();
  assert.equal(reads.length, before, 'no second read of a listing already held');
  const kept = JSON.parse(window.localStorage.getItem('wt:defaultFilesAt:4') || '{}');
  assert.ok(kept.aaaaaaaaaaa1, 'a commit\'s listing is stored, since it never changes');
  assert.ok(!('main' in kept), 'main\'s listing is not stored, since main moves');
});

test('no mark for an old session, a row without the field, an unknown commit, or no token', async () => {
  const old = new Date(Date.now() - 8 * 864e5).toISOString();
  assert.equal(data.sessionDefaultStale(row('aaaaaaaaaaa1', old)), false, 'past the week: no next prompt to be about');
  assert.equal(data.sessionDefaultStale(row('')), false);
  data.sessionDefaultStale(row('ccccccccccc3'));
  await settle(); await settle();
  assert.equal(data.sessionDefaultStale(row('ccccccccccc3')), false, 'a failed read claims nothing');
  const token = window.TOKEN;
  window.TOKEN = '';
  try { assert.equal(data.sessionDefaultStale(row('aaaaaaaaaaa1')), false); }
  finally { window.TOKEN = token; }
});

// The reader would be told documentation/SKILL.md "has changed on main since this
// session loaded" it, when it was only not read.
test('a documentation read that fails does not mark the session as changed', async () => {
  data.sessionDefaultStale(row('hhhhhhhhhhh8'));
  await settle(); await settle();
  assert.ok(![...data.sessionDefaultChanged(row('hhhhhhhhhhh8'))].includes('documentation/SKILL.md'),
    'a file that could not be read (403) is reported as changed on main');
});

// A commit's stored listing is never read again, so storing one with the unread
// file missing keeps the false claim after the rate limit that caused it ends.
test('a listing missing a file that could not be read is not stored', async () => {
  data.sessionDefaultStale(row('hhhhhhhhhhh8'));
  await settle(); await settle();
  const kept = JSON.parse(window.localStorage.getItem('wt:defaultFilesAt:4') || '{}').hhhhhhhhhhh8;
  assert.ok(!kept || kept['documentation/SKILL.md'] !== undefined,
    'the listing was stored as if the unread file did not exist: ' + JSON.stringify(kept));
});

test('a commit with no documentation file yet (404) is a real difference from main', async () => {
  data.sessionDefaultStale(row('iiiiiiiiiii9'));
  await settle(); await settle();
  assert.deepEqual([...data.sessionDefaultChanged(row('iiiiiiiiiii9'))], ['documentation/SKILL.md']);
});

test('a row whose files could not be read says so in place of the mark', async () => {
  const failed = row('hhhhhhhhhhh8');
  data.sessionDefaultStale(failed);
  await settle(); await settle();
  assert.equal(data.sessionDefaultMark(failed), '?');
  assert.equal(data.sessionDefaultNote(failed), 'Could not read the default skill files: GitHub refused the read (403)');
  assert.deepEqual(noted.filter(([m]) => /rate limit/.test(m)), [['403: API rate limit exceeded', 'alpineComponents/estate.js']], 'noted once, however often the row asks');
  assert.equal(data.sessionDefaultMark(row('aaaaaaaaaaa1')), '!', 'a read that worked still marks what changed');
  assert.equal(data.sessionDefaultMark(row('bbbbbbbbbbb2')), '', 'and a current session has no mark');
});

test('a listing stored without the file whose read had failed is read again', async () => {
  data.sessionDefaultStale(row('jjjjjjjjjj10'));
  await settle(); await settle();
  assert.deepEqual([...data.sessionDefaultChanged(row('jjjjjjjjjj10'))], []);
  assert.ok(reads.includes('jjjjjjjjjj10'));
});

test('a listing whose read failed is asked for again after a minute', async (t) => {
  const failed = row('hhhhhhhhhhh8'), was = CRAFT_FAILS.hhhhhhhhhhh8, now = window.Date.now;
  assert.equal(data.sessionDefaultMark(failed), '?');
  delete CRAFT_FAILS.hhhhhhhhhhh8;
  CRAFT.hhhhhhhhhhh8 = 'd2';
  try {
    data.sessionDefaultMark(failed);
    await settle(); await settle();
    assert.equal(data.sessionDefaultMark(failed), '?', 'not on the next draw');
    window.Date.now = () => now() + 61000;
    data.sessionDefaultMark(failed);
    await settle(); await settle();
    assert.equal(data.sessionDefaultMark(failed), '', 'the copy it holds is main\'s');
  } finally { window.Date.now = now; CRAFT_FAILS.hhhhhhhhhhh8 = was; }
});

test('no more than a hundred listings are kept', async () => {
  for (let i = 0; i < 105; i++) { const at = 'kept' + String(i).padStart(8, '0'); LISTING[at] = LISTING.main; CRAFT[at] = 'd2'; data.sessionDefaultStale(row(at)); }
  await settle(); await settle(); await settle();
  assert.equal(Object.keys(JSON.parse(window.localStorage.getItem('wt:defaultFilesAt:4'))).length, 100);
});

test('the row\'s mark appears when the listing it waits on arrives', async () => {
  LISTING.latecomer11 = { ...LISTING.main, 'SKILL.md': 's0' }; CRAFT.latecomer11 = 'd2';
  Object.assign(data, { sessionTab: 'list', sessionScope: 'all', activity: {} });
  data.openedPanes.sessions = true;
  data.sessionRows_ = [{ ...row('latecomer11'), id: 'latecome', agent: 'https://claude.ai/code/session_01L', day: recent.slice(0, 10), repos: [], branches: [] }];
  const mark = await until(() => window.document.querySelector('[data-session-node] [data-default-stale]'), 'the row');
  await until(() => readerSees(mark).endsWith('SKILL.md has changed on main since this session loaded the default skill files at latecom. Its next prompt tells it to load them again.]\n!'), 'the mark, with nothing else changing');
});
