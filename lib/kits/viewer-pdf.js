// kits/viewer-pdf.js: the viewer's PDF mode (window.ViewerPdf).
// The pages in one column, the size and the find in the header, the page number
// on a pill over the page, and the text layer a reader selects from.
//
// A kit of the viewer (alpineComponents/viewer.js, VIEW_KITS, which says when it
// loads and what it joins). kits/pdf.js reads and draws the file.
window.ViewerPdf = (ViewRegistry) => ({
  modes: {
    pdf: {
      // A PDF is the first subject here whose readings are not all renderings,
      // and the split is deliberate. This module is the FIRST LOOK: a page on a
      // canvas, a pager, the file's real size. That is what someone browsing a
      // repo wants, and usually all they want. The WORKBENCH is
      // pages/pdf-inspect.html, and this links to it rather than trying to be
      // it: overlays, trim boxes, the page stack and the two table readings are
      // a tool with state of its own, and folding that into a preview pane
      // would make a worse tool and a worse preview at once.
      //
      // Cheap on purpose, in two ways that both matter on a phone. It loads
      // pdf.js and not pdf-lib, which is why kits/pdf.js splits its loader; and
      // it renders ONE page through pdf.js directly rather than calling
      // pdf.open(), which parses every page's text and operator list up front.
      // A 200-page budget submittal opens on page 1 either way. Only one of
      // them makes the reader wait for the other 199 first.
      //
      // `exclusive` for the same reason images are: a host's blanket
      // defaultMode ('raw' in the app's file view) cannot tell "raw for a
      // text file" from "raw for a PDF", and the second is a screen of mojibake
      // that this estate served for as long as it has browsed repos holding
      // PDFs. The mode strip still offers raw one tap away.
      // DATA ATTRIBUTES, NOT IDS, and that is the whole repair. An id is a
      // promise that the thing is unique on the page, and this markup is a
      // component's body: the stage reader mounts three viewers at once, so
      // three elements carried id="viewer-pdf" and every getElementById below
      // resolved to whichever came first in document order. Scoping the
      // lookups to `ctx.root` is what fixes the bug; dropping the ids is what
      // keeps the next reader from reaching for getElementById again.
      // NO CHROME ROW OF ITS OWN. Everything this module offers goes to the
      // VIEWER'S header through `ctx.controls`, the slot the table mode
      // already uses, and the position readout goes to a pill that floats over
      // the page. What is left here is the document and nothing else.
      //
      // The bar this replaces was a third band of chrome. Inside the stage
      // reader a PDF sat under the deck's header (the file, its repo, the
      // deck's own position) and then the viewer's header (the file again,
      // its size, its buttons) and then this: a pager, a byte size, a flow
      // switch and an "Inspect" link. Three rows before the page began, two
      // of them naming the same file. The viewer's header comment already
      // states the rule this now follows, having learned it from the table
      // mode's filter checkbox: two rows of chrome for one file is one too
      // many.
      render: () => `<div data-pdf="root" class="h-full w-full">
        <div data-pdf="stage" class="h-full w-full relative bg-base-200">
          <div data-pdf="msg" class="absolute inset-0 grid place-items-center text-sm text-base-content/50">
            <span class="flex items-center gap-2"><span class="loading loading-spinner loading-sm"></span> Reading the PDF…</span>
          </div>
        </div>
      </div>`,
      after: async (f, ctx) => {
        const root = ctx?.root?.querySelector('[data-pdf="root"]');
        if (!root) return;
        const el = (k) => root.querySelector(`[data-pdf="${k}"]`);
        const stage = el('stage'), msg = el('msg');
        if (!stage || !msg) return;

        // Every await below can outlive the file it was started for: switching
        // rows in a list is faster than fetching a document. `ctx.alive` is
        // read after each await, so a superseded render stops instead of
        // painting the previous file's page over the current one. It is scoped
        // to THIS viewer (see _afterSeq); the registry-wide counter it replaces
        // made three concurrent viewers cancel each other.
        const stale = () => !ctx.alive();
        const fail = (why) => { if (!stale()) msg.textContent = why; };

        try {
          const { bytes, size } = await ViewRegistry.fileBytes(f);
          if (stale()) return;

          // Only the pdf kit now. swipe-deck came with the horizontal page
          // deck and left with it: a continuous column is plain DOM, so a PDF
          // no longer drags a deck kit onto every page that shows one.
          if (!window.pdf) await ViewRegistry.loadLib('kits/pdf.js');
          if (stale()) return;

          // firstLook, not open(): open() parses every page's text content and
          // operator list before it returns, which is what a table read needs
          // and what showing page 1 does not. It is also the kit's one copy of
          // the fit-and-oversample arithmetic, which this module used to keep a
          // second version of; alpineComponents/file-review.js became the third
          // caller and made the duplicate worth removing rather than watching.
          const look = await window.pdf.firstLook(bytes);
          if (stale()) return;

          const pages = look.pages;
          // THE SIZE GOES BACK TO THE HOST'S HEADER LINE, through `ctx.report`,
          // which is the hook a module uses to say "I measured the real bytes"
          // and which `stats` prefers over anything derived from the text.
          //
          // It was moved OUT of that line once, when the line read
          // "3 pages · 175.8 KB" directly above a pager reading "1 / 3": the
          // page count was stated twice and the position was the better of the
          // two. The size followed the pager into a bar of its own, which was
          // the wrong half to move. With the page count gone from the chrome
          // entirely and the position living on the floating pill, the header
          // line can carry the size alone, which is the one fact about the
          // document as an object that never changes while you read it.
          ctx?.report?.(`${window.Traffic.fmtBytes(size)}`);

          // PAGES ARE VERTICAL CONTENT, and the axis is the whole point.
          //
          // A PDF is read inside things that are themselves paged: the stage
          // reader swipes the staged files, and each of its slides mounts one
          // of these viewers. Paging this document horizontally therefore put
          // a horizontal deck inside a horizontal deck, and the inner track
          // carries `overscroll-x-contain`, so with a thumb over the page a
          // sideways swipe meant "next page" and a few pixels outside it the
          // same gesture meant "next document". Measured 2026-08-25 in a
          // mobile-emulated Chromium: on a multi-page document the gesture is
          // captured and the outer deck never moves, so there is no swipe that
          // leaves a document; on a single-page one the track is not a scroll
          // container and the gesture chains straight through. One gesture,
          // two meanings, and which one you get depends on how many pages the
          // file happens to have.
          //
          // A continuous column dissolves that: pages take the vertical axis,
          // the way any other long document is read, and horizontal is left
          // meaning "document" at every level of the nest.
          //
          // A VERTICAL SNAP DECK WOULD NOT DO, and this is the reason it was
          // never built rather than an argument about taste. A page is fitted
          // to the pane's WIDTH, so on any pane wider than it is tall the page
          // is taller than its slide and already scrolls vertically inside it.
          // Snapping pages vertically would overload the vertical axis exactly
          // as the horizontal one was overloaded. A continuous column has no
          // inner scroller to collide with.
          //
          // A page-at-a-time flow shipped beside this one for a day, behind a
          // header toggle, so the two could be compared on a real stage of
          // eight budget submittals. The comparison came back one-sided and
          // the toggle is gone with it: a mode that nobody chooses is a second
          // shape for every test, every handle and every piece of chrome to
          // carry. What it taught survives as the paragraph above.
          // ── the floating pager ─────────────────────────────────────────────
          //
          // The position is the one readout that CHANGES while you read, and
          // chrome that changes wants to be near what it describes rather than
          // in a band above it. So it floats over the foot of the page and
          // fades when it has nothing to say: present the moment you move,
          // gone a second and a half later, and the document has the pane back.
          //
          // It also carries the arrows and the page jump, which is why it is a
          // pill rather than a label. Nothing else offers either: the deck's
          // contents sheet lists the DOCUMENTS in a stage, never the pages of
          // one, so before this a reader who wanted page 40 of a 200-page
          // submittal could only scroll for it.
          //
          // Built only when there is more than one page. A one-page PDF has no
          // position to report and no page to jump to.
          const pager = pages > 1 ? (() => {
            const wrap = document.createElement('div');
            wrap.className = 'viewer-pdf-pager pointer-events-none absolute inset-x-0 bottom-3 z-20 '
                           + 'flex justify-center opacity-0 transition-opacity duration-300';
            wrap.innerHTML = `
              <div class="pointer-events-auto flex items-center gap-0.5 rounded-full border border-base-300
                          bg-base-100/90 px-1 py-0.5 shadow-lg backdrop-blur">
                <button data-pdf="prev" type="button" data-title-tip="Previous page"
                        class="btn btn-xs btn-circle btn-ghost"><i class="ph ph-caret-left"></i></button>
                <details data-pdf="jump" class="dropdown dropdown-top dropdown-center">
                  <summary class="btn btn-xs btn-ghost rounded-full px-2 font-mono tabular-nums"
                           data-title-tip="Jump to a page"><span data-pdf="page">1 / 1</span></summary>
                  <ul data-pdf="jumplist" class="dropdown-content menu mb-2 max-h-64 w-32 flex-nowrap
                      overflow-y-auto overscroll-contain rounded-box border border-base-300
                      bg-base-200 p-2 shadow-xl"></ul>
                </details>
                <button data-pdf="next" type="button" data-title-tip="Next page"
                        class="btn btn-xs btn-circle btn-ghost"><i class="ph ph-caret-right"></i></button>
              </div>`;
            stage.append(wrap);
            return wrap;
          })() : null;

          // The zoom readout, and the way back out. Present whenever the page
          // is not at fit-to-width and absent otherwise, which is the OPPOSITE
          // of the pager's fade, on purpose. A position is a fact you glance
          // at; a zoom level is a state you can get stuck in, and immersive
          // taught this the hard way on a phone: a state with no visible exit
          // reads as a broken page rather than as a state.
          //
          // Its own pill rather than a cell of the pager, because the pager is
          // built only for a multi-page document and a one-page PDF is exactly
          // the case where zooming is the only thing left to do.
          const zoomPill = (() => {
            const wrap = document.createElement('div');
            // Bottom LEFT, which is the one free corner. The pager owns the
            // centre, and bottom right is where the estate's pages float their
            // own panel: at 560px on data-view the panel sat squarely over this
            // button, so the escape hatch was there and untappable, which is
            // the same failure as not having one.
            wrap.className = 'viewer-pdf-zoom hidden absolute bottom-3 left-3 z-20';
            wrap.innerHTML = `
              <button data-pdf="zoomreset" type="button" data-title-tip="Fit to width"
                      class="btn btn-xs gap-1 rounded-full border-base-300 bg-base-100/90
                             font-mono tabular-nums shadow-lg backdrop-blur">
                <i class="ph ph-arrows-in-simple"></i><span data-pdf="zoomlevel">100%</span>
              </button>`;
            stage.append(wrap);
            return wrap;
          })();

          const label = el('page'), prev = el('prev'), next = el('next');
          const jump = el('jump'), jumpList = el('jumplist');
          const zoomLevel = el('zoomlevel'), zoomReset = el('zoomreset');

          // Visible while it is being used, and while it has just been used.
          // The dropdown holds it open on its own: a list that vanished under
          // the finger reaching for it would be worse than no list.
          let fade = 0;
          const reveal = () => {
            if (!pager) return;
            pager.classList.remove('opacity-0');
            clearTimeout(fade);
            fade = setTimeout(() => {
              if (!jump?.open) pager.classList.add('opacity-0');
            }, 1500);
          };

          const sync = (a) => {
            if (label) label.textContent = `${a + 1} / ${pages}`;
            if (prev) prev.disabled = a <= 0;
            if (next) next.disabled = a >= pages - 1;
            aimInspect(a);
            jumpList?.querySelectorAll('a[data-page]').forEach((row) => {
              const here = Number(row.dataset.page) === a;
              // BOTH class names. daisyUI 5 marks a menu row with
              // `menu-active`; the bare `active` this estate's older menus use
              // is inert there, so marking only that put the reader's page in
              // the list looking exactly like every other row. `active` stays
              // as the selector everything else keys on.
              row.classList.toggle('menu-active', here);
              row.classList.toggle('active', here);
            });
            reveal();
          };

          // THE READING MODEL IS THE KIT'S, not this module's. It used to be
          // 400 lines here: the reserved page-shaped holes, the lazy render
          // window, the seek pinning, the zoom and its anchor. All of it moved
          // to `pdf.flow` on 2026-08-25, unchanged, because the budget-drs
          // submittal reader needs the same column and copying it would have
          // been the second implementation of one answer with nothing
          // comparing them. What stays here is the chrome the kit refuses to
          // own: the floating pager, the page-jump list, and the workbench
          // link, all driven from `onPage`.
          let mount = null, at = 0;

          // ── the handoff to the workbench ───────────────────────────────────
          //
          // A ROW IN THE OPEN-ELSEWHERE DROPDOWN, through `ctx.links`, not a
          // button of this module's own. That dropdown is already the list of
          // places this file opens (GitHub, Raw, and `Toss render` for an
          // HTML file), so a second control for the same idea was a whole
          // button spent saying what one row says. The row also gets to carry
          // a WORD, which a lone magnifier could not: "PDF workbench p6" says
          // where it goes and what it will show, and the icon beside it in a
          // list is a hint rather than the entire message.
          //
          // The workbench is pages/pdf-inspect.html, which takes a document
          // APART rather than reading it: text containers, characters and
          // vector rules drawn as layers over the page, detected columns and
          // lattice cells, and the table read two independent ways so
          // agreement is visible (docs/pdf-structure.md).
          //
          // Its main mode is PAGE-SCOPED, so the row carries the page the
          // reader is on and is re-aimed by `sync` as they scroll. Before
          // 2026-08-25 it always landed on page 1 and the reader's position was
          // thrown away at the door, which is the sort of loss a link cannot
          // report: a handoff that drops what it was given looks exactly like
          // one that was never asked for anything.
          const addr = f.repo && f.name
            ? f.repo + (f.ref ? '@' + f.ref : '') + ':' + f.name
            : '';
          // ?use= rides along so a branch preview keeps its ref. A change to
          // pdf-inspect's own shell needs a toss instead, which is the
          // documented trap and not this link's job to solve.
          const aimInspect = (a) => {
            if (!addr || !ctx?.links || stale()) return;
            ctx.links([{
              // "Workbench", not "PDF workbench": the row sits under GitHub,
              // Raw and CDN in a list opened from a pane showing a PDF, so the
              // "PDF" was context the reader already had, and at 390px in a
              // w-40 menu it was the word that pushed the label onto a second
              // line. The page rides along, which is the part that could not
              // be said at all while this was a lone magnifier.
              l: pages > 1 ? `Workbench p${a + 1}` : 'Workbench',
              i: 'ph-magnifying-glass-plus',
              u: ViewRegistry.sitePage('pdf-inspect.html') + '#gh=' + addr + (pages > 1 ? '&page=' + (a + 1) : ''),
            }]);
          };

          mount = await window.pdf.flow(look, stage, {
            alive: () => !stale(),
            // The pager reads the flow's position rather than keeping one, so
            // an arrow and a thumb cannot disagree: there is one position, and
            // both are ways of moving it.
            onPage: (i) => { at = i; sync(i); },
            // Not only when the page changes. The pill is a "you are scrolling"
            // indicator as much as a position, and a long page would otherwise
            // let it fade mid-scroll.
            onScroll: () => reveal(),
            onZoom: (z) => {
              if (!zoomPill) return;
              zoomPill.classList.toggle('hidden', Math.abs(z - 1) < 0.001);
              if (zoomLevel) zoomLevel.textContent = Math.round(z * 100) + '%';
            },
          });
          if (stale() || !mount) return;
          root.__pdfFlow = mount;
          // The pill is built once, outside the flow, so its one job is wired
          // here: tapping the readout is what "fit to width" means.
          zoomReset?.addEventListener('click', () => mount?.fit());
          sync(0);
          msg.classList.add('hidden');

          // ── wiring the floating pager ──────────────────────────────────────
          //
          // The arrows DRIVE the mounted flow rather than keeping a page number
          // of their own. That is the whole reason the pager and the gesture
          // cannot disagree: there is one position, the scroll offset of
          // whatever is mounted, and an arrow and a thumb are two ways of
          // moving it.
          prev?.addEventListener('click', () => mount && mount.go(mount.active() - 1));
          next?.addEventListener('click', () => mount && mount.go(mount.active() + 1));

          // The jump list is built on FIRST OPEN, not on mount. A 200-page
          // submittal is exactly the document worth having a jump list for and
          // exactly the one where building 200 rows nobody asked for is waste.
          if (jump && jumpList) {
            jump.addEventListener('toggle', () => {
              if (!jump.open) { reveal(); return; }
              clearTimeout(fade);
              if (!jumpList.childElementCount) {
                const frag = document.createDocumentFragment();
                for (let i = 0; i < pages; i++) {
                  const li = document.createElement('li');
                  const a = document.createElement('a');
                  a.dataset.page = String(i);
                  a.className = 'font-mono tabular-nums';
                  a.textContent = `Page ${i + 1}`;
                  a.addEventListener('click', () => {
                    jump.open = false;
                    mount?.go(i);
                  });
                  li.append(a);
                  frag.append(li);
                }
                jumpList.append(frag);
              }
              sync(mount ? mount.active() : at);
              // Open ON the reader's page rather than at page 1, which is the
              // difference between a jump list and a list you scroll twice.
              jumpList.querySelector('a.active')?.scrollIntoView({ block: 'center' });
            });
            // A <details> in imperative markup gets no `data-auto-close`
            // handler, since that directive is Alpine's and this subtree is
            // never parsed by it. Closing on an outside tap is the whole of
            // what it would have done.
            //
            // Bound to the STAGE, not to `document`. A document-level listener
            // would outlive this viewer, and nothing here is asked to be torn
            // down: the stage reader releases a slide by emptying it, which
            // takes any listener inside the subtree with it and leaves a
            // document-level one behind holding a reference to the dead tree.
            // Three viewers alive at once means three leaks per file read.
            stage.addEventListener('pointerdown', (e) => {
              if (jump.open && !jump.contains(e.target)) jump.open = false;
            });
          }

          // ── find: Ctrl+F for a canvas the browser's own find cannot read ───
          //
          // The page is rasterised, so there is no DOM text to search; the kit
          // searches the extracted items instead (look.find) and the flow lays
          // the highlight over the canvas (mount.find / findGo). This is the
          // chrome for it: a magnifier that opens a small bar, the same floating
          // idiom as the pager, and bound to the STAGE for the same reason the
          // jump list is, so emptying the slide takes every listener with it.
          const findToggle = (() => {
            const b = document.createElement('button');
            b.type = 'button';
            b.dataset.titleTip = 'Find in document';
            b.dataset.pdf = 'findtoggle';
            b.className = 'viewer-pdf-findtoggle absolute right-3 top-3 z-20 btn btn-xs btn-circle '
                        + 'border-base-300 bg-base-100/90 shadow-lg backdrop-blur';
            b.innerHTML = '<i class="ph ph-magnifying-glass"></i>';
            stage.append(b);
            return b;
          })();
          const findBar = (() => {
            const wrap = document.createElement('div');
            wrap.dataset.pdf = 'findbar';
            wrap.className = 'viewer-pdf-findbar hidden absolute right-3 top-3 z-30 '
                           + 'flex items-center gap-1 rounded-full border border-base-300 '
                           + 'bg-base-100/90 px-1.5 py-1 shadow-lg backdrop-blur';
            wrap.innerHTML = `
              <i class="ph ph-magnifying-glass text-base-content/50 pl-1"></i>
              <input data-pdf="findinput" type="text" placeholder="Find" spellcheck="false"
                     class="input input-xs w-32 border-0 bg-transparent px-1 focus:outline-none" />
              <span data-pdf="findcount" class="min-w-[3.5rem] px-1 text-center font-mono text-xs
                    tabular-nums text-base-content/50"></span>
              <button data-pdf="findprev" type="button" data-title-tip="Previous match"
                      class="btn btn-xs btn-circle btn-ghost"><i class="ph ph-caret-up"></i></button>
              <button data-pdf="findnext" type="button" data-title-tip="Next match"
                      class="btn btn-xs btn-circle btn-ghost"><i class="ph ph-caret-down"></i></button>
              <button data-pdf="findclose" type="button" data-title-tip="Close (Esc)"
                      class="btn btn-xs btn-circle btn-ghost"><i class="ph ph-x"></i></button>`;
            stage.append(wrap);
            return wrap;
          })();
          const findInput = el('findinput'), findCount = el('findcount');
          const findPrev = el('findprev'), findNext = el('findnext'), findClose = el('findclose');

          let findSeq = 0, findTimer = 0, capped = false;
          const showCount = () => {
            const n = mount.findCount(), all = n + (capped ? '+' : '');
            if (!findInput.value.trim()) { findCount.textContent = ''; }
            else if (!n) { findCount.textContent = 'None'; }
            else { findCount.textContent = `${mount.activeFind() + 1}/${all}`; }
            const none = !n;
            if (findPrev) findPrev.disabled = none;
            if (findNext) findNext.disabled = none;
          };
          // Each run carries a token: a slow document parsed while the reader
          // keeps typing must not let an older query's hits land over a newer.
          const runSearch = async (q) => {
            const mine = ++findSeq;
            if (!q.trim()) { mount.findClear(); showCount(); return; }
            let res;
            try { res = await look.find(q); } catch (e) {
              if (stale() || mine !== findSeq) return;
              window.__note?.(e, { where: 'kits/viewer-pdf.js', why: 'The text of ' + f.name + ' was not read, so it cannot be searched' });
              mount.findClear(); showCount();
              findCount.textContent = 'Not read';
              return;
            }
            if (stale() || mine !== findSeq) return;
            capped = !!res.capped;
            mount.find(res.hits, 0);
            if (res.count) mount.findGo(0);
            showCount();
          };
          findInput.addEventListener('input', () => {
            clearTimeout(findTimer);
            findTimer = setTimeout(() => { if (!stale()) runSearch(findInput.value); }, 160);
          });
          const step = (d) => { if (mount.findCount()) { mount.findGo(mount.activeFind() + d); showCount(); } };
          findNext.addEventListener('click', () => step(1));
          findPrev.addEventListener('click', () => step(-1));
          findInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
            else if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
            // Keep typing from reaching the stage's own key handling.
            e.stopPropagation();
          });
          const openFind = () => {
            findBar.classList.remove('hidden');
            findToggle.classList.add('hidden');
            findInput.focus();
            findInput.select();
            if (findInput.value.trim()) runSearch(findInput.value);
          };
          const closeFind = () => {
            clearTimeout(findTimer);
            findSeq++;
            mount.findClear();
            findBar.classList.add('hidden');
            findToggle.classList.remove('hidden');
            findCount.textContent = '';
          };
          findToggle.addEventListener('click', openFind);
          findClose.addEventListener('click', closeFind);

          // Ctrl/Cmd+F opens it, over the browser's own find, but only while the
          // reader is in this pane: the listener is on the stage, and a click in
          // the reader is steered to focus the stage so the shortcut lands here
          // rather than opening a native find that would search a canvas and
          // find nothing. Bound to the stage, never the document, so it dies
          // with the slide (the jump list's comment above is the full argument).
          stage.tabIndex = 0;
          stage.style.outline = 'none';
          stage.addEventListener('pointerdown', (e) => {
            if (!findBar.contains(e.target) && !findToggle.contains(e.target)) {
              stage.focus({ preventScroll: true });
            }
          }, true);
          stage.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F')) {
              e.preventDefault();
              openFind();
            }
          });
        } catch (e) {
          fail(e?.reader ? e.message : 'Could not read the PDF: ' + ((e && e.message) || String(e)));
        }
      }
    },
  },
});
