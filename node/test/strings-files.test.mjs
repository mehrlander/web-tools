// The words the hooks, some scripts and the app send a session are the rows of
// *-strings.csv: those in skills/hooks for the hooks, one file beside each
// script, and one for the app. strings_file.py reads them and, in a hook that
// prints from the shell, strings_file.sh; node/build/agent-prompts.mjs writes
// the app's into the files that send them. A live hook that informs stays silent where its key is
// missing, and a script prints a plain line, so the key is named here; a row
// nothing asks for is wording no session can receive. A hook or a script that
// refuses must refuse without its words too.
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import * as acorn from 'acorn';
import { repoRoot } from '../repo-root.mjs';
import { TABLE, render, targets } from '../build/agent-prompts.mjs';
import { loadKit } from '../build/kit-shim.mjs';
import { py } from './python.mjs';
import { GIT_ENV, scratch, scratchRepo } from './scratch-git.mjs';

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
for (const hook of names.filter(n => /\.(py|sh)$/.test(n) && !n.startsWith('strings_file'))) {
  const source = read(hook);
  const keys = [...source.matchAll(/\bwording\("(\w+)"\)/g)].map(m => m[1]);
  const files = [...source.matchAll(/strings_file\.read\("([\w-]+\.csv)"\)/g)].map(m => m[1]);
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
  'stat-cards-guard.sh': [write('<div class="stats"></div>'), 'hook-strings.csv', 'stat_cards_guard'],  // stat-card-ok: what the guard refuses
  'wrapup-guard.sh': [{ tool_name: 'WrapUp' }, 'hook-strings.csv', 'wrapup_guard'],
};

test('a hook that refuses an action still refuses it without its strings file', () => {
  assert.deepEqual(names.filter(n => /\.(py|sh)$/.test(n) && read(n).includes('"permissionDecision": "deny"') && read(n).includes('strings_file')).sort(),
    Object.keys(REFUSED), 'every hook that refuses with words from a strings file has a payload here');
  const dir = scratch('hook-strings-');
  cpSync(HOOKS, dir, { recursive: true, filter: (from) => !from.endsWith('-strings.csv') });
  for (const [hook, [payload, file, key]] of Object.entries(REFUSED)) {
    const r = spawnSync('bash', [path.join(dir, hook)], { cwd: dir, input: JSON.stringify(payload), encoding: 'utf8' });
    assert.notEqual(r.stdout, '', `${hook} refuses: ${r.stderr}`);
    const said = JSON.parse(r.stdout).hookSpecificOutput;
    assert.equal(said.permissionDecision, 'deny', hook);
    assert.equal(said.permissionDecisionReason, `Refused by the ${key} hook. Its words could not be read from ${file}.`);
  }
});

// The scripts with a strings file beside them. Each asks for a key by name, in
// wording("key", blank=value) or refusal("key", blank=value). A script beside
// it can ask through it, as dome.py does through swarm.py: its keys count too.
const scripts = execFileSync('git', ['ls-files', '*-strings.csv'], { cwd: repoRoot, encoding: 'utf8' }).trim().split('\n')
  .filter(f => !f.startsWith('skills/hooks/') && f !== TABLE).map(f => f.replace(/-strings\.csv$/, '.py'));
const said = py('skills/hooks/strings_file.py', `
import ast, csv, glob, os, string
def calls_in(path):
    with open(path, encoding='utf-8') as fh:
        text = fh.read()
    return text, [c for c in ast.walk(ast.parse(text)) if isinstance(c, ast.Call) and getattr(c.func, 'id', '') in ('wording', 'refusal')]
def script(path):
    with open(path[:-3] + '-strings.csv', encoding='utf-8', newline='') as fh:
        rows = [[r['key'], sorted({f for _, f, _, _ in string.Formatter().parse(r['text']) if f is not None})] for r in csv.DictReader(fh) if r['text']]
    through = 'wording = ' + os.path.basename(path)[:-3] + '.wording'
    calls = calls_in(path)[1] + [c for p in glob.glob(os.path.dirname(path) + '/*.py') for text, found in [calls_in(p)] if through in text for c in found]
    return {'rows': rows, 'asks': [[c.args[0].value, sorted(k.arg or '**' for k in c.keywords)] for c in calls if isinstance(c.args[0], ast.Constant)]}
{p: script(p) for p in args}
`, { cwd: repoRoot, args: scripts });

for (const [script, { rows, asks }] of Object.entries(said)) {
  test(`every key ${script} asks for is a row with text, its blanks are filled, and every row is asked for`, () => {
    for (const [key, blanks] of asks) {
      const row = rows.find(r => r[0] === key);
      assert.ok(row, `${script}'s strings file has text under ${key}`);
      assert.deepEqual(blanks, row[1], `${script} fills the blanks of ${key}`);
    }
    assert.deepEqual(rows.map(r => r[0]).sort(), [...new Set(asks.map(a => a[0]))].sort(), 'every row is one the script asks for, once');
  });
}

