// kits/headlines.js — what newly works, one line per capability, by program.
//
// Inquiry reflect-progress-qskjlm, questions 6 and 7: a headline layer over
// the progress digests, from merged work only, grouped by program. The lines
// live in the registry repository (default mehrlander/web-tools-private) as
// progress/headlines/<YYYY-Www>.json, one file per ISO week, written beside
// the digests in progress/daily and progress/weekly:
//
//   { schema: 'progress-headlines/1', week, from, to, tz, written, by, note,
//     headlines: [{ id, program, date, line, prs: ['owner/repo#n'], look? }] }
//
// `id` is a slug unique within its week; `line` is one plain sentence, with
// `code` spans for addresses; `date` is the newest merge it reports, in the
// owner's time zone; `look` an optional address that shows the capability.
//
// Acknowledgement uses the New badge's review store (kits/new-material.js,
// reviews/new-material.json in the registry), so phone and desktop share
// one record. A headline's key there is `headline <week>/<id>`, which no
// New badge row (`<owner/repo#n> <unit>`) can take.
//
//   load({ gh, weeks })   the newest `weeks` week files, flattened: each
//                         headline with its `week` and `key`
//   open(list, reviewed)  the headlines not yet acknowledged
//   byProgram(list)       [{ program, label, rows }], programs in PROGRAMS
//                         order and then by name, rows newest first
//   check(doc)            the problems in one week file, [] when sound
//
// Pure apart from load(): no DOM, no Alpine. Attaches window.Headlines,
// loaded via gh.load('kits/headlines.js').
(() => {
  const DIR = 'progress/headlines';
  const SCHEMA = 'progress-headlines/1';
  // The order programs are listed in; any other program follows, by name.
  const PROGRAMS = ['content', 'sessions', 'alignment', 'testing', 'discovery', 'domain'];

  const keyOf = h => 'headline ' + h.week + '/' + h.id;
  const label = p => String(p || 'other').replace(/^./, c => c.toUpperCase());

  function flatten(docs) {
    const out = [];
    for (const d of docs || []) for (const h of (d && d.headlines) || []) {
      const row = { ...h, week: d.week, from: d.from, to: d.to, prs: h.prs || [] };
      row.key = keyOf(row);
      out.push(row);
    }
    return out;
  }

  function open(list, reviewed) {
    const done = reviewed || {};
    return (list || []).filter(h => !done[h.key]);
  }

  function byProgram(list) {
    const at = new Map();
    for (const h of list || []) {
      const p = h.program || 'other';
      if (!at.has(p)) at.set(p, []);
      at.get(p).push(h);
    }
    const rank = p => { const i = PROGRAMS.indexOf(p); return i < 0 ? PROGRAMS.length : i; };
    return [...at.keys()]
      .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
      .map(p => ({ program: p, label: label(p),
        rows: at.get(p).slice().sort((a, b) => String(b.date).localeCompare(String(a.date))) }));
  }

  // `owner/repo#n` → { repo, n, url }, the address from kits/repo-address.js.
  function pull(pr) {
    const m = String(pr || '').match(/^([\w.-]+\/[\w.-]+)#(\d+)$/);
    return m ? { repo: m[1], n: +m[2], url: window.RepoAddress ? window.RepoAddress.github.pull(m[1], m[2]) : '' } : null;
  }
  // A pull request's short label: `#n` in web-tools, `private#n` in the registry.
  function prLabel(pr) {
    const p = pull(pr);
    if (!p) return String(pr || '');
    const name = p.repo.split('/')[1];
    return (name === 'web-tools' ? '' : name.replace(/^web-tools-/, '')) + '#' + p.n;
  }

  // The line as HTML: escaped by the ambient window.esc, with `code` spans
  // drawn as code.
  const lineHtml = s => window.esc(String(s ?? '')).replace(/`([^`]+)`/g, '<code>$1</code>');

  function check(doc) {
    const bad = [];
    if (!doc || doc.schema !== SCHEMA) bad.push('schema is not ' + SCHEMA);
    if (!/^\d{4}-W\d{2}$/.test(doc?.week || '')) bad.push('week is not YYYY-Www');
    for (const k of ['from', 'to']) if (!/^\d{4}-\d{2}-\d{2}$/.test(doc?.[k] || '')) bad.push(k + ' is not a date');
    if (!Array.isArray(doc?.headlines)) { bad.push('headlines is not a list'); return bad; }
    const seen = new Set();
    for (const h of doc.headlines) {
      const id = h?.id || '(no id)';
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(h?.id || '')) bad.push(id + ': id is not a slug');
      if (seen.has(id)) bad.push(id + ': duplicate id');
      seen.add(id);
      if (!/^[a-z][a-z0-9-]*$/.test(h?.program || '')) bad.push(id + ': program is not a key');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(h?.date || '')) bad.push(id + ': date is not a date');
      else if (doc.from && doc.to && (h.date < doc.from || h.date > doc.to)) bad.push(id + ': date is outside the week');
      if (!String(h?.line || '').trim().endsWith('.')) bad.push(id + ': line is not one sentence ending in a period');
      if (/—/.test(h?.line || '')) bad.push(id + ': line has an em dash');
      if (!Array.isArray(h?.prs) || !h.prs.length) bad.push(id + ': no pull request');
      else for (const pr of h.prs) if (!pull(pr)) bad.push(id + ': ' + pr + ' is not owner/repo#n');
      if (h?.look && !/^https:\/\//.test(h.look)) bad.push(id + ': look is not an address');
    }
    return bad;
  }

  // The newest `weeks` files in DIR, newest first, through a GH client on the
  // registry's main. A missing folder is an empty list, not an error.
  async function load({ gh, weeks = 2 } = {}) {
    if (!gh) return [];
    const FRESH = (window.GH && window.GH.FRESH) || { cache: 'no-store' };
    let names;
    try {
      const ls = await gh.req('contents/' + DIR + '?ref=main', FRESH);
      names = (Array.isArray(ls) ? ls : []).map(f => f.name).filter(n => /^\d{4}-W\d{2}\.json$/.test(n));
    } catch (e) { if (e && e.status === 404) return []; throw e; }
    names.sort().reverse();
    const docs = await Promise.all(names.slice(0, weeks).map(async n => {
      try { return JSON.parse((await gh.get(DIR + '/' + n, FRESH)).text); }
      catch (e) { window.__note?.(e, { where: 'kits/headlines.js', why: n + ' is left out of the headlines' }); return null; }
    }));
    return flatten(docs.filter(Boolean));
  }

  window.Headlines = { DIR, SCHEMA, PROGRAMS, keyOf, label, flatten, open, byProgram, pull, prLabel, lineHtml, check, load };
})();
