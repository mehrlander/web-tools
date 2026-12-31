// GitHub file reads answered from a local checkout, so a render of the published
// site spends almost none of the hourly API allowance the owner's jobs, browser
// and sessions share. walkthrough-run.mjs and live-proxy.mjs ask here first and
// go to GitHub for whatever this returns null for.
//
//   gitRead(url, accept)  ->  { status, headers, body } or null
//
// It answers, for a repository checked out here or beside this one, what a
// commit holds: a file or folder (contents), a tree (git/trees, recursive or
// not), a blob (git/blobs) and a branch's commit id (commits/<ref> asked for as
// a bare sha). Pull requests, checks, commit details, comparisons, rendered HTML
// and every other repository are GitHub's to answer.
//
// THE ANSWER IS GITHUB'S, NOT THIS TREE'S. The checkout's files are never read.
// Each branch is fetched from GitHub once a run, which costs no API call, and
// the bytes come out of git by commit, so an uncommitted edit does not show.
// The one difference is a push made during the run.
//
// A file over 1 MB comes back with no content and encoding "none" when it is
// asked for as JSON, as GitHub sends it; a page that forgets that fails here too.

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { siblingRoot } from './cdn.mjs';

const API = 'https://api.github.com/';
const JSON_LIMIT = 1 << 20;
// A fetch that asks for a login or stalls ends, and the read then goes to GitHub.
const FETCH = { timeout: 60000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } };
const run = (root, args, input) => new Promise(done => {
  const p = execFile('git', ['-C', root, ...args], { encoding: 'buffer', maxBuffer: 256 << 20, windowsHide: true, ...(args[0] === 'fetch' ? FETCH : {}) },
    (e, out, err) => { if (e && args[0] === 'fetch') sayFailed(root, e, err); done(e ? null : out); });
  if (input != null) { p.stdin.on('error', () => {}); p.stdin.end(input); }
});
const failed = new Set();
function sayFailed(root, e, err) {
  if (failed.has(root)) return;
  failed.add(root);
  const why = e.killed ? 'it ran past 60 s' : String(err).trim().split('\n')[0] || e.message;
  console.error(`git-reads: a fetch in ${root} failed, so what it was for is read from GitHub's API: ${why}`);
}
const once = (map, key, make) => { if (!map.has(key)) map.set(key, make()); return map.get(key); };

/** A git object as { sha, type, bytes }, or null when the checkout does not have it. */
async function object(root, spec) {
  if (/[\r\n]/.test(spec)) return null;
  const out = await run(root, ['cat-file', '--batch'], spec + '\n');
  const end = out ? out.indexOf(10) : -1;
  const m = end > 0 && /^([0-9a-f]{40}) (\w+) (\d+)$/.exec(out.subarray(0, end).toString());
  return m ? { sha: m[1], type: m[2], bytes: out.subarray(end + 1, end + 1 + +m[3]) } : null;
}

async function entries(root, tree, recursive) {
  const out = await run(root, ['ls-tree', '-l', '-z', ...(recursive ? ['-r', '-t'] : []), tree]);
  return out && out.toString().split('\0').filter(Boolean).map(l => {
    const [, mode, type, sha, size, name] = /^(\d+) (\w+) ([0-9a-f]+) +(\S+)\t([\s\S]*)$/.exec(l);
    return { path: name, mode, type, sha, ...(size === '-' ? {} : { size: Number(size) }) };
  });
}

