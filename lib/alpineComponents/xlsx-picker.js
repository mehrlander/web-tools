// lib/alpineComponents/xlsx-picker.js — the reactive wrapper over
// kits/xlsx-write.js. The kit holds every decision about what a rebuild costs;
// this holds a selection, a plan that is recomputed as the selection changes,
// and the resulting file.
//
// A KIT WANTING ALPINE REACTIVITY GETS A COMPONENT WRAPPER RATHER THAN
// BECOMING ONE (docs/code-layers.md). Nothing here reads a zip or writes a
// part. The one thing it does own is re-planning on every tick: plan() is
// pure and synchronous, so the sheet list can say which parts leave and which
// pivot is about to be orphaned BEFORE the rebuild runs, which is the whole
// reason the plan is separate from the rebuild in the first place.
(() => {
  document.addEventListener('alpine:init', () => {
    Alpine.data('xlsxPicker', () => ({
      file: null,          // { name, bytes }
      read: null,          // kits/xlsx.js readZip result
      plan: null,
      keep: [],            // sheet display names
      without: [],         // graft ids the reader has unticked
      busy: '',            // '' | 'reading' | 'rebuilding'
      error: '',
      result: null,        // { bytes, manifest, suffix, mime }
      elapsed: 0,
      dragging: false,
      _run: 0,

      // Claims the page for one read or rebuild. The answer says whether it still
      // holds: opening another file or changing a tick takes it away, and what
      // was running then lands nowhere.
      begin(busy) {
        const run = ++this._run;
        Object.assign(this, { busy, error: '', result: null });
        return () => run === this._run;
      },

      get ready() { return !!this.plan && !this.busy; },
      get canBuild() { return this.ready && this.keep.length > 0; },
      get sheets() { return this.plan?.sheets ?? []; },
      get available() { return (this.plan?.grafts ?? []).filter(g => g.available); },
      // The parts to carry over: every one on offer that is not unticked.
      get grafts() { return this.available.map(g => g.id).filter(id => !this.without.includes(id)); },
      get refused() {
        // A graft the reader cannot take, and why. The pivot is the case that
        // matters: it is refused because its cache reads a sheet that is not
        // kept, and saying so beside the checkbox is the difference between a
        // disabled control and an explained one.
        return (this.plan?.grafts ?? []).flatMap(g => g.blocked || []);
      },

      // ---- opening ------------------------------------------------------

      async pick(event) {
        const f = event.target.files?.[0];
        if (f) await this.open(f);
        event.target.value = '';
      },

      async drop(event) {
        this.dragging = false;
        const f = event.dataTransfer?.files?.[0];
        if (f) await this.open(f);
      },

      async open(f) {
        const mine = this.begin('reading');
        Object.assign(this, { file: null, read: null, plan: null, keep: [], without: [], elapsed: 0 });
        try {
          const bytes = new Uint8Array(await f.arrayBuffer());
          const read = await window.xlsxKit.readZip(bytes);
          if (!mine()) return;
          // Everything on by default: the reader subtracts, which matches what
          // they came to do.
          const keep = window.xlsxKit.sheetsInOrder(read.xl).map(({ s }) => s.name).filter(Boolean);
          if (!keep.length) throw new Error('it holds no sheets');
          Object.assign(this, { read, keep, file: { name: f.name, bytes } });
          this.replan();
        } catch (e) {
          if (mine()) this.failed(e, `${f.name} did not open as a workbook`);
        }
      },

      failed(e, what) {
        Object.assign(this, { busy: '', error: `${what}: ${e.message}` });
        window.__note?.(e, { where: 'alpineComponents/xlsx-picker.js', why: what });
      },

      // ---- selection ----------------------------------------------------

      toggle(name) {
        this.keep = this.keep.includes(name) ? this.keep.filter(n => n !== name) : [...this.keep, name];
        this.replan();
      },

      only(name) {
        this.keep = [name];
        this.replan();
      },

      all() {
        this.keep = this.sheets.map(s => s.name);
        this.replan();
      },

      // The plan for the ticks as they stand, which stops a rebuild of others.
      replan() {
        if (!this.read) return;
        this.begin('');
        this.plan = window.xlsxWriteKit.plan(this.read, this.read.partNames, this.keep);
      },

      toggleGraft(id) {
        this.without = this.without.includes(id) ? this.without.filter(g => g !== id) : [...this.without, id];
        this.begin('');
      },

      // ---- rebuilding ---------------------------------------------------

      async build() {
        if (!this.canBuild) return;
        const mine = this.begin('rebuilding');
        const started = Date.now();
        // One frame before the work starts, or the spinner never paints: the
        // rebuild holds the main thread, and on the largest workbook measured
        // here (94,450 cells) it holds it for about 49 seconds.
        await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
        try {
          const result = await window.xlsxWriteKit.rebuild(this.file.bytes, this.keep, { grafts: this.grafts });
          if (mine()) Object.assign(this, { result, elapsed: Date.now() - started, busy: '' });
        } catch (e) {
          if (mine()) this.failed(e, 'The rebuild stopped');
        }
      },

      get outName() {
        const stem = (this.file?.name || 'workbook').replace(/\.xls[xm]$/i, '');
        return `${stem}-${this.keep.length}-sheets.${this.result?.suffix ?? 'xlsx'}`;
      },

      save() {
        if (!this.result) return;
        window.io.save(this.result.bytes, this.outName, this.result.mime);
      },

      saveManifest() {
        if (!this.result) return;
        const text = window.xlsxWriteKit.manifestText(this.result.manifest);
        window.io.save(text, this.outName.replace(/\.xls[xm]$/, '-manifest.md'), 'text/markdown');
      },

      // ---- reading the result -------------------------------------------

      // Every value the template reads comes through a getter that has an answer
      // without a result: Alpine evaluates a binding whether or not `x-show`
      // hides its element, so `result.suffix` would throw until a rebuild exists.
      get manifest() { return this.result?.manifest ?? null; },
      get suffix() { return this.result?.suffix ?? 'xlsx'; },
      get partsLeaving() { return this.plan?.partsLeaving ?? []; },
      get droppedCount() { return this.plan?.dropped?.length ?? 0; },
      get droppedLine() {
        const n = this.droppedCount;
        return `${n} sheet${n === 1 ? '' : 's'} dropped`;
      },
      get cellLoss() { return this.manifest?.cellLoss ?? null; },
      get log() { return this.manifest?.log ?? []; },
      get outLine() { return this.manifest ? `${this.manifest.kept.join(', ')} → ${this.outName}` : ''; },
      get rows() { return this.manifest?.rows ?? []; },
      get problems() { return this.manifest?.checks?.problems ?? []; },
      get passed() { return !!this.manifest?.checks?.ok; },

      kb(n) { return window.Traffic.fmtBytes(n); },
    }));
  });
})();
