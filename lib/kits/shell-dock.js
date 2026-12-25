// kits/shell-dock.js: what goes into the dock and what it holds (window.ShellDock): a
// header tab, a tab of a view's own strip or a link dragged onto one of the two pads, and
// the docked frame, whose moves the address follows.
//
// Which view is docked, where and at what size is the page's, since the address says it
// (?dock=, setDock).
//
// A part of the shell (app/index.html, SHELL_PARTS, which says when it opens): its
// members become the shell's own, so `this` is the shell.
window.ShellDock = {
  seats: () => ({
    pads: `
      <!-- THE DOCK PADS (viewDragStart) show while a header tab or a link is dragged over the
           app: Dock beside at the right edge, Dock below just above the floor panel's
           targets. Beside needs sm, as the dock does (dockBeside). dropPads places them clear
           of the FAB's disc and ears, of the floor panel's targets and of each other. They
           stand above the FAB's layer, whose invisible hit area between the ears they may
           meet. -->
      <div x-show="dockZonesOn" x-cloak data-dock-zones class="pointer-events-none fixed inset-0 z-[2147482950]">
        <template x-for="z in dockPads" :key="z.at">
          <div :data-dock-zone="z.at" :style="z.style" :aria-label="z.label"
               class="pointer-events-auto absolute rounded-2xl border-2 flex flex-col items-center justify-center gap-1 transition-transform duration-75 motion-reduce:transition-none"
               :class="_dockZone === z.at ? 'border-solid border-primary bg-primary text-primary-content scale-110 shadow-[0_0_20px_var(--color-primary)]' : 'border-dashed border-primary bg-base-100 text-primary shadow-md'"
               @dragenter="if (_viewDrag || dragIsLink($event.dataTransfer)) { $event.preventDefault(); _dockZone = z.at }"
               @dragover="if (_viewDrag || dragIsLink($event.dataTransfer)) { $event.preventDefault(); _dockZone = z.at }"
               @dragleave="dockZoneLeave($event)" @drop="dockZoneDrop($event, z.at)">
            <i class="ph text-3xl leading-none pointer-events-none" :class="z.icon"></i>
            <span class="pointer-events-none text-xs font-medium leading-tight" x-text="z.label"></span>
          </div>
        </template>
      </div>`,
  }),
  members({ waitFor, viewKeyOf }) {
    return {
      _dockReplay: null,

      // Dragging a view into the dock. A header tab whose view can dock is draggable: it
      // carries the view's address as a link, for another window or app, and its key under
      // VIEW_DRAG, for this page. Two pads show while a tab or a link is over the app
      // (dockPads).
      // A pad takes only what can dock (dropDock). Any other link is left to the window's
      // drop (wireAppDrop). A tab dropped off the pads does nothing: the drop is taken
      // without acting, since the browser would otherwise navigate to it.
      VIEW_DRAG: 'application/x-web-tools-view',
      _dockZoneTop: 0,
      // The room the pads have, read at the start of a drag and again when the FAB's hint
      // changes: _dockVw and _dockVh, the window; _dockZoneTop, the header's foot;
      // _floorTop, the top of the floor panel's targets, or, for a link drag, of where the
      // panel would rise to (fab.js, floorRise); _fabKeep, the boxes the FAB's disc and
      // ears take (kits/fab-drop.js, dropKeeps), empty where no FAB shows.
      _fabKeep: [],
      _floorTop: 0,
      _dockVw: 0,
      _dockVh: 0,
      measureDropRoom(){
        const W = this._dockVw = window.innerWidth, H = this._dockVh = window.innerHeight;
        this._dockZoneTop = document.querySelector('header')?.offsetHeight || 0;
        this._fabKeep = [];
        this._floorTop = H;
        try {
          const f = this._fabData();
          const floor = document.querySelector('[data-fab-bottom]')?.getBoundingClientRect();
          const top = floor && floor.height ? Math.min(H, Math.round(floor.top)) : H;
          const vp = document.querySelector('[data-fab-bottom-viewport]')?.getBoundingClientRect();
          if (f?.bottom || !f?.linkDrop || this._viewDrag || this._ownViewDrag || !vp?.height) this._floorTop = top;
          else {
            f._bottomRead?.();
            this._floorTop = Math.min(top, Math.round(vp.bottom - vp.height * (f.bottomPct || 0) / 100));
          }
          const wrap = document.querySelector('[data-fab-wrap]');
          const r = wrap?.querySelector('[role=button]')?.getBoundingClientRect();
          if (!r || !r.width) return;
          const centred = !!f?.dropShift && !!f?.linkDrop && !f?.linkQuiet;
          const x = centred ? W / 2 : r.left + r.width / 2, y = centred ? H / 2 : r.top + r.height / 2;
          const reach = (Number(wrap.getAttribute('data-drop-reach')) || r.width / 2) + 12;
          const ks = f?.linkDrop && f?.dropKeeps || [{ l: -reach, t: -reach, r: reach, b: reach }];
          this._fabKeep = ks.map(k => ({ l: Math.round(x + k.l), t: Math.round(y + k.t), r: Math.round(x + k.r), b: Math.round(y + k.b) }));
        } catch (e) {}
      },
      get dockPads(){
        return this.dropPads({ W: this._dockVw || window.innerWidth, H: this._dockVh || window.innerHeight,
          top: this._dockZoneTop, floorTop: this._floorTop || (this._dockVh || window.innerHeight), keep: this._fabKeep });
      },
      // Where the pads sit, in px of the window (shell-intake.test.mjs). Each is 12px clear
      // of the window's edges, the header, the floor panel's targets, the other pad and the
      // FAB's boxes (keep). Below goes first, centered above the floor targets, else the
      // nearest clear place along that row, then up. Beside takes the right edge, nearest
      // its middle, and is left out under sm. A pad with no clear place is left out.
      PAD: { w: 112, h: 80 },
      dropPads({ W, H, top = 0, floorTop = H, keep = [] }){
        const pad = 12, gap = 12, step = 8, { w, h } = this.PAD;
        const lo = top + pad, hi = Math.min(H - pad, floorTop - gap);
        const placed = [];
        const clear = (l, t) => {
          const r = l + w, b = t + h;
          if (l < pad || r > W - pad || t < lo || b > hi) return false;
          return ![...(keep || []), ...placed].some(p => l < p.r + gap && r + gap > p.l && t < p.b + gap && b + gap > p.t);
        };
        const near = (c, min, max) => {
          const out = [];
          for (let d = 0; c - d >= min || c + d <= max; d += step) {
            if (c - d >= min) out.push(Math.round(c - d));
            if (d && c + d <= max) out.push(Math.round(c + d));
          }
          return out;
        };
        const out = [];
        const put = (at, icon, label, l, t) => {
          placed.push({ l, t, r: l + w, b: t + h });
          out.push({ at, icon, label, box: { l, t, r: l + w, b: t + h },
            style: `left:${l}px;top:${t}px;width:${w}px;height:${h}px` });
        };
        below: for (let t = hi - h; t >= lo; t -= step)
          for (const l of near((W - w) / 2, pad, W - pad - w))
            if (clear(l, t)) { put('below', 'ph-square-split-vertical', 'Dock below', l, t); break below; }
        if (W >= 640) {
          const l = W - pad - w;
          for (const t of near(Math.round((lo + hi - h) / 2), lo, hi - h))
            if (clear(l, t)) { put('side', 'ph-square-split-horizontal', 'Dock beside', l, t); break; }
        }
        return out;
      },
      dragIsView(dt){ return Array.from(dt?.types || []).includes(this.VIEW_DRAG); },
      viewDragStart(e, key){
        const dt = e.dataTransfer;
        if (!dt || !this.dockDefOf(key, '')) { e.preventDefault(); return; }
        const q = new URLSearchParams({ view: key });
        const use = new URLSearchParams(location.search).get('use');
        if (use) q.set('use', use);
        this._tabDrag = null;
        this._beginViewDrag(dt, key, new URL(location.pathname + '?' + q.toString(), location.href).href);
      },
      _beginViewDrag(dt, key, href){
        dt.setData(this.VIEW_DRAG, key);
        dt.setData('text/uri-list', href);
        dt.setData('text/plain', href);
        dt.effectAllowed = 'copyLink';
        this.measureDropRoom();
        // A tick late: a page that changes under the pointer inside dragstart can
        // cancel the drag in Chromium.
        this._ownViewDrag = true;
        setTimeout(() => { this._viewDrag = key; });
      },
      viewDragEnd(){
        this._ownViewDrag = false;
        this._tabDrag = null;
        this._viewDrag = '';
        this._dockZone = '';
        this._appDrag = 0;
        this._frameDrag = false;
        this._zoneDrag = false;
        this._dragLink = false;
      },
      dockZoneLeave(e){
        if (!e.currentTarget.contains(e.relatedTarget)) this._dockZone = '';
      },
      dockZoneDrop(e, at){
        this._dockZone = '';
        const d = this.dropDock(e.dataTransfer);
        if (!d) return;
        e.preventDefault();
        const before = this._dockSrc;
        this._dockReplay = d.replay || null;
        this.setDock(d.key, at, d.query);
        // The same frame already open: no load will come to run the replay.
        if (d.replay && this._dockSrc === before) {
          const w = document.querySelector('[data-dock-frame]')?.contentWindow;
          if (w) this._dockRunReplay(w);
        }
      },
      // What a drop docks, { key, query, replay }, or null. A tab of a view's own strip
      // docks the view as it stands and then replays the tab (tabDragStart); a header tab
      // docks its view bare; a link docks when it is this app's and names a view that can
      // dock with its keys. A link with a fragment does not: the frame's address has no
      // room for it.
      dropDock(dt){
        if (!dt) return null;
        if (this._tabDrag && this.dragIsView(dt)) return this._tabDrag;
        const own = this.dragIsView(dt) ? dt.getData(this.VIEW_DRAG) : '';
        if (own) return this.dockDefOf(own, '') ? { key: own, query: '' } : null;
        const r = this.droppedRoute(dt);
        if (r?.kind !== 'app' || !r.here) return null;
        let u;
        try { u = new URL(r.href, location.href); } catch { return null; }
        if (u.hash) return null;
        const key = viewKeyOf(u.searchParams.get('view') || ''), query = this._dockKeys(u.searchParams);
        return this.dockDefOf(key, query) ? { key, query } : null;
      },

      // A view's own tabs into the dock, wired once for every strip in <main>: a
      // role="tablist" marked data-slot="frame:tabs" or "frame:subtabs". What a tab sets is
      // not read from it: the dock opens the view as it stands and presses the same tab
      // there, found by its strip's place and its label. The frame then reports its address
      // (dockFrameMoved). A tab its view does not stamp docks too, but a reload does not
      // return to it.
      _tabDrag: null,
      tabDragStart(e, { tab, strip }){
        const key = this.view, query = this._dockKeys(location.search);
        if (!e.dataTransfer || !this.dockDefOf(key, query)) { e.preventDefault(); return; }
        this._tabDrag = { key, query, replay: { strip: this.tabStrips(document).indexOf(strip), label: this.tabLabel(tab) } };
        this._beginViewDrag(e.dataTransfer, key, location.href);
      },
      // Press the dragged tab in the docked frame, once its strip has rendered.
      async _dockRunReplay(w){
        const r = this._dockReplay;
        this._dockReplay = null;
        if (!r) return;
        const find = () => {
          try {
            const strips = this.tabStrips(w.document);
            for (const s of strips[r.strip] ? [strips[r.strip], ...strips] : strips) {
              const t = [...s.querySelectorAll('[role="tab"]')].find(t => t.getClientRects().length && this.tabLabel(t) === r.label);
              if (t) return t;
            }
          } catch {}
          return null;
        };
        let tab = null;
        await waitFor(() => !!(tab = find()), 15000, 100);
        if (tab && tab.getAttribute('aria-selected') !== 'true') tab.click();
      },
      // The docked frame loaded: follow its address from now on, and press a
      // pending tab. Same-origin, so the frame's history is reachable; the hook
      // sits on its History object, flagged there, so a reload hooks it once.
      dockFrameLoad(f){
        let w;
        try { w = f.contentWindow; void w.location.search; } catch { return; }
        const H = w.history, shell = this;
        if (!H.__dockHooked) {
          for (const m of ['pushState', 'replaceState']) {
            const orig = H[m];
            H[m] = function (...a) { const out = orig.apply(this, a); queueMicrotask(() => shell.dockFrameMoved(w)); return out; };
          }
          w.addEventListener('popstate', () => this.dockFrameMoved(w));
          H.__dockHooked = true;
        }
        this.dockFrameMoved(w);
        this._dockRunReplay(w);
      },
      // The frame moved: its view and keys become the dock's, without reloading
      // it, and the dock header names the tab now selected in its first strip
      // (Map's Overview row, not its second row).
      dockFrameMoved(w){
        if (!this.dockDef?.frame) return;
        let q;
        try { q = new URLSearchParams(w.location.search); } catch { return; }
        const key = viewKeyOf(q.get('view') || ''), query = this._dockKeys(q);
        if (this.DOCKS[key] || !this.dockDefOf(key, query)) return;
        if (key !== this.dock || query !== this.dockQuery) {
          this.dock = key;
          this.dockQuery = query;
          this._dockStamp();
        }
        clearTimeout(this._dockLabelT);
        this._dockLabelT = setTimeout(() => { this.dockTabLabel = this._frameTabLabel(w); }, 300);
      },
      _frameTabLabel(w){
        try {
          const strip = this.tabStrips(w.document)[0];
          const on = strip && [...strip.querySelectorAll('[role="tab"]')]
            .find(t => t.getAttribute('aria-selected') === 'true' && t.getClientRects().length);
          return on ? this.tabLabel(on) : '';
        } catch { return ''; }
      },
    };
  },
};
