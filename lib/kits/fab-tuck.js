// kits/fab-tuck.js: the launcher out of the way of what is on screen (window.FabTuck).
// It tucks into the corner while a page's mark pad stands in its place, or when the
// reader drags it there, and leaves a handle; and it stands above the footer of an
// open deck and above Peek's panel.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

window.FabTuck = {
  seats: () => ({ tab: `
          <!-- TUCKED INTO THE CORNER WHILE A PAGE'S MARK PAD IS UP
               (lib/kits/mark-pad.js; pages/skill-lab.html's exemplars): the pad
               stands in the launcher's column, so while it is up the
               launcher steps aside and leaves a handle in the corner, a pull
               tab square to the screen's edges on its outer sides and rounded
               on its inner corner, with a grip, in the launcher's own tint,
               and the pad comes down into the place it left. The tab is
               small, 26px, and stays flush in the corner over an open deck
               too, on top of the deck's footer (data-deck-open, the deck
               kit's own fact). A tap on the tab brings the launcher back, and
               it stays back until the pad next comes up. The tab takes its
               tap before the drag or the drawer can, and draws no glyph: the
               grip is two strokes. It grows out of the corner once the disc
               has arrived there, and shrinks back into it as the disc leaves. -->
          <button type="button" x-show="tuckNow && !stow" x-cloak data-fab-tab
                  x-transition:enter.opacity.origin.bottom.right.scale.50.duration.160ms
                  x-transition:leave.opacity.origin.bottom.right.scale.50.duration.120ms
                  class="relative block size-[26px] rounded-tl-2xl border-t-[1.5px] border-l-[1.5px] shadow-md cursor-pointer touch-none before:absolute before:-left-2 before:-top-2 before:right-0 before:bottom-0 before:content-['']"
                  :class="offRef ? 'bg-[color-mix(in_oklab,var(--color-warning)_28%,var(--color-base-100))] border-warning text-warning'
                                 : 'bg-[color-mix(in_oklab,var(--color-primary)_22%,var(--color-base-100))] border-primary/80 text-primary/80'"
                  aria-label="Bring back the web-tools panel button" data-title-tip="Pull out the panel button"
                  @pointerdown.stop @pointerup.stop
                  @touchstart.stop @click.stop="untuck()">
            <span class="absolute left-[6.5px] top-[10.5px] h-[1.5px] w-[11px] -rotate-45 rounded-full bg-current"></span>
            <span class="absolute left-[11.5px] top-[13.5px] h-[1.5px] w-[6px] -rotate-45 rounded-full bg-current"></span>
          </button>` }),
  members() {
    return {
      // THE TUCK (the handle's comment says what the reader sees). A page's
      // mark pad says when it comes and goes, as a `mark-pad` event on its own
      // window and on the one framing it; while it is up the launcher tucks
      // away unless the reader has brought it back (tuckKept), and the pad is
      // told where to stand through --mark-pad-bottom on the page's root, the
      // frame's too in a toss, since the pad is the page's and this may be the
      // renderer's. Hidden by the reader, it is tucked the same way with no pad,
      // and holds through the pad coming and going, until the handle is used.
      tuckKept: false,
      padUp(up) {
        if (!up) this.tuckKept = false;
        this.setTucked(this.hidden || (up && !this.tuckKept));
      },
      hide() { const was = this.tuckNow; this.hidden = true; this.tuckKept = false; this.setTucked(true, was); },
      // The tab is 26px, flush in the corner, over an open deck's footer too.
      // The pad stands 8px above the tab, or above the deck's footer,
      // measured, where that is higher, since a deck's footer is the deck's
      // to size. `was` is the picture before the caller moved `hidden`,
      // which tuckNow also reads.
      setTucked(on, was = this.tuckNow) {
        this.tucked = on;
        this._travel(was, this.tuckNow);
        const floor = Math.max(this.deckOpen ? this.deckFloor() : 0, 26);
        for (const doc of this.tuckDocs()) {
          try {
            if (on) doc.documentElement.style.setProperty('--mark-pad-bottom', `${floor + 8}px`);
            else doc.documentElement.style.removeProperty('--mark-pad-bottom');
          } catch (err) { /* a frame we may not reach */ }
        }
      },
      // How far up the open deck's footer reaches: the deck's bottom band,
      // the panel's fourth grid row (kits/swipe-deck.js), measured from the
      // bottom of the window it is in.
      deckFloor() {
        for (const doc of this.tuckDocs()) {
          try {
            const panel = doc.querySelector('.sd-overlay')?.firstElementChild;
            const foot = panel && [...panel.children].find(e => doc.defaultView.getComputedStyle(e).gridRowStart === '4');
            const r = foot && foot.getClientRects().length ? foot.getBoundingClientRect() : null;
            if (r && r.height) return Math.max(0, Math.round(doc.defaultView.innerHeight - r.top));
          } catch (err) { /* a frame we may not reach */ }
        }
        return 0;
      },
      untuck() { const was = this.tuckNow; this.hidden = false; this.tuckKept = true; this.setTucked(false, was); },
      // THE TRAVEL between the launcher's place and the handle. 'out' carries the
      // disc to the handle's spot at the handle's size (STOWED) and fades it; the
      // handle then grows out of the corner. Back out, the disc is first put at
      // that spot with no transition ('at'), painted there, and only then carried
      // home ('back'). The tuck itself is never delayed: `tucked` and the pad's
      // floor change at once, and the phase is the picture of it.
      _stowN: 0,
      _travel(was, now) {
        if (was === now) return;
        const n = ++this._stowN;
        if (this._still() || typeof requestAnimationFrame !== 'function') { this.stow = ''; return; }
        const end = (ms) => setTimeout(() => { if (n === this._stowN) this.stow = ''; }, ms);
        if (now) { this.stow = 'out'; end(200); return; }
        this.stow = 'at';
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (n !== this._stowN) return;
          this.stow = 'back';
          end(300);
        }));
      },
      // WHAT IT MAKES WAY FOR, read off each document's root. A deck says it is
      // open; Peek says which edge its panel is docked on (kits/peek.js), and
      // while that is the bottom, a launcher that would sit over the panel stands
      // on its top edge instead (peekLift, the panel's measured height plus a
      // gap), one already above it staying put; and a walkthrough says it holds a
      // place for the launcher in its dock.
      _makeWay() {
        const open = this.tuckDocs().some(d => d.documentElement.hasAttribute('data-deck-open'));
        if (open !== this.deckOpen) { this.deckOpen = open; if (this.tucked) requestAnimationFrame(() => this.setTucked(true)); }
        let lift = 0;
        for (const doc of this.tuckDocs()) {
          try {
            if (doc.documentElement.getAttribute('data-peek-open') !== 'bottom') continue;
            const r = doc.querySelector('[data-peek-panel]')?.getBoundingClientRect();
            if (r && r.height) { lift = Math.round(r.height) + 12; break; }
          } catch (err) { /* a frame we may not reach */ }
        }
        // Over a deck, it stands on the deck's own footer, whose next button
        // is in the launcher's corner.
        if (!lift && open) { const foot = this.deckFloor(); if (foot) lift = Math.max(0, foot - this.launchLift) + 12; }
        this.peekLift = lift;
        const look = this.tuckDocs().find(d => { try { return d.documentElement.hasAttribute('data-look-open'); } catch (err) { return false; } }) || null;
        if (look !== this._lookDoc) this._lookWatch(look);
      },
    };
  },
};
