// skills/hooks/invoke-default.sh — the SessionStart directive that
// fires when the surfacing conventions did not arrive on their own.
//
// The failure this guards is silence in the wrong direction, and it has both
// halves. A directive that never fires leaves a session working without the
// conventions and saying nothing, which is how the retired injection channel
// ran at 5% for nineteen days. A directive that fires when the conventions ARE in
// context spends the reader's attention on nothing and trains them to skip it,
// which is worse than not having one. So both silence and speech are asserted,
// against the two real shapes: a repo that @-imports both halves, and one that
// names the command in prose and imports nothing. web-tools was the first shape
// until 2026-09-12 and is the second now, which is the point of the change
// rather than an accident of it.
//
// Driven as a subprocess with a built tree rather than by importing anything:
// the hook is a bash script the harness runs, and its contract is exactly
// (CLAUDE_PROJECT_DIR in, stdout out, always exit 0). Stubbing its file reads
// would test a different program.
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { repoRoot } from '../repo-root.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/invoke-default.sh');
const SURFACING = readFileSync(path.join(repoRoot, 'docs/CONVERSATION.md'), 'utf8');
const WRITING = readFileSync(path.join(repoRoot, 'docs/QUALIFIED-WRITING.md'), 'utf8');
// The contract is two documents, so a fixture that delivers must carry both.
const BOTH = { 'CLAUDE.md': '@docs/CONVERSATION.md\n@docs/QUALIFIED-WRITING.md\n',
               'docs/CONVERSATION.md': SURFACING, 'docs/QUALIFIED-WRITING.md': WRITING };

// One temp root per run, and the fixtures go INSIDE it rather than beside it.
// The hook scans the project root's siblings on purpose, so a fixture placed
// directly in the system temp dir reads every unrelated directory there as a
// candidate. Found the first time this was exercised by hand: 42 scratch
// clones left by python/showing.py, each carrying a .web-tools.json, turned
// up in the output.
const tmp = mkdtempSync(path.join(os.tmpdir(), 'invoke-default-'));
const build = (name, repos) => {
  const root = path.join(tmp, name);
  for (const [repo, files] of Object.entries(repos)) {
    for (const [rel, body] of Object.entries(files)) {
      const full = path.join(root, repo, rel);
      mkdirSync(path.dirname(full), { recursive: true });
      writeFileSync(full, body);
    }
  }
  return root;
};

const run = (root) => execFileSync('bash', [HOOK], {
  env: { ...process.env, CLAUDE_PROJECT_DIR: root },
  encoding: 'utf8', input: '',
}).trim();

test('a checkout that @-imports BOTH halves silences it', () => {
  const root = build('imported', { 'web-tools': BOTH });
  assert.equal(run(root), '', 'the whole contract is in context; the directive must not speak');
});

// The 2026-09-12 change, and the reason it is not cosmetic: this fixture was
// the silencing case until then, so a repo carrying half the contract was never
// asked for the other half. web-tools itself now imports neither and takes
// delivery through the plugin, so the hook fires for it by the same rule rather
// than by an exception.
test('half the contract is not the contract', () => {
  const root = build('half', {
    r: { 'CLAUDE.md': '@docs/CONVERSATION.md\n', 'docs/CONVERSATION.md': SURFACING },
  });
  assert.notEqual(run(root), '', 'the surfacing half alone does not read as delivered');

  const other = build('half-other', {
    r: { 'CLAUDE.md': '@docs/QUALIFIED-WRITING.md\n', 'docs/QUALIFIED-WRITING.md': WRITING },
  });
  assert.notEqual(run(other), '', 'and neither does the writing half alone');
});

test('a checkout that only names the command in prose gets the directive', () => {
  const root = build('prose-only', {
    home: { 'CLAUDE.md': 'Working style: run `/web-tools` to load the conventions.\n' },
  });
  const out = run(root);
  assert.match(out, /^Invoke \/portable:default now/, 'the directive leads, so it survives a truncated preview');
  assert.match(out, /for plugin context intended for all sessions/,
    'and says what invoking gets, not what is missing, which a session that never had it cannot resolve');
});

// The distinction the whole hook turns on, stated as a test because prose in
// two repos disagreed about it before: naming the skill is intent, importing it
// is delivery, and only delivery puts the text in context.
test('intent is not delivery: the same file wired both ways differs', () => {
  const intent = build('intent', { r: { 'CLAUDE.md': 'run /web-tools; see portable@web-tools\n' } });
  const delivery = build('delivery', { r: BOTH });
  assert.notEqual(run(intent), '', 'prose naming the plugin is not delivery');
  assert.equal(run(delivery), '', 'a resolved import is');
});

