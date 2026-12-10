#!/usr/bin/env node
// Seed document contributor evidence from local Git, without changing the
// document index's counts or content heads. Read-only unless --out or --write
// is named. --write folds only authorship into a fresh read of the registry.
//
// node node/doc-authors-seed.mjs [--registry DIR] [--ref origin/main] [--repo owner/name ...]
//                              [--out FILE] [--write]
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot as root } from './repo-root.mjs';
import { findRepositoryCheckout } from './workspace-paths.mjs';

const win = {};
for (const file of ['lib/kits/assistant-mark.js', 'lib/kits/repo-address.js', 'lib/kits/doc-authors.js'])
  new Function('window', readFileSync(path.join(root, file), 'utf8'))(win);
const A = win.DocAuthors;
const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });

export function parseLog(text) {
  return text.split('\x1e').filter(s => s.trim()).map(chunk => {
    const [sha, parents, message, ...tail] = chunk.split('\x1f');
    const tokens = tail.join('\x1f').split('\0'), files = [];
    for (let i = 0; i < tokens.length;) {
      const status = tokens[i++].trim();
      if (!status) continue;
      const old = tokens[i++];
      if (/^[RC]\d+$/.test(status)) files.push({ status, previous_filename: old, filename: tokens[i++] });
      else files.push({ status, filename: old });
    }
    return { sha: sha.trim(), parents: parents.trim().split(/\s+/).filter(Boolean), message, files };
  });
}

export function history(dir, ref, base = '') {
  const log = git(dir, 'log', '--reverse', '--no-merges', '--format=%x1e%H%x1f%P%x1f%B%x1f', '--name-status', '-z', '-M',
    base ? base + '..' + ref : ref, '--', ':(glob,icase)**/*.md', ':(glob,icase)**/*.markdown');
  return parseLog(log);
}

function registryFiles(registry, ref = '') {
  if (!ref) {
    const dir = path.join(registry, 'user-calls');
    return new Map(['state/docs.json', ...(existsSync(dir) ? readdirSync(dir, { withFileTypes: true })
      .filter(f => f.isFile()).map(f => 'user-calls/' + f.name) : [])]
      .map(p => [p, readFileSync(path.join(registry, p), 'utf8')]));
  }
  const entries = git(registry, 'ls-tree', '-r', ref, '--', 'state/docs.json', 'user-calls').trim().split('\n').flatMap(line => {
    const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(line);
    return m ? [{ sha: m[1], path: m[2] }] : [];
  });
  const batch = spawnSync('git', ['-C', registry, 'cat-file', '--batch'], {
    input: entries.map(e => e.sha).join('\n') + '\n', maxBuffer: 1 << 28,
  });
  if (batch.status !== 0) throw new Error('registry blobs could not be read');
  let at = 0;
  return new Map(entries.map(e => {
    const end = batch.stdout.indexOf(10, at), size = +batch.stdout.toString('ascii', at, end).split(' ')[2];
    const text = batch.stdout.toString('utf8', end + 1, end + 1 + size);
    at = end + 1 + size + 1;
    return [e.path, text];
  }));
}

function heldRefs(files) {
  const out = new Map();
  for (const [file, text] of files) {
    if (!file.startsWith('user-calls/') || !file.endsWith('.json')) continue;
    try {
      const c = JSON.parse(text), answers = files.get(file.replace(/\.json$/, '.answers.jsonl'));
      if (c.kind !== 'documentation' || c.status === 'closed' || answers?.trim()) continue;
      const f = win.RepoAddress.parse(c.file), ref = f?.branch || f?.ref;
      if (!f?.repo || !ref || ref === 'main') continue;
      if (!out.has(f.repo)) out.set(f.repo, new Set());
      out.get(f.repo).add(ref);
    } catch { /* unreadable calls supply no ref */ }
  }
  return out;
}

export function seed(registry, { repos = [], ref = '', checkout = repo => findRepositoryCheckout(root, repo) } = {}) {
  const source = registryFiles(registry, ref), index = JSON.parse(source.get('state/docs.json'));
  const held = heldRefs(source), updates = {}, reports = [];
  for (const [repo, entry] of Object.entries(index.repos || {})) {
    if (repos.length && !repos.includes(repo)) continue;
    const dir = checkout(repo);
    if (!dir || !entry.sha) { reports.push({ repo, skipped: 'no local checkout or indexed head' }); continue; }
    try {
      git(dir, 'cat-file', '-e', entry.sha + '^{commit}');
      const complete = git(dir, 'rev-parse', '--is-shallow-repository').trim() === 'false';
      const main = A.snapshot(history(dir, entry.sha), { sha: entry.sha, complete });
      const refs = {};
      for (const ref of held.get(repo) || []) {
        let sha = '';
        for (const candidate of ['refs/remotes/origin/' + ref, 'refs/heads/' + ref]) {
          try { sha = git(dir, 'rev-parse', '--verify', candidate + '^{commit}').trim(); break; } catch {}
        }
        if (!sha) { refs[ref] = { sha: '', base: entry.sha, complete: false, files: {} }; continue; }
        refs[ref] = A.snapshot(history(dir, sha, entry.sha), { sha, base: entry.sha, complete, inherited: main.files });
      }
      updates[repo] = { version: A.VERSION, main, refs };
      reports.push({ repo, complete, files: Object.keys(main.files).length, refs: Object.keys(refs).length,
        bytes: Buffer.byteLength(JSON.stringify(updates[repo])) });
    } catch (e) { reports.push({ repo, skipped: String(e.message).split('\n')[0] }); }
  }
  return { updates, reports };
}

export function fold(index, updates) {
  return { ...index, repos: Object.fromEntries(Object.entries(index.repos || {}).map(([repo, entry]) =>
    [repo, updates[repo] ? { ...entry, authorship: updates[repo] } : entry])) };
}

export function main(argv = process.argv.slice(2)) {
  const arg = (name, fallback = '') => { const i = argv.indexOf(name); return i < 0 ? fallback : argv[i + 1]; };
  const registry = path.resolve(arg('--registry', findRepositoryCheckout(root, 'web-tools-private') || '../web-tools-private'));
  const ref = arg('--ref');
  const repos = argv.flatMap((v, i) => v === '--repo' ? [argv[i + 1]] : []);
  const { updates, reports } = seed(registry, { repos, ref });
  for (const report of reports) console.log(JSON.stringify(report));
  if (argv.includes('--write') || argv.includes('--out')) {
    const file = path.join(registry, 'state/docs.json');
    const current = JSON.parse(argv.includes('--out') && ref ? registryFiles(registry, ref).get('state/docs.json') : readFileSync(file, 'utf8'));
    const output = argv.includes('--out') ? path.resolve(arg('--out')) : file;
    writeFileSync(output, JSON.stringify(fold(current, updates), null, 2) + '\n');
  }
  return reports.some(r => r.skipped) ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = main();
