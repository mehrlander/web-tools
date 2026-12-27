#!/usr/bin/env node
// Seed the content index (lib/kits/content-index.js: state/content-index.json
// and its shards in the registry) from local checkouts, so the hourly crawl
// starts incremental instead of reading every text file in the estate through
// the API at FETCH_CAP files per repo per pass.
//
//   node node/content-index-seed.mjs [--registry ../web-tools-private] [--repo owner/name ...] [--write]
//
// Each repo is read at its checkout's origin/HEAD (else origin/main, origin/
// master, HEAD, the first that exists),
// from a checkout found the way node/workspace-paths.mjs finds one. The crawl
// then sees a tip that may lag the branch's by a few commits, lists the files
// once, and reads only the blobs that moved. A repo with no checkout keeps its
// manifest entry, and the crawl rebuilds it under the current rules.
//
// It reads paths before contents: the kit's path rules run on `git ls-tree`
// names first, and only the files they keep are sized and read, so a partial
// clone fetches nothing it would not index (wa-bills' 139,000 bill texts stay
// unread). Without --write it prints what it would store, with the measures.

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { repoRoot as root } from './repo-root.mjs';
import { findRepositoryCheckout } from './workspace-paths.mjs';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
const registry = argv.includes('--registry')
  ? path.resolve(root, opt('--registry'))
  : findRepositoryCheckout(root, 'web-tools-private') || path.resolve(root, '../web-tools-private');
const only = argv.flatMap((a, i) => a === '--repo' ? [argv[i + 1]] : []);
const write = argv.includes('--write');

const win = {};
for (const f of ['lib/kits/file-index.js', 'lib/kits/session-index.js', 'lib/kits/content-index.js'])
  new Function('window', readFileSync(path.join(root, f), 'utf8'))(win);
globalThis.window = win;
const CI = win.ContentIndex;

const files = JSON.parse(readFileSync(path.join(registry, 'state/files.json'), 'utf8'));
const manPath = path.join(registry, CI.MANIFEST);
const prevMan = existsSync(manPath) ? JSON.parse(readFileSync(manPath, 'utf8')) : null;
const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });

// cat-file --batch over `shas`: "<sha> <type> <size>\n<bytes>\n" per object.
function readBlobs(dir, shas) {
  const buf = spawnSync('git', ['-C', dir, 'cat-file', '--batch'], { input: shas.join('\n') + '\n', maxBuffer: 2 ** 31 }).stdout;
  const out = [];
  let at = 0;
  for (let i = 0; i < shas.length; i++) {
    const nl = buf.indexOf(10, at);
    const size = +buf.toString('latin1', at, nl).split(' ')[2];
    out.push(buf.toString('utf8', nl + 1, nl + 1 + size));
    at = nl + 1 + size + 1;
  }
  return out;
}
function sizesOf(dir, shas) {
  const res = spawnSync('git', ['-C', dir, 'cat-file', '--batch-check=%(objectsize)'], { input: shas.join('\n') + '\n', encoding: 'utf8', maxBuffer: 1 << 28 });
  return res.stdout.trim().split('\n').map(Number);
}

const got = {};
const t0 = Date.now();
for (const repo of Object.keys(files.repos || {})) {
  if (only.length && !only.includes(repo)) continue;
  if (CI.SKIP[repo]) { console.log(`${repo}: skipped by the kit (${CI.SKIP[repo]})`); continue; }
  const dir = findRepositoryCheckout(root, repo);
  if (!dir) { console.log(`${repo}: no checkout, left to the crawl`); continue; }
  const tip = ['origin/HEAD', 'origin/main', 'origin/master', 'HEAD']
    .find(r => { try { git(dir, 'rev-parse', '--verify', '-q', r + '^{commit}'); return true; } catch { return false; } });
  const sha = git(dir, 'rev-parse', tip + '^{commit}').trim();
  const listed = git(dir, 'ls-tree', '-r', '-z', sha).split('\0').flatMap(line => {
    const m = /^\d+ blob ([0-9a-f]{40})\t(.+)$/s.exec(line);
    return m && CI.indexable(repo, m[2]) ? [{ blob: m[1], path: m[2] }] : [];
  });
  const sizes = sizesOf(dir, listed.map(b => b.blob));
  const keep = listed.filter((b, i) => CI.indexable(repo, b.path, sizes[i]));
  const texts = readBlobs(dir, keep.map(b => b.blob));
  const entries = {};
  keep.forEach((b, i) => { entries[b.path] = { blob: b.blob.slice(0, 12), terms: CI.termsOf(CI.kindOf(b.path), texts[i]) }; });
  const paths = Object.keys(entries);
  const kinds = {};
  for (const p of paths) kinds[CI.kindOf(p)] = (kinds[CI.kindOf(p)] || 0) + 1;
  const shards = CI.split(repo, entries, prevMan?.repos?.[repo]?.shards);
  got[repo] = { sha, rules: CI.RULES, read: CI.READ, docs: paths.length, pending: 0,
    kinds: Object.fromEntries(Object.keys(CI.KINDS).filter(k => kinds[k]).map(k => [k, kinds[k]])), shards };
  const bytes = shards.reduce((n, s) => n + JSON.stringify(s.doc).length, 0);
  console.log(`${repo}: ${paths.length} files at ${sha.slice(0, 7)}, ${shards.length} shard(s), ${(bytes / 1e6).toFixed(2)} MB; `
    + Object.entries(got[repo].kinds).map(([k, n]) => `${n} ${k}`).join(', '));
}

const scope = [...new Set([...Object.keys(prevMan?.repos || {}), ...Object.keys(got)])];
const man = CI.buildManifest(prevMan, got, scope, new Date().toISOString());
if (prevMan?.runs) man.runs = prevMan.runs;
const all = Object.values(got).flatMap(e => e.shards);
const raw = all.reduce((n, s) => n + JSON.stringify(s.doc).length, 0);
const gz = all.reduce((n, s) => n + gzipSync(JSON.stringify(s.doc)).length, 0);
console.log(`Seeded ${Object.keys(got).length} repo(s): ${all.length} shards, ${(raw / 1e6).toFixed(2)} MB, ${(gz / 1e6).toFixed(2)} MB gzipped, in ${Date.now() - t0} ms.`);
console.log('Coverage: ' + man.coverage.statement);
if (!write) { console.log(`Dry run: would write ${path.relative(root, manPath)} and its shards.`); process.exit(0); }
mkdirSync(path.join(registry, CI.SHARD_DIR), { recursive: true });
for (const s of all) writeFileSync(path.join(registry, s.path), JSON.stringify(s.doc));
writeFileSync(manPath, JSON.stringify(man, null, 1));
console.log(`Wrote ${path.relative(root, manPath)} and ${all.length} shard(s).`);
for (const p of CI.orphanShards(man, readdirSync(path.join(registry, CI.SHARD_DIR)).map(f => CI.SHARD_DIR + '/' + f))) {
  unlinkSync(path.join(registry, p));
  console.log(`Deleted ${p}: the manifest no longer names it.`);
}
