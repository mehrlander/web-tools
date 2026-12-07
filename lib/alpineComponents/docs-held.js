// docs-held.js — the Held tab of the app's Docs view: every documentation
// edit held for the owner's sign-off, as one row per document, grouped under
// the branch that holds it. The Docs view's mount of alpineComponents/waiting.js
// shows the selected call's form beside it.
//
// WHAT IT READS, all of it already kept somewhere cheap:
//   - the open documentation user calls (kits/user-calls.js, web-tools-private
//     user-calls/*.json): one per held document, naming the document on its
//     branch (`file`, owner/repo@branch:path), its edits against `base`, the
//     peeves critic's runs (`review.runs`) and, in `why`, the call it
//     supersedes;
//   - the activity cache the estate already holds (cfg.activity(): per repo,
//     openPRs with head, number, draft, aheadBy, behindBy, firstDate, and
//     branchPRs with each head's latest PR and its state);
//   - the document index (state/docs.json, kits/doc-index.js): each Markdown
//     path on the default branch and its word count, read once;
//   - the programs' watched paths (`programs[].watches` in .web-tools.json,
//     read by RepoAddress.watches), from each call's repo, the hub and the
//     registry, since a program declared in one repo may watch another's
//     files; each read once.
// Check runs are one call per pull request, so they are read on request:
// a tap on a head's check mark reads that head's runs.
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
// in this browser (GROUP_KEY), the default for an address that names none,
// except flat, which lasts only the visit it was chosen in.
// By folder, a group is one folder of
// one repo. Each folder has a staging branch, docs/<folder with / as .>
// (docs/root for the repo root), as skills/hooks/doc-route.py names
// it; the group head carries that branch's facts: its pull request, commits
// ahead and behind, age, checks once read, and whether it is stale.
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
// A ROW IS ONE CALL: a document on one branch. In a repo that stages by
// folder (STAGED: mehrlander/web-tools, where skills/hooks/doc-route.py
// runs), a call held anywhere but its folder's staging branch (an older
// claude/docs-<topic> branch, or a working branch) is marked "Not on its
// folder branch", the branch named in the marker's tip. Other repos' calls,
// and web-tools-private's READMEs, which doc-route.py does not count as
// documentation, are never marked: the rule is the repo, not doc-route.py's
// documentation test, which needs governing-docs.py's walk of the tree. A document held on two branches is two rows, each flagged
// with the other.
//
// FLAGS, each computed from the reads above and shown on the row:
//   offbranch  the call's branch is not its folder's staging branch
//   double     the document is held by an open call on another branch too
//   depends    an edit links to a Markdown file the default branch lacks; the
//              branch holding it is named where an open call holds it
//   stale      the branch's latest PR merged or closed and none is open
// Not yet computed, since each costs a call per branch: a branch with no merge
// base, and a link target that is not Markdown.
//
// Mounted by estate.js as x-data="docsHeld(cfg)":
//   cfg.activity()   an activity cache, { 'owner/repo': entry }; a host
//                    without one (the Docs view) leaves it out, and
//                    the pane reads state/activity.json from the registry once,
//                    leaving the PR columns and the stale flag empty if that
//                    read fails
//   cfg.query()      a query, applied to path, branch and question
//   cfg.select(id)   a row was tapped: the host shows call `id`; without it a
//                    row opens the call's page
//   cfg.selected()   the call id the host shows, marked in the list
//   cfg.onRows(ids)  the call ids in the order the list draws them, on change
//   cfg.keep(call)   whether a call belongs in the list (the Docs view's
//                    &session= filter); without it every call does
//   cfg.onAnswer(id, entry)  a group release answered call `id`
//   cfg.registry()   the registry repo that holds state/docs.json and the
//                    activity cache
(() => {
  const FOLDER = 'docs/';
  const folderPrefix = (ref) => (ref.startsWith(FOLDER) ? FOLDER : undefined);
  // The repos whose documentation is staged by folder.
  const STAGED = new Set(['mehrlander/web-tools']);
  const HELD_PRE = 'claude/docs-';
  const PAGES = 'https://mehrlander.github.io/web-tools/pages/';
  // The list's grouping in the address form (folder, branch,folder, none),
  // kept per browser.
  const GROUP_KEY = 'web-tools:docs-held:group';
  const DEFAULT = ['repo', 'folder'];
  // The one declaration the pill row and the grouping are drawn from
  // (kits/list-facets.js). A row's folder and branch carry its repo, so two
  // repos' roots are two groups.
  // Held, Repo and Program are filters, each a pill row in the toolbar
  // whose label drags into the list to group by it.
  const HELD = 'held', UNHELD = 'not held';
  const FACETS = [
    { key: 'held', label: 'Held', icon: 'ph-pencil-line', value: (r) => (r.held ? HELD : UNHELD), filter: true, group: true,
      rank: (v) => (v === HELD ? 0 : 1) },
    { key: 'repo', label: 'Repo', icon: 'ph-book-bookmark', value: (r) => r.repo, filter: true, group: true },
    { key: 'program', label: 'Program', icon: 'ph-compass', value: (r) => r.program, filter: true, group: true },
    { key: 'folder', label: 'Folder', icon: 'ph-folder-simple', value: (r) => r.repo + ':' + r.dir, group: true },
    { key: 'branch', label: 'Branch', icon: 'ph-git-branch', value: (r) => (r.held ? r.repo + '@' + r.ref : ''), group: true },
    { key: 'top', label: 'Top folder', icon: 'ph-folders', value: (r) => r.top, group: true },
  ];
  // A held-pick's address form (&held=): '' the default (Held while
  // anything is held), all, or unheld.
  const PICK_OF = { '': HELD, held: HELD, all: '', unheld: UNHELD };
  const ADDR_OF = (v) => (v === HELD ? '' : v === UNHELD ? 'unheld' : 'all');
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
  const facetOf = (k) => FACETS.find((f) => f.key === k);
  // The grouping an address value names: `inquiry`, the Calls view's, and
  // no value, leave it to this browser's last choice, else the default.
  const readBy = (a = window.__app?.docsGroup) => {
    const L = window.ListFacets;
    if (!L) return [...DEFAULT];
    if (a && a !== 'inquiry') return L.read(a, FACETS, DEFAULT);
    // A flat list lasts the visit it was chosen in: a remembered 'none'
    // opens on the default instead (owner, 2026-12-07).
    try { const k = L.read(localStorage.getItem(GROUP_KEY), FACETS, DEFAULT); return k.length ? k : [...DEFAULT]; } catch { return [...DEFAULT]; }
  };
  const FLAGS = {
    offbranch: { icon: 'ph-git-fork', tone: 'text-warning', label: 'Not on its folder branch' },
    double: { icon: 'ph-copy', tone: 'text-warning', label: 'On two branches' },
    depends: { icon: 'ph-link-break', tone: 'text-warning', label: 'Links ahead of main' },
    stale: { icon: 'ph-hourglass-low', tone: 'text-error', label: 'Stale' },
  };

  // An unheld row's stand-ins for the held facts the row template reads.
  // The branches branchAdds has asked about, kept out of Alpine's reach so
  // a getter's read does not write reactive state.
  const ASKED = new Set();
  const NO_FLAGS = Object.freeze([]);
  const NO_VERDICT = Object.freeze({ icon: '', tone: '', text: '', tip: '' });
  const NO_DELTA = Object.freeze({ del: 0, add: 0, isNew: false, main: null, tip: '' });

  // 'owner/repo@ref:path' -> { repo, ref, path }
  const parse = (f) => {
    const s = String(f || ''), i = s.indexOf(':');
    if (i < 0) return null;
    const head = s.slice(0, i), path = s.slice(i + 1), at = head.indexOf('@');
    return { repo: at < 0 ? head : head.slice(0, at), ref: at < 0 ? '' : head.slice(at + 1), path };
  };
  const kindOf = (ref) => (folderPrefix(ref) ? 'folder' : ref.startsWith(HELD_PRE) ? 'held' : 'other');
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
        <!-- THE CONTROLS (owner, 2026-12-07): one row per filter, Held,
             Repo and Program, each led by its topic as a header label that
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
            <span x-show="loading" class="loading loading-spinner loading-xs"></span>
          </div>
        </div>
        </div>

`;

  // One group head, at either level, its group the Alpine variable `v`.
  const HEAD = (v) => `
              <header class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0 text-sm" :class="${v}.level ? 'mt-0.5 border-b border-base-200 pl-4 pb-0.5 text-base-content/80' : 'border-b border-base-300 pb-0.5'" data-part="group" :data-docs-head="${v}.facet">
                <i x-show="!${v}.mark || ${v}.stale" class="ph shrink-0 self-center text-base" :class="[${v}.icon, ${v}.stale ? 'text-error' : 'text-base-content/60']" :data-title-tip="${v}.tip"></i>
                <span x-show="${v}.mark" class="inline-flex shrink-0 self-center" x-html="${v}.mark"></span>
                <span class="min-w-0 break-all font-mono text-base-content" :class="${v}.level ? '' : 'font-medium'" x-text="${v}.label"></span>
                <span x-show="${v}.repoShort" class="text-base-content/60" x-text="${v}.repoShort"></span>
                <span class="tabular-nums text-base-content/60" x-text="${v}.rows.length"></span>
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
  // One group's rows, its group the Alpine variable `v`.
  const ROWS = (v) => `
              <template x-for="r in ${v}.rows" :key="r.id">
                <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0 py-0.5 pr-1 border-b border-base-200 rounded-sm" data-part="item"
                     :data-docs-row="r.id" :data-key="(r.held ? 'call:' : '') + r.id" :data-held="r.held ? 'yes' : 'no'" tabindex="-1"
                     :class="[${v}.level ? 'pl-10' : ${v}.facet ? 'pl-6' : 'pl-1', isPicked(r) && 'bg-primary/10']" :aria-current="isPicked(r) ? 'true' : null">
                  <a :href="r.href" target="_blank" rel="noopener" class="min-w-0 cursor-pointer text-base hover:text-primary" data-part="title"
                     :data-title-tip="r.question || r.path" :data-title-tip-lead="r.question ? r.path : null" @click="if (cfg.select) { $event.preventDefault(); cfg.select(r.id); }">
                    <span x-show="r.mark" class="mr-1.5 inline-flex align-[-0.15em]" :class="r.mark?.ink"
                          :data-title-tip="r.mark?.tip" :data-title-tip-lead="r.path" role="img" :aria-label="r.mark?.tip" data-docs-kind :data-kind="r.mark?.id"><i class="ph text-lg" :class="r.mark?.icon" aria-hidden="true"></i></span>
                    <span x-text="shownName(r)" data-docs-name></span>
                    <span x-show="r.off && !by.includes('branch')" class="text-sm text-base-content/60" x-text="r.branchLabel"></span></a>
                  <template x-for="f in r.flags" :key="f.key">
                    <i class="ph text-base" :class="[f.icon, f.tone]" :data-title-tip="f.tip" :aria-label="f.tip" data-part="meta"></i>
                  </template>
                  <span x-show="!r.held && r.words != null" class="ml-auto text-sm tabular-nums text-base-content/50" data-part="meta"
                        x-text="r.words + ' words'"></span>
                  <span x-show="r.held" class="ml-auto flex items-center justify-end gap-x-2 text-sm tabular-nums text-base-content/70 @max-sm:w-full" data-part="meta">
                    <span class="inline-flex items-center gap-0.5" :class="r.verdict.tone" :data-title-tip="r.verdict.tip">
                      <i class="ph" :class="r.verdict.icon"></i><span x-text="r.verdict.text"></span></span>
                    <span class="min-w-[5ch] whitespace-nowrap text-right" :data-title-tip="r.delta.tip">
                      <span x-show="r.delta.isNew" class="text-info">new</span>
                      <span x-show="!r.delta.isNew" class="text-error" x-text="'−' + r.delta.del"></span>
                      <span x-show="!r.delta.isNew" class="text-success" x-text="'+' + r.delta.add"></span>
                      <span x-show="r.delta.main != null" class="text-base-content/60" x-text="'/' + r.delta.main"></span></span>
                    <span class="min-w-[3ch] text-right text-base-content/60" x-text="r.age" :data-title-tip="'Filed ' + r.created"></span>
                  </span>
                  <span x-show="relErr[r.id]" class="w-full text-sm text-error" data-docs-release-err x-text="relErr[r.id]"></span>
                </div>
              </template>
`;

  // The picks an address names (the shell's docsPicks), as the list holds them.
  const readPicks = (a = window.__app?.docsPicks) => ({ held: PICK_OF[a?.held || ''] ?? HELD, repo: a?.in || '', program: a?.watch || '' });

  document.addEventListener('alpine:init', () => Alpine.data('docsHeld', (cfg = {}) => {
   // The unheld documents' rows, built once per read and frozen, so Alpine
   // does not wrap 15,000 objects; and the last filtered list, kept until
   // what it was drawn from changes.
   const memo = { q: null, k: [] };
   return {
    cfg, HELD, PAGE,
    loading: true, error: '',
    calls: [], allCalls: [], docIndex: null, branchHas: {}, hubDocs: null, programs: {}, programsAt: 0, activity: null,
    docRows: Object.freeze([]),
    checks: {}, checksBusy: false, _onGroup: null, _onPicks: null,
    sort: 'new',
    picks: readPicks(),   // the filter rows' picks: held ('held', 'not held' or '' for all), repo, program
    limit: PAGE,          // the rows drawn; Show more adds a page
    by: readBy(),     // the grouping in force, outer level first (ListFacets)
    dragScope: 'docs-held',   // the pill drags' scope (kits/pill-drag.js)
    facetsReady: !!(window.ListFacets && window.PillDrag),
    // A branch group's release: rel[groupKey] = { ask, busy, at, ok, fail },
    // and relErr[callId] the message a failed release left on its row.
    rel: {}, relErr: {},
    get token() { return window.TOKEN || window.ghAuth?.resolve?.() || ''; },

    template: `
      <div class="@container flex min-w-0 flex-col gap-2" data-docs-held>
        <p x-show="!loading && !token" class="text-base text-base-content/60">Held documentation reads the private registry: add a token on Repos.</p>
        <div x-show="error" class="alert alert-error px-3 py-2"><i class="ph ph-warning-circle"></i><span x-text="error"></span></div>

<!--CONTROLS-->
        <p x-show="!loading && token && !shown.length" class="text-base text-base-content/60"
           x-text="picks.held === HELD && !calls.length ? 'No documentation is held.' : 'No document matches.'"></p>

        <div class="flex min-w-0 flex-col gap-2 rounded data-[pill-armed]:outline-2 data-[pill-armed]:outline-dashed data-[pill-armed]:-outline-offset-1 data-[pill-armed]:outline-[color-mix(in_oklab,var(--color-primary)_55%,transparent)] data-[pill-over]:outline-solid data-[pill-over]:outline-[var(--color-primary)] data-[pill-over]:bg-primary/10" data-pattern="list" data-part="list" data-group-drop
             data-pill-zone="list" :data-pill-scope="dragScope">
          <!-- THE LIST'S HEAD (owner, 2026-12-07): the grouping line
               (kits/list-facets.js's breadcrumb) heads the list it groups,
               apart from the filters above, with the row order at its
               right as a menu. -->
          <div class="flex min-w-0 items-center gap-2 border-b border-base-300 pb-1" data-docs-list-head>
            <div class="flex min-w-0 flex-1" x-html="groupRowHtml"></div>
            <span class="relative flex shrink-0 items-center" x-data="{ open: false }" @click.outside="open = false" @keydown.escape="open = false">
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
                   facts beside it in text-sm. A row sits one step in, under
                   the group's icon, and its flags follow its name rather than
                   holding a column a flagless row would leave empty. Below a
                   24rem list (@max-sm), a row's facts and a head's cluster
                   always take a line of their own, right-aligned, so rows
                   do not wrap by how long a name happens to be. The
                   delta and the age hold a floor width, right-aligned, so the
                   verdict circle stands in one column down the list. Grouped
                   by branch, the head names the branch, so a row does not. -->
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
      </div>`,

    init() {
      const bar = this.cfg.bar ? '<template x-teleport="' + this.cfg.bar + '">' + CONTROLS + '</template>' : CONTROLS;
      this.$el.innerHTML = this.template.replace('<!--CONTROLS-->', bar);
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      // The grouping kit and the pill drag, where the host has not loaded
      // them yet.
      const kits = Promise.all([window.ListFacets || window.gh?.load?.('kits/list-facets.js'),
                                window.PillDrag || window.gh?.load?.('kits/pill-drag.js')]);
      kits.then(() => {
        if (!this.facetsReady) { this.by = readBy(); this.facetsReady = true; }
        this._offDrag = window.PillDrag.on(this.dragScope, { drop: (d) => this.dropPill(d), tag: (d) => window.ListFacets.tag(this.by, d, (k) => this.facetLabel(k)) });
      }).catch((e) => { this.error = 'Could not load the grouping: ' + (e?.message || e); });
      // An address naming picks while the list is mounted (goDocs).
      this._onPicks = () => { this.picks = readPicks(); this.limit = PAGE; this.reveal(); };
      document.addEventListener('web-tools:docs-picks', this._onPicks);
      this.$watch(() => this.cfg.selected?.() || '', () => this.reveal());
      this.reveal();
      // An address naming a grouping while the list is mounted (goDocs);
      // `inquiry`, the Calls view's, and none leave the list as it is.
      this._onGroup = (e) => {
        const v = e.detail?.group;
        if (v && v !== 'inquiry' && this.facetsReady) this.by = window.ListFacets.read(v, FACETS, DEFAULT);
      };
      document.addEventListener('web-tools:docs-group', this._onGroup);
      if (this.cfg.onRows) this.$watch(() => this.order.join('\n'), () => this.cfg.onRows(this.order));
      this.load();
    },

    async load(fresh = false) {
      if (!this.token) { this.loading = false; return; }
      this.loading = true; this.error = '';
      try {
        if (!window.UserCalls) await window.gh?.load?.('kits/user-calls.js');
        const all = await window.UserCalls.list({ token: this.token, fresh });
        this.allCalls = all;
        this.calls = all.filter((c) => c.open && c.kind === 'documentation' && parse(c.file)?.ref);
      } catch (e) { this.error = 'User calls: ' + (e?.message || e); }
      this.loading = false;
      // Nothing held: the default Held pick would show nothing, so the
      // list opens on every document.
      if (!this.calls.length && this.picks.held === HELD && !window.__app?.docsPicks?.held) this.picks.held = '';
      // The slower reads fill rows and flags in as they land; the held
      // rows draw first.
      Promise.all([this.readDocIndex(fresh), this.readHubDocs(fresh)])
        .then(() => this.readPrograms(fresh)).then(() => this.buildDocRows());
      if (!this.cfg.activity) this.readActivity(fresh);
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
          question: '', created: '', age: '', branchLabel: '', supersedes: '',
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
            for (const [name, v] of Object.entries(files)) m.set(dir ? dir + '/' + name : name, Array.isArray(v) ? v[0] : null);
          }
          idx[repo] = m;
        }
        this.docIndex = idx;
      } catch { this.docIndex = null; }
    },
    async readPrograms(fresh) {
      const repos = [...new Set([...this.calls.map((c) => parse(c.file).repo), 'mehrlander/web-tools', ...Object.keys(this.docIndex || {}),
        this.cfg.registry?.() || 'mehrlander/web-tools-private'].filter(Boolean))];
      await Promise.all(repos.map(async (repo) => {
        try {
          const g = new window.GH({ token: this.token, repo, ref: 'main' });
          const j = JSON.parse((await g.get('.web-tools.json', fresh ? window.GH.FRESH : {})).text);
          this.programs[repo] = (j.programs || []).filter((p) => p && p.name)
            .map((p) => ({ name: p.name, watches: window.RepoAddress.watches(p, repo) }));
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
      const byDoc = new Map();
      for (const c of this.calls) {
        const f = parse(c.file), k = f.repo + ':' + f.path;
        if (!byDoc.has(k)) byDoc.set(k, []);
        byDoc.get(k).push(f.ref);
      }
      const holder = (repo, path) => {
        const refs = byDoc.get(repo + ':' + path);
        return refs ? refs[0] : '';
      };
      return this.calls.map((c) => {
        const f = parse(c.file), kind = kindOf(f.ref), flags = [];
        // A new document stays on the branch that adds it (documentation's
        // Review), so only an existing one can be off its folder branch.
        const fresh = !!c.new || (this.docIndex?.[f.repo] && !this.docIndex[f.repo].has(f.path));
        const home = folderBranch(dirOf(f.path)), off = STAGED.has(f.repo) && f.ref !== home && !fresh;
        if (off) {
          const op = this.prOf(f.repo, f.ref).open;
          flags.push({ key: 'offbranch', ...FLAGS.offbranch,
                       tip: 'Not on its folder branch (' + home + '): held on ' + f.ref + (op ? ', pull request #' + op.number : '') });
        }
        const others = [...new Set((byDoc.get(f.repo + ':' + f.path) || []).filter((r) => r !== f.ref))];
        const twice = (byDoc.get(f.repo + ':' + f.path) || []).filter((r) => r === f.ref).length > 1;
        if (others.length || twice) {
          flags.push({ key: 'double', ...FLAGS.double,
                       tip: others.length ? 'Also held on ' + others.join(', ') : 'Two open calls on this branch' });
        }
        const mainDocs = this.docIndex?.[f.repo];
        if (mainDocs) {
          const missing = [];
          for (const e of c.edits || []) {
            for (const t of linkTargets(e.to, f.path, f.repo)) {
              if (!/\.(md|markdown)$/i.test(t) || mainDocs.has(t) || t === f.path) continue;
              const h = holder(f.repo, t);
              // A file the call's own branch adds lands with it.
              if (h === f.ref || this.branchAdds(f.repo, f.ref, t)) continue;
              missing.push(t + (h ? ' (held on ' + h + ')' : ' (not on main)'));
            }
          }
          if (missing.length) flags.push({ key: 'depends', ...FLAGS.depends, tip: 'Links to ' + [...new Set(missing)].join('; ') });
        }
        const p = this.prOf(f.repo, f.ref);
        if (p.known && !p.open && p.last && p.last.state !== 'open') {
          flags.push({ key: 'stale', ...FLAGS.stale, tip: 'Its pull request #' + p.last.number + ' ' + p.last.state + ', and none is open' });
        }
        // The critic's last verdict on the document.
        const runs = c.review?.runs || [], last = runs[runs.length - 1];
        const verdict = !last ? { icon: 'ph-circle-dashed', tone: 'text-base-content/40', text: '', tip: 'No critic run recorded' }
          : last.verdict === 'pass' ? { icon: 'ph-check-circle', tone: 'text-success', text: runs.length > 1 ? '×' + runs.length : '',
                                        tip: 'The critic passed it, after ' + runs.length + (runs.length === 1 ? ' run' : ' runs') }
          : { icon: 'ph-x-circle', tone: 'text-warning', text: runs.length > 1 ? '×' + runs.length : '',
              tip: 'The critic\'s last of ' + runs.length + (runs.length === 1 ? ' run' : ' runs') + ' was ' + (last.verdict || 'unrecorded') + '; the session answered its trips' };
        let del = 0, add = 0;
        for (const e of c.edits || []) { const d = wordDelta(e.from, e.to); del += d.del; add += d.add; }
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
          program: this.programOf(f.repo, f.path), words: mainWords ?? null,
          dirLabel: dir ? dir + '/' : '', branchLabel: branchLabel(f.ref),
          top: f.repo.split('/')[1] + ':' + (f.path.includes('/') ? f.path.split('/')[0] + '/' : '/'),
          question: c.question || '', created: String(c.created || '').slice(0, 16).replace('T', ' '),
          age: ago(c.created), flags, verdict, delta, supersedes,
          href: window.UserCalls?.href?.(c) || '',
        };
      });
    },
    // Every document: the held ones as their calls draw them, then each
    // other document the index holds, once.
    get rows() {
      const held = this.heldRows, on = new Set(held.map((r) => r.repo + ':' + r.path));
      return held.concat(this.docRows.filter((d) => !on.has(d.repo + ':' + d.path)));
    },
    // The rows a reader may see, before the picks: a repo the estate hides
    // (the registry's .web-tools.json `hidden`) keeps its documents out, and
    // the Docs view's &session= keeps that session's calls alone. Drawn
    // again only when what it reads changes.
    get queried() {
      const q = String(this.cfg.query?.() || '').trim().toLowerCase();
      const k = [this.calls, this.docRows, this.docIndex, this.branchHas, this.activity, this.programsAt, q, window.__app?.docsSession || ''];
      if (memo.q && k.every((x, i) => x === memo.k[i])) return memo.q;
      // A session filter names calls, so it keeps held rows alone.
      const keep = this.cfg.keep && window.__app?.docsSession ? this.cfg.keep : null;
      let rows = this.rows.filter((r) => !window.__app?.isRepoHidden?.(r.repo) && (!keep || (r.held && keep(r.call))));
      if (q) rows = rows.filter((r) => (r.repo + ' ' + r.ref + ' ' + r.path + ' ' + r.question).toLowerCase().includes(q));
      memo.k = k; memo.q = rows;
      return rows;
    },
    // The filter rows, from the facet declaration: each filter facet's
    // values, each counting the rows the other picks leave. Held
    // runs Held then Not held; Repo and Program run largest first.
    get filterRows() {
      const L = window.ListFacets;
      if (!this.facetsReady || !L) return [];
      const counted = L.counts(this.queried, FACETS, this.picks);
      return FACETS.filter((f) => f.filter).map((f) => {
        const vals = counted[f.key] || [];
        const options = vals.sort((a, b) => (f.rank ? f.rank(a[0]) - f.rank(b[0]) : 0) || (a[0] === L.NONE) - (b[0] === L.NONE) || b[1] - a[1] || a[0].localeCompare(b[0]))
          .map(([value, n]) => this.optionOf(f.key, value, n));
        return { key: f.key, label: f.label, icon: f.icon, options, total: vals.reduce((t, v) => t + v[1], 0) };
      }).filter((f) => f.options.length > 1 || this.picks[f.key]);
    },
    optionOf(key, value, n) {
      const L = window.ListFacets;
      if (key === 'held') return { value, n, label: value === HELD ? 'Held' : 'Not held' };
      if (key === 'repo') return { value, n, label: value.split('/')[1] || value, mark: this.markOf(value), tip: value };
      return { value, n, label: value === L.NONE ? 'No program' : value, tip: value === L.NONE ? 'Watched by no program' : 'Watched by ' + value };
    },
    // A pick in a filter row, into the Docs view's address.
    setPick(key, value) {
      this.picks = { ...this.picks, [key]: value };
      this.limit = PAGE;
      const S = window.__app;
      if (!S) return;
      S.docsPicks = { held: ADDR_OF(this.picks.held), in: this.picks.repo, watch: this.picks.program };
      if (S.view === 'docs') S.syncUrl?.();
    },
    // A document the address selects is one the picks must show: an unheld
    // one opens every document of its repo.
    reveal() {
      const id = this.cfg.selected?.() || '';
      if (!id.startsWith('doc:')) return;
      const repo = id.slice(4).split(':')[0];
      if (this.picks.held === HELD || (this.picks.repo && this.picks.repo !== repo)) {
        this.picks = { ...this.picks, held: '', repo };
      }
    },
    // A repo's mark as the shell draws it (window.__app.repoMarkHtml, from
    // the repo's estateRepos row), else a lock for a private repo and a book
    // for the rest. A method here reaches the shell through window.__app,
    // since `this` holds only this component's scope.
    markOf(repo) {
      const sh = window.__app, row = sh?.estateRepos?.find((x) => x.repo === repo);
      const m = row && typeof sh.repoMarkHtml === 'function' ? sh.repoMarkHtml(row, { cls: 'text-sm' }) : '';
      return m || '<i class="ph ' + (/private/.test(repo) ? 'ph-lock-simple' : 'ph-book-bookmark') + ' text-sm"></i>';
    },
    // A change's size for the "smallest first" sort: words out plus words
    // in. A new document has no edits to weigh, so it sorts last.
    sizeOf(r) { return !r.held || r.delta.isNew ? Infinity : r.delta.del + r.delta.add; },
    get shown() {
      if (!this.facetsReady) return [];
      return window.ListFacets.filter(this.queried, FACETS, this.picks);
    },
    // The page of rows drawn: held ones first, then by repo and path, the
    // selected row always among them.
    get visible() {
      const rows = this.shown;
      if (rows.length <= this.limit) return rows;
      const page = rows.slice(0, this.limit), id = this.cfg.selected?.();
      const sel = id && !page.some((r) => r.id === id) ? rows.find((r) => r.id === id) : null;
      return sel ? page.concat(sel) : page;
    },
    get more() { return this.shown.length - this.visible.length; },
    // The call ids as the list draws them, group by group.
    get order() { return this.groups.flatMap((g) => (g.groups || [g]).flatMap((h) => h.rows.map((r) => r.id))); },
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
      document.removeEventListener('web-tools:docs-group', this._onGroup);
      document.removeEventListener('web-tools:docs-picks', this._onPicks);
      this._offDrag?.();
    },
    // ── Grouping ──────────────────────────────────────────────────────────
    get depth() { return window.ListFacets?.DEPTH || 2; },
    get groupable() { return FACETS.filter((f) => f.group).map((f) => f.key); },
    facetLabel(k) { return facetOf(k)?.label || k; },
    facetIcon(k) { return facetOf(k)?.icon || 'ph-rows'; },
    // The grouping in the address form: keys outer first, or none for flat.
    get group() { return this.by.length ? this.by.join(',') : 'none'; },
    // The reader's choice: into the Docs view's address, and kept in this
    // browser as the default for an address that names none. Written out
    // even at the default, as the Folder and Branch toggle wrote it, so a
    // shared address does not fall back to the recipient's own choice.
    setBy(keys) {
      this.by = keys;
      // Without storage the choice lasts this visit.
      try { localStorage.setItem(GROUP_KEY, this.group); } catch {}
      const S = window.__app;
      if (S && S.view === 'docs' && S.docsGroup !== this.group) { S.docsGroup = this.group; S.syncUrl?.(); }
    },
    // A grouping by its address form ('' is the default, none flat).
    // The Group row's tap on a facet (kits/list-facets.js).
    toggleGroup(key) { if (this.facetsReady) this.setBy(window.ListFacets.toggle(this.by, key)); },
    // The grouping line's swap: level i becomes `key` (ListFacets.swap).
    swapGroup(i, key) { if (this.facetsReady) this.setBy(window.ListFacets.swap(this.by, i, key)); },
    setGroup(v) { if (this.facetsReady) this.setBy(window.ListFacets.read(v, FACETS, DEFAULT)); },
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
        : (a, b) => b.flags.length - a.flags.length || a.path.localeCompare(b.path));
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
      const p = this.prOf(r0.repo, r0.ref);
      const since = p.open?.firstDate || list.map((r) => r.call.created).sort()[0];
      return { branch: true, ref: r0.ref, label: r0.ref.startsWith('claude/') ? r0.ref.slice(7) : r0.ref,
               repoShort: r0.repo === 'mehrlander/web-tools' ? '' : r0.repo.split('/')[1], tip: r0.repo + '@' + r0.ref,
               pr: this.prHead(r0.repo, p), check: p.open ? this.check(this.checks[r0.repo + '@' + r0.ref] || 'unread') : null,
               checkOf: { repo: r0.repo, head: r0.ref },
               stale: list.some((r) => r.flags.some((f) => f.key === 'stale')),
               drift: p.open && (p.open.aheadBy != null) ? '↑' + p.open.aheadBy + ' ↓' + (p.open.behindBy ?? '?') : '',
               age: since ? ago(since) : '',
               branchHref: PAGES + 'branch.html#gh=' + r0.repo + (p.open ? '&pr=' + p.open.number : '@' + r0.ref) };
    },
    // A folder's head: the folder, speaking for its staging branch, and only
    // while a row is held there; a folder whose calls are all elsewhere has
    // nothing on it to describe, and its rows carry their own markers.
    folderHead(list) {
      const r0 = list[0], home = folderBranch(r0.dir), held = list.filter((r) => r.held);
      const onHome = held.some((r) => !r.off);
      const p = onHome ? this.prOf(r0.repo, home) : { known: false };
      const since = onHome ? (p.open?.firstDate || held.filter((r) => !r.off).map((r) => r.call.created).sort()[0]) : '';
      return { label: (r0.dir || '') + '/', repoShort: r0.repo === 'mehrlander/web-tools' ? '' : r0.repo.split('/')[1],
               tip: onHome ? 'Staged on ' + home : held.length ? 'No call here is on ' + home : r0.repo + ': ' + (r0.dir || '/'),
               pr: this.prHead(r0.repo, p), check: onHome && p.open ? this.check(this.checks[r0.repo + '@' + home] || 'unread') : null,
               checkOf: { repo: r0.repo, head: home },
               stale: list.some((r) => !r.off && r.flags.some((f) => f.key === 'stale')),
               drift: p.open && (p.open.aheadBy != null) ? '↑' + p.open.aheadBy + ' ↓' + (p.open.behindBy ?? '?') : '',
               age: since ? ago(since) : '', sortAt: since || '',
               branchHref: onHome ? PAGES + 'branch.html#gh=' + r0.repo + (p.open ? '&pr=' + p.open.number : '@' + home) : '' };
    },
    // A top folder's or a repo's head: the repo's mark, the name, the count.
    plainHead(key, value, list) {
      const repo = list[0].repo;
      if (key === 'held') return { label: value === HELD ? 'Held' : 'Not held', tip: value === HELD ? 'Held for sign-off' : 'No edit held' };
      if (key === 'program') return value === window.ListFacets.NONE ? { label: 'No program', tip: 'Watched by no program' } : { label: value, tip: 'Watched by ' + value };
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
      const rows = this.visible;
      if (!this.by.length) return [{ key: '', facet: '', level: 0, rows: this.sortRows([...rows]), groups: null }];
      const dress = (gs, level, parent, outer = '') => {
        const out = gs.map((g) => {
          const key = (parent ? parent + ' > ' : '') + g.value;
          let head = g.key === 'branch' ? this.branchHead(g.rows) : g.key === 'folder' ? this.folderHead(g.rows) : this.plainHead(g.key, g.value, g.rows);
          // Under a branch, a folder's head names the folder alone: the
          // branch's facts are on the head above it.
          if (outer === 'repo' && g.key === 'folder') head = { ...head, repoShort: '' };
          if (outer === 'branch' && g.key === 'folder') head = { label: head.label, repoShort: head.repoShort, tip: head.tip, sortAt: head.sortAt };
          return { icon: facetOf(g.key).icon, ...head, key, facet: g.key, level,
                   rows: g.groups ? g.rows : this.sortRows(g.rows), groups: g.groups ? dress(g.groups, level + 1, key, g.key) : null,
                   size: g.rows.reduce((n, r) => n + this.sizeOf(r), 0) };
        });
        if (gs[0]?.key === 'held') return out;
        if (gs[0]?.key !== 'folder') return out.sort((a, b) => b.rows.length - a.rows.length || a.label.localeCompare(b.label));
        // Folders holding a call first, then the hub's, then each repo's
        // together.
        const lead = (g) => (g.rows.some((r) => r.held) ? 0 : 1);
        const repoOf = (g) => (g.rows[0].repo === HUB ? '' : g.rows[0].repo);
        const tie = (a, b) => lead(a) - lead(b) || repoOf(a).localeCompare(repoOf(b));
        if (this.sort === 'small') return out.sort((a, b) => tie(a, b) || a.size - b.size || a.label.localeCompare(b.label));
        return out.sort((a, b) => tie(a, b) || String(b.sortAt).localeCompare(String(a.sortAt)) || a.label.localeCompare(b.label));
      };
      return dress(L.group(rows, FACETS, this.by), 0, '');
    },
   };
  }));

  window.DocsHeld = { parse, kindOf, folderBranch, branchLabel, wordDelta, linkTargets };
})();
