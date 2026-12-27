// The words the hooks send a session are the rows of skills/hooks/*-strings.csv,
// read by hook_strings.py and, in a hook that prints from the shell, hook_strings.sh.
// A live hook whose key is missing stays silent, so the key is named here; a row
// no hook asks for is wording no session can receive.
import { test } from 'node:test';
import assert from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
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
}

for (const [file, keys] of Object.entries(asked)) {
  test(`every key a hook asks ${file} for is a row with text, and every row is asked for`, () => {
    const rows = Csv.cells(read(file)).slice(1);  // [key, when, text]
    for (const key of keys) assert.ok(rows.find(r => r[0] === key)?.[2], `${file} has text under ${key}`);
    assert.deepEqual(rows.map(r => r[0]).sort(), [...keys].sort(), 'every row is one a hook asks for, once');
  });
}