test('one delivered checkout silences the session even when an undelivered one sorts first', () => {
  const root = build('mixed', { a: { 'CLAUDE.md': 'run /web-tools\n' }, z: BOTH });
  assert.equal(run(root), '', 'the conventions are in context through z, so a must not make the directive speak');
});

test('an opted-out repo is silent, and the field is the declared one', () => {
  const root = build('optout', {
    home: { 'CLAUDE.md': 'run /web-tools\n', '.web-tools.json': '{"conventions":"optout"}' },
  });
  assert.equal(run(root), '', 'an explicit opt-out stops the asking');
});

test('a session whose checkouts have no CLAUDE.md still gets the directive', () => {
  const root = build('no-claude-md', { 'web-tools-private': { '.web-tools.json': '{}' } });
  assert.match(run(root), /Invoke \/portable:default/, 'no CLAUDE.md is no delivery, so it must ask');
});

test('an import resolving to a file without the rules does not count', () => {
  const root = build('wrong-target', {
    r: { 'CLAUDE.md': '@docs/OTHER.md\n', 'docs/OTHER.md': '# Something else\n' },
  });
  assert.notEqual(run(root), '', 'the marker is the heading, not the mere presence of an import');
});

// Every path exits 0 and prints nothing it cannot stand behind. execFileSync
// throws on a non-zero exit, so these assert the exit code by not throwing.
test('a dangling import, unreadable JSON, and a missing root all fail soft', () => {
  const dangling = build('dangling', { r: { 'CLAUDE.md': '@docs/GONE.md\n' } });
  assert.notEqual(run(dangling), '', 'an import that resolves to nothing has not delivered');

  const badJson = build('bad-json', {
    r: { 'CLAUDE.md': 'run /web-tools\n', '.web-tools.json': '{not json' },
  });
  assert.notEqual(run(badJson), '', 'an unparseable manifest is not an opt-out');

  assert.equal(run(path.join(tmp, 'does-not-exist')), '', 'a missing project root says nothing');
});

test('the plugin registers it as its OWN SessionStart entry, not inside the dispatcher', () => {
  // The harness output cap applies per hook entry: measured 2026-08-30, the
  // dispatcher's 28,670 characters were cut while a separate 298-character
  // SessionStart hook in the same session arrived whole. Folded in, this would
  // be the first thing truncated on a heavy session, which is the exact failure
  // that retired the injection channel.
  const hooks = JSON.parse(readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8'));
  const entries = hooks.hooks.SessionStart;
  const commands = entries.map(e => e.hooks.map(h => h.command).join(' '));
  const mine = commands.filter(c => c.includes('invoke-default.sh'));
  assert.equal(mine.length, 1, 'registered exactly once');
  assert.equal(commands.filter(c => c.includes('session-dispatch.sh') && c.includes('invoke-default.sh')).length,
    0, 'it does not share an entry with the dispatcher, so it does not share a budget');
  assert.match(mine[0], /\$\{CLAUDE_PLUGIN_ROOT\}/, 'addressed through the plugin root, like its siblings');
  // Compaction drops the conventions from context with nothing on disk changed,
  // so this hook has to fire again on it; topic-context is the other one, for
  // the topics a compaction drops the same way.
  const own = entries.find(e => e.hooks.some(h => h.command.includes('invoke-default.sh')));
  assert.equal(own.matcher, 'startup|resume|compact', 'fires again after a compaction');
  const topics = entries.find(e => e.hooks.some(h => h.command.includes('topic-context.py')));
  for (const e of entries.filter(e => e !== own && e !== topics)) assert.equal(e.matcher, 'startup|resume', 'the other session-start hooks fire on the same two events');
});

test('the directive fits the preview a truncated hook payload leaves', () => {
  const root = build('size', { home: { 'CLAUDE.md': 'run /web-tools\n' } });
  // 2,000 bytes is what the harness passes along when it decides an output is
  // too large (session-dispatch.sh's OUTPUT_BUDGET note). This should not be
  // anywhere near it, and if it grows past a quarter of it somebody is writing
  // a document into a directive.
  assert.ok(Buffer.byteLength(run(root)) < 500,
    'a directive is one instruction and its reason, not a summary of the conventions');
});

process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
