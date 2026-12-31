#!/usr/bin/env node
// activity-crawl.mjs — refresh state/activity.json from outside a browser, so a
// merge to main updates the Activity view instead of the cache waiting for
// whoever opens the app next.
//
//   npm run activity-refresh -- --repo mehrlander/home [--repo …] [--git-repo owner/repo=path] [--dry-run]
//   npm run activity-refresh -- --all [--dry-run]
//
// The crawl itself is lib/kits/activity-crawl.js and the fold is
// lib/kits/repo-activity-cache.js, both of them the same files the app loads,
// so this is a second CALLER and not a second crawler. What is local to this
// file is the part the shell keeps in the page: which repos to crawl, reading
// the prior cache, and the commit.
//
// WHERE IT CAN RUN, and the finding that decides it: GitHub Actions, not a
// Claude Code session. One of the crawl's reads is GraphQL, the dated branch
// walk (gh.branchesDatedSessions), and a session's proxy answers
// api.github.com/graphql with 403. Without the walk the crawl keeps every stored
// entry (kits/activity-crawl.js), so the preflight below stops a pass that could
// only spend calls and store nothing.
//
// THE LOG IS PUBLIC, since Actions runs this in web-tools: a repository is named,
// never a path in one or a file's text (`said`).
//
// Credentials: GH_TOKEN (or GITHUB_TOKEN) reads the crawled repos, and
// GH_WRITE_TOKEN writes the registry if it is set, falling back to the read
// token when it is not. A workflow's own GITHUB_TOKEN reaches neither, since
// both live in other repositories. The split is worth taking: the read token is
// the one that has to name every estate repo, and a fine-grained PAT grants the
// same permissions to every repository it selects, so one token doing both jobs
// is a write token for the whole estate. Two tokens make it a read token for the
// estate and a write token for one repo.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadKit } from './build/kit-shim.mjs';
import { createGitBatch, createGitClient, parseGitRepoArgs } from './git-gh.mjs';
import { installTrafficMeter, said } from './gh-traffic.mjs';
import { repoRoot as root } from './repo-root.mjs';

const REGISTRY = 'mehrlander/web-tools-private';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const values = (name) => argv.reduce((out, a, i) => (a === name && argv[i + 1] ? [...out, argv[i + 1]] : out), []);

const dryRun = flag('--dry-run');
const wantAll = flag('--all');
const named = values('--repo').map(r => (r.includes('/') ? r : `mehrlander/${r}`));
let gitRepos;
try { gitRepos = parseGitRepoArgs(values('--git-repo')); }
catch (e) { console.error(e.message); process.exit(2); }
if (!wantAll && !named.length) {
  console.error('usage: activity-crawl.mjs (--repo <owner/name> … | --all) [--git-repo <owner/name>=<path>] [--dry-run]');
  process.exit(2);
}
// A repository_dispatch payload reaches this argument, so it is shaped here
// before it reaches a URL. Membership is checked separately below; this is the
// cheaper question of whether the string is a repo name at all.
for (const r of named) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(r)) {
    console.error(`not a repository name: ${r}`);
    process.exit(2);
  }
}

const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
const writeToken = process.env.GH_WRITE_TOKEN || token;
if (!token) {
  console.error('No token. Set GH_TOKEN to one that can read the estate repos, and GH_WRITE_TOKEN to one that can write ' + REGISTRY + '.');
  process.exit(1);
}

// ── Load the browser files, as browser files ────────────────────────────────
// gh-api.js is an ES module whose bootstrap is guarded on `window`, so Node
// imports it and gets the class alone. Everything else is an IIFE that attaches
// to `window`, which is the shape node/check-branch-status.mjs already reads
// this way: one object stands in for the page, and the kits see each other on it.
const { default: GH } = await import(pathToFileURL(path.join(root, 'lib/gh-api.js')).href);
const win = { GH };
globalThis.window = win;
for (const file of ['lib/gh-fetch.js', 'lib/gh-store.js', 'lib/gh-transfer.js', 'lib/kits/csv.js',
                    'lib/kits/crawl-runs.js', 'lib/kits/branch-status.js',
                    'lib/kits/repo-checks.js', 'lib/kits/repo-config-cache.js',
                    'lib/kits/repo-activity-cache.js', 'lib/kits/activity-crawl.js',
                    'lib/kits/file-index.js', 'lib/kits/assistant-mark.js', 'lib/kits/doc-authors.js', 'lib/kits/doc-index.js',
                    'lib/kits/session-index.js', 'lib/kits/content-index.js']) {
  loadKit(root, file, win);
}
const { ActivityCrawl: C, BranchStatus: B, RepoActivityCache: A, RepoConfigCache: CC, RepoChecks, CrawlRuns, FileIndex: FI, DocIndex: DI, ContentIndex: CI } = win;

