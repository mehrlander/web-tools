#!/usr/bin/env node
// sessions-crawl.mjs — refresh state/sessions.json, the phone's
// state/session-menu.json and state/reply-prints.json, and the session search
// shards from outside a browser, so a session's record reaches them without
// waiting for someone to open the app's Sessions view.
//
//   npm run sessions-refresh [-- --dry-run]
//   node node/sessions-crawl.mjs --git <checkout> --out <files> --result <report> --max-fetch <records>
//   node node/sessions-crawl.mjs --git <checkout> --out <files> --reindex
//
// --reindex rebuilds every search shard and state/search-reach.json from the
// records (SessionsCrawl.reindex) and touches nothing else. It is how the
// shards moved to filing by turn month, and how they are rebuilt after any
// change to what a shard holds.
//
// The crawl is lib/kits/sessions-crawl.js, the same file the app loads, so this
// is a second CALLER and not a second crawler. What is local to this file is
// the part the shell keeps in the page: the client, the reads and writes, and
// the report. It has no listing gate: the app's gate is a browser's own record
// of what it last folded, and a runner with no memory between runs reads the
// cache instead, which costs one file read an hour.
//
// It needs no GraphQL, so unlike activity-crawl.mjs it runs anywhere a token
// reaches the REST API.
//
// Credentials: GH_WRITE_TOKEN reads and writes the registry, falling back to
// GH_TOKEN (or GITHUB_TOKEN). GH_TOKEN also reads the session-titles export in
// mehrlander/chat-histories; a token that cannot see it leaves every title as
// the cache already had it, which is the kit's rule for any failed titles read.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadKit } from './build/kit-shim.mjs';
import { GIT_BIN, createGitBatch } from './git-gh.mjs';
import { installTrafficMeter, said } from './gh-traffic.mjs';
import { repoRoot as root } from './repo-root.mjs';

const REGISTRY = 'mehrlander/web-tools-private';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const reindexAll = args.includes('--reindex');

function getArg(flag) {
  const prefix = flag + '=';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === flag && i + 1 < args.length) return args[i + 1];
    if (args[i].startsWith(prefix)) return args[i].slice(prefix.length);
  }
  return null;
}
const gitArg = getArg('--git');
const gitPath = gitArg ? path.resolve(process.cwd(), gitArg) : null;
const outArg = getArg('--out');
const outDir = outArg ? path.resolve(process.cwd(), outArg) : null;
const resultArg = getArg('--result');
if (args.some(arg => arg === '--result' || arg.startsWith('--result=')) && (!resultArg || resultArg.startsWith('--')))
  throw new Error('--result requires a report path.');
const resultPath = resultArg ? path.resolve(process.cwd(), resultArg) : null;
if (resultPath) {
  if (!outDir) throw new Error('--result requires --out.');
  const relative = path.relative(outDir, resultPath);
  if (!relative || relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative))
    throw new Error('--result must be outside the cache output directory.');
  // A failed invocation must not leave an earlier completion signal behind.
  rmSync(resultPath, { force: true });
}
const CACHE_OUTPUT = /^state\/(?:sessions\.json|session-menu\.json|session-titles\.json|reply-prints\.json|search-reach\.json|sessions-index\/\d{4}-(?:0[1-9]|1[0-2])\.json)$/;
const maxFetchArg = getArg('--max-fetch');
const hasMaxFetch = args.some(arg => arg === '--max-fetch' || arg.startsWith('--max-fetch='));
if (hasMaxFetch && (!/^[1-9]\d*$/.test(maxFetchArg || '') || !Number.isSafeInteger(Number(maxFetchArg))))
  throw new Error('--max-fetch requires a positive integer.');
const maxFetch = hasMaxFetch ? Number(maxFetchArg) : undefined;

function writeResult(result, written) {
  if (!resultPath) return;
  const report = { schema: 'sessions-crawl-result/1', complete: result.complete,
    total: result.total, requested: result.requested, read: result.read, deferred: result.deferred,
    checkpointed: result.checkpointed, written: [...new Set(written)].sort() };
  mkdirSync(path.dirname(resultPath), { recursive: true });
  const temporary = resultPath + '.tmp-' + process.pid;
  try {
    writeFileSync(temporary, JSON.stringify(report, null, 2) + '\n');
    renameSync(temporary, resultPath);
  } finally { rmSync(temporary, { force: true }); }
}

