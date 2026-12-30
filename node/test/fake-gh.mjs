// A small GitHub for a test: the real client, lib/gh-api.js with gh-fetch.js
// and gh-store.js as a page has it, over a map of files instead of the network.
//
//   const gh = fakeGH({
//     files: {
//       'lists/a.json': { items: [] },              in any repository, at any ref
//       'me/home:state/x.json': text,               in one repository
//       'me/home@background:errands/1.json': {},    at one ref
//       'docs/b.md': 500,                           a read that fails, by its status
//     },
//     answers: {                                    everything that is not a file
//       '/user': { login: 'me' },
//       'pulls': [{ number: 9, head: { ref: 'claude/x' } }],
//       'compare/**': (r) => ({ files: [] }),
//       'POST pulls': (r) => ({ number: 10, title: r.body.title }),
//       'commits': 403,
//     },
//   });
//   window.GH = gh.GH;                       or, for a kit: new gh.GH({ repo: 'me/home' })
//
// WHAT IT ANSWERS. From `files`: reading, listing, saving and deleting a file, a
// blob by its sha, a recursive tree and one folder's, and the texts of many files
// in one GraphQL request (lib/gh-fetch.js, joinedText), one past CUT bytes cut
// short and one whose read fails an error beside the others. A value is text,
// bytes, an object sent as JSON, or a function called for one of these at each
// read, which may be async.
// The files are read live, so a test changes the page's GitHub by assigning to
// gh.files. A file that is not there is GitHub's 404, and a save under a stale
// sha its 409.
//
// FAILURES. A number is a status, for a file or an answer: 404, 403, 500, or 0
// for a dropped connection. An Error is thrown as it is. Every view that reads
// something should have a case where that read fails.
//
// ANSWERS are in GitHub's own shape, since the real client reads them. A key is
// a path as the client asks for it: relative to the repository ('' is the
// repository itself), or from the root with a leading slash. `*` stands for one
// part of a path and `**` for any number; the query counts only if the key has
// one; a method other than GET is named. The first match wins, an answer before
// a file. A function gets the request: { method, repo, ref, path, query, body,
// cache }.
//
// A REQUEST NOTHING ANSWERS is a 404 that names itself, and it fails the test
// file at the end, since the page usually catches the error and draws nothing.
// Answer it, or, where a case is about it, take it out of gh.unanswered.
//
// WHAT WAS ASKED. gh.reads is each file read, as 'owner/repo@ref:path'.
// gh.writes is each save and delete: { method, repo, path, branch, message, text,
// value }, `value` being the parsed JSON. gh.requests is every request.
//
// `methods` replaces methods of the client, for a case about one of them.
// githubOver() in scratch-git.mjs answers the Git Data API from a real repository.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { atEnd } from './at-end.mjs';
import { RealGH, repoRoot } from './bootstrap.mjs';

const CLIENT = ['lib/gh-fetch.js', 'lib/gh-store.js'].map((p) => new Function('window', readFileSync(path.join(repoRoot, p), 'utf8')));
const REASONS = { 401: 'Bad credentials', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 422: 'Unprocessable Entity', 500: 'Server Error' };
// Each read is asked anew, so a file a test changes is seen on the next read
// and a view that asks twice is seen to.
RealGH.MEMO_MS = 0;
RealGH.BLOB_CACHE_CAP = 0;

const CUT = 500e3;

const bytesOf = (v) => v instanceof Uint8Array ? Buffer.from(v) : Buffer.from(typeof v === 'string' ? v : JSON.stringify(v, null, 2));
// The sha git gives a file with this content, which is what GitHub reports.
export const blobSha = (v) => { const b = bytesOf(v); return createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex'); };

// 'owner/repo@ref:path', the repository and the ref optional.
const split = (key) => /^(?:(?<repo>[^/:@]+\/[^/:@]+)(?:@(?<ref>[^:]+))?:)?(?<p>[^]*)$/.exec(key).groups;
const pattern = (key) => {
  const [, method = 'GET', at] = /^(?:([A-Z]+) )?(.*)$/.exec(key);
  const [p, query] = at.split('?');
  const re = p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*|\*/g, (m) => m === '*' ? '[^/]*' : '.*');
  const full = new RegExp('^' + (p.startsWith('/') ? re : '/repos/[^/]+/[^/]+' + (p && '/' + re)) + '$');
  const params = [...new URLSearchParams(query)];
  return (r) => r.method === method && full.test(r.full) && params.every(([k, v]) => r.query[k] === v);
};

