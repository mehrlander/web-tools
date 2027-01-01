// kits/curatorial-matters.js: curatorial review bundles (matter/2) in
// web-tools-private matters/*.json (window.CuratorialMatters).
//
// A curatorial matter groups heterogeneous items (propositions, user calls,
// inquiries, and pull requests) under one title and rationale for a single
// review sitting. python/matter.py writes the files and defines the exact
// validation rules mirrored by check().
//
//   CuratorialMatters.SCHEMA            -> 'matter/2'
//   CuratorialMatters.KINDS             -> metadata per item kind
//   CuratorialMatters.isCuratorial(obj) -> boolean
//   CuratorialMatters.check(obj)        -> error strings, [] when valid
//   CuratorialMatters.itemHref(item)    -> canonical URL for an item
//   CuratorialMatters.overlaps(records) -> [{ file, propositions: [ref, ...] }]
//   CuratorialMatters.one(id, opts)     -> one matter/2 record or null
//   CuratorialMatters.list(opts)        -> all matter/2 records, newest first
(() => {
  const STORE = 'mehrlander/web-tools-private';
  const DIR = 'matters';
  const SCHEMA = 'matter/2';
  const PAGES = 'https://mehrlander.github.io/web-tools/pages/';
  const STATUSES = ['open', 'closed'];
  const ROOT_KEYS = new Set(['schema', 'id', 'title', 'why', 'status', 'created', 'updated', 'curator', 'items', 'note']);
  const ITEM_KEYS = new Set(['kind', 'ref', 'note']);
  const KINDS = {
    proposition: { label: 'Proposition', plural: 'propositions', icon: 'ph-target' },
    'user-call': { label: 'User call', plural: 'user calls', icon: 'ph-scales' },
    inquiry: { label: 'Inquiry', plural: 'inquiries', icon: 'ph-seal-question' },
    pr: { label: 'Pull request', plural: 'pull requests', icon: 'ph-git-pull-request' },
  };
  const ID_RE = /^[a-z0-9][a-z0-9-]*-[a-z0-9]{6}$/;
  const PROP_REF_RE = /^[1-9]\d*$/;
  const CALL_REF_RE = /^(?:user-calls\/)?[A-Za-z0-9._/-]+$/;
  const INQUIRY_REF_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{6}$/;
  const PR_REF_RE = /^[\w.-]+\/[\w.-]+#[1-9]\d*$/;

  const oneLine = (v, n) => typeof v === 'string' && v.trim().length > 0 && v.trim().length <= n && !v.includes('\n') && !v.includes('\r');
  const isCuratorial = (m) => !!m && typeof m === 'object' && m.schema === SCHEMA;

  function validRef(kind, ref) {
    if (typeof ref !== 'string' || !ref) return [false, 'a valid ref'];
    if (kind === 'proposition') return [PROP_REF_RE.test(ref), 'a proposition number'];
    if (kind === 'user-call') return [CALL_REF_RE.test(ref) && !ref.includes('..'), 'a user-call id or path'];
    if (kind === 'inquiry') return [INQUIRY_REF_RE.test(ref), 'an inquiry id'];
    if (kind === 'pr') return [PR_REF_RE.test(ref), 'owner/repo#number'];
    return [false, 'a valid ref'];
  }

  function check(m) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return ['a matter is an object'];
    const errs = [];
    if (m.schema !== SCHEMA) errs.push(`schema must be ${SCHEMA}`);
    if (typeof m.id !== 'string' || !ID_RE.test(m.id)) errs.push('id is a lowercase slug ending with a six-character suffix');
    if (!oneLine(m.title, 80)) errs.push('title is one line of 80 characters at most');
    if (!one_line_strict(m.why, 300)) errs.push('why is one sentence of 300 characters at most');
    if (!STATUSES.includes(m.status)) errs.push('status is open or closed');
    for (const k of ['created', 'updated']) if (typeof m[k] !== 'string' || !m[k]) errs.push(`${k} is an ISO stamp`);
    if (!oneLine(m.curator, 80)) errs.push('curator is one line of 80 characters at most');
    if (!Array.isArray(m.items) || !m.items.length) errs.push('items names at least one entry');
    else {
      const seen = new Set();
      m.items.forEach((item, i) => {
        if (!item || typeof item !== 'object' || Array.isArray(item) || !('kind' in item) || !('ref' in item)
            || Object.keys(item).some((k) => !ITEM_KEYS.has(k))) {
          errs.push(`items[${i}] holds kind, ref and optional note`);
          return;
        }
        const { kind, ref } = item;
        if (!Object.prototype.hasOwnProperty.call(KINDS, kind)) {
          errs.push(`items[${i}].kind is proposition, user-call, inquiry or pr`);
          return;
        }
        const [ok, desc] = validRef(kind, ref);
        if (!ok) errs.push(`items[${i}].ref is ${desc}`);
        const key = `${kind}:${ref}`;
        if (seen.has(key)) errs.push(`items[${i}] ${key} is listed twice`);
        seen.add(key);
        if ('note' in item && !oneLine(item.note, 200)) errs.push(`items[${i}].note is one line of 200 characters at most`);
      });
    }
    if ('note' in m && !oneLine(m.note, 300)) errs.push('note is one line of 300 characters at most');
    for (const k of Object.keys(m).sort()) if (!ROOT_KEYS.has(k)) errs.push(`unknown field ${k}`);
    return errs;
  }

  function one_line_strict(v, n) {
    return oneLine(v, n);
  }

  function callPath(ref) {
    const clean = String(ref || '').replace(/^\/+/, '');
    if (clean.startsWith('user-calls/')) return clean.endsWith('.json') ? clean : `${clean}.json`;
    return `user-calls/${clean.endsWith('.json') ? clean : `${clean}.json`}`;
  }

  function itemHref(item) {
    if (!item || !item.kind || !item.ref) return '';
    if (item.kind === 'proposition') return `${PAGES}proposition.html#id=${encodeURIComponent(item.ref)}`;
    if (item.kind === 'inquiry') return `${PAGES}inquiry.html#id=${encodeURIComponent(item.ref)}`;
    if (item.kind === 'user-call') return `${PAGES}user-call.html#src=${encodeURIComponent(`${STORE}:${callPath(item.ref)}`)}`;
    if (item.kind === 'pr') {
      const m = String(item.ref).match(/^([\w.-]+\/[\w.-]+)#(\d+)$/);
      return m ? `${PAGES}branch.html#gh=${encodeURIComponent(m[1])}&pr=${encodeURIComponent(m[2])}` : '';
    }
    return '';
  }

  // Detect files touched by 2+ propositions in the same curatorial sitting.
  // Each record is { ref, files: string[] } or a proposition/1 object with documents[].file.
  function overlaps(records) {
    const byFile = new Map();
    for (const rec of records || []) {
      const ref = String(rec?.ref ?? rec?.n ?? rec?.id ?? '');
      if (!ref) continue;
      const files = Array.isArray(rec?.files)
        ? rec.files
        : (rec?.documents || []).map((d) => String(d?.file || '')).filter(Boolean);
      for (const file of new Set(files.filter(Boolean))) {
        if (!byFile.has(file)) byFile.set(file, []);
        const list = byFile.get(file);
        if (!list.includes(ref)) list.push(ref);
      }
    }
    return [...byFile.entries()]
      .filter(([, props]) => props.length > 1)
      .map(([file, propositions]) => ({ file, propositions }))
      .sort((a, b) => b.propositions.length - a.propositions.length || a.file.localeCompare(b.file));
  }

  const client = (token) => new window.GH({ token: token ?? window.TOKEN, repo: STORE, ref: 'main' });

  async function one(id, { token } = {}) {
    if (typeof id !== 'string' || !ID_RE.test(id)) return null;
    const raw = (await window.GH.found(client(token).get(`${DIR}/${id}.json`)))?.text;
    if (!raw) return null;
    const m = JSON.parse(raw);
    return isCuratorial(m) && !check(m).length ? m : null;
  }

  async function list({ token } = {}) {
    if (!window.KeptFiles && window.gh?.load) await window.gh.load('kits/kept-files.js');
    const g = client(token);
    const tree = window.KeptFiles ? await window.KeptFiles.tree(g, DIR) : { entries: [] };
    const files = (tree.entries || []).filter((e) => e.type === 'blob' && e.path.endsWith('.json'));
    const out = [];
    for (const f of files) {
      try {
        const text = window.KeptFiles ? await window.KeptFiles.text(g, f.sha) : (await g.get(`${DIR}/${f.path}`)).text;
        const m = JSON.parse(text);
        if (isCuratorial(m) && !check(m).length) out.push(m);
      } catch {}
    }
    return out.sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));
  }

  window.CuratorialMatters = { SCHEMA, KINDS, isCuratorial, check, callPath, itemHref, overlaps, one, list };
})();
