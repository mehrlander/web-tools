// alpineComponents/program.js — one program as a page, at
// ?view=program&program=<name>.
//
// A program organizes work around an ongoing concern (docs/CONSTELLATION.md,
// Projects and research): web-tools-private declares every program under
// `programs` in its .web-tools.json, and the program's folder holds its
// charter as README.md. A program may watch files in other repositories.
// This is the program's own space in the app, shaped as the Project view is: a
// masthead on one line (the program's icon, which brings its own tile and opens the
// shell's anchored menu over every program, then its name, its charter, the
// Map's mark, which opens the app views that display it in that same kind of
// menu and a read again) beside the program's tab row, each
// tab carrying its count as a badge. The scope is the Map's list's, not
// repeated here. The tabs are the
// charter's plots (its `## Plots` table), called areas in this file, the
// manifest and the address, as a
// dashboard of tiles, one an area, each showing the
// panels the manifest declares for it (programs[].areas); the measures drawn
// as weekly columns or point-in-time health snapshots; the latest commits
// to the files it watches; its open inquiries and, signed in, the talk on its
// charter and the progress digests. A tab the program has
// nothing for is left out. Where the pane is wide (a container query, about
// 1000px of pane) the Plots tab stands its tiles beside a side panel of what
// the Changes, Inquiries and Talk tabs hold, compactly: the commits by day, each
// marked with its areas' icons, the inquiries and the talk threads; a picked tile
// narrows the commits to its area and rides the address as &area=. The view
// moved here from the Map's Programs tab on 2026-11-18, where it was a page
// inside the Map under two rows of tabs; the Map keeps the list, on which
// every program compares with the others.
//
// The shell owns the address (programName, programTab, goProgram and
// goProgramTab in app/index.html), as it does Tending's, so a tab tap is a
// history entry and a link reopens the tab.
//
// THE DECLARATION IS READ ONE WAY, beside the component: window.Programs, which
// the Map's Programs list, this view and the shell's sidebar all draw from, so a
// program cannot be one thing in the list and another on its page. A namespace
// in a component file rather than a kit, because the sidebar's getter and the
// Map's list read it synchronously, and a component file runs before Alpine
// starts where a kit the app loads itself runs after (docs/loader.md,
// invariant 8; docs/code-layers.md, "A component beats a namespace").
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
//                                 claude.ai id), emoji, root (the declaring
//                                 repository's tracker)
//   Programs.standing(sources)    the standing sessions HOME declares outside
//                                 any program (`standing`): key, repo, name,
//                                 label, emoji, session, scope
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
//                                 rows as `read(path)` gave them at a head sha,
//                                 re-read only where `changed(kept, now)` names a
//                                 file at or under the path, all of them where it
//                                 cannot say: { rows: Map(path -> rows), reads,
//                                 failed, err }
//   Programs.readInquiries(repo, token)
//                                 a store's open and draft inquiry records
//                                 by their program: field:
//                                 { byProgram }, null when unreadable
//   Programs.readBoard(repo, ref, file, token)
//                                 a tracker's board.csv as open counts, for
//                                 the Map's Work tab:
//                                 { deck, doing, blocked, byProject, openByProject },
//                                 null when unreadable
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
//
// THE SESSIONS PROGRAM'S PAGE SEARCHES SESSIONS. Its masthead carries one box
// (SESSION_SEARCH below), since the caption on every reply links that page and
// the question a reader most often brings there is which session dealt with
// something. It runs no search of its own: EstateSearch.sessions for what was
// said or named (the same call the finder's Sessions pass and the floor
// panel's Sessions group make), sessionsById and commitSessions for an id,
// link or sha, and the registry's finds log. A hit opens the session page at
// the match; the floor panel lists the same answer beside any view.
(() => {
  const HUB = 'mehrlander/web-tools';
  // The tile grid's tracks: 13rem where the pane is wide, and two half-width
  // tiles down to TILE_HALF each, so a 360px phone keeps two columns.
  const TILE_MIN = 208, TILE_HALF = 132, TILE_GAP = 12;
  // A repo-relative path a declaration may name: no scheme, drive, query or
  // climb. The Map's workPath holds research and projects to the same rule.
  const safePath = p => typeof p === 'string' && !/[:\\\r\n?#]/.test(p) &&
    p.split('/').every(s => s && s !== '.' && s !== '..');
  const trackerAddr = t => {
    if (typeof t !== 'string' || !t) return '';
    if (safePath(t)) return t;
    const a = window.RepoAddress?.parse?.(t);
    return a && safePath(a.path) ? t : '';
  };
  const ICONS_ASKED = new Set();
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
  // The repository a declaring repository's programs were declared in before:
  // PR #1874 moved the program folders and their declarations from web-tools
  // to web-tools-private, and the notes store is append-only, so a note at a
  // charter's old public address is still on that charter.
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
  // A program's figures (programs[].figures), each a tab of its own: a flow
  // drawn from two CSVs of the declaring repository, its nodes (`id`,
  // `label`, and optionally `script`, `trigger`, `reads`, `writes`, `engine`,
  // `owner`, `confirmed`, `evidence`, `within`, `agent`, `model`, `prompt`,
  // `told`, `resources`) and its edges (`from`, `to`, and optionally `via`,
  // `confirmed`). A key the built-in tabs use is dropped.
  // `bands` ({ by, rows: [{ key, label, note }] }) draws the flow in
  // rows, top to bottom, by the nodes' `by` column (Diagram.flow's bands).
  // `layout` 'lanes' (with `lanes`, { by, rows: [{ key, label, icon, note }] })
  // or 'stages' (with `stages`, { by, rows: [{ key, label, cols }] }) draws
  // the figure as HTML lanes with kits/figure-lanes.js instead, while its
  // rows carry the columns that layout reads; otherwise it is the flow.
  const TAB_KEYS = ['areas', 'measures', 'changes', 'tasks', 'talk', 'progress'];
  const csvPath = v => typeof v === 'string' && /\.csv$/.test(v) && safePath(v) ? v : '';
  // Every figure key read so far, so the shell takes one as a program tab
  // (Programs.figureTab) and drops any other unknown tab.
  const FIGURE_TABS = new Set();
  const figuresOf = v => (Array.isArray(v) ? v : [])
    .filter(f => f && /^[a-z][a-z0-9-]*$/.test(f.key) && !TAB_KEYS.includes(f.key) && csvPath(f.nodes) && csvPath(f.edges))
    .map(f => (FIGURE_TABS.add(f.key), { key: f.key, label: word(f.label) || f.key, icon: glyphClass(f.icon) || 'ph-flow-arrow',
      nodes: f.nodes, edges: f.edges, caption: word(f.caption), bands: bandsOf(f.bands),
      layout: ['lanes', 'stages'].includes(f.layout) ? f.layout : '', lanes: groupsDecl(f.lanes), stages: groupsDecl(f.stages) }));
  // A lanes or stages declaration, kept as written for kits/figure-lanes.js,
  // which reads only the keys it knows.
  const groupsDecl = v => {
    const by = typeof v?.by === 'string' && /^[a-z][a-z0-9_]*$/.test(v.by) ? v.by : '';
    const rows = (Array.isArray(v?.rows) ? v.rows : []).filter(b => b && typeof b.key === 'string' && b.key)
      .map(b => ({ key: b.key, label: word(b.label) || b.key, icon: glyphClass(b.icon), note: word(b.note),
        ...(Array.isArray(b.cols) ? { cols: b.cols.map(word) } : {}) }));
    return by ? { by, rows } : null;
  };
  const bandsOf = v => {
    const by = typeof v?.by === 'string' && /^[a-z][a-z0-9_]*$/.test(v.by) ? v.by : '';
    const rows = (Array.isArray(v?.rows) ? v.rows : []).filter(b => b && typeof b.key === 'string' && b.key)
      .map(b => ({ key: b.key, label: word(b.label) || b.key, note: word(b.note) }));
    return by && rows.length ? { by, rows } : null;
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
  const modelBadge = r => {
    if (!r?.engine || r.engine === 'none' || String(r.within || '').trim()) return '';
    const agent = String(r.agent || '').split(/[;(]/)[0].trim();
    const model = String(r.model || '').split(/[;(]/)[0].trim().replace(/^gemini-/, '');
    return [agent, model].filter(Boolean).join(' · ');
  };
  // A box's trigger line: its first clause (to a semicolon), without
  // parentheticals, cut at a word near CLAUSE_MAX. The detail row and the
  // box's hover title keep the whole trigger.
  const CLAUSE_MAX = 56;
  const clause = str => {
    const v = String(str || '').split(';')[0].replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
    if (v.length <= CLAUSE_MAX) return v;
    const cut = v.slice(0, CLAUSE_MAX + 1).replace(/[\s,]+\S*$/, '');
    return (cut || v.slice(0, CLAUSE_MAX)) + '…';
  };
  window.Programs = {
    figureTab(k){ return FIGURE_TABS.has(k); },
    blobRefs: blobList,
    // A figure's rows as Diagram.flow takes them: a node a row, titled by
    // `label` over its script's file name, with its short worker/model line
    // (on top-level model calls), its trigger and its owner program's label;
    // a row that calls a model (`engine` other than none) in the primary tone,
    // any other white (plain), and one not confirmed in code dashed, as is an
    // edge. `owners` maps a program name to its label; the owner is named
    // only where it is not `self`, the program the figure is drawn for. An
    // edge's `via` is shown in the picked node's row, not in a hover title.
    // With `bands`, each node takes its band from the `by` column, and a row
    // naming another in `within` is drawn inside it.
    flowOf(nodeRows, edgeRows, owners = {}, self = '', bands = null){
      const no = v => String(v || '').trim().toLowerCase() === 'no';
      const nodes = (nodeRows || []).filter(r => r?.id && r.label).map(r => {
        const owner = String(r.owner || '').trim();
        return { key: r.id, title: r.label, sub: String(r.script || '').split(/[:/]/).pop(),
          lines: [modelBadge(r), clause(r.trigger), owner && owner !== self && 'Owner: ' + (owners[owner] || owner)].filter(Boolean),
          tip: r.trigger || '',
          tone: no(r.confirmed) ? 'ghost' : r.engine && r.engine !== 'none' ? 'primary' : 'plain',
          ...(bands ? { band: String(r[bands.by] || '').trim(), within: String(r.within || '').trim() } : {}) };
      });
      const edges = (edgeRows || []).filter(e => e?.from && e.to)
        .map(e => ({ from: e.from, to: e.to, dashed: no(e.confirmed) }));
      return { nodes, edges };
    },
    HOME,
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
    // Rows ordered as the reading list for linked-swiper (by bands, with any
    // `within` nested rows immediately after their host).
    figureList(nodeRows, edgeRows, owners = {}, self = '', bands = null){
      const valid = (nodeRows || []).filter(r => r?.id && r.label);
      const validIds = new Set(valid.map(r => r.id));
      const no = v => String(v || '').trim().toLowerCase() === 'no';
      const itemFor = (r, band, bandLabel, depth) => ({
        id: r.id,
        label: r.label,
        sub: modelBadge(r) || String(r.script || '').split(/[:/]/).pop(),
        band,
        bandLabel,
        within: String(r.within || '').trim(),
        depth,
        tone: no(r.confirmed) ? 'ghost' : (r.engine && r.engine !== 'none' ? 'primary' : 'plain'),
      });
      const orderGroup = (rows, band, bandLabel) => {
        const ids = new Set(rows.map(r => r.id));
        const kids = new Map();
        const top = [], orphans = [];
        for (const r of rows) {
          const w = String(r.within || '').trim();
          if (w && ids.has(w)) {
            if (!kids.has(w)) kids.set(w, []);
            kids.get(w).push(r);
          } else if (w && validIds.has(w)) {
            orphans.push(r);
          } else {
            top.push(r);
          }
        }
        const out = [];
        for (const r of top) {
          out.push(itemFor(r, band, bandLabel, 0));
          for (const c of (kids.get(r.id) || [])) out.push(itemFor(c, band, bandLabel, 1));
        }
        for (const r of orphans) out.push(itemFor(r, band, bandLabel, 1));
        return out;
      };
      const groups = [];
      if (bands && bands.by && Array.isArray(bands.rows) && bands.rows.length) {
        const known = new Set(bands.rows.map(b => b.key));
        for (const b of bands.rows) {
          const bandLabel = b.label || b.key;
          const rows = valid.filter(r => String(r[bands.by] || '').trim() === b.key);
          const items = orderGroup(rows, b.key, bandLabel);
          if (items.length) groups.push({ key: b.key, label: bandLabel, items });
        }
        const rest = valid.filter(r => !known.has(String(r[bands.by] || '').trim()));
        if (rest.length) groups.push({ key: '', label: 'Other', items: orderGroup(rest, '', 'Other') });
      } else if (valid.length) {
        groups.push({ key: '', label: '', items: orderGroup(valid, '', '') });
      }
      return { groups, items: groups.flatMap(g => g.items) };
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
            figures: figuresOf(p.figures),
            // The program's standing session, as its claude.ai id
            // (`session_<id>`): the same declaration
            // skills/hooks/session-detail-caption.py's standing() reads.
            session: typeof p.session === 'string' && /^session_[A-Za-z0-9]+$/.test(p.session) ? p.session : '',
            emoji: typeof p.emoji === 'string' ? p.emoji : '',
            root: { kind: 'repo', repo: s.repo, ref: s.ref || '',
              tracker: trackerAddr(s.config.tracker) } })));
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
                     emoji: typeof p.emoji === 'string' ? p.emoji : '', session: p.session, scope: typeof p.scope === 'string' ? p.scope : '' };
          }));
    },
    // Read at the declaration's revision, so a branch that adds or moves a
    // mark shows it; asked once per file, outside the render that wanted it.
    iconSrc(p){
      if (!p?.iconFile || !window.GH) return '';
      icons ||= window.Alpine?.reactive ? window.Alpine.reactive({}) : {};
      colors ||= window.Alpine?.reactive ? window.Alpine.reactive({}) : {};
      const key = p.repo + '@' + (p.ref || '') + ':' + p.iconFile;
      if (!ICONS_ASKED.has(key)) {
        ICONS_ASKED.add(key);
        queueMicrotask(() => new window.GH({ token: window.TOKEN, repo: p.repo, ref: p.ref || 'main' }).get(p.iconFile)
          .then(j => { icons[key] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(j.text); colors[key] = fillOf(j.text); })
          .catch(() => {}));
      }
      return icons[key] || '';
    },
    // Read with the icon, from the same bytes.
    color(p){
      if (!p?.iconFile) return '';
      window.Programs.iconSrc(p);
      return colors?.[p.repo + '@' + (p.ref || '') + ':' + p.iconFile] || '';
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
    // A program page asked GitHub for the commits of every linked or watched
    // path on every open: 77 reads for the Sessions program's heat grids,
    // revalidated even when nothing had moved (measured 2026-12-12). This
    // keeps each path's rows in IndexedDB under `key` with the head sha they
    // were read at. An open asks for the head (`head()`, one read); at the
    // kept head every path is served from the store, and past it one compare
    // (`changed(keptHead, head)`, the files that differ) names the paths to
    // read again. A path is stale when a changed file is the path or lies
    // under it. Where either answer is missing (no head, a compare that fails
    // or runs past GitHub's 300 files) every path is read, as before.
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
      const rows = new Map();
      let reads = 0, failed = 0, err = '';
      await Promise.all((paths || []).map(async p => {
        if (fresh?.has(p)) { rows.set(p, kept.byPath[p]); return; }
        reads++;
        try { rows.set(p, await read(p)); } catch (e) { failed++; err ||= String(e?.message || e); }
      }));
      if (store && now && rows.size) {
        try { await store.putMany([[key, JSON.stringify({ head: now, byPath: Object.fromEntries(rows) })]]); } catch {}
      }
      return { rows, reads, failed, err };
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
        bySha.set(c.sha, { sha: c.sha, short: c.short || c.sha.slice(0, 7), date: c.date, subject: c.subject || '', url: c.url || '', paths: [...(c.paths || [])] });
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
    // A store's open and draft inquiries, by the program: each names, read
    // through the InquiryRecords kit's readAll (one fresh tree read, and a
    // blob only for a record this browser has not kept by sha), which falls
    // back from inquiries/ to tracker/inquiries/ while the records move.
    async readInquiries(repo, token, fresh = false){
      try {
        if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js');
        try { if (!window.UserCalls) await window.gh?.load?.('kits/user-calls.js'); } catch {}
        const R = window.InquiryRecords, gh = new window.GH({ token: token || '', repo, ref: 'main' });
        const byProgram = {};
        if (typeof R.readAll === 'function' && typeof gh.req === 'function' && typeof gh._blobBytes === 'function') {
          const { dir, records } = await R.readAll(gh, { fresh });
          for (const rec of records || []) {
            const r = R.parse(rec.name, rec.text, dir);
            if (r?.program && ['open', 'draft'].includes(r.status))
              (byProgram[r.program] ||= []).push({ id: r.id, title: r.title, status: r.status, repo, ref: 'main', path: r.file });
          }
          return { byProgram };
        }
        const { dir, entries } = await R.list(gh);
        const names = entries.filter(e => e.type === 'file' && /\.md$/.test(e.name)).map(e => e.name);
        for (const r of await Promise.all(names.map(async n => R.parse(n, (await gh.get(dir + '/' + n)).text, dir))))
          if (r?.program && ['open', 'draft'].includes(r.status))
            (byProgram[r.program] ||= []).push({ id: r.id, title: r.title, status: r.status, repo, ref: 'main', path: r.file });
        return { byProgram };
      } catch { return null; }
    },
    // A tracker board's open rows by project, for the Map's Work tab until
    // tracker tasks are removed: the board file's own folder plus the row's
    // href is the task file.
    async readBoard(repo, ref, file, token){
      try {
        const gh = new window.GH({ token: token || '', repo, ref: ref || 'main' });
        const rows = window.Csv.rows((await gh.get(file)).text);
        const n = s => rows.filter(r => r.status === s).length, byProject = {}, openByProject = {};
        const dir = file.includes('/') ? file.slice(0, file.lastIndexOf('/') + 1) : '';
        for (const r of rows) if (r.project && ['backlog', 'in-progress', 'blocked'].includes(r.status)) {
          byProject[r.project] = (byProject[r.project] || 0) + 1;
          (openByProject[r.project] ||= []).push({ id: r.id, title: r.title || r.id, status: r.status,
            repo, ref: ref || 'main', path: dir + (r.href || 'tasks/' + r.id + '.md') });
        }
        return { deck: n('backlog'), doing: n('in-progress'), blocked: n('blocked'), byProject, openByProject };
      } catch { return null; }
    },
    // A measure's file name; its locator stays in the row's peek target.
    measureName(m){ return String(m).split(':').pop().split('/').pop(); },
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
      const terms = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
      if (!terms.length) return [];
      return (Array.isArray(items) ? items : []).filter(it => it && typeof it.text === 'string').filter(it => {
        const hay = [it.text, it.ask, it.note, it.session, it.asked?.title, it.asked?.standing].filter(Boolean).join(' ').toLowerCase();
        return terms.every(t => hay.includes(t));
      }).map(it => ({ id: String(it.id || it.text), text: it.text, ask: String(it.ask || ''), note: String(it.note || ''),
        day: String(it.created_at || '').slice(0, 10),
        sessions: [...new Set([...String(it.note || '').matchAll(/session\.html#(?:[^)\s#]*&)?id=([0-9a-f]{6,})/gi)].map(m => m[1].toLowerCase()))] }))
        .sort((a, b) => b.day.localeCompare(a.day));
    },
  };
})();

document.addEventListener('alpine:init', function() {
  const HUB = 'mehrlander/web-tools';
  // A program page's recent changes: at most this many, read from at most this
  // many watched paths when signed out (loadCommits), and the days the count
  // of recent commits looks back (recent).
  const PROGRAM_COMMITS = 15, PROGRAM_PUBLIC_PATHS = 8, PROGRAM_RECENT_DAYS = 14;
  // An area's heat grid: its weeks, a row each, and the pages of a hundred
  // commits read a linked path at most, which a regenerated registry can run
  // past in four weeks.
  const PROGRAM_HEAT_WEEKS = 4, PROGRAM_HEAT_PAGES = 4;
  // The side panel's commits drawn at first, whole days at a time, and how
  // many more each tap on what is left draws.
  const RAIL_STEP = 60, RAIL_NONE = Object.freeze([]);
  // The program whose page carries the session search, the session page a hit
  // opens, and the finds log, read once per registry.
  const SESSION_SEARCH = 'sessions', SESSION_PAGE = '../pages/session.html#id=';
  const FINDS_PATH = 'lists/finds.json', FINDS = new Map();
  // The web-tools ref the hub's declarations are read at: the selection, else
  // ?use=, else main, as the Map reads them, so a preview of a branch shows the
  // branch's programs.
  const useRef = () => {
    try { return window.GH?.refFor?.(HUB) || new URLSearchParams(location.search).get('use') || 'main'; }
    catch { return 'main'; }
  };
  // Another repository's ref: what the selection names for it, else main.
  const selRef = (repo, path) => window.GH?.refFor?.(repo, path) || 'main';
  // The weeks a tile's sparkline draws at most, the newest; the Measures tab
  // draws them all.
  const TILE_WEEKS = 26;
  // A measure file's weekly view, by the parsed file it came from, so drawing a
  // measure never writes reactive state.
  const MEASURE_VIEWS = new WeakMap();
  // A panel's drawing, by the registry rows it came from and the panel's
  // declaration, so drawing a tile never regroups rows it already grouped.
  const PANEL_VIEWS = new WeakMap();
  const memoPanel = (rows, sig, make) => {
    const raw = window.Alpine?.raw ? window.Alpine.raw(rows) : rows;
    let at = PANEL_VIEWS.get(raw);
    if (!at) PANEL_VIEWS.set(raw, at = new Map());
    if (!at.has(sig)) at.set(sig, make(raw));
    return at.get(sig);
  };
  // A file's bytes on raw.githubusercontent, which is not rate-limited, and a
  // page on the repository's Pages site.
  const rawUrl = (p, path) => 'https://raw.githubusercontent.com/' + p.repo + '/' + (p.ref || 'main') + '/' + path;
  const pagesUrl = (p, path) => { const [owner, name] = p.repo.split('/'); return 'https://' + owner + '.github.io/' + name + '/' + path; };
  // An area's heat grid, by the commits it was counted from, kept outside the
  // component so drawing a tile never writes reactive state.
  const HEATS = new WeakMap();
  // Default question titles and series labels for measures whose JSON files
  // have not yet added optional measure/1 metadata fields.
  const MEASURE_DEFAULTS = {
    'render-links.json': {
      title: 'Do page turns hand over a working render link?',
      seriesLabel: 'Weekly share of turns touching a web page',
    },
    'closings.json': {
      title: 'How do assistant turns close?',
      seriesLabel: 'Weekly share of recorded turn closings',
    },
    'daily.json': {
      title: "Do main's full test runs pass, and how fast are they?",
      workingMeans: 'Main full runs pass; suite wall time and accumulated process time stay lean',
      seriesLabel: 'Weekly pass share of full test runs on main',
      dailyLabel: 'Daily suite medians',
    },
    'landings.json': {
      title: 'How often does the owner have to ask whether work landed?',
      seriesLabel: 'Weekly share of sessions',
    },
    'vendored.json': {
      title: 'Are vendored copies in sync with their sources?',
    },
  };
  // Inquiry reads already started, by store repo, kept outside the component
  // so a render that asks for them never writes reactive state it read.
  const INQUIRIES = new Map();
  // The store pathReads keeps per-path commit reads in (the user-calls
  // shaStore, used here as a key to text store), the head a ref is at, and
  // the files two heads differ by: null where GitHub cannot list them all.
  const keptPaths = () => { try { return window.UserCalls?.shaStore?.('wt-program-paths') || null; } catch { return null; } };
  const headOf = async (gh, ref, fresh) => /^[0-9a-f]{40}$/i.test(ref) ? ref
    : (await gh.req('git/ref/heads/' + encodeURI(ref), fresh ? { cache: 'no-store' } : {}))?.object?.sha || '';
  const changedFiles = async (gh, a, b) => {
    const d = await gh.req('compare/' + a + '...' + b + '?per_page=1');
    const files = Array.isArray(d?.files) ? d.files : null;
    if (!files || d.status === 'behind' || d.status === 'diverged' || files.length >= 300) return null;
    return files.flatMap(f => [f.filename, f.previous_filename].filter(Boolean));
  };
  // A hidden tab holds the view's reads: while document.hidden, whenShown
  // keeps `then` under `key` (the latest per key wins), arms one
  // visibilitychange listener per component, and returns true so the caller
  // reads nothing; once the tab is visible it runs each kept `then`. A
  // visible tab returns false at once.
  // Kept outside Alpine's reactive state, so an effect that asks never
  // depends on the waiting list.
  const SHOWN = new WeakMap();
  // Each read the view starts on its own runs as a job (gh-boot.js, the job
  // ledger), so the Traffic page can say which calls it made and why. A loader
  // checks its guards first and only then re-enters itself inside the job,
  // passing IN_JOB, so the page's effect, which re-runs on every write, opens
  // no job for a read it skips. Its cause is 'tap' for a refresh (force),
  // else 'arrival'.
  const asJob = (name, cause, fn) => window.__job ? window.__job(name, { cause }, fn) : fn();
  const IN_JOB = Symbol('in a job');
  const whenShown = (cmp, key, then) => {
    if (typeof document === 'undefined' || !document.hidden) return false;
    const armed = SHOWN.has(cmp);
    if (!armed) SHOWN.set(cmp, new Map());
    SHOWN.get(cmp).set(key, then);
    if (!armed) {
      const h = () => {
        if (document.hidden) return;
        document.removeEventListener('visibilitychange', h);
        const runs = SHOWN.get(cmp); SHOWN.delete(cmp);
        for (const run of runs?.values() || []) run();
      };
      document.addEventListener('visibilitychange', h);
    }
    return true;
  };
  // An idea board in the takeover reads its cfg from a window key, one per mount (mountBoard).
  let BOARD_MOUNTS = 0;
  // The charter's bytes, by repo@ref:path, so the deck shows what the Areas
  // tab read without a second read.
  const CHARTERS = new Map();
  // Live linked-swiper instances, opened takeover decks, and ResizeObservers for
  // figure tabs; kept outside Alpine reactive state.
  const FIG_SWIPERS = new WeakMap();
  const FIG_DECKS = new WeakMap();
  const FIG_MOUNTING = new WeakSet();
  const FIG_ROS = new Set();
  // The Map's chip shape, for the measures' legend.
  const chip = 'shrink-0 flex items-center gap-1.5 rounded-full px-2.5 py-1 max-sm:px-2 max-sm:py-0.5 text-sm whitespace-nowrap transition-colors';
  const chipOn = 'bg-primary/10 text-primary';
  const chipOff = 'bg-base-200/60 text-base-content/60 hover:text-base-content';
  // The Markdown helpers the Areas tab needs. The Map keeps its own copies
  // for its other readers; these three are small and pure.
  let markedP = null;
  const loadMarked = () => markedP ||= window.marked ? Promise.resolve() :
    new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/marked/lib/marked.umd.js';
      s.onload = res; s.onerror = () => { markedP = null; rej(new Error('marked failed to load')); };
      document.head.appendChild(s);
    });
  // The first table under a `## <heading>`, before the next heading of that
  // level or above: its header cells and its rows, cell by cell as written.
  // A cell splits on an unescaped pipe. Null where the section has no table.
  const mdSectionTable = (md, heading) => {
    const lines = String(md || '').split('\n'), want = '## ' + heading.toLowerCase();
    const cells = l => l.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
    const at = lines.findIndex(l => l.trim().toLowerCase() === want);
    if (at < 0) return null;
    let i = at + 1;
    while (i < lines.length && !/^#{1,2}\s/.test(lines[i]) && !lines[i].trim().startsWith('|')) i++;
    if (i >= lines.length || !lines[i].trim().startsWith('|')) return null;
    const rows = [];
    for (let j = i + 2; j < lines.length && lines[j].trim().startsWith('|'); j++) rows.push(cells(lines[j]));
    return { head: cells(lines[i]), rows };
  };
  // A document's first paragraph of prose: past any frontmatter, headings,
  // tables, quotes and rules, its lines joined.
  const mdLead = md => (String(md || '').replace(/^---\n[\s\S]*?\n---\n/, '').split(/\n\s*\n/)
    .find(b => b.trim() && !/^\s*(#|\||>|---|```)/.test(b)) || '').replace(/\s+/g, ' ').trim();
  // Inline Markdown as HTML: links open in a new tab and wear the link style,
  // and `resolve` turns a relative href into one that means something here.
  // `tag` sees each link with its href as written.
  const inlineMd = (s, resolve, tag, plain) => {
    if (!s) return '';
    const d = document.createElement('div');
    d.innerHTML = window.marked?.parseInline ? window.marked.parseInline(s) : window.esc(s);
    for (const a of d.querySelectorAll('a[href]')) {
      const h = a.getAttribute('href');
      tag?.(a, h);
      if (!/^(https?:|#)/.test(h) && resolve) a.setAttribute('href', resolve(h) || h);
      a.setAttribute('target', '_blank');
      a.className = plain ? '' : 'link link-primary';
    }
    for (const c of d.querySelectorAll('code')) plain && c.closest('a') ? c.replaceWith(c.textContent) : (c.className = 'font-mono');
    return d.innerHTML;
  };
  const textOf = html => { const d = document.createElement('div'); d.innerHTML = html || ''; return d.textContent.trim(); };

  // Readers in the sidebar, Plots tab and file deck can arrive together.
  // Share the in-flight read, but let a failed request be retried.
  const charterText = (p, force = false) => {
    const ref = p.ref || 'main', key = p.repo + '@' + ref + ':' + p.charter;
    if (force || !CHARTERS.has(key)) {
      const read = new window.GH({ token: window.TOKEN, repo: p.repo, ref }).get(p.charter)
        .then(file => file.text);
      CHARTERS.set(key, read);
      read.catch(() => { if (CHARTERS.get(key) === read) CHARTERS.delete(key); });
    }
    return CHARTERS.get(key);
  };
  const plotRows = table => (table?.rows || []).filter(row => row[0]);
  Alpine.data('programPlots', () => ({
    plotNames: [], plotMessage: '', plotFailed: false, _plotKey: '',
    async readPlots(p, auth, retry = false){
      const ref = p.ref || selRef(p.repo, '.web-tools.json');
      const key = [auth, p.repo, ref, p.charter].join(':');
      if (!p.charter || (!retry && key === this._plotKey)) return;
      this._plotKey = key;
      this.plotNames = [];
      this.plotFailed = false;
      this.plotMessage = 'Loading plots…';
      try {
        const text = await asJob('Program: sidebar plots', 'tap', () => charterText({ ...p, ref }, retry));
        const rows = plotRows(mdSectionTable(text, 'Plots'));
        if (rows.some(([label]) => /[\[*_`<]/.test(label))) await loadMarked().catch(() => {});
        if (key !== this._plotKey) return;
        this.plotNames = rows.map(([label]) => textOf(inlineMd(label)));
        this.plotMessage = rows.length ? '' : 'No plots in the charter.';
      } catch {
        if (key !== this._plotKey) return;
        this.plotFailed = true;
        this.plotMessage = 'Plots unavailable.';
      }
    },
  }));

  // A document an area links: its icon by kind, and its name: a folder's
  // whole path, a file's last segment, with its folder where the name is a
  // folder's index (README.md, SKILL.md), which says nothing alone.
  const DOC_ICONS = { md: 'ph-file-text', csv: 'ph-file-csv', json: 'ph-file-code', html: 'ph-file-html', js: 'ph-file-js', mjs: 'ph-file-js', py: 'ph-file-py' };
  const docIcon = path => path.endsWith('/') ? 'ph-folder' : DOC_ICONS[path.split('.').pop().toLowerCase()] || 'ph-file';
  const docName = path => {
    if (path.endsWith('/')) return path;
    const s = path.split('/'), base = s.pop();
    return (/^(README|SKILL|index)\.\w+$/i.test(base) && s.length ? s.pop() + '/' : '') + base;
  };
  // Whether a Measures cell names a file: the path whole, not inside a longer one.
  const namesPath = (cell, path) => new RegExp('(^|[^\\w.-])' + path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w./-])').test(String(cell || ''));

  // A program's measures, drawn (measureView), side by side where the pane
  // holds two, each with `p` in scope.
  const measures = `
                  <div x-show="p.measures.length" class="grid grid-cols-1 gap-x-10 gap-y-8 pt-1 pb-5" :class="p.measures.length > 1 && '@4xl:grid-cols-2'">
                    <template x-for="m in p.measures" :key="m">
                      <div class="min-w-0 flex flex-col" :data-program-measure="measureName(m)">
                        <div class="mb-3">
                          <h3 class="text-base font-semibold leading-snug" data-measure-title x-text="measureTitle(p, m)"></h3>
                          <div class="flex items-center gap-2 flex-wrap mt-0.5 text-xs text-base-content/50">
                            <a x-blob="measurePeek(m)" class="font-mono hover:text-primary" data-measure-source x-text="measureName(m)"></a>
                            <span x-show="measureView(m)?.generated"
                                  x-text="(measureView(m)?.generatedVerb || 'written') + ' ' + agoOf(measureView(m)?.generated || '')"></span>
                            <button type="button" x-show="measureView(m)?.caveats.length" data-chart-tip
                                    @click="toggleChartTip('notes:' + m, $el, measureNotes(m))"
                                    class="text-base-content/40 hover:text-primary" aria-label="How to read this measure">
                              <i class="ph ph-info"></i></button>
                          </div>
                          <p x-show="measureMeans(p, m)" class="flex items-start gap-1.5 mt-1.5 text-sm text-base-content/70" data-measure-means>
                            <i class="ph ph-target text-sm text-primary/70 shrink-0 mt-0.5" aria-hidden="true"></i>
                            <span x-html="measureMeans(p, m)"></span></p>
                        </div>
                        <p x-show="measureState(m) === 'loading'" class="text-base text-base-content/40">Loading…</p>
                        <p x-show="measureState(m) === 'locked'" class="text-base text-base-content/50">Sign in to read it.</p>
                        <p x-show="measureState(m) === 'missing'" class="text-base text-base-content/50">
                          Not written yet at <span class="font-mono text-sm" x-text="m"></span></p>
                        <p x-show="measureState(m) === 'error'" class="text-sm text-error font-mono break-all" x-text="measureData[m]?.err"></p>
                        <p x-show="measureState(m) === 'ok' && !measureView(m)" class="text-base text-base-content/50">Not a shape this view draws.</p>
                        <template x-if="measureView(m) && measureView(m).kind !== 'snapshot'">
                          <div>
                            <p x-show="measureSeriesLabel(m)" class="text-xs font-medium text-base-content/55 mb-1.5" data-measure-series-label x-text="measureSeriesLabel(m)"></p>
                            <!-- The figure's legend, with values, so it wraps rather
                                 than scrolling the marked category out of view; its
                                 chips mark a category and filter nothing. -->
                            <div class="flex flex-wrap items-center gap-1.5 mb-3" role="radiogroup" aria-label="Marked category">
                              <template x-for="c in measureCats(m)" :key="c.key">
                                <button type="button" role="radio" :aria-checked="String(measureMarkOf(m) === c.key)"
                                        @click="measureMark[m] = c.key" :data-title-tip="c.tip || null"
                                        class="${chip}" :class="measureMarkOf(m) === c.key ? '${chipOn}' : '${chipOff}'">
                                  <span x-text="c.glyph && measureMarkOf(m) !== c.key ? c.glyph : c.label"></span><span class="opacity-60 tabular-nums" x-text="c.last"></span></button>
                              </template>
                            </div>
                            <div class="overflow-x-auto" x-init="requestAnimationFrame(() => requestAnimationFrame(() => $el.scrollLeft = $el.scrollWidth))">
                              <div class="flex items-stretch gap-1 sm:gap-1.5">
                                <div class="shrink-0 flex flex-col items-end gap-1 pr-1 text-xs text-base-content/40" aria-hidden="true">
                                  <span>&nbsp;</span><span class="h-36"></span><span class="leading-4">&nbsp;<br>week</span>
                                  <span x-text="(measureView(m)?.unit || '').split(' ').pop()"></span>
                                </div>
                                <template x-for="w in measureWeeks(m)" :key="w.week">
                                  <div class="flex-1 min-w-5 flex flex-col items-center gap-1">
                                    <span class="text-xs tabular-nums text-primary" x-text="w.share"></span>
                                    <button type="button" data-chart-tip
                                            @click="toggleChartTip('m:' + m + ':' + w.week, $el, measureTip(m, w))"
                                            @mouseenter="hoverChartTip('m:' + m + ':' + w.week, $el, measureTip(m, w))" @mouseleave="leaveChartTip()"
                                            :aria-label="'Week of ' + weekLabel(w.week) + ': ' + (w.share || 'none')"
                                            class="w-full h-36 flex flex-col-reverse rounded-sm overflow-hidden bg-base-200/50"
                                            :class="[w.partial ? 'opacity-50' : '', chartTipIs('m:' + m + ':' + w.week) ? 'ring-2 ring-[var(--color-primary)]/40' : '']">
                                      <template x-for="s in w.segs" :key="s.key">
                                        <span class="block w-full shrink-0" :class="s.cls" :style="'height:' + s.pct + '%'"></span>
                                      </template>
                                    </button>
                                    <span class="text-xs text-base-content/60 tabular-nums text-center leading-4"><span class="block" x-text="w.parts.mon || ' '"></span><span class="block" x-text="w.parts.day"></span></span>
                                    <span class="text-xs text-base-content/30 tabular-nums" x-text="w.n.toLocaleString()"></span>
                                  </div>
                                </template>
                              </div>
                            </div>
                            <!-- A figure the file gives each day, a bar a day; its
                                 chips pick which, with the last day's value. -->
                            <div x-show="measureView(m)?.vals.length" class="mt-5" data-measure-daily>
                              <p x-show="measureDailyLabel(m)" class="text-xs font-medium text-base-content/55 mb-1.5" data-measure-daily-label x-text="measureDailyLabel(m)"></p>
                              <div class="flex flex-wrap items-center gap-1.5 mb-3" role="radiogroup" aria-label="Daily figure">
                                <template x-for="c in measureView(m)?.vals || []" :key="c.key">
                                  <button type="button" role="radio" :aria-checked="String(measureValueOf(m) === c.key)"
                                          @click="measureValue[m] = c.key"
                                          class="${chip}" :class="measureValueOf(m) === c.key ? '${chipOn}' : '${chipOff}'">
                                    <span x-text="c.name"></span><span class="opacity-60 tabular-nums" x-text="measureDayLast(m, c.key)"></span></button>
                                </template>
                              </div>
                              <div class="overflow-x-auto" x-init="requestAnimationFrame(() => requestAnimationFrame(() => $el.scrollLeft = $el.scrollWidth))">
                                <div class="flex items-stretch gap-0.5">
                                  <template x-for="d in measureDays(m)" :key="d.day">
                                    <div class="flex-1 min-w-3 max-w-8 flex flex-col items-center gap-1">
                                      <div class="w-full h-24 flex flex-col-reverse rounded-sm overflow-hidden bg-base-200/50"
                                           :data-title-tip="d.day + ': ' + d.label" :aria-label="d.day + ': ' + d.label" role="img">
                                        <span class="block w-full shrink-0 bg-primary/70" :style="'height:' + d.pct + '%'"></span>
                                      </div>
                                      <span class="text-xs text-base-content/60 tabular-nums text-center leading-4"><span class="block" x-text="d.mon || ' '"></span><span class="block" x-text="d.date"></span></span>
                                    </div>
                                  </template>
                                </div>
                              </div>
                            </div>
                            <!-- One recorded run beside the series, as the file states it. -->
                            <template x-if="measureView(m)?.latest">
                              <div class="mt-5 flex flex-col gap-2" data-measure-latest>
                                <div class="flex items-baseline gap-2 flex-wrap text-sm">
                                  <a x-blob="measureLatestPeek(m)" class="font-medium hover:text-primary" x-text="measureView(m).latest.title"></a>
                                  <span x-show="measureView(m).latest.at" class="text-base-content/40" x-text="agoOf(measureView(m).latest.at)"></span>
                                </div>
                                <dl class="flex gap-x-5 gap-y-1 flex-wrap text-sm">
                                  <template x-for="r in measureView(m).latest.rows" :key="r[0]">
                                    <div class="flex gap-2"><dt class="text-base-content/60" x-text="r[0]"></dt><dd class="tabular-nums" x-text="r[1]"></dd></div>
                                  </template>
                                </dl>
                              </div>
                            </template>
                          </div>
                        </template>
                        <!-- A point-in-time snapshot of items (such as vendored files):
                             proportional status strip, filter chips, and drifted/filtered list. -->
                        <template x-if="measureView(m)?.kind === 'snapshot'">
                          <div class="flex flex-col gap-3 min-w-0" data-measure-snapshot>
                            <div class="flex flex-col gap-1.5">
                              <div class="flex items-baseline gap-2 flex-wrap text-sm">
                                <span class="font-medium tabular-nums" x-text="measureView(m).snapshot.inSync + ' of ' + measureView(m).snapshot.total + ' in sync'"></span>
                                <span x-show="measureView(m).snapshot.drifted > 0" class="text-warning tabular-nums"
                                      x-text="'· ' + measureView(m).snapshot.drifted + ' out of sync'"></span>
                                <span x-show="measureView(m).snapshot.drifted === 0" class="text-primary">· All current</span>
                              </div>
                              <div class="h-2 w-full rounded-full overflow-hidden flex bg-base-200/80" data-snapshot-bar role="img"
                                   :aria-label="measureView(m).snapshot.inSync + ' of ' + measureView(m).snapshot.total + ' in sync'">
                                <template x-for="s in measureView(m).snapshot.segs" :key="s.key">
                                  <span class="block h-full shrink-0 transition-[width]" :class="s.cls" :style="'width:' + s.pct + '%'"
                                        :data-title-tip="s.label + ': ' + s.n + ' of ' + measureView(m).snapshot.total"></span>
                                </template>
                              </div>
                            </div>
                            <div class="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Filter files">
                              <template x-for="f in measureSnapshotFilters(m)" :key="f.key">
                                <button type="button" role="radio" :aria-checked="String(measureSnapshotFilterOf(m) === f.key)"
                                        @click="measureFilter[m] = f.key" :data-snapshot-filter="f.key"
                                        class="${chip}" :class="measureSnapshotFilterOf(m) === f.key ? '${chipOn}' : '${chipOff}'">
                                  <span x-text="f.label"></span><span class="opacity-60 tabular-nums" x-text="f.n"></span></button>
                              </template>
                            </div>
                            <ul class="divide-y divide-[var(--color-base-200)] border-y border-base-200" data-snapshot-files>
                              <template x-for="r in measureSnapshotRows(m)" :key="r.copy + '|' + r.source">
                                <li class="py-2 flex flex-col gap-0.5 min-w-0" data-snapshot-file :data-state="r.inSync ? 'ok' : 'drifted'">
                                  <div class="flex items-center gap-2 flex-wrap min-w-0">
                                    <a x-blob="r.copyPeek" class="font-mono text-xs font-medium truncate hover:text-primary"
                                       :data-title-tip="r.copy" x-text="r.copyLabel"></a>
                                    <span x-show="r.copyEdited" class="px-1.5 py-0.5 rounded bg-warning/15 text-warning text-[11px] font-medium whitespace-nowrap"
                                          x-text="'copy: ' + r.copyState"></span>
                                    <span x-show="r.sourceAhead" class="px-1.5 py-0.5 rounded bg-base-content/10 text-base-content/75 text-[11px] font-medium whitespace-nowrap"
                                          x-text="'source: ' + r.sourceState"></span>
                                    <span x-show="r.inSync" class="text-[11px] text-base-content/45 whitespace-nowrap">in sync</span>
                                  </div>
                                  <div class="flex items-center gap-1 min-w-0 text-xs text-base-content/50">
                                    <span class="shrink-0" aria-hidden="true">←</span>
                                    <a x-blob="r.sourcePeek" class="font-mono truncate hover:text-primary"
                                       :data-title-tip="r.source" x-text="r.sourceLabel"></a>
                                  </div>
                                </li>
                              </template>
                            </ul>
                          </div>
                        </template>
                      </div>
                    </template>
                  </div>`;

  // The Areas tab, the program at a glance, with `p` in scope and the
  // program's colour as --program. A tile an area, every one at once and
  // each at word size, so a phone holds them side by side: a top line (the
  // area's icon in the program's colour, which opens its Covers sentence in a
  // panel-tip, its name, and its heat grid, the icon's height), the
  // files its Covers cell links that no panel's head names, then the panels
  // its declaration names (programs[].areas), each drawn in one shared style:
  // a measure as a sparkline of its weekly share (the full chart is the
  // Measures tab's), a breakdown a line a group, a gallery as chips, and
  // groups as one row of icon chips, each opening its rows in a panel-tip. On a
  // phone every tile is half the width; where the pane holds more columns a
  // tile is as wide as its panels ask (Programs.panelWeight), the rows in the
  // charter's order (Programs.tileSpans). Either way a tile spans pixel rows
  // by its height (watchTile), so a short one leaves no hole under it.
  const pc = 'var(--program)';
  const wash = n => 'color-mix(in_oklab,' + pc + '_' + n + '%,var(--color-base-100))';
  // A label a narrow tile may cut short: whole in a title-tip, and only
  // where it was cut, measured again when the columns change.
  const fitLabel = (text, extra = '') => `class="min-w-0 truncate${extra}"
                                                x-effect="areaCols; tabOf(p); fitTip($el, ${text})"`;
  // A panel's head, the one line every kind opens with: its kind's icon, its
  // source, what it is grouped by, and its count. What it is grouped by gives
  // way first, and on a tile too narrow for it (a phone's) it is left out:
  // the groups under it say it.
  const panelHead = (icon, src, by, count, byWhole) => `
                                  <div class="flex items-center gap-1.5 min-w-0 text-xs leading-4 text-base-content/50" data-panel-head>
                                    <i class="ph ${icon} shrink-0 text-sm"></i>${src}
                                    ${by ? byWhole ? `<span class="shrink-0 whitespace-nowrap" x-text="${by}"></span>` : `<span ${fitLabel(by, ' shrink-[10] hidden @min-[12rem]:block')} x-text="${by}"></span>` : ''}
                                    ${count ? `<span class="ml-auto shrink-0 tabular-nums whitespace-nowrap" x-text="${count}"></span>` : ''}
                                  </div>`;
  const regLink = (expr, repoExpr = 'pn.repo') => `<a x-blob="peek(${repoExpr} ? { repo: ${repoExpr} } : p, ${expr})" class="min-w-0 truncate font-medium rounded-sm transition-colors hover:text-primary"
                                 :class="fileHover === t.a.key + '|' + ${expr} && 'bg-primary/10 text-primary'" :data-panel-file="${expr}"
                                 @mouseenter="fileHover = t.a.key + '|' + ${expr}" @mouseleave="fileHover = ''" x-text="regName(${expr})"></a>`;
  // A read that has not landed, said once for every kind.
  const panelState = expr => `
                                  <p x-show="${expr} === 'loading'" class="text-sm text-base-content/40">Loading…</p>
                                  <p x-show="${expr} === 'locked'" class="text-sm text-base-content/50">Sign in to read it.</p>
                                  <p x-show="${expr} === 'missing'" class="text-sm text-base-content/50">Not there at this revision.</p>
                                  <p x-show="${expr} === 'error'" class="text-sm text-error">Could not read it.</p>`;
  // What a gallery leaves out, as the last item of its row.
  const galleryMore = `<span x-show="galleryShown(galleryOf(p, pn), pn, t.span).more" class="shrink-0 px-1 text-xs tabular-nums text-base-content/50" data-gallery-more
                                            x-text="'+' + galleryShown(galleryOf(p, pn), pn, t.span).more"></span>`;
  const areasPanel = `
                  <div class="flex flex-col gap-2 min-w-0" data-pattern="card-grid">
                    <!-- Signed out past the read limit, how many linked paths
                         were read, said once for every tile's grid. -->
                    <span x-show="activityOf(p).total && activityOf(p).read.length < activityOf(p).total"
                          class="self-end px-1 text-xs tabular-nums text-base-content/45" data-title-tip="Signed in, every linked path is read" data-program-areas-read
                          x-text="'From ' + activityOf(p).read.length + ' of ' + activityOf(p).total + ' paths'"></span>
                    <!-- Tiles in the charter's order, each as tall as its
                         content, on rows a pixel tall that each tile spans by
                         its height (watchTile), so a short tile leaves no hole
                         under it and the next one rises into the space; the
                         grid places them in order and never back up. -->
                    <div class="grid gap-x-2 sm:gap-x-3 gap-y-2 sm:gap-y-3 items-start" :style="'grid-template-columns:repeat(' + areaCols + ',minmax(0,1fr))' + (packs() ? ';grid-auto-rows:1px;row-gap:0' : '')"
                         data-part="list" data-program-tiles :data-cols="areaCols" x-init="watchTiles($el)">
                      <!-- Beside the side panel a tap on a tile, off its
                           controls, picks its area, and a tile and its
                           commits mark each other under the pointer. -->
                      <template x-for="t in tilesOf(p)" :key="t.a.key">
                        <article class="@container flex flex-col gap-2 min-w-0 p-2 sm:p-3 rounded-xl border border-base-300 bg-base-100 shadow-sm transition-[box-shadow,border-color] @min-[60rem]:cursor-pointer @min-[60rem]:hover:border-[${wash(45)}]"
                                 :class="isPicked(t.a) ? 'ring-2 ring-[${pc}]' : tileHot(t.a) ? 'ring-2 ring-[${pc}]/40' : ''"
                                 x-effect="if (isPicked(t.a) && tabOf(p) === 'areas') $nextTick(() => $el.scrollIntoView?.({block:'nearest'}))"
                                 :style="{ gridColumn: 'span ' + t.span }" :data-span="t.span" :data-want="t.want" x-init="watchTile($el)"
                                 @click="tileClick(t.a, $event)" @mouseenter="hoverArea = t.a.key" @mouseleave="hoverArea = ''"
                                 :data-picked="isPicked(t.a) ? '' : null" :data-hot="tileHot(t.a) ? '' : null"
                                 data-part="item" data-program-area :data-area="t.a.key">
                          <header class="flex flex-col gap-1.5 min-w-0">
                            <!-- The icon, which opens what the area covers in
                                 the charter's words and wears the info mark as
                                 the program's mark wears its caret, so the name
                                 keeps the line's width; the name, cut short
                                 before the grid gives way; the heat grid. -->
                            <div class="flex items-start gap-1 sm:gap-1.5 min-w-0" data-part="title">
                              <button type="button" :disabled="!t.a.covers" data-chart-tip data-area-covers data-area-icon :data-icon="t.icon"
                                      @click="toggleChartTip('c:' + t.a.key, $el, coversTip(t.a))"
                                      @mouseenter="hoverChartTip('c:' + t.a.key, $el, coversTip(t.a))" @mouseleave="leaveChartTip()"
                                      class="relative shrink-0 size-7 rounded-lg grid place-items-center bg-[${wash(12)}] text-[${pc}] transition-shadow hover:ring-2 hover:ring-[${pc}]/30"
                                      :class="chartTipIs('c:' + t.a.key) && 'ring-2 ring-[${pc}]/40'" :aria-label="'What ' + t.a.label + ' covers'">
                                <i class="text-lg" :class="[t.icon.startsWith('ph-') ? 'ph-duotone' : '', t.icon]"></i>
                                <i x-show="t.a.covers" class="ph-bold ph-info absolute -bottom-1 -right-1 text-[10px] leading-none rounded-full bg-base-100 p-px text-base-content/50"></i></button>
                              <h3 class="min-w-0 truncate flex-1 py-1 text-sm font-bold leading-5 tracking-tight rounded-sm" x-html="t.a.area"
                                  :data-title-tip="areaTip(p, t.a).text" :data-title-tip-lead="areaTip(p, t.a).lead" :data-title-tip-lead-icon="areaTip(p, t.a).icon"
                                  :tabindex="railOn ? 0 : null" :role="railOn ? 'button' : null" :aria-pressed="railOn ? String(isPicked(t.a)) : null"
                                  @keydown="tileKey(t.a, $event)"></h3>
                              <!-- The heat grid, read as a calendar: a row a
                                   week, the newest at the bottom, a column a
                                   weekday from Monday, each day shaded by its
                                   commits to what the area links; as tall as
                                   the icon, so a little wider, and padded only
                                   to that height, the name's pixel kept. Its
                                   span in a title-tip; a day with commits
                                   opens them. -->
                              <template x-if="t.a.docs.length">
                                <div class="shrink-0 h-7 grid grid-cols-[repeat(7,6px)] grid-rows-[repeat(4,6px)] gap-px py-[0.5px] rounded-[3px] overflow-hidden"
                                     :class="heatOf(p, t.a).state === 'unread' ? 'outline-1 outline-dashed -outline-offset-1 outline-[color-mix(in_oklab,var(--color-base-content)_25%,transparent)]' : heatOf(p, t.a).state === 'loading' ? 'motion-safe:animate-pulse' : ''"
                                     role="group" :aria-label="heatOf(p, t.a).tip"
                                     :data-title-tip="dayOpenIn(t.a) ? null : heatOf(p, t.a).tip"
                                     data-area-heat :data-area-state="heatOf(p, t.a).state" :data-count="heatOf(p, t.a).count">
                                  <template x-for="d in heatOf(p, t.a).days" :key="d.day">
                                    <button type="button" :disabled="d.n < 1" data-chart-tip :data-day="d.day" :data-n="d.n" :data-future="d.future ? '' : null"
                                            class="block rounded-[1px]" :class="(chartTipIs('d:' + t.a.key + ':' + d.day) || dayHot(t.a, d)) && 'outline-1 outline-[var(--color-base-content)]'"
                                            :data-hot="dayHot(t.a, d) ? '' : null"
                                            :style="'background:' + heatFill(d, heatOf(p, t.a).state)"
                                            @click="d.n > 0 && openDay(t.a, d, $el)"
                                            :aria-label="d.n > 0 ? dayTip(d).title + ': ' + dayTip(d).sub : null"></button>
                                  </template>
                                </div>
                              </template>
                            </div>
                            <!-- The plot's line from the brief, what a viewer
                                 reads it for. -->
                            <p x-show="briefLine(p, t.a)" class="text-sm leading-5 text-base-content/70 break-words" data-area-line x-text="briefLine(p, t.a)"></p>
                            <!-- The files it links, less any a panel's head
                                 names, cut short where the tile is narrow. -->
                            <div x-show="t.chips.length" class="flex flex-wrap gap-1 min-w-0" data-part="links" data-area-docs>
                              <template x-for="d in t.chips" :key="d.path">
                                <a :href="d.dir ? treeHref(p, d.path) : peekHref(p, d.path)" target="_blank" rel="noopener" :data-peek="d.dir ? null : peek(p, d.path)"
                                   @click="if (!d.dir && !$event.metaKey && !$event.ctrlKey && !$event.shiftKey) { $event.preventDefault(); openFile(p, d.path); }"
                                   @mouseenter="fileHover = t.a.key + '|' + d.path" @mouseleave="fileHover = ''"
                                   class="inline-flex items-center gap-1 min-w-0 max-w-full rounded-md px-1.5 text-xs leading-5 font-medium transition-colors"
                                   :class="fileHover === t.a.key + '|' + d.path ? 'bg-primary/10 text-primary' : 'bg-base-200/70 text-base-content/70 hover:text-primary'"
                                   :data-area-doc="d.path">
                                  <i class="ph text-sm shrink-0" :class="d.icon"></i><span ${fitLabel('d.path')} x-text="d.name"></span></a>
                              </template>
                            </div>
                          </header>
                          <!-- The panels, unboxed, since the tile is their box:
                               each opens with its head line, and panels in a
                               line share its height. -->
                          <div x-show="t.panels.length" class="flex flex-wrap items-stretch content-start gap-x-4 gap-y-2 min-w-0" data-part="body">
                            <template x-for="(pn, j) in t.panels" :key="t.a.key + ':' + j">
                              <section class="min-w-0 flex flex-col gap-1.5"
                                       :class="pn.kind === 'measure' && !t.a.measure.addr && 'rounded-lg border border-dashed border-base-300 px-2 py-1.5'"
                                       :style="pn.w ? 'flex:' + pn.w + ' 1 12rem' : 'flex:1 1 100%'" :data-panel="pn.kind">
                                <!-- measure: the marked category and its share of
                                     the last week, with what working means
                                     behind the target beside it; under them a
                                     sparkline the panel's width, a bar a week,
                                     the share on the baseline in the program's
                                     colour. -->
                                <template x-if="pn.kind === 'measure' && t.a.measure.addr">
                                  <div class="flex flex-col gap-1.5 min-w-0" data-area-measure :data-measure="measureName(t.a.measure.addr)">
                                    ${panelHead('ph-chart-bar', `<a x-blob="measurePeek(t.a.measure.addr)" class="min-w-0 truncate font-mono hover:text-primary" x-text="measureName(t.a.measure.addr).replace(/\\.json$/, '')"></a>`, 'measureRange(t.a.measure.addr)', '', true)}
                                    ${panelState('measureState(t.a.measure.addr)')}
                                    <div x-show="measureView(t.a.measure.addr)?.weeks?.length" class="flex flex-col gap-1 min-w-0 text-sm" data-area-spark>
                                      <div class="flex items-center gap-1.5 min-w-0">
                                        <span ${fitLabel("measureMarked(t.a.measure.addr)?.label || ''", ' flex-1')} x-text="measureMarked(t.a.measure.addr)?.label"></span>
                                        <span class="shrink-0 font-semibold tabular-nums" x-text="measureMarked(t.a.measure.addr)?.last"></span>
                                        <button type="button" x-show="t.a.measure.means" data-chart-tip data-area-means
                                                @click="toggleChartTip('w:' + t.a.key, $el, meansTip(t.a))"
                                                @mouseenter="hoverChartTip('w:' + t.a.key, $el, meansTip(t.a))" @mouseleave="leaveChartTip()"
                                                class="shrink-0 inline-flex rounded text-base-content/40 hover:text-primary transition-colors" aria-label="What working means"
                                                :class="chartTipIs('w:' + t.a.key) && 'text-primary'">
                                          <i class="ph ph-target text-sm"></i></button>
                                      </div>
                                      <div class="h-6 flex items-stretch justify-end gap-[2px] min-w-0 overflow-hidden">
                                        <template x-for="w in tileWeeks(t.a.measure.addr)" :key="w.week">
                                          <button type="button" data-chart-tip :data-week="w.week"
                                                  @click="toggleChartTip('a:' + t.a.key + ':' + w.week, $el, measureTip(t.a.measure.addr, w))"
                                                  @mouseenter="hoverChartTip('a:' + t.a.key + ':' + w.week, $el, measureTip(t.a.measure.addr, w))" @mouseleave="leaveChartTip()"
                                                  :aria-label="'Week of ' + weekLabel(w.week) + ': ' + (w.share || 'none')"
                                                  class="flex-1 min-w-[3px] max-w-3 flex flex-col-reverse rounded-[2px] overflow-hidden bg-base-content/10"
                                                  :class="[w.partial ? 'opacity-50' : '', chartTipIs('a:' + t.a.key + ':' + w.week) ? 'ring-2 ring-[${pc}]/40' : '']">
                                            <span class="block w-full shrink-0 bg-[${pc}]" :style="'height:' + markedPct(t.a.measure.addr, w) + '%'"></span>
                                          </button>
                                        </template>
                                      </div>
                                    </div>
                                    <div x-show="measureView(t.a.measure.addr)?.kind === 'snapshot'" class="flex flex-col gap-1 min-w-0 text-sm" data-area-snapshot>
                                      <div class="flex items-center gap-1.5 min-w-0">
                                        <span class="flex-1 truncate" x-text="(measureView(t.a.measure.addr)?.snapshot?.inSync ?? 0) + '/' + (measureView(t.a.measure.addr)?.snapshot?.total ?? 0) + ' in sync'"></span>
                                        <button type="button" x-show="t.a.measure.means" data-chart-tip data-area-means
                                                @click="toggleChartTip('w:' + t.a.key, $el, meansTip(t.a))"
                                                @mouseenter="hoverChartTip('w:' + t.a.key, $el, meansTip(t.a))" @mouseleave="leaveChartTip()"
                                                class="shrink-0 inline-flex rounded text-base-content/40 hover:text-primary transition-colors" aria-label="What working means"
                                                :class="chartTipIs('w:' + t.a.key) && 'text-primary'">
                                          <i class="ph ph-target text-sm"></i></button>
                                      </div>
                                      <div class="h-1.5 w-full rounded-full overflow-hidden flex bg-base-content/10">
                                        <span class="block h-full shrink-0 bg-[${pc}]"
                                              :style="'width:' + (measureView(t.a.measure.addr)?.snapshot?.total ? 100 * measureView(t.a.measure.addr).snapshot.inSync / measureView(t.a.measure.addr).snapshot.total : 0) + '%'"></span>
                                      </div>
                                    </div>
                                  </div>
                                </template>
                                <!-- A Measures row that names no measure yet: the
                                     charter's own words, muted. -->
                                <template x-if="pn.kind === 'measure' && !t.a.measure.addr">
                                  <div class="flex flex-col gap-1.5 min-w-0" data-area-measure="none">
                                    <div class="flex items-center gap-1.5 min-w-0 text-xs leading-4 text-base-content/50" data-panel-head>
                                      <i class="ph ph-chart-bar shrink-0 text-sm"></i><span class="min-w-0 truncate">No measure yet</span>
                                      <button type="button" x-show="t.a.measure.means" data-chart-tip data-area-means
                                              @click="toggleChartTip('w:' + t.a.key, $el, meansTip(t.a))"
                                              @mouseenter="hoverChartTip('w:' + t.a.key, $el, meansTip(t.a))" @mouseleave="leaveChartTip()"
                                              class="ml-auto shrink-0 rounded hover:text-primary" aria-label="What working means">
                                        <i class="ph ph-target text-base"></i></button>
                                    </div>
                                    <p x-show="t.a.measure.cell" class="text-sm text-base-content/50 break-words" x-html="t.a.measure.cell"></p>
                                  </div>
                                </template>
                                <!-- breakdown: a registry grouped by one column, a
                                     line a group, a thin bar along its foot
                                     against the largest, inside the line's own
                                     box rather than a line of its own. -->
                                <template x-if="pn.kind === 'breakdown' && !pn.fold">
                                  <div class="flex flex-col gap-1.5 min-w-0" data-area-breakdown :data-registry="pn.registry" :data-by="pn.by">
                                    ${panelHead('ph-file-csv', regLink('pn.registry'), "'by ' + pn.by", 'countOf(breakdownOf(p, pn))')}
                                    ${panelState('breakdownOf(p, pn).state')}
                                    <ul x-show="breakdownOf(p, pn).state === 'ok'" class="flex flex-col gap-0.5 min-w-0">
                                      <template x-for="g in breakdownOf(p, pn).groups" :key="g.key">
                                        <li class="flex items-start gap-x-1.5 min-w-0 text-sm leading-5" data-breakdown-group :data-group="g.key" :data-n="g.n">
                                          <i x-show="g.icon" class="ph shrink-0 w-4 text-base leading-5 text-base-content/55" :class="g.icon"></i>
                                          <div class="relative flex-1 flex items-center gap-1.5 min-w-0 pb-1">
                                            <span ${fitLabel('g.label', ' flex-1')} x-text="g.label"></span>
                                            <span class="shrink-0 tabular-nums font-medium" :class="g.n ? '' : 'text-base-content/40'" x-text="g.n.toLocaleString()"></span>
                                            <span class="absolute bottom-0 inset-x-0 h-[3px] rounded-full bg-base-content/10 overflow-hidden">
                                              <span class="block h-full rounded-full bg-base-content/40" data-bar :style="'width:' + g.pct + '%'"></span></span>
                                          </div>
                                        </li>
                                      </template>
                                    </ul>
                                    <p x-show="breakdownOf(p, pn).rest.groups" class="text-xs tabular-nums text-base-content/50"
                                       x-text="'and ' + breakdownOf(p, pn).rest.n.toLocaleString() + ' in ' + plural(breakdownOf(p, pn).rest.groups, 'more group')"></p>
                                  </div>
                                </template>
                                <!-- A breakdown declared fold: its head line
                                     alone, which opens every group, its icon,
                                     count and share, in the chart panel-tip, for
                                     a tile with no height to spare. -->
                                <template x-if="pn.kind === 'breakdown' && pn.fold">
                                  <div class="flex flex-col min-w-0" data-area-breakdown data-fold :data-registry="pn.registry" :data-by="pn.by">
                                    <button type="button" :disabled="breakdownOf(p, pn).state !== 'ok'" data-chart-tip data-panel-head
                                            aria-haspopup="dialog" :aria-expanded="String(chartTipIs('f:' + t.a.key + ':' + pn.registry))"
                                            @click="toggleChartTip('f:' + t.a.key + ':' + pn.registry, $el, foldTip(p, pn))"
                                            @mouseenter="hoverChartTip('f:' + t.a.key + ':' + pn.registry, $el, foldTip(p, pn))" @mouseleave="leaveChartTip()"
                                            class="-mx-1 px-1 h-6 flex items-center gap-1.5 min-w-0 rounded-md text-left text-xs leading-4 transition-colors"
                                            :class="chartTipIs('f:' + t.a.key + ':' + pn.registry) ? 'bg-primary/10 text-primary' : 'text-base-content/50 hover:text-primary'">
                                      <i class="ph ph-file-csv shrink-0 text-sm"></i>
                                      <span class="min-w-0 truncate font-medium" x-text="regName(pn.registry)"></span>
                                      <span ${fitLabel("'by ' + pn.by", ' shrink-[10] hidden @min-[12rem]:block')} x-text="'by ' + pn.by"></span>
                                      <span class="ml-auto shrink-0 tabular-nums" x-text="countOf(breakdownOf(p, pn))"></span>
                                      <i class="ph ph-caret-down shrink-0 text-xs text-base-content/40"></i></button>
                                    ${panelState('breakdownOf(p, pn).state')}
                                  </div>
                                </template>
                                <!-- groups: one row of chips for a run of groups
                                     panels, each registry named once in the head
                                     with its count; a chip a group, its icon and
                                     count, which opens the group's rows in the
                                     chart panel-tip, a name each opening its
                                     file. Four chips to a phone's half-width
                                     tile, so its row wraps once. -->
                                <template x-if="pn.kind === 'groups'">
                                  <div class="flex flex-col gap-1.5 min-w-0" data-area-groups>
                                    <div class="flex items-center gap-1.5 min-w-0 text-xs leading-4 text-base-content/50" data-panel-head>
                                      <i class="ph ph-file-csv shrink-0 text-sm"></i>
                                      <template x-for="(q, k) in pn.parts" :key="q.sig">
                                        <span class="contents">
                                          <template x-if="k"><span class="shrink-0" aria-hidden="true">·</span></template>
                                          ${regLink('q.registry', 'q.repo')}
                                          <span class="shrink-0 tabular-nums" x-text="groupsOf(p, q).state === 'ok' ? groupsOf(p, q).total.toLocaleString() : ''"></span>
                                        </span>
                                      </template>
                                    </div>
                                    ${panelState('groupsState(p, pn)')}
                                    <div x-show="groupsState(p, pn) === 'ok'" class="grid grid-cols-[repeat(auto-fill,minmax(2.25rem,1fr))] gap-1 min-w-0">
                                      <template x-for="c in chipsOf(p, pn, t.a.key)" :key="c.key">
                                        <button type="button" :disabled="!c.g.n" data-chart-tip data-groups-chip :data-group="c.g.key" :data-n="c.g.n" :data-registry="c.q.registry"
                                                aria-haspopup="dialog" :aria-expanded="String(chartTipIs(c.tip))" :aria-label="c.g.label + ': ' + c.g.n"
                                                @click="toggleChartTip(c.tip, $el, groupTip(p, c.q, c.g))"
                                                @mouseenter="hoverChartTip(c.tip, $el, groupTip(p, c.q, c.g))" @mouseleave="leaveChartTip()"
                                                class="h-6 min-w-0 inline-flex items-center justify-center gap-0.5 rounded-full px-1 text-xs tabular-nums transition-colors"
                                                :class="chartTipIs(c.tip) ? 'bg-primary/10 text-primary' : c.g.n ? 'bg-base-200/70 text-base-content/70 hover:text-primary' : 'bg-base-200/40 text-base-content/30'">
                                          <i class="ph-duotone shrink-0 text-sm" :class="c.g.icon || 'ph-circle'"></i><span x-text="c.g.n"></span></button>
                                      </template>
                                    </div>
                                  </div>
                                </template>
                                <!-- gallery: items as small thumbnails, chips with
                                     their marks, plain chips or dated rows, as
                                     their content asks (galleryOf). -->
                                <template x-if="pn.kind === 'gallery'">
                                  <div class="flex flex-col gap-1.5 min-w-0" data-area-gallery :data-layout="galleryOf(p, pn).layout">
                                    <div class="flex items-center gap-1.5 min-w-0 text-xs leading-4 text-base-content/50" data-panel-head>
                                      <i class="ph shrink-0 text-sm" :class="galleryOf(p, pn).icon"></i>
                                      <template x-if="pn.registry">${regLink('pn.registry')}</template>
                                      <template x-if="pn.source === 'research'"><a x-blob="peek(pn.repo ? { repo: pn.repo } : p, '.web-tools.json')" class="min-w-0 truncate font-medium hover:text-primary">research</a></template>
                                      <template x-if="pn.source === 'repos'"><button type="button" @click="openRepos()" class="min-w-0 truncate font-medium hover:text-primary">Estate</button></template>
                                      <span class="ml-auto shrink-0 tabular-nums" x-text="countOf(galleryOf(p, pn))"></span>
                                    </div>
                                    ${panelState('galleryOf(p, pn).state')}
                                    <div x-show="galleryOf(p, pn).layout === 'thumbs'" class="flex items-center gap-1.5 min-w-0">
                                      <div class="flex-1 grid gap-1.5 min-w-0" :style="'grid-template-columns:repeat(' + (galleryShown(galleryOf(p, pn), pn, t.span).cols || 1) + ',minmax(0,1fr))'">
                                        <template x-for="it in (galleryOf(p, pn).layout === 'thumbs' ? galleryShown(galleryOf(p, pn), pn, t.span).items : [])" :key="it.key">
                                          <a :href="it.href || null" target="_blank" rel="noopener" class="group flex flex-col gap-0.5 min-w-0" data-gallery-item>
                                            <img :src="it.thumb" alt="" loading="lazy" class="block w-full aspect-[4/3] object-cover object-top rounded-md border border-base-300 bg-base-100 transition-colors group-hover:border-[${pc}]">
                                            <span class="truncate text-sm leading-5 text-base-content/70 group-hover:text-primary" x-text="it.label"></span></a>
                                        </template>
                                      </div>
                                      ${galleryMore}
                                    </div>
                                    <div x-show="galleryOf(p, pn).layout === 'icons'" class="flex flex-wrap items-center gap-1 min-w-0">
                                      <template x-for="it in (galleryOf(p, pn).layout === 'icons' ? galleryShown(galleryOf(p, pn), pn, t.span).items : [])" :key="it.key">
                                        <div class="relative inline-flex items-center gap-1 min-w-0 max-w-full rounded-full bg-base-200/70 px-1.5 text-sm leading-5 transition-colors has-[button:hover]:text-primary" data-gallery-item>
                                          <button type="button" x-show="!!it.repo" @click="openRepoOf(it.repo)" :aria-label="'Open ' + it.repo" x-html="it.markHtml"
                                                  class="shrink-0 inline-flex text-sm leading-none text-base-content/70 after:absolute after:inset-0 after:rounded-full"></button>
                                          <span x-show="!it.repo" x-html="it.markHtml" class="shrink-0 inline-flex text-sm leading-none text-base-content/70"></span>
                                          <span ${fitLabel('it.label')} x-text="it.label"></span>
                                        </div>
                                      </template>
                                      ${galleryMore}
                                    </div>
                                    <div x-show="galleryOf(p, pn).layout === 'chips'" class="flex flex-wrap items-center gap-1 min-w-0">
                                      <template x-for="it in (galleryOf(p, pn).layout === 'chips' ? galleryShown(galleryOf(p, pn), pn, t.span).items : [])" :key="it.key">
                                        <a x-blob="it.peek || ''" class="inline-flex min-w-0 max-w-full rounded-full bg-base-200/70 px-1.5 text-sm leading-5 hover:text-primary" data-gallery-item
                                           ><span ${fitLabel('it.label')} x-text="it.label"></span></a>
                                      </template>
                                      ${galleryMore}
                                    </div>
                                    <ul x-show="galleryOf(p, pn).layout === 'rows'" class="flex flex-col gap-0.5 min-w-0">
                                      <template x-for="it in (galleryOf(p, pn).layout === 'rows' ? galleryShown(galleryOf(p, pn), pn, t.span).items : [])" :key="it.key">
                                        <li class="flex items-baseline gap-2 min-w-0" data-gallery-item>
                                          <span x-show="galleryOf(p, pn).items.some(x => x.day)" class="shrink-0 w-12 text-xs tabular-nums text-base-content/50" x-text="it.day"></span>
                                          <a x-blob="it.peek || ''" class="min-w-0 truncate text-sm leading-5 hover:text-primary" x-text="it.label"></a></li>
                                      </template>
                                      <li x-show="galleryShown(galleryOf(p, pn), pn, t.span).more" class="text-xs tabular-nums text-base-content/50" data-gallery-more
                                          x-text="'+' + galleryShown(galleryOf(p, pn), pn, t.span).more"></li>
                                    </ul>
                                  </div>
                                </template>
                                <!-- views: the area's app views, as the masthead's
                                     menu lists the program's. -->
                                <template x-if="pn.kind === 'views'">
                                  <div class="flex flex-col gap-1.5 min-w-0" data-area-views>
                                    ${panelHead('ph-app-window', '<span>Views</span>', '', '')}
                                    <div class="flex flex-wrap gap-x-3 gap-y-1">
                                      <template x-for="v in viewsOf(p, t.a, pn)" :key="v">
                                        <a :href="viewHref(v)" @click="if (!$event.metaKey && !$event.ctrlKey && !$event.shiftKey) { $event.preventDefault(); openView(v); }"
                                           class="inline-flex items-center gap-1.5 text-sm leading-6 text-base-content/80 hover:text-primary" data-area-view>
                                          <i class="ph text-base text-base-content/50" :class="viewIcon(v)"></i><span x-text="viewLabel(v)"></span></a>
                                      </template>
                                    </div>
                                  </div>
                                </template>
                              </section>
                            </template>
                          </div>
                        </article>
                      </template>
                    </div>
                  </div>`;


  // The Areas tab's side panel where the pane is wide (the rail): what the
  // Changes, Tasks and Talk tabs hold, compactly, in one column beside the
  // tiles, each section scrolling on its own. The commits are those the
  // Changes tab and the tiles' heat grids read, over the grids' four weeks
  // (Programs.commitDays): a day a heading, each commit under it marked with
  // the icons of the areas whose links it touched. A picked tile narrows them
  // to its area, as its heat grid counts them, under a chip that clears it;
  // the inquiries and notes name no file, so they stay whole. Shown by the pane's
  // container query alone, with `p` in scope. A section's name opens its tab.
  const railHead = (icon, label, tab, count, rest = '', countTip = '') => `
                    <div class="shrink-0 flex items-center gap-1.5 min-w-0 h-9 px-3 text-xs leading-4 text-base-content/50" data-rail-head>
                      <button type="button" @click="setTab('${tab}')" class="shrink-0 inline-flex items-center gap-1 font-medium rounded-sm transition-colors hover:text-primary"
                              aria-label="Open the ${label} tab" data-rail-tab="${tab}">
                        <i class="ph ${icon} text-sm"></i><span>${label}</span><i class="ph-bold ph-caret-right text-[10px] text-base-content/30"></i></button>
                      ${rest}
                      <span class="ml-auto shrink-0 tabular-nums" ${countTip ? `:data-title-tip="${countTip}"` : ''} x-text="${count}"></span>
                    </div>`;
  const railChip = `
                      <template x-if="pickedArea(p)">
                        <span class="min-w-0 inline-flex items-center gap-1 h-6 rounded-full pl-1.5 pr-0.5 bg-[${wash(14)}] text-[${pc}] text-sm font-medium" data-rail-chip :data-area="pickedArea(p).key">
                          <i class="shrink-0 text-base" :class="duotone(areaIconOf(p, pickedArea(p)))"></i>
                          <span class="min-w-0 truncate" x-text="pickedArea(p).label"></span>
                          <button type="button" @click="pickArea(null)" class="shrink-0 size-5 grid place-items-center rounded-full transition-colors hover:bg-[${wash(30)}]"
                                  aria-label="Every area" data-rail-clear><i class="ph-bold ph-x text-xs"></i></button>
                        </span>
                      </template>`;
  // ── Talk and runs ──────────────────────────────────────────────────────
  // A note on a charter is talk unless it is a run note, the record a program
  // run leaves (skills/programs). A note written with `kind` says which; one
  // written before the field existed is read by its opening, since a note is
  // never edited: "run" within its first 30 characters before a full stop or
  // colon, or a date to open it. Measured 2026-11-30 against a hand reading of
  // the 32 notes on the Sessions and Testing charters, the opening rule put 3
  // run notes among the talk (a "Program follow-up", a "Delivery follow-up"
  // and a "Measurement at the owner's request") and no talk note in the log.
  const RUN_OPENING = /^(?:[^.:\n]{0,30}\brun\b|\d{1,2}\/\d{1,2}\b|\d{4}-\d{2}-\d{2}\b)/i;
  const isRunNote = n => n.kind ? n.kind === 'run' : RUN_OPENING.test(String(n.text || ''));
  // A charter's ## headings, each with the #fragment GitHub gives it.
  const charterSections = md => [...String(md || '').matchAll(/^##\s+(.+?)\s*#*\s*$/gm)].map(m => {
    const label = m[1].replace(/[*`_]/g, '');
    return { label, slug: label.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s/g, '-') };
  });
  // The composer for a new topic or a reply: a new topic may name a section
  // of the charter, which becomes its locator's #fragment.
  const composer = kind => `
                    <form @submit.prevent="post(p)" class="${kind === 'reply' ? 'mx-3 mt-2' : ''} flex flex-col gap-2 rounded-box border border-base-300 p-2" data-talk-compose="${kind}">
                      ${kind === 'new' ? `<select x-model="compose.section" class="select select-sm w-full sm:w-auto" aria-label="Section" data-talk-compose-section>
                        <option value="">Whole charter</option>
                        <template x-for="sec in charterOf(p).sections" :key="sec.slug"><option :value="sec.slug" x-text="'§ ' + sec.label"></option></template>
                      </select>` : ''}
                      <textarea x-model="compose.text" x-init="$el.focus()" rows="3" class="textarea w-full text-base" data-talk-compose-text
                                :placeholder="'${kind === 'reply' ? 'A reply' : 'A note on the charter'}'"></textarea>
                      <p x-show="compose.err" class="text-sm text-error break-all" x-text="compose.err"></p>
                      <div class="flex items-center gap-2">
                        <button type="submit" class="btn btn-sm btn-primary cursor-pointer" :disabled="!!(!compose.text.trim() || compose.busy)" data-talk-post>
                          <span x-show="compose.busy" class="loading loading-spinner loading-xs"></span>Post</button>
                        <button type="button" @click="compose.open = ''" class="btn btn-sm btn-ghost cursor-pointer">Cancel</button>
                      </div>
                    </form>`;
  // The Sessions program's search: its box, under the masthead, and its
  // answer, which stands in for the tab body while the box holds a query.
  // Three kinds of row, each under its own heading: the session an id, link or
  // sha names; the owner's finds whose question or answer holds the words;
  // and the sessions that said or are named by them, ranked
  // (Programs.rankSessions). A session row leads with its program seat where
  // it is one, then its name and day; under them the field that matched,
  // quoted with the words marked, and the icons of every kind of field that
  // matched. A row opens the session page at the match.
  const searchKinds = { title: ['ph-text-t', 'Title'], summary: ['ph-text-align-left', 'Summary'], ask: ['ph-chat-teardrop-text', 'Ask'],
    files: ['ph-file', 'Files'], branch: ['ph-git-branch', 'Branch or repo'], said: ['ph-chats', 'Said in the conversation'], other: ['ph-hash', 'Other'] };
  const searchHead = (icon, label, count) => `
                    <h2 class="flex items-center gap-1.5 pt-3 pb-1 text-xs font-medium text-base-content/50">
                      <i class="ph ${icon} text-sm"></i><span>${label}</span><span class="tabular-nums" x-text="${count}"></span></h2>`;
  const sessionSearchBox = `
                <label x-show="searchable(p)" class="input flex items-center gap-2 w-full h-10 mt-2.5" data-program-search>
                  <i class="ph ph-magnifying-glass text-lg text-base-content/50"></i>
                  <input type="search" x-model.debounce.300ms="sfQ" data-find-input data-program-search-input
                         placeholder="Find a session: words, id, link or sha" enterkeyhint="search"
                         autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
                         class="grow min-w-0 text-base [&::-webkit-search-cancel-button]:hidden"
                         @keydown.enter.prevent="sfQ = $el.value; sfRun()" @keydown.escape.prevent="sfClear()">
                  <i x-show="sf.busy" aria-hidden="true" class="ph ph-circle-notch animate-spin shrink-0 text-base-content/50"></i>
                  <button type="button" x-show="sfQ" @click="sfClear()" aria-label="Clear the search"
                          class="shrink-0 -mr-1 h-8 w-8 grid place-items-center rounded-md text-base-content/50 hover:text-base-content cursor-pointer">
                    <i class="ph ph-x-circle text-lg"></i></button>
                </label>`;
  const sessionSearchResults = `
              <div x-show="sfOn(p)" class="grow min-h-0 overflow-y-auto px-4 sm:px-6 pt-1 pb-8 min-w-0" data-program-search-results>
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-base-content/60">
                  <span role="status" class="tabular-nums" data-search-tally x-text="sfTally()"></span>
                  <button type="button" x-show="sf.reach && (sf.older || sf.reach.fromAll < sf.reach.from)" @click="sfOlder()" :disabled="!!sf.busy"
                          :data-title-tip="sf.older ? 'Conversations read from every indexed month; tap for the recent months only' : 'Conversations read from this month on; tap to read every month'"
                          class="${chip} font-mono cursor-pointer" :class="sf.older ? '${chipOn}' : '${chipOff}'" data-search-reach>
                    <i class="ph ph-clock-counter-clockwise"></i><span x-text="(sf.older ? sf.reach?.fromAll : sf.reach?.from) + ' →'"></span></button>
                  <button type="button" x-show="sf.ran && sf.kind !== 'id'" @click="sfOpenSearch()" data-search-open-view
                          class="ml-auto inline-flex items-center gap-1 text-sm text-base-content/60 hover:text-primary cursor-pointer">
                    <i class="ph ph-rows"></i><span>In the floor panel</span></button>
                </div>
                <p x-show="!hasToken()" class="pt-3 text-base text-base-content/50">Sign in to search sessions.</p>
                <p x-show="sf.err" class="pt-2 text-sm text-error break-words" x-text="sf.err"></p>
                <section x-show="sf.named.length" data-search-named>${searchHead('ph-crosshair', 'Named', 'sf.named.length')}
                  <ul class="flex flex-col">
                    <template x-for="n in sf.named" :key="n.key">
                      <li class="min-w-0"><a :href="sfHref(n.id, '')" target="_blank" rel="noopener" data-search-named-hit :data-id="n.id"
                         class="block -mx-2 px-2 py-2 rounded-md border-b border-base-200 hover:bg-base-200/60">
                        <div class="flex items-baseline gap-2 min-w-0">
                          <i class="ph shrink-0 text-base-content/50" :class="n.icon"></i>
                          <span class="min-w-0 truncate text-base font-medium" x-text="n.label"></span>
                          <span class="ml-auto shrink-0 text-xs tabular-nums text-base-content/50" x-text="sfDay(n.day)"></span>
                        </div>
                        <p x-show="n.sub" class="pl-6 text-sm text-base-content/60 truncate" x-text="n.sub"></p>
                      </a></li>
                    </template>
                  </ul>
                </section>
                <section x-show="sf.finds.length" data-search-finds>${searchHead('ph-binoculars', 'Finds', 'sf.finds.length')}
                  <ul class="flex flex-col">
                    <template x-for="f in sf.finds" :key="f.id">
                      <li class="min-w-0 py-2 border-b border-base-200" data-search-find :data-id="f.id">
                        <div class="flex items-baseline gap-2 min-w-0">
                          <span class="min-w-0 text-base font-medium break-words" x-html="sfMark(f.text)"></span>
                          <span class="ml-auto shrink-0 text-xs tabular-nums text-base-content/50" x-text="sfDay(f.day)"></span>
                        </div>
                        <p x-show="f.ask" class="text-sm text-base-content/60 break-words line-clamp-2" x-html="sfMark(f.ask)"></p>
                        <p x-show="f.note" class="text-sm break-words" x-html="sfNote(f.note)"></p>
                      </li>
                    </template>
                  </ul>
                </section>
                <section x-show="sf.hits.length" data-search-sessions>${searchHead('ph-chat-circle-text', 'Sessions', 'sf.hits.length')}
                  <ul class="flex flex-col">
                    <template x-for="h in sf.hits.slice(0, sf.shown)" :key="h.id">
                      <li class="min-w-0"><a :href="sfHref(h.id, sf.find)" target="_blank" rel="noopener" data-search-hit :data-id="h.id"
                         class="block -mx-2 px-2 py-2 rounded-md border-b border-base-200 hover:bg-base-200/60">
                        <div class="flex items-baseline gap-2 min-w-0">
                          <template x-if="sfSeat(h.id)">
                            <span class="shrink-0 inline-flex items-center gap-1 self-center text-sm font-medium" data-search-seat>
                              <img x-show="iconSrc(sfSeat(h.id))" :src="iconSrc(sfSeat(h.id))" alt="" class="size-4">
                              <i x-show="!iconSrc(sfSeat(h.id))" class="ph-duotone" :class="sfSeat(h.id).icon"></i>
                              <span x-text="sfSeat(h.id).label"></span></span>
                          </template>
                          <span class="min-w-0 truncate text-base font-medium" data-search-label x-html="sfMark(h.label)"></span>
                          <span class="ml-auto shrink-0 text-xs tabular-nums text-base-content/50" x-text="sfDay(h.day)"></span>
                        </div>
                        <div class="flex items-start gap-1.5 min-w-0 text-sm text-base-content/70">
                          <template x-if="sfQuote(h)">
                            <span class="min-w-0 flex items-baseline gap-1.5" data-search-quote :data-in="sfQuote(h).in">
                              <i class="ph shrink-0 text-base-content/40 translate-y-0.5" :class="sfKind(sfQuote(h).in)[0]"></i>
                              <span class="min-w-0 line-clamp-2 break-words" x-html="sfMark(sfQuote(h).text)"></span></span>
                          </template>
                          <span x-show="!sfQuote(h)" class="min-w-0 text-base-content/50">Said in the conversation</span>
                          <span class="ml-auto shrink-0 flex items-center gap-1 pt-0.5 text-base-content/40" data-search-kinds>
                            <template x-for="k in sfKinds(h)" :key="k">
                              <i class="ph" :class="sfKind(k)[0]" :data-in="k" :data-title-tip="sfKind(k)[1]" :aria-label="sfKind(k)[1]"></i>
                            </template></span>
                        </div>
                      </a></li>
                    </template>
                  </ul>
                  <button type="button" x-show="sf.hits.length > sf.shown" @click="sf.shown += 30" data-search-more
                          class="w-full py-2.5 text-left text-sm text-primary hover:bg-base-200/60 cursor-pointer"
                          x-text="'Show ' + Math.min(30, sf.hits.length - sf.shown) + ' more of ' + (sf.hits.length - sf.shown)"></button>
                </section>
              </div>`;
  const railPanel = `
                <aside class="hidden @min-[60rem]:flex flex-col min-h-0 min-w-0 my-1 rounded-xl border border-base-300 bg-base-100 shadow-sm overflow-hidden"
                       aria-label="Changes, inquiries and notes" data-program-rail>
                  <section class="flex-1 min-h-0 flex flex-col" data-rail-changes>
                    ${railHead('ph-git-commit', 'Changes', 'changes', 'railCount(p)', railChip, 'railTip(p)')}
                    <div class="flex-1 min-h-0 overflow-y-auto [scrollbar-gutter:stable] pl-3 pr-1" pb-2" data-pattern="list" data-part="list" data-rail-commits>
                      <p x-show="railState(p) === 'loading'" class="text-sm text-base-content/40">Loading…</p>
                      <p x-show="railState(p) === 'error'" class="text-sm text-error">Could not read them.</p>
                      <p x-show="railState(p) === 'ok' && !railOf(p).count" class="text-sm text-base-content/50" data-rail-none>None in four weeks.</p>
                      <template x-for="d in railShown(p).days" :key="d.day">
                        <section data-rail-day :data-day="d.day">
                          <h4 class="sticky top-0 z-[1] flex items-center gap-2 pt-2 pb-1 bg-base-100 text-xs leading-4 text-base-content/50">
                            <span x-text="dayLabel(d.day)"></span><span class="ml-auto tabular-nums" x-text="d.commits.length"></span></h4>
                          <ul class="flex flex-col gap-0.5">
                            <template x-for="c in d.commits" :key="c.sha">
                              <!-- The area marks in a gutter of their own, so the
                                   subjects line up; a mark picks its area. -->
                              <li class="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2 -mx-1 px-1 py-1 rounded-md transition-colors"
                                  :class="railHot(c) ? 'bg-[${wash(12)}]' : 'hover:bg-base-200/60'" @mouseenter="hoverCommit = c" @mouseleave="hoverCommit = null"
                                  data-rail-commit :data-sha="c.sha" :data-areas="c.areas.join('|')" :data-hot="railHot(c) ? '' : null">
                                <span class="flex flex-col items-center gap-0.5" data-rail-marks>
                                  <template x-for="m in c.marks" :key="m.key">
                                    <button type="button" @click="pickArea(m.a)" :aria-label="'Only ' + m.label" :data-title-tip="m.label"
                                            class="size-5 grid place-items-center rounded-md bg-[${wash(12)}] text-[${pc}] transition-shadow hover:ring-2 hover:ring-[${pc}]/30"
                                            data-rail-mark :data-area="m.key"><i class="text-sm" :class="duotone(m.icon)"></i></button>
                                  </template>
                                </span>
                                <div class="min-w-0">
                                  <p class="text-sm leading-5 break-words" x-text="c.subject"></p>
                                  <div class="flex items-center gap-2 min-w-0 text-xs leading-4 text-base-content/50">
                                    <a :href="c.url" target="_blank" rel="noopener" class="shrink-0 font-mono hover:text-primary" x-text="c.short"></a>
                                    <a x-blob="peek(p, c.paths[0])" class="min-w-0 truncate font-mono hover:text-primary" :data-title-tip="c.paths[0]"
                                       data-rail-file x-text="pathName(c.paths[0])"></a>
                                    <span x-show="c.paths.length > 1" class="shrink-0 tabular-nums" x-text="'+' + (c.paths.length - 1)"></span>
                                  </div>
                                </div>
                              </li>
                            </template>
                          </ul>
                        </section>
                      </template>
                      <button type="button" x-show="railShown(p).more" @click="railLimit += ${RAIL_STEP}" data-rail-more
                              class="mt-1 text-xs tabular-nums text-base-content/50 hover:text-primary" x-text="'+' + railShown(p).more + ' older'"></button>
                    </div>
                  </section>
                  <section x-show="tasksOf(p) !== null" class="shrink-0 max-h-[32%] min-h-0 flex flex-col border-t border-base-200" data-rail-tasks>
                    ${railHead('ph-compass', 'Inquiries', 'tasks', "tasksOf(p) || ''")}
                    <div class="min-h-0 overflow-y-auto [scrollbar-gutter:stable] pl-3 pr-1" pb-2">
                      <p x-show="tasksOf(p) === 0" class="text-sm text-base-content/50">None open.</p>
                      <ul class="flex flex-col gap-1">
                        <template x-for="t in taskRows(p)" :key="t.id">
                          <li class="flex items-start gap-2 min-w-0" data-rail-task :data-status="t.status">
                            <i class="ph shrink-0 text-sm leading-5" :class="taskMark(t).cls" :data-title-tip="taskMark(t).label"></i>
                            <a x-blob="peek(t.repo ? { repo: t.repo, ref: t.ref } : p, t.path)" class="min-w-0 text-sm leading-5 break-words hover:text-primary" x-text="t.title"></a>
                          </li>
                        </template>
                      </ul>
                    </div>
                  </section>
                  <section x-show="hasToken() && p.charter" class="shrink-0 max-h-[32%] min-h-0 flex flex-col border-t border-base-200" data-rail-talk>
                    ${railHead('ph-chats-circle', 'Talk', 'talk', "notesOf(p).state === 'ok' ? notesOf(p).rows.length || '' : ''")}
                    <div class="min-h-0 overflow-y-auto [scrollbar-gutter:stable] pl-3 pr-1 pb-2">
                      <p x-show="notesOf(p).state === 'loading'" class="text-sm text-base-content/40">Loading…</p>
                      <p x-show="notesOf(p).state === 'error'" class="text-sm text-error">Could not read them.</p>
                      <p x-show="notesOf(p).state === 'ok' && !notesOf(p).rows.length" class="text-sm text-base-content/50">None yet.</p>
                      <ul class="flex flex-col gap-2">
                        <template x-for="n in notesOf(p).rows" :key="n.id">
                          <li class="min-w-0" data-rail-thread>
                            <p class="text-sm leading-5 whitespace-pre-line break-words line-clamp-2" x-text="n.text"></p>
                            <div class="flex flex-wrap items-center gap-x-2 text-xs leading-4 text-base-content/50">
                              <span x-show="sectionOf(p, n)" x-text="'§ ' + sectionOf(p, n)"></span>
                              <span x-text="n.author"></span><span class="tabular-nums" x-text="n.day"></span>
                              <span x-show="n.count" class="tabular-nums" x-text="n.count + (n.count === 1 ? ' reply' : ' replies')"></span>
                              <span x-show="!n.count" class="text-warning">no reply</span>
                            </div>
                          </li>
                        </template>
                      </ul>
                    </div>
                  </section>
                </aside>`;

  // A figure tab (programs[].figures): its caption over a linked-swiper pair.
  // Desktop draws Diagram.flow beside a swipeable card strip separated by a
  // drag-splitter; narrow screens stack a compact band-grouped list over the
  // swipeable card strip with a fullscreen swipe-deck takeover door.
  const figurePanel = `
                <template x-for="f in (p.figures || [])" :key="f.key">
                  <section x-show="tabOf(p) === f.key" role="tabpanel" class="flex flex-col h-full min-h-0 gap-2 pb-2" data-pattern="linked-swiper" data-program-figure :data-figure="f.key"
                           x-init="watchFig($el, p, f)">
                    <p x-show="f.caption" class="shrink-0 text-sm text-base-content/60" data-part="caption" x-text="f.caption"></p>${panelState('figState(p, f)')}
                    <div x-show="figState(p, f) === 'ok'" class="flex-1 min-h-0 flex flex-col" style="--ls-list: 62%" data-figure-shell>
                      <div class="flex-1 min-h-0 [&:not([data-ls-stacked])]:grid-rows-[minmax(0,1fr)]" data-figure-swiper x-effect="mountFig($el, p, f)">
                        <div class="min-h-0 min-w-0" data-figure-list data-part="list">
                          <template x-if="!figNarrow || figLanes(p, f)">
                            <div class="min-w-0 p-1.5" data-part="figure" x-html="figSvg(p, f)" @click.capture="figLink($event, p)"
                                 @keydown.enter.prevent="pickFig($event, p, f)" @keydown.space.prevent="pickFig($event, p, f)"></div>
                          </template>
                          <template x-if="figNarrow && !figLanes(p, f)">
                            <div role="listbox" :aria-label="f.label" class="flex flex-col">
                              <template x-for="g in figList(p, f).groups" :key="g.key + '|' + g.label">
                                <div class="flex flex-col">
                                  <div x-show="g.label" class="px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-base-content/50 bg-base-200 sticky top-0 z-[1]"
                                       data-part="group" x-text="g.label"></div>
                                  <template x-for="it in g.items" :key="it.id">
                                    <button type="button" role="option" tabindex="-1" :data-node="it.id" data-part="item"
                                            :class="it.depth ? 'pl-6' : 'pl-2.5'"
                                            class="w-full flex items-center gap-2 pr-2.5 py-1.5 text-left border-b border-base-200/70 transition-colors cursor-pointer hover:bg-base-200/60 aria-selected:bg-primary/10 aria-selected:text-primary">
                                      <span class="size-2 shrink-0 rounded-full"
                                            :class="it.tone === 'primary' ? 'bg-primary' : it.tone === 'ghost' ? 'border border-dashed border-base-content/50' : 'bg-base-100 border border-base-content/40'"></span>
                                      <span class="min-w-0 flex-1">
                                        <span class="block text-sm font-medium truncate" x-text="it.label"></span>
                                        <span x-show="it.sub" class="block text-xs text-base-content/55 truncate font-mono" x-text="it.sub"></span>
                                      </span>
                                    </button>
                                  </template>
                                </div>
                              </template>
                            </div>
                          </template>
                        </div>
                        <div class="min-h-0 min-w-0" data-figure-detail data-part="detail"></div>
                      </div>
                    </div>
                  </section>
                </template>`;
  // Below FIG_COLUMNS, Diagram.flow renders a single indented stack; below
  // FIG_LIST_BELOW, the figure pane shows a compact band-grouped list in place
  // of the SVG; below FIG_STACK_BELOW, linked-swiper stacks the top pane over
  // the detail strip instead of placing them side by side.
  const FIG_COLUMNS = 640;
  const FIG_LIST_BELOW = 768;
  const FIG_STACK_BELOW = 1200;
  // The tab and figure node the page's own address named, read as the bundle
  // loads, before the shell rewrites an address whose tab it did not know.
  let ASKED_TAB = (() => { try { return new URLSearchParams(window.location.search).get('tab') || ''; } catch { return ''; } })();
  let ASKED_ITEM = (() => { try { return new URLSearchParams(window.location.search).get('item') || ''; } catch { return ''; } })();

  Alpine.data('program', function() {
    // The tile grid's observer, which counts the columns the pane holds; kept
    // out of the component's reactive state, as a DOM object must be.
    let tilesRO = null, heightsRO = null, railRO = null, spanFrame = 0;
    const spanQueue = new Map();
    // The side panel's commits as last drawn, kept by the reads they came
    // from, so a render (a hover's included) never joins them again.
    let railMemo = null;
    return {
      description: 'Program view: one declared program, its charter areas, measures, recent changes to the files it watches, open inquiries and charter notes',

      hubSource: null,   // { repo, ref, config }: the hub's declarations at the selected revision
      homeSource: null,  // the same for web-tools-private, which declares every program
      picked: {},        // repo -> a source the selection reads at another ref than main
      loading: false,
      error: '',
      _run: 0,
      charters: {},
      briefs: {},        // p.key -> { state, brief }: the program's brief.json
      briefOn: false,    // the Plots tab shows the brief in place of the tiles
      commits: {},
      notes: {},
      progress: { state: '', index: null, kind: 'daily', label: '', digests: {} },
      login: '', talkSub: 'talk', compose: { open: '', text: '', section: '', busy: false, err: '' }, copied: '', opened: {},
      boards: {},
      measureData: {},
      measureMark: {},
      measureValue: {},
      measureFilter: {},
      activity: {},      // p.key -> the commits read for the files its areas link
      registries: {},    // repo@ref:path -> a panel's registry: { state, authed, rows }
      areaCols: 1,       // the columns the tile grid holds at the pane's width
      figW: 760,         // the SVG pane's width, so Diagram.flow tracks the SVG pane
      figSel: '',        // the selected node of a figure
      figLane: '',       // the lane named in a compact figure's caption
      figNarrow: false,  // true below FIG_LIST_BELOW, swapping SVG for the band list
      figKit: false,     // set once kits/diagram.js has loaded, so a figure redraws
      fileHover: '',     // area|path: a file a tile names, under the pointer
      railOn: false,     // whether the side panel shows beside the tiles (the pane's container query)
      railLimit: RAIL_STEP, // the side panel's commits drawn, whole days at a time
      hoverArea: '',     // a tile under the pointer, by its area's key
      hoverCommit: null, // a side panel commit under the pointer
      // The chart panel-tip, the Map's contract for a measure's marks: a mark
      // passes its key and the body to show: { title, sub, source, rows:
      // [{ label, icon, n, share, on }], items: [{ key, name, text, file, img,
      // glyph }], html, notes: [text] }; an item's file opens in the deck.
      chartTip: null, chartTipClose: '', _chartTipT: null, _chartTipWired: false,
      _deck: null,
      // The Sessions program's search: the box's query, and the answer to the
      // last one run. `find` is what a session page is opened to mark; `named`
      // the sessions an id, link or sha names; `seats` short id -> program.
      sfQ: '',
      sf: { q: '', ran: false, busy: false, err: '', kind: 'text', find: '', older: false, reach: null,
            named: [], finds: [], hits: [], shown: 30 },
      sfSeats: {}, _sfRun: 0, _sfSeated: false,

      template: `
        <div class="flex flex-col h-full min-h-0" data-program-view
             @sidebar-plot.window="briefOn = false; if (sfQ) sfClear()">
          <div x-show="!page && (!!name || loading || error || !hasToken())" class="px-4 sm:px-6 pt-6 flex flex-col items-start gap-2">
            <p x-show="loading" class="text-base text-base-content/50">Loading programs…</p>
            <p x-show="!loading && !!error" x-text="error" class="text-sm text-error" role="status"></p>
            <p x-show="!loading && !error && !!name && !!hubSource && hasToken()" class="text-base text-base-content/60" data-program-missing>
              No program is named <span class="font-mono" x-text="name"></span>.</p>
            <p x-show="!loading && !error && !hasToken()" class="text-base text-base-content/60" data-program-locked>
              Programs are declared in web-tools-private. Sign in to read them.</p>
            <button type="button" x-show="!loading && !!name" @click="openList()" class="inline-flex items-center gap-1.5 text-sm text-base-content/60 hover:text-primary">
              <i class="ph ph-gauge"></i><span>Every program</span></button>
          </div>
          <template x-if="!name && hasToken()">
            <section class="@container min-h-0 overflow-y-auto px-4 sm:px-6 pb-6" data-program-comparison>
              <header class="flex items-center gap-3 py-3">
                <h1 class="text-xl font-bold">Programs</h1>
                <span class="text-base-content/60 tabular-nums" x-text="rows.length"></span>
                <button type="button" @click="refresh(null)" :disabled="loading" class="btn btn-ghost btn-sm ml-auto"><i class="ph ph-arrows-clockwise"></i>Refresh</button>
              </header>
              <p x-show="!rows.length && !loading && !error" class="text-base-content/60">No programs available.</p>
              <div class="hidden @3xl:grid grid-cols-[minmax(0,1fr)_repeat(4,5.5rem)] items-center text-center text-sm font-medium text-base-content/60 pb-2">
                <span class="text-left">Scope</span><span>Paths</span><span>Measures</span><span>Reviewers</span><span>Inquiries</span>
              </div>
              <template x-for="p in rows" :key="p.key">
                <article class="grid grid-cols-4 @3xl:grid-cols-[minmax(0,1fr)_repeat(4,5.5rem)] gap-y-2 py-3 items-center border-t border-base-200" :data-compare-program="p.name">
                  <div class="col-span-full @3xl:col-span-1 flex items-start gap-3 min-w-0 pr-2">
                    <button type="button" class="mt-0.5 shrink-0" @click="openComparison(p)" :aria-label="'Open ' + p.label">
                      <img x-show="iconSrc(p)" :src="iconSrc(p)" alt="" class="size-8">
                      <i x-show="!iconSrc(p)" class="ph text-2xl" :class="p.icon"></i>
                    </button>
                    <div class="min-w-0">
                      <button type="button" class="font-semibold hover:text-primary" @click="openComparison(p)" x-text="p.label"></button>
                      <span x-show="p.proposed" class="badge badge-sm badge-ghost">proposed</span>
                      <p class="text-sm text-base-content/70 break-words" x-text="p.scope"></p>
                    </div>
                  </div>
                  <template x-for="metric in comparisonMetrics(p)" :key="metric.key">
                    <button type="button" class="flex flex-col items-center gap-0.5 rounded-lg p-1 enabled:hover:bg-base-200 disabled:opacity-50 tabular-nums"
                            :class="comparisonIs(p, metric.key) && 'bg-primary/10 text-primary'"
                            :disabled="!metric.count" :aria-label="p.label + ' · ' + metric.label + ' · ' + (metric.count ?? 'unavailable')"
                            :aria-expanded="metric.key === 'inquiries' ? null : String(comparisonIs(p, metric.key))"
                            :data-compare-metric="metric.key" @click="compareMetric(p, metric.key)">
                      <span class="text-xs @3xl:hidden" x-text="metric.label"></span>
                      <span class="flex items-center gap-1"><span x-text="metric.count ?? '·'"></span>
                        <i x-show="metric.count" class="ph text-xs" :class="metric.key === 'inquiries' ? 'ph-arrow-up-right' : comparisonIs(p, metric.key) ? 'ph-caret-up' : 'ph-caret-down'"></i>
                      </span>
                    </button>
                  </template>
                  <template x-if="comparisonKey === p.key">
                    <div class="col-span-full flex flex-wrap items-center gap-x-4 gap-y-1.5 bg-base-200/50 rounded-lg p-3 text-sm" data-compare-detail>
                      <template x-for="file in (comparisonPart === 'watches' ? p.watches : [])" :key="file.repo + ':' + file.path">
                        <a class="min-w-0 break-all hover:text-primary" x-blob="peek(file.repo === p.repo ? p : { repo: file.repo }, file.path)" x-text="file.repo.split('/').pop() + '/' + file.path"></a>
                      </template>
                      <template x-for="m in (comparisonPart === 'measures' ? p.measures : [])" :key="m">
                        <button type="button" class="text-primary hover:underline" @click="openComparison(p, 'measures')" x-text="measureName(m)"></button>
                      </template>
                      <template x-for="r in (comparisonPart === 'reviewers' ? p.reviewers : [])" :key="r">
                        <button type="button" class="text-primary hover:underline" @click="openView('?view=map&tab=agents')" x-text="r.split(':').pop()"></button>
                      </template>
                    </div>
                  </template>
                </article>
              </template>
            </section>
          </template>
          <template x-for="p in (page ? [page] : [])" :key="p.key">
            <div class="flex flex-col h-full min-h-0" data-program-page :data-program="p.name" x-effect="loadPage(p)">
              <div class="shrink-0 px-4 sm:px-6 pt-3">
                <!-- The masthead and the tab row share one line where they fit,
                     and the tabs wrap under the masthead where they do not, as
                     the Project view's do. The mark is the program's own icon,
                     whole, since a program's mark brings its own tile
                     (docs/favicons/README.md); a stock glyph sits on a neutral
                     tile. The mark opens the switcher: every program in the
                     shell's anchored menu, and nothing else. Then the name, its
                     charter (opened in the deck), its views and a read
                     again. -->
                <!-- The title block wraps by a basis and grows back to its own
                     width, so where the line is tight the repository's name
                     truncates first; the refresh rides in it, so no line holds
                     only that. -->
                <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div class="flex items-center gap-2.5 min-w-[7rem] basis-56 grow shrink max-w-fit" data-part="title">
                    <button type="button" @click="toggleSwitcher(p, $event.currentTarget)"
                            class="relative shrink-0 size-9 rounded-xl flex items-center justify-center transition"
                            :class="iconSrc(p) ? 'hover:brightness-95' : 'bg-base-200 hover:bg-base-300'"
                            :aria-expanded="switcherOpen()" aria-haspopup="menu"
                            data-title-tip="Programs" aria-label="Programs" data-program-switch>
                      <img x-show="iconSrc(p)" :src="iconSrc(p)" alt="" class="block size-9">
                      <i x-show="!iconSrc(p)" class="ph-duotone text-xl text-base-content/60" :class="p.icon"></i>
                      <i class="ph-bold ph-caret-down absolute -bottom-0.5 -right-0.5 text-[10px] leading-none rounded-full bg-base-100 p-0.5 text-base-content/60"></i></button>
                    <h1 class="text-xl font-bold tracking-tight truncate" x-text="p.label"
                        :data-title-tip="programTip(p).text" :data-title-tip-lead="programTip(p).lead" :data-title-tip-lead-icon="programTip(p).icon"></h1>
                    <span x-show="p.proposed" class="badge badge-sm badge-ghost shrink-0">proposed</span>
                    <button type="button" x-show="p.charter" @click="openCharter(p)" data-program-charter-open
                            :data-title-tip="'Read the charter, ' + p.charter" :aria-label="'Read the charter, ' + p.charter"
                            class="shrink-0 rounded p-0.5 transition-colors hover:bg-base-200">
                      <i class="ph ph-file-text text-base text-primary"></i></button>
                    <!-- The app views that display it, in the shell's
                         anchored menu under the Map's mark, so they cost the
                         page no line of their own; then a read again. -->
                    <button type="button" x-show="p.views.length" @click="toggleViews(p, $event.currentTarget)"
                            class="shrink-0 rounded p-0.5 transition-colors hover:bg-base-200" :class="viewsOpen() ? 'text-primary' : 'text-base-content/60'"
                            :aria-expanded="viewsOpen()" aria-haspopup="menu" data-title-tip="Views" aria-label="Views" data-program-views-open>
                      <i class="ph ph-compass text-lg"></i></button>
                    <button type="button" @click="refresh(p)" :disabled="loading" data-title-tip="Read again" aria-label="Read again"
                            class="shrink-0 rounded p-0.5 text-base-content/40 hover:text-primary transition-colors" data-program-refresh>
                      <i class="ph ph-arrow-clockwise text-base"></i></button>
                  </div>
                  <!-- The tab row, every tab named, and a tab with a count
                       carries it as a badge, as the header's Waiting does.
                       Below sm a tab is its label alone; the icons return
                       from sm up. -->
                  <div class="shrink-0 inline-flex max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5"
                       role="tablist" aria-label="Program" data-slot="frame:tabs" data-program-tabs>
                    <template x-for="t in tabs(p)" :key="t.k">
                      <button type="button" role="tab" @click="setTab(t.k)" :aria-selected="tabOf(p) === t.k" :data-program-tab="t.k"
                              class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                              :class="tabOf(p) === t.k ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                        <i class="ph text-base hidden sm:inline" :class="t.i"></i><span x-text="t.n"></span>
                        <span x-show="tabCount(p, t.k)" class="badge badge-xs border-0 bg-base-content/10 text-inherit tabular-nums"
                              :data-program-badge="t.k" :data-title-tip="tabCountTip(p, t.k)" x-text="tabCount(p, t.k)"></span></button>
                    </template>
                  </div>
                </div>${sessionSearchBox}
              </div>
${sessionSearchResults}
              <!-- Each tab ends on its own padding, so a tab that fills the
                   pane can leave its foot to its own scrolling columns. -->
              <div x-show="!sfOn(p)" class="grow min-h-0 overflow-y-auto px-4 sm:px-6 mt-3 @container" data-program-body>
                <!-- Areas: the program at a glance (areasPanel), in the program's
                     own colour; without a Plots table, the charter's first
                     paragraph. Where the pane is wide (its container query,
                     60rem inside its padding) the tiles take two thirds and the
                     side panel (railPanel) the rest, each column the pane's
                     height and scrolling on its own, so the page stays still. -->
                <div x-show="tabOf(p) === 'areas'" role="tabpanel" x-init="watchRail($el)" data-program-areas :style="{ '--program': programColor(p) }"
                     class="min-w-0 pb-8 @min-[60rem]:pb-3 @min-[60rem]:h-full @min-[60rem]:grid @min-[60rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] @min-[60rem]:grid-rows-[minmax(0,1fr)] @min-[60rem]:gap-x-3">
                  <div class="min-w-0 @min-[60rem]:min-h-0 @min-[60rem]:overflow-y-auto @min-[60rem]:[scrollbar-gutter:stable] @min-[60rem]:-mx-1 @min-[60rem]:p-1" data-program-tiles-col>
                    <p x-show="charterOf(p).state === 'loading'" class="text-base text-base-content/40">Loading…</p>
                    <p x-show="charterOf(p).state === 'error'" class="text-sm text-error font-mono break-all" x-text="charterOf(p).err"></p>
                    <!-- With a brief: its mission over the tiles, and a switch
                         between the tiles and the brief in full, which copies
                         itself as Markdown. -->
                    <div x-show="briefOf(p).brief" class="flex flex-wrap items-start gap-x-4 gap-y-2 mb-3" data-program-brief-lead>
                      <p x-show="!briefShown(p) && briefOf(p).brief?.mission" class="grow basis-[18rem] min-w-0 text-lg leading-7 font-medium"
                         data-program-mission x-text="briefOf(p).brief?.mission"></p>
                      <div class="ml-auto shrink-0 flex items-center gap-1">
                        <button type="button" x-show="briefShown(p)" @click="copyBrief(p)" data-program-brief-copy
                                class="flex items-center gap-1.5 text-sm text-base-content/60 hover:text-primary px-2 py-1 rounded-lg hover:bg-base-200 transition-colors cursor-pointer">
                          <i class="ph text-base" :class="copied === 'brief' ? 'ph-check' : 'ph-clipboard-text'"></i><span x-text="copied === 'brief' ? 'Copied' : 'Copy as Markdown'"></span></button>
                        <div class="inline-flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="group" aria-label="Show" data-program-brief-switch>
                          <template x-for="m in [{ k: false, n: 'Tiles', i: 'ph-squares-four' }, { k: true, n: 'Brief', i: 'ph-article' }]" :key="m.n">
                            <button type="button" @click="briefOn = m.k" :aria-pressed="String(briefOn === m.k)" :data-brief-mode="m.n"
                                    class="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors cursor-pointer"
                                    :class="briefOn === m.k ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                              <i class="ph text-base" :class="m.i"></i><span x-text="m.n"></span></button>
                          </template>
                        </div>
                      </div>
                    </div>
                    <template x-if="briefShown(p)">
                      <div class="@container flex flex-col gap-10 pb-4" data-pattern="fields" data-program-brief>
                        <div x-show="briefOf(p).brief.mission" class="grid gap-x-8 gap-y-3 @3xl:grid-cols-[7rem_1fr]">
                          <div class="text-sm uppercase tracking-widest text-base-content/40">Mission</div>
                          <p class="text-2xl leading-9 font-medium" x-text="briefOf(p).brief.mission"></p>
                        </div>
                        <div x-show="briefPlotsOf(p).length" class="grid gap-x-8 gap-y-3 @3xl:grid-cols-[7rem_1fr]">
                          <div class="text-sm uppercase tracking-widest text-base-content/40">Plots</div>
                          <ol class="flex flex-col gap-5">
                            <template x-for="x in briefPlotsOf(p)" :key="x.name">
                              <li class="grid grid-cols-[2rem_1fr] items-baseline" data-brief-plot :data-plot="x.name">
                                <i class="text-xl text-[var(--program)]" :class="[x.icon.startsWith('ph-') ? 'ph-duotone' : '', x.icon]"></i>
                                <div class="text-xl leading-8">
                                  <span class="font-semibold" x-text="x.name + '.'"></span>
                                  <span x-text="' ' + x.line"></span>
                                </div>
                              </li>
                            </template>
                          </ol>
                        </div>
                        <div x-show="briefOf(p).brief.reading.length" class="grid gap-x-8 gap-y-3 @3xl:grid-cols-[7rem_1fr]">
                          <div class="text-sm uppercase tracking-widest text-base-content/40">Reading</div>
                          <div class="flex flex-col gap-3">
                            <template x-for="r in briefOf(p).brief.reading" :key="r.repo + ':' + r.path">
                              <div class="text-lg leading-7" data-brief-reading>
                                <a :href="briefUrl(p, r)" target="_blank" rel="noopener"
                                   class="font-mono text-sm underline underline-offset-4 decoration-[var(--color-base-300)] hover:text-primary"
                                   x-text="(r.repo ? r.repo.split('/')[1] + ' ' : '') + r.path"></a>
                                <span x-show="r.private" class="text-sm uppercase tracking-widest text-base-content/40"> private</span>
                                <span class="text-base-content/70" x-text="' ' + r.gloss"></span>
                              </div>
                            </template>
                          </div>
                        </div>
                      </div>
                    </template>
                    <div x-show="!briefShown(p)">
                      <template x-if="charterOf(p).areas.length">${areasPanel}</template>
                    </div>
                    <div x-show="charterOf(p).state === 'ok' && !charterOf(p).areas.length" class="flex flex-col items-start gap-2" data-program-lead>
                      <p x-show="charterOf(p).lead" class="text-base text-base-content/80 break-words" x-html="charterOf(p).lead"></p>
                      <button type="button" @click="openCharter(p)" class="inline-flex items-center gap-1.5 text-sm text-base-content/60 hover:text-primary">
                        <i class="ph ph-file-text"></i><span>Read the charter</span></button>
                    </div>
                  </div>${railPanel}
                </div>
                <!-- Measures mount with their tab, so a chart scrolls to its
                     newest week at a width it can measure. -->
                <template x-if="tabOf(p) === 'measures'">
                  <div role="tabpanel" class="min-w-0 pb-8" data-pattern="figure" data-program-measures>${measures}</div>
                </template>
${figurePanel}
                <section x-show="tabOf(p) === 'changes'" role="tabpanel" class="flex flex-col gap-2 min-w-0 pb-8" data-program-commits>
                  <span x-show="commitsOf(p).read < p.watches.length" class="text-xs tabular-nums text-base-content/40"
                        data-title-tip="Signed in, every watched path is read"
                        x-text="'From ' + commitsOf(p).read + ' of ' + p.watches.length + ' paths'"></span>
                  <p x-show="!p.watches.length" class="text-base text-base-content/50">Watches no paths yet.</p>
                  <p x-show="p.watches.length && commitsOf(p).state === 'loading'" class="text-base text-base-content/40">Loading…</p>
                  <p x-show="commitsOf(p).state === 'error'" class="text-sm text-error font-mono break-all" x-text="commitsOf(p).err"></p>
                  <p x-show="commitsOf(p).state === 'ok' && !commitsOf(p).rows.length" class="text-base text-base-content/50">None found.</p>
                  <ul class="flex flex-col gap-3" data-pattern="list" data-part="list">
                    <template x-for="c in commitsOf(p).rows" :key="c.sha">
                      <li class="min-w-0" data-part="item" data-program-commit :data-sha="c.sha">
                        <p class="text-base break-words" data-part="title" x-text="c.subject"></p>
                        <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-base-content/50">
                          <a :href="c.url" target="_blank" rel="noopener" class="font-mono hover:text-primary" data-part="meta" x-text="c.short"></a>
                          <span class="tabular-nums" data-part="meta" x-text="c.day"></span>
                          <template x-for="f in c.paths.slice(0, 2)" :key="f">
                            <a x-blob="peek(p, f)" class="font-mono break-all hover:text-primary" x-text="f"></a>
                          </template>
                          <span x-show="c.paths.length > 2" class="tabular-nums" x-text="'+' + (c.paths.length - 2)"></span>
                        </div>
                      </li>
                    </template>
                  </ul>
                </section>
                <section x-show="tabOf(p) === 'tasks'" role="tabpanel" class="flex flex-col gap-2 min-w-0 pb-8" data-program-tasks>
                  <p x-show="tasksOf(p) === 0" class="text-base text-base-content/50">None open.</p>
                  <ul class="flex flex-col gap-1.5" data-pattern="list" data-part="list">
                    <template x-for="t in taskRows(p)" :key="t.id">
                      <li class="flex items-start gap-2 min-w-0" data-part="item" data-program-task :data-status="t.status">
                        <i class="ph text-sm mt-1.5 shrink-0" :class="taskMark(t).cls" :data-title-tip="taskMark(t).label" data-part="meta"></i>
                        <a x-blob="peek(t.repo ? { repo: t.repo, ref: t.ref } : p, t.path)" class="text-base break-words hover:text-primary" data-part="title" x-text="t.title"></a>
                      </li>
                    </template>
                  </ul>
                  <a :href="inquiriesUrl()" class="self-start inline-flex items-center gap-1.5 text-sm text-base-content/60 hover:text-primary" data-program-inquiries-link>
                    <i class="ph ph-compass"></i><span>All inquiries</span></a>
                </section>
                <!-- Progress: this program's items in one digest from the
                     registry's progress/ folder (loadProgress), a day's or a
                     week's, picked from the index; the Markdown digest covers
                     every program. -->
                <section x-show="tabOf(p) === 'progress' && hasToken()" role="tabpanel" class="flex flex-col gap-3 min-w-0 pb-8" data-program-progress>
                  <div class="flex flex-wrap items-center gap-2">
                    <div role="tablist" aria-label="Day or week" class="inline-flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5">
                      <template x-for="s in [['daily', 'Day'], ['weekly', 'Week']]" :key="s[0]">
                        <button type="button" role="tab" @click="pickProgress(s[0])" :aria-selected="progress.kind === s[0]" :data-progress-kind="s[0]"
                                class="px-2.5 py-1 rounded-md text-sm font-medium transition-colors cursor-pointer"
                                :class="progress.kind === s[0] ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"
                                x-text="s[1]"></button>
                      </template>
                    </div>
                    <select x-show="progressList().length" class="select select-sm w-auto" aria-label="Window" data-progress-pick
                            :value="progress.label" @change="pickProgress(progress.kind, $event.target.value)">
                      <template x-for="r in progressList()" :key="r.label">
                        <option :value="r.label" :selected="r.label === progress.label" x-text="r.label + ' (' + progressCount(p, r) + ')'"></option>
                      </template>
                    </select>
                    <a x-show="progressFileUrl()" :href="progressFileUrl()" target="_blank" rel="noopener"
                       class="ml-auto inline-flex items-center gap-1.5 text-sm text-base-content/60 hover:text-primary" data-progress-file>
                      <i class="ph ph-file-text"></i><span>Every program</span></a>
                  </div>
                  <p x-show="progress.state === 'loading' || progressDigest()?.state === 'loading'" class="text-base text-base-content/40">Loading…</p>
                  <p x-show="progress.state === 'none'" class="text-base text-base-content/50">No digests yet.</p>
                  <p x-show="progress.state === 'error'" class="text-sm text-error font-mono break-all" x-text="progress.err"></p>
                  <p x-show="progressDigest()?.state === 'ok' && !progressGroups(p).length" data-progress-empty class="text-base text-base-content/50">Nothing moved for this program.</p>
                  <template x-for="g in progressGroups(p)" :key="g.k">
                    <div class="flex flex-col gap-1 min-w-0" data-progress-group :data-kind="g.k">
                      <h3 class="text-sm font-medium text-base-content/60"><span x-text="g.n"></span> <span class="tabular-nums" x-text="g.items.length"></span></h3>
                      <ul class="flex flex-col gap-1">
                        <template x-for="(i, n) in g.items" :key="g.k + n">
                          <li class="flex items-baseline gap-2 min-w-0" data-progress-item>
                            <span class="shrink-0 w-24 text-xs tabular-nums text-base-content/50" x-text="progressWhen(i)"></span>
                            <a :href="i.url" target="_blank" rel="noopener" class="min-w-0 text-base break-words hover:text-primary"
                               :data-title-tip="(i.why?.[p.name] || []).join('; ')" x-text="progressLine(i)"></a>
                          </li>
                        </template>
                      </ul>
                    </div>
                  </template>
                </section>
                <!-- Talk: the standing conversation on the charter. A note on the
                     charter or a section of it heads a thread, its replies
                     beneath; a run note (isRunNote) goes to Log instead.
                     Posting goes through kits/notes.js, whose append re-reads
                     and re-appends on a write race. Invite and Make a task
                     copy a prompt for a session; nothing is sent from here. -->
                <section x-show="tabOf(p) === 'talk' && hasToken() && p.charter" role="tabpanel" class="flex flex-col gap-3 min-w-0 pb-8" data-program-talk>
                  <div class="flex flex-wrap items-center gap-2">
                    <div role="tablist" aria-label="Talk or log" class="inline-flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5">
                      <template x-for="s in [['talk', 'Talk', 'ph-chats-circle'], ['log', 'Log', 'ph-clock-counter-clockwise']]" :key="s[0]">
                        <button type="button" role="tab" @click="talkSub = s[0]" :aria-selected="talkSub === s[0]" :data-talk-sub="s[0]"
                                class="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors cursor-pointer"
                                :class="talkSub === s[0] ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                          <i class="ph text-base" :class="s[2]"></i><span x-text="s[1]"></span>
                          <span class="tabular-nums text-xs opacity-60" x-text="s[0] === 'talk' ? notesOf(p).rows.length : notesOf(p).runs.length"></span></button>
                      </template>
                    </div>
                    <template x-if="talkSub === 'talk'">
                      <div class="flex items-center gap-2 ml-auto">
                        <button type="button" @click="invite(p)" class="btn btn-sm btn-ghost cursor-pointer" data-talk-invite
                                :disabled="notesOf(p).state !== 'ok'"><i class="ph text-base" :class="copied === 'invite' ? 'ph-check' : 'ph-envelope-open'"></i>Invite</button>
                        <button type="button" @click="openCompose('new')" class="btn btn-sm btn-primary cursor-pointer" data-talk-new><i class="ph ph-plus text-base"></i>New topic</button>
                      </div>
                    </template>
                  </div>
                  <p x-show="notesOf(p).state === 'loading'" class="text-base text-base-content/40">Loading…</p>
                  <p x-show="notesOf(p).state === 'error'" class="text-sm text-error font-mono break-all" x-text="notesOf(p).err"></p>
                  <template x-if="talkSub === 'talk' && compose.open === 'new'">${composer('new')}</template>
                  <p x-show="talkSub === 'talk' && notesOf(p).state === 'ok' && !notesOf(p).rows.length" class="text-base text-base-content/50">None yet.</p>
                  <div x-show="talkSub === 'talk'" class="flex flex-col gap-3" data-pattern="list" data-part="list">
                    <template x-for="t in notesOf(p).rows" :key="t.id">
                      <article class="min-w-0 rounded-box border border-base-300" data-part="item" data-talk-thread :data-id="t.id">
                        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 pt-2.5 text-xs text-base-content/50">
                          <i class="ph text-lg" :class="voiceOf(t.author)"></i>
                          <span class="font-mono" data-part="meta" x-text="t.author"></span><span class="tabular-nums" data-part="meta" x-text="t.day"></span>
                          <span x-show="sectionOf(p, t)" class="badge badge-sm badge-ghost" data-talk-section x-text="'§ ' + sectionOf(p, t)"></span>
                          <span x-show="!t.count" class="badge badge-sm badge-warning ml-auto" data-talk-noreply>no reply</span>
                        </div>
                        <p class="px-3 mt-1 text-base whitespace-pre-line break-words" data-part="body" x-text="t.text"></p>
                        <ul x-show="t.count" class="mt-2 mx-3 flex flex-col gap-2" data-part="body">
                          <template x-for="r in t.replies" :key="r.id">
                            <li class="min-w-0 border-l-2 border-base-200 pl-3" :style="{ marginLeft: Math.min(r.depth - 1, 3) + 'rem' }" data-talk-reply>
                              <div class="flex flex-wrap items-center gap-x-2 text-xs text-base-content/50">
                                <i class="ph text-base" :class="voiceOf(r.author)"></i>
                                <span class="font-mono" x-text="r.author"></span><span class="tabular-nums" x-text="r.day"></span>
                              </div>
                              <p class="text-base whitespace-pre-line break-words" x-text="r.text"></p>
                            </li>
                          </template>
                        </ul>
                        <template x-if="compose.open === t.id">${composer('reply')}</template>
                        <div class="flex items-center gap-4 px-3 py-2 mt-2 border-t border-base-200 text-sm text-base-content/70" data-part="actions">
                          <button type="button" @click="openCompose(t.id)" class="flex items-center gap-1 cursor-pointer hover:text-primary" data-talk-reply-open>
                            <i class="ph ph-arrow-bend-up-left"></i>Reply</button>
                          <button type="button" @click="makeTask(p, t)" class="flex items-center gap-1 cursor-pointer hover:text-primary ml-auto" data-talk-task>
                            <i class="ph" :class="copied === 'task:' + t.id ? 'ph-check' : 'ph-compass'"></i>Open an inquiry</button>
                        </div>
                      </article>
                    </template>
                  </div>
                  <p x-show="talkSub === 'log' && notesOf(p).state === 'ok' && !notesOf(p).runs.length" class="text-base text-base-content/50">None yet.</p>
                  <ol x-show="talkSub === 'log'" class="flex flex-col" data-talk-log>
                    <template x-for="n in notesOf(p).runs" :key="n.id">
                      <li class="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-2 py-2 border-b border-base-200 last:border-0" data-talk-run>
                        <span class="text-xs tabular-nums text-base-content/50 pt-1" x-text="n.day.slice(5)"></span>
                        <div class="min-w-0">
                          <div class="flex items-center gap-1 text-xs text-base-content/50"><i class="ph" :class="voiceOf(n.author)"></i><span class="font-mono" x-text="n.author"></span>
                            <span x-show="n.count" class="tabular-nums" x-text="'· ' + n.count + (n.count === 1 ? ' reply' : ' replies')"></span></div>
                          <p class="text-base whitespace-pre-line break-words cursor-pointer" :class="opened[n.id] ? '' : 'line-clamp-2'" @click="opened[n.id] = !opened[n.id]" x-text="n.text"></p>
                        </div>
                      </li>
                    </template>
                  </ol>
                </section>
              </div>
            </div>
          </template>

          <!-- The chart panel-tip: one panel for a measure's marks. Hover opens
               it where the pointer is fine, a click or tap pins it, and
               kits/panel-tip.js closes it on the close button, Escape and a
               press outside. At the root, since a fixed panel inside a hidden
               tab hides with it. -->
          <div x-ref="chartTip" x-show="chartTip" x-cloak role="dialog" :aria-label="chartTip?.body?.title || 'Detail'"
               @mouseenter="clearTimeout(_chartTipT)" @mouseleave="leaveChartTip()" data-program-chart-tip
               class="fixed z-[60] rounded-xl border border-base-300 bg-base-100 shadow-lg px-4 py-3 text-sm leading-6 max-h-[min(70vh,32rem)] overflow-y-auto"
               :style="chartTip ? 'left:' + chartTip.x + 'px;top:' + chartTip.y + 'px;width:' + chartTip.w + 'px' + (chartTip.maxH ? ';max-height:' + chartTip.maxH + 'px' : '') : ''">
            <div x-html="chartTipClose"></div>
            <template x-if="chartTip">
              <div class="flex flex-col gap-2">
                <div class="min-w-0">
                  <p class="text-base break-words"><span class="font-semibold" x-text="chartTip.body.title"></span><template x-if="chartTip.body.source"><a x-blob="chartTip.body.source"
                     :data-title-tip="chartTip.body.sourceTip || 'Open on GitHub'" :aria-label="chartTip.body.sourceTip || 'Open on GitHub'"
                     class="ml-1.5 text-base-content/30 hover:text-primary" data-chart-tip-source><i class="ph ph-github-logo"></i></a></template></p>
                  <p x-show="chartTip.body.sub" class="text-base-content/60 tabular-nums" x-text="chartTip.body.sub"></p>
                </div>
                <!-- A group's rows (groupTip): its icon where the row has one,
                     its name in bold, which opens its file, and its text, two
                     lines at most, since the file holds it whole. -->
                <ul x-show="chartTip.body.items?.length" class="flex flex-col gap-2" data-chart-tip-items>
                  <template x-for="it in (chartTip.body.items || [])" :key="it.key">
                    <li class="min-w-0" data-chart-tip-item :data-file="it.file || null">
                      <div class="flex items-center gap-1.5 min-w-0">
                        <img x-show="!!it.img" :src="it.img || ''" alt="" class="size-4 shrink-0" @error="$el.style.display = 'none'">
                        <i x-show="!!it.glyph" class="ph shrink-0 text-base text-base-content/50" :class="it.glyph"></i>
                        <button type="button" x-show="!!it.file" @click="openTipItem(it)" class="min-w-0 text-left font-semibold break-all hover:text-primary" x-text="it.name"></button>
                        <span x-show="!it.file" class="min-w-0 font-semibold break-all" x-text="it.name"></span>
                      </div>
                      <p x-show="!!it.text" class="text-base-content/70 line-clamp-2" x-text="it.text"></p>
                    </li>
                  </template>
                </ul>
                <div x-show="chartTip.body.rows?.length" class="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3">
                  <template x-for="r in (chartTip.body.rows || [])" :key="r.label">
                    <div class="contents" :class="r.on ? 'text-primary font-medium' : ''">
                      <span class="truncate"><i x-show="!!r.icon" class="ph mr-1.5 text-base-content/50" :class="r.icon || ''"></i><span x-text="r.label"></span></span>
                      <span class="tabular-nums text-right" x-text="r.n"></span>
                      <span class="tabular-nums text-right" :class="r.on ? '' : 'text-base-content/50'" x-text="r.share || ''"></span>
                    </div>
                  </template>
                </div>
                <p x-show="chartTip.body.html" class="text-base-content/80 break-words [&_a]:text-primary" x-html="chartTip.body.html || ''"></p>
                <template x-for="t in (chartTip.body.notes || [])" :key="t">
                  <p class="text-base-content/80" x-text="t"></p>
                </template>
              </div>
            </template>
          </div>
        </div>
      `,

      init(){
        this.$el.innerHTML = this.template;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
        if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js');
        this.loadSources();
        // A sign-in or a sign-out reads the declarations again, and each tab's
        // loader reads again for the reader it now has.
        this.$watch(() => window.__app && window.__app._authState, () => this.loadSources());
        // The estate's other repositories arrive with the config cache; one a
        // selection names at another ref is read there.
        this.$watch(() => Object.keys(window.__app?.estateConfigs || {}).join(), () => this.loadPicked());
        this._configs = () => this.loadSources(true, 'arrival');
        document.addEventListener('web-tools:configs-refreshed', this._configs);
        this.$watch('sfQ', () => this.sfRun());
        this.$watch(() => [window.__app?.programBoard, window.__app?.programPick].join('\n'), () => this.syncBoard());
        this.syncBoard();
        // Its re-read, declared (kits/view-declarations.js): the FAB's Refresh
        // section and Ctrl or Cmd+R run what the masthead's Read again runs.
        // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
        // what the rows are built from, for the About tab's Data section and
        // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
        window.__shell?.declareView?.('program', { model: /* view-model */ {
          default: 'areas',
          tabs: [
            { tab: 'areas',
              row: 'One plot of the program.',
              key: 'the plot\'s cell in the charter\'s Plots table',
              sources: [
                { source: 'mehrlander/web-tools-private:{program}/README.md', kind: 'file', role: 'base', note: 'its Plots table; its Measures table gives a plot\'s measure' },
                { source: 'mehrlander/web-tools-private:.web-tools.json', kind: 'file', role: 'joined', on: 'plot name', note: 'programs[].areas: the icon and panels of a tile' },
                { source: 'mehrlander/web-tools-private:{program}/brief.json', kind: 'file', role: 'joined', on: 'plot name', note: 'a line under each tile, and the mission above them' },
                { source: 'GET /repos/{owner}/{repo}/commits?sha={ref}&path={path}&since={date}', kind: 'endpoint', role: 'joined', on: 'a file path the plot links', cache: 'indexedDB:wt-program-paths/blobs', note: 'the heat grid' },
                { source: '{owner}/{repo}:{registry}.csv', kind: 'file', role: 'joined', on: 'the plot\'s declared panel', note: 'breakdown, groups and gallery panels' },
                { source: '{owner}/{repo}:{measure}.json', kind: 'file', role: 'joined', on: 'plot name, through the charter\'s Measures table', note: 'the measure panel' },
                { source: 'mehrlander/web-tools:.web-tools.json', kind: 'file', role: 'joined', on: 'the repository a research panel names', note: 'its research entries; programs it declares are ignored' },
                { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'the plot\'s declared panel', note: 'repositories and research panels; read from shell memory' },
              ],
            },
            { tab: 'measures',
              row: 'One measure of the program.',
              key: 'the measure\'s owner/repo@ref:path address',
              sources: [
                { source: 'mehrlander/web-tools-private:.web-tools.json', kind: 'file', role: 'base', note: 'programs[].measures, one address a row' },
                { source: '{owner}/{repo}:{measure}.json', kind: 'file', role: 'joined', on: 'the measure address', note: 'the weeks or snapshot drawn' },
                { source: 'mehrlander/web-tools-private:{program}/README.md', kind: 'file', role: 'joined', on: 'the measure file\'s path', note: 'its area and what working means, from the Measures table' },
              ],
            },
            { tab: 'changes',
              row: 'One commit to a watched path.',
              key: 'the commit sha',
              sources: [
                { source: 'GET /repos/{owner}/{repo}/commits?sha={ref}&path={path}&per_page=5', kind: 'endpoint', role: 'base', cache: 'indexedDB:wt-program-paths/blobs', note: 'one read a watched path, joined by sha; signed out, the first 8 paths' },
              ],
            },
            { tab: 'tasks',
              row: 'One open or draft inquiry of the program.',
              key: 'the inquiry id',
              sources: [
                { source: 'mehrlander/web-tools-private:inquiries/*.md', kind: 'file', role: 'base', cache: 'indexedDB:web-tools-inquiry-records/blobs', note: 'records whose program field is this program; tracker/inquiries/ when the folder is missing' },
              ],
            },
            { tab: 'talk',
              row: 'One note on the program\'s charter, with its replies.',
              key: 'the note id, else its time',
              sources: [
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'base', note: 'notes about the charter\'s address; replies are joined by note id' },
                { source: 'mehrlander/web-tools-private:{program}/README.md', kind: 'file', role: 'joined', on: 'the section in the note\'s address', note: 'the section heading' },
              ],
            },
            { tab: 'progress',
              row: 'One item in a progress digest.',
              key: 'no id: its kind and place in the list',
              sources: [
                { source: 'mehrlander/web-tools-private:progress/{digest}.json', kind: 'file', role: 'base', note: 'the picked day or week, narrowed to items naming this program; the path comes from the index' },
              ],
            },
            { tab: '{figure}', label: 'a figure',
              row: 'One node of the figure.',
              key: 'the node id',
              sources: [
                { source: 'mehrlander/web-tools-private:{nodes}.csv', kind: 'file', role: 'base' },
                { source: 'mehrlander/web-tools-private:{edges}.csv', kind: 'file', role: 'joined', on: 'node id, by from and to' },
              ],
            },
          ],
        } /* /view-model */ });
        window.__shell?.declareView?.('program', { refresh: [{
          label: 'Read the program again', kind: 're-read', run: () => this.refresh(this.page) }] });
      },
      destroy(){
        window.ViewDeclarations?.forget('program', 'Read the program again');
        this._run++;
        SHOWN.get(this)?.clear();
        tilesRO?.disconnect(); tilesRO = null;
        heightsRO?.disconnect(); heightsRO = null;
        if (spanFrame) cancelAnimationFrame(spanFrame); spanFrame = 0; spanQueue.clear();
        railRO?.disconnect(); railRO = null;
        for (const ro of FIG_ROS) ro.disconnect();
        FIG_ROS.clear();
        this.closeChartTip();
        document.removeEventListener('web-tools:configs-refreshed', this._configs);
      },

      hub(){ return HUB; },
      registry(){ return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
      hasToken(){
        // The token itself is not reactive. Recheck the comparison on sign-in and sign-out.
        void window.__app?._authState;
        return !!window.__app?.hasToken?.();
      },
      plural(n, noun){ return n + ' ' + noun + (n === 1 ? '' : 's'); },
      agoOf(iso){ return window.GH?.ago?.(iso) || ''; },

      // ── The declarations ─────────────────────────────────────────────────
      // The hub's and web-tools-private's at the selected revision, read here; every other estate
      // repository's from the config cache the shell already holds, signed
      // in, except one the selection reads at another ref.
      async loadSources(force = false, job){
        if (job !== IN_JOB) return asJob('Program: declarations', job || (force ? 'tap' : 'arrival'), () => this.loadSources(force, IN_JOB));
        const run = ++this._run;
        this.loading = true;
        this.error = '';
        try {
          const ref = useRef();
          const config = await this.readManifest(HUB, ref);
          if (run !== this._run) return;
          this.hubSource = { repo: HUB, ref, config };
          if (force) { this.charters = {}; this.commits = {}; this.notes = {}; this.measureData = {}; this.activity = {}; this.registries = {}; }
        } catch (e) {
          if (run === this._run) { this.hubSource = null; this.error = 'Web Tools declarations unavailable: ' + (e?.message || e); }
        } finally { if (run === this._run) this.loading = false; }
        // Awaited, so their reads stay inside this job.
        await Promise.all([this.loadHome(run), this.loadPicked()]);
      },
      // web-tools-private's declarations, where every program is declared
      // (Programs.HOME), read at the selected revision signed in; until it
      // lands, or where it fails, the shell's config cache stands in.
      async loadHome(run){
        const home = window.Programs.HOME, ref = selRef(home, '.web-tools.json');
        if (!this.hasToken()) { this.homeSource = null; return; }
        try {
          const config = await this.readManifest(home, ref);
          if (run === this._run) this.homeSource = { repo: home, ref, config };
        } catch { if (run === this._run) this.homeSource = null; }
      },
      async readManifest(repo, ref){
        const config = JSON.parse((await new window.GH({ token: window.TOKEN, repo, ref })
          .get('.web-tools.json', window.GH.FRESH)).text);
        if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('Invalid repository manifest');
        return config;
      },
      async loadPicked(){
        const picked = {};
        await Promise.all(this.estateRepos().map(async repo => {
          const ref = selRef(repo, '.web-tools.json');
          if (ref === 'main') return;
          try { picked[repo] = { repo, ref, config: await this.readManifest(repo, ref) }; } catch { /* the cache's copy stands */ }
        }));
        this.picked = picked;
      },
      // The estate's members the sidebar lists: estate: true, and not on the
      // registry's hidden list.
      estateRepos(){
        const shell = window.__app, hidden = shell?.estateHidden || [];
        if (!shell?.hasToken?.()) return [];
        return Object.entries(shell.estateConfigs || {})
          .filter(([repo, c]) => repo !== HUB && c?.estate === true && !hidden.includes(repo)).map(([repo]) => repo);
      },
      get sources(){
        const configs = window.__app?.estateConfigs || {};
        return [this.hubSource, this.homeSource, ...this.estateRepos().map(repo => this.picked[repo] || { repo, ref: 'main', config: configs[repo] })]
          .filter(s => s && s.config);
      },
      get rows(){ return window.Programs.rows(this.sources); },
      // The program the address names.
      get name(){ return window.__app?.programName || ''; },
      get page(){ return this.name ? this.rows.find(p => p.name === this.name) || null : null; },

      // ── The tabs ─────────────────────────────────────────────────────────
      // The charter's areas first, then the measures, what moved, the open
      // inquiries and, signed in, the talk. A tab the program has nothing for is
      // left out, and the asked one falls back to the first.
      tabs(p){
        return [
          p.charter && { k: 'areas', n: 'Plots', i: 'ph-squares-four' },
          p.measures.length && { k: 'measures', n: 'Measures', i: 'ph-chart-bar' },
          ...(p.figures || []).map(f => ({ k: f.key, n: f.label, i: f.icon })),
          { k: 'changes', n: 'Changes', i: 'ph-git-commit' },
          this.tasksOf(p) !== null && { k: 'tasks', n: 'Inquiries', i: 'ph-compass' },
          this.hasToken() && p.charter && { k: 'talk', n: 'Talk', i: 'ph-chats-circle' },
          this.hasToken() && p.repo === window.Programs.HOME && { k: 'progress', n: 'Progress', i: 'ph-calendar-check' },
        ].filter(Boolean);
      },
      tabOf(p){
        const tabs = this.tabs(p), asked = window.__app?.programTab || '';
        return tabs.some(t => t.k === asked) ? asked : tabs[0].k;
      },
      // A tab tapped while the search's answer stands in for the tabs is a
      // reader leaving the answer, so the box clears.
      setTab(k){ if (this.sfQ) this.sfClear(); window.__app?.goProgramTab?.(k); },
      // A tab's count, drawn on it as a badge: the open inquiries, the commits of
      // the last PROGRAM_RECENT_DAYS days among those read, the talk threads on
      // the charter. Nought or unread draws none, as the header's Waiting badge.
      tabCount(p, k){
        if (k === 'tasks') return this.tasksOf(p) || 0;
        if (k === 'changes') return p.watches.length && this.commitsOf(p).state === 'ok' ? this.recent(p) : 0;
        if (k === 'talk') return this.hasToken() && p.charter && this.notesOf(p).state === 'ok' ? this.notesOf(p).rows.length : 0;
        return 0;
      },
      // The one count whose window its tab does not say.
      tabCountTip(p, k){
        return k === 'changes' ? 'Commits in the last ' + PROGRAM_RECENT_DAYS + ' days, among the latest read from ' + this.plural(this.commitsOf(p).read, 'watched path') : null;
      },

      // ── The masthead ─────────────────────────────────────────────────────
      iconSrc(p){ return window.Programs.iconSrc(p); },
      toggleSwitcher(p, el){ window.__app?.toggleRepoMenu?.(p.repo, el, 'programs', { align: 'left' }); },
      switcherOpen(){ const s = window.__app; return !!(s?.repoMenuAt && s.menuKind === 'programs'); },
      openList(){ window.__app?.goProgram?.(''); },
      comparisonKey: '', comparisonPart: '',
      openComparison(p, tab = ''){ window.__app?.goProgram?.(p.name, tab); },
      comparisonMetrics(p){
        return [
          { key: 'watches', label: 'Paths', count: p.watches.length },
          { key: 'measures', label: 'Measures', count: p.measures.length },
          { key: 'reviewers', label: 'Reviewers', count: p.reviewers.length },
          { key: 'inquiries', label: 'Inquiries', count: this.tasksOf(p) },
        ];
      },
      comparisonIs(p, part){ return this.comparisonKey === p.key && this.comparisonPart === part; },
      compareMetric(p, part){
        if (part === 'inquiries') return this.openComparison(p, 'tasks');
        this.comparisonKey = this.comparisonIs(p, part) ? '' : p.key;
        this.comparisonPart = part;
      },

      // ── The Sessions program's search ────────────────────────────────────
      // Every lane runs at once and lands on its own, so an id answers before
      // the conversation index has loaded; the latest query wins and an answer
      // to an older one is dropped.
      searchable(p){ return !!p && p.repo === window.Programs.HOME && p.name === SESSION_SEARCH; },
      sfOn(p){ return this.searchable(p) && String(this.sfQ || '').trim().length >= 2; },
      sfBlank(q = ''){
        return { q, ran: false, busy: false, err: '', kind: 'text', find: '', older: false, reach: null, named: [], finds: [], hits: [], shown: 30 };
      },
      sfClear(){ this.sfQ = ''; this._sfRun++; this.sf = this.sfBlank(); },
      sfOlder(){ this.sf.older = !this.sf.older; return this.sfRun(true); },
      sfOpenSearch(){ if (this.sf.q) window.__app?.goSearch?.({ q: this.sf.q, mode: 'sessions' }); },
      async sfRun(force = false){
        const q = String(this.sfQ || '').trim();
        if (q.length < 2) { this._sfRun++; this.sf = this.sfBlank(); return; }
        if (!force && this.sf.q === q && (this.sf.ran || this.sf.busy)) return;
        const run = ++this._sfRun, live = () => run === this._sfRun;
        const ES = window.EstateSearch, registry = this.registry(), token = window.TOKEN || '';
        const k = window.Programs.queryKind(q);
        const older = this.sf.q === q && this.sf.older;
        this.sf = { ...this.sfBlank(q), busy: true, kind: k.kind, find: k.kind === 'id' ? '' : q, older };
        if (!this.hasToken() || !ES) { this.sf.busy = false; this.sf.ran = true; return; }
        this.sfSeatsRead(registry, token);
        const lanes = [];
        if (k.kind !== 'text') lanes.push((async () => {
          const [ids, commits] = await Promise.all([
            ES.sessionsById({ id: k.id, registry, token }).catch(() => []),
            k.sha && ES.commitSessions ? ES.commitSessions({ sha: k.sha, repos: this.sfRepos(), registry, token }).catch(() => []) : []]);
          if (!live()) return;
          const rows = (ids || []).map(s => ({ key: 's:' + s.id, id: s.id, day: s.day, icon: 'ph-chat-circle-text',
            label: s.title || s.id, sub: s.title ? s.id : '' }));
          for (const c of commits || []) if (c.session) rows.push({ key: 'c:' + c.repo + c.sha, id: c.session.id, day: c.session.day,
            icon: 'ph-git-commit', label: c.session.title || c.session.id,
            sub: c.repo.split('/').pop() + '@' + c.sha.slice(0, 7) + ' · ' + c.subject });
          this.sf.named = rows;
        })());
        if (k.kind !== 'id') lanes.push((async () => {
          if (!window.SessionIndex) await window.gh?.load?.('kits/session-index.js');
          if (!live()) return;
          const res = await ES.sessions({ q, registry, token, older });
          if (!live()) return;
          this.sf.reach = res.from ? { from: res.from, fromAll: res.fromAll || res.from } : null;
          if (!res.indexed) this.sf.err = 'No conversation index yet: session details only.';
          this.sf.hits = window.Programs.rankSessions(res.hits).map(h => ({ id: h.id, day: h.day || '', where: h.where || [],
            label: h.title || String(h.ask || '').replace(/\s+/g, ' ').slice(0, 100) || h.id }));
        })().catch(e => { if (live()) this.sf.err = 'Session search failed: ' + (e?.message || e); }));
        lanes.push(this.sfFindsList(registry, token).then(items => { if (live()) this.sf.finds = window.Programs.matchFinds(items, q); }));
        await Promise.all(lanes);
        if (live()) { this.sf.busy = false; this.sf.ran = true; }
      },
      // Every estate repository a commit may sit in, and the registry.
      sfRepos(){ return [...new Set([HUB, ...this.estateRepos(), this.registry()])]; },
      // The finds log, read once per registry; a failed read answers nothing
      // and is asked again by the next query.
      sfFindsList(registry, token){
        if (!FINDS.has(registry)) FINDS.set(registry, (async () => {
          const doc = JSON.parse((await new window.GH({ token, repo: registry, ref: 'main' }).get(FINDS_PATH)).text);
          return Array.isArray(doc?.items) ? doc.items : [];
        })().catch(() => { FINDS.delete(registry); return []; }));
        return FINDS.get(registry);
      },
      // Each program's standing session, by its short id, so a hit that is
      // one is named by its seat; read once, off the cache sessionsById holds.
      sfSeatsRead(registry, token){
        if (this._sfSeated || !window.EstateSearch?.sessionsById) return;
        this._sfSeated = true;
        for (const p of this.rows.filter(r => r.session))
          window.EstateSearch.sessionsById({ id: p.session, registry, token }).then(ids => {
            if (ids?.[0]?.id) this.sfSeats = { ...this.sfSeats, [ids[0].id]: p };
          }).catch(() => {});
      },
      sfSeat(id){ return this.sfSeats[id] || null; },
      sfHref(id, find){ return SESSION_PAGE + encodeURIComponent(id) + (find ? '&find=' + encodeURIComponent(find) : ''); },
      sfDay(day){
        const d = /^\d{4}-\d{2}-\d{2}$/.test(day || '') ? new Date(day + 'T12:00:00') : null;
        if (!d || isNaN(d)) return '';
        const same = d.getFullYear() === new Date().getFullYear();
        return d.toLocaleDateString('en-US', same ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
      },
      sfTally(){
        if (this.sf.busy) return 'Searching…';
        if (!this.sf.ran || !this.hasToken()) return '';
        const { named, finds, hits } = this.sf;
        if (!named.length && !finds.length && !hits.length) return 'Nothing found';
        return [hits.length && this.plural(hits.length, 'session'), finds.length && this.plural(finds.length, 'find')].filter(Boolean).join(' · ')
          || this.plural(named.length, 'session');
      },
      // Captured text as escaped HTML with the query's words marked.
      sfMark(text){
        const s = String(text || ''), terms = this.sf.q.toLowerCase().split(/\s+/).filter(Boolean).sort((a, b) => b.length - a.length);
        if (!terms.length) return window.esc(s);
        const re = new RegExp('(' + terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
        return s.split(re).map((part, i) => i % 2 ? '<mark class="bg-warning/30 text-inherit rounded-sm">' + window.esc(part) + '</mark>' : window.esc(part)).join('');
      },
      sfNote(md){ return inlineMd(md); },
      // The field a hit is quoted from: the first that has text other than
      // the name the row already shows.
      sfQuote(h){ return (h.where || []).find(w => w.text && w.text !== h.label) || null; },
      // Every kind of field that matched, as icons; a row whose only line is
      // "Said in the conversation" already says the one it would show.
      sfKinds(h){
        const ks = [...new Set((h.where || []).map(w => w.in))];
        return this.sfQuote(h) ? ks : ks.filter(k => k !== 'said');
      },
      sfKind(k){ return searchKinds[k] || searchKinds.other; },
      refresh(p){
        this.loadSources(true).then(() => { INQUIRIES.clear(); this.boards = {}; this._inquiriesFresh = true; if (p) this.inquiriesOf(p); if (this.page) this.loadPage(this.page, true); });
      },
      // A file's peek address: the hub at the revision its declaration was read
      // at, another repository at its own.
      peek(p, file){ return file ? (window.SourcePeek?.addr(p.repo, p.ref || 'main', file) || null) : null; },
      peekHref(p, file){ return window.RepoAddress?.github.blob(p.repo, p.ref || 'main', file) || ''; },

      // ── The views that display it ────────────────────────────────────────
      // In the shell's anchored menu, as the switcher lists the programs: a
      // row a view under its icon, each opening as openView does.
      toggleViews(p, el){
        window.__app?.toggleRepoMenu?.(p.repo, el, 'views', { align: 'left',
          extra: p.views.map(v => ({ key: 'view:' + v, label: this.viewLabel(v), icon: this.viewIcon(v), run: () => this.openView(v) })) });
      },
      viewsOpen(){ const s = window.__app; return !!(s?.repoMenuAt && s.menuKind === 'views'); },
      viewLabel(v){ return window.Programs.viewLabel(v); },
      viewIcon(v){ return window.Programs.viewIcon(v); },
      viewHref(v){
        const u = new URL(window.location.href); u.hash = ''; u.search = String(v);
        if (useRef() !== 'main') u.searchParams.set('use', useRef());
        return u.href;
      },
      // A Map tab opens in place; any other view by its address.
      openView(v){
        const q = new URLSearchParams(String(v).replace(/^\?/, ''));
        if (q.get('view') === 'map' && window.__app?.goMap) return window.__app.goMap(q.get('tab') || undefined);
        window.location.href = this.viewHref(v);
      },

      loadPage(p, force = false){
        // A tab opened in the background reads nothing until it is shown: the
        // page's reads (charter, watched paths, areas, notes, measures) run on
        // the first visibilitychange that leaves the tab visible, for the page
        // selected then.
        if (whenShown(this, 'page', () => { const now = this.page; if (now) this.loadPage(now, force); })) return;
        // An address naming a figure tab arrives before the declarations are
        // read, so the shell dropped it; take it now that the figure is known.
        // Outside the effect, so the effect neither reads nor writes the tab.
        const asked = ASKED_TAB, askedItem = ASKED_ITEM;
        if (asked && p.figures?.some(f => f.key === asked)) {
          ASKED_TAB = '';
          ASKED_ITEM = '';
          queueMicrotask(() => { if (!window.__app?.programTab) window.__app?.goProgramTab?.(asked, askedItem); });
        }
        this.loadCharter(p, force);
        this.loadBrief(p, force);
        this.loadCommits(p, force);
        this.loadNotes(p, force);
        this.loadProgress(force);
        this.loadMeasures(p, force);
        this.loadPanels(p, force);
        // Waits on the charter, whose write re-runs the page's effect.
        this.loadActivity(p, force);
      },

      // ── The charter ──────────────────────────────────────────────────────
      // Its Plots table, read once a
      // program: each row's plot, its `area` here, and what it
      // covers as inline Markdown, its links resolved from the charter's folder
      // to the file on GitHub. A charter without the table gives its first
      // paragraph instead.
      // A link to a file of the repository carries its path as data-doc, so
      // the card's file line and the sentence can mark each other.
      charterMd(p, s, plain){
        return inlineMd(s, h => {
          const u = new URL(h, 'https://repo/' + p.charter);
          return window.RepoAddress.github.blob(p.repo, p.ref || 'main', decodeURIComponent(u.pathname.slice(1))) + u.hash;
        }, (a, h) => { const path = window.Programs.repoPath(p.charter, h); if (path) a.dataset.doc = path; }, plain);
      },
      charterKey(p){ return p.repo + '@' + (p.ref || 'main') + ':' + p.charter; },
      charterOf(p){ return this.charters[p.key] || { state: p.charter ? 'loading' : 'none', head: [], areas: [], lead: '', sections: [], measureRows: {} }; },
      async loadCharter(p, force = false, job){
        if (!p.charter) return;
        // Read once a program, a failure included: the page's effect re-runs
        // on every write here, so a retry on error would read without end.
        // Refresh (force) reads again.
        if (!force && this.charters[p.key]) return;
        if (job !== IN_JOB) return asJob('Program: charter', force ? 'tap' : 'arrival', () => this.loadCharter(p, force, IN_JOB));
        this.charters[p.key] = { state: 'loading', head: [], areas: [], lead: '', measureRows: {} };
        try {
          const text = await charterText(p, force);
          await loadMarked().catch(() => {});
          const t = mdSectionTable(text, 'Plots'), mt = mdSectionTable(text, 'Measures');
          const col = (name, d) => { const i = (mt?.head || []).findIndex(h => h.toLowerCase() === name); return i < 0 ? d : i; };
          const mi = col('measure', 1), wi = col('working means', 2);
          const areas = plotRows(t).map(([area, covers = ''], i) => {
            // A Measures row belongs to the area its first cell names exactly,
            // so a table keyed by process (Organization's) gives none; its
            // measure is the declared one whose file the Measure cell names.
            const row = (mt?.rows || []).find(r => r[0] === area);
            const addr = row ? p.measures.find(m => { const at = window.RepoAddress?.parse(m); return !!at?.path && namesPath(row[mi], at.path); }) || '' : '';
            const docs = [];
            for (const l of window.Programs.mdLinks(covers)) {
              const path = window.Programs.repoPath(p.charter, l.href);
              if (path && !docs.some(d => d.path === path)) docs.push({ path, dir: path.endsWith('/'), name: docName(path), icon: docIcon(path) });
            }
            const html = this.charterMd(p, area);
            return { key: area, n: i + 1, label: textOf(html), area: html, covers: this.charterMd(p, covers, true), docs,
              measure: row ? { addr, cell: addr ? '' : this.charterMd(p, row[mi] || ''), means: this.charterMd(p, row[wi] || '') } : null };
          });
          const measureRows = {};
          for (const m of p.measures) {
            const at = window.RepoAddress?.parse(m);
            const row = at?.path ? (mt?.rows || []).find(r => namesPath(r[mi], at.path)) : null;
            if (row) measureRows[m] = {
              area: mi > 0 ? textOf(this.charterMd(p, row[0] || '')) : '',
              means: this.charterMd(p, row[wi] || ''),
            };
          }
          this.charters[p.key] = { state: 'ok', head: (t?.head || []).slice(0, 2), areas, measureRows,
            lead: areas.length ? '' : this.charterMd(p, mdLead(text)), sections: charterSections(text) };
        } catch (e) {
          this.charters[p.key] = { state: 'error', head: [], areas: [], lead: '', measureRows: {}, err: String(e?.message || e) };
        }
      },
      // ── The brief ────────────────────────────────────────────────────────
      // brief.json in the program's folder: its mission, a line a plot and
      // its reading, written for display. The mission leads the Plots tab,
      // each line sits under its tile's name, and the whole shows in place of
      // the tiles as the Map's Purpose shows, copied as Markdown from the data.
      // A program without the file shows the tab as it was. Read once a
      // program, a failure included, as the charter is.
      briefOf(p){ return this.briefs[p.key] || { state: p.path ? 'loading' : 'none', brief: null }; },
      async loadBrief(p, force = false, job){
        if (!p.path) return;
        if (!force && this.briefs[p.key]) return;
        if (job !== IN_JOB) return asJob('Program: brief', force ? 'tap' : 'arrival', () => this.loadBrief(p, force, IN_JOB));
        this.briefs[p.key] = { state: 'loading', brief: null };
        try {
          const text = (await new window.GH({ token: window.TOKEN, repo: p.repo, ref: p.ref || 'main' }).get(p.path + '/brief.json')).text;
          this.briefs[p.key] = { state: 'ok', brief: window.Programs.brief(JSON.parse(text)) };
        } catch (e) {
          this.briefs[p.key] = e?.status === 404 ? { state: 'none', brief: null } : { state: 'error', brief: null, err: String(e?.message || e) };
        }
      },
      briefLine(p, a){ return this.briefOf(p).brief?.plots[a.label] || ''; },
      briefShown(p){ return !!(this.briefOn && this.briefOf(p).brief); },
      briefNames(p){ return this.charterOf(p).areas.map(a => a.label); },
      briefPlotsOf(p){
        return window.Programs.briefPlots(this.briefOf(p).brief, this.briefNames(p))
          .map(x => ({ ...x, icon: window.Programs.areaIcon(p, x.name, (p.areas || []).find(d => d.name === x.name)) }));
      },
      // A row naming no repository is the program's own, at its revision.
      briefUrl(p, r){ return window.RepoAddress.github.blob(r.repo || p.repo, r.repo && r.repo !== p.repo ? 'main' : p.ref || 'main', r.path); },
      briefMd(p){ return window.Programs.briefMd(p.label, this.briefOf(p).brief, this.briefNames(p), r => this.briefUrl(p, r)); },
      copyBrief(p){ this.copy(this.briefMd(p), 'brief'); },
      // The charter, or a file an area links, in the house deck, read by the
      // shared reader (viewer.js) as the Files view's deck reads a file, its
      // header linking the file on GitHub. Without the deck kit, the file on
      // GitHub.
      openCharter(p){ return p?.charter ? this.openFile(p, p.charter, p.label) : undefined; },
      async openFile(p, path, title){
        if (!p || !path) return;
        const href = window.RepoAddress.github.blob(p.repo, p.ref || 'main', path);
        if (!window.swipeDeck && window.gh?.load) { try { await window.gh.load('kits/swipe-deck.js'); } catch { /* fall through */ } }
        if (!window.swipeDeck) { window.open(href, '_blank', 'noopener'); return; }
        this._deck?.close?.();
        const parent = window.swipeDeck.top?.() || null, name = title || path.split('/').pop();
        const opts = {
          count: 1, start: 0, title: name, subtitle: [p.repo.split('/').pop(), path].join(' · '),
          icon: 'ph-file-text', link: { href, icon: 'ph-github-logo', title: 'Open ' + path + ' on GitHub' },
          index: () => ({ title: name, subtitle: path, icon: 'ph-file-text' }),
          render: (i, slide) => this.mountFile(p, path, slide),
          release: (i, slide) => { slide.replaceChildren(); },
          slideScroll: false, innerClass: 'h-full w-full min-w-0', immersive: true,
          onClose: () => { this._deck = null; },
        };
        this._deck = parent ? window.swipeDeck.drill(parent, opts) : window.swipeDeck.open(opts);
      },
      // ── An idea board, in a takeover over the program ────────────────────
      // The board the shell's address names (&board= for its file, &pick= for a
      // pick call that names one) opens in a takeover over this page, so closing
      // it returns here; on a wide screen the deck's dock toggle keeps this page
      // beside it. The board is alpineComponents/idea-board.js, the component
      // pages/idea-board.html hosts in its own window, loaded on first use.
      // Closing drops the address, as the branch takeover's &detail= is dropped.
      async syncBoard(){
        const s = window.__app, pick = s?.programPick || '', board = pick ? '' : (s?.programBoard || '');
        const want = pick ? 'pick ' + pick : board ? 'board ' + board : '';
        if (want === (this._boardKey || '')) return;
        this._boardKey = want;
        const old = this._boardDeck; this._boardDeck = null; this._boardTok = null; old?.close?.();
        if (!want) return;
        try {
          if (!window.swipeDeck) await window.gh.load('kits/swipe-deck.js');
          if (!window.IdeaBoard) await window.gh.load('alpineComponents/idea-board.js');
        } catch { return; }
        if (want !== this._boardKey || !window.swipeDeck) return;   // superseded while loading
        const addr = pick || board, page = '../pages/idea-board.html#' + (pick ? 'user-call=' : 'gh=') + addr;
        // A token rather than the deck: read back through Alpine, the stored deck is a
        // proxy of itself and never equal to the handle open() returned.
        const tok = Symbol(want);
        this._boardTok = tok;
        this._boardDeck = window.swipeDeck.open({
          count: 1, start: 0, title: 'Idea board', subtitle: addr.split(':').pop(), icon: 'ph-squares-four',
          link: { href: page, icon: 'ph-arrow-square-out', title: 'Open the board on its own page' },
          index: () => ({ title: 'Idea board', subtitle: addr, icon: 'ph-squares-four' }),
          render: (i, slide) => this.mountBoard(slide, { board, pick }),
          release: (i, slide) => { slide.replaceChildren(); },
          slideScroll: false, innerClass: 'h-full w-full min-w-0',
          onClose: () => {
            if (this._boardTok !== tok) return;
            this._boardDeck = null; this._boardKey = ''; this._boardTok = null;
            window.__app?.setProgramBoard?.('', '');
          },
        });
      },
      mountBoard(slide, { board, pick }){
        const el = document.createElement('div');
        el.className = 'h-full w-full min-w-0';
        const key = '__ideaBoardCfg' + (++BOARD_MOUNTS);
        window[key] = {
          framed: true, demo: null,
          param: k => (k === 'gh' ? board : k === 'user-call' ? pick : ''),
          loaded: B => { this._boardDeck?.setTitle?.(B.title || 'Idea board'); this._boardDeck?.setSubtitle?.(B.subject || ''); },
        };
        el.setAttribute('x-data', 'ideaBoard(window.' + key + ')');
        slide.append(el);
        window.Alpine.initTree(el);
      },
      treeHref(p, path){ return window.RepoAddress?.github.tree(p.repo, p.ref || 'main', path.replace(/\/+$/, '')) || ''; },
      mountFile(p, path, slide){
        const el = document.createElement('div');
        el.className = 'flex flex-col h-full w-full min-w-0 overflow-hidden';
        el.setAttribute('x-data', "viewer({ bindStore: false, fill: true, identify: false, defaultMode: (f) => window.ViewRegistry.READ_MODE(f) })");
        el.dataset.programFile = path;
        slide.append(el);
        window.Alpine.initTree(el);
        // The charter's bytes are the Areas tab's; any other file is read here.
        const repo = p.repo, ref = p.ref || 'main', key = path === p.charter ? this.charterKey(p) : '';
        (async () => {
          try {
            let text;
            if (key) text = await charterText(p);
            else text = (await new window.GH({ token: window.TOKEN, repo, ref }).get(path)).text;
            if (el.isConnected) await el.__viewer?.show(path, text, { repo, ref });
          } catch (e) {
            if (!el.isConnected) return;
            el.remove();
            const note = document.createElement('p');
            note.className = 'text-base text-base-content/60 text-center py-16';
            note.textContent = 'Could not load it: ' + (e?.message || e);
            slide.append(note);
          }
        })();
      },

      // ── The inquiries ───────────────────────────────────────────────────
      // The inquiry store's open and draft records whose program: is the
      // program's name, read once per store and kept outside the render that
      // asked. null while unread or unreadable, or without a token (the store
      // is private), so a missing store reads as no tab rather than an empty one.
      inquiriesOf(p){
        if (!p || !this.hasToken()) return null;
        const key = this.registry();
        if (!(key in this.boards) && !whenShown(this, 'inquiries', () => { this.boards = { ...this.boards }; })) {
          const fresh = !!this._inquiriesFresh;
          this._inquiriesFresh = false;
          if (!INQUIRIES.has(key)) INQUIRIES.set(key, asJob('Program: inquiries', fresh ? 'tap' : 'arrival', () => window.Programs.readInquiries(key, window.TOKEN, fresh)));
          queueMicrotask(async () => {
            const got = await INQUIRIES.get(key);
            if (!(key in this.boards)) this.boards[key] = got;
          });
        }
        return this.boards[key] || null;
      },
      tasksOf(p){
        const b = this.inquiriesOf(p);
        return b ? (b.byProgram?.[p.name]?.length || 0) : null;
      },
      taskRows(p){
        const order = { open: 0, draft: 1 };
        return [...(this.inquiriesOf(p)?.byProgram?.[p.name] || [])].sort((x, y) => order[x.status] - order[y.status]);
      },
      taskMark(t){
        return t.status === 'open' ? { cls: 'ph-circle-half text-primary', label: 'Open' }
          : { cls: 'ph-circle text-base-content/30', label: 'Draft' };
      },
      // The Inquiries view, where every program's records are listed.
      inquiriesUrl(){ return '?view=inquiries'; },

      // ── The changes ──────────────────────────────────────────────────────
      // The latest commits to touch each watched path, five a path, joined by
      // sha, newest first, each path read in its own repository (the
      // declaration's revision for the declaring one, main for another).
      // Signed out, the first PROGRAM_PUBLIC_PATHS paths only: an
      // unauthenticated reader has 60 API calls an hour, and Sessions
      // watches nearly thirty paths.
      commitsOf(p){ return this.commits[p.key] || { state: 'loading', rows: [], read: p.watches.length }; },
      // Over every commit read, not the PROGRAM_COMMITS the tab lists, which
      // a busy fortnight runs past.
      recent(p){
        const since = Date.now() - PROGRAM_RECENT_DAYS * 864e5, c = this.commitsOf(p);
        return (c.all || c.rows).filter(x => Date.parse(x.date) >= since).length;
      },
      async loadCommits(p, force = false, job){
        const authed = this.hasToken(), prior = this.commits[p.key];
        if (!p.watches.length) return;
        if (!force && prior && prior.authed === authed) return;
        if (job !== IN_JOB) return asJob('Program: path history', force ? 'tap' : 'arrival', () => this.loadCommits(p, force, IN_JOB));
        const paths = authed ? p.watches : p.watches.slice(0, PROGRAM_PUBLIC_PATHS);
        this.commits[p.key] = { state: 'loading', authed, rows: [], read: paths.length };
        const bySha = new Map();
        let failed = 0, err = '';
        // Each repository's watched paths through one kept read (pathReads).
        const byRepo = new Map();
        for (const w of paths) (byRepo.get(w.repo) || byRepo.set(w.repo, []).get(w.repo)).push(w.path);
        await Promise.all([...byRepo].map(async ([repo, files]) => {
          const ref = repo === p.repo ? p.ref || 'main' : 'main';
          const gh = new window.GH({ token: authed ? window.TOKEN : '', repo, ref });
          const got = await window.Programs.pathReads({
            key: 'watch:' + repo + '@' + ref, paths: files, store: keptPaths(),
            head: () => headOf(gh, ref, force), changed: (a, b) => changedFiles(gh, a, b),
            read: async f => {
              const list = await gh.req('commits?sha=' + encodeURIComponent(ref) + '&path='
                + encodeURIComponent(f.replace(/\/+$/, '')) + '&per_page=5');
              return (Array.isArray(list) ? list : []).filter(c => c?.sha).map(c => ({ sha: c.sha,
                date: String(c.commit?.committer?.date || c.commit?.author?.date || ''),
                subject: String(c.commit?.message || '').split('\n')[0], url: c.html_url || '' }));
            },
          });
          failed += got.failed; err ||= got.err;
          for (const [f, list] of got.rows) for (const c of list) {
            const row = bySha.get(c.sha);
            if (row) { row.paths.push(f); continue; }
            bySha.set(c.sha, { sha: c.sha, short: c.sha.slice(0, 7), date: c.date, day: c.date.slice(0, 10), paths: [f],
              subject: c.subject, url: c.url || window.RepoAddress.github.commit(repo, c.sha) });
          }
        }));
        if (this.commits[p.key]?.authed !== authed) return;
        const all = [...bySha.values()].sort((a, b) => b.date.localeCompare(a.date));
        this.commits[p.key] = failed === paths.length
          ? { state: 'error', authed, rows: [], read: paths.length, err }
          : { state: 'ok', authed, rows: all.slice(0, PROGRAM_COMMITS), all, read: paths.length };
      },

      // ── The areas ────────────────────────────────────────────────────────
      // What moved in each area: the commits over its heat grid's four weeks
      // to each file or folder an area's Covers cell links, one read a path
      // (a page of a hundred at a time, while a page comes back full), joined
      // by sha. Read for the areas rather than taken from the Changes tab's,
      // which hold five commits a watched path: a busy file runs past five in
      // a day, and an area links files the program does not watch, or one
      // file inside a watched folder. Signed out, the first
      // PROGRAM_PUBLIC_PATHS paths in the charter's order.
      activityOf(p){ return this.activity[p.key] || { state: 'loading', commits: [], read: [], total: 0 }; },
      async loadActivity(p, force = false, job){
        const c = this.charters[p.key], authed = this.hasToken(), prior = this.activity[p.key];
        if (c?.state !== 'ok') return;
        if (!force && prior && prior.authed === authed) return;
        if (job !== IN_JOB) return asJob('Program: area activity', force ? 'tap' : 'arrival', () => this.loadActivity(p, force, IN_JOB));
        const all = [...new Set(c.areas.flatMap(a => a.docs.map(d => d.path)))];
        const paths = authed ? all : all.slice(0, PROGRAM_PUBLIC_PATHS);
        this.activity[p.key] = { state: all.length ? 'loading' : 'ok', authed, commits: [], read: paths, total: all.length };
        if (!all.length) return;
        const since = window.Programs.heatStart(Date.now(), PROGRAM_HEAT_WEEKS).toISOString();
        const ref = p.ref || 'main';
        const gh = new window.GH({ token: authed ? window.TOKEN : '', repo: p.repo, ref });
        const bySha = new Map();
        // Through one kept read (pathReads): an open at the kept head reads
        // no path; past it, only the paths a compare names.
        const got = await window.Programs.pathReads({
          key: 'heat:' + p.repo + '@' + ref, paths, store: keptPaths(),
          head: () => headOf(gh, ref, force), changed: (a, b) => changedFiles(gh, a, b),
          read: async f => {
            const out = [];
            for (let page = 1; page <= PROGRAM_HEAT_PAGES; page++) {
              const list = await gh.req('commits?sha=' + encodeURIComponent(ref) + '&path='
                + encodeURIComponent(f.replace(/\/+$/, '')) + '&since=' + encodeURIComponent(since) + '&per_page=100' + (page > 1 ? '&page=' + page : ''));
              const rows = Array.isArray(list) ? list : [];
              for (const x of rows) if (x?.sha) out.push({ sha: x.sha,
                date: String(x.commit?.committer?.date || x.commit?.author?.date || ''),
                subject: String(x.commit?.message || '').split('\n')[0] });
              if (rows.length < 100) break;
            }
            return out;
          },
        });
        const failed = got.failed, err = got.err;
        for (const [f, list] of got.rows) for (const x of list) {
          const row = bySha.get(x.sha);
          if (row) { if (!row.paths.includes(f)) row.paths.push(f); continue; }
          bySha.set(x.sha, { sha: x.sha, short: x.sha.slice(0, 7), paths: [f], date: x.date, subject: x.subject });
        }
        if (this.activity[p.key]?.authed !== authed) return;
        this.activity[p.key] = failed === paths.length
          ? { state: 'error', authed, commits: [], read: paths, total: all.length, err }
          : { state: 'ok', authed, commits: [...bySha.values()], read: paths, total: all.length };
      },
      // Where an area's activity stands: 'none' where it links no file,
      // 'unread' where a file it links was not read (signed out, past the
      // limit) or the reads failed, so an unread area never reads as a quiet
      // one, else 'loading' or 'ok'.
      areaState(p, a){
        const act = this.activityOf(p);
        if (!a.docs.length) return 'none';
        if (act.state === 'loading') return 'loading';
        return act.state === 'ok' && a.docs.every(d => act.read.includes(d.path)) ? 'ok' : 'unread';
      },
      // Its heat grid's days, null unless they were read; kept by the commits
      // read and the day, so a render draws the grid without counting again.
      areaDays(p, a){
        if (this.areaState(p, a) !== 'ok') return null;
        const raw = window.Alpine?.raw ? window.Alpine.raw(this.activityOf(p).commits) : this.activityOf(p).commits;
        const now = Date.now(), key = a.key + '|' + new Date(now).toDateString();
        let at = HEATS.get(raw);
        if (!at) HEATS.set(raw, at = new Map());
        if (!at.has(key)) at.set(key, window.Programs.heatDays(raw, a.docs.map(d => d.path), now, PROGRAM_HEAT_WEEKS));
        return at.get(key);
      },
      // The grid as a tile draws it: its days, or as many blank ones while
      // they are read or where they were not, and its span and count as the
      // title-tip says them.
      heatOf(p, a){
        const state = this.areaState(p, a), g = this.areaDays(p, a);
        const t = new Date(), first = window.Programs.heatStart(t.getTime(), PROGRAM_HEAT_WEEKS);
        const fmt = (d, mon) => mon ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : String(d.getDate());
        const span = fmt(first, true) + ' → ' + fmt(t, t.getMonth() !== first.getMonth());
        const days = g ? g.days : Array.from({ length: 7 * PROGRAM_HEAT_WEEKS }, (_, i) => ({ day: 'x' + i, n: 0, commits: [] }));
        return { state, days, count: g ? g.count : null,
          tip: span + ' · ' + (g ? this.plural(g.count, 'commit') : state === 'loading' ? 'reading' : 'not read') };
      },
      // A day's shade: the program's colour in four steps by its commits, a
      // faint neutral for none, and nothing for a day still to come.
      heatFill(d, state){
        if (d.future) return 'transparent';
        const n = state === 'ok' ? d.n : 0;
        if (!n) return 'color-mix(in oklab, var(--color-base-content) 9%, var(--color-base-100))';
        const pct = n >= 8 ? 100 : n >= 4 ? 78 : n >= 2 ? 55 : 32;
        return 'color-mix(in oklab, var(--program) ' + pct + '%, var(--color-base-100))';
      },
      dayOpenIn(a){ return !!this.chartTip?.key?.startsWith('d:' + a.key + ':'); },
      openDay(a, d, el){
        window.TitleTip?.close?.();
        this.toggleChartTip('d:' + a.key + ':' + d.day, el, this.dayTip(d));
      },
      dayTip(d){
        const at = new Date(d.day + 'T12:00:00');
        return { title: at.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
          sub: this.plural(d.n, 'commit'), rows: d.commits.map(c => ({ label: c.subject, n: c.short })) };
      },
      // A program's name and an area's name are written by the owner or a
      // session, unrecorded which; the tip names the kind and the source
      // (kits/authored-tip.js).
      authoredTip(kind, o){ return window.AuthoredTip ? window.AuthoredTip.tip(kind, o) : { lead: '', icon: '', text: '' }; },
      programTip(p){
        return this.authoredTip('program', { what: 'name', source: (p?.repo ? p.repo + ' ' : '') + '.web-tools.json programs' });
      },
      // An area's name is the charter's (its Plots table), else the
      // declaration's (programs[].areas). Its kind is docs/subjects.csv's
      // program-area row, read through kits/authored-tip.js.
      areaTip(p, a){
        const t = this.authoredTip('program-area', { what: 'name', source: p?.charter || ((p?.repo ? p.repo + ' ' : '') + '.web-tools.json programs[].areas') });
        return { ...t, text: (a?.label || '') + ' · ' + t.text };
      },
      // A label a narrow tile cut short carries itself whole as a title-tip;
      // one that fits carries none. Measured after the frame that draws it.
      fitTip(el, text){
        requestAnimationFrame(() => {
          if (!el.isConnected) return;
          if (text && el.scrollWidth > el.clientWidth + 1) el.setAttribute('data-title-tip', text);
          else el.removeAttribute('data-title-tip');
        });
      },
      // The program's own colour, from its drawn mark, for the marks that
      // say which program this is; the theme's primary for a glyph.
      programColor(p){ return window.Programs.color(p) || 'var(--color-primary)'; },

      // ── The tiles ────────────────────────────────────────────────────────
      // A tile an area of the charter, in the charter's order: its
      // declaration's panels, or, for an area the manifest does not declare,
      // its measure where the charter names one. A measure panel needs a
      // Measures row, and a views panel a view. Its chips are the files the
      // area links less those a panel's head already names (a registry, or a
      // measure file of the program's repository); its commits still count
      // them all.
      tilesOf(p){
        const tiles = this.charterOf(p).areas.map(a => {
          const decl = (p.areas || []).find(d => d.name === a.label) || null;
          // Groups panels that follow one another share one row of chips,
          // drawn as one panel of parts.
          const runs = [];
          for (const pn of (decl ? decl.panels : [{ kind: 'measure', sig: 'measure' }])) {
            const last = runs[runs.length - 1];
            if (pn.kind === 'groups' && last?.kind === 'groups') last.parts.push(pn);
            else runs.push(pn.kind === 'groups' ? { ...pn, parts: [pn] } : pn);
          }
          const panels = runs
            .filter(pn => (pn.kind !== 'measure' || a.measure) && (pn.kind !== 'views' || this.viewsOf(p, a, pn).length))
            .map(pn => ({ ...pn, w: window.Programs.panelWeight(pn, a, pn.source === 'research' ? this.galleryOf(p, pn).total : 0) }));
          const at = a.measure?.addr ? window.RepoAddress?.parse(a.measure.addr) : null;
          const named = new Set(panels.flatMap(pn => pn.kind === 'measure' ? [at?.repo === p.repo ? at.path : ''] : pn.parts ? pn.parts.map(q => q.registry) : [pn.registry]).filter(Boolean));
          return { a, panels, icon: window.Programs.areaIcon(p, a.label, decl), want: window.Programs.tileWant(panels),
            chips: a.docs.filter(d => !named.has(d.path)),
            grows: panels.some(pn => pn.kind !== 'views') };
        });
        // Two columns or fewer, as on a phone, every tile takes one, so
        // they stand side by side however much they asked for.
        if (this.areaCols <= 2) return tiles.map(t => ({ ...t, span: 1 }));
        return window.Programs.tileSpans(tiles.map(t => t.want), this.areaCols, tiles.map(t => t.grows))
          .map(s => ({ ...tiles[s.i], span: s.span }));
      },
      // The columns follow the grid's own width, so a split pane packs as a
      // narrow one does; a hidden tab (width 0) keeps what it had.
      watchTiles(el){
        tilesRO?.disconnect();
        tilesRO = null;
        const fit = () => { const w = el.clientWidth, n = window.Programs.tileCols(w); if (w && n !== this.areaCols) this.areaCols = n; };
        fit();
        if (window.ResizeObserver) { tilesRO = new ResizeObserver(fit); tilesRO.observe(el); }
      },
      // Whether the tiles pack by height: wherever their heights can be
      // watched, so a page without ResizeObserver keeps plain rows.
      packs(){ return !!window.ResizeObserver; },
      // A tile spans as many pixel rows as it is tall, and one gap more, set
      // on the element rather than in state, so a render never writes it.
      watchTile(el){
        if (!window.ResizeObserver) return;
        // The span is written a frame later, not during delivery: it resizes
        // the grid and the Plots tab above it, both observed (watchTiles,
        // watchRail) and shallower than the tile, so a write here left their
        // notifications undelivered, which the browser reports as
        // `ResizeObserver loop completed with undelivered notifications`.
        // A span never changes the tile's own height (items-start), so the
        // deferral cannot ping-pong.
        heightsRO ||= new ResizeObserver(entries => {
          for (const e of entries) {
            const t = e.target;
            if (!t.isConnected) { heightsRO.unobserve(t); continue; }
            spanQueue.set(t, e.borderBoxSize?.[0]?.blockSize ?? t.getBoundingClientRect().height);
          }
          spanFrame ||= requestAnimationFrame(() => {
            spanFrame = 0;
            for (const [t, h] of spanQueue) {
              if (!t.isConnected) continue;
              const gap = parseFloat(getComputedStyle(t.parentElement).columnGap) || 0;
              const span = 'span ' + Math.max(1, Math.ceil(h + gap));
              if (t.style.gridRowEnd !== span) t.style.gridRowEnd = span;
            }
            spanQueue.clear();
          });
        });
        heightsRO.observe(el);
      },
      // A views panel's views: those it names, else the program's view of the
      // area's own name.
      viewsOf(p, a, pn){ return pn.views?.length ? pn.views : (p.views || []).filter(v => this.viewLabel(v) === a.label); },
      fileName(path){ return String(path || '').split('/').pop(); },
      // A registry by its file's name, or its folder's where the name says
      // nothing alone, as skills/manifest.csv does.
      regName(path){
        const s = String(path || '').split('/'), base = s.pop().replace(/\.csv$/, '');
        return /^(manifest|index|readme)$/i.test(base) && s.length ? s.pop() : base;
      },
      // A panel's count: its rows, and the registry's where it counts some.
      countOf(x){ return x?.state === 'ok' ? x.total.toLocaleString() + (x.of > x.total ? ' of ' + x.of.toLocaleString() : '') : ''; },
      coversTip(a){ return { title: a.label, html: a.covers }; },
      meansTip(a){ return { title: a.measure?.addr ? 'Working means' : 'No measure yet', notes: [textOf(a.measure?.means || '')].filter(Boolean) }; },
      openRepos(){ window.__app?.goRepos?.(); },
      // An item holds the repository's name, not a function: Alpine calls a
      // function an expression returns, so x-show on one would open it.
      openRepoOf(repo){ if (repo) window.__app?.openPinned?.(repo); },

      // A panel's registry: a committed CSV of the program's repository at its
      // revision, read once a reader. Signed in through the API; signed out
      // from raw.githubusercontent, which spends none of the 60 anonymous
      // calls an hour the commit reads need, and where a private file 404s.
      regTarget(p, path, repo = ''){
        const targetRepo = repo || p.repo;
        const ref = repo && repo !== p.repo ? 'main' : (p.ref || 'main');
        return { repo: targetRepo, ref, path };
      },
      regKey(p, path, repo = ''){ const t = this.regTarget(p, path, repo); return t.repo + '@' + t.ref + ':' + path; },
      regOf(p, path, repo = ''){ return this.registries[this.regKey(p, path, repo)] || { state: 'loading', rows: [] }; },
      loadPanels(p, force = false){
        const seen = new Set();
        for (const d of (p.areas || [])) for (const pn of d.panels) if (pn.registry) {
          const k = (pn.repo || '') + '|' + pn.registry;
          if (!seen.has(k)) { seen.add(k); this.readRegistry(p, pn.registry, force, pn.repo || ''); }
        }
        // The diagram kit loads with the first figure; figKit redraws once it has.
        if (p.figures?.length && !window.Diagram) window.gh?.load?.('kits/diagram.js').then(() => { this.figKit = true; }).catch(() => {});
        if (p.figures?.some(f => f.layout) && !window.FigureLanes) window.gh?.load?.('kits/figure-lanes.js').then(() => { this.figKit = true; }).catch(() => {});
        for (const f of (p.figures || [])) for (const path of [f.nodes, f.edges])
          if (!seen.has('|' + path)) { seen.add('|' + path); this.readRegistry(p, path, force); }
      },
      // ── A figure tab ─────────────────────────────────────────────────────
      figState(p, f){
        const states = [this.regOf(p, f.nodes).state, this.regOf(p, f.edges).state];
        return states.find(s => s !== 'ok') || 'ok';
      },
      figFlow(p, f){
        const owners = Object.fromEntries((this.rows || []).map(r => [r.name, r.label]));
        return window.Programs.flowOf(this.regOf(p, f.nodes).rows, this.regOf(p, f.edges).rows, owners, p.name, f.bands);
      },
      // The figure's lanes layout, when the kit has loaded and its rows carry
      // what the layout reads; '' draws the flow.
      figLanes(p, f){
        if (!f?.layout || (!this.figKit && !window.FigureLanes) || !window.FigureLanes || this.figState(p, f) !== 'ok') return '';
        return window.FigureLanes.usable(f.layout, this.regOf(p, f.nodes).rows) ? f.layout : '';
      },
      figDecl(f){ return f.layout === 'lanes' ? f.lanes : f.layout === 'stages' ? f.stages : null; },
      // Link chips to the program's other figures that share a job.
      figLinks(p, f){
        const L = window.FigureLanes, side = g => ({ key: g.key, label: g.label, layout: this.figLanes(p, g), rows: this.regOf(p, g.nodes).rows });
        const out = new Map();
        if (!L || !this.figLanes(p, f)) return out;
        for (const g of (p.figures || [])) if (g.key !== f.key && this.figLanes(p, g)) for (const [k, v] of L.crossLinks(side(f), side(g))) if (!out.has(k)) out.set(k, v);
        return out;
      },
      // A link chip's tap: the other figure's tab, its item picked. Claimed in
      // the capture phase so linked-swiper does not pick the box under it.
      figLink(e, p){
        // A lane's icon in the compact form names the lane in its caption; a
        // tile or a box takes the caption back.
        const ln = e.target?.closest?.('[data-lane-pick]');
        if (ln) { e.preventDefault(); e.stopPropagation(); this.figLane = this.figLane === ln.dataset.lanePick ? '' : ln.dataset.lanePick; return; }
        // After the tap is done: clearing it here would redraw the figure before
        // linked-swiper's handler reads the tapped tile, which would then be gone.
        if (this.figLane && e.target?.closest?.('[data-node]')) setTimeout(() => { this.figLane = ''; }, 0);
        const a = e.target?.closest?.('[data-fig-link]');
        if (!a || !a.dataset.figLink) return;
        e.preventDefault(); e.stopPropagation();
        const item = a.dataset.figItem || '';
        this.figSel = item;
        window.__app?.goProgramTab?.(a.dataset.figLink, item);
      },
      figList(p, f){
        if (this.figState(p, f) !== 'ok') return { groups: [], items: [] };
        const layout = this.figLanes(p, f);
        if (layout) {
          const items = window.FigureLanes.order(layout, this.regOf(p, f.nodes).rows, this.regOf(p, f.edges).rows, this.figDecl(f))
            // A stage's name is too long for the card's head row, where a lane's letter already places it.
            .map(x => ({ id: x.id, label: (x.letter ? x.letter + '. ' : '') + x.label, bandLabel: layout === 'stages' ? '' : x.group, band: x.group, depth: 0, tone: 'plain', sub: '' }));
          const groups = [];
          for (const it of items) { const g = groups[groups.length - 1]; if (g && g.key === it.band) g.items.push(it); else groups.push({ key: it.band, label: it.band, items: [it] }); }
          return { groups, items };
        }
        const owners = Object.fromEntries((this.rows || []).map(r => [r.name, r.label]));
        return window.Programs.figureList(this.regOf(p, f.nodes).rows, this.regOf(p, f.edges).rows, owners, p.name, f.bands);
      },
      figSvg(p, f){
        const layout = this.figLanes(p, f);
        if (layout) {
          const L = window.FigureLanes, rows = this.regOf(p, f.nodes).rows, edges = this.regOf(p, f.edges).rows, o = { sel: this.figSel, lane: this.figLane, links: this.figLinks(p, f) };
          if (layout === 'lanes') { const m = L.jobs(rows, edges, f.lanes); return '<div class="flex flex-col gap-4 min-w-0">' + L.compactHtml(m, o) + L.jobsHtml(m, o) + '</div>'; }
          return L.flowHtml(L.flow(rows, edges, f.stages), o);
        }
        const D = this.figKit || window.Diagram ? window.Diagram : null;
        if (!D || this.figState(p, f) !== 'ok') return '';
        const w = Math.max(320, Math.round(this.figW || 760)), { nodes, edges } = this.figFlow(p, f);
        const fig = D.flow(nodes, edges, { width: w, columns: w >= FIG_COLUMNS, sel: this.figSel, bands: f.bands?.rows });
        return `<svg data-diagram="program-figure-flow" viewBox="0 0 ${fig.w} ${fig.h}" width="${fig.w}" class="block max-w-full h-auto" font-family="inherit" role="img" aria-label="${D.esc(f.label)}">${fig.svg}</svg>`;
      },
      pickFig(e, p, f){
        const k = window.Diagram?.keyAt(e) || '', root = e?.currentTarget?.closest?.('[data-figure-swiper]');
        if (!k) return;
        const sw = root ? FIG_SWIPERS.get(root) : null;
        if (sw) sw.pick(k, 'list');
        else this.figSel = k;
      },
      figDetailFor(p, f, id){
        if (!id || this.figState(p, f) !== 'ok') return null;
        const nodes = this.regOf(p, f.nodes).rows, edges = this.regOf(p, f.edges).rows;
        if (this.figLanes(p, f) === 'stages') return window.FigureLanes.flowDetail(id, nodes, edges, f.stages);
        const r = nodes.find(x => x.id === id);
        const owners = Object.fromEntries((this.rows || []).map(x => [x.name, x.label]));
        return window.Programs.detailOf(r, nodes, edges, owners, f.bands);
      },
      figDetail(p, f){ return this.figDetailFor(p, f, this.figSel); },
      figCardHtml(p, f, id){
        const d = this.figDetailFor(p, f, id);
        if (!d) return '';
        const esc = s => window.esc(String(s ?? ''));
        const blobHtml = (repo, path, text) => {
          if (!path) return `<span>${esc(text)}</span>`;
          const target = repo ? { repo } : p;
          const peek = this.peek(target, path);
          const href = this.peekHref(target, path);
          return `<a href="${esc(href)}"${peek ? ` data-peek="${esc(peek)}"` : ''} target="_blank" rel="noopener" class="font-mono text-xs link link-hover break-all">${esc(text)}</a>`;
        };
        const rowsHtml = d.rows.map(r => {
          let val;
          if (r.path) val = blobHtml(r.repo, r.path, r.v);
          else if (r.links) val = `<div class="flex flex-wrap gap-x-3 gap-y-0.5">${r.links.map(l => `<span class="min-w-0 break-all">${blobHtml(l.repo, l.path, l.v)}</span>`).join('')}</div>`;
          else val = `<span>${esc(r.v)}</span>`;
          return `<div class="contents"><dt class="text-base-content/50 whitespace-nowrap">${esc(r.k)}</dt><dd class="min-w-0 break-words">${val}</dd></div>`;
        }).join('');
        return `<dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">${rowsHtml}</dl>`;
      },
      // Tracks both the swiper container's stack breakpoint and the diagram
      // pane's own width so ResizeObserver adapts the SVG smoothly across
      // splitter drags and resizes.
      watchFig(el, p, f){
        const root = el.querySelector('[data-figure-swiper]'), list = el.querySelector('[data-figure-list]');
        if (!root || !window.ResizeObserver) return;
        let lastRootW = 0;
        const fit = () => {
          const rootW = root.clientWidth;
          const prevW = lastRootW;
          lastRootW = rootW;
          if (rootW > 0) {
            const nextNarrow = rootW < FIG_LIST_BELOW;
            if (nextNarrow !== this.figNarrow) {
              this.figNarrow = nextNarrow;
              this.$nextTick(() => FIG_SWIPERS.get(root)?.show?.(this.figSel));
            }
          }
          const listW = list ? list.clientWidth : 0;
          if (!this.figNarrow && listW > 0) {
            const nextW = Math.max(320, Math.round(listW - 16));
            if (Math.abs(nextW - this.figW) > 1) this.figW = nextW;
          }
          if (rootW > 0 && !prevW) this.mountFig(root, p, f);
        };
        const ro = new ResizeObserver(fit);
        ro.observe(root);
        if (list) ro.observe(list);
        FIG_ROS.add(ro);
        fit();
      },
      async mountFig(root, p, f){
        const active = this.tabOf(p) === f.key;
        const ok = this.figState(p, f) === 'ok';
        const items = ok ? this.figList(p, f).items : [];
        const ids = items.map(x => x.id);
        if (!active || !ok || !root || !ids.length || !root.getClientRects().length) return;
        if (FIG_MOUNTING.has(root)) return;
        FIG_MOUNTING.add(root);
        try {
          await new Promise(requestAnimationFrame);
          if (!root.isConnected || !root.getClientRects().length || this.tabOf(p) !== f.key) return;
          const list = root.querySelector('[data-figure-list]'), detail = root.querySelector('[data-figure-detail]');
          if (!list || !detail) return;
          const asked = window.__app?.programItem || '';
          const nextSel = ids.includes(asked) ? asked : ids.includes(this.figSel) ? this.figSel : ids[0];
          if (nextSel !== this.figSel) this.figSel = nextSel;
          if (window.__app?.programItem !== this.figSel) window.__app?.setProgramItem?.(this.figSel);
          if (!window.swipeDeck && window.gh?.load) await window.gh.load('kits/swipe-deck.js');
          if (!window.dragSplitter && window.gh?.load) await window.gh.load('kits/drag-splitter.js');
          if (!window.linkedSwiper && window.gh?.load) await window.gh.load('kits/linked-swiper.js');
          if (!window.linkedSwiper || !root.isConnected) return;
          const had = FIG_SWIPERS.get(root);
          if (had) { had.mount(); had.show(this.figSel); return; }
          const sw = window.linkedSwiper.attach({
            root, list, detail, key: 'node', noun: 'job',
            dragSplitter: 'program-fig-' + p.name + '-' + f.key,
            stackBelow: FIG_STACK_BELOW,
            listMax: this.figLanes(p, f) ? 'max-h-[min(55dvh,30rem)] md:max-h-[min(60dvh,36rem)]' : 'max-h-[min(34dvh,15rem)] md:max-h-[min(48dvh,28rem)]',
            ids: () => this.figList(p, f).items.map(x => x.id),
            sel: () => this.figSel,
            name: id => {
              const it = this.figList(p, f).items.find(x => x.id === id);
              return { code: it?.bandLabel || '', title: it?.label || id };
            },
            body: id => this.figCardHtml(p, f, id),
            onPick: (id, via) => {
              this.figSel = id;
              window.__app?.setProgramItem?.(id);
              const d = FIG_DECKS.get(root);
              if (d && via !== 'deck') {
                const i = this.figList(p, f).items.findIndex(x => x.id === id);
                if (i >= 0) d.deck.go(i, 'instant');
              }
            },
            deck: () => {
              const cur = this.figList(p, f).items;
              const deckIds = cur.map(x => x.id);
              if (!deckIds.length || !window.swipeDeck) return;
              const start = Math.max(0, deckIds.indexOf(this.figSel));
              FIG_DECKS.set(root, window.swipeDeck.open({
                count: deckIds.length, start, title: f.label, icon: f.icon || 'ph-flow-arrow',
                index: i => ({ title: cur[i]?.label || deckIds[i], subtitle: cur[i]?.bandLabel || '' }),
                render: (i, el) => { el.innerHTML = this.figCardHtml(p, f, deckIds[i]); },
                onSlide: i => sw.pick(deckIds[i], 'deck'),
                onClose: () => FIG_DECKS.delete(root),
              }));
            },
          });
          FIG_SWIPERS.set(root, sw);
        } finally {
          FIG_MOUNTING.delete(root);
        }
      },
      async readRegistry(p, path, force = false, repo = '', job){
        const t = this.regTarget(p, path, repo), key = t.repo + '@' + t.ref + ':' + path, authed = this.hasToken(), prior = this.registries[key];
        if (!force && prior && prior.authed === authed) return;
        if (!authed && t.repo !== HUB) { this.registries[key] = { state: 'locked', authed, rows: [] }; return; }
        if (job !== IN_JOB) return asJob('Program: registry ' + path.split('/').pop(), force ? 'tap' : 'arrival', () => this.readRegistry(p, path, force, repo, IN_JOB));
        this.registries[key] = { state: 'loading', authed, rows: [] };
        let next;
        try {
          let text;
          if (authed) text = (await new window.GH({ token: window.TOKEN, repo: t.repo, ref: t.ref }).get(path)).text;
          else {
            if (!window.fetch) throw new Error('No fetch');
            const res = await window.fetch(rawUrl(t, path));
            if (!res.ok) { const e = new Error('HTTP ' + res.status); e.status = res.status; throw e; }
            text = await res.text();
          }
          next = { state: 'ok', authed, rows: window.Csv.rows(text) };
        } catch (e) {
          next = { state: e?.status === 404 ? (authed || t.repo === HUB ? 'missing' : 'locked') : 'error', authed, rows: [], err: String(e?.message || e) };
        }
        if (this.registries[key]?.authed === authed) this.registries[key] = next;
      },
      // The items a gallery shows in a tile `span` columns wide: thumbnails
      // one row of two a column, so the row is whole; the declaration's
      // limit, else a few, of anything else.
      galleryShown(g, pn, span){
        const cols = g.layout === 'thumbs' ? 2 * Math.max(1, span || 1) : 0;
        const limit = pn.limit || cols || { icons: 12, rows: 4, chips: 16 }[g.layout] || 12;
        return { cols, items: g.items.slice(0, limit), more: Math.max(0, g.items.length - limit) };
      },
      breakdownOf(p, pn){
        const r = this.regOf(p, pn.registry, pn.repo);
        if (r.state !== 'ok') return { state: r.state, total: 0, of: 0, groups: [], rest: { groups: 0, n: 0 } };
        return memoPanel(r.rows, pn.sig, rows => ({ state: 'ok', ...window.Programs.breakdown(rows, pn) }));
      },
      // A groups panel's part, one registry grouped (Programs.groups); the
      // run's state is its first part's that has not landed; and its chips, a
      // group each, keyed for the chart panel-tip by the area as well.
      groupsOf(p, q){
        const r = this.regOf(p, q.registry, q.repo);
        if (r.state !== 'ok') return { state: r.state, total: 0, of: 0, groups: [] };
        return memoPanel(r.rows, q.sig, rows => ({ state: 'ok', ...window.Programs.groups(rows, q) }));
      },
      groupsState(p, pn){ return pn.parts.map(q => this.groupsOf(p, q).state).find(s => s !== 'ok') || 'ok'; },
      chipsOf(p, pn, area){
        return pn.parts.flatMap(q => this.groupsOf(p, q).groups.map(g => ({ key: q.registry + '|' + g.key, tip: 'g:' + area + ':' + q.registry + '|' + g.key, q, g })));
      },
      // A group's rows in the chart panel-tip: the group, its count against
      // the registry's rows and the registry on GitHub, then a row each, its name
      // in bold (the part after a namespace's colon), which opens the file
      // the declaration's `file` names for it, and its text.
      groupTip(p, q, g){
        const all = this.groupsOf(p, q), t = this.regTarget(p, q.registry, q.repo);
        return { title: g.label.charAt(0).toUpperCase() + g.label.slice(1), program: t,
          sub: g.n.toLocaleString() + ' of ' + all.of.toLocaleString() + ' in ' + this.regName(q.registry),
          source: this.peek(t, q.registry), sourceTip: 'Open ' + q.registry,
          items: g.rows.map((r, i) => {
            const name = String(r[q.label] ?? '').split(':').pop(), mark = q.icon ? String(r[q.icon] ?? '') : '';
            return { key: i + ':' + r[q.label], name, text: q.text ? String(r[q.text] ?? '') : '',
              file: window.Programs.rowFile(q.file, r),
              // An icon column holds a glyph or a mark's repository path.
              img: /^[\w.-]+(\/[\w.-]+)*\.svg$/.test(mark) && !mark.split('/').includes('..') ? rawUrl(t, mark) : '',
              glyph: /^ph-[a-z0-9-]+$/.test(mark) ? mark : '' };
          }).filter(it => it.name) };
      },
      // A folded breakdown's groups in the chart panel-tip: every one, not
      // the six a tile draws, each with its icon, count and share.
      foldTip(p, pn){
        const t = this.regTarget(p, pn.registry, pn.repo), r = this.regOf(p, pn.registry, pn.repo);
        const all = r.state === 'ok' ? memoPanel(r.rows, pn.sig + '|all', rows => window.Programs.groups(rows, pn)) : { total: 0, of: 0, groups: [] };
        return { title: this.regName(pn.registry), sub: 'by ' + pn.by + ' · ' + this.countOf({ state: 'ok', ...all }),
          source: this.peek(t, pn.registry), sourceTip: 'Open ' + pn.registry,
          rows: all.groups.map(g => ({ label: g.label, icon: g.icon, n: g.n.toLocaleString(),
            share: all.total ? Math.round(100 * g.n / all.total) + '%' : '' })) };
      },
      openTipItem(it){
        const p = this.chartTip?.body?.program;
        this.closeChartTip();
        if (p && it?.file) this.openFile(p, it.file, it.name);
      },
      // A gallery's items and how they are drawn: thumbnails where the panel
      // names an image column, icons where it names an icon or glyph column
      // (or the estate's marks), dated rows for research, chips otherwise.
      // A label that is a file path shows its file's name and peeks the file.
      galleryOf(p, pn){
        const icon = pn.source === 'research' ? 'ph-file-code' : pn.source === 'repos' ? 'ph-github-logo' : 'ph-file-csv';
        const shape = (layout, items, of) => ({ state: 'ok', icon, layout, items, total: items.length, of });
        const none = state => ({ state, icon, layout: '', items: [], total: 0, of: 0 });
        if (pn.source === 'repos') {
          const shell = window.__app;
          if (!this.hasToken()) return none('locked');
          const repos = shell?.estateRepos || [];
          return shape('icons', repos.map(r => ({ key: r.repo, label: r.repo.split('/').pop(),
            markHtml: shell.repoMarkHtml?.(r, { cls: 'text-base' }) || '<i class="ph-duotone ph-github-logo"></i>', repo: r.repo })), repos.length);
        }
        if (pn.source === 'research') {
          // The program's own declarations, or those of the repository the panel names.
          const repo = pn.repo || p.repo, src = this.sources.find(x => x.repo === repo);
          if (!src) return none(this.hasToken() ? 'loading' : 'locked');
          const at = { repo, ref: src.ref || 'main' }, all = (Array.isArray(src.config?.research) ? src.config.research : [])
            .filter(e => e && typeof e.path === 'string');
          const day = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
          const items = window.Programs.pick(all, pn.where).map(e => ({ key: e.path, label: e.label || e.path, peek: this.peek(at, e.path),
            date: (e.path.match(/\d{4}-\d{2}-\d{2}/) || [''])[0] })).sort((a, b) => b.date.localeCompare(a.date))
            .map(e => ({ ...e, day: day(e.date) }));
          return shape('rows', items, all.length);
        }
        const t = this.regTarget(p, pn.registry, pn.repo), r = this.regOf(p, pn.registry, pn.repo);
        if (r.state !== 'ok') return none(r.state);
        return memoPanel(r.rows, pn.sig + '|' + this.regKey(p, '', pn.repo), rows => {
          const dir = pn.registry.includes('/') ? pn.registry.slice(0, pn.registry.lastIndexOf('/') + 1) : '';
          const glyphs = window.MapTabs?.glyphs || {};
          const mark = r2 => {
            const g = pn.glyph ? String(r2[pn.glyph] ?? '') : '', t2 = g in glyphs ? glyphs[g] : g, i = pn.icon ? String(r2[pn.icon] ?? '') : '';
            if (t2) return '<span>' + window.esc(t2) + '</span>';
            if (/^ph-[a-z0-9-]+$/.test(i)) return '<i class="ph-duotone ' + i + '"></i>';
            return '<i class="ph ph-minus text-base-content/30"></i>';
          };
          const items = window.Programs.pick(rows, pn.where).map((r2, i) => {
            const v = String(r2[pn.label] ?? ''), path = /\/[^/]+\.\w+$/.test(v) ? v : '';
            return { key: i + ':' + v, label: path ? path.split('/').pop().replace(/\.\w+$/, '') : v, peek: path ? this.peek(t, path) : '',
              markHtml: pn.icon || pn.glyph ? mark(r2) : '',
              thumb: pn.thumb && r2[pn.thumb] ? rawUrl(t, dir + r2[pn.thumb]) : '',
              href: pn.href && r2[pn.href] ? pagesUrl(t, dir + r2[pn.href]) : '' };
          }).filter(it => it.label);
          return shape(pn.thumb ? 'thumbs' : pn.icon || pn.glyph ? 'icons' : 'chips', items, rows.length);
        });
      },
      // A week's marked share, as a tile draws it: on the track that is the
      // week's whole, with the other categories left to the Measures tab.
      markedPct(m, w){ const k = this.measureMarkOf(m); return w.n ? 100 * (w.counts[k] || 0) / w.n : 0; },
      // The marked category of a measure, with its share of the last week
      // drawn, as a tile ends its sparkline.
      measureMarked(m){ return this.measureCats(m).find(c => c.key === this.measureMarkOf(m)) || null; },
      // A tile's sparkline: the newest weeks, and the months they run over,
      // said once in place of an axis.
      tileWeeks(m){ return this.measureWeeks(m).slice(-TILE_WEEKS); },
      measureRange(m){
        const w = this.tileWeeks(m);
        if (!w.length) return '';
        const mon = wk => new Date(wk + 'T00:00:00Z').toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
        const a = mon(w[0].week), b = mon(w[w.length - 1].week);
        return a === b ? a : a + ' → ' + b;
      },

      // ── The side panel ───────────────────────────────────────────────────
      // Whether it shows is the container query's to say; read from the
      // panel's own box whenever the Areas tab's changes, so a tap on a tile
      // picks only where there is a panel to narrow.
      watchRail(el){
        railRO?.disconnect();
        railRO = null;
        const fit = () => { const on = (el.querySelector('[data-program-rail]')?.offsetWidth || 0) > 0; if (on !== this.railOn) this.railOn = on; };
        fit();
        requestAnimationFrame(fit);
        if (window.ResizeObserver) { railRO = new ResizeObserver(fit); railRO.observe(el); }
      },
      // The commits of the heat grids' four weeks, from both reads joined
      // (Programs.commitDays), each with its areas' marks; narrowed to the
      // picked area, as its heat grid counts them.
      railOf(p){
        const raw = x => x?.length ? (window.Alpine?.raw ? window.Alpine.raw(x) : x) : RAIL_NONE;
        const c = this.commitsOf(p), A = raw(c.all || c.rows), B = raw(this.activityOf(p).commits), C = raw(this.charterOf(p).areas);
        const today = new Date().toDateString();
        if (!(railMemo && railMemo.key === p.key && railMemo.A === A && railMemo.B === B && railMemo.C === C && railMemo.today === today)) {
          const since = window.Programs.heatStart(Date.now(), PROGRAM_HEAT_WEEKS).getTime();
          const marks = new Map(C.map(a => [a.key, { key: a.key, label: a.label, icon: this.areaIconOf(p, a), a }]));
          const all = window.Programs.commitDays([A, B], C, since);
          for (const d of all.days) for (const x of d.commits) {
            x.marks = x.areas.map(k => marks.get(k));
            x.url ||= window.RepoAddress?.github.commit(p.repo, x.sha) || '';
          }
          railMemo = { key: p.key, A, B, C, today, all, by: new Map() };
        }
        const pick = this.pickedArea(p);
        if (!pick) return railMemo.all;
        if (!railMemo.by.has(pick.key)) {
          const days = railMemo.all.days.map(d => ({ day: d.day, commits: d.commits.filter(x => x.areas.includes(pick.key)) })).filter(d => d.commits.length);
          railMemo.by.set(pick.key, { days, count: days.reduce((n, d) => n + d.commits.length, 0) });
        }
        return railMemo.by.get(pick.key);
      },
      // Whole days, until RAIL_STEP commits or more are drawn, and how many
      // are left.
      railShown(p){
        const r = this.railOf(p), days = [];
        let n = 0;
        for (const d of r.days) { if (n >= this.railLimit) break; days.push(d); n += d.commits.length; }
        return { days, more: r.count - n };
      },
      // Loading while either read is and nothing is there to draw; an error
      // only where both failed.
      railState(p){
        const ch = this.charterOf(p).state, c = p.watches.length ? this.commitsOf(p).state : 'ok';
        const a = ch === 'ok' ? this.activityOf(p).state : ch === 'loading' ? 'loading' : 'ok';
        if ((c === 'loading' || a === 'loading') && !this.railOf(p).count) return 'loading';
        return c === 'error' && a !== 'ok' ? 'error' : 'ok';
      },
      // The section the panel ends on, whose list ends clear of the app's
      // floating button.
      railLast(p){ return this.hasToken() && p.charter ? 'talk' : this.tasksOf(p) !== null ? 'tasks' : 'changes'; },
      railCount(p){ return this.railState(p) === 'ok' ? this.railOf(p).count.toLocaleString() : ''; },
      // Its window and count, said as a heat grid's are.
      railTip(p){
        const t = new Date(), first = window.Programs.heatStart(t.getTime(), PROGRAM_HEAT_WEEKS);
        const fmt = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        return fmt(first) + ' → ' + fmt(t) + ' · ' + this.plural(this.railOf(p).count, 'commit');
      },
      dayLabel(day){ return new Date(day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); },
      pathName(path){ return path ? docName(path) : ''; },
      // An area's icon as its tile draws it: a Phosphor glyph in duotone, and
      // a Map view's own drawn mark as it comes.
      duotone(icon){ return icon?.startsWith('ph-') ? 'ph-duotone ' + icon : icon || ''; },
      areaIconOf(p, a){ return window.Programs.areaIcon(p, a.label, (p.areas || []).find(d => d.name === a.label) || null); },
      // The picked area is the address's (&area=, by its name), so a link
      // reopens it and Back clears it.
      pickedArea(p){
        const name = window.__app?.programArea || '';
        return name ? this.charterOf(p).areas.find(a => a.label === name) || null : null;
      },
      isPicked(a){ return !!a && !!window.__app?.programArea && window.__app.programArea === a.label; },
      pickArea(a){
        this.railLimit = RAIL_STEP;
        window.__app?.goProgramArea?.(a && !this.isPicked(a) ? a.label : '');
      },
      // A tap on a tile picks it, unless it lands on one of the tile's own
      // controls; the name answers Enter and Space where it is a button.
      tileClick(a, e){
        if (!this.railOn || e.target.closest?.('a, button, input, select, textarea, [data-chart-tip]')) return;
        this.pickArea(a);
      },
      tileKey(a, e){
        if (!this.railOn || e.target !== e.currentTarget || !['Enter', ' '].includes(e.key)) return;
        e.preventDefault();
        this.pickArea(a);
      },
      // A commit and its areas' tiles, under the pointer: the commit marks
      // its tiles and its day in each one's heat grid, and a tile its commits.
      railHot(c){ return !!this.hoverArea && c.areas.includes(this.hoverArea); },
      tileHot(a){ return !!this.hoverCommit?.areas?.includes(a.key); },
      dayHot(a, d){ const c = this.hoverCommit; return !!c && c.day === d.day && c.areas.includes(a.key); },

      // ── The progress digests ─────────────────────────────────────────────
      // python/progress-digest.py writes a digest a day and a week into the
      // registry's progress/ folder, each item already attributed to the
      // programs it touches, and lists them in progress/index.json. The tab
      // reads the index once, then the digest picked, and shows this program's
      // items by kind. Signed in only: the registry is private.
      progressKinds: [['pr-merged', 'Pull requests merged'], ['pr-opened', 'Pull requests opened'],
        ['task-opened', 'Tasks opened'], ['task-closed', 'Tasks closed'], ['inquiry-opened', 'Inquiries opened'],
        ['inquiry-closed', 'Inquiries closed'], ['inquiry-log', 'Inquiry log entries'], ['task-log', 'Task log entries'],
        ['call-filed', 'User calls filed'], ['call-answered', 'User calls answered'],
        ['charter-note', 'Charter notes'], ['note', 'Notes']],
      async loadProgress(force = false, job){
        if (!this.hasToken()) return;
        if (!force && this.progress.state) return;
        if (job !== IN_JOB) return asJob('Program: progress', force ? 'tap' : 'arrival', () => this.loadProgress(force, IN_JOB));
        this.progress.state = 'loading';
        try {
          const text = (await this.notesGh().get('progress/index.json', window.GH.FRESH)).text;
          this.progress.index = JSON.parse(text);
          this.progress.state = 'ok';
          this.pickProgress(this.progress.kind);
        } catch (e) {
          this.progress.state = e?.status === 404 ? 'none' : 'error';
          this.progress.err = String(e?.message || e);
        }
      },
      progressList(){ return this.progress.index?.[this.progress.kind] || []; },
      pickProgress(kind, label){
        this.progress.kind = kind;
        const list = this.progressList();
        this.progress.label = label || list[0]?.label || '';
        const row = list.find(r => r.label === this.progress.label);
        if (!row || this.progress.digests[row.path]) return;
        this.progress.digests[row.path] = { state: 'loading', items: [] };
        this.notesGh().get(row.path).then(r => { this.progress.digests[row.path] = { state: 'ok', ...JSON.parse(r.text) }; })
          .catch(e => { this.progress.digests[row.path] = { state: 'error', items: [], err: String(e?.message || e) }; });
      },
      progressDigest(){
        const row = this.progressList().find(r => r.label === this.progress.label);
        return row ? this.progress.digests[row.path] || { state: 'loading', items: [] } : null;
      },
      progressGroups(p){
        const d = this.progressDigest();
        if (!d || d.state !== 'ok') return [];
        const mine = (d.items || []).filter(i => (i.programs || []).includes(p.name));
        return this.progressKinds.map(([k, n]) => ({ k, n, items: mine.filter(i => i.kind === k) })).filter(g => g.items.length);
      },
      progressCount(p, row){ return row?.counts?.[p.name] || 0; },
      progressWhen(i){
        const t = new Date(/T/.test(i.at) ? i.at : i.at + 'T12:00:00');
        const day = t.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', timeZone: 'America/Los_Angeles' });
        return /T/.test(i.at) ? day + ' ' + t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' }) : day;
      },
      progressLine(i){
        if (i.kind === 'note' || i.kind === 'charter-note') return (i.author ? i.author + ': ' : '') + (i.text || '');
        return (i.ref ? i.ref + ' ' : '') + i.title + (i.answer ? ': ' + i.answer : '') + (i.text ? ': ' + i.text : '');
      },
      progressFileUrl(){
        const row = this.progressList().find(r => r.label === this.progress.label);
        return row ? window.RepoAddress.github.blob(this.registry(), 'main', row.path.replace(/\.json$/, '.md')) : '';
      },

      // ── The notes ────────────────────────────────────────────────────────
      // The notes whose subject is the charter, or a section of it, newest
      // first, each with how many replies it has. Signed in only: the store is
      // the private registry's.
      notesOf(p){ return this.notes[p.key] || { state: 'loading', rows: [], runs: [] }; },
      async loadNotes(p, force = false, job){
        if (!this.hasToken() || !p.charter) return;
        if (!force && this.notes[p.key]) return;
        if (job !== IN_JOB) return asJob('Program: notes', force ? 'tap' : 'arrival', () => this.loadNotes(p, force, IN_JOB));
        this.notes[p.key] = { state: 'loading', rows: [], runs: [] };
        try {
          let text = '';
          try { text = (await this.notesGh().get('notes/notes.jsonl', window.GH.FRESH)).text; }
          catch (e) { if (e?.status !== 404) throw e; }
          const all = String(text || '').split('\n').flatMap(l => { try { return l.trim() ? [JSON.parse(l)] : []; } catch { return []; } });
          this.notes[p.key] = this.shapeNotes(p, all);
          this.loadLogin();
        } catch (e) {
          this.notes[p.key] = { state: 'error', rows: [], runs: [], err: String(e?.message || e) };
        }
      },
      notesGh(){ return new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' }); },
      // The signed-in login, which marks the owner's notes: the one gh-auth.js
      // recorded when it last accepted the token, read without a request. A
      // /user read here would run on every page load, and a refused one opens
      // the token page over the program. A post asks for it (Notes.author).
      loadLogin(){ this.login ||= String(window.ghAuth?.meta?.()?.login || ''); },
      charterAbout(p){ return p.repo + ':' + p.charter; },
      // The charter's address a note carries, without its #fragment: the
      // current one or an earlier one (Programs.rows, charters); '' for none.
      charterOfNote(p, about){
        const base = String(about || '').split('#')[0];
        return [this.charterAbout(p), ...(p.charters || [])].includes(base) ? base : '';
      },
      // Every note on the charter or a section of it, at its current or an
      // earlier address, threaded: talk newest activity first, a thread's
      // replies (and theirs) flattened in order with their depth; run notes,
      // newest first, under Log.
      shapeNotes(p, all){
        const kids = new Map();
        const byAt = (x, y) => String(x.at || '').localeCompare(String(y.at || ''));
        for (const n of all) if (n && /^note:/.test(n.about || '')) {
          const k = n.about.slice(5);
          if (!kids.has(k)) kids.set(k, []);
          kids.get(k).push(n);
        }
        const row = n => ({ id: n.id || n.at, at: String(n.at || ''), author: String(n.author || ''), text: String(n.text || ''),
                            day: String(n.at || '').slice(0, 10) });
        const flat = (id, depth, seen) => seen.has(id) ? [] : (seen.add(id), [...(kids.get(id) || [])].sort(byAt)
          .flatMap(r => [{ ...row(r), depth }, ...flat(r.id, depth + 1, seen)]));
        const threads = all.filter(n => n && typeof n.about === 'string' && this.charterOfNote(p, n.about))
          .map(n => {
            const replies = flat(n.id, 1, new Set());
            return { ...row(n), fragment: n.about.slice(this.charterOfNote(p, n.about).length + 1), run: isRunNote(n), replies, count: replies.length,
                     last: [String(n.at || ''), ...replies.map(r => r.at)].sort().pop() };
          });
        return { state: 'ok',
                 rows: threads.filter(t => !t.run).sort((x, y) => y.last.localeCompare(x.last)),
                 runs: threads.filter(t => t.run).sort((x, y) => y.at.localeCompare(x.at)) };
      },
      // A thread's section, by the charter heading its #fragment names; a
      // fragment no heading has stays as written.
      sectionOf(p, t){
        if (!t.fragment) return '';
        return (this.charterOf(p).sections || []).find(s => s.slug === t.fragment)?.label || t.fragment;
      },
      // Who spoke, as an icon: the owner (signed as "owner", or with the
      // signed-in GitHub login), a model invited to the talk page, another
      // model, or a session, which is every other author.
      voiceOf(author){
        const a = String(author || '');
        if (a === 'owner' || (this.login && a === this.login)) return 'ph-user-circle text-primary';
        if (/^invited:/.test(a)) return 'ph-envelope-open text-info';
        if (/^(codex|gemini|grok)\b/.test(a)) return 'ph-sparkle text-accent';
        return 'ph-robot text-base-content/50';
      },
      openCompose(key){
        this.compose = { open: this.compose.open === key ? '' : key, text: '', section: '', busy: false, err: '' };
      },
      // A new topic or a reply, appended through kits/notes.js and signed with
      // the signed-in GitHub login; the store's notes after the write redraw
      // the tab.
      async post(p){
        const c = this.compose, text = c.text.trim();
        if (!text || c.busy) return;
        c.busy = true; c.err = '';
        try {
          if (!window.Notes && window.gh?.load) await window.gh.load('kits/notes.js');
          const N = window.Notes, gh = this.notesGh();
          const about = c.open === 'new' ? this.charterAbout(p) + (c.section ? '#' + c.section : '') : 'note:' + c.open;
          const all = await N.append(gh, N.make({ about, text, author: await N.author(gh) }));
          this.notes[p.key] = this.shapeNotes(p, all);
          this.login ||= await N.author(gh);
          this.compose = { open: '', text: '', section: '', busy: false, err: '' };
        } catch (e) {
          c.busy = false; c.err = String(e?.message || e);
        }
      },
      // The request an invited model is given: the program, its charter, and
      // the threads no one has answered, with how to read and reply.
      invitePrompt(p){
        const open = this.notesOf(p).rows.filter(t => !t.count);
        const lines = open.map(t => '- ' + t.id + (this.sectionOf(p, t) ? ' (§ ' + this.sectionOf(p, t) + ')' : '') + ', '
          + t.author + ', ' + t.day + ': ' + (window.Notes?.title ? window.Notes.title(t.text) : t.text.split('\n')[0].slice(0, 90)));
        return ['Read the talk page of the ' + (p.label || p.name) + ' program and reply where a reply is due.',
          'Charter: ' + this.charterAbout(p) + '. Read it first, then each thread with `python3 note.py show ' + this.charterAbout(p) + '` (skills/notes).',
          open.length ? 'Threads with no reply:\n' + lines.join('\n') : 'Every thread has a reply; read the newest ones for anything left open.',
          'Reply with `python3 note.py reply <id> "<text>" --author invited:claude:<short>` where you can add a fact from the repositories, a correction, or a question whose answer would settle the thread. Pass over notes you would only agree with.',
          'End with a list of the threads you answered and the ones you passed over, each with a reason.'].join('\n\n');
      },
      invite(p){ this.copy(this.invitePrompt(p), 'invite'); },
      // An inquiry from a thread: the inquiries skill opens it, so the prompt
      // names the thread and its program.
      makeTask(p, t){
        this.copy('/portable:inquiries open an inquiry with program: ' + p.name + ' from the talk thread ' + t.id + ' on the ' + (p.label || p.name) + ' program\'s charter ('
          + this.charterAbout(p) + (t.fragment ? '#' + t.fragment : '') + '). The thread opens: "' + t.text.split('\n')[0].slice(0, 200)
          + '". Read it with `python3 note.py show note:' + t.id + '` and link the note in the inquiry.', 'task:' + t.id);
      },
      // Copy inside the tap, before any await, so iOS keeps the gesture
      // (skills/ios-clipboard); without the Clipboard API, the one legacy
      // write (vanilla-bundle.js, window.copy.legacy).
      copy(text, key){
        const done = () => { this.copied = key; setTimeout(() => { if (this.copied === key) this.copied = ''; }, 1600); };
        const legacy = () => { if (window.copy?.legacy?.(text) !== false) done(); };
        try { navigator.clipboard.writeText(text).then(done, legacy); } catch { legacy(); }
      },

      // ── The measures, drawn ──────────────────────────────────────────────
      // A measure is declared as an owner/repo@ref:path address. A file whose
      // shape is a category table (`states` or `outcomes`, key to label) and
      // per-day counts (`days`, each carrying `closings`, `turns` or `runs`) draws as
      // one column per week, each column the whole of that week's turns, so a
      // share compares across weeks however busy each was. The marked category
      // sits on the baseline, where its height reads directly; it starts as the
      // one the file's own summary leads with and the reader can mark another.
      // Such a file may add per-day figures (`values`) and one recorded run
      // (`latest`), drawn under the weeks. Any other shape keeps its name and
      // nothing more.
      // Supported measure shapes:
      // 1. Categorical series (`states`/`outcomes` + `days[]` with `closings`/`turns`/`runs`),
      //    optionally with per-day `values` and one recorded `latest` run.
      // 2. Weekly rate series (`weeks[]` with a denominator such as `sessions`
      //    and one or more numerator keys such as `opens`/`asks`).
      // 3. Point-in-time health snapshot (`summary` + `files[]`, such as vendored copies).
      measureName(m){ return window.Programs.measureName(m); },
      measureTitle(p, m){
        return this.measureView(m)?.title
          || MEASURE_DEFAULTS[this.measureName(m)]?.title
          || this.charterOf(p).measureRows?.[m]?.area
          || this.measureName(m);
      },
      measureMeans(p, m){
        const vm = this.measureView(m)?.workingMeans;
        if (vm) return window.esc ? window.esc(vm) : vm;
        const cm = this.charterOf(p).measureRows?.[m]?.means;
        if (cm) return cm;
        const dm = MEASURE_DEFAULTS[this.measureName(m)]?.workingMeans || '';
        return dm ? (window.esc ? window.esc(dm) : dm) : '';
      },
      measureSeriesLabel(m){ return this.measureView(m)?.seriesLabel || MEASURE_DEFAULTS[this.measureName(m)]?.seriesLabel || ''; },
      measureDailyLabel(m){ return this.measureView(m)?.dailyLabel || MEASURE_DEFAULTS[this.measureName(m)]?.dailyLabel || ''; },
      async loadMeasures(p, force = false, job){
        const authed = this.hasToken();
        if (job !== IN_JOB) {
          if (!p.measures.some(m => force || this.measureData[m]?.authed !== authed)) return;
          return asJob('Program: measures', force ? 'tap' : 'arrival', () => this.loadMeasures(p, force, IN_JOB));
        }
        await Promise.all(p.measures.map(async m => {
          const prior = this.measureData[m];
          if (!force && prior && prior.authed === authed) return;
          const at = window.RepoAddress?.parse(m);
          if (!at) { this.measureData[m] = { state: 'error', authed, err: 'Not an owner/repo@ref:path address' }; return; }
          if (!authed && at.repo !== HUB) { this.measureData[m] = { state: 'locked', authed }; return; }
          this.measureData[m] = { state: 'loading', authed };
          try {
            const gh = new window.GH({ token: authed ? window.TOKEN : '', repo: at.repo, ref: at.ref });
            this.measureData[m] = { state: 'ok', authed, data: JSON.parse((await gh.get(at.path, window.GH.FRESH)).text) };
          } catch (e) {
            this.measureData[m] = e?.status === 404 ? { state: 'missing', authed }
              : { state: 'error', authed, err: String(e?.message || e) };
          }
        }));
      },
      measureState(m){ return this.measureData[m]?.state || 'loading'; },
      measureView(m){
        const d = this.measureData[m]?.data;
        if (!d) return null;
        const raw = window.Alpine?.raw ? window.Alpine.raw(d) : d;
        if (MEASURE_VIEWS.has(raw)) return MEASURE_VIEWS.get(raw);
        const table = d.states || d.outcomes;
        let view = null;
        if (table && typeof table === 'object' && Array.isArray(d.days)) {
          const ascii = k => /^[\x20-\x7e]+$/.test(k);
          const cats = Object.entries(table).map(([key, name]) => ({ key, name: String(name), glyph: ascii(key) ? '' : key, label: ascii(key) ? String(name) : key + ' ' + name }));
          const known = new Set(cats.map(c => c.key)), retired = d.retired || {}, byWeek = new Map();
          let firstDay = '', lastDay = '';
          for (const r of d.days) {
            if (!r?.day) continue;
            const wk = this.weekOf(r.day), w = byWeek.get(wk) || { week: wk, counts: {}, n: 0 };
            for (let [k, v] of Object.entries(r.closings || r.turns || r.runs || {})) {
              k = retired[k] || k;
              if (!known.has(k)) { known.add(k); cats.push({ key: k, name: k, glyph: '', label: k }); }
              w.counts[k] = (w.counts[k] || 0) + (+v || 0);
              w.n += +v || 0;
            }
            byWeek.set(wk, w);
            if (!firstDay || r.day < firstDay) firstDay = r.day;
            if (r.day > lastDay) lastDay = r.day;
          }
          if (byWeek.size) {
            const keys = [...byWeek.keys()].sort(), lastWeek = keys[keys.length - 1];
            const sunday = wk => { const s = new Date(wk + 'T00:00:00Z'); s.setUTCDate(s.getUTCDate() + 6); return s.toISOString().slice(0, 10); };
            const weeks = this.weekRange(keys[0], lastWeek).map(wk => ({
              ...(byWeek.get(wk) || { week: wk, counts: {}, n: 0 }),
              // A week the file covers only part of: the one it starts in and
              // the one still running.
              partial: (wk === keys[0] && firstDay > wk) || (wk === lastWeek && lastDay < sunday(wk)),
            }));
            const cols = Array.isArray(d.summary?.columns) ? d.summary.columns.map(String) : [];
            const lead = cols.slice(3).map(c => cats.find(x => c === x.name || (!ascii(x.key) && c.includes(x.key)))).find(Boolean);
            // A file that also times or counts something each day names it
            // in `values` (key to label) and gives each day its figures;
            // drawn a bar a day, every day from the first to the last.
            const vt = d.values && typeof d.values === 'object' && !Array.isArray(d.values) ? d.values : {};
            const vals = Object.entries(vt).map(([key, name]) => ({ key, name: String(name) }));
            const at = new Map(d.days.filter(r => r?.day).map(r => [String(r.day).slice(0, 10), r.values || {}]));
            const daily = [];
            if (vals.length && firstDay)
              for (let t = new Date(firstDay.slice(0, 10) + 'T00:00:00Z'); t.toISOString().slice(0, 10) <= lastDay.slice(0, 10); t.setUTCDate(t.getUTCDate() + 1)) {
                const day = t.toISOString().slice(0, 10), v = at.get(day) || {};
                daily.push({ day, values: Object.fromEntries(vals.map(c => [c.key, Number.isFinite(+v[c.key]) && v[c.key] !== null ? +v[c.key] : null])) });
              }
            // One recorded run beside the series: `latest`, label and value rows.
            const lt = d.latest && Array.isArray(d.latest.rows) ? d.latest : null;
            view = { kind: 'categorical', cats, weeks, unit: (cols[2] || 'turns').toLowerCase(), lead: (lead || cats[0])?.key || '',
                     vals, daily, latest: lt && { title: String(lt.title || 'Latest'), at: String(lt.at || ''), path: typeof lt.path === 'string' ? lt.path : '',
                       rows: lt.rows.filter(Array.isArray).map(r => [String(r[0] ?? ''), String(r[1] ?? '')]) },
                     title: String(d.question || d.title || ''), workingMeans: String(d.working_means || d.target || ''),
                     seriesLabel: String(d.series_label || ''), dailyLabel: String(d.daily_label || ''),
                     generated: String(d.generated || ''), generatedVerb: 'written', caveats: Array.isArray(d.caveats) ? d.caveats.map(String) : [] };
          }
        } else if (Array.isArray(d.weeks) && d.weeks.some(r => r?.week && (r.sessions != null || r.total != null || r.n != null))) {
          const sample = d.weeks.find(r => r?.week) || {};
          const denomKey = ['sessions', 'total', 'n'].find(k => typeof sample[k] === 'number') || 'sessions';
          const skip = new Set(['week', denomKey, 'messages', 'partial']);
          const cols = Array.isArray(d.summary?.columns) ? d.summary.columns.map(String) : [];
          let cats = [];
          if (d.rates && typeof d.rates === 'object' && !Array.isArray(d.rates)) {
            cats = Object.entries(d.rates).map(([key, name]) => ({ key, name: String(name), glyph: '', label: String(name) }));
          } else {
            const knownNames = { opens: 'Open on landing', asks: 'Ask at any point' };
            const keys = Object.keys(sample).filter(k => !skip.has(k) && typeof sample[k] === 'number');
            cats = keys.map(key => {
              const name = knownNames[key] || cols.find(c => !/share/i.test(c) && c.toLowerCase().includes(key.replace(/s$/, ''))) || key;
              return { key, name, glyph: '', label: name };
            });
          }
          if (cats.length) {
            const byWeek = new Map();
            let lastWeek = '';
            const genWeek = d.generated ? this.weekOf(d.generated) : '';
            const hasPartialCaveat = Array.isArray(d.caveats) && d.caveats.some(c => /partial/i.test(String(c)));
            for (const r of d.weeks) {
              if (!r?.week) continue;
              const wk = String(r.week).slice(0, 10);
              const counts = Object.fromEntries(cats.map(c => [c.key, +r[c.key] || 0]));
              byWeek.set(wk, { week: wk, counts, n: +r[denomKey] || 0, partial: !!r.partial });
              if (!lastWeek || wk > lastWeek) lastWeek = wk;
            }
            if (byWeek.size) {
              const keys = [...byWeek.keys()].sort();
              const weeks = this.weekRange(keys[0], lastWeek).map(wk => {
                const entry = byWeek.get(wk) || { week: wk, counts: {}, n: 0, partial: false };
                return wk === lastWeek && !entry.partial && (hasPartialCaveat || (genWeek && wk === genWeek))
                  ? { ...entry, partial: true } : entry;
              });
              view = { kind: 'rate', cats, weeks, unit: denomKey === 'sessions' ? 'sessions' : denomKey,
                       lead: (typeof d.lead === 'string' && cats.some(c => c.key === d.lead)) ? d.lead : cats[0].key,
                       vals: [], daily: [], latest: null,
                       title: String(d.question || d.title || ''), workingMeans: String(d.working_means || d.target || ''),
                       seriesLabel: String(d.series_label || ''), dailyLabel: String(d.daily_label || ''),
                       generated: String(d.generated || ''), generatedVerb: 'written', caveats: Array.isArray(d.caveats) ? d.caveats.map(String) : [] };
            }
          }
        } else if (d.summary && typeof d.summary === 'object' && Array.isArray(d.files)) {
          const shortRef = addr => {
            const a = window.RepoAddress?.parse?.(addr);
            return a ? a.repo.split('/').pop() + ':' + a.path : String(addr || '');
          };
          const peekRef = addr => {
            const a = window.RepoAddress?.parse?.(addr);
            return a ? (window.SourcePeek?.addr(a.repo, a.ref || 'main', a.path) || null) : null;
          };
          const files = d.files.map(f => {
            const copy = String(f?.copy || ''), source = String(f?.source || '');
            const copyState = String(f?.copy_state || 'ok'), sourceState = String(f?.source_state || 'ok');
            const copyEdited = copyState !== 'ok', sourceAhead = sourceState !== 'ok', drifted = copyEdited || sourceAhead;
            return { copy, source, copyLabel: shortRef(copy), sourceLabel: shortRef(source),
                     copyPeek: peekRef(copy), sourcePeek: peekRef(source),
                     copyState, sourceState, copyEdited, sourceAhead, drifted, inSync: !drifted };
          });
          const total = files.length;
          const inSync = files.filter(f => f.inSync).length;
          const copyEdited = files.filter(f => f.copyEdited).length;
          const sourceAhead = files.filter(f => f.sourceAhead).length;
          const drifted = files.filter(f => f.drifted).length;
          const both = files.filter(f => f.copyEdited && f.sourceAhead).length;
          const copyOnly = copyEdited - both;
          const sourceOnly = sourceAhead - both;
          const segs = [
            inSync && { key: 'in_sync', label: 'In sync', n: inSync, pct: 100 * inSync / total, cls: 'bg-primary' },
            copyOnly && { key: 'copy_only', label: 'Copy edited', n: copyOnly, pct: 100 * copyOnly / total, cls: 'bg-warning' },
            both && { key: 'both', label: 'Copy edited & source ahead', n: both, pct: 100 * both / total, cls: 'bg-error/75' },
            sourceOnly && { key: 'source_only', label: 'Source ahead', n: sourceOnly, pct: 100 * sourceOnly / total, cls: 'bg-base-content/35' },
          ].filter(Boolean);
          view = { kind: 'snapshot', cats: [], weeks: [], unit: 'files', lead: '', vals: [], daily: [], latest: null,
                   snapshot: { total, inSync, drifted, copyEdited, sourceAhead, segs, files, summary: d.summary },
                   title: String(d.question || d.title || ''), workingMeans: String(d.working_means || d.target || ''),
                   seriesLabel: '', dailyLabel: '',
                   generated: String(d.checked_at || d.generated || ''), generatedVerb: d.checked_at ? 'checked' : 'written',
                   caveats: Array.isArray(d.caveats) ? d.caveats.map(String) : [] };
        }
        MEASURE_VIEWS.set(raw, view);
        return view;
      },
      measureSnapshotFilterOf(m){
        if (this.measureFilter[m]) return this.measureFilter[m];
        return (this.measureView(m)?.snapshot?.drifted || 0) > 0 ? 'drifted' : 'all';
      },
      measureSnapshotFilters(m){
        const s = this.measureView(m)?.snapshot;
        if (!s) return [];
        return [
          s.drifted > 0 && { key: 'drifted', label: 'Out of sync', n: s.drifted },
          s.copyEdited > 0 && s.copyEdited !== s.drifted && { key: 'copy_edited', label: 'Copy edited', n: s.copyEdited },
          s.sourceAhead > 0 && s.sourceAhead !== s.drifted && { key: 'source_ahead', label: 'Source ahead', n: s.sourceAhead },
          s.drifted > 0 && { key: 'in_sync', label: 'In sync', n: s.inSync },
          { key: 'all', label: 'All', n: s.total },
        ].filter(Boolean);
      },
      measureSnapshotRows(m){
        const files = this.measureView(m)?.snapshot?.files || [], k = this.measureSnapshotFilterOf(m);
        const filtered = k === 'drifted' ? files.filter(f => f.drifted)
          : k === 'copy_edited' ? files.filter(f => f.copyEdited)
          : k === 'source_ahead' ? files.filter(f => f.sourceAhead)
          : k === 'in_sync' ? files.filter(f => f.inSync) : files;
        return [...filtered].sort((a, b) => Number(a.inSync) - Number(b.inSync));
      },
      measureMarkOf(m){ return this.measureMark[m] || this.measureView(m)?.lead || ''; },
      // The per-day figure shown, the file's first until the reader picks
      // another, each bar its share of the tallest day's.
      measureValueOf(m){ return this.measureValue[m] || this.measureView(m)?.vals[0]?.key || ''; },
      measureDays(m){
        const v = this.measureView(m), k = this.measureValueOf(m);
        if (!v?.daily.length) return [];
        const top = Math.max(0, ...v.daily.map(d => d.values[k] ?? 0));
        return v.daily.map((d, i) => {
          const n = d.values[k], prev = v.daily[i - 1]?.day;
          return { day: d.day, n, pct: n !== null && top ? 100 * n / top : 0,
                   label: n === null ? 'none' : n.toLocaleString(),
                   mon: !prev || prev.slice(5, 7) !== d.day.slice(5, 7) ? new Date(d.day + 'T00:00:00Z').toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }) : '',
                   date: String(+d.day.slice(8, 10)) };
        });
      },
      measureDayLast(m, key){
        const v = this.measureView(m), d = [...(v?.daily || [])].reverse().find(x => x.values[key] !== null);
        return d ? d.values[key].toLocaleString() : '';
      },
      measureLatestPeek(m){
        const a = window.RepoAddress?.parse(m), p = this.measureView(m)?.latest?.path;
        return a && p ? (window.SourcePeek?.addr(a.repo, a.ref || 'main', p) || null) : null;
      },
      // One column per week: for categorical series, the marked share on the
      // baseline then the rest in grey; for weekly rate series, the marked
      // rate alone on the 0-100% track. Every recorded week is drawn; the chart
      // scrolls and opens at the newest.
      measureWeeks(m){
        const v = this.measureView(m), mark = this.measureMarkOf(m);
        if (!v?.weeks?.length) return [];
        const weeks = v.weeks, tone = {};
        v.cats.filter(c => c.key !== mark).forEach((c, i) => { tone[c.key] = i % 2 ? 'bg-base-content/25' : 'bg-base-content/10'; });
        return weeks.map((w, i) => {
          const marked = w.counts[mark] || 0, segs = [];
          if (w.n) {
            if (marked) segs.push({ key: mark, pct: Math.min(100, 100 * marked / w.n), cls: 'bg-primary' });
            if (v.kind !== 'rate') {
              for (const c of v.cats) if (c.key !== mark && w.counts[c.key])
                segs.push({ key: c.key, pct: 100 * w.counts[c.key] / w.n, cls: tone[c.key] + ' border-t border-base-100' });
            }
          }
          return { ...w, segs, parts: this.weekParts(w.week, weeks[i - 1]?.week), share: w.n ? Math.round(100 * marked / w.n) + '%' : '' };
        });
      },
      // The categories or rate series the weeks use, each with its share of the
      // last column drawn, so the marked chip and the figure over that column agree.
      measureCats(m){
        const v = this.measureView(m);
        if (!v?.cats?.length) return [];
        const weeks = v.weeks, end = [...weeks].reverse().find(w => w.n) || weeks[weeks.length - 1];
        const list = v.kind === 'rate' ? v.cats : v.cats.filter(c => weeks.some(w => w.counts[c.key]));
        return list.map(c => ({
          ...c, last: end?.n ? Math.round(100 * (end.counts[c.key] || 0) / end.n) + '%' : '',
          tip: (c.glyph ? c.name + ': ' : '') + (end?.n ? 'share of ' + v.unit + ' in the week of ' + this.weekLabel(end.week) : '') }));
      },
      measurePeek(m){
        const a = window.RepoAddress?.parse(m);
        return a ? (window.SourcePeek?.addr(a.repo, a.ref || 'main', a.path) || null) : null;
      },
      measureTip(m, w){
        const v = this.measureView(m), mark = this.measureMarkOf(m);
        const rows = v?.kind === 'rate'
          ? (v?.cats || []).map(c => ({
              label: c.label,
              n: (w.counts[c.key] || 0).toLocaleString(),
              share: w.n ? Math.round(100 * (w.counts[c.key] || 0) / w.n) + '%' : '0%',
              on: c.key === mark,
            }))
          : (v?.cats || []).filter(c => w.counts[c.key]).sort((a, b) => w.counts[b.key] - w.counts[a.key])
            .map(c => ({ label: c.label, n: w.counts[c.key].toLocaleString(), share: Math.round(100 * w.counts[c.key] / w.n) + '%', on: c.key === mark }));
        return {
          title: 'Week of ' + this.weekLabel(w.week) + (w.partial ? ', partly covered' : ''),
          sub: w.n.toLocaleString() + ' ' + (v?.unit || 'turns'),
          rows,
        };
      },
      measureNotes(m){
        const v = this.measureView(m);
        return { title: this.measureName(m), sub: v?.generated ? (v?.generatedVerb === 'checked' ? 'Checked ' : 'Written ') + this.agoOf(v.generated) : '', notes: v?.caveats || [] };
      },
      // Weeks start on Monday, as the measure files' own "Week of" does. The
      // Map keeps the same four for its own charts.
      weekOf(day){
        const d = new Date(String(day).slice(0, 10) + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
        return d.toISOString().slice(0, 10);
      },
      // Every week from the first to the last, so a week with nothing in it
      // stands as a gap rather than closing up.
      weekRange(first, last){
        const out = [];
        for (let d = new Date(first + 'T00:00:00Z'); d.toISOString().slice(0, 10) <= last; d.setUTCDate(d.getUTCDate() + 7))
          out.push(d.toISOString().slice(0, 10));
        return out;
      },
      weekLabel(week, prev){
        const d = new Date(week + 'T00:00:00Z');
        const day = d.getUTCDate(), mon = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
        return !prev || prev.slice(5, 7) !== week.slice(5, 7) ? mon + ' ' + day : String(day);
      },
      // As two lines for a column head: the month where it changes, over the
      // day, so narrow columns never print into each other.
      weekParts(week, prev){
        const d = new Date(week + 'T00:00:00Z');
        return { mon: !prev || prev.slice(5, 7) !== week.slice(5, 7) ? d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }) : '',
                 day: String(d.getUTCDate()) };
      },

      // ── The chart panel-tip ──────────────────────────────────────────────
      chartTipIs(key){ return !!(this.chartTip && this.chartTip.key === key); },
      async wireChartTip(){
        if (this._chartTipWired) return;
        this._chartTipWired = true;
        await window.gh?.load?.('kits/panel-tip.js').catch(() => {});
        if (!window.PanelTip || !this.$refs.chartTip) return;
        // A mark scrolls with the page, so a scroll closes even a pinned
        // panel, and leaving the mark does not close one the reader pinned.
        window.PanelTip.wire(this.$refs.chartTip, { onClose: () => this.closeChartTip(), except: ['[data-chart-tip]'], stale: 'geometry' });
      },
      showChartTip(key, el, body, pinned){
        if (!window.PanelTip) return;
        // Centred under the mark where it fits, else over it; where neither
        // side holds it whole, as a group's long list may not, the roomier
        // side, scrolling inside, so it never covers the mark that opened it.
        // The rule is the kit's (PanelTip.place); the centring is this chart's.
        const at = (t) => { const p = window.PanelTip.place(el, t, { width: innerWidth >= 768 ? 360 : 320, maxHeight: Math.min(innerHeight * 0.7, 512), align: 'center', gutter: 8, gap: 6 });
          return { w: p.width, x: p.left, y: p.top, maxH: p.maxHeight }; };
        this.chartTipClose = window.PanelTip.closeHTML(pinned);
        this.chartTip = { key, body, pinned, ...at(null) };
        this.$nextTick(() => {
          const t = this.$refs.chartTip;
          if (t && this.chartTip && el.isConnected) Object.assign(this.chartTip, at(t));
        });
      },
      async toggleChartTip(key, el, body){
        clearTimeout(this._chartTipT);
        await this.wireChartTip();
        if (this.chartTipIs(key) && this.chartTip.pinned) return this.closeChartTip();
        this.showChartTip(key, el, body, true);
      },
      hoverChartTip(key, el, body){
        if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        if (this.chartTip?.pinned) return;
        clearTimeout(this._chartTipT);
        this._chartTipT = setTimeout(async () => { await this.wireChartTip(); this.showChartTip(key, el, body, false); }, 160);
      },
      leaveChartTip(){
        clearTimeout(this._chartTipT);
        if (!this.chartTip || this.chartTip.pinned) return;
        this._chartTipT = setTimeout(() => this.closeChartTip(), 240);
      },
      closeChartTip(){ clearTimeout(this._chartTipT); this.chartTip = null; },

      // What the app drawer's About tab shows for the program in view
      // (fab.js, pageAbout): its name, its scope, the declaration and the
      // charter it reads, and the charter as the subject a note addresses.
      get about(){
        const p = this.page;
        if (!p) return null;
        const src = (path, role) => ({ path, role, note: '', repo: p.repo, ref: p.ref || 'main',
          addr: p.repo + '@' + (p.ref || 'main') + ':' + path, href: this.peekHref(p, path),
          open: path === p.charter ? () => this.openCharter(p) : () => window.open(this.peekHref(p, path), '_blank', 'noopener') });
        return {
          title: p.label,
          subject: p.charter ? { about: p.repo + ':' + p.charter, label: p.label } : null,
          lede: p.scope ? [{ t: p.scope }] : [],
          sources: [src('.web-tools.json', 'Declaration'), p.charter && src(p.charter, 'Charter')].filter(Boolean),
          notes: [], sections: [], links: [{ label: 'Every program', run: () => this.openList() }],
        };
      },
    };
  });
});
