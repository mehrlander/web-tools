// Read-only git-backed wrapper around GH for Node crawlers (Phase 1:
// activity-crawl.mjs). Serves git-derivable reads from a local checkout or bare
// mirror via persistent `git cat-file --batch` and local git commands, while
// passing GitHub-only endpoints (PR metadata, repo meta, writes) and missing
// objects/refs through to the underlying GH REST client.
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const MINGW_GIT = 'C:\\Program Files\\Git\\mingw64\\bin\\git.exe';
export const GIT_BIN = process.platform === 'win32' && existsSync(MINGW_GIT) ? MINGW_GIT : 'git';

const SESSION_RE = /https:\/\/claude\.ai\/code\/session_[A-Za-z0-9]+/;
const MAX_COMPARE_COMMITS = 250;
const MAX_COMPARE_FILES = 300;
const GIT_MAX_BUFFER = 64 * 1024 * 1024;
const STATUS_MAP = { A: 'added', D: 'removed', M: 'modified', R: 'renamed', C: 'copied', T: 'changed' };

function safeDecode(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

function decodePath(p) {
  return String(p || '').split('/').filter(Boolean).map(safeDecode).join('/');
}

function toUtcIso(dateStr) {
  if (!dateStr) return '';
  const ms = Date.parse(dateStr);
  return Number.isFinite(ms) ? new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z') : String(dateStr);
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

export function parseGitRepoArgs(entries = []) {
  const map = new Map();
  for (const entry of entries || []) {
    const str = String(entry || '');
    const eq = str.indexOf('=');
    if (eq <= 0 || eq === str.length - 1) {
      throw new Error(`Invalid --git-repo entry "${str}"; expected owner/repo=path`);
    }
    const repo = str.slice(0, eq);
    const dir = str.slice(eq + 1);
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
      throw new Error(`Invalid repository name in --git-repo: "${repo}"`);
    }
    map.set(repo, path.resolve(process.cwd(), dir));
  }
  return map;
}

// The owner/repo an origin's address names, '' for one that is not GitHub's or a
// cloud session's proxy to it (http://…/git/owner/repo).
export const originRepo = (url) =>
  /(?:github\.com[^/:]*(?::\d+)?[/:]|\/git\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?\s*$/i.exec(String(url || ''))?.[1] || '';

async function gitRun(cwd, cmdArgs, encoding = 'utf8') {
  const { stdout } = await execFileAsync(GIT_BIN, ['-c', 'core.protectNTFS=false', ...cmdArgs], {
    cwd,
    encoding,
    maxBuffer: GIT_MAX_BUFFER,
    windowsHide: true,
  });
  return stdout;
}

// Persistent binary-safe `git cat-file --batch` reader reusing one child process
// across tree/blob reads. Callers receive detached Buffers and decoded UTF-8.
export function createGitBatch(cwd) {
  let proc = null;
  let exitPromise = null;
  let stderr = '';
  let chunks = [];
  let totalLen = 0;
  let current = null;
  let pending = null;
  let closed = false;
  let dead = null;   // why no later read can be answered
  const queue = [];

  const failAll = (err) => {
    dead ||= err;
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
        const hasNl = chunks.some((c) => c.includes(0x0a));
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
      const bytes = Buffer.from(full.subarray(0, pending.size));
      const content = bytes.toString('utf8');
      const rest = full.subarray(pending.size + 1);
      chunks = rest.length ? [rest.length < 4096 && full.length > 65536 ? Buffer.from(rest) : rest] : [];
      totalLen = rest.length;
      const done = current;
      const info = pending;
      current = null;
      pending = null;
      done.resolve({ sha: info.sha, type: info.type, bytes, content });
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
        failAll(new Error(`git cat-file --batch exited (${code ?? signal})${detail ? ': ' + detail : ''}`));
      }
      resolveExit();
    });
    proc.on('error', (err) => { failAll(err); resolveExit(); });
    // A write that meets the closing pipe; 'close' follows with git's own words.
    proc.stdin.on('error', () => {});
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
      if (dead) return Promise.reject(dead);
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
      const p = proc;
      proc = null;
      try { p.stdin.end(); } catch {}
      let timer;
      await Promise.race([
        exitPromise,
        new Promise((resolve) => { timer = setTimeout(() => { try { p.kill(); } catch {} resolve(); }, 1000); }),
      ]);
      clearTimeout(timer);
    },
  };
}

