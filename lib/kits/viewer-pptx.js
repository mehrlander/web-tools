// kits/viewer-pptx.js: the viewer's PowerPoint mode, a deck as its slides
// (window.ViewerPptx).
//
// A kit of the viewer (alpineComponents/viewer.js, VIEW_KITS, which says when it
// loads and what it joins).
window.ViewerPptx = (ViewRegistry) => ({
  modes: {
    slides: {
      // A POWERPOINT DECK AS ITS SLIDES, drawn the way the page render draws
      // a Word file: from the file itself, in the browser, by a pinned
      // painter. Measured on 2026-09-30 against LibreOffice on two DRS decks
      // (13 slides, two native charts) with three candidates. This one drew
      // both charts from their data and every slide's text and shapes where
      // PowerPoint puts them; pptxviewjs drew the 49-bar fee chart as 6 bars
      // and overlapped lines of text, and pptx-preview garbled both chart
      // titles and carries a README that restricts its source.
      //
      // The painter is @aiden0z/pptx-renderer (Apache-2.0), its standalone
      // browser build with JSZip and ECharts inside it, loaded by dynamic
      // import because it ships only as a module. Three gaps were measured
      // and none is closed yet, because none has cost a reader anything:
      // a dashed chart series draws solid, chart axis labels draw smaller
      // than PowerPoint's, and a Calibri the machine does not have falls to
      // the next font in its stack. The last is why `DECK_FONTS` hands the
      // painter Carlito, which has Calibri's widths, behind the local face.
      //
      // `exclusive` for the page render's reason: a host's blanket
      // defaultMode cannot mean "raw for a ZIP".
      render: () => `<div data-slides="root" class="h-full w-full flex flex-col bg-base-200">
        <div data-slides="stage" class="flex-1 min-h-0 relative">
          <div data-slides="msg" class="absolute inset-0 grid place-items-center text-sm text-base-content/50">
            <span class="flex items-center gap-2"><span class="loading loading-spinner loading-sm"></span> Opening the deck…</span>
          </div>
        </div>
      </div>`,
      after: async (f, host) => {
        const root = host?.root?.querySelector('[data-slides="root"]');
        if (!root) return;
        const stage = root.querySelector('[data-slides="stage"]');
        const msg = root.querySelector('[data-slides="msg"]');
        if (!stage || !msg) return;
        const stale = () => !host.alive();
        const fail = (why) => { if (!stale()) msg.textContent = why; };
        try {
          const { bytes, size } = await ViewRegistry.fileBytes(f);
          if (stale()) return;
          const painter = await ViewRegistry.openDeck();
          if (stale()) return;
          // The pane goes in before the painter runs, since it fits the
          // slides to the width it measures; the loading line stays on top
          // until they are drawn.
          const pane = document.createElement('div');
          pane.className = 'absolute inset-0 overflow-auto p-3';
          const list = document.createElement('div');
          pane.append(list);
          stage.prepend(pane);
          let viewer;
          try {
            viewer = await painter.PptxViewer.open(bytes, list, {
              zipLimits: painter.RECOMMENDED_ZIP_LIMITS,
              fitMode: 'contain',
              scrollContainer: pane,
              fontFaces: ViewRegistry.deckFonts(),
              listOptions: { windowed: true },
            });
          } catch (e) {
            pane.remove();
            return fail('That file did not open as a deck. A .pptx is a ZIP, so a truncated or renamed file fails here.');
          }
          // The painter watches the pane's size for as long as it lives, so
          // it is let go when the pane leaves the page, which is how a mode
          // switch or a new file ends this render.
          if (typeof ResizeObserver !== 'undefined') {
            const ro = new ResizeObserver(() => {
              if (pane.isConnected) return;
              ro.disconnect();
              viewer.destroy();
            });
            ro.observe(pane);
          }
          if (stale()) { viewer.destroy(); return; }
          msg.remove();
          const slides = viewer.slideCount;
          host?.report([
            window.plural(slides, 'slide'),
            `${window.Traffic.fmtBytes(size)}`,
          ].join(' · '));
          host.root.__deck = { slides, goTo: (i) => viewer.goToSlide(i), viewer };
        } catch (e) {
          fail(e?.reader ? e.message : 'Could not read the deck: ' + ((e && e.message) || String(e)));
        }
      }
    },
  },

  // ---- decks: what the slides render needs --------------------------------

  // Pinned for the reason DOCX_PREVIEW is. The standalone build carries its
  // own JSZip and ECharts, so nothing rides beside it.
  PPTX_RENDERER: 'https://cdn.jsdelivr.net/npm/@aiden0z/pptx-renderer@1.3.0/dist/aiden0z-pptx-renderer.browser.es.js',
  CARLITO: 'https://cdn.jsdelivr.net/npm/@fontsource/carlito@5.3.0/files/carlito-latin-',
  async openDeck() {
    if (!this._deckPainter) {
      this._deckPainter = import(this.PPTX_RENDERER).catch((e) => {
        this._deckPainter = null;
        throw Object.assign(new Error('The slide painter did not load: ' + (e?.message || e)), { reader: true });
      });
    }
    const painter = await this._deckPainter;
    if (!painter?.PptxViewer) throw Object.assign(new Error('The slide painter loaded but exported nothing.'), { reader: true });
    return painter;
  },
  // The machine's own Calibri first, and Carlito where it has none: Carlito
  // is metric-compatible (OFL-1.1), so a line breaks where PowerPoint breaks
  // it. Calibri Light has no Carlito twin and takes the regular weight.
  deckFonts() {
    const face = (family, local, w) => ({
      family, source: `local('${local}'), url(${this.CARLITO}${w}-normal.woff2) format('woff2')`,
      descriptors: { weight: String(w) },
    });
    return [face('Calibri', 'Calibri', 400), face('Calibri', 'Calibri Bold', 700),
            face('Calibri Light', 'Calibri Light', 400)];
  },
});
