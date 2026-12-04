// kits/inquiry-records.js: the inquiry records in tracker/inquiries/, one Markdown file a record, read
// as rows, for the app's Inquiries view (alpineComponents/inquiries.js).
//
// An inquiry is a tracker record (docs/TRACKER.md, "Inquiries"): front matter
// between `---` lines, then sections. The front matter is read the way
// node/test/tracker-inquiries.test.mjs reads it: one `key: value` a line, the
// value trimmed, nothing nested. The sections are the `## ` headings.
//
//   InquiryRecords.DIR                 'tracker/inquiries'
//   InquiryRecords.front(text)         -> { key: value } or null
//   InquiryRecords.sections(text)      -> { heading: body } for each `## ` heading
//   InquiryRecords.parse(name, text)   -> a row (below), or null for a file
//                                         that is not a record
//   InquiryRecords.order(rows)         -> [{ status, rows }]
//                                         drafts first, then open, closed, dropped;
//                                         programs by name, the record-less last
//   InquiryRecords.byAction(rows)      -> the rows by latest action, most recent
//                                         first, as order() sorts inside a status
//   InquiryRecords.statusRank(status)  -> a status's place in STATUS, unknown last
//   InquiryRecords.subject(value)      -> { kind, target, label } for a `subject:`
//                                         value such as view:calls or
//                                         page:pages/turn.html, or null
//   InquiryRecords.siblingId(path)     -> the inquiry id a repository path names,
//                                         or '' when it is not a record's file
//   InquiryRecords.callIds(text)       -> the user call ids a record's text links,
//                                         sorted: user-call.html#src=…user-calls/<id>.json
//                                         and session.html#id=<short>&user-call=<slug>
//
// A row: { id, name, file, title, status, lead, program, initiative, origin,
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
  const DIR = 'tracker/inquiries';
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
    for (const m of t.matchAll(/user-call\.html#src=[^)\s]*?user-calls\/([\w.-]+?)\.json/g)) out.add(m[1]);
    for (const m of t.matchAll(/session\.html#id=([0-9a-f]{8})[^)\s]*?[&?]user-call=([\w-]+)/g)) out.add(m[1] + '-' + m[2]);
    return [...out].sort();
  }

  function parse(name, text) {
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
      file: DIR + '/' + name, title: k.title || k.id,
      status: STATUS.includes(k.status) ? k.status : (k.status || ''),
      lead: k.lead || '', program: k.program || '', initiative: k.initiative || '',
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
    const m = new RegExp('^' + DIR + '/([^/]+)\\.md$').exec(String(path || ''));
    return m ? m[1] : '';
  };

  window.InquiryRecords = { DIR, STATUS, front, sections, parse, order, byAction, statusRank, subject, siblingId, callIds };
})();
