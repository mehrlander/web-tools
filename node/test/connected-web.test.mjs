// The index's folder tier: a derived edge, never mixed with the references people wrote.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

function build(files) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'connected-web-'));
  try {
    const home = path.join(dir, 'home'), out = path.join(dir, 'out');
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(home, name)), { recursive: true });
      writeFileSync(path.join(home, name), text);
    }
    const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: home });
    git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'fixture');
    const none = path.join(dir, 'none');
    execFileSync('python3', [path.join(repoRoot, 'python/connected-web.py'), '--repo', 'home=' + home,
      ...['web-tools', 'web-tools-private', 'budget-drs'].flatMap(r => ['--repo', r + '=' + none]), '--out', out], { stdio: 'pipe' });
    const read = f => readFileSync(path.join(out, f), 'utf8');
    return { map: JSON.parse(read('explore.json')), summary: JSON.parse(read('summary.json')), csv: read('edges.csv') };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('an unlinked file joins the nearest folder README, apart from the written links', () => {
  const { map, summary, csv } = build({
    'README.md': '# Root\n\n[Lab](lab/README.md)\n',
    'lab/README.md': '# Lab\n\n[Named](named.csv)\n',
    'lab/named.csv': 'a\n', 'lab/plain.csv': 'a\n', 'lab/deep/er/data.json': '{}\n',
    'lab/sub/README.md': '# Sub\n', 'lab/sub/run.py': '\n', 'lab/shot.png': 'x',
    'stray/alone.json': '{}\n', 'top.csv': 'a\n',
  });
  const key = i => map.nodes[i][0].replace('home:', '');
  assert.deepEqual(map.folders.map(p => p.map(key)).sort(), [
    ['lab/README.md', 'lab/deep/er/data.json'], ['lab/README.md', 'lab/plain.csv'],
    // A README is under its parent folder's README, not its own.
    ['lab/README.md', 'lab/sub/README.md'], ['lab/sub/README.md', 'lab/sub/run.py'],
  ]);
  // The root README would reach every file, so it hosts none.
  assert.deepEqual(map.isolated.map(key).filter(k => !map.folders.some(p => key(p[1]) === k)), ['stray/alone.json', 'top.csv']);
  assert.equal(map.isolated.length, 6, 'a file with only a folder README still counts as unlinked');
  assert.deepEqual(map.links.map(l => [key(l[0]), key(l[1]), l[2]]), [['README.md', 'lab/README.md', 2], ['lab/README.md', 'lab/named.csv', 2]]);
  assert.deepEqual(summary.tiers, { 2: 2, 4: 4 });
  assert.equal(csv.split('\n').filter(l => l.startsWith('4,folder README,')).length, 4);
});
