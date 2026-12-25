// map-types.js: Types, a section of the Context view (map.js, MAP_PARTS), in a file of its own.
// The document tree: zone, kind and type, with the documents of each type and
// the summaries written for some of them. Two versions stand side by side until
// the owner picks one (?types=grid opens the second): the tree, and a grid of
// types by repository. Both open the same list of documents.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapTypes() {
  Alpine.data('mapTypes', function () {
    const { useRef, mapToolbar, mapPillStrip, mapChip, mapChipOn, mapChipOff } = window.MapUi;

    const KINDS = 'docs/document-kinds.csv', TYPES = 'docs/document-types.csv', VOCAB = 'docs/vocabularies.csv';
    // Every document with its type, and the examples behind each definition,
    // written by sort.py beside it. It names paths in private repositories,
    // so it is read from the registry with the viewer's token.
    const PLACED = 'data/documents/tree.json';
    // The path rules sort.py places documents by. A type no rule names, and no
    // document claims, has no count rather than a zero.
    const RULES = 'data/documents/paths.csv';
    const ZONE = {
      garden: { icon: 'ph-plant', bar: 'bg-emerald-500/5', box: 'border-emerald-500/30 bg-emerald-500/5', text: 'text-emerald-700' },
      managed: { icon: 'ph-waves', bar: 'bg-sky-500/5', box: 'border-sky-500/30 bg-sky-500/5', text: 'text-sky-700' },
      unmanaged: { icon: 'ph-leaf', bar: 'bg-lime-500/5', box: 'border-lime-600/30 bg-lime-500/5', text: 'text-lime-700' },
      scaffold: { icon: 'ph-hammer', bar: 'bg-amber-500/5', box: 'border-amber-500/30 bg-amber-500/5', text: 'text-amber-700' },
      beside: { icon: 'ph-books', bar: 'bg-base-200/30', box: 'border-base-300 bg-base-200/30', text: 'text-base-content/60' },
    };
    const MARKS = { generated: 'ph-gear-six', archived: 'ph-archive' };
    const PAGE = 60;
    // A picked type, and the types of a picked kind or zone.
    const ON = 'bg-primary/15 text-primary', PART = 'bg-primary/5';
    const VIEWS = [{ k: 'tree', n: 'Tree', i: 'ph-tree-view' }, { k: 'grid', n: 'By repository', i: 'ph-grid-nine' }];

    // A name, its definition, a column per repository, the total and the archived.
    const GRID = 'grid gap-x-0.5 grid-cols-[minmax(0,1fr)_repeat(var(--repos),2rem)_2.5rem] lg:grid-cols-[10rem_minmax(0,1fr)_repeat(var(--repos),3.75rem)_3rem_2.25rem]';

    return {
      init() {
        this.partOpened('types', this);
        window.addEventListener('resize', () => this.dtFit());
        window.addEventListener('popstate', () => { if (this.dtDeep) this.dtShut(); });
      },

      tabReads() { return Promise.all([this.loadDocTypes(), this.loadPlaced()]); },
      tokenReads() { return this.loadPlaced(); },

      tabSources({ add }) {
        add(TYPES, 'Types'); add(KINDS, 'Kinds'); add(VOCAB, 'Zones');
        add(this.registry() + ':' + PLACED, 'Documents'); add(this.registry() + ':' + RULES, 'Path rules');
      },

      template: `
          <section x-show="mapTab==='types'" x-effect="mapTab === 'types' && docTypes && [placed, dtView, dtDeep] && $nextTick(() => dtFit())">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search" x-show="placed">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow" placeholder="Documents by path or summary" data-find-input x-model.debounce.150ms="dtQ" @input="dtMore = 0; dtOnly = ''; dtRepo = ''" data-find-noun="document" :data-find-count="dtFound">
                  </label>`, '', `<div class="join" role="radiogroup" aria-label="Show types as" data-at="types-view">
                    ${VIEWS.map(v => `<button type="button" role="radio" data-at="types-${v.k}" :aria-checked="String(dtView === '${v.k}')" @click="dtView = '${v.k}'; dtDeep && dtBack()" aria-label="${v.n}"
                      class="join-item btn btn-sm max-sm:h-11 gap-1.5 px-2.5 border-base-300 text-sm font-normal shadow-none" :class="dtView === '${v.k}' ? 'bg-primary/10 text-primary' : 'bg-base-100 text-base-content/60'">
                      <i class="ph ${v.i} text-lg" aria-hidden="true"></i><span class="max-sm:hidden">${v.n}</span></button>`).join('')}
                  </div>`)}
            <p x-show="dtErr" class="text-base text-error font-mono" x-text="dtErr"></p>
            <div x-show="docTypes" x-ref="dtPanes" class="grid gap-4 lg:grid-rows-1 lg:overflow-hidden"
                 :class="dtView === 'grid' ? 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]' : 'lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]'">

              <!-- The tree: zone as a box, kind as its left column, type as a row. -->
              <div x-show="dtView === 'tree'" class="flex flex-col gap-3 min-w-0 lg:overflow-y-auto" :class="(dtDeep || dtQ.trim()) && 'max-lg:hidden'" data-at="document-tree">
                <template x-for="z in dtTree" :key="z.key">
                  <section class="rounded-lg border p-2" :class="z.box" :data-doc-zone="z.key">
                    <button type="button" @click="dtPick('zone', z.key)" :disabled="!z.gloss" class="flex w-full items-center gap-2 rounded px-1 text-left text-base font-semibold"
                            :class="[z.text, z.gloss && 'cursor-pointer hover:text-primary', dtAt === 'zone:' + z.key && '${ON}']">
                      <i class="ph" :class="z.icon" aria-hidden="true"></i><span x-text="z.title"></span>
                    </button>
                    <template x-for="k in z.kinds" :key="z.key + k.kind">
                      <div class="mt-1 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-2 items-start" :data-doc-kind="k.kind">
                        <button type="button" x-show="k.kind" @click="dtPick('kind', k.kind)" class="rounded px-1 py-0.5 text-left text-sm leading-6 font-medium cursor-pointer hover:text-primary"
                                :class="dtAt === 'kind:' + k.kind ? '${ON}' : z.text" x-text="k.title"></button>
                        <div class="flex flex-col min-w-0" :class="!k.kind && 'col-span-2'">
                          <template x-for="t in k.types" :key="t.type">
                            <button type="button" @click="dtPick('type', t.type)" :data-doc-type="t.type" :data-at="'doc-type-' + t.type" :aria-pressed="String(dtAt === 'type:' + t.type)"
                                    class="flex items-center gap-2 px-2 py-0.5 rounded text-left text-base cursor-pointer hover:text-primary min-w-0"
                                    :class="[dtTone(t.type), dtQ.trim() && !dtLive(t.type) && !dtOld(t.type) && 'opacity-40']">
                              <span class="truncate" x-text="t.title"></span>
                              <span x-show="dtOld(t.type)" class="ml-auto inline-flex shrink-0 items-center gap-0.5 text-sm tabular-nums text-base-content/50" aria-label="archived"><i class="ph ph-archive"></i><span x-text="dtOld(t.type)"></span></span>
                              <i x-show="placed && dtCount(t.type) === ''" class="ph ph-minus text-sm text-base-content/50 ml-auto" aria-label="not counted" data-title-tip-lead="Not counted" data-title-tip="No path rule sorts documents into this type yet"></i>
                              <span x-show="placed && dtCount(t.type) !== ''" class="shrink-0 min-w-8 text-right tabular-nums text-sm" :class="!dtOld(t.type) && 'ml-auto'" x-text="dtCount(t.type)"></span>
                            </button>
                          </template>
                        </div>
                      </div>
                    </template>
                  </section>
                </template>
              </div>

              <!-- The grid: a row per type with its definition, a column per
                   repository. A number opens that type in that repository, and its
                   blue is how many, so a picked row is grey. -->
              <div x-show="dtView === 'grid'" :style="{ '--repos': dtRepoNames.length || 1 }" class="min-w-0 lg:overflow-y-auto lg:pr-3" :class="(dtDeep || dtQ.trim()) && 'max-lg:hidden'" data-at="document-grid">
                <div class="${GRID} sticky top-0 z-10 border-b border-base-300 bg-base-100 pb-1 text-xs text-base-content/60">
                  <span></span><span class="max-lg:hidden"></span>
                  <template x-for="r in dtRepoNames" :key="r">
                    <span class="flex flex-col items-center gap-0.5 text-center leading-tight" :class="dtRepo === r && 'text-primary'" :aria-label="r" :data-title-tip="r">
                      <span class="text-lg leading-none" x-html="dtMark(r)"></span><span class="max-lg:hidden" x-text="r"></span></span>
                  </template>
                  <span class="text-right">all</span>
                  <span class="text-right max-lg:hidden" data-title-tip="Archived"><i class="ph ph-archive text-lg leading-none" aria-label="Archived"></i></span>
                </div>
                <template x-for="z in dtTree" :key="z.key">
                  <section class="pb-3" :data-doc-zone="z.key">
                    <div class="flex items-baseline gap-3 pt-3 pb-1">
                      <button type="button" @click="dtPick('zone', z.key)" :disabled="!z.gloss" class="flex shrink-0 items-center gap-2 rounded px-1 text-left text-base font-semibold"
                              :class="[z.text, z.gloss && 'cursor-pointer hover:text-primary', dtAt === 'zone:' + z.key && '${ON}']">
                        <i class="ph" :class="z.icon" aria-hidden="true"></i><span x-text="z.title"></span></button>
                      <span class="min-w-0 truncate text-sm text-base-content/60 max-lg:hidden" x-text="z.gloss"></span>
                    </div>
                    <template x-for="k in z.kinds" :key="z.key + k.kind">
                      <div :data-doc-kind="k.kind">
                        <div x-show="k.kind" class="flex items-baseline gap-3 rounded" :class="z.bar">
                          <button type="button" @click="dtPick('kind', k.kind)" class="shrink-0 rounded px-1 py-0.5 text-left text-sm font-medium cursor-pointer hover:text-primary"
                                  :class="dtAt === 'kind:' + k.kind ? '${ON}' : z.text" x-text="k.title"></button>
                          <span class="min-w-0 truncate text-sm text-base-content/60 max-lg:hidden" x-text="k.gloss"></span>
                        </div>
                        <template x-for="t in k.types" :key="t.type">
                          <div class="${GRID} items-center rounded border-b border-base-200" :class="[dtAt && dtTypesOf(dtAt).includes(t.type) && 'bg-base-200', dtQ.trim() && !dtLive(t.type) && !dtOld(t.type) && 'opacity-40']">
                            <button type="button" @click="dtPick('type', t.type)" :data-doc-type="t.type" :aria-pressed="String(dtAt === 'type:' + t.type)"
                                    class="min-w-0 px-1 py-1 text-left text-base leading-5 font-medium cursor-pointer hover:text-primary" :class="dtAt === 'type:' + t.type && 'text-primary'"><span x-text="t.title"></span>
                              <span x-show="dtOld(t.type)" class="whitespace-nowrap text-sm font-normal tabular-nums text-base-content/50 lg:hidden"><i class="ph ph-archive" aria-label="archived"></i><span x-text="dtOld(t.type)"></span></span></button>
                            <span class="min-w-0 py-1 text-sm leading-5 text-base-content/70 max-lg:hidden" x-text="t.gloss"></span>
                            <template x-for="r in dtRepoNames" :key="r">
                              <button type="button" @click="dtPick('type', t.type, r)" :disabled="!dtLive(t.type, r)" :aria-label="t.title + ' in ' + r + ': ' + dtLive(t.type, r)"
                                      class="min-h-7 self-stretch text-center text-sm tabular-nums enabled:cursor-pointer enabled:hover:ring-1 enabled:hover:ring-primary"
                                      :class="[dtShade(dtLive(t.type, r)), dtAt === 'type:' + t.type && dtRepo === r && 'ring-2 ring-primary']" x-text="dtLive(t.type, r) || ''"></button>
                            </template>
                            <span class="text-right text-sm font-medium tabular-nums"><span x-text="placed ? dtCount(t.type) : ''"></span><i x-show="placed && dtCount(t.type) === ''" class="ph ph-minus text-sm text-base-content/50" aria-label="not counted" data-title-tip-lead="Not counted" data-title-tip="No path rule sorts documents into this type yet"></i></span>
                            <span class="text-right text-sm tabular-nums text-base-content/50 max-lg:hidden" x-text="dtOld(t.type) || ''"></span>
                          </div>
                        </template>
                      </div>
                    </template>
                  </section>
                </template>
              </div>

              <div x-ref="dtDetail" x-show="dtShown" class="min-w-0 flex flex-col gap-3 lg:overflow-y-auto lg:pr-2" :class="!dtDeep && !dtQ.trim() && 'max-lg:hidden'" data-at="document-type">
                <header class="flex flex-col gap-1">
                  <div class="flex flex-wrap items-center gap-x-2">
                    <button type="button" class="btn btn-sm btn-ghost btn-square lg:hidden" x-show="dtDeep" @click="dtBack()" aria-label="Back to the types"><i class="ph ph-arrow-left text-lg"></i></button>
                    <h2 class="text-xl font-semibold" x-text="dtShown?.title"></h2>
                    <span class="text-sm text-base-content/50" x-text="dtShown?.place"></span>
                    <span x-show="placed" class="ml-auto flex items-center gap-3 text-sm tabular-nums text-base-content/60">
                      <span data-title-tip="Documents"><i class="ph ph-file-text"></i> <span x-text="dtSum.live.toLocaleString()"></span></span>
                      <span x-show="dtSum.old" data-title-tip="Archived documents"><i class="ph ph-archive"></i> <span x-text="dtSum.old.toLocaleString()"></span></span>
                      <span x-show="dtSum.files !== dtSum.live + dtSum.old" data-title-tip="Files in them, which the full reader pages through"><i class="ph ph-files"></i> <span x-text="dtSum.files.toLocaleString()"></span></span>
                    </span>
                  </div>
                  <p x-show="dtShown?.gloss" class="text-base" x-text="dtShown?.gloss"></p>
                </header>
                <dl x-show="dtShown?.near" class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-base">
                  <dt><i class="ph ph-target text-success" aria-label="Example"></i></dt><dd x-text="dtShown?.near?.example"></dd>
                  <dt><i class="ph ph-not-equals text-error" aria-label="Near miss"></i></dt>
                  <dd><span x-text="dtMiss?.text"></span> <button type="button" x-show="dtMiss?.at" @click="dtPick(...dtMiss.at)" class="cursor-pointer whitespace-nowrap font-medium hover:text-primary"><i class="ph ph-arrow-right" aria-hidden="true"></i> <span x-text="dtMiss?.title"></span></button></dd>
                </dl>
                <div x-show="dtShown?.type && (dtShown.properties?.length || dtShown.contract || dtShown.check)" class="flex flex-wrap items-center gap-2 text-sm">
                  <i x-show="dtShown?.properties?.length" class="ph ph-textbox text-base-content/50" aria-label="Properties it states" data-title-tip="Properties it states"></i>
                  <template x-for="p in dtShown?.properties || []" :key="p"><span class="badge badge-outline" x-text="p"></span></template>
                  <a x-show="dtShown?.contract" :href="dtBlob(hub(), dtShown?.contract)" target="_blank" rel="noopener" class="link link-hover"><i class="ph ph-scroll"></i> <span x-text="dtShown?.contract"></span></a>
                  <a x-show="dtShown?.check" :href="dtBlob(hub(), dtShown?.check)" target="_blank" rel="noopener" class="link link-hover"><i class="ph ph-seal-check"></i> <span x-text="dtShown?.check"></span></a>
                </div>
                <div x-show="dtRepos.length" class="shrink-0 ${mapPillStrip} items-center gap-1.5" role="radiogroup" aria-label="Repository">
                  <button type="button" role="radio" :aria-checked="String(!dtRepo)" @click="dtRepo = ''; dtMore = 0" class="${mapChip}" :class="dtRepo ? '${mapChipOff}' : '${mapChipOn}'">All <span class="opacity-60 tabular-nums" x-text="dtRepos.reduce((n, r) => n + r[1], 0).toLocaleString()"></span></button>
                  <template x-for="r in dtRepos" :key="r[0]">
                    <button type="button" role="radio" :aria-checked="String(dtRepo === r[0])" @click="dtRepo = dtRepo === r[0] ? '' : r[0]; dtMore = 0" class="${mapChip}" :class="dtRepo === r[0] ? '${mapChipOn}' : '${mapChipOff}'">
                      <span x-html="dtMark(r[0])" class="inline-flex"></span> <span x-text="r[0]"></span> <span class="opacity-60 tabular-nums" x-text="r[1].toLocaleString()"></span></button>
                  </template>
                </div>
                <div class="flex flex-col" data-pattern="list" data-part="list" data-at="type-documents">
                  <template x-for="g in dtPage" :key="g.type">
                    <section>
                      <button type="button" x-show="dtGroups.length > 1" @click="dtPick('type', g.type)" data-part="group"
                              class="sticky top-0 z-10 flex w-full cursor-pointer items-center gap-2 bg-base-200 px-2 py-1 text-left text-sm font-semibold text-base-content/70 hover:text-primary">
                        <span x-text="g.title"></span><span class="tabular-nums font-normal" x-text="g.n.toLocaleString()"></span></button>
                      <template x-for="d in g.docs" :key="d.id">
                        <div data-part="item" class="py-1.5 min-w-0">
                          <button type="button" @click="dtOpen(d.parts[0])" class="flex items-center gap-2 max-w-full min-w-0 text-left text-sm text-base-content/60 cursor-pointer hover:text-primary" data-part="meta">
                            <span class="flex min-w-0" :class="!d.said.length && 'text-base text-base-content'"><span class="min-w-0 truncate" x-text="(dtRepo ? '' : d.repo + '/') + d.path.slice(0, d.path.lastIndexOf('/') + 1)"></span><span class="max-w-full shrink-0 truncate" x-text="d.path.slice(d.path.lastIndexOf('/') + 1)"></span></span>
                            <span x-show="d.parts.length > 1" class="shrink-0 tabular-nums"><i class="ph ph-files"></i> <span x-text="d.parts.length"></span></span>
                            <i x-show="d.mark" class="ph shrink-0" :class="dtMarks[d.mark]" :aria-label="d.mark" :data-title-tip="d.mark"></i>
                            <span x-show="d.note" class="shrink-0" x-text="d.note"></span>
                          </button>
                          <template x-for="p in d.said" :key="p.path">
                            <button type="button" @click="dtOpen(p)" class="block w-full text-left text-base cursor-pointer hover:text-primary" data-part="title"><span x-show="p.path !== d.path" class="block pt-1 text-sm text-base-content/60 truncate" x-text="p.path.split('/').slice(-2).join('/')"></span><b x-show="p.headline" x-text="p.headline + '. '"></b><span x-text="p.item"></span></button>
                          </template>
                        </div>
                      </template>
                    </section>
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
      // While a search is on, the one type, kind or zone its hits are cut to.
      dtOnly: '',
      dtRepo: '',
      // On a phone, whether the pick's documents stand in place of the types, as
      // a search's hits do.
      dtDeep: false,
      dtView: new URLSearchParams(location.search).get('types') === 'grid' ? 'grid' : 'tree',
      dtMarks: MARKS,
      placed: null,
      dtRuled: null,
      dtRepoMarks: {},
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
          const [d, rules] = await Promise.all([reg.get(PLACED).then(r => JSON.parse(r.text)), reg.get(RULES).then(r => window.Csv.rows(r.text), () => null)]);
          this.dtRuled = rules && new Set(rules.map(r => r.type));
          if (!window.RepoMark) await window.gh?.load?.('kits/repo-mark.js').catch(() => {});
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
        if (!this.dtAt) return { title: this.dtQ.trim(), place: '', gloss: '' };
        const [level, id] = this.dtAt.split(':');
        const zone = k => d.zones.find(z => z.value === k)?.label || '', near = this.placed?.near?.[id];
        if (level === 'zone') { const z = d.zones.find(x => x.value === id); return z && { title: z.label, place: '', gloss: z.gloss, near }; }
        if (level === 'kind') { const k = d.kinds.find(x => x.kind === id); return k && { title: k.title, place: zone(k.zone), gloss: k.gloss, near }; }
        const t = d.types.find(x => x.type === id), k = d.kinds.find(x => x.kind === t?.kind);
        if (!t) return id === 'unsorted' ? { type: id, title: 'Unsorted', place: '', gloss: '' } : null;
        return { ...t, place: [zone(k?.zone || t.zone), k?.title].filter(Boolean).join(' · ') };
      },
      // The near miss names where it belongs, in brackets at its end: that name
      // becomes the way there, and the sentence is left without it.
      get dtMiss(){
        const said = this.dtShown?.near?.near_miss, d = this.docTypes;
        if (!said) return null;
        const m = said.match(/^(.*?)\s*\(([^()]+)\)$/), name = m?.[2].toLowerCase();
        const k = name && d.kinds.find(x => x.title.toLowerCase() === name), z = name && d.zones.find(x => x.label.toLowerCase() === name);
        return k ? { text: m[1], title: k.title, at: ['kind', k.kind] } : z ? { text: m[1], title: z.label, at: ['zone', z.value] } : { text: said };
      },
      // What is lit in the tree: the pick, or, while a search is on, the one its
      // hits are cut to.
      get dtAt(){ return this.dtQ.trim() ? this.dtOnly : this.dtSel; },
      dtTypesOf(at){
        const [level, id] = at.split(':'), d = this.docTypes;
        if (!d) return [];
        if (level === 'type') return [id];
        const kinds = level === 'kind' ? [id] : d.kinds.filter(k => k.zone === id).map(k => k.kind);
        return d.types.filter(t => t.kind ? kinds.includes(t.kind) : level === 'zone' && t.zone === id).map(t => t.type);
      },
      // The types whose documents are listed, in the tree's order.
      get dtPicked(){
        return this.dtAt ? this.dtTypesOf(this.dtAt) : this.dtTree.flatMap(z => z.kinds.flatMap(k => k.types.map(t => t.type)));
      },
      dtTone(type){ return this.dtAt === 'type:' + type ? ON : this.dtAt && this.dtTypesOf(this.dtAt).includes(type) ? PART : ''; },
      dtHits(type){
        const docs = this.placed?.types[type]?.docs || [], words = this.dtQ.trim().toLowerCase().split(/\s+/).filter(Boolean);
        return words.length ? docs.filter(d => words.every(w => d.text.includes(w))) : docs;
      },
      // Per type, its documents by repository, the archived apart.
      get dtTally(){
        const out = {};
        for (const type of Object.keys(this.placed?.types || {})) {
          const at = out[type] = { live: 0, old: 0, repo: {} };
          for (const d of this.dtHits(type)) if (d.mark === 'archived') at.old++; else { at.live++; at.repo[d.repo] = (at.repo[d.repo] || 0) + 1; }
        }
        return out;
      },
      dtLive(type, repo){ const t = this.dtTally[type]; return (repo ? t?.repo[repo] : t?.live) || 0; },
      dtOld(type){ return this.dtTally[type]?.old || 0; },
      dtCount(type){ return !this.placed?.types[type] && this.dtRuled && !this.dtRuled.has(type) ? '' : this.dtLive(type).toLocaleString(); },
      dtShade(n){ return !n ? '' : n < 10 ? 'bg-primary/5' : n < 50 ? 'bg-primary/15' : n < 200 ? 'bg-primary/30' : 'bg-primary/50'; },
      get dtFound(){ return this.placed ? Object.keys(this.placed.types).reduce((n, t) => n + this.dtHits(t).length, 0) : 0; },
      get dtRepoNames(){ return this.placed?.repos || []; },
      dtMark(name){
        const R = window.RepoMark, repo = this.hub().split('/')[0] + '/' + name;
        if (!R) return '';
        if (!(repo in this.dtRepoMarks)) {
          this.dtRepoMarks[repo] = null;
          R.of(repo).then(sp => { this.dtRepoMarks = { ...this.dtRepoMarks, [repo]: sp || R.spec(null, repo) }; }, () => {});
        }
        return R.html(this.dtRepoMarks[repo] || R.spec(null, repo), { cls: 'text-[1em] leading-none', pending: 'glyph' });
      },
      // The documents listed, by type: those with a summary first, so a type
      // opens on what can be read here, and the archived last.
      get dtGroups(){
        const title = t => this.docTypes?.types.find(x => x.type === t)?.title || 'Unsorted', old = d => d.mark === 'archived';
        return this.dtPicked.map(type => {
          const docs = this.dtHits(type).filter(d => !this.dtRepo || d.repo === this.dtRepo)
            .sort((a, b) => old(a) - old(b) || !!b.said.length - !!a.said.length || !!a.mark - !!b.mark);
          return { type, title: title(type), docs, n: docs.length };
        }).filter(g => g.n);
      },
      get dtDocs(){ return this.dtGroups.flatMap(g => g.docs); },
      get dtSum(){ const all = this.dtDocs, old = all.filter(d => d.mark === 'archived').length; return { live: all.length - old, old, files: all.reduce((n, d) => n + d.parts.length, 0) }; },
      get dtLimit(){ return PAGE * (this.dtMore + 1); },
      get dtPage(){
        let left = this.dtLimit;
        return this.dtGroups.map(g => { const docs = g.docs.slice(0, Math.max(0, left)); left -= docs.length; return { ...g, docs }; }).filter(g => g.docs.length);
      },
      get dtRepos(){
        const n = {};
        for (const t of this.dtPicked) for (const d of this.dtHits(t)) n[d.repo] = (n[d.repo] || 0) + 1;
        return this.dtRepoNames.filter(r => n[r]).map(r => [r, n[r]]);
      },
      dtPick(level, id, repo = ''){
        const at = level + ':' + id, find = !!this.dtQ.trim();
        if (find) this.dtOnly = this.dtOnly === at && this.dtRepo === repo ? '' : at; else this.dtSel = at;
        this.dtRepo = repo; this.dtMore = 0;
        const pane = this.$root.closest('[data-pane], [data-map-pane]');
        if (!this.dtDeep) this._dtTop = pane?.scrollTop || 0;
        const wide = matchMedia('(min-width: 64rem)').matches;
        // The phone's Back returns to the types, by an entry of the pick's own.
        if (!wide && !this.dtDeep) try { history.pushState({ dtDeep: 1 }, '', location.href); } catch {}
        this.dtDeep = !wide;
        this.$nextTick(() => { const el = wide ? this.$refs.dtDetail : pane; if (el) el.scrollTop = 0; });
      },
      // On a phone, back to the types where they were left.
      dtBack(){ if (history.state?.dtDeep) history.back(); else this.dtShut(); },
      dtShut(){
        this.dtDeep = false; this.dtOnly = '';
        const pane = this.$root.closest('[data-pane], [data-map-pane]');
        this.$nextTick(() => { if (pane) pane.scrollTop = this._dtTop || 0; });
      },
      // Beside each other the two panes fill what the window leaves, each with
      // its own scroll; on a phone they run at their own length.
      dtFit(){
        const el = this.$refs.dtPanes;
        if (!el || this.mapTab !== 'types') return;
        if (matchMedia('(min-width: 64rem)').matches) this.paneFit(el, 420); else el.style.height = '';
      },
      // The deck runs through every file of the documents listed, in their order.
      dtOpen(part){
        const owner = this.hub().split('/')[0], parts = this.dtDocs.flatMap(d => d.parts);
        return this.openFileDeck(parts.map(f => ({ path: owner + '/' + f.repo + '@main:' + f.path, local: f.repo + '/' + f.path })), parts.indexOf(part), {
          icon: 'ph-file-text', key: ['types', this.dtAt, this.dtRepo, this.dtQ].join(':'), context: this.dtShown?.title || '', label: f => ({ title: f.local }) });
      },
      dtBlob(repo, path){ return path ? window.RepoAddress.github.blob(repo, 'main', path) : ''; },
    };
  });
}
if (window.Alpine?.data) registerMapTypes();
else document.addEventListener('alpine:init', registerMapTypes);
(window.__mapParts = window.__mapParts || {}).types = true;
