// skills/hooks/reply-check.py: the Stop hook that sends a reply back once.
// Both checks are code, so both directions are asserted: a ⚖️ closing line
// without its "Recommended:" clause goes back and one with it passes; a page
// committed since the owner's last message needs a render link. The limits
// are asserted too: a second stop in one turn passes, and any failure passes.
// The render-link check runs against a real git checkout one level below the
// working directory.
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/reply-check.py');
const HOOKS_JSON = JSON.parse(readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8'));

const tmp = mkdtempSync(path.join(os.tmpdir(), 'reply-check-'));
const transcript = path.join(tmp, 'transcript.jsonl');
writeFileSync(transcript, [
  { type: 'user', origin: { kind: 'human' }, timestamp: '2026-10-20T11:00:00.000Z', message: { content: 'earlier' } },
  { type: 'user', origin: { kind: 'human' }, timestamp: '2026-10-20T12:00:00.000Z', message: { content: 'the last message' } },
  { type: 'user', isMeta: true, timestamp: '2026-10-20T12:05:00.000Z', message: { content: 'Stop hook feedback' } },
  { type: 'user', timestamp: '2026-10-20T12:06:00.000Z', message: { content: [{ type: 'tool_result', content: 'ok' }] } },
].map(r => JSON.stringify(r)).join('\n') + '\n');

const work = path.join(tmp, 'work');
const site = path.join(work, 'site');
mkdirSync(site, { recursive: true });
const git = (args, date) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
  { cwd: site, env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
git(['init', '-q', '-b', 'main']);
writeFileSync(path.join(site, 'old.html'), '<p>before');
git(['add', '.']); git(['commit', '-q', '-m', 'before the message'], '2026-10-20T11:30:00Z');

// The session the hook runs in: MINE, unless a test says otherwise. Set for
// every run, so the session running the suite never stands in for it.
const MINE = '01MineMineMineMineMineMine';
const OTHER = '01OtherOtherOtherOtherOthe';
const by = (id) => `\n\nCo-Authored-By: t <t@t>\nClaude-Session: https://claude.ai/code/session_${id}`;
function run(hook, session = 'cse_' + MINE) {
  const stdout = execFileSync('python3', [HOOK], {
    input: typeof hook === 'string' ? hook : JSON.stringify({ transcript_path: transcript, cwd: work, ...hook }),
    encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_REMOTE_SESSION_ID: session },
  }).trim();
  return stdout ? JSON.parse(stdout) : null;
}
const body = 'The branch is ready.\n\n';

test('a ⚖️ closing line without its "Recommended:" clause goes back, naming the clause', () => {
  for (const line of ['⚖️ **Choice needed:** merge now or wait for review.',
                      '⚖ **Choice needed:** merge now or wait for review.',
                      '🆚 **Choice needed:** merge now or wait for review.']) {
    const d = run({ last_assistant_message: body + line });
    assert.equal(d.decision, 'block', line);
    assert.match(d.reason, /Recommended: <answer>, because <reason>/);
    assert.match(d.reason, /close on ❇️ Ready to assess instead/, 'an unassessed call is offered the way out');
    assert.match(d.reason, /do not repeat the rest of the reply/);
  }
});

test('the clause passes in the shapes a reply writes it, bold included', () => {
  for (const line of ['⚖️ **Choice needed:** merge now or wait. Recommended: merge now, because CI passed.',
                      '⚖️ **Choice needed:** merge now or wait. **Recommended:** merge now, because CI passed.',
                      '⚖️ **Choice needed:** merge now or wait. recommended: merge now.']) {
    assert.equal(run({ last_assistant_message: body + line }), null, line);
  }
});

test('a closing line whose whole lead is a link is read the same way', () => {
  const lead = '[⚖️ **Choice needed:**](https://example.test/call) merge now or wait.';
  assert.equal(run({ last_assistant_message: body + lead }).decision, 'block', 'no clause, sent back');
  assert.equal(run({ last_assistant_message: body + lead + ' Recommended: merge now, because CI passed.' }), null,
               'with the clause, it passes');
});

test('only the closing line is read: other markers, and a clause elsewhere in the reply, are not it', () => {
  assert.equal(run({ last_assistant_message: body + '❇️ **Ready to assess:** whether the merge should wait.' }), null,
               'an offer to assess asks for no recommendation');
  assert.equal(run({ last_assistant_message: body + '🟡 **Pending:** your yes or no on the merge.' }), null);
  assert.equal(run({ last_assistant_message: body + '🟢 **Ready to continue:** merging next.' }), null);
  const elsewhere = 'Recommended: merge now, because CI passed.\n\n⚖️ **Choice needed:** merge now or wait.';
  assert.equal(run({ last_assistant_message: elsewhere }).decision, 'block');
});

test('the limits: a second stop in one turn passes, and so does input it cannot read', () => {
  assert.equal(run({ last_assistant_message: body + '⚖️ **Choice needed:** merge or wait.', stop_hook_active: true }), null);
  assert.equal(run('not json'), null);
  assert.equal(run({ last_assistant_message: '' }), null);
});

test('a page committed since the owner\'s last message needs a render link', () => {
  // Between the message at 12:00 and the injected note and tool result after
  // it, neither of which is the owner's.
  writeFileSync(path.join(site, 'early.html'), '<p>soon after');
  git(['add', '.']); git(['commit', '-q', '-m', 'before the note'], '2026-10-20T12:02:00Z');
  assert.match(run({ last_assistant_message: 'Changed it.' }).reason, /site\/early\.html/);
  writeFileSync(path.join(site, 'new.html'), '<p>after');
  git(['add', '.']); git(['commit', '-q', '-m', 'after the message'], '2026-10-20T12:10:00Z');
  const reply = 'Changed the page.\n\n🟢 **Ready to continue:** next is the test.';
  const d = run({ last_assistant_message: reply });
  assert.equal(d.decision, 'block');
  assert.match(d.reason, /site\/new\.html/);
  assert.doesNotMatch(d.reason, /old\.html/, 'a commit before the message is not this turn\'s');
  assert.equal(run({ last_assistant_message: reply.replace('Changed', '🥏 [new](x) Changed') }), null);
  assert.equal(run({ last_assistant_message: 'Changed it.\nNo render link: the page needs a token.\n\n🟢 **Ready to continue:** x' }), null);
});

test('a link given after the newest page commit counts, so a wake\'s one-line reply passes', () => {
  // The owner's message at 12:00 and the page commit at 12:10 come from the
  // tests above. A wake's entry is not the owner's, so a page committed before
  // it at 12:17 still owes a link.
  const woken = path.join(tmp, 'woken.jsonl');
  writeFileSync(woken, readFileSync(transcript, 'utf8') + [
    { type: 'assistant', timestamp: '2026-10-20T12:15:00.000Z',
      message: { content: [{ type: 'text', text: '🥏 [new.html](x)\n\n✴️ **Needs you:** try it.' }] } },
    { type: 'user', origin: { kind: 'task-notification' }, timestamp: '2026-10-20T12:20:00.000Z',
      message: { content: '<task-notification>' } },
  ].map(r => JSON.stringify(r)).join('\n') + '\n');
  const wake = 'CI passed on the PR.';
  assert.equal(run({ transcript_path: woken, last_assistant_message: wake }), null);
  writeFileSync(path.join(site, 'new.html'), '<p>fixed');
  git(['add', '.']); git(['commit', '-q', '-m', 'a fix after the link'], '2026-10-20T12:17:00Z');
  assert.equal(run({ transcript_path: woken, last_assistant_message: wake }).decision, 'block',
               'a page committed after the link owes a new one');
});

test('a look link counts, in the reply or in one before a wake', () => {
  // The fix at 12:17 above is the newest page commit.
  const look = '👁️‍🗨️ [See it](https://example.test/web-tools/app/?app=site@b@1234abcd#view=x&tab=y&look=261225-abc123)';
  const close = '\n\n🟢 **Ready to continue:** x';
  assert.equal(run({ last_assistant_message: 'Changed it.\n' + look + close }), null);
  assert.equal(run({ last_assistant_message: 'Changed it.\n[See it](https://example.test/p.html#steps=W10)' + close }), null);
  assert.equal(run({ last_assistant_message: 'Changed it.\n👁️‍🗨️ [See it](https://example.test/p.html)' + close }).decision, 'block',
               'the glyph on a link with no look in its address');
  const woken = path.join(tmp, 'woken-look.jsonl');
  writeFileSync(woken, readFileSync(transcript, 'utf8') + JSON.stringify({ type: 'assistant', timestamp: '2026-10-20T12:18:00.000Z',
    message: { content: [{ type: 'text', text: look }] } }) + '\n');
  assert.equal(run({ transcript_path: woken, last_assistant_message: 'CI passed on the PR.' }), null);
});

test('only this session\'s own page commits count, by the trailer and then by where the commit was made', () => {
  // A clone per case, so each checkout's reflog holds only its own history.
  // `origin` stands in for the shared main another session commits to.
  const origin = path.join(tmp, 'origin');
  mkdirSync(origin);
  const at = (cwd, args, date = '2026-10-20T12:30:00Z') => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
  at(origin, ['init', '-q', '-b', 'main']);
  at(origin, ['commit', '-q', '--allow-empty', '-m', 'start'], '2026-10-20T11:00:00Z');
  const commit = (cwd, file, message) => {
    writeFileSync(path.join(cwd, file), '<p>' + file);
    at(cwd, ['add', '.']); at(cwd, ['commit', '-q', '-m', message]);
  };
  const reply = { last_assistant_message: 'Pulled.\n\n🟢 **Ready to continue:** next.' };
  let n = 0;
  const checkout = () => {
    const dir = path.join(tmp, 'case-' + ++n);
    mkdirSync(dir);
    at(dir, ['clone', '-q', origin, 'repo']);
    return { cwd: dir, repo: path.join(dir, 'repo') };
  };

  const pulled = checkout();
  commit(origin, 'theirs.html', 'another session' + by(OTHER));
  commit(origin, 'bot.html', 'no trailer');
  at(pulled.repo, ['pull', '-q', '--ff-only']);
  assert.equal(run({ ...reply, cwd: pulled.cwd }), null, 'pulled, another session\'s or nobody\'s, owes no link');
  assert.equal(run({ ...reply, cwd: pulled.cwd }, ''), null, 'nor where the running session has no claude.ai id');

  commit(pulled.repo, 'mine.html', 'mine' + by(MINE));
  const d = run({ ...reply, cwd: pulled.cwd });
  assert.match(d.reason, /repo\/mine\.html/);
  assert.doesNotMatch(d.reason, /theirs|bot/, 'the others are not named beside it');
  assert.match(run({ ...reply, cwd: pulled.cwd }, '').reason, /mine\.html/, 'with no id to compare, made here is enough');

  const shared = checkout();
  commit(shared.repo, 'neighbour.html', 'another session in this checkout' + by(OTHER));
  assert.equal(run({ ...reply, cwd: shared.cwd }), null, 'the trailer outranks where it was made');
  commit(shared.repo, 'plain.html', 'made here with no trailer');
  assert.match(run({ ...reply, cwd: shared.cwd }).reason, /changed repo\/plain\.html,/);

  const fetched = checkout();
  commit(origin, 'elsewhere.html', 'mine, from my other checkout' + by(MINE));
  at(fetched.repo, ['pull', '-q', '--ff-only']);
  assert.match(run({ ...reply, cwd: fetched.cwd }).reason, /elsewhere\.html/, 'mine wherever it was made');

  const rebased = checkout();
  commit(rebased.repo, 'local.html', 'made here, no trailer, then rebased');
  commit(origin, 'later.html', 'a later pull');
  at(rebased.repo, ['pull', '-q', '--rebase']);
  const moved = run({ ...reply, cwd: rebased.cwd }).reason;
  assert.match(moved, /local\.html/, 'a rebase keeps it this checkout\'s own');
  assert.doesNotMatch(moved, /later\.html/);
});

test('it is registered once, at Stop, through the plugin root', () => {
  const hooks = (HOOKS_JSON.hooks.Stop || []).flatMap(e => e.hooks).filter(h => (h.command || '').includes('reply-check.py'));
  assert.equal(hooks.length, 1);
  assert.equal(hooks[0].type, 'command');
  assert.match(hooks[0].command, /^python3 "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/reply-check\.py"$/);
});