const meter = installTrafficMeter({
  caller: 'activity-crawl',
  GH,
  etagCachePath: process.env.GH_ETAG_CACHE || '',
  tallyOutPath: process.env.GH_TALLY_OUT || '',
});
process.once('exit', () => meter.finish());

const gitBatches = new Map();
const batchFor = (repo) => {
  const dir = gitRepos.get(repo);
  if (!dir) return null;
  if (!gitBatches.has(repo)) gitBatches.set(repo, createGitBatch(dir));
  return gitBatches.get(repo);
};
const makeRepoGH = (repo, ref) => {
  const real = new GH({ token, repo, ref });
  const dir = gitRepos.get(repo);
  return dir ? createGitClient(real, dir, { batch: batchFor(repo) }) : real;
};
const closeBatches = () => Promise.all([...gitBatches.values()].map(b => b.close().catch(() => {})));

// ── The preflight the header explains ───────────────────────────────────────
{
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'query { viewer { login } }' }),
  });
  // A spent allowance is answered with status 200 and `errors`.
  const text = await res.text();
  let errors = null;
  try { errors = JSON.parse(text).errors; } catch { errors = ['not JSON']; }
  if (!res.ok || errors?.length) {
    const detail = text.slice(0, 200).replace(/\s+/g, ' ');
    console.error(`GraphQL is unreachable (${res.status}${res.ok ? ' with errors' : ''}), so no branch list would come with its dates and nothing could be stored.`);
    console.error('Detail: ' + detail);
    console.error('Run this from GitHub Actions. A Claude Code session cannot POST GraphQL.');
    process.exit(1);
  }
}

const t0 = Date.now();
const reg = new GH({ token: writeToken, repo: REGISTRY, ref: 'main' });
// A run's writes say so, since its token commits as the owner and its subjects
// are the app's own: the subject contract in lib/kits/write-kinds.js.
const VIA = process.env.GITHUB_ACTIONS === 'true' ? ' via Actions' : '';

// Estate membership and each repo's own .web-tools.json, from the config cache
// the sibling crawl maintains. Same rule the shell applies: `estate: true`, less
// whatever the registry's own config hides.
// THE FIRST READ A NEW TOKEN MAKES, and therefore the one that has to explain
// itself. GitHub answers a repository the credential cannot see with 404 rather
// than 403, so the bare error reads as a missing file and is a missing
// permission. Measured on this job's first live run, 2026-09-19: the token
// authenticated (the preflight passed, the rate-limit header came back) and
// still could not see the registry.
let configs;
try {
  configs = JSON.parse((await reg.get(CC.CACHE_PATH, GH.FRESH)).text);
} catch (e) {
  if (e?.status === 404 || e?.status === 403) {
    console.error(`Cannot read ${CC.CACHE_PATH} in ${REGISTRY} (HTTP ${e.status}).`);
    console.error('The token reached GitHub, so this is what it is allowed to see rather than whether it works.');
    console.error('A fine-grained token needs that repository in its selection, with Contents read.');
    console.error('A classic token needs the `repo` scope; one with no scopes reads public repositories only.');
    process.exit(1);
  }
  console.error(`Cannot read ${CC.CACHE_PATH}: ${said(e)}`);
  process.exit(1);
}
const hidden = new Set(configs.repos?.[REGISTRY]?.config?.hidden || []);
const members = Object.entries(configs.repos || {})
  .filter(([name, e]) => e?.config?.estate === true && !hidden.has(name))
  .map(([name]) => name);
