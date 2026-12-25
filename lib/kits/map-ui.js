// kits/map-ui.js: what the Map's tabs share (window.MapUi): the chips, toolbars, tallies, frames
// and pickers they are drawn with, and the names of the files more than one of them reads.
//
// The Map is one component per tab or family of tabs (lib/alpineComponents/map-*.js) under one
// frame (map.js). A helper that only one of them uses lives in that file; the second user moves it
// here. Nothing here reads `this`: a builder takes Alpine expressions as strings and returns
// markup, so it works in whichever component's template it is written into. The one thing held is
// the two library loads below, shared by every Map on the page.
(function () {
  // A registry has a glyph of its own, since no stock icon says "a table
  // keyed one row per thing": a ruled table whose key column holds a mark
  // per row, drawn on Phosphor's 256 grid with its 16-unit stroke and painted
  // as a mask in the current text colour, so it sits in an <i> among the
  // font's glyphs at 1em. The strip's Registries entry wears it (map.js).
  const REGISTRY_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none" stroke="black" stroke-width="16" stroke-linecap="round" stroke-linejoin="round">'
    + '<rect x="32" y="48" width="192" height="160" rx="8"/><line x1="96" y1="48" x2="96" y2="208"/>'
    + '<line x1="32" y1="101" x2="224" y2="101"/><line x1="32" y1="155" x2="224" y2="155"/>'
    + '<circle cx="64" cy="75" r="11" fill="black" stroke="none"/><circle cx="64" cy="128" r="11" fill="black" stroke="none"/>'
    + '<circle cx="64" cy="181" r="11" fill="black" stroke="none"/></svg>';
  const REGISTRY_GLYPH = 'inline-block size-[1em] align-[-0.125em] bg-current [mask:url(data:image/svg+xml,'
    + encodeURIComponent(REGISTRY_SVG) + ')_center/contain_no-repeat]';
  // Which ref this view's MANIFESTS are read at. ?use= pins the code a page
  // loads; these two files are the code's committed data, and they version
  // with it, so a preview has to read them at the same ref. Pinned to 'main'
  // they lie in both directions: a branch that edits a manifest shows main's
  // copy, and a branch that ADDS one 404s (which is how this was found, on
  // docs/routes.json, from a ?use= link handed over before it was opened).
  // No ?use= is the deployed case and stays on main. The selection comes
  // first, which also covers a renderer's implied web-tools version.
  const useRef = () => {
    try { return window.GH?.refFor?.('mehrlander/web-tools') || new URLSearchParams(location.search).get('use') || 'main'; }
    catch { return 'main'; }
  };

  const SET_MANIFEST = 'docs/portable.csv';
  // Six files, assembled into the one object the Showing tab renders.
  // The three tables are their own CSV registries; routes.json keeps only
  // what is not a table (the grammar, the precedence, the showing frame), so
  // the header's curate link still has one file to open.
  const ROUTES_MANIFEST = 'docs/routes.json';
  const ROUTES_MODES = 'docs/routes-modes.csv';
  const ROUTES_ROUTES = 'docs/routes-routes.csv';
  const SHOWING_MECHANISMS = 'docs/showing-mechanisms.csv';
  // What the subject IS, which is the axis above read one level down. Added
  // 2026-08-31, when three pieces of code were found each answering it
  // privately and disagreeing.
  const ROUTES_KINDS = 'docs/routes-kinds.csv';
  // The subject axis itself, as a registry: what is on screen, typed. Two
  // tables key into it, which is why it left routes.json (2026-09-22).
  const SUBJECTS = 'docs/subjects.csv';
  const ROUTES_PASTE = 'docs/routes-paste.csv';
  const DOCS_MANIFEST = 'docs/docs.csv';
  const THEMES_GRAPH = 'docs/themes.csv';
  // The rules every session loads. The Icons tab's conversation family is
  // the glyphs that end their lead-ins.
  const CONV_DOC = 'docs/CONVERSATION.md';
  // The Tests subview. Same shape as Docs one axis over: the registry says what
  // each check is and what it protects, and the counts are derived.
  const TESTS_MANIFEST = 'docs/tests.csv';
  // The Agents subview. One row per agent the hub ships as a definition file
  // (skills/agents/, listed in the marketplace entry) or spawns as a reader
  // whose prompt is written into a skill. Another repo's own agents are not
  // rows: each repo declares them under `agents` in its .web-tools.json and
  // the estate half reads them through the crawl, as the Skills tab's estate
  // set does, so a private repo's agents stay behind the token.
  const AGENTS_MANIFEST = 'docs/agents.csv';
  // The Harness tab's Automation subview. (Not "Tools": that word is the
  // curated gallery of utility PAGES, the app's Tools view and
  // docs/tools.csv, and the tab
  // must not collide with it.) The registry the lib-kits migration argued for:
  // docs/code-layers.md names node/ and python/ as layers but could not
  // account for the files below them; docs/harness.csv is the accounting
  // (docs/tools.csv was taken: the curated Tools gallery manifest).
  // `role` and the layer glossary are authored, everything else is stamped
  // by the builder, and node/test/ is absent on purpose (docs/tests.csv
  // owns that folder; one file must not answer to two registries).
  const TOOLS_MANIFEST = 'docs/harness.csv';
  // The skill roster as served to other repos. Until 2026-09-27 this was a
  // separate on-demand library, disjoint from the plugin's skills under
  // .claude/skills/. The portable plugin now takes its source from skills/
  // and carries every skill listed here, so the Library and Plugin sets
  // describe one population from two files.
  const SKILLS_MANIFEST = 'skills/manifest.csv';
  // Retired skills, rendered at the foot of Yours: when each left the
  // roster, why, and the file that now carries its guidance.
  const SKILL_ARCHIVE = 'archive/skills/archive.csv';
  // The kit shelf's registry authors nothing: every field is read off the
  // tree by the builder, and the kit's own header comment is the doc the
  // gloss is lifted from (lib/kits/README.md says the header is the
  // authoritative account of each kit, so the tab reads it rather than
  // keeping a second sentence that would age beside it).
  const KITS_MANIFEST = 'docs/kits.csv';
  const COMPONENTS_MANIFEST = 'docs/components.csv';
  // The Outposts tab: places outside git that hold estate material, each
  // with its declaration, observation, check, outpost protocol and upkeep
  // (docs/outposts.md).
  // The account outpost adds its declaration, and with a token the last
  // observation a session wrote to the registry repo. That file carries each
  // state's label and attention flag, so the tab holds no wording of its own
  // for states the check names.
  const OUTPOSTS_MANIFEST = 'docs/outposts.csv';
  const ACCOUNT_SKILLS_MANIFEST = 'docs/account-skills.csv';
  const OUTPOSTS_DOC = 'docs/outposts.md';
  // The Context tab: declared delivery paths and their source inventory. Two
  // halves of one schema. The public half lives here; the private half
  // (the claude.ai account, the environment, user scope, the private repos)
  // lives in the registry repo and is read only with a token, so a reader
  // without one sees the public sources and is told what is missing.
  const CTX_MANIFEST = 'docs/context-sources.csv';
  const CTX_TOPICS = 'docs/context-topics.csv';
  // The Lifetimes tab: the layers a web session runs on, how long each lasts,
  // and what each event does to each of them. The data is
  // docs/environment/lifetimes.json; its facts belong to
  // docs/environment/container.md, and every effect names the passage it
  // rests on. A List and detail: the events are the list, and each row
  // carries a dot per layer, so the list is the whole effect table; the
  // detail is one event's effect on every layer and on every item a layer
  // holds. Colour is the effect and nothing else.
  const LT_DATA = 'docs/environment/lifetimes.json';
  // Escaping is window.esc from vanilla-bundle.js, first in the boot chain.
  const esc = s => window.esc(s);
  // ── The document renderer (renderDoc) ──────────────────────────────────
  // Full-length sibling of the peek's excerpt: same kind decision, same
  // frontmatter fencing, same JSON pretty-print, through SourcePeek's
  // exported pure helpers so the two can never disagree about what a file
  // looks like, with plain fallbacks for a page that never loaded the peek.
  //
  // marked, loaded once for the page. A load that fails is dropped, so the
  // next document asks again rather than showing as source until a reload.
  let sheetMarkedP = null;
  // DOMPurify beside it: kits/md-doc.js sanitizes through it, and without
  // it a markdown file shows as escaped text rather than rendered.
  const sheetScript = (src) => new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = res; s.onerror = () => rej(new Error(src + ' failed to load'));
    document.head.appendChild(s);
  });
  const sheetMarked = () => sheetMarkedP ||= Promise.all([
    window.marked || sheetScript('https://cdn.jsdelivr.net/npm/marked/lib/marked.umd.js'),
    window.DOMPurify || sheetScript('https://cdn.jsdelivr.net/npm/dompurify/dist/purify.min.js'),
  ]).catch(e => { sheetMarkedP = null; throw e; });
  // kits/md-doc.js, lazily and once, beside marked: it is what puts a wide
  // table in its own scroller and a copy control on every heading, and a
  // deck that never opens a markdown file should not pay for it.
  let mdDocP = null;
  const sheetMdDoc = () => mdDocP ||= window.mdDoc ? Promise.resolve()
    : (window.gh?.load
        ? window.gh.load('kits/src-doc.js')
            .then(() => window.gh.load('kits/md-doc.js')).catch(() => {})
        : Promise.resolve());

  // A registry as a markdown table. The estate's CSVs are one record per line
  // by construction (kits/csv.js says so, and every registry keeps its prose
  // single-line to hold that), which is what makes a line-oriented conversion
  // safe: no cell can carry the newline that would break a row in half.
  //
  // A CELL IS DATA, so its markdown is escaped rather than run. The pipe has
  // to move because it is the table's own delimiter; the rest move because a
  // registry that describes markdown is full of markdown, and the first
  // rendering turned a registry's own `[caption](url)` into a link reading
  // "caption". A reader looking at the file has to be able to see the
  // brackets. Backslash escapes render as the bare character, so nothing is
  // added to what is on screen, and emoji are untouched.
  //
  // Ragged rows are PADDED to the widest, never truncated to the header: a
  // row with an extra field is a file that has drifted from its header, and
  // dropping the field would hide exactly the thing worth seeing.
  const csvToMarkdown = (text) => {
    const lines = String(text || '').split(/\r?\n/).filter(l => l.trim());
    if (lines.length < 2) return null;
    const rows = lines.map(l => window.Csv.parseLine(l));
    const cols = Math.max(...rows.map(r => r.length));
    if (cols < 2) return null;
    const cell = (v) => String(v ?? '').trim()
      .replace(/[\\`*_[\]|]/g, (c) => '\\' + c) || ' ';
    const line = (r) => '| ' + Array.from({ length: cols }, (_, i) => cell(r[i])).join(' | ') + ' |';
    return [line(rows[0]), '|' + ' --- |'.repeat(cols), ...rows.slice(1).map(line)].join('\n');
  };

  // MOUNTED, not returned as a string. The section controls are listeners on
  // real nodes, and a string handed to innerHTML would drop them; the deck's
  // slide renderer therefore hands this the box to fill rather than asking it
  // for markup. The non-markdown branches still build a node, so the two
  // paths have one shape.
  async function renderDoc(host, path, text, addr, reading = 'rendered'){
    const sp = window.SourcePeek;
    let kind = sp?.kindOf ? sp.kindOf(path)
      : (/\.(md|markdown)$/i.test(path) ? 'markdown' : /\.json$/i.test(path) ? 'json' : 'source');
    // SOURCE MEANS THE FILE'S OWN BYTES-AS-TEXT. It must happen before CSV
    // conversion, Markdown frontmatter fencing, and JSON pretty-printing or
    // the switch would show a second presentation rather than the raw file.
    if (reading === 'source') {
      host.innerHTML = '<pre data-deck-source class="text-sm font-mono whitespace-pre-wrap m-0">' + esc(text) + '</pre>';
      return 'source';
    }
    // A CSV IS A TABLE, and until 2026-09-04 every one of them arrived here as
    // wrapped raw text: SourcePeek.kindOf answers markdown / json / source,
    // which is the right set for a 28-line hover excerpt and the wrong one for
    // a full read, which the reader's CSVs are in the ordinary case.
    //
    // Converted to a MARKDOWN table rather than built as one. Everything the
    // rendition needs already rides the markdown path: md-doc puts a wide
    // table in its own scroller, the house prose styling applies, and the
    // section controls work. A table built here would be a second table
    // treatment to keep in step with that one.
    //
    // kindOf is left alone deliberately. Widening it would change the PEEK
    // too, and a hover card is a glance at the head of a file where the raw
    // line is what a reader recognizes. The extension test lives here because
    // the decision does.
    const asCsv = kind === 'source' && /\.csv$/i.test(path) && window.Csv?.parseLine;
    if (asCsv) { text = csvToMarkdown(text); kind = 'markdown'; }
    if (kind === 'markdown') {
      try {
        await sheetMarked();
        await sheetMdDoc();
        // Fenced FIRST, and the split runs on the fenced text, so the
        // sections the controls cut and the headings the reader sees come
        // from one parse. Fencing swaps `---` for ``` and keeps the block's
        // line count, so the line numbers in a copied reference still point
        // at the file the reader would open.
        const fenced = sp?.fenceFrontmatter ? sp.fenceFrontmatter(text) : text;
        if (window.mdDoc) { window.mdDoc.render(host, fenced, { addr }); return 'rendered'; }
        host.innerHTML = '<div class="prose prose-sm !max-w-none break-words prose-pre:bg-base-200 prose-pre:text-base-content">'
          + window.markdownHtml(fenced) + '</div>';
        return 'rendered';
      } catch { /* marked unavailable: fall through to source */ }
    }
    const body = (kind === 'json' && sp?.jsonText) ? sp.jsonText(text) : text;
    host.innerHTML = '<pre class="text-sm font-mono whitespace-pre-wrap m-0">' + esc(body) + '</pre>';
    return 'source';
  }

  // ── Tallies: one form for every tab's count ────────────────────────────
  // A count was drawn five ways across the tabs (a sentence, a large number
  // over "of N", icon buttons on Tests, a right-aligned "N of M" on Policy,
  // or nothing), so each tab taught its own (owner, 2026-10-21: "use an icon
  // and try to make it consistent"). Now each is the icon of its kind of
  // row, the number, then the noun, which a phone drops for the icon alone,
  // as Tests already did. The icon is the one the tab listing those rows
  // wears, so a count and the tab it counts look alike.
  // A registry's glyph is REGISTRY_GLYPH.
  const KINDS = {
    tab:      ['ph ph-map-trifold', 'tab'],
    address:  ['ph ph-map-trifold', 'address|addresses'],
    diagram:  ['ph ph-chart-pie-slice', 'diagram'],
    probe:    ['ph ph-magnifying-glass', 'research account'],
    exploration: ['ph ph-compass', 'research account'],
    artifact: ['ph ph-package', 'artifact'],
    document: ['ph ph-file-text', 'document'],
    policy:   ['ph ph-tree-structure', 'policy|policies'],
    skill:    ['ph ph-sparkle', 'skill'],
    file:     ['ph ph-files', 'file'],
    path:     ['ph ph-lightning', 'path'],
    csv:      ['ph ph-file-csv', 'CSV'],
    table:    ['ph ph-table', 'table'],
    registry: [REGISTRY_GLYPH, 'registry|registries'],
    kit:      ['ph ph-toolbox', 'kit'],
    component: ['ph ph-puzzle-piece', 'component'],
    route:    ['ph ph-signpost', 'view'],
    project:  ['ph ph-folders', 'project'],
    program:  ['ph ph-gauge', 'program'],
    peeve:    ['ph ph-cat', 'peeve'],
    pair:     ['ph ph-arrows-left-right', 'pair'],
    group:    ['ph ph-equals', 'group'],
    similar:  ['ph ph-approximate-equals', 'pair'],
    unit:     ['ph ph-squares-four', 'unit'],
    page:     ['ph ph-squares-four', 'page'],
    email:    ['ph ph-at', 'address|addresses'],
    icon:     ['ph ph-shapes', 'icon'],
    form:     ['ph ph-identification-card', 'form'],
    comment:  ['ph ph-chat-centered-text', 'comment'],
    term:     ['ph ph-book-open-text', 'term'],
    tool:     ['ph ph-hammer', 'tool'],
    limit:    ['ph ph-gauge', 'limit'],
  };
  // `n` and `total` are Alpine expressions; "of N" shows only while a filter
  // leaves fewer than all.
  // `named` keeps the noun on a phone, for a count no search box names there.
  const tally = (kind, n, total = '', named = false) => {
    const [icon, noun] = KINDS[kind], [one, many = one + 's'] = noun.split('|');
    return `<span class="inline-flex items-baseline gap-1.5 text-sm text-base-content/60 tabular-nums" data-tally="${kind}">`
      + `<i class="${icon} text-lg self-center text-base-content/50" aria-hidden="true"></i>`
      + `<span class="text-base font-medium text-base-content" x-text="Number(${n} || 0).toLocaleString()"></span>`
      + (total ? `<span x-show="Number(${n} || 0) !== Number(${total} || 0)" x-text="'of ' + Number(${total} || 0).toLocaleString()"></span>` : '')
      + `<span${named ? '' : ' class="max-sm:sr-only"'} x-text="Number(${n} || 0) === 1 ? '${one}' : '${many}'"></span></span>`;
  };

  // The UI units tables (data/ui-units/README.md): the codes a unit is coded
  // with, the units both apps show, and each unit's coding. Rows naming files
  // in the private home repo live in home's own data/ui-units/ and are read
  // with a token, through a client that names no ref, so a link's refs=
  // selection reaches a branch of home before it merges.
  const UI_CODES = 'data/ui-units/codes.csv';
  const UI_UNITS = 'data/ui-units/units.csv';
  const UI_CODED = 'data/ui-units/coded.csv';
  // A body code with parts is an interface a unit's markup can declare
  // (codebook.md, "Declaring a pattern in markup"). parts.csv names and
  // glosses each part; instances.csv, beside each store's coded.csv, holds what
  // node/build/ui-instances.mjs found when it checked the declarations.
  const UI_PARTS = 'data/ui-units/parts.csv';
  // The dimensions the units are coded on, one row each, in the order the
  // Dimensions subview draws them; a dimension's codes are codes.csv's rows
  // whose axis names it.
  const UI_DIMS = 'data/ui-units/dimensions.csv';
  const UI_INSTANCES = 'data/ui-units/instances.csv';
  const UI_CODEBOOK = 'data/ui-units/codebook.md';
  const UI_PRIVATE = 'mehrlander/home';
  // Each unit's shots: a manifest beside them names the files. web-tools' and
  // home's units' shots both live in the private registry's thumbs/ (its
  // README says why) and are fetched under a token; with none, a card keeps
  // its placeholder. node/build/ui-shots.mjs writes both.
  const UI_THUMBS = 'thumbs/mehrlander/web-tools/ui-units/';
  const UI_THUMBS_PRIVATE = 'thumbs/mehrlander/home/ui-units/';

  // The config cache's one shared fresh read lives in kits/work-declarations.js,
  // with the declarations it feeds, so the Research pane shares it too; the
  // shell boot-loads the kit.
  const readConfigsCache = (...a) => window.WorkDeclarations.readConfigsCache(...a);
  // Another repository's ref: what the selection names for it, else main.
  const selRef = (repo, path) => window.GH?.refFor?.(repo, path) || 'main';
  // The third file of the pair's own family: what each value of a closed
  // domain means, which the domain column can only list. Read here so the tab
  // can define its own columns from data rather than from a paragraph above
  // them. That is the whole reason the legend exists: registries.md carried a
  // vocabulary table whose rows glossed columns already glossed here, and a
  // second copy of a definition is a definition that will disagree with
  // itself.
  const PROPS_VOCAB = 'docs/vocabularies.csv';
  // Pill rows keep their labels intact and scroll within the available width.
  // `relative` makes the strip the containing block of what it scrolls, so a
  // pill's sr-only label is clipped with it rather than widening the pane.
  // `py-0.5` because a scroll box clips on every side: iOS Safari cut the
  // pills' bottom border where it met the box's edge (owner, 2026-10-21).
  const mapPillStrip = 'relative flex flex-nowrap min-w-0 max-w-full overflow-x-auto py-0.5 whitespace-nowrap [scrollbar-width:thin] [&>button]:shrink-0 [&>button]:whitespace-nowrap';

  // The pinned stack below lg is navigation and the current group heading,
  // nothing more: the collection controls and filter rows scroll away with
  // the list, since a held chip row consumes a phone's viewport (html-style,
  // "Put filters in a header dropdown"). It held both until 2026-10-12, when
  // they took about 310 of the Map pane's 583 pixels at 320 by 640. Each held
  // layer carries data-map-sticky, which initMapSticky measures into the
  // offset the group heading reads.
  const mapStick = 'max-lg:sticky max-lg:bg-base-100 max-lg:[box-shadow:-1rem_0_var(--color-base-100),1rem_0_var(--color-base-100)]';
  const mapStickGroup = mapStick + ' max-lg:top-[var(--map-stack-h,0px)] max-lg:z-10 max-lg:py-1.5 max-lg:border-b max-lg:border-base-200';
  // A tab's opening diagram: the first thing in the tab below its own
  // controls, named by the tab's `opener` in docs/map-tabs.csv. data-diagram
  // is the diagram's id in docs/figures.csv (node/test/map-openers.test.mjs
  // holds the order).
  const opener = (id, body, attrs = '') => `<div data-diagram="${id}" data-pattern="figure" class="min-w-0 mb-5" ${attrs}>${body}</div>`;
  // Enter on a button already clicks it, so the key is read only on other
  // marks. The mark under the pointer, or whose tip is open, and every copy of
  // it in the diagram carry data-lit (litMark, map.js), which LIT outlines.
  const LIT = 'data-lit:z-10 data-lit:outline-2 data-lit:outline-offset-1 data-lit:outline-[var(--color-base-content)]';
  const treeOpener = (id, html, tap = 'mapTreeTap') => opener(id, `<div x-html="${html}"></div>`,
    `x-show="${html}" @click="litMark($el, $event.target); ${tap}($event)" @keydown.enter="$event.target.closest('button') || ${tap}($event)"
     @mouseover="litHover($el, $event.target)" @mouseleave="litHover($el)" x-effect="nodeTip || litMark($el)"`);
  // Collection controls keep their own semantics and share this compact row.
  // `filters` is markup, or { html, show } when the filters row should hide
  // with what it holds (a repository row with no choice to offer).
  const mapToolbar = (controls = '', filters = '', actions = '') => {
    const f = typeof filters === 'string' ? { html: filters } : filters;
    // A tab with nothing to put here (a diagram, a deck) draws no row: what
    // the tab is and reads lives in the app drawer's About tab, not here.
    if (!controls.trim() && !f.html && !actions.trim()) return '';
    // Filters alone draw their own row, with no empty toolbar above it.
    return `${!controls.trim() && !actions.trim() ? '' : `
    <div class="flex items-start gap-2 mb-3 max-sm:mb-2 min-w-0" data-slot="frame:toolbar">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2 grow min-w-0 min-h-8 text-sm text-base-content/60">${controls}</div>
      ${actions.trim() ? '<div class="flex items-center gap-1 shrink-0" data-slot="frame:actions">' + actions + '</div>' : ''}
    </div>`}${f.html ? '<div' + (f.show ? ' x-show="' + f.show + '"' : '') + ' class="' + mapPillStrip + ' items-center gap-2 mb-3 text-sm" data-slot="frame:filters">' + f.html + '</div>' : ''}`;
  };

  // The Peeves subview. The list ships in the plugin, so it is public; the
  // owner's own words behind each row are not, and are read from the
  // private registry with a token, the way the estate sets are.
  const PEEVES_LIST = 'skills/peeves/peeves.csv';
  // The Registries tab. The other seven each render ONE manifest; this one
  // renders the table that says what a manifest is, so it is the index the
  // rack hangs off rather than an eighth peer. Added 2026-08-10, once the
  // reconciliation had made it worth reading: each registry with a target
  // grain, a scope, a gate, and two enforcement layers behind it. (No count
  // here on purpose: two prose copies of the count sat one behind the table
  // within a week of being written, so the total is this tab's to derive.)
  // Each row also shows WHERE THE REGISTRY RENDERS: `renders_in`, the app
  // files that name its path, derived by registries-reach.mjs. A registry
  // with none wears the warning badge, because the registry audits keep
  // finding the same law (an authored claim nothing reads goes wrong), and a
  // registry no surface renders is that exposure one level up.
  // The registry pair. One file per registry since 2026-08-16: CSV cannot hold
  // two tables, which is what makes "a registry is a file" true by construction
  // and what retired the carrier/rows/format trio for a single `path`.
  const PROPS_MANIFEST = 'docs/registries.csv';
  const PROPS_DECLS = 'docs/properties.csv';
  // The pages catalog, read here only for its skill-demos rows. Its builder
  // (node/build/pages-index.mjs) already finds every skills/*/demo.html, so
  // a skill's demo badge joins that rather than a column kept by hand.
  const PAGES_CATALOG = 'pages/pages.csv';
  // A chip is one pill in a row that narrows or regroups a list: the
  // repository row, Skills' source and subject rows, Agents' sets, Automation's triggers, the Gallery's Group by. One
  // shape for all of them, so a row of chips reads as narrowing rather than
  // as a third level of tabs; only
  // the two strips at the top are drawn as tabs. Toned chips, whose colour
  // keys the rows below (Tests, Dimensions), keep their own.
  // Tighter on a phone, where three rows of chips cost a list its rows
  // (owner, 2026-10-24: "less pill padding, less space between rows").
  const mapChip = 'shrink-0 flex items-center gap-1.5 rounded-full px-2.5 py-1 max-sm:px-2 max-sm:py-0.5 text-sm whitespace-nowrap transition-colors';
  const mapChipOn = 'bg-primary/10 text-primary';
  const mapChipOff = 'bg-base-200/60 text-base-content/60 hover:text-base-content';
  const mapChipNone = 'bg-base-200/30 text-base-content/30';

  // ── Repository choice: one row wherever a tab has one ──────────────────
  // It was a select on Data and Research, a tab strip on Docs and Growth,
  // and pills on Names. Now one row in the toolbar's filters slot: a
  // repository glyph, then pills in the Activity view's repo-chip form (mono
  // names and counts, rounded), which sets it apart from the tab strips
  // above so it does not read as a third level of tabs. It scrolls sideways
  // rather than wrapping, and shows only when it offers a choice. A tab
  // supplies `items`, an expression for [{ key, label, n, title }] (key ''
  // for All), the expression for the current key, and the statement that
  // picks `r.key`; it goes in mapToolbar's filters slot, which hides with it.
  const repoStrip = (items, current, pick) => ({ show: `(${items}).filter(r => r.key).length > 1`, html: `
    <div class="flex items-center gap-1.5 min-w-0" role="radiogroup" aria-label="Repository" data-slot="frame:selector">
      <i class="ph ph-book-bookmark text-lg text-base-content/40 shrink-0" aria-hidden="true"></i>
      <template x-for="r in ${items}" :key="r.key">
        <button type="button" role="radio" :aria-checked="(${current}) === r.key ? 'true' : 'false'" @click="${pick}"
                :data-title-tip="r.title || null"
                class="${mapChip}" :class="(${current}) === r.key ? '${mapChipOn}' : '${mapChipOff}'">
          <span class="font-mono" x-text="r.label"></span><span x-show="r.n != null" class="font-mono opacity-60" x-text="r.n"></span></button>
      </template>
    </div>` });

  // Labelled horizontal bars for an opener: a row per group, the bar as
  // long as the row's total against the largest, split into segments that
  // each answer a tap (data-node). A row with a `key` answers a tap on its
  // label too. rows: [{ key, label, tip, total, count, segs:
  // [{ key, n, tone, aria }] }]; legend is markup drawn above. `wide` gives
  // the labels more room and sets the rows in two columns on a phone.
  const segBars = ({ rows, legend = '', label, wide = false }) => {
    const esc = window.esc, max = Math.max(1, ...rows.map(r => r.total));
    return (legend ? `<div class="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-sm" data-part="legend">${legend}</div>` : '')
      + `<div class="grid ${wide ? 'grid-cols-[4.5rem_minmax(0,1fr)_1.75rem_4.5rem_minmax(0,1fr)_1.75rem] sm:grid-cols-[12rem_minmax(0,1fr)_2.25rem]' : 'grid-cols-[6.5rem_minmax(0,1fr)_2.25rem]'} gap-x-2 gap-y-0.5 items-center" role="group" aria-label="${esc(label)}">`
      + rows.map(r => (r.key
          ? `<button type="button" data-node="${esc(r.key)}" class="text-sm truncate text-left cursor-pointer hover:text-primary ${LIT}"${r.tip ? ` data-title-tip="${esc(r.tip)}"` : ''}>${esc(r.label)}</button>`
          : `<span class="text-sm truncate"${r.tip ? ` data-title-tip="${esc(r.tip)}"` : ''}>${esc(r.label)}</span>`)
        + `<span class="flex h-6 items-center min-w-0"><span class="flex h-4 gap-px min-w-0" style="width:${(r.total / max * 100).toFixed(2)}%">`
        + r.segs.map(g => `<button type="button" data-node="${esc(g.key)}" aria-label="${esc(g.aria)}" class="relative h-full min-w-[3px] rounded-[1px] cursor-pointer hover:opacity-75 ${LIT} ${g.tone}" style="flex:${g.n} 1 0"></button>`).join('')
        + `</span></span><span class="text-sm tabular-nums text-base-content/70 text-right">${esc(String(r.count ?? r.total))}</span>`).join('') + `</div>`;
  };
  // Rows of squares, a square per member: each row a label, its squares and
  // their count. A square is 22px with 2px between, so a finger has 24, and
  // carries an icon or nothing; its name is its accessible name and the tip
  // its tap opens. `spine` marks the rows with a dot down the left edge and
  // joins the first `spine` of them by a line, for rows that follow one another
  // in time. A row's squares wrap on a phone. A row with `pick` has a button for
  // a label (data-pick, pressed when `on`), and `dim` fades its squares.
  const squareRows = ({ rows, legend = '', label, spine = 0 }) => {
    const esc = window.esc;
    return (legend ? `<div class="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-sm" data-part="legend">${legend}</div>` : '')
      + `<div class="grid ${spine ? 'grid-cols-[7rem_minmax(0,1fr)_1.5rem]' : rows.some(r => r.pick) ? 'grid-cols-[6.5rem_minmax(0,1fr)_1.5rem]' : 'grid-cols-[5.75rem_minmax(0,1fr)_1.5rem]'} items-stretch" role="group" aria-label="${esc(label)}">`
      + rows.map((r, i) => `<span class="relative flex items-center text-sm leading-5 min-w-0 py-1 pr-1 ${spine ? 'pl-4' : i ? 'border-t border-base-200' : ''}"${r.tip ? ` data-title-tip="${esc(r.tip)}"` : ''}>`
        + (spine ? `${i < spine ? `<span class="absolute left-[3px] w-px bg-base-content/30 ${i ? 'top-0' : 'top-1/2'} ${i < spine - 1 ? 'bottom-0' : 'bottom-1/2'}" aria-hidden="true"></span>` : ''}<span class="absolute left-0 top-1/2 -translate-y-1/2 size-[7px] rounded-full ${i < spine ? 'bg-base-content/60' : 'border border-base-content/60'}" aria-hidden="true"></span>` : '')
        + (r.pick ? `<button type="button" data-pick="${esc(r.pick)}" aria-pressed="${!!r.on}" class="max-w-full truncate rounded-full px-2 py-0.5 cursor-pointer ${r.on ? 'bg-primary/10 text-primary' : 'bg-base-200/60 hover:text-primary'}">${esc(r.label)}</button>` : `<span>${esc(r.label)}</span>`) + '</span>'
        + `<span class="flex flex-wrap content-center gap-0.5 min-w-0 py-1 ${r.dim ? 'opacity-35' : ''} ${i ? 'border-t border-base-200' : ''}">`
        + r.items.map(t => `<button type="button" data-node="${esc(t.key)}"${t.attrs ? ' ' + t.attrs : ''} aria-label="${esc(t.aria)}" class="relative size-[22px] inline-flex items-center justify-center rounded border text-sm cursor-pointer hover:text-primary hover:border-primary focus-visible:border-primary ${LIT} ${t.tone}${t.on ? ' ring-2 ring-[var(--color-primary)]' : ''}">${t.icon ? `<i class="ph ${esc(t.icon)}" aria-hidden="true"></i>` : ''}</button>`).join('')
        + `</span><span class="flex items-center justify-end text-sm tabular-nums text-base-content/70 ${i ? 'border-t border-base-200' : ''}">${r.items.length}</span>`).join('') + `</div>`;
  };
  const swatch = (tone, text, n, tip = '') => `<span class="inline-flex items-center gap-1.5"${tip ? ` data-title-tip="${window.esc(tip)}"` : ''}><span class="inline-block size-2.5 rounded-sm ${tone}"></span>${window.esc(text)}<span class="tabular-nums text-base-content/60">${n}</span></span>`;

  // The session counts the Growth chart's y axis reads, on the private
  // registry's background branch, where the Lenovo daemon rebuilds them daily
  // from the records (python/doc-reads.py).
  const GROWTH_READS = 'state/doc-reads.json', GROWTH_READS_REF = 'background';

  // The private half is read at main unless ?regref= names another ref, so
  // a registry change can be shown before it merges (a call's proof frames
  // this tab at the branch that makes the claim).
  const ctxPrivRef = () => {
    try { return new URLSearchParams(location.search).get('regref') || 'main'; } catch (e) { return 'main'; }
  };

  const CTX_HOOKS = 'skills/hooks/hooks.json';
  // A UI unit's anatomy, drawn. One small wireframe per body code and one per
  // phone code, each a sketch of the code's gloss in codes.csv, so the deck
  // slide shows the arrangement before it names it. Bars are rows of text,
  // boxes are regions, and the primary tint marks the thing the code turns
  // on: the picked row, the opened card, the chart. A code without a sketch
  // (a reader's new: proposal) draws its icon instead.
  const sk = {
    bar: (c = '') => `<span class="block rounded-[2px] bg-base-content/25 ${c}"></span>`,
    box: (c = '') => `<span class="block rounded-[3px] bg-base-content/15 ${c}"></span>`,
    ink: (c = '') => `<span class="block rounded-[3px] bg-primary/40 ${c}"></span>`,
    n: (k, f) => Array.from({ length: k }, (_, i) => f(i)).join(''),
    col: (inner, c = '') => `<span class="flex flex-col gap-[3px] ${c}">${inner}</span>`,
    row: (inner, c = '') => `<span class="flex gap-[3px] ${c}">${inner}</span>`,
  };

  // The pane that scrolls this component: the Map's, or in the Docs view the
  // sections' (app/index.html, data-map-pane), which paneFit and the sticky
  // headings measure against.
  const MAP_PANE = '[data-pane="map"], [data-map-pane]';
  // A detail that takes its list's place in a narrow pane: openDetail, called
  // as a row is picked, puts the detail's head in view where the list has gone,
  // and closeDetail returns the pane to the row it was picked from. Beside a
  // list that stays, neither moves the pane.
  const openDetail = el => {
    const pane = el.closest(MAP_PANE), list = el.closest('[data-part="list"]'), top = pane?.scrollTop;
    if (pane && list) setTimeout(() => { if (!list.getClientRects().length) { pane._listTop = top; pane.scrollTop = 0; } });
  };
  const closeDetail = el => {
    const pane = el.closest(MAP_PANE);
    if (pane) setTimeout(() => { pane.scrollTop = pane._listTop || 0; });
  };
  const MACHINES_CSV = 'docs/machines.csv';
  // A list of questions, each answered by picking it. The Context tab's
  // questions and the Writers tab's how-to questions are one form.
  const mapQuestionGrid = 'grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 gap-x-4 gap-y-1';
  const mapQuestionRow = 'text-left text-base px-3 py-2 border-b border-base-300 hover:bg-base-200';
  const mapQuestionOn = 'bg-primary/10 text-primary border-primary', mapQuestionOff = 'text-base-content/80';

  const C = { unit: 'fill-violet-100 stroke-violet-600', unitInk: 'fill-violet-700', coll: 'fill-blue-100 stroke-blue-600', collInk: 'fill-blue-700',
              field: 'fill-teal-100 stroke-teal-700', fieldInk: 'fill-teal-800', chrome: 'fill-amber-100 stroke-amber-700', chromeInk: 'fill-amber-800' };

  // What the FAB says about the view a link put in front of the reader: the
  // receiving end of the Showing tab's mechanisms, by the same axes.
  const FAB_SIGNALS = 'docs/fab-signals.csv';
  // The tab ledes, and each tab's longer account, one row per address.
  // The keys stay in map.js's TABS and SUBVIEWS; the prose is in the CSV so a
  // lede links to the row that holds it (docs/registries.md, "in code, as an
  // authoritative array": the sentences left the array, not copied out of it).
  const TAB_LEDES = 'docs/map-tabs.csv';

  // ── A figure with a detail, the frame the Structure chart and the Model
  // figures share (state: figSel, figPick, figBack, figStep, figTap). Where
  // the pane is 48rem or wider the figures fill it and the selected node's
  // detail sits beside them. Narrower, a list of the figure's nodes takes
  // their place (house style, list and detail): a tap opens the detail with
  // a Back control, and Back returns to the list where it was scrolled.
  // `rows` is an expression for the list's rows ({ key, depth, title, sub,
  // tone, kids, icon?, pic? }), an icon's class or a small drawing in place of the
  // tone's dot, `title` one for the detail's heading, `detail` the
  // detail's markup, drawn in both places.
  const figStepBtns = (id, rows) => `
            <button type="button" class="btn btn-ghost btn-sm btn-square cursor-pointer hover:text-primary" @click="figStep('${id}', ${rows}, -1)" aria-label="Previous" data-title-tip="Previous"><i class="ph ph-caret-up text-base"></i></button>
            <button type="button" class="btn btn-ghost btn-sm btn-square cursor-pointer hover:text-primary" @click="figStep('${id}', ${rows}, 1)" aria-label="Next" data-title-tip="Next"><i class="ph ph-caret-down text-base"></i></button>`;
  const figureFrame = ({ id, figures, detail, rows, title, phone = '' }) => `
    <div class="@container" data-figure="${id}">
      <div class="hidden @3xl:grid gap-6 items-start" :class="figSel('${id}') ? '@3xl:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]' : ''">
        <div class="min-w-0" x-init="figMeasure('${id}', $el)" @click="figTap('${id}', $event)" @keydown.enter.prevent="figTap('${id}', $event)" @keydown.space.prevent="figTap('${id}', $event)">${figures}</div>
        <aside x-show="figSel('${id}')" x-cloak data-part="detail" data-at="${id}-detail" class="@container sticky top-2 rounded-box border border-base-300 bg-base-100 p-4 flex flex-col gap-3 min-w-0">
          <div class="flex items-center gap-1">
            <span class="text-lg font-semibold truncate flex-1 min-w-0" x-text="${title}"></span>${figStepBtns(id, rows)}
            <button type="button" class="btn btn-ghost btn-sm btn-square cursor-pointer hover:text-primary" @click="figPick('${id}', '')" aria-label="Close the detail" data-title-tip="Close"><i class="ph ph-x text-base"></i></button>
          </div>
          ${detail}
        </aside>
      </div>
      <div class="@3xl:hidden">
        ${phone ? `<div x-show="!figSel('${id}')" class="min-w-0 mb-4" @click="figTap('${id}', $event)" @keydown.enter.prevent="figTap('${id}', $event)">${phone}</div>` : ''}
        <div x-show="!figSel('${id}')" role="list" data-part="list" data-at="${id}-list" class="flex flex-col">
          <template x-for="r in ${rows}" :key="r.key + ':' + r.depth">
            <button type="button" role="listitem" @click="figPick('${id}', r.key)" :data-node="r.key" :class="FIG_INDENT[Math.min(r.depth, 5)]"
                    class="flex items-center gap-2.5 pr-2 py-2 min-h-11 border-b border-base-200 text-left cursor-pointer hover:bg-base-200" data-part="item">
              <span x-show="!r.icon && !r.pic" class="size-2.5 shrink-0 rounded-full" :class="FIG_DOT[r.tone] || FIG_DOT.neutral"></span>
              <i x-show="r.icon" class="ph shrink-0 text-lg text-base-content/70" :class="r.icon" aria-hidden="true"></i>
              <span x-show="r.pic" class="shrink-0" x-html="r.pic || ''"></span>
              <span class="min-w-0 flex-1"><span class="block text-base font-medium truncate" x-text="r.title"></span>
                <span x-show="r.sub" class="block text-sm text-base-content/60 truncate" x-text="r.sub"></span></span>
              <span x-show="r.kids" class="text-sm text-base-content/50 tabular-nums" x-text="r.kids"></span>
              <i class="ph ph-caret-right text-base-content/40"></i>
            </button>
          </template>
        </div>
        <div x-show="figSel('${id}')" x-cloak data-part="detail" data-at="${id}-detail-phone" class="@container flex flex-col gap-3">
          <div class="sticky top-0 z-10 py-1.5 bg-base-100 border-b border-base-300 flex items-center gap-1">
            <button type="button" class="btn btn-ghost btn-sm min-h-11 cursor-pointer hover:text-primary" @click="figBack('${id}')" data-at="${id}-back"><i class="ph ph-arrow-left text-base"></i>Back</button>
            <span class="font-semibold truncate flex-1 min-w-0" x-text="${title}"></span>${figStepBtns(id, rows)}
          </div>
          ${detail}
        </div>
      </div>
    </div>`;

  // The scheduled tasks registry, read by the Scheduled tab and by the Tests
  // tab's Lenovo jobs. It lives in the registry repo, so only a token reads it.
  const SCHED_TASKS = 'data/design/scheduled-tasks.csv';
  const readSchedTasks = async (repo, opts) =>
    window.Csv.rows((await new window.GH({ token: window.TOKEN, repo, ref: ctxPrivRef() }).get(SCHED_TASKS, opts)).text);
  // The registry's `schedule` is cron in UTC (web-tools-private README,
  // "Scheduled tasks"). Parsed here as python/scheduled-tasks.py parses it, read into
  // words for the shapes the registry uses, and stepped forward for the
  // next firing, which is shown in the reader's own time.
  const schedCron = (expr) => {
    const p = String(expr || '').trim().split(/\s+/);
    if (p.length !== 5) return null;
    const B = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
    const sets = p.map((f, i) => {
      const out = new Set();
      for (const part of f.split(',')) {
        const m = part.match(/^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/);
        if (!m) return null;
        const a = m[1] === '*' ? B[i][0] : +m[1];
        const b = m[2] ? +m[2] : (m[1] === '*' || m[3] ? B[i][1] : a);
        for (let v = a; v <= b; v += +(m[3] || 1)) out.add(i === 4 ? v % 7 : v);
      }
      return out;
    });
    return sets.includes(null) ? null : { p, sets, anyDay: p[2] === '*', anyDow: p[4] === '*' };
  };
  const schedNext = (c, from = new Date()) => {
    const t = new Date(from);
    t.setUTCSeconds(0, 0); t.setUTCMinutes(t.getUTCMinutes() + 1);
    const day = (d) => c.sets[3].has(d.getUTCMonth() + 1) && ((c.anyDay || c.anyDow)
      ? c.sets[2].has(d.getUTCDate()) && c.sets[4].has(d.getUTCDay())
      : c.sets[2].has(d.getUTCDate()) || c.sets[4].has(d.getUTCDay()));
    for (let i = 0; i < 4000; i++) {
      if (!day(t)) { t.setUTCHours(24, 0, 0, 0); continue; }
      if (!c.sets[1].has(t.getUTCHours())) { t.setUTCHours(t.getUTCHours() + 1, 0, 0, 0); continue; }
      const ms = [...c.sets[0]].filter(x => x >= t.getUTCMinutes());
      if (ms.length) { t.setUTCMinutes(Math.min(...ms)); return t; }
      t.setUTCHours(t.getUTCHours() + 1, 0, 0, 0);
    }
    return null;
  };
  const schedWords = (c) => {
    const [m, h, dom, mon, dow] = c.p;
    const num = (x) => /^\d+$/.test(x), pad = (x) => String(x).padStart(2, '0');
    const raw = 'cron ' + c.p.join(' ') + ' (UTC)';
    if (mon !== '*' || !num(m)) return raw;
    if (h === '*' && dom === '*' && dow === '*') return +m ? 'Hourly, at :' + pad(m) : 'Hourly';
    const step = h.match(/^\*\/(\d+)$/);
    if (step && dom === '*' && dow === '*') return 'Every ' + step[1] + ' hours';
    if (!num(h)) return raw;
    const at = ' at ' + pad(h) + ':' + pad(m) + ' UTC';
    if (dom === '*' && dow === '*') return 'Daily' + at;
    if (dom === '*' && /^\d(,\d)*$/.test(dow)) {
      const DAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
      const ds = dow.split(',').map(d => DAYS[+d % 7]);
      return 'Weekly, ' + (ds.length > 1 ? ds.slice(0, -1).join(', ') + ' and ' + ds.at(-1) : ds[0]) + at;
    }
    if (dow === '*' && num(dom)) {
      const n = +dom, suf = (n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
      return 'Monthly, on the ' + n + suf + at;
    }
    return raw;
  };
  // The same schedule in the reader's own time, which the day chart also
  // draws in. A shape it does not name keeps schedWords' UTC reading.
  const schedLocal = (c) => {
    const n = schedNext(c);
    if (!n) return schedWords(c);
    const [ms, hs, dom, mon, dow] = c.sets.map(x => [...x].sort((a, b) => a - b));
    const hour = (h) => { const d = new Date(n); d.setUTCHours(h, 0, 0, 0); return d.toLocaleTimeString([], { hour: 'numeric' }); };
    // A cron day is a UTC day; the local one can be the day before or after.
    const at = new Date(n); if (hs.length > 1) at.setUTCHours(hs[0]);
    const shift = (at.getDay() - at.getUTCDay() + 7) % 7;
    const DAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
    const ld = c.anyDow ? [] : dow.map(d => (d + shift) % 7).sort((a, b) => a - b);
    const days = ld.length > 6 ? '' : ld.join() === '1,2,3,4,5' ? 'weekdays' : ld.map(d => DAYS[d]).join(', ');
    const M = (m) => new Date(2000, m - 1, 1).toLocaleString([], { month: 'short' });
    // The months as one span, which may run over the new year.
    const first = mon.filter(m => !mon.includes(m === 1 ? 12 : m - 1)), last = mon.filter(m => !mon.includes(m === 12 ? 1 : m + 1));
    const months = mon.length === 12 ? '' : first.length === 1 ? (first[0] === last[0] ? M(first[0]) : M(first[0]) + ' to ' + M(last[0])) : mon.map(M).join(', ');
    const tail = months ? ', ' + months : '';
    if (ms.length * hs.length === 1) {
      const time = ' at ' + n.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      if (!c.anyDay) return dom.length === 1 && c.anyDow && !shift ? schedWords({ ...c, p: ['0', '0', c.p[2], '*', '*'] }).replace(/ at .*/, '') + time + tail : schedWords(c);
      return (days ? days[0].toUpperCase() + days.slice(1) : 'Daily') + time + tail;
    }
    if (!c.anyDay) return schedWords(c);
    const gap = ms.length > 1 ? ms[1] - ms[0] : 60, even = ms.every((m, i) => m === ms[0] + i * gap) && 60 % gap === 0 && ms.length === 60 / gap;
    const run = hs.length === 24 || hs.every((h, i) => h === hs[0] + i);
    if (!even || !run) return schedWords(c);
    const every = gap === 60 ? 'Hourly' + (ms[0] ? ' at :' + String(n.getMinutes()).padStart(2, '0') : '') : 'Every ' + gap + ' minutes';
    return every + (hs.length < 24 ? ', ' + hour(hs[0]) + ' to ' + hour((hs.at(-1) + 1) % 24) : '') + (days ? ', ' + days : '') + tail;
  };
  const schedWhen = (t) => {
    if (!t.schedule) return t.runner === 'session-start'
      ? { words: 'When a Claude Code session starts, if due', next: '', warn: false }
      : { words: 'No schedule, so nothing starts it', next: '', warn: true };
    const c = schedCron(t.schedule);
    if (!c) return { words: 'Unreadable schedule: ' + t.schedule, next: '', warn: true };
    // A task that starts every day says its next start in its schedule.
    const n = t.status !== 'off' && c.p.slice(2).some(f => f !== '*') && c.sets[0].size * c.sets[1].size === 1 ? schedNext(c) : null;
    return { words: schedLocal(c), warn: false,
             next: n ? 'next ' + n.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '' };
  };

  window.MapUi = {
    REGISTRY_GLYPH, useRef, SET_MANIFEST, ROUTES_MANIFEST, ROUTES_MODES, ROUTES_ROUTES, SHOWING_MECHANISMS,
    ROUTES_KINDS, SUBJECTS, ROUTES_PASTE, DOCS_MANIFEST, THEMES_GRAPH, CONV_DOC, TESTS_MANIFEST,
    AGENTS_MANIFEST, TOOLS_MANIFEST, SKILLS_MANIFEST, SKILL_ARCHIVE, KITS_MANIFEST, COMPONENTS_MANIFEST,
    OUTPOSTS_MANIFEST, ACCOUNT_SKILLS_MANIFEST, OUTPOSTS_DOC, CTX_MANIFEST, CTX_TOPICS, LT_DATA, esc,
    sheetMarked, csvToMarkdown, renderDoc, tally, UI_CODES, UI_UNITS, UI_CODED, UI_PARTS, UI_DIMS,
    UI_INSTANCES, UI_CODEBOOK, UI_PRIVATE, UI_THUMBS, UI_THUMBS_PRIVATE, readConfigsCache, selRef, PROPS_VOCAB,
    mapPillStrip, mapStick, mapStickGroup, treeOpener, LIT, mapToolbar, PEEVES_LIST, PROPS_MANIFEST, PROPS_DECLS,
    PAGES_CATALOG, mapChip, mapChipOn, mapChipOff, mapChipNone, repoStrip, segBars, squareRows, swatch, GROWTH_READS,
    GROWTH_READS_REF, ctxPrivRef, CTX_HOOKS, sk, MAP_PANE, openDetail, closeDetail, MACHINES_CSV, mapQuestionGrid, mapQuestionRow,
    mapQuestionOn, mapQuestionOff, C, FAB_SIGNALS, TAB_LEDES, figureFrame, SCHED_TASKS, readSchedTasks,
    schedCron, schedNext, schedWords, schedLocal, schedWhen,
  };
})();
