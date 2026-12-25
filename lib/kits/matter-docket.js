// kits/matter-docket.js: the open documentation matters as a docket, the
// order in which the owner approves their held wording (window.MatterDocket).
// The floor panel's Matters tab draws it (alpineComponents/floor-matters.js).
//
//   MatterDocket.read({ token, fresh, kept }) -> { matters, rows, pairs,
//                                              versions, unread }: the
//                                              matter store, the placement rows
//                                              and the categories read for
//                                              records without their own, and
//                                              each document's current version.
//                                              `unread` names what of them did not
//                                              read, for GH.leftOut
//   MatterDocket.fields(m, row)             -> the docket's fields for one
//                                              matter (THE SEAM, below)
//   MatterDocket.held(m, rels)              -> the ids of the matter's held
//                                              releases, its doc holds
//   MatterDocket.counts(m, rels)            -> live edits, words added and
//                                              removed, and documents as
//                                              { path, repo, href }
//   MatterDocket.build(matters, rows, rels, pairs, versions) -> the
//                                              sections, groups and items
//   MatterDocket.count(rels)                counts the held releases' words a few
//                                              at a time, so that the build that
//                                              follows, which needs them all, is short
//   MatterDocket.clear()                    drops the cached read
//
// THE DEFAULT SKILL FIRST. The first section is always there: the documents
// the default skill has every session read (DEFAULT_DOCS, held to
// skills/default/SKILL.md by node/test/matter-docket.test.mjs), each with its
// version, the last row docs/doc-versions.csv has for it on main, and the
// open matters that have edits on it, none included, and under them those
// matters' groups, in the order below. A matter shows once, so a group there
// is left out of its state's section (the owner, 2026-12-24: "possibly to
// always show the default skill at top of docket").
//
// THE ORDER. Ready matters first, in the placement's landing order; then
// blocked, each naming what it waits on; then stale; then any open matter the
// placement does not list. Matters whose edits sit in the same hold show
// together as one group, which says what they share, not that
// they land together: a matter's own edits in a shared hold can be
// approved and landed alone. A group stands where
// its earliest member stands, in that member's section, and its members keep
// their own state and order inside it. Groups are derived from the holds
// each time, never listed here.
//
// THE SEAM. A matter/1 record's own `condition` and `spot` (web-tools#2282,
// `doc-hold.py matter frame`) come first, and the audit row's only where a
// record has none. The record's `placements` says where in a document each
// edit goes, not where the matter stands in the docket, so the docket's
// state, order and what a blocked matter waits on still come from the Words
// program's audit CSV (PLACEMENT, read from the registry); a matter the CSV
// does not list is "not yet placed". When the records carry those three,
// fields() reads them first and PLACEMENT can go.
//
// Live counts read the holds (kits/doc-releases.js) and count words
// by kits/word-counts.js, as pages/matter.html does; until those are read,
// counts() is null and the CSV's counts stand in.
(() => {
  const STORE = 'mehrlander/web-tools-private';
  const PLACEMENT = 'programs/words/research/2026-12-18-matter-docket.csv';
  const STATES = [
    { key: 'ready', label: 'Ready' },
    { key: 'blocked', label: 'Blocked' },
    { key: 'stale', label: 'Stale' },
    { key: 'unplaced', label: 'Not yet placed' },
  ];
  const DEFAULT_REPO = 'mehrlander/web-tools';
  const VERSIONS = 'docs/doc-versions.csv';
  const DEFAULT_DOCS = [
    { path: 'skills/default/SKILL.md', name: 'default' },
    { path: 'docs/CONVERSATION.md', name: 'CONVERSATION' },
    { path: 'docs/QUALIFIED-WRITING.md', name: 'QUALIFIED-WRITING' },
    { path: 'skills/documentation/SKILL.md', name: 'documentation' },
    { path: 'docs/WORKING-MANDATE.md', name: 'WORKING-MANDATE' },
  ];
  const onDoc = (it, path) => it.documents.some((d) => d.path === path && (!d.repo || d.repo === DEFAULT_REPO));
  const READS = new Map();

  const list = (s) => String(s || '').split(';').map((x) => x.trim()).filter(Boolean);
  const pathOf = (file) => (window.RepoAddress?.parse?.(String(file || ''))?.path) || String(file || '').replace(/^[^:]*:/, '');
  // A document as { path, repo, href }: from the CSV, its file on GitHub;
  // from a hold, the hold in the Docs view, with the hold's id
  // and whether the hold is a new document.
  const docRef = (file, href) => {
    const a = window.RepoAddress?.parse?.(String(file || '')) || {};
    const path = a.path || pathOf(file);
    return { path, repo: a.repo || '', href: href || (a.repo && window.RepoAddress?.github?.blob ? window.RepoAddress.github.blob(a.repo, a.ref || 'main', path) : '') };
  };

  // Rows ascend within a document, so its last row is the current version.
  const versionsOf = (rows) => new Map((rows || []).map((r) => [r.document, r.version]));

  // `kept(docket, at)`, where given, is called first with the same as this
  // device last read it, at `at` (kits/kept-files.js).
  async function read({ token, fresh = false, kept } = {}) {
    if (!window.Matters) await window.gh.load('kits/matters.js');
    if (!window.Csv) await window.gh.load('kits/csv.js');
    if (!window.KeptFiles) await window.gh.load('kits/kept-files.js');
    const client = (repo) => new window.GH({ token: token ?? window.TOKEN, repo, ref: 'main' }), g = client(STORE), K = window.KeptFiles;
    const now = window.GH.once(READS, 'docket', async () => {
      const textOf = (gh, path) => window.GH.found(gh.get(path).then((f) => f?.text || ''), '');
      const [matters, text, pairs, versions] = await Promise.all([
        window.Matters.list({ token, fresh }),
        textOf(g, PLACEMENT),
        window.Matters.readPairs?.({ token }) || new Map(),
        window.GH.readEach([VERSIONS], (p) => textOf(client(DEFAULT_REPO), p), { where: 'kits/matter-docket.js' }),
      ]);
      const beside = { rows: window.Csv.rows(text), pairs: [...pairs], versions: [...versionsOf(window.Csv.rows(versions.got[0] || ''))] };
      const unread = [...(pairs.unread || []), ...versions.unread];
      if (!unread.length) K.remember(g, [['docket', beside]]);
      return docket(matters, beside, unread);
    }, { fresh });
    return kept ? K.first(now, async () => {
      const [was, beside] = await Promise.all([window.Matters.kept?.({ token }), K.recall(g, ['docket'])]);
      return was && beside.size ? [docket(was[0], beside.get('docket')), was[1]] : null;
    }, kept) : now;
  }
  const docket = (matters, { rows, pairs, versions }, unread = []) => ({ matters, rows, pairs: new Map(pairs), versions: new Map(versions), unread: [...(matters.unread || []), ...unread] });

  // THE SEAM: a matter/1 record's own field first, the audit row's after.
  function fields(m, row = {}) {
    const order = Number(row.order);
    return {
      condition: m.condition || row.condition || m.why || '',
      spot: Array.isArray(m.spot) ? m.spot.join(' | ') : (m.spot || row.passages || ''),
      state: row.state || 'unplaced',
      order: Number.isFinite(order) && order > 0 ? order : Infinity,
      waits: row.blocked_by_or_duplicate_of || '',
      documents: list(row.documents).map((f) => docRef(f)),
      holds: list(row.holds).filter((h) => !/\(closed\)/.test(h)).map((h) => h.split(' ')[0]),
      csv: row.edits ? { edits: +row.edits, added: +row.words_added, removed: +row.words_removed } : null,
    };
  }

  // A matter's doc holds: the releases it names that are still held.
  // A held document's short name, for a group's tip: a skill by its folder
  // (skills/find-session/SKILL.md is find-session), a README by its folder
  // and name, anything else by its file name.
  const docName = (file) => {
    const parts = pathOf(file).split('/').filter(Boolean), base = parts.pop() || '';
    if (/^SKILL\.md$/i.test(base) && parts.length) return parts.pop();
    if (/^README\.md$/i.test(base) && parts.length) return parts.pop() + '/' + base;
    return base;
  };
  const held = (m, rels) => (m.releases || []).map((x) => x.id).filter((id) => rels.get(id)?.status === 'held');

  // A record's edits with their word counts, once: matters share records, and a
  // long edit takes a while to compare.
  const counted = new WeakMap();
  const editsOf = (r) => counted.get(r) || counted.set(r, window.WordCounts.edits(r)).get(r);
  async function count(rels) {
    let from = performance.now();
    for (const r of window.WordCounts ? rels.values() : []) {
      if (r.status !== 'held') continue;
      editsOf(r);
      if (performance.now() - from > 12) { await new Promise((go) => setTimeout(go)); from = performance.now(); }
    }
  }

  function counts(m, rels) {
    if (!rels || !window.WordCounts) return null;
    const out = { edits: 0, added: 0, removed: 0, documents: [] };
    for (const x of m.releases || []) {
      const r = rels.get(x.id);
      if (!r || r.status !== 'held') continue;
      const which = window.Matters.edits(m, r.id);
      const rows = editsOf(r).filter((e) => !which || which.includes(e.edit));
      out.edits += rows.length;
      for (const e of rows) { out.added += e.added; out.removed += e.removed; }
      if (!out.documents.some((d) => d.path === pathOf(r.file))) out.documents.push({ ...docRef(r.file, window.DocReleases?.href?.(r)), id: r.id, new: !!r.new });
    }
    return out;
  }

  // Sections of groups of items. rels is a Map of release id to record, or
  // null before the releases are read (groups then come from the CSV's holds).
  function build(matters, rows, rels = null, pairs = null, versions = null) {
    const byId = new Map((rows || []).map((r) => [r.id, r]));
    // The audit rows name the matters a proposition was made from.
    const rowOf = (m) => [m.id, ...(m.proposition?.was?.matters || [])].map((id) => byId.get(id)).find(Boolean);
    const items = (matters || []).filter((m) => m.status === 'open').map((m) => {
      const f = fields(m, rowOf(m));
      const live = counts(m, rels);
      return { id: m.id, title: m.title, why: m.why, n: m.proposition?.n || 0, animal: m.proposition?.animal || '', drafted: !!m.drafted, matter: m, ...f, pairs: window.Matters?.pairsOf?.(m, pairs) || [],
               holds: rels ? held(m, rels) : f.holds, live,
               documents: live?.documents.length ? live.documents : f.documents };
    });
    const rank = (it) => [STATES.findIndex((s) => s.key === it.state), it.order, it.title];
    const cmp = (a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || x[1] - y[1] || String(x[2]).localeCompare(y[2]); };
    // Union by shared hold.
    const up = new Map(items.map((it) => [it.id, it.id]));
    const root = (k) => { while (up.get(k) !== k) k = up.get(k); return k; };
    const by = new Map();
    for (const it of items) for (const h of it.holds) {
      if (by.has(h)) up.set(root(it.id), root(by.get(h))); else by.set(h, it.id);
    }
    const groups = new Map();
    for (const it of items) {
      const k = root(it.id);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(it);
    }
    const first = { key: 'default', label: 'Default skill', groups: [],
      docs: DEFAULT_DOCS.map((d) => ({ ...d, repo: DEFAULT_REPO, version: versions?.get(d.path) || '', href: docRef(DEFAULT_REPO + ':' + d.path).href, items: items.filter((it) => onDoc(it, d.path)).sort(cmp) })) };
    const out = [first, ...STATES.map((s) => ({ ...s, groups: [] }))];
    for (const members of groups.values()) {
      members.sort(cmp);
      const shared = [...new Set(members.flatMap((it) => it.holds))].filter((h) => members.filter((it) => it.holds.includes(h)).length > 1);
      const sharedRefs = shared.map((id) => { const r = rels?.get(id); return { id, href: r ? window.DocReleases?.href?.(r) || '' : '', doc: r ? docName(r.file) : '' }; });
      const docs = [...new Set(sharedRefs.map((h) => h.doc).filter(Boolean))];
      const home = members.some((it) => DEFAULT_DOCS.some((d) => onDoc(it, d.path))) ? 'default' : members[0].state;
      out.find((s) => s.key === home)?.groups.push({ key: members[0].id, items: members, shared: sharedRefs, docs });
    }
    for (const s of out) s.groups.sort((a, b) => cmp(a.items[0], b.items[0]));
    return out.filter((s) => s.docs || s.groups.length);
  }

  window.MatterDocket = { STORE, PLACEMENT, STATES, DEFAULT_DOCS, versionsOf, read, fields, held, counts, count, build, clear() { READS.clear(); } };
})();
