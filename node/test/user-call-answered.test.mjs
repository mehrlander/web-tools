// node/test/user-call-answered.test.mjs
// user-call.py's `answered --since T`: what happened to calls after T, one row
// per call and kind (`answer`, the last line of <id>.answers.jsonl; `close`,
// the call's close stamp, when someone other than its filer closed it; `note`,
// the latest note on the call by someone other than its filer), each with the session that filed it, its inquiry record and
// that record's lead, and the call's page, so a scheduled pass can tell the filer. Read against a throwaway store: a bare
// origin and a clone parked on another branch, as in user-call-script.test.mjs.
//
// What can go wrong is a call answered before T, or never answered, being
// listed as news, or one answered after T being missed because an older line
// came first.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const SCRIPT = path.join(repoRoot, 'skills', 'user-calls', 'user-call.py');
const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env: ENV, encoding: 'utf8' });

// A store whose main holds `files` at their paths from the store's root.
function store(files) {
  const tmp = mkdtempSync(path.join(tmpdir(), 'user-calls-answered-'));
  git(tmp, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  git(tmp, 'clone', '-q', 'origin.git', 'store');
  const dir = path.join(tmp, 'store');
  writeFileSync(path.join(dir, '.web-tools.json'), '{"user-calls": "user-calls"}\n');
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), body);
  }
  git(dir, 'add', '.');
  git(dir, 'commit', '-qm', 'init');
  git(dir, 'push', '-q', 'origin', 'main');
  git(dir, 'checkout', '-qb', 'claude/elsewhere');
  return dir;
}
const run = (dir, ...args) => spawnSync('python3', ['-B', SCRIPT, 'answered', ...args, '--store', path.join(dir, 'user-calls')],
  { env: ENV, encoding: 'utf8' });
const rowsOf = (dir, ...args) => {
  const r = run(dir, ...args, '--json');
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};

const call = (session, slug, extra = {}) => JSON.stringify({ schema: 'user-call/1', id: `${session}-${slug}`, session, slug,
  kind: 'decision', status: 'open', question: `Do ${slug}?`, recommend: 'Take', ...extra }) + '\n';
const line = (answer, at, extra = {}) => JSON.stringify({ answer, note: '', at, by: 'owner', ...extra }) + '\n';

const FILES = {
  'inquiries/prodding-abc123.md': '---\nid: prodding-abc123\ntitle: Prodding\nstatus: open\nlead: cafe0123\n---\n# Prodding\n',
  // Answered after the cutoff, its first line before it: the latest line counts.
  'user-calls/aaaa1111-late.json': call('aaaa1111', 'late', { inquiry_record: 'prodding-abc123#2' }),
  'user-calls/aaaa1111-late.answers.jsonl': line('Adjust', '2026-12-01T10:00:00.000Z')
    + line('Take', '2026-12-08T09:30:00.000Z', { note: 'go ahead' }),
  // Answered before the cutoff only.
  'user-calls/bbbb2222-early.json': call('bbbb2222', 'early'),
  'user-calls/bbbb2222-early.answers.jsonl': line('Take', '2026-12-06T23:59:59.000Z'),
  // Open and never answered.
  'user-calls/cccc3333-open.json': call('cccc3333', 'open'),
  // Closed after the cutoff by another session, by its own filer, and by
  // no one recorded; and closed before it.
  'user-calls/dddd4444-shut.json': call('dddd4444', 'shut', { status: 'closed', updated: '2026-12-09T12:00:00Z',
    closed: { at: '2026-12-09T12:00:00Z', answer: 'Go-ahead', note: 'relayed in chat', by: 'claude:12345678' } }),
  'user-calls/gggg7777-self.json': call('gggg7777', 'self', { status: 'closed', updated: '2026-12-09T13:00:00Z',
    closed: { at: '2026-12-09T13:00:00Z', answer: 'Replaced', note: 'replaced by gggg7777-self-2', by: 'claude:gggg7777' } }),
  'user-calls/hhhh8888-legacy.json': call('hhhh8888', 'legacy', { status: 'closed', updated: '2026-12-08T13:00:00Z',
    closed: { at: '2026-12-08T13:00:00Z', answer: 'Applied', note: '' } }),
  'user-calls/eeee5555-old.json': call('eeee5555', 'old', { status: 'closed', updated: '2026-12-05T12:00:00Z',
    closed: { at: '2026-12-05T12:00:00Z', answer: 'Applied', note: '', by: 'claude:12345678' } }),
  // Notes on cccc3333: two by others after the cutoff (the later is its row),
  // one by the filing session itself, one before the cutoff; and one on
  // a call the store does not hold.
  'notes/notes.jsonl': [
    { id: 'n1', at: '2026-12-08T01:00:00Z', author: 'mehrlander', about: 'mehrlander/web-tools-private:user-calls/cccc3333-open.json', text: 'first thought' },
    { id: 'n2', at: '2026-12-10T01:00:00Z', author: 'mehrlander', about: 'mehrlander/web-tools-private@main:user-calls/cccc3333-open.json', text: 'second thought', vote: 'up' },
    { id: 'n3', at: '2026-12-11T01:00:00Z', author: 'claude:cccc3333', about: 'mehrlander/web-tools-private:user-calls/cccc3333-open.json', text: 'its own' },
    { id: 'n4', at: '2026-12-01T01:00:00Z', author: 'mehrlander', about: 'mehrlander/web-tools-private:user-calls/bbbb2222-early.json', text: 'old' },
    { id: 'n5', at: '2026-12-10T01:00:00Z', author: 'mehrlander', about: 'mehrlander/web-tools-private:user-calls/ffff6666-gone.json', text: 'no call' },
  ].map((n) => JSON.stringify(n)).join('\n') + '\n',
};
const ofKind = (rows, kind) => rows.filter((x) => x.kind === kind);
const SINCE = '2026-12-07T00:00:00Z';

