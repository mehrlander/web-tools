// kits/fab-dock.js: the launcher standing in a walkthrough's dock (window.FabDock).
// It follows the slot kits/look.js keeps between the dock's arrows, grows into
// the dock when a walkthrough starts and back out when it ends.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

window.FabDock = {
  seats: () => ({ ghost: `
        <!-- THE FAB GROWING INTO A WALKTHROUGH'S DOCK, and back: an outline in
             the launcher's own edge and face, carried from the disc's box to
             the dock's and back again (_morph), over the look kit's layer and
             under the launcher's glyph. Drawn only while it moves. -->
        <div x-show="ghost" x-cloak data-fab-ghost
             class="fixed pointer-events-none border-[1.5px] z-[2147483050]"
             :class="ghostGo ? 'transition-[left,top,width,height,border-radius,background-color] duration-300 ease-in-out' : ''"
             :style="ghostStyle"></div>` }),
  members() {
    return {
      // Where the launcher's box stands to centre its glyph on the slot, in
      // this window's coordinates (a toss frame's offset added). Docked, the
      // box is 40px, so its edge stays off the dock's arrows either side of a
      // 32px slot.
      _frameOffset(doc) {
        if (doc === document || !window.__tossFrame) return { x: 0, y: 0 };
        const f = window.__tossFrame.getBoundingClientRect();
        return { x: f.left, y: f.top };
      },
      // THE LOOPS BELOW RUN EVERY FRAME while a walkthrough is open, so the
      // elements they read are kept per document and searched for again
      // only once the kept one has left the page. A search of the whole
      // document every frame was most of an open walkthrough's idle cost
      // (inquiry app-loading-gs1bxg, 2026-12-22).
      _lookEls: null,
      _lookEl(doc, sel) {
        if (!doc) return null;
        if (!this._lookEls) this._lookEls = new WeakMap();
        let m = this._lookEls.get(doc);
        if (!m) this._lookEls.set(doc, m = {});
        const kept = m[sel];
        if (kept && kept.isConnected && kept.ownerDocument === doc) return kept;
        return (m[sel] = doc.querySelector(sel));
      },
      _slotRect(doc) {
        const slot = this._lookEl(doc, '[data-look-fab-slot]');
        if (!slot) return null;
        const r = slot.getBoundingClientRect(), o = this._frameOffset(doc);
        return { left: Math.round(r.left + o.x + (r.width || 40) / 2 - 20), top: Math.round(r.top + o.y + (r.height || 40) / 2 - 20) };
      },
      _dockRect(doc) {
        const el = this._lookEl(doc, '[data-look="dock"]');
        if (!el) return null;
        const r = el.getBoundingClientRect(), o = this._frameOffset(doc);
        return { left: r.left + o.x, top: r.top + o.y, width: r.width, height: r.height, radius: 14 };
      },
      // The launcher's own edge and face, read off the disc as drawn, so the
      // dock wears exactly what the launcher wears in any theme.
      ghost: null,
      ghostGo: false,
      _skin: null,
      get ghostStyle() {
        const g = this.ghost;
        return g ? `left:${g.left}px;top:${g.top}px;width:${g.width}px;height:${g.height}px;border-radius:${g.radius}px;border-color:${g.edge};background:${g.face}` : '';
      },
      _readSkin() {
        try {
          const cs = getComputedStyle(this.$root.querySelector('[data-fab-wrap] > [role=button]'));
          // The dock takes a lighter wash of the face than the disc wears,
          // since it carries a paragraph rather than one glyph.
          return { edge: cs.borderTopColor, face: cs.backgroundColor,
                   soft: `color-mix(in oklab, ${cs.backgroundColor} 35%, var(--color-base-100, #fff))` };
        } catch (err) { return null; }
      },
      _skinDock(doc, skin) {
        try {
          const st = doc.documentElement.style;
          if (skin) { st.setProperty('--look-dock-edge', skin.edge); st.setProperty('--look-dock-face', skin.soft); st.setProperty('--look-dock-edge-w', '1.5px'); }
          else { st.removeProperty('--look-dock-edge'); st.removeProperty('--look-dock-face'); st.removeProperty('--look-dock-edge-w'); }
        } catch (err) { /* a frame we may not reach */ }
      },
      // The outline travels from one box to the other; `after` runs when it
      // has arrived. Reduced motion skips straight to `after`.
      _morph(from, to, after) {
        let still = false;
        try { still = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (err) {}
        if (still || !from || !to || !this._skin) { after?.(); return; }
        this.ghostGo = false;
        this.ghost = { ...this._skin, ...from };
        requestAnimationFrame(() => requestAnimationFrame(() => {
          this.ghostGo = true;
          this.ghost = { ...this._skin, ...to };
          setTimeout(() => { this.ghost = null; this.ghostGo = false; after?.(); }, 320);
        }));
      },
      // Draws the launcher at `old` and then carries it to wherever its
      // bindings now put it, so a jump between two ways of placing it
      // (anchored and translated, or in the dock's slot) reads as a move.
      async _flipFrom(old) {
        if (!old) return;
        try { if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (err) {}
        this.flip = null; this.flipGo = false;
        await this.$nextTick();
        const now = this._wrapRect();
        if (!now) return;
        this.flip = { dx: old.left - now.left, dy: old.top - now.top };
        requestAnimationFrame(() => requestAnimationFrame(() => {
          this.flipGo = true; this.flip = { dx: 0, dy: 0 };
          setTimeout(() => { this.flipGo = false; this.flip = null; }, 320);
        }));
      },
      _lookWatch(doc) {
        this._lookDoc = doc;
        cancelAnimationFrame(this._lookRaf);
        if (!doc) {
          const was = this._lookDocWas;
          this._lookDocWas = null;
          if (was) this._skinDock(was, null);
          if (this.lookSlot || this._lastDock) {
            const old = this._wrapRect(), from = this._lastDock;
            this.lookSlot = null;
            this.dockDrag = false;
            if (this._preDock) { this.x = this._preDock.x; this.y = this._preDock.y; }
            this._preDock = null;
            this._lastDock = null;
            this._flipFrom(old);
            // The dock shrinks back into the disc, wherever the disc now is.
            this.$nextTick(() => {
              const to = this._wrapRect();
              if (from && to) this._morph({ ...from, face: this._skin?.soft }, { left: to.left, top: to.top, width: to.width, height: to.height, radius: 16 });
            });
          }
          return;
        }
        this._lookDocWas = doc;
        const follow = () => {
          if (this._lookDoc !== doc) return;
          const at = this._slotRect(doc);
          if (at && !this.lookSlot) {
            if (!this._docking) this._dockInto(doc);
          } else if (at && (at.left !== this.lookSlot.left || at.top !== this.lookSlot.top)) {
            this.lookSlot = at;
          }
          if (this.lookSlot) this._lastDock = this._dockRect(doc) || this._lastDock;
          this._lookRaf = requestAnimationFrame(follow);
        };
        follow();
      },
      // The disc grows into the dock: its colours become the dock's, the
      // outline carries its box out to the dock's, and the glyph slides to the
      // slot. The dock is kept out of sight meanwhile by visibility, since the
      // look kit fades and slides it in with a Web Animation that overrides
      // an inline opacity; the morph waits for that entry to finish (capped)
      // so it lands on the dock's settled box.
      _docking: false,
      async _dockInto(doc) {
        this._docking = true;
        const panel = doc.querySelector('[data-look="dock"]');
        const active = doc.activeElement;
        const writing = panel?.contains(active) && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
        let still = false;
        try { still = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (err) {}
        if (panel && !still && !writing) {
          panel.style.visibility = 'hidden';
          try {
            const anims = panel.getAnimations ? panel.getAnimations() : [];
            await Promise.race([Promise.all(anims.map(a => a.finished.catch(() => {}))), new Promise(r => setTimeout(r, 600))]);
          } catch (err) {}
        }
        this._docking = false;
        if (this._lookDoc !== doc) { if (panel) panel.style.visibility = ''; return; }
        const at = this._slotRect(doc), old = this._wrapRect(), dock = this._dockRect(doc);
        if (!at) { if (panel) panel.style.visibility = ''; return; }
        this._skin = this._readSkin();
        if (this._skin) this._skinDock(doc, this._skin);
        this._preDock = { x: this.x, y: this.y };
        this.lookSlot = at;
        this._lastDock = dock;
        this._flipFrom(old);
        // A late launcher joins an active note without hiding its editor or
        // interrupting the phone keyboard for the entry animation.
        if (writing) {
          if (panel) panel.style.visibility = '';
        } else {
          this._morph(old && { left: old.left, top: old.top, width: old.width, height: old.height, radius: 16 }, dock && { ...dock, face: this._skin?.soft }, () => {
            if (panel) panel.style.visibility = '';
          });
        }
      },
      _endWalk() {
        try { (this._lookDoc?.defaultView || window).Look?.stop(); } catch (err) {}
      },
    };
  },
};
