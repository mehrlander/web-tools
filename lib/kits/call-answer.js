// kits/call-answer.js — writing the owner's answers (window.CallAnswer): the
// line beside a user call, and the decisions on a held documentation release.
//
// A doc release (a doc-release/1 record in web-tools-private doc-holds/ or doc-releases/,
// held by skills/documentation/doc-release.py and listed by
// kits/doc-releases.js with kind 'documentation') proposes edits to one
// document and asks the owner which to apply. The Docs view's Held tab
// (alpineComponents/held-doc.js) and the viewer's Preview draw the edits on
// the paragraphs of the document as it reads (kits/held-edits.js), and the
// owner decides each by a Confirm or Discard. Every surface records through
// releaseCall or answerDoc here, so the answer line is the same whichever wrote
// it.
//
//   CallAnswer.postAnswer({ repo, ref, path, entry, seen, pr, comment })
//                                           -> the answer line written to its log, then
//                                              commented on the pull request
//   CallAnswer.releaseCall(call, { decisions, notes, note, comment, from })
//                                           -> a held document decided with no form
//   CallAnswer.answerDoc({ call, where, doc, note, comment, from })
//                                           -> the same, from decisions a form holds
//   CallAnswer.prOf(ref), prFacts(ref)      -> 'owner/repo#12' in parts, and what GitHub
//                                              says of it now
//   CallAnswer.checksOf(gh, sha)            -> 'no checks', '2 failing', 'running', 'passing'
//   CallAnswer.logPath(call, path)          -> the log beside a call file
//   CallAnswer.priorFrom(lines)             -> the verdicts a log's last line gave
//   CallAnswer.wordDelta(from, to, { links }) -> { add, del }, in words
//
//   CallAnswer.spans(text, s)               -> [[start, end], ...] where s stands in text:
//                                              exactly, else with any run of whitespace
//                                              matching any other
//   CallAnswer.phase(text, edit)            -> 'old' | 'new' | 'neither': which side of
//                                              the edit the text holds
//   CallAnswer.stage(base, edits)           -> { text, status }: base with every stageable
//                                              edit in it, and each edit's standing
//   CallAnswer.withConfirmed(base, edits, decisions)
//                                           -> base with only the confirmed edits in it
//   CallAnswer.source(call, read, prBase)   -> { base, status, committed }: the text the
//                                              call's edits are decided on, and where
//   CallAnswer.answerPatch({ path, base, edits, decisions, committed, amend })
//                                           -> the patch the answer carries, '' for none
//   CallAnswer.summary(decisions)           -> '1 confirmed, 1 discarded'
//   CallAnswer.entry({ decisions, note, call, file, notes, ...extra })
//                                           -> the answer line doc-release.py's `decisions` reads
//   CallAnswer.ready()                      -> loads what patch() needs
//   CallAnswer.patch(path, base, next)      -> the edit as a diff git applies (MdSurface.patch)
//   CallAnswer.fileOf(call)                 -> { repo, ref, path, item? } of the call's document
//   CallAnswer.listOf(call)                 -> true when the call edits entries of a list
//   CallAnswer.listCall(call, showId)       -> the call with each entry edit as a { from, to } of text
//   CallAnswer.listDoc(json, ids)           -> the entries `ids` names, read as one document
//   CallAnswer.setEntries(json, sets)       -> the list's JSON with each [id, { text, note }] set
//
// An edit is { from, to }: text the file holds and what should stand in its
// place, block runs as user-call.py pairs them. It is found ONCE or not at all,
// since an edit that could land in two places is not one a page can place
// without guessing. Its standing in a text is one of
//   staged     found once, so a page can show it and the owner decide it
//   applied    the text already says what the edit proposes
//   stale      neither side found
//   ambiguous  found more than once
//   overlap    its span crosses another edit's
// and a decision is a staged edit's verdict, `confirmed`, `amended` (the owner
// retyped what it puts in, by Reword on the call
// card, which hands answerPatch the new text in `amend`), `discarded` or `open`, or the standing of an edit
// that was never staged. A decision of each kind is counted, in ORDER, into the
// line's `answer`.
//
// A SESSION COMMITS ITS EDITS BEFORE IT FILES THE CALL (doc-craft): the branch
// holds its best thinking, and the call asks which of the changes made to keep.
// The file at the call's ref then holds every edit already, so source() reads
// the text they replace at the call's `base` (else, for a call naming a PR, the
// PR's base) and stages them there, `committed`. A call whose edits are still
// unmade stages them on the file as it names it, as calls once all did.
//
// RECORDING NEVER COMMITS THE DOCUMENT. The answer carries a patch with
// `apply: "session"`, and a session applies it where the target repo's commit
// hook runs (doc-release.py apply <id>). For a committed call the
// patch takes the discarded edits back out of the branch, so an answer that
// keeps every edit needs none; for an uncommitted one it puts the confirmed
// edits in. A commit from
// the browser goes through the contents API and skips that hook, which in
// web-tools left derived registries stale and failed the suite on every later
// PR (owner, 2026-10-04).
//
// A CALL CAN EDIT ENTRIES OF A LIST, a lists/*.json file of the Lists view:
// its `file` names the list, with `#<id>` for a call on one entry, and each
// edit names its entry in `item`, with `from` and `to` as { text, note? }.
// listCall() turns each into the { from, to } of text every function here
// takes: the entry read as its term, `**<text>**`, then its note, so the page
// draws and decides it as it does a paragraph. The id follows the term, as
// code, only where the list's header says `show_id`: an id the Lists view
// hides is an opaque key, not a name a reader knows the entry by. listDoc() reads the
// list the same way, and the answer's patch is the list's JSON with the kept
// entries set (setEntries), not a diff of that reading.
(() => {
  // <agent-prompts from lib/kits/agent-prompts-strings.csv>
  const wording = (key, blanks) => ({
    call_patch: "Recorded with the confirmed edits as a patch, for a session to apply.",
    call_patch_out: "Recorded with the discarded edits as a patch that takes them back out, for a session to apply.",
  })[key].replace(/\{(\w+)\}/g, (_, name) => blanks[name]);
  // </agent-prompts>

  const WHERE = 'kits/call-answer.js';
  const ORDER = ['confirmed', 'amended', 'discarded', 'open', 'applied', 'stale', 'ambiguous', 'overlap'];

  const spans = (text, s) => {
    if (!s.trim()) return [];
    const out = [];
    for (let i = text.indexOf(s); i >= 0; i = text.indexOf(s, i + 1)) out.push([i, i + s.length]);
    if (out.length) return out;
    // Both sides with each run of whitespace as one space, since a pattern made of
    // a long passage is past the browser's limit for one. `at` is where each
    // character of the squeezed text stands in the text.
    const want = s.trim().replace(/\s+/g, ' '), at = [];
    let flat = '';
    for (const m of text.matchAll(/\s+|\S+/g)) {
      const gap = /^\s/.test(m[0]), part = gap ? ' ' : m[0];
      for (let k = 0; k < part.length; k++) at.push(m.index + k);
      flat += part;
    }
    for (let i = flat.indexOf(want); i >= 0; i = flat.indexOf(want, i + want.length)) out.push([at[i], at[i + want.length - 1] + 1]);
    return out;
  };
  // The longer side is asked first, because an insertion's `to` contains its
  // `from` (the neighbour it hangs on) and a removal's `from` contains its `to`.
  const phase = (text, e) => {
    const sides = [['old', e.from], ['new', e.to]];
    if (e.to.length > e.from.length) sides.reverse();
    for (const [k, s] of sides) if (spans(text, s).length) return k;
    return !e.to.trim() && !spans(text, e.from).length ? 'new' : 'neither';
  };
  const stage = (base, edits) => {
    const status = [], take = [];
    edits.forEach((e, i) => {
      const at = phase(base, e) === 'old' ? spans(base, e.from) : null;
      status[i] = !at ? (phase(base, e) === 'new' ? 'applied' : 'stale') : at.length > 1 ? 'ambiguous' : 'staged';
      if (status[i] === 'staged') take.push({ i, at: at[0], to: e.to });
    });
    let text = base, floor = Infinity;
    for (const t of take.sort((a, b) => b.at[0] - a.at[0])) {
      if (t.at[1] > floor) { status[t.i] = 'overlap'; continue; }
      text = text.slice(0, t.at[0]) + t.to + text.slice(t.at[1]);
      floor = t.at[0];
    }
    return { text, status };
  };
  // The confirmed edits alone, staged as a set so two that collide are caught
  // the same way. `decisions` holds one string per edit, in the call's order.
  const withConfirmed = (base, edits, decisions) =>
    stage(base, edits.filter((_, i) => decisions[i] === 'confirmed')).text;

  // `read(ref)` resolves to the call's document at that ref; `prBase()`, when
  // given, to the base branch of the PR the call names. A list call's
  // document is listDoc's reading of its entries, and `raw` the list's JSON
  // at the call's ref, which its answer's patch is made from.
  async function source(call, read, prBase) {
    if (!listOf(call)) return sourceOf(call, read, prBase);
    const at = fileOf(call).ref, raw = await read(at);
    const c = listCall(call, !!JSON.parse(raw)?.show_id), ids = c.edits.map((e) => e.item);
    const out = await sourceOf(c, async (ref) => listDoc(ref === at ? raw : await read(ref), ids), prBase);
    return { ...out, raw, call: c };
  }
  async function sourceOf(call, read, prBase) {
    const f = fileOf(call), edits = call?.edits || [];
    if (!f) throw new Error('the call names no file');
    let base = await read(f.ref), { status } = stage(base, edits), committed = '';
    if (!status.includes('staged') && status.includes('applied')) {
      // A base that is not there leaves the edits as they stand; one that did
      // not read is thrown, or every edit would be recorded as already made.
      const into = call.base || (prBase ? await prBase() : null);
      if (into && into !== f.ref) {
        const b = await read(into).catch((e) => { if (e?.status === 404) return null; throw e; }), s2 = b == null ? null : stage(b, edits).status;
        if (s2?.includes('staged')) { base = b; status = s2; committed = into; }
      }
    }
    return { base, status, committed };
  }
  // The decided text, from the text the call's ref holds: base with every
  // staged edit for a committed call, base itself for an uncommitted one.
  // A list call's patch starts from the list at the call's ref (`raw`): for a
  // committed call it puts each discarded entry back as it was, and for an
  // uncommitted one it sets each confirmed entry as proposed.
  // `amend[i]`, where edit i is `amended`, is the text the owner put in its
  // place: the patch puts that in, as it puts a confirmed edit's `to`.
  const answerPatch = ({ path, base, edits, decisions, committed, raw, amend = [] }) => {
    if (edits.some((e) => e.entry)) {
      const sets = edits.map((e, i) => (committed ? decisions[i] === 'discarded' && [e.item, e.entry.from]
        : decisions[i] === 'confirmed' && [e.item, e.entry.to])).filter(Boolean);
      const next = setEntries(raw, sets);
      return next === raw ? '' : patch(path, raw, next);
    }
    const re = (d, i) => d === 'amended' && amend[i] != null;
    const want = withConfirmed(base, edits.map((e, i) => (re(decisions[i], i) ? { ...e, to: amend[i] } : e)),
                               decisions.map((d, i) => (re(d, i) ? 'confirmed' : d)));
    const from = committed ? stage(base, edits).text : base;
    return from === want ? '' : patch(path, from, want);
  };

  const summary = (ds) => {
    const n = {};
    for (const d of ds) n[d] = (n[d] || 0) + 1;
    return ORDER.filter((k) => n[k]).map((k) => n[k] + ' ' + k).join(', ');
  };
  // `decisions` is [{ edit, decision, note? }], one per edit in the call's
  // order; `notes` is [{ on, note }] for notes on text no edit touches.
  const entry = ({ decisions, note = '', call, file, notes = [], ...extra }) => ({
    answer: summary(decisions.map((d) => d.decision)), note: String(note || '').trim(), at: new Date().toISOString(),
    call, file, decisions, ...(notes.length ? { notes } : {}), ...extra,
  });

  // The patch is MdSurface's, which kits/md-surface.js's suite applies with
  // git; jsdiff comes through md-diff's loader, so a page that already draws
  // diffs shares its copy.
  async function ready() {
    const gh = window.gh;
    if (!window.mdDiff) await gh.load('kits/md-diff.js');
    if (!window.Diff) await window.mdDiff.needDiff();
    if (!window.MdSurface) await gh.load('kits/md-surface.js');
  }
  const patch = (path, base, next) => window.MdSurface?.patch(path, base, next) || '';

  const comment = (call, e, from) => '**User call: ' + call.question + '**\n\nAnswer: **' + e.answer + '**'
    + (e.commit ? '\n\nCommitted: ' + e.commit : '')
    + (e.patch ? '\n\n' + (e.base ? wording('call_patch_out') : wording('call_patch')) : '')
    + (e.note ? '\n\n> ' + e.note : '')
    + '\n\n_' + (call.id || '') + ', answered in ' + from + '._';

  // The address grammar is kits/repo-address.js's, in every page's boot chain;
  // a call that names no ref is read at main. A list's `#<id>` is the entry.
  const fileOf = (call) => {
    const a = window.RepoAddress?.parse(String(call?.file || '').trim());
    if (!a || !a.path) return null;
    const [path, item] = a.path.split('#');
    return { repo: a.repo, ref: a.ref || 'main', path, ...(item ? { item } : {}) };
  };

  // ── Entries of a list ───────────────────────────────────────────────
  const listOf = (call) => /\.json$/i.test(fileOf(call)?.path || '');
  const ENTRY_RULE = '\n\n* * *\n\n';
  const entryText = (id, f, showId) => '**' + String(f?.text || '') + '**' + (showId ? ' · `' + id + '`' : '')
    + (f?.note ? '\n\n' + f.note : '');
  const listCall = (call, showId = false) => {
    if (!listOf(call) || (call._list && call._showId === showId)) return call;
    const one = fileOf(call).item;
    return { ...call, _list: true, _showId: showId, edits: (call.edits || []).map((e) => {
      const item = e.item || one, entry = e.entry || { from: e.from, to: e.to };
      return { ...e, item, entry, from: entryText(item, entry.from, showId), to: entryText(item, entry.to, showId) };
    }) };
  };
  const listItems = (json) => { const d = JSON.parse(json); return Array.isArray(d?.items) ? d.items : []; };
  const listDoc = (json, ids) => {
    const items = listItems(json), showId = !!JSON.parse(json)?.show_id;
    return ids.map((id) => items.find((it) => it?.id === id)).filter(Boolean)
      .map((it) => entryText(it.id, it, showId)).join(ENTRY_RULE);
  };
  // Written as the Lists view writes a list, two-space JSON, keeping the
  // file's last newline. A list laid out some other way is changed only where
  // an entry's text or note stands, so the patch holds the entry alone.
  const setEntries = (json, sets) => {
    if (!sets.length) return json;
    const doc = JSON.parse(json), nl = json.endsWith('\n') ? '\n' : '';
    const plain = JSON.stringify(doc, null, 2) + nl === json;
    let out = json;
    for (const [id, f] of sets) {
      const it = (doc.items || []).find((x) => x?.id === id);
      if (!it) throw new Error('the list holds no entry ' + id);
      for (const k of ['text', 'note']) {
        const to = f?.[k] || undefined;
        if (to === (it[k] || undefined)) continue;
        if (!plain) {
          const was = JSON.stringify(k) + ': ' + JSON.stringify(it[k] ?? '');
          if (it[k] == null || to == null || out.split(was).length !== 2) throw new Error('cannot place the ' + k + ' of entry ' + id + ' in this list\'s layout');
          out = out.replace(was, () => JSON.stringify(k) + ': ' + JSON.stringify(to));
        }
        if (to == null) delete it[k]; else it[k] = to;
      }
    }
    return plain ? JSON.stringify(doc, null, 2) + nl : out;
  };

  // The words an edit takes out and puts in, a link's target left out unless
  // `links` counts it: what is not in the longest run of words its two texts
  // share, or their two counts where the pair is too long to line up while a
  // view draws.
  const wordsOf = (t, links) => (links ? String(t || '') : String(t || '').replace(/\]\([^)\s]*\)/g, ']')).split(/\s+/).filter(Boolean);
  function wordDelta(from, to, { links = false } = {}) {
    const a = wordsOf(from, links), b = wordsOf(to, links);
    if (a.length * b.length > 250000) return { del: a.length, add: b.length };
    const row = new Uint16Array(b.length + 1);
    for (const w of a) {
      let prev = 0;
      for (let j = 1; j <= b.length; j++) {
        const keep = row[j];
        row[j] = w === b[j - 1] ? prev + 1 : Math.max(row[j], row[j - 1]);
        prev = keep;
      }
    }
    return { del: a.length - row[b.length], add: b.length - row[b.length] };
  }

  // ── A pull request a call names ─────────────────────────────────────
  // 'owner/repo#12' read into its parts, null for anything else.
  const prOf = (ref) => {
    const m = String(ref || '').match(/^([^/]+\/[^#]+)#(\d+)$/);
    return m ? { slug: m[1], n: m[2], label: m[1].split('/').pop() + ' #' + m[2] } : null;
  };
  // The check runs on a commit, said one way: 'no checks', '2 failing',
  // 'running' or 'passing'.
  const FAILED = ['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure'];
  async function checksOf(g, sha, opts) {
    const runs = (await g.req('commits/' + encodeURIComponent(sha) + '/check-runs?per_page=100', opts))?.check_runs || [];
    const bad = runs.filter((r) => FAILED.includes(r.conclusion)).length;
    return !runs.length ? 'no checks' : bad ? bad + ' failing' : runs.some((r) => r.status !== 'completed') ? 'running' : 'passing';
  }
  // The pull request's state, the checks on its head ('not read' where they
  // did not read), its mergeability and size, never kept, so never stale.
  // GitHub works out mergeability when it is first asked and answers `unknown`
  // meanwhile, so `again`, where given, is called with a second read.
  const AGAIN_MS = 4000;
  async function prFacts(ref, { fresh = false, again = null, wait = AGAIN_MS } = {}) {
    const p = prOf(ref);
    if (!p) return null;
    const opts = fresh ? window.GH.FRESH : {}, g = new window.GH({ token: window.TOKEN, repo: p.slug });
    const pr = await g.req('pulls/' + p.n, opts);
    let ci = 'not read';
    try { ci = await checksOf(g, pr.head.sha, opts); }
    catch (e) { window.__note?.(e, { where: WHERE, why: 'The checks of ' + p.label + ' are not shown' }); }
    if (again && pr.mergeable_state === 'unknown' && pr.state === 'open')
      setTimeout(() => prFacts(ref, { fresh: true }).then(again, (e) => window.__note?.(e, { where: WHERE, why: 'Whether ' + p.label + ' merges cleanly is not shown' })), wait);
    return { state: window.GH.prState(pr), ci, mergeable: pr.mergeable_state || '', files: pr.changed_files, add: pr.additions,
             del: pr.deletions, title: pr.title, url: pr.html_url, commits: pr.commits, updated: pr.updated_at, at: new Date().toISOString(),
             branch: pr.head?.ref || '', branchRepo: pr.head?.repo?.full_name || p.slug, base: pr.base?.ref || '', slug: p.slug, n: p.n };
  }

  // ── Recording ───────────────────────────────────────────────────────
  // Append one answer line to `path`, or the several of `entries` in one
  // commit, and resolve to what was written. Then, where `pr` and `comment`
  // are given, post the comment, so a pull request never says an answer that
  // was not recorded. One that does not post is said in a toast: the answer
  // stands, and no session was woken by it.
  // `make(log)`, in place of `entry`, builds the line from the log as each try
  // reads it, so a line that landed in between is carried.
  // `seen`, how many lines the view had read: with more in the log, someone
  // answered since, and nothing is written over that answer.
  async function postAnswer({ repo, ref, path, entry, entries, make, seen, pr, comment, token = window.TOKEN }) {
    if (!window.GH.prototype.append) await window.gh.load('gh-store.js');
    const g = new window.GH({ token, repo, ref });
    const by = (entries?.[0] || entry)?.by || await login(g);
    let lines = [];
    await g.append(path, (log) => {
      const last = seen == null ? null : jsonl(log).slice(seen).at(-1);
      if (last) throw Object.assign(new Error('it was answered since this page read it: ' + last.answer), { answered: true });
      lines = entries || [make ? make(log) : entry];
      for (const e of lines) e.by ||= by;
      return (log && !log.endsWith('\n') ? log + '\n' : log) + lines.map((e) => JSON.stringify(e) + '\n').join('');
    }, () => 'answer: ' + path.split('/').pop() + ' = ' + (entries ? window.plural(lines.length, 'line') : lines[0].answer));
    if (pr && comment) {
      try {
        const c = await new window.GH({ token, repo: pr.slug }).req('issues/' + pr.n + '/comments', { method: 'POST', body: JSON.stringify({ body: typeof comment === 'function' ? comment() : comment }) });
        lines[0].comment = c?.html_url || '';   // for the view that sent it; the log was written before
      } catch (e) {
        const why = 'The answer is recorded, but its comment on ' + pr.label + ' was not posted';
        window.__note?.(e, { where: WHERE, why });
        window.Alpine?.store?.('toast')?.('warning', why + ': ' + window.GH.why(e), 'alert-warning', 8000);
      }
    }
    return entries || lines[0];
  }
  // Who answers, for the line. An answer without a name still stands.
  const login = async (g) => {
    try { return (await g.req('/user'))?.login || ''; }
    catch (e) { window.__note?.(e, { where: WHERE, why: 'An answer is recorded without the name of who gave it' }); return ''; }
  };
  // A log's lines, one that does not parse left out.
  const jsonl = (text) => String(text || '').split('\n').filter((l) => l.trim())
    .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);

  // A hold's decisions are recorded in <path minus .json>.decisions.jsonl
  // beside it, any other call's answers in .answers.jsonl.
  const isHold = (call, path = call?._path) => call?._source === 'doc-release' || /^doc-(release|hold)\/1$/.test(call?.schema)
    || /^doc-(releases|holds)\//.test(String(path || ''));
  const logPath = (call, path) => String(path || '').replace(/\.json$/, isHold(call, path) ? '.decisions.jsonl' : '.answers.jsonl');
  // A proposition's documents share one log (kits/propositions.js), so a line
  // names its document and the draft it was decided on, each verdict too, and
  // only the lines on this one count here.
  const placeOf = (c) => (c?.proposition ? { document: c.proposition.document, draft: c.proposition.draft } : null);
  const ownLines = (rows, c) => { const at = placeOf(c); return at ? rows.filter((r) => r?.document === at.document && r.draft === at.draft) : rows; };

  // The decisions of `doc` ({ base, raw, at, dec, notes, amend }, as the
  // form's loadDoc fills it) made the call's answer line, unrecorded.
  function entryFor({ call, where, doc, note = '' }) {
    const f = fileOf(call), ds = doc.dec;
    const decisions = ds.map((d, i) => { const n = String(doc.notes?.[i] || '').trim(), to = d === 'amended' ? doc.amend?.[i] : null;
      return { edit: i + 1, decision: d, ...(to != null ? { to } : {}), ...(n ? { note: n } : {}) }; });
    // NO PATCH WHILE AN EDIT IS OPEN. answerPatch keeps only the
    // confirmed edits, so with one undecided it would take that edit
    // out of the branch as though it had been discarded.
    const open = ds.filter((d) => d === 'open').length;
    // A new document holds no edits array (it is decided whole).
    const patch = open ? '' : answerPatch({ path: f.path, base: doc.base, raw: doc.raw, edits: call.edits || [], decisions: ds, committed: doc.at, amend: doc.amend || [] });
    const e = entry({ decisions, note, call: where.repo + (where.ref && where.ref !== 'main' ? '@' + where.ref : '') + ':' + where.path,
                      file: f.repo + ':' + f.path, ...(doc.at ? { base: doc.at } : {}), ...(patch ? { patch, apply: 'session' } : {}) });
    // A NEW DOCUMENT has no edits to decide (user-call.py's `new`): Record
    // approves it whole, so the answer says so rather than nothing.
    if (call?.new) e.answer = 'approved';
    const at = placeOf(call);
    if (at) Object.assign(e, at, { decisions: e.decisions.map((d) => ({ document: at.document, ...d })) });
    return e;
  }

  // The verdicts a call's own lines last gave, by edit number: only those that
  // settle an edit. `lines` is how many lines there are.
  const DECIDED = new Set(['confirmed', 'discarded', 'amended']);
  function priorFrom(rows) {
    const out = new Map();
    for (const d of rows.at(-1)?.decisions || []) if (d && Number.isInteger(d.edit) && DECIDED.has(d.decision)) out.set(d.edit, d);
    out.lines = rows.length;
    return out;
  }
  // Those verdicts over a view's own decisions. Two matters can share a hold,
  // and doc-hold.py apply reads only the last line, so each line carries every
  // verdict an earlier one gave, with its text and its note, and the view
  // decides only what is still open. A verdict the view itself drew (`doc.was`,
  // priorFrom's answer when it read the log) is the reader's to change.
  const verdict = (d) => JSON.stringify([d?.decision, d?.to]);
  const newer = (doc, prior) => (i) => prior.has(i + 1) && verdict(prior.get(i + 1)) !== verdict(doc.was?.get(i + 1));
  const carried = (doc, prior) => {
    const late = newer(doc, prior), of = (i) => prior.get(i + 1);
    return { ...doc, dec: doc.dec.map((d, i) => (late(i) ? of(i).decision : d)),
      amend: doc.dec.map((_, i) => (late(i) ? of(i).to : doc.amend?.[i]) ?? null),
      notes: doc.dec.map((_, i) => String(doc.notes?.[i] || '').trim() || (late(i) && of(i).note) || '') };
  };

  // Every surface that decides a document's edits records them here: the form
  // with the edits as it drew them, releaseCall below with the document as it
  // read it. `comment` also posts on the call's pull request.
  async function answerDoc({ call, where, doc, note = '', token, comment: onPr = false, from }) {
    const hold = isHold(call, where.path);
    const line = (log) => {
      const prior = priorFrom(hold ? ownLines(jsonl(log), call) : []);
      // A new document is decided whole: any line answers it.
      if (prior.lines && (call.new || doc.dec.every((_, i) => newer(doc, prior)(i)))) throw new Error('the call is already answered');
      return entryFor({ call, where, doc: carried(doc, prior), note });
    };
    if (hold) await sameWording(where, token, call);
    const pr = onPr ? prOf(call.pr) : null;
    let e = null;
    return postAnswer({ repo: where.repo, ref: where.ref || undefined, token, path: logPath(call, where.path),
      make: (log) => (e = line(log)), pr, comment: pr ? () => comment(call, e, from) : '' });
  }
  // THE WORDING DECIDED IS THE WORDING SHOWN. A view may hold a hold as this
  // device last read it, or as an open page read it an hour ago, and a line
  // decides an edit by its number, so a hold redrafted since is not decided:
  // its record is read again here, and one with other wording is refused.
  async function sameWording(where, token, c) {
    const now = JSON.parse((await new window.GH({ token, repo: where.repo, ref: where.ref || 'main' }).get(where.path, window.GH.FRESH)).text);
    const doc = c.proposition ? now.documents?.[c.proposition.document - 1] : now;
    const words = (r) => JSON.stringify([(r?.edits || []).map((e) => [e.item, e.from, e.to]), r?.content || '']);
    if (words(doc) !== words(c) || (c.proposition && doc.draft !== c.proposition.draft)) throw new Error('its wording has changed since this page read it. Read the held documents again');
  }
  // RELEASE WITHOUT A FORM (the Docs list's "Release all" on a branch, the
  // Docs view's Approve, a document reading's Record): the open call's
  // document read as the form reads it, every staged edit kept (an edit
  // standing any other way keeps its standing), and the answer recorded.
  //   decisions  one per edit ('confirmed', 'discarded', 'open'), in place of
  //              confirming every staged edit. An edit it leaves out stays open.
  //   notes      one note per edit; note, the answer's own note; comment,
  //              whether to post on the pull request (default: when there is one).
  async function releaseCall(c, { token = window.TOKEN, from = 'the Docs list', decisions = null, notes = null, note = '', comment: onPr = null } = {}) {
    if (c?.kind !== 'documentation') throw new Error('not a documentation call');
    if ((!c.open && !(c.undecided && c.undecided.length)) || c.closed) throw new Error('the call is already answered');
    await ready();
    const f = fileOf(c);
    if (!f) throw new Error('the call names no file');
    let call = listCall(c), doc = { base: c.content, dec: [], raw: '', at: '' };
    const pr = prOf(call.pr);
    if (!c.new || typeof c.content !== 'string') {
      const read = (ref) => new window.GH({ token, repo: f.repo, ref }).get(f.path, window.GH.FRESH).then((r) => r.text);
      const src = await source(call, read, pr && (async () => (await prFacts(call.pr))?.base));
      call = src.call || call;
      doc = { base: src.base, raw: src.raw || '', at: src.committed, notes,
              dec: src.status.map((x, i) => (x !== 'staged' ? x : decisions ? decisions[i] || 'open' : 'confirmed')) };
    }
    const where = { repo: c._repo || 'mehrlander/web-tools-private', ref: c._ref || 'main',
                    path: c._path || (isHold(c) ? 'doc-holds/' : 'user-calls/') + c.id + '.json' };
    return answerDoc({ call, where, doc, note, token, comment: onPr ?? !!pr, from });
  }

  window.CallAnswer = { ORDER, spans, phase, stage, withConfirmed, source, answerPatch, summary, entry, ready, patch, fileOf,
                        listOf, listCall, listDoc, setEntries, wordDelta, prOf, prFacts, checksOf, postAnswer, answerDoc, releaseCall,
                        comment, isHold, logPath, jsonl, ownLines, priorFrom };
})();