/** One run's reader. `own` is the checkout this file belongs to; `fetchRefs: false` takes its branches as they are. */
export function gitReader({ own = repoRoot, fetchRefs = true } = {}) {
  const roots = new Map(), refs = new Map(), objects = new Map();
  const rootOf = (owner, name) => once(roots, `${owner}/${name}`, async () => {
    if (!/^[\w.-]+$/.test(name)) return null;
    for (const root of [own, siblingRoot(own, name)]) {
      if (!existsSync(path.join(root, '.git'))) continue;
      const url = String(await run(root, ['remote', 'get-url', 'origin']) || '').trim();
      if (url.replace(/\.git$/, '').replace(/:/g, '/').endsWith(`/${owner}/${name}`)) return root;
    }
    return null;
  });
  // The commit a ref names on GitHub now, or null when git cannot say.
  const commitOf = (root, ref) => once(refs, root + '\0' + ref, async () => {
    if (/^[0-9a-f]{40}$/.test(ref)) return (await object(root, ref))?.type === 'commit' ? ref : null;
    if (!/^[\w./-]+$/.test(ref) || /^-|\.\./.test(ref)) return null;
    const at = 'refs/git-reads/' + (ref === 'HEAD' ? 'HEAD_' : ref);
    if (fetchRefs) {
      // A branch this shallow checkout has never held comes at its tip alone. HEAD is
      // main, which it holds: fetched at its tip, main would lose its history here.
      const tip = /^true/.test(String(await run(root, ['rev-parse', '--is-shallow-repository'])))
        && !await object(root, 'refs/remotes/origin/' + (ref === 'HEAD' ? 'main' : ref)) && !await object(root, at);
      if (!await run(root, ['fetch', '-q', '--no-tags', '--no-write-fetch-head', ...(tip ? ['--depth=1'] : []), 'origin', `+${ref}:${at}`])) return null;
    }
    return (await object(root, (fetchRefs ? at : 'refs/remotes/origin/' + ref) + '^{commit}'))?.sha || null;
  });
  const get = (root, spec) => once(objects, root + '\0' + spec, () => object(root, spec));

  return async function gitRead(url, accept = '') {
    if (!url.startsWith(API) || /vnd\.github\.html/.test(accept)) return null;
    const u = new URL(url), m = /^\/repos\/([^/]+)\/([^/]+)\/(contents|git\/trees|git\/blobs|commits)(?:\/(.*))?$/.exec(u.pathname);
    if (!m) return null;
    const [, owner, name, what, tail = ''] = m, rest = decodeURIComponent(tail).replace(/\/$/, ''), raw = /vnd\.github\.raw/.test(accept);
    if (what === 'commits' && !/vnd\.github\.sha/.test(accept)) return null;
    const root = await rootOf(owner, name);
    if (!root) return null;
    const reply = (status, type, body, sha) => ({ status, headers: { 'content-type': type + '; charset=utf-8', ...(sha ? { etag: `"${sha}"` } : {}) }, body: Buffer.from(body) });
    const json = (o, status = 200) => reply(status, 'application/json', JSON.stringify(o), o.sha);
    const missing = () => json({ message: 'Not Found', documentation_url: 'https://docs.github.com/rest', status: '404' }, 404);
    const base = `${API}repos/${owner}/${name}`;
    const file = (o, more) => raw ? reply(200, 'application/vnd.github.raw', o.bytes, o.sha)
      : json({ ...more, sha: o.sha, size: o.bytes.length, ...(what === 'contents' && o.bytes.length > JSON_LIMIT
        ? { encoding: 'none', content: '' } : { encoding: 'base64', content: o.bytes.toString('base64') }) });

    if (what === 'git/blobs') {
      const o = /^[0-9a-f]{40}$/.test(rest) && await get(root, rest);
      return o && o.type === 'blob' ? file(o, { url: `${base}/git/blobs/${rest}` }) : null;
    }
    const [ref, dir = ''] = what === 'git/trees' ? rest.split(/:([\s\S]*)/) : [what === 'commits' ? rest : u.searchParams.get('ref') || 'HEAD', rest];
    // A tree may also be named by its own id, and that needs no commit.
    const byId = what === 'git/trees' && /^[0-9a-f]{40}$/.test(ref) && (await get(root, ref))?.type === 'tree';
    const at = byId ? ref : await commitOf(root, ref);
    if (!at) return null;
    if (what === 'commits') return reply(200, 'application/vnd.github.sha', at, at);
    const o = await get(root, dir ? `${at}:${dir}` : `${at}^{tree}`);
    if (!o) return missing();
    if (what === 'git/trees') {
      if (o.type !== 'tree') return missing();
      const tree = await entries(root, o.sha, u.searchParams.has('recursive'));
      return tree && json({ sha: o.sha, url: `${base}/git/trees/${o.sha}`, truncated: false,
        tree: tree.map(e => ({ ...e, url: `${base}/git/${e.type}s/${e.sha}` })) });
    }
    const named = (p, type, sha) => {
      const self = `${base}/contents/${encodeURI(p)}?ref=${encodeURIComponent(ref)}`, git = `${base}/git/${type === 'dir' ? 'trees' : 'blobs'}/${sha}`;
      const html = `https://github.com/${owner}/${name}/${type === 'dir' ? 'tree' : 'blob'}/${ref}/${encodeURI(p)}`;
      return { name: p.split('/').pop(), path: p, type, url: self, git_url: git, html_url: html, _links: { self, git, html },
        download_url: type === 'dir' ? null : `https://raw.githubusercontent.com/${owner}/${name}/${ref}/${encodeURI(p)}` };
    };
    if (o.type === 'blob') return file(o, named(dir, 'file', o.sha));
    if (o.type !== 'tree' || raw) return null;
    const list = await entries(root, o.sha);
    return list && json(list.map(e => ({ ...named((dir ? dir + '/' : '') + e.path, e.type === 'tree' ? 'dir' : 'file', e.sha), sha: e.sha, size: e.size || 0 })));
  };
}
