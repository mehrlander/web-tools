// crosswalk.js: the session-record crosswalk as rows the Map's Records tab
// draws (lib/alpineComponents/records-map.js). The source is web-tools-private's
// sessions/unified/crosswalk.csv: one row per field of the unified session
// record (session/1), the native path each program keeps it under, and how
// the programs' meanings relate (same, analog, native). The parse is
// window.Csv's (kits/csv.js); this file adds what a row is drawn with.
//
//   Crosswalk.PROGRAMS            the program columns, in table order
//   Crosswalk.RELATIONS           the relation values, in pill order
//   Crosswalk.mark(row, key)      how program `key` names row's field:
//     'same'     the program uses the session/1 path itself
//     'moved'    the same leaf name under a different parent, or the same path
//                joined with underscores (source_items for source.items)
//     'renamed'  a different leaf name
//     'gap'      the program keeps nothing there
//   Crosswalk.rows(text)          the CSV's rows, each with
//     depth   1 for a field inside a row list (a path holding []), else 0
//     part    session, source, usage, counts, or rows for a list of rows the
//             unified README names (LISTS) and the fields inside one
//     cover   the keys of the programs that keep the field, joined by +
//     renamed true when any program's mark is 'renamed'
//     compared true when the relation speaks of two or more programs that
//             keep the field, or is native, a provider's own material,
//             whichever programs keep it
//   Crosswalk.coverLabel(cover)   'All three', 'Codex only', 'Claude + Codex'
//   Crosswalk.PARTS               the parts, in pill order
//
// Loaded by gh.load after kits/csv.js; node/test/crosswalk.test.mjs runs it
// in Node through the same pair.
(function () {
  const PROGRAMS = [
    { k: 'claude_code', n: 'Claude Code', short: 'Claude', i: 'ph-cloud' },
    { k: 'codex', n: 'Codex', short: 'Codex', i: 'ph-code' },
    { k: 'antigravity', n: 'Antigravity', short: 'Antigravity', i: 'ph-planet' },
  ];
  const RELATIONS = ['same', 'analog', 'native'];
  const PARTS = ['session', 'source', 'usage', 'counts', 'rows'];
  // The conversation rows, activity rows and nested transcripts of the README's
  // table; a list with a field of its own in the crosswalk is found by that.
  const LISTS = ['prompts', 'replies', 'thinking', 'injected', 'relayed', 'media', 'calls', 'results', 'responses', 'turns', 'events',
    'harness_attachments', 'forks', 'startup_context', 'startup_delivery', 'unreadable', 'subagents'];
  const leaf = s => String(s || '').replace(/\[\]/g, '').split('.').pop();
  const joined = s => String(s || '').replace(/\[\]/g, '').replace(/\./g, '_');

  function mark(row, key) {
    const n = row[key];
    if (!n) return 'gap';
    if (n === row.unified) return 'same';
    return leaf(n) === leaf(row.unified) || joined(n) === joined(row.unified) ? 'moved' : 'renamed';
  }

  function rows(text) {
    const out = window.Csv.rows(text || '').filter(r => r.unified);
    const lists = new Set([...LISTS, ...out.filter(r => r.unified.includes('[]')).map(r => r.unified.split('[]')[0])]);
    for (const r of out) {
      const head = r.unified.split(/[.[]/)[0];
      r.depth = r.unified.includes('[]') ? 1 : 0;
      r.part = r.unified.includes('.') && !r.depth ? head : (lists.has(head) ? 'rows' : 'session');
      r.cover = PROGRAMS.filter(p => r[p.k]).map(p => p.k).join('+');
      r.renamed = PROGRAMS.some(p => mark(r, p.k) === 'renamed');
      r.compared = r.relation === 'native' || r.cover.includes('+');
    }
    return out;
  }

  function coverLabel(cover) {
    const ks = String(cover || '').split('+').filter(Boolean);
    const short = k => PROGRAMS.find(p => p.k === k)?.short || k;
    if (!ks.length) return 'None';
    if (ks.length === PROGRAMS.length) return 'All three';
    return ks.length === 1 ? short(ks[0]) + ' only' : ks.map(short).join(' + ');
  }

  window.Crosswalk = { PROGRAMS, RELATIONS, PARTS, leaf, mark, rows, coverLabel };
})();
