// Shared CDN -> local resolution for the headless render tools.
//
// The repo's pages pull three things off the network:
//   1. Own code  — the page imports lib/entry.js from <owner>.github.io, which
//      imports gh-api.js beside it (or from raw.githubusercontent under
//      ?use=), whose loader then fetches lib/* via the GitHub contents API. All three must resolve to
//      the on-disk working tree so a render shows branch edits, not whatever
//      main serves. The pre-build boot and the <base> a toss render stamps
//      reach the same two hosts for the same reason.
//   2. Own data: the GitHub API surface for REPO (contents listings/reads,
//      /repos/<REPO> metadata, git/trees) is answered from the working tree
//      too: no token, no network, and uncommitted edits render. ANOTHER repo's
//      contents are answered from its checkout beside this one where there is
//      one, and otherwise miss rather than reaching the network (see the
//      sibling branch), as are a sibling folder's git tree and its
//      blobs by sha (the sibling git branch). Nothing else: another repo's
//      metadata and whole tree match no branch here, so they are refused
//      (LIVE GITHUB API READS, below). Identity endpoints (/user, /user/repos) are NOT
//      impersonated, since "who am I" has no local answer; pages must keep
//      first paint off them (see testing.md).
//   3. Third-party libs — Tailwind/daisyUI/Phosphor/Alpine/etc. from jsDelivr +
//      unpkg, both blocked in this sandbox. Each maps to an npm-installed copy
//      under node_modules.
//
// resolveCdn(url, repoRoot, ref?, headers?, post?) classifies a request URL and returns one of:
// (ref is the render's --ref value, used to strip a slashed branch name from a
// raw.githubusercontent own-code URL; optional, only the raw case reads it.
// post is a POST's body, without which no GraphQL query is answered.)
//   { kind:'fulfill', body, contentType }  serve these local bytes
//   { kind:'empty',   contentType }        a known-but-unvendored dep: serve
//                                          nothing (don't break on it), and the
//                                          `tag` says what was skipped
//   { kind:'continue' }                    an allowed host (fonts; the GitHub API
//                                          under SHOT_LIVE_API): let it go to
//                                          the network unchanged
//
// LIVE GITHUB API READS are refused unless the run asks for them. An
// api.github.com request no rule here answers gets a local 404 (`refused: true`
// on the result, `api off <path>` as its tag), because a live one spends an
// hourly allowance other sessions and the owner's jobs also use. SHOT_LIVE_API
// is the one switch, read here for every caller:
//   unset   refused, as is any value not listed here.
//   1       passed on as the page sent it, with no budget guard. It spends
//           the page's own token, or GitHub's anonymous allowance of sixty
//           calls an hour for an address. Chromium uses HTTPS_PROXY where it
//           is set, so in a cloud session the request leaves through the agent
//           proxy, which may add its own credential and spend the allowance
//           live-budget.mjs guards. A write never goes: resolveCdn is not told
//           the method, so each route refuses one first (isLiveRead below).
//   proxy   passed on to a caller that relays reads through the agent proxy,
//           with its credential, behind live-budget.mjs's guard. Such a caller
//           says so (relayLiveReads): screenshot.mjs and route-audit.mjs do.
//           Anywhere else it is refused, since nothing would guard the read.
// A script that needs live reads sets the variable itself. The run's
// `render-api:` line (api-tally.mjs) says how many requests were refused.
//
// Used by node/render/screenshot.mjs (pixels) and node/render/netlog.mjs
// (request counts), both on the Playwright route, and reusable by any future
// one. The logic-level twin lives inline in node/render/preview.mjs.
//
// This is the web-tools-specific implementation (it also impersonates the GitHub
// API for this repo). The portable, repo-agnostic write-up of the
// vendor-and-intercept concept is docs/headless-vendoring.md.

import { readFileSync, existsSync, statSync, lstatSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { armTally, noteApi, noteRefused } from './api-tally.mjs';

export const REPO = 'mehrlander/web-tools';

// The git blob sha of some bytes, which is what the contents API reports as a
// file's `sha`. gh-boot records it per loaded file (window.__ghFiles), and it
// is the one piece of evidence that says WHICH version of a file ran. A
// placeholder here would leave any check built on it untestable headlessly.
export const blobSha = (bytes) =>
  createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');

// A sibling blob's sha -> its working file, filled as sibling trees are answered.
const siblingBlobs = new Map();
// Serialized git/trees body, built once per process (see the trees branch).
let treeBodyCache = null;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.map': 'application/json; charset=utf-8',
};
export const typeFor = p => TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream';

// Resolve a package + optional subpath to a file under node_modules. `esm`
// marks a jsDelivr `/+esm` import: prefer the package's ESM entry
// (exports["."].import / module), since the UMD/browser default those CDN
// fields point at has no named exports for an `import { x }` to bind to.
// (jsDelivr also bundles a CJS graph into ESM server-side; that we can't do,
// so a CJS-only package still misses — e.g. fast-xml-parser.)
// SHOT_SIBLINGS, when set, names the only sibling checkouts a render may read,
// comma-separated; any other sibling is answered as missing, the way GitHub
// answers a private repository to a reader with no token. Set it for a render
// whose image will be public. The estate's screenshot scripts do not set it:
// they write to web-tools-private's thumbs/ (node/build/shot-store.mjs), since
// two public shots showed private data, the Waiting view's open user calls
// (2026-10-06) and a session's compaction summary on the Compactions page's
// thumbnail (2026-11-22).
export const siblingAllowed = (name) => process.env.SHOT_SIBLINGS == null
  || process.env.SHOT_SIBLINGS.split(',').includes(name);

// Where `rel` sits in the checkout at `root`, or null when it climbs out of it:
// a decoded `..%2f` could otherwise name a private checkout beside this one.
export function inside(root, rel) {
  const top = path.resolve(root), fp = path.join(top, rel);
  return fp === top || fp.startsWith(top.endsWith(path.sep) ? top : top + path.sep) ? fp : null;
}

// A ref is read where it is newest. A session works on its own branch and never
// moves the checkout's local `main`, which can sit days behind `origin/main`, so
// a read at `main` takes origin's copy unless the local one contains it. Where git
// cannot tell, as in a shallow checkout whose history of main is cut short, origin's.
const newestRef = new Map();
function refAt(root, ref) {
  const key = root + '\0' + ref;
  if (!newestRef.has(key)) {
    const ok = (args) => spawnSync('git', ['-C', root, ...args]).status === 0;
    const remote = 'origin/' + ref;
    const useRemote = ok(['rev-parse', '--verify', '-q', remote + '^{commit}'])
      && (!ok(['rev-parse', '--verify', '-q', ref + '^{commit}']) || !ok(['merge-base', '--is-ancestor', remote, ref]));
    newestRef.set(key, useRemote ? remote : ref);
  }
  return newestRef.get(key);
}

// Where a sibling checkout named `name` sits: beside this one, or, in the
// Lenovo's layout (each repository a folder holding `main` and `worktrees/`),
// `<repo>/main` beside this checkout's repository folder, so web-tools/main
// and web-tools/worktrees/<name> both read web-tools-private/main. Returns the
// beside path when neither holds a checkout, so a caller's own existence check
// still answers the miss.
export function siblingRoot(repoRoot, name) {
  const beside = path.resolve(repoRoot, '..', name);
  if (existsSync(path.join(beside, '.git'))) return beside;
  const here = path.resolve(repoRoot), parent = path.dirname(here);
  const repoDir = path.basename(here) === 'main' ? parent
    : path.basename(parent) === 'worktrees' ? path.dirname(parent) : null;
  if (repoDir) {
    const alt = path.resolve(repoDir, '..', name, 'main');
    if (existsSync(path.join(alt, '.git'))) return alt;
  }
  return beside;
}