const cfgByName = new Map(Object.entries(configs.repos || {}).map(([name, e]) => [name, e?.config || null]));

const targets = wantAll ? members : named.filter(r => {
  if (members.includes(r)) return true;
  console.warn(`skipping ${r}: not an estate member in state/configs.json, so the Activity view would not show it`);
  return false;
});
if (!targets.length) {
  console.log('Nothing to crawl.');
  process.exit(0);
}

// The prior cache, read once for the scan gate. It is read AGAIN below, just
// before the fold, for the same reason the shell re-reads: a crawl takes a
// while, and folding over the copy read before it would revert whatever landed
// in between. A save that meets another write folds again (saveActivity).
let base = await readCache();
let prev = base?.doc || null;
const atStart = prev;

const prevMaxPrUpdated = entry => {
  let max = '';
  for (const pr of entry?.openPRs || []) if (pr?.updatedAt && pr.updatedAt > max) max = pr.updatedAt;
  for (const pr of entry?.branchPRs || []) if (pr?.updatedAt && pr.updatedAt > max) max = pr.updatedAt;
  return max;
};

const now = Date.now();
const fetched = {};
const failed = [];
for (const repo of targets) {
  let meta = null;
  // Absolute path, so this is the repo listing's row read one repo at a time:
  // `pushed_at` and `default_branch` are all the crawl wants from it.
  try { meta = await new GH({ token }).req('/repos/' + repo); }
  catch (e) { failed.push(repo); console.warn(`${repo}: cannot read the repo (${said(e)})`); continue; }
  const prevRepo = prev?.repos?.[repo];
  const pushedAt = meta?.pushed_at || '';
  const deep = C.needsScan(prevRepo, pushedAt);
  // In an hourly --all sweep, a repo whose pushed_at, branch-scan gate, and
  // latest PR timestamp all match the stored entry has nothing new to summarize.
  if (wantAll && prevRepo && pushedAt && prevRepo.pushedAt === pushedAt && !deep) {
    const mark = await new GH({ token, repo }).prWatermark().catch(() => null);
    if (mark && mark.updatedAt === prevMaxPrUpdated(prevRepo)) {
      console.log(`${repo}: unchanged (pushedAt and PR watermark match), carried`);
      continue;
    }
  }
  try {
    fetched[repo] = await C.crawlRepo(repo, meta, now, {
      makeGH: makeRepoGH,
      B, checks: RepoChecks, cfg: cfgByName.get(repo), deep, prev,
    });
    const scan = fetched[repo].scan;
    console.log(`${repo}: ${deep ? (scan ? `scanned ${scan.scanned} of ${scan.older} older branches` : 'scan did not complete') : 'summary only (not pushed since the last scan)'}`);
    if (fetched[repo].undated) console.warn(`${repo}: its branches did not read with their dates, listed without`);
    if ((deep && fetched[repo].partial) || fetched[repo].undated) failed.push(repo);
  } catch (e) {
    failed.push(repo);
    console.warn(`${repo}: crawl failed, its earlier entry stands (${said(e)})`);
  }
}

base = await readCache();
prev = base?.doc || null;
dropTaken(prev);
const nowISO = new Date().toISOString();
// The carry scope is what this pass SET OUT to cover, and the two modes differ.
// buildCache prunes anything outside it, which is how the cache tracks estate
// membership: an `--all` pass covers the estate, so a repo that has left it is
// meant to go, exactly as the browser's pass drops it. A single-repo pass covers
// one repo and knows nothing about the rest, so everything already in the cache
// carries; passing only the target's name there would delete the estate.
const carry = wantAll ? members : [...new Set([...Object.keys(prev?.repos || {}), ...targets])];
const next = A.buildCache(prev, fetched, nowISO, A.COMMIT_CAP, carry);
const changed = A.changedRepos(prev, next);

// The reads the document authors' walk may take to bring one repository level
// with its head. The busiest hour of the week to 2026-12-27 held 311 commits in
// one repository, which is 363 reads. A walk stops at the head, so an hour with
// fewer commits costs fewer.
const AUTHOR_WALK = 400;

