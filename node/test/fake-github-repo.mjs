// A GitHub Git Data API over a real local repository, for tests of the change
// packages Stage applies. The trees, hashes and refusals are Git's own.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const run = (dir, args, opts = {}) =>
  execFileSync('git', args, { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...opts });
const text = (dir, args, opts) => run(dir, args, opts).toString().trim();

// A source repository with a base commit and a head commit on `branch`, a
// second repository holding only the base (what GitHub has before the change
// lands), and the git-change/1 envelope between them. `base` and `head` write
// and stage their files, given the source folder and a git runner.
export function sourceAndRemote({ base, head, branch = 'codex/test-change' }) {
  const root = mkdtempSync(path.join(tmpdir(), 'git-change-remote-'));
  process.on('exit', () => rmSync(root, { recursive: true, force: true }));
  const src = path.join(root, 'src'), remote = path.join(root, 'remote.git');
  const git = (...args) => text(src, args);
  text(root, ['init', '-q', '--initial-branch=main', src]);
  git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.com');
  base(src, git);
  git('add', '-A'); git('commit', '-qm', 'Base');
  const baseSha = git('rev-parse', 'HEAD');
  text(root, ['clone', '-q', '--bare', '--no-local', src, remote]);
  git('checkout', '-qb', branch);
  head(src, git);
  git('add', '-A'); git('commit', '-qm', 'Change');
  const file = path.join(root, 'change.git-change.json');
  const script = path.resolve(import.meta.dirname, '../git-change.mjs');
  execFileSync(process.execPath, [script, '--base', baseSha, '--branch', branch, '--repo', 'mehrlander/web-tools', '--out', file],
    { cwd: src, stdio: 'pipe' });
  return { src, remote, git, baseSha, branch, json: readFileSync(file, 'utf8'), headTree: git('rev-parse', 'HEAD^{tree}') };
}

const refused = (status, message) => Object.assign(new Error('GitHub Error ' + status + ': ' + message), { status });

// GH.req's paths, answered from `dir`. `asked` collects them.
export function githubOver(dir, asked = []) {
  const typeOf = (sha) => { try { return text(dir, ['cat-file', '-t', sha]); } catch { return ''; } };
  const need = (sha, type) => { if (typeOf(sha) !== type) throw refused(404, 'Not Found'); };
  return async (p, { method = 'GET', body } = {}) => {
    asked.push(method + ' ' + p);
    const b = body && JSON.parse(body);
    if (p === '') return { default_branch: 'main' };
    let m;
    if (method === 'GET') {
      if ((m = /^git\/commits\/(\w+)$/.exec(p))) {
        need(m[1], 'commit');
        return { sha: m[1], tree: { sha: text(dir, ['rev-parse', m[1] + '^{tree}']) } };
      }
      if ((m = /^git\/trees\/(\w+)$/.exec(p))) {
        need(m[1], 'tree');
        const tree = run(dir, ['ls-tree', '-z', m[1]]).toString().split('\0').filter(Boolean).map(l => {
          const [, mode, type, sha, name] = /^(\d+) (\w+) (\w+)\t([^]*)$/.exec(l);
          return { path: name, mode, type, sha };
        });
        return { sha: m[1], tree, truncated: false };
      }
      if ((m = /^git\/blobs\/(\w+)$/.exec(p))) {
        need(m[1], 'blob');
        return { sha: m[1], encoding: 'base64', content: run(dir, ['cat-file', 'blob', m[1]]).toString('base64') };
      }
      if ((m = /^git\/ref\/heads\/(.+)$/.exec(p))) {
        try { return { object: { sha: text(dir, ['rev-parse', '--verify', 'refs/heads/' + m[1]]) } }; }
        catch { throw refused(404, 'Not Found'); }
      }
    }
    if (p === 'git/blobs') return { sha: text(dir, ['hash-object', '-w', '--stdin'], { input: Buffer.from(b.content, 'base64') }) };
    if (p === 'git/trees') {
      const env = { ...process.env, GIT_INDEX_FILE: path.join(dir, 'fake-index') };
      text(dir, ['read-tree', b.base_tree], { env });
      const held = new Set(text(dir, ['ls-files'], { env }).split('\n'));
      const gone = b.tree.find(e => e.sha === null && !held.has(e.path));
      if (gone) throw refused(422, 'no such path ' + gone.path);
      text(dir, ['update-index', '--replace', '--index-info'], { env,
        input: b.tree.map(e => (e.sha === null ? '0 ' + '0'.repeat(40) : e.mode + ' ' + e.sha) + '\t' + e.path + '\n').join('') });
      try { return { sha: text(dir, ['write-tree'], { env }) }; }
      catch (e) { throw refused(422, String(e.stderr)); }
    }
    if (p === 'git/commits') {
      const who = { GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' };
      return { sha: text(dir, ['commit-tree', b.tree, ...b.parents.flatMap(x => ['-p', x])], { input: b.message, env: { ...process.env, ...who } }) };
    }
    if (p === 'git/refs') { text(dir, ['update-ref', b.ref, b.sha]); return {}; }
    throw new Error('the fake has no answer for ' + method + ' ' + p);
  };
}
