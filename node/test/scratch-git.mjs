// Throwaway folders and git repositories for a test, removed when it exits.
//
//   const dir = scratch('look-');                a new folder
//   put(dir, { 'docs/a.md': '# A\n', 'x.json': { a: 1 } });
//
//   const repo = scratchRepo({ files: { 'docs/a.md': '# A\n' } });
//   repo.git('rev-parse', 'HEAD')                what git printed, trimmed
//   repo.put({ 'docs/a.md': '# B\n' });
//   repo.commit('Change', { 'docs/c.md': '# C\n' }, '2026-01-02T03:04:05Z');
//
//   scratchRepo({ files, origin: true })         and a bare origin, main pushed to it
//   scratchRepo({ files, at: path.join(dir, 'acme/widget') })   where it goes
//   gitWith('...')                               a git that fails or races on cue
//
// GIT_ENV is the environment for a script under test that runs git itself. It
// holds a name to commit under and leaves out the machine's git settings and any
// repository a hook has put in the environment. The settings
// in scratch.gitconfig turn off the maintenance git starts in the background
// after a commit or a push, whose lock file can go while a repository is being
// copied, which fails the copy. They are in a file because a push does not hand
// settings from the environment on to the repository that receives it.
//
// sourceAndRemote() and githubOver() answer GitHub's Git Data API from a real
// repository, for the change packages Stage applies. fake-gh.mjs is the fake for
// everything else.

import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const GIT_ENV = {
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))),
  GIT_CONFIG_GLOBAL: path.join(import.meta.dirname, 'scratch.gitconfig'), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
  GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com',
};
const run = (dir, args, opts = {}) =>
  execFileSync('git', args, { cwd: dir, env: GIT_ENV, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...opts });
const text = (dir, args, opts) => run(dir, args, opts).toString().trim();

const made = [];
// The path is the real one, so it equals what a script prints for its folder.
export function scratch(prefix = 'test-') {
  const dir = mkdtempSync(path.join(realpathSync(tmpdir()), prefix));
  if (!made.length) process.on('exit', () => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
  made.push(dir);
  return dir;
}

// Write files into a folder: text, bytes, or an object as JSON. null removes one.
export function put(dir, files) {
  for (const [name, v] of Object.entries(files)) {
    const file = path.join(dir, name);
    if (v === null) { rmSync(file, { recursive: true, force: true }); continue; }
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, typeof v === 'string' || v instanceof Uint8Array ? v : JSON.stringify(v, null, 2) + '\n');
  }
  return dir;
}

export const git = (dir, ...args) => text(dir, args);

// GIT_ENV with a `git` first on the PATH that runs the shell lines `before`, then
// the real one, which they can call as "$GIT": a command that fails, or another
// writer who lands a commit just as the script pushes.
//   gitWith('case " $* " in *" archive "*) echo "fatal: no answer" >&2; exit 128;; esac')
export function gitWith(before) {
  const bin = scratch('bin-'), real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  writeFileSync(path.join(bin, 'git'), `#!/bin/sh\nGIT=${real}\n${before}\nexec "$GIT" "$@"\n`, { mode: 0o755 });
  return { ...GIT_ENV, PATH: bin + path.delimiter + process.env.PATH };
}

// A repository with these files is built once and copied for each case after the
// first: a copy takes 2 ms where git takes 30, or 120 with an origin.
const built = new Map();
function build(files, origin, branch) {
  const key = JSON.stringify([files, origin, branch]);
  if (built.has(key)) return built.get(key);
  const dir = path.join(scratch('repo-'), 'repo');
  mkdirSync(dir);
  text(dir, ['init', '-q', '--template=', '-b', branch]);
  put(dir, files);
  text(dir, ['add', '-A']);
  text(dir, ['commit', '-q', '--allow-empty', '-m', 'seed']);
  if (origin) {
    text(dir, ['init', '-q', '--template=', '--bare', '-b', branch, dir + '.git']);
    text(dir, ['remote', 'add', 'origin', dir + '.git']);
    text(dir, ['push', '-q', '-u', 'origin', branch]);
  }
  built.set(key, dir);
  return dir;
}

export function scratchRepo({ files = { 'README.md': 'scratch\n' }, origin = false, branch = 'main', at = path.join(scratch('repo-'), 'repo') } = {}) {
  const from = build(files, origin, branch), bare = at + '.git', config = path.join(at, '.git/config');
  cpSync(from, at, { recursive: true, preserveTimestamps: true });
  if (origin) {
    cpSync(from + '.git', bare, { recursive: true });
    writeFileSync(config, readFileSync(config, 'utf8').replace(from + '.git', bare));
  }
  return {
    dir: at, origin: origin && bare,
    git: (...args) => text(at, args),
    put: (more) => put(at, more),
    // Commit everything, after writing `more`. Git dates commits to the second, so
    // a case that needs one commit after another gives each a date.
    commit(message, more = {}, date) {
      put(at, more);
      text(at, ['add', '-A']);
      text(at, ['commit', '-q', '--allow-empty', '-m', message], date && { env: { ...GIT_ENV, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
      return text(at, ['rev-parse', 'HEAD']);
    },
  };
}

// A source repository with a base commit and a head commit on `branch`, a
// second repository holding only the base (what GitHub has before the change
// lands), and the git-change/1 envelope between them. `base` and `head` write
// and stage their files, given the source folder and a git runner.
export function sourceAndRemote({ base, head, branch = 'codex/test-change' }) {
  const root = scratch('git-change-');
  const src = path.join(root, 'src'), remote = path.join(root, 'remote.git');
  const git = (...args) => text(src, args);
  text(root, ['init', '-q', '--initial-branch=main', src]);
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
    { cwd: src, env: GIT_ENV, stdio: 'pipe' });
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
      const env = { ...GIT_ENV, GIT_INDEX_FILE: path.join(dir, 'fake-index') };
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
      return { sha: text(dir, ['commit-tree', b.tree, ...b.parents.flatMap(x => ['-p', x])], { input: b.message }) };
    }
    if (p === 'git/refs') { text(dir, ['update-ref', b.ref, b.sha]); return {}; }
    throw new Error('the fake has no answer for ' + method + ' ' + p);
  };
}
