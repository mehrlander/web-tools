// The words the hooks send a session are the rows of skills/hooks/*-strings.csv,
// read by hook_strings.py and, in a hook that prints from the shell, hook_strings.sh.
// A live hook that informs stays silent where its key is missing, so the key is
// named here; a row no hook asks for is wording no session can receive. A hook
// that refuses an action must refuse it without its words too.
import { test } from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { loadKit } from '../build/kit-shim.mjs';

const { Csv } = loadKit(repoRoot, 'lib/kits/csv.js');
const HOOKS = path.join(repoRoot, 'skills/hooks');
const names = readdirSync(HOOKS);
const read = (name) => readFileSync(path.join(HOOKS, name), 'utf8');

// {strings file: the keys the hooks ask it for}
const asked = Object.fromEntries(names.filter(n => n.endsWith('-strings.csv')).map(n => [n, new Set()]));
const ask = (hook, file, key) => {
  assert.ok(asked[file], `${hook} reads ${file}, which is not in skills/hooks`);
  asked[file].add(key);
};
for (const hook of names.filter(n => /\.(py|sh)$/.test(n) && !n.startsWith('hook_strings'))) {
  const source = read(hook);
  const keys = [...source.matchAll(/\bwording\("(\w+)"\)/g)].map(m => m[1]);
  const files = [...source.matchAll(/hook_strings\.read\("([\w-]+\.csv)"\)/g)].map(m => m[1]);
  if (keys.length) assert.equal(files.length, 1, `${hook} reads its keys from one strings file`);
  for (const key of keys) ask(hook, files[0], key);
  for (const [, file, key] of source.matchAll(/\bwording ([\w-]+\.csv) (\w+)/g)) ask(hook, file, key);
  for (const [, file, key] of source.matchAll(/\brefusal\(\s*"([\w-]+\.csv)", "(\w+)"/g)) ask(hook, file, key);
}

for (const [file, keys] of Object.entries(asked)) {
  test(`every key a hook asks ${file} for is a row with text, and every row is asked for`, () => {
    const rows = Csv.cells(read(file)).slice(1);  // [key, when, text]
    for (const key of keys) assert.ok(rows.find(r => r[0] === key)?.[2], `${file} has text under ${key}`);
    assert.deepEqual(rows.map(r => r[0]).sort(), [...keys].sort(), 'every row is one a hook asks for, once');
  });
}

// A payload each refusing hook refuses, and the file and key of its words.
const write = (content) => ({ tool_name: 'Write', tool_input: { file_path: 'page.html', content } });
const REFUSED = {
  'ask-question-guard.sh': [{ tool_name: 'AskUserQuestion' }, 'hook-strings.csv', 'ask_question_guard'],
  'merge-method-guard.sh': [{ tool_name: 'mcp__github__merge_pull_request', tool_input: { merge_method: 'squash' } }, 'hook-strings.csv', 'merge_method_guard'],
  'reading-column-guard.sh': [write('<p class="max-w-3xl prose max-w-[64ch] max-w-[920px]">a</p>'), 'reading-column-strings.csv', 'reading_column_guard'],
  'send-later-guard.sh': [{ tool_name: 'mcp__a__send_later', tool_input: { message: 'check the PR' } }, 'hook-strings.csv', 'send_later_guard'],
  'stat-cards-guard.sh': [write('<div class="stats"></div>'), 'hook-strings.csv', 'stat_cards_guard'],
  'wrapup-guard.sh': [{ tool_name: 'WrapUp' }, 'hook-strings.csv', 'wrapup_guard'],
};

test('a hook that refuses an action still refuses it without its strings file', (t) => {
  assert.deepEqual(names.filter(n => /\.(py|sh)$/.test(n) && read(n).includes('"permissionDecision": "deny"') && read(n).includes('hook_strings')).sort(),
    Object.keys(REFUSED), 'every hook that refuses with words from a strings file has a payload here');
  const dir = mkdtempSync(path.join(tmpdir(), 'hook-strings-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(HOOKS, dir, { recursive: true, filter: (from) => !from.endsWith('-strings.csv') });
  for (const [hook, [payload, file, key]] of Object.entries(REFUSED)) {
    const r = spawnSync('bash', [path.join(dir, hook)], { cwd: dir, input: JSON.stringify(payload), encoding: 'utf8' });
    assert.notEqual(r.stdout, '', `${hook} refuses: ${r.stderr}`);
    const said = JSON.parse(r.stdout).hookSpecificOutput;
    assert.equal(said.permissionDecision, 'deny', hook);
    assert.equal(said.permissionDecisionReason, `Refused by the ${key} hook. Its words could not be read from ${file}.`);
  }
});
