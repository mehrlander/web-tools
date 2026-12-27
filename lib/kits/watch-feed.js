// kits/watch-feed.js — Gemini's session summaries and the standing sessions,
// as data, for the Sessions view's Gemini tab and the FAB floor panel's
// Standing page and Recent cards.
//
// This kit shapes two sources the estate already has; it reads neither
// itself.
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
// From a companion these surfaces show, per session: the newest turn headlines,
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

  // The flag feed grouped by quote: one quote can carry several stances (a
  // like and a dislike quoted from one sentence), so each group leads with the
  // quote once and lists its stances under it. Groups keep the feed's order,
  // newest first, and a group is one quote in one turn of one session.
  function flagGroups(flags) {
    const out = [], by = new Map();
    for (const f of flags || []) {
      const key = (f.short || '') + '|' + f.turn + '|' + f.quote;
      let g = by.get(key);
      if (!g) { g = { key, quote: f.quote, short: f.short || '', title: f.title || '', turn: f.turn, at: f.at || '', stances: [] }; by.set(key, g); out.push(g); }
      if (!g.stances.some(x => x.stance === f.stance && x.about === f.about)) g.stances.push({ stance: f.stance || '', about: f.about || '' });
    }
    return out;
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

  // ── The summarizer's health ─────────────────────────────────────────
  // The reading skills/hooks/topic-context.py gives a session at its start as
  // "Gemini is behind: ...", from three commit times: the daemon's newest
  // topic write (lastTopicWrite over the background branch's commits under
  // sessions/topics), the session records committed to the registry's main
  // since then, and the daemon's newest commit of any kind (daemonCommit).
  // Records waiting an hour or more (BEHIND_MS, the hook's ESTATE_BEHIND) make
  // it behind; daemon work newer than the last topic write says the topic
  // reader is the part stuck, and none says the daemon itself stopped.
  const VIA = ' via Gemini daemon';
  const BEHIND_MS = 60 * 60000;
  const firstLine = (c) => String(c?.commit?.message || '').split('\n')[0];
  const commitAt = (c) => c?.commit?.committer?.date || c?.commit?.author?.date || '';
  const lastTopicWrite = (commits) =>
    commitAt((commits || []).find((c) => /^topics: /.test(firstLine(c)) && !/^topics: correction/.test(firstLine(c))));
  const daemonCommit = (commits) => {
    const c = (commits || []).find((x) => firstLine(x).endsWith(VIA));
    return c ? { at: commitAt(c), what: firstLine(c).slice(0, -VIA.length) } : null;
  };
  function geminiHealth({ topics = '', records = [], alive = null, now = Date.now() } = {}) {
    const t = topics ? Date.parse(topics) : NaN;
    const later = (records || []).map((r) => Date.parse(r)).filter((x) => Number.isFinite(x) && (!Number.isFinite(t) || x > t));
    const waiting = later.length ? Math.min(...later) : NaN;
    const behind = Number.isFinite(waiting) && now - waiting >= BEHIND_MS;
    const a = alive?.at ? Date.parse(alive.at) : NaN;
    return { last: topics || '', waiting: later.length, waitingSince: Number.isFinite(waiting) ? new Date(waiting).toISOString() : '',
             behind, stuck: behind && Number.isFinite(a) && (!Number.isFinite(t) || a > t), alive: alive || null };
  }

  // ── The standing sessions ────────────────────────────────────────

  // The standing sessions in state/sessions.json's rows: every `spawned` entry
  // tagged program-session, in the order they were started, for the floor
  // panel's Standing tab and pages/standing.html. Each carries its own `row`
  // with that row's closing-state key and last Stop, its workers (the sessions
  // it started, each with its row), and the branches it and its workers worked
  // on, which match open pull requests by head branch.
  function standing(rows) {
    const bySession = new Map((rows || []).map((r) => [String(r?.agent || '').split('/').pop(), r]));
    const seen = new Set();
    const spawned = (rows || []).flatMap((r) => r?.spawned || [])
      .filter((s) => Array.isArray(s) && (s[2] || []).includes('program-session') && !seen.has(s[0]) && seen.add(s[0]))
      .sort((a, b) => String(a[3]).localeCompare(String(b[3])));
    return spawned.map(([id, title, tags, at]) => {
      const row = bySession.get(id) || null;
      const m = String(title || '').match(/^(\S+)\s+(.*)$/) || [];
      const workers = (row?.spawned || []).map(([wid, wtitle, , wat]) =>
        ({ id: wid, title: String(wtitle || ''), at: wat || '', row: bySession.get(wid) || null }));
      const branches = new Set([row, ...workers.map((w) => w.row)].flatMap((r) => r?.branches || []));
      return { id, title: String(title || ''), at: at || '', row, workers, icon: m[1] || '', name: m[2] || String(title || ''),
               program: ((tags || []).find((t) => String(t).startsWith('program:')) || '').slice(8),
               short: row?.id || '', day: row?.day || '', state: row?.state || '', ended: row?.ended || row?.started || at || '',
               branches: [...branches] };
    });
  }

  // A closing line as plain text: its links, code marks and emphasis off.
  const plain = (t) => String(t || '').replace(/\[([^\]]*)\]\([^)\s]*\)/g, '$1').replace(/`([^`]*)`/g, '$1')
    .replace(/(^|[\s(])\*(\S[^*]*)\*/g, '$1$2').trim();

  // The state a standing session stopped on, from two sources that move at
  // different times: `row`, its entry in the index (state and last Stop), and
  // `last`, its companion's closing line (lastState). The companion's holds when
  // it names the index's state or was said after the index's last Stop.
  // Otherwise the index has a later state than the line, so its state stands
  // with its own lead and no line. Returns { key, lead, line, at }.
  function current(row, last) {
    const key = row?.state || '', said = window.ClosingState?.MARK?.[last?.glyph] || '';
    if (said && (said === key || Date.parse(last.at) > Date.parse(row?.ended || row?.started || '')))
      return { key: said, lead: last.name || leadOf(said), at: last.at || '',
               line: whole(plain(last.line).replace(/^\S+\s+[^:]*:\s*/, '')) };
    return { key, lead: leadOf(key), line: '', at: '' };
  }
  // The companion caps a line's length, so one that stops mid-sentence says so.
  const whole = (t) => !t || /[.?!:;…)"'\]]$/.test(t) ? t : t + '…';
  const leadOf = (key) => (window.ClosingState?.GLOSS?.[key] || '').split(':')[0];

  // What a closing state asks of the owner, for ordering and tinting the
  // standing sessions: 'answer' (a call, a sign-off, a problem), 'look'
  // (something shown or given), 'merge' (🟢 led "Ready to merge"), 'working'
  // (the session holds the move), or 'quiet' (merged, closed, standing by).
  const ASKS = ['answer', 'look', 'merge', 'working', 'quiet'];
  function ask(key, lead) {
    if (['choice', 'needs', 'signoff', 'attention', 'direction'].includes(key)) return 'answer';
    if (key === 'look' || key === 'take') return 'look';
    if (key === 'ready' && /ready to merge/i.test(lead || '')) return 'merge';
    if (['ready', 'assess', 'pending'].includes(key)) return 'working';
    return 'quiet';
  }

  window.WatchFeed = { topicPath, shortOf, topicNames, pathsIn, lastState, session, flagFeed, flagGroups, openCalls, prKey, turnPage,
                       standing, current, ASKS, ask, lastTopicWrite, daemonCommit, geminiHealth, BEHIND_MS };
})();
