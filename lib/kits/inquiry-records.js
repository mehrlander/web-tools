// kits/inquiry-records.js: the inquiry records in inquiries/, one Markdown file a record, read
// as rows, for the app's Inquiries view (alpineComponents/inquiries.js).
//
// An inquiry is a tracker record (skills/inquiries/SKILL.md): front matter
// between `---` lines, then sections. The front matter is read the way
// node/test/tracker-inquiries.test.mjs reads it: one `key: value` a line, the
// value trimmed, nothing nested. The sections are the `## ` headings.
//
//   InquiryRecords.DIR                 'inquiries'
//   InquiryRecords.OLD_DIR             'tracker/inquiries', where records lived
//                                         until 2026-12-09
//   InquiryRecords.list(gh, opt)       -> { dir, entries }: DIR's listing, else
//                                         OLD_DIR's when the store has no DIR
//   InquiryRecords.get(gh, id, opt)    -> { path, text } of <id>.md in DIR, else
//                                         in OLD_DIR
//   InquiryRecords.front(text)         -> { key: value } or null
//   InquiryRecords.sections(text)      -> { heading: body } for each `## ` heading
//   InquiryRecords.parse(name, text, dir) -> a row (below), or null for a file;
//                                         dir the folder it came from, DIR by default
//                                         that is not a record
//   InquiryRecords.order(rows)         -> [{ status, rows }]
//                                         drafts first, then open, closed, dropped;
//                                         programs by name, the record-less last
//   InquiryRecords.byAction(rows)      -> the rows by latest action, most recent
//                                         first, as order() sorts inside a status
//   InquiryRecords.statusRank(status)  -> a status's place in STATUS, unknown last
//   InquiryRecords.QSTATE              { state: { label, dot, pill } }, a question
//                                         state's colours (questionState's states)
//   InquiryRecords.subject(value)      -> { kind, target, label } for a `subject:`
//                                         value such as view:calls or
//                                         page:pages/turn.html, or null
//   InquiryRecords.siblingId(path)     -> the inquiry id a repository path names,
//                                         or '' when it is not a record's file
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
//   InquiryRecords.addressed(sessions) -> { record id: [{ short, first, last, how }] },
//                                         last addressed first, from the topics
//                                         rollup's sessions (state/session-topics.json),
//                                         each entry's `inquiries` field: the records
//                                         Gemini's session-level reading found it
//                                         addressing, `how` 'named' or 'read'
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
  const OLD_DIR = 'tracker/inquiries';
  const missing = (e) => /404|Not Found/.test(String(e?.message || e));

  // The store's folder, read where it is now and else where it was. Only a
  // missing file falls back; any other failure is the caller's to report.
  async function list(gh, opt) {
    try { return { dir: DIR, entries: await gh.ls(DIR, opt) }; }
    catch (e) { if (!missing(e)) throw e; return { dir: OLD_DIR, entries: await gh.ls(OLD_DIR, opt) }; }
  }
  async function get(gh, id, opt) {
    try { const path = DIR + '/' + id + '.md'; return { path, text: (await gh.get(path, opt)).text }; }
    catch (e) { if (!missing(e)) throw e; const path = OLD_DIR + '/' + id + '.md'; return { path, text: (await gh.get(path, opt)).text }; }
  }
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
  // -> { dir, records: [{ name, text }] }
  const STORE_DB = 'web-tools-inquiry-records';
  const all = new Map();
  function readAll(gh, { fresh = false, store } = {}) {
    const key = gh.repo;
    if (!fresh && all.has(key)) return all.get(key);
    const read = async () => {
      let dir = DIR, tree;
      try { tree = await gh.req('git/trees/main:' + DIR, window.GH.FRESH); }
      catch (e) { if (!missing(e)) throw e; dir = OLD_DIR; tree = await gh.req('git/trees/main:' + OLD_DIR, window.GH.FRESH); }
      const files = (tree?.tree || []).filter((e) => e.type === 'blob' && /\.md$/.test(e.path));
      const st = store || window.UserCalls?.shaStore?.(STORE_DB) || null;
      let have = new Map();
      try { if (st) have = await st.getMany(files.map((f) => f.sha)); } catch {}
      const fetched = [];
      const records = await Promise.all(files.map(async (f) => {
        let text = have.get(f.sha);
        if (typeof text !== 'string') {
          try { text = new TextDecoder().decode(await gh._blobBytes(f.sha)); fetched.push([f.sha, text]); }
          catch { return null; }   // one unreadable record is not the list failing
        }
        return { name: f.path, text };
      }));
      try { if (st && fetched.length) await st.putMany(fetched); } catch {}
      try { if (st) await st.keep(new Set(files.map((f) => f.sha))); } catch {}
      return { dir, records: records.filter(Boolean) };
    };
    // A failed read is forgotten inside it, not by a .catch on its promise:
    // a second reaction ends V8's async stack there, so a job (gh-boot.js,
    // the job ledger) awaiting the records lost every blob read they made.
    const p = (async () => {
      try { return await read(); } catch (e) { all.delete(key); throw e; }
    })();
    all.set(key, p);
    return p;
  }
  const STATUS = ['draft', 'open', 'closed', 'dropped'];

  function front(text) {
    const m = String(text ?? '').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n/);
    if (!m) return null;
    return Object.fromEntries(m[1].split('\n').filter((l) => l.includes(':'))
      .map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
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

  function parse(name, text, dir = DIR) {
    const k = front(text);
    if (!k || !k.id) return null;
    const s = sections(text);
    const log = items(s['Progress log']).at(-1);
    let latest = null;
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
      questions: q === undefined ? null : items(q).length, latest, calls: callIds(text),
    };
  }

  const acted = (r) => r.latest?.date || r.closed || r.opened || '';
  const byAction = (rows) => [...rows].sort((a, b) => acted(b).localeCompare(acted(a))
    || (b.opened || '').localeCompare(a.opened || '') || a.title.localeCompare(b.title));
  const statusRank = (st) => { const i = STATUS.indexOf(st); return i < 0 ? STATUS.length : i; };

  function order(rows) {
    const statuses = [...new Set(rows.map((r) => r.status))].sort((a, b) => statusRank(a) - statusRank(b) || a.localeCompare(b));
    return statuses.map((status) => ({ status, rows: byAction(rows.filter((r) => r.status === status)) }));
  }

  // A `subject:` value: `view:<name>` (an app view) or `page:<path>` (a page
  // file). The label is the view's name, or the page's file name less .html.
  function subject(value) {
    const m = /^(view|page):(\S+)$/.exec(String(value || '').trim());
    if (!m) return null;
    const label = m[1] === 'page' ? m[2].split('/').pop().replace(/\.html$/, '') : m[2];
    return { kind: m[1], target: m[2], label };
  }

  const siblingId = (path) => {
    const m = /^(?:tracker\/)?inquiries\/([^/]+)\.md$/.exec(String(path || ''));
    return m ? m[1] : '';
  };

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
      else if (out.length && (line.trim() === '' || /^\s/.test(line))) out.at(-1).push(line);
      else if (out.length && line.trim()) out.at(-1).push(line);
    }
    return out.map((ls) => { while (ls.length && !ls.at(-1).trim()) ls.pop(); return ls; });
  };
  const head = (line) => String(line).replace(/^(?:[-*]|\d+\.)\s+/, '');
  const DATE = /\d{4}-\d{2}-\d{2}/;
  const TIME = /\b(\d{1,2}:\d{2})Z\b/;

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
    for (const m of t.matchAll(/(?:^|[\s(`[])(?:([\w.-]+)\/)?([\w.-]+)#(\d+)\b/g)) {
      if (/^(?:issue|pr|pull)$/i.test(m[2])) continue;
      add((m[1] || 'mehrlander') + '/' + m[2], m[3]);
    }
    return [...out.values()];
  }

  // The actors a Next names, in the order they appear: the owner, a program
  // by its standing session ("the Sessions standing session", "the Search
  // session"), the record's lead, a worker or helper, a session by link.
  // `kind` is owner | program | lead | worker | session; a program carries
  // its `label` as written. `labels`, the programs' labels, also lets a
  // program be named bare ("then Content merges it").
  function actors(text, labels = []) {
    const t = String(text || ''), hits = [];
    const at = (i, a) => hits.push({ i, ...a });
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

  // A position's answers by question number: its numbered sub-items, else
  // the "1 (A). 2: …" run written inline after its first sentence.
  function answersOf(lines) {
    const answers = {}, rest = [];
    let cur = null;
    for (const line of lines.slice(1)) {
      const m = /^\s+(\d{1,2})\.\s+(.*)$/.exec(line);
      if (m) { cur = +m[1]; answers[cur] = m[2]; }
      else if (cur && line.trim()) answers[cur] += ' ' + line.trim();
      else if (line.trim()) rest.push(line.trim());
    }
    if (!Object.keys(answers).length) {
      const first = head(lines[0]);
      const runs = [...first.matchAll(/(?:^|[.;:]\s+)(\d{1,2})(?::\s+|\s+(?=\())/g)];
      if (runs.length >= 2) {
        runs.forEach((m, k) => {
          const from = m.index + m[0].length, to = k + 1 < runs.length ? runs[k + 1].index + 1 : first.length;
          answers[+m[1]] = first.slice(from, to).trim();
        });
      }
    }
    return { answers, rest };
  }

  // A position's first line: "**Who (lead, [link]), date.** text" or
  // "Who ([link]), date: text". `who` is the label before the date.
  function position(lines) {
    const first = head(lines[0]);
    const d = /(\d{4}-\d{2}-\d{2})(?:[ ,]+(\d{1,2}:\d{2})Z\b)?/.exec(first);
    const lead = plain(d ? first.slice(0, d.index) : first.split(/[.:]\s/)[0]).replace(/[\s,(*]+$/, '').replace(/^\*+/, '').trim();
    const who = (lead.replace(/\s*\(.*$/, '').trim() || lead).replace(/^The\s+/, '');
    const { answers, rest } = answersOf(lines);
    let intro = d ? first.slice(d.index + d[0].length) : first;
    intro = intro.replace(/^[^.:*]*?(?:\.\*\*|\*\*\.|:|\.)\s*/, '');
    if (Object.keys(answers).length && !/^\s+\d/.test(lines[1] || '')) {
      const cut = /(?:^|[.;:]\s+)\d{1,2}(?::\s+|\s+\()/.exec(intro);
      intro = cut ? intro.slice(0, cut.index + (cut[0].match(/^[.;:]/) ? 1 : 0)) : intro;
    }
    const all = lines.join('\n');
    // A position written as prose answers the questions it names.
    const qs = Object.keys(answers).length ? Object.keys(answers).map(Number) : questionRefs(all);
    return { qs, who, date: d ? d[1] : '', time: d?.[2] || '', intro: [intro.trim(), ...rest].filter(Boolean).join(' '),
             answers, sessions: sessionRefs(all), text: all };
  }

  // A Progress log entry: its date (and an hh:mmZ time where written), its
  // text, and the Next it ends on. A Next of "unchanged" or "as above" is
  // marked `same`, so the page carries the last real one forward.
  function logEntry(lines, labels) {
    const t = lines.map((l, i) => (i ? l.trim() : head(l))).join(' ').trim();
    const m = /^(\d{4}-\d{2}-\d{2})(?:[ T,]+(\d{1,2}:\d{2})Z?)?\s*:?\s*(.*)$/s.exec(t);
    const date = m ? m[1] : '', time = m?.[2] || '', body = m ? m[3] : t;
    const nx = /\bNext:\s*(.*)$/s.exec(body);
    const next = nx ? nx[1].trim() : '';
    return { date, time, text: nx ? body.slice(0, nx.index).trim() : body, next, same: /^(?:unchanged|as above|the same)\b/i.test(next),
             actors: next ? actors(next, labels) : [], sessions: sessionRefs(body), prs: prRefs(body), qs: questionRefs(body) };
  }

  // `o.programs`: the programs' labels, for actors().
  function read(text, o = {}) {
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
      return { n: m ? +m[1] : i + 1, title: tm ? tm[1].replace(/[.:]$/, '') : '', text: tm ? tm[2].trim() : body };
    });
    const positions = blocks(s.Positions).map(position);
    const decisions = blocks(s.Decisions).map((ls) => {
      const body = ls.map((l, i) => (i ? l.trim() : head(l))).join(' ').trim();
      const d = DATE.exec(body);
      return { date: d ? d[0] : '', time: (TIME.exec(body) || [])[1] || '', text: body, qs: questionRefs(body), calls: callIds(body), sessions: sessionRefs(body) };
    });
    const landing = blocks(s.Landing).map((ls) => {
      const body = ls.map((l, i) => (i ? l.trim() : head(l))).join(' ').trim();
      return { text: body, prs: prRefs(body), qs: questionRefs(body), merged: /\bmerged\b/i.test(body) && !/\bnot merged\b|\bunmerged\b/i.test(body) };
    });
    const related = blocks(s.Related).map((ls) => {
      const body = ls.map((l, i) => (i ? l.trim() : head(l))).join(' ').trim();
      const m = /\[([^\]]*)\]\(([^)\s]+)\)/.exec(body);
      const id = m ? siblingId(DIR + '/' + m[2].replace(/^\.\//, '')) : '';
      return { id, label: m ? plain(m[1]) : '', href: m ? m[2] : '', note: body.replace(/^\[[^\]]*\]\([^)]*\)\s*:?\s*/, '') };
    });
    const log = blocks(s['Progress log']).map((ls) => logEntry(ls, o.programs || []));
    let next = null;
    for (let i = log.length - 1; i >= 0 && !next; i--) if (log[i].next && !log[i].same) next = { ...log[i], at: i, last: log.at(-1)?.date || log[i].date };
    const standing = pick(/^Where things stand/);
    return {
      front: k, id: k.id || '', title: k.title || k.id || '', status: k.status || '', goal, intro,
      questions, positions, decisions, landing, related, log, next,
      prior: blocks(s['Prior discussion']).map((ls) => ls.map((l, i) => (i ? l.trim() : head(l))).join(' ').trim()),
      standing: standing ? { heading: standing, body: s[standing].trim() } : null,
      sessions: sessionRefs(t), prs: prRefs(t), calls: callIds(t),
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
    if (rec.decisions.some((d) => d.qs.includes(n))) return 'decided';
    if (land.length) return 'building';
    if (rec.positions.some((p) => p.qs.includes(n))) return 'positioned';
    return 'open';
  }

  // Inline Markdown over escaped text: links, bold, code, emphasis. A link to
  // a sibling record (`name-abc123.md`) becomes `page` + its id, with
  // data-inq; another relative link resolves against the record's folder on
  // GitHub (`blob`). Nothing in a record can inject markup.
  const escHtml = (x) => window.esc(String(x ?? ''));   // lib/vanilla-bundle.js
  function inline(md, o = {}) {
    const page = o.page || '', blob = o.blob || '';
    const codes = [];
    let h = escHtml(md).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    h = h.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      const raw = href.replace(/&amp;/g, '&');
      const sib = /^(?:\.\/)?([\w-]+-[0-9a-z]{6})\.md(#.*)?$/.exec(raw);
      if (sib) return `<a href="${escHtml(page + sib[1])}" data-inq="${sib[1]}" class="link link-primary">${label}</a>`;
      const url = /^(?:https?:|mailto:)/.test(raw) ? raw : blob ? blob + raw.replace(/^\.\//, '') : raw;
      return `<a href="${escHtml(url)}" target="_blank" rel="noopener" class="link link-primary">${label}</a>`;
    });
    h = h.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,;:]|$)/g, '$1<em>$2</em>')
      .replace(/(^|[\s(])_([^_\s][^_]*?)_(?=[\s).,;:]|$)/g, '$1<em>$2</em>');
    return h.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code class="font-mono text-[0.9em]">${codes[+i]}</code>`);
  }

  // A question's state as a colour that carries it (html-style rule 9), for
  // the inquiry page's question cards and the Inquiries list's question
  // panel: open and positioned stay neutral, a decision is the owner's amber,
  // a build under way blue, a landing green. `dot` is the number's circle,
  // `pill` the state's badge.
  const QSTATE = {
    open: { label: 'open', dot: 'border-base-content/30 text-base-content/60', pill: 'badge-ghost' },
    positioned: { label: 'positioned', dot: 'border-base-content/50 bg-base-200 text-base-content', pill: 'badge-ghost' },
    decided: { label: 'decided', dot: 'border-amber-500 bg-amber-100 text-amber-800', pill: 'bg-amber-100 text-amber-800 border-amber-300' },
    building: { label: 'building', dot: 'border-sky-500 bg-sky-100 text-sky-800', pill: 'bg-sky-100 text-sky-800 border-sky-300' },
    landed: { label: 'landed', dot: 'border-emerald-600 bg-emerald-600 text-white', pill: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  };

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
  // last Progress log item whole, continuation lines included: its leading
  // `YYYY-MM-DD[ HH:MMZ]` is `at` (an ISO time, '' when the item has no date),
  // and the text after its last `Next:` is `next`, as plain text.
  // -> { id, title, program, at, next } for an open record, else null.
  function thread(name, text, dir = DIR) {
    const r = parse(name, text, dir);
    if (!r || r.status !== 'open') return null;
    const log = items(sections(text)['Progress log']).at(-1);
    const entry = log ? log.join(' ') : '';
    const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})Z?)?/.exec(entry);
    const at = m ? m[1] + 'T' + (m[2] || '00:00') + ':00Z' : '';
    const n = entry.lastIndexOf('Next:');
    return { id: r.id, title: r.title, program: r.program, at, next: n < 0 ? '' : plain(entry.slice(n + 5).trim()) };
  }
  // THE WORKTHREADS LIST AS THREADS ROWS (workthreads-15tb14, position D):
  // sessions/workthreads/current.json, which web-tools-private's
  // sessions/tools/workthreads.py writes to the background branch. One row a
  // workthread, most recent activity first:
  // { id, title, state, at, next, waitsOn, waiting, milestones, inquiry,
  //   prs: [{ ref, n, url, merged }], sessions, href }. `milestones` is a count,
  // `sessions` the short session ids that took part, latest first,
  // `inquiry` the first linked record's id or '', and `href` where a tap on
  // the title goes: the inquiry page when there is a record, else the newest
  // pull request, else the page of the session most recently active on it
  // (`sessions` lists the latest first), else ''. A malformed file gives [].
  const WORKTHREADS = 'sessions/workthreads/current.json';
  function workthreads(doc) {
    const list = Array.isArray(doc?.workthreads) ? doc.workthreads : [];
    return list.filter(w => w && w.id && w.title).map(w => {
      const prs = (Array.isArray(w.prs) ? w.prs : []).map(p => ({
        ref: String(p.ref || ''), n: String(p.ref || '').split('#').pop(), url: p.url || '', merged: !!p.merged }))
        .filter(p => p.url).sort((a, b) => Number(b.n) - Number(a.n));
      const inquiry = (Array.isArray(w.inquiries) && w.inquiries[0]) || '';
      return {
        id: w.id, title: w.title, state: w.state || '', at: w.last_activity || '', next: w.next || '',
        waitsOn: w.waits_on && w.waits_on !== 'none' ? w.waits_on : '', waiting: w.waiting || '',
        milestones: Array.isArray(w.milestones) ? w.milestones.length : 0, inquiry, prs,
        sessions: Array.isArray(w.sessions) ? w.sessions.map(String) : [],
        href: inquiry ? 'pages/inquiry.html#id=' + inquiry : prs[0]?.url
          || (Array.isArray(w.sessions) && w.sessions[0] ? 'pages/session.html#id=' + w.sessions[0] : ''),
      };
    }).sort((x, y) => (y.at || '').localeCompare(x.at || ''));
  }
  window.InquiryRecords = { DIR, WORKTHREADS, workthreads, OLD_DIR, list, get, readAll, STATUS, QSTATE, front, sections, parse, order, byAction, statusRank, subject, siblingId, callIds,
    read, addressed, thread, questionState, questionRefs, sessionRefs, prRefs, actors, inline, plain };
})();