// A checkout of another repo in this estate, beside this one. Returns the file
// path when the sibling exists, is a git checkout, and holds the file; null
// otherwise, so every caller falls through to its own rule. It never leaves the
// parent directory: `rel` is resolved and then required to stay inside.
function siblingFile(repoRoot, owner, name, rel) {
  if (!/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(name) || !siblingAllowed(name)) return null;
  const root = siblingRoot(repoRoot, name);
  if (root === path.resolve(repoRoot)) return null;
  if (!existsSync(path.join(root, '.git'))) return null;
  const fp = inside(root, decodeURIComponent(rel));
  return fp && existsSync(fp) && statSync(fp).isFile() ? fp : null;
}

// `cdn` is 'jsdelivr' or 'unpkg': the two hosts pick a bare spec's default
// file by different rules, measured 2026-10-07 against the real CDNs for the
// installed versions (node/test/cdn-npm-default.test.mjs pins it).
function nodeFile(repoRoot, pkg, sub, esm, cdn) {
  const dir = path.join(repoRoot, 'node_modules', pkg);
  if (sub) return path.join(dir, sub);
  const pj = path.join(dir, 'package.json');
  if (existsSync(pj)) {
    try {
      const j = JSON.parse(readFileSync(pj, 'utf8'));
      const dot = j.exports && j.exports['.'];
      // For a /+esm request, `browser` outranks `main`. jsDelivr's +esm route
      // bundles the package's BROWSER graph and ships the result as a module,
      // so a CJS-only package with a browser field resolves to a file that
      // runs in a page. Reading main instead hands the page the Node entry,
      // which reaches for `fs`, `stream` and a bare `process`, and the failure
      // arrives as a runtime error deep inside the library rather than as a
      // MISS. exceljs is the case that found this: no exports map and no
      // module field, so the chain fell straight through to ./excel.js and the
      // page died with "process is not defined" the first time it wrote a
      // workbook. Written as a rule so the next such package resolves itself.
      // jsDelivr, on /combine/ and plain /npm/ alike, reads `jsdelivr`, then a
      // string `browser`, then `main`. It reads neither `unpkg` nor `module`,
      // whatever its own entrypoints API reports: on 2026-10-07 that API named
      // dist/cdn.min.js for alpinejs while the route served dist/module.cjs.js.
      // A chain that read `module` gave a bare `npm/tabulator-tables` its ESM
      // build, which threw "Unexpected token 'export'" and took a whole
      // combined script down with it; one that read `unpkg`, or a per-package
      // table, gave a bare `npm/alpinejs` the working build jsDelivr never
      // sends (the snag combine-serves-cjs). unpkg reads `unpkg`, then `main`,
      // and ignores `browser` too: a bare `daisyui@5` there is index.js.
      const def = esm
        ? (dot && (dot.import || dot.module || dot.default)) || j.module
          || (typeof j.browser === 'string' ? j.browser : null) || j.main || 'index.js'
        : cdn === 'unpkg'
          ? j.unpkg || j.main || 'index.js'
          : j.jsdelivr || (typeof j.browser === 'string' ? j.browser : null) || j.main || 'index.js';
      if (typeof def === 'string') return path.join(dir, def);
    } catch {}
  }
  return path.join(dir, 'index.js');
}

// The files of a `git --numstat -z` output. With -z a rename leaves the path
// empty and gives the old and the new one after it; the file is the new one.
export function numstat(out) {
  const files = [], fields = out.split('\0');
  for (let i = 0; i < fields.length; i++) {
    const m = /^(\S+)\t(\S+)\t(.*)$/s.exec(fields[i]);
    if (!m) continue;
    files.push({ path: m[3] || fields[i += 2], additions: +m[1] || 0, deletions: +m[2] || 0 });
  }
  return files;
}

// The files of a `git --name-status -z -M` output, in the API's words: status,
// path, and for a rename a second path, the new one.
function nameStatus(out) {
  const files = [], fields = out.split('\0');
  for (let i = 0; i + 1 < fields.length;) {
    const st = fields[i++], from = fields[i++];
    files.push(st[0] === 'R' ? { filename: fields[i++], previous_filename: from, status: 'renamed' }
      : { filename: from, status: st[0] === 'A' ? 'added' : st[0] === 'D' ? 'removed' : 'modified' });
  }
  return files;
}