function parseLsTree(output) {
  const tree = [];
  for (const line of String(output || '').split('\0')) {
    if (!line) continue;
    const tab = line.indexOf('\t');
    if (tab < 0) continue;
    const [mode, type, sha, sizeStr] = line.slice(0, tab).trim().split(/\s+/);
    const entryPath = line.slice(tab + 1);
    const item = { path: entryPath, mode, type, sha };
    if (type === 'blob') {
      const size = Number(sizeStr);
      if (Number.isInteger(size) && size >= 0) item.size = size;
    }
    tree.push(item);
  }
  return tree;
}

function parseLogRecords(raw) {
  const out = [];
  for (const rec of String(raw || '').split('\x1e')) {
    const trimmed = rec.replace(/^\n+/, '');
    if (!trimmed) continue;
    const parts = trimmed.split('\x1f');
    if (parts.length < 7) continue;
    const [sha, parentsStr, authorName, authorDate, committerName, committerDate, ...msgParts] = parts;
    const message = msgParts.join('\x1f').replace(/\n+$/, '');
    out.push({
      sha: sha.trim(),
      parents: parentsStr.trim() ? parentsStr.trim().split(' ').map((s) => ({ sha: s })) : [],
      commit: {
        message,
        author: { name: authorName, date: toUtcIso(authorDate) },
        committer: { name: committerName, date: toUtcIso(committerDate) },
      },
      author: null,
      committer: null,
    });
  }
  return out;
}

function parseNumstatZ(raw) {
  const stats = new Map();
  const tokens = String(raw || '').split('\0');
  for (let i = 0; i < tokens.length; ) {
    const tok = tokens[i];
    if (!tok) { i++; continue; }
    const tab1 = tok.indexOf('\t');
    const tab2 = tab1 >= 0 ? tok.indexOf('\t', tab1 + 1) : -1;
    if (tab1 < 0 || tab2 < 0) { i++; continue; }
    const addStr = tok.slice(0, tab1);
    const delStr = tok.slice(tab1 + 1, tab2);
    const rest = tok.slice(tab2 + 1);
    const additions = addStr === '-' ? 0 : (Number(addStr) || 0);
    const deletions = delStr === '-' ? 0 : (Number(delStr) || 0);
    let filename;
    if (rest === '') {
      filename = tokens[i + 2] || '';
      i += 3;
    } else {
      filename = rest;
      i += 1;
    }
    if (filename) stats.set(filename, { additions, deletions });
  }
  return stats;
}

function parseDiffFiles(nameStatusRaw, numstatRaw, cap = Infinity) {
  const numstat = parseNumstatZ(numstatRaw);
  const tokens = String(nameStatusRaw || '').split('\0');
  const files = [];
  for (let i = 0; i < tokens.length && files.length < cap; ) {
    const code = tokens[i];
    if (!code) { i++; continue; }
    const kind = code[0];
    const status = STATUS_MAP[kind] || 'modified';
    if (kind === 'R' || kind === 'C') {
      const previous_filename = tokens[i + 1] || '';
      const filename = tokens[i + 2] || '';
      i += 3;
      const counts = numstat.get(filename) || { additions: 0, deletions: 0 };
      files.push({
        filename,
        status,
        additions: counts.additions,
        deletions: counts.deletions,
        changes: counts.additions + counts.deletions,
        previous_filename,
      });
    } else {
      const filename = tokens[i + 1] || '';
      i += 2;
      const counts = numstat.get(filename) || { additions: 0, deletions: 0 };
      files.push({
        filename,
        status,
        additions: counts.additions,
        deletions: counts.deletions,
        changes: counts.additions + counts.deletions,
      });
    }
  }
  return files;
}

