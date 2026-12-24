// kits/fab-ring.js: the ring of circles a long press on the launcher opens (window.FabRing).
// Where each circle stands, how the ring grows under a held drag, what a page
// adds to it, and the moves its circles make that have no file of their own:
// the paste to the Stage, the page's header and its walkthroughs.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

// THE RADIAL'S GEOMETRY, kept out of the component so a node test can hold
// it without a browser (node/test/fab-radial.test.mjs). Angles are screen
// degrees: 0 points right, 90 down.
const radialOffset = (deg, r) => {
  const a = deg * Math.PI / 180;
  return { dx: Math.round(Math.cos(a) * r), dy: Math.round(Math.sin(a) * r) };
};
// THE FAN, the ring's shape in a walkthrough's dock: n circles spread
// evenly round a centre straight up (270) or, where the dock sits too near
// the top, straight down (90). Four span 120 degrees, 10 to 2 o'clock; more
// keep at least 34px between centres (a circle's 30 and a 4px gap), widening
// toward a half circle and then pushing the radius out.
const radialFan = (n, r = 56, half = 15, down = false) => {
  const mid = down ? 90 : 270;
  if (n <= 1) return { r, degs: [mid] };
  const gap = 2 * half + 4;
  const minStep = 2 * Math.asin(Math.min(1, gap / (2 * r))) * 180 / Math.PI;
  const step = Math.min(180 / (n - 1), Math.max(120 / (n - 1), minStep));
  const rr = Math.max(r, Math.ceil(gap / (2 * Math.sin(step * Math.PI / 360))));
  const from = mid - step * (n - 1) / 2;
  return { r: rr, degs: Array.from({ length: n }, (_, i) => from + step * i) };
};
// How far the launcher must step so every circle (30px, 6px clear of the
// window's edge) fits, given the disc's rect and the circles' offsets from
// its centre. Zero on an axis with room.
// An item may carry `l` and `r`, its reach left and right of its centre where
// that is more than `half` (a circle with its label beside it).
const radialFit = (rect, items, w, h, half = 15, gap = 6) => {
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
  const ys = items.map(i => i.dy);
  const lo = (v, m) => Math.max(0, m - v), hi = (v, m) => Math.min(0, m - v);
  const left = cx + Math.min(...items.map(i => i.dx - (i.l ?? half))), right = cx + Math.max(...items.map(i => i.dx + (i.r ?? half)));
  const top = cy + Math.min(...ys) - half, bottom = cy + Math.max(...ys) + half;
  const dx = Math.round(lo(left, gap) || hi(right, w - gap));
  const dy = Math.round(lo(top, gap) || hi(bottom, h - gap));
  return { dx, dy };
};
// THE RING GROWS UNDER A HELD DRAG (the owner, 2026-12-20: "if you do a long
// tap on it and you keep holding it down, that if you then proceed to drag up
// or down, it would have the effect of just increasing the size of those
// buttons"). `g` runs 0 to 1 over RING_TRAVEL px of travel up from the press
// and crosses two stages, growing linearly through both:
//   0  the ring as it was, circles 30px (g 0) growing to 44px (g 0.5)
//   1  labelled circles, 44px to 56px, in a curved column beside the disc
// The travel was 160px with a third stage, a grid in the middle of the page,
// until the owner's review of web-tools#2287: "The jump to center is janky
// and not needed ... it is too sensitive, should have slower movement ratio".
const RING_TRAVEL = 320;
const RING_STAGES = [0.5];
// Travel under RING_SLACK px is a thumb settling, not a drag (_ringDrag).
const RING_SLACK = 4;
const ringGrow = (g) => {
  g = Math.min(1, Math.max(0, +g || 0));
  const [a] = RING_STAGES;
  const stage = g < a ? 0 : 1;
  const half = stage === 0 ? 15 + 7 * g / a : 22 + 6 * (g - a) / (1 - a);
  return { g, stage, half: Math.round(half * 2) / 2 };
};
// The px of travel that would take g through its whole range, up and down,
// from a press at y in an h-tall window with the ring at g0: RING_TRAVEL,
// shortened where the window has less room than the rest of the travel
// needs, so the largest ring is reached RING_EDGE px from the window's top
// and the smallest as far from its bottom. The room is never taken as less
// than RING_ROOM px, so a press at the very edge does not jump the ring
// through its range on the slack alone.
const RING_EDGE = 4;
const RING_ROOM = 24;
const ringRate = (y, g0, h) => ({
  up: g0 < 1 ? Math.min(RING_TRAVEL, Math.max(RING_ROOM, y - RING_EDGE) / (1 - g0)) : RING_TRAVEL,
  down: g0 > 0 ? Math.min(RING_TRAVEL, Math.max(RING_ROOM, h - RING_EDGE - y) / g0) : RING_TRAVEL,
});
// The ring's arc for circles of a given half: from 180-t to 270+t degrees,
// t = asin((28 - half) / r), so the end circles meet the disc's bottom and
// right edges, and the radius pushed out from 56 until neighbours keep 4px
// apart. At half 15 it is the ring's original arc on 56.
const ringArc = (half = 15, r0 = 56) => {
  const t = r => Math.asin(Math.max(0, Math.min(1, (28 - half) / r))) * 180 / Math.PI;
  let r = r0, step = (90 + 2 * t(r)) / 3;
  for (let k = 0; k < 8; k++) {
    const need = Math.ceil((2 * half + 4) / (2 * Math.sin(step * Math.PI / 360)));
    if (need <= r) break;
    r = need; step = (90 + 2 * t(r)) / 3;
  }
  return { r, from: 180 - t(r), step };
};
// A label's width in px at the ring's text-xs, estimated so the fit can make
// room for it before it is drawn; the chip truncates past RING_LABEL_MAX.
const RING_LABEL_MAX = 176;
const ringLabelW = (s) => Math.min(RING_LABEL_MAX, Math.ceil(String(s || '').length * 6.5) + 18);
// Stage 1: n circles in a column beside the disc, in reading order from the
// top, bowed outward in the middle. The column rises from the disc's bottom
// edge, or with `down` falls from its top edge; it stands left of the disc,
// or with `right` right of it. Each centre keeps 2*half + 10 from the next,
// so a label beside each circle meets none of the others.
const ringColumn = (n, half, { right = false, down = false } = {}) => {
  const pitch = 2 * half + 10, base = 28 + 10 + half, sx = right ? 1 : -1;
  return Array.from({ length: n }, (_, i) => {
    const k = down ? i : n - 1 - i;
    const bow = n > 2 ? Math.round(14 * Math.sin(Math.PI * k / (n - 1))) : 0;
    const dy = down ? -(28 - half) + k * pitch : (28 - half) - k * pitch;
    return { dx: sx * (base + bow), dy: Math.round(dy) };
  });
};