// The file-name index (lib/kits/file-index.js), the same leg the app runs after
// its activity fold, and the documents index (lib/kits/doc-index.js) beside it.
// Both gate on the default-branch tips `next` now holds, so they run whether or
// not the activity document changed, and each commits on its own.
const INDEXES = [
  { kit: FI, label: 'File index', about: e => `${e.files} file names${e.collapsed ? `, ${e.collapsed} folder(s) counted` : ''}${e.truncated ? ', truncated' : ''}` },
  { kit: DI, label: 'Doc index', about: e => `${e.docs} documents, ${e.words} words${e.pending ? `, ${e.pending} pending` : ''}` },
];
for (const ix of INDEXES) {
  await crawlIndex(ix, targets, next).catch(e => {
    failed.push(ix.kit.CACHE_PATH);
    console.warn(`${ix.label}: ${said(e)}`);
  });
}
// The word index over the estate's text files (lib/kits/content-index.js),
// gated on the same default-branch tips; it lists each moved repo's files
// itself, since it covers more kinds than the documents index lists.
await crawlContent(targets, next).catch(e => {
  failed.push(CI.MANIFEST);
  console.warn(`Content index: ${said(e)}`);
});

await closeBatches();

if (!changed.length) {
  console.log(`No material change across ${targets.length} repo(s); nothing to commit.`);
  // The shards can still be behind the whole file (a first pass, a repo that
  // left the estate), and that is checked on every pass, not only a changed one.
  await syncShards(prev, next);
  process.exit(failed.length ? 1 : 0);
}
console.log('Changed: ' + changed.join(', '));
if (dryRun) {
  await syncShards(prev, next);
  console.log('Dry run: not committing.');
  process.exit(failed.length ? 1 : 0);
}

// The same subject the app writes, deliberately: kits/write-kinds.js classifies
// a commit by its subject line, and this IS the crawl, whatever ran it.
let saving = { prev, next, changed };
const { text } = await saveOver(A.CACHE_PATH, base, readCache, (held) => {
  if (held !== base) {
    const doc = held?.doc || null;
    dropTaken(doc);
    const again = A.buildCache(doc, fetched, nowISO, A.COMMIT_CAP, wantAll ? members : [...new Set([...Object.keys(doc?.repos || {}), ...targets])]);
    saving = { prev: doc, next: again, changed: A.changedRepos(doc, again) };
  }
  if (!saving.changed.length) return null;
  saving.next.runs = CrawlRuns.push(saving.prev?.runs, {
    at: nowISO, ms: Date.now() - t0,
    checked: targets.length, changed: saving.changed.length, failed: failed.length,
    pass: 'scan',
    // Which venue ran it. The ring's other entries all come from a browser, and a
    // reader comparing durations should be able to see that this one did not.
    via: 'ci',
  }) ?? saving.prev?.runs;
  return JSON.stringify(saving.next, null, 2);
}, 'Update activity cache (state/activity.json)' + VIA);
if (text != null) console.log(`Committed ${A.CACHE_PATH} (${saving.changed.length} repo(s) changed, ${Date.now() - t0}ms).`);
await syncShards(saving.prev, saving.next);
process.exit(failed.length ? 1 : 0);

// An entry another writer changed since this pass read it stands: the next pass
// compares it with GitHub and crawls it again if it is behind.
function dropTaken(doc) {
  for (const r of Object.keys(fetched)) if (doc?.repos?.[r]?.hash !== atStart?.repos?.[r]?.hash) delete fetched[r];
}

// Save a file the app writes too (GH.fold): the copy already read is the first
// one folded on, and a save that meets another write reads again and folds on that.
function saveOver(file, held, read, make, message) {
  let first = held;
  return reg.fold(file, async () => { const h = first; first = null; return h || read(); }, make, message);
}

// The per-repo files beside the whole (RepoActivityCache.saveShards), in one
// commit after it. A failure here costs the shards a pass, not the whole file,
// so it counts as a failed leg rather than stopping the run.
async function syncShards(before, after) {
  try {
    const plan = await A.saveShards(reg, before, after, { via: VIA, dryRun });
    if (!plan) { console.log('Activity shards: level with the whole file.'); return; }
    console.log(`Activity shards ${dryRun ? 'would write' : 'wrote'} ${plan.write.length}`
      + (plan.remove.length ? `, ${dryRun ? 'would delete' : 'deleted'} ${plan.remove.length}` : '')
      + ` under ${A.SHARD_DIR}/.`);
  } catch (e) {
    failed.push(A.SHARD_DIR);
    console.warn(`Activity shards: ${said(e)}`);
  }
}

