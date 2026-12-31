// kits/doc-copies.js — which copies of a documentation file are sanctioned
// (window.DocCopies).
//
// A branch scan (gh.branchesForPath) lists every branch whose copy of a path
// differs from the default branch's. For code that is the point. For
// documentation it surfaced old feature branches and abandoned PRs as peers
// of the live text, and the owner, viewing docs/CONVERSATION.md, met five
// versions and could not tell which one was live.
//
// Only two copies of a documentation file are sanctioned: the default
// branch's, and the copy on the branch that HOLDS it for review, as
// skills/hooks/doc-route.py defines holding:
//   - a held doc release (web-tools-private doc-holds/*.json, read
//     through kits/doc-releases.js) names the path on a branch, its `file`
//     being owner/repo@branch:path; or
//   - the folder's staging branch, docs/<folder with / as .> (docs/root for
//     the repo root), changes the path and has an open pull request.
// doc-route.py takes both, so this does too. Every other branch carrying a
// different copy is unsanctioned: reachable, never a default or a jump target.
//
// The documentation test is a path-only port of skills/hooks/governing-docs.py:
// its basenames, agent definitions, a root README.md or docs/, and the
// markdown globs of the repo's skills/file-retrieval/sources.csv (or its
// fallback globs). It skips what needs the file or the tree: .gitattributes
// edit policies, generated-file banners, declared research and projects,
// proposed lists and the CSVs of strings sent to a session. So a file governing-docs.py would exempt can still read as
// documentation here, which costs only a folded list.
//
//   DocCopies.basis(path, globs?)        -> why `path` is documentation, or null
//   DocCopies.folderBranch(path)         -> its folder's staging branch
//   DocCopies.holders({ repo, path, calls, rows, openHeads })
//                                        -> { branch: why } for the holders
//   DocCopies.copyOf(row, { doc, defaultBranch, holders })
//                                        -> 'main' | 'holder' | 'unsanctioned'
//                                           | '' (not documentation, or a
//                                           branch carrying no other copy)
//   DocCopies.partition(rows, ctx)       -> { sanctioned, unsanctioned, rest },
//                                           sanctioned the default branch first
//   DocCopies.read({ gh, repo, path, token, rows, pulls })
//                                        -> { doc, holders }, the reads the
//                                           above need: the repo's globs, the
//                                           releases and (when not handed in) the
//                                           open pull requests. `doc` is null too
//                                           where one did not read, which is noted:
//                                           the branch that holds the file may be
//                                           the one missing, so none is folded
// Rows are the scan's ({ name, status }), status as the fab and ref-switch
// set it: baseline, differs, unknown, same or missing.
(() => {
  if (window.DocCopies) return;

  const ALWAYS = ['CLAUDE.md', 'AGENTS.md', 'SKILL.md'];
  const FALLBACK = ['*.md', 'skills/**/*.md', '.claude/skills/**/*.md'];
  const FREE = ['chron/', 'blog/', 'dump/', 'tracker/tasks/', 'tracker/inquiries/', 'inquiries/'];
  const REGISTRY = ['skills/file-retrieval/sources.csv', '.claude/skills/file-retrieval/sources.csv'];

  // governing-docs.py's glob_hit: `*` stays in one folder, `**/` spans any.
  const globHit = (rel, g) => new RegExp('^' + g.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '(?:[^/]+/)*') + '$').test(rel);

  function basis(rel, globs) {
    const p = String(rel || '').replace(/^\/+/, '');
    if (!p.endsWith('.md')) return null;
    if (FREE.some((f) => p.startsWith(f)) || p.includes('/dump/')) return null;
    const base = p.slice(p.lastIndexOf('/') + 1);
    if (ALWAYS.includes(base)) return 'an agent contract or skill';
    if (globHit(p, '.claude/agents/*.md')) return 'an agent definition';
    if (p === 'README.md' || p.startsWith('docs/')) return "a workspace's README or docs/";
    if ((globs && globs.length ? globs : FALLBACK).some((g) => globHit(p, g))) return 'the sources registry';
    return null;
  }

  // doc-route.py's folder_branch: each folder part loses its leading dots.
  function folderBranch(rel) {
    const p = String(rel || ''), i = p.lastIndexOf('/');
    return 'docs/' + (i < 0 ? 'root' : p.slice(0, i).split('/').map((s) => s.replace(/^\.+/, '')).join('.'));
  }

  // A call's `file`, owner/repo@branch:path, through the one address grammar
  // (kits/repo-address.js, standing equipment): its branch is `branch` when
  // pinned to a commit, else `ref`.
  const callFile = (f) => window.RepoAddress?.parse?.(f) || null;

  function holders({ repo, path, calls, rows, openHeads } = {}) {
    const out = {};
    for (const c of calls || []) {
      // As doc-route.py counts it: held until it lands, decided or not.
      if ((c.status || 'held') !== 'held') continue;
      const a = callFile(c.file), b = a && (a.branch || a.ref);
      if (b && a.repo === repo && a.path === path) (out[b] ||= []).push('doc release ' + (c.id || '?'));
    }
    const fb = folderBranch(path);
    const row = (rows || []).find((r) => r && r.name === fb);
    const heads = openHeads instanceof Set ? openHeads : new Set(openHeads || []);
    if (row && (row.status === 'differs' || row.status === 'unknown') && heads.has(fb)) {
      (out[fb] ||= []).push('staging branch, open pull request');
    }
    return Object.fromEntries(Object.entries(out).map(([b, w]) => [b, w.join('; ')]));
  }

  function copyOf(row, ctx = {}) {
    if (!row || !ctx.doc) return '';
    if (row.name === (ctx.defaultBranch || 'main') || row.status === 'baseline') return 'main';
    if (ctx.holders && Object.prototype.hasOwnProperty.call(ctx.holders, row.name)) return 'holder';
    if (row.status === 'same' || row.status === 'missing') return '';
    return 'unsanctioned';
  }

  function partition(rows, ctx = {}) {
    const sanctioned = [], unsanctioned = [], rest = [];
    for (const r of rows || []) {
      const k = copyOf(r, ctx);
      (k === 'main' || k === 'holder' ? sanctioned : k === 'unsanctioned' ? unsanctioned : rest).push(r);
    }
    sanctioned.sort((a, b) => (copyOf(a, ctx) === 'main' ? -1 : 0) - (copyOf(b, ctx) === 'main' ? -1 : 0));
    return { sanctioned, unsanctioned, rest };
  }

  const WHERE = 'kits/doc-copies.js';
  // The repo's markdown globs, once per repo per page: its sources registry,
  // else governing-docs.py's fallback.
  const globs = new Map();
  const globsFor = (gh, repo) => window.GH.once(globs, repo, async () => {
    if (!window.Csv) await window.gh.load('kits/csv.js');
    for (const p of REGISTRY) {
      const text = (await window.GH.found(gh.get(p, { quiet: true })))?.text;
      const found = text ? window.Csv.rows(text).map((r) => (r.glob || '').trim()).filter((g) => g.endsWith('.md')) : [];
      if (found.length) return found;
    }
    return FALLBACK;
  });

  async function read({ gh, repo, path, token, rows, pulls } = {}) {
    const run = async () => {
      const doc = basis(path, await globsFor(gh, repo));
      if (!doc) return { doc, holders: {} };
      if (!window.DocReleases) await window.gh.load('kits/doc-releases.js');
      const [calls, open] = await Promise.all([window.DocReleases.list({ token }), pulls || gh.pulls('open', 100)]);
      if (calls.unread) throw new Error(window.GH.leftOut(calls.unread, 'doc hold').text);
      return { doc, holders: holders({ repo, path, calls, rows, openHeads: open.map((p) => p.head) }) };
    };
    try { return await window.GH.job('Branches: which copy is held', 'gesture', run); }
    catch (e) {
      window.__note?.(e, { where: WHERE, why: 'No copy of ' + path + ' is folded as unsanctioned' });
      return { doc: null, holders: {} };
    }
  }

  window.DocCopies = { basis, folderBranch, holders, copyOf, partition, read, FALLBACK };
})();
