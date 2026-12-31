// map-classes.js: Classes, a section of the Context view (map.js, MAP_PARTS), in a file of its own.
// The document tree: zone, family and class, with the documents of each class and
// the summaries written for some of them, as a grid of classes by repository
// beside the documents of the picked row.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapClasses() {
  Alpine.data('mapClasses', function () {
    const { mapToolbar, mapPillStrip, mapChip, mapChipOn, mapChipOff, memo } = window.MapUi;
    const hitsOf = memo(), tallyOf = memo();

    const FAMILIES = 'docs/document-families.csv', CLASSES = 'docs/document-classes.csv', VOCAB = 'docs/vocabularies.csv';
    // Every document with its class, and the examples behind each definition,
    // written by sort.py beside it. It names paths in private repositories,
    // so it is read from the registry with the viewer's token.
    const PLACED = 'data/documents/tree.json';
    // The path rules sort.py places documents by. A class no rule names, and no
    // document claims, has no count rather than a zero.
    const RULES = 'data/documents/paths.csv';
    const ZONE = {
      garden: { icon: 'ph-plant', bar: 'bg-emerald-500/5', text: 'text-emerald-700' },
      managed: { icon: 'ph-waves', bar: 'bg-sky-500/5', text: 'text-sky-700' },
      unmanaged: { icon: 'ph-leaf', bar: 'bg-lime-500/5', text: 'text-lime-700' },
      scaffold: { icon: 'ph-hammer', bar: 'bg-amber-500/5', text: 'text-amber-700' },
      beside: { icon: 'ph-books', bar: 'bg-base-200/30', text: 'text-base-content/60' },
    };
    const MARKS = { generated: 'ph-gear-six', archived: 'ph-archive' };
    const PAGE = 60;
    // A picked family or zone.
    const ON = 'bg-primary/15 text-primary';
    // A name, its definition, a column per repository, the total and the archived.
    const GRID = 'grid gap-x-0.5 grid-cols-[minmax(0,1fr)_repeat(var(--repos),2rem)_2.5rem] lg:grid-cols-[10rem_minmax(0,1fr)_repeat(var(--repos),3.75rem)_3rem_2.25rem]';

    // The interface: a class, then a column per place its properties are kept.
    const FACE = 'grid gap-x-3 gap-y-1 grid-cols-1 items-center lg:grid-cols-[10rem_minmax(0,3fr)_minmax(0,4fr)_minmax(0,3fr)_3.5rem]';
    const PLACES = [{ key: 'front-matter', title: 'Front matter', icon: 'ph-textbox' }, { key: 'body', title: 'Text', icon: 'ph-text-align-left' }, { key: 'record', title: 'Kept outside it', icon: 'ph-brackets-curly' }];

    return {
      init() {
        if (new URLSearchParams(location.search).get('show') === 'interface') this.dtShow = 'interface';
        this.partOpened('classes', this);
        window.addEventListener('popstate', () => { if (this.dtDeep) this.dtShut(); });
      },

      tabReads() { return Promise.all([this.loadDocClasses(), this.loadPlaced()]); },
      tokenReads() { return this.loadPlaced(); },

      tabSources({ add }) {
        add(CLASSES, 'Classes'); add(FAMILIES, 'Families'); add(VOCAB, 'Zones');
        if (this.hasToken()) { add(PLACED, 'Documents', 'Requires a token', this.registry()); add(RULES, 'Path rules', 'Requires a token', this.registry()); }
      },

      template: `
          <section x-show="mapTab==='classes'" x-effect="mapTab === 'classes' && docClasses && [placed, dtDeep] && $nextTick(() => dtFit())">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search" x-show="placed">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow" placeholder="Documents by path or summary" data-find-input x-model.debounce.150ms="dtQ" @input="dtMore = 0; dtOnly = ''; dtRepo = ''" data-find-noun="document" :data-find-count="dtFound">
                  </label>
                  <div class="join shrink-0" role="radiogroup" aria-label="Show" data-at="class-show">
                    <template x-for="v in [['documents', 'Documents', 'ph-file-text'], ['interface', 'Interface', 'ph-textbox']]" :key="v[0]">
                      <button type="button" role="radio" class="btn btn-sm join-item" :class="dtShow === v[0] && 'btn-active'" :aria-checked="String(dtShow === v[0])" @click="dtShow = v[0]"><i class="ph" :class="v[2]" aria-hidden="true"></i> <span x-text="v[1]"></span></button>
                    </template>
                  </div>`)}
            <p x-show="dtErr" class="text-base text-error font-mono" x-text="dtErr"></p>
            <div x-show="docClasses" x-ref="dtPanes" class="max-lg:!h-auto grid gap-4 lg:grid-rows-1 lg:overflow-hidden lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">

              <!-- The grid: a row per class with its definition, a column per
                   repository. A number opens that class in that repository, and its
                   blue is how many, so a picked row is grey. -->
              <!-- What each class promises: its header fields, its sections, and the
                   fields kept outside the document, side by side. -->
              <div x-show="dtShow === 'interface'" class="min-w-0 lg:overflow-y-auto lg:pr-3" :class="(dtDeep || dtQ.trim()) && 'max-lg:hidden'" data-at="class-interfaces">
                <div class="${FACE} sticky top-0 z-10 border-b border-base-300 bg-base-100 pb-1 text-sm text-base-content/60 max-lg:hidden">
                  <span></span><template x-for="p in dtPlaces" :key="p.key"><span><i class="ph" :class="p.icon" aria-hidden="true"></i> <span x-text="p.title"></span></span></template><span></span>
                </div>
                <div class="${FACE} rounded border-b border-base-200 py-1.5">
                  <span class="px-1 text-base leading-5 font-medium">Every Markdown document</span>
                  <span class="flex flex-wrap items-center gap-1"><i class="ph ph-textbox lg:hidden text-base-content/50" aria-label="Front matter"></i><span class="badge badge-outline">class</span></span><span class="flex flex-wrap items-center gap-1"><i class="ph ph-text-align-left lg:hidden text-base-content/50" aria-label="Text"></i><span class="badge badge-outline">title</span><span class="badge badge-outline">opening</span></span>
                </div>
                <template x-for="k in dtFamilies" :key="k.key">
                  <section :data-face-family="k.key">
                    <h3 class="rounded px-1 py-0.5 mt-2 text-sm font-medium" :class="[k.bar, k.text]" x-text="k.title"></h3>
                    <template x-for="t in k.classes" :key="t.class">
                      <div data-part="item" class="${FACE} rounded border-b border-base-200 py-1.5" :class="dtAt === 'class:' + t.class && 'bg-base-200'" :data-face="t.class">
                        <button type="button" @click="dtPick('class', t.class)" class="min-w-0 px-1 text-left text-base leading-5 font-medium cursor-pointer hover:text-primary" x-text="t.title"></button>
                        <template x-for="p in dtPlaces" :key="p.key">
                          <span class="flex flex-wrap items-center gap-1" :class="!dtFace(t, p.key).length && !(p.key === 'body' && t.other_sections) && 'max-lg:hidden'">
                            <i class="ph lg:hidden text-base-content/50" :class="p.icon" :aria-label="p.title"></i>
                            <template x-for="f in dtFace(t, p.key)" :key="f">
                              <span class="badge badge-outline" :class="f.endsWith('?') && 'border-dashed text-base-content/60'" :aria-label="f.endsWith('?') ? f.slice(0, -1) + ', optional' : null" x-text="f.replace(/\\?$/, '')"></span></template>
                            <span x-show="p.key === 'body' && t.other_sections" class="flex items-center gap-1 text-sm text-base-content/60" data-face-others><i class="ph" :class="t.other_sections === 'no' ? 'ph-lock-simple' : 'ph-plus'" aria-hidden="true"></i><span x-text="t.other_sections === 'no' ? 'no others' : t.sections.length ? 'any others' : 'any sections'"></span></span>
                          </span>
                        </template>
                        <span class="flex items-center gap-2 px-1 text-lg leading-none" :class="!t.check && !t.contract && 'max-lg:hidden'">
                          <a x-show="t.contract" :href="dtBlob(hub(), t.contract)" target="_blank" rel="noopener" class="hover:text-primary" aria-label="The document that states its form"><i class="ph ph-scroll"></i></a>
                          <a x-show="t.check" :href="dtBlob(hub(), t.check)" target="_blank" rel="noopener" class="text-success hover:text-primary" aria-label="The check that reads it"><i class="ph ph-seal-check"></i></a></span>
                      </div>
                    </template>
                  </section>
                </template>
              </div>

              <div x-show="dtShow === 'documents'" :style="{ '--repos': dtRepoNames.length || 1 }" class="min-w-0 lg:overflow-y-auto lg:pr-3" :class="(dtDeep || dtQ.trim()) && 'max-lg:hidden'" data-at="document-grid">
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
                    <template x-for="k in z.families" :key="z.key + k.family">
                      <div :data-doc-family="k.family">
                        <div x-show="k.family" class="flex items-baseline gap-3 rounded" :class="z.bar">
                          <button type="button" @click="dtPick('family', k.family)" class="shrink-0 rounded px-1 py-0.5 text-left text-sm font-medium cursor-pointer hover:text-primary"
                                  :class="dtAt === 'family:' + k.family ? '${ON}' : z.text" x-text="k.title"></button>
                          <span class="min-w-0 truncate text-sm text-base-content/60 max-lg:hidden" x-text="k.gloss"></span>
                        </div>
                        <template x-for="t in k.classes" :key="t.class">
                          <div data-part="item" class="${GRID} items-center rounded border-b border-base-200" :class="[dtAt && dtClassesOf(dtAt).includes(t.class) && 'bg-base-200', dtQ.trim() && !dtLive(t.class) && !dtOld(t.class) && 'opacity-40']">
                            <button type="button" @click="dtPick('class', t.class)" :data-doc-class="t.class" :aria-pressed="String(dtAt === 'class:' + t.class)"
                                    class="min-w-0 px-1 py-1 text-left text-base leading-5 font-medium cursor-pointer hover:text-primary" :class="dtAt === 'class:' + t.class && 'text-primary'"><span x-text="t.title"></span>
                              <span x-show="dtOld(t.class)" class="whitespace-nowrap text-sm font-normal tabular-nums text-base-content/50 lg:hidden"><i class="ph ph-archive" aria-label="archived"></i><span x-text="dtOld(t.class)"></span></span></button>
                            <span class="min-w-0 py-1 text-sm leading-5 text-base-content/70 max-lg:hidden" x-text="t.gloss"></span>
                            <template x-for="r in dtRepoNames" :key="r">
                              <button type="button" @click="dtPick('class', t.class, r)" :disabled="!dtLive(t.class, r)" :aria-label="t.title + ' in ' + r + ': ' + dtLive(t.class, r)"
                                      class="min-h-7 self-stretch text-center text-sm tabular-nums enabled:cursor-pointer enabled:hover:ring-1 enabled:hover:ring-primary"
                                      :class="[dtShade(dtLive(t.class, r)), dtAt === 'class:' + t.class && dtRepo === r && 'ring-2 ring-primary']" x-text="dtLive(t.class, r) || ''"></button>
                            </template>
                            <span class="text-right text-sm font-medium tabular-nums"><span x-text="placed ? dtCount(t.class) : ''"></span><i x-show="placed && dtCount(t.class) === ''" class="ph ph-minus text-sm text-base-content/50" aria-label="not counted" data-title-tip-lead="Not counted" data-title-tip="No path rule sorts documents into this class yet"></i></span>
                            <span class="text-right text-sm tabular-nums text-base-content/50 max-lg:hidden" x-text="dtOld(t.class) || ''"></span>
                          </div>
                        </template>
                      </div>
                    </template>
                  </section>
                </template>
              </div>

              <div x-ref="dtDetail" x-show="dtShown" class="min-w-0 flex flex-col gap-3 lg:overflow-y-auto lg:pr-2" :class="!dtDeep && !dtQ.trim() && 'max-lg:hidden'" data-at="document-class">
                <header class="flex flex-col gap-1">
                  <div class="flex flex-wrap items-center gap-x-2">
                    <button type="button" class="btn btn-sm btn-ghost btn-square lg:hidden" x-show="dtDeep" @click="dtBack()" aria-label="Back to the classes"><i class="ph ph-arrow-left text-lg"></i></button>
                    <h2 class="text-xl font-semibold" x-text="dtShown?.title"></h2>
                    <span class="text-sm text-base-content/50" x-text="dtShown?.place"></span>
                    <span x-show="placed" class="ml-auto flex items-center gap-3 text-sm tabular-nums text-base-content/60">
                      <span data-title-tip="Documents"><i class="ph ph-file-text"></i> <span x-text="dtSum.live.toLocaleString()"></span></span>
                      <span x-show="dtSum.old" data-title-tip="Archived documents"><i class="ph ph-archive"></i> <span x-text="dtSum.old.toLocaleString()"></span></span>
                      <span x-show="dtSum.files !== dtSum.live + dtSum.old" data-title-tip="Files in them, which the full reader pages through"><i class="ph ph-files"></i> <span x-text="dtSum.files.toLocaleString()"></span></span>
                    </span>
                  </div>
                  <p x-show="dtShown?.gloss" class="text-base" x-text="dtShown?.gloss"></p>
                  <p x-show="dtShown?.leaves" class="flex gap-2 text-base" data-doc-leaves><i class="ph ph-sign-out mt-1 shrink-0 text-base-content/50" aria-label="Goes elsewhere" data-title-tip="Goes elsewhere"></i><span x-text="dtShown?.leaves"></span></p>
                </header>
                <dl x-show="dtShown?.near" class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-base">
                  <dt><i class="ph ph-target text-success" aria-label="Example"></i></dt><dd x-text="dtShown?.near?.example"></dd>
                  <dt><i class="ph ph-not-equals text-error" aria-label="Near miss"></i></dt>
                  <dd><span x-text="dtMiss?.text"></span> <button type="button" x-show="dtMiss?.at" @click="dtPick(...dtMiss.at)" class="cursor-pointer whitespace-nowrap font-medium hover:text-primary"><i class="ph ph-arrow-right" aria-hidden="true"></i> <span x-text="dtMiss?.title"></span></button></dd>
                </dl>
                <div x-show="dtShown?.class && (dtShown.properties?.length || dtShown.sections?.length || dtShown.contract || dtShown.check)" class="flex flex-wrap items-center gap-2 text-sm">
                  <i x-show="dtShown?.properties?.length" class="ph ph-textbox text-base-content/50" aria-label="Properties it states" data-title-tip="Properties it states"></i>
                  <template x-for="p in dtShown?.properties || []" :key="p"><span class="badge badge-outline" x-text="p"></span></template>
                  <i x-show="dtShown?.sections?.length" class="ph ph-text-align-left text-base-content/50" aria-label="Sections it has" data-title-tip="Sections it has"></i>
                  <template x-for="p in dtShown?.sections || []" :key="p"><span class="badge badge-outline" :class="p.endsWith('?') && 'border-dashed text-base-content/60'" x-text="p.replace(/\\?$/, '')"></span></template>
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
                <div class="flex flex-col" data-pattern="list" data-part="list" data-at="class-documents">
                  <template x-for="g in dtPage" :key="g.class">
                    <section>
                      <button type="button" x-show="dtGroups.length > 1" @click="dtPick('class', g.class)" data-part="group"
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

      docClasses: null,
      dtErr: '', dtLoading: false, placedErr: '', placedLoading: false,
      dtQ: '',
      // The left pane: each class's documents counted, or what each class promises.
      dtShow: 'documents', dtPlaces: PLACES,
      dtMore: 0,
      dtSel: 'family:policy',
      // While a search is on, the one class, family or zone its hits are cut to.
      dtOnly: '',
      dtRepo: '',
      // On a phone, whether the pick's documents stand in place of the classes, as
      // a search's hits do.
      dtDeep: false, _dtTop: 0,
      dtMarks: MARKS,
      placed: null,
      dtRuled: null,
      dtRepoMarks: {},

      loadDocClasses(){
        return this.readOnce('docClasses', 'dt', 'Classes', async () => {
          const [classes, families, vocab] = await this.hubRows(CLASSES, FAMILIES, VOCAB);
          return { classes: classes.map(t => ({ ...t, properties: window.Csv.list(t.properties), sections: window.Csv.list(t.sections) })), families,
            zones: vocab.filter(v => v.registry === 'document-families' && v.property === 'zone') };
        });
      },
      async loadPlaced(){
        if (this.hasToken()) await this.readOnce('placed', 'placed', 'Documents', async () => {
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' });
          const [d, rules] = await Promise.all([reg.get(PLACED).then(r => JSON.parse(r.text)), reg.get(RULES).then(r => window.Csv.rows(r.text)).catch(e => { this.noteOf(e, 'A class with no documents shows a zero'); return null; })]);
          this.dtRuled = rules && new Set(rules.map(r => r.class || r.type));
          if (!window.RepoMark) await window.gh?.load?.('kits/repo-mark.js').catch(() => {});
          d.classes ||= d.types;   // SUNSET(2027-01-15): a class was a type in these two files until 2026-12-28
          for (const b of Object.values(d.classes))
            b.docs = b.docs.map(([r, files]) => {
              const repo = d.repos[r], parts = files.map(([path, mark, note, headline, item]) => ({ repo, path, mark, note, headline, item })), [head] = parts;
              return { id: repo + ':' + head.path, repo, parts, path: head.path, mark: head.mark, note: head.note, said: parts.filter(p => p.item),
                text: parts.flatMap(p => [repo + '/' + p.path, p.headline, p.item]).join(' ').toLowerCase() };
            });
          return d;
        });
      },

      // Zone, family, class; then what sits beside those: captured material,
      // and the documents no class was found for.
      get dtTree(){
        const d = this.docClasses;
        if (!d) return [];
        const zones = d.zones.map(z => ({ key: z.value, title: z.label, gloss: z.gloss, ...ZONE[z.value],
          families: [...d.families.filter(k => k.zone === z.value).map(k => ({ ...k, classes: d.classes.filter(t => t.family === k.family) })),
            { family: '', classes: d.classes.filter(t => !t.family && t.zone === z.value) }].filter(k => k.classes.length) }));
        const rest = d.classes.filter(t => !t.family && !t.zone);
        if (this.placed?.classes.unsorted) rest.push({ class: 'unsorted', title: 'Unsorted', gloss: '', properties: [], sections: [] });
        return [...zones, { key: 'beside', title: 'Beside the tree', gloss: '', ...ZONE.beside, families: [{ family: '', classes: rest }] }];
      },
      // The families in the tree's order, each with its classes, for the interface.
      get dtFamilies(){
        return this.dtTree.flatMap(z => z.families.map(k => ({ key: z.key + ':' + k.family, title: k.title || z.title, bar: z.bar, text: z.text, classes: k.classes.filter(t => t.class !== 'unsorted') }))).filter(k => k.classes.length);
      },
      // What a class asks for in one place. Its sections are always in the text.
      dtFace(t, place){
        const at = ['json', 'registry'].includes(t.held_in) ? 'record' : t.held_in;
        return [...(at === place ? t.properties : []), ...(place === 'body' ? t.sections : [])];
      },
      // The picked row: a class with its form, or a zone or family with its
      // definition, its example and its near miss.
      get dtShown(){
        const d = this.docClasses;
        if (!d) return null;
        if (!this.dtAt) return { title: this.dtQ.trim(), place: '', gloss: '' };
        const [level, id] = this.dtAt.split(':');
        const zone = k => d.zones.find(z => z.value === k)?.label || '', near = this.placed?.near?.[id];
        if (level === 'zone') { const z = d.zones.find(x => x.value === id); return z && { title: z.label, place: '', gloss: z.gloss, near }; }
        if (level === 'family') { const k = d.families.find(x => x.family === id); return k && { title: k.title, place: zone(k.zone), gloss: k.gloss, leaves: k.scope, near }; }
        const t = d.classes.find(x => x.class === id), k = d.families.find(x => x.family === t?.family);
        if (!t) return id === 'unsorted' ? { class: id, title: 'Unsorted', place: '', gloss: '' } : null;
        return { ...t, place: [zone(k?.zone || t.zone), k?.title].filter(Boolean).join(' · ') };
      },
      // The near miss names where it belongs, in brackets at its end: that name
      // becomes the way there, and the sentence is left without it.
      get dtMiss(){
        const said = this.dtShown?.near?.near_miss, d = this.docClasses;
        if (!said) return null;
        const m = said.match(/^(.*?)\s*\(([^()]+)\)$/), name = m?.[2].toLowerCase();
        const k = name && d.families.find(x => x.title.toLowerCase() === name), z = name && d.zones.find(x => x.label.toLowerCase() === name);
        return k ? { text: m[1], title: k.title, at: ['family', k.family] } : z ? { text: m[1], title: z.label, at: ['zone', z.value] } : { text: said };
      },
      // What is lit in the grid: the pick, or, while a search is on, the one its
      // hits are cut to.
      get dtAt(){ return this.dtQ.trim() ? this.dtOnly : this.dtSel; },
      dtClassesOf(at){
        const [level, id] = at.split(':'), d = this.docClasses;
        if (!d) return [];
        if (level === 'class') return [id];
        const families = level === 'family' ? [id] : d.families.filter(k => k.zone === id).map(k => k.family);
        return d.classes.filter(t => t.family ? families.includes(t.family) : level === 'zone' && t.zone === id).map(t => t.class);
      },
      // The classes whose documents are listed, in the grid's order.
      get dtPicked(){
        return this.dtAt ? this.dtClassesOf(this.dtAt) : this.dtTree.flatMap(z => z.families.flatMap(k => k.classes.map(t => t.class)));
      },
      // A class's documents the search leaves, found once a search for them all.
      dtHits(id){
        const classes = this.placed?.classes, q = this.dtQ;
        return hitsOf([classes, q], () => {
          const hit = window.hasWords(q);
          return Object.fromEntries(Object.entries(classes || {}).map(([t, b]) => [t, b.docs.filter(d => hit(d.text))]));
        })[id] || [];
      },
      // Per class, its documents by repository, the archived apart. Counted once
      // a search, since each cell of the grid asks it.
      get dtTally(){ return tallyOf([this.placed, this.dtQ], () => this.dtCounted()); },
      dtCounted(){
        const out = {};
        for (const id of Object.keys(this.placed?.classes || {})) {
          const at = out[id] = { live: 0, old: 0, repo: {} };
          for (const d of this.dtHits(id)) if (d.mark === 'archived') at.old++; else { at.live++; at.repo[d.repo] = (at.repo[d.repo] || 0) + 1; }
        }
        return out;
      },
      dtLive(id, repo){ const t = this.dtTally[id]; return (repo ? t?.repo[repo] : t?.live) || 0; },
      dtOld(id){ return this.dtTally[id]?.old || 0; },
      dtCount(id){ return !this.placed?.classes[id] && this.dtRuled && !this.dtRuled.has(id) ? '' : this.dtLive(id).toLocaleString(); },
      dtShade(n){ return !n ? '' : n < 10 ? 'bg-primary/5' : n < 50 ? 'bg-primary/15' : n < 200 ? 'bg-primary/30' : 'bg-primary/50'; },
      get dtFound(){ return this.placed ? Object.keys(this.placed.classes).reduce((n, t) => n + this.dtHits(t).length, 0) : 0; },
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
      // The documents listed, by class: those with a summary first, so a class
      // opens on what can be read here, and the archived last.
      get dtGroups(){
        const title = t => this.docClasses?.classes.find(x => x.class === t)?.title || 'Unsorted', old = d => d.mark === 'archived';
        return this.dtPicked.map(id => {
          const docs = this.dtHits(id).filter(d => !this.dtRepo || d.repo === this.dtRepo)
            .sort((a, b) => old(a) - old(b) || !!b.said.length - !!a.said.length || !!a.mark - !!b.mark);
          return { class: id, title: title(id), docs, n: docs.length };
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
        // The phone's Back returns to the classes, by an entry of the pick's own.
        if (!wide && !this.dtDeep) try { history.pushState({ dtDeep: 1 }, '', location.href); } catch {}
        this.dtDeep = !wide;
        this.$nextTick(() => { const el = wide ? this.$refs.dtDetail : pane; if (el) el.scrollTop = 0; });
      },
      // On a phone, back to the classes where they were left.
      dtBack(){ if (history.state?.dtDeep) history.back(); else this.dtShut(); },
      dtShut(){
        this.dtDeep = false; this.dtOnly = '';
        const pane = this.$root.closest('[data-pane], [data-map-pane]');
        this.$nextTick(() => { if (pane) pane.scrollTop = this._dtTop; });
      },
      // Beside each other the two panes fill what the window leaves, each with
      // its own scroll; on a phone the markup runs them at their own length.
      dtFit(){ if (this.$refs.dtPanes) this.fitOnResize(this.$refs.dtPanes, 420); },
      // The deck runs through every file of the documents listed, in their order.
      dtOpen(part){
        const parts = this.dtDocs.flatMap(d => d.parts);
        return this.openRepoFiles(parts, parts.indexOf(part), {
          icon: 'ph-file-text', key: ['classes', this.dtAt, this.dtRepo, this.dtQ].join(':'), context: this.dtShown?.title || '' });
      },
      dtBlob(repo, path){ return path ? window.RepoAddress.github.blob(repo, 'main', path) : ''; },
    };
  });
}
if (window.Alpine?.data) registerMapClasses();
else document.addEventListener('alpine:init', registerMapClasses);
(window.__mapParts = window.__mapParts || {}).classes = true;
