// docs-held.js: the app's two document lists, one component (cfg.list).
//
//   'props'  Activity's Props tab: every documentation edit held for the
//            owner's sign-off, a row per document, grouped by proposition.
//   'docs'   the Context view's Documents: the documents as main holds them,
//            by repository and folder. A document with a held edit carries a
//            mark that opens it in Props, and nothing else of the holding.
//
// Until 2026-12-24 they were one list with a Held filter (owner, moving the
// holding to Activity). alpineComponents/waiting.js mounts each and shows the
// selected row beside it. What follows is the held list unless it says
// otherwise.
//
// WHAT IT READS, all of it already kept somewhere cheap:
//   - the held doc-release records (kits/doc-releases.js, web-tools-private
//     doc-holds/*.json): one per held document, naming the document
//     (`file`, owner/repo[@branch]:path), its edits against `base`, the
//     peeves critic's runs (`review.runs`) and, in `why`, the record it
//     supersedes;
//   - the activity cache the estate already holds (cfg.activity(): per repo,
//     openPRs with head, number, draft, aheadBy, behindBy, firstDate, and
//     branchPRs with each head's latest PR and its state);
//   - the document index (state/docs.json, kits/doc-index.js): each Markdown
//     path on the default branch and its word count, read once;
//   - the programs' watched paths (`programs[].watches` in .web-tools.json,
//     read by RepoAddress.watches), from the registry, which declares every
//     program; a program may watch another repo's files; read once;
//   - the session index (state/session-menu.json, as the Waiting view reads
//     it and hands over as cfg.sessions): a short session id's first ask and
//     its claude.ai session, where the index has them;
//   - main's text of each held document, for the landed test below: one read
//     per document, and none while the index's blob sha for it is the one
//     this browser last tested against (LANDED_KEY).
// Check runs are one call per pull request, so they are read on request:
// a tap on a head's check mark reads that head's runs.
//
// GROUPED BY MATTER BY DEFAULT (inquiry matters-gz4meg, 2026-12-15): a
// matter is why a set of held edits was made, kept one file a matter in the
// registry's matters/ (kits/matters.js). Each group head is the matter's
// title, a link to its page with its why in the tip, and a drafted icon;
// under it the documents it covers, one line each, a list icon on the row
// opening the edits of that document the matter covers. A
// document whose edits serve two matters is a row under each. An address
// naming &matter=<id> (the floor panel's Matters tab links so) brings that
// matter's group into view and marks it.
//
// GROUPED BY FACET (inquiry list-grouping-crz1pn, through kits/list-facets.js
// as the Inquiries view is): the list declares its facets once (FACETS:
// folder, branch, top folder, repo), the top-folder pills are drawn from that
// declaration, and the grouping is up to two of them, outer first. Repo then
// folder is the default (owner, 2026-12-07: the list never opens flat; on
// 2026-11-30, folder alone, the branch a detail shown only when it deviates),
// shown on the grouping line that heads the list; branch was added
// 2026-12-04, when ~56 reopened calls sat on ~32 holding branches. A tap on a
// facet in the Group row, or on the pill row's label, adds or removes it; on
// a wide screen the label can be dragged into the list and a level dragged
// out of it. The grouping rides in the Docs view's address as
// &group=folder, &group=branch,folder or &group=none for flat (the shell's
// docsGroup), and is also kept
// in this browser (LISTS' store), the default for an address that names none,
// except flat, which lasts only the visit it was chosen in.
// By folder, a group is one folder of
// one repo. Each folder has a staging branch, docs/<folder with / as .>
// (docs/root for the repo root), as skills/hooks/doc-route.py names
// it; the group head carries that branch's facts: its pull request, commits
// ahead and behind, age, and checks once read.
//
// By branch, a group is one repo@branch, its head the branch's short name
// (claude/ dropped), its count, and that branch's pull request facts; the
// groups run largest first, each group's rows in the sort's order. A branch
// head holding more than one call also offers "Release all N" (one call has
// its own Release on its card): after a confirming tap it releases each
// call in the group in turn through UserCallForm.releaseCall, which reads the
// document and sends the answer exactly as the call form's Release does, and
// reports each call that failed on its row. A top folder or repo head is its
// name and count, largest first. At the inner level a head sits indented
// under its outer one and carries the same facts its facet gives it outside.
//
// A ROW IS ONE CALL: a document on one branch, so a document held on two
// branches is two rows. Where a call is held is not flagged on its row
// (owner, 2026-12-07): skills/user-calls/user-call.py's add refuses a call on
// an existing web-tools document held off its folder's staging branch, and
// the sessions panel names each call's branch as detail. A row's `off` (held
// anywhere but its folder's staging branch, in a repo that stages by folder:
// STAGED, mehrlander/web-tools, where skills/hooks/doc-route.py runs) is kept
// for the folder head, which speaks for that branch only while a row is held
// there.
//
// FLAGS, each computed from the reads above and shown on the row, its label
// leading its tip:
//   depends    an edit links to a Markdown file the default branch lacks; the
//              branch holding it is named where an open call holds it
//   landed     main already holds an edit's new text (`edits[].to`, its
//              whitespace folded), and, where `to` is short or only cuts
//              `from`, no longer holds its old text: the edit reached main
//              some other way, such as a direct commit. Drawn as a count of
//              such edits, each named in the tip. It replaced `stale` (the
//              branch's latest pull request merged or closed) on 2026-12-07,
//              since folder branches gather many sessions' edits and approved
//              ones often land on main directly; a working branch's pull
//              request state stays as detail in the tips.
// Not yet computed, since each costs a call per branch: a branch with no merge
// base, and a link target that is not Markdown.
//
// THE ROW'S OTHER MARKS:
//   authors    the document index's actual file contributors, including
//              direct edits, as tinted assistant marks beside the name.
//              Partial or missing history includes Unknown; filing and
//              reviewing a held edit do not establish contribution.
//   sessions   every session with an open call on the document, as a people
//              icon and count; a tap opens, under the row and
//              in its flow, each session and its calls. The assistant is
//              read, never guessed (kits/assistant-mark.js): Claude where the
//              session index names a claude.ai session, else the call's
//              branch prefix, else the one prefix the session's other calls
//              agree on, else unknown.
//   size       main's word count as a bar on the list's own scale (the widest
//              row shown is full), as the Map view's Components list draws
//              lines; a held call's words out and in are its red and green,
//              each where its edit sits in main's text (editSpots, read with
//              the landed test).
// Where each piece sits on the row is ROW's: the document's line (name,
// change, size) over its holders' line (landed, flags, sessions, critic,
// age), chosen from three trial layouts on 2026-12-07.
//
// Mounted by estate.js as x-data="docsHeld(cfg)":
//   cfg.activity()   an activity cache, { 'owner/repo': entry }; a host
//                    without one (the Docs view) leaves it out, and
//                    the pane reads state/activity.json from the registry once,
//                    leaving the PR columns and their tip detail empty if that
//                    read fails
//   cfg.query()      a query, applied to path, branch and question
//   cfg.select(id)   a row was tapped: the host shows call `id`; without it a
//                    row opens the call's page
//   cfg.selected()   the call id the host shows, marked in the list
//   cfg.onRows(ids)  the call ids in the order the list draws them, on change
//   cfg.keep(call)   whether a call belongs in the list (Props'
//                    &session= filter); without it every call does
//   cfg.onAnswer(id, entry)  a group release answered call `id`
//   cfg.registry()   the registry repo that holds state/docs.json and the
//                    activity cache
//   cfg.sessions()   the session index as { short id: { ask, agent } }, the
//                    agent a claude.ai session id or ''; without it the pane
//                    reads state/session-menu.json once
(() => {
  const FOLDER = 'docs/';
  // The view's reads on arrival and on a tap run as jobs (gh-boot.js, the job
  // ledger), so the Traffic page can say which calls they made and why.
  const asJob = (name, cause, fn) => window.__job ? window.__job(name, { cause }, fn) : fn();
  const folderPrefix = (ref) => (ref.startsWith(FOLDER) ? FOLDER : undefined);
  // The repos whose documentation is staged by folder.
  const STAGED = new Set(['mehrlander/web-tools']);
  const HELD_PRE = 'claude/docs-';
  const PAGES = 'https://mehrlander.github.io/web-tools/pages/';
  // The list's grouping in the address form (folder, branch,folder, none),
  // kept per browser.
  // What sets the two lists apart: the shell's keys, where the grouping is
  // kept, the grouping it opens on, and the facets its rows have.
  const LISTS = {
    props: { view: 'props', ev: 'web-tools:props-', picks: 'propsPicks', group: 'propsGroup', store: 'web-tools:docs-held:group', by: ['matter'] },
    docs: { view: 'docs', ev: 'web-tools:docs-', picks: 'docsPicks', group: 'docsGroup', store: 'web-tools:docs-list:group', by: ['repo', 'folder'],
            facets: ['repo', 'program', 'author', 'folder', 'top'] },
  };
  // The one declaration the pill row and the grouping are drawn from
  // (kits/list-facets.js). A row's folder and branch carry its repo, so two
  // repos' roots are two groups.
  // Repo, Program and Author are filters, each a pill row in the toolbar
  // whose label drags into the list to group by it.
  // The derived facets' values, in the order their groups run. Size bands
  // are the share of main's words a call removes plus adds: the thresholds
  // are the ones proposed in calls-docs-list-2cdqyz, to tune against the
  // list. A held row whose document main does not hold yet is "new".
  const DIRECTIONS = ['grows', 'shrinks', 'even', 'new'];
  const SIZE_BANDS = ['under 5%', '5 to 25%', 'over 25%', 'new'];
  const VERDICTS = ['passed', 'failed', 'no run'];
  const directionOf = (r) => {
    if (!r.held) return '';
    const d = r.delta || {};
    return d.isNew ? 'new' : d.add > d.del ? 'grows' : d.del > d.add ? 'shrinks' : 'even';
  };
  const sizeBandOf = (r) => {
    if (!r.held) return '';
    const d = r.delta || {};
    if (d.isNew) return 'new';
    if (!d.main) return '';
    const share = (d.del + d.add) / d.main;
    return share < 0.05 ? 'under 5%' : share <= 0.25 ? '5 to 25%' : 'over 25%';
  };
  const verdictOf = (r) => {
    if (!r.held) return '';
    const runs = r.call?.review?.runs || [], last = runs[runs.length - 1];
    return !last ? 'no run' : last.verdict === 'pass' ? 'passed' : 'failed';
  };
  const DERIVED_HEAD = {
    direction: { grows: 'Grows', shrinks: 'Shrinks', even: 'Even', new: 'New document' },
    size: { 'under 5%': 'Under 5% of the document', '5 to 25%': '5 to 25% of the document', 'over 25%': 'Over 25% of the document', new: 'New document' },
    verdict: { passed: 'Critic passed', failed: 'Critic tripped', 'no run': 'No critic run' },
  };
  const ALL_FACETS = [
    // A held row's matters (row.matterIds); an unheld row has none.
    { key: 'matter', label: 'Matter', icon: 'ph-target', value: (r) => (r.held ? r.matterIds : ''), group: true },
    { key: 'repo', label: 'Repo', icon: 'ph-book-bookmark', value: (r) => r.repo, filter: true, group: true },
    { key: 'program', label: 'Program', icon: 'ph-compass', value: (r) => r.program, filter: true, group: true },
    { key: 'author', label: 'Author', icon: 'ph-pen-nib', value: (r) => r.authors, filter: true, group: true },
    { key: 'folder', label: 'Folder', icon: 'ph-folder-simple', value: (r) => r.repo + ':' + r.dir, group: true },
    { key: 'branch', label: 'Branch', icon: 'ph-git-branch', value: (r) => (r.held ? r.repo + (r.ref ? '@' + r.ref : ' (' + holdDir(r.call) + ')') : ''), group: true },
    { key: 'top', label: 'Top folder', icon: 'ph-folders', value: (r) => r.top, group: true },
    // Three facts every held row already carries, as groupings (inquiry
    // calls-docs-list-2cdqyz, question 7): which way the edits move the
    // document, their size as a share of main's words, and the critic's last
    // verdict. Group levels only, so the toolbar keeps its rows; an unheld
    // row has none of the three and groups last.
    { key: 'direction', label: 'Direction', icon: 'ph-arrows-down-up', value: directionOf, group: true,
      rank: (v) => DIRECTIONS.indexOf(v) },
    { key: 'size', label: 'Size', icon: 'ph-ruler', value: sizeBandOf, group: true,
      rank: (v) => SIZE_BANDS.indexOf(v) },
    { key: 'verdict', label: 'Critic', icon: 'ph-seal-check', value: verdictOf, group: true,
      rank: (v) => VERDICTS.indexOf(v) },
  ];
  // The rows drawn at once; "Show more" draws the next as many. The index
  // holds about 15,000 documents across the estate.
  const PAGE = 200;
  const HUB = 'mehrlander/web-tools';
  // A CSV line's fields, quotes honored (docs/docs.csv has quoted commas).
  const csvRows = (text) => {
    const out = []; let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(f); f = ''; }
      else if (ch === '\n') { row.push(f); out.push(row); row = []; f = ''; }
      else if (ch !== '\r') f += ch;
    }
    if (f || row.length) { row.push(f); out.push(row); }
    return out;
  };
  const FLAGS = {
    depends: { icon: 'ph-link-break', tone: 'text-warning', label: 'Links ahead of main' },
  };
  // The landed mark: the merged pull request's icon and tone (prHead), since
  // it says the same thing about an edit.
  const LANDED = { icon: 'ph-git-merge', tone: 'text-secondary', label: 'Already on main' };
  // Per browser: { 'repo:path': { sha, calls: { id: [edit index] },
  // spots: { id: [[at, out, in]] } } }, the landed test's answers and the
  // edits' places against the main blob the index named.
  const LANDED_KEY = 'web-tools:docs-held:landed';
  // The documents' main blob shas from state/docs.json, 'repo:path' -> sha,
  // kept out of Alpine's reach like ASKED.
  const SHAS = new Map();
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  // The edits (by index) whose new text main already holds. A `to` long
  // enough to be distinctive counts once main holds it, unless main also
  // still holds `from` and `to` is only `from` cut down; a short `to` counts
  // only once `from` is gone. An edit with no new text, or none that differs,
  // is not judged.
  function landedEdits(main, edits) {
    const m = flat(main), out = [];
    (edits || []).forEach((e, i) => {
      const to = flat(e?.to), from = flat(e?.from);
      if (!to || to === from || !m.includes(to)) return;
      const fromGone = !from || !m.includes(from);
      if (to.length >= 24 ? fromGone || to.includes(from) : from && fromGone) out.push(i);
    });
    return out;
  }
  // Where each edit sits in main's text, for the size bar: [at, out, in],
  // `at` the share of main's words before the edit's old text, `out` and
  // `in` its words removed and added. An edit whose old text main does not
  // hold (landed, or never there) has no place and is left out.
  function editSpots(main, edits) {
    const m = flat(main), n = m ? m.split(' ').length : 0, out = [];
    if (!n) return out;
    for (const e of edits || []) {
      const from = flat(e?.from), i = from ? m.indexOf(from) : -1;
      if (i < 0) continue;
      const d = wordDelta(e.from, e.to);
      if (!d.del && !d.add) continue;
      const before = i ? m.slice(0, i).trim().split(' ').length : 0;
      out.push([Math.round(1000 * before / n) / 1000, d.del, d.add]);
    }
    return out;
  }
  const clip = (s, n = 60) => { const t = flat(s); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  // An edit's text as a reader reads it, on one line: what only structures
  // or styles the Markdown comes off and the words stay. A heading's hashes,
  // a list, quote or task marker, a code fence and a front-matter fence go;
  // a front-matter key goes from before its value; emphasis, strike and code
  // backticks go from around their words; a link keeps its text and drops its
  // address. Code is set aside first, so `<session>` in backticks is kept as
  // written, and a fenced block's lines are kept whole as code. A YAML block
  // indicator (`>-`, `|`) goes with its key. Owner, 2026-12-16: the matter
  // list's excerpts read as raw Markdown (`### Where things go - **\`chron/\`**: …`).
  // With { code: true }, each piece of code comes back between \u0001 and
  // \u0002, for mdHtml to set as code.
  const mdLine = (s, o = {}) => {
    const code = [];
    const keep = (c) => '\u0000' + (code.push(c) - 1) + '\u0000';
    let fenced = false;
    const lines = String(s || '').split('\n')
      .map((l) => {
        if (/^\s*(?:`{3,}|~{3,})/.test(l)) { fenced = !fenced; return null; }
        if (fenced) return l.trim() ? keep(l.trim()) : '';
        if (/^\s*(?:-{3,}\s*$|\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$)/.test(l)) return null;
        // A heading's text ends at a ' · ', so it does not run into the
        // sentence after it ("Where things go · chron/YYYY/MM/: …").
        const head = /^\s{0,3}#{1,6}\s+\S/.test(l);
        return l.replace(/(`+)([^`]+?)\1/g, (_, b, c) => keep(c.trim()))
          .replace(/^\s{0,3}#{1,6}\s+/, '').replace(/^(?:\s*>\s?)+/, '')
          .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').replace(/^\[[ xX]\]\s+/, '')
          .replace(/^[a-z][\w-]*:\s+(?=\S)/, '').replace(/^[>|][-+]?\s*$/, '')
          .replace(/^\s*\||\|\s*$/g, '').replace(/\s*\|\s*/g, ' · ') + (head ? ' ·' : '');
      })
      .filter((l) => l !== null);
    return flat(lines.join(' ').replace(/(?:\s*·)+\s*$/, '')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
      .replace(/<(https?:[^>\s]+)>/g, '$1').replace(/<\/?[a-z][^>]*>/gi, '')
      .replace(/(\*\*|__)(?=\S)(.+?)\1/g, '$2').replace(/~~(.+?)~~/g, '$1')
      .replace(/(^|[^\w*])\*(?=\S)([^*]+?)\*(?!\w)/g, '$1$2').replace(/(^|[^\w])_(?=\S)([^_]+?)_(?!\w)/g, '$1$2')
      .replace(/\u0000(\d+)\u0000/g, (_, i) => (o.code ? '\u0001' + code[i] + '\u0002' : code[i])));
  };
  // An edit's excerpt as HTML, clipped to n characters: mdLine's text,
  // escaped, its code set in a mono chip. A chip the clip cut is closed.
  const CODE_CHIP = '<code class="rounded bg-base-content/5 px-0.5 font-mono text-[0.85em] text-base-content/80">';
  const mdHtml = (s, n = 140) => {
    const t = clip(mdLine(s, { code: true }), n);
    return window.esc(t)
      .replace(/\u0001([^\u0002]*)(?:\u0002|$)/g, (_, c) => CODE_CHIP + c + '</code>').replace(/\u0002/g, '');
  };
  // The store folder a doc hold lies in: propositions/, doc-holds/ or doc-releases/.
  const holdDir = (c) => (c?.proposition ? 'propositions' : /^doc-holds\//.test(String(c?._path || '')) ? 'doc-holds' : 'doc-releases');
  // A word count in the row's few characters: 940, 2.8k, 15k.
  const compact = (n) => (n == null ? '' : n < 1000 ? String(n) : n < 9950 ? (n / 1000).toFixed(1) + 'k' : Math.round(n / 1000) + 'k');

  // An unheld row's stand-ins for the held facts the row template reads.
  // The branches branchAdds has asked about, kept out of Alpine's reach so
  // a getter's read does not write reactive state.
  const ASKED = new Set();
  const NO_FLAGS = Object.freeze([]);
  const NO_VERDICT = Object.freeze({ icon: '', tone: '', text: '', tip: '' });
  const NO_DELTA = Object.freeze({ del: 0, add: 0, isNew: false, main: null, tip: '' });
  const NO_SESSIONS = Object.freeze([]);

  // 'owner/repo@ref:path' -> { repo, ref, path }
  const parse = (f) => {
    const s = String(f || ''), i = s.indexOf(':');
    if (i < 0) return null;
    const head = s.slice(0, i), path = s.slice(i + 1), at = head.indexOf('@');
    return { repo: at < 0 ? head : head.slice(0, at), ref: at < 0 ? '' : head.slice(at + 1), path };
  };
  const kindOf = (ref) => (!ref ? 'release' : folderPrefix(ref) ? 'folder' : ref.startsWith(HELD_PRE) ? 'held' : 'other');
  // A folder's staging branch, as doc-route.py names it: '' is the root.
  const folderBranch = (dir) => FOLDER + (dir ? dir.replace(/\//g, '.') : 'root');
  // What a branch holds, in a reader's words: a folder branch is its folder.
  const branchLabel = (ref) => {
    const pre = folderPrefix(ref);
    if (pre) { const f = ref.slice(pre.length); return f === 'root' ? '/' : f.replace(/\./g, '/') + '/'; }
    if (ref.startsWith(HELD_PRE)) return ref.slice(HELD_PRE.length);
    return ref;
  };
  const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
  const words = (t) => String(t || '').split(/\s+/).filter(Boolean);
  // Words removed and added by one edit: a word-level LCS, falling back to
  // the two counts when the pair is too long to align cheaply.
  function wordDelta(from, to) {
    const a = words(from), b = words(to);
    if (a.length * b.length > 250000) return { del: a.length, add: b.length };
    const m = a.length, n = b.length, row = new Uint16Array(n + 1);
    for (let i = 1; i <= m; i++) {
      let prev = 0;
      for (let j = 1; j <= n; j++) {
        const keep = row[j];
        row[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(row[j], row[j - 1]);
        prev = keep;
      }
    }
    const same = row[n];
    return { del: m - same, add: n - same };
  }
  // The same, kept per edit: a matter's head asks again on every redraw.
  const deltas = new WeakMap();
  const deltaOf = (e) => { if (!deltas.has(e)) deltas.set(e, wordDelta(e.from, e.to)); return deltas.get(e); };
  // A link target in an edit's new text, as a path in the document's repo.
  function linkTargets(text, docPath, repo) {
    const out = new Set(), dir = dirOf(docPath);
    for (const m of String(text || '').matchAll(/\]\(([^)\s]+)\)/g)) {
      let t = m[1].replace(/[#?].*$/, '');
      if (!t) continue;
      const gh = t.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|tree)\/[^/]+\/(.+)$/);
      if (gh) { if (gh[1] !== repo) continue; t = gh[2]; }
      else if (/^[a-z]+:/i.test(t)) continue;
      else if (t.startsWith('/')) t = t.slice(1);
      else t = (dir ? dir + '/' : '') + t;
      const parts = [];
      for (const p of t.split('/')) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); }
      out.add(parts.join('/'));
    }
    return [...out];
  }
  const ago = (iso) => {
    const ms = Date.now() - Date.parse(iso || '');
    if (!isFinite(ms)) return '';
    const h = ms / 36e5;
    return h < 1 ? Math.max(1, Math.round(ms / 6e4)) + 'm' : h < 48 ? Math.round(h) + 'h' : Math.round(h / 24) + 'd';
  };

  const CONTROLS = `
        <!-- THE CONTROLS (owner, 2026-12-07): one row per filter,
             Repo, Program and Author, each led by its topic as a header label that
             takes no tap, then All and its values, each value counting the
             rows the other picks leave.
             A header label drags onto the grouping line to group by its
             topic; a tap on it does nothing. A row's flags show on
             the row, not as a filter. A host that names a slot (cfg.bar)
             gets these rows there, above its list and detail. -->
        <div class="flex min-w-0 flex-col gap-1">
        <div class="flex min-w-0 items-start gap-1" data-slot="frame:count-chips" data-docs-controls>
          <div class="flex min-w-0 flex-1 flex-col gap-0.5" data-slot="frame:filters" data-docs-filters>
            <template x-for="f in filterRows" :key="f.key">
              <div class="flex min-w-0 items-center gap-1" :data-docs-filter="f.key">
                <span :data-facet-label="f.key" :data-pill-drag="f.key" data-pill-from="row" :data-pill-scope="dragScope"
                      :data-title-tip="'Drag onto the grouping line or the list to group by ' + f.label.toLowerCase()"
                      class="flex w-24 shrink-0 cursor-grab items-center gap-1 text-xs font-medium uppercase tracking-wide text-base-content/50 select-none [-webkit-touch-callout:none]">
                  <i class="ph text-sm" :class="f.icon" aria-hidden="true"></i><span x-text="f.label"></span></span>
                <div class="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar pr-4 [mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)]">
                  <button type="button" @click="setPick(f.key, '')" :data-docs-pick="f.key + ':'"
                          class="shrink-0 px-2.5 py-0.5 rounded-full text-sm cursor-pointer transition-colors"
                          :class="!picks[f.key] ? 'bg-base-200 text-base-content' : 'text-base-content/60 hover:text-base-content'">All
                    <span class="font-mono text-xs tabular-nums" x-text="f.total"></span></button>
                  <template x-for="o in f.options" :key="o.value">
                    <button type="button" @click="setPick(f.key, picks[f.key] === o.value ? '' : o.value)" :data-docs-pick="f.key + ':' + o.value"
                            :data-title-tip="o.tip || null"
                            class="shrink-0 flex items-center gap-1 px-2.5 py-0.5 rounded-full text-sm cursor-pointer transition-colors"
                            :class="picks[f.key] === o.value ? 'bg-base-200 text-base-content' : 'text-base-content/60 hover:text-base-content'">
                      <span x-show="o.mark" class="inline-flex shrink-0" x-html="o.mark"></span>
                      <span x-text="o.label"></span><span class="font-mono text-xs tabular-nums" x-text="o.n"></span></button>
                  </template>
                </div>
              </div>
            </template>
          </div>
          <div class="flex shrink-0 items-center gap-1 text-sm text-base-content/60">
            <span x-show="asOf" class="text-xs text-base-content/50" data-docs-asof x-text="asOf ? 'as of ' + window.GH.ago(asOf) : ''"></span>
            <span x-show="loading" class="loading loading-spinner loading-xs"></span>
          </div>
        </div>
        </div>

`;

  // One group head, at either level, its group the Alpine variable `v`.
  // A matter's head is one line (owner, 2026-12-16: "they need a short name
  // to fit in our list"): its title, a link to the matter's page with its
  // why in the tip; a drafted matter's mark as an icon (ph-scribble-loop, not
  // a pencil, which reads as an edit control); the count; and a button that
  // copies a reference to the matter's held edits (copyMatter).
  const HEAD = (v) => `
              <header class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0 rounded-sm text-sm" :class="[${v}.level ? 'mt-0.5 border-b border-base-200 pl-4 pb-0.5 text-base-content/80' : 'border-b border-base-300 pb-0.5', ${v}.matter && ${v}.matter === focusMatter ? 'bg-primary/10' : '']" data-part="group" :data-docs-head="${v}.facet" :data-docs-head-value="${v}.value" :data-docs-matter="${v}.matter || null" @contextmenu.prevent="excludeGroup(${v}.facet, ${v}.value)">
                <i x-show="!${v}.mark" class="ph shrink-0 self-center text-base text-base-content/60" :class="${v}.icon" :data-title-tip="${v}.tip"></i>
                <span x-show="${v}.mark" class="inline-flex shrink-0 self-center" x-html="${v}.mark"></span>
                <template x-if="${v}.matter">
                  <span class="flex min-w-0 flex-1 basis-40 items-baseline gap-1.5">
                    <a :href="window.Matters?.page?.({ id: ${v}.matter })" target="_blank" rel="noopener" @click="matterLink($event, ${v}.matter)" class="min-w-0 truncate cursor-pointer text-base-content hover:text-primary"
                       :class="${v}.level ? '' : 'font-medium'" :data-title-tip="${v}.why" :data-title-tip-lead="${v}.label" :aria-label="${v}.label + ': open the matter page'"
                       data-docs-head-label data-docs-matter-page data-at="docs-matter-head" x-text="${v}.label"></a>
                    <i x-show="${v}.drafted" class="ph ph-scribble-loop shrink-0 self-center text-base text-base-content/50" role="img" aria-label="Drafted"
                       data-title-tip-lead="Drafted" data-title-tip="Drafted by a session from the release's own rationale, for the owner's review" data-docs-matter-drafted></i>
                    <!-- Copy a reference to the matter's held edits, to paste
                         into a conversation about them (owner, 2026-12-22).
                         A 44px target drawn round an icon-sized box, so the
                         line keeps its height; .stop keeps the tap off the
                         matter link and the group's fold. -->
                    <button type="button" @click.stop.prevent="copyMatter(${v})" data-docs-matter-copy
                            class="relative shrink-0 self-center cursor-pointer text-base-content/60 hover:text-primary before:absolute before:left-1/2 before:top-1/2 before:size-11 before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']"
                            :aria-label="copiedMatter === ${v}.matter ? 'Copied' : 'Copy reference to these edits'" :data-title-tip="copiedMatter === ${v}.matter ? 'Copied' : 'Copy reference to these edits'">
                      <i class="ph text-base" :class="copiedMatter === ${v}.matter ? 'ph-check text-success' : 'ph-copy'"></i></button>
                    <!-- Whether the matter's edits add or remove, in words
                         (owner, 2026-12-22): added less removed, over every
                         held document it covers. -->
                    <span x-show="${v}.net" class="ml-auto shrink-0 self-center rounded-full px-2 text-sm tabular-nums" data-docs-matter-net
                          :class="${v}.net?.tone" :data-title-tip="${v}.net?.tip" x-text="${v}.net?.text"></span></span>
                </template>
                <template x-if="!${v}.matter">
                  <span class="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    <span class="min-w-0 break-all font-mono text-base-content" :class="${v}.level ? '' : 'font-medium'" data-docs-head-label x-text="${v}.label"></span>
                    <span x-show="${v}.repoShort" class="text-base-content/60" x-text="${v}.repoShort"></span>
                    <span class="shrink-0 tabular-nums text-base-content/60" x-text="${v}.n"></span></span>
                </template>
                <span class="ml-auto flex flex-wrap items-baseline justify-end gap-x-2 text-base-content/60 @max-sm:w-full">
                  <template x-if="${v}.pr">
                    <a :href="${v}.pr.href" target="_blank" rel="noopener" class="inline-flex items-baseline gap-1 cursor-pointer hover:text-primary"
                       :class="${v}.pr.tone" :data-title-tip="${v}.pr.tip">
                      <i class="ph self-center" :class="${v}.pr.icon"></i><span class="tabular-nums" x-text="'#' + ${v}.pr.number"></span></a>
                  </template>
                  <button type="button" x-show="${v}.check" class="inline-flex cursor-pointer items-center gap-1 self-center hover:opacity-75" :class="${v}.check?.tone" :data-title-tip="${v}.check?.tip"
                          data-docs-check @click="readChecks(${v}.checkOf)">
                    <i class="ph self-center" :class="${v}.check?.icon"></i><span x-text="${v}.check?.text"></span></button>
                  <span x-show="${v}.drift" class="tabular-nums whitespace-nowrap" x-text="${v}.drift"
                        data-title-tip="Commits ahead of and behind the default branch"></span>
                  <span x-show="${v}.age" class="tabular-nums" x-text="${v}.age"></span>
                  <a x-show="${v}.branchHref" :href="${v}.branchHref" target="_blank" rel="noopener" aria-label="Open the branch"
                     class="cursor-pointer hover:opacity-75" data-title-tip="Open the branch">🌿</a>
                  <template x-if="${v}.branch && token && (${v}.rows.length > 1 || rel[${v}.key])">
                    <span class="inline-flex items-center gap-1" data-docs-release>
                      <span x-show="rel[${v}.key]?.busy" class="tabular-nums" x-text="'Releasing ' + (rel[${v}.key]?.at || 0) + '/' + ${v}.rows.length"></span>
                      <span x-show="!rel[${v}.key]?.busy && rel[${v}.key]?.fail" class="text-error tabular-nums"
                            x-text="(rel[${v}.key]?.ok || 0) + ' released, ' + (rel[${v}.key]?.fail || 0) + ' failed'"></span>
                      <button type="button" x-show="!rel[${v}.key]?.ask && !rel[${v}.key]?.busy" @click="askRelease(${v})" data-docs-release-all
                              class="cursor-pointer whitespace-nowrap text-sm hover:text-primary" :data-title-tip="'Release every call held on ' + ${v}.ref + ', one by one, each as its own Release would'"
                              x-text="'Release all ' + ${v}.rows.length"></button>
                      <template x-if="rel[${v}.key]?.ask && !rel[${v}.key]?.busy">
                        <span class="inline-flex items-center gap-1">
                          <button type="button" class="btn btn-primary btn-sm" @click="releaseGroup(${v})" data-docs-release-confirm
                                  x-text="'Release ' + ${v}.rows.length + (${v}.rows.length === 1 ? ' call' : ' calls')"></button>
                          <button type="button" class="btn btn-ghost btn-sm" @click="rel[${v}.key] = { ...rel[${v}.key], ask: false }">Cancel</button>
                        </span>
                      </template>
                    </span>
                  </template>
                </span>
              </header>
`;
  // ── A ROW'S PIECES, each drawn once and placed by the row layout ──────────
  // Every piece reads the row as `r`.
  const P = {
    // The document's kind, as a tinted icon (kits/doc-kinds.js).
    kind: (size = 'text-lg') => `
                    <span x-show="r.mark" class="inline-flex shrink-0" :class="r.mark?.ink"
                          :data-title-tip="r.mark?.tip" :data-title-tip-lead="r.path" :data-title-tip-repo="tipRepo(r.repo)" role="img" :aria-label="r.mark?.tip" data-docs-kind :data-kind="r.mark?.id"><i class="ph ${size}" :class="r.mark?.icon" aria-hidden="true"></i></span>`,
    // The name. It does not shrink, so the size bar beside it gives way first
    // (owner, 2026-12-16: names read "CLAUDE…." beside a full-width bar), and
    // is cut only when it alone is wider than the line, which then clips the
    // marks after it rather than widening the list.
    // Its repository's mark, where the rows around it come from several.
    repo: (v) => `
                    <span x-show="spansRepos(${v})" class="inline-flex shrink-0" x-html="spansRepos(${v}) ? markOf(r.repo) : ''" :data-title-tip="r.repo" role="img" :aria-label="r.repo" data-docs-repo></span>`,
    title: (lead = '') => `
                    <a :href="r.href" target="_blank" rel="noopener" class="min-w-[6ch] shrink truncate cursor-pointer text-base hover:text-primary" data-part="title"
                       :data-title-tip="r.question || r.path" :data-title-tip-lead="r.question ? r.path : null" :data-title-tip-repo="tipRepo(r.repo)" @click="if (cfg.select && !($event.metaKey || $event.ctrlKey || $event.shiftKey)) { $event.preventDefault(); cfg.select(r.id); }">${lead}<span x-text="shownName(r)" data-docs-name></span></a>`,
    // The flags, each one size and labelled by its tip's lead line.
    flags: `
                    <template x-for="f in r.flags" :key="f.key">
                      <i class="ph text-base" :class="[f.icon, f.tone]" :data-title-tip="f.tip" :data-title-tip-lead="f.label"
                         role="img" :aria-label="f.label + ': ' + f.tip" data-part="meta" :data-docs-flag="f.key"></i>
                    </template>`,
    // The edits main already holds: the merged pull request's icon.
    landed: `
                    <span x-show="r.landed" class="inline-flex items-center gap-0.5 tabular-nums" :class="LANDED.tone" data-part="meta" data-docs-landed
                          :data-title-tip="r.landed?.tip" :data-title-tip-lead="LANDED.label" role="img" :aria-label="LANDED.label + ': ' + (r.landed?.tip || '')">
                      <i class="ph text-base" :class="LANDED.icon" aria-hidden="true"></i><span x-text="r.landed?.n"></span></span>`,
    // The critic's last verdict. The run count and the filing date are in
    // its tip, not on the row (calls-docs-list-2cdqyz question 4).
    // A pass is what every hold here should have, so it goes unmarked and is
    // said in the words' tip: a check on each row read as the owner's approval. Its place is
    // kept, so the figures before it line up down the list.
    verdict: (cls = '') => `
                    <span x-show="r.held" class="inline-flex items-center gap-0.5 ${cls}" :class="[r.verdict.tone, r.verdict.pass && 'invisible @max-sm:hidden']" :data-title-tip="r.verdict.tip" :data-title-tip-lead="r.filed || null" data-docs-verdict>
                      <i class="ph text-base" :class="r.verdict.icon"></i></span>`,
    // In the Docs list, a document with a held edit: opens it in Props.
    held: `
                    <button type="button" x-show="!PROPS && heldAt.has(r.repo + ':' + r.path)" @click.stop="openProp(r)" data-docs-held-mark
                            data-title-tip="Open its held edit in Props" aria-label="Open its held edit in Props"
                            class="inline-flex shrink-0 items-center text-base-content/50 cursor-pointer hover:text-primary"><i class="ph ph-target text-base"></i></button>`,
    // Words out and in, or "new".
    delta: `
                    <span x-show="r.held" class="whitespace-nowrap text-base tabular-nums" :data-title-tip="r.delta.tip + (r.verdict.pass ? '. ' + r.verdict.tip : '')" :data-title-tip-lead="r.filed || null" data-docs-delta>
                      <span x-show="r.delta.isNew" class="text-info">new</span>
                      <span x-show="!r.delta.isNew" class="text-error" x-text="'−' + r.delta.del"></span>
                      <span x-show="!r.delta.isNew" class="text-success" x-text="'+' + r.delta.add"></span></span>`,
    // The governing program's mark (inquiry calls-docs-list-2cdqyz, question
    // 1): its icon, as the Inquiries rows draw it; on a held row with no
    // program, the empty mark. An unheld row with no program shows nothing.
    program: `
                    <span x-show="r.program || r.held" class="inline-flex shrink-0" :class="!r.program && '@max-sm:hidden'" data-docs-program :data-program="r.program || null"
                          x-html="programMark(r.program)"></span>`,
    // The sessions mark: the count of holding sessions, beside a people icon.
    // Hidden below the list's sm width, where the one-line row has no room
    // for it; the empty program mark is hidden there too.
    // Contributor marks belong to the document's line.
    // A tap opens the sessions under the row (sessOpen). One session goes
    // unmarked, its place kept: the pane's Claude mark opens it.
    sessions: `
                    <button type="button" x-show="r.sessions.length" @click.stop="openSessions(r)" data-docs-sessions :data-n="r.sessions.length"
                            :aria-expanded="sessOpen === r.id ? 'true' : 'false'" :data-title-tip="r.sessTip" :aria-label="r.sessTip"
                            class="inline-flex shrink-0 items-center gap-1 rounded text-base-content/50 cursor-pointer hover:text-base-content @max-sm:hidden" :class="[sessOpen === r.id && 'bg-primary/10', r.sessions.length < 2 && 'invisible']">
                      <i class="ph ph-users text-sm" aria-hidden="true"></i>
                      <span class="tabular-nums text-xs" x-text="r.sessions.length"></span></button>`,
    // The held edits a matter covers on this document: a count beside a
    // list icon, which opens them, numbered, under the row (owner,
    // 2026-12-16: "a list like that should be a dropdown from icon flair in
    // the list, so the list can be back to one row per item").
    edits: (v) => `
                    <button type="button" x-show="${v}.inMatter && r.held && matterEdits(${v}.inMatter, r).n" @click.stop="editsOpen = editsOpen === r.id ? '' : r.id" data-docs-matter-flair
                            :aria-expanded="editsOpen === r.id ? 'true' : 'false'" :data-title-tip="matterEdits(${v}.inMatter, r).tip" :aria-label="matterEdits(${v}.inMatter, r).tip"
                            class="inline-flex shrink-0 items-center gap-1 rounded text-base-content/50 cursor-pointer hover:text-base-content" :class="editsOpen === r.id && 'bg-primary/10'">
                      <i class="ph ph-list-numbers text-sm" aria-hidden="true"></i>
                      <span class="tabular-nums text-xs" x-text="matterEdits(${v}.inMatter, r).n"></span></button>`,
    // Loaded by default: an original the portable default skill ships a byte
    // copy of (alpineComponents/default-bundle.js); a tap opens the Docs
    // view's Default tab on that copy.
    byDefault: `
                    <template x-if="window.DefaultBundle?.isOriginal(r.repo, r.path)">
                      <button type="button" @click.stop="window.__app?.goDocs?.('default', { item: window.DefaultBundle.copyOf(r.path).path })"
                              class="inline-flex shrink-0 cursor-pointer items-center text-primary/70 hover:text-primary" data-docs-default
                              data-title-tip="Loaded by default: /portable:default ships a byte copy" aria-label="Loaded by default"><i class="ph ph-package text-base"></i></button>
                    </template>`,
    authors: `
                    <span class="inline-flex shrink-0 items-center gap-0.5" data-docs-authors
                          :data-title-tip="r.authorTip" :data-title-tip-lead="r.authors?.length > 1 ? 'File contributors' : null" :aria-label="r.authorTip" role="img" x-html="r.authorMarks"></span>`,
    // The size as a figure: main's words in a few characters, the full
    // count in its tip (owner, 2026-12-16: "remove the size line and put size
    // as figure"). A held row shows the size of its change alone, whose tip
    // gives the document's.
    size: `
                    <span x-show="!r.held && barOf(r).text" class="shrink-0 whitespace-nowrap text-base tabular-nums text-base-content/50" data-docs-size
                          :data-title-tip="barOf(r).tip" x-text="barOf(r).text"></span>`,
  };
  // THE SESSIONS UNDER A ROW, from its sessions mark: each session holding
  // the document, its calls under it. In the row's own flow, so it pushes
  // the rows below down and covers none of them (it was a panel-tip over
  // the list until 2026-12-07); a second tap on the mark, or a call picked
  // in it, shuts it.
  const SESSIONS = (indent) => `
                  <template x-if="sessOpen === r.id">
                    <div class="mt-1 mb-1 flex min-w-0 flex-col gap-2 rounded-lg bg-base-200/60 px-2.5 py-2 text-sm ${indent}" data-docs-sessions-tip
                         role="region" aria-label="Sessions holding this document">
                      <template x-for="s in r.sessions" :key="s.short">
                        <div class="flex min-w-0 flex-col gap-0.5" :data-docs-session="s.short">
                          <div class="flex min-w-0 items-center gap-1.5">
                            <span class="inline-flex shrink-0" x-html="s.mark" :data-title-tip="s.who" role="img" :aria-label="s.who"></span>
                            <a :href="s.href" target="_blank" rel="noopener" class="min-w-0 flex-1 truncate cursor-pointer hover:text-primary"
                               :data-title-tip="'Open session ' + s.short" x-text="s.title"></a>
                            <span class="shrink-0 font-mono text-xs text-base-content/50" x-text="s.short"></span>
                          </div>
                          <template x-for="k in s.calls" :key="k.id">
                            <div class="flex min-w-0 flex-col pl-5.5" :data-docs-session-call="k.id">
                              <button type="button" @click="pickCall(k.id)" class="min-w-0 truncate text-left cursor-pointer hover:text-primary"
                                      :class="k.own ? 'text-base-content' : 'text-base-content/70'" :data-title-tip="k.own ? 'This row\\'s call' : 'Show this call'" x-text="k.question"></button>
                              <span x-show="k.about" class="min-w-0 truncate text-base-content/60" data-docs-session-about x-text="k.about"></span>
                              <div class="flex min-w-0 items-center gap-x-2 text-base-content/60">
                                <span class="shrink-0 font-mono text-xs" x-text="k.date"></span>
                                <span class="inline-flex min-w-0 items-center gap-1 font-mono text-xs" :data-title-tip="k.branchTip">
                                  <i class="ph ph-git-branch text-sm"></i><span class="truncate" x-text="k.branch"></span></span>
                                <span class="inline-flex shrink-0 items-center gap-0.5" :class="k.verdict.tone" :data-title-tip="k.verdict.tip">
                                  <i class="ph" :class="k.verdict.icon"></i><span x-text="k.verdict.text"></span></span>
                                <span x-show="k.landed" class="inline-flex shrink-0 items-center gap-0.5" :class="LANDED.tone" :data-title-tip="k.landed?.tip">
                                  <i class="ph" :class="LANDED.icon"></i><span x-text="k.landed?.n"></span></span>
                              </div>
                            </div>
                          </template>
                        </div>
                      </template>
                    </div>
                  </template>`;
  // THE ROW. One line beside the kind's icon (owner, 2026-12-16: "Collapse
  // the row below to same line with the icons"): the name and its marks,
  // then the landed count and flags, the words out and in, the size as a
  // figure, the sessions and the critic's verdict. The lines below describe
  // the two-line layout it replaced.
  // Formerly two lines beside the kind's icon. The first is the document:
  // the name, then the call's words out and in beside the size bar that
  // marks where they sit, the bar in a column at the right so the bars line
  // up down the list (owner, 2026-12-07: "size bar possibly should go on the
  // top line"). The second is who holds it and where it stands: the landed
  // count and the flags at the left, the sessions and the critic's verdict
  // at the right. An unheld row with no flag is the first line alone. Below
  // the list's sm width the words out and in move to the second line, which
  // has room, and the first line keeps the name whole.
  const ROW = (v) => `
                  <div class="grid min-w-0 grid-cols-[1.25rem_minmax(0,1fr)] items-center gap-x-1.5">
                    <span class="flex h-6 items-center">${P.kind()}</span>
                    <div class="flex min-w-0 items-center gap-2 overflow-hidden @max-sm:gap-1.5" data-docs-meta data-at="docs-row-meta">${P.repo(v)}${P.title()}${P.held}${P.program}${P.byDefault}${P.authors}
                      <span class="flex-1"></span>${P.landed}${P.flags}
                      <template x-if="r.held"><span class="shrink-0">${P.delta}</span></template>${P.size}${P.edits(v)}${P.sessions}${P.verdict()}
                    </div>
                  </div>`;
  // One group's rows, its group the Alpine variable `v`.
  const ROWS = (v) => `
              <template x-for="r in ${v}.rows" :key="r.id">
                <div class="min-w-0 border-b border-base-200 py-1 pr-1 rounded-sm" data-part="item"
                     :data-docs-row="r.id" :data-key="(r.held ? 'call:' : '') + r.id" :data-held="r.held ? 'yes' : 'no'" tabindex="-1" @click="tapRow($event, r)"
                     :class="[cfg.select && 'cursor-pointer', ${v}.level ? 'pl-10' : ${v}.facet ? 'pl-6' : 'pl-1', isPicked(r) ? 'bg-primary/10' : 'hover:bg-base-200/50']" :aria-current="isPicked(r) ? 'true' : null">
${ROW(v)}
                  <template x-if="${v}.inMatter && r.held && editsOpen === r.id">
                    <div class="mt-1 mb-1 ml-[1.625rem] flex min-w-0 flex-col gap-0.5 rounded-lg bg-base-200/60 px-2.5 py-2 text-sm text-base-content/80" data-docs-matter-edits data-at="docs-matter-edits"
                         role="region" aria-label="The held edits this matter covers">
                      <span x-show="matterEdits(${v}.inMatter, r).head" class="text-base-content/60" x-text="matterEdits(${v}.inMatter, r).head"></span>
                      <template x-for="e in matterEdits(${v}.inMatter, r).lines" :key="e.n">
                        <span class="flex min-w-0 gap-1.5"><span class="w-4 shrink-0 text-right tabular-nums text-base-content/50" x-text="e.n"></span><span class="min-w-0 truncate" x-html="e.html" :data-title-tip="e.tip"></span></span>
                      </template>
                    </div>
                  </template>
${SESSIONS('ml-[1.625rem]')}
                  <span x-show="relErr[r.id]" class="block text-sm text-error" data-docs-release-err x-text="relErr[r.id]"></span>
                </div>
              </template>
`;

  document.addEventListener('alpine:init', () => Alpine.data('docsHeld', (cfg = {}) => {
   const L0 = LISTS[cfg.list] || LISTS.props, PROPS = L0 === LISTS.props;
   const FACETS = L0.facets ? ALL_FACETS.filter((f) => L0.facets.includes(f.key)) : ALL_FACETS;
   const facetOf = (k) => FACETS.find((f) => f.key === k);
   // The grouping an address value names: `inquiry`, the Calls view's, and
   // no value, leave it to this browser's last choice, else the default.
   const readBy = (a = window.__app?.[L0.group]) => {
     const L = window.ListFacets;
     if (!L) return [...L0.by];
     if (a && a !== 'inquiry') return L.read(a, FACETS, L0.by);
     // A flat list lasts the visit it was chosen in: a remembered 'none'
     // opens on the default instead (owner, 2026-12-07).
     try { const k = L.read(localStorage.getItem(L0.store), FACETS, L0.by); return k.length ? k : [...L0.by]; } catch { return [...L0.by]; }
   };
   // The picks an address names (the shell's), as the list holds them.
   const readPicks = (a = window.__app?.[L0.picks]) => ({ repo: a?.in || '', program: a?.watch || '', author: a?.author || '' });
   // The unheld documents' rows, built once per read and frozen, so Alpine
   // does not wrap 15,000 objects; and the last filtered list, kept until
   // what it was drawn from changes.
   const memo = { q: null, k: [] };
   return {
    cfg, PROPS, PAGE, LANDED,
    loading: true, error: '',
    calls: [], allCalls: [], docIndex: null, authorsIndex: null, authorsAt: 0, branchHas: {}, hubDocs: null, programs: {}, programsAt: 0, progs: {}, activity: null,
    docRows: Object.freeze([]),
    checks: {}, checksBusy: false, _onGroup: null, _onPicks: null, _onMatter: null,
    sort: 'new',
    picks: readPicks(),   // repo, program, author
    limit: PAGE,          // the rows drawn; Show more adds a page
    by: readBy(),     // the grouping in force, outer level first (ListFacets)
    dragScope: PROPS ? 'docs-held' : 'docs-list',   // the pill drags' scope (kits/pill-drag.js)
    facetsReady: !!(window.ListFacets && window.PillDrag),
    // A branch group's release: rel[groupKey] = { ask, busy, at, ok, fail },
    // and relErr[callId] the message a failed release left on its row.
    rel: {}, relErr: {},
    // The landed test's answers, call id -> [edit index], and where each
    // call's edits sit in main's text, call id -> [[at, out, in]] (readLanded);
    // the session index where no host hands it over; the row whose sessions
    // are open under it, or ''.
    landed: {}, spots: {}, sessIdx: {}, sessOpen: '',
    // The held records and matters that did not read, [{ id, error }] of each,
    // and why no matter did.
    unreadHolds: [], unreadMatters: [], mattersErr: '',
    // The matter store (kits/matters.js) and the matter an address named.
    asOfs: { holds: 0, matters: 0 }, holdsAt: 0, mattersReadAt: 0,
    matters: [], focusMatter: (PROPS && window.__app?.propsMatter) || '',
    // The matter whose reference was just copied (copyMatter), for its check.
    copiedMatter: '',
    // The row whose matter edits are open under it, or ''.
    editsOpen: '',
    get token() { return window.TOKEN || window.ghAuth?.resolve?.() || ''; },

    template() { return `
      <div class="@container flex min-w-0 flex-col gap-2" data-docs-held>
        <p x-show="!loading && !token" class="text-base text-base-content/60">Documentation is listed from the private registry: add a token on Repos.</p>
        <div x-show="error" class="alert alert-error px-3 py-2"><i class="ph ph-warning-circle"></i><span x-text="error"></span></div>
        <p x-show="leftOut" class="text-sm text-error break-words" x-text="leftOut" :data-title-tip="leftOutTip || null" data-docs-unread></p>

<!--CONTROLS-->
        <p x-show="!loading && token && !shown.length && !(PROPS && !calls.length && (error || leftOut))" class="text-base text-base-content/60"
           x-text="PROPS && !calls.length ? 'No documentation is held.' : 'No document matches.'"></p>

        <div class="flex min-w-0 flex-col gap-2 rounded data-[pill-armed]:outline-2 data-[pill-armed]:outline-dashed data-[pill-armed]:-outline-offset-1 data-[pill-armed]:outline-[color-mix(in_oklab,var(--color-primary)_55%,transparent)] data-[pill-over]:outline-solid data-[pill-over]:outline-[var(--color-primary)] data-[pill-over]:bg-primary/10" data-pattern="list" data-part="list" data-group-drop
             data-pill-zone="list" :data-pill-scope="dragScope">
          <!-- THE LIST'S HEAD (owner, 2026-12-07): the grouping line
               (kits/list-facets.js's breadcrumb) heads the list it groups,
               apart from the filters above, with the row order at its
               right as a menu. -->
          <div class="flex min-w-0 items-center gap-2 border-b border-base-300 pb-1" data-docs-list-head>
            <div class="flex min-w-0 flex-1" x-html="groupRowHtml"></div>
            <span x-show="!PROPS" class="shrink-0 pr-1 text-xs text-base-content/50" data-docs-size-head>words</span>
            <span x-show="PROPS" class="relative flex shrink-0 items-center" x-data="{ open: false }" @click.outside="open = false" @keydown.escape="open = false">
              <button type="button" @click="open = !open" data-docs-sort :data-sort="sort"
                      class="flex cursor-pointer items-center gap-1 rounded px-1 text-sm text-base-content/60 hover:bg-base-200" aria-label="Order the rows">
                <span x-text="sort === 'new' ? 'Newest' : 'Smallest'"></span><i class="ph ph-caret-down text-xs text-base-content/40" aria-hidden="true"></i></button>
              <ul x-show="open" x-cloak class="menu menu-sm absolute right-0 top-full z-30 mt-1 w-max rounded-box border border-base-300 bg-base-100 p-1 shadow-lg" data-docs-sort-menu>
                <li><button type="button" data-docs-sort-pick="new" @click="open = false; sort = 'new'" :class="sort === 'new' && 'menu-active'">
                  <i class="ph ph-calendar-dots" aria-hidden="true"></i>Newest first</button></li>
                <li><button type="button" data-docs-sort-pick="small" @click="open = false; sort = 'small'" :class="sort === 'small' && 'menu-active'">
                  <i class="ph ph-sort-ascending" aria-hidden="true"></i>Smallest change first</button></li>
              </ul>
            </span>
          </div>
          <!-- Up to two levels: an outer group's head, then its rows, or its
               inner groups each with an indented head of its own. Flat, one
               group with no head. -->
          <template x-for="g in groups" :key="g.key">
            <section class="min-w-0" :data-docs-group="g.facet ? g.key : null">
              <!-- One size for the list (html-style rules 6 and 7): names in
                   text-base, a path in mono only because it is one, and the
                   facts in text-sm. A row sits one step in, under the
                   group's icon, and takes two lines by design, laid out by
                   ROW. Grouped by branch,
                   the head names the branch, so a row does not. -->
              <template x-if="g.facet">
${HEAD('g')}
              </template>
              <template x-if="!g.groups">
                <div class="min-w-0">
${ROWS('g')}
                </div>
              </template>
              <template x-for="h in (g.groups || [])" :key="h.key">
                <div class="min-w-0" :data-docs-group="h.key">
${HEAD('h')}
${ROWS('h')}
                </div>
              </template>
            </section>
          </template>
          <!-- The rows past the page, drawn on request. -->
          <button type="button" x-show="more > 0" @click="limit += PAGE" data-docs-more
                  class="self-start flex items-center gap-1.5 px-1 py-1 text-sm text-base-content/60 cursor-pointer hover:text-primary">
            <i class="ph ph-caret-down"></i><span x-text="'Show ' + Math.min(more, PAGE) + ' more of ' + more"></span></button>
        </div>
      </div>`; },

    init() {
      if (window.TitleTip) window.TitleTip.repoMark = (repo) => this.markOf(repo);
      const bar = this.cfg.bar ? '<template x-teleport="' + this.cfg.bar + '">' + CONTROLS + '</template>' : CONTROLS;
      this.$el.innerHTML = this.template().replace('<!--CONTROLS-->', bar);
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      // The grouping kit and the pill drag, where the host has not loaded
      // them yet.
      const kits = Promise.all([window.ListFacets || window.gh?.load?.('kits/list-facets.js'),
                                window.PillDrag || window.gh?.load?.('kits/pill-drag.js'),
                                window.PanelTip || window.gh?.load?.('kits/panel-tip.js')]);
      kits.then(() => {
        if (!this.facetsReady) { this.by = readBy(); this.facetsReady = true; }
        this._offDrag = window.PillDrag.on(this.dragScope, { drop: (d) => this.dropPill(d), tag: (d) => window.ListFacets.tag(this.by, d, (k) => this.facetLabel(k)),
                                                            still: (d, el) => window.ListFacets.peek(this.dragScope, d.key, el, { pinned: true }) });
        // Interactive values card (ListFacets.peekOn): each distinct value
        // counted against the other filters, with exclusion checkboxes,
        // All/None, Default (for Held), and Only.
        this._offPeek = window.ListFacets.peekOn(this.dragScope, (k) => {
          const f = facetOf(k), L = window.ListFacets;
          if (!f) return null;
          const pairs = L.facetCounts(this.queried, FACETS, k, this.picks);
          const all = this.allValuesOf(k);
          const cur = this.picks[k] || '';
          return {
            title: f.label,
            icon: f.icon,
            filterable: true,
            pick: cur,
            defaultPick: '',
            items: pairs.map(([v, n]) => ({
              value: v,
              checked: L.isValueIncluded(cur, v),
              text: k === 'author' ? this.authorLabel(v) : v === L.NONE ? 'none' : v,
              n,
            })),
            onToggle: (v) => this.setPick(k, L.toggleValue(this.picks[k] || '', v, all)),
            onOnly: (v) => this.setPick(k, L.onlyValue(v)),
            onAll: () => this.setPick(k, ''),
            onNone: () => this.setPick(k, '!*'),
            onReset: () => this.setPick(k, ''),
          };
        });
      }).catch((e) => { this.error = 'Could not load the grouping: ' + (e?.message || e); });
      // An address naming picks while the list is mounted (goDocs).
      this._onPicks = () => { this.picks = readPicks(); this.limit = PAGE; this.reveal(); };
      document.addEventListener(L0.ev + 'picks', this._onPicks);
      this.$watch(() => this.cfg.selected?.() || '', () => this.reveal());
      this.reveal();
      // An address naming a grouping while the list is mounted (goDocs);
      // `inquiry`, the Calls view's, and none leave the list as it is.
      this._onGroup = (e) => {
        const v = e.detail?.group;
        if (v && v !== 'inquiry' && this.facetsReady) this.by = window.ListFacets.read(v, FACETS, L0.by);
      };
      document.addEventListener(L0.ev + 'group', this._onGroup);
      // An address naming a matter (goDocs's opts.matter).
      this._onMatter = (e) => this.showMatter(e.detail?.matter || '');
      document.addEventListener(L0.ev + 'matter', this._onMatter);
      if (this.cfg.onRows) this.$watch(() => (this.loading ? '' : this.shown.length) + '\n' + this.order.join('\n'), () => this.cfg.onRows(this.order, this.loading ? null : this.shown.length));
      // Its re-read, declared for the view it is mounted in, so the FAB's
      // Refresh section and Ctrl or Cmd+R reach it (kits/view-declarations.js).
      // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
      // what the rows are built from, for the FAB sidebar's Data tab and
      // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
      if (PROPS) window.ViewDeclarations?.declare?.('props', { model: /* view-model */ {
        shape: 'collection', row: 'One held document of a proposition.',
        key: 'the hold id',
        sources: [
          { source: 'mehrlander/web-tools-private:doc-holds/*.json', kind: 'file', role: 'base', cache: 'indexedDB:web-tools-doc-releases/blobs', note: 'held rows; listed by GET git/trees/main:doc-holds, always fetched' },
          { source: 'mehrlander/web-tools-private:doc-releases/*.json', kind: 'file', role: 'base', cache: 'indexedDB:web-tools-doc-releases/blobs', note: 'the older folder of the same records; doc-holds/ wins on a shared id' },
          { source: 'mehrlander/web-tools-private:doc-holds/*.decisions.jsonl', kind: 'file', role: 'joined', on: 'hold id (file name)', cache: 'indexedDB:web-tools-doc-releases/blobs', note: 'a hold leaves the list once its last decision line settles every edit, and stays while any is undecided; doc-releases/ is read the same way' },
          { source: 'mehrlander/web-tools-private:propositions/{n}.json', kind: 'file', role: 'base', cache: 'indexedDB:web-tools-propositions/blobs', note: 'held rows, one per document of a proposition; the proposition is also the matter its rows group under' },
          { source: 'mehrlander/web-tools-private:propositions/{n}.decisions.jsonl', kind: 'file', role: 'joined', on: 'proposition number, document and draft', cache: 'indexedDB:web-tools-propositions/blobs', note: 'a document leaves the list once its last decision line settles every edit' },
          { source: 'mehrlander/web-tools-private:propositions/ids.json', kind: 'file', role: 'joined', on: 'old hold id or matter id', cache: 'indexedDB:web-tools-propositions/blobs', note: 'drops the doc-holds/, doc-releases/ and matters/ records a proposition has replaced' },
          { source: 'mehrlander/web-tools-private:state/docs.json', kind: 'file', role: 'joined', on: 'repository and path', note: 'word count, whether main has the document, and its file contributors' },
          { source: 'mehrlander/web-tools-private:matters/*.json', kind: 'file', role: 'joined', on: 'hold id', cache: 'indexedDB:web-tools-matters/blobs', note: 'the default grouping' },
          { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'joined', on: 'repository and branch name', note: 'pull request state, and the head sha for contributors' },
          { source: 'mehrlander/web-tools-private:.web-tools.json', kind: 'file', role: 'joined', on: 'repository and path under a program\'s watches', note: 'the program' },
          { source: 'mehrlander/web-tools-private:{program icon path}.svg', kind: 'file', role: 'joined', on: 'program name', note: 'the program\'s mark on the row, where its declaration names an SVG' },
          { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'repository', note: 'the registry\'s hidden list: a hidden repository\'s documents are left out; the shell reads it and the view asks the shell' },
          { source: 'mehrlander/web-tools-private:state/session-menu.json', kind: 'file', role: 'joined', on: 'short session id', note: 'read by the enclosing waiting component; this file reads it only where no host hands it over' },
          { source: '{owner}/{repo}:{path}', kind: 'file', role: 'joined', on: 'repository and path', cache: 'localStorage:web-tools:docs-held:landed', note: 'main\'s text of each held document: edits already landed and where each sits; also the selected document\'s text beside the list' },
          { source: 'GET /repos/{owner}/{repo}/compare/main...{ref}', kind: 'endpoint', role: 'joined', on: 'repository and branch', note: 'whether the branch adds a file the edit links to' },
          { source: 'GET /repos/{owner}/{repo}/commits/{head}/check-runs', kind: 'endpoint', role: 'joined', on: 'repository and branch', note: 'on a tap, for a branch head' },
        ],
      } /* /view-model */ });
      else window.ViewDeclarations?.declare?.('docs', { model: /* view-model */ {
        tabs: [
          { tab: '',
            shape: 'collection', row: 'One document on main.',
            key: 'doc:owner/repo:path',
            sources: [
              { source: 'mehrlander/web-tools:docs/docs.csv', kind: 'file', role: 'base', note: 'the hub\'s documents and their word counts' },
              { source: 'mehrlander/web-tools-private:state/docs.json', kind: 'file', role: 'base', note: 'every other repository\'s documents, with word counts and file contributors; the hub\'s contributors too' },
              { source: 'mehrlander/web-tools-private:.web-tools.json', kind: 'file', role: 'joined', on: 'repository and path under a program\'s watches', note: 'the program' },
              { source: 'mehrlander/web-tools-private:{program icon path}.svg', kind: 'file', role: 'joined', on: 'program name', note: 'the program\'s mark on the row, where its declaration names an SVG' },
              { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'repository', note: 'the registry\'s hidden list: a hidden repository\'s documents are left out; the shell reads it and the view asks the shell' },
              { source: 'mehrlander/web-tools-private:propositions/{n}.json', kind: 'file', role: 'joined', on: 'repository and path', cache: 'indexedDB:web-tools-propositions/blobs', note: 'whether an edit is held, for the mark that opens it in Props; the older doc-holds/ and doc-releases/ records are read the same way' },
              { source: '{owner}/{repo}:{path}', kind: 'file', role: 'joined', on: 'repository and path', note: 'the selected document\'s text beside the list' },
            ],
          },
          { tab: 'default',
            shape: 'collection', row: 'One part of the portable default skill.',
            key: 'the file path',
            sources: [
              { source: 'memory:window.DefaultBundle.PARTS', kind: 'browser', role: 'base', note: 'the six parts, their role, source and hooks, written in the code' },
            ],
          },
          { tab: 'sources',
            shape: 'collection', row: 'One source of context a session loads.',
            key: 'the row id',
            sources: [
              { source: 'mehrlander/web-tools:docs/context-sources.csv', kind: 'file', role: 'base' },
            ],
          },
          { tab: 'invocations',
            shape: 'collection', row: 'One invocation.',
            key: 'the item id',
            sources: [
              { source: 'mehrlander/web-tools-private:lists/invocations.json', kind: 'file', role: 'base' },
            ],
          },
          { tab: 'skills',
            shape: 'collection', row: 'One skill: of this repository, of another repository, written by an outside author, or retired.',
            key: 'the set (yours, estate, outside or retired) and the skill name or outside skill id, with the repository for another repository\'s skill',
            sources: [
              { source: 'mehrlander/web-tools:skills/manifest.csv', kind: 'file', role: 'base', note: 'this repository\'s skills' },
              { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'base', note: 'other repositories\' skills, from the align.skills entry of each, else config.skills' },
              { source: 'mehrlander/web-tools:docs/upstream-skills.csv', kind: 'file', role: 'base', note: 'outside skills not yet adapted or vendored; also the Source link of a skill whose folder its ours column names' },
              { source: 'mehrlander/web-tools:archive/skills/archive.csv', kind: 'file', role: 'base', note: 'retired skills' },
              { source: 'mehrlander/web-tools:docs/portable.csv', kind: 'file', role: 'joined', on: 'skill folder name in path', note: 'the command, on the picked skill\'s card and in the text the search matches' },
              { source: 'mehrlander/web-tools:docs/vocabularies.csv', kind: 'file', role: 'joined', on: 'group value and upstream status value', note: 'the subject headings and the status badge' },
              { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'joined', on: 'skill name', note: 'sessions that invoked the skill, in all and by week' },
              { source: 'mehrlander/web-tools:pages/pages.csv', kind: 'file', role: 'joined', on: 'skill name (label of a skill-demos row)', note: 'the skill\'s page' },
              { source: 'GET /repos/mehrlander/web-tools-private/contents/skill-outputs', kind: 'endpoint', role: 'joined', on: 'skill name (folder name)', note: 'the mark for private outputs; the folder is listed again for the picked skill' },
              { source: 'mehrlander/web-tools-private:skill-outputs/{skill}/{run}/output.json', kind: 'file', role: 'joined', on: 'skill name', note: 'on the picked skill\'s card' },
              { source: 'mehrlander/web-tools:data/skill-flows/index.json', kind: 'file', role: 'joined', on: 'skill name', note: 'on the picked skill\'s card: which skills have a drawn process' },
              { source: '{owner}/{repo}:{skill folder}/SKILL.md', kind: 'file', role: 'joined', on: 'the skill\'s address', note: 'on the picked skill\'s card' },
              { source: 'GET /repos/{owner}/{repo}/contents/{skill folder}', kind: 'endpoint', role: 'joined', on: 'the skill\'s address', note: 'on the picked skill\'s card: the files beside SKILL.md' },
            ],
          },
          { tab: 'growth',
            shape: 'collection', row: 'One documentation file.',
            key: 'the file path in the chosen repository',
            sources: [
              { source: '{owner}/{repo}:{growth payload}', kind: 'file', role: 'base', note: 'words and edits at each sample; the payload of the repository picked above the chart, data/doc-growth/web-tools.json for this one' },
              { source: 'mehrlander/web-tools-private:state/doc-reads.json', kind: 'file', role: 'joined', on: 'repository and file path', note: 'sessions that opened the file; on the background branch' },
            ],
          },
          { tab: 'policy',
            shape: 'collection', row: 'One house policy.',
            key: 'the first h: name on its heading, else its title',
            sources: [
              { source: 'mehrlander/web-tools:docs/house-policies.md', kind: 'file', role: 'base', note: 'one ### heading per policy, under its ## group' },
              { source: 'mehrlander/web-tools:docs/QUALIFIED-WRITING.md', kind: 'file', role: 'joined', on: 'the policy\'s link to the document', note: 'the diagram on the card of the policy it backs' },
            ],
          },
          { tab: 'themes',
            shape: 'mixed', row: 'One group of files that share identical text, or one pair of files with similar wording.',
            key: 'the file paths of the group or pair',
            sources: [
              { source: 'mehrlander/web-tools:docs/themes.csv', kind: 'file', role: 'base', note: 'pairs of files that share a run of identical words; pairs over the slider\'s threshold are joined into groups' },
              { source: 'mehrlander/web-tools:data/doc-overlap/matches.csv', kind: 'file', role: 'base', note: 'similar passages; a pair inside a group is listed on the group\'s card instead of as its own row' },
              { source: 'mehrlander/web-tools:data/doc-overlap/docs.csv', kind: 'file', role: 'joined', on: 'file path', note: 'on the picked row\'s card: the share of each file that a pair repeats, and the file version the passage positions were measured on' },
              { source: 'mehrlander/web-tools:docs/portable.csv', kind: 'file', role: 'joined', on: 'file path', note: 'with the skills/ folder, whether the file leaves this repository, for the to review mark' },
              { source: 'mehrlander/web-tools:{path}', kind: 'file', role: 'joined', on: 'file path', note: 'on the picked row\'s card: the text the shared runs are cut from' },
            ],
          },
          { tab: 'glossary',
            shape: 'collection', row: 'One term.',
            key: 'the term',
            sources: [
              { source: 'mehrlander/web-tools:docs/glossary/terms.csv', kind: 'file', role: 'base' },
              { source: 'mehrlander/web-tools:docs/glossary/senses.csv', kind: 'file', role: 'joined', on: 'term', note: 'its meanings, each with a domain and a home document' },
              { source: 'mehrlander/web-tools:docs/glossary/stats.csv', kind: 'file', role: 'joined', on: 'term', note: 'uses, files, folders and importance' },
            ],
          },
          { tab: 'comments',
            shape: 'collection', row: 'One code file with a comment that matches the filters.',
            key: 'the file path in the chosen repository',
            sources: [
              { source: '{owner}/{repo}:{comments payload}', kind: 'file', role: 'base', note: 'the payload of the repository picked above the list, data/comments/web-tools.json for this one; one entry per file, with its comment blocks' },
              { source: '{owner}/{repo}:{path}', kind: 'file', role: 'joined', on: 'file path', note: 'on the picked row\'s card: the file\'s text' },
            ],
          },
          { tab: 'zoning',
            shape: 'collection', row: 'One kind of Markdown file that one desk keeps in one zone.',
            key: 'the zone, the desk, and the band group with the kind label',
            sources: [
              { source: 'mehrlander/web-tools-private:research/2026-11-22-doc-catalog-codes/catalog-view.json', kind: 'file', role: 'base', note: 'the files, and the hierarchy of bands and groups' },
              { source: 'mehrlander/web-tools-private:research/2026-11-22-doc-catalog-codes/group-files.json', kind: 'file', role: 'base', note: 'the files outside the catalog' },
              { source: 'mehrlander/web-tools-private:research/2026-11-22-doc-catalog-codes/zoning.csv', kind: 'file', role: 'joined', on: 'repository and folder prefix', note: 'the zone; the longest matching prefix wins' },
              { source: 'mehrlander/web-tools-private:research/2026-11-22-doc-catalog-codes/first-desks.csv', kind: 'file', role: 'joined', on: 'band and kind, or repository and folder prefix', note: 'the desk' },
              { source: 'mehrlander/web-tools:docs/vocabularies.csv', kind: 'file', role: 'joined', on: 'edit value', note: 'the label of a kind named by an edit value' },
            ],
          },
          { tab: 'types',
            shape: 'collection',
            row: 'One type of document.',
            key: 'the type',
            sources: [
              { source: 'mehrlander/web-tools:docs/document-types.csv', kind: 'file', role: 'base' },
              { source: 'mehrlander/web-tools:docs/document-kinds.csv', kind: 'file', role: 'joined', on: 'kind', note: 'the kind\'s definition and its zone' },
              { source: 'mehrlander/web-tools:docs/vocabularies.csv', kind: 'file', role: 'joined', on: 'zone', note: 'the zone\'s name and definition' },
              { source: 'mehrlander/web-tools-private:data/documents/tree.json', kind: 'file', role: 'joined', on: 'type', note: 'the documents of the type, a summary for some, and an example and near miss for each zone and kind' },
            ],
          },
        ],
      } /* /view-model */ });
      window.ViewDeclarations?.declare?.(L0.view, { refresh: [{
        label: PROPS ? 'Read the held edits again' : 'Read the documents again', kind: 're-read', run: () => asJob(PROPS ? 'Props: held docs' : 'Context: documents', 'tap', () => this.load(true)) }] });
      asJob(PROPS ? 'Props: held docs' : 'Context: documents', 'arrival', () => this.load());
    },

    async load(fresh = false) {
      if (!this.token) { this.loading = false; return; }
      this.loading = true; this.error = '';
      const from = Date.now();
      if (this.allCalls.length) this.asOfs.holds = this.holdsAt;
      try {
        if (!window.UserCalls) await window.gh?.load?.('kits/user-calls.js');
        if (!window.DocReleases) await window.gh?.load?.('kits/doc-releases.js').catch(() => {});
        if (PROPS) this.readMatters(fresh);
        // The held list shows at once as this device last read it.
        const kept = PROPS && !this.allCalls.length ? (all, at) => { this.asOfs.holds = this.holdsAt = at; this.takeHolds(all); } : null;
        this.takeHolds(window.DocReleases ? await window.DocReleases.list({ token: this.token, fresh, kept }) : []);
        this.asOfs.holds = 0; this.holdsAt = from;
      } catch (e) {
        const why = window.KeptFiles?.why(e) || e?.message || e, some = this.allCalls.length;
        this.error = (some ? 'Could not refresh the held documents: ' : 'The held documents could not be read: ') + why;
        window.__note?.(e, { where: 'alpineComponents/docs-held.js', why: some ? 'The held documents are shown as last read' : PROPS ? 'The list of held documents is empty' : 'No document is marked as held' });
      }
      // The Docs list has no row until its index is read, so it is loading till then.
      if (PROPS) this.loading = false;
      // The slower reads fill rows and flags in as they land; the held
      // rows draw first.
      const indexed = this.readDocIndex(fresh);
      const authors = Promise.all([window.ClaudeMark || (window.gh && window.gh.load('kits/claude-mark.js')),
                                  window.AssistantMark || (window.gh && window.gh.load('kits/assistant-mark.js')),
                                  window.DocAuthors || (window.gh && window.gh.load('kits/doc-authors.js'))])
        .catch(() => {})
        .then(() => { this.authorsAt++; });
      Promise.all([indexed, PROPS ? null : this.readHubDocs(fresh), authors])
        .then(() => this.readPrograms(fresh)).then(() => PROPS || this.buildDocRows()).finally(() => { this.loading = false; });
      if (PROPS) indexed.then(() => this.readLanded(fresh));
      if (PROPS && !this.cfg.activity) this.readActivity(fresh);
      if (!this.cfg.sessions) this.readSessions(fresh);
    },
    // The holds as read (DocReleases.list), where they are not those on screen.
    takeHolds(all) {
      this.unreadHolds = all.unread || [];
      if (all.rev && all.rev === this.allCalls.rev) return;
      this.allCalls = all;
      // A release stays held while any edit is undecided: one matter's
      // approval decides its own edits and leaves another's open
      // (DocReleases' `undecided`).
      this.calls = all.filter((c) => (c.open || (c.undecided && c.undecided.length)) && c.kind === 'documentation' && parse(c.file)?.path);
      if (!PROPS) this.heldAt = new Map(this.calls.map((c) => { const f = parse(c.file); return [f.repo + ':' + f.path, c.id]; }));
    },
    // The matter store, read beside the releases and shown as they are; a
    // failed read with none shown leaves every held row under "No matter", and
    // `leftOut` says so.
    async readMatters(fresh) {
      const from = Date.now(), some = () => this.matters.length;
      const take = (all) => {
        this.unreadMatters = all.unread || [];
        if (all.rev && all.rev === this.matters.rev) return;
        this.matters = all;
        this.$nextTick(() => this.showMatter());
      };
      if (some()) this.asOfs.matters = this.mattersReadAt;
      try {
        if (!window.Matters) await window.gh?.load?.('kits/matters.js');
        take(window.Matters ? await window.Matters.list({ token: this.token, fresh, kept: some() ? null : (all, at) => { this.asOfs.matters = this.mattersReadAt = at; take(all); } }) : []);
        this.mattersErr = '';
        this.asOfs.matters = 0; this.mattersReadAt = from;
      } catch (e) {
        this.mattersErr = (some() ? 'Could not refresh the matters: ' : 'The matters could not be read: ') + (window.KeptFiles?.why(e) || e?.message || e);
        window.__note?.(e, { where: 'alpineComponents/docs-held.js', why: some() ? 'The matters are shown as last read' : 'Every held document is listed under No matter' });
      }
    },
    // When the list was last known current, while it may not be.
    get asOf() { const at = [this.asOfs.holds, this.asOfs.matters].filter(Boolean); return at.length ? Math.min(...at) : 0; },
    // What did not read, once an id: a proposition is a matter and its holds.
    get unreadAll() { return [...new Map([...this.unreadHolds, ...this.unreadMatters].map((u) => [u.id, u])).values()]; },
    get leftOut() {
      const ids = this.unreadAll.map((u) => u.id), n = ids.length;
      return [this.mattersErr, n && n + (n === 1 ? ' record' : ' records') + ' could not be read: '
        + ids.slice(0, 3).join(', ') + (n > 3 ? ' and ' + (n - 3) + ' more' : '')].filter(Boolean).join(' · ');
    },
    get leftOutTip() { return this.unreadAll.map((u) => u.id + ': ' + u.error).join('\n'); },
    get matterIdx() {
      const idx = new Map(this.matters.map((m) => [m.id, m]));
      return { byId: idx, byRelease: window.Matters ? window.Matters.byRelease(this.matters) : new Map() };
    },
    // The edits of a row's document one matter covers: a head line and up to
    // four of the edits' new text, each by its number.
    matterEdits(mid, r) {
      const m = this.matterIdx.byId.get(mid), edits = r.call?.edits || [];
      const which = m && window.Matters ? window.Matters.edits(m, r.id) : null;
      // No head when the matter takes every edit: the numbered lines say so.
      // A part is "n of m" (owner, 2026-12-16: "the layout should be more
      // just the facts").
      if (!edits.length || which === null) return { head: '', lines: [], n: 0, tip: '' };
      const nums = which.length ? which : [];
      const head = nums.length === edits.length ? '' : nums.length + ' of ' + edits.length;
      const lines = nums.slice(0, 4).map((n) => {
        const text = clip(mdLine(edits[n - 1]?.to), 140);
        return { n, text: text || '(cut)', html: text ? mdHtml(edits[n - 1]?.to) : '(cut)', tip: edits[n - 1]?.why || '' };
      });
      if (nums.length > 4) lines.push({ n: '…', text: (nums.length - 4) + ' more', html: (nums.length - 4) + ' more', tip: '' });
      const tip = (nums.length === 1 ? '1 held edit' : nums.length + ' held edits') + (head ? ' of this document\'s ' + edits.length : '') + ' in this matter; tap to list';
      return { head, lines, n: nums.length, tip };
    },
    // A matter's words added less its words removed, over the edits it covers
    // in every held document, whatever the list's filters leave. A new
    // document's words are all added. null while no covered hold is read.
    matterNet(m) {
      let del = 0, add = 0, docs = 0;
      for (const x of m.releases || []) {
        const c = this.calls.find((k) => k.id === x.id);
        if (!c) continue;
        docs++;
        if (c.new) { add += words(c.content).length; continue; }
        const which = window.Matters.edits(m, x.id), edits = c.edits || [];
        for (const e of which ? which.map((n) => edits[n - 1]).filter(Boolean) : edits) { const d = deltaOf(e); del += d.del; add += d.add; }
      }
      if (!docs) return null;
      const n = add - del;
      return { n, text: n > 0 ? '+' + n : n < 0 ? '−' + -n : '±0',
               tone: n > 0 ? 'bg-success/10 text-success' : n < 0 ? 'bg-error/10 text-error' : 'bg-base-200 text-base-content/60',
               tip: 'Net words: ' + del + ' out, ' + add + ' in' + (docs > 1 ? ', across ' + docs + ' documents' : '') };
    },
    // A plain-text reference to a matter group's held edits, to paste where
    // they are discussed: the matter's title and page, then a line per held
    // document with its path, hold id and Docs view link.
    matterReference(g) {
      const m = this.matterIdx.byId.get(g.matter);
      const n = m?.proposition?.n;
      const lines = [(n ? 'Proposition ' + n + ': ' : '') + (m?.title || g.label), window.Matters?.page?.({ id: g.matter }) || ''];
      for (const r of g.rows || []) {
        if (!r.held || !r.call) continue;
        lines.push('- ' + r.repo + ':' + r.path + (r.call.new ? ' (new document)' : '') + ' · ' + r.call.id + ' · ' + (r.href || window.DocReleases?.href?.(r.call) || ''));
      }
      return lines.filter(Boolean).join('\n');
    },
    // The matter head's link, in the app: its address (Matters.page) routed
    // here, the matter over the Activity view's docket, rather than in a new
    // tab. A modified click, or a page without the app, keeps the tab.
    matterLink(e, id) {
      const a = window.__app, href = window.Matters?.page?.({ id });
      if (!a?.linkRoute || !a.openLinkRoute || !href || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      let r = null;
      try { r = a.linkRoute(href, 'drop'); } catch (err) {}
      if (r && r.kind === 'app' && r.here) { e.preventDefault(); a.openLinkRoute(r); }
    },
    copyMatter(g) {
      window.copy(this.matterReference(g));
      this.copiedMatter = g.matter;
      clearTimeout(this._copiedT);
      this._copiedT = setTimeout(() => { if (this.copiedMatter === g.matter) this.copiedMatter = ''; }, 1600);
    },
    // Brings the named matter's group into view, grouping by matter first
    // when the list is grouped otherwise.
    showMatter(id = this.focusMatter) {
      // An id is a slug (goDocs checks it), so it sits in a selector as is.
      if (!/^[a-z0-9-]+$/.test(id || '')) return;
      // An old matter's id, once the propositions are read.
      id = window.Matters?.canon?.(id) ?? id;
      this.focusMatter = id;
      if (this.facetsReady && !this.by.includes('matter')) this.by = window.ListFacets.place(this.by, 'matter', 0);
      // The rows may still be drawing (the releases and the matters are two
      // reads), so look again for a few seconds before giving up.
      // The host scrolls its list to its picked row as the rows arrive, so the
      // head is brought to the top of the list a few times over the first
      // seconds, until the reader scrolls or taps the list themselves.
      const seek = (tries) => {
        if (this.focusMatter !== id) return;
        const head = this.$el.querySelector('[data-docs-matter="' + id + '"]');
        if (!head) { if (tries > 0) setTimeout(() => seek(tries - 1), 200); return; }
        let list = head.parentElement;
        while (list && !(list.scrollHeight > list.clientHeight && /auto|scroll/.test(getComputedStyle(list).overflowY))) list = list.parentElement;
        let stop = false;
        const quit = () => { stop = true; };
        for (const ev of ['wheel', 'touchstart', 'pointerdown', 'keydown']) (list || window).addEventListener(ev, quit, { once: true, passive: true });
        const top = () => {
          if (stop || this.focusMatter !== id || !head.isConnected) return;
          if (list) list.scrollTop += head.getBoundingClientRect().top - list.getBoundingClientRect().top - 4;
          else head.scrollIntoView({ block: 'start' });
        };
        for (const ms of [0, 400, 1000, 2000]) setTimeout(top, ms);
      };
      this.$nextTick(() => seek(25));
    },
    // The hub's documents are its curated registry, docs/docs.csv, as the
    // Documents tab listed them; every other repo's are the crawled index.
    async readHubDocs(fresh) {
      try {
        const g = new window.GH({ token: this.token, repo: HUB, ref: 'main' });
        const [head, ...rows] = csvRows((await g.get('docs/docs.csv', fresh ? window.GH.FRESH : {})).text);
        const pi = head.indexOf('path'), wi = head.indexOf('words');
        this.hubDocs = rows.filter((r) => r[pi]).map((r) => ({ path: r[pi], words: wi < 0 || r[wi] === '' ? null : Number(r[wi]) }));
      } catch { this.hubDocs = null; }
    },
    // One row per document the index holds, frozen; a held document is drawn
    // from its call instead (rows).
    buildDocRows() {
      const out = [], idx = this.docIndex || {};
      const add = (repo, path, words) => {
        const base = path.split('/').pop(), dk = window.DocKinds?.of(path), dir = dirOf(path);
        out.push(Object.freeze({
          id: 'doc:' + repo + ':' + path, held: false, repo, ref: '', path, dir, home: '', off: false, base,
          name: dk ? dk.name : base, byDir: !!(dk?.kind.byDir && dir.split('/').pop() === dk.name),
          mark: dk ? Object.freeze({ id: dk.kind.id, icon: dk.kind.icon, ...window.DocKinds.cls(dk.kind.tone),
                                     tip: dk.kind.one.charAt(0).toUpperCase() + dk.kind.one.slice(1) }) : null,
          top: repo.split('/')[1] + ':' + (path.includes('/') ? path.split('/')[0] + '/' : '/'),
          program: this.programOf(repo, path), words, flags: NO_FLAGS, verdict: NO_VERDICT, delta: NO_DELTA,
          landed: null, sessions: NO_SESSIONS, sessKinds: '', sessTip: '', ...this.contributorsOf(repo, path),
          question: '', created: '', age: '', supersedes: '',
          href: window.RepoAddress?.github?.blob?.(repo, 'main', path) || '',
        }));
      };
      // The hub first, then each repo as the index holds them.
      for (const d of this.hubDocs || []) add(HUB, d.path, d.words ?? idx[HUB]?.get(d.path) ?? null);
      for (const [repo, m] of Object.entries(idx)) {
        if (repo === HUB && this.hubDocs) continue;
        for (const [path, words] of m) add(repo, path, words);
      }
      this.docRows = Object.freeze(out);
      this.reveal();
    },
    // The first program that watches a path, or '' (ListFacets.NONE).
    programOf(repo, path) {
      const RA = window.RepoAddress;
      if (!RA?.watching) return '';
      for (const ps of Object.values(this.programs)) {
        for (const p of ps || []) if (p.watches.some((w) => w.repo === repo) && RA.watching(p.watches, repo, path)) return p.name;
      }
      return '';
    },
    async readActivity(fresh) {
      try {
        const reg = new window.GH({ token: this.token, repo: this.cfg.registry?.() || 'mehrlander/web-tools-private', ref: 'main' });
        this.activity = JSON.parse((await reg.get('state/activity.json', fresh ? window.GH.FRESH : {})).text).repos || null;
      } catch { this.activity = null; }
    },
    // Whether `path` is on `ref`: false until a read says so, each path read
    // once, the rows recomputed when an answer lands.
    // Whether the branch adds the file relative to main, read from GitHub's
    // compare once per branch. A file the branch merely still holds, such as
    // one main has since retired, does not count.
    branchAdds(repo, ref, path) {
      const k = repo + '@' + ref, v = this.branchHas[k];
      if (v === undefined && !ASKED.has(k)) {
        ASKED.add(k);
        const enc = window.RepoAddress?.github?.enc || encodeURIComponent;
        new window.GH({ token: this.token, repo }).req('compare/main...' + enc(ref), { quiet: true })
          .then((c) => (c.files || []).filter((x) => x.status === 'added' || x.status === 'renamed').map((x) => x.filename), () => [])
          .then((added) => { this.branchHas = { ...this.branchHas, [k]: added }; });
      }
      return Array.isArray(v) && v.includes(path);
    },
    async readDocIndex(fresh) {
      try {
        const reg = new window.GH({ token: this.token, repo: this.cfg.registry?.() || 'mehrlander/web-tools-private', ref: 'main' });
        const j = JSON.parse((await reg.get('state/docs.json', fresh ? window.GH.FRESH : {})).text);
        const idx = {};
        for (const [repo, e] of Object.entries(j.repos || {})) {
          const m = new Map();
          for (const [dir, files] of Object.entries(e.dirs || {})) {
            if (!files || typeof files !== 'object' || Array.isArray(files)) continue;
            for (const [name, v] of Object.entries(files)) {
              const path = dir ? dir + '/' + name : name;
              m.set(path, Array.isArray(v) ? v[0] : null);
              if (Array.isArray(v) && v[1]) SHAS.set(repo + ':' + path, v[1]);
            }
          }
          idx[repo] = m;
        }
        this.authorsIndex = Object.freeze(j);
        this.docIndex = idx;
      } catch { this.docIndex = null; this.authorsIndex = null; }
    },
    // THE LANDED TEST: main's text of each held document, tested against each
    // call's edits (landedEdits). A document's answers are kept in this
    // browser against the main blob sha the index named, so a document whose
    // sha has not moved costs no read; one the index does not name is read
    // and not kept. Four reads at a time, each once, best effort: a document
    // main lacks, or a read that fails, leaves its rows unmarked.
    async readLanded(fresh) {
      let kept = {};
      try { kept = JSON.parse(localStorage.getItem(LANDED_KEY) || '{}') || {}; } catch {}
      const docs = new Map(), out = {}, spotsKept = {};
      for (const c of this.calls) {
        const f = parse(c.file);
        if (c.new || !(c.edits || []).length) continue;
        const k = f.repo + ':' + f.path;
        if (!docs.has(k)) docs.set(k, { repo: f.repo, path: f.path, calls: [] });
        docs.get(k).calls.push(c);
      }
      const todo = [];
      for (const [k, d] of docs) {
        const sha = SHAS.get(k) || '', was = kept[k];
        if (!fresh && sha && was?.sha === sha && d.calls.every((c) => Array.isArray(was.calls?.[c.id]) && Array.isArray(was.spots?.[c.id]))) {
          for (const c of d.calls) { if (was.calls[c.id].length) out[c.id] = was.calls[c.id]; spotsKept[c.id] = was.spots[c.id]; }
        } else todo.push([k, d, sha]);
      }
      if (Object.keys(out).length) this.landed = { ...this.landed, ...out };
      if (Object.keys(spotsKept).length) this.spots = { ...this.spots, ...spotsKept };
      const next = {};
      for (const [k, v] of Object.entries(kept)) if (docs.has(k)) next[k] = v;
      let batchGot = {}, batchSpots = {}, gotDirty = false, spotsDirty = false;
      const flush = () => {
        if (gotDirty) { this.landed = { ...this.landed, ...batchGot }; batchGot = {}; gotDirty = false; }
        if (spotsDirty) { this.spots = { ...this.spots, ...batchSpots }; batchSpots = {}; spotsDirty = false; }
      };
      const one = async ([k, d, sha]) => {
        let text;
        try { text = (await new window.GH({ token: this.token, repo: d.repo, ref: 'main' }).get(d.path)).text; } catch { return; }
        const calls = {}, spotsForDoc = {};
        for (const c of d.calls) {
          calls[c.id] = landedEdits(text, c.edits);
          const sp = editSpots(text, c.edits);
          batchSpots[c.id] = sp; spotsForDoc[c.id] = sp; spotsDirty = true;
          if (calls[c.id].length) { batchGot[c.id] = calls[c.id]; gotDirty = true; }
        }
        if (sha) next[k] = { sha, calls, spots: spotsForDoc };
      };
      for (let i = 0; i < todo.length; i += 4) {
        await Promise.all(todo.slice(i, i + 4).map(one));
        if (((i / 4) + 1) % 4 === 0) flush();
      }
      flush();
      try { localStorage.setItem(LANDED_KEY, JSON.stringify(next)); } catch {}
    },
    // The session index, where no host hands it over (cfg.sessions): each
    // row leads with the short id, its third field the first ask and its
    // fourth the claude.ai session id (repo-sessions-cache.js buildMenuIndex).
    async readSessions(fresh) {
      try {
        const reg = new window.GH({ token: this.token, repo: this.cfg.registry?.() || 'mehrlander/web-tools-private', ref: 'main' });
        const m = JSON.parse((await reg.get('state/session-menu.json', fresh ? window.GH.FRESH : {})).text);
        const idx = {};
        for (const row of [...(m.recent || []), ...Object.values(m.branches || {})]) {
          if (Array.isArray(row) && row[0] && !idx[row[0]]) idx[row[0]] = { ask: row[2] || '', agent: /^session_/.test(row[3] || '') ? row[3] : '' };
        }
        this.sessIdx = idx;
      } catch {
        // No index: titles fall back to the short id.
      }
    },
    get sessionIndex() { return (this.cfg.sessions ? this.cfg.sessions() : this.sessIdx) || {}; },
    sessionOf(short) { return this.sessionIndex[short] || {}; },
    async readPrograms(fresh) {
      // Programs are declared only in the registry, web-tools-private.
      const repos = [this.cfg.registry?.() || 'mehrlander/web-tools-private'];
      await Promise.all(repos.map(async (repo) => {
        try {
          const g = new window.GH({ token: this.token, repo, ref: 'main' });
          const j = JSON.parse((await g.get('.web-tools.json', fresh ? window.GH.FRESH : {})).text);
          this.programs[repo] = (j.programs || []).filter((p) => p && p.name)
            .map((p) => ({ name: p.name, watches: window.RepoAddress.watches(p, repo) }));
          // Each program's row as the Program view reads it, for its mark.
          if (window.Programs) this.progs = { ...this.progs, ...Object.fromEntries(window.Programs.rows([{ repo, ref: 'main', config: j }]).map((x) => [x.name, x])) };
        } catch { this.programs[repo] = null; }
      }));
      this.programsAt++;
    },
    // A head's check runs, read on a tap on its check mark (one) or for
    // every open pull request (none named).
    async readChecks(one) {
      this.checksBusy = true;
      const prs = one ? [one] : this.prList();
      await Promise.all(prs.map(async ({ repo, head }) => {
        try {
          const g = new window.GH({ token: this.token, repo });
          const runs = (await g.req('commits/' + encodeURIComponent(head) + '/check-runs?per_page=50', window.GH.FRESH))?.check_runs || [];
          const bad = runs.filter((r) => ['failure', 'timed_out', 'cancelled', 'action_required'].includes(r.conclusion));
          const going = runs.filter((r) => r.status !== 'completed').length;
          this.checks = { ...this.checks, [repo + '@' + head]: !runs.length ? 'none' : bad.length ? 'fail:' + bad.length : going ? 'running' : 'pass' };
        } catch { this.checks = { ...this.checks, [repo + '@' + head]: 'error' }; }
      }));
      this.checksBusy = false;
    },

    // ── The rows ────────────────────────────────────────────────────────────
    prOf(repo, ref) {
      const a = (this.cfg.activity ? this.cfg.activity() : this.activity)?.[repo];
      if (!a) return { known: false };
      const open = (a.openPRs || []).find((p) => p.head === ref);
      const last = (a.branchPRs || []).find((p) => p.head === ref);
      return { known: true, open, last };
    },
    prList() {
      const seen = new Map();
      for (const c of this.calls) {
        const f = parse(c.file), p = this.prOf(f.repo, f.ref);
        if (p.open) seen.set(f.repo + '@' + f.ref, { repo: f.repo, head: f.ref });
      }
      return [...seen.values()];
    },
    get prCount() { return this.prList().length; },
    // Every open call as a row, flags and all; filtering happens after.
    get heldRows() {
      const byDoc = new Map(), callsOf = new Map();
      for (const c of this.calls) {
        const f = parse(c.file), k = f.repo + ':' + f.path;
        if (!byDoc.has(k)) { byDoc.set(k, []); callsOf.set(k, []); }
        byDoc.get(k).push(f.ref);
        callsOf.get(k).push(c);
      }
      // Each call's own facts, once, for its row and for the sessions panel
      // of every row holding the same document.
      const facts = new Map(this.calls.map((c) => [c.id, this.callFacts(c)]));
      const holder = (repo, path) => {
        const refs = byDoc.get(repo + ':' + path);
        return refs ? refs[0] : '';
      };
      return this.calls.map((c) => {
        const f = parse(c.file), kind = kindOf(f.ref), flags = [];
        // A new document stays on the branch that adds it (documentation's
        // Review), so only an existing one can be off its folder branch.
        const fresh = !!c.new || (this.docIndex?.[f.repo] && !this.docIndex[f.repo].has(f.path));
        const home = folderBranch(dirOf(f.path)), off = STAGED.has(f.repo) && !!f.ref && f.ref !== home && !fresh;
        const own = facts.get(c.id);
        const mainDocs = this.docIndex?.[f.repo];
        if (mainDocs) {
          const missing = [];
          for (const e of c.edits || []) {
            for (const t of linkTargets(e.to, f.path, f.repo)) {
              if (!/\.(md|markdown)$/i.test(t) || mainDocs.has(t) || t === f.path) continue;
              const h = holder(f.repo, t);
              // A file the call's own branch adds lands with it.
              if ((f.ref && h === f.ref) || (f.ref && this.branchAdds(f.repo, f.ref, t))) continue;
              missing.push(t + (h ? ' (held on ' + h + ')' : ' (not on main)'));
            }
          }
          if (missing.length) flags.push({ key: 'depends', ...FLAGS.depends, tip: 'Links to ' + [...new Set(missing)].join('; ') });
        }
        const verdict = own.verdict;
        // Every session with an open call on this document, this row's first.
        const bySession = new Map();
        for (const o of [c, ...callsOf.get(f.repo + ':' + f.path).filter((x) => x !== c)]) {
          const short = o.session || '';
          if (!bySession.has(short)) bySession.set(short, []);
          bySession.get(short).push({ ...facts.get(o.id), own: o === c });
        }
        const sessions = [...bySession].map(([short, calls]) => this.sessionFacts(short, calls));
        let del = 0, add = 0;
        for (const e of c.edits || []) { const d = deltaOf(e); del += d.del; add += d.add; }
        const mainWords = this.docIndex?.[f.repo]?.get(f.path);
        const isNew = !!c.new || (mainDocs && !mainDocs.has(f.path) && !(c.edits || []).length);
        const delta = { del, add, isNew, main: isNew ? null : (mainWords ?? null),
                        tip: isNew ? 'A document the default branch does not hold yet'
                          : (c.edits || []).length + ((c.edits || []).length === 1 ? ' edit: ' : ' edits: ') + del + ' words out, ' + add + ' in'
                            + (mainWords != null ? ', of ' + mainWords + ' on main' : '') };
        // The document's kind, drawn as a tinted icon beside its bare name
        // (kits/doc-kinds.js): "look-markers" with a skill's mark, not
        // "look-markers skill".
        const base = f.path.split('/').pop(), dk = window.DocKinds?.of(f.path), dir = dirOf(f.path);
        const name = dk ? dk.name : base;
        const mark = dk ? { id: dk.kind.id, icon: dk.kind.icon, ...window.DocKinds.cls(dk.kind.tone),
                            tip: dk.kind.one.charAt(0).toUpperCase() + dk.kind.one.slice(1) } : null;
        // A file named by its folder (a SKILL.md, a README) whose folder the
        // Folder grouping already heads goes by its file name there.
        const byDir = !!(dk?.kind.byDir && dir.split('/').pop() === dk.name);
        const supersedes = (String(c.why || '').match(/supersedes\s+([\w-]+)/) || [])[1] || '';
        return {
          id: c.id, call: c, held: true, repo: f.repo, ref: f.ref, path: f.path, kind, name, base, mark, byDir, dir, home, off,
          matterIds: (this.matterIdx.byRelease.get(c.id) || []).map((x) => x.matter.id),
          program: this.programOf(f.repo, f.path), words: mainWords ?? null, ...this.contributorsOf(f.repo, f.path, f.ref || 'main'),
          dirLabel: dir ? dir + '/' : '',
          top: f.repo.split('/')[1] + ':' + (f.path.includes('/') ? f.path.split('/')[0] + '/' : '/'),
          question: c.question || '', created: String(c.created || '').slice(0, 16).replace('T', ' '),
          age: ago(c.created), filed: c.created ? 'Filed ' + String(c.created).slice(0, 10) + ', ' + ago(c.created) + ' ago' : '', flags, verdict, delta, supersedes, landed: own.landed,
          // The sessions mark (P.sessions): a mark per assistant.
          sessions, sessKinds: [...new Map(sessions.map((x) => [x.key, x.mark])).values()].join(''),
          sessTip: sessions.length === 1 ? 'Held by ' + sessions[0].who + ' session ' + (sessions[0].short || '(none named)')
            : 'Held by ' + sessions.length + ' sessions: ' + sessions.map((x) => x.who + ' ' + (x.short || '?')).join(', '),
          href: window.DocReleases?.href?.(c) || '',
        };
      });
    },
    // One call's facts, as its row and the sessions panel show them: the
    // critic's last verdict, the edits already on main, and, for a call held
    // on a working branch (not a docs/ folder branch, which outlives its pull
    // requests), that branch's pull request state.
    callFacts(c) {
      const f = parse(c.file), runs = c.review?.runs || [], last = runs[runs.length - 1];
      const verdict = !last ? { icon: 'ph-circle-dashed', tone: 'text-base-content/40', text: '', tip: 'No critic run recorded' }
        : last.verdict === 'pass' ? { icon: 'ph-check-circle', tone: 'text-success', pass: true, text: runs.length > 1 ? '×' + runs.length : '',
                                      tip: 'The critic passed it, after ' + runs.length + (runs.length === 1 ? ' run' : ' runs') }
        : { icon: 'ph-x-circle', tone: 'text-warning', text: runs.length > 1 ? '×' + runs.length : '',
            tip: 'The critic\'s last of ' + runs.length + (runs.length === 1 ? ' run' : ' runs') + ' was ' + (last.verdict || 'unrecorded') + '; the session answered its trips' };
      let prNote = '';
      if (f.ref && !folderPrefix(f.ref)) {
        const p = this.prOf(f.repo, f.ref);
        prNote = p.open ? 'pull request #' + p.open.number + ' open'
          : p.last && p.last.state !== 'open' ? 'pull request #' + p.last.number + ' ' + p.last.state + ', none open' : '';
      }
      const hit = this.landed[c.id] || [], edits = c.edits || [];
      const landed = !hit.length ? null : { n: hit.length, total: edits.length,
        tip: (hit.length === edits.length ? (edits.length === 1 ? 'Its one edit is' : 'All ' + edits.length + ' edits are') : hit.length + ' of ' + edits.length + ' edits are')
          + ' on main already: ' + hit.map((i) => '#' + (i + 1) + ' “' + clip(mdLine(edits[i].to)) + '”').join('; ') + (prNote ? ' (' + prNote + ')' : '') };
      const href = window.DocReleases?.href?.(c) || '';
      return { id: c.id, question: c.question || c.id, href, verdict, prNote, landed,
               about: window.DocReleases?.about?.(c) || (typeof c.about === 'string' ? c.about.trim() : ''),
               date: String(c.created || '').slice(0, 10), branch: f.ref || holdDir(c),
               branchTip: f.ref ? f.repo + '@' + f.ref + (prNote ? ': ' + prNote : '') : 'held in web-tools-private ' + holdDir(c) + '/' };
    },
    // A session's mark, title and link, and its calls on one document.
    sessionFacts(short, calls) {
      const AM = window.AssistantMark, key = this.assistantOf(short, calls), s = this.sessionOf(short);
      const who = key === 'unknown' ? 'Unknown assistant' : AM?.label?.(key) || key;
      const draw = (cls, ph) => AM?.svg?.(key, { cls, showHuman: true }) || '<i class="ph ph-question ' + ph + ' text-base-content/40"></i>';
      return { short, key, who, mark: draw('w-4 h-4 shrink-0', 'text-base'), title: s.ask || (short ? 'Session ' + short : 'No session named'),
               href: short ? PAGES + 'session.html#id=' + short : '', calls };
    },
    // Who ran a session, read and never guessed: Claude where the session
    // index names its claude.ai session; else the branch prefix of one of
    // its calls here; else the one prefix every other call it filed
    // agrees on; else unknown.
    assistantOf(short, calls) {
      const AM = window.AssistantMark;
      if (!AM) return 'unknown';
      if (this.sessionOf(short).agent) return 'claude';
      for (const k of calls) {
        const a = AM.classify(parse(this.calls.find((c) => c.id === k.id)?.file)?.ref || '');
        if (a !== 'unknown') return a;
      }
      if (!short) return 'unknown';
      const seen = new Set();
      for (const c of this.allCalls) {
        if (c.session !== short) continue;
        const a = AM.classify(parse(c.file)?.ref || '');
        if (a !== 'unknown') seen.add(a);
      }
      return seen.size === 1 ? [...seen][0] : 'unknown';
    },
    // File contributors come only from the document index's commit evidence.
    // A filing or reviewing session does not establish who edited the file.
    authorLabel(key) { return key === 'unknown' ? 'Unknown' : window.AssistantMark?.label?.(key) || key; },
    authorMark(key, cls = 'w-4 h-4 shrink-0') {
      return window.AssistantMark?.svg?.(key, { cls, showHuman: true })
        || '<i class="ph ph-question text-base text-base-content/40" aria-hidden="true"></i>';
    },
    contributorsOf(repo, path, ref = 'main') {
      const activity = (this.cfg.activity ? this.cfg.activity() : this.activity)?.[repo];
      const sha = activity?.openPRs?.find((p) => p.head === ref)?.headSha
        || activity?.scan?.branches?.find((b) => b.name === ref)?.sha || '';
      const found = window.DocAuthors?.resolve?.(this.authorsIndex, repo, path, ref, { sha });
      const authors = [...new Set(found?.authors?.length ? found.authors : ['unknown'])];
      // Two or more contributors overlap as a cascade of bare marks, with no
      // disc behind them (owner, 2026-12-16: "more overlapped not all the
      // white background"); the tip, opened by a tap, names them all.
      // Owner, 2026-12-16: three marks in a row wrapped the line at phone width.
      // An unknown contributor draws no mark: most files have one, so a mark
      // would set none apart. The tip and the Author filter still name it.
      const known = authors.filter((key) => key !== 'unknown');
      const authorMarks = known.length < 2 ? known.map((key) => this.authorMark(key)).join('')
        : '<span class="flex items-center -space-x-1.5" data-docs-authors-stack data-at="docs-authors-cascade">'
          + known.map((key) => '<span class="inline-flex items-center">'
            + this.authorMark(key, 'w-4 h-4 shrink-0') + '</span>').join('') + '</span>';
      return { authors, authorMarks,
               authorTip: found?.tip || 'File contributors unknown: no commit attribution is indexed.' };
    },
    // The size bar's widest row: the most words (main's plus a call's
    // additions) among the rows the picks leave, read once per list.
    get barMax() {
      const k = [this.queried, this.picks.repo, this.picks.program, this.picks.author];
      if (memo.bk && k.every((x, i) => x === memo.bk[i])) return memo.bm;
      let max = 0;
      for (const r of this.shown) max = Math.max(max, (r.words || 0) + (r.held ? r.delta.add : 0));
      memo.bk = k; memo.bm = max;
      return max;
    },
    // A row's size bar: its width on the list's scale (a floor of 4%, as
    // the Components list keeps), the words kept, out and in, and the marks
    // on it, each a left and a width in the bar's percent: a call's words
    // out (red) and in (green) where each edit sits in main's text (spots),
    // or, until main's text is read, at the bar's end.
    barOf(r) {
      const main = r.words, max = this.barMax;
      if (main == null || !max) return { w: 0, kept: 0, del: 0, add: 0, segs: [], text: '', tip: r.held && r.delta.isNew ? 'Not on main yet' : 'Size not indexed' };
      const del = r.held ? Math.min(r.delta.del, main) : 0, add = r.held ? r.delta.add : 0, total = main + add || 1;
      const pct = (n) => Math.round(1000 * n / total) / 10;
      const w = Math.max(4, Math.round(1000 * (main + add) / max) / 10), on = (n) => Math.round(10 * w * n / 100) / 10;
      const segs = [], spots = r.held ? this.spots[r.id] : null;
      if (spots?.length) {
        for (const [at, out, inn] of spots) {
          const l = pct(at * main);
          if (out) segs.push({ l: on(l), w: on(pct(Math.min(out, main))), add: false });
          if (inn) segs.push({ l: on(l + pct(Math.min(out, main))), w: on(pct(inn)), add: true });
        }
      } else {
        if (del) segs.push({ l: on(pct(main - del)), w: on(pct(del)), add: false });
        if (add) segs.push({ l: on(pct(main)), w: on(pct(add)), add: true });
      }
      return { w, kept: pct(main - del), del: pct(del), add: pct(add), segs, text: compact(main),
               tip: main.toLocaleString('en-US') + ' words on main' + (del || add ? '; this call takes ' + del + ' out and puts ' + add + ' in' : '') };
    },
    // Whether a group's rows come from more than one repository, so that a
    // name alone (CLAUDE.md, README) does not say which document it is.
    spansRepos(g) { const rs = g?.rows || []; return rs.some((r) => r.repo !== rs[0].repo); },
    // A row's sessions, under it; a second tap shuts them.
    openSessions(r) { this.sessOpen = this.sessOpen === r.id ? '' : r.id; },
    // A tap anywhere on a row shows it (owner, 2026-12-22), as its name does.
    // A control or an opened panel in the row keeps its own tap, and a tap
    // that ends a text selection selects nothing.
    tapRow(ev, r) {
      if (!this.cfg.select || ev.defaultPrevented || ev.target.closest('a, button, input, [role="region"]')) return;
      if (String(window.getSelection?.() || '')) return;
      this.cfg.select(r.id);
    },
    // A call tapped under a row: the host shows it, as a row's tap does.
    pickCall(id) {
      this.sessOpen = '';
      if (this.cfg.select) this.cfg.select(id);
      else { const c = this.calls.find((x) => x.id === id); const h = c && window.UserCalls?.href?.(c); if (h) window.open(h, '_blank', 'noopener'); }
    },
    // Props lists the held documents as their calls draw them; the Docs
    // list, each document the index holds.
    get rows() { return PROPS ? this.heldRows : this.docRows; },
    // The hold on a document in the Docs list, for its mark, or null.
    heldAt: new Map(),
    openProp(r) { window.__app?.goProps?.({ item: this.heldAt.get(r.repo + ':' + r.path) }); },
    // The rows a reader may see, before the picks: a repo the estate hides
    // (the registry's .web-tools.json `hidden`) keeps its documents out, and
    // Props' &session= keeps that session's calls alone. Drawn
    // again only when what it reads changes.
    get queried() {
      const q = String(this.cfg.query?.() || '').trim().toLowerCase();
      const k = [this.calls, this.docRows, this.docIndex, this.branchHas, this.activity, this.programsAt, q, window.__app?.propsSession || '',
                 this.landed, this.sessionIndex, this.allCalls, this.authorsIndex, this.authorsAt, this.matters];
      if (memo.q && k.every((x, i) => x === memo.k[i])) return memo.q;
      // A session filter names calls, so it keeps held rows alone.
      const keep = PROPS && this.cfg.keep && window.__app?.propsSession ? this.cfg.keep : null;
      let rows = this.rows.filter((r) => !window.__app?.isRepoHidden?.(r.repo) && (!keep || (r.held && keep(r.call))));
      if (q) rows = rows.filter((r) => (r.repo + ' ' + r.ref + ' ' + r.path + ' ' + r.question).toLowerCase().includes(q));
      memo.k = k; memo.q = rows;
      return rows;
    },
    // The filter rows, from the facet declaration: each filter facet's
    // values, each counting the rows the other picks leave. Repo and Program run largest first.
    get filterRows() {
      const L = window.ListFacets;
      if (!this.facetsReady || !L) return [];
      const counted = L.counts(this.queried, FACETS, this.picks);
      return FACETS.filter((f) => f.filter).map((f) => {
        const vals = counted[f.key] || [];
        const options = vals.sort((a, b) => (f.rank ? f.rank(a[0]) - f.rank(b[0]) : 0) || (a[0] === L.NONE) - (b[0] === L.NONE) || b[1] - a[1] || a[0].localeCompare(b[0]))
          .map(([value, n]) => this.optionOf(f.key, value, n));
        // Set-valued authors may overlap, so All counts rows, not memberships.
        const total = L.filter(this.queried, FACETS.filter((o) => o.key !== f.key), this.picks).length;
        return { key: f.key, label: f.label, icon: f.icon, options, total };
      }).filter((f) => f.key === 'author' || f.options.length > 1 || this.picks[f.key]);
    },
    optionOf(key, value, n) {
      const L = window.ListFacets;
      if (key === 'repo') return { value, n, label: value.split('/')[1] || value, mark: this.markOf(value), tip: value };
      if (key === 'author') return { value, n, label: this.authorLabel(value), mark: this.authorMark(value),
                                    tip: value === 'unknown' ? 'Files with unattributed edits or incomplete history' : 'Files with recorded contributions by ' + this.authorLabel(value) };
      return { value, n, label: value === L.NONE ? 'No program' : value, tip: value === L.NONE ? 'Watched by no program' : 'Watched by ' + value };
    },
    // A pick in a filter row, into the Docs view's address.
    setPick(key, value) {
      this.picks = { ...this.picks, [key]: value };
      this.limit = PAGE;
      const S = window.__app;
      if (!S) return;
      S[L0.picks] = { in: this.picks.repo, watch: this.picks.program, author: this.picks.author };
      if (S.view === L0.view) S.syncUrl?.();
    },
    // A document the address selects is one the picks must show.
    reveal() {
      const id = this.cfg.selected?.() || '';
      if (!id.startsWith('doc:')) return;
      const repo = id.slice(4).split(':')[0];
      if (this.picks.repo && this.picks.repo !== repo) this.picks = { ...this.picks, repo };
      const row = this.rows.find((r) => r.id === id);
      const L = window.ListFacets;
      if (this.picks.author && row && L && !row.authors.some((a) => L.isValueIncluded(this.picks.author, a))) this.picks = { ...this.picks, author: '' };
    },
    // A repo's mark as the shell draws it (window.__app.repoMarkHtml, from
    // the repo's estateRepos row, or its name where the shell lists no such
    // repo, which still finds a mark the hub drew), else a lock for a private repo and a book
    // for the rest. A method here reaches the shell through window.__app,
    // since `this` holds only this component's scope.
    // A program's mark, as the Inquiries list draws it: its SVG icon, a
    // Phosphor glyph where none has arrived, a faint dashed circle for none.
    programMark(name) {
      const p = this.progs[name], src = p ? window.Programs?.iconSrc(p) : '';
      const tip = name ? (p?.label || name) : 'Watched by no program';
      const esc = (t) => window.esc(String(t ?? ''));
      const glyph = src ? `<img src="${esc(src)}" alt="" class="block size-4">`
        : name ? `<i class="ph ${esc(p?.icon || 'ph-folders')} text-base text-base-content/50"></i>`
        : '<i class="ph ph-circle-dashed text-base text-base-content/25"></i>';
      return `<span class="inline-flex size-4 items-center justify-center" data-title-tip="${esc(tip)}" role="img" aria-label="${esc(tip)}">${glyph}</span>`;
    },
    // The repository a row's tip opens with (kits/title-tip.js). Asking for the
    // mark here starts its file's read, so the first hover has it drawn.
    tipRepo(repo) { this.markOf(repo); return repo; },
    markOf(repo) {
      const sh = window.__app, row = sh?.estateRepos?.find((x) => x.repo === repo) || { repo };
      const m = typeof sh?.repoMarkHtml === 'function' ? sh.repoMarkHtml(row, { cls: 'text-sm' }) : '';
      return m || '<i class="ph ' + (/private/.test(repo) ? 'ph-lock-simple' : 'ph-book-bookmark') + ' text-sm"></i>';
    },
    // A change's size for the "smallest first" sort: words out plus words
    // in. A new document has no edits to weigh, so it sorts last.
    sizeOf(r) { return !r.held || r.delta.isNew ? Infinity : r.delta.del + r.delta.add; },
    get shown() {
      if (!this.facetsReady) return [];
      return window.ListFacets.filter(this.queried, FACETS, this.picks);
    },
    // The page of rows drawn: the first `limit` in the groups' order, the
    // selected row always among them. A head counts its whole group (n).
    paged(gs) {
      const id = this.cfg.selected?.() || '';
      let left = this.limit, sel = !id;
      const cut = (g) => {
        if (g.groups) return { ...g, n: g.rows.length, groups: g.groups.map(cut).filter((h) => h.rows.length) };
        const rows = g.rows.slice(0, left);
        left -= rows.length;
        if (!sel && g.rows.some((r) => r.id === id)) { sel = true; if (!rows.some((r) => r.id === id)) rows.push(g.rows.find((r) => r.id === id)); }
        return { ...g, n: g.rows.length, rows };
      };
      return gs.map(cut).filter((g) => (g.groups || g.rows).length);
    },
    get more() { return this.shown.length - this.order.length; },
    // A contributor may put the same document under several group heads.
    // The host's review strip still visits each row only once.
    get order() { return [...new Set(this.groups.flatMap((g) => (g.groups || [g]).flatMap((h) => h.rows.map((r) => r.id))))]; },
    isPicked(r) { return !!this.cfg.selected && this.cfg.selected() === r.id; },
    // The name a row shows, less what a group head above it already names.
    // Under a Folder head, the bare name, or the file name of a file named by
    // that folder (a SKILL.md, a README). Under a Top folder head and no
    // Folder head, the folders below the top one before that name:
    // skills/outlining/SKILL.md under skills/ reads outlining/SKILL.md.
    // Otherwise the bare name. The full path stays in the row's tip.
    shownName(r) {
      const folder = this.by.includes('folder'), top = !folder && this.by.includes('top');
      const leaf = r.byDir && (folder || top) ? r.base : r.name;
      if (!top || !r.dir.includes('/')) return leaf;
      return r.dir.slice(r.dir.indexOf('/') + 1) + '/' + leaf;
    },
    destroy() {
      document.removeEventListener(L0.ev + 'group', this._onGroup);
      document.removeEventListener(L0.ev + 'matter', this._onMatter);
      document.removeEventListener(L0.ev + 'picks', this._onPicks);
      this._offDrag?.();
      this._offPeek?.();
    },
    // ── Grouping ──────────────────────────────────────────────────────────
    get depth() { return window.ListFacets?.DEPTH || 2; },
    get groupable() { return FACETS.filter((f) => f.group).map((f) => f.key); },
    facetLabel(k) { return facetOf(k)?.label || k || ''; },
    facetIcon(k) { return facetOf(k)?.icon || 'ph-rows'; },
    facetFilterable(k) { return !!facetOf(k); },
    allValuesOf(k) {
      const L = window.ListFacets, f = facetOf(k);
      if (!L || !f) return [];
      return L.values(this.queried, f).map(([v]) => v);
    },
    facetBadge(k) {
      const L = window.ListFacets;
      if (!L) return '';
      return L.filterSummary(this.picks[k] || '', this.allValuesOf(k)).badge;
    },
    facetFilterTip(k) {
      const L = window.ListFacets;
      if (!L) return '';
      const s = L.filterSummary(this.picks[k] || '', this.allValuesOf(k));
      return s.active ? this.facetLabel(k) + ': ' + s.tip + ' (click to filter)' : 'Filter ' + this.facetLabel(k).toLowerCase();
    },
    filteredUngrouped() {
      const L = window.ListFacets;
      if (!L) return [];
      return FACETS.filter((f) => !this.by.includes(f.key) && L.isFiltered(this.picks[f.key] || '')).map((f) => f.key);
    },
    excludeGroup(key, value) {
      const L = window.ListFacets;
      if (!L || !key || value == null || !facetOf(key)) return;
      this.setPick(key, L.excludeValue(this.picks[key] || '', value, this.allValuesOf(key)));
    },
    // The grouping in the address form: keys outer first, or none for flat.
    get group() { return this.by.length ? this.by.join(',') : 'none'; },
    // The reader's choice: into the Docs view's address, and kept in this
    // browser as the default for an address that names none. Written out
    // even at the default, as the Folder and Branch toggle wrote it, so a
    // shared address does not fall back to the recipient's own choice.
    setBy(keys) {
      this.by = keys;
      // Without storage the choice lasts this visit.
      try { localStorage.setItem(L0.store, this.group); } catch {}
      const S = window.__app;
      if (S && S.view === L0.view && S[L0.group] !== this.group) { S[L0.group] = this.group; S.syncUrl?.(); }
    },
    // A grouping by its address form ('' is the default, none flat).
    // The Group row's tap on a facet (kits/list-facets.js).
    toggleGroup(key) { if (this.facetsReady) this.setBy(window.ListFacets.toggle(this.by, key)); },
    // The grouping line's swap: level i becomes `key` (ListFacets.swap).
    swapGroup(i, key) { if (this.facetsReady) this.setBy(window.ListFacets.swap(this.by, i, key)); },
    setGroup(v) { if (this.facetsReady) this.setBy(window.ListFacets.read(v, FACETS, L0.by)); },
    // A pill dropped (kits/pill-drag.js): a filter row's label on the list
    // or the Group row adds its facet; a level dropped anywhere else takes it
    // away (ListFacets.drop).
    dropPill(d) {
      const keys = window.ListFacets.drop(this.by, d);
      if (keys !== this.by) this.setBy(keys);
    },
    get groupRowHtml() { return this.facetsReady ? window.ListFacets.crumbs({ slot: 'data-docs-group-row' }) : ''; },
    // RELEASE ALL, a branch group's: a first tap asks, the second releases
    // each call in the group in turn. Each goes through the call form's own
    // release (UserCallForm.releaseCall), so what is recorded is what that
    // call's Release would record; a failure is left on its row and the rest
    // carry on. A released call leaves the list, as an answered one does.
    askRelease(g) { this.rel[g.key] = { ask: true, busy: false, at: 0, ok: 0, fail: 0 }; },
    async releaseGroup(g) {
      const st = this.rel[g.key];
      if (!st?.ask || st.busy) return;
      const rows = [...g.rows];
      this.rel[g.key] = { ask: false, busy: true, at: 0, ok: 0, fail: 0 };
      if (!window.UserCallForm?.releaseCall && window.gh?.load) await window.gh.load('alpineComponents/user-call-form.js').catch(() => {});
      const F = window.UserCallForm, done = new Set();
      for (const r of rows) {
        const s = this.rel[g.key];
        this.rel[g.key] = { ...s, at: s.at + 1 };
        try {
          if (!F?.releaseCall) throw new Error('the call form did not load');
          const entry = await F.releaseCall(r.call, { token: this.token });
          delete this.relErr[r.id];
          done.add(r.id);
          this.rel[g.key] = { ...this.rel[g.key], ok: this.rel[g.key].ok + 1 };
          // A host that throws here is its own problem, not the release's.
          try { this.cfg.onAnswer?.(r.id, entry); } catch {}
        } catch (e) {
          this.relErr[r.id] = 'Not released: ' + (e?.message || e);
          this.rel[g.key] = { ...this.rel[g.key], fail: this.rel[g.key].fail + 1 };
        }
      }
      this.calls = this.calls.filter((c) => !done.has(c.id));
      this.rel[g.key] = { ...this.rel[g.key], busy: false };
    },
    // The rows in a group, in the sort's order.
    sortRows(list) {
      return list.sort(this.sort === 'small' ? (a, b) => this.sizeOf(a) - this.sizeOf(b) || a.path.localeCompare(b.path)
        : (a, b) => b.flags.length + !!b.landed - a.flags.length - !!a.landed || a.path.localeCompare(b.path));
    },
    // A pull request's facts for a head: the open one, else the latest.
    prHead(repo, p) {
      return p.open ? { number: p.open.number, href: window.RepoAddress?.github?.pull?.(repo, p.open.number) || '',
                        icon: 'ph-git-pull-request', tone: p.open.draft ? 'text-base-content/60' : 'text-success',
                        tip: (p.open.draft ? 'Draft: ' : 'Open: ') + (p.open.title || '') }
        : p.last ? { number: p.last.number, href: window.RepoAddress?.github?.pull?.(repo, p.last.number) || '',
                     icon: p.last.state === 'merged' ? 'ph-git-merge' : 'ph-git-pull-request', tone: p.last.state === 'merged' ? 'text-secondary' : 'text-error',
                     tip: 'Latest pull request ' + p.last.state + ': ' + (p.last.title || '') }
        : null;
    },
    // A branch's head: one repo@branch, its short name and its pull request.
    branchHead(list) {
      const r0 = list[0];
      if (!r0.held) return { label: 'Not held', tip: 'Documents no branch holds an edit to' };
      if (!r0.ref) {
        const since = list.map((r) => r.call.created).sort()[0];
        return { branch: true, ref: '', label: 'Held (no branch)',
                 repoShort: r0.repo === 'mehrlander/web-tools' ? '' : r0.repo.split('/')[1],
                 tip: r0.repo + ' in ' + holdDir(r0.call) + '/', pr: null, check: null, drift: '',
                 age: since ? ago(since) : '', branchHref: '' };
      }
      const p = this.prOf(r0.repo, r0.ref);
      const since = p.open?.firstDate || list.map((r) => r.call.created).sort()[0];
      return { branch: true, ref: r0.ref, label: r0.ref.startsWith('claude/') ? r0.ref.slice(7) : r0.ref,
               repoShort: r0.repo === 'mehrlander/web-tools' ? '' : r0.repo.split('/')[1], tip: r0.repo + '@' + r0.ref,
               pr: this.prHead(r0.repo, p), check: p.open ? this.check(this.checks[r0.repo + '@' + r0.ref] || 'unread') : null,
               checkOf: { repo: r0.repo, head: r0.ref },
               drift: p.open && (p.open.aheadBy != null) ? '↑' + p.open.aheadBy + ' ↓' + (p.open.behindBy ?? '?') : '',
               age: since ? ago(since) : '',
               branchHref: PAGES + 'branch.html#gh=' + r0.repo + (p.open ? '&pr=' + p.open.number : '@' + r0.ref) };
    },
    // A folder's head: the folder, speaking for its staging branch, and only
    // while a row is held there; a folder whose calls are all elsewhere has
    // nothing on it to describe.
    folderHead(list) {
      const r0 = list[0], home = folderBranch(r0.dir), held = list.filter((r) => r.held);
      const onHome = held.some((r) => r.ref && !r.off);
      const p = onHome ? this.prOf(r0.repo, home) : { known: false };
      const since = onHome ? (p.open?.firstDate || held.filter((r) => !r.off).map((r) => r.call.created).sort()[0]) : '';
      return { label: (r0.dir || '') + '/', repoShort: r0.repo === 'mehrlander/web-tools' ? '' : r0.repo.split('/')[1],
               tip: onHome ? 'Staged on ' + home : held.length ? 'No call here is on ' + home : r0.repo + ': ' + (r0.dir || '/'),
               pr: this.prHead(r0.repo, p), check: onHome && p.open ? this.check(this.checks[r0.repo + '@' + home] || 'unread') : null,
               checkOf: { repo: r0.repo, head: home },
               drift: p.open && (p.open.aheadBy != null) ? '↑' + p.open.aheadBy + ' ↓' + (p.open.behindBy ?? '?') : '',
               age: since ? ago(since) : '', sortAt: since || '',
               branchHref: onHome ? PAGES + 'branch.html#gh=' + r0.repo + (p.open ? '&pr=' + p.open.number : '@' + home) : '' };
    },
    // A top folder's or a repo's head: the repo's mark, the name, the count.
    plainHead(key, value, list) {
      const repo = list[0].repo;
      if (key === 'matter') {
        const m = this.matterIdx.byId.get(value);
        if (!m) return { label: 'No matter', tip: 'Held edits no matter in matters/ covers yet, and documents with nothing held' };
        const n = m.proposition?.n;
        return { label: (n ? (m.proposition.animal ? m.proposition.animal + ' ' : '') + n + '. ' : '') + (m.title || m.why), why: m.why, drafted: !!m.drafted, matter: m.id, net: this.matterNet(m),
                 tip: m.title + ' (' + (n ? 'Proposition ' : '') + m.id + ', ' + m.status + ')' };
      }
      if (key === 'program') return value === window.ListFacets.NONE ? { label: 'No program', tip: 'Watched by no program' } : { label: value, tip: 'Watched by ' + value };
      if (key === 'author') return { label: this.authorLabel(value), mark: this.authorMark(value), tip: 'File contributor: ' + this.authorLabel(value) };
      if (DERIVED_HEAD[key]) {
        const none = value === window.ListFacets.NONE;
        const label = none ? (key === 'size' ? 'Size unknown' : 'Not held') : DERIVED_HEAD[key][value] || value;
        return { label, tip: none && key === 'size' ? 'Held, but main\'s word count is not in the index' : label };
      }
      if (key === 'top') return { label: value.split(':')[1] || value, mark: this.markOf(repo), tip: repo + ': ' + (value.split(':')[1] || value) };
      return { label: repo.split('/')[1] || repo, mark: this.markOf(repo), tip: repo };
    },
    // A head's check-run reading, as Checks left it.
    check(ck) {
      return !ck ? null
        : ck === 'pass' ? { icon: 'ph-check', tone: 'text-success', text: '', tip: 'Checks passing' }
        : ck === 'running' ? { icon: 'ph-circle-notch', tone: 'text-base-content/60', text: '', tip: 'Checks running' }
        : ck.startsWith('fail') ? { icon: 'ph-x', tone: 'text-error', text: ck.split(':')[1], tip: ck.split(':')[1] + ' checks failing' }
        : ck === 'none' ? { icon: 'ph-minus', tone: 'text-base-content/40', text: '', tip: 'No checks on the head commit' }
        : ck === 'error' ? { icon: 'ph-warning', tone: 'text-warning', text: '', tip: 'Checks could not be read; tap to try again' }
        : { icon: 'ph-seal-question', tone: 'text-base-content/40', text: '', tip: 'Tap to read this pull request\'s checks' };
    },
    // The grouping as a tree (ListFacets.group), each head given its facet's
    // facts. Rows run in the sort's order inside a group. Folders run
    // newest staged first (with "smallest first", lightest first), then the
    // folders with nothing on their staging branch, by name; branches, top
    // folders and repos largest first, then by name. Flat is one group with
    // no head.
    get groups() {
      const L = window.ListFacets;
      if (!this.facetsReady || !L) return [];
      const rows = this.shown;
      if (!this.by.length) return this.paged([{ key: '', facet: '', level: 0, rows: this.sortRows([...rows]), groups: null }]);
      const dress = (gs, level, parent, outer = '', inMatter = '') => {
        const out = gs.map((g) => {
          const key = (parent ? parent + ' > ' : '') + g.value;
          let head = g.key === 'branch' ? this.branchHead(g.rows) : g.key === 'folder' ? this.folderHead(g.rows) : this.plainHead(g.key, g.value, g.rows);
          // Under a branch, a folder's head names the folder alone: the
          // branch's facts are on the head above it.
          if (outer === 'repo' && g.key === 'folder') head = { ...head, repoShort: '' };
          if (outer === 'branch' && g.key === 'folder') head = { label: head.label, repoShort: head.repoShort, tip: head.tip, sortAt: head.sortAt };
          const within = head.matter || inMatter;
          return { icon: facetOf(g.key).icon, ...head, key, value: g.value, facet: g.key, level, inMatter: within,
                   rows: g.groups ? g.rows : this.sortRows(g.rows), groups: g.groups ? dress(g.groups, level + 1, key, g.key, within) : null,
                   size: g.rows.reduce((n, r) => n + this.sizeOf(r), 0) };
        });
        if (gs[0]?.key === 'held' || DERIVED_HEAD[gs[0]?.key]) return out;
        // Matters largest first, "No matter" last.
        if (gs[0]?.key === 'matter') return out.sort((a, b) => !a.matter - !b.matter || b.rows.length - a.rows.length || a.label.localeCompare(b.label));
        // The Docs list opens on the hub's documents.
        if (!PROPS && gs[0]?.key === 'repo') return out.sort((a, b) => (b.value === HUB) - (a.value === HUB) || b.rows.length - a.rows.length || a.label.localeCompare(b.label));
        if (gs[0]?.key !== 'folder') return out.sort((a, b) => b.rows.length - a.rows.length || a.label.localeCompare(b.label));
        // The hub's folders first, then each repo's together.
        const repoOf = (g) => (g.rows[0].repo === HUB ? '' : g.rows[0].repo);
        const tie = (a, b) => repoOf(a).localeCompare(repoOf(b));
        if (this.sort === 'small') return out.sort((a, b) => tie(a, b) || a.size - b.size || a.label.localeCompare(b.label));
        return out.sort((a, b) => tie(a, b) || String(b.sortAt).localeCompare(String(a.sortAt)) || a.label.localeCompare(b.label));
      };
      return this.paged(dress(L.group(rows, FACETS, this.by), 0, ''));
    },
   };
  }));

  window.DocsHeld = { parse, kindOf, folderBranch, branchLabel, wordDelta, linkTargets, landedEdits, editSpots, compact, mdLine };
})();
