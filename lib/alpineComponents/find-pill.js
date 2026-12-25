// find-pill.js: the filter in the app's header, for the open view's own box.
//
//   <div x-data="findPill()" x-effect="view; …; resolve()" x-show="has" class="contents"></div>
//
// A magnifier, or the term as a chip once one is set, that opens a bar over the top of
// the view (#find-bar, teleported there because the header's row cannot hold it). It
// holds no query: it writes to the open view's own box, the [data-find-input] of a view
// marked data-find-hoist, which hides that box, and dispatches `input`; a view with
// none gets kits/list-filter.js's. Below lg the list, the view's data-part="list" or
// what follows the box's row, is lifted to under the header so that it narrows above
// the keyboard. Matches are marked through the CSS Custom Highlight API, which touches
// no view's markup. Config's key filter stays where it is, in a panel that starts
// closed.
//
// The input is laid out even while the bar is shut, at no height, because iOS raises
// the keyboard only for a focus made inside the tap.
document.addEventListener('alpine:init', () => {
  const TEMPLATE = `
      <!-- Over a deck the tap opens the deck's find (kits/deck-find.js),
           since the view's filter would narrow a list the deck covers. -->
      <button type="button" @click="window.DeckFind?.openTop?.() || (open ? $refs.box.blur() : $refs.box.focus())" @pointerdown="open && $event.preventDefault()"
              class="shrink-0 flex items-center gap-1.5 h-9 px-2 rounded-lg transition-colors"
              :class="q || open ? 'bg-primary/10 text-primary' : 'text-base-content/70 hover:bg-base-200'"
              :aria-label="'Filter: ' + (q || placeholder)" :aria-expanded="open ? 'true' : 'false'">
        <i class="ph ph-magnifying-glass text-lg leading-none"></i>
        <span x-show="q && !open" class="max-w-28 truncate font-medium" x-text="q"></span>
      </button>
      <button type="button" x-show="!open && q" @click="clear()" aria-label="Clear the filter"
              class="shrink-0 -ml-1 h-9 w-8 grid place-items-center rounded-lg text-primary hover:bg-base-200">
        <i class="ph ph-x text-base leading-none"></i>
      </button>
      <template x-teleport="#find-bar">
        <div x-show="has" class="grid transition-[grid-template-rows] duration-150" :class="open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'">
          <div class="min-h-0 overflow-hidden">
            <div data-find-bar class="pointer-events-auto bg-base-100 border-b border-base-300 shadow-md px-4 pt-1 pb-2.5
                                      lg:ml-auto lg:mr-4 lg:w-[32rem] lg:px-3 lg:pt-2.5 lg:border-x lg:rounded-b-xl">
              <label class="input flex items-center gap-2 w-full h-10">
                <i class="ph ph-magnifying-glass text-lg text-base-content/50"></i>
                <input x-ref="box" id="find-pill-box" type="search" inputmode="search" enterkeyhint="search"
                       autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
                       class="grow min-w-0 text-base [&::-webkit-search-cancel-button]:hidden"
                       :placeholder="placeholder"
                       x-model="q" @input="push()" @focus="expand()" @blur="collapse()"
                       @keydown.enter.prevent="enter($el)" @keydown.escape.prevent="clear(); $el.blur()">
                <i x-show="q && busy" aria-hidden="true" class="ph ph-circle-notch animate-spin shrink-0 text-base-content/50"></i>
                <span x-show="q && shown" class="shrink-0 text-sm tabular-nums text-base-content/50" x-text="shown"></span>
                <!-- Where a view's box declares a results page for its term
                     (data-find-submit), Enter opens it, and this is the same
                     act for a pointer. Its place is held while there is no
                     term, so the count beside it does not move. -->
                <button type="button" x-show="submit" @pointerdown.prevent @click="enter($refs.box)"
                        :class="q.trim() ? '' : 'invisible'" data-find-submit-button
                        class="shrink-0 h-8 px-2 flex items-center gap-1 rounded-md bg-primary/10 text-primary text-sm font-medium">
                  <i class="ph ph-arrow-elbow-down-left text-base leading-none"></i>Results</button>
                <button type="button" x-show="q" @pointerdown.prevent @click="clear()" aria-label="Clear the filter"
                        class="shrink-0 -mr-1 h-8 w-8 grid place-items-center rounded-md text-base-content/50 hover:text-base-content">
                  <i class="ph ph-x-circle text-lg leading-none"></i>
                </button>
              </label>
              <!-- Where else the word landed, when a view's one query runs
                   over several kinds of row (Activity's four panes): each a
                   count that opens its pane in a tap. -->
              <div x-show="q && also.length" class="flex items-center gap-1.5 pt-2 overflow-x-auto no-scrollbar text-sm">
                <span class="shrink-0 text-base-content/50">Also</span>
                <template x-for="a in also" :key="a.go + ':' + a.arg">
                  <button type="button" @pointerdown.prevent @click="goAlso(a)"
                          class="shrink-0 px-2.5 py-1 rounded-full bg-base-200 hover:text-primary tabular-nums" x-text="a.text"></button>
                </template>
              </div>
              <!-- Recent terms, only while the bar is open and empty. The bar
                   lies over the view, so the row lengthens it without moving
                   anything, and it goes the moment a key lands. -->
              <div x-show="!q && recents.length" class="flex items-center gap-1.5 pt-2 overflow-x-auto no-scrollbar">
                <i class="ph ph-clock-counter-clockwise shrink-0 text-base-content/40"></i>
                <template x-for="t in recents" :key="t">
                  <button type="button" @pointerdown.prevent @click="q = t; push()"
                          class="shrink-0 px-2.5 py-1 rounded-full bg-base-200 text-sm" x-text="t"></button>
                </template>
              </div>
            </div>
          </div>
        </div>
      </template>`;

  Alpine.data('findPill', () => {
    // Elements stay out of Alpine's reactive state: a proxied node throws on
    // dispatchEvent.
    let box = null, list = null, scroller = null, saved = 0, watch = null, frame = 0, typed = 0, tries = [];
    const seen = el => !!el && el.getClientRects().length > 0;
    // A list filter's stand-in box (kits/list-filter.js) sits in a view that
    // need not hoist, so its view is the <main> region.
    const viewOf = el => el.closest('[data-find-hoist]') || el.closest('main') || document.body;
    // The nearest ancestor that scrolls, which is the view itself for most and
    // an inner column for a project.
    const scrollerOf = el => {
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement)
        if (/auto|scroll/.test(getComputedStyle(n).overflowY)) return n;
      return null;
    };
    // The box itself is hidden, so whether its tab is on screen is read off its row, the
    // first ancestor with a box of its own; whether it is shown there off the label's
    // x-show; and whether it filters there off its search slot.
    const row = el => {
      let n = el.parentElement;
      while (n && getComputedStyle(n).display === 'contents') n = n.parentElement;
      return n;
    };
    const live = el => {
      const lab = el.closest('label');
      return !!lab && lab.matches('[data-slot="frame:search"]') && lab.style.display !== 'none' && seen(row(lab));
    };
    const scope = () => { const s = window.__app; return s ? s.view + (s.view === 'map' ? ':' + s.mapTab : '') : ''; };
    return {
      description: "The header's filter: a pill that drives the open view's own filter box, with its count, its recent terms and the other rows it found",
      template: TEMPLATE,

      has: false, open: false, q: '', placeholder: 'Filter', shown: '', busy: false, also: [], recents: [], submit: '',
      init(){ window.mountTemplate(this); },

      // Retried because a view mounts its component lazily on first visit, from the last
      // change on, and in a frame, which lays the page out once for both.
      resolve(){
        this.$nextTick(() => {
          tries.forEach(clearTimeout);
          tries = [0, 250, 1000, 2500, 5000].map(ms => setTimeout(() => requestAnimationFrame(() => this.find()), ms));
        });
      },
      // A view with a box of its own, shown or hoisted, keeps it. A view with
      // none, showing a declared list long enough to owe a filter (inquiry
      // view-search-9l12tr, question 1), gets kits/list-filter.js's stand-in.
      listBox(){
        const main = document.querySelector('main');
        if (!main || !window.ListFilter || window.swipeDeck?.stack?.length) return null;
        if ([...main.querySelectorAll('[data-find-input]')].some(el => seen(el) || live(el))) return null;
        return window.ListFilter.boxFor(main);
      },
      find(){
        const hit = [...document.querySelectorAll('[data-find-hoist] input[data-find-input]')]
          .find(live) || this.listBox() || null;
        // The placeholder is read even when the box is the same one: Activity's
        // four panes share a box whose placeholder follows the pane.
        this.placeholder = hit?.placeholder || 'Filter';
        if (hit === box) return;
        this.release();
        // Leaving a list filter shows its rows again, so the list is whole when
        // the reader returns to it.
        if (box?.hasAttribute?.('data-list-filter')) window.ListFilter?.reset(box);
        box = hit;
        this.has = !!box;
        this.q = box ? box.value : '';
        watch?.disconnect();
        if (box) {
          watch = new MutationObserver(() => this.mark());
          watch.observe(viewOf(box), { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'class', 'data-find-count', 'data-find-busy', 'data-find-noun', 'data-find-also', 'data-find-submit'] });
        }
        this.mark();
      },

      push(){
        if (!box) return;
        box.value = this.q;
        box.dispatchEvent(new Event('input', { bubbles: true }));
        typed = Date.now();
        this.mark();
      },
      expand(){
        if (!box) return;
        this.open = true;
        this.q = box.value;
        this.placeholder = box.placeholder || this.placeholder;
        this.recents = this.loadRecents();
        // The lift is for a keyboard that covers half the screen; at lg and
        // up the field is in the header already and the list stays put.
        if (window.innerWidth >= 1024) return;
        scroller = scrollerOf(box);
        saved = scroller?.scrollTop || 0;
        this.lift();
      },
      collapse(){
        this.open = false;
        const t = this.q.trim();
        if (t) this.saveRecent(t); else this.restore();
      },
      clear(){
        this.q = '';
        this.push();
        if (!this.open) this.restore();
      },

      // The list's top to just under the header, or under what is pinned over it: a
      // sticky element whose parent spans the list, else the pane's scroll-padding-top. A
      // screen of padding below lets it stay there however short the list gets, and
      // scroll anchoring is off, since Chromium would scroll back by the rows filtered
      // out above.
      lift(){
        requestAnimationFrame(() => {
          if (!box || !scroller) return;
          scroller.style.paddingBottom = scroller.clientHeight + 'px';
          scroller.style.overflowAnchor = 'none';
          this.align('smooth');
        });
      },
      // Re-run after each render a keystroke causes (mark, below), since the
      // chips and notes above a list resize as it filters and would carry the
      // list off its line. Only then: a reader scrolling the results by hand
      // is not pulled back.
      align(behavior = 'instant'){
        const anchor = this.listOf() || this.after();
        if (!anchor) return;
        const pinned = [...scroller.querySelectorAll('[class*="sticky"]')]
          .filter(el => seen(el) && !el.contains(anchor) && el.parentElement.contains(anchor)
            && (el.compareDocumentPosition(anchor) & Node.DOCUMENT_POSITION_FOLLOWING)
            && getComputedStyle(el).position === 'sticky')
          .map(el => (parseFloat(getComputedStyle(el).top) || 0) + el.getBoundingClientRect().height);
        // The bar lies over the top of the view, so the list lands below it
        // too: at its natural height, since it may still be sliding open.
        const card = document.querySelector('[data-find-bar]');
        const slot = document.getElementById('find-bar');
        const bar = card && slot ? slot.getBoundingClientRect().top + card.offsetHeight - scroller.getBoundingClientRect().top : 0;
        const cover = Math.max(bar + 8, pinned.length ? Math.max(...pinned) + 8 : (parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 8));
        const top = scroller.scrollTop + anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top - cover;
        scroller.scrollTo({ top: Math.max(0, top), behavior });
      },
      restore(){
        const el = scroller;
        this.release();
        el?.scrollTo({ top: saved, behavior: 'smooth' });
      },
      release(){
        if (scroller) scroller.style.paddingBottom = scroller.style.overflowAnchor = '';
        scroller = null;
      },
      // Looked for inside the box's own section where it has one (a Map tab),
      // so a list belonging to another tab can never be picked.
      listOf(){
        list = [...(box.closest('section') || viewOf(box)).querySelectorAll('[data-part="list"]')]
          .find(el => seen(el) && (box.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) || null;
        return list;
      },
      after(){
        for (let el = box.closest('label'); el && !el.matches('section, [data-find-hoist]'); el = el.parentElement)
          for (let n = el.nextElementSibling; n; n = n.nextElementSibling) if (seen(n)) return n;
        return null;
      },

      mark(){
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          // The view can change its own query (a link, a reset); follow it
          // unless the reader is typing.
          if (box && !this.open && box.value !== this.q) this.q = box.value;
          if (box && scroller && Date.now() - typed < 600) this.align();
          const reg = window.CSS?.highlights;
          const terms = this.q.toLowerCase().split(/\s+/).filter(Boolean);
          // A count only where the view declares one on its box, with the
          // noun for its rows: rows read off the page's structure miscounted
          // wherever a list is grouped or holds its own empty line. A view whose
          // query reaches other kinds of row declares those too (find-also).
          const d = box?.dataset || {};
          this.shown = d.findCount === undefined || d.findCount === '' ? '' : this.phrase(+d.findCount, d.findNoun || undefined);
          // A view still working out its count says so (data-find-busy).
          this.busy = d.findBusy !== undefined;
          let also = [];
          try { also = JSON.parse(d.findAlso || '[]'); } catch {}
          this.also = also.filter(a => a.n > 0).map(a => ({ ...a, text: this.phrase(a.n, a.noun) }));
          this.submit = d.findSubmit || '';
          if (!box || !terms.length) { reg?.delete('find-pill'); return; }
          const root = this.listOf() || box.closest('section') || viewOf(box);
          if (!reg) return;
          const ranges = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n && ranges.length < 500; n = walk.nextNode()) {
            if (!n.data.trim() || n.parentElement?.closest('label:has(>input[data-find-input])') || !seen(n.parentElement)) continue;
            const text = n.data.toLowerCase();
            for (const t of terms)
              for (let i = text.indexOf(t); i !== -1; i = text.indexOf(t, i + t.length)) {
                const r = new Range(); r.setStart(n, i); r.setEnd(n, i + t.length); ranges.push(r);
              }
          }
          reg.set('find-pill', new Highlight(...ranges));
        });
      },

      // "1 session", "46 sessions"; a noun declared as "branch|branches" names
      // its own plural.
      phrase(n, noun = 'match|matches'){
        return window.plural(n, ...noun.split('|'));
      },
      // Enter closes the bar, as it always has. Where the view's box names a
      // results page for its term (data-find-submit, a method of the view's own
      // component, as an Also entry's `go` is), Enter opens that page with the
      // term as typed: the view's own model may be debounced behind it.
      enter(el){
        const t = this.q.trim(), go = this.submit;
        const view = t && go && box && window.Alpine?.$data(box);
        el.blur();
        if (typeof view?.[go] === 'function') view[go](t);
      },
      // An Also entry names a method of the view's own component (the box's
      // scope) and its argument, so the view decides what opening its other
      // rows means: Activity widens the pane's scope to show every match.
      goAlso(a){
        const view = box && window.Alpine?.$data(box);
        if (typeof view?.[a.go] === 'function') view[a.go](a.arg);
        setTimeout(() => this.lift(), 250);
      },

      // The last few terms per view, offered while the field is open and empty.
      loadRecents(){
        try { return JSON.parse(localStorage.getItem('findPill:' + scope()) || '[]'); } catch { return []; }
      },
      saveRecent(t){
        const list = [t, ...this.loadRecents().filter(x => x !== t)].slice(0, 6);
        try { localStorage.setItem('findPill:' + scope(), JSON.stringify(list)); } catch {}
        this.recents = list;
      },
    };
  });
});