export function fakeGH({ files = {}, answers = {}, methods = {} } = {}) {
  const reads = [], writes = [], requests = [], unanswered = [];
  const keyFor = (r, p) => [`${r.repo}@${r.ref}:${p}`, `${r.repo}:${p}`, p].find((k) => Object.hasOwn(files, k));
  // path -> key of every file this repository has at this ref.
  const tree = (r) => {
    const out = {};
    for (const k of Object.keys(files)) {
      const { repo, ref, p } = split(k);
      if ((!repo || repo === r.repo) && (!ref || ref === r.ref)) out[p] = k;
    }
    return out;
  };
  const refuse = (status, message = REASONS[status] || 'Error') => { throw Object.assign(new Error(message), { answer: status }); };
  const settle = async (v, r) => {
    if (typeof v === 'function') v = await v(r);
    if (v instanceof Error) throw v;
    if (typeof v === 'number') refuse(v);
    return v;
  };
  const listed = {};   // the sha a folder's listing last gave each file
  const entry = (p, v) => {
    const known = typeof v !== 'function' && typeof v !== 'number' && !(v instanceof Error);
    return { name: p.split('/').pop(), path: p, type: 'file', sha: blobSha(known ? v : p), size: known ? bytesOf(v).length : undefined };
  };

  async function file(r, p, key) {
    reads.push(`${r.repo}@${r.ref}:${p}`);
    const v = await settle(files[key], r), bytes = bytesOf(v);
    return { ...entry(p, v), raw: bytes, encoding: 'base64', content: bytes.toString('base64') };
  }

  async function contents(r, p) {
    const key = keyFor(r, p);
    if (r.method === 'GET') {
      if (key !== undefined) {
        return file(r, p, key);
      }
      const under = p && p + '/', rows = new Map(), all = tree(r);
      for (const f of Object.keys(all)) if (f.startsWith(under)) {
        const [name, ...rest] = f.slice(under.length).split('/');
        rows.set(name, rest.length ? { name, path: under + name, type: 'dir', sha: blobSha(under + name), size: 0 } : entry(f, files[all[f]]));
      }
      if (rows.size) return [...rows.values()];
      reads.push(`${r.repo}@${r.ref}:${p}`);
      return refuse(404);
    }
    const now = key === undefined ? null : blobSha(await settle(files[key], r));
    if (now && !r.body.sha) refuse(422, '"sha" wasn\'t supplied.');
    if (r.body.sha && r.body.sha !== now) refuse(409, `${p} does not match ${r.body.sha}`);
    const write = { method: r.method, repo: r.repo, path: p, branch: r.body.branch, message: r.body.message };
    writes.push(write);
    if (r.method === 'DELETE') { delete files[key]; return { commit: {} }; }
    const bytes = Buffer.from(r.body.content, 'base64'), text = bytes.toString('utf8');
    const v = Buffer.from(text).equals(bytes) ? text : new Uint8Array(bytes);
    write.text = text;
    try { write.value = JSON.parse(text); } catch {}
    files[key ?? `${r.repo}@${r.ref}:${p}`] = v;
    return { content: entry(p, v), commit: {} };
  }

  async function answer(r) {
    for (const [key, v] of Object.entries(answers)) if (pattern(key)(r)) {
      const got = await settle(v, r);
      if (got !== undefined) return got;
    }
    if (r.repo) {
      if (r.path.startsWith('contents/')) return contents(r, r.path.slice(9));
      if (r.method === 'GET' && r.path.startsWith('git/blobs/')) {
        // A blob is asked for by its sha alone, whatever ref holds it.
        for (const key of Object.keys(files)) {
          const { repo, ref = 'main', p } = split(key);
          if ((!repo || repo === r.repo) && [entry(p, files[key]).sha, listed[key]].includes(r.path.slice(10))) return file({ ...r, ref }, p, key);
        }
      }
      // `main:docs` is the folder docs at main, its paths written from there, and
      // `main` the repository's own.
      // Not recursive, it names the folders in it and not what they hold.
      const [ref, dir] = r.path.startsWith('git/trees/') ? r.path.slice(10).split(/:(.*)/) : [];
      if (r.method === 'GET' && ref) {
        const under = dir ? dir + '/' : '';
        const rows = Object.entries(tree({ ...r, ref })).filter(([p, k]) => p.startsWith(under) && files[k] !== 404);
        if (dir && !rows.length) return refuse(404);
        const file = (p, v) => ({ ...entry(p, v), path: p.slice(under.length), type: 'blob', mode: '100644' });
        if (r.query.recursive) return { truncated: false, tree: rows.map(([p, k]) => file(p, files[k])) };
        const own = rows.filter(([p]) => !p.slice(under.length).includes('/')), folders = new Set(rows.map(([p]) => p.slice(under.length).split('/')).filter((x) => x[1]).map((x) => x[0]));
        // A function is asked for what it holds now, so its sha moves with it.
        const now = (k) => typeof files[k] === 'function' ? settle(files[k], r).catch(() => files[k]) : files[k];
        const held = await Promise.all(own.map(async ([p, k]) => file(p, await now(k))));
        own.forEach(([, k], i) => { listed[k] = held[i].sha; });
        return { truncated: false, tree: [...held, ...[...folders].map((p) => ({ path: p, type: 'tree', mode: '040000', sha: blobSha(under + p) }))] };
      }
    }
    if (r.full === '/graphql' && /^query (Blob|File)Texts\b/.test(r.body.query)) return texts(r.body.variables);
    unanswered.push(`${r.method} ${r.full}`);
    return refuse(404, `the fake GitHub has no answer for ${r.method} ${r.full}`);
  }

  async function texts({ owner, name, ...asked }) {
    const repository = {}, errors = [];
    for (const [slot, at] of Object.entries(asked)) {
      const [ref, p] = at.split(/:(.*)/s), r = { method: 'GET', repo: owner + '/' + name, query: {}, ref: p ? ref : 'main', path: p ? 'contents/' + p : 'git/blobs/' + at };
      repository[slot] = await answer({ ...r, full: '/repos/' + r.repo + '/' + r.path }).then(({ raw }) => ({ text: raw.subarray(0, CUT).toString('utf8'), byteSize: raw.length }),
        (e) => { if (e.answer !== 404) errors.push({ path: ['repository', slot], message: e.message }); return null; });
    }
    return { data: { repository }, ...(errors.length && { errors }) };
  }

  async function send(url, init = {}) {
    const u = new URL(url), full = decodeURIComponent(u.pathname).replace(/\/$/, '');
    const [, repo = '', path = full] = /^\/repos\/([^/]+\/[^/]+)\/?(.*)$/.exec(full) || [];
    const query = Object.fromEntries(u.searchParams);
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    const r = { method: (init.method || 'GET').toUpperCase(), repo, path, full, query, cache: init.cache, ref: query.ref || body?.branch || 'main', body };
    requests.push(r);
    try {
      const got = await answer(r);
      if (/raw/.test(new Headers(init.headers).get('accept') || '') && got?.raw) return new Response(got.raw, { headers: { 'content-type': 'text/plain' } });
      return Response.json(got?.raw ? { ...got, raw: undefined } : got ?? null);
    } catch (e) {
      if (e.answer === undefined) throw e;
      if (!e.answer) throw Object.assign(new Error(`Network error on ${r.method} ${r.path}: Failed to fetch`), { status: 0 });
      return Response.json({ message: e.message }, { status: e.answer });
    }
  }

  class GH extends RealGH {
    _send(url, _path, method, init) { return send(url, { headers: this.headers, method, ...init }); }
    static async flatTree(repo, ref) {
      const j = await new GH({ repo }).req(`git/trees/${encodeURIComponent(ref || GH.refFor(repo) || 'main')}?recursive=1`);
      return j.tree.map((f) => ({ path: f.path, size: f.size }));
    }
    flatTree(ref) { return GH.flatTree(this.repo, ref || this.readRef()); }
  }
  // The two files write to window.GH and call window.fetch; the rest of what
  // they read is the page's own.
  const page = new Proxy({ GH, fetch: send }, { get: (own, k) => k in own ? own[k] : globalThis.window?.[k] });
  for (const run of CLIENT) run(page);
  Object.assign(GH.prototype, methods);

  atEnd(() => {
    if (unanswered.length) assert.fail('the page asked the fake GitHub for what it has no answer to:\n  ' + [...new Set(unanswered)].join('\n  ')
      + '\nGive each an answer or a failing status in `answers`, or, where a case is about it, take it out with gh.unanswered.splice(0).');
  });
  return { GH, files, answers, reads, writes, requests, unanswered };
}
