// map-standards.js: the Map's Standards tab (map.js, MAP_PARTS), in a file of its own.
// The forms the estate agrees on, for a document, a JSON record, a CSV table or
// a short text, read from the lists that already hold them and shown one way:
// what each applies to, its parts, how to write each, its contract and its check.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapStandards() {
  window.ViewDeclarations?.declare?.('map', { model: /* view-model */ {
    part: true,
    tabs: [
      {
        tab: 'standards',
        shape: 'collection',
        row: 'One standard, the agreed form of a class of document, a JSON record, a CSV table or a short text.',
        key: 'kind and id',
        sources: [
          { source: 'mehrlander/web-tools:docs/document-classes.csv', kind: 'file', role: 'base', note: 'a row per class of document, with its properties and sections' },
          { source: 'mehrlander/web-tools:docs/formats.csv', kind: 'file', role: 'base', note: 'a row per JSON record format, with the schema that states its fields where it has one' },
          { source: 'mehrlander/web-tools:docs/registries.csv', kind: 'file', role: 'base', note: 'a row per CSV table' },
          { source: 'mehrlander/web-tools:docs/authored-text.schema.json', kind: 'file', role: 'base', note: 'an entry per short text' },
          { source: 'mehrlander/web-tools:docs/properties.csv', kind: 'file', role: 'joined', on: 'registry', note: 'the columns of each table' },
          { source: 'mehrlander/web-tools:docs/front-matter.schema.json', kind: 'file', role: 'joined', on: 'property', note: 'how to write a front matter field' },
        ],
      },
    ],
  } /* /view-model */ });
  Alpine.data('mapStandards', function () {
    const { useRef, mapToolbar, mapPillStrip, mapChip, mapChipOn, mapChipOff, mapChipNone, memo } = window.MapUi;
    const rowsOf = memo();

    const CLASSES = 'docs/document-classes.csv', FORMATS = 'docs/formats.csv', TABLES = 'docs/registries.csv',
          COLUMNS = 'docs/properties.csv', TEXTS = 'docs/authored-text.schema.json', FRONT = 'docs/front-matter.schema.json';
    const KINDS = [
      { id: 'document', title: 'Documents', one: 'Document', icon: 'ph-file-text', tone: 'text-sky-700' },
      { id: 'record', title: 'Records', one: 'JSON record', icon: 'ph-brackets-curly', tone: 'text-violet-700' },
      { id: 'table', title: 'Tables', one: 'CSV table', icon: 'ph-table', tone: 'text-emerald-700' },
      { id: 'text', title: 'Texts', one: 'Short text', icon: 'ph-text-t', tone: 'text-amber-700' },
    ];
    // A skill, an agent and a repository's instructions are known by where they
    // sit, so their files state no class.
    const BY_PLACE = ['skill', 'agent', 'agent-instructions'];
    const key = (kind, id) => kind + ':' + id;

    // The four lists in one form. A part is { name, place, need, how, text,
    // values }: `text` names the standard for a short text its value follows.
    function standards({ classes, formats, tables, columns, texts, front, schemas }) {
      const list = window.Csv.list, defs = texts.$defs || {}, base = id => id.split('/')[0];
      const field = f => { const at = (f?.$ref || '').split('/').pop(); return defs[at] ? { how: defs[at].description, text: at } : { how: f?.description || '', text: '' }; };
      const stated = (name, place) => ({ name: name.replace(/\?$/, ''), place, need: !name.endsWith('?'), how: '', text: '', values: '' });
      const ids = new Set(classes.map(c => c.class)), twins = Object.fromEntries(formats.map(f => [base(f.id), f.id]));
      const headed = c => c.unit !== 'item' && c.held_in !== 'json' && !BY_PLACE.includes(c.class);
      return [
        ...classes.map(c => ({ kind: 'document', id: c.class, title: c.title, gloss: c.gloss, others: c.other_sections, contract: c.contract, check: list(c.check), source: CLASSES,
          twin: twins[c.class] && key('record', twins[c.class]),
          parts: [...(headed(c) ? ['class'] : []), ...list(c.properties)].map(p => ({ ...stated(p, 'field'), ...field(front.properties?.[p.replace(/\?$/, '')]) }))
            .concat(list(c.sections).map(s => stated(s, 'section'))) })),
        ...formats.map(f => ({ kind: 'record', id: f.id, title: f.id, gloss: f.gloss, contract: f.contract, check: list(f.schema), source: FORMATS,
          twin: ids.has(base(f.id)) && key('document', base(f.id)),
          parts: Object.entries(schemas[f.schema]?.properties || {}).map(([name, p]) => ({ ...stated(name, 'field'), need: (schemas[f.schema].required || []).includes(name), ...field(p) })) })),
        ...tables.map(r => ({ kind: 'table', id: r.id, title: r.title, gloss: r.gloss, contract: r.path, check: r.gate === 'none' ? [] : list(r.gate), source: TABLES,
          parts: [{ ...stated(r.key, 'column'), how: 'The key: ' + r.target + '.' },
            ...columns.filter(p => p.registry === r.id && p.property !== r.key).map(p => ({ ...stated(p.property, 'column'), need: p.required === 'value', how: p.gloss, values: list(p.values).join(' · ') }))] })),
        ...Object.entries(defs).map(([id, t]) => ({ kind: 'text', id, title: id.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase()), gloss: t.description, limit: t.maxLength, examples: t.examples || [], contract: TEXTS, check: [], source: TEXTS, parts: [] })),
      ].map(s => ({ ...s, key: key(s.kind, s.id) }));
    }

    return {
      // A link to one standard, or Back and Forward to one; none named is the
      // first. A search or a kind may hide the one named, so both clear.
      addressed({ standard }) {
        this.stdQ = ''; this.stdKind = ''; this.stdSel = standard || null;
        this.$nextTick(() => this.stdMount(this.$root.querySelector('[data-std-root]')));
      },
      tabAbout() {
        const s = this.stdFind(this.stdSel);
        return s && { selection: { about: this.hub() + ':' + s.source + '#' + s.id, label: s.title } };
      },
      tabReads() { return this.loadStandards(); },
      tabSources({ add }) {
        add(CLASSES, 'Documents'); add(FORMATS, 'Records'); add(TABLES, 'Tables'); add(COLUMNS, 'Columns');
        add(TEXTS, 'Texts'); add(FRONT, 'Front matter');
      },

      template: `
          <section x-show="mapTab==='standards'">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow" placeholder="Standards by name, meaning or part" data-find-input x-model="stdQ" data-find-noun="standard" :data-find-count="stdRows.length">
                  </label>
                  <div x-show="standards" class="${mapPillStrip} min-w-0 items-center gap-2 text-sm" data-slot="frame:filters">
                  <template x-for="k in STD_KINDS" :key="k.id">
                    <button type="button" @click="stdKind = stdKind === k.id ? '' : k.id" :aria-pressed="stdKind === k.id" :data-std-kind="k.id" class="${mapChip}"
                            :class="stdKind === k.id ? '${mapChipOn}' : stdCount(k.id) ? '${mapChipOff}' : '${mapChipNone}'">
                      <i class="ph" :class="[k.icon, k.tone]" aria-hidden="true"></i><span x-text="k.title"></span><span class="tabular-nums opacity-60" x-text="stdCount(k.id)"></span></button>
                  </template></div>`)}
            <div x-show="stdLoading" class="flex justify-center py-10"><span class="loading loading-dots loading-md opacity-30"></span></div>
            <p x-show="stdErr" class="text-base text-error font-mono" x-text="stdErr"></p>
            <div x-show="stdRows.length" data-std-root data-pattern="linked-swiper" data-at="standards-strip"
                 x-effect="mapTab === 'standards' && stdKeys && $nextTick(() => stdMount($el))">
              <div role="listbox" aria-label="Standards" data-slot="list" data-part="list">
                <template x-for="g in stdGroups" :key="g.id">
                  <div role="group" :aria-label="g.title">
                    <h3 class="px-2.5 pt-3 pb-1 text-sm font-semibold text-base-content/60 border-b border-base-300" data-part="group" x-text="g.title"></h3>
                    <template x-for="s in g.rows" :key="s.key">
                      <div :data-row="s.key" data-part="item" role="option" :tabindex="s.key === stdSel ? 0 : -1" :aria-selected="String(s.key === stdSel)"
                           class="flex cursor-pointer items-center gap-2 border-b border-base-200 px-2.5 py-1 hover:bg-base-200 aria-selected:bg-primary/10">
                        <i class="ph shrink-0" :class="[g.icon, g.tone]" aria-hidden="true"></i>
                        <span class="min-w-0 flex-1 truncate text-base" data-part="title" x-text="s.title"></span>
                        <span class="shrink-0 text-sm tabular-nums" :class="stdBare(s) ? 'text-rose-600' : 'text-base-content/60'" data-part="meta" x-text="stdSays(s)"></span>
                        <i class="ph ph-seal-check shrink-0 text-success" :class="!s.check.length && 'invisible'" aria-label="Has a check"></i>
                      </div>
                    </template>
                  </div>
                </template>
              </div>
              <div data-part="detail"></div>
            </div>
            <p x-show="standards && !stdRows.length" class="text-base text-base-content/50 py-4">No standard matches.</p>
          </section>
      `,

      standards: null, stdLoading: false, stdErr: '',
      stdQ: '', stdKind: '', STD_KINDS: KINDS,
      // A link names one standard as &standard=<kind>:<id>.
      stdSel: (() => { try { const q = new URLSearchParams(location.search); return q.get('tab') === 'standards' ? q.get('standard') : null; } catch { return null; } })(),
      loadStandards() {
        return this.readOnce('standards', 'std', 'Standards', async () => {
          const [[classes, formats, tables, columns], [texts, front]] = await Promise.all([
            this.hubRows(CLASSES, FORMATS, TABLES, COLUMNS), this.hubTexts([TEXTS, FRONT]).then(t => t.map(x => JSON.parse(x)))]);
          const paths = [...new Set(formats.map(f => f.schema).filter(Boolean))];
          const schemas = Object.fromEntries((await this.hubTexts(paths)).map((t, i) => [paths[i], JSON.parse(t)]));
          return standards({ classes, formats, tables, columns, texts, front, schemas });
        });
      },
      stdFind(k) { return (this.standards || []).find(s => s.key === k) || null; },
      get stdFound() {
        const all = this.standards, q = this.stdQ;
        return rowsOf([all, q], () => { const hit = window.hasWords(q); return (all || []).filter(s => hit(s.title, s.id, s.gloss, s.parts.map(p => p.name))); });
      },
      get stdRows() { return this.stdFound.filter(s => !this.stdKind || s.kind === this.stdKind); },
      get stdKeys() { return this.stdRows.map(s => s.key).join(' '); },
      get stdGroups() { return KINDS.map(k => ({ ...k, rows: this.stdRows.filter(s => s.kind === k.id) })).filter(g => g.rows.length); },
      stdCount(kind) { return this.stdFound.filter(s => s.kind === kind).length; },
      // A standard that states no part of its own. Every Markdown document states
      // its class, so `class` alone counts for none.
      stdBare(s) { return s.kind !== 'text' && s.parts.every(p => s.kind === 'document' && p.name === 'class'); },
      stdSays(s) { return s.kind === 'text' ? s.limit + ' characters' : !s.parts.length ? 'no parts stated' : this.stdBare(s) ? 'class only' : this.plural(s.parts.length, 'part'); },

      // Where a standard stated twice asks for different things: the parts one
      // statement requires and the other leaves optional or out.
      stdDiffers(s, twin) {
        if (!s.parts.length || !twin.parts.length) return [];
        const must = x => x.parts.filter(p => p.need).map(p => p.name), a = must(s), b = must(twin);
        return [...a.filter(n => !b.includes(n)).map(n => [n, 'required here only']), ...b.filter(n => !a.includes(n)).map(n => [n, 'required there only'])];
      },

      stdMount(root) {
        return this.strip(root, { sel: 'stdSel', id: s => s.key, rows: () => this.stdRows, name: s => ({ title: s.title }),
          card: s => this.stdCard(s), drawn: el => this.stdDrawn(el), picked: () => this.stdAddress(),
          noun: 'standard', splitter: 'map-standards', listMax: 'max-h-[min(26dvh,11rem)]', deck: { title: 'Standards', icon: 'ph-ruler' } });
      },
      stdAddress() { if (this.mapTab === 'standards') window.__app?.setMapCtx?.({ standard: this.stdSel || '' }); },
      // Another standard, by a link on a card: the list may be narrowed past it.
      stdGo(k) { this.addressed({ standard: k }); this.stdAddress(); },

      stdCard(s) {
        const esc = window.esc, kind = KINDS.find(k => k.id === s.kind), mark = k => '<i class="ph ' + k.icon + ' ' + k.tone + '" aria-hidden="true"></i>';
        const go = (k, html) => '<button type="button" data-std-go="' + esc(k) + '" class="inline-flex cursor-pointer items-center gap-1 text-primary hover:underline">' + html + '</button>';
        const file = p => '<a href="' + esc(window.RepoAddress.github.blob(this.hub(), useRef(), p)) + '" data-std-file="' + esc(p) + '" class="font-mono text-sm wrap-anywhere hover:text-primary">' + esc(p) + '</a>';
        const need = p => p.need ? '<i class="ph ph-asterisk mt-1 text-primary" role="img" aria-label="Required"></i>' : '<i class="ph ph-circle-dashed mt-1 text-base-content/40" role="img" aria-label="Optional"></i>';
        const row = p => '<div class="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2 border-b border-base-200 py-1.5 sm:grid-cols-[1.25rem_minmax(0,11rem)_minmax(0,1fr)]" data-std-part="' + esc(p.name) + '">'
          + need(p) + '<span class="font-medium wrap-anywhere">' + esc(p.name) + '</span><span class="max-sm:col-start-2">'
          + (p.text ? go(key('text', p.text), mark(KINDS[3]) + esc(p.text.replace(/-/g, ' '))) : esc(p.how))
          + (p.values ? '<span class="block text-sm text-base-content/60 wrap-anywhere">' + esc(p.values) + '</span>' : '') + '</span></div>';
        const groups = [['field', 'Fields'], ['section', 'Sections'], ['column', 'Columns']].map(([place, title]) => {
          const parts = s.parts.filter(p => p.place === place);
          const others = place === 'section' && s.others ? '<span class="ml-2 font-normal text-base-content/60">' + (s.others === 'no' ? 'no others' : 'others allowed') + '</span>' : '';
          return parts.length ? '<div><h3 class="border-b border-base-300 pb-1 text-sm font-semibold text-base-content/60">' + title + others + '</h3>' + parts.map(row).join('') + '</div>' : '';
        }).join('');
        const users = s.kind === 'text' ? this.standards.filter(o => o.parts.some(p => p.text === s.id)) : [];
        const line = (icon, tone, label, html) => '<div class="grid grid-cols-[1.25rem_5.5rem_minmax(0,1fr)] gap-x-2"><i class="ph ' + icon + ' ' + tone + ' mt-1" aria-hidden="true"></i><span class="text-base-content/60">' + label + '</span><span class="min-w-0">' + html + '</span></div>';
        const twin = s.twin && this.stdFind(s.twin);
        return '<article class="flex flex-col gap-4 text-base" data-std-card="' + esc(s.key) + '">'
          + '<div><span class="flex items-center gap-1 text-sm text-base-content/60">' + mark(kind) + esc(kind.one) + '</span><p>' + esc(s.gloss) + '</p></div>'
          + groups
          + (s.kind === 'text' ? '<div><h3 class="border-b border-base-300 pb-1 text-sm font-semibold text-base-content/60">Examples, ' + esc(s.limit) + ' characters at most</h3>'
              + s.examples.map(e => '<p class="border-b border-base-200 py-1.5">' + esc(e) + '</p>').join('') + '</div>' : '')
          + (users.length ? '<div class="flex flex-wrap gap-x-4 gap-y-1">' + users.map(u => go(u.key, mark(KINDS.find(k => k.id === u.kind)) + esc(u.title))).join('') + '</div>' : '')
          + '<div class="flex flex-col gap-1">'
          + (twin ? line('ph-copy', 'text-rose-600', 'Also in', go(twin.key, mark(KINDS.find(k => k.id === twin.kind)) + esc(twin.title))
              + this.stdDiffers(s, twin).map(([n, how]) => '<span class="block" data-std-differs="' + esc(n) + '"><span class="font-medium">' + esc(n) + '</span> <span class="text-rose-600">' + how + '</span></span>').join('')) : '')
          + line('ph-scroll', 'text-base-content/60', 'Contract', file(s.contract || s.source))
          + line('ph-seal-check', s.check.length ? 'text-success' : 'text-base-content/30', 'Check', s.check.map(file).join('<br>') || 'none named')
          + '</div></article>';
      },
      stdDrawn(el) {
        for (const b of el.querySelectorAll('[data-std-go]')) b.addEventListener('click', () => this.stdGo(b.dataset.stdGo));
        for (const a of el.querySelectorAll('[data-std-file]')) a.addEventListener('click', async e => {
          if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !window.__app) return;
          e.preventDefault();
          await window.__app.ensureBrowser(this.hub(), useRef());
          await window.__app.openFile(a.dataset.stdFile);
        });
      },
    };
  });
}
if (window.Alpine?.data) registerMapStandards();
else document.addEventListener('alpine:init', registerMapStandards);
(window.__mapParts = window.__mapParts || {}).standards = true;
