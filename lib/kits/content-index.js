// kits/content-index.js — a word index over the estate's text files (Markdown,
// pages, scripts and data), so the floor panel's Search (Files group) answers
// inside the app.
//
// WHY AN INDEX. A page cannot read GitHub's code-search API: an authenticated
// search comes back without the Access-Control-Allow-Origin header (measured
// 2026-11-09: a 200 and a 422 both lacked it, while the same endpoint's 401
// and every other endpoint the app calls carried it), so the browser withholds
// every answer. Contents is therefore answered here, from files the crawl
// writes into the registry, the way the Sessions lane is.
//
// WHAT IT REUSES. The words and the search are kits/session-index.js's, unchanged:
// its tokenizer (compounds kept whole and split, so `estate-search.js` and
// `estate` both find a file), its shard encoding, and its substring scan over
// the dictionary. A document id here is a file path, so a repo's shards are
// searched on their own and their hits carry the repo. Measured 2026-11-09 over
// web-tools, web-tools-private and home: 305 queries, none returned fewer
// files than a full text scan, 29 ms a query.
//
// WHAT IT COVERS, and coverage() says it in words the app shows as they are.
// Each repo's default branch, files of the KINDS below. Left out: the repos in
// SKIP, the paths in EXCLUDE_ALL and EXCLUDE, and any file over its size cap
// (DATA_CAP for CSV and JSON, SIZE_CAP for the rest; Markdown has no cap, as
// it had none when the index held Markdown alone, nor has an inquiry record,
// which is prose kept as JSON). HTML is read as text: tags
// and their names go, and so do the values of class, style and SVG geometry
// attributes and any data: URI, while scripts, styles and the other attribute
// values stay, since an Alpine binding or a title is something a person types.
// Widened 2026-12-15 from Markdown alone: 5,573 files and 12.4 MB of shards
// (3.7 MB gzipped) before, measured against the shards in the registry.
// SIZE_CAP is 1 MB because the app's own largest sources sit between 128 KB
// and 1 MB (fab.js 911 KB, estate.js 853 KB, app/index.html 718 KB); a 2 MB
// cap would add 3.5 MB gzipped, mostly data embedded in two web-tools files.
//
// THE KIND OF A HIT is its extension's, by kindOf(path), so nothing is stored
// per file for it. The manifest counts each repo's files by kind.
//
// THE FILES. state/content-index.json is the manifest: per repo, the tip it was
// read at, the RULES version it was built under, the count by kind, the shards
// and how many files are still pending; and `coverage`, the statement. Each
// shard is state/content-index/<owner>.<name>.<group>.<k>.json, a session-index
// shard plus `blobs`, the twelve-character blob of each file, which is what
// makes the next pass incremental. A repo's files go to one of three GROUPS
// (prose, code, data) by kind, so a caller asking about Markdown loads the
// prose shards alone; within a group the split is by a hash of the path, into
// as many shards as BUCKET_DOCS files or BUCKET_POSTINGS postings (about 2 MB
// of shard) require, whichever is more. A count that would drop by one keeps
// the prior count, so a repo hovering at a boundary does not reshuffle every
// pass. A repo that needs fewer shards, or leaves the index, stops writing
// some, so the crawl deletes every shard the manifest no longer names
// (orphanShards).
//
// THE PASS. The tip gate: a repo whose tip, RULES, READ and pending count all match
// its manifest entry carries, with no call. Otherwise one trees read lists the
// files (FileIndex.readTree, which reports each blob's size). A file whose blob
// matches its shard entry keeps its terms. Others are read through the API, at
// most FETCH_CAP per repo per pass; a file past the cap keeps its old terms, if
// any, and counts as pending, so the next pass picks it up. A first build from
// nothing therefore fills over several passes, unless node/content-index-seed.mjs
// seeds it from local clones. Changing what is indexed means bumping RULES,
// which makes every repo's next pass a full listing again; changing how a file
// becomes words means bumping READ, which also discards the stored terms.
//
// Pure builders plus one network function, like doc-index.js beside it.
// Needs window.SessionIndex and window.FileIndex. Attaches to
// window.ContentIndex, loaded via gh.load('kits/content-index.js').
(() => {
  const MANIFEST = 'state/content-index.json';
  const SHARD_DIR = 'state/content-index';
  const RULES = 4;               // 1 was Markdown alone, 2 a 128 KB cap, 3 capped inquiry records; bump when what is indexed changes
  const READ = 1;                // how a file becomes terms; rules 2 read this way, without saying so
  const BUCKET_DOCS = 1000;
  const BUCKET_POSTINGS = 400000;
  const FETCH_CAP = 300;
  // Each cap is a limit in bytes beside the words the statement says it in.
  const SIZE_CAP = 1024 * 1024, SIZE_CAP_SAYS = '1 MB';
  const DATA_CAP = 32 * 1024, DATA_CAP_SAYS = '32 KB';

  // Each kind: what a reader calls it, its group, and its extensions.
  const KINDS = {
    md:   { label: 'Markdown',   group: 'prose', ext: ['md', 'markdown'] },
    txt:  { label: 'plain text', group: 'prose', ext: ['txt'] },
    html: { label: 'HTML',       group: 'code',  ext: ['html', 'htm'] },
    js:   { label: 'JavaScript', group: 'code',  ext: ['js', 'mjs', 'cjs'] },
    py:   { label: 'Python',     group: 'code',  ext: ['py'] },
    ps1:  { label: 'PowerShell', group: 'code',  ext: ['ps1', 'psm1'] },
    sh:   { label: 'shell',      group: 'code',  ext: ['sh'] },
    css:  { label: 'CSS',        group: 'code',  ext: ['css'] },
    yaml: { label: 'YAML',       group: 'code',  ext: ['yml', 'yaml'] },
    csv:  { label: 'CSV',        group: 'data',  ext: ['csv', 'tsv'] },
    json: { label: 'JSON',       group: 'data',  ext: ['json'] },
  };
  const GROUPS = ['prose', 'code', 'data'];
  const BY_EXT = Object.fromEntries(Object.entries(KINDS).flatMap(([k, d]) => d.ext.map(x => [x, k])));
  // The READ an entry's terms were made under: rules 2 entries predate the field.
  const readOf = (e) => e?.read || (e?.rules === 2 ? 1 : 0);
  // A script named as a data bundle (data.js, bench-data.js, data-lite.js,
  // MajorSystemData.js) is generated data in a script's clothes: across the
  // estate, most JavaScript between 128 KB and 1 MB is such a bundle. It is
  // indexed as JavaScript but capped as data.
  // The name, not the folder, decides: its stem ends in data after a
  // separator or in camel case, or starts with data and a separator.
  const isDataScript = (path) => {
    const name = String(path || '').slice(String(path || '').lastIndexOf('/') + 1);
    const m = /^(.*)\.(m?js|cjs)$/i.exec(name);
    if (!m) return false;
    const stem = m[1];
    return /(^|[-_.])data$/i.test(stem) || /[a-z0-9]Data$/.test(stem) || /^data[-_]/i.test(stem);
  };
  const RECORD = /^inquiries\/[^/]+\.json$/;
  const capOf = (kind, path = '') => (kind === 'md' || RECORD.test(path) ? Infinity
    : KINDS[kind]?.group === 'data' || (kind === 'js' && isDataScript(path)) ? DATA_CAP : SIZE_CAP);

  // Repos the index leaves out, each with its reason.
  const SKIP = {
    'mehrlander/chat-histories': 'its chat snapshots are the Chats lane\'s, searched by summary',
    'mehrlander/fn-data': 'measured 2026-11-20: 11.2 MB in 8 shards, more than the 10.7 MB of the ten repos indexed, and 99% of it the parsed fiscal notes under extracted/',
  };
  // Paths left out in every repo: output something else generates, and
  // packages someone else wrote. [pattern, what the statement calls it].
  const EXCLUDE_ALL = [
    [/(^|\/)dist\//, 'dist/'],
    [/(^|\/)(node_modules|vendor|third_party|__pycache__)\//, 'node_modules/ and other vendored folders'],
    [/\.min\.(js|css)$/i, 'minified files'],
    [/(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml)$/, 'lockfiles'],
  ];
  // Paths left out of one repo, as folder prefixes, each with what it holds.
  // web-tools-private's sessions/ alone is 13 GB of records, which the
  // Sessions lane searches through its own index; its state/ holds the
  // crawl's caches, this index among them. wa-bills' bills/texts/ is 139,000
  // HTML and XML bill texts, and budget-wa's corpora/htm/ is the enacted
// budget bills as HTML, the same kind of corpus.
  const EXCLUDE = {
    'mehrlander/web-tools-private': [
      ['sessions/', 'session records'],
      ['state/', 'caches'],
      ['logs/', 'machine logs'],
      ['shortcuts/log/', 'machine logs'],
    ],
    'mehrlander/wa-bills': [
      ['bills/texts/', 'bill texts'],
    ],
    'mehrlander/budget-wa': [
      ['sources/enacted-operating-bills/corpora/htm/', 'bill texts'],
    ],
  };

  // A path's kind, from its extension, or '' for a file the index never reads.
  function kindOf(path) {
    const name = String(path || '').slice(String(path || '').lastIndexOf('/') + 1);
    const i = name.lastIndexOf('.');
    return i > 0 ? BY_EXT[name.slice(i + 1).toLowerCase()] || '' : '';
  }
  // The kind a file is indexed as, or '' when a rule leaves it out. `size` is
  // the blob's bytes; unknown (null) passes the cap, so a caller that cannot
  // tell is not made to drop the file.
  function indexable(repo, path, size = null) {
    const kind = kindOf(path);
    if (!kind || SKIP[repo]) return '';
    if (EXCLUDE_ALL.some(([re]) => re.test(path))) return '';
    if ((EXCLUDE[repo] || []).some(([pre]) => path.startsWith(pre))) return '';
    if (size != null && size > capOf(kind, path)) return '';
    return kind;
  }

  // HTML as the words a person would search for: see the header. Scripts and
  // styles are kept whole, since a `<` in code is not a tag.
  const DROP_ATTR = /^(class|style|d|viewbox|points|transform|fill|stroke|stroke-width|width|height|xmlns(:\w+)?|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry)$/i;
  const TAG = /<([a-zA-Z][\w:-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>|<\/[a-zA-Z][\w:-]*\s*>/g;
  const ATTR = /([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  function htmlText(text) {
    const parts = String(text || '').split(/(<(script|style)\b[^>]*>[\s\S]*?<\/\2\s*>)/i);
    let out = '';
    for (let i = 0; i < parts.length; i++) {
      if (i % 3 === 2) continue;                       // the split's captured tag name
      if (i % 3 === 1) { out += ' ' + parts[i].replace(/^<[^>]*>|<\/[^>]*>$/g, ' ') + ' '; continue; }
      out += parts[i].replace(TAG, (m, tag, attrs) => {
        if (!tag) return ' ';
        let kept = ' ';
        for (const a of String(attrs || '').matchAll(ATTR)) {
          const v = a[2] ?? a[3] ?? a[4] ?? '';
          if (v && !DROP_ATTR.test(a[1]) && !/^\s*data:/i.test(v)) kept += v + ' ';
        }
        return kept;
      });
    }
    return out;
  }
  // A file's terms, by its kind.
  const termsOf = (kind, text) => window.SessionIndex.tokens(kind === 'html' ? htmlText(text) : text);

  const bucketsFor = (docs, postings = 0) => Math.max(1, Math.ceil(docs / BUCKET_DOCS), Math.ceil(postings / BUCKET_POSTINGS));
  const bucketOf = (path, n) => window.SessionIndex.wordHash(path) % n;
  const shardPath = (repo, k, group = 'prose') => SHARD_DIR + '/' + String(repo).replace('/', '.') + '.' + group + '.' + k + '.json';
  // A shard path's group; '' for a shard written before the groups (RULES 1).
  const groupOfShard = (p) => (/\.(prose|code|data)\.\d+\.json$/.exec(String(p || '')) || [])[1] || '';

  // { path: { blob, terms } } -> one shard. Byte-deterministic for the same
  // input, since the commit is skipped when a shard's bytes did not move.
  function buildShard(entries) {
    const s = window.SessionIndex.buildShard(Object.fromEntries(Object.entries(entries || {}).map(([p, e]) => [p, e.terms])));
    s.blobs = s.docs.map(p => entries[p].blob || '');
    return s;
  }
  // A shard back to { path: { blob, terms } }.
  function readShard(shard) {
    const byId = window.SessionIndex.readShard(shard);
    const out = {};
    (shard?.docs || []).forEach((p, i) => { out[p] = { blob: shard.blobs?.[i] || '', terms: byId[p] }; });
    return out;
  }
  // Every entry, by group and then by hash of path: [{ path, doc }]. `prev` is
  // the shard paths the repo had, which is where the one-step hysteresis reads
  // each group's prior count from.
  function split(repo, entries, prev = []) {
    const out = [];
    for (const group of GROUPS) {
      const mine = Object.entries(entries).filter(([p]) => KINDS[kindOf(p)]?.group === group);
      if (!mine.length) continue;
      const postings = mine.reduce((n, [, e]) => n + (e.terms?.size ?? e.terms?.length ?? 0), 0);
      const need = bucketsFor(mine.length, postings);
      const had = (prev || []).filter(p => groupOfShard(p) === group).length;
      const n = had === need + 1 ? had : need;
      const parts = Array.from({ length: n }, () => ({}));
      for (const [p, e] of mine) parts[bucketOf(p, n)][p] = e;
      parts.forEach((part, k) => out.push({ path: shardPath(repo, k, group), doc: buildShard(part) }));
    }
    return out;
  }
  const countKinds = (paths) => {
    const out = {};
    for (const p of paths) { const k = kindOf(p); out[k] = (out[k] || 0) + 1; }
    return Object.fromEntries(Object.keys(KINDS).filter(k => out[k]).map(k => [k, out[k]]));
  };

  /**
   * One repo's pass. `head` is the default-branch tip the caller already read
   * (a documents-index entry, which carries `sha`, is accepted too); `prev` is
   * the repo's manifest entry; `read(path)` resolves a shard the registry holds
   * (or null). Returns { sha, rules, docs, pending, kinds, shards: [{ path, doc
   * }], calls }, or the manifest entry marked `carried` when nothing can have
   * moved, or null for a skipped repo or one with no tip.
   */
  async function crawlRepo(repo, head, { makeGH, prev = null, read, fetchCap = FETCH_CAP } = {}) {
    const sha = typeof head === 'string' ? head : head?.sha || '';
    if (SKIP[repo] || !sha) return null;
    if (prev?.sha === sha && prev.rules === RULES && readOf(prev) === READ && !prev.pending) return { ...prev, carried: true };
    const old = {};
    for (const p of prev?.shards || []) Object.assign(old, readShard(await read(p)));
    const gh = makeGH(repo);
    const t = await window.FileIndex.readTree(gh, sha, { blobs: (p) => !!indexable(repo, p) });
    let calls = t.calls || 1;
    const entries = {};
    let fetched = 0, pending = 0, unread = 0, why = '';
    for (const b of t.blobs || []) {
      const kind = indexable(repo, b.path, b.size ?? null);
      if (!kind) continue;
      const blob = String(b.sha || '').slice(0, 12);
      // Old terms count only when files were read the same way; a shard from
      // before RULES held Markdown read exactly as now, so those carry too.
      const o = (readOf(prev) === READ || (!prev?.rules && kind === 'md')) ? old[b.path] : null;
      if (o && o.blob === blob) { entries[b.path] = o; continue; }
      let text = null;
      if (fetched < fetchCap) {
        fetched++; calls++;
        text = await gh.get(b.path, { ref: sha }).then(r => r.text)
          .catch(e => { unread++; why ||= e?.status ? 'GitHub answered ' + e.status : 'No answer'; return null; });
      }
      if (text == null) { pending++; if (o) entries[b.path] = o; continue; }
      entries[b.path] = { blob, terms: termsOf(kind, text) };
    }
    // No path here, as in kits/doc-index.js: the crawl prints this in a public log.
    if (unread) console.warn(`Content index: ${repo}: ${unread} not read, left for the next run. ${why}`);
    const paths = Object.keys(entries);
    return { sha, rules: RULES, read: READ, docs: paths.length, pending, kinds: countKinds(paths),
             shards: split(repo, entries, prev?.shards), calls, unread, truncated: !!t.truncated };
  }

  const list = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);
  const short = (r) => String(r).split('/')[1] || r;
  const when = (iso) => (iso ? String(iso).slice(0, 16).replace('T', ' ') + ' UTC' : '');

  /**
   * What the index covers, as data and as one paragraph a page shows verbatim.
   * Built from KINDS, the caps, EXCLUDE_ALL, EXCLUDE and SKIP, so the words
   * cannot drift from the rules. `repos` is the manifest's repo entries.
   */
  function coverage(repos, nowISO) {
    const entries = Object.values(repos || {});
    const files = entries.reduce((n, e) => n + (e.docs || 0), 0);
    const byKind = {};
    for (const e of entries) for (const [k, n] of Object.entries(e.kinds || {})) byKind[k] = (byKind[k] || 0) + n;
    const kinds = Object.fromEntries(Object.entries(KINDS).map(([k, d]) => [k, d.label]));
    // One phrase per description, its folders after it: "machine logs (logs/, shortcuts/log/)".
    const perRepo = Object.entries(EXCLUDE).map(([r, rows]) => {
      const by = new Map();
      for (const [pre, what] of rows) by.set(what, [...(by.get(what) || []), pre]);
      return short(r) + (short(r).endsWith('s') ? '\' ' : '\'s ') + list([...by].map(([what, pres]) => what + ' (' + pres.join(', ') + ')'));
    });
    const statement = 'Searches the words in ' + list(Object.values(KINDS).map(d => d.label)) + ' files, '
      + 'at each repo\'s default branch only. '
      + 'Left out: CSV, JSON and data-bundle scripts (data.js, *-data.js) over ' + DATA_CAP_SAYS + ' and other files over ' + SIZE_CAP_SAYS
      + ' (Markdown and inquiry records have no size cap); ' + list([...new Set(EXCLUDE_ALL.map(([, what]) => what))]) + '; '
      + perRepo.join('; ') + '; and the ' + list(Object.keys(SKIP).map(short)) + ' repos. '
      + (files ? files.toLocaleString('en-US') + ' files in ' + entries.length + (entries.length === 1 ? ' repo. ' : ' repos. ') : '')
      + (nowISO ? 'Built ' + when(nowISO) + '.' : '');
    return {
      statement: statement.trim(),
      rules: RULES,
      branches: 'default',
      kinds,
      caps: { data: DATA_CAP, other: SIZE_CAP, md: null },
      exclude: EXCLUDE_ALL.map(([re, what]) => ({ pattern: re.source, what })),
      excludeRepo: Object.fromEntries(Object.entries(EXCLUDE).map(([r, rows]) => [r, rows.map(([prefix, what]) => ({ prefix, what }))])),
      skip: { ...SKIP },
      files, byKind, builtAt: nowISO || '',
    };
  }

  // The next manifest, scoped to `members`, run facts and shard bodies
  // stripped: what it stores per repo is where the shards are.
  function buildManifest(prev, fetched, members, nowISO) {
    const repos = {};
    for (const repo of members) {
      const e = fetched[repo] || prev?.repos?.[repo];
      if (!e || SKIP[repo]) continue;
      repos[repo] = { sha: e.sha, ...(e.rules ? { rules: e.rules } : {}), ...(e.read ? { read: e.read } : {}), docs: e.docs, pending: e.pending,
                      ...(e.kinds ? { kinds: e.kinds } : {}),
                      shards: (e.shards || []).map(s => (typeof s === 'string' ? s : s.path)) };
    }
    return { generatedAt: nowISO, bucketDocs: BUCKET_DOCS, coverage: coverage(repos, nowISO), repos };
  }

  // The shard files among `paths` (what SHARD_DIR holds) that the manifest
  // does not name. A manifest naming no repo prunes nothing: that is likelier
  // a failed read than an empty estate, and a rebuild costs several passes.
  function orphanShards(manifest, paths) {
    const repos = Object.values(manifest?.repos || {});
    if (!repos.length) return [];
    const named = new Set(repos.flatMap(e => e.shards || []));
    return (paths || []).filter(p => p.startsWith(SHARD_DIR + '/') && p.endsWith('.json') && !named.has(p)).sort();
  }

  // Repos whose entry moved: a new tip or rules, a change in what is pending,
  // or an entry added or dropped.
  function changedRepos(prev, next) {
    const a = prev?.repos || {}, b = next?.repos || {};
    return [...new Set([...Object.keys(a), ...Object.keys(b)])]
      .filter(r => !a[r] !== !b[r] || (a[r]?.sha || '') !== (b[r]?.sha || '')
        || (a[r]?.rules || 0) !== (b[r]?.rules || 0)
        || readOf(a[r]) !== readOf(b[r])
        || (a[r]?.pending || 0) !== (b[r]?.pending || 0)
        || (a[r]?.shards || []).join() !== (b[r]?.shards || []).join());
  }

  // The shards of a manifest entry a caller needs for `kinds` (kind ids; empty
  // or null: all). A shard from before the groups holds every kind, so it is
  // always read.
  function shardsFor(entry, kinds = null) {
    const all = entry?.shards || [];
    if (!kinds || !kinds.length) return all;
    const groups = new Set(kinds.map(k => KINDS[k]?.group).filter(Boolean));
    return all.filter(p => { const g = groupOfShard(p); return !g || groups.has(g); });
  }

  /**
   * The files of one repo matching a query, from its shards: every word
   * present, AND across words (session-index.js's rule, phrase order lost).
   */
  const search = (shards, q) => [...window.SessionIndex.search(shards, q)].sort();

  window.ContentIndex = {
    MANIFEST, SHARD_DIR, RULES, READ, BUCKET_DOCS, BUCKET_POSTINGS, FETCH_CAP, SIZE_CAP, DATA_CAP,
    KINDS, GROUPS, SKIP, EXCLUDE_ALL, EXCLUDE,
    kindOf, indexable, isDataScript, htmlText, termsOf, bucketsFor, bucketOf, shardPath, groupOfShard,
    buildShard, readShard, split, crawlRepo, coverage, buildManifest, orphanShards, changedRepos,
    shardsFor, search,
  };
})();