test('answered lists a call whose latest answer is after --since, and not one answered before or never', () => {
  const dir = store(FILES);
  const rows = ofKind(rowsOf(dir, '--since', SINCE).rows, 'answer');
  assert.deepEqual(rows.map((x) => x.id), ['aaaa1111-late']);
  const [row] = rows;
  assert.equal(row.question, 'Do late?');
  assert.equal(row.answer, 'Take');
  assert.equal(row.note, 'go ahead');
  assert.equal(row.at, '2026-12-08T09:30:00.000Z');
  assert.equal(row.session, 'aaaa1111');
  assert.equal(row.inquiry_record, 'prodding-abc123#2');
  assert.equal(row.lead, 'cafe0123', "the record's lead, from its front matter");
  assert.equal(row.final, true);
  assert.match(row.page, /user-calls\/aaaa1111-late\.json/);

  const text = run(dir, '--since', SINCE);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /^\[answer\] aaaa1111-late: Do late\?$/m);
  assert.match(text.stdout, /tell session aaaa1111, record prodding-abc123#2 \(lead cafe0123\)/);
  assert.doesNotMatch(text.stdout, /bbbb2222|eeee5555/);
});

test("answered lists a close by another session after --since, and leaves out the filer's own, an unattributed one and an earlier one", () => {
  const dir = store(FILES);
  const { rows, skipped } = rowsOf(dir, '--since', SINCE);
  const closes = ofKind(rows, 'close');
  assert.deepEqual(closes.map((x) => x.id), ['dddd4444-shut']);
  assert.equal(closes[0].answer, 'Go-ahead');
  assert.equal(closes[0].note, 'relayed in chat');
  assert.equal(closes[0].at, '2026-12-09T12:00:00Z');
  assert.equal(closes[0].by, 'claude:12345678');
  assert.equal(closes[0].session, 'dddd4444');
  assert.deepEqual(skipped, { 'close-by-filer': 1, 'close-unattributed': 1, 'note-by-filer': 1 });
  const text = run(dir, '--since', SINCE);
  assert.match(text.stderr, /left out 1 close-by-filer, 1 close-unattributed, 1 note-by-filer \(--include-unattributed/);
});

test('answered --include-unattributed also lists a close with no closed.by, and still not the self-close', () => {
  const { rows, skipped } = rowsOf(store(FILES), '--since', SINCE, '--include-unattributed');
  assert.deepEqual(ofKind(rows, 'close').map((x) => x.id), ['dddd4444-shut', 'hhhh8888-legacy']);
  assert.deepEqual(skipped, { 'close-by-filer': 1, 'note-by-filer': 1 });
});

test('close records who closed: --by when given, else claude:<short id> from the session, and answered reads it', () => {
  const dir = store(FILES);
  const close = (id, env, ...extra) => spawnSync('python3', ['-B', SCRIPT, 'close', id, 'Take', 'done', ...extra,
    '--store', path.join(dir, 'user-calls')], { env: { ...ENV, ...env }, encoding: 'utf8' });
  let r = close('cccc3333-open', { CLAUDE_CODE_SESSION_ID: 'cccc3333-0000-4000-8000-000000000000' });
  assert.equal(r.status, 0, r.stderr);
  r = close('bbbb2222-early', { CLAUDE_CODE_SESSION_ID: '' }, '--by', 'claude:99999999');
  assert.equal(r.status, 0, r.stderr);
  const shown = (id) => JSON.parse(git(dir, 'show', `origin/main:user-calls/closed/${id}.json`)).closed;
  assert.equal(shown('cccc3333-open').by, 'claude:cccc3333');
  assert.equal(shown('bbbb2222-early').by, 'claude:99999999');
  const closes = ofKind(rowsOf(dir, '--since', SINCE).rows, 'close').map((x) => x.id);
  assert.ok(closes.includes('bbbb2222-early'), 'closed by another session: listed');
  assert.ok(!closes.includes('cccc3333-open'), 'closed by its own filer: left out');
});

test("answered lists the latest note on a call by another than its filer, once, and none before --since", () => {
  const { rows } = rowsOf(store(FILES), '--since', SINCE);
  const notes = ofKind(rows, 'note');
  assert.deepEqual(notes.map((x) => x.id), ['cccc3333-open'], 'one row for the call; none for a call the store lacks');
  assert.equal(notes[0].note, 'second thought', "the filer's own later note and the earlier one are not its row");
  assert.equal(notes[0].by, 'mehrlander');
  assert.equal(notes[0].answer, 'votes up');
  assert.deepEqual(rows.map((x) => x.kind), ['note', 'close', 'answer'], 'newest event first');
  assert.ok(rows.every((x, i) => i === 0 || x.at <= rows[i - 1].at));
});

test('answered with a cutoff before every answer lists both answered calls, newest first; one after every event lists none', () => {
  const dir = store(FILES);
  const all = ofKind(rowsOf(dir, '--since', '2026-11-01T00:00:00Z').rows, 'answer');
  assert.deepEqual(all.map((x) => x.id), ['aaaa1111-late', 'bbbb2222-early']);
  assert.equal(all[1].lead, null, 'a call naming no record has no lead');
  const none = run(dir, '--since', '2026-12-12T00:00:00Z');
  assert.equal(none.status, 0, none.stderr);
  assert.match(none.stdout, /no call answered, closed or noted since/);
});

test('answered refuses a missing or unreadable --since', () => {
  const dir = store(FILES);
  for (const args of [[], ['--since', 'yesterday']]) {
    const r = run(dir, ...args);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /answered needs --since/);
  }
});