window.FabRing = {
  // The ring's geometry, for node/test.
  radialOffset, radialFan, radialFit, ringGrow, ringArc, ringColumn,
  ringLabelW, ringRate, RING_TRAVEL, RING_STAGES, RING_SLACK, RING_EDGE,
  RING_ROOM, RING_LABEL_MAX,
  seats: () => ({ ring: `
          <!-- THE RADIAL, what a long press opens: small circles round the disc,
               each pointing where its surface appears (openRadial says why
               each sits where it does). They bloom out from the disc's centre
               and carry their state: a pressed circle is a surface already
               up. Their pointer events are stopped so a tap on one neither
               drags the launcher nor counts as a tap on the disc. -->
          <div x-show="radial" x-cloak data-fab-radial role="menu" aria-label="Open from the launcher"
               @pointerdown.stop @pointerup.stop @pointermove.stop @touchstart.stop
               @click.outside="radialOutside()"
               @keydown.escape.stop="closeRadial(); $root.querySelector('[data-fab-wrap] [role=button]')?.focus()"
               class="absolute left-1/2 top-1/2 size-0 z-10">
            <template x-for="r in radialItems" :key="r.key">
              <button type="button" role="menuitem" @click="runRadial(r)"
                      :aria-label="r.label" :data-title-tip="r.label" :data-fab-radial-item="r.key"
                      :aria-pressed="r.pressed ? 'true' : 'false'" :style="radialStyle(r)"
                      class="absolute border shadow-md flex items-center transition-[transform,opacity,width,height,left,top] duration-[130ms] ease-out motion-reduce:transition-none before:absolute before:-inset-1 before:content-['']"
                      :class="'rounded-full justify-center '  + (offRef
                        ? (r.pressed ? 'bg-[color-mix(in_oklab,var(--color-warning)_55%,var(--color-base-100))] text-[color-mix(in_oklab,var(--color-warning)_30%,var(--color-base-content))] border-warning'
                                     : 'bg-[color-mix(in_oklab,var(--color-warning)_22%,var(--color-base-100))] text-[color-mix(in_oklab,var(--color-warning)_72%,var(--color-base-content))] border-warning/70 hover:bg-[color-mix(in_oklab,var(--color-warning)_30%,var(--color-base-100))]')
                        : (r.pressed ? 'bg-primary text-primary-content border-primary' : 'bg-base-100 text-primary border-primary/40 hover:bg-base-200'))">
                <i class="ph shrink-0" :class="r.icon" :style="'font-size:' + Math.round(ringHalf * 1.07) + 'px'"></i>
                <!-- Grown to stage 1, a label beside each circle, on the side
                     away from the disc (ringGrow). -->
                <span x-show="ringStage === 1" x-text="r.label" data-fab-radial-label
                      class="absolute top-1/2 -translate-y-1/2 max-w-[176px] truncate whitespace-nowrap rounded-full border border-base-300 bg-base-100 px-2 py-0.5 text-xs text-base-content shadow"
                      :class="ringRight ? 'left-full ml-2' : 'right-full mr-2'"></span>
              </button>
            </template>
          </div>
          <!-- THE HEADER SWITCH, which the long press was from 2026-12-10
               until 2026-12-18, is a circle on the ring now (radialItems,
               key 'header'), shown only where the page declares a header
               toggle. -->`,
    walks: `
          <!-- THE WALKTHROUGH CHOICE, which the ring's walkthrough circle
               opens when the page declares more than one (runWalkCircle).
               It grows out of the launcher's corner, one row per
               walkthrough, and a tap outside it puts it away. -->
          <div x-show="walkChoice" x-cloak data-fab-walk-choice role="menu" aria-label="Walkthroughs"
               x-transition:enter.opacity.origin.bottom.right.scale.85.duration.180ms
               x-transition:leave.opacity.origin.bottom.right.scale.95.duration.110ms
               @pointerdown.stop @pointerup.stop @pointermove.stop
               @click.outside="walkChoiceOutside()" @keydown.escape.stop="walkChoice = false"
               :class="menuLeft ? 'left-0' : 'right-0'"
               class="absolute z-10 bottom-full mb-2 w-56 rounded-box border border-base-300 bg-base-100 shadow-2xl overflow-hidden">
            <template x-for="w in pageWalks" :key="w">
              <button type="button" role="menuitem" @click="walkChoice = false; startWalk(w)" data-fab-walk
                      class="w-full flex items-center gap-2.5 px-3 py-2.5 text-left hover:bg-base-200 border-t border-base-200 first:border-t-0"
                      :data-title-tip="'Walk through: ' + w">
                <i class="ph ph-footprints text-[17px] text-primary"></i>
                <span class="text-sm font-semibold truncate" x-text="w"></span>
              </button>
            </template>
          </div>` }),
  members() {
    return {
      // THE HEADER SWITCH. The header belongs to the page, which says so
      // through its toggles contract: the entry keyed 'header', { on, set },
      // the same one the drawer's Render tab renders. Read by the narrow
      // scan readPageMenu uses, since detect() runs only when the drawer
      // opens. A page that declares no header toggle gets no circle.
      toggleHeader() {
        const t = this._headerToggle();
        if (!t) return false;
        try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) {}
        try { t.set(!t.on); } catch (e) { return false; }
        return true;
      },
      _headerToggle() {
        let found = null;
        this._scanPage((data) => {
          if (found) return;
          const list = Array.isArray(data?.toggles) ? data.toggles : [];
          const t = list.find(x => x && x.key === 'header' && typeof x.set === 'function');
          if (t) found = t;
        });
        return found;
      },
      async startWalk(name) {
        const steps = this._declaredWalks()[name];
        if (!Array.isArray(steps)) return;
        this.open = false;
        const look = await this._lookIn(this._subjectWin());
        if (look?.start) look.start(steps);
        else this.outMsg = 'The look kit could not be loaded into this page';
      },
      // Each mounted component's own data, the subject's first, then the
      // shell's, the launcher's own subtree and an inline subject's skipped
      // on the shell side. A component whose getters throw is passed over.
      _scanPage(fn) {
        const surface = this._subjectSurface();
        const scan = (doc, A, side) => {
          const nodes = [...(doc.matches?.('[x-data]') ? [doc] : []), ...doc.querySelectorAll('[x-data]')];
          nodes.forEach(el => {
            if (side === 'shell' && this.$root.contains(el)) return;
            if (side === 'shell' && surface?.inline && surface.root.contains(el)) return;
            try { fn(el._x_dataStack?.[0] || A.$data(el), side); } catch (err) {}
          });
        };
        if (surface) {
          try {
            const { win, doc } = surface;
            if (win.Alpine) scan(surface.inline ? surface.root : doc, win.Alpine, 'subject');
          } catch (e) {}
        }
        scan(document, Alpine, 'shell');
      },
      // WHAT THE PAGE PUTS ON THE RING. The third opt-in contract, beside
      // `actions` (verbs surfaced in the drawer's take grid) and `toggles`
      // (state on the Render tab's bar): `menu`, rows of { label, icon, run }
      // plus an optional `title` and `buttons`, of which the ones carrying
      // place: 'radial' become circles (radialItems).
      //
      // Read here rather than off this.groups, because groups is detect()'s
      // output and detect() only runs when the DRAWER opens; the ring and the
      // long press come first. This scan (_scanPage) is the narrow half of
      // detect's: the x-data elements and one property off each, no
      // highlighting, no script registry, no instance ids. Cheap enough to
      // redo on every gesture, which also keeps it honest on a page whose
      // components mount late.
      //
      // Same aim as detect: inside a readable #gh= toss the subject's rows lead,
      // since the subject is the page the reader is looking at. A #gz= sandbox
      // is opaque and contributes nothing, which is the ordinary silent case
      // rather than an error.
      // The rows a page places on the ring: `menu` entries carrying
      // place: 'radial'. Rows without it had the long-press menu, which is
      // gone, so they are read and left unshown.
      readPageMenu() {
        const rows = [];
        this._scanPage((data, side) => {
          const list = Array.isArray(data?.menu) ? data.menu : [];
          for (const m of list) if (m && m.label) rows.push({ ...m, side });
        });
        this.pageMenu = rows;
      },

      // Run a contributed row. The menu is already closed by the time this is
      // called (the click handler closes it first), so a row that opens
      // something of its own is not fighting a menu still painting over it.
      // A rejected promise is reported the way a failed action is, rather than
      // reaching the console as an unhandled rejection nobody sees on a phone.
      runMenuRow(m) {
        if (!m || typeof m.run !== 'function') return;
        try {
          const r = m.run();
          if (r && typeof r.catch === 'function') r.catch(e => { this.outError = (e && e.message) || String(e); });
        } catch (e) {
          this.outError = (e && e.message) || String(e);
        }
      },

      // ── The paste row ────────────────────────────────────────────────────
      //
      // Two endings, and which one runs is decided by the DOCUMENT rather than
      // by anything the page declares. A document that can SHOW the stage takes
      // its own paste and stays put; every other one parks the paste and leaves
      // for the app. The test for the first is a mounted component exposing
      // pasteAnywhere, which is the app's own method and is as good as a
      // declaration: a page that can take a paste to a Stage it is rendering
      // has one, and nothing else does. Read off each element's OWN scope for
      // the reason readPageMenu is (Alpine's $data answers the merged stack, so
      // every component nested inside the shell would claim the shell's method).
      _stageHost() {
        for (const el of document.querySelectorAll('[x-data]')) {
          if (this.$root.contains(el)) continue;
          try {
            const data = el._x_dataStack?.[0] || Alpine.$data(el);
            if (data && typeof data.pasteAnywhere === 'function') return data;
          } catch (err) {}
        }
        return null;
      },

      // NOTHING IS AWAITED BEFORE THE CLIPBOARD READ. io.pasteItems() is the
      // first thing this touches, so the read rides the tap that asked for it;
      // the kit load happened on the press, and a tap fast enough to beat it
      // is told so rather than failing as a clipboard problem.
      //
      // The report is the other half of running off the app. A toast is
      // invisible here (only the app renders the toast container) and the
      // menu has closed by the time this runs, so a failure opens the drawer on
      // the Render tab, where outError is already the line every take reports
      // on. Success needs no report: the navigation is the feedback.
      pasteToStage() {
        // Nothing here rejects. The row is wired straight to the markup rather
        // than through runMenuRow (which is for contributed rows and carries
        // its own catch), so a rejection would reach nobody as an unhandled
        // one; every ending reports through the drawer instead.
        // The host's method is called SYNCHRONOUSLY, not through a promise
        // chain: it reads the clipboard on the far side and that read has to
        // ride this tap's user activation, so nothing may sit in front of it,
        // a microtask included.
        const host = this._stageHost();
        if (host) {
          try {
            return Promise.resolve(host.pasteAnywhere())
              .catch(e => this._reportInDrawer((e && e.message) || String(e)));
          } catch (e) {
            this._reportInDrawer((e && e.message) || String(e));
            return Promise.resolve();
          }
        }
        if (!window.io?.pasteItems) {
          this._reportInDrawer('the clipboard kit is still loading; tap Paste again');
          return Promise.resolve();
        }
        return window.io.pasteItems().then(async (flavors) => {
          if (!flavors || !flavors.length) throw new Error('Nothing came off the clipboard');
          if (!window.StageHandoff) {
            const ok = await this._selfLoad('kits/stage-handoff.js', () => !!window.StageHandoff);
            if (!ok) throw new Error('the handoff kit is unavailable (kits/stage-handoff.js failed to load)');
          }
          await window.StageHandoff.put(flavors);
          this._go(this.appBase + '?view=stage');
        }).catch((e) => {
          this._reportInDrawer((e && e.message) || String(e));
        });
      },
      // ── THE RADIAL: what a long press opens ──────────────────────────────
      //
      // A LONG PRESS (or a right-click) opens a ring of small circles round
      // the disc, each a place the launcher can take the reader (the owner,
      // 2026-12-06: "an array of little circles coming up around it for
      // options"). From 2026-12-06 a single tap opened it and a double tap
      // the sidebar; since 2026-12-18 a tap opens the sidebar at once, as it
      // did before the ring, and the long press opens the ring. The
      // directions follow the owner's sketch, so the
      // circles open into the quarter above and to the left of the disc, the
      // way into the page from its corner: the floor panel at the bottom
      // end, Paste and Note between, and the arrow pad at the top end (owner,
      // 2026-12-08 20:42Z), evenly spaced (owner, 2026-12-07: "focused top
      // and left", so the launcher can sit farther into the corner). A tap
      // on the disc, a tap anywhere else, or Escape puts the ring away.
      //
      // IN A WALKTHROUGH'S DOCK THE RING IS A FAN (the owner, 2026-12-18:
      // "the button ring should appear above the FAB at like 10 o'clock, 12
      // o'clock and 2 o'clock-ish"), centred straight up over the dock bar,
      // and the arrow pad's circle gives way to an X that ends the
      // walkthrough ("the walkthrough already gives the left and right arrow
      // by its nature"). The X ends it as a drag out of the dock does
      // (_endWalk), and the launcher then goes back where it stood before the
      // walkthrough, as on any other end. radialFan says where each sits.
      //
      // THE DOINK IS RETIRED (the owner, 2026-12-09, inquiry
      // floor-footer-xquzyv). A drag into a band along the bottom or right
      // edge toggled the floor panel or the sidebar; the floor panel's header
      // now stands as the app's footer and opens the panel on a tap, and the
      // tap reaches the sidebar, so a drag only moves the launcher,
      // tucks it in the bottom-right corner or raises the pad in the
      // bottom-left one.
      //
      // THE RING HOLDS FOUR since 2026-12-07, when the owner trimmed it:
      // "Don't need the hide option, don't need the open side bar option,
      // don't need the docking options (either of them). Keep the others."
      // The sidebar is the tap, hiding is a drag into the corner, and
      // docking left the launcher altogether on 2026-12-08: a view docks by a
      // drag onto the app's dock zones, or by its ?dock= address.
      //
      // THE FLOOR PANEL'S CIRCLE IS A SWITCH: it opens the panel on the view
      // shown last (openPanel, New when none) and puts an open panel away, and
      // shows pressed while the panel is up. The probe left the ring on
      // 2026-12-08 and stays on the panel's footer (FLOOR_TOOLS).
      //
      // A PAGE MAY ADD CIRCLES. A contributed menu row carrying
      // `place: 'radial'` joins the ring, one circle per button where it has
      // buttons (a verb's variants, such as beside and below), else one for
      // the row. They continue the ring below the floor panel's circle, after
      // the header circle where the page declares a header toggle and the
      // walkthrough circle where it declares walkthroughs.
      //
      // THE LAUNCHER STEPS IN TO MAKE ROOM where it has to. At its home
      // (HOME, 24px off the corner) the ring fits as it stands; a disc
      // dragged nearer an edge has no room on that side, so opening the ring
      // there slides the disc in until every circle fits the window, the way raising the
      // arrow pad does (padNudge), and closing the ring slides it back unless
      // a drag has moved it since.
      radialBloom: false,
      _radialFrom: null,
      // THE RING'S SIZE (owner, 2026-12-07: "the one with the circles", a
      // ring of smaller circles, closer and spread wider). A circle is 30px
      // (RADIAL_HALF 15) on a radius of 56. The four built-in circles spread
      // evenly from 180-t to 270+t degrees, where t = asin((28 - 15) / 56):
      // the disc's half less a circle's half, over the radius. That puts the
      // first circle (the floor panel's) flush with the disc's bottom and the
      // pad's flush with its right, so the ring reads as one piece with the
      // disc. The ring's four, in order from the bottom end, follow the owner
      // (2026-12-08 20:42Z): "one for the floor panel, one for notes, one for
      // the control pad, one for paste. I think paste and notes could be the
      // center two. Floor panel would be bottom and control pad would be top.
      // We have Probe but we'd remove that one." An earlier reading the same
      // day had taken the floor panel and Peek off the ring; Peek stays on
      // the panel's footer, beside the probe.
      RADIAL_R: 56,
      RADIAL_HALF: 15,
      get radialArc() { return ringArc(this.ringHalf, this.RADIAL_R); },
      ringRight: false,
      ringDown: false,
      RING_KEY: 'fab:ring',
      get ringNow() { return ringGrow(this.ringG); },
      get ringHalf() { return this.ringNow.half; },
      get ringStage() { return this.ringNow.stage; },
      _ringSaved() {
        try { const v = parseFloat(localStorage.getItem(this.RING_KEY)); return v > 0 && v <= 1 ? v : 0; } catch (e) { return 0; }
      },
      _ringSave(g) {
        try { if (g > 0) localStorage.setItem(this.RING_KEY, String(Math.round(g * 1000) / 1000)); else localStorage.removeItem(this.RING_KEY); } catch (e) {}
      },
      _radialBuiltin() {
        return [
          { key: 'floor', label: this.bottom ? 'Put the floor panel away' : 'Floor panel', icon: 'ph-square-half-bottom', deg: this.radialArc.from,
            pressed: !!this.bottom, run: () => this.bottom ? this.closeFloor() : this.openPanel() },
          { key: 'paste', label: 'Paste to the Stage', icon: 'ph-clipboard-text', deg: this.radialArc.from + this.radialArc.step, run: () => this.pasteToStage() },
          { key: 'note', label: 'Write a page note', icon: 'ph-note-pencil', deg: this.radialArc.from + 2 * this.radialArc.step,
            pressed: this.bottom === 'notes', run: () => this.openNotes() },
          { key: 'pad', label: this.padOn ? 'Arrow pad off' : 'Arrow pad', icon: 'ph-arrows-out-cardinal', deg: this.radialArc.from + 3 * this.radialArc.step,
            pressed: this.padOn, run: () => this.padOn ? this.lowerPad() : this.raisePad() },
        ];
      },
      get radialItems() {
        const fan = this.docked;
        const out = this._radialBuiltin();
        // In the dock the arrow pad's circle is the walkthrough's X.
        if (fan) out[3] = { key: 'exit', label: 'End the walkthrough', icon: 'ph-x', run: () => this._endWalk() };
        const extra = [];
        // THE HEADER CIRCLE, only where the page declares a header toggle
        // (toggleHeader). Its state is read as the ring opens (radialHeader).
        if (this.radialHeader !== null) extra.push({
          key: 'header', label: this.radialHeader ? 'Hide the header' : 'Show the header',
          icon: this.radialHeader ? 'ph-corners-out' : 'ph-corners-in', run: () => this.toggleHeader(),
        });
        // THE WALKTHROUGH CIRCLE, only where the page declares walkthroughs:
        // one starts at once, several open a choice (runWalkCircle).
        if (this.pageWalks.length) extra.push({
          label: this.pageWalks.length > 1 ? 'Walkthroughs' : 'Walkthrough: ' + this.pageWalks[0],
          icon: 'ph-footprints', key: 'walk', run: () => this.runWalkCircle(),
        });
        for (const m of this.pageMenu) {
          if (m.place !== 'radial') continue;
          extra.push(...(m.buttons && m.buttons.length ? m.buttons : [m]));
        }
        // The page's circles continue the ring below the first circle's, at the
        // ring's own step.
        extra.forEach((b, i) => out.push({
          key: b.key || 'page:' + b.label, label: b.title || b.label, icon: b.icon || 'ph-dot-outline',
          deg: this.radialArc.from - this.radialArc.step * (i + 1), pressed: !!b.pressed,
          ...(b.key === 'walk' || b.key === 'header' ? { run: b.run } : { row: b }),
        }));
        const { stage, half } = this.ringNow, d = 2 * half;
        if (stage) {
          // Grown past the ring, the items read top to bottom: the pad's
          // circle (or the X) first, then Note, Paste, the floor panel and the
          // extras, the ring's order from its top end.
          const order = [out[3], out[2], out[1], out[0], ...out.slice(4)];
          const right = this.ringRight;
          const at = ringColumn(order.length, half, { right, down: fan ? this.radialFanDown : this.ringDown });
          return order.map((r, i) => {
            const reach = half + 8 + ringLabelW(r.label);
            return { ...r, ...at[i], w: d, h: d, l: right ? half : reach, r: right ? reach : half };
          });
        }
        if (!fan) return out.map(r => ({ ...r, ...radialOffset(r.deg, this.radialArc.r), w: d, h: d }));
        // The fan keeps the ring's order, read left to right: the extras
        // (which follow the floor panel's circle round the ring) at the left
        // end, then floor, Paste, Note and the X at the right end where the
        // pad stood.
        const order = [...out.slice(4).reverse(), ...out.slice(0, 4)];
        const f = radialFan(order.length, this.RADIAL_R, half, this.radialFanDown);
        return order.map((r, i) => ({ ...r, deg: f.degs[i], ...radialOffset(f.degs[i], f.r), w: d, h: d }));
      },
      radialStyle(r) {
        const k = this.radialBloom ? 1 : 0.3, sh = this.radialShift;
        const w = r.w || 30, h = r.h || 30;
        return `left:${-w / 2}px;top:${-h / 2}px;width:${w}px;height:${h}px;transform:translate(${Math.round(r.dx * k + sh.dx)}px,${Math.round(r.dy * k + sh.dy)}px) scale(${this.radialBloom ? 1 : 0.5});opacity:${this.radialBloom ? 1 : 0}`;
      },
      // Whether the page declares a header toggle, and its state, read as
      // the ring opens: null for none, else whether the header shows.
      radialHeader: null,
      // THE FAN'S ROOM. The docked launcher cannot step in the way the ring's
      // does (radialFit), since the dock holds it, so the circles shift
      // instead: up off the dock bar so none sits on it (_fanLift), sideways
      // by radialFit's measure where the dock sits near a side, and the fan
      // opens downward where the dock is dragged so near the top that an
      // upward fan would leave the window.
      radialShift: { dx: 0, dy: 0 },
      radialFanDown: false,
      // How far the fan moves off the disc so its nearest circles clear the
      // dock bar by 6px (the dock's last measured box, _lastDock): up for an
      // upward fan, down for a downward one, zero with no dock measured.
      _fanLift(r) {
        const dock = this._lastDock;
        if (!dock) return 0;
        const cy = r.top + r.height / 2, ys = this.radialItems.map(i => i.dy), h = this.ringHalf;
        return this.radialFanDown
          ? Math.max(0, Math.round(dock.top + dock.height + 6 - (cy + Math.min(...ys) - h)))
          : Math.min(0, Math.round(dock.top - 6 - (cy + Math.max(...ys) + h)));
      },
      openRadial() {
        this._radialHeld = null;
        this.walkChoice = false;
        this.readPageMenu();
        this.readPageWalks();
        // The Paste circle reads the clipboard on its own tap, so the two
        // small kits it needs load now, while the ring blooms.
        this._warmPaste();
        const ht = this._headerToggle();
        this.radialHeader = ht ? !!ht.on : null;
        this.radialShift = { dx: 0, dy: 0 };
        this.radialFanDown = false;
        this.probeArmed = this.probeOn;
        this.ringG = this._ringSaved();
        this._ringFrom = null;
        this._ringMoved = false;
        this.radial = true;
        this.radialBloom = false;
        this._radialAt = Date.now();
        this._radialFrom = null;
        const r = this._wrapRect();
        this._ringBase = r && r.width ? { rect: { left: r.left, top: r.top, width: r.width, height: r.height }, x: this.x, y: this.y } : null;
        if (r && r.width) {
          this.ringRight = r.left + r.width / 2 < window.innerWidth / 2;
          this.ringDown = r.top + r.height / 2 < window.innerHeight / 2;
        }
        this._ringPlace();
        // THE BLOOM starts as soon as the ring is drawn: once Alpine has shown
        // it, reading a layout value makes the browser settle the circles at
        // their start (scale 0.3 at the disc), so setting radialBloom then
        // runs the transition. Until 2026-12-08 it waited two animation
        // frames and ran for 200ms; the owner asked for it "just a touch
        // quicker", so it starts a frame or two sooner and runs 130ms.
        this.$nextTick(() => {
          if (!this.radial) return;
          void this.$root.querySelector('[data-fab-radial]')?.offsetWidth;
          this.radialBloom = true;
        });
        try { if (navigator.vibrate) navigator.vibrate(6); } catch (e) {}
      },
      // WHERE THE RING STANDS, at opening and again as a held drag grows it.
      // In the dock the items shift (radialShift); elsewhere the launcher
      // steps in from where it stood as the ring opened (_ringBase) until
      // every item fits, and steps back as far as a smaller ring allows.
      _ringBase: null,
      _ringPlace() {
        const b = this._ringBase;
        if (!b) return;
        const r = b.rect, W = window.innerWidth, H = window.innerHeight, h = this.ringHalf;
        if (this.docked) {
          // Up first, lifted clear of the dock bar; down only where the
          // lifted fan would leave the top of the window.
          this.radialFanDown = false;
          const lift = () => this._fanLift(r);
          let dy = lift();
          const top = Math.min(...this.radialItems.map(i => i.dy)) + dy;
          if (r.top + r.height / 2 + top - h < 6) { this.radialFanDown = true; dy = lift(); }
          const fit = radialFit(r, this.radialItems, W, H, h);
          this.radialShift = { dx: fit.dx, dy };
        } else if (!this.tuckNow) {
          // The circles keep clear of what stands along the window's foot:
          // the standing footer, or the open floor panel (launchLift), so
          // the lowest circle never covers the footer's pills.
          const fit = radialFit(r, this.radialItems, W, H - this.launchLift, h);
          const to = { x: b.x + fit.dx, y: b.y + fit.dy };
          this._radialFrom = fit.dx || fit.dy ? { x: b.x, y: b.y, to } : null;
          if (to.x !== this.x || to.y !== this.y) this._slide(to.x, to.y);
        }
      },
      // THE HELD DRAG (onMove, once the long press has fired): travel up from
      // the press grows the ring, travel back down shrinks it, never below
      // where it opened at g 0, at ringRate's px for the whole range. Under
      // RING_SLACK px a thumb settling on the glass changes nothing and a
      // release there is the plain long press. A stage crossed gives a tick where the platform has
      // navigator.vibrate (Android; iPhone has no route, docs/ios-haptics.md).
      _ringDrag(e) {
        const f = this._ringFrom;
        if (!f || !this.radial) return;
        const up = f.y - e.clientY;
        if (!this._ringMoved && Math.abs(up) < RING_SLACK) return;
        this._ringMoved = true;
        const rate = f.rate || (f.rate = ringRate(f.y, f.g, window.innerHeight));
        const g = Math.min(1, Math.max(0, f.g + up / (up > 0 ? rate.up : rate.down)));
        if (g === this.ringG) return;
        const was = this.ringStage;
        this.ringG = g;
        if (this.ringStage !== was) { try { if (navigator.vibrate) navigator.vibrate(6); } catch (err) {} }
        this._ringPlace();
      },
      // `back` false leaves the launcher where it stands: a drag that began
      // on the ring's launcher owns its place from then on.
      closeRadial(back = true) {
        if (!this.radial) return;
        this.radial = false;
        this.radialBloom = false;
        const f = this._radialFrom;
        this._radialFrom = null;
        if (back && f && this.x === f.to.x && this.y === f.to.y) this._slide(f.x, f.y);
      },
      // THE RING RECEDES FOR A LINK DRAG (the owner, 2026-12-08 20:50Z): "if
      // it has the circle of icons out, but we then drag something over the
      // page, and so the fab runs center, the circle of icons should recede
      // so they don't interfere with the drop options. They can come back I
      // suppose when the fab goes back to the corner." At the drag's start
      // the ring folds in by its own close, the launcher left where it stands
      // so the glide to the centre starts from there. When the drag ends, the
      // ring comes back once the launcher has glided home (RADIAL_RETURN_MS,
      // past _glideDrop's 320), unless the reader opened or closed something
      // meanwhile or the drop opened something: a drop on one of the
      // launcher's targets (dropAim set as the drag ended, the only place
      // the app takes a link), the reception card, a surface, or another
      // address. A ring that stays away slides the
      // launcher back from where the ring had stepped it in.
      _radialHeld: null,
      RADIAL_RETURN_MS: 360,
      _radialRecede() {
        if (!this.radial) return;
        const from = this._radialFrom;
        this.closeRadial(false);
        this._radialHeld = { from, bottom: this.bottom, open: this.open, href: location.href };
      },
      _radialReturn(dropped = false) {
        const held = this._radialHeld;
        if (!held) return;
        if (dropped) held.dropped = true;
        clearTimeout(this._radialReturnT);
        this._radialReturnT = setTimeout(() => {
          if (this._radialHeld !== held) return;
          this._radialHeld = null;
          const quiet = !held.dropped && !this.linkDrop && !this.radial && !this.dropCard && !this.walkChoice
            && this.bottom === held.bottom && this.open === held.open && location.href === held.href;
          if (quiet) {
            this.openRadial();
            if (held.from && !this._radialFrom) this._radialFrom = held.from;
          } else if (held.from && this.x === held.from.to.x && this.y === held.from.to.y) this._slide(held.from.x, held.from.y);
        }, this.RADIAL_RETURN_MS);
      },
      // The click that ends the tap which opened the ring lands outside it,
      // as the walkthrough choice's does; it is not a dismissal.
      radialOutside() {
        if (Date.now() - this._radialAt < 400) return;
        this.closeRadial();
      },
      runRadial(r) {
        // Close first and slide back, so a circle that moves the launcher
        // itself (Hide, the pad) starts from where the reader left it.
        this.closeRadial();
        if (r.row) return this.runMenuRow(r.row);
        r.run();
      },
      runWalkCircle() {
        if (this.pageWalks.length === 1) return this.startWalk(this.pageWalks[0]);
        if (!this.pageWalks.length) return;
        this.walkChoice = true;
        this._walkChoiceAt = Date.now();
      },
      walkChoiceOutside() {
        if (Date.now() - this._walkChoiceAt < 400) return;
        this.walkChoice = false;
      },
    };
  },
};
