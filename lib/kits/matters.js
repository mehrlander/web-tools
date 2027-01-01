// kits/matters.js — the matter store, web-tools-private matters/*.json on
// main (window.Matters). A matter is why a set of held documentation edits
// was made (inquiry matters-gz4meg); skills/documentation/matters.py writes
// the files and states the `matter/1` format, which check() mirrors.
//
// A PROPOSITION (kits/propositions.js) is a matter and its holds in one
// numbered record. list() and one() give each as a matter whose id is its
// number, beside the matters not converted, and an old matter's id finds its
// proposition.
//
//   Matters.list({ token, fresh, kept }) -> every matter, newest update first. One
//                                       that did not read or is not valid is
//                                       left out, and the array then carries
//                                       `unread`, [{ id, error }].
//                                       `kept(matters, at)`, where given, is
//                                       called first with those this device last
//                                       read, at `at` (kits/kept-files.js). Two
//                                       lists with one `rev` are the same
//   Matters.kept({ token })          -> those alone, [matters, at], or null
//   Matters.check(m)                 -> error strings, [] for a valid matter
//   Matters.filed(m)                 -> whether m carries condition, spot and
//                                       placements, so may name no release
//   Matters.byRelease(matters)       -> Map release id -> [{ matter, edits }],
//                                       edits null for the whole release
//   Matters.edits(matter, rid)       -> the edit numbers a matter covers in
//                                       one release, null for all, [] for none
//   Matters.href(m)                  -> the Props view at this matter
//   Matters.page(m)                  -> the matter in the app, over the
//                                       Matters docket: app/?view=inquiries
//                                       &floor=matters&floor.matter=<id>
//   Matters.standalone(m)            -> pages/proposition.html#id=<n> for a
//                                       numbered proposition, else
//                                       pages/matter.html#id=<id>
//   Matters.one(id, { token })       -> one matter, from the list when it
//                                       is read, else its file; null when
//                                       there is none or it is not valid
//   Matters.pairsOf(m, read)         -> the matter's categories, each { key,
//                                       axis, action, mark, label, tip }
//   Matters.readPairs({ token })     -> Map matter id -> pair keys, from
//                                       PAIRS_CSV, for a record without `pairs`
//   Matters.canon(id)                -> the id an old matter goes by now, once read
//   Matters.clear()                  drops the cached read
//
// A CATEGORY is a pair (inquiry matters-gz4meg, Decisions, 2026-12-23): what
// the wording does for its reader, prescriptive or descriptive, with what the
// edits do to it, new, correct or clarify. A matter has as many as apply, the
// main one first. A proposition shows its own `pairs` and nothing else. For an
// old matter record without them, 📜 Hand's classification (PAIRS_CSV) stands
// in, to go with the old records; a matter in neither has no category. The tips in
// AXES and ACTIONS repeat docs/envelopes/proposition.md, "Categories".
(() => {
  const STORE = 'mehrlander/web-tools-private';
  const DIR = 'matters';
  const APP = 'https://mehrlander.github.io/web-tools/app/';
  const DB = 'web-tools-matters';
  const SCHEMA = 'matter/1';
  const STATUSES = ['open', 'released', 'dropped'];
  const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const RELEASE_ID = /^[0-9a-f]{8}-[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const LINK_KEYS = ['inquiry', 'workthread', 'user_call', 'note', 'annotation'];
  const PAIRS_CSV = 'inquiries/materials/matters-gz4meg/matter-pairs-2026-12-23.csv';
  const AXES = {
    prescriptive: { mark: 'P', label: 'Prescriptive', tip: 'the text says what someone should do' },
    descriptive: { mark: 'D', label: 'Descriptive', tip: 'the text says what is so' },
  };
  const ACTIONS = {
    new: { mark: 'N', label: 'new', tip: 'the edit covers what did not exist before, such as a new rule, practice, name or behavior' },
    correct: { mark: 'C', label: 'correct', tip: 'the text was wrong about what already existed, or left it out' },
    clarify: { mark: 'L', label: 'clarify', tip: 'the text was right, and the edit makes it clearer or shorter' },
  };
  let cached = null, listed = null;   // the read in flight, and the last one done

  const oneLine = (v, n) => typeof v === 'string' && v.trim().length > 0 && v.trim().length <= n && !v.includes('\n');
  const isNum = (k) => Number.isInteger(k) && k >= 1;
  // A filed matter carries its framing before any wording is held
  // (doc-hold.py matter file), so it may name no release yet.
  const filed = (m) => ['condition', 'spot', 'placements'].every((k) => (Array.isArray(m[k]) ? m[k].length : m[k]));

  function checkV2(m) {
    if (window.CuratorialMatters?.check) return window.CuratorialMatters.check(m);
    const errs = [];
    const STATUS2 = ['open', 'closed'];
    const KINDS2 = new Set(['proposition', 'user-call', 'inquiry', 'pr']);
    const ROOT2 = new Set(['schema', 'id', 'title', 'why', 'status', 'created', 'updated', 'curator', 'items', 'note']);
    const ITEM2 = new Set(['kind', 'ref', 'note']);
    if (!/^[a-z0-9][a-z0-9-]*-[a-z0-9]{6}$/.test(String(m.id || ''))) errs.push('id is a lowercase slug ending with a six-character suffix');
    if (!oneLine(m.title, 80)) errs.push('title is one line of 80 characters at most');
    if (!oneLine(m.why, 300)) errs.push('why is one sentence of 300 characters at most');
    if (!STATUS2.includes(m.status)) errs.push('status is open or closed');
    for (const k of ['created', 'updated']) if (typeof m[k] !== 'string' || !m[k]) errs.push(`${k} is an ISO stamp`);
    if (!oneLine(m.curator, 80)) errs.push('curator is one line of 80 characters at most');
    if (!Array.isArray(m.items) || !m.items.length) errs.push('items names at least one entry');
    else m.items.forEach((item, i) => {
      if (!item || typeof item !== 'object' || Array.isArray(item) || !('kind' in item) || !('ref' in item) || Object.keys(item).some((k) => !ITEM2.has(k))) {
        errs.push(`items[${i}] holds kind, ref and optional note`);
        return;
      }
      if (!KINDS2.has(item.kind)) errs.push(`items[${i}].kind is proposition, user-call, inquiry or pr`);
      if ('note' in item && !oneLine(item.note, 200)) errs.push(`items[${i}].note is one line of 200 characters at most`);
    });
    if ('note' in m && !oneLine(m.note, 300)) errs.push('note is one line of 300 characters at most');
    for (const k of Object.keys(m).sort()) if (!ROOT2.has(k)) errs.push(`unknown field ${k}`);
    return errs;
  }

  function check(m) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return ['a matter is an object'];
    if (m.schema === 'matter/2') return checkV2(m);
    const errs = [];
    if (m.schema !== SCHEMA) errs.push(`schema must be ${SCHEMA}`);
    if (!ID.test(String(m.id || ''))) errs.push('id is a lowercase slug');
    if (!oneLine(m.title, 80)) errs.push('title is one line of 80 characters at most');
    if (!oneLine(m.why, 300)) errs.push('why is one sentence of 300 characters at most');
    if (!STATUSES.includes(m.status)) errs.push('status is open, released or dropped');
    for (const k of ['created', 'updated']) if (typeof m[k] !== 'string' || !m[k]) errs.push(`${k} is an ISO stamp`);
    if (!Array.isArray(m.releases) || (!m.releases.length && !filed(m)))
      errs.push('releases names at least one release, unless the matter is filed with condition, spot and placements');
    else {
      const seen = new Set();
      m.releases.forEach((x, i) => {
        if (!x || !RELEASE_ID.test(String(x.id || ''))) { errs.push(`releases[${i}].id is a release id, <session>-<slug>`); return; }
        if (seen.has(x.id)) errs.push(`releases[${i}].id ${x.id} is listed twice`);
        seen.add(x.id);
        if ('edits' in x) {
          const e = x.edits;
          const sorted = Array.isArray(e) && [...new Set(e)].sort((a, b) => a - b);
          if (!Array.isArray(e) || !e.length || !e.every(isNum) || sorted.join() !== e.join())
            errs.push(`releases[${i}].edits is a sorted list of edit numbers, counting from 1`);
        }
      });
    }
    if (!Array.isArray(m.sessions) || m.sessions.some((s) => !/^[0-9a-f]{8}$/.test(String(s))))
      errs.push('sessions is a list of eight-hex short session ids');
    if ('drafted' in m && m.drafted !== true) errs.push('drafted is true or absent');
    if ('needs' in m && (!Array.isArray(m.needs) || m.needs.some((x) => !ID.test(String(x))) || m.needs.includes(m.id)))
      errs.push("needs is a list of other matters' ids");
    if ('links' in m && (!m.links || typeof m.links !== 'object' || Array.isArray(m.links)
        || Object.entries(m.links).some(([k, v]) => !LINK_KEYS.includes(k) || !oneLine(v, 120))))
      errs.push('links holds inquiry, workthread, user_call, note or annotation, each an id');
    if ('condition' in m && !oneLine(m.condition, 400)) errs.push('condition is one line of 400 characters at most');
    if ('spot' in m && (!Array.isArray(m.spot) || !m.spot.length || m.spot.some((x) => !oneLine(x, 300))))
      errs.push('spot is a list of passages, each one line of 300 characters at most');
    if ('placements' in m && (!Array.isArray(m.placements) || !m.placements.length || m.placements.some((x) => !x || typeof x !== 'object'
        || Object.keys(x).sort().join() !== 'place,taken,why' || !oneLine(x.place, 200) || typeof x.taken !== 'boolean' || !oneLine(x.why, 300))))
      errs.push('placements is a list of {place, taken, why}: place one line of 200 characters at most, taken true or false, why one line of 300 characters at most');
    if ('note' in m && !oneLine(m.note, 300)) errs.push('note is one line of 300 characters at most');
    return errs;
  }

  function byRelease(matters) {
    const out = new Map();
    for (const m of matters || []) {
      if (m?.schema === 'matter/2') continue;
      for (const x of m.releases || []) {
        if (!out.has(x.id)) out.set(x.id, []);
        out.get(x.id).push({ matter: m, edits: Array.isArray(x.edits) ? x.edits : null });
      }
    }
    return out;
  }

  const edits = (m, rid) => {
    const x = (m?.releases || []).find((r) => r.id === rid);
    return !x ? [] : Array.isArray(x.edits) ? x.edits : null;
  };

  const pairKeys = (v) => [...new Set((Array.isArray(v) ? v : String(v || '').split(';'))
    .map((x) => String(x).trim().toLowerCase().replace(/correction$/, 'correct'))
    .filter((x) => { const [a, b, c] = x.split('-'); return AXES[a] && ACTIONS[b] && c === undefined; }))];
  function pairsOf(m, read) {
    const own = pairKeys(m?.pairs);
    return (own.length || m?.proposition ? own : read?.get?.(m?.id) || []).map((key) => {
      const [axis, action] = key.split('-'), A = AXES[axis], B = ACTIONS[action];
      return { key, axis, action, says: { axis: A.tip, action: B.tip }, mark: A.mark + B.mark, label: A.label + ' · ' + B.label, tip: A.label + ': ' + A.tip + '. ' + B.label[0].toUpperCase() + B.label.slice(1) + ': ' + B.tip + '.' };
    });
  }
  // An unreadable classification leaves matters without a category rather
  // than stopping the view that asked, which finds it in the Map's `unread`.
  const PAIRED = new Map();
  const readPairs = ({ token } = {}) => window.GH.once(PAIRED, 'pairs', async () => {
    const { got: [rows], unread } = await window.GH.readEach([PAIRS_CSV], async (p) => {
      if (!window.Csv) await window.gh.load('kits/csv.js');
      const g = new window.GH({ token: token ?? window.TOKEN, repo: STORE, ref: 'main' });
      return window.Csv.rows((await window.GH.found(g.get(p)))?.text || '');
    }, { where: 'kits/matters.js' });
    return Object.assign(new Map((rows || []).map((r) => [r.id, pairKeys(r.primary + ';' + r.pairs)])), { unread });
  });

  const page = (m) => (m?.id ? APP + '?view=inquiries&floor=matters&floor.matter=' + encodeURIComponent(m.id) : '');
  const standalone = (m) => {
    const id = m?.id ? String(m.id) : '';
    if (!id) return '';
    const pages = APP.replace(/app\/$/, 'pages/');
    const propNum = m?.proposition?.n || (/^\d+$/.test(id) ? id : '');
    if (propNum) return pages + 'proposition.html#id=' + encodeURIComponent(String(propNum));
    return pages + 'matter.html#id=' + encodeURIComponent(id);
  };

  // The proposition reader, loaded where it can be; null in a page without
  // the loader.
  const props = async () => {
    if (!window.Propositions && window.gh?.load) await window.gh.load('kits/propositions.js');
    return window.Propositions || null;
  };
  const canon = (id) => window.Propositions?.canonMatter(id) ?? id;

  const href = (m) => (m?.id ? APP + '?view=props&matter=' + encodeURIComponent(m.id) : '');

  // The matters of a proposition state `now` and of a listing of matters/, each
  // text from UserCalls.shaStore's sha cache where it is loaded, as
  // kits/doc-releases.js reads releases, and, where `text` says how, the ones it
  // lacks by sha.
  async function assemble(now, entries, text) {
    const P = window.Propositions, made = now ? [...now.props.values()].map(P.matter) : [];
    // A proposition stands in for the matter it was made from.
    const idOf = (f) => f.path.slice(0, -'.json'.length);
    const files = (entries || []).filter((e) => e.type === 'blob' && e.path.endsWith('.json') && !now?.ids.has(idOf(e)));
    const store = window.UserCalls?.shaStore?.(DB) || null;
    let have = new Map();
    try { if (store) have = await store.getMany(files.map((f) => f.sha)); } catch {}
    const fetched = [];
    // One unreadable matter is not the list failing. Curatorial matter/2 bundles
    // have no doc-only releases list and are read through CuratorialMatters.
    const { got: old, unread: missed } = await window.GH.readEach(files, async (f) => {
      let t = have.get(f.sha);
      if (t == null) {
        if (!text) throw new Error('not kept on this device');
        t = await text(f.sha); fetched.push([f.sha, t]);
      }
      const m = JSON.parse(t);
      if (m?.schema === 'matter/2') return null;
      const errs = check(m);
      if (errs.length) throw new Error(errs[0]);
      return m;
    }, { where: text && 'kits/matters.js', what: 'matter', id: idOf });
    const unread = [...(now?.unread || []), ...missed];
    if (text) {
      try { if (store && fetched.length) await store.putMany(fetched); } catch {}
      try { if (store) await store.keep(new Set(files.map((f) => f.sha))); } catch {}
    }
    const list = [...made, ...old.filter((m) => m && !now?.ids.has(m.id))].sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));
    Object.defineProperty(list, 'rev', { value: [now?.rev, ...files.map((f) => f.path + f.sha), ...unread.map((u) => u.id)].join() });
    return unread.length ? Object.assign(list, { unread }) : list;
  }

  const client = (token) => new window.GH({ token: token ?? window.TOKEN, repo: STORE, ref: 'main' });
  async function list({ token, fresh = false, kept: early } = {}) {
    if (!window.KeptFiles) await window.gh.load('kits/kept-files.js');
    const P = await props(), K = window.KeptFiles, g = client(token);
    if (!cached || fresh) {
      let p = null;
      p = cached = (async () => {
        try {
          return (listed = await K.whole(g, [DIR, 'propositions'], async (again) => {
            const [now, tree] = await Promise.all([P?.read({ token, fresh: fresh || again }), K.tree(g, DIR)]);
            const got = await assemble(now, tree.entries, (sha) => K.text(g, sha));
            K.keepTree(g, DIR, tree);
            return got;
          }, 'Read the matters'));
        } catch (e) { if (cached === p) cached = null; throw e; }
      })();
    }
    const now = cached;
    return early ? K.first(now, () => kept({ token }), early) : now;
  }
  async function kept({ token } = {}) {
    if (!window.KeptFiles) await window.gh.load('kits/kept-files.js');
    const P = await props(), [was, tree] = await Promise.all([P?.kept({ token }), window.KeptFiles.lastTree(client(token), DIR)]);
    return was && tree ? [await assemble(was[0], tree.entries), Math.min(was[1], tree.at)] : null;
  }

  // One matter without the whole store: the list when it has been read, else
  // the matter's own file, so a link to one matter draws before every matter
  // and release is read (floor-matters.js, the overlay; matter-brief.js).
  async function one(id, { token } = {}) {
    if (!ID.test(String(id || ''))) return null;
    // One the list could not read is asked for itself, so its reason is said.
    if (listed && !listed.unread?.some((u) => u.id === canon(id))) return listed.find((m) => m.id === canon(id)) || null;
    const P = await props(), at = await P?.one(id, { token }), hit = at && P.resolve(id, at)[0];
    if (hit) return P.matter(at.props.get(hit.n));
    const g = new window.GH({ token: token ?? window.TOKEN, repo: STORE, ref: 'main' });
    const m = JSON.parse((await window.GH.found(g.get(DIR + '/' + id + '.json')))?.text || 'null');
    return m && !check(m).length ? m : null;
  }

  window.Matters = { list, kept, one, canon, check, filed, byRelease, edits, href, page, standalone, PAIRS_CSV, pairsOf, readPairs, clear() { cached = null; listed = null; PAIRED.clear(); } };
})();
