// kits/record-models.js: what each kind of record in the estate is, apart from any page that shows it (window.RecordModels).
// A page's data model (kits/view-declarations.js) lists the files a page reads.
// A record's model states what one record holds and which other records it is
// tied to, so every page that shows the record can use one statement.
//
//   RecordModels.KINDS          { kind: model }
//   RecordModels.of(kind, rec, back) -> the model with its counts for one record,
//                                as the FAB's Data tab draws it; `back` is the
//                                record's backlinks, or null before they are read
//
// A model: { name, key, parts, links }. A part belongs to the record and goes
// with it. A link names another record by that record's own key: `to` what it
// points to, `by` the key, `kept` 'field' where the record has a field for it
// and 'text' where it is found in the prose. What points at the record is not
// kept in it: it is derived from the other records' links
// (state/connected-web/backlinks in web-tools-private).
(() => {
  const KINDS = {
    inquiry: {
      name: 'An inquiry', key: 'id',
      parts: [
        { name: 'Goal and background', has: 'goal, introduction, prior discussion', n: () => null },
        { name: 'Questions', has: 'title, text, options, how it gets answered', n: (r) => r.questions.length },
        { name: 'Positions', has: 'author, date, an answer for each question it takes up', n: (r) => r.positions.length },
        { name: 'Decisions', has: 'date, text, the questions it settles', n: (r) => r.decisions.length },
        { name: 'Landing', has: 'what was built, the questions it carries out', n: (r) => r.landing.length },
        { name: 'Log', has: 'date, author, text, the next step and who takes it', n: (r) => r.log.length },
      ],
      links: [
        { to: 'Program', by: 'name', kept: 'field', n: (r) => (r.front.program ? 1 : 0) },
        { to: 'Related inquiries', by: 'inquiry id', kept: 'field', n: (r) => r.related.filter((x) => x.id).length },
        { to: 'Sessions', by: 'session id', kept: 'text', n: (r) => r.sessions.length },
        { to: 'Pull requests', by: 'repository and number', kept: 'text', n: (r) => r.prs.length },
        { to: 'User calls', by: 'call id', kept: 'text', n: (r) => r.calls.length },
        { to: 'Research files', by: 'repository and path', kept: 'text', n: (r) => r.research.length },
      ],
    },
  };
  const FROM = { inquiry: 'Inquiries', 'user-call': 'User calls', find: 'Finds', note: 'Notes', 'file:md': 'Documents' };
  function of(kind, rec, back = null) {
    const m = KINDS[kind];
    if (!m || !rec) return null;
    const from = new Map();
    for (const b of back || []) { const k = FROM[b.k] || 'Other records'; from.set(k, (from.get(k) || new Set()).add(b.s)); }
    const count = (xs) => xs.map(({ n, ...x }) => ({ ...x, n: n(rec) }));
    return { name: m.name, key: m.key, id: rec.id, parts: count(m.parts), links: count(m.links),
             from: back && [...from].map(([of, s]) => ({ of, n: s.size })).sort((a, b) => b.n - a.n) };
  }
  window.RecordModels = { KINDS, of };
})();
