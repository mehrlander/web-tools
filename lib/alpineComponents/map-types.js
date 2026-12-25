// map-types.js: Types, a section of the Context view (map.js, MAP_PARTS), in a file of its own.
// The document tree: zone, kind and type, with the documents of each type and
// the summaries written for some of them.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapTypes() {
  Alpine.data('mapTypes', function () {
    const { useRef, mapToolbar } = window.MapUi;

    const KINDS = 'docs/document-kinds.csv', TYPES = 'docs/document-types.csv', VOCAB = 'docs/vocabularies.csv';
    // Every document with its type, and the examples behind each definition,
    // written by sort.py beside it. It names paths in private repositories,
    // so it is read from the registry with the viewer's token.
    const PLACED = 'data/documents/tree.json';
    const ZONE = {
      garden: { icon: 'ph-plant', box: 'border-emerald-500/30 bg-emerald-500/5', text: 'text-emerald-700' },
      managed: { icon: 'ph-waves', box: 'border-sky-500/30 bg-sky-500/5', text: 'text-sky-700' },
      unmanaged: { icon: 'ph-leaf', box: 'border-lime-600/30 bg-lime-500/5', text: 'text-lime-700' },
      scaffold: { icon: 'ph-hammer', box: 'border-amber-500/30 bg-amber-500/5', text: 'text-amber-700' },
      beside: { icon: 'ph-books', box: 'border-base-300 bg-base-200/30', text: 'text-base-content/60' },
    };
    const MARKS = { generated: 'ph-gear-six', archived: 'ph-archive' };
    const PAGE = 60;

    return {
      init() { this.partOpened('types', this); },

      tabReads() { return Promise.all([this.loadDocTypes(), this.loadPlaced()]); },
      tokenReads() { return this.loadPlaced(); },

      tabSources({ add }) {
        add(TYPES, 'Types'); add(KINDS, 'Kinds'); add(VOCAB, 'Zones');
        add(this.registry() + ':' + PLACED, 'Documents');
      },

      template: `
          <section x-show="mapTab==='types'">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search" x-show="placed">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow" placeholder="Documents by path or summary" data-find-input x-model.debounce.150ms="dtQ" @input="dtMore = 0" data-find-noun="document" :data-find-count="dtFound">
                  </label>`)}
            <p x-show="dtErr" class="text-base text-error font-mono" x-text="dtErr"></p>
            <div x-show="docTypes" class="grid gap-4 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] items-start">
              <div class="flex flex-col gap-3 min-w-0" data-at="document-tree">
                <template x-for="z in dtTree" :key="z.key">
                  <section class="rounded-lg border p-2" :class="z.box" :data-doc-zone="z.key">
                    <button type="button" @click="dtPick('zone', z.key)" :disabled="!z.gloss" class="flex items-center gap-2 px-1 text-left text-base font-semibold w-full"
                            :class="[z.text, z.gloss && 'cursor-pointer hover:text-primary', dtSel === 'zone:' + z.key && 'underline']">
                      <i class="ph" :class="z.icon" aria-hidden="true"></i><span x-text="z.title"></span>
                    </button>
                    <template x-for="k in z.kinds" :key="z.key + k.kind">
                      <div class="mt-1 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-2 items-start" :data-doc-kind="k.kind">
                        <button type="button" x-show="k.kind" @click="dtPick('kind', k.kind)" class="px-1 py-0.5 text-left text-sm font-medium cursor-pointer hover:text-primary"
                                :class="dtSel === 'kind:' + k.kind && 'text-primary'" x-text="k.title"></button>
                        <div class="flex flex-col min-w-0" :class="!k.kind && 'col-span-2'">
                          <template x-for="t in k.types" :key="t.type">
                            <button type="button" @click="dtPick('type', t.type)" :data-doc-type="t.type" :data-at="'doc-type-' + t.type" :aria-pressed="dtSel === 'type:' + t.type"
                                    class="flex items-center gap-2 px-2 py-0.5 rounded text-left text-base cursor-pointer hover:text-primary min-w-0"
                                    :class="[dtSel === 'type:' + t.type && 'bg-base-100 text-primary', dtQ && !dtHits(t.type).length && 'opacity-40']">
                              <span class="truncate" x-text="t.title"></span>
                              <i x-show="t.properties.length" class="ph ph-list-checks text-sm text-base-content/50" aria-label="States its properties"></i>
                              <span x-show="placed" class="ml-auto shrink-0 tabular-nums text-sm" x-text="dtCount(t.type).toLocaleString()"></span>
                            </button>
                          </template>
                        </div>
                      </div>
                    </template>
                  </section>
                </template>
              </div>

              <div x-ref="dtDetail" x-show="dtShown" class="min-w-0 flex flex-col gap-3 scroll-mt-28 lg:sticky lg:top-28 lg:max-h-[calc(100dvh-12rem)] lg:overflow-y-auto lg:pr-2" data-at="document-type">
                <header class="flex flex-col gap-1">
                  <div class="flex flex-wrap items-baseline gap-x-2">
                    <h2 class="text-xl font-semibold" x-text="dtShown?.title"></h2>
                    <span class="text-sm text-base-content/50" x-text="dtShown?.place"></span>
                  </div>
                  <p class="text-base" x-text="dtShown?.gloss"></p>
                </header>
                <dl x-show="dtShown?.near" class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-base">
                  <dt><i class="ph ph-target text-success" aria-label="Example"></i></dt><dd x-text="dtShown?.near?.example"></dd>
                  <dt><i class="ph ph-not-equals text-error" aria-label="Near miss"></i></dt><dd x-text="dtShown?.near?.near_miss"></dd>
                </dl>
                <div x-show="dtShown?.type" class="flex flex-wrap items-center gap-2 text-sm">
                  <template x-for="p in dtShown?.properties || []" :key="p"><span class="badge badge-outline" x-text="p"></span></template>
                  <span x-show="dtShown?.asks && !dtShown?.properties?.length" class="badge badge-ghost">no properties stated</span>
                  <a x-show="dtShown?.contract" :href="dtBlob(hub(), dtShown?.contract)" target="_blank" rel="noopener" class="link link-hover"><i class="ph ph-scroll"></i> <span x-text="dtShown?.contract"></span></a>
                  <a x-show="dtShown?.check" :href="dtBlob(hub(), dtShown?.check)" target="_blank" rel="noopener" class="link link-hover"><i class="ph ph-seal-check"></i> <span x-text="dtShown?.check"></span></a>
                </div>
                <div x-show="dtRepos.length" class="flex flex-wrap gap-x-4 gap-y-1 text-sm text-base-content/60">
                  <template x-for="r in dtRepos" :key="r[0]"><span><span x-text="r[0]"></span> <span class="tabular-nums" x-text="r[1].toLocaleString()"></span></span></template>
                </div>
                <div class="flex flex-col" data-pattern="list" data-part="list" data-at="type-documents">
                  <template x-for="d in dtDocs.slice(0, dtLimit)" :key="d.id">
                    <div data-part="item" class="py-1.5 min-w-0">
                      <button type="button" @click="dtOpen(d.parts[0])" class="flex items-center gap-2 max-w-full min-w-0 text-left text-sm text-base-content/60 cursor-pointer hover:text-primary" data-part="meta">
                        <span class="truncate" x-text="d.repo + '/' + d.path"></span>
                        <span x-show="d.parts.length > 1" class="shrink-0 tabular-nums"><i class="ph ph-files"></i> <span x-text="d.parts.length"></span></span>
                        <span x-show="d.mark" class="shrink-0"><i class="ph" :class="dtMarks[d.mark]"></i> <span x-text="d.mark"></span></span>
                        <span x-show="d.note" class="shrink-0" x-text="d.note"></span>
                      </button>
                      <template x-for="p in d.said" :key="p.path">
                        <button type="button" @click="dtOpen(p)" class="block w-full text-left text-base cursor-pointer hover:text-primary" data-part="title"><span x-show="p.path !== d.path" class="block pt-1 text-sm text-base-content/60 truncate" x-text="p.path.split('/').slice(-2).join('/')"></span><b x-show="p.headline" x-text="p.headline + '. '"></b><span x-text="p.item"></span></button>
                      </template>
                    </div>
                  </template>
                  <button type="button" x-show="dtDocs.length > dtLimit" @click="dtMore++" class="btn btn-sm btn-ghost self-start" x-text="'Show ' + Math.min(${PAGE}, dtDocs.length - dtLimit) + ' more of ' + dtDocs.length.toLocaleString()"></button>
                </div>
              </div>
            </div>
          </section>
      `,

      docTypes: null,
      dtErr: '',
      dtQ: '',
      dtMore: 0,
      dtSel: 'kind:policy',
      dtMarks: MARKS,
      placed: null,
      _dtTried: false,

      async loadDocTypes(){
        if (this.docTypes) return;
        this.dtErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const [types, kinds, vocab] = await Promise.all([TYPES, KINDS, VOCAB].map(f => gh.get(f).then(r => window.Csv.rows(r.text))));
          this.docTypes = { types: types.map(t => ({ ...t, properties: window.Csv.list(t.properties) })), kinds,
            zones: vocab.filter(v => v.registry === 'document-kinds' && v.property === 'zone') };
        } catch (e) { this.dtErr = 'Types load failed: ' + (e?.message || e); }
      },
      async loadPlaced(){
        if (this.placed || this._dtTried || !this.hasToken()) return;
        this._dtTried = true;
        try {
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' });
          const d = JSON.parse((await reg.get(PLACED)).text);
          for (const [type, b] of Object.entries(d.types))
            b.docs = b.docs.map(([r, files]) => {
              const repo = d.repos[r], parts = files.map(([path, mark, note, headline, item]) => ({ repo, path, mark, note, headline, item })), [head] = parts;
              return { id: repo + ':' + head.path, repo, parts, path: head.path, mark: head.mark, note: head.note, said: parts.filter(p => p.item),
                text: parts.flatMap(p => [repo + '/' + p.path, p.headline, p.item]).join(' ').toLowerCase() };
            });
          this.placed = d;
        } catch { this.placed = null; }
      },

      // Zone, kind, type; then what sits beside the tree: captured material,
      // and the documents no type was found for.
      get dtTree(){
        const d = this.docTypes;
        if (!d) return [];
        const zones = d.zones.map(z => ({ key: z.value, title: z.label, gloss: z.gloss, ...ZONE[z.value],
          kinds: [...d.kinds.filter(k => k.zone === z.value).map(k => ({ ...k, types: d.types.filter(t => t.kind === k.kind) })),
            { kind: '', types: d.types.filter(t => !t.kind && t.zone === z.value) }].filter(k => k.types.length) }));
        const rest = d.types.filter(t => !t.kind && !t.zone);
        if (this.placed?.types.unsorted) rest.push({ type: 'unsorted', title: 'Unsorted', gloss: '', properties: [] });
        return [...zones, { key: 'beside', title: 'Beside the tree', gloss: '', ...ZONE.beside, kinds: [{ kind: '', types: rest }] }];
      },
      // The picked row: a type with its form, or a zone or kind with its
      // definition, its example and its near miss.
      get dtShown(){
        const d = this.docTypes;
        if (!d) return null;
        const [level, id] = this.dtSel.split(':');
        const zone = k => d.zones.find(z => z.value === k)?.label || '', near = this.placed?.near?.[id];
        if (level === 'zone') { const z = d.zones.find(x => x.value === id); return z && { title: z.label, place: '', gloss: z.gloss, near }; }
        if (level === 'kind') { const k = d.kinds.find(x => x.kind === id); return k && { title: k.title, place: zone(k.zone), gloss: k.gloss, near }; }
        const t = d.types.find(x => x.type === id), k = d.kinds.find(x => x.kind === t?.kind);
        if (!t) return id === 'unsorted' ? { type: id, title: 'Unsorted', place: '', gloss: '', asks: false } : null;
        return { ...t, asks: true, place: [zone(k?.zone || t.zone), k?.title].filter(Boolean).join(' · ') };
      },
      get dtPicked(){
        const [level, id] = this.dtSel.split(':'), d = this.docTypes;
        if (!d) return [];
        if (level === 'type') return [id];
        const kinds = level === 'kind' ? [id] : d.kinds.filter(k => k.zone === id).map(k => k.kind);
        return d.types.filter(t => t.kind ? kinds.includes(t.kind) : level === 'zone' && t.zone === id).map(t => t.type);
      },
      dtHits(type){
        const docs = this.placed?.types[type]?.docs || [], words = this.dtQ.trim().toLowerCase().split(/\s+/).filter(Boolean);
        return words.length ? docs.filter(d => words.every(w => d.text.includes(w))) : docs;
      },
      dtCount(type){ return this.dtQ.trim() ? this.dtHits(type).length : this.placed?.types[type]?.n || 0; },
      get dtFound(){ return this.placed ? Object.keys(this.placed.types).reduce((n, t) => n + this.dtHits(t).length, 0) : 0; },
      // Summarized documents first, so a type opens on what can be read here.
      get dtDocs(){ return this.dtPicked.flatMap(t => this.dtHits(t)).sort((a, b) => !!b.said.length - !!a.said.length || !!a.mark - !!b.mark); },
      get dtLimit(){ return PAGE * (this.dtMore + 1); },
      get dtRepos(){
        const n = {};
        for (const t of this.dtPicked) for (const [r, c] of Object.entries(this.placed?.types[t]?.repos || {})) n[r] = (n[r] || 0) + c;
        return this.dtQ.trim() ? [] : Object.entries(n).sort((a, b) => b[1] - a[1]);
      },
      dtPick(level, id){
        this.dtSel = level + ':' + id; this.dtMore = 0;
        // Beside the tree the detail scrolls by itself, so start it at the top.
        // On a phone it is below the tree, so bring it into view.
        this.$nextTick(() => {
          const el = this.$refs.dtDetail;
          if (matchMedia('(min-width: 64rem)').matches) el?.scrollTo(0, 0); else el?.scrollIntoView({ block: 'start' });
        });
      },
      // The deck runs through every file of the documents listed, in their order.
      dtOpen(part){
        const owner = this.hub().split('/')[0], parts = this.dtDocs.slice(0, this.dtLimit).flatMap(d => d.parts);
        return this.openFileDeck(parts.map(f => ({ path: owner + '/' + f.repo + '@main:' + f.path, local: f.repo + '/' + f.path })), parts.indexOf(part), {
          icon: 'ph-file-text', key: 'types:' + this.dtSel, context: this.dtShown?.title || '', label: f => ({ title: f.local }) });
      },
      dtBlob(repo, path){ return path ? window.RepoAddress.github.blob(repo, 'main', path) : ''; },
    };
  });
}
if (window.Alpine?.data) registerMapTypes();
else document.addEventListener('alpine:init', registerMapTypes);
(window.__mapParts = window.__mapParts || {}).types = true;
