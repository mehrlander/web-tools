// lib/kits/crosswalk.js: the rows the Map's Records tab draws from
// web-tools-private's sessions/unified/crosswalk.csv. The CSV stays private, so
// these rows are written here in its columns; they cover each mark, each part
// and the quoting the parse must survive.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const window = {};
for (const kit of ['csv.js', 'crosswalk.js'])
  new Function('window', readFileSync(path.join(repoRoot, 'lib', 'kits', kit), 'utf8'))(window);
const { Crosswalk } = window;

const CSV = [
  'unified,concept,claude_code,codex,antigravity,relation,notes',
  'program,which program wrote the session,,engine,engine,same,"inferred, from the absence of engine"',
  'session_id,provider session id,session_id,session_id,session_id,same,',
  'source.items,native events kept verbatim,,source_items,source_items,native,',
  'usage.tokens,token totals,tokens,,,analog,',
  'counts.exchanges,prompt-reply exchanges,exchanges,exchanges,exchanges,same,',
  'prompts,owner prompts,prompts,prompts,prompts,same,',
  'prompts[].src,pointer to the native event,,prompts[].source_id,prompts[].source_item,same,',
  'injected[].text,injected text,injected[].body,injected[].text,injected[].body,same,',
  'results,tool results not tied to a call,,,tool_results,analog,',
  '',
].join('\r\n');

const rows = Crosswalk.rows(CSV);
const by = Object.fromEntries(rows.map(r => [r.unified, r]));

test('every data row parses, with quoted commas kept and the blank line dropped', () => {
  assert.equal(rows.length, 9);
  assert.equal(by.program.notes, 'inferred, from the absence of engine');
  assert.equal(by['usage.tokens'].relation, 'analog');
});

test('a mark compares the program path with the session/1 path', () => {
  const m = (u, k) => Crosswalk.mark(by[u], k);
  assert.equal(m('session_id', 'codex'), 'same');
  assert.equal(m('counts.exchanges', 'claude_code'), 'moved');
  assert.equal(m('injected[].text', 'codex'), 'same');
  assert.equal(m('injected[].text', 'claude_code'), 'renamed');
  assert.equal(m('prompts[].src', 'codex'), 'renamed');
  assert.equal(m('source.items', 'codex'), 'moved', 'the same path joined with an underscore is not a rename');
  assert.equal(m('usage.tokens', 'claude_code'), 'moved');
  assert.equal(m('program', 'codex'), 'renamed');
  assert.equal(m('program', 'claude_code'), 'gap');
});

test('each row gets its part, depth, cover and renamed flag', () => {
  assert.deepEqual(rows.map(r => r.part),
    ['session', 'session', 'source', 'usage', 'counts', 'rows', 'rows', 'rows', 'session']);
  assert.deepEqual(rows.filter(r => r.depth).map(r => r.unified), ['prompts[].src', 'injected[].text']);
  assert.equal(by.program.cover, 'codex+antigravity');
  assert.equal(by.results.cover, 'antigravity');
  assert.equal(by['session_id'].renamed, false);
  assert.equal(by['counts.exchanges'].renamed, false);
  assert.equal(by['injected[].text'].renamed, true);
});

test('a relation is a comparison only where two programs keep the field', () => {
  assert.deepEqual(rows.filter(r => !r.compared).map(r => r.unified), ['usage.tokens', 'results']);
  assert.ok(by['source.items'].compared && by.session_id.compared);
});

test('a cover reads as the programs that keep the field', () => {
  assert.equal(Crosswalk.coverLabel('claude_code+codex+antigravity'), 'All three');
  assert.equal(Crosswalk.coverLabel('codex'), 'Codex only');
  assert.equal(Crosswalk.coverLabel('claude_code+antigravity'), 'Claude + Antigravity');
});
