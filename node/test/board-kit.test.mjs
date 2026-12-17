// lib/kits/board.js: which posts the session board shows and in what order,
// and the signature drawn for a post's or a reply's author. Asserted: retired
// and expired posts leave the board, pinned posts come first and the rest run
// newest first; both item shapes (title and object author, or the older text
// and branch string) read the same; an agent persona wears its icon, a program
// is found by name or by its standing session, the owner by login, and an
// author with no persona is drawn unmarked, linked to its session page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const win = {};
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/board.js'), 'utf8'))(win);
const B = win.Board;

test('posts: live only, pinned first, then newest first', () => {
  const items = [
    { id: 'a', title: 'Old', created_at: '2026-12-10T00:00:00Z' },
    { id: 'b', title: 'New', created_at: '2026-12-12T00:00:00Z' },
    { id: 'c', title: 'Pinned old', created_at: '2026-12-01T00:00:00Z', pinned: true },
    { id: 'd', title: 'Retired', created_at: '2026-12-13T00:00:00Z', done: true },
    { id: 'e', text: 'Expired', created_at: '2026-12-14T00:00:00Z', until: '2026-12-15' },
  ];
  assert.deepEqual(B.posts(items, '2026-12-16').map(p => p.id), ['c', 'b', 'a']);
  assert.equal(B.title({ text: 'Legacy' }), 'Legacy');
});

test('signer: agent icon, program by name or session, owner, unmarked', () => {
  const programs = [{ name: 'sessions', label: 'Sessions', session: 'session_01Std', row: { name: 'sessions' } }];
  const agent = B.signer({ author: { persona: 'portable:bach', short: '0a1b2c3d' } }, { programs });
  assert.equal(agent.kind, 'agent');
  assert.equal(agent.img, 'https://mehrlander.github.io/web-tools/skills/agents/icons/bach.svg');
  assert.equal(agent.href, 'https://mehrlander.github.io/web-tools/pages/session.html#id=0a1b2c3d');
  assert.equal(B.signer({ author: { persona: 'sessions' } }, { programs }).name, 'Sessions');
  const bySession = B.signer({ author: { session: 'session_01Std' } }, { programs });
  assert.equal(bySession.kind, 'program');
  assert.equal(bySession.href, 'https://claude.ai/code/session_01Std');
  assert.equal(B.signer({ author: { persona: 'owner' } }, { programs, owner: 'me' }).kind, 'owner');
  const legacy = B.signer({ author: 'claude/session-board' }, { programs });
  assert.deepEqual([legacy.kind, legacy.name, legacy.href], ['unmarked', 'claude/session-board', '']);
  const worker = B.signer({ author: { short: '0a1b2c3d', title: 'Board lead' } }, { programs });
  assert.deepEqual([worker.name, worker.kindLabel], ['Board lead', 'worker']);
  const aliased = B.signer({ author: 'claude/x' }, { programs, signers: { 'claude/x': { short: '0a1b2c3d', title: 'Board lead' } } });
  assert.deepEqual([aliased.name, aliased.kindLabel, aliased.href.endsWith('#id=0a1b2c3d')], ['Board lead', 'worker', true]);
  assert.equal(legacy.kindLabel, 'older reply');
  assert.equal(bySession.kindLabel, 'standing');
  assert.equal(agent.kindLabel, 'agent');
  const note = B.noteAuthor({ author: 'claude:0a1b2c3d', persona: 'portable:closer' });
  assert.equal(B.signer(note, { programs }).img.endsWith('/closer.svg'), true);
});