// Parse a jsDelivr `npm/<pkg>[@ver]/<sub>` or unpkg `<pkg>[@ver]/<sub>` spec
// into { pkg, sub, esm }. Handles scoped packages and a trailing `+esm`.
function parseNpm(spec) {
  spec = spec.replace(/^npm\//, '');
  const esm = /\/\+esm$/.test(spec);
  spec = spec.replace(/\/?\+esm$/, '').replace(/\/$/, '');
  let scope = '', rest = spec;
  if (spec.startsWith('@')) {
    const i = spec.indexOf('/');
    scope = spec.slice(0, i) + '/';
    rest = spec.slice(i + 1);
  }
  const j = rest.indexOf('/');
  const nameVer = j < 0 ? rest : rest.slice(0, j);
  const sub = j < 0 ? '' : rest.slice(j + 1);
  const name = nameVer.replace(/@.*/, '');
  return { pkg: scope + name, sub, esm };
}

// A package whose CDN path and whose npm path are different packages.
//
// Pages load `@tailwindcss/typography/dist/typography.min.css`. That file has
// not been published since 0.5.0: every version after it ships the Tailwind
// PLUGIN and no built CSS. jsDelivr answers the versionless URL by falling back
// to the last version that has the file, which its own header confirms
// (`x-jsd-version: 0.5.0`), so a real browser has been loading 0.5.0 all along
// while `node_modules/@tailwindcss/typography` holds the current plugin. The
// resolver saw a package with no such file and served an honest MISS, so every
// headless screenshot of a prose surface was taken with no prose styles.
//
// So 0.5.0 is installed a second time under an alias (package.json,
// `typography-dist`) and this table points the CDN path at it. Real bytes,
// byte-identical to what the CDN serves, which is the vendoring rule in
// docs/headless-vendoring.md rather than an exception to it.
const PKG_ALIAS = { '@tailwindcss/typography': 'typography-dist' };

// A package with no ESM build at all, which nodeFile's comment says is the
// case this shim cannot serve: jsDelivr bundles the CJS graph server-side and
// we have no bundler here. Where the package ALSO ships a UMD that assigns a
// browser global, that UMD plus a re-export of the global is the same module by
// a shorter road, and it is real published bytes rather than a rewrite.
//
// One entry per package naming the file and the global, because neither is
// derivable: jszip's `browser` map keys on an extensionless path Node resolves
// and `existsSync` does not, which is why a /+esm request for it answered MISS.
// Three kits import it this way (xlsx, docx, export), so every headless shot of
// a page that opens a zip drew nothing and said only that a module failed to
// load. Only for a UMD that assigns to `window`: one that relies on `this` at
// top level gets `undefined` in a module and throws.
const UMD_ESM = {
  jszip: { file: 'dist/jszip.min.js', global: 'JSZip' },
};

function readSpec(spec, repoRoot, cdn) {
  const { pkg: cdnPkg, sub, esm } = parseNpm(spec);
  if (esm && !sub && UMD_ESM[cdnPkg]) {
    const { file, global } = UMD_ESM[cdnPkg];
    const umd = path.join(repoRoot, 'node_modules', cdnPkg, file);
    if (existsSync(umd)) {
      const body = readFileSync(umd, 'utf8')
        + `\n;const __umd = globalThis[${JSON.stringify(global)}];\n`
        + `export default __umd;\nexport { __umd as ${global} };\n`;
      return { body, contentType: 'application/javascript; charset=utf-8' };
    }
  }
  const pkg = (PKG_ALIAS[cdnPkg] && existsSync(path.join(repoRoot, 'node_modules', PKG_ALIAS[cdnPkg], sub)))
    ? PKG_ALIAS[cdnPkg] : cdnPkg;
  let fp = nodeFile(repoRoot, pkg, sub, esm, cdn);
  // jsDelivr auto-minifies: a `.min.js`/`.min.css` URL works on the CDN even
  // when the npm tarball ships only the unminified file (e.g. codemirror@5).
  if (!existsSync(fp) && /\.min\.(js|css)$/.test(fp)) {
    const plain = fp.replace(/\.min\.(js|css)$/, '.$1');
    if (existsSync(plain)) fp = plain;
  }
  // A URL naming the package's own bundle (npm/marked/marked.min.js) is served
  // by jsDelivr from whatever the published tarball happens to lay out, which
  // moves between majors: marked@18 ships lib/marked.umd.js and nothing at the
  // root. When the explicit sub-path misses and its basename is the package's
  // own name, fall back to the package's declared browser entry, which is the
  // file the URL was after. Scripted as a rule rather than a per-package alias
  // so the next relocation resolves itself.
  if (!existsSync(fp) && sub && path.basename(sub).replace(/\.min\.(js|css)$/, '.$1').split('.')[0] === pkg.split('/').pop()) {
    const manifest = path.join(repoRoot, 'node_modules', pkg, 'package.json');
    if (existsSync(manifest)) {
      try {
        const m = JSON.parse(readFileSync(manifest, 'utf8'));
        const entry = typeof m.browser === 'string' ? m.browser : m.main;
        // Only when the entry is the same KIND of file that was asked for. A
        // package's declared entry is its Node entry, and for a plugin that is
        // JavaScript no matter what the URL wanted: @tailwindcss/typography
        // ships no dist CSS and its basename matches its package name, so
        // without this test a request for dist/typography.min.css resolves to
        // src/index.js and the page gets a Node module as its stylesheet,
        // reported in the log as a hit. A miss is the honest answer and shows
        // up as MISS.
        if (entry && path.extname(entry) === path.extname(fp).replace(/^\.min/, '')) {
          const cand = path.join(repoRoot, 'node_modules', pkg, entry);
          if (existsSync(cand)) fp = cand;
        }
      } catch (e) { /* unreadable manifest: fall through to the miss */ }
    }
  }
  if (existsSync(fp)) return { body: readFileSync(fp), contentType: typeFor(fp) };
  return null;
}

// The esm.sh half of the story above: `/<pkg>[@version][/subpath]` to the
// package's ESM entry (exports["."].import, then module, then main) or the
// subpath's exports pattern, then every bare specifier in the served text
// rewritten to an absolute esm.sh URL so the browser asks this resolver again.
// Only static `import … from` / `export … from` and dynamic `import('…')` forms
// are rewritten, and only when the specifier is bare (no leading `.`, `/`, or
// scheme). The CM6 dist files are plain ESM of exactly that shape.
function esmEntry(dir, sub) {
  const pj = path.join(dir, 'package.json');
  let j = {};
  try { j = JSON.parse(readFileSync(pj, 'utf8')); } catch { return null; }
  const pick = v => typeof v === 'string' ? v : v && (v.import || v.module || v.default || v.browser);
  if (!sub) {
    const dot = j.exports && (typeof j.exports === 'string' ? j.exports : j.exports['.'] || (j.exports.import ? j.exports : null));
    const rel = pick(dot) || j.module || j.main || 'index.js';
    return typeof rel === 'string' ? path.join(dir, rel) : null;
  }
  const ex = j.exports && typeof j.exports === 'object' ? j.exports : null;
  if (ex) {
    if (ex['./' + sub]) { const rel = pick(ex['./' + sub]); if (rel) return path.join(dir, rel); }
    for (const [key, val] of Object.entries(ex)) {
      if (!key.includes('*')) continue;
      const [head, tail] = key.slice(2).split('*');
      if (sub.startsWith(head) && sub.endsWith(tail)) {
        const star = sub.slice(head.length, sub.length - tail.length);
        const rel = pick(val);
        if (rel) return path.join(dir, rel.replace('*', star));
      }
    }
  }
  for (const cand of [sub, sub + '.js', sub + '/index.js']) {
    const fp = path.join(dir, cand);
    if (existsSync(fp) && statSync(fp).isFile()) return fp;
  }
  return null;
}
// A bare specifier in an import or export statement, static or dynamic. The
// keyword must not follow a quote or `@`, and the specifier holds no
// whitespace or comma: CodeMirror's language packages carry the words as data
// (`"@import":204` in @lezer/css, `label: "import"` in lang-javascript), and
// without both guards the rewrite landed inside those strings and every page
// that loads lang-javascript or lang-html threw a SyntaxError.
const BARE = /((?:^|[^\w$.'"`@])(?:import|export)\s*(?:[^'"`;]*?\s+from\s*)?)(['"])([^'"./\s,][^'"\s,]*)\2|(\bimport\s*\(\s*)(['"])([^'"./\s,][^'"\s,]*)\5/g;
export function readEsm(pathname, repoRoot) {
  const spec = decodeURIComponent(pathname.replace(/^\/+/, '')).replace(/^v\d+\//, '').replace(/^stable\//, '');
  const m = spec.match(/^(@[^/@]+\/[^/@]+|[^/@]+)(?:@[^/]+)?(?:\/(.*))?$/);
  if (!m) return null;
  const pkg = m[1], sub = (m[2] || '').replace(/\?.*$/, '');
  const dir = path.join(repoRoot, 'node_modules', pkg);
  if (!existsSync(dir)) return null;
  const fp = esmEntry(dir, sub);
  if (!fp || !inside(dir, path.relative(dir, fp)) || !existsSync(fp)) return null;
  const text = readFileSync(fp, 'utf8').replace(BARE, (all, pre, q, name, dpre, dq, dname) =>
    pre !== undefined ? `${pre}${q}https://esm.sh/${name}${q}` : `${dpre}${dq}https://esm.sh/${dname}${dq}`);
  return { body: text, contentType: 'application/javascript; charset=utf-8' };
}

// The commits endpoints in the live API's shape, as far as the app reads it:
// sha, parents, the commit's message and dates, and for one commit its files.
const commitJson = (fields, files) => {
  const [sha, parents, name, email, adate, cname, cdate0, ...msg] = fields;
  const utc = (d) => new Date(d).toISOString().replace('.000Z', 'Z');   // GitHub's form
  const date = utc(adate), cdate = utc(cdate0);
  const out = {
    sha, html_url: `https://github.com/${REPO}/commit/${sha}`, author: null, committer: null,
    parents: parents ? parents.split(' ').map(p => ({ sha: p })) : [],
    commit: { message: msg.join('\x1f').trim(), author: { name, email, date }, committer: { name: cname, date: cdate } },
  };
  if (files) {
    out.files = files;
    const add = files.reduce((n, f) => n + f.additions, 0), del = files.reduce((n, f) => n + f.deletions, 0);
    out.stats = { additions: add, deletions: del, total: add + del };
  }
  return out;
};
const FMT = '--format=%H%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%cn%x1f%cI%x1f%B%x1e';
const json = (status, body, tag) => ({ kind: 'fulfill', status, contentType: 'application/json; charset=utf-8', tag, body: JSON.stringify(body) });
function localCommits(u, root, accept = '') {
  const git = (...args) => spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const rev = (r) => (!r || r === 'main' || r === 'HEAD') ? 'HEAD' : r;
  const one = u.pathname.match(/\/commits\/([^/]+)$/);
  if (one) {
    const r = git('show', '--no-patch', FMT, rev(decodeURIComponent(one[1])));
    if (r.status !== 0) return json(404, { message: 'No commit found for SHA: ' + one[1] }, `api commit ${one[1]} (absent)`);
    // The sha media type answers the bare 40 hex characters and nothing else.
    // The app's ?use= boot resolves a branch name this way, and so does the
    // shell-pin probe; answered as JSON, both read the whole document as a ref.
    if (/vnd\.github\.sha/.test(accept)) {
      return { kind: 'fulfill', status: 200, contentType: 'application/vnd.github.sha; charset=utf-8',
               tag: `api commit ${one[1].slice(0, 7)} (sha)`, body: r.stdout.split('\x1f')[0].trim() };
    }
    // A merge's files are its changes against the first parent, as GitHub gives them.
    const show = (...form) => git('show', ...form, '-M', '--diff-merges=first-parent', '--format=', rev(decodeURIComponent(one[1]))).stdout;
    const status = new Map(nameStatus(show('--name-status', '-z')).map(f => [f.filename, f]));
    const files = numstat(show('--numstat', '-z')).map(({ path: filename, additions, deletions }) =>
      ({ status: 'modified', ...status.get(filename), filename, additions, deletions, changes: additions + deletions }));
    return json(200, commitJson(r.stdout.replace(/\x1e\s*$/, '').split('\x1f'), files), `api commit ${one[1].slice(0, 7)}`);
  }
  const q = u.searchParams, per = Math.min(100, +q.get('per_page') || 30), page = Math.max(1, +q.get('page') || 1);
  const args = ['log', FMT, '-n', String(per), '--skip', String((page - 1) * per), rev(q.get('sha'))];
  if (q.get('since')) args.push('--since=' + q.get('since'));
  if (q.get('until')) args.push('--until=' + q.get('until'));
  if (q.get('path')) args.push('--', q.get('path'));
  const r = git(...args);
  if (r.status !== 0) return json(404, { message: 'No commit found for SHA: ' + q.get('sha') }, 'api commits (absent)');
  const list = r.stdout.split('\x1e').map(c => c.trim()).filter(Boolean).map(c => commitJson(c.split('\x1f')));
  return json(200, list, `api commits${q.get('path') ? ' ' + q.get('path') : ''}`);
}

// One git process reads an object's id, type and bytes together. A read used to
// start four, each blocking every other answer, and on Windows, where starting
// a process is slow, a page's reads queued past the sweep's cap. `at` is a full
// commit id, so what it names never changes and is kept for later pages.
const objects = new Map();
let objectBytes = 0;
export function readObject(root, at, rel) {
  const spec = rel ? `${at}:${rel}` : `${at}^{tree}`;
  if (/[\r\n]/.test(spec)) return null;
  const key = root + '\0' + spec;
  if (objects.has(key)) return objects.get(key);
  const out = spawnSync('git', ['-C', root, 'cat-file', '--batch'], { input: spec + '\n', maxBuffer: 256 << 20 }).stdout;
  const end = out ? out.indexOf(10) : -1;
  const m = end > 0 && /^([0-9a-f]{40,64}) (\w+) (\d+)$/.exec(out.subarray(0, end).toString());
  if (!m) return null;
  const bytes = out.subarray(end + 1, end + 1 + +m[3]);
  if (bytes.length !== +m[3]) return null;
  if ((objectBytes += bytes.length) > 128 << 20) { objects.clear(); objectBytes = bytes.length; }
  const found = { sha: m[1], type: m[2], bytes };
  objects.set(key, found);
  return found;
}

// A page asks for the same ref many times in a burst, so its commit is kept
// briefly. A ref git does not know is asked again each time.
const COMMIT_KEPT_MS = 5000;
const commits = new Map();

// The crawl's record of every repository, off origin/main of the store. It is
// several megabytes, so it is parsed once for each commit it is read at.
let activity = { at: null, repos: {} };
function activityRecord(store) {
  const git = (...args) => spawnSync('git', ['-C', store, ...args], { encoding: 'utf8', maxBuffer: 256 << 20 }).stdout || '';
  const at = store + '\0' + git('rev-parse', '-q', '--verify', 'origin/main:state/activity.json').trim();
  if (activity.at !== at) {
    activity = { at, repos: {} };
    try { activity.repos = JSON.parse(git('show', 'origin/main:state/activity.json')).repos || {}; } catch {}
  }
  return activity.repos;
}

// Whether a request asks for the file itself, as gh.rawText does, and not the
// JSON around it.
const wantsRaw = (headers) => /vnd\.github\.(v3\.)?raw\b/.test(String(headers.accept || headers.Accept || ''));
// One file as the contents API gives it, in the form the request asked for.
const contentsFile = (bytes, headers, tag) => wantsRaw(headers)
  ? { kind: 'fulfill', contentType: 'application/vnd.github.raw; charset=utf-8', tag: tag + ' (raw)', body: bytes }
  : { kind: 'fulfill', contentType: 'application/json; charset=utf-8', tag,
      body: JSON.stringify({ content: bytes.toString('base64'), encoding: 'base64', sha: blobSha(bytes), size: bytes.length, html_url: '' }) };

// SHOT_GIT_API's answers (see its call in resolveCdn). Returns null for a
// request it does not own, so every other rule still applies.
function gitEvidence(u, repoRoot, headers = {}) {
  const m = /^\/repos\/([^/]+)\/([^/]+)\/(branches|compare|pulls|contents|commits)(?:\/(.*))?$/.exec(u.pathname);
  if (!m) return null;
  const [, owner, name, what, rest = ''] = m;
  const own = `${owner}/${name}` === REPO;
  if (!own && !siblingAllowed(name)) return null;
  const root = own ? repoRoot : siblingRoot(repoRoot, name);
  if (!existsSync(path.join(root, '.git'))) return null;
  const git = (...args) => spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const json = (body, tag, status = 200) => ({ kind: 'fulfill', status, contentType: 'application/json; charset=utf-8',
                                              tag: 'git-api ' + tag, body: JSON.stringify(body) });
  const missing = (tag) => json({ message: 'Not Found' }, 'MISS ' + tag, 404);
  const commitOf = (ref) => {
    const key = root + '\0' + ref, known = commits.get(key);
    if (known && Date.now() - known.t < COMMIT_KEPT_MS) return known.sha;
    for (const c of [`refs/remotes/origin/${ref}`, ref]) {
      const r = git('rev-parse', '--verify', '-q', `${c}^{commit}`);
      if (r.status !== 0) continue;
      const sha = r.stdout.trim();
      commits.set(key, { sha, t: Date.now() });
      return sha;
    }
    return '';
  };
  const dec = decodeURIComponent;
  if (what === 'branches') {
    const sha = commitOf(dec(rest));
    return sha ? json({ name: dec(rest), commit: { sha } }, `${name} branch ${dec(rest)}`) : missing(`${name} branch ${dec(rest)}`);
  }
  if (what === 'compare') {
    const [base, head] = dec(rest).split('...');
    const b = commitOf(base), h = commitOf(head);
    if (!b || !h) return missing(`${name} compare ${rest}`);
    const count = (range) => +git('rev-list', '--count', range).stdout.trim() || 0;
    const ahead = count(`${b}..${h}`), behind = count(`${h}..${b}`);
    const status = b === h ? 'identical' : behind === 0 ? 'ahead' : ahead === 0 ? 'behind' : 'diverged';
    // The merge base and the files that differ from it, as GitHub's compare
    // gives them. The viewer's Changes mode reads both.
    const mb = git('merge-base', b, h).stdout.trim();
    const files = mb ? nameStatus(git('diff', '--name-status', '-z', '-M', mb, h).stdout) : [];
    return json({ status, ahead_by: ahead, behind_by: behind, ...(mb ? { merge_base_commit: { sha: mb } } : {}), files },
                `${name} compare ${status}`);
  }
  if (what === 'pulls') {
    // Pull requests are not in git; the crawl's cache in the registry is the
    // nearest record, which is also what findings.py check reads.
    if (!siblingAllowed('web-tools-private')) return null;
    const e = activityRecord(siblingRoot(repoRoot, 'web-tools-private'))[`${owner}/${name}`];
    const n = +rest;
    const open = e && (e.openPRs || []).find(p => p.number === n);
    // The cache's `head` is the branch name; a read naming the PR's branch
    // (the Waiting view's link to Activity's takeover) needs it as GitHub
    // shapes it. No sha: the cache keeps none, so a check-run read misses.
    const head = (p) => (p.head ? { ref: p.head, repo: { full_name: `${owner}/${name}` } } : undefined);
    if (open) return json({ number: n, state: 'open', merged_at: null, draft: !!open.draft, head: head(open),
                            updated_at: open.updatedAt || '' }, `${name} pull ${n} open`);
    const last = e && (e.branchPRs || []).find(p => p.number === n && p.state !== 'open');
    if (last) return json({ number: n, state: last.state === 'merged' ? 'closed' : last.state,
                            merged_at: last.state === 'merged' ? (last.updatedAt || 'merged') : null, head: head(last),
                            updated_at: last.updatedAt || '' }, `${name} pull ${n} ${last.state}`);
    return missing(`${name} pull ${n}`);
  }
  const ref = u.searchParams.get('ref') || u.searchParams.get('sha') || '';
  if (!ref) return null;
  const at = commitOf(ref);
  if (!at) return null;
  if (what === 'contents') {
    const rel = dec(rest).replace(/\/$/, '');
    const found = readObject(root, at, rel);
    if (found?.type === 'tree') {
      const entries = git('ls-tree', '-z', found.sha).stdout.split('\0').filter(Boolean).map(line => {
        const tab = line.indexOf('\t'), meta = line.slice(0, tab), nm = line.slice(tab + 1);
        const [, kind, sha] = meta.split(' ');
        return { name: nm, path: rel ? `${rel}/${nm}` : nm, type: kind === 'tree' ? 'dir' : 'file', sha, size: 0 };
      });
      return json(entries, `${name} dir ${rel || '/'} @${ref}`);
    }
    // gh.rawText asks for the raw media type, which GitHub answers with the file itself.
    if (found?.type === 'blob' && wantsRaw(headers)) {
      return { kind: 'fulfill', contentType: 'text/plain; charset=utf-8', tag: `git-api raw ${name} ${rel} @${ref}`, body: found.bytes };
    }
    if (found?.type === 'blob') {
      return json({ content: found.bytes.toString('base64'), encoding: 'base64', sha: found.sha,
                    size: found.bytes.length }, `${name} ${rel} @${ref}`);
    }
    return missing(`${name} ${rel} @${ref}`);
  }
  if (what === 'commits' && !rest) {
    const p = u.searchParams.get('path');
    const per = +(u.searchParams.get('per_page') || 30), page = Math.max(1, +u.searchParams.get('page') || 1);
    const args = ['log', `-${per}`, '--skip', String((page - 1) * per), '--format=%H%x09%cI%x09%an%x09%aI%x09%s'];
    if (u.searchParams.get('since')) args.push(`--since=${u.searchParams.get('since')}`);
    args.push(at);
    if (p) args.push('--', p);
    const rows = git(...args).stdout.split('\n').filter(Boolean).map(l => {
      const [sha, date, name, written, message] = l.split('\t');
      return { sha, commit: { message, author: { name, date: written }, committer: { date } } };
    });
    return json(rows, `${name} commits ${p || ''} @${ref}`);
  }
  return null;
}

// The contents API's answer for a path that is not there.
const notFound = (tag) => ({ kind: 'fulfill', status: 404, contentType: 'application/json; charset=utf-8',
                             body: '{"message":"Not Found"}', tag });

// Whether a request to GitHub only reads: GET, HEAD, and a POST to /graphql
// whose body is a query. A mutation may follow a comment, a fragment or another
// query, so the word is looked for at the start of every definition, with
// comments, strings and everything in braces taken out first.
export function isLiveRead(method, url, body) {
  const u = new URL(url);
  if (u.hostname !== 'api.github.com') return false;
  if (method === 'GET' || method === 'HEAD') return true;
  if (method !== 'POST' || u.pathname !== '/graphql') return false;
  let query; try { query = JSON.parse(body).query; } catch { return false; }
  if (typeof query !== 'string') return false;
  let depth = 0, top = '';
  for (const c of query.replace(/"""(?:\\"""|[^])*?"""|"(?:\\.|[^"\\\n\r])*"|#[^\n\r]*/g, ' ')) {
    if (c === '{') depth++;
    else if (c === '}') { depth--; top += ';'; }
    else if (depth <= 0) top += c;
  }
  return !/(^|;)[\s,\uFEFF]*mutation\b/.test(top);
}

/** Whether a Playwright request would write to GitHub. Every render route refuses one, whatever SHOT_LIVE_API says. */
export function isWrite(request) {
  const method = request.method(), url = request.url();
  if (/^(GET|HEAD|OPTIONS)$/.test(method)) return false;
  let host = ''; try { host = new URL(url).hostname; } catch {}
  return /(^|\.)github\.com$/.test(host) && !isLiveRead(method, url, method === 'POST' ? request.postData() : null);
}

// Whether this run's caller relays live reads behind the budget guard.
let relayed = false;
export function relayLiveReads() { relayed = true; }

// Every resolution is also counted for the render's GitHub API tally
// (api-tally.mjs): a pass-through as live-anon, which live-proxy.mjs moves to
// live-proxy when it relays the request, a refused request as blocked, and any
// other answer as local.
export function resolveCdn(rawUrl, repoRoot, ref, headers = {}, post = null) {
  armTally();
  const r = rawUrl === 'https://api.github.com/graphql' && localTexts(post, repoRoot, ref) || resolve(rawUrl, repoRoot, ref, headers);
  if (r.refused) noteRefused(rawUrl);
  else noteApi(rawUrl, r.kind === 'continue' ? 'live-anon' : 'local');
  return r;
}

// The GraphQL queries that read files' texts (lib/gh-fetch.js), from what the
// rules below answer for the same files over REST. Null for any other query,
// which is refused as a live read is.
function localTexts(post, repoRoot, ref) {
  let q; try { q = JSON.parse(post); } catch { return null; }
  const op = /^query (FolderTexts|BlobTexts|FileTexts)\b/.exec(q?.query || '')?.[1];
  if (!op) return null;
  const { owner, name, at, ...asked } = q.variables;
  const read = (path) => {
    const r = resolve(`https://api.github.com/repos/${owner}/${name}/${path}`, repoRoot, ref, {});
    return r.kind === 'fulfill' && (r.status || 200) === 200 ? JSON.parse(r.body) : null;
  };
  const blob = (path) => {
    const content = read(path)?.content;
    if (content == null) return null;
    const bytes = Buffer.from(content, 'base64'), text = bytes.toString('utf8');
    return { text: Buffer.from(text).equals(bytes) ? text : null, byteSize: bytes.length, isTruncated: false };
  };
  const bySha = (sha) => blob('git/blobs/' + sha);
  const byPath = (spec) => {   // 'ref:path'
    const [, on, path] = /^([^:]*):(.*)$/s.exec(spec);
    return blob('contents/' + path.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(on));
  };
  const tree = op === 'FolderTexts' && read('git/trees/' + at)?.tree;
  const repository = op === 'FolderTexts'
    ? { object: tree ? { entries: tree.map((e) => ({ name: e.path, oid: e.sha, object: e.type === 'blob' ? bySha(e.sha) : {} })) } : null }
    : Object.fromEntries(Object.entries(asked).map(([k, v]) => [k, op === 'BlobTexts' ? bySha(v) : byPath(v)]));
  return json(200, { data: { repository } }, `api ${name} ${op}`);
}

function resolve(rawUrl, repoRoot, ref, headers) {
  let u;
  try { u = new URL(rawUrl); } catch { return { kind: 'continue' }; }
  const host = u.host;

  // --- A SIBLING REPO in the same estate, served from its checkout. ---
  // pages/shortcuts.html is the first page here whose data belongs to another
  // repo: it reads shortcut-tools' catalog.json. Without this route a headless
  // render of such a page shows chrome and an empty table, because the branch
  // holding the data may not be pushed yet and the request would otherwise reach
  // the real network, which the sandbox refuses. The same reasoning as the own
  // code rules below: a --ref render must see the working tree, and a sibling
  // checkout IS the working tree for the repo that owns the file.
  {
    const m = /^\/([^/]+)\/([^/]+)\/(.+)$/.exec(u.pathname);
    if (host === 'raw.githubusercontent.com' && m && `${m[1]}/${m[2]}` !== REPO) {
      // <owner>/<repo>/<ref>/<path>, and a branch name carries slashes, so the
      // ref cannot be found by counting segments. Try each split and take the
      // first that names a file in the sibling.
      const rest = m[3];
      for (let i = rest.indexOf('/'); i >= 0; i = rest.indexOf('/', i + 1)) {
        const sib = siblingFile(repoRoot, m[1], m[2], rest.slice(i + 1));
        if (sib) return { kind: 'fulfill', body: readFileSync(sib), contentType: typeFor(sib),
                          tag: `sibling ${m[2]}/${rest.slice(i + 1)}` };
      }
    }
  }

  // --- Own code: raw.githubusercontent.com/<repo>/<ref>/<path>. The pre-build
  // ?use= boot loads dist/web-tools.js this way (fetch + blob-import), so a
  // --ref render must serve the working tree here too, or it would hit the
  // real remote bundle and lose branch edits. lib/entry.js reaches gh-api.js
  // the same way on every page, with or without ?use=.
  // The ref is stripped by the exact --ref value (branch names carry slashes,
  // so segment-counting can't find where the path starts); with no ref known,
  // take the first split that names a file here, as the sibling rule above
  // does, else drop one segment. A nested toss addressed at claude/<slug>
  // otherwise asked for <slug>/lib/gh-api.js, and the page reported only
  // "gh is not defined". ---
  if (host === 'raw.githubusercontent.com' && u.pathname.startsWith(`/${REPO}/`)) {
    const after = u.pathname.slice(`/${REPO}/`.length);
    const isFile = (t) => { const f = inside(repoRoot, decodeURIComponent(t)); return f && existsSync(f) && statSync(f).isFile(); };
    let tail = after.replace(/^[^/]+\//, '');
    if (ref && after.startsWith(ref + '/')) tail = after.slice(ref.length + 1);
    else for (let i = after.indexOf('/'); i >= 0; i = after.indexOf('/', i + 1)) {
      if (isFile(after.slice(i + 1))) { tail = after.slice(i + 1); break; }
    }
    const rel = decodeURIComponent(tail);
    const fp = inside(repoRoot, rel);
    if (fp && existsSync(fp)) return { kind: 'fulfill', body: readFileSync(fp), contentType: typeFor(fp), tag: `raw ${rel}` };
    return { kind: 'empty', contentType: 'application/javascript; charset=utf-8', tag: `MISS raw ${rel}` };
  }

  // --- Own code via GitHub Pages: <owner>.github.io/<repo>/<path>. Every page's
  // lib/entry.js import lands here, and the <base> a toss-render address render
  // stamps resolves the tossed page's relative URLs here too. ---
  {
    const [owner, name] = REPO.split('/');
    if (host === `${owner}.github.io` && u.pathname.startsWith(`/${name}/`)) {
      const rel = decodeURIComponent(u.pathname.slice(name.length + 2));
      // A directory is its index.html, as Pages serves it (app/ is the app).
      let fp = inside(repoRoot, rel);
      if (fp && existsSync(fp) && statSync(fp).isDirectory()) fp = path.join(fp, 'index.html');
      if (fp && existsSync(fp)) return { kind: 'fulfill', body: readFileSync(fp), contentType: typeFor(fp), tag: `pages ${rel}` };
      return { kind: 'empty', contentType: 'application/octet-stream', tag: `MISS pages ${rel}` };
    }
  }

  // --- The estate's evidence, from git, when a render asks for it ---------
  //
  // SHOT_GIT_API=1 answers GitHub API reads (branch tip, compare, pull
  // request state, contents at a ref with git's object shas) from origin's
  // refs in the sibling checkouts. Off by default: the rules above serve the
  // working tree so a render shows uncommitted work. tending-findings.mjs
  // and map-views.mjs set it.
  //
  // SHOT_GIT_API=siblings answers them for the other repositories only, and
  // this checkout's uncommitted code still runs.
  if (host === 'api.github.com' && process.env.SHOT_GIT_API) {
    const own = u.pathname === `/repos/${REPO}` || u.pathname.startsWith(`/repos/${REPO}/`);
    const hit = process.env.SHOT_GIT_API === 'siblings' && own ? null : gitEvidence(u, repoRoot, headers);
    if (hit) return hit;
  }

  // --- Own repo metadata: /repos/<REPO> (identity-free page boots) ---
  if (host === 'api.github.com' && u.pathname === `/repos/${REPO}`) {
    const [login, name] = REPO.split('/');
    return {
      kind: 'fulfill', contentType: 'application/json; charset=utf-8', tag: 'api repo meta',
      body: JSON.stringify({
        full_name: REPO, name, owner: { login }, default_branch: 'main',
        private: false, has_pages: true, description: '(local render)',
        stargazers_count: 0, forks_count: 0, pushed_at: new Date().toISOString(),
      }),
    };
  }

  // --- Own repo history: commits and commits/<sha>, from local git ---
  // Passed through to the live API until 2026-09-24, unauthenticated from a
  // headless browser at 60 calls an hour. The app's activity surfaces spend
  // two dozen per load, and a 403 makes the shell swap the whole view for its
  // "GitHub token needed" screen, so a check of an unrelated view failed on
  // whichever run crossed the limit. `main` means HEAD, as the tree's ref
  // does: the checkout is the ref being rendered.
  if (host === 'api.github.com' && /^\/repos\/[^/]+\/[^/]+\/commits(\/[^/]+)?$/.test(u.pathname)
      && u.pathname.startsWith(`/repos/${REPO}/commits`)) {
    return localCommits(u, repoRoot, headers.accept || headers.Accept || '');
  }

  // --- Own repo tree: git/trees/<ref> (the Pages lens scan) ---
  // Always answered recursively from the working tree; the ref is ignored
  // because the working tree IS the ref being rendered.
  if (host === 'api.github.com' && u.pathname.startsWith(`/repos/${REPO}/git/trees/`)) {
    if (!treeBodyCache) {
      const skip = new Set(['.git', 'node_modules']);
      const tree = [];
      const walk = (rel) => {
        const dir = path.join(repoRoot, rel);
        for (const e of readdirSync(dir, { withFileTypes: true })) {
          if (!rel && skip.has(e.name)) continue;
          const p = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory()) { tree.push({ path: p, type: 'tree' }); walk(p); }
          else {
            // Real blobs carry size; keep the impersonation faithful (repo-atlas
            // maps by it). lstat, not stat: for a symlink the live API reports the
            // target-path string length, which is exactly the link inode's size —
            // and a dangling link (or a file deleted since readdir) must degrade
            // to one sizeless entry, not kill the whole tree response.
            let size = 0;
            try { size = lstatSync(path.join(dir, e.name)).size; } catch {}
            tree.push({ path: p, type: 'blob', size });
          }
        }
      };
      walk('');
      // The working tree is fixed for the lifetime of one render process; don't
      // re-stat thousands of files when a page asks for the tree again.
      treeBodyCache = JSON.stringify({ sha: 'local', truncated: false, tree });
    }
    return {
      kind: 'fulfill', contentType: 'application/json; charset=utf-8',
      tag: `api tree (cached)`,
      body: treeBodyCache,
    };
  }

  // A REF IS A REF, and for a long time this pretended otherwise. Every
  // contents read was answered from the working tree whatever `?ref=` asked
  // for, which is right for the common case (a page loading its own lib at the
  // branch under test) and silently wrong for any surface that COMPARES two
  // refs. kits/md-diff.js and alpineComponents/file-review.js both do: handed
  // two refs that resolve to one tree, the card correctly concluded the file
  // was unchanged, dropped to its read pane, and every headless shot of a
  // comparison showed the feature switched off. One such shot was handed to a
  // reader as evidence the page was wrong. Measured 2026-09-18 on
  // pages/approve.html, whose two items differ from main by 36 lines and came
  // back identical.
  //
  // So a ref that git can resolve is read from git. The working tree stays the
  // answer for a ref git does not know, for a path that is not committed, and
  // for no ref at all, which keeps the common case exactly as it was.
  //
  // EXCEPT THE CODE UNDER TEST, which is the trap the first version walked
  // into. A page boots its library with a ref of its own, and a demo's is
  // `main` by default; honouring that served main's lib to a shot of the
  // working tree, so the very change being photographed was not in the picture.
  // Caught within the hour by a scenario that asserted a style the working tree
  // sets and the shot did not have.
  //
  // The split is what each path IS. `lib/` and `dist/` are the program doing
  // the rendering, and a headless shot exists to photograph the program on
  // disk. Everything else is the material it renders, where a ref is a real
  // question with two different answers, which is the case the ref support was
  // added for.
  const CODE = /^(lib|dist)\//;
  const gitShow = (root, ref, rel) => {
    if (!ref || CODE.test(rel)) return null;
    const r = spawnSync('git', ['-C', root, 'cat-file', 'blob', `${refAt(root, ref)}:${rel}`],
                        { maxBuffer: 64 * 1024 * 1024 });
    return r.status === 0 ? r.stdout : null;
  };
  // A folder at a ref is that ref's tree, listed as the contents API lists
  // one. `git show` printed a tree as text, which went out as a file's bytes,
  // so a page listing a folder at a ref read nothing (2026-10-23, the Map's
  // Icons tab).
  const gitTree = (root, ref, rel) => {
    if (!ref || CODE.test(rel)) return null;
    const r = spawnSync('git', ['-C', root, 'ls-tree', '-z', `${refAt(root, ref)}:${rel}`], { encoding: 'utf8' });
    if (r.status !== 0) return null;
    return r.stdout.split('\0').filter(Boolean).map(line => {
      const tab = line.indexOf('\t'), name = line.slice(tab + 1), [, type, sha] = line.slice(0, tab).split(' ');
      return { name, path: rel ? `${rel}/${name}` : name, type: type === 'tree' ? 'dir' : 'file',
               sha, size: 0, html_url: '', download_url: '' };
    });
  };

  // --- Own code: GitHub contents API (every load after gh-api.js) ---
  if (host === 'api.github.com' && u.pathname.startsWith(`/repos/${REPO}/contents/`)) {
    const tail = u.pathname.slice(`/repos/${REPO}/contents/`.length);
    const rel = decodeURIComponent(tail).replace(/\/$/, '');
    const fp = inside(repoRoot, rel);
    if (!fp) return notFound(`MISS api ${tail}`);
    const atRef = gitShow(repoRoot, u.searchParams.get('ref'), rel);
    if (atRef) return contentsFile(atRef, headers, `api ${tail} @${u.searchParams.get('ref')}`);
    const treeAtRef = gitTree(repoRoot, u.searchParams.get('ref'), rel);
    if (treeAtRef) {
      return { kind: 'fulfill', contentType: 'application/json; charset=utf-8',
               tag: `api dir ${rel} @${u.searchParams.get('ref')}`, body: JSON.stringify(treeAtRef) };
    }
    if (existsSync(fp)) {
      // A directory path returns the contents-API array, not file bytes — and
      // readFileSync on a dir throws EISDIR, so this guard is also a crash fix.
      if (statSync(fp).isDirectory()) {
        const entries = readdirSync(fp, { withFileTypes: true }).map(e => ({
          name: e.name,
          path: rel ? `${rel}/${e.name}` : e.name,
          type: e.isDirectory() ? 'dir' : 'file',
          sha: 'local', size: 0, html_url: '', download_url: '',
        }));
        return { kind: 'fulfill', contentType: 'application/json; charset=utf-8', tag: `api dir ${rel}`, body: JSON.stringify(entries) };
      }
      // Bytes, not text. Reading as utf8 and re-encoding round-trips a text
      // file exactly and CORRUPTS every binary one, since the invalid
      // sequences in a PNG are replaced on decode and the base64 that goes out
      // is of the replacements. The real contents API base64s the bytes, so
      // this does too, which is what lets a page fetching an image through the
      // API (the viewer's image module) be rendered headlessly at all.
      return contentsFile(readFileSync(fp), headers, `api ${tail}`);
    }
    // A file that is not here answers 404, as the contents API does, so a page
    // that branches on a missing file (a fallback, an "absent" state) renders
    // that branch headlessly instead of parsing an empty 200.
    return notFound(`MISS api ${tail}`);
  }

  // --- A SIBLING repo's contents, served from its checkout next to this one ---
  //
  // The estate's newer panes are cross-repo: the Chats pane reads
  // mehrlander/chat-histories, the guides fold reads whichever repos hold a
  // shelf. Without this they render their signed-out state headlessly, so a
  // cross-repo pane could be shot only by hand with a real token.
  //
  // Scoped deliberately: the repo NAME must match a directory beside this
  // checkout, and that directory must be a git repo. A multi-repo session
  // already has its siblings on disk, and a request for a repo that is not
  // checked out falls through to the miss below rather than reaching the
  // network, so the render stays offline either way.
  // A sibling's git tree for one directory (`git/trees/<ref>:<dir>`) and its
  // blobs by sha, from the same working tree the contents rule below reads.
  // kits/user-calls.js lists the store this way and keeps each file under its
  // blob sha, so a render of the Calls view needs both. The sha is the working
  // file's own blob sha, and each tree answered records its files, which is
  // how a later blob read by sha finds its bytes.
  const sibGit = /^\/repos\/[^/]+\/([^/]+)\/git\/(trees|blobs)\/(.+)$/.exec(u.pathname);
  if (host === 'api.github.com' && sibGit && sibGit[1] !== REPO.split('/')[1] && siblingAllowed(sibGit[1])) {
    const [, name, what, arg] = sibGit;
    const root = siblingRoot(repoRoot, name);
    if (what === 'trees' && !inside(root, decodeURIComponent(arg).replace(/^[^:]*:?/, ''))) return notFound(`MISS api ${name} git/${what}`);
    if (!existsSync(path.join(root, '.git'))) return notFound(`MISS api ${name} git/${what}`);
    if (what === 'trees') {
      const spec = decodeURIComponent(arg), i = spec.indexOf(':');
      if (i < 0) return notFound(`MISS api ${name} tree ${spec} (only <ref>:<dir>)`);
      const rel = spec.slice(i + 1).replace(/\/$/, ''), dir = path.join(root, rel);
      if (!existsSync(dir) || !statSync(dir).isDirectory()) return notFound(`MISS api ${name} tree ${spec}`);
      const list = (from, under = '') => readdirSync(from, { withFileTypes: true }).flatMap((e) => {
        const fp = path.join(from, e.name), at = under + e.name;
        if (e.isDirectory()) return [{ path: at, mode: '040000', type: 'tree', sha: 'local' }, ...(u.searchParams.get('recursive') ? list(fp, at + '/') : [])];
        const bytes = readFileSync(fp), sha = blobSha(bytes);
        siblingBlobs.set(name + ' ' + sha, fp);
        return [{ path: at, mode: '100644', type: 'blob', sha, size: bytes.length }];
      });
      const tree = list(dir);
      return { kind: 'fulfill', contentType: 'application/json; charset=utf-8', tag: `api ${name} tree ${rel}`,
               body: JSON.stringify({ sha: 'local', truncated: false, tree }) };
    }
    const fp = siblingBlobs.get(name + ' ' + arg);
    if (!fp || !existsSync(fp)) return notFound(`MISS api ${name} blob ${arg}`);
    const bytes = readFileSync(fp);
    if (wantsRaw(headers)) {
      return { kind: 'fulfill', contentType: 'application/vnd.github.raw; charset=utf-8', tag: `api ${name} blob ${arg.slice(0, 7)} (raw)`, body: bytes };
    }
    return { kind: 'fulfill', contentType: 'application/json; charset=utf-8', tag: `api ${name} blob ${arg.slice(0, 7)}`,
             body: JSON.stringify({ sha: arg, size: bytes.length, encoding: 'base64', content: bytes.toString('base64') }) };
  }
  const sibling = /^\/repos\/[^/]+\/([^/]+)\/contents\/(.*)$/.exec(u.pathname);
  if (host === 'api.github.com' && sibling && siblingAllowed(sibling[1])) {
    const [, name, tail] = sibling;
    const root = siblingRoot(repoRoot, name);
    const rel = decodeURIComponent(tail).replace(/\/$/, '').replace(/\?.*$/, '');
    const fp = inside(root, rel);
    if (fp && existsSync(path.join(root, '.git')) && existsSync(fp)) {
      if (statSync(fp).isDirectory()) {
        const entries = readdirSync(fp, { withFileTypes: true }).map(e => ({
          name: e.name, path: rel ? `${rel}/${e.name}` : e.name,
          type: e.isDirectory() ? 'dir' : 'file',
          // A file's real size, as GitHub's listing gives it, so a list that
          // shows sizes does not read 0 on every row in a shot.
          sha: 'local', size: e.isDirectory() ? 0 : statSync(path.join(fp, e.name)).size, html_url: '', download_url: '',
        }));
        return { kind: 'fulfill', contentType: 'application/json; charset=utf-8',
                 tag: `api ${name} dir ${rel}`, body: JSON.stringify(entries) };
      }
      // Bytes, for the same reason the own-repo route above reads bytes: a
      // utf8 decode replaces every invalid sequence, so a gzip inventory or an
      // image served this way arrived corrupted, and a page reading it through
      // DecompressionStream reported the damage as "Failed to fetch"
      // (2026-09-18, the viewer's Proposals mode, now Variants, over home's drafts.jsonl.gz).
      // The raw media type answers the file itself, as GitHub does. The
      // budget-drs app's tenant reader asks for it and takes the body as the
      // page; answered with the JSON envelope it mounted base64 text as the
      // tenant and inlined nothing (found 2026-09-29, the selection probe R8).
      return contentsFile(readFileSync(fp), headers, `api ${name}/${rel}`);
    }
    return notFound(`MISS api ${name}/${rel}`);
  }

  // --- Third-party libs: jsDelivr /combine/ (comma-joined specs) ---
  if (host === 'cdn.jsdelivr.net' && u.pathname.startsWith('/combine/')) {
    const specs = u.pathname.slice('/combine/'.length).split(',');
    const parts = [];
    let ct = null, miss = [];
    for (const s of specs) {
      const r = readSpec(s, repoRoot, 'jsdelivr');
      if (r) { parts.push(Buffer.from(r.body)); ct = ct || r.contentType; }
      else miss.push(s);
    }
    return {
      kind: 'fulfill', body: Buffer.concat(parts),
      contentType: ct || 'application/javascript; charset=utf-8',
      tag: `combine ${specs.length - miss.length}/${specs.length}` + (miss.length ? ` MISS:${miss.join(',')}` : ''),
    };
  }

  // --- Third-party libs: jsDelivr /npm/ and unpkg ---
  if (host === 'cdn.jsdelivr.net' && u.pathname.startsWith('/npm/')) {
    const r = readSpec(u.pathname.slice(1), repoRoot, 'jsdelivr');
    if (r) return { kind: 'fulfill', body: Buffer.from(r.body), contentType: r.contentType, tag: `npm ${u.pathname}` };
    return { kind: 'empty', contentType: typeFor(u.pathname), tag: `MISS ${u.pathname}` };
  }
  if (host === 'unpkg.com') {
    const r = readSpec(u.pathname.slice(1), repoRoot, 'unpkg');
    if (r) return { kind: 'fulfill', body: Buffer.from(r.body), contentType: r.contentType, tag: `unpkg ${u.pathname}` };
    return { kind: 'empty', contentType: typeFor(u.pathname), tag: `MISS unpkg ${u.pathname}` };
  }

  // --- esm.sh: a bare ESM package graph, served from node_modules ---
  // esm.sh serves each package as a module whose imports are rewritten to
  // absolute esm.sh URLs. A page that imports `https://esm.sh/@codemirror/view`
  // therefore never needs an import map. To stand in for it offline, serve the
  // package's ESM entry from node_modules and rewrite ITS bare specifiers the
  // same way, so `from '@codemirror/state'` inside the served file becomes a
  // request this resolver answers on the next hop. A package that is not
  // installed still answers empty, as before, so a page reaching for one the
  // checkout lacks fails the way it did rather than hitting the network.
  if (host === 'esm.sh') {
    const r = readEsm(u.pathname, repoRoot);
    if (r) return { kind: 'fulfill', body: Buffer.from(r.body), contentType: r.contentType, tag: `esm ${u.pathname}` };
    return { kind: 'empty', contentType: 'application/javascript; charset=utf-8', tag: `skip ${host}${u.pathname}` };
  }
  if (host === 'cdnjs.cloudflare.com') {
    return { kind: 'empty', contentType: 'application/javascript; charset=utf-8', tag: `skip ${host}${u.pathname}` };
  }

  // --- The live GitHub API, off unless SHOT_LIVE_API asks for it -----------
  // The header says what each value does. A 404 and not a 403: the app shell
  // makes about seventy calls per load (open pull requests, branch comparisons,
  // GraphQL) whatever the view, against the sixty an hour GitHub allows without
  // a token, and past that limit a 403 makes it swap the view for its token
  // prompt. A 404 reads as missing data instead, so a shot does not depend on
  // which run crossed the limit.
  const live = process.env.SHOT_LIVE_API;
  if (host === 'api.github.com' && live !== '1' && !(live === 'proxy' && relayed)) {
    return { kind: 'fulfill', status: 404, refused: true, contentType: 'application/json; charset=utf-8',
             body: '{"message":"Not Found (local render: live API off)"}', tag: `api off ${u.pathname}` };
  }

  // --- Allowed hosts (Google Fonts, GitHub raw, data APIs): pass through ---
  return { kind: 'continue' };
}