// A run of each script that asks for a key: its arguments, its exit code, and
// what it prints besides that key's plain line.
const repo = scratchRepo({ files: { 'a.txt': 'a\n', 'ledger.json': { units: [{ id: 'S1' }], entries: [] },
  'r1-distiller.jsonl': JSON.stringify({ tag: 'core', anchors: ['S1'], text: 'word '.repeat(21) }) }, origin: true }).dir;
const RUNS = {
  'python/swarm/swarm.py': { args: ['check', '.', 'r1-distiller.jsonl'], status: 1, key: 'core_long', beside: /^line 1: / },
  'python/showing.py': { args: ['--files', 'docs/a.md', '--query', 'refs=o/r@x'], status: 0, key: 'refs_misplaced', beside: /^🥏 \[docs\/a\.md\]/ },
  'skills/in-flight/in-flight.py': { args: [repo, '--paths', 'a.txt'], status: 0, key: 'clear', beside: /^# In flight: / },
  'skills/documentation/doc-hold.py': { args: ['hold'], input: '{}', status: 1, key: 'critic_missing', beside: /^doc-hold: / },
  'skills/user-calls/user-call.py': { args: ['add'], input: '{"kind": "merge"}', status: 1, key: 'merge_elsewhere', beside: /^user-call: / },
};

test('a script still refuses, or still reports, without its strings file', () => {
  assert.deepEqual(Object.keys(RUNS).sort(), scripts.toSorted(), 'every script with a strings file is run here');
  const dir = scratch('script-strings-');
  for (const at of ['skills', 'python'])
    cpSync(path.join(repoRoot, at), path.join(dir, at), { recursive: true, filter: (from) => !from.endsWith('-strings.csv') });
  for (const [script, { args, input, status, key, beside }] of Object.entries(RUNS)) {
    const r = spawnSync('python3', ['-B', path.join(dir, script), ...args], { cwd: repo, input, encoding: 'utf8', env: GIT_ENV });
    assert.equal(r.status, status, `${script}: ${r.stderr}`);
    assert.match(r.stdout + r.stderr, beside);
    assert.ok((r.stdout + r.stderr).includes(`${key}: its words could not be read from ${path.join(dir, script).replace(/\.py$/, '-strings.csv')}.`), script);
  }
});

test('a script a session can fetch alone runs without its neighbors', () => {
  const dir = scratch('script-alone-');
  for (const script of ['skills/in-flight/in-flight.py', 'skills/user-calls/user-call.py']) {
    const { args, input, status, key, beside } = RUNS[script], name = path.basename(script);
    cpSync(path.join(repoRoot, script), path.join(dir, name));
    const r = spawnSync('python3', ['-B', path.join(dir, name), ...args], { cwd: repo, input, encoding: 'utf8', env: GIT_ENV });
    assert.equal(r.status, status, `${name}: ${r.stderr}`);
    assert.match(r.stdout + r.stderr, beside);
    assert.ok((r.stdout + r.stderr).includes(`${key}: its words are in `), name);
  }
});

// The app's prompts. derived-artifacts.test.mjs holds each file's region to the
// table; a key or a blank is wrong in the code that asks, so it is read there.
const at = (file) => readFileSync(path.join(repoRoot, file), 'utf8');
// The call that starts `text`, up to the parenthesis that ends it.
function callAt(text) {
  for (let end = text.indexOf(')'); end > 0; end = text.indexOf(')', end + 1))
    try { return acorn.parseExpressionAt(text.slice(0, end + 1), 0, { ecmaVersion: 'latest' }); } catch { /* not yet its end */ }
}
test('every prompt an app file asks for is a row with text, its blanks are filled, and every row is asked for', () => {
  const rows = Csv.rows(at(TABLE)), asked = new Set();
  for (const file of targets()) for (const m of at(file).matchAll(/\bwording\('/g)) {
    const [{ value: key }, blanks] = callAt(at(file).slice(m.index)).arguments, row = rows.find(r => r.key === key);
    assert.ok(row?.text, `${file}: ${TABLE} has text under ${key}`);
    assert.deepEqual((blanks?.properties || []).map(p => p.key.name).sort(),
      [...new Set(row.text.match(/(?<=\{)\w+(?=\})/g))].sort(), `${file} fills the blanks of ${key}`);
    asked.add(key);
  }
  assert.deepEqual(rows.map(r => r.key).sort(), [...asked].sort(), 'every row is one a file asks for, once');
});

test('a file that holds the app\'s prompts is one the commit rule writes, and one that asks for a missing row is not written', () => {
  const held = execFileSync('git', ['grep', '-l', '-F', `// <agent-prompts from ${TABLE}>`, '--', 'lib', 'app', 'pages', 'popups', 'userscripts'], { cwd: repoRoot, encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(targets().toSorted(), held.toSorted());
  const [file] = held;
  assert.throws(() => render(file, at(file) + "\nwording('no_such_key')", Csv.rows(at(TABLE))), /asks for no_such_key/);
  assert.throws(() => render(file, at(file).replace('// </agent-prompts>', ''), []), /has 0 regions/);
});
