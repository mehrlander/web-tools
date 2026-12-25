// kits/stage-transform.js: a staged item taken into the transform workbench
// (window.StageTransform), over the Stage in a deck of its own.
// alpineComponents/transform-workbench.js is the workbench.
//
// A part of the Stage (alpineComponents/stage.js, STAGE_PARTS, which says when it
// opens): its members become the Stage's own, so `this` is the Stage.
window.StageTransform = {
  members() {
    const { KIND_WORDS } = window.StageIntake;
    return {
      _tfDeck: null,

      // A TAKEOVER ON THE SAME KIT THE PREVIEW USES, not a second overlay. The
      // tool wants the viewport (a tab strip, an editor, a table), and
      // kits/swipe-deck.js already owns what a takeover has to get right here:
      // the header with a title, Escape and the phone Back button,
      // history-backed dismissal, and correct nesting, so opening the workbench
      // from an open reader drills rather than stacking two scrims. A deck of
      // one, since a workbench is not a set to walk.
      //
      // Mounted fresh on each open, and that is right rather than a compromise:
      // the tool persists its tab SOURCES in localStorage and deliberately
      // never persists data, and every open here arrives carrying an item to
      // load. It is also what keeps the one-instance rule true, since the tool
      // addresses its viewer and table by document id: the previous deck is
      // dropped before the next is built.
      async openTransform(it) {
        if (this.tfBusy || !it) return;
        const toast = Alpine.store('toast');
        this.tfBusy = true;
        try {
          await this.loadTransformDeps();
          if (!window.swipeDeck && window.gh?.load) await window.gh.load('kits/swipe-deck.js', { retry: true });
          if (!window.swipeDeck) throw new Error('the takeover kit is unavailable');
          const kind = window.StageIntake.transformKindOf(it);
          let host = null;
          const parent = window.swipeDeck.top();
          const opts = {
            count: 1,
            icon: 'ph-function',
            title: it.name,
            subtitle: KIND_WORDS[kind] || '',
            // The workbench owns its own scrolling and lays out against a
            // definite height, so the slide keeps out of the vertical axis the
            // way the reader's does.
            slideScroll: false,
            // Padded, so the controls row does not sit on the deck's header rule.
            innerClass: 'h-full w-full min-w-0 p-2',
            render: (n, slide) => {
              // Single quotes only: panelHTML embeds this verbatim inside a
              // double-quoted x-data attribute. An injected subtree needs an
              // explicit initTree, since Alpine has already walked this one.
              // formerKey moves tabs saved under the app's old name to
              // app-transform the first time the workbench opens in a browser.
              // Remove it once the owner has opened the workbench after this
              // deploys, in every browser that held saved tabs, and seen them
              // restored (web-tools PR #833 names the steps).
              slide.innerHTML = window.TransformWorkbench.panelHTML(
                "{ persist: true, storageKey: 'app-transform', formerKey: 'show-repo-transform' }");
              Alpine.initTree(slide);
              host = slide;
            },
            release: (n, el) => { el.replaceChildren(); },
            onClose: () => { this._tfDeck = null; },
          };
          this._tfDeck = parent ? window.swipeDeck.drill(parent, opts) : window.swipeDeck.open(opts);
          // LOOKED FOR UNTIL IT APPEARS, not after one tick. The deck builds
          // its slide on a later frame than open() returns.
          // Bounded at about two seconds, after which not mounting is real.
          let wb = null;
          for (let f = 0; f < 120 && !wb; f++) {
            await new Promise(r => requestAnimationFrame(r));
            wb = host?.querySelector('.tf-root')?.__workbench;
          }
          if (!wb) throw new Error('the workbench did not mount');
          // processText, not loadRows: it carries the tool's own sniff chain
          // (a bundle rehydrates whole, a base64 gzip decompresses first, JSON
          // and delimited text both parse), which is exactly the set the chip
          // recognizes. Handing over the raw text keeps ONE reader of those
          // shapes rather than teaching the stage a second one. A workbook is
          // bytes, which that chain cannot read, so it has its own way in.
          if (kind === 'workbook') await this.loadWorkbookIntoBench(wb, it);
          else await wb.processText(String(it.text || '').trim());
        } catch (e) {
          this._tfDeck?.close?.();
          this._tfDeck = null;
          toast('warning', 'Transform: ' + (e?.message || e), 'alert-error', 5000);
        }
        this.tfBusy = false;
      },

      // A WORKBOOK'S SHEETS AS THE WORKBENCH'S BATCHES, one per sheet and kept
      // apart (combine off), since two sheets are rarely one table. The rows
      // are XlsxExtract.sheetTables', which keeps each cell's type so a pivot
      // sums numbers rather than formatted strings. Parsed here from the
      // staged bytes, in the page: nothing leaves the device. The toast names
      // what was loaded and what was not, hidden sheets included, because a
      // hidden sheet arriving unannounced is the surprise worth preventing.
      async loadWorkbookIntoBench(wb, it) {
        const VR = window.ViewRegistry;
        if (!window.xlsxKit) await VR.loadLib('kits/xlsx.js');
        if (!window.XlsxExtract) await VR.loadLib('kits/xlsx-extract.js');
        const tables = window.XlsxExtract.sheetTables(await window.xlsxKit.readZip(it.bytes));
        const full = tables.filter(t => t.rows.length);
        if (!full.length) throw new Error(it.name + ' has no sheet with values in it');
        await wb.loadBatches(full.map(t => ({ name: t.name, rows: t.rows })), { label: it.name });
        const hidden = full.filter(t => t.hidden).map(t => t.name);
        const empty = tables.length - full.length;
        const bits = [window.plural(full.length, 'sheet')];
        if (hidden.length) bits.push('hidden: ' + hidden.join(', '));
        if (empty) bits.push(empty + ' empty left out');
        Alpine.store('toast')('info', 'Workbench: ' + bits.join('; '), 'alert-info', 5000);
      },

      // THE WORKBENCH EXPECTS ITS HOST TO HAVE BROUGHT ITS OWN LIBRARIES, and
      // both are ones this shell does not otherwise load. PapaParse is the parse
      // path's, called without a guard, so a missing Papa throws rather than
      // degrading. Tabulator is the table's, and its absence is worse than an
      // error: the render hook reads `typeof Tabulator === "undefined"` and
      // RETURNS, so the tool draws its whole chrome around an empty pane and
      // says nothing. That is why the scenario asserts the DRAWN rows rather
      // than the parsed ones.
      //
      // Same CDN URLs the shared viewer uses for its own table mode, so
      // loadAsset's cache is one cache and a reader who has opened a CSV
      // elsewhere in the app pays nothing here.
      async loadTransformDeps() {
        // Named here so the app's pre-build reaches it: dist/app.js holds only
        // the lib files the app names. A no-op when the bundle carries it.
        if (!window.TransformWorkbench && window.gh?.load) await window.gh.load('alpineComponents/transform-workbench.js', { retry: true });
        if (!window.TransformWorkbench) throw new Error('the workbench is not loaded');
        const assets = [];
        if (!window.Papa) assets.push('https://cdn.jsdelivr.net/npm/papaparse@5/papaparse.min.js');
        if (typeof window.Tabulator === 'undefined') assets.push(
          'https://unpkg.com/tabulator-tables@6.3.0/dist/css/tabulator_simple.min.css',
          'https://unpkg.com/tabulator-tables@6.3.0/dist/js/tabulator.min.js');
        await Promise.all(assets.map(u => window.ViewRegistry.loadAsset(u)));
      },
    };
  },
};
