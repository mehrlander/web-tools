// kits/programs.js: the reading of a program's declaration (window.Programs).
//
// A program organizes work around an ongoing concern (docs/CONSTELLATION.md,
// Projects and research): web-tools-private declares every program under
// `programs` in its .web-tools.json. Every reader of a declaration draws from
// here, so a program is the same thing in each: the Program view
// (alpineComponents/program.js), the shell's sidebar, the Map's tabs, the views of
// sessions, lists, documents and inquiries, and the tests that hold the
// declarations to the files on disk. It needs kits/repo-address.js, and a page
// only for a drawn mark (iconSrc, color) and the stores it reads.
//
// The sidebar's getter and the Map's tabs read it synchronously, so the pre-builds
// run it ahead of the components (node/build/build-app.mjs and build-lib.mjs).
//
//   Programs.HOME                 the one repository whose `programs` are read,
//                                 mehrlander/web-tools-private
//   Programs.rows(sources)        [{ repo, ref, config }] -> one row per named
//                                 program HOME declares (any other source's
//                                 `programs` are ignored, with a console
//                                 warning once per repository): key, repo, ref, name,
//                                 label, icon (a ph- glyph), iconFile (an SVG in
//                                 the repo), proposed, scope, path, charter,
//                                 charters (every address a note on the charter
//                                 may carry, the current one first),
//                                 watches ([{ repo, path }], read by
//                                 RepoAddress.watches: `watches` or its
//                                 deprecated alias `governs`, a path in the
//                                 declaration's `repo` or the declaring one,
//                                 or owner/repo:path), measures, reviewers,
//                                 views, areas
//                                 (its tiles' declarations, each { name, icon,
//                                 panels }), session (its standing session's
//                                 claude.ai id), emoji
//   Programs.standing(sources)    the standing sessions HOME declares outside
//                                 any program (`standing`): key, repo, name,
//                                 label, emoji, session, scope, persona (its
//                                 folder's name under personas/, where `page` is
//                                 the role page there, else '')
//   Programs.detailOf(r, nodes, edges, owners, bands)
//                                 a jobs diagram's row as its card, { title,
//                                 rows }: what alpineComponents/diagram-map.js
//                                 shows for a box
//   Programs.iconSrc(p)           the program's SVG as a data URL, read at the
//                                 revision its declaration came from; '' until read
//   Programs.color(p)             the first solid fill of that SVG, the program's
//                                 one colour (docs/favicons/README.md, Drawn
//                                 marks); '' until read, or for a glyph or a mark
//                                 filled with currentColor
//   Programs.mdLinks(md)          an inline Markdown cell's links as written:
//                                 [{ text, href }]
//   Programs.repoPath(from, href) a relative link's repository path, resolved
//                                 from the file `from`; a folder keeps its
//                                 trailing slash; '' for a link with a scheme or
//                                 an anchor alone
//   Programs.touches(paths, targets)
//                                 whether a commit found under `paths` touched a
//                                 target: the same path, or one under a target
//                                 that is a folder
//   Programs.areaDays(commits, targets, now, n)
//                                 the commits that touched the targets, by local
//                                 day over the n days ending on now's:
//                                 { days: [{ day, n, commits }], count }
//   Programs.heatStart(now, weeks), heatDays(commits, targets, now, weeks)
//                                 the same as a heat grid read as a calendar: a
//                                 row a week, the newest at the bottom, a column
//                                 a weekday from Monday, as the measures' weeks
//                                 run, so the first cell is the Monday
//                                 `weeks` - 1 weeks before now's and the days
//                                 after now's are blank:
//                                 { days: [{ day, n, commits, future }],
//                                 count, first, last }
//   Programs.commitDays(lists, areas, since)
//                                 commits read under several sets of paths
//                                 joined by sha, each keeping every path it was
//                                 read under (a file before a folder) and the
//                                 keys of the areas whose links it touched,
//                                 newest first by local day, those before
//                                 `since` left out:
//                                 { days: [{ day, commits }], count }
//   Programs.pathReads({ key, paths, read, head, changed, store })
//                                 per-path reads kept between opens: each path's
//                                 rows as `read(path, head)` gave them at a head,
//                                 re-read only where `changed(kept, now)` names a
//                                 file at or under the path, all of them where it
//                                 cannot say: { rows: Map(path -> rows), reads,
//                                 unread: [{ id, error }] }
//   Programs.readInquiries(repo, token, fresh)
//                                 a store's open and draft inquiry records
//                                 by their program: field:
//                                 { byProgram, unread }
//   Programs.dayKey(time)         the reader's own day of a time, yyyy-mm-dd
//   Programs.measureName(m)       a measure address's file name
//   Programs.viewLabel(v), viewIcon(v)
//                                 a view address's name and icon: a Map tab's own,
//                                 from window.MapTabs, else the view's key
//   Programs.areaIcon(p, name, decl)
//                                 an area's icon: the one its declaration names,
//                                 else that of the program's Map view of the same
//                                 name, else a dashed circle
//   Programs.brief(raw)           a brief.json as { mission, plots: { name ->
//                                 line }, reading: [{ repo, path, gloss,
//                                 private }] }, each field of the wrong shape
//                                 left empty
//   Programs.briefPlots(brief, names)
//                                 its plot lines, [{ name, line }], in the
//                                 charter's order, then any the charter lacks
//   Programs.briefMd(title, brief, names, url)
//                                 the brief as Markdown: Mission, Plots and
//                                 Reading, each only where it has something
//   Programs.pick(rows, where)    the rows whose every named column matches its
//                                 pattern
//   Programs.breakdown(rows, pn)  a breakdown panel's groups: { total, of, groups:
//                                 [{ key, label, icon, n, pct }], rest }, pct
//                                 against the largest group
//   Programs.groups(rows, pn)     a groups panel's chips: every group, largest
//                                 first, or those `only` names in its order,
//                                 each with its rows: { total, of, groups:
//                                 [{ key, label, icon, n, rows }] }
//   Programs.rowFile(tpl, row)    the repository file a row opens: `tpl` with
//                                 each {column} replaced by the row's value; ''
//                                 where a value is empty or the path climbs
//   Programs.panelWeight(pn, a), tileWant(panels)
//                                 how many columns a panel, and so its tile, asks
//                                 for where the pane holds more than two:
//                                 thumbnails, the estate's marks and long rows
//                                 two, a folded breakdown, one line, none, and
//                                 anything else one; a tile at most two
//   Programs.tileCols(w)          the tile grid's columns at a width: as many
//                                 13rem tracks as fit, and never fewer than two
//                                 where two half-width tiles can stand, so a phone
//                                 holds two
//   Programs.tileSpans(wants, cols)
//                                 tiles packed into rows of `cols` in their order:
//                                 each row takes the tiles that follow while they
//                                 fit, and the space left goes to the tiles that
//                                 asked for most, a tile that `grows` false (views
//                                 alone) last, each to at most twice what it asked
//                                 for, rather than to a later tile pulled forward;
//                                 what is left after that stays empty, so a last
//                                 tile alone on its row is not stretched across
//                                 it: [{ i, span }]
//   Programs.queryKind(q)         what the Sessions program's search box was
//                                 given: { kind: 'id' | 'hex' | 'text', id, sha }
//   Programs.rankSessions(hits)   EstateSearch.sessions' hits, strongest first,
//                                 each with its `score`
//   Programs.matchFinds(items, q) the finds log's entries holding every word:
//                                 [{ id, text, ask, note, found, day, sessions }]
(() => {
  const HUB = 'mehrlander/web-tools';
  // The tile grid's tracks: 13rem where the pane is wide, and two half-width
  // tiles down to TILE_HALF each, so a 360px phone keeps two columns.
  const TILE_MIN = 208, TILE_HALF = 132, TILE_GAP = 12;
  // A repo-relative path a declaration may name.
  const safePath = p => window.RepoAddress.isPath(p);
  // A mark's file -> when it may be asked for again: never once it has been
  // read, a minute later where it could not be.
  const ICONS_ASKED = new Map();
  let icons = null, colors = null;
  // A drawn mark's colour: its first fill that names one, so a mark filled
  // with currentColor, or none, gives ''.
  const fillOf = svg => (String(svg || '').match(/\bfill\s*[=:]\s*["']?\s*(#[0-9a-fA-F]{3,8}\b|(?:rgb|hsl|oklch)a?\([^)]*\))/) || [])[1] || '';
  const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const viewQuery = v => new URLSearchParams(String(v).replace(/^\?/, ''));
  const viewTab = v => { const tab = viewQuery(v).get('tab'); return tab ? window.MapTabs?.find?.(tab) || null : null; };
  // An area's declaration (programs[].areas): the charter area it names, its
  // icon and the panels its tile shows, each one of PANEL_KINDS. A panel the
  // view could not draw (a breakdown with no column, a gallery with no
  // source) is dropped here rather than drawn empty.
  const PANEL_KINDS = ['measure', 'breakdown', 'gallery', 'groups', 'views'];
  // A row's group: its `by` column, or the part of it before `split`.
  const groupKey = (r, pn) => {
    const k = String(r?.[pn.by] ?? '').trim();
    return pn.split && k.includes(pn.split) ? k.slice(0, k.indexOf(pn.split)) : k;
  };
  const strs = v => Array.isArray(v) ? v.filter(x => typeof x === 'string' && x) : [];
  const strMap = (v, ok = () => true) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'string' && ok(x))) : {};
  const word = v => typeof v === 'string' ? v : '';
  const glyphClass = v => typeof v === 'string' && v.startsWith('ph-') ? v : '';
  const patterns = v => Object.fromEntries(Object.entries(strMap(v)).filter(([, x]) => { try { new RegExp(x); return true; } catch { return false; } }));
  const panelOf = x => {
    if (!x || !PANEL_KINDS.includes(x.kind)) return null;
    const registry = typeof x.registry === 'string' && /\.csv$/.test(x.registry) && safePath(x.registry) ? x.registry : '';
    const source = ['research', 'repos'].includes(x.source) ? x.source : '';
    const pn = { kind: x.kind, registry: ['breakdown', 'gallery', 'groups'].includes(x.kind) ? registry : '',
      source: x.kind === 'gallery' && !registry ? source : '', by: word(x.by), split: word(x.split), only: strs(x.only),
      labels: strMap(x.labels), icons: strMap(x.icons, s => s.startsWith('ph-')), where: patterns(x.where),
      label: word(x.label), icon: word(x.icon), glyph: word(x.glyph), thumb: word(x.thumb), href: word(x.href),
      text: word(x.text), file: word(x.file), fold: x.kind === 'breakdown' && x.fold === true,
      limit: Number.isInteger(x.limit) && x.limit > 0 ? x.limit : 0, views: x.kind === 'views' ? strs(x.views) : [],
      // A panel may read another repository's declarations or registry, named owner/repo.
      repo: (source === 'research' || ['breakdown', 'gallery', 'groups'].includes(x.kind))
        && typeof x.repo === 'string' && /^[\w-][\w.-]*\/[\w-][\w.-]*$/.test(x.repo) ? x.repo : '' };
    if ((pn.kind === 'breakdown' || pn.kind === 'groups') && !(pn.registry && pn.by)) return null;
    if (pn.kind === 'gallery' && !(pn.source || (pn.registry && pn.label))) return null;
    if (pn.kind === 'groups' && !pn.label) return null;
    pn.sig = JSON.stringify(pn);
    return pn;
  };
  // A second repository a charter's address may name: web-tools held the program
  // folders first, and the notes store is append-only, so a note at a charter's
  // address there is still on that charter.
  // skills/programs/watches.py (CHARTER_MOVED_FROM) holds the same alias.
  const HOME = 'mehrlander/web-tools-private';
  const STRAY_WARNED = new Set();
  const CHARTER_MOVED_FROM = { [HOME]: HUB };
  // README.md of the program's folder and of each folder `formerly` names, in
  // the declaring repository and the one it moved from; the current first.
  const chartersOf = (p, repo) => {
    if (p.status === 'proposed') return [];
    const folders = [p.path, ...(Array.isArray(p.formerly) ? p.formerly : [])]
      .map(f => typeof f === 'string' ? f.replace(/^\/+|\/+$/g, '') : '').filter(f => f && safePath(f));
    const repos = [repo, ...(CHARTER_MOVED_FROM[repo] ? [CHARTER_MOVED_FROM[repo]] : [])];
    return repos.flatMap(r => folders.map(f => r + ':' + f + '/README.md'));
  };
  const areasOf = v => (Array.isArray(v) ? v : []).filter(a => a && typeof a.name === 'string' && a.name)
    .map(a => ({ name: a.name, icon: glyphClass(a.icon), panels: (Array.isArray(a.panels) ? a.panels : []).map(panelOf).filter(Boolean) }));
  const blobRef = str => {
    const v = String(str || '').trim();
    if (!v) return null;
    const m = v.match(/^([\w.-]+\/[\w.-]+):(.+)$/);
    return m ? { v, repo: m[1], path: m[2] } : { v, repo: '', path: '' };
  };
  const blobList = str => String(str || '').split(';').map(blobRef).filter(Boolean);
  // Since when a role's present session has held it, and the sessions that held it
  // before, latest first: [{ session, to }].
  const heldBy = p => ({ since: word(p.since), past: (Array.isArray(p.past) ? p.past : []).filter(x => /^session_[A-Za-z0-9]+$/.test(x?.session))
    .map(x => ({ session: x.session, to: word(x.to) })).sort((a, b) => b.to.localeCompare(a.to)) });
  window.Programs = {
    HOME, dayKey,
    detailOf(r, nodeRows = [], edgeRows = [], owners = {}, bands = null){
      if (!r) return null;
      const label = id => (nodeRows || []).find(x => x.id === id)?.label || id;
      const script = blobRef(r.script);
      const prompt = blobRef(r.prompt);
      const resources = blobList(r.resources);
      const rows = [
        script && { k: 'Script', ...script },
        bands && r[bands.by] && { k: 'Level', v: bands.rows.find(b => b.key === r[bands.by])?.label || r[bands.by] },
        ...(nodeRows || []).filter(x => x.within === r.id).map((x, i) => ({ k: i ? '' : 'Same call', v: x.label })),
        r.agent && { k: 'Agent', v: r.agent },
        r.model && { k: 'Model', v: r.model },
        prompt && { k: 'Prompt', ...prompt },
        r.told && { k: 'Told', v: r.told },
        r.trigger && { k: 'Runs', v: r.trigger },
        r.cron && { k: 'Schedule', v: r.cron },
        r.gate && { k: 'Only if', v: r.gate },
        r.reads && { k: 'Reads', v: r.reads },
        resources.length && { k: 'Resources', v: resources.map(x => x.v).join('; '), links: resources },
        r.writes && { k: 'Writes', v: r.writes },
        r.owner && { k: 'Owner', v: owners[r.owner] || r.owner },
        ...(edgeRows || []).filter(e => e.to === r.id).map((e, i) => ({ k: i ? '' : 'From', v: label(e.from) + (e.via ? ': ' + e.via : '') + (String(e.confirmed).toLowerCase() === 'no' ? ' (unconfirmed)' : '') })),
        ...(edgeRows || []).filter(e => e.from === r.id).map((e, i) => ({ k: i ? '' : 'To', v: label(e.to) + (e.via ? ': ' + e.via : '') + (String(e.confirmed).toLowerCase() === 'no' ? ' (unconfirmed)' : '') })),
        (r.confirmed || r.evidence) && { k: String(r.confirmed).toLowerCase() === 'no' ? 'Unconfirmed' : 'Evidence', v: r.evidence || '' },
      ].filter(Boolean);
      return { title: r.label, rows };
    },
    rows(sources){
      const list = v => Array.isArray(v) ? v.filter(x => typeof x === 'string') : [];
      // A declaration outside HOME is ignored, and said so once per repository
      // in the console, so a misplaced program does not vanish silently.
      for (const s of sources || []) if (s && s.repo && s.repo !== HOME && Array.isArray(s.config?.programs)
        && s.config.programs.length && !STRAY_WARNED.has(s.repo)) {
        STRAY_WARNED.add(s.repo);
        console.warn('Programs: ' + s.repo + ' declares programs, which are read only from ' + HOME + '; ignored.');
      }
      return (sources || []).filter(s => s && s.repo === HOME && s.config).slice(0, 1)
        .flatMap(s => (Array.isArray(s.config.programs) ? s.config.programs : [])
          .filter(p => p && typeof p.name === 'string' && p.name).map(p => ({
            key: s.repo + ':' + p.name, repo: s.repo, ref: s.ref || '', name: p.name, label: p.label || p.name,
            // A program's icon is a Phosphor glyph or an SVG file in its
            // repository, as a project's is.
            icon: typeof p.icon === 'string' && p.icon.startsWith('ph-') ? p.icon : 'ph-gauge',
            iconFile: typeof p.icon === 'string' && /\.svg$/.test(p.icon) && safePath(p.icon) ? p.icon : '',
            proposed: p.status === 'proposed',
            scope: typeof p.scope === 'string' ? p.scope : '',
            path: typeof p.path === 'string' && safePath(p.path) ? p.path : '',
            charter: p.status !== 'proposed' && typeof p.path === 'string' && safePath(p.path) ? p.path + '/README.md' : '',
            charters: typeof p.path === 'string' && safePath(p.path) ? chartersOf(p, s.repo) : [],
            watches: window.RepoAddress.watches(p, s.repo), measures: list(p.measures), reviewers: list(p.reviewers), views: list(p.views),
            areas: areasOf(p.areas),
            // The program's standing session, as its claude.ai id
            // (`session_<id>`): the same declaration
            // skills/hooks/session-detail-caption.py's standing() reads.
            session: typeof p.session === 'string' && /^session_[A-Za-z0-9]+$/.test(p.session) ? p.session : '',
            // The memory.json that session reloads, as owner/repo:path, or ''.
            memory: list(p.context).find(c => /^[^:]+:.+\/memory\.json$/.test(c)) || '',
            emoji: typeof p.emoji === 'string' ? p.emoji : '', ...heldBy(p) })));
    },
    // The standing sessions no program owns (HOME's `standing`), each with
    // its claude.ai id, name, label and emoji, as the Sessions list's Other
    // standing sessions group draws them. An entry without a well-formed
    // `session` is dropped, since the id is the whole test of membership.
    standing(sources){
      return (sources || []).filter(s => s && s.repo === HOME && s.config).slice(0, 1)
        .flatMap(s => (Array.isArray(s.config.standing) ? s.config.standing : [])
          .filter(p => p && typeof p.session === 'string' && /^session_[A-Za-z0-9]+$/.test(p.session))
          .map(p => {
            const name = typeof p.name === 'string' && p.name ? p.name : p.session;
            return { key: s.repo + ':standing:' + name, repo: s.repo, name, label: typeof p.label === 'string' && p.label ? p.label : name,
                     emoji: typeof p.emoji === 'string' ? p.emoji : '', session: p.session, scope: typeof p.scope === 'string' ? p.scope : '',
                     persona: (/^personas\/([^/]+)\/role\.md$/.exec(p.page) || [])[1] || '', ...heldBy(p) };
          }));
    },
    // Read at the declaration's revision, so a branch that adds or moves a
    // mark shows it; asked once per file, outside the render that wanted it.
    iconSrc(p){
      if (!p?.iconFile || !window.GH) return '';
      icons ||= window.Alpine?.reactive ? window.Alpine.reactive({}) : {};
      colors ||= window.Alpine?.reactive ? window.Alpine.reactive({}) : {};
      const key = p.repo + '@' + (p.ref || 'main') + ':' + p.iconFile;
      if (!(ICONS_ASKED.get(key) > Date.now())) {
        ICONS_ASKED.set(key, Infinity);
        const read = async () => {
          try {
            const svg = await new window.GH({ token: window.TOKEN, repo: p.repo, ref: p.ref || 'main' }).textAt(p.iconFile);
            if (svg == null) throw new Error('GitHub has no ' + p.iconFile);
            icons[key] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); colors[key] = fillOf(svg);
          } catch (e) {
            ICONS_ASKED.set(key, Date.now() + 60_000);
            window.__note?.(e, { where: 'kits/programs.js', why: 'The program ' + p.label + ' shows a stock icon' });
          }
        };
        queueMicrotask(() => window.__job('Program: icon', { cause: 'arrival' }, read));
      }
      return icons[key] || '';
    },
    // Read with the icon, from the same bytes.
    color(p){
      if (!p?.iconFile) return '';
      window.Programs.iconSrc(p);
      return colors?.[p.repo + '@' + (p.ref || 'main') + ':' + p.iconFile] || '';
    },
    mdLinks(md){
      const out = [], re = /\[((?:[^[\]]|\[[^\]]*\])*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g;
      for (let m; (m = re.exec(String(md || '')));) out.push({ text: m[1], href: m[2] });
      return out;
    },
    repoPath(from, href){
      if (!href || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('#') || href.startsWith('//')) return '';
      try {
        const u = new URL(href, 'https://repo/' + String(from || '').replace(/^\/+/, ''));
        const path = decodeURIComponent(u.pathname.slice(1));
        return path && safePath(path.replace(/\/$/, '')) ? path : '';
      } catch { return ''; }
    },
    touches(paths, targets){
      return (paths || []).some(f => (targets || []).some(t => f === t || (t.endsWith('/') && f.startsWith(t))));
    },
    areaDays(commits, targets, now = Date.now(), n = 14){
      const end = new Date(now), days = [];
      for (let i = n - 1; i >= 0; i--) days.push({ day: dayKey(new Date(end.getFullYear(), end.getMonth(), end.getDate() - i)), n: 0, commits: [] });
      const at = new Map(days.map(d => [d.day, d]));
      let count = 0;
      for (const c of commits || []) {
        const d = c?.date && at.get(dayKey(c.date));
        if (!d || !window.Programs.touches(c.paths, targets)) continue;
        d.n++; d.commits.push(c); count++;
      }
      return { days, count };
    },
    // ── Per-path reads, kept between opens ───────────────────────────────
    // Every linked or watched path's commits, kept in IndexedDB under `key`
    // with the head sha they were read at. An open asks for the head
    // (`head()`, one read); at the kept head every path is served from the
    // store, and past it one compare (`changed(keptHead, head)`, the files that
    // differ) names the paths to read again. A path is stale when a changed
    // file is the path or lies under it. Where either answer is missing (no
    // head, a compare that fails or runs past GitHub's 300 files) every path is
    // read. `read(path, head)` asks at that head, so what is kept under it is
    // what it holds. The programs of one repository share a key: each read
    // keeps the others' paths that are still fresh.
    //
    // A COMPARE IS A NET DIFF. A file changed and changed back between two
    // opens is not in it, so those commits stay out of the kept rows until
    // the path is next read. The heat grid then undercounts a day; it never
    // shows a commit that did not happen.
    async pathReads({ key, paths, read, head, changed, store }){
      let kept = null, now = '';
      try { const t = store && (await store.getMany([key])).get(key); kept = t ? JSON.parse(t) : null; } catch {}
      try { now = String((await head()) || ''); } catch {}
      let fresh = null;
      if (kept?.head && now && kept.byPath) {
        if (kept.head === now) fresh = new Set(Object.keys(kept.byPath));
        else {
          try {
            const files = await changed(kept.head, now);
            if (Array.isArray(files)) {
              const stale = p => { const t = String(p).replace(/\/+$/, ''); return !t || files.some(f => f === t || f.startsWith(t + '/')); };
              fresh = new Set(Object.keys(kept.byPath).filter(p => !stale(p)));
            }
          } catch {}
        }
      }
      const rows = new Map(), ask = [];
      for (const p of paths || []) if (fresh?.has(p)) rows.set(p, kept.byPath[p]); else ask.push(p);
      const { unread } = await window.GH.readEach(ask, async p => { rows.set(p, await read(p, now)); });
      if (store && now && rows.size) {
        const still = Object.fromEntries([...(fresh || [])].map(p => [p, kept.byPath[p]]));
        try { await store.putMany([[key, JSON.stringify({ head: now, byPath: { ...still, ...Object.fromEntries(rows) } })]]); } catch {}
      }
      return { rows, reads: ask.length, unread };
    },
    heatStart(now = Date.now(), weeks = 4){
      const t = new Date(now);
      return new Date(t.getFullYear(), t.getMonth(), t.getDate() - (t.getDay() + 6) % 7 - 7 * (weeks - 1));
    },
    heatDays(commits, targets, now = Date.now(), weeks = 4){
      const t = new Date(now), back = (t.getDay() + 6) % 7;
      const r = window.Programs.areaDays(commits, targets, now, 7 * (weeks - 1) + back + 1);
      for (let i = 1; i < 7 - back; i++)
        r.days.push({ day: dayKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() + i)), n: 0, commits: [], future: true });
      return { ...r, first: r.days[0].day, last: dayKey(t) };
    },
    commitDays(lists, areas, since = 0){
      const bySha = new Map();
      for (const list of lists || []) for (const c of list || []) {
        if (!c?.sha || !c.date || Date.parse(c.date) < since) continue;
        const row = bySha.get(c.sha);
        if (row) { for (const f of c.paths || []) if (!row.paths.includes(f)) row.paths.push(f); row.url ||= c.url || ''; continue; }
        bySha.set(c.sha, { sha: c.sha, short: c.short || c.sha.slice(0, 7), date: c.date, subject: c.subject || '', url: c.url || '', repo: c.repo || '', paths: [...(c.paths || [])] });
      }
      const days = [], rows = [...bySha.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
      for (const r of rows) {
        r.paths.sort((a, b) => a.endsWith('/') - b.endsWith('/'));
        r.areas = (areas || []).filter(a => a?.docs?.length && window.Programs.touches(r.paths, a.docs.map(d => d.path))).map(a => a.key);
        r.day = dayKey(r.date);
        const last = days[days.length - 1];
        if (last?.day === r.day) last.commits.push(r); else days.push({ day: r.day, commits: [r] });
      }
      return { days, count: rows.length };
    },
    // A store's open inquiries, by the program each names, and the
    // records that could not be read (InquiryRecords.readAll).
    async readInquiries(repo, token, fresh = false){
      if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js', { retry: true });
      if (!window.UserCalls) await window.gh?.load?.('kits/user-calls.js', { retry: true })
        .catch(e => window.__note?.(e, { where: 'kits/programs.js', why: 'The inquiries are read whole, with none kept' }));
      const R = window.InquiryRecords, byProgram = {};
      const { dir, records, unread } = await R.readAll(new window.GH({ token: token || '', repo, ref: 'main' }), { fresh });
      for (const rec of records || []) {
        const r = R.parse(rec.name, rec.text, dir);
        if (r?.program && r.status === 'open')
          (byProgram[r.program] ||= []).push({ id: r.id, title: r.title, status: r.status, latest: r.latest, closed: r.closed, opened: r.opened, repo, ref: 'main', path: r.file });
      }
      return { byProgram, unread: unread || [] };
    },
    // A measure's file name; its locator stays in the row's peek target.
    measureName(m){ return String(m).split(':').pop().replace(/\/$/, '').split('/').pop(); },
    viewLabel(v){
      const hit = viewTab(v), view = viewQuery(v).get('view') || '';
      return hit ? hit.n : view ? view[0].toUpperCase() + view.slice(1) : String(v);
    },
    // A Map tab's own icon, or a door out for another view.
    viewIcon(v){ return viewTab(v)?.i || 'ph-arrow-square-out'; },
    // The declared icon first, so a declaration can replace a view's icon
    // that reads poorly on a tile; a view other than a Map tab has only the
    // door, which says nothing about an area.
    areaIcon(p, name, decl){
      if (decl?.icon) return decl.icon;
      const v = (p?.views || []).find(v => viewTab(v) && window.Programs.viewLabel(v) === name);
      return v ? window.Programs.viewIcon(v) : 'ph-circle-dashed';
    },
    // A program's brief, its folder's brief.json, kept field by field: a
    // field of the wrong shape drops alone, so the rest still shows.
    brief(raw){
      const d = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      const str = v => typeof v === 'string' ? v.trim() : '';
      const plots = {};
      if (d.plots && typeof d.plots === 'object' && !Array.isArray(d.plots))
        for (const [k, v] of Object.entries(d.plots)) if (str(k) && str(v)) plots[str(k)] = str(v);
      const reading = (Array.isArray(d.reading) ? d.reading : [])
        .filter(r => r && safePath(str(r.path)))
        .map(r => ({ repo: /^[\w.-]+\/[\w.-]+$/.test(str(r.repo)) ? str(r.repo) : '', path: str(r.path), gloss: str(r.gloss), private: r.private === true }));
      return { mission: str(d.mission), plots, reading };
    },
    // Its plot lines in the charter's order, then any the charter lacks.
    briefPlots(brief, names = []){
      const plots = brief?.plots || {}, seen = new Set(names);
      return [...names.filter(n => plots[n]), ...Object.keys(plots).filter(n => !seen.has(n))].map(name => ({ name, line: plots[name] }));
    },
    // The brief as Markdown, from the data rather than the page, as the Map's
    // Purpose copies itself; `url(r)` gives a reading row's link.
    briefMd(title, brief, names, url){
      if (!brief) return '';
      const plots = window.Programs.briefPlots(brief, names), lines = ['# ' + title, ''];
      if (brief.mission) lines.push('## Mission', '', brief.mission, '');
      if (plots.length) lines.push('## Plots', '', ...plots.map((x, i) => (i + 1) + '. **' + x.name + '.** ' + x.line), '');
      if (brief.reading.length) lines.push('## Reading', '', ...brief.reading.map(r => '- [' + (r.repo ? r.repo + ' ' : '') + r.path + '](' + url(r) + ')'
        + (r.private ? ' (private)' : '') + (r.gloss ? ' ' + r.gloss : '')), '');
      return lines.join('\n');
    },
    pick(rows, where){
      const w = Object.entries(where || {}).map(([k, x]) => [k, new RegExp(x)]);
      return (rows || []).filter(r => w.every(([k, re]) => re.test(String(r?.[k] ?? ''))));
    },
    // Grouped by one column, or by the part of it before `split`; the groups
    // `only` names, in its order and kept at nought, else every group,
    // largest first, the seventh on summed as the rest.
    breakdown(rows, pn){
      const kept = window.Programs.pick(rows, pn.where), counts = new Map();
      for (const r of kept) { const k = groupKey(r, pn); counts.set(k, (counts.get(k) || 0) + 1); }
      const group = (key, n) => ({ key, n, label: pn.labels?.[key] || key || 'none', icon: pn.icons?.[key] || '' });
      let groups = pn.only?.length ? pn.only.map(k => group(k, counts.get(k) || 0))
        : [...counts].map(([k, n]) => group(k, n)).sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
      const rest = pn.only?.length ? [] : groups.slice(6);
      groups = groups.slice(0, pn.only?.length ? undefined : 6);
      const max = Math.max(1, ...groups.map(g => g.n));
      for (const g of groups) g.pct = Math.round(1000 * g.n / max) / 10;
      return { total: groups.reduce((t, g) => t + g.n, 0) + rest.reduce((t, g) => t + g.n, 0), of: (rows || []).length,
        groups, rest: { groups: rest.length, n: rest.reduce((t, g) => t + g.n, 0) } };
    },
    // Grouped as a breakdown is, every group kept, each with its rows in the
    // registry's order, since a chip is small enough that none need summing.
    groups(rows, pn){
      const at = new Map();
      for (const r of window.Programs.pick(rows, pn.where)) {
        const k = groupKey(r, pn);
        if (!at.has(k)) at.set(k, []);
        at.get(k).push(r);
      }
      const group = (key, rs) => ({ key, n: rs.length, rows: rs, label: pn.labels?.[key] || key || 'none', icon: pn.icons?.[key] || '' });
      const groups = pn.only?.length ? pn.only.map(k => group(k, at.get(k) || []))
        : [...at].map(([k, rs]) => group(k, rs)).sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
      return { total: groups.reduce((t, g) => t + g.n, 0), of: (rows || []).length, groups };
    },
    rowFile(tpl, row){
      let whole = true;
      const path = String(tpl || '').replace(/\{([^{}]+)\}/g, (_, c) => { const v = String(row?.[c] ?? '').trim(); if (!v) whole = false; return v; });
      return tpl && whole && safePath(path) ? path : '';
    },
    // `n` is a gallery's item count where it is known before any read, as
    // research's is, from the manifest the program was declared in.
    panelWeight(pn, a, n){
      if (pn.kind === 'gallery') return pn.thumb || pn.source === 'repos' || (pn.source === 'research' && n > 2) ? 2 : 1;
      return pn.kind === 'breakdown' && pn.fold ? 0 : 1;
    },
    tileWant(panels){ return Math.max(1, Math.min(2, (panels || []).reduce((t, pn) => t + (pn.w ?? 1), 0))); },
    tileCols(w){ return w >= 2 * TILE_HALF + TILE_GAP ? Math.max(2, Math.min(8, Math.floor((w + TILE_GAP) / (TILE_MIN + TILE_GAP)))) : 1; },
    tileSpans(wants, cols, grows){
      cols = Math.max(1, cols | 0);
      const tiles = (wants || []).map((w, i) => ({ i, want: Math.max(1, Math.min(cols, w | 0 || 1)), grows: grows?.[i] !== false })), out = [];
      for (let k = 0; k < tiles.length;) {
        const row = [tiles[k++]];
        let left = cols - row[0].want;
        while (k < tiles.length && tiles[k].want <= left) { left -= tiles[k].want; row.push(tiles[k++]); }
        for (const t of row) t.span = t.want;
        const order = [...row].sort((a, b) => (b.grows - a.grows) || (b.want - a.want));
        for (let k = 0; left > 0 && order.some(t => t.span < 2 * t.want); k++) {
          const t = order[k % order.length];
          if (t.span < 2 * t.want) { t.span++; left--; }
        }
        for (const t of row) out.push({ i: t.i, span: t.span });
      }
      return out;
    },
    // ── The Sessions program's search box ───────────────────────────────
    // What a typed query names. A claude.ai session id or link, or a session
    // page's address, names one session; hex of seven or more characters with
    // a letter may be a short id, a Codex thread id or a commit's sha, so it is
    // asked as all three; anything else is words.
    queryKind(q){
      const s = String(q || '').trim();
      const link = s.match(/session_[A-Za-z0-9]{6,}/)?.[0];
      if (link) return { kind: 'id', id: link, sha: '' };
      const page = s.match(/session\.html#(?:[^#]*&)?id=([0-9a-f]{6,})/i)?.[1];
      if (page) return { kind: 'id', id: page.toLowerCase(), sha: '' };
      const hex = s.toLowerCase();
      if (/^(?=[0-9a-f-]*[a-f])[0-9a-f][0-9a-f-]{6,}$/.test(hex))
        return { kind: 'hex', id: hex, sha: /^[0-9a-f]{7,40}$/.test(hex) ? hex : '' };
      return { kind: 'text', id: '', sha: '' };
    },
    // EstateSearch.sessions' hits, strongest first: a session NAMED for the
    // words outranks one whose files or branch hold them, and both outrank one
    // where they were only said, since nearly every word was said somewhere.
    // A hit scores each kind of field it matched in once; ties go to the newer.
    rankSessions(hits){
      const W = { title: 8, summary: 5, ask: 4, files: 3, branch: 2, said: 2 };
      return (hits || []).map(h => ({ ...h,
        score: [...new Set((h.where || []).map(w => w.in))].reduce((t, k) => t + (W[k] || 1), 0) }))
        .sort((a, b) => (b.score - a.score) || String(b.day || '').localeCompare(String(a.day || '')));
    },
    // The finds log (web-tools-private lists/finds.json): each entry is a
    // question the owner asked and what answered it. An entry matches when
    // every word is in its title, question, answer or where it was asked;
    // newest first. `sessions` are the short ids its answer links.
    matchFinds(items, q){
      if (!String(q || '').trim()) return [];
      const hit = window.hasWords(q);
      return (Array.isArray(items) ? items : []).filter(it => it && typeof it.text === 'string'
        && hit(it.text, it.ask, it.note, it.session, it.asked?.title, it.asked?.standing)).map(it => ({ id: String(it.id || it.text), text: it.text, ask: String(it.ask || ''), note: String(it.note || ''),
        day: String(it.created_at || '').slice(0, 10),
        sessions: [...new Set([...String(it.note || '').matchAll(/session\.html#(?:[^)\s#]*&)?id=([0-9a-f]{6,})/gi)].map(m => m[1].toLowerCase()))] }))
        .sort((a, b) => b.day.localeCompare(a.day));
    },
  };
})();