function authorRefs(activity) {
  const refs = Object.fromEntries((activity?.scan?.branches || [])
    .filter(b => b.name?.startsWith('docs/')).map(b => [b.name, b.sha || '']));
  // Quick passes retain the older scan while updating open PRs. Match the
  // Docs view's priority, and leave unresolved heads for the live ref read.
  for (const pr of activity?.openPRs || []) {
    if (pr.head) refs[pr.head] = pr.headSha || refs[pr.head] || '';
  }
  return refs;
}

async function crawlIndex({ kit, label, about }, repos, act) {
  const t1 = Date.now();
  const readIndex = () => reg.get(kit.CACHE_PATH, GH.FRESH).then(r => ({ doc: JSON.parse(r.text), sha: r.sha }))
    .catch(e => { if (e?.status === 404) return null; throw e; });
  const read = await readIndex(), atRead = read?.doc || null;
  let prevIdx = atRead;
  const got = {};
  let calls = 0;
  for (const repo of repos) {
    const head = act?.repos?.[repo]?.recentCommits?.[0]?.sha || '';
    const activity = act?.repos?.[repo];
    const refs = authorRefs(activity);
    const e = await kit.crawlRepo(repo, head, { makeGH: makeRepoGH, prev: prevIdx?.repos?.[repo] || null, refs, authorWalk: AUTHOR_WALK })
      .catch(err => { console.warn(`${repo}: ${label.toLowerCase()} failed (${err?.message || err})`); return null; });
    // Nothing for a repository with a tip is a read that failed.
    if (e ? e.unread : head) failed.push(`${repo} ${kit.CACHE_PATH}`);
    if (!e) continue;
    got[repo] = e;
    if (!e.carried) { calls += e.calls || 0; console.log(`${repo}: ${about(e)}`); }
  }
  // Scoped like the activity carry: the whole membership on --all, otherwise
  // every repo already indexed plus the ones named, so a single-repo run never
  // drops the rest of the estate.
  // An entry another writer changed since the read above stands, as in dropTaken.
  let nextIdx, moved;
  const foldIdx = (doc) => {
    prevIdx = doc;
    const scope = wantAll ? members : [...new Set([...Object.keys(prevIdx?.repos || {}), ...repos])];
    const mine = Object.fromEntries(Object.entries(got).filter(([r]) => JSON.stringify(prevIdx?.repos?.[r]) === JSON.stringify(atRead?.repos?.[r])));
    nextIdx = kit.buildIndex(prevIdx, mine, scope, new Date().toISOString());
    moved = kit.changedRepos(prevIdx, nextIdx);
  };
  foldIdx(prevIdx);
  if (!moved.length) { console.log(`${label}: no repo moved.`); return; }
  if (dryRun) { console.log(`${label} would change: ` + moved.join(', ')); return; }
  const { text } = await saveOver(kit.CACHE_PATH, read, readIndex, (held) => {
    foldIdx(held?.doc || null);
    if (!moved.length) return null;
    nextIdx.runs = CrawlRuns.push(prevIdx?.runs, {
      at: nextIdx.generatedAt, ms: Date.now() - t1,
      checked: repos.length, changed: moved.length, calls, via: 'ci',
    }) ?? prevIdx?.runs;
    return kit.serialize(nextIdx);
  }, `Update ${label.toLowerCase()} (${kit.CACHE_PATH})` + VIA);
  if (text != null) console.log(`Committed ${kit.CACHE_PATH} (${moved.join(', ')}).`);
}

