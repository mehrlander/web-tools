// kits/propositions.js: the proposition store, web-tools-private
// propositions/ on main (window.Propositions). A proposition is one numbered
// record of a proposed documentation change: its reason, its wording by
// document, and beside it the owner's decisions. The format is
// skills/documentation/propositions.py, which check() mirrors.
//
//   Propositions.read({ token, fresh })  -> { props, ids, logs, unread }: Map
//                                       n -> record, Map old id -> [n], Map n
//                                       -> decision lines, and [{ id, error }]
//                                       for each record left out because it or
//                                       its decisions did not read; all empty
//                                       until the store is converted. Two
//                                       states with one `rev` are the same,
//                                       as are two propositions with one in
//                                       their `revs`, a Map by n
//   Propositions.kept({ token })        -> [state, at], the store as this
//                                       device last read it (kits/kept-files.js),
//                                       or null
//   Propositions.one(ref, { token })    -> the same, for what one id names,
//                                       a few reads in place of the store's;
//                                       it throws where one of them is unread
//   Propositions.resolve(ref, state)    -> [{ n, document }] an id names: 41,
//                                       41-2 (its second document), or an old
//                                       hold or matter id; document null for
//                                       the proposition itself
//   Propositions.canonHold(ref, state)  -> the id its document goes by now, or
//                                       ref where it names none
//   Propositions.canonMatter(ref, state) -> the same, for a matter's id
//   Propositions.holds(p, lines)        -> its documents as doc-release/1
//                                       records, each with its `decisions`
//   Propositions.matter(p)              -> the proposition as a matter/1 record
//   Propositions.lines(rows, document, draft) -> the decision lines on that draft
//   Propositions.label(x)               -> 'Proposition 41' for a record of
//                                       either shape above, '' for an old one
//   Propositions.check(p)               -> error strings, [] for a valid record
//
// THE VIEWS READ THE OLD SHAPES. kits/matters.js and kits/doc-releases.js ask
// this kit first and add what it gives to the old folders' records, so a view
// draws a proposition with the code it drew a matter and its holds with. Each
// record made here carries `proposition`: { n, title }, and for a document its
// place and `draft`, and the proposition's `role` where it has one.
//
// AN APPROVAL REACHES ONE DRAFT. A redraft keeps the number, so a decision
// line names the document and the draft it was made on (UserCallForm
// .releaseCall writes both), and a line on an earlier draft, or naming none,
// decides nothing, as doc-hold.py apply reads it.
(() => {
  const STORE = 'mehrlander/web-tools-private';
  const DIR = 'propositions';
  const DB = 'web-tools-propositions';
  const SCHEMA = 'proposition/1';
  const PAIRS = ['prescriptive', 'descriptive'].flatMap((a) => ['new', 'correct', 'clarify'].map((b) => a + '-' + b));
  const STATUSES = ['open', 'released', 'dropped'];
  const DOC_STATUSES = ['held', 'released', 'closed'];
  // An `animal`, as propositions.py's ANIMAL has it: one emoji from Unicode's animals.
  const ANIMAL = /^[\u{1F400}-\u{1F43C}\u{1F43F}\u{1F980}-\u{1F9AD}\u{1FAB0}-\u{1FAB3}\u{1FAB8}\u{1FABC}\u{1FABF}\u{1FACE}\u{1FACF}]$/u;
  const ANIMAL_NAME = /^[a-z][a-z0-9 -]{0,30}$/;
  const ROLE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  const NOT_DOC = ['schema', 'id', 'matters', 'proposition'];
  const MATTER_KEYS = ['title', 'summary', 'why', 'status', 'created', 'updated', 'sessions', 'drafted', 'links', 'condition', 'spot', 'placements', 'note', 'pairs'];
  let cached = null, got = null;   // the read in flight, and the last one done
  let early = null;                // what kept() gave, for naming ids until then
  let single = new Map();          // one()'s files by name, so a matter and its holds share them

  const isNum = (v) => Number.isInteger(v) && v >= 1;
  const jsonl = (text) => String(text || '').split('\n').filter((l) => l.trim())
    .map((l) => { try { return JSON.parse(l); } catch { throw new Error('the decision log is not JSON'); } });
  const empty = () => ({ props: new Map(), ids: new Map(), logs: new Map(), unread: [] });
  const lines = (rows, document, draft) => (rows || []).filter((x) => x && x.document === document && x.draft === draft);

  function holds(p, rows = []) {
    return (p?.documents || []).map((d, i) => {
      const document = i + 1, n = p.n;
      const r = { schema: 'doc-release/1', ...Object.fromEntries(Object.entries(d).filter(([k]) => !NOT_DOC.includes(k))), id: n + '-' + document,
        proposition: { n, title: p.title, ...(p.animal ? { animal: p.animal } : {}), ...(p.animal_name ? { animal_name: p.animal_name } : {}), document, draft: d.draft, ...(p.role ? { role: p.role } : {}) } };
      if (d.edits && !d.new) r.matters = [{ id: String(n), title: p.title, covers: d.edits.map((_, k) => ({ edit: k + 1 })) }];
      return { ...r, decisions: lines(rows, document, d.draft) };
    });
  }

  function matter(p) {
    const m = { schema: 'matter/1', id: String(p.n), ...Object.fromEntries(MATTER_KEYS.filter((k) => k in p).map((k) => [k, p[k]])) };
    m.releases = (p.documents || []).map((d, i) => ({ id: p.n + '-' + (i + 1), ...(d.edits && !d.new ? { edits: d.edits.map((_, k) => k + 1) } : {}) }));
    const needs = (p.needs || []).filter((x) => x.proposition).map((x) => String(x.proposition));
    if (needs.length) m.needs = needs;
    m.proposition = { n: p.n, title: p.title, ...(p.animal ? { animal: p.animal } : {}), ...(p.animal_name ? { animal_name: p.animal_name } : {}), was: p.was || {}, pulls: (p.needs || []).map((x) => x.pull).filter(Boolean) };
    return m;
  }

  // Its own rules in full, and those it takes from a matter through
  // Matters.check where that kit is loaded.
  function check(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return ['a proposition is an object'];
    const errs = [];
    if (p.schema !== SCHEMA) errs.push(`schema must be ${SCHEMA}`);
    if (!isNum(p.n)) return [...errs, 'n is a whole number from 1'];
    if ('animal' in p && !(typeof p.animal === 'string' && ANIMAL.test(p.animal))) errs.push('animal is one animal emoji');
    if ('animal_name' in p && !(typeof p.animal_name === 'string' && ANIMAL_NAME.test(p.animal_name))) errs.push('animal_name is a lowercase plain-English animal name');
    if ('summary' in p && !(typeof p.summary === 'string' && p.summary.trim().length > 0 && p.summary.length <= 240 && !p.summary.includes('\n'))) errs.push('summary is one line of 240 characters at most');
    if ('role' in p && !(typeof p.role === 'string' && ROLE.test(p.role))) errs.push('role is the name of one standing role');
    if (!Array.isArray(p.pairs) || p.pairs.some((x) => !PAIRS.includes(x)) || new Set(p.pairs).size !== p.pairs.length)
      errs.push(`pairs is a list from ${PAIRS.join(', ')}, each once, the main one first`);
    if (!Array.isArray(p.documents) || p.documents.some((d) => !d || typeof d !== 'object' || Array.isArray(d)))
      return [...errs, 'documents is a list of entries, empty until wording is held'];
    if (window.Matters?.check) {
      const { needs, proposition, ...m } = matter({ ...p, documents: [] });
      errs.push(...window.Matters.check({ ...m, releases: [{ id: '00000000-any' }] }));
    }
    if ('needs' in p && (!Array.isArray(p.needs) || p.needs.some((x) => !x || typeof x !== 'object' || Object.keys(x).length !== 1
        || !((isNum(x.proposition) && x.proposition !== p.n) || /^[\w.-]+\/[\w.-]+#\d+$/.test(String(x.pull || ''))))))
      errs.push('needs is a list of {proposition: n}, another proposition, or {pull: "owner/repo#n"}');
    if ('was' in p && (!p.was || typeof p.was !== 'object' || Array.isArray(p.was) || Object.entries(p.was).some(([k, v]) => !['matters', 'holds'].includes(k)
        || !Array.isArray(v) || v.some((x) => typeof x !== 'string'))))
      errs.push('was is {matters: [id], holds: [id]}');
    p.documents.forEach((d, i) => {
      const at = `documents[${i + 1}]`, closed = !!d.closed && typeof d.closed === 'object';
      if (!DOC_STATUSES.includes(d.status)) errs.push(`${at}.status is held, released or closed`);
      if (!isNum(d.draft)) errs.push(`${at}.draft is a whole number from 1`);
      if ((d.status !== 'held') !== closed) errs.push(`${at}.closed is there once the document is no longer held`);
      const own = NOT_DOC.filter((k) => k in d).sort();
      if (own.length) errs.push(`${at} carries no ${own.join(', ')}`);
    });
    const held = p.documents.some((d) => d.status === 'held');
    if ((held && p.status !== 'open') || (p.documents.length && !held && p.status === 'open'))
      errs.push('status is open while a document is held, and released or dropped once none is');
    if ((p.status !== 'open') !== (!!p.closed && typeof p.closed === 'object')) errs.push('closed is there once the proposition is released or dropped');
    return errs;
  }

  // A tree's or a few files' texts, by name within the folder, as a state. A
  // file whose read failed comes as its Error. A proposition whose decisions
  // did not read is left out with them: shown without them, a decided document
  // would read as open.
  function fromFiles(texts, quiet = false) {
    const out = empty(), bad = new Map();
    for (const [name, text] of texts) {
      const m = name.match(/^(\d+)\.(json|decisions\.jsonl)$/);
      if (!m && name !== 'ids.json') continue;
      try {
        if (typeof text !== 'string') throw text;
        if (!m) { for (const [k, v] of Object.entries(JSON.parse(text))) out.ids.set(k, [].concat(v)); continue; }
        if (m[2] !== 'json') { out.logs.set(+m[1], jsonl(text)); continue; }
        const p = JSON.parse(text), errs = check(p);
        if (errs.length) throw new Error(errs[0]);
        if (p.n !== +m[1]) throw new Error('its number is ' + p.n);
        out.props.set(p.n, p);
      } catch (e) {
        const id = m ? m[1] : name;
        if (!bad.has(id)) bad.set(id, window.GH.why(e));
        if (!quiet) window.__note?.(e, { where: 'kits/propositions.js', why: (m ? 'Proposition ' + id : DIR + '/' + name) + ' is left out' });
      }
    }
    for (const id of bad.keys()) out.props.delete(+id);
    out.unread = [...bad].map(([id, error]) => ({ id, error }));
    return out;
  }

  const client = (token) => new window.GH({ token: token ?? window.TOKEN, repo: STORE, ref: 'main' });
  // The records a listing names, from this device's store, and by sha where
  // `text` says how.
  async function stateOf(entries, text) {
    const files = (entries || []).filter((e) => e.type === 'blob' && /^(ids\.json|\d+\.(json|decisions\.jsonl))$/.test(e.path));
    const store = window.UserCalls?.shaStore?.(DB) || null;
    let have = new Map();
    try { if (store) have = await store.getMany(files.map((f) => f.sha)); } catch {}
    const fetched = [];
    const texts = await Promise.all(files.map(async (f) => {
      try {
        let t = have.get(f.sha);
        if (t == null) {
          if (!text) throw new Error('not kept on this device');
          t = await text(f.sha); fetched.push([f.sha, t]);
        }
        return [f.path, t];
      } catch (e) { return [f.path, e]; }
    }));
    if (text) {
      try { if (store && fetched.length) await store.putMany(fetched); } catch {}
      try { if (store) await store.keep(new Set(files.map((f) => f.sha))); } catch {}
    }
    const state = fromFiles(texts, !text), of = new Map(files.map((f) => [f.path, f.sha]));
    return { ...state, rev: [...files.map((f) => f.path + f.sha), ...state.unread.map((u) => u.id)].join(),
      revs: new Map([...state.props.keys()].map((n) => [n, of.get(n + '.json') + of.get(n + '.decisions.jsonl')])) };
  }
  async function read({ token, fresh = false } = {}) {
    if (!window.KeptFiles) await window.gh.load('kits/kept-files.js');
    if (!cached || fresh) {
      const K = window.KeptFiles, g = client(token);
      let p = null;
      p = cached = (async () => {
        try {
          return (got = await K.whole(g, [DIR], async () => {
            const tree = await K.tree(g, DIR);
            const state = await stateOf(tree.entries, (sha) => K.text(g, sha));
            K.keepTree(g, DIR, tree);
            return state;
          }, 'Read the propositions'));
        } catch (e) { if (cached === p) cached = null; throw e; }
      })();
    }
    return cached;
  }
  async function kept({ token } = {}) {
    if (!window.KeptFiles) await window.gh.load('kits/kept-files.js');
    const was = await window.KeptFiles.lastTree(client(token), DIR);
    return was && [(early = await stateOf(was.entries)), was.at];
  }

  // An id's own files, where the store as last read does not hold it: a record
  // left out of that read, or filed since. ids.json only for an old id.
  async function one(ref, { token } = {}) {
    if (got && resolve(ref, got).length) return got;
    const g = client(token), texts = [];
    const file = (name) => {
      if (!single.has(name)) single.set(name, g.get(DIR + '/' + name).then((f) => f.text, (e) => { single.delete(name); if (e?.status === 404) return null; throw e; }));
      return single.get(name);
    };
    const add = async (name) => { const text = await file(name); if (text != null) texts.push([name, text]); };
    const m = String(ref || '').match(/^([1-9]\d*)(-[1-9]\d*)?$/);
    if (!m) await add('ids.json');
    const ns = m ? [+m[1]] : fromFiles(texts).ids.get(ref) || [];
    await Promise.all(ns.flatMap((n) => [add(n + '.json'), add(n + '.decisions.jsonl')]));
    const at = fromFiles(texts), bad = at.unread[0];
    if (bad) throw new Error(bad.id + ' could not be read: ' + bad.error);
    return at;
  }

  function resolve(ref, state = got || early) {
    const { props, ids } = state || empty(), m = String(ref || '').match(/^([1-9]\d*)(?:-([1-9]\d*))?$/);
    if (m) {
      const p = props.get(+m[1]), document = m[2] ? +m[2] : null;
      return p && (document === null || document <= p.documents.length) ? [{ n: p.n, document }] : [];
    }
    return (ids.get(ref) || []).filter((n) => props.has(n)).flatMap((n) => {
      const hit = props.get(n).documents.map((d, i) => ({ d, n, document: i + 1 }))
        .filter(({ d }) => d.session + '-' + d.slug === ref || (d.was || []).includes(ref)).map(({ document }) => ({ n, document }));
      return hit.length ? hit : [{ n, document: null }];
    });
  }
  // A split hold's old id opens the first of its parts still held; a number
  // alone, the first document still held.
  function canonHold(ref, state = got || early) {
    const all = resolve(ref, state).flatMap(({ n, document }) => (document ? [[n, document]]
      : state.props.get(n).documents.map((_, i) => [n, i + 1])));
    const at = all.find(([n, d]) => state.props.get(n).documents[d - 1].status === 'held') || all[0];
    return at ? at.join('-') : ref;
  }
  const canonMatter = (ref, state = got || early) => { const at = resolve(ref, state)[0]; return at ? String(at.n) : ref; };
  const label = (x) => (x?.proposition ? 'Proposition ' + x.proposition.n : '');

  window.Propositions = { STORE, DIR, SCHEMA, PAIRS, read, kept, one, resolve, canonHold, canonMatter, holds, matter, lines, label, check, fromFiles,
    clear() { cached = null; got = null; early = null; single = new Map(); } };
})();
