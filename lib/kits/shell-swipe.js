// kits/shell-swipe.js: on a touch screen, a horizontal swipe over the open view steps
// along the header's own views (window.ShellSwipe). <main>'s touch handlers call it.
//
// A part of the shell (app/index.html, SHELL_PARTS, which says when it opens): its
// members become the shell's own, so `this` is the shell.
window.ShellSwipe = {
  members() {
    return {
      // Swiping between the header's views, on touch. The pane on screen follows the
      // finger, rubber-bands at the ends, and on commit slides out while the next slides
      // in, through the go() its tab runs. A neighbor is not drawn mid-drag, since the
      // estate's views share one component.
      // Activity's panes are one stop, switched by its pills. The promoted pages are out of
      // it: a frame owns its gestures, so a swipe could get in and not out. In a repo it
      // does nothing.
      _pX: 0, _pY: 0, _pLock: null, _pPane: null, _pW: 0, _pBusy: false,
      DRAG_MIN: 8,          // px before the gesture locks to an axis
      COMMIT_FRAC: 0.22,    // fraction of pane width that commits a page…
      COMMIT_MAX: 90,       // …but never demand more than this many px

      // The pane a swipe moves: the estate's one container for its views, and itself for
      // any other. A stop needs data-pane on its markup, or a swipe could enter it and not
      // leave (node/test/shell-panes.test.mjs).
      get _paneKey(){ return this.isEstate ? 'estate' : this.view; },
      _activePane(){
        return document.querySelector('main [data-pane="' + this._paneKey + '"]');
      },
      // Skip the pager when a gesture starts inside a horizontally-scrollable region
      // (a wide code block, the stage bundle) so its native scroll is never stolen.
      _inHScroll(el){
        for (; el && el !== document.body; el = el.parentElement){
          if (el.scrollWidth - el.clientWidth > 8){
            const ox = getComputedStyle(el).overflowX;
            if (ox === 'auto' || ox === 'scroll') return true;
          }
        }
        return false;
      },
      // A region that handles its own horizontal drag says so, where _inHScroll cannot
      // infer it: extending a text selection in the Stage's dictation card.
      _optedOut(el){
        for (; el && el !== document.body; el = el.parentElement)
          if (el.hasAttribute && el.hasAttribute('data-no-swipe')) return true;
        return false;
      },
      // A once-guard: transitionend and the safety timeout both call the finisher, so
      // wrap it to run a single time.
      _run(fn){ let done = false; return () => { if (done) return; done = true; fn(); }; },

      onSwipeStart(e){
        if (this._pBusy || this.sidebarOpen || !e.touches || e.touches.length !== 1){ this._pPane = null; return; }
        const pane = this._activePane();
        if (!pane || this._inHScroll(e.target) || this._optedOut(e.target)){ this._pPane = null; return; }
        this._pX = e.touches[0].clientX; this._pY = e.touches[0].clientY;
        this._pLock = null; this._pPane = pane; this._pW = pane.clientWidth || window.innerWidth;
        pane.style.transition = '';
      },
      onSwipeMove(e){
        const pane = this._pPane;
        if (!pane || !e.touches || e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - this._pX, dy = e.touches[0].clientY - this._pY;
        if (this._pLock === null){
          if (Math.abs(dx) < this.DRAG_MIN && Math.abs(dy) < this.DRAG_MIN) return;
          this._pLock = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';   // lock to an axis once
        }
        if (this._pLock !== 'h') return;                            // vertical: let the page scroll
        e.preventDefault();                                        // own the horizontal axis
        const nav = this.swipeStops, i = nav.findIndex(v => this.navActive(v));
        // Rubber-band a drag toward an edge with no neighbour, so the ends feel
        // bounded rather than broken.
        const atEdge = (dx > 0 && i <= 0) || (dx < 0 && i >= nav.length - 1);
        pane.style.transform = 'translateX(' + (atEdge ? dx * 0.3 : dx) + 'px)';
      },
      // Stage opens the floor panel over the view on screen, so it is no stop.
      get swipeStops(){ return this.estateNav.filter(v => v.view !== 'stage'); },
      onSwipeCancel(){ const p = this._pPane; this._pPane = null; if (p && this._pLock === 'h') this._settle(p); },
      onSwipeEnd(e){
        const pane = this._pPane; this._pPane = null;
        if (!pane || this._pLock !== 'h') return;
        const end = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : this._pX;
        const dx = end - this._pX;
        const nav = this.swipeStops, i = nav.findIndex(v => this.navActive(v));
        const j = i + (dx < 0 ? 1 : -1);
        const w = this._pW || pane.clientWidth || window.innerWidth;
        const committed = Math.abs(dx) > Math.min(this.COMMIT_MAX, w * this.COMMIT_FRAC) && j >= 0 && j < nav.length;
        if (committed) this._commit(pane, nav[j], dx < 0 ? 1 : -1, w);
        else this._settle(pane);
      },
      // Ease a pane back to rest, then strip the inline styles so nothing lingers.
      _settle(pane){
        pane.style.transition = 'transform .18s ease-out';
        pane.style.transform = 'translateX(0)';
        const done = this._run(() => { pane.style.transition = ''; pane.style.transform = ''; pane.removeEventListener('transitionend', clr); });
        const clr = (ev) => { if (ev && ev.target !== pane) return; done(); };
        pane.addEventListener('transitionend', clr);
        setTimeout(done, 240);
      },
      // Slide the outgoing pane off the dragged edge, flip the view, then bring the
      // incoming content in from the opposite edge. dir = +1 next, -1 previous.
      _commit(outPane, dest, dir, w){
        this._pBusy = true;
        outPane.style.transition = 'transform .18s ease-out';
        outPane.style.transform = 'translateX(' + (dir === 1 ? -w : w) + 'px)';
        const after = this._run(() => {
          outPane.removeEventListener('transitionend', onOut);
          outPane.style.transition = '';                           // hold outPane off-screen through the flip
          dest.go();                                               // flip the view (may swap panes)
          requestAnimationFrame(() => {
            const inPane = this._activePane() || outPane;
            if (inPane !== outPane) outPane.style.transform = '';  // outPane is hidden now: safe to reset
            inPane.style.transition = '';
            inPane.style.transform = 'translateX(' + (dir === 1 ? w : -w) + 'px)';   // stage just off the incoming edge
            requestAnimationFrame(() => {
              inPane.style.transition = 'transform .2s ease-out';
              inPane.style.transform = 'translateX(0)';
              const fin = this._run(() => { inPane.style.transition = ''; inPane.style.transform = ''; inPane.removeEventListener('transitionend', onIn); this._pBusy = false; });
              const onIn = (ev) => { if (ev && ev.target !== inPane) return; fin(); };
              inPane.addEventListener('transitionend', onIn);
              setTimeout(fin, 280);
            });
          });
        });
        const onOut = (ev) => { if (ev && ev.target !== outPane) return; after(); };
        outPane.addEventListener('transitionend', onOut);
        setTimeout(after, 240);
      },
    };
  },
};