// Wrap a real GH instance with local-git read acceleration against `gitDir`.
export function createGitClient(realGH, gitDir, { batch: sharedBatch } = {}) {
  const batch = sharedBatch || createGitBatch(gitDir);
  const ownsBatch = !sharedBatch;
  const refCache = new Map();
  let shallowPromise = null;
  const isShallow = () => {
    if (!shallowPromise) {
      shallowPromise = gitRun(gitDir, ['rev-parse', '--is-shallow-repository'])
        .then((out) => out.trim() === 'true', () => true);
    }
    return shallowPromise;
  };

  const resolveRef = async (ref) => {
    const key = safeDecode(String(ref || '').trim());
    if (!key) return null;
    if (refCache.has(key)) return refCache.get(key);
    const p = (async () => {
      const candidates = /^[0-9a-f]{40}$/i.test(key)
        ? [`${key}^{object}`]
        : key === 'HEAD'
          ? ['HEAD^{object}']
          : [`refs/remotes/origin/${key}^{object}`, `refs/heads/${key}^{object}`, `refs/tags/${key}^{object}`, `${key}^{object}`];
      for (const cand of candidates) {
        try {
          const sha = (await gitRun(gitDir, ['rev-parse', '--verify', '--quiet', cand])).trim();
          if (sha) return sha;
        } catch {}
      }
      return null;
    })();
    refCache.set(key, p);
    return p;
  };

  const resolveTreeSpec = async (specRaw) => {
    const spec = safeDecode(String(specRaw || '').trim());
    const colon = spec.indexOf(':');
    if (colon < 0) return resolveRef(spec);
    const leftSha = await resolveRef(spec.slice(0, colon));
    if (!leftSha) return null;
    try {
      const sha = (await gitRun(gitDir, ['rev-parse', '--verify', '--quiet', `${leftSha}:${spec.slice(colon + 1)}`])).trim();
      return sha || null;
    } catch { return null; }
  };

  const listRefsRaw = async () => {
    const fmt = '%(refname)%1f%(objectname)%1f%(committerdate:iso-strict)%1f%(contents:subject)%1f%(contents:body)%1e';
    const remoteOut = await gitRun(gitDir, ['for-each-ref', '--sort=-committerdate', `--format=${fmt}`, 'refs/remotes/origin']).catch(() => '');
    const parse = (out, prefix) => {
      const rows = [];
      for (const rec of String(out || '').split('\x1e')) {
        const trimmed = rec.replace(/^\n+/, '');
        if (!trimmed) continue;
        const [refname, sha, dateStr, subject, ...bodyParts] = trimmed.split('\x1f');
        if (!refname || refname === 'refs/remotes/origin/HEAD' || !refname.startsWith(prefix)) continue;
        rows.push({
          name: refname.slice(prefix.length),
          sha: sha.trim(),
          date: toUtcIso(dateStr),
          subject: subject || '',
          body: bodyParts.join('\x1f'),
        });
      }
      return rows;
    };
    const remoteRows = parse(remoteOut, 'refs/remotes/origin/');
    if (remoteRows.length) return remoteRows;
    const localOut = await gitRun(gitDir, ['for-each-ref', '--sort=-committerdate', `--format=${fmt}`, 'refs/heads']).catch(() => '');
    return parse(localOut, 'refs/heads/');
  };

  const readBlobBytes = async (sha, opts) => {
    const obj = await batch.read(sha);
    if (obj && obj.type === 'blob') return new Uint8Array(obj.bytes);
    return realGH._blobBytes(sha, opts);
  };

  const readFileText = async (filePath, opts = {}) => {
    const ref = opts.ref || realGH.ref || 'main';
    const refSha = await resolveRef(ref);
    if (!refSha) return null;
    const cleanPath = decodePath(filePath);
    if (!cleanPath) throw httpError(404, 'Not Found');
    const obj = await batch.read(`${refSha}:${cleanPath}`);
    if (!obj) throw httpError(404, `Not Found: ${cleanPath}`);
    if (obj.type !== 'blob') throw httpError(404, `Not a file: ${cleanPath}`);
    return {
      text: obj.content,
      sha: obj.sha,
      size: obj.bytes.length,
      path: cleanPath,
      name: path.posix.basename(cleanPath),
      type: 'file',
      encoding: 'utf-8',
    };
  };

  const reqLocal = async (relPath, opts = {}) => {
    const method = String(opts.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') return realGH.req(relPath, opts);
    const clean = String(relPath || '');
    if (clean.startsWith('/') || /^https?:\/\//i.test(clean)) return realGH.req(relPath, opts);
    const qIdx = clean.indexOf('?');
    const pathPart = qIdx >= 0 ? clean.slice(0, qIdx) : clean;
    const params = new URLSearchParams(qIdx >= 0 ? clean.slice(qIdx + 1) : '');

    if (pathPart.startsWith('git/trees/')) {
      const spec = pathPart.slice('git/trees/'.length);
      const sha = await resolveTreeSpec(spec);
      if (!sha) return realGH.req(relPath, opts);
      const recursive = params.get('recursive') === '1';
      const args = ['ls-tree', ...(recursive ? ['-r'] : []), '-l', '-z', sha];
      const out = await gitRun(gitDir, args);
      return { sha, tree: parseLsTree(out), truncated: false };
    }

    if (pathPart.startsWith('git/blobs/')) {
      const sha = safeDecode(pathPart.slice('git/blobs/'.length));
      const obj = await batch.read(sha);
      if (obj && obj.type === 'blob') {
        return { sha: obj.sha, size: obj.bytes.length, encoding: 'base64', content: obj.bytes.toString('base64') };
      }
      return realGH.req(relPath, opts);
    }

    if (pathPart.startsWith('git/ref/heads/')) {
      const branch = pathPart.slice('git/ref/heads/'.length).split('/').map(safeDecode).join('/');
      const sha = await resolveRef(branch);
      if (!sha) return realGH.req(relPath, opts);
      return { ref: `refs/heads/${branch}`, object: { sha, type: 'commit' } };
    }

    if (pathPart === 'contents' || pathPart.startsWith('contents/')) {
      const cleanPath = decodePath(pathPart.slice('contents'.length));
      const ref = params.get('ref') || realGH.ref || 'main';
      const refSha = await resolveRef(ref);
      if (!refSha) return realGH.req(relPath, opts);
      const spec = cleanPath ? `${refSha}:${cleanPath}` : `${refSha}^{tree}`;
      const obj = await batch.read(spec);
      if (!obj) throw httpError(404, `Not Found: ${cleanPath}`);
      if (obj.type === 'blob') {
        return {
          type: 'file',
          encoding: 'base64',
          size: obj.bytes.length,
          name: path.posix.basename(cleanPath),
          path: cleanPath,
          content: obj.bytes.toString('base64'),
          sha: obj.sha,
        };
      }
      if (obj.type === 'tree') {
        const out = await gitRun(gitDir, ['ls-tree', '-l', '-z', obj.sha]);
        return parseLsTree(out).map((entry) => ({
          type: entry.mode === '120000' ? 'symlink'
            : entry.mode === '160000' ? 'submodule'
            : entry.type === 'tree' ? 'dir'
            : 'file',
          name: entry.path,
          path: cleanPath ? `${cleanPath}/${entry.path}` : entry.path,
          sha: entry.sha,
          size: entry.type === 'blob' ? (entry.size ?? 0) : 0,
        }));
      }
      throw httpError(404, `Not Found: ${cleanPath}`);
    }

    if (pathPart === 'commits') {
      if (await isShallow()) return realGH.req(relPath, opts);
      const ref = params.get('sha') || realGH.ref || 'main';
      const sha = await resolveRef(ref);
      if (!sha) return realGH.req(relPath, opts);
      const perPage = Math.max(1, Number(params.get('per_page')) || 30);
      const page = Math.max(1, Number(params.get('page')) || 1);
      const args = [
        'log',
        `--skip=${(page - 1) * perPage}`,
        `-n`, `${perPage}`,
        '--format=%H%x1f%P%x1f%an%x1f%aI%x1f%cn%x1f%cI%x1f%B%x1e',
      ];
      if (params.get('since')) args.push(`--since=${params.get('since')}`);
      if (params.get('until')) args.push(`--until=${params.get('until')}`);
      args.push(sha);
      const filePath = decodePath(params.get('path') || '');
      if (filePath) args.push('--', filePath);
      try {
        const raw = await gitRun(gitDir, args);
        return parseLogRecords(raw);
      } catch {
        return realGH.req(relPath, opts);
      }
    }

    if (pathPart.startsWith('commits/') && pathPart.indexOf('/', 'commits/'.length) < 0) {
      if (await isShallow()) return realGH.req(relPath, opts);
      const spec = safeDecode(pathPart.slice('commits/'.length));
      const sha = await resolveRef(spec);
      if (!sha) return realGH.req(relPath, opts);
      const raw = await gitRun(gitDir, ['log', '-n', '1', '--format=%H%x1f%P%x1f%an%x1f%aI%x1f%cn%x1f%cI%x1f%B%x1e', sha]);
      const commit = parseLogRecords(raw)[0];
      if (!commit) throw httpError(404, `Commit not found: ${spec}`);
      if (commit.parents.length > 1) return realGH.req(relPath, opts);
      const [nsRaw, numRaw] = await Promise.all([
        gitRun(gitDir, ['diff-tree', '--root', '--no-commit-id', '-r', '--name-status', '-M', '-z', sha]),
        gitRun(gitDir, ['diff-tree', '--root', '--no-commit-id', '-r', '--numstat', '-M', '-z', sha]),
      ]);
      const allFiles = parseDiffFiles(nsRaw, numstatRawOr(numRaw));
      const perPage = Math.max(1, Number(params.get('per_page')) || 100);
      const page = Math.max(1, Number(params.get('page')) || 1);
      return { ...commit, files: allFiles.slice((page - 1) * perPage, page * perPage) };
    }

    if (pathPart.startsWith('compare/')) {
      if (await isShallow()) return realGH.req(relPath, opts);
      const spec = pathPart.slice('compare/'.length);
      const sep = spec.indexOf('...');
      if (sep < 0) return realGH.req(relPath, opts);
      const [baseSha, headSha] = await Promise.all([
        resolveRef(spec.slice(0, sep)),
        resolveRef(spec.slice(sep + 3)),
      ]);
      if (!baseSha || !headSha) return realGH.req(relPath, opts);
      let mergeBase = '';
      try {
        mergeBase = (await gitRun(gitDir, ['merge-base', baseSha, headSha])).trim();
      } catch (err) {
        if (err && err.code === 1) throw httpError(404, 'No common ancestor between base and head');
        return realGH.req(relPath, opts);
      }
      if (!mergeBase) throw httpError(404, 'No common ancestor between base and head');
      const countOut = (await gitRun(gitDir, ['rev-list', '--left-right', '--count', `${baseSha}...${headSha}`])).trim();
      const [behindStr, aheadStr] = countOut.split(/\s+/);
      const behindBy = Number(behindStr) || 0;
      const aheadBy = Number(aheadStr) || 0;
      const status = aheadBy === 0 && behindBy === 0 ? 'identical'
        : aheadBy > 0 && behindBy === 0 ? 'ahead'
        : aheadBy === 0 && behindBy > 0 ? 'behind'
        : 'diverged';
      const hasPerPage = params.has('per_page') || params.has('page');
      const perPage = hasPerPage ? Math.max(1, Number(params.get('per_page')) || 30) : MAX_COMPARE_COMMITS;
      const page = hasPerPage ? Math.max(1, Number(params.get('page')) || 1) : 1;
      let commits = [];
      let nsRaw = '';
      let numRaw = '';
      if (aheadBy > 0) {
        const [shaListRaw, ns, num] = await Promise.all([
          gitRun(gitDir, ['rev-list', '--reverse', `${baseSha}..${headSha}`]),
          gitRun(gitDir, ['diff', '--name-status', '-M', '-z', mergeBase, headSha]),
          gitRun(gitDir, ['diff', '--numstat', '-M', '-z', mergeBase, headSha]),
        ]);
        nsRaw = ns;
        numRaw = num;
        const allShas = shaListRaw.split(/\r?\n/).filter(Boolean);
        const pageShas = hasPerPage
          ? allShas.slice((page - 1) * perPage, page * perPage)
          : allShas.slice(-MAX_COMPARE_COMMITS);
        for (let i = 0; i < pageShas.length; i += 100) {
          const chunk = pageShas.slice(i, i + 100);
          const raw = await gitRun(gitDir, [
            'log', '--no-walk=unsorted',
            '--format=%H%x1f%P%x1f%an%x1f%aI%x1f%cn%x1f%cI%x1f%B%x1e',
            ...chunk,
          ]);
          commits.push(...parseLogRecords(raw));
        }
      }
      const files = parseDiffFiles(nsRaw, numRaw, MAX_COMPARE_FILES);
      return { status, ahead_by: aheadBy, behind_by: behindBy, total_commits: aheadBy, commits, files };
    }

    return realGH.req(relPath, opts);
  };

  function numstatRawOr(raw) { return raw || ''; }

  const branchesLocal = async (per = 100) => {
    const rows = await listRefsRaw();
    return rows.slice(0, per).map((r) => ({ name: r.name, commit: { sha: r.sha } }));
  };

  const branchesDatedSessionsLocal = async (_per = 100, max = 500, depth = 8) => {
    if (await isShallow()) return realGH.branchesDatedSessions(_per, max, depth);
    const all = await listRefsRaw();
    const capped = all.length > max;
    const kept = all.slice(0, max);
    const sessions = {};
    const needWalk = [];
    for (const r of kept) {
      const m = SESSION_RE.exec(r.body) || SESSION_RE.exec(r.subject);
      if (m) sessions[r.name] = m[0];
      else if (depth > 1) needWalk.push(r);
    }
    let idx = 0;
    const worker = async () => {
      while (idx < needWalk.length) {
        const r = needWalk[idx++];
        try {
          const out = await gitRun(gitDir, ['log', '--first-parent', `-n`, `${depth}`, '--format=%B', r.sha]);
          const m = SESSION_RE.exec(out);
          if (m) sessions[r.name] = m[0];
        } catch {}
      }
    };
    if (needWalk.length) await Promise.all(Array.from({ length: Math.min(8, needWalk.length) }, worker));
    const branches = kept
      .map((r) => ({
        name: r.name,
        date: r.date,
        ago: r.date && typeof realGH.ago === 'function' ? realGH.ago(r.date) : '',
        sha: r.sha,
        subject: r.subject,
      }))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return { branches, sessions, capped };
  };

  const getLocal = async (filePath, opts = {}) => {
    const hit = await readFileText(filePath, opts);
    return hit ?? realGH.get(filePath, opts);
  };

  const rawTextLocal = async (filePath, opts = {}) => {
    const hit = await readFileText(filePath, opts);
    return hit ? hit.text : realGH.rawText(filePath, opts);
  };

  const overrides = {
    req: reqLocal,
    get: getLocal,
    rawText: rawTextLocal,
    rawBytes: async (filePath, opts) => new TextEncoder().encode(await rawTextLocal(filePath, opts)),
    _blobBytes: readBlobBytes,
    branches: branchesLocal,
    branchesDatedSessions: branchesDatedSessionsLocal,
    close: async () => { if (ownsBatch) await batch.close(); },
  };

  return new Proxy(realGH, {
    get(target, prop) {
      if (Object.prototype.hasOwnProperty.call(overrides, prop)) return overrides[prop];
      return Reflect.get(target, prop, target);
    },
  });
}
