// kits/watch-feed.js — the FAB bottom panel's Calls and Topics tabs, as data.
//
// The panel is the surface the owner keeps open to watch sessions work. This
// kit shapes two sources the estate already has; it reads neither itself.
//
//   user calls   web-tools-private user-calls/, read by UserCalls.list
//                (kits/user-calls.js). openCalls keeps the open ones,
//                newest first.
//   topics       web-tools-private sessions/topics/YYYY/MM/<day>-<short>.json
//                on the `background` branch, one companion per session record,
//                written by the Lenovo's Gemini daemon (format in that repo's
//                sessions/topics/README.md). The daemon commits each publish
//                as "topics: <day>-<short> [(+N more)] via Gemini daemon", so
//                the branch's commit list, newest first, says which companions
//                moved last without reading the 3.9MB rollup.
//
// From a companion the panel shows, per session: the newest turn headlines,
// the open topics' waiting lines, the last closing state (which the Recent
// tab's card for a pull request the session names also shows), and each turn's
// `flags`, the candidate standing preferences the flag step quotes from the
// owner's message (web-tools-private sessions/tools/preferences.md). The kept
// preferences of the assess step live in mehrlander/home, which this kit does
// not read.
//
// Pure: no fetch, no DOM, no Alpine. Attaches to window.WatchFeed.
(() => {
  // A companion's name and path. A name is `<YYYY-MM-DD>-<short>`, where a
  // short is a session id's first eight characters, or longer for an older
  // record named by a fuller id.
  const NAME = /\b(\d{4})-(\d{2})-\d{2}-[0-9a-f]{8,}\b/;
  const topicPath = (name) => {
    const m = NAME.exec(name || '');
    return m ? 'sessions/topics/' + m[1] + '/' + m[2] + '/' + m[0] + '.json' : '';
  };
  const shortOf = (name) => (/-([0-9a-f]{8})[0-9a-f]*$/.exec(name || '') || [])[1] || '';

  // The companions a commit list names, newest commit first, each name once.
  // `commits` is GitHub's list (sha, commit.message, commit.committer.date). A
  // correction commit moves no model output and is skipped. A commit naming
  // "+N more" is returned in `partial` with its sha, so the caller may read
  // its file list for the names the message leaves out.
  function topicNames(commits, { cap = 8 } = {}) {
    const out = [], seen = new Set(), partial = [];
    for (const c of commits || []) {
      const msg = String(c?.commit?.message || '').split('\n')[0];
      if (!/^topics: /.test(msg) || /^topics: correction/.test(msg)) continue;
      const m = NAME.exec(msg);
      if (!m) continue;
      const at = c?.commit?.committer?.date || c?.commit?.author?.date || '';
      if (/\(\+\d+ more\)/.test(msg)) partial.push({ sha: c.sha, at });
      if (seen.has(m[0])) continue;
      seen.add(m[0]);
      out.push({ name: m[0], short: shortOf(m[0]), path: topicPath(m[0]), at });
      if (out.length >= cap) break;
    }
    return { names: out, partial };
  }

  // Companion paths in a commit's file list, for a "+N more" commit.
  const pathsIn = (files) => (files || []).map((f) => f?.filename || '')
    .filter((p) => /^sessions\/topics\/\d{4}\/\d{2}\/[^/]+\.json$/.test(p));

  // The last closing state a companion's agenda records: the newest stretch
  // with a `state`, by when its state was written.
  function lastState(doc) {
    let best = null;
    for (const s of doc?.agenda || []) {
      const st = s?.state;
      if (st && st.line && (!best || String(st.at || '') >= String(best.at || ''))) best = st;
    }
    // The line is a reply's Markdown; the panel draws it as text, so the bold
    // marks go.
    return best ? { glyph: best.glyph || '', name: best.name || '', line: String(best.line).replace(/\*\*/g, ''), at: best.at || '' } : null;
  }

  // One session's entry in the feed. `turns` caps the headlines; turns step 1
  // skipped (headline null) are left out.
  function session(doc, { turns = 3, at = '' } = {}) {
    if (!doc || typeof doc !== 'object') return null;
    const name = (doc.day || '') + '-' + (doc.short_id || '');
    const short = doc.short_id || shortOf(name);
    const all = (doc.turns || []).filter((t) => t && t.headline);
    const heads = all.slice(-turns).reverse()
      .map((t) => ({ turn: t.turn, at: t.at || '', headline: t.headline }));
    const waiting = (doc.topic_status || []).filter((s) => s && s.status === 'open')
      .map((s) => ({ topic: s.topic || '', waitsOn: s.waits_on || '', waiting: s.waiting || '' }));
    const flags = [];
    for (const t of doc.turns || []) {
      for (const f of (t && t.flags) || []) {
        if (f && f.quote) flags.push({ quote: f.quote, stance: f.stance || '', about: f.about || '', turn: t.turn, at: t.at || '' });
      }
    }
    flags.sort((a, b) => String(b.at).localeCompare(String(a.at)) || b.turn - a.turn);
    return { short, name, title: doc.title || '', day: doc.day || '', turnCount: doc.turn_count || all.length,
             at: at || doc.analyzed_at || '', analyzedAt: doc.analyzed_at || '',
             headlines: heads, waiting, state: lastState(doc), flags, prs: Object.keys(doc.prs || {}) };
  }

  // Every session's flags in one list, newest turn first, each carrying its
  // session's short and title so a row can link back to the turn.
  function flagFeed(sessions, { cap = 30 } = {}) {
    const out = [];
    for (const s of sessions || []) for (const f of s?.flags || []) out.push({ ...f, short: s.short, title: s.title });
    out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return out.slice(0, cap);
  }

  // The open calls, newest first, as the rows the Calls tab draws.
  function openCalls(calls, { cap = 40 } = {}) {
    return (calls || []).filter((c) => c && c.open)
      .sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')))
      .slice(0, cap)
      .map((c) => ({ id: c.id, kind: c.kind || '', question: c.question || c.id, created: c.created || '',
                     session: c.session || '', file: c.file || '', call: c }));
  }

  // A pull request as a companion's `prs` names it: the repository's name
  // without its owner, `#`, the number.
  const prKey = (repo, number) => String(repo || '').split('/').pop() + '#' + number;

  // The session page at one turn: `turn` counts from 0 in a companion and from
  // 1 in the page's address.
  const turnPage = (short, turn) => short
    ? 'pages/session.html#id=' + short + (Number.isInteger(turn) ? '&turn=' + (turn + 1) : '') : '';

  window.WatchFeed = { topicPath, shortOf, topicNames, pathsIn, lastState, session, flagFeed, openCalls, prKey, turnPage };
})();
