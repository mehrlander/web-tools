// lib/kits/turn-view.js, the note bar under a file a turn changed: what it says
// once Send has ended. A note that GitHub refused stays a draft, and a reader
// told nothing takes it for sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot, until } from './bootstrap.mjs';

const { window } = makeWindow();
const run = (f) => new window.Function(readFileSync(path.join(repoRoot, f), 'utf8'))();
run('lib/vanilla-bundle.js'); run('lib/kits/repo-address.js');
let refuse = null;
Object.assign(window, { TOKEN: 't', gh: { load: async () => {} }, GH: class { static toBase64() {} async get() { throw Object.assign(new Error('404'), { status: 404 }); } async req() { return []; } },
  TurnViews: { of: () => ({ n: 1, from: '2026-11-01T10:00:00Z', to: '', other: [], files: [{ key: 'k', kind: 'doc', repo: 'widget', branch: 'main', path: 'docs/a.md' }] }) },
  Notes: { load: async () => [], author: async () => 'me', make: (n) => ({ ...n, id: 'n1', at: '2026-11-01T10:00:00Z' }), append: async (gh, notes) => { if (refuse) throw refuse; return notes; } } });
run('lib/kits/turn-view.js');

test('a note that was not sent says so and stays a draft, and one that was sent says that', async () => {
  const el = window.document.createElement('div');
  window.document.body.append(el);
  window.TurnView.card(el, { record: { short: 'ab12cd34' }, path: 'x', n: 1, store: 'me/private', start: 1 });
  const said = () => el.querySelector('[role="status"]')?.textContent || '', button = (n) => el.querySelector('[data-' + n + ']');
  const field = el.querySelector('[data-draft]');
  field.value = 'Shorter, please';
  field.dispatchEvent(new window.Event('input', { bubbles: true }));
  button('add').click();
  refuse = new Error('GitHub Error 403');
  button('send').click();
  await until(() => !/Sending/.test(said()) && !button('send').querySelector('.loading'), 'the send to end');
  assert.equal(said(), 'Not sent: GitHub Error 403');
  assert.equal(button('send').textContent, 'Send 1');
  refuse = null;
  button('send').click();
  await until(() => button('send').textContent === 'Send', 'the draft to go');
  assert.equal(said(), 'Sent 1 note.');
});
