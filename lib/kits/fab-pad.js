// kits/fab-pad.js: the arrow pad, four chevrons round the launcher that send arrow keys to the page (window.FabPad).
// Raised from the ring, or by a drag into the bottom-left corner.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

window.FabPad = {
  seats: () => ({ pad: `
          <!-- THE ARROW PAD: four chevrons round the launcher, which stays
               the launcher, drags as it always has and carries them with it.
               A press on a chevron sends its arrow key to the page in view
               (padKey) and a held press repeats as a keyboard's does; a tap on
               the launcher takes the pad off. Bare chevrons in the launcher's
               tint with a halo of the page's base colour, so they read over
               content without a plate behind them; a held one shows a disc.
               Every touch on them is cancelled and stopped, so a press neither
               drags the launcher, raises a callout, nor lets a sheet-presented
               browser take the gesture, and mousedown is cancelled so no
               control here takes the focus the key is aimed at. They sit
               outside the markup the signals check reads, being controls
               rather than signals. -->
          <div x-show="padOn && !tuckNow && !docked" x-cloak data-fab-pad
               x-transition.opacity.scale.75.duration.180ms
               class="absolute inset-0 pointer-events-none">
            <template x-for="k in PAD" :key="k.key">
              <button type="button" tabindex="-1" :data-pad-key="k.key" :aria-label="k.label + ' arrow'"
                      @pointerdown.stop.prevent="padPress(k.key)" @pointerup.stop="padRelease()"
                      @pointercancel.stop="padRelease()" @pointerleave="padRelease()"
                      @mousedown.prevent @contextmenu.stop.prevent
                      @touchstart.stop.prevent @touchmove.stop.prevent
                      class="absolute size-11 rounded-full flex items-center justify-center pointer-events-auto transition-colors"
                      :class="k.at + (padHeld === k.key ? ' bg-base-content/15' : '') + (offRef ? ' text-[color-mix(in_oklab,var(--color-warning)_72%,var(--color-base-content))]' : ' text-primary')">
                <i class="ph-bold text-[22px] drop-shadow-[0_0_2px_var(--color-base-100)]" :class="k.icon"></i>
              </button>
            </template>
          </div>` }),
  members() {
    return {
      // THE ARROW PAD (the markup's comment says what the reader sees). The
      // menu's Pad raises it where the launcher stands, and a drag into the
      // bottom-left corner raises it there, the way a drag into the
      // bottom-right one tucks: on arriving, the disc grows and shows the
      // pad's mark (padAim), so the release is a choice. The chevrons stand
      // 46px out from the disc, so while they are up the drag keeps the disc
      // that far inside the window (PAD_ROOM), and raising the pad slides the
      // launcher in to make the room (padNudge). The corners do nothing while
      // it is up; a tap on the launcher takes it off where it stands.
      padHeld: '',
      _padRep: null,
      PAD: [
        { key: 'ArrowUp', label: 'Up', icon: 'ph-caret-up', at: 'left-1/2 -translate-x-1/2 bottom-full mb-0.5' },
        { key: 'ArrowLeft', label: 'Left', icon: 'ph-caret-left', at: 'top-1/2 -translate-y-1/2 right-full mr-0.5' },
        { key: 'ArrowRight', label: 'Right', icon: 'ph-caret-right', at: 'top-1/2 -translate-y-1/2 left-full ml-0.5' },
        { key: 'ArrowDown', label: 'Down', icon: 'ph-caret-down', at: 'left-1/2 -translate-x-1/2 top-full mt-0.5' },
      ],
      raisePad(corner) {
        this.walkChoice = false;
        this.padOn = true;
        const L = this._dragLimits();
        const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
        const x = corner === 'left' ? L.x[0] : clamp(this.x, L.x);
        const y = corner === 'left' ? L.y[1] : clamp(this.y, L.y);
        if (x !== this.x || y !== this.y) {
          this.padNudge = true;
          this.x = x; this.y = y;
          setTimeout(() => { this.padNudge = false; }, 250);
        }
      },
      lowerPad() { this.padRelease(); this.padOn = false; },
      padPress(key) {
        this.padRelease();
        this.padHeld = key;
        this.padKey(key);
        // A keyboard's repeat: a pause, then a steady run while held.
        this._padRep = setTimeout(() => { this._padRep = setInterval(() => this.padKey(key), 60); }, 380);
      },
      padRelease() {
        if (this._padRep) { clearTimeout(this._padRep); clearInterval(this._padRep); this._padRep = null; }
        this.padHeld = '';
      },
      // A KEY MADE BY SCRIPT REACHES THE PAGE'S LISTENERS AND NOTHING ELSE.
      // The browser gives it no default: no scroll, no caret, no focus step,
      // no press of a focused button. So the pad drives what the page itself
      // does with an arrow (the swipe deck's slides, md-diff's changes,
      // Peek's ancestors, the viewer's grid and lists, the file browser),
      // and none of those asks whether a key was typed. It is sent as
      // keydown and keyup to the focused element of the page in view, the
      // framed page's in a toss, so a list that listens on itself hears it
      // while it holds the focus. An up or down that no listener takes
      // (none called preventDefault, which every handler named above does
      // when it acts) scrolls the page a line, as the real key would have:
      // the scrollable box under the focus, or under the middle of the view.
      // A sealed frame (#gz=) cannot be reached and gets nothing.
      padKey(key) {
        let doc = document;
        try { const d = window.__tossFrame?.contentDocument; if (d?.documentElement) doc = d; } catch (err) { /* sealed */ }
        const win = doc.defaultView || window;
        let el = doc.activeElement;
        if (!el || el === doc.documentElement || (doc === document && this.$root.contains(el))) el = doc.body || doc.documentElement;
        const init = { key, code: key, bubbles: true, cancelable: true, composed: true, view: win };
        let taken = false;
        try {
          taken = !el.dispatchEvent(new win.KeyboardEvent('keydown', init));
          el.dispatchEvent(new win.KeyboardEvent('keyup', init));
        } catch (err) { return false; }
        if (!taken) this._padScroll(key, doc, win, el);
        return taken;
      },
      _padScroll(key, doc, win, el) {
        const dy = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
        if (!dy) return;
        const scrolls = (n) => {
          try {
            const s = win.getComputedStyle(n);
            return /(auto|scroll|overlay)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1;
          } catch (err) { return false; }
        };
        let n = el && el !== doc.body ? el : doc.elementFromPoint?.(win.innerWidth / 2, win.innerHeight / 2);
        while (n && n !== doc.body && n !== doc.documentElement && !scrolls(n)) n = n.parentElement;
        const box = n && n !== doc.body && n !== doc.documentElement ? n : (doc.scrollingElement || doc.documentElement);
        try { box.scrollBy({ top: dy * 40 }); } catch (err) { box.scrollTop += dy * 40; }
      },
    };
  },
};