// Several files rather than one: a manifest, and each repo's shards. A shard
// is written only when its bytes moved, each as its own commit, then the
// manifest that names them, then the deletion of each shard it does not name.
async function crawlContent(repos, act) {
  const t1 = Date.now();
  const reads = new Map();
  const readFile = (p) => {
    if (!reads.has(p)) reads.set(p, reg.get(p, GH.FRESH).then(r => ({ doc: JSON.parse(r.text), sha: r.sha }))
      .catch(e => { if (e?.status === 404) return null; throw e; }));
    return reads.get(p);
  };
  const read = await readFile(CI.MANIFEST);
  const prevIdx = read?.doc || null;
  const got = {};
  const writes = [];
  let calls = 0;
  for (const repo of repos) {
    const head = act?.repos?.[repo]?.recentCommits?.[0]?.sha || '';
    const e = await CI.crawlRepo(repo, head, {
      makeGH: makeRepoGH,
      prev: prevIdx?.repos?.[repo] || null,
      read: async (p) => (await readFile(p))?.doc || null,
    }).catch(err => { failed.push(`${repo} ${CI.MANIFEST}`); console.warn(`${repo}: content index failed (${said(err)})`); return null; });
    if (!e) continue;
    if (e.unread) failed.push(`${repo} ${CI.MANIFEST}`);
    got[repo] = e;
    if (e.carried) continue;
    calls += e.calls || 0;
    const kinds = Object.entries(e.kinds || {}).map(([k, n]) => `${n} ${k}`).join(', ');
    console.log(`${repo}: ${e.docs} files (${kinds}) in ${e.shards.length} content shard(s)${e.pending ? `, ${e.pending} pending` : ''}${e.truncated ? ', tree truncated' : ''}`);
    for (const s of e.shards) {
      const text = JSON.stringify(s.doc);
      const before = await readFile(s.path);
      if (!before || JSON.stringify(before.doc) !== text) writes.push({ path: s.path, text, sha: before?.sha });
    }
  }
  const scope = wantAll ? members : [...new Set([...Object.keys(prevIdx?.repos || {}), ...repos])];
  const nextIdx = CI.buildManifest(prevIdx, got, scope, new Date().toISOString());
  const moved = CI.changedRepos(prevIdx, nextIdx);
  const listed = await reg.ls(CI.SHARD_DIR, { ...GH.FRESH, ref: 'main' })
    .catch(e => { if (e?.status === 404) return []; throw e; });
  const orphans = CI.orphanShards(nextIdx, listed.filter(f => f.type === 'file').map(f => f.path));
  if (!moved.length && !writes.length && !orphans.length) { console.log('Content index: no repo moved.'); return; }
  if (dryRun) {
    console.log(`Content index would write ${writes.length} shard(s) for: ` + moved.join(', ')
      + (orphans.length ? `; and delete ${orphans.join(', ')}` : ''));
    return;
  }
  for (const w of writes) {
    await reg.save(w.path, w.text, `Update content index (${w.path})` + VIA, { sha: w.sha });
  }
  if (moved.length || writes.length) {
    nextIdx.runs = CrawlRuns.push(prevIdx?.runs, {
      at: nextIdx.generatedAt, ms: Date.now() - t1,
      checked: repos.length, changed: moved.length, calls, via: 'ci',
    }) ?? prevIdx?.runs;
    await reg.save(CI.MANIFEST, JSON.stringify(nextIdx, null, 1), `Update content index (${CI.MANIFEST})` + VIA, { sha: read?.sha });
    console.log(`Committed ${CI.MANIFEST} and ${writes.length} shard(s) (${moved.join(', ') || 'no repo moved'}).`);
  }
  // After the manifest, so no manifest ever names a deleted shard. The subject
  // is the write's, which kits/write-kinds.js already counts as the crawl's.
  for (const p of orphans) {
    await reg.del(p, `Update content index (${p})` + VIA);
    console.log(`Deleted ${p}: the manifest no longer names it.`);
  }
}

async function readCache() {
  try {
    const r = await reg.get(A.CACHE_PATH, GH.FRESH);
    return { doc: JSON.parse(r.text), sha: r.sha };
  } catch (e) {
    // A missing cache is a first run, not a failure: buildCache handles a null
    // prior. Anything else (a 403, a truncated read) must not silently become
    // one, because folding onto null would publish a cache holding only the
    // repos this pass reached.
    if (e?.status === 404) return null;
    console.error(`Cannot read ${A.CACHE_PATH}: ${said(e)}`);
    process.exit(1);
  }
}
