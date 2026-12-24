#!/usr/bin/env node
// sessions-crawl.mjs — cross-session AI conversation indexer
// (state/sessions.json, state/session-menu.json, state/reply-prints.json,
// state/sessions-index/*.json, and state/search-reach.json in
// mehrlander/web-tools-private). Driven locally by the Lenovo daemon (--git)
// and in the cloud by .github/workflows/sessions-cache.yml. Repository, code,
// document, and search indexing lives separately in node/activity-crawl.mjs.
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
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { installTrafficMeter } from './gh-traffic.mjs';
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

// On Windows, `git` on PATH goes through cmd/git.exe, adding ~3.5s per spawn.
const MINGW_GIT = 'C:\\Program Files\\Git\\mingw64\\bin\\git.exe';
const GIT_BIN = process.platform === 'win32' && existsSync(MINGW_GIT) ? MINGW_GIT : 'git';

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

function createGitBatch(cwd) {
  let proc = null;
  let exitPromise = null;
  let stderr = '';
  let chunks = [];
  let totalLen = 0;
  let current = null;
  let pending = null;
  let closed = false;
  const queue = [];

  const failAll = (err) => {
    const waiters = [];
    if (current) { waiters.push(current); current = null; }
    while (queue.length) waiters.push(queue.shift());
    pending = null;
    for (const w of waiters) w.reject(err);
  };

  const pump = () => {
    if (current || !queue.length || !proc || closed) return;
    current = queue.shift();
    proc.stdin.write(current.spec + '\n');
  };

  const drain = () => {
    while (current) {
      if (!pending) {
        const hasNl = chunks.some(c => c.includes(0x0a));
        if (!hasNl) break;
        const buf = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, totalLen);
        const nl = buf.indexOf(0x0a);
        const header = buf.subarray(0, nl).toString('utf8');
        const rest = buf.subarray(nl + 1);
        chunks = rest.length ? [rest.length < 4096 && buf.length > 65536 ? Buffer.from(rest) : rest] : [];
        totalLen = rest.length;
        if (header.endsWith(' missing')) {
          const done = current;
          current = null;
          done.resolve(null);
          pump();
          continue;
        }
        const parts = header.split(' ');
        const size = Number(parts[2]);
        if (parts.length !== 3 || !Number.isInteger(size) || size < 0) {
          const err = new Error(`Unexpected git cat-file --batch header: ${header}`);
          failAll(err);
          proc.kill();
          return;
        }
        pending = { sha: parts[0], type: parts[1], size };
      }
      if (totalLen < pending.size + 1) break;
      const full = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, totalLen);
      const content = full.subarray(0, pending.size).toString('utf8');
      const rest = full.subarray(pending.size + 1);
      chunks = rest.length ? [rest.length < 4096 && full.length > 65536 ? Buffer.from(rest) : rest] : [];
      totalLen = rest.length;
      const done = current;
      const info = pending;
      current = null;
      pending = null;
      done.resolve({ sha: info.sha, type: info.type, content });
      pump();
    }
  };

  const ensureProc = () => {
    if (proc) return;
    proc = spawn(GIT_BIN, ['-c', 'core.protectNTFS=false', 'cat-file', '--batch'], {
      cwd,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let resolveExit;
    exitPromise = new Promise((resolve) => { resolveExit = resolve; });
    proc.on('close', (code, signal) => {
      if (!closed || current || queue.length) {
        const detail = stderr.trim();
        const msg = `git cat-file --batch exited (${code ?? signal})${detail ? ': ' + detail : ''}`;
        failAll(new Error(msg));
      }
      resolveExit();
    });
    proc.on('error', (err) => { failAll(err); resolveExit(); });
    proc.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    proc.stdout.on('data', (chunk) => {
      chunks.push(chunk);
      totalLen += chunk.length;
      drain();
    });
  };

  return {
    read(spec) {
      if (closed) return Promise.reject(new Error('git batch reader closed'));
      if (!spec || /[\r\n]/.test(spec)) return Promise.reject(new Error(`Invalid git object spec: ${spec}`));
      ensureProc();
      return new Promise((resolve, reject) => {
        queue.push({ spec, resolve, reject });
        pump();
      });
    },
    async close() {
      closed = true;
      if (!proc) return;
      try { proc.stdin.end(); } catch {}
      await Promise.race([
        exitPromise,
        new Promise((resolve) => setTimeout(() => { try { proc.kill(); } catch {} resolve(); }, 2000)),
      ]);
    },
  };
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
  new Function('window', readFileSync(path.join(root, file), 'utf8'))(win);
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
  async function saveFold(p, doc, message, base) {
    if (!CACHE_OUTPUT.test(p)) throw new Error('Unexpected sessions cache output path: ' + p);
    if (dryRun) { written.push(p); return null; }
    if (outDir) {
      const target = path.join(outDir, p);
      mkdirSync(path.dirname(target), { recursive: true });
      // A shard arrives as the compact text it is committed as.
      writeFileSync(target, typeof doc === 'string' ? doc : JSON.stringify(doc, null, 2) + '\n');
      written.push(p);
      return { content: { sha: '' } };
    }
    // A run's writes say so, since its token commits as the owner and its
    // subjects are the app's own (lib/kits/write-kinds.js, the subject contract).
    const via = process.env.GITHUB_ACTIONS === 'true' ? ' via Actions' : '';
    const res = await writer.save(p, doc, message + via, { sha: base?.sha });
    written.push(p);
    return res;
  }

  const failedOutputs = new Set();
  // The reach summary's chats lane, read with the token that reads the
  // titles export in the same archive repo.
  const readChats = token ? (prev) => C.readChatReach(new GH({ token, repo: S.TITLES_REPO }), prev) : null;
  if (reindexAll) {
    const ri = await C.reindex({
      reg, listing, readFold, saveFold, readChats,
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
    readChats,
    reg, S, listing, readFold, saveFold,
    readTitles: () => token ? C.readTitles(new GH({ token, repo: S.TITLES_REPO }), S) : null,
    loadIndex: async () => X,
    runs: CrawlRuns,
    maxFetch,
    checkpointProgress: true,
    onFailure: ({ phase }) => failedOutputs.add(phase),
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
