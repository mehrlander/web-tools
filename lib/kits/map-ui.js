// kits/map-ui.js: what the Map's tabs share (window.MapUi): the chips, toolbars, tallies, frames
// and pickers they are drawn with, and the names of the files more than one of them reads.
//
// The Map is one component per tab or family of tabs (lib/alpineComponents/map-*.js) under one
// frame (map.js). A helper that only one of them uses lives in that file; the second user moves it
// here. Nothing here holds state or reads `this`: a builder takes Alpine expressions as strings
// and returns markup, so it works in whichever component's template it is written into.
(function () {
  // The config cache's one shared fresh read lives in kits/work-declarations.js,
  // with the declarations it feeds, so the Research pane shares it too; the
  // shell boot-loads the kit.
  const readConfigsCache = (...a) => window.WorkDeclarations.readConfigsCache(...a);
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
  // Another repository's ref: what the selection names for it, else main.
  const selRef = (repo, path) => window.GH?.refFor?.(repo, path) || 'main';
  // The Tests subview. Same shape as Docs one axis over: the registry says what
  // each check is and what it protects, and the counts are derived.
  const TESTS_MANIFEST = 'docs/tests.csv';
  // Escaping is window.esc from vanilla-bundle.js, first in the boot chain.
  const esc = s => window.esc(s);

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
  const treeOpener = (id, html, tap = 'mapTreeTap') => opener(id, `<div x-html="${html}"></div>`,
    `x-show="${html}" @click="${tap}($event)" @keydown.enter="${tap}($event)"`);
  const mapToolbar = (controls = '', filters = '', actions = '') => {
    const f = typeof filters === 'string' ? { html: filters } : filters;
    // A tab with nothing to put here (a diagram, a deck) draws no row: what
    // the tab is and reads lives in the app drawer's About tab, not here.
    if (!controls.trim() && !f.html && !actions.trim()) return '';
    return `
    <div class="flex items-start gap-2 mb-3 max-sm:mb-2 min-w-0" data-slot="frame:toolbar">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2 grow min-w-0 min-h-8 text-sm text-base-content/60">${controls}</div>
      ${actions.trim() ? '<div class="flex items-center gap-1 shrink-0" data-slot="frame:actions">' + actions + '</div>' : ''}
    </div>${f.html ? '<div' + (f.show ? ' x-show="' + f.show + '"' : '') + ' class="' + mapPillStrip + ' items-center gap-2 mb-3 text-sm" data-slot="frame:filters">' + f.html + '</div>' : ''}`;
  };

  // A registry has a glyph of its own, since no stock icon says "a table
  // keyed one row per thing": a ruled table whose key column holds a mark
  // per row, drawn on Phosphor's 256 grid with its 16-unit stroke and painted
  // as a mask in the current text colour, so it sits in an <i> among the
  // font's glyphs at 1em. Above the component, since the strip's Registries
  // entry wears it.
  const REGISTRY_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none" stroke="black" stroke-width="16" stroke-linecap="round" stroke-linejoin="round">'
    + '<rect x="32" y="48" width="192" height="160" rx="8"/><line x1="96" y1="48" x2="96" y2="208"/>'
    + '<line x1="32" y1="101" x2="224" y2="101"/><line x1="32" y1="155" x2="224" y2="155"/>'
    + '<circle cx="64" cy="75" r="11" fill="black" stroke="none"/><circle cx="64" cy="128" r="11" fill="black" stroke="none"/>'
    + '<circle cx="64" cy="181" r="11" fill="black" stroke="none"/></svg>';
  const REGISTRY_GLYPH = 'inline-block size-[1em] align-[-0.125em] bg-current [mask:url(data:image/svg+xml,'
    + encodeURIComponent(REGISTRY_SVG) + ')_center/contain_no-repeat]';
  const DOCS_MANIFEST = 'docs/docs.csv';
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
  // registry no surface renders is that exposure one level up. Same
  // instrument as the Docs tab's reach column, which improved the estate
  // twice just by being looked at.
  // The registry pair. One file per registry since 2026-08-16: CSV cannot hold
  // two tables, which is what makes "a registry is a file" true by construction
  // and what retired the carrier/rows/format trio for a single `path`.
  const PROPS_MANIFEST = 'docs/registries.csv';
  const PROPS_DECLS = 'docs/properties.csv';
  // The third file of the pair's own family: what each value of a closed
  // domain means, which the domain column can only list. Read here so the tab
  // can define its own columns from data rather than from a paragraph above
  // them. That is the whole reason the legend exists: registries.md carried a
  // vocabulary table whose rows glossed columns already glossed here, and a
  // second copy of a definition is a definition that will disagree with
  // itself.
  // The kinds of file a research folder holds beside its write-up live in
  // kits/research-parts.js, which pages/probe.html reads too.
  const PROPS_VOCAB = 'docs/vocabularies.csv';
  // The pages catalog, read here only for its skill-demos rows. Its builder
  // (node/build/pages-index.mjs) already finds every skills/*/demo.html, so
  // a skill's demo badge joins that rather than a column kept by hand.
  const PAGES_CATALOG = 'pages/pages.csv';
  // A chip is one pill in a row that narrows or regroups a list: the
  // repository row, Skills' source and subject rows, Agents' sets, Automation's triggers, the Gallery's Group by. One
  // shape for all of them, so a row of chips reads as narrowing rather than
  // as a third level of tabs; only
  // the two strips at the top are drawn as tabs. Toned chips, whose colour
  // keys the rows below (Docs' reach, Tests, Dimensions), keep their own.
  // Tighter on a phone, where three rows of chips cost a list its rows
  // (owner, 2026-10-24: "less pill padding, less space between rows").
  const mapChip = 'shrink-0 flex items-center gap-1.5 rounded-full px-2.5 py-1 max-sm:px-2 max-sm:py-0.5 text-sm whitespace-nowrap transition-colors';
  const mapChipOn = 'bg-primary/10 text-primary';
  const mapChipOff = 'bg-base-200/60 text-base-content/60 hover:text-base-content';
  const mapChipNone = 'bg-base-200/30 text-base-content/30';

  // ── Tallies: one form for every tab's count ────────────────────────────
  // A count was drawn five ways across the tabs (a sentence, a large number
  // over "of N", icon buttons on Tests, a right-aligned "N of M" on Policy,
  // or nothing), so each tab taught its own (owner, 2026-10-21: "use an icon
  // and try to make it consistent"). Now each is the icon of its kind of
  // row, the number, then the noun, which a phone drops for the icon alone,
  // as Tests already did. The icon is the one the tab listing those rows
  // wears, so a count and the tab it counts look alike.
  // A registry's glyph is REGISTRY_GLYPH, above the component.
  const KINDS = {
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
    route:    ['ph ph-signpost', 'route'],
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
  const tally = (kind, n, total = '') => {
    const [icon, noun] = KINDS[kind], [one, many = one + 's'] = noun.split('|');
    return `<span class="inline-flex items-baseline gap-1.5 text-sm text-base-content/60 tabular-nums" data-tally="${kind}">`
      + `<i class="${icon} text-lg self-center text-base-content/50" aria-hidden="true"></i>`
      + `<span class="text-base font-medium text-base-content" x-text="Number(${n} || 0).toLocaleString()"></span>`
      + (total ? `<span x-show="Number(${n} || 0) !== Number(${total} || 0)" x-text="'of ' + Number(${total} || 0).toLocaleString()"></span>` : '')
      + `<span class="max-sm:sr-only" x-text="Number(${n} || 0) === 1 ? '${one}' : '${many}'"></span></span>`;
  };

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

  window.MapUi = {
    readConfigsCache,
    useRef,
    selRef,
    TESTS_MANIFEST,
    esc,
    csvToMarkdown,
    mapPillStrip,
    mapStick,
    mapStickGroup,
    opener,
    treeOpener,
    mapToolbar,
    REGISTRY_SVG,
    REGISTRY_GLYPH,
    DOCS_MANIFEST,
    PEEVES_LIST,
    PROPS_MANIFEST,
    PROPS_DECLS,
    PROPS_VOCAB,
    PAGES_CATALOG,
    mapChip,
    mapChipOn,
    mapChipOff,
    mapChipNone,
    KINDS,
    tally,
    repoStrip,
  };
})();
