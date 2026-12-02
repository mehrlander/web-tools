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
//   InquiryRecords.order(rows)         -> [{ status, programs: [{ program, rows }] }]
//                                         drafts first, then open, closed, dropped;
//                                         programs by name, the record-less last
//   InquiryRecords.siblingId(path)     -> the inquiry id a repository path names,
//                                         or '' when it is not a record's file
//   InquiryRecords.callIds(text)       -> the user call ids a record's text links,
//                                         sorted: user-call.html#src=…user-calls/<id>.json
//                                         and session.html#id=<short>&user-call=<slug>
//
// A row: { id, name, file, title, status, lead, program, initiative, origin,
// opened, closed, branch, questions, latest: { date, line } | null, calls }.
// `name` is the record's `name:` key, else its id without the six-character
// suffix, hyphens read as spaces. `calls` is callIds() of the record's text.
// A row's `waiting`, set by the view, lists the linked calls still open; the
// order puts those rows first inside their program.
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
      questions: q === undefined ? null : items(q).length, latest, calls: callIds(text),
    };
  }

  function order(rows) {
    const rank = (st) => { const i = STATUS.indexOf(st); return i < 0 ? STATUS.length : i; };
    const statuses = [...new Set(rows.map((r) => r.status))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    return statuses.map((status) => {
      const mine = rows.filter((r) => r.status === status);
      const programs = [...new Set(mine.map((r) => r.program))]
        .sort((a, b) => (!a) - (!b) || a.localeCompare(b));
      return { status, programs: programs.map((program) => ({
        program,
        rows: mine.filter((r) => r.program === program)
          .sort((a, b) => (!a.waiting?.length) - (!b.waiting?.length)
            || (b.opened || '').localeCompare(a.opened || '') || a.title.localeCompare(b.title)),
      })) };
    });
  }

  const siblingId = (path) => {
    const m = new RegExp('^' + DIR + '/([^/]+)\\.md$').exec(String(path || ''));
    return m ? m[1] : '';
  };

  window.InquiryRecords = { DIR, STATUS, front, sections, parse, order, siblingId, callIds };
})();
