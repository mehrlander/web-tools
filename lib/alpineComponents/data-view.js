// A file payload mounted in the shared viewer, without another document.
(() => {
  const template = `<div x-data="dataView($el.__options)" class="h-full flex flex-col mx-auto px-0 pb-2 gap-2 sm:px-4 sm:pb-4 sm:gap-3 max-w-6xl"
     :class="payload?.kind === 'bare' ? '' : 'pt-2 sm:pt-4'"
     :style="bleed ? 'padding:0; gap:0; max-width:none' : ''">

  <div x-show="error" x-cloak class="alert alert-error text-sm shrink-0 mx-[10px] sm:mx-0" role="alert">
    <i class="ph ph-warning-circle"></i>
    <div>
      <div x-text="error"></div>
      <div class="text-xs opacity-70 mt-0.5" x-show="/404|401|403/.test(error)">
        A 404 on a private repo usually means no GitHub token is stored in this browser.
      </div>
    </div>
    <button class="btn btn-xs" x-show="/404|401|403/.test(error) && window.ghAuth"
            @click="ghAuth.prompt('Token needed to read this payload')">Set token</button>
  </div>

  <div x-show="!payload && !error" class="flex items-center gap-2 opacity-50 text-sm py-12 justify-center">
    <span class="loading loading-spinner loading-sm"></span> Loading data…
  </div>

  <template x-if="payload">
    <div class="flex flex-col flex-1 min-h-0 gap-2 sm:gap-3">

      <header class="shrink-0 px-[10px] sm:px-0" x-show="!bleed && (payload.title || payload.note)">
        <div class="flex items-baseline gap-2 flex-wrap">
          <h1 x-show="payload.title" class="text-lg font-semibold" x-text="title"></h1>

          <span x-show="payload.kind === 'envelope'"
                class="badge badge-sm badge-primary shrink-0">envelope</span>
          <button x-show="hasNotes" @click="notesOpen = !notesOpen"
                  class="sm:hidden btn btn-ghost btn-xs btn-circle self-center" :class="notesOpen && 'text-primary'"
                  :data-title-tip="notesOpen ? 'Tuck the notes away' : 'Show the notes'">
            <i class="ph ph-info text-base"></i></button>
        </div>
        <p x-show="payload.note" x-text="payload.note" class="text-sm opacity-70 mt-1"
           :class="!notesOpen && 'hidden sm:block'"></p>
      </header>

      <a x-show="!bleed && mapLink" x-cloak :href="mapLink?.href" target="_top" data-map-link
         class="shrink-0 self-start mx-[10px] sm:mx-0 inline-flex items-center gap-1.5 text-sm text-base-content/60 hover:text-primary"
         :data-title-tip="'This file in the Web Tools app, on the Map tab that holds it, read at main'">
        <i class="ph ph-compass"></i><span x-text="'Open in the Map: ' + (mapLink?.label || '')"></span></a>

      <div x-show="!bleed && items.length > 1" class="shrink-0 flex gap-1 overflow-x-auto pb-1 px-[10px] sm:px-0">
        <template x-for="(it, i) in items" :key="i">
          <button @click="open(i)" :data-title-tip="it.note || it.name"
                  class="btn btn-sm shrink-0 font-mono font-normal"
                  :class="sel === i ? 'btn-primary' : 'btn-ghost'">
            <span x-text="label(it)"></span>
          </button>
        </template>
      </div>

      <p x-show="!bleed && item && item.note && items.length > 1" x-text="item?.note"
         class="shrink-0 text-sm opacity-70 -mt-1 px-[10px] sm:px-0" :class="!notesOpen && 'hidden sm:block'"></p>

      <button x-show="bleed" x-cloak @click="bleed = false"
              class="fixed bottom-2 left-2 z-40 btn btn-ghost btn-sm btn-circle bg-base-100/70 border border-base-300 shadow-sm"
              data-title-tip="Back to the page chrome">
        <i class="ph ph-arrows-in-simple text-base"></i></button>

      <div id="dv-viewer" class="flex flex-col flex-1 min-h-0"
           x-data="viewer({ bindStore: false, fill: true, flush: true, textInfo: true, location: true, isolateCss: true, modules: { changes: { base: base } } })"></div>
    </div>
  </template>
</div>`;
  const demo = {
  kind: 'data-view/1',
  title: 'Data View sample',
  note: 'Three example files, each opened in a suitable view.',
  items: [
    {
      name: 'contributions.csv',
      view: 'table',
      note: 'A delimited file opens as a real table, header filters and all.',
      content: 'plan,members,employer_rate,employee_rate\nPERS 2,158204,9.11,6.36\nPERS 3,88417,9.11,5.00\nTRS 2,42188,10.29,8.05\nTRS 3,79330,10.29,8.05\nSERS 2,19844,10.15,7.76\nSERS 3,33902,10.15,7.76\nLEOFF 2,18461,8.59,8.59\n'
    },
    {
      name: 'shape.json',
      view: 'tree',
      note: 'JSON opens in the tree; the table mode is offered too when it is an array.',
      content: '{\n  "source": "demo",\n  "grain": "plan",\n  "columns": ["plan", "members", "employer_rate", "employee_rate"],\n  "nested": { "note": "the tree mode is the one worth having for shapes like this" }\n}'
    },
    {
      name: 'README.md',
      view: 'preview',
      note: 'Markdown renders; the raw and code modes stay one tap away.',
      content: '# Reading a data toss\n\nTwo shapes, one page.\n\n- **Bare**: send the bytes. A `.csv` gets a table, a `.json` gets a tree, anything else gets raw or code.\n- **Envelope**: send a JSON object with an `items` array when you want several files, a default view per item, or a note.\n\nNeither has to be declared. The reader tells them apart.\n'
    }
  ]
};
  const register = () => Alpine.data('dataView', (opts = {}) => ({
    payload: null, error: '', sel: 0, notesOpen: false, bleed: false,
    base: opts.base || '', ready: null, _sequence: 0, _dead: false, _host: null,
    init() { this._host = this.$el; this.ready = this.load(); },
    destroy() { this._dead = true; this._sequence++; },
    get items() { return this.payload?.items || []; },
    get item() { return this.items[this.sel] || null; },
    get title() { return this.payload?.title || (opts.src ? opts.src.split('/').pop() : 'Toss'); },
    // The open file's entry in the app's Map, when the host can name one
    // (opts.mapLink; pages/toss-render.html asks kits/link-route.js).
    get mapLink() { return this.item?.spec ? opts.mapLink?.(this.item.spec) || null : null; },
    get hasNotes() { return !!(this.payload?.note || this.items.some(it => it.note)); },
    label: it => it.name.split('/').pop(),
    async fetchText(src) {
      const spec = DataPayload.parseSpec(src) || { repo: 'mehrlander/web-tools', path: src.replace(/^\//, ''), ref: '' };
      const ref = spec.ref || opts.refFor?.(spec.repo, spec.path) || '';
      const at = ref ? '?ref=' + encodeURIComponent(ref) : '';
      const data = await opts.loader.req('/repos/' + spec.repo + '/contents/' + spec.path + at);
      if (Array.isArray(data)) throw new Error('that path is a directory, not a file');
      const content = data.content || (await opts.loader.req('/repos/' + spec.repo + '/git/blobs/' + data.sha)).content;
      return opts.loader.decode(content);
    },
    async load() {
      try {
        const text = opts.text != null ? opts.text : opts.gz ? await GzPayload.decode(opts.gz)
          : opts.src ? await this.fetchText(opts.src) : JSON.stringify(demo);
        if (this._dead) return;
        const source = opts.src ? DataPayload.parseSpec(opts.src)
          || { repo: 'mehrlander/web-tools', path: opts.src.replace(/^\//, ''), ref: '' } : null;
        this.payload = DataPayload.read(text, { name: source?.path || '' });
        if (this.payload.kind === 'bare' && source) {
          Object.assign(this.payload.items[0], { src: opts.src, spec: source, name: source.path });
        }
        await this.$nextTick();
        if (this._dead) return;
        await this.open(DataPayload.resolveItem(this.items, opts.item) ?? 0, opts.item != null);
      } catch (e) { if (!this._dead) this.error = e.message || String(e); }
    },
    addressItem(i) { opts.onAddress?.(DataPayload.addressItem(this.items, i)); },
    async open(i, address = true) {
      const it = this.items[i];
      if (!it || this._dead) return;
      const sequence = ++this._sequence;
      this.sel = i; this.error = '';
      if (address && this.items.length > 1) this.addressItem(i);
      try {
        if (it.content == null && it.src) it.content = await this.fetchText(it.src);
        if (this._dead || sequence !== this._sequence) return;
        const v = this._host.querySelector('#dv-viewer')?.__viewer;
        if (!v) throw new Error('The file viewer did not mount');
        const readMode = f => ViewRegistry.READ_MODE(f);
        v.defaultMode = it.view || (this.base && it.spec ? f => f.ext === 'md' ? 'changes' : readMode(f) : readMode);
        const spec = it.spec;
        const ref = spec ? spec.ref || opts.refFor?.(spec.repo, spec.path) || '' : '';
        const rendered = v.show(spec ? spec.path : it.name, it.content ?? '', spec
          ? { repo: spec.repo, ref, ...(spec.branch ? { branch: spec.branch } : {}) } : { local: true });
        if (!this._dead && sequence === this._sequence) opts.onItem?.(it, ref, this.payload);
        await rendered;
      } catch (e) { if (!this._dead && sequence === this._sequence) this.error = e.message || String(e); }
    },
  }));
  if (window.Alpine?.directive) register();
  else document.addEventListener('alpine:init', register);
  window.DataViewHost = {
    mount(root, opts) {
      const box = document.createElement('div');
      box.innerHTML = template;
      const host = box.firstElementChild;
      host.__options = opts;
      Alpine.mutateDom(() => root.replaceChildren(host));
      Alpine.initTree(host);
      const state = Alpine.$data(host);
      return { state, ready: state.ready, destroy() { Alpine.destroyTree(host); host.remove(); } };
    }
  };
})();