const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
const writeToken = process.env.GH_WRITE_TOKEN || token;
if (!gitPath && !writeToken) {
  console.error('No token. Set GH_WRITE_TOKEN (or GH_TOKEN) to one that can read and write ' + REGISTRY + '.');
  process.exit(1);
}
if (gitPath && !outDir && !dryRun && !writeToken) {
  console.error('No token. Set GH_WRITE_TOKEN (or GH_TOKEN) to one that can read and write ' + REGISTRY + ', or pass --out <dir>.');
  process.exit(1);
}

function git(cmdArgs, input) {
  return execFileSync(GIT_BIN, ['-c', 'core.protectNTFS=false', ...cmdArgs], {
    cwd: gitPath,
    input,
    encoding: 'utf8',
    // A record is one blob read whole, and records outgrew the 50 MB this was:
    // 2026-10-22-be83ffa6.json is 62 MB, and every pass on the Lenovo daemon
    // failed to read it with ENOBUFS (measured 2026-10-23).
    maxBuffer: 512 * 1024 * 1024,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

const gitBatch = gitPath ? createGitBatch(gitPath) : null;

// The browser files, as browser files: gh-api.js exports the class, and every
// other file is an IIFE that attaches to one object standing in for the page.
const { default: GH } = await import(pathToFileURL(path.join(root, 'lib/gh-api.js')).href);
const win = { GH };
globalThis.window = win;
for (const file of ['lib/gh-fetch.js', 'lib/gh-store.js', 'lib/kits/csv.js',
                    'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js',
                    'lib/kits/session-index.js', 'lib/kits/crawl-runs.js',
                    'lib/kits/session-record.js', 'lib/kits/sessions-crawl.js']) {
  loadKit(root, file, win);
}
const { RepoSessionsCache: S, SessionIndex: X, CrawlRuns, SessionsCrawl: C } = win;

const reg = gitPath ? {
  req: async (p) => {
    if (p.startsWith('git/trees/')) {
      // -l for sizes: the reach summary states each lane's bytes from them.
      const out = git(['ls-tree', '-r', '-l', '-z', 'origin/main']);
      const tree = [];
      for (const entry of out.split('\0')) {
        if (!entry) continue;
        const tab = entry.indexOf('\t');
        if (tab === -1) continue;
        const meta = entry.slice(0, tab);
        const pth = entry.slice(tab + 1);
        const [, type, sha, size] = meta.split(/ +/);
        tree.push({ path: pth, sha, type, ...(type === 'blob' ? { size: Number(size) } : {}) });
      }
      return { tree };
    }
    if (p.startsWith('git/blobs/')) {
      const sha = p.slice('git/blobs/'.length);
      const obj = await gitBatch.read(sha);
      if (!obj) throw new Error('Missing git blob: ' + sha);
      return { content: obj.content };
    }
    throw new Error(`Unsupported git endpoint: ${p}`);
  },
  decode: (c) => c,
} : new GH({ token: writeToken, repo: REGISTRY, ref: 'main' });
// A Git-backed reader has no save method. Writes still use the authenticated
// registry client, leaving the observed checkout's working tree untouched.
const writer = gitPath ? new GH({ token: writeToken, repo: REGISTRY, ref: 'main' }) : reg;

async function main() {
  // The first read a new token makes, and so the one that explains itself:
  // GitHub answers a repository the credential cannot see with 404, which reads
  // as a missing file and is a missing permission.
  let listing;
  try {
    listing = await C.listRecords(reg, S);
  } catch (e) {
    if (e?.status === 404 || e?.status === 403) {
      console.error(`Cannot list ${REGISTRY} (HTTP ${e.status}). A fine-grained token needs that repository in its selection, with Contents read.`);
      process.exitCode = 1;
      return;
    }
    throw e;
  }
  if (!listing.length) {
    writeResult({ complete: true, total: 0, requested: 0, read: 0, deferred: 0, checkpointed: false }, []);
    console.log('No session records in the registry; nothing to fold.');
    return;
  }

  // A missing file is a first run and folds onto nothing. Any other failure
  // must stop the pass: folding onto null would publish a cache holding only the
  // records this pass happened to read.
  async function readFold(p) {
    if (gitPath) {
      const obj = await gitBatch.read('origin/main:' + p);
      if (!obj) return null;
      return { doc: JSON.parse(obj.content), sha: obj.sha };
    }
    try {
      const r = await reg.get(p, GH.FRESH);
      return { doc: JSON.parse(r.text), sha: r.sha };
    } catch (e) {
      if (e?.status === 404) return null;
      throw e;
    }
  }
  const written = [];
  async function saveFold(p, make, message) {
    if (!CACHE_OUTPUT.test(p)) throw new Error('Unexpected sessions cache output path: ' + p);
    const base = await readFold(p), doc = make(base?.doc || null);
    if (doc == null) return { sha: base?.sha || '', saved: false };
    if (dryRun) { written.push(p); return { sha: base?.sha || '', saved: false }; }
    if (outDir) {
      const target = path.join(outDir, p);
      mkdirSync(path.dirname(target), { recursive: true });
      // A shard arrives as the compact text it is committed as.
      writeFileSync(target, typeof doc === 'string' ? doc : JSON.stringify(doc, null, 2) + '\n');
      written.push(p);
      return { sha: '', saved: true };
    }
    // A run's writes say so, since its token commits as the owner and its
    // subjects are the app's own (lib/kits/write-kinds.js, the subject contract).
    const via = process.env.GITHUB_ACTIONS === 'true' ? ' via Actions' : '';
    // A save that meets another write folds again on what GitHub holds by then,
    // which a local clone does not have yet.
    let first = true;
    const read = async () => {
      if (first) { first = false; return base; }
      const r = await GH.found(writer.get(p, GH.FRESH));
      return r && { doc: JSON.parse(r.text), sha: r.sha };
    };
    const text = (d) => d == null || typeof d === 'string' ? d : JSON.stringify(d, null, 2);
    const res = await writer.fold(p, read, (held) => text(held === base ? doc : make(held?.doc || null)), message + via);
    if (res.text == null) return { sha: res.sha, saved: false };
    written.push(p);
    return { sha: res.sha, saved: true };
  }

  const failedOutputs = new Set();
  // The kit warns with what it was at, the record's path where there is one, and
  // the reason. Actions' log is public, so there the path is left out.
  const warn = process.env.GITHUB_ACTIONS === 'true' ? (at, ...rest) => console.warn(at, said(rest.at(-1))) : console.warn;
  // The reach summary's chats lane, read with the token that reads the
  // titles export in the same archive repo.
  const readChats = token ? (prev) => C.readChatReach(new GH({ token, repo: S.TITLES_REPO }), prev, warn) : null;
  if (reindexAll) {
    const ri = await C.reindex({
      reg, listing, readFold, saveFold, readChats, warn,
      loadIndex: async () => X,
      onFailure: ({ phase }) => failedOutputs.add(phase),
    });
    if (failedOutputs.size) throw new Error('Reindex outputs failed: ' + [...failedOutputs].sort().join(', '));
    console.log(`${ri.total} records reindexed into ${ri.months.length} months (${ri.months[0]} to ${ri.months.at(-1)}).`);
    if (ri.stale.length) console.log('Shards with no talk under the new filing, left in place: ' + ri.stale.join(', '));
    console.log((dryRun ? 'Dry run, would write: ' : outDir ? 'Wrote: ' : 'Committed: ') + (written.join(', ') || 'nothing'));
    return;
  }
  const r = await C.fold({
    readChats, warn,
    reg, S, listing, readFold, saveFold,
    readTitles: () => token ? C.readTitles(new GH({ token, repo: S.TITLES_REPO }), S, warn) : null,
    loadIndex: async () => X,
    runs: CrawlRuns,
    maxFetch,
    checkpointProgress: true,
    // A record that would not read stays stale for the next pass and has been
    // warned about; it is no output this run failed to write.
    onFailure: ({ phase }) => { if (phase !== 'records') failedOutputs.add(phase); },
    // Which venue ran it, so a reader comparing durations in the run ring can
    // see that this one was not a browser: --git is the Lenovo daemon's pass.
    via: gitArg ? 'daemon' : 'ci',
  });
  // The shared browser fold tolerates ancillary failures. A publisher must not
  // certify those outputs, since its source checkpoint may already be current.
  if (failedOutputs.size) throw new Error('Session cache outputs failed: ' + [...failedOutputs].sort().join(', '));
  writeResult(r, written);

  console.log(`${r.total} records listed; read ${r.read}${r.deferred ? `, ${r.deferred} deferred to the next pass` : ''}.`);
  if (!written.length) console.log('No material change; nothing to commit.');
  else console.log((dryRun ? 'Dry run, would write: ' : outDir ? 'Wrote: ' : 'Committed: ') + written.join(', '));
}

const meter = installTrafficMeter({
  caller: gitArg ? 'sessions-crawl:git' : 'sessions-crawl',
  GH,
  etagCachePath: process.env.GH_ETAG_CACHE || '',
  tallyOutPath: process.env.GH_TALLY_OUT || '',
});

try {
  await main();
} finally {
  meter.finish();
  await gitBatch?.close();
}
