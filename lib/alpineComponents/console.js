// alpineComponents/console.js — debugConsole: a rich console renderer.
//
// Consumer of kits/console.js: subscribes to console.history + new entries
// and renders them. Plain text rows by default; on expand, an object entry
// mounts kits/json-explorer.js's tree (Tree and JSON views) and a
// console.table entry mounts a Tabulator grid. Both load lazily, only when a
// user actually expands an entry, since this panel is injected into the FAB
// on arbitrary pages.
//
// When kits/console.js isn't loaded (older boot, mid-chain failure) it falls
// back to the raw window.__consoleLogs array + the 'consolelog' event that
// gh-api.js fires — text-only, since no structured args are available there.
//
// Light DOM, no shadow root: the DaisyUI/Tailwind classes and the grid
// CSS need the host document's global stylesheet to reach this markup.
//
// Registers whether or not Alpine has started yet, so it works both when a
// page gh.loads it before alpine-bundle.js (the usual order) and when the
// FAB self-loads it after Alpine is already running.

(function () {
  const register = function () {
    if (window.__debugConsoleRegistered) return;
    window.__debugConsoleRegistered = true;

    Alpine.data('debugConsole', function () {
      const GRID = 'https://unpkg.com/tabulator-tables@6.3.0/dist/';   // the build the viewer's tables use
      const note = (e, why) => window.__note?.(e, { where: 'alpineComponents/console.js', why });
      // Not on `this`, where a name Alpine does not know lands on the page's
      // outermost component. `drawn` is each opened entry's tree or grid.
      const drawn = new Map(), cap = window.consoleKit?.cap || 1000;
      let seq = 0, off = null, listener = null;
      const drop = (id) => { try { drawn.get(id)?.destroy?.(); } catch (e) {} drawn.delete(id); };
      const dropAll = () => { for (const id of [...drawn.keys()]) drop(id); };
      return {
        description: 'Rich console renderer: text rows with expandable JSON-tree (objects) and Tabulator (console.table) views, fed by kits/console.js with a raw __consoleLogs fallback',

        template: `
          <div class="flex flex-col min-h-0 h-full bg-base-100">
            <div class="shrink-0 flex items-center gap-1 px-1.5 py-1 border-b border-base-300/60">
              <select x-model="filterLevel" class="select select-xs select-bordered font-mono text-[10px] h-6 min-h-0 px-1">
                <option value="">all</option>
                <option value="log">log</option>
                <option value="info">info</option>
                <option value="warn">warn</option>
                <option value="error">error</option>
                <option value="debug">debug</option>
                <option value="table">table</option>
              </select>
              <input x-model="search" placeholder="filter…" class="input input-xs input-bordered flex-1 font-mono text-[10px] h-6 min-h-0 px-1.5">
              <button @click="copyAll()" class="btn btn-ghost btn-xs btn-square" aria-label="Copy"
                      :data-title-tip="{ yes: 'Copied', no: 'Nothing was copied: this page could not write to the clipboard' }[copied] || 'Copy all'">
                <i class="ph" :class="{ yes: 'ph-check text-success', no: 'ph-warning text-error' }[copied] || 'ph-copy'"></i>
              </button>
              <button @click="clear()" class="btn btn-ghost btn-xs btn-square" data-title-tip="Clear" aria-label="Clear">
                <i class="ph ph-trash"></i>
              </button>
            </div>

            <div x-show="truncated" class="shrink-0 px-2 py-0.5 text-[10px] italic text-base-content/40 border-b border-base-300/40"
                 x-text="'… ' + truncated + ' earlier entr' + (truncated === 1 ? 'y' : 'ies') + ' dropped'"></div>

            <div x-ref="scroll" class="flex-1 min-h-0 overflow-y-auto p-1 flex flex-col gap-0.5">
              <div x-show="!filtered.length" class="text-sm text-base-content/50 italic px-3 py-6 text-center">
                <span x-show="!entries.length">No console output captured.</span>
                <span x-show="entries.length">No entries match the filter.</span>
              </div>
              <template x-for="e in filtered" :key="e._id">
                <div class="rounded border-l-2 font-mono text-[11px] overflow-hidden"
                     :class="rowClass(e)">
                  <div class="flex gap-1.5 items-baseline px-1.5 py-0.5"
                       :class="canExpand(e) ? 'cursor-pointer hover:bg-base-content/10' : ''"
                       @click="canExpand(e) && toggle(e, $el.nextElementSibling)">
                    <span class="text-base-content/30 shrink-0 text-[10px]" x-text="fmtTime(e.time)"></span>
                    <span class="shrink-0 w-8 text-[10px] uppercase font-bold"
                          :class="e.level === 'error' ? 'text-error' : e.level === 'warn' ? 'text-warning' : 'text-base-content/40'"
                          x-text="e.level"></span>
                    <i x-show="canExpand(e)" class="ph shrink-0 text-[10px] opacity-50 self-center"
                       :class="e._open ? 'ph-caret-down' : 'ph-caret-right'"></i>
                    <span class="break-all whitespace-pre-wrap flex-1" x-text="preview(e)"></span>
                  </div>
                  <!-- A filter takes a row away and builds it anew, so an entry
                       left open is drawn again when its row comes back. -->
                  <div x-show="e._open" data-body x-init="e._open && draw(e, $el)" class="px-1.5 pb-1.5 pt-0.5"></div>
                </div>
              </template>
            </div>
          </div>`,

        entries: [],
        filterLevel: '',
        search: '',
        copied: '',      // 'yes' or 'no', for a moment after a copy
        truncated: 0,

        init() {
          this.$el.innerHTML = this.template;
          this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });

          if (window.consoleKit) {
            this.truncated = window.consoleKit.truncated;
            off = console.subscribe(e => this.take(e));
          } else {
            (window.__consoleLogs || []).forEach(e => this.take(e));
            window.addEventListener('consolelog', listener = e => this.take(e.detail));
          }
        },

        destroy() {
          off?.();
          if (listener) window.removeEventListener('consolelog', listener);
          dropAll();
        },

        take(e) {
          if (e && e.clear) { this.entries = []; this.truncated = 0; dropAll(); return; }
          this.entries.push({ ...e, _id: ++seq, _open: false });
          if (this.entries.length > cap) { drop(this.entries.shift()._id); this.truncated++; }
          this._maybeScroll();
        },

        get filtered() {
          const lvl = this.filterLevel;
          const q = this.search.trim().toLowerCase();
          return this.entries.filter(e =>
            (!lvl || e.level === lvl) &&
            (!q || (e.msg || '').toLowerCase().includes(q)));
        },

        entryKind(e) {
          if (e.kind === 'table') return 'table';
          const a = e.args;
          if (Array.isArray(a) && a.length === 1 && a[0] !== null && typeof a[0] === 'object') return 'object';
          return 'text';
        },

        canExpand(e) { return this.entryKind(e) !== 'text'; },

        rowClass(e) {
          // Keep the message body at text-base-content for legibility across
          // both light and dark themes; the left border + faint tint carry the
          // level, and the level label (below) gets the semantic color. Tinting
          // the body text itself (e.g. text-warning) washed out on light themes.
          return e.level === 'error' ? 'border-error bg-error/10'
               : e.level === 'warn' ? 'border-warning bg-warning/10'
               : e.level === 'table' ? 'border-secondary bg-secondary/10'
               : 'border-base-300 bg-base-100';
        },

        preview(e) {
          const kind = this.entryKind(e);
          if (kind === 'object') return Array.isArray(e.args[0]) ? 'Array(' + e.args[0].length + ')' : (e.msg || '{…}');
          if (kind === 'table') return 'console.table — ' + (e.msg || '').slice(0, 80);
          return e.msg || '';
        },

        fmtTime(ts) { return new Date(ts).toTimeString().slice(0, 8); },

        toggle(e, host) {
          e._open = !e._open;
          if (e._open) this.draw(e, host);
        },

        async draw(e, host) {
          if (host.firstChild) return;
          drop(e._id);
          try { await (this.entryKind(e) === 'object' ? this.drawTree(host, e) : this.drawTable(host, e)); }
          catch (err) {
            const said = document.createElement('span');
            said.className = 'text-[10px] text-error';
            said.textContent = 'render failed: ' + ((err && err.message) || String(err));
            host.replaceChildren(said);
          }
        },

        // The reader, not the editor: kits/json-explorer.js, the native
        // themed tree, with its JSON view. Nothing here edits a logged value.
        async drawTree(host, e) {
          if (!window.JsonExplorer) await window.gh.load('kits/json-explorer.js');
          if (host.firstChild) return;   // drawn meanwhile
          const target = document.createElement('div');
          target.className = 'max-h-80 overflow-auto';
          host.append(target);
          drawn.set(e._id, window.JsonExplorer.mount(target, {
            data: e.args[0], name: 'console.json', fill: false,
            views: ['tree', 'raw'], filter: false,
          }));
        },

        async drawTable(host, e) {
          const cssId = '__dbgc-tabulator-css';
          if (!document.getElementById(cssId)) {
            const l = document.createElement('link');
            l.id = cssId; l.rel = 'stylesheet';
            l.href = GRID + 'css/tabulator_simple.min.css';
            document.head.appendChild(l);
          }
          const Tabulator = window.Tabulator || (await import(GRID + 'js/tabulator_esm.min.js')).TabulatorFull;
          if (host.firstChild) return;   // drawn meanwhile
          const { rows, keys } = this.tableRows(e);
          const cols = keys.map(k => ({ title: window.esc(k), field: k }));   // a title is drawn as HTML
          const target = document.createElement('div');
          target.className = 'text-xs';
          host.append(target);
          drawn.set(e._id, new Tabulator(target, { data: rows, columns: cols, nestedFieldSeparator: false, layout: 'fitDataFill', maxHeight: '300px' }));
        },
        // A row per entry of the list or object, headed by its index as the
        // browser's own table is, a plain value under `value`.
        tableRows(e) {
          if (!e.args) throw new Error('what was logged could not be copied');
          const [data, columns] = e.args;
          const rows = Object.entries(data || {}).map(([k, v]) =>
            (v !== null && typeof v === 'object') ? { '(index)': k, ...v } : { '(index)': k, value: v });
          return { rows, keys: columns ? ['(index)', ...columns] : [...new Set(rows.flatMap(r => Object.keys(r)))] };
        },

        clear() {
          if (window.consoleKit) console.clear();
          else this.take({ clear: true });
        },

        async copyAll() {
          const text = this.filtered.map(e => '[' + this.fmtTime(e.time) + '] ' + e.level.toUpperCase() + ': ' + (e.msg || '')).join('\n');
          let ok = false;
          try { if (!window.io) await window.gh.load('kits/io.js'); ok = !!await window.io.copy(text); }
          catch (e) { note(e, 'the console was not copied'); }
          this.copied = ok ? 'yes' : 'no';
          setTimeout(() => { this.copied = ''; }, ok ? 1500 : 4000);
        },

        _maybeScroll() {
          const s = this.$refs.scroll;
          if (!s) return;
          const atBottom = s.scrollHeight - s.scrollTop - s.clientHeight < 40;
          if (atBottom) this.$nextTick(() => { s.scrollTop = s.scrollHeight; });
        }
      };
    });
  };

  if (window.Alpine && window.Alpine.data) register();
  else document.addEventListener('alpine:init', register);
})();
