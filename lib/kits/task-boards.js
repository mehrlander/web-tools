// kits/task-boards.js: every tracker the estate declares, read as one list of
// task rows, for the Activity view's Tasks pane (alpineComponents/tasks.js).
//
// A tracker is declared in a repository's .web-tools.json: the root `tracker`
// key (a path, or an owner/repo[@ref]:path address), and each `projects` entry,
// whose tracker defaults to <path>/tracker/board.md and is switched off by
// `tracker: false`. This is the reading the Map's Projects tab gives the same
// keys (alpineComponents/map.js, workProjects). Each board.md has a typed twin,
// board.csv, beside it (skills/tasks/SKILL.md), and only the twin is read: a tracker
// without one is reported, not parsed from its Markdown.
//
//   TaskBoards.targets(sources)  -> [{ key, repo, ref, path, csv, owner, label }]
//                                   sources: [{ repo, ref, config }], one per
//                                   declaring repository; a board two sources
//                                   declare is listed once, under the first
//   TaskBoards.rows(rows, target) -> task rows from Csv.rows(board.csv)
//   TaskBoards.age(row, now)      -> days since the row's last progress entry,
//                                    or null when it has none
//   TaskBoards.ageBand(row, now)  -> 'week' | 'month' | 'quiet' | 'never'
//   TaskBoards.match(row, f, now) -> whether a row passes the filters f:
//                                    { repo, project, status, size, awaiting, age }
//   TaskBoards.groups(rows)       -> [{ status, label, rows }] in board order,
//                                    newest activity first inside a status
//   TaskBoards.inquiryLinks(ids, records)
//                                 -> { taskId: [{ id, name, status }] }, the
//                                    inquiry records whose text names each task
//                                    id; records: [{ id, name, status, text }]
//
// The last is how the two record kinds link (inquiry inquiries-tasks-view,
// question 3: two schemas, linked): a record names a task by its id, most
// often on a Landing line, and nothing in a task names an inquiry.
//
// A task row: { id, title, status, project, size, awaiting, call, blockedBy,
// session, lastActivity, logEntries, owner, tracker, repo, ref, path }. `owner`
// is the declaring repository's short name, `tracker` the target's label,
// `repo`/`ref`/`path` the task file. `call` is the user call id an `awaiting`
// value names ("user-call <id>"), as the shell's awaitingCall reads it.
//
// The `status` filter takes a task status or 'open' (backlog, in-progress or
// blocked); the age bands are 7 days, 20 days, and 21 days on (the Board tab's
// "quiet 3+ weeks" line), with 'never' for a task with no progress entry.
(() => {
  const ORDER = [['in-progress', 'In progress'], ['blocked', 'Blocked'], ['backlog', 'On deck'],
    ['dormant', 'Dormant'], ['done', 'Done']];
  const OPEN = ['backlog', 'in-progress', 'blocked'];
  const path = (p) => typeof p === 'string' && !/[:\\\r\n?#]/.test(p) && p.split('/').every((s) => s && s !== '.' && s !== '..');
  const address = (raw, repo, ref) => {
    if (path(raw)) return { repo, ref: ref || 'main', path: raw };
    const a = window.RepoAddress?.parse?.(raw);
    return a && path(a.path) ? { repo: a.repo, ref: a.ref || 'main', path: a.path } : null;
  };

  function targets(sources) {
    const out = [], seen = new Set();
    const add = (t, owner, label) => {
      if (!t || !/\.md$/.test(t.path)) return;
      const key = t.repo + '@' + t.ref + ':' + t.path;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ key, ...t, csv: t.path.replace(/\.md$/, '.csv'), owner, label });
    };
    for (const s of sources || []) {
      const c = s?.config || {}, owner = String(s?.repo || '').split('/').pop();
      if (typeof c.tracker === 'string') add(address(c.tracker, s.repo, s.ref), owner, owner);
      for (const p of Array.isArray(c.projects) ? c.projects : []) {
        const e = typeof p === 'string' ? { path: p } : p;
        if (!e || !path(e.path) || e.tracker === false) continue;
        const raw = typeof e.tracker === 'string'
          ? (/\.md$/.test(e.tracker) ? e.tracker : e.tracker.replace(/\/$/, '') + '/board.md')
          : e.path + '/tracker/board.md';
        add(address(raw, s.repo, s.ref), owner, owner + ' / ' + (e.label || e.path.split('/').pop()));
      }
    }
    return out;
  }

  function rows(csvRows, t) {
    const dir = t.path.includes('/') ? t.path.slice(0, t.path.lastIndexOf('/') + 1) : '';
    return (csvRows || []).filter((r) => r?.id).map((r) => {
      const call = /\buser-call\s+([0-9a-f]{8}-[a-z0-9-]+)/.exec(r.awaiting || '');
      return {
        id: r.id, title: r.title || r.id, status: r.status || '', project: r.project || '',
        size: r.size || '', awaiting: r.awaiting || '', call: call ? call[1] : '',
        blockedBy: r.blockedBy || '', session: r.session || '',
        lastActivity: r.lastActivity || '', logEntries: Number(r.logEntries) || 0,
        owner: t.owner, tracker: t.label, repo: t.repo, ref: t.ref,
        path: dir + (r.href || 'tasks/' + r.id + '.md'),
      };
    });
  }

  function age(r, now = Date.now()) {
    const d = r?.lastActivity ? Date.parse(r.lastActivity + 'T00:00:00Z') : NaN;
    return Number.isNaN(d) ? null : Math.max(0, Math.floor((now - d) / 86400000));
  }
  function ageBand(r, now = Date.now()) {
    const a = age(r, now);
    return a === null ? 'never' : a <= 7 ? 'week' : a < 21 ? 'month' : 'quiet';
  }

  function match(r, f = {}, now = Date.now()) {
    if (f.repo && r.tracker !== f.repo) return false;
    if (f.project && (r.project || '-') !== f.project) return false;
    if (f.status === 'open' ? !OPEN.includes(r.status) : f.status && r.status !== f.status) return false;
    if (f.size && (r.size || '-') !== f.size) return false;
    if (f.awaiting === 'yes' && !r.awaiting) return false;
    if (f.awaiting === 'no' && r.awaiting) return false;
    if (f.age && ageBand(r, now) !== f.age) return false;
    return true;
  }

  function groups(list) {
    const by = (a, b) => (b.lastActivity || '').localeCompare(a.lastActivity || '') || a.title.localeCompare(b.title);
    const known = ORDER.map(([status, label]) => ({ status, label, rows: list.filter((r) => r.status === status).sort(by) }));
    const other = list.filter((r) => !ORDER.some(([s]) => s === r.status)).sort(by);
    return [...known, { status: '', label: 'No status', rows: other }].filter((g) => g.rows.length);
  }

  // A task id is `<slug>-<6 chars>`, so a match bounded by non-id characters
  // cannot be a longer id that contains it.
  function inquiryLinks(ids, records) {
    const out = {};
    for (const id of ids || []) {
      const re = new RegExp('(^|[^a-z0-9-])' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z0-9-])');
      const hit = (records || []).filter((r) => r?.text && re.test(r.text))
        .map((r) => ({ id: r.id, name: r.name || r.id, status: r.status || '' }));
      if (hit.length) out[id] = hit;
    }
    return out;
  }

  window.TaskBoards = { ORDER, OPEN, targets, rows, age, ageBand, match, groups, inquiryLinks };
})();
