// kits/inquiry-records.js: the inquiry records in inquiries/, one Markdown or JSON file a record, read
// as rows, for the app's Inquiries view (alpineComponents/inquiries.js).
//
// An inquiry is a tracker record (skills/inquiries/SKILL.md): front matter
// between `---` lines, then sections. The front matter is read the way
// node/test/tracker-inquiries.test.mjs reads it: one `key: value` a line, the
// value trimmed, nothing nested. The sections are the `## ` headings.
//
//   InquiryRecords.DIR                 'inquiries'
//   InquiryRecords.list(gh, opt)       -> { dir, entries }: DIR's listing
//   InquiryRecords.get(gh, id, opt)    -> { path, text } of <id>.json in DIR, or of <id>.md
//                                         where there is no such file; given a record's
//                                         path in place of its id, of that record
//   InquiryRecords.data(text)          -> the object of a record kept as data
//                                         (<id>.json), or null for Markdown; the
//                                         other readers take either text
//   InquiryRecords.front(text)         -> { key: value } or null
//   InquiryRecords.sections(text)      -> { heading: body } for each `## ` heading
//   InquiryRecords.parse(name, text, dir) -> a row (below), or null for a file
//                                         that is not a record; `dir` is the
//                                         folder it came from, DIR by default
//   InquiryRecords.byAction(rows)      -> the rows by latest action, most recent
//                                         first
//   InquiryRecords.acted(row)          -> the date byAction sorts the row by
//   InquiryRecords.statusRank(status)  -> a status's place in STATUS, unknown last
//   InquiryRecords.markOf(status)      { icon, cls, label }, a record's status as drawn
//   InquiryRecords.stateBadge(st)      the badge of a QSTATE entry, '' for a quiet one;
//                                      stateWord(st) its word alone
//   InquiryRecords.QSTATE              { state: { label, mark, dot, pill, quiet? } }, a question
//                                         state's colours (questionState's states)
//   InquiryRecords.subject(value)      -> { kind, target, label } for a `subject:`
//                                         value such as view:calls or
//                                         page:pages/turn.html, or null
//   InquiryRecords.siblingId(path)     -> the inquiry id a repository path names,
//                                         or '' when it is not a record's file
//   InquiryRecords.researchRefs(text)  -> [{ repo, path }], each file or folder
//                                         under a research/ folder the text links,
//                                         by a relative link or by an address that
//                                         names the repository
//   InquiryRecords.studies(refs, declared) -> [{ key, repo, path, decl, files }],
//                                         those links gathered by the write-up they
//                                         belong to; `files` are the others linked
//   InquiryRecords.callIds(text)       -> the user call ids a record's text links,
//                                         sorted: user-call.html#src=…user-calls/<id>.json
//                                         and session.html#id=<short>&user-call=<slug>
//   InquiryRecords.thread(name, text, dir) -> { id, title, program, at, next }
//                                         for an open record, else null: the
//                                         floor panel's Threads row without a
//                                         workthreads list
//   InquiryRecords.WORKTHREADS         'sessions/workthreads/current.json', on
//                                         the registry's background branch
//   InquiryRecords.workthreads(doc)    -> the Threads rows of that file (below)
//   InquiryRecords.markdown(md, o)     -> block Markdown as HTML, the record's text
//                                         escaped; `o` as inline()'s
//   InquiryRecords.picks(answer, keys) -> the lettered options an answer names as
//                                         its choice, [] where it names none
//   InquiryRecords.addressed(sessions) -> { record id: [{ short, first, last, how }] },
//                                         last addressed first, from the topics
//                                         rollup's sessions (state/session-topics.json),
//                                         each entry's `inquiries` field: the records
//                                         Gemini's session-level reading found it
//                                         addressing, `how` 'named' or 'read'
//
//   InquiryRecords.sessions(repo, { fresh }) -> the sessions that work the records of a
//                                         registry, read once for all who ask: { known: { full id:
//                                         short id }, index: { either id: { short, full, started, ask } },
//                                         titles: { short id: title }, addressed, unread }
//
// A record at `status: seed` is an idea logged before it is a question for an
// inquiry: it may name no program and state no Goal (inquiry-seeds-9k0izp).
//
// A row: { id, name, file, title, status, program, initiative, origin,
// opened, closed, branch, subject, questions, latest: { date, line } | null,
// calls }. `subject` is the `subject:` key, the one view or page a record is
// about, as `view:<name>` or `page:<path>` (list-grouping-crz1pn, question 5);
// '' when the record names none.
// `name` is the record's `name:` key, else its id without the six-character
// suffix, hyphens read as spaces. `calls` is callIds() of the record's text.
// A row's `waiting`, set by the view, lists the linked calls still open; the
// row shows them as a badge. Inside a status the order is by latest action,
// most recent first (owner, 2026-12-02): the date of the last Progress log
// entry, else the closing date, else the opening date, ties by opening date.
// `questions` counts the top-level list items under `## Questions` (or
// `## Open questions`), and is null for a record with neither section;
// `latest` is the last top-level item under `## Progress log`, which the
// record's contract appends in date order, with its leading date split off and
// its first line kept as plain text: a link's label stays, its address, code
// marks and emphasis go.
(() => {
  const DIR = 'inquiries';

  // From the sessions index and the topics rollup. A session's title is its topic
  // title, from the rollup, where one is written, else the one the session that
  // started it gave it (the index's `spawned`): not the record's own, which for
  // many sessions is their opening message. A part that does not read leaves the
  // other, and is asked for again within a minute (GH.once).
  const SESSIONS = new Map();
  const sessions = (repo, { fresh = false } = {}) => window.GH.once(SESSIONS, repo, async () => {
    const at = (ref) => new window.GH({ token: window.GH.token(), repo, ref });
    if (!window.RepoSessionsCache) await window.gh.load('kits/repo-sessions-cache.js');
    if (!window.StateFiles) await window.gh.load('kits/state-files.js');
    const S = window.RepoSessionsCache;
    const { got, unread } = await window.GH.readEach([
      ['state/sessions.json', async (path) => ({ rows: (await window.GH.found(window.StateFiles.read(at('main'), path, { fresh })))?.doc.rows || [] })],
      [S.TOPICS_PATH, async () => ({ topics: (await window.GH.found(S.readSlimTopics(at(S.TOPICS_REF))))?.doc?.sessions || {} })],
    ], ([path, read]) => read(path), { where: 'kits/inquiry-records.js', what: 'names of sessions in', id: ([path]) => path });
    const { rows = [], topics = {} } = Object.assign({}, ...got), known = {}, index = {}, titles = {};
    for (const r of rows) {
      const full = window.RepoAddress.sessionId(r.agent);
      const v = { short: r.id || '', full, started: r.started || '', ask: r.ask || '' };
      if (full) index[full] = v;
      if (r.id) index[r.id] = v;
      if (full && r.id) known[full] = r.id;
    }
    for (const x of rows.flatMap((r) => r.spawned || [])) if (x?.[1] && known[x[0]]) titles[known[x[0]]] = String(x[1]).trim();
    for (const [k, v] of Object.entries(topics)) { const t = String(v?.title || '').replace(/\s+/g, ' ').trim(); if (t) titles[k] = t; }
    return { known, index, titles, addressed: addressed(topics), unread };
  }, { fresh });

  const list = async (gh, opt) => ({ dir: DIR, entries: await gh.ls(DIR, opt) });
  // The data record, or the Markdown where no data has replaced it. A record's
  // own path, whichever of its two names it uses, reads the same record.
  async function get(gh, id, opt) {
    const at = async (path) => ({ path, text: (await gh.get(path, opt)).text });
    const stem = siblingId(id) ? id.replace(/\.\w+$/, '') : DIR + '/' + id;
    try { return await at(stem + '.json'); }
    catch (e) { if (e?.status !== 404 && !/404/.test(e?.message)) throw e; return at(stem + '.md'); }
  }
  // A listing's records, one entry each: the data one where a record has both.
  const chosen = (entries) => {
    const data = new Set(entries.map((e) => e.path).filter((p) => /\.json$/.test(p)));
    return entries.filter((e) => e.type === 'blob' && (data.has(e.path) || (/\.md$/.test(e.path) && !data.has(e.path.replace(/\.md$/, '.json')))));
  };
  // EVERY RECORD'S TEXT, one tree read and the changed blobs. The folder's
  // git tree (always read fresh) names each file's blob sha, and a blob under
  // a sha never changes, so each text is kept in this browser's IndexedDB by
  // sha (UserCalls.shaStore, its own database) and read by sha only when new.
  // The Inquiries view and the Tasks view's links both read the records; the
  // promise is kept per registry for the page, so the second reader costs
  // nothing. Reading each file through the contents API cost a request per
  // record on every app boot (measured 2026-12-12: 109 at boot, and 108 more
  // when Tasks opened). `fresh` forgets the page's promise; `store` replaces
  // the sha store (a test passes UserCalls.memStore()).
  // -> { dir, records: [{ name, text }], unread: [{ id, error }], rev },
  // `unread` holding each record that did not read and is left out of
  // `records`. Two answers with one `rev` are the same. `kept(answer, at)`,
  // where given, is called first with the records as this device last read
  // them, at `at` (kits/kept-files.js).
  const STORE_DB = 'web-tools-inquiry-records';
  const all = new Map();
  async function readAll(gh, { fresh = false, store, kept } = {}) {
    if (!window.KeptFiles) await window.gh.load('kits/kept-files.js');
    const K = window.KeptFiles, key = gh.repo, st = store || window.UserCalls?.shaStore?.(STORE_DB) || null;
    // The records a listing names, from the store, and by sha where `text` says how.
    const records = async (entries, text) => {
      const files = chosen(entries || []);
      let have = new Map();
      try { if (st) have = await st.getMany(files.map((f) => f.sha)); } catch {}
      const fetched = [];
      // One unreadable record is not the list failing.
      const { got, unread } = await window.GH.readEach(files, async (f) => {
        let t = have.get(f.sha);
        if (typeof t !== 'string') {
          if (!text) throw new Error('not kept on this device');
          t = await text(f.sha); fetched.push([f.sha, t]);
        }
        data(t);   // data that does not parse is one unread record, not a failed list
        return { name: f.path, text: t };
      }, { where: text && 'kits/inquiry-records.js', what: 'inquiry record', id: (f) => f.path });
      if (text) {
        try { if (st && fetched.length) await st.putMany(fetched); } catch {}
        try { if (st) await st.keep(new Set(files.map((f) => f.sha))); } catch {}
      }
      return { dir: DIR, records: got, unread, rev: [...files.map((f) => f.path + f.sha), ...unread.map((u) => u.id)].join() };
    };
    const read = async () => {
      const tree = await K.tree(gh, DIR);
      if (!tree.entries) throw Object.assign(new Error('GitHub Error 404: ' + gh.repo + ' holds no ' + DIR), { status: 404 });
      const got = await records(tree.entries, (sha) => K.text(gh, sha));
      K.keepTree(gh, DIR, tree);
      return got;
    };
    if (fresh || !all.has(key)) {
      // A failed read is forgotten inside it, not by a .catch on its promise:
      // a second reaction ends V8's async stack there, so a job (gh-boot.js,
      // the job ledger) awaiting the records lost every blob read they made.
      // So is one that left a record out, which the next reader may find.
      let p = null;
      p = (async () => {
        let got = null;
        try { return got = await K.whole(gh, [DIR], read); } finally { if (!got || got.unread.length) if (all.get(key) === p) all.delete(key); }
      })();
      all.set(key, p);
    }
    const now = all.get(key);
    return kept ? K.first(now, async () => { const was = await K.lastTree(gh, DIR); return was && [await records(was.entries), was.at]; }, kept) : now;
  }
  const STATUS = ['seed', 'open', 'closed', 'dropped'];

  function front(text) {
    const d = data(text);
    if (d) return frontOf(d);
    const m = String(text ?? '').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n/);
    if (!m) return null;
    return Object.fromEntries(m[1].split('\n').filter((l) => l.includes(':'))
      .map((l) => [l.slice(0, l.indexOf(':')).trim(), scalar(l.slice(l.indexOf(':') + 1).trim())]));
  }

  // A value quoted whole, as YAML asks of a title holding a colon, without its
  // quotes; one that only holds a quoted word stands as written.
  function scalar(v) {
    if (/^"(?:[^"\\]|\\.)*"$/.test(v)) { try { return JSON.parse(v); } catch { return v.slice(1, -1); } }
    return /^'(?:[^']|'')*'$/.test(v) ? v.slice(1, -1).replace(/''/g, "'") : v;
  }

  function sections(text) {
    const out = {};
    let head = null, buf = [];
    for (const line of String(text ?? '').replace(/\r\n/g, '\n').split('\n')) {
      const h = /^## (.+?)\s*$/.exec(line);
      if (h) { if (head !== null) out[head] = buf.join('\n'); head = h[1]; buf = []; }
      else if (head !== null) buf.push(line);
    }
    if (head !== null) out[head] = buf.join('\n');
    return out;
  }

  // Top-level list items: a line that starts at the margin with `-`, `*` or
  // `1.`. A continuation line or a nested item belongs to the item above.
  const items = (body) => {
    const out = [];
    for (const line of String(body || '').split('\n')) {
      const m = /^(?:[-*]|\d+\.)\s+(.*)$/.exec(line);
      if (m) out.push([m[1]]);
      else if (out.length && line.trim()) out.at(-1).push(line.trim());
    }
    return out;
  };

  const plain = (t) => String(t || '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/(^|\W)_([^_]+)_(?=\W|$)/g, '$1$2');

  function callIds(text) {
    const t = String(text ?? ''), out = new Set();
    for (const m of t.matchAll(/user-call\.html#src=[^)\s]*?user-calls\/(?:closed\/)?([\w.-]+?)\.json/g)) out.add(m[1]);
    for (const m of t.matchAll(/session\.html#id=([0-9a-f]{8})[^)\s]*?[&?]user-call=([\w-]+)/g)) out.add(m[2].startsWith(m[1] + '-') ? m[2] : m[1] + '-' + m[2]);
    return [...out].sort();
  }

  // A record sits one folder down, so `../research/` is its own repository's.
  function researchRefs(text, own = 'mehrlander/web-tools-private') {
    const out = new Map(), t = String(text ?? '');
    const add = (repo, raw) => {
      let path = raw.replace(/[#?].*$/, '').replace(/[.,;:]+$/, '').replace(/\/$/, '');
      try { path = decodeURIComponent(path); } catch {}
      if (/^research\/[^/]/.test(path)) out.set(repo + ':' + path, { repo, path });
    };
    for (const m of t.matchAll(/\]\((?:\.\.\/)+(research\/[^)\s]+)\)/g)) add(own, m[1]);
    for (const m of t.matchAll(/github\.com\/([\w.-]+\/[\w.-]+)\/(?:blob|tree)\/[^/\s)]+\/(research\/[^)\s]+)/g)) add(m[1], m[2]);
    for (const m of t.matchAll(/[#&?](?:src|gh|data)=([\w.-]+\/[\w.-]+)(?:@[^:\s)]+)?:(research\/[^)&\s]+)/g)) add(m[1], m[2]);
    return [...out.values()];
  }

  // `declared`: repo -> its manifest's `research` entries. A link belongs to the
  // deepest declared write-up whose folder holds it; one no entry holds belongs
  // to its own study's README, or is itself the write-up where research/ holds it.
  function studies(refs, declared = {}) {
    const out = new Map(), folder = (p) => p.replace(/[^/]*$/, '');
    for (const { repo, path } of refs) {
      const holds = (d) => d.path === path || (/(^|\/)README\.md$/i.test(d.path) && (path + '/').startsWith(folder(d.path)));
      const decl = (declared[repo] || []).filter((d) => d?.path && holds(d)).sort((a, b) => b.path.length - a.path.length)[0] || null;
      const top = path.split('/')[1];
      const home = decl?.path || (/\.\w+$/.test(top) ? path : 'research/' + top + '/README.md');
      const key = repo + ':' + home;
      if (!out.has(key)) out.set(key, { key, repo, path: home, decl, files: [] });
      if (path !== home && path + '/' !== folder(home)) out.get(key).files.push(path);
    }
    return [...out.values()];
  }

  function parse(name, text, dir = DIR) {
    const d = data(text), k = d ? frontOf(d) : front(text);
    if (!k || !k.id) return null;
    const s = d ? {} : sections(text);
    const log = d ? null : items(s['Progress log']).at(-1), end = d?.log?.at(-1);
    let latest = end ? { date: end.date || '', line: plain(String(end.text || '').split('\n')[0]) } : null;
    if (log) {
      const m = /^(\d{4}-\d{2}-\d{2})\s*:?\s*(.*)$/.exec(log[0]);
      latest = m ? { date: m[1], line: plain(m[2]) } : { date: '', line: plain(log[0]) };
    }
    const q = s.Questions ?? s['Open questions'];
    return {
      id: k.id, name: k.name || k.id.replace(/-[0-9a-z]{6}$/, '').replace(/-/g, ' '),
      file: dir + '/' + name, title: k.title || k.id,
      status: STATUS.includes(k.status) ? k.status : (k.status || ''),
      program: k.program || '', initiative: k.initiative || '',
      origin: k.origin || '', opened: k.opened || '', closed: k.closed || '', branch: k.branch || '',
      subject: k.subject || '',
      questions: d ? d.questions?.length ?? null : q === undefined ? null : items(q).length, latest, calls: callIds(d ? dataText(d) : text),
    };
  }

  const acted = (r) => r.latest?.date || r.closed || r.opened || '';
  const byAction = (rows) => [...rows].sort((a, b) => acted(b).localeCompare(acted(a))
    || (b.opened || '').localeCompare(a.opened || '') || a.title.localeCompare(b.title));
  const statusRank = (st) => { const i = STATUS.indexOf(st); return i < 0 ? STATUS.length : i; };

  // A `subject:` value: `view:<name>` (an app view) or `page:<path>` (a page
  // file). The label is the view's name, or the page's file name less .html.
  function subject(value) {
    const m = /^(view|page):(\S+)$/.exec(String(value || '').trim());
    if (!m) return null;
    const label = m[1] === 'page' ? m[2].split('/').pop().replace(/\.html$/, '') : m[2];
    return { kind: m[1], target: m[2], label };
  }

  const siblingId = (path) => window.RepoAddress.inquiryId(path);

  // ── The whole record, for the inquiry page ────────────────────────────
  // read(text) goes past the row: each section the record's contract names,
  // split into the parts the page draws. Everything is derived from the text;
  // nothing is guessed that the text does not say, and a part the text lacks
  // is an empty list.

  // Top-level list items kept whole, indentation and all, so a position's
  // numbered answers can be told from its first line.
  const blocks = (body) => {
    const out = [];
    for (const line of String(body || '').split('\n')) {
      if (/^(?:[-*]|\d+\.)\s+/.test(line)) out.push([line]);
      else if (out.length) out.at(-1).push(line);
    }
    return out.map((ls) => { while (ls.length && !ls.at(-1).trim()) ls.pop(); return ls; });
  };
  const head = (line) => String(line).replace(/^(?:[-*]|\d+\.)\s+/, '');
  const DATE = /\d{4}-\d{2}-\d{2}/;
  const TIME = /\b(\d{1,2}:\d{2})Z\b/;
  const hhmm = (t) => (t ? t.padStart(5, '0') : '');   // two-digit hours, so times sort as text

  // The question numbers a passage names: "question 4", "questions 1 and 2",
  // "questions 1 to 5", "question 7 (A)". Sorted, each once.
  function questionRefs(text) {
    const out = new Set();
    for (const m of String(text || '').matchAll(/\bquestions?\s+(\d+(?:\s*(?:,|and|or|to|-|–)\s*\d+)*)/gi)) {
      const s = m[1];
      for (const r of s.matchAll(/(\d+)\s*(?:to|-|–)\s*(\d+)/g)) for (let i = +r[1]; i <= +r[2] && i - r[1] < 30; i++) out.add(i);
      for (const n of s.matchAll(/\d+/g)) out.add(+n[0]);
    }
    return [...out].sort((a, b) => a - b);
  }

  // The sessions a passage names: claude.ai/code/session_… links as their
  // full id, session.html#id=<short> links as their short id.
  function sessionRefs(text) {
    const t = String(text || ''), out = [];
    for (const m of t.matchAll(/claude\.ai\/code\/(session_[A-Za-z0-9]+)/g)) out.push(m[1]);
    for (const m of t.matchAll(/session\.html#id=([0-9a-f]{8})\b/g)) out.push(m[1]);
    return [...new Set(out)];
  }

  // The pull requests a passage names, by URL or as owner/repo#n or repo#n
  // (an owner left out is the hub's owner).
  function prRefs(text) {
    const t = String(text || ''), out = new Map();
    const add = (repo, n) => { const k = repo + '#' + n; if (!out.has(k)) out.set(k, { repo, n: +n }); };
    for (const m of t.matchAll(/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/g)) add(m[1], m[2]);
    // From each # back to its repository: a pattern that begins with the name is tried at every word.
    for (const h of t.matchAll(/#(\d+)\b/g)) {
      const m = /(?:^|[\s(`[])(?:([\w.-]+)\/)?([\w.-]+)$/.exec(t.slice(Math.max(0, h.index - 160), h.index));
      if (!m || /^(?:issue|pr|pull)$/i.test(m[2])) continue;
      add((m[1] || 'mehrlander') + '/' + m[2], h[1]);
    }
    return [...out.values()];
  }

  // The actors a Next names, in the order they appear: the owner, a program
  // by its standing session ("the Sessions standing session", "the Search
  // session"), the record's lead, a worker or helper, a session by link.
  // `kind` is owner | program | lead | worker | session; a program carries
  // its `label` as written. `labels`, the programs' labels, also lets a
  // program be named bare ("then Content merges it"). `then` marks one whose
  // own step the text puts after the step before it ("then the owner decides",
  // "the owner then decides"). A closing "(Written by ...)" signs the entry and
  // names nobody who acts.
  function actors(text, labels = []) {
    const t = String(text || '').replace(/\(Written by [^()]*(?:\([^()]*\)[^()]*)*\)[\s.]*$/i, ''), hits = [];
    const at = (i, a) => hits.push({ i, ...a,
      then: /\bthen\s+(?:the\s+)?$/i.test(t.slice(0, i)) || /^(?:the\s+)?[\w-]+(?:\s+(?:standing session|session|lead))?(?:['’]s\s+\w+)?\s+then\b/i.test(t.slice(i)) });
    for (const m of t.matchAll(/\b(?:the\s+)?owner\b/gi)) at(m.index, { kind: 'owner', label: 'the owner' });
    for (const m of t.matchAll(/\b(?:the\s+)?([A-Z][A-Za-z]+) (?:standing session|session|lead)\b/g)) {
      if (/^(?:The|A|Any|That|This|Each|Worker|Helper|Claude)$/.test(m[1])) continue;
      at(m.index, { kind: 'program', label: m[1] });
    }
    for (const l of labels) {
      if (!/^[A-Z][A-Za-z]+$/.test(l)) continue;
      for (const m of t.matchAll(new RegExp('\\b' + l + '\\b(?! standing| session)', 'g'))) at(m.index, { kind: 'program', label: l });
    }
    for (const m of t.matchAll(/\b(?:a|the|each|one|another) (?:worker|helper)(?: session)?s?\b/gi)) at(m.index, { kind: 'worker', label: m[0].replace(/^(?:a|the|each|one|another) /i, '') });
    for (const s of sessionRefs(t)) at(t.indexOf(s), { kind: 'session', label: s, key: s });
    for (const m of t.matchAll(/\b(?:that|this|the PR's|its author's) session\b/gi)) at(m.index, { kind: 'other', label: m[0] });
    hits.sort((a, b) => a.i - b.i);
    const seen = new Set();
    return hits.filter((h) => { const k = h.kind + ':' + (h.kind === 'program' ? h.label.toLowerCase() : h.key || ''); if (seen.has(k)) return false; seen.add(k); return true; })
      .map(({ i, ...a }) => a);
  }

  // Lines less the indentation they share, blank ends dropped.
  const dedent = (lines) => {
    const by = Math.min(...lines.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)[0].length));
    return (Number.isFinite(by) ? lines.map((l) => l.slice(by)) : lines).join('\n').replace(/^\s*\n|\s+$/g, '');
  };

  // Where a position's lead ends: `from` is where the scan starts, after the
  // lead's date. The end is the bold's close, or the first full stop or colon
  // outside brackets and code, so "00:31Z", a link's address and "276.6" are
  // passed over. A bold that closes on a comma runs on to that stop.
  function leadEnd(t, from) {
    let bold = /^\*\*/.test(t) && (t.slice(2, from).match(/\*\*/g) || []).length % 2 === 0, depth = 0, code = false;
    for (let i = from; i < t.length; i++) {
      const c = t[i];
      if (c === '`') { code = !code; continue; }
      if (code) continue;
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
      if (depth) continue;
      if (bold && t.startsWith('**', i)) {
        bold = false; i += 1;
        if (/[.:]/.test(t[i - 2]) || !t[i + 1]) return { end: i - 1, next: i + 1 };
        if (/[.:]/.test(t[i + 1])) return { end: i - 1, next: i + 2 };
        continue;
      }
      if (!bold && /[.:]/.test(c) && (i + 1 >= t.length || /\s/.test(t[i + 1]))) return { end: i, next: i + 1 };
    }
    return { end: t.length, next: t.length };
  }

  // "Question 2:", "**Question 2:**" and "*Question 2: a title*" at the head
  // of a block: the questions it names, and the block less that label. A bold
  // or italic lead that names them anywhere ("**The model (Question 1):**")
  // counts too, and is kept whole.
  function questionLead(text) {
    const t = text.replace(/^\s*(?:[-*]|\d+\.)\s+/, '');
    const m = /^(\*\*|\*|_)(?!\s)(.+?)\1/.exec(t), lead = m ? m[2] : (/^Questions?\s[\d\s,and–-]+(?:\([A-H]\))?[:.]/i.exec(t) || [''])[0];
    const qs = questionRefs(lead);
    if (!qs.length) return null;
    const label = /^Questions?\s+\d+(?:\s*(?:,|and|or|to|-|–)\s*\d+)*(?!['’\d])\s*[:.,]?\s*/i.exec(lead);
    const rest = t.slice(m ? m[0].length : lead.length).trim();
    if (!label || /^unchanged/i.test(lead.slice(label[0].length))) return { qs, text: t.trim() };
    const kept = lead.slice(label[0].length).trim();
    return { qs, text: ((kept ? (m ? m[1] + kept + m[1] : kept) + ' ' : '') + rest).trim() };
  }

  // Blocks at the margin, split at blank lines and list entries, tables and nested lines
  // staying with the block they follow.
  const topBlocks = (body) => {
    const out = [];
    let gap = true, fence = false;
    for (const line of String(body || '').split('\n')) {
      if (/^\s*```/.test(line)) fence = !fence;
      const item = !fence && /^(?:[-*]|\d+\.)\s+/.test(line);
      if (item || (gap && !fence && /^\S/.test(line)) || !out.length) out.push([line]); else out.at(-1).push(line);
      gap = !line.trim();
    }
    return out.map((ls) => ls.join('\n').trimEnd()).filter((x) => x.trim());
  };

  // Does a numbered item, or its bold label where that says what the item is
  // about, refer to question `q`? A label or text does when it names the
  // question by number, opens on one of its lettered options, or shares a word
  // of the question that few of the record's other questions use. A label made
  // only of the title's words does too, however common.
  const COMMON = new Set(('about after against also another answer answers because been before being best both built case could does done each either every exactly first from have here holds into itself just keep kept least less like made make many more most must need needs neither next none once only open other over question questions rather same session sessions should shows since some still stay stays such take than that their them then there these they thing this those three through today under until used uses using what when where whether which while whose will with within without would write written yes your').split(' '));
  const stems = (t) => new Set((plain(t).toLowerCase().match(/[a-z]{3,}/g) || []).filter((w) => !COMMON.has(w) && !/^(?:the|and|for|not|one|two|are|its|has|was|can|how|who|why|may|but|yes|any|all|now|own)$/.test(w))
    .map((w) => w.replace(/(?:ing|ed|es|s|e)$/, '').slice(0, 7)));
  function refersTo(item, q, questions) {
    const t = item.trim(), label = (/^\*\*(.+?)\*\*/.exec(t) || [])[1] || '', opens = plain(t).replace(/\*/g, '');
    if (questionRefs(label || opens).includes(q.n)) return true;
    const keys = (q.options || []).map((o) => o.key);
    if (picks(t, keys.length ? keys : [...'ABCDEFGHIJ']).length) return true;
    const own = stems(q.title + ' ' + q.text), title = stems(q.title), few = Math.max(1, Math.floor(questions.length / 4));
    const uses = (w) => questions.filter((x) => stems(x.title + ' ' + x.text).has(w)).length;
    const said = stems(label);
    if (said.size) return [...said].every((w) => title.has(w)) || [...said].some((w) => own.has(w) && uses(w) <= few);
    const hits = [...stems(opens)].filter((w) => own.has(w) && uses(w) <= few);
    return hits.length > 1 || hits.some((w) => title.has(w));
  }

  // Whose numbers a position's list uses, read over the whole list, since an
  // answer such as "Unchanged." says nothing of its question by itself. The
  // list answers the Questions where at least as many items refer to the
  // question of their number (`refer`) as carry a bold label about something
  // else (`own`); otherwise its numbers are the position's.
  function listEvidence(items, questions) {
    let refer = 0, own = 0;
    for (const { n, text } of items) {
      const q = questions.find((x) => x.n === n), named = questionLead(text)?.qs;
      if (named && String(named) !== String(n)) continue;   // it names its questions itself
      if (q && refersTo(text, q, questions)) refer++; else if (/^\*\*[^*]/.test(text)) own++;
    }
    return { refer, own };
  }

  // The position's own words that its numbers are the Questions'.
  const oneToOne = (t) => /\bone[- ](?:to|by)[- ]one\b(?!\s+(?:fails|cannot|side))|\b(?:numbered|numbers) (?:as|follow|match)\b[^.]{0,30}\b[Qq]uestions\b/i.test(t);

  // A position's body as parts, each { qs, text }: the questions it answers
  // and the answer's Markdown, whole. Read, in order, from its numbered items
  // (one to one with the Questions), from its own question headings, from a
  // "1 (A). 2: …" run in a sentence, or, for prose, as one part on the
  // questions `scope` (the lead) or the prose names. What answers no one
  // question is `general`. `questions`, the record's own, keep a list a
  // position numbers for itself from being read as answers: the numbers count
  // where the lead names those questions or says the answers are one to one,
  // where they skip (a list of one's own runs 1, 2, 3),
  // or where the list itself refers to them (listEvidence).
  function partsOf(body, scope, questions, lead = '') {
    const known = questions?.length ? questions.map((q) => q.n) : null;
    const has = (n) => !known || known.includes(n);
    // "Question 6: … Question 2: (A), …" run in one paragraph is one block each.
    const top = topBlocks(body).flatMap((x) => x.split(/(?<=[.?!]\s)(?=Questions?\s\d[\d\s,and-]*:\s)/)), parts = [], general = [];
    const num = (x) => +(/^(\d{1,2})\.\s/.exec(x) || [])[1];
    const items = top.filter((x) => num(x)), nums = items.map(num);
    const before = items.length ? top.slice(0, top.indexOf(items[0])) : [];
    if (items.length && nums.every(has) && new Set(nums).size === nums.length) {
      const inside = scope.length > 0 && nums.every((n) => scope.includes(n));
      const { refer, own } = known && !inside ? listEvidence(items.map((x) => ({ n: num(x), text: x.replace(/^\d{1,2}\.\s+/, '') })), questions) : { refer: 1, own: 0 };
      // A lead that names other questions than the list's numbers wins, unless
      // most of the list refers to its own ("replacing its note on question 4").
      const theirs = inside || oneToOne(lead + ' ' + before.join(' ')) || (!scope.length && nums.some((n, k) => n !== k + 1)) || (scope.length ? refer > nums.length / 2 : refer > 0 && refer >= own);
      if (!theirs && scope.length) return scope.every(has) ? { parts: [{ qs: scope, text: body }], general: [] } : { parts: [], general: top };
      for (const x of top) {
        const [first, ...more] = x.replace(/^\d{1,2}\.\s+/, '').split('\n');
        const text = [first, dedent(more)].filter(Boolean).join('\n'), q = num(x) && questionLead(text);
        if (q && q.qs.every(has)) parts.push({ qs: q.qs, text: q.text });
        else if (num(x) && theirs) parts.push({ qs: [num(x)], text });
        else general.push(x);
      }
      return { parts, general };
    }
    // A lead that names one question answers that one, whatever its body names.
    if (scope.length === 1 && has(scope[0])) return { parts: [{ qs: scope, text: body }], general: [] };
    let open = null;
    for (const x of top) {
      const bullet = /^[-*]\s/.test(x), q = questionLead(x);
      if (q && q.qs.every(has)) {
        const [first, ...more] = q.text.split('\n');
        const part = { qs: q.qs, text: bullet ? [first, dedent(more)].filter(Boolean).join('\n') : q.text };
        parts.push(part); open = bullet ? null : part;
      } else if (open) open.text += (bullet && /(?:^|\n)[-*]\s[^\n]*$/.test(open.text) ? '\n' : '\n\n') + x;
      else general.push(x);
    }
    if (parts.length) return { parts, general };
    const first = top[0] || '', runs = [];
    for (const m of first.matchAll(/(?:^|[.;:]\s+)(?:\((\d{1,2})\)\s+|(\d{1,2})(?::\s+|,\s+|\s+(?=\()))/g)) {
      const n = +(m[1] || m[2]);
      if (has(n) && (!runs.length || n > runs.at(-1).n)) runs.push({ n, at: m.index, from: m.index + m[0].length });
    }
    if (runs.length >= 2) {
      const lead = first.slice(0, runs[0].at + (/^[.;:]/.test(first.slice(runs[0].at)) ? 1 : 0)).trim();
      runs.forEach((r, k) => parts.push({ qs: [r.n], text: first.slice(r.from, k + 1 < runs.length ? runs[k + 1].at + 1 : first.length).trim() }));
      return { parts, general: [lead, ...top.slice(1)].filter(Boolean) };
    }
    const qs = (scope.length ? scope : questionRefs(body)).filter(has);
    return qs.length ? { parts: [{ qs, text: body }], general: [] } : { parts: [], general: top };
  }

  // A position: "**Who (lead, [link]), date.** text", "Who ([link]), date:
  // text", or a "### Who, date" heading over its text. `who` is the label
  // before the date, `note` the rest of the lead ("on question 7, read at …"),
  // `by` the sessions the lead names (its author first), `body` the Markdown
  // under the lead, `parts` and `general` as partsOf reads them, `answers`
  // the parts by question number, `text` the whole block.
  function position(lines, questions) {
    const first = head(lines[0].replace(/^###\s+/, '- '));
    const d = /(\d{4}-\d{2}-\d{2})(?:[ ,]+(\d{1,2}:\d{2})Z\b)?/.exec(first);
    const from = d ? d.index + d[0].length : 0;
    const cut = /^###\s/.test(lines[0]) ? { end: first.length, next: first.length } : leadEnd(first, from);
    const leadText = first.slice(0, cut.end);
    const lead = plain(d ? first.slice(0, d.index) : leadText).replace(/[\s,(*]+$/, '').replace(/^\*+/, '').trim();
    let who = (lead.replace(/\s*\(.*$/, '').trim() || lead).replace(/^The\s+/, '');
    let note = d ? leadText.slice(from).replace(/\*\*/g, '').replace(/^[\s,)]+/, '').trim() : '';
    // "**2026-12-18, Gemini (session `b0b51147`), Questions 1 to 5:**": the
    // date comes first, and the author is what follows it.
    if (!who && note) {
      const m = /^((?:\([^)]*\),?\s*)?)([^(,:]+?)\s*(?=[(,:]|$)([\s\S]*)$/.exec(note);
      if (m) { who = plain(m[2]).replace(/^The\s+/, ''); note = (m[1] + m[3]).replace(/^[\s,]+|[\s,:]+$/g, ''); }
    }
    who = who.replace(/[\s,]*`?\bsession_\w+`?/g, '') || who;
    note = note.replace(/^[:.\s]+|[:.\s]+$/g, '');
    const body = [first.slice(cut.next).replace(/^\*\*/, '').trim(), dedent(lines.slice(1))].filter(Boolean).join('\n\n');
    const { parts, general } = partsOf(body, questionRefs(note + ' ' + lead), questions, leadText);
    const answers = {};
    for (const p of parts) for (const n of p.qs) answers[n] = (answers[n] ? answers[n] + '\n\n' : '') + p.text;
    const by = [];
    for (const m of leadText.matchAll(/session\.html#id=([0-9a-f]{8})\b|`claude:([0-9a-f]{8})`|session `([0-9a-f]{8})`|\b(session_[A-Za-z0-9]{12,})/g)) {
      const id = m[1] || m[2] || m[3] || m[4];
      if (!by.includes(id)) by.push(id);
    }
    const all = lines.join('\n');
    return { qs: Object.keys(answers).map(Number), who, note, by, date: d ? d[1] : '', time: hhmm(d?.[2]),
             intro: general.join('\n\n'), body, parts, general, answers, sessions: sessionRefs(all), text: all };
  }

  // The Positions section's blocks: its top-level items, and a `### ` heading
  // that carries a date, with everything under it.
  const positionBlocks = (body) => {
    const out = [];
    for (const [k, chunk] of String(body || '').split(/^(?=### )/m).entries()) {
      const ls = chunk.trimEnd().split('\n');
      if (/^### /.test(ls[0]) && DATE.test(ls[0])) out.push(ls);
      else out.push(...blocks(k ? ls.slice(1).join('\n') : chunk));
    }
    return out;
  };

  // An item's lines as one text: a sentence wrapped over lines is joined, and
  // a list, table or fence under it keeps its lines.
  const joined = (ls) => {
    const rest = ls.slice(1);
    return (rest.some((l) => /^\s*(?:[-*]\s|\d+\.\s|\||```)/.test(l)) ? head(ls[0]) + '\n' + dedent(rest)
      : ls.map((l, i) => (i ? l.trim() : head(l))).join(' ')).trim();
  };

  // A question's text as { stem, options, after, route }. `options` are its
  // lettered alternatives, [{ key, text }], read in sequence from (A), so an
  // option that names another, "(D) (A) and (C)", stays whole. `after` is the
  // text that follows the last option on its own line. `route` is the
  // question's route to an answer, { kind, text }, `kind` the first of owner,
  // step and evidence it names; null where the record states none.
  // A route may also stand in the title: "Retention boundary (`owner`)".
  function questionParts(text, title = '') {
    let t = String(text || ''), route = null;
    const r = /(?:^|[ \t]+|\n)\**Route:\**\s*/.exec(t);
    if (r) {
      const from = r.index + r[0].length;
      let depth = 0, i = from;
      for (; i < t.length; i++) {
        if (/[([]/.test(t[i])) depth++; else if (/[)\]]/.test(t[i])) depth--;
        else if (!depth && (t[i] === '\n' || (t[i] === '.' && (i + 1 >= t.length || /\s/.test(t[i + 1]))))) break;
      }
      const words = t.slice(from, i).trim();
      const kind = (/\b(owner|step|evidence)\b/.exec(words) || [])[1] || '';
      route = { kind, text: words };
      t = (t.slice(0, r.index) + t.slice(t[i] === '.' ? i + 1 : i)).trim();
    }
    const inTitle = !route && /\((`(?:owner|step|evidence)`(?:,\s*`(?:owner|step|evidence)`)*)\)/.exec(title);
    if (inTitle) route = { kind: /\w+/.exec(inTitle[1])[0], text: inTitle[1].replace(/`/g, '*') };
    const marks = [];
    let at = 0;
    for (const key of 'ABCDEFGHIJ') {
      const m = new RegExp('(^|[\\s:;,.])((?:[-*]\\s+)?\\**\\(' + key + '\\))').exec(t.slice(at));
      if (!m) break;
      const start = at + m.index + m[1].length;
      marks.push({ key, start, line: start === 0 || t[start - 1] === '\n' || /\n\s+$/.test(t.slice(0, start)) });
      at = start + m[2].length;
    }
    if (marks.length < 2) return { stem: t, options: [], after: '', route };
    let after = '';
    const options = marks.map((m, k) => {
      let body = t.slice(m.start, k + 1 < marks.length ? marks[k + 1].start : t.length);
      if (k + 1 === marks.length) {
        const nl = /\n(?!\s*\n?\s{2,}\S)/.exec(body);
        if (nl) { after = body.slice(nl.index).trim(); body = body.slice(0, nl.index); }
      }
      body = body.trim().replace(/^[-*]\s+/, '').replace(new RegExp('^(\\**)\\(' + m.key + '\\)(\\**)\\s*'), (_, a, b) => (a && !b ? a : ''));
      return { key: m.key, text: body.replace(/[;,]?\s*(?:\b(?:or|and))?\s*$/, '').trim() };
    });
    return { stem: t.slice(0, marks[0].start).trim(), options, after, route };
  }

  // The options an answer names as its choice, from its opening words or from
  // "recommend … (B)"; [] where it names none, or weighs two ("between (A)
  // and (B)", "(A) or (C)"). The opening may also be "answered (A)", "answered
  // by main as (B)", "5: (A)" or a bare "A:". `keys`, the question's own letters.
  function picks(answer, keys) {
    // A bold label before the answer ("**The name:** (A), …", "**The toggle:
    // (B).**") is not part of it.
    const t = plain(String(answer || '').trim().replace(/^\*\*[^*(]*?[.:]\s*(?:\*\*\s*)?(?=\**(?:option\s+)?\([A-J]\))/i, '').replace(/^\*\*(?![A-J]:)[^*(]*[.:]\*\*\s*(?=\S)/, '')).replace(/\*/g, '').replace(/^\d{1,2}:\s+/, '').trim();
    const bare = /^([A-J]):\s/.exec(t);
    if (bare) return keys.includes(bare[1]) ? [bare[1]] : [];
    const L = '\\(([A-J])\\)';
    const lead = new RegExp('^(?:(?:take|keep|choose|record|option|answer(?:s|ed)?|back to|(?:answered|declared)\\b[^.;:()]{0,20}\\bas|agree(?:s|d)?(?: with)?)[,:]?\\s+)?' + L + '((?:\\s*(?:,|and|with|plus|\\+|, with)\\s*' + L + ')*)(?!\\s*or\\s*\\()', 'i').exec(t)
      || new RegExp('\\brecommend(?:s|ed|ation)?\\b(?![^.;]{0,30}\\b(?:not|against)\\b)[^.;()]{0,40}' + L + '((?:\\s*(?:,|and|with|plus|\\+)\\s*' + L + ')*)(?!\\s*or\\s*\\()', 'i').exec(t);
    if (!lead) return [];
    return [...new Set([lead[1], ...[...(lead[2] || '').matchAll(/\(([A-J])\)/g)].map((m) => m[1])])].filter((k) => keys.includes(k));
  }

  // A Progress log entry: its date (and an hh:mmZ time where written), its
  // text, and the Next it ends on. A Next of "unchanged" or "as above" is
  // marked `same`, so the page carries the last real one forward. "Pick up
  // here" is a Next written another way; an entry with both keeps it as `lead`,
  // what the Next is about. `by` is the standing session that wrote the entry.
  function logEntry(lines, labels) {
    const t = joined(lines);
    const m = /^(\d{4}-\d{2}-\d{2})(?:[ T,]+(\d{1,2}:\d{2})Z?)?\s*:?\s*(.*)$/s.exec(t);
    const date = m ? m[1] : '', time = hhmm(m?.[2]), body = m ? m[3] : t;
    const pick = /\bPick up here\b([^:.]{0,60}):\s*(.*)$/s.exec(body);
    const nx = /\bNext:\s*(.*)$/s.exec(body) || pick && Object.assign([pick[0], pick[2]], { index: pick.index });
    const next = nx ? nx[1].trim() : '';
    const lead = pick && pick.index < nx.index ? body.slice(pick.index + pick[0].length - pick[2].length, nx.index).trim() : '';
    const by = /^\(?(?:the\s+)?(\p{Lu}\p{L}+) standing session\b/iu.exec(body)?.[1] || '';
    return { date, time, text: nx ? body.slice(0, nx.index).trim() : body, next, lead, by, same: /^(?:unchanged|as above|the same)\b/i.test(next),
             actors: next ? actors(next, labels) : [], sessions: sessionRefs(body), prs: prRefs(body), qs: questionRefs(body) };
  }

  const lastNext = (log) => log.findLastIndex((e) => e.next && !e.same);

  // A record kept as data, one JSON object, or null for a Markdown record.
  function data(text) {
    if (!/^\s*\{/.test(String(text ?? ''))) return null;
    const d = JSON.parse(text);
    return d && typeof d.id === 'string' ? d : null;
  }
  const FRONT = ['id', 'title', 'name', 'status', 'opened', 'closed', 'program', 'origin', 'initiative', 'branch', 'subject'];
  const frontOf = (d) => Object.fromEntries(FRONT.filter((k) => d[k]).map((k) => [k, d[k]]));
  // Every string a data record holds, for the links in them.
  const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
  const dataText = (d) => [...strings(d), ...(d.related || []).map((x) => '[' + (x.label || '') + '](' + (x.href || '') + ')')].join('\n');
  const numbered = (p) => (p.questions?.length === 1 ? p.questions[0] + '. ' : p.questions?.length ? '**Questions ' + p.questions.join(' and ') + ':** ' : '') + p.text.replace(/\n/g, '\n   ');

  // read()'s answer from a data record. Every field is taken as stored; only
  // links (sessions, pull requests, calls, studies) are found in the text.
  function fromData(d) {
    const all = dataText(d), many = (k) => d[k] || [];
    const questions = many('questions').map((q) => {
      const options = q.options || [], after = q.after || '', stem = q.text || '';
      return { n: q.n, title: q.title || '', stem, options, after, route: q.route || null,
               text: [stem, ...options.map((x) => '- (' + x.key + ') ' + x.text), after].filter(Boolean).join('\n') };
    });
    const positions = many('positions').map((p) => {
      const parts = (p.parts || []).map((x) => ({ qs: x.questions, text: x.text })), general = p.general || [], answers = {};
      for (const x of parts) for (const n of x.qs) answers[n] = (answers[n] ? answers[n] + '\n\n' : '') + x.text;
      const body = [...general, ...(parts.length === 1 && !general.length ? [parts[0].text] : (p.parts || []).map(numbered))].join('\n\n');
      return { qs: Object.keys(answers).map(Number), who: p.author || '', note: p.note || '', by: p.sessions || [], date: p.date || '', time: p.time || '',
               intro: general.join('\n\n'), body, parts, general, answers, sessions: [...new Set([...(p.sessions || []), ...sessionRefs((p.note || '') + '\n' + body)])], text: body };
    });
    const decisions = many('decisions').map((x) => ({ date: x.date || '', time: x.time || '', text: x.text, qs: x.questions || [], calls: callIds(x.text), pending: !!x.pending, sessions: sessionRefs(x.text) }));
    const landing = many('landing').map((x) => ({ text: x.text, prs: prRefs(x.text), qs: x.questions || [], merged: !!x.merged }));
    const related = many('related').map((x) => ({ id: x.id || '', label: x.label || x.id || '', href: x.href || (x.id ? x.id + '.json' : ''), note: x.note || '' }));
    const log = many('log').map((x) => ({ date: x.date || '', time: x.time || '', text: x.text || '', next: x.next || '', lead: x.lead || '', by: x.author || '', same: !!x.same,
      actors: (x.next_by || []).map((a) => ({ then: false, ...a })), sessions: [...new Set([...(x.session ? [x.session] : []), ...sessionRefs(x.text + '\n' + (x.next || ''))])],
      prs: prRefs(x.text + '\n' + (x.next || '')), qs: x.questions || [] }));
    const at = lastNext(log);
    return {
      front: frontOf(d), id: d.id, title: d.title || d.id, status: d.status || '', goal: d.goal || '', intro: d.intro || '',
      questions, positions, decisions, landing, related, log, next: at < 0 ? null : { ...log[at], at, last: log.at(-1).date || log[at].date },
      prior: d.background || '', standing: d.standing || null, other: d.other || [], isData: true,
      sessions: [...new Set([...sessionRefs(all), ...positions.flatMap((p) => p.by), ...many('log').map((x) => x.session).filter(Boolean)])],
      prs: prRefs(all), calls: callIds(all), research: researchRefs(all),
    };
  }

  // `o.programs`: the programs' labels, for actors().
  function read(text, o = {}) {
    const kept = data(text);
    if (kept) return fromData(kept);
    const t = String(text ?? '').replace(/\r\n/g, '\n');
    const k = front(t) || {};
    const s = sections(t);
    const pick = (re) => Object.keys(s).find((h) => re.test(h));
    const preamble = t.replace(/^---\n[\s\S]*?\n---\n/, '').split(/\n## /)[0].split('\n').filter((l) => !/^# /.test(l)).join('\n').trim();
    const goal = (/(?:^|\n)Goal:\s*([\s\S]*?)(?:\n\s*\n|$)/.exec(preamble) || [])[1]?.trim() || '';
    const intro = preamble.replace(/(?:^|\n)Goal:[\s\S]*?(?:\n\s*\n|$)/, '\n').trim();
    const qHead = pick(/^(?:Open )?Questions$/);
    const questions = blocks(s[qHead]).map((ls, i) => {
      const first = ls[0], m = /^(\d+)\.\s+/.exec(first);
      const body = [head(first), ...ls.slice(1).map((l) => l.replace(/^ {2,3}/, ''))].join('\n').trim();
      const tm = /^\*\*(.+?)\*\*\s*(.*)$/s.exec(body);
      const text = tm ? tm[2].trim() : body;
      return { n: m ? +m[1] : i + 1, title: tm ? tm[1].replace(/[.:]$/, '') : '', text, ...questionParts(text, tm?.[1]) };
    });
    const known = questions.length ? questions.map((q) => q.n) : null;
    const positions = positionBlocks(s.Positions).map((ls) => position(ls, questions));
    const decisions = blocks(s.Decisions).map((ls) => {
      const body = joined(ls);
      const d = DATE.exec(body);
      const calls = callIds(body);
      // An open user call is listed here, marked open, before it is answered:
      // it asks the owner and decides nothing yet.
      const pending = calls.length > 0 && /(?:^|[\s(:;.,*])open(?=[\s,.;:)*]|$)/i.test(plain(body)) && !/\b(?:closed|answered|superseded|replaced)\b/i.test(body);
      return { date: d ? d[0] : '', time: hhmm(TIME.exec(body)?.[1]), text: body, qs: questionRefs(body), calls, pending, sessions: sessionRefs(body) };
    });
    const landing = blocks(s.Landing).map((ls) => {
      const body = joined(ls);
      return { text: body, prs: prRefs(body), qs: questionRefs(body), merged: /\bmerged\b/i.test(body) && !/\bnot merged\b|\bunmerged\b/i.test(body) };
    });
    const related = blocks(s.Related).map((ls) => {
      const body = ls.map((l, i) => (i ? l.trim() : head(l))).join(' ').trim();
      const m = /\[([^\]]*)\]\(([^)\s]+)\)/.exec(body);
      const id = m ? siblingId(DIR + '/' + m[2].replace(/^\.\//, '')) : '';
      return { id, label: m ? plain(m[1]) : '', href: m ? m[2] : '', note: body.replace(/^\[[^\]]*\]\([^)]*\)\s*:?\s*/, '') };
    });
    const log = blocks(s['Progress log']).map((ls) => logEntry(ls, o.programs || []));
    const at = lastNext(log), next = at < 0 ? null : { ...log[at], at, last: log.at(-1).date || log[at].date };
    const standing = pick(/^Where things stand/);
    return {
      front: k, id: k.id || '', title: k.title || k.id || '', status: k.status || '', goal, intro,
      questions, positions, decisions, landing, related, log, next,
      prior: (s['Prior discussion'] || '').trim(),
      standing: standing ? { heading: standing, body: s[standing].trim() } : null,
      sessions: sessionRefs(t), prs: prRefs(t), calls: callIds(t), research: researchRefs(t),
    };
  }

  // A question's state, from the other sections: landed when a Landing item
  // names it and its pull request merged, decided when a Decision names it,
  // positioned when a position answers it, else open. `merged(pr)` is the
  // caller's live reading of a pull request, true, false or undefined; the
  // Landing item's own "Merged" stands in where it is undefined.
  function questionState(rec, n, merged = () => undefined) {
    // On a closed record, a Landing item that names no question landed them
    // all; on an open one it says nothing about any one question.
    const land = rec.landing.filter((l) => l.qs.includes(n));
    const whole = rec.status === 'closed' ? rec.landing.filter((l) => !l.qs.length && l.prs.length) : [];
    if (whole.some((l) => l.prs.some((p) => merged(p) ?? l.merged))) return 'landed';
    if (land.some((l) => (l.prs.length ? l.prs.some((p) => merged(p) ?? l.merged) : l.merged))) return 'landed';
    if (rec.decisions.some((d) => !d.pending && d.qs.includes(n))) return 'decided';
    if (land.length) return 'building';
    if (rec.positions.some((p) => p.qs.includes(n))) return 'positioned';
    return 'open';
  }

  // Inline Markdown over escaped text: links, bold, code, emphasis. A link to
  // a sibling record (`name-abc123.json` or `.md`) becomes `page` + its id, with
  // data-inq; another relative link resolves against the record's folder on
  // GitHub (`blob`). Nothing in a record can inject markup.
  const escHtml = (x) => window.esc(String(x ?? ''));   // lib/vanilla-bundle.js
  function inline(md, o = {}) {
    const page = o.page || '', blob = o.blob || '';
    const codes = [];
    let h = escHtml(md).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    // A backslash before punctuation is Markdown's escape: the mark stands alone.
    const marks = [];
    h = h.replace(/\\(&(?:quot|#39|amp|lt|gt);|[!-\/:-@[-`{-~])/g, (_, c) => { marks.push(c); return '\u0002' + (marks.length - 1) + '\u0002'; });
    h = h.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      const raw = href.replace(/&amp;/g, '&');
      const sib = /^(?:\.\/)?([\w-]+-[0-9a-z]{6})\.(?:md|json)(#.*)?$/.exec(raw);
      if (sib) return `<a href="${escHtml(page + sib[1])}" data-inq="${sib[1]}" class="link link-primary">${label}</a>`;
      // Any other scheme (javascript:, data:) is not a link.
      if (/^[a-z][\w+.-]*:/i.test(raw) && !/^(?:https?:|mailto:)/i.test(raw)) return label;
      const url = /^(?:https?:|mailto:)/i.test(raw) ? raw : blob ? blob + raw.replace(/^\.\//, '') : raw;
      return `<a href="${escHtml(url)}" target="_blank" rel="noopener" class="link link-primary">${label}</a>`;
    });
    h = h.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,;:]|$)/g, '$1<em>$2</em>')
      .replace(/(^|[\s(])_([^_\s][^_]*?)_(?=[\s).,;:]|$)/g, '$1<em>$2</em>');
    return h.replace(/\u0002(\d+)\u0002/g, (_, i) => marks[+i]).replace(/\u0000(\d+)\u0000/g, (_, i) => `<code class="font-mono text-[0.9em] leading-none">${codes[+i]}</code>`);
  }

  // Block Markdown over inline(): paragraphs, nested lists, tables, quotes,
  // headings and fenced code. Every character of the record passes through
  // inline() or escHtml, so nothing in it can inject markup. A line that opens
  // on a lettered option keeps its own line.
  function markdown(md, o = {}) {
    const lines = String(md ?? '').replace(/\r\n/g, '\n').split('\n'), out = [];
    const il = (t) => inline(t, o);
    const LIST = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
    const cells = (l) => {
      const codes = [];
      return l.trim().replace(/`[^`]*`/g, (c) => { codes.push(c); return '\u0001' + (codes.length - 1) + '\u0001'; })
        .replace(/^\||\|$/g, '').split(/(?<!\\)\|/)
        .map((c) => c.trim().replace(/\\\|/g, '|').replace(/\u0001(\d+)\u0001/g, (_, i) => codes[+i]));
    };
    const isTable = (i) => /\|/.test(lines[i] || '') && /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1] || '') && /\|/.test(lines[i + 1]);
    const starts = (i) => /^\s*(?:```|#{1,6}\s|>|(?:-{3,}|\*{3,})\s*$)/.test(lines[i]) || LIST.test(lines[i]) || isTable(i);
    let i = 0;
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim()) { i++; continue; }
      if (/^\s*```/.test(l)) {
        const buf = [];
        for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) buf.push(lines[i]);
        i++;
        out.push('<pre class="my-2 overflow-x-auto rounded bg-base-200 p-2 font-mono text-xs leading-5">' + escHtml(buf.join('\n')) + '</pre>');
      } else if (/^\s*#{1,6}\s/.test(l)) {
        out.push('<div role="heading" aria-level="' + Math.max(3, /#+/.exec(l)[0].length + 1) + '" class="mt-4 mb-1 font-semibold">' + il(l.replace(/^\s*#+\s+/, '')) + '</div>'); i++;
      } else if (/^\s*(?:-{3,}|\*{3,})\s*$/.test(l)) { out.push('<hr class="my-3 border-base-300">'); i++; }
      else if (isTable(i)) {
        const h = cells(l), rows = [];
        for (i += 2; i < lines.length && /\|/.test(lines[i]) && lines[i].trim(); i++) rows.push(cells(lines[i]));
        const cell = 'min-w-24 border-b border-base-200 py-1.5 pr-4 text-left align-top';
        out.push('<div class="my-2 overflow-x-auto"><table class="w-full border-collapse"><thead><tr>' + h.map((c) => '<th class="' + cell + ' font-semibold">' + il(c) + '</th>').join('')
          + '</tr></thead><tbody>' + rows.map((r) => '<tr>' + h.map((_, k) => '<td class="' + cell + '">' + il(r[k] || '') + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>');
      } else if (/^\s*>/.test(l)) {
        const buf = [];
        for (; i < lines.length && /^\s*>/.test(lines[i]); i++) buf.push(lines[i].replace(/^\s*>\s?/, ''));
        out.push('<blockquote class="my-2 border-l-2 border-base-300 pl-3">' + markdown(buf.join('\n'), o) + '</blockquote>');
      } else if (LIST.test(l)) {
        const [, pad, mark] = LIST.exec(l), num = /\d/.test(mark), items = [];
        while (i < lines.length) {
          const m = LIST.exec(lines[i]);
          if (!m || m[1].length > pad.length + 1 || m[1].length < pad.length || /\d/.test(m[2]) !== num) break;
          const more = [];
          for (i++; i < lines.length; i++) {
            const x = lines[i];
            if (!x.trim()) {
              const nx = lines.slice(i).find((y) => y.trim());
              if (!nx || /^\s*/.exec(nx)[0].length <= pad.length) break;
            } else if (/^\s*/.exec(x)[0].length <= pad.length && (LIST.test(x) || starts(i))) break;
            more.push(x);
          }
          items.push('<li class="my-1">' + markdown(m[3] + (more.length ? '\n' + dedent(more) : ''), { ...o, tight: true }) + '</li>');
          while (i < lines.length && !lines[i].trim() && LIST.test(lines.slice(i).find((y) => y.trim()) || '')) i++;
        }
        out.push(num ? '<ol class="my-1.5 list-decimal pl-6" start="' + parseInt(mark, 10) + '">' + items.join('') + '</ol>' : '<ul class="my-1.5 list-disc pl-5">' + items.join('') + '</ul>');
      } else {
        const buf = [l.trim()];
        for (i++; i < lines.length && lines[i].trim() && !starts(i); i++) buf.push(lines[i].trim());
        const opt = (t) => /^\**\([A-J]\)/.test(t);
        // A line after a finished option is the question's again, not the option's.
        const text = buf.map((b, k) => (!k ? '' : opt(b) || (opt(buf[k - 1]) && /[.?!]$/.test(buf[k - 1])) ? '\u0002' : ' ') + b).join('');
        out.push('<p class="' + (o.tight ? '' : 'my-1.5') + '">' + il(text).replace(/\u0002/g, '<br>') + '</p>');
      }
    }
    return out.join('');
  }

  // A question's state as a colour that carries it (html-style rule 9), for
  // the inquiry page's question cards and the Inquiries list's question
  // panel: open and positioned stay neutral, a decision is the owner's amber,
  // a build under way blue, a landing green. `dot` is the number's circle,
  // `pill` the state's badge. A `quiet` state is written as no word beside a
  // question: the question's text and its positions already show it.
  // Amber is kept for what waits on the owner, so no state is drawn in it.
  // A record's status as every view draws it, an icon in its colour. `draft`
  // stays mapped only as a display fallback for historical records.
  const STATUS_MARK = {
    seed: { icon: 'ph-grains', cls: 'text-success', label: 'Seed' },
    draft: { icon: 'ph-paper-plane-tilt', cls: 'text-info', label: 'Draft' },
    open: { icon: 'ph-circle-dashed', cls: 'text-base-content/60', label: 'Open' },
    closed: { icon: 'ph-check-circle', cls: 'text-success', label: 'Closed' },
    dropped: { icon: 'ph-x-circle', cls: 'text-base-content/40', label: 'Dropped' },
  };
  const markOf = (status) => STATUS_MARK[status] || { icon: 'ph-circle', cls: 'text-base-content/40', label: status || 'No status' };
  const QSTATE = {
    open: { label: 'open', quiet: true, mark: 'border-base-content/40', dot: 'border-base-content/30 text-base-content/60', pill: 'badge-ghost' },
    positioned: { label: 'positioned', quiet: true, mark: 'border-base-content/40 bg-base-content/40', dot: 'border-base-content/50 bg-base-200 text-base-content', pill: 'badge-ghost' },
    decided: { label: 'decided', mark: 'border-indigo-500 bg-indigo-500', dot: 'border-indigo-500 bg-indigo-100 text-indigo-800', pill: 'bg-indigo-100 text-indigo-800 border-indigo-300' },
    building: { label: 'building', mark: 'border-sky-400 bg-sky-400', dot: 'border-sky-500 bg-sky-100 text-sky-800', pill: 'bg-sky-100 text-sky-800 border-sky-300' },
    landed: { label: 'landed', mark: 'border-emerald-600 bg-emerald-600', dot: 'border-emerald-600 bg-emerald-600 text-white', pill: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  };

  const stateWord = (st) => st && !st.quiet ? st.label : '';
  const stateBadge = (st) => stateWord(st) ? `<span class="badge badge-sm flex-none border ${st.pill}">${escHtml(st.label)}</span>` : '';

  // The rollup inverted: for each record, the sessions that addressed it.
  function addressed(sessions) {
    const out = {};
    for (const [short, v] of Object.entries(sessions || {})) {
      for (const [id, a] of Object.entries(v?.inquiries || {})) {
        if (!a || typeof a !== 'object') continue;
        (out[id] ||= []).push({ short, first: String(a.first || ''), last: String(a.last || a.first || ''), how: a.how === 'named' ? 'named' : 'read' });
      }
    }
    for (const list of Object.values(out)) list.sort((a, b) => b.last.localeCompare(a.last) || a.short.localeCompare(b.short));
    return out;
  }

  // AN OPEN RECORD AS A WORKTHREAD, for the floor panel's Threads tab
  // (workthreads-15tb14, position A: a workthread is an open inquiry). The
  // date and time of its last Progress log item are `at` (an ISO time, '' where
  // the item has no date), and `next` is the record's Next as read() finds it,
  // as plain text.
  // -> { id, title, program, at, next } for an open record, else null.
  function thread(name, text, dir = DIR) {
    const r = parse(name, text, dir);
    if (!r || r.status !== 'open') return null;
    const log = data(text) ? read(text).log : blocks(sections(text)['Progress log']).map((ls) => logEntry(ls, [])), last = log.at(-1);
    return { id: r.id, title: r.title, program: r.program,
             at: last?.date ? last.date + 'T' + (last.time || '00:00') + ':00Z' : '', next: plain(log[lastNext(log)]?.next).replace(/\s+/g, ' ') };
  }
  // THE WORKTHREADS LIST AS THREADS ROWS (workthreads-15tb14, position D):
  // sessions/workthreads/current.json, which web-tools-private's
  // sessions/tools/workthreads.py writes to the background branch. One row a
  // workthread, most recent activity first:
  // { id, title, goal, state, at, next, waitsOn, waiting, milestones, inquiry, inquiries,
  //   prs: [{ ref, n, url, merged }], sessions, href, finished }. `milestones` is a count,
  // `sessions` the short session ids that took part, latest first,
  // `inquiry` the first linked record's id or '', `inquiries` every one's, and `href` where a tap on
  // the title goes: the inquiry page when there is a record, else the newest
  // pull request, else the page of the session most recently active on it
  // (`sessions` lists the latest first), else ''. `finished` is true of a landed
  // workthread with no activity for 3 days and of any with none for 14: the file
  // keeps every workthread, so a reader sets those aside. A malformed file gives [].
  const WORKTHREADS = 'sessions/workthreads/current.json';
  function workthreads(doc, now = Date.now()) {
    const list = Array.isArray(doc?.workthreads) ? doc.workthreads : [];
    return list.filter(w => w && w.id && w.title).map(w => {
      const prs = (Array.isArray(w.prs) ? w.prs : []).map(p => ({
        ref: String(p.ref || ''), n: String(p.ref || '').split('#').pop(), url: p.url || '', merged: !!p.merged }))
        .filter(p => p.url).sort((a, b) => Number(b.n) - Number(a.n));
      const inquiry = (Array.isArray(w.inquiries) && w.inquiries[0]) || '';
      const idle = (now - Date.parse(w.last_activity)) / 864e5;
      return {
        finished: idle >= (w.state === 'landed' ? 3 : 14),
        id: w.id, title: w.title, goal: w.goal || '', state: w.state || '', at: w.last_activity || '', next: w.next || '',
        waitsOn: w.waits_on && w.waits_on !== 'none' ? w.waits_on : '', waiting: w.waiting || '',
        milestones: Array.isArray(w.milestones) ? w.milestones.length : 0, inquiry, inquiries: Array.isArray(w.inquiries) ? w.inquiries.map(String) : [], prs,
        sessions: Array.isArray(w.sessions) ? w.sessions.map(String) : [],
        href: inquiry ? 'pages/inquiry.html#id=' + inquiry : prs[0]?.url
          || (Array.isArray(w.sessions) && w.sessions[0] ? 'pages/session.html#id=' + w.sessions[0] : ''),
      };
    }).sort((x, y) => (y.at || '').localeCompare(x.at || ''));
  }
  window.InquiryRecords = { questionParts, DIR, WORKTHREADS, workthreads, list, get, readAll, STATUS, markOf, QSTATE, stateWord, stateBadge, data, front, sections, parse, byAction, acted, statusRank, subject, siblingId, callIds, researchRefs, studies,
    read, addressed, sessions, thread, questionState, questionRefs, sessionRefs, prRefs, actors, picks, inline, markdown, plain };
})();
