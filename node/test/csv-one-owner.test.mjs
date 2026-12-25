// ONE CSV PARSE. lib/kits/csv.js is the quote-aware line split, and the
// registry loader (node/build/registries-load.mjs) reads it through
// node/build/kit-shim.mjs, so the commit hook and the Map's Registries tab
// parse a registry with the same code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const OWNER = 'lib/kits/csv.js';
// Each file with a loop of its own, and why. The list may only shrink.
const OTHERS = {
  'node/test/context-sources.test.mjs': "counts a line's fields and reads none",
  'lib/alpineComponents/stage.js': 'counts the delimiters of a pasted grid and reads none',
  'lib/alpineComponents/viewer.js': 'reads tabs, and fields that hold line breaks, which csv.js leaves out on purpose',
  'lib/kits/text-collection.js': 'its cells hold line breaks',
};
// The shape of the copies: a character loop that toggles on a double quote,
// under the usual names or on the line that compares with one.
const QUOTE_LOOP = /\bin(?:Q|Quotes?)\s*=\s*(?:true|false|!)|['"`]"['"`].*\b(\w+)\s*=\s*!\s*\1\b|\bquoted\s*=\s*(?:true|false)\b/;

// A copy under any other name still has to look at the next character for the
// second of a doubled quote.
const DOUBLED = /\[\w+ \+ 1\] === '"'/;
const files = execFileSync('git', ['ls-files', '-z', 'lib', 'node', 'pages', 'app', 'popups'], { cwd: repoRoot, encoding: 'utf8' })
  .split('\0').filter((f) => /\.(m?js|html)$/.test(f) && f !== OWNER && !OTHERS[f] && !/^lib\/vendor\/|\.min\.js$|^pages\/(drop|scratch)\//.test(f));

test('only csv.js carries a quote-aware CSV loop, but for the four that say why', () => {
  const offenders = files.filter((f) => QUOTE_LOOP.test(readFileSync(join(repoRoot, f), 'utf8')));
  assert.deepEqual(offenders, [], 'these parse CSV by hand; read lib/kits/csv.js (window.Csv, or node/build/kit-shim.mjs in Node)');
  // own way: it reads this checkout's own files, whole
  assert.deepEqual(files.filter((f) => !/^node\//.test(f) && DOUBLED.test(readFileSync(join(repoRoot, f), 'utf8'))), [], 'a CSV loop under another name');
});

test('the registry loader exports the kit\'s own functions', async () => {
  const m = await import('../build/registries-load.mjs');
  const { Csv } = (await import('../build/kit-shim.mjs')).loadKit(repoRoot, OWNER);
  assert.equal(m.parseCsv('a,b\n"x,1",2\n')[0].a, 'x,1');
  assert.equal(m.parseCsv.toString(), Csv.rows.toString(), 'parseCsv is the kit\'s own rows, not a second reader');
  assert.deepEqual(m.parseCsv('a, b\n x , 2\n'), Csv.rows('a, b\n x , 2\n'), 'and it reads a padded row as the kit does');
  assert.deepEqual(Csv.parseLine('"a ""q""",b'), ['a "q"', 'b'],
    'doubled quotes decode to a literal quote inside the field');
  assert.deepEqual(m.parseCsvLine('"a ""q""",b'), Csv.parseLine('"a ""q""",b'));
  assert.equal(m.joinList(['x;y', 'z']), Csv.join(['x;y', 'z']));
  assert.deepEqual(m.splitList(m.joinList(['x;y', 'z'])), ['x;y', 'z'], 'a delimiter inside a value survives the round trip');
});

test('list cells keep the next value separate when a value ends in a backslash', async () => {
  const registry = await import('../build/registries-load.mjs');
  const { Csv } = (await import('../build/kit-shim.mjs')).loadKit(repoRoot, OWNER);
  const values = ['folder\\', 'next'];
  assert.deepEqual(Csv.split(Csv.join(values)), values);
  const text = registry.writeCsv([{ id: 'paths', values }], ['id', 'values']);
  const [row] = registry.parseCsv(text);
  assert.deepEqual(registry.splitList(row.values), values,
    'a generated registry cell keeps both entries when the browser reads the same format');
});

test('list escaping round-trips backslashes, semicolons, Unicode and empty values', async () => {
  const registry = await import('../build/registries-load.mjs');
  const { Csv } = (await import('../build/kit-shim.mjs')).loadKit(repoRoot, OWNER);
  const atoms = ['', 'plain', 'café 🚀', ';', '\\', '\\\\', '\\;', ';\\', '\\\\;\\\\',
    'unknown\\q', 'tail\\', 'comma, "quote"'];
  const cases = atoms.flatMap(a => [[a], ...atoms.map(b => [a, b])]);
  cases.push(atoms);
  for (const values of cases) {
    assert.deepEqual(Csv.split(Csv.join(values)), values, JSON.stringify(values));
    assert.deepEqual(registry.splitList(registry.joinList(values)), values, JSON.stringify(values));
    const text = registry.writeCsv([{ id: 'sample', values }], ['id', 'values']);
    const [row] = Csv.rows(text);
    assert.deepEqual(Csv.split(row.values), values, 'serialized registry cell: ' + JSON.stringify(values));
  }
});

test('list reads consume recognized escapes once and preserve other backslashes', async () => {
  const registry = await import('../build/registries-load.mjs');
  const { Csv } = (await import('../build/kit-shim.mjs')).loadKit(repoRoot, OWNER);
  for (const split of [Csv.split, registry.splitList]) {
    assert.deepEqual(split('unknown\\q;tail\\'), ['unknown\\q', 'tail\\']);
    for (let count = 0; count <= 6; count++) {
      const text = 'left' + '\\'.repeat(count) + ';right';
      const left = 'left' + '\\'.repeat(Math.floor(count / 2));
      const expected = count % 2 ? [left + ';right'] : [left, 'right'];
      assert.deepEqual(split(text), expected, 'backslashes before separator: ' + count);
    }
  }
  assert.deepEqual(Csv.split(''), [''], 'the low-level decoder retains an empty value');
  assert.deepEqual(Csv.split(';'), ['', '']);
  assert.deepEqual(Csv.list(''), [], 'a blank registry cell means no asserted list');
  assert.deepEqual(Csv.list(' ; value ; '), ['value'], 'list() still trims and drops empty values');
  assert.equal(Csv.join([]), '', 'an empty array keeps its existing wire format');
});
