// skills/file-retrieval: corpus_search.py and read_doc.py run from where the
// plugin puts them, a folder in no repository, on the project the session is in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { put, scratch } from './scratch-git.mjs';

const plugin = path.join(scratch('plugin-'), 'file-retrieval');
cpSync(path.join(repoRoot, 'skills/file-retrieval'), plugin, { recursive: true });
const project = put(scratch('project-'), { '.git/HEAD': '', 'docs/a.md': '# A page\n\nhello there\n', 'docs/sub/b.md': 'other\n' });
const py = (script, cwd, ...args) => {
  const r = spawnSync('python3', [path.join(plugin, script), ...args], { cwd, encoding: 'utf8' });
  return { status: r.status, out: r.stdout, err: r.stderr };
};

test('the installed copy searches the project it is run in, from any folder of it', () => {
  for (const cwd of [project, path.join(project, 'docs/sub')]) {
    const r = py('corpus_search.py', cwd, 'hello');
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, /^\[docs\] docs\/a\.md  A page  \(1 matches\)\n[\s\S]*\n1 documents matched of 2 read\n$/);
    assert.match(py('read_doc.py', cwd, 'docs/a.md').out, /^# A page\npath: docs\/a\.md\n/);
  }
});

test('a search that read nothing does not answer like one that found nothing', () => {
  const nowhere = scratch('nowhere-');
  const lost = py('corpus_search.py', nowhere, 'hello');
  assert.deepEqual([lost.status, lost.out], [2, '']);
  assert.match(lost.err, /name the corpus with --root/);
  assert.equal(py('read_doc.py', nowhere, 'docs/a.md').status, 2);
  assert.match(py('corpus_search.py', nowhere, 'hello', '--root', path.join(nowhere, 'gone')).err, /is not a folder/);
  const empty = py('corpus_search.py', nowhere, 'hello', '--root', nowhere);
  assert.equal(empty.status, 2);
  assert.match(empty.err, /no document was read under /);
  assert.match(py('corpus_search.py', project, 'nothing-here').out, /^\n0 documents matched of 2 read\n$/);
});

test('files passed over are counted, and a source that is not in the list stops the search', () => {
  const dir = put(scratch('corpus-'), { 'docs/a.md': 'hello\n', 'docs/latin.md': new Uint8Array([0x68, 0xe9]), 'docs/big.md': 'hello '.repeat(900_000) });
  assert.match(py('corpus_search.py', dir, 'hello', '--root', dir).out, /\n1 documents matched of 1 read; 2 passed over \(not text, too large\)\n$/);
  const r = py('corpus_search.py', dir, 'hello', '--root', dir, '--source', 'docs', '--source', 'dcos');
  assert.equal(r.status, 1);
  assert.match(r.err, /no source matched \['dcos'\]/);
});
