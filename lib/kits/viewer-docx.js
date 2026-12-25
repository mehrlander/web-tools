// kits/viewer-docx.js: the viewer's two Word modes (window.ViewerDocx). Page draws
// a .docx as the pages it prints to; Document reads it for its words alone.
//
// A kit of the viewer (alpineComponents/viewer.js, VIEW_KITS, which says when it
// loads and what it joins). kits/docx.js prepares the file for the painter Page uses.
window.ViewerDocx = (ViewRegistry) => ({
  modes: {
    page: {
      // A WORD DOCUMENT AS THE PAGES IT PRINTS TO. The reading view below
      // this recovers a .docx's structure and discards how it looked; this
      // one draws the file as Word prints it: page size and margins, the
      // header with the agency seal and the footer with its page number, the
      // grey bands and blue totals rows a form uses to say which cells to
      // fill, the fonts, the tab stops, and list numbering that continues
      // across table cells (the IT Addendum's questions are A, B, C, D, E;
      // the reading view says 1, 1, 1). It is the default for the reason the
      // sheet render is a workbook's: most of what this estate opens are
      // OFM's FORMS, and a form read for what it says is half the form.
      //
      // The painter is docx-preview (Apache-2.0, 75 KB, one dependency:
      // JSZip), from a PINNED build, and the file is prepared by kits/docx.js
      // before the painter sees it: content controls inside table rows and
      // cells, which the painter drops, are unwrapped, and Symbol-font
      // bullets are mapped to glyphs any font draws. The kit's header says
      // what was measured and where the two gaps came from.
      //
      // `exclusive` for the reason the sheet render is: a host's blanket
      // defaultMode cannot tell "raw for a text file" from "raw for a ZIP".
      // The reading view stays in the strip one tap away, not exclusive, on
      // the grid's reasoning one module up.
      render: () => `<div data-page="root" class="h-full w-full flex flex-col bg-base-200">
        <div data-page="stage" class="flex-1 min-h-0 relative">
          <div data-page="msg" class="absolute inset-0 grid place-items-center text-sm text-base-content/50">
            <span class="flex items-center gap-2"><span class="loading loading-spinner loading-sm"></span> Opening the document…</span>
          </div>
        </div>
      </div>`,
      after: async (f, host) => {
        const root = host?.root?.querySelector('[data-page="root"]');
        if (!root) return;
        const stage = root.querySelector('[data-page="stage"]');
        const msg = root.querySelector('[data-page="msg"]');
        if (!stage || !msg) return;
        const stale = () => !host.alive();
        const fail = (why) => { if (!stale()) msg.textContent = why; };

        try {
          const { bytes, size } = await ViewRegistry.fileBytes(f);
          if (stale()) return;
          const { painter, kit } = await ViewRegistry.openDocument();
          if (stale()) return;

          let prepared;
          try {
            prepared = await kit.prepare(bytes);
          } catch (e) {
            return fail('That file did not open as a document. A .docx is a ZIP, so a truncated or renamed file fails here.');
          }
          if (stale()) return;

          // Scoped per mount: the painter writes one stylesheet per document,
          // keyed by this class, and a page can hold three viewers.
          const uid = 'wd' + Math.random().toString(36).slice(2, 8);
          const pane = document.createElement('div');
          pane.className = 'absolute inset-0 overflow-auto';
          const styles = document.createElement('div');
          // `shell` carries the gesture-time transform and `body` the committed
          // zoom, on two elements because a transform written on a zoomed
          // element is measured in its zoomed pixels, and the anchor maths
          // below is in the pane's.
          const shell = document.createElement('div');
          const body = document.createElement('div');
          shell.append(body);
          pane.append(styles, shell);

          await painter.renderAsync(prepared.bytes, body, styles, {
            className: uid,
            inWrapper: true,
            // Each section as one tall page, the painter's default, and the
            // pages are then cut here (paginate, below). Word's saved break
            // markers are NOT honoured: measured across home's 30 forms they
            // reproduce Word's own page count in 14, missing where a break
            // fell inside a table and stale where the file was edited after
            // its last full save, and honouring them gave one form a page
            // 2.75 pages tall. Explicit page breaks and section breaks still
            // start a page, in this mode as in any.
            // An HTML part the file embeds would be drawn as a frame that runs its script here.
            renderAltChunks: false,
            ignoreLastRenderedPageBreak: true,
            renderHeaders: true, renderFooters: true,
            renderFootnotes: true, renderEndnotes: true,
            // Tab stops computed from the paragraph's stops rather than
            // approximated as a fixed width.
            experimental: true,
          });
          if (stale()) return;

          ViewRegistry.scrubLinks(body);
          // PAGES OF PAGE HEIGHT. The painter does not flow: a section is one
          // box that grows to its content. Cut each into pages here, at block
          // boundaries and at table rows, each page a clone of the box with
          // its header and footer, so a form reads as the pages it prints to
          // and the footer counts them. Measured at the body's own width,
          // before any scale, since the cut is in the page's pixels, and in
          // the document, since a detached box measures as nothing.
          const extra = document.createElement('style');
          extra.textContent = ViewRegistry.pageCss(uid);
          styles.append(extra);
          body.style.width = 'max-content';
          msg.remove();
          stage.replaceChildren(pane);
          ViewRegistry.paginate(body, uid);
          // The page number and the page count, written where the kit left its
          // sentinels for the PAGE and NUMPAGES fields: only now, with the
          // pages made, does anyone know either number.
          const sections = [...body.querySelectorAll(`section.${uid}`)];
          if (kit.PAGE_FIELD) {
            const marks = new RegExp(`${kit.PAGE_FIELD}|${kit.NUMPAGES_FIELD}`, 'g');
            sections.forEach((sec, i) => {
              const walk = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT);
              for (let t = walk.nextNode(); t; t = walk.nextNode()) {
                if (t.nodeValue.includes('\uE000')) {
                  t.nodeValue = t.nodeValue.replace(marks, m => m === kit.PAGE_FIELD ? String(i + 1) : String(sections.length));
                }
              }
            });
          }
          // FIT, THEN ZOOM. A page is drawn at its own width (8.5in is 816px)
          // and a docked pane or a phone is narrower, so the render is scaled
          // to fit rather than scrolled sideways; a pane wider than the page
          // leaves it at size. That fit is 1 on the reader's own scale, which
          // a pinch, a ctrl-wheel or a trackpad pinch moves between MINZ and
          // MAXZ, the PDF column's bounds (kits/pdf.js, `flow`).
          //
          // SCALED BY A TRANSFORM, NOT BY CSS ZOOM. A zoom re-lays out the
          // whole document, every page, table and run, and on a phone that is
          // longer than a frame, so a pinch that zoomed on each move landed on
          // the frames that survived and read as jumping between sizes. The
          // body is laid out once at its own width and drawn through
          // `transform: scale()`, which the compositor applies with no layout
          // at all; `shell` is sized to the scaled extent so the pane scrolls
          // over it, and centres it while it is narrower than the pane. The
          // PDF column can afford zoom because its pages are canvases.
          const MINZ = 0.5, MAXZ = 4;
          body.style.transformOrigin = '0 0';
          const nat = body.getBoundingClientRect();
          const natW = nat.width || 1, natH = nat.height || 1;
          shell.style.margin = '0 auto';
          let fitScale = 1, z = 1;
          const scale = () => fitScale * z;
          const apply = () => {
            const k = scale();
            body.style.transform = `scale(${k})`;
            shell.style.width = (natW * k) + 'px';
            shell.style.height = (natH * k) + 'px';
          };
          // The same guard kits/pdf.js puts on its own observer, and for the
          // same reason: an observation whose width matches the last one has
          // nothing to recompute, and `apply()` writes shell.style.width, which
          // is inside the pane it measures. Redundant work here is not free,
          // it is a write during the observer's delivery, which is what a
          // browser reports as `ResizeObserver loop completed with undelivered
          // notifications` (a reader met that as a banner on 2026-09-10).
          //
          // NOT AN rAF DEFERRAL, deliberately, and the difference is worth
          // keeping straight. Deferring the write out of delivery silences the
          // notice whether or not the underlying change converges, so where a
          // write CAN feed back into its own measurement, as this one can when
          // a scrollbar appears or goes, deferring would trade a visible notice
          // for a silent frame-by-frame ping-pong. A guard skips the work
          // instead of hiding it. mehrlander/home's deck sync takes the rAF,
          // because that write lands on <html> and cannot resize what it reads.
          let lastAvail = null;
          const refit = () => {
            if (!pane.isConnected) return;
            const avail = pane.clientWidth - 16;
            if (avail === lastAvail) return;
            lastAvail = avail;
            fitScale = avail > 0 && natW > avail ? avail / natW : 1;
            apply();
          };
          refit();
          if (typeof ResizeObserver !== 'undefined') {
            const ro = new ResizeObserver(() => { if (pane.isConnected) refit(); else ro.disconnect(); });
            ro.observe(pane);
          }
          // The browser's own pinch and double-tap zoom are switched off;
          // single-finger pans stay native. Two fingers are taken over below.
          pane.style.touchAction = 'pan-x pan-y';

          // The readout and the way back out, the pdf mode's pill: shown
          // whenever the page is off fit width, since a zoom level is a state
          // a reader can get stuck in, and hidden at fit.
          const zoomPill = document.createElement('div');
          zoomPill.className = 'viewer-page-zoom hidden absolute bottom-3 left-3 z-20';
          zoomPill.innerHTML = `
            <button data-page="zoomreset" type="button" data-title-tip="Fit to width"
                    class="btn btn-xs gap-1 rounded-full border-base-300 bg-base-100/90
                           font-mono tabular-nums shadow-lg backdrop-blur">
              <i class="ph ph-arrows-in-simple"></i><span data-page="zoomlevel">100%</span>
            </button>`;
          stage.append(zoomPill);
          const zoomLevel = zoomPill.querySelector('[data-page="zoomlevel"]');
          const showZoom = () => {
            zoomPill.classList.toggle('hidden', Math.abs(z - 1) < 0.001);
            zoomLevel.textContent = Math.round(z * 100) + '%';
          };

          // Zoom about a point: `at` is the content point (in the body's own,
          // unscaled pixels) that has to sit under the pane point `to` after
          // the change. A wheel takes both from the pointer at that moment; a
          // pinch fixes `at` when the second finger lands and moves `to` with
          // the fingers, which is what makes a pinch-and-drag pan as well as
          // zoom. Exact in both axes, since the transform is a pure scale.
          const clamp = (nz) => Math.max(MINZ, Math.min(MAXZ, nz));
          const paneXY = (cx, cy) => {
            const r = pane.getBoundingClientRect();
            return { x: cx == null ? r.width / 2 : cx - r.left, y: cy == null ? r.height / 2 : cy - r.top };
          };
          const contentAt = (to) => ({ x: (pane.scrollLeft + to.x) / scale(), y: (pane.scrollTop + to.y) / scale() });
          const zoomTo = (nz, to, at) => {
            const want = clamp(nz);
            if (!(want > 0)) return;
            z = want;
            apply();
            const k = scale();
            pane.scrollLeft = Math.max(0, at.x * k - to.x);
            pane.scrollTop = Math.max(0, at.y * k - to.y);
            showZoom();
          };
          const applyZoom = (nz, cx, cy) => {
            const to = paneXY(cx, cy);
            zoomTo(nz, to, contentAt(to));
          };
          zoomPill.querySelector('[data-page="zoomreset"]').addEventListener('click', () => applyZoom(1));

          // One frame per gesture step, whatever the event rate.
          let pending = null, frame = 0;
          const schedule = (fn) => {
            pending = fn;
            if (frame) return;
            frame = requestAnimationFrame(() => { frame = 0; const f = pending; pending = null; f && f(); });
          };

          // Desktop: ctrl or cmd plus the wheel, which is also how macOS
          // delivers a trackpad pinch. deltaMode normalized, since a mouse
          // reports lines where a trackpad reports pixels.
          pane.addEventListener('wheel', (e) => {
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
            const nz = z * Math.exp(-dy * 0.01), cx = e.clientX, cy = e.clientY;
            schedule(() => applyZoom(nz, cx, cy));
          }, { passive: false });

          // Touch: read from touch events and cancelled while two fingers are
          // down, NOT from pointer events. With panning permitted, the browser
          // may decide the two fingers are a scroll, and the moment it does it
          // fires pointercancel and stops reporting them, so a pointer-event
          // pinch died mid-gesture until the reader lifted and tried again.
          // preventDefault on the two-finger touchstart and touchmove keeps
          // the gesture ours from the first frame. Scale follows the ratio of
          // the finger distance to its value when the second finger landed;
          // the point under the fingers then is the point under them now.
          let pinch = null;
          const mid = (t) => {
            const [a, b] = [t[0], t[1]];
            return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
                     x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
          };
          pane.addEventListener('touchstart', (e) => {
            if (e.touches.length !== 2) return;
            e.preventDefault();
            const m = mid(e.touches);
            const to = paneXY(m.x, m.y);
            pinch = { d: m.d, z, at: contentAt(to) };
            // Promoted for the gesture only: a whole document as a layer is
            // memory a reader pays while scrolling too, so it is dropped at
            // the end.
            body.style.willChange = 'transform';
          }, { passive: false });
          pane.addEventListener('touchmove', (e) => {
            if (!pinch || e.touches.length < 2) return;
            if (e.cancelable) e.preventDefault();
            const m = mid(e.touches);
            const nz = pinch.z * (m.d / pinch.d), to = paneXY(m.x, m.y), at = pinch.at;
            schedule(() => zoomTo(nz, to, at));
          }, { passive: false });
          const endPinch = (e) => {
            if (!pinch || e.touches.length >= 2) return;
            pinch = null;
            body.style.willChange = '';
          };
          pane.addEventListener('touchend', endPinch);
          pane.addEventListener('touchcancel', endPinch);

          const pages = body.querySelectorAll(`section.${uid}`).length;
          const survey = prepared.report.survey;
          const controls = survey?.controls?.length || 0;
          host?.report([
            window.plural(pages, 'page'),
            controls ? window.plural(controls, 'control') : null,
            `${window.Traffic.fmtBytes(size)}`,
          ].filter(Boolean).join('\u00a0\u00b7 '));

          // WHERE A CITE LANDS: a phrase, matched on alphanumerics against the
          // paragraphs and cells the painter drew, shortest match first, so a
          // heading wins over the sentence quoting it. Published on the root
          // the way the sheet modes publish `__sheets`, so a host with a cite
          // reads `__doc.locate` off a document and needs no third idiom.
          const locate = async (address) => {
            if (stale()) return null;
            const text = typeof address === 'string' ? address : address?.text;
            const needle = ViewRegistry.normText(text);
            if (!needle) return null;
            let el = null;
            for (const n of body.querySelectorAll('p, td, th, h1, h2, h3, h4, h5, h6')) {
              if (!ViewRegistry.normText(n.textContent).includes(needle)) continue;
              if (!el || n.textContent.length < el.textContent.length) el = n;
            }
            if (!el) return null;
            ViewRegistry.landOnCell(pane, el);
            const at = [...body.querySelectorAll(`section.${uid}`)].findIndex(s => s.contains(el));
            return { text, page: at < 0 ? null : at + 1 };
          };
          host.root.__doc = { pages, survey, locate, zoom: () => z, setZoom: (nz) => applyZoom(nz) };
        } catch (e) {
          fail(e?.reader ? e.message : 'Could not read the document: ' + ((e && e.message) || String(e)));
        }
      }
    },
    docx: {
      // THE SAME DOCUMENT AS WHAT IT SAYS. Until 2026-09-04 this was the only
      // Word view, and it stays because a document read for its words is
      // better read this way: one column, the pane's own type size, no page
      // furniture. It came up against a packet of budget submittals where 30
      // of 70 files are .docx, .xlsx or .xlsm, and the page reading them had
      // grown its own reader rather than gain one here.
      //
      // What it recovers, stated because the pane should not imply more
      // fidelity than it has: mammoth reads a .docx for its STRUCTURE and
      // discards the styling. Headings, lists, tables and emphasis survive.
      // Page breaks, fonts, headers, footers, shading and list numbering
      // formats do not; the page render above is where those are.
      //
      // Not `exclusive`, because the page render above is, on the grid's
      // reasoning for the workbook pair.
      // Every rule the rendered document gets is here, and deliberately plain:
      // this is a reading surface for somebody else's document, so styling of
      // ours would be a claim about how it looked. Tables get rules and tabular
      // numerals, the one place a default actively misleads, since a column of
      // right-aligned dollars is unreadable in proportional figures.
      render: () => `<div data-docx="root" class="h-full w-full overflow-auto bg-base-100">
        <style>
          [data-docx="body"] { font-size: 13px; line-height: 1.55; }
          [data-docx="body"] p { margin: .6em 0; }
          [data-docx="body"] h1, [data-docx="body"] h2, [data-docx="body"] h3 { font-weight: 600; margin: 1.1em 0 .4em; }
          [data-docx="body"] h1 { font-size: 1.25em; }
          [data-docx="body"] h2 { font-size: 1.1em; }
          [data-docx="body"] ul, [data-docx="body"] ol { margin: .6em 0; padding-left: 1.4em; }
          [data-docx="body"] ul { list-style: disc; }
          [data-docx="body"] ol { list-style: decimal; }
          [data-docx="body"] a { color: var(--color-primary); text-decoration: underline; }
          [data-docx="body"] table { border-collapse: collapse; margin: .8em 0; font-variant-numeric: tabular-nums; }
          [data-docx="body"] td, [data-docx="body"] th { border: 1px solid var(--color-base-300); padding: .25em .5em; vertical-align: top; }
          /* A WORD TABLE CELL HOLDS A SENTENCE, so it wraps, and the table is
             held to the pane rather than growing to its widest cell. This is
             the one place a document table and a SPREADSHEET table want
             opposite rules: a sheet cell holds a value and must NOT wrap,
             since a wrapped figure breaks its column. The case that settled
             it is an IT budget addendum whose every question table is prose,
             which without this ran off the side of the pane. */
          [data-docx="body"] table { width: 100%; table-layout: fixed; }
          [data-docx="body"] td { overflow-wrap: anywhere; }
          [data-docx="body"] img { max-width: 100%; height: auto; }
        </style>
        <div data-docx="msg" class="grid h-full place-items-center text-sm text-base-content/50">
          <span class="flex items-center gap-2"><span class="loading loading-spinner loading-sm"></span> Opening the document…</span>
        </div>
        <div data-docx="body" class="hidden px-4 py-3"></div>
      </div>`,
      after: async (f, host) => {
        const root = host?.root?.querySelector('[data-docx="root"]');
        if (!root) return;
        const msg = root.querySelector('[data-docx="msg"]');
        const body = root.querySelector('[data-docx="body"]');
        if (!msg || !body) return;

        // Same staleness guard the pdf and xlsx modules carry: switching rows
        // is faster than fetching and unzipping, so a superseded render must
        // stop rather than paint the previous file over the current one.
        const stale = () => !host.alive();
        const fail = (why) => { if (!stale()) msg.textContent = why; };
        try {
          const { bytes } = await ViewRegistry.fileBytes(f);
          if (stale()) return;

          const lib = window.mammoth;
          if (!lib) return fail('The Word reader loaded but exported nothing.');

          let value;
          try {
            // Word embeds diagrams as EMF and WMF, Windows metafile formats no
            // browser draws. mammoth's default hands them through as an <img>
            // with a content type the browser rejects, which renders as a
            // broken-image icon: worse than nothing, because it reads as a
            // failure of this pane rather than as a format the web does not
            // have. Drawable types inline; anything else becomes nothing.
            const DRAWABLE = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp'];
            ({ value } = await lib.convertToHtml({ arrayBuffer: bytes.buffer }, {
              convertImage: lib.images.imgElement(image =>
                image.read('base64').then(data => (
                  DRAWABLE.includes(image.contentType)
                    ? { src: 'data:' + image.contentType + ';base64,' + data }
                    : {}))),
            }));
          } catch (e) {
            return fail('That file did not open as a document. A .docx is a ZIP, so a truncated or renamed file fails here.');
          }
          if (stale()) return;

          body.innerHTML = window.DOMPurify ? DOMPurify.sanitize(value) : '';
          if (!window.DOMPurify) return fail('The sanitizer did not load, so the document was not rendered.');
          msg.classList.add('hidden');
          body.classList.remove('hidden');
        } catch (e) {
          fail(e?.reader ? e.message : 'Could not read the document: ' + ((e && e.message) || String(e)));
        }
      }
    },
  },

  // ---- documents: what the page render needs ------------------------------

  // The three things, in an order that matters: the painter's UMD build reads
  // a JSZip GLOBAL the moment its script runs, so the two cannot ride
  // `assets`, which loads in parallel; and the kit prefers that same global,
  // so one copy of JSZip serves both. Pinned, not @latest: a painter that
  // changes under a page changes what a reader sees with no commit here.
  JSZIP_UMD: 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
  DOCX_PREVIEW: 'https://cdn.jsdelivr.net/npm/docx-preview@0.4.0/dist/docx-preview.min.js',
  async openDocument() {
    if (typeof JSZip === 'undefined') await this.loadAsset(this.JSZIP_UMD);
    if (!window.docx?.renderAsync) await this.loadAsset(this.DOCX_PREVIEW);
    if (!window.docxKit) await this.loadLib('kits/docx.js');
    if (!window.docx?.renderAsync) throw Object.assign(new Error('The Word painter loaded but exported nothing.'), { reader: true });
    return { painter: window.docx, kit: window.docxKit };
  },

  // Hyperlinks come out of the file as written, and the painter copies them
  // to `href` unchecked. On an origin whose localStorage holds a GitHub
  // token, a `javascript:` target in somebody's document is a script we would
  // run for them, so anything but a web, mail or same-page address is
  // dropped, and what remains opens in a new tab.
  scrubLinks(rootEl) {
    for (const a of rootEl.querySelectorAll('a[href]')) {
      const href = (a.getAttribute('href') || '').trim();
      if (/^(https?:|mailto:)/i.test(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      else if (!href.startsWith('#')) a.removeAttribute('href');
    }
  },

  // Cut every page box in `body` into pages of its own height. A box that
  // fits is left alone; one that overflows is cut at the first block whose
  // bottom passes the content limit, and a table at that block is cut at its
  // first overflowing row, the rows after it carried into a cloned table
  // shell. Each new page is a shallow clone of the box with the header and
  // footer cloned into it, so it carries the same margins and chrome. A block
  // taller than a page on its own is left whole on a page that grows to hold
  // it, since the boxes are min-height and never clip. Returns the page count.
  paginate(body, uid) {
    const sections = [...body.querySelectorAll(`section.${uid}`)];
    let count = 0;
    for (const sec of sections) {
      let cur = sec;
      count++;
      // Bounded, since a page that never fits would otherwise cut forever.
      for (let guard = 0; guard < 1000; guard++) {
        const next = this.splitPage(cur);
        if (!next) break;
        cur.after(next);
        cur = next;
        count++;
      }
    }
    return count;
  },

  // One cut: the page that follows `sec`, or null when `sec` fits.
  splitPage(sec) {
    const article = sec.querySelector(':scope > article');
    if (!article) return null;
    const cs = getComputedStyle(sec);
    const pageH = parseFloat(cs.minHeight) || 0;
    if (!pageH) return null;
    const secTop = sec.getBoundingClientRect().top;
    const artRect = article.getBoundingClientRect();
    const footer = sec.querySelector(':scope > footer');
    let footBand = 0;
    if (footer) {
      const f = getComputedStyle(footer);
      footBand = Math.max(0, footer.offsetHeight + (parseFloat(f.marginBottom) || 0));
    }
    // What the article may fill: the page less what sits above it, the
    // footer's band, and the bottom margin.
    const limit = pageH - (artRect.top - secTop) - (parseFloat(cs.paddingBottom) || 0) - footBand;
    if (artRect.height <= limit + 1) return null;

    const blocks = [...article.children];
    const over = (el) => el.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(el).marginBottom) || 0) - artRect.top > limit + 0.5;
    const idx = blocks.findIndex(over);
    if (idx < 0) return null;

    let carry;
    const b = blocks[idx];
    if (b.tagName === 'TABLE') {
      const rows = [...b.querySelectorAll(':scope > tbody > tr, :scope > tr')];
      const cut = rows.findIndex(over);
      if (cut > 0) {
        const shell = b.cloneNode(false);
        for (const c of b.children) if (c.tagName !== 'TBODY' && c.tagName !== 'TR') shell.appendChild(c.cloneNode(true));
        const from = rows[cut].parentElement;
        const into = from.tagName === 'TBODY' ? from.cloneNode(false) : shell;
        if (into !== shell) shell.appendChild(into);
        rows.slice(cut).forEach(tr => into.appendChild(tr));
        carry = [shell, ...blocks.slice(idx + 1)];
      } else if (idx === 0) {
        // A first row taller than the page: nothing to cut before it.
        carry = blocks.slice(1);
      } else {
        carry = blocks.slice(idx);
      }
    } else if (idx === 0) {
      carry = blocks.slice(1);
    } else {
      carry = blocks.slice(idx);
    }
    if (!carry.length) return null;

    const page = sec.cloneNode(false);
    const header = sec.querySelector(':scope > header');
    if (header) page.appendChild(header.cloneNode(true));
    const art = article.cloneNode(false);
    carry.forEach(el => art.appendChild(el));
    page.appendChild(art);
    if (footer) page.appendChild(footer.cloneNode(true));
    return page;
  },

  // What this pane adds over the painter's own stylesheet: the wrapper sits
  // on the pane's ground rather than the painter's gray, pages keep a shadow
  // so their edges read, and a cite's landing mark, which composites over
  // whatever the paragraph is filled with (the sheet render's reasoning).
  pageCss(uid) {
    // Tailwind's preflight puts max-width:100% on every image, and the painter
    // wraps a floating image in a zero-width positioning box, so a header
    // logo collapsed to nothing on every page it drew. Its own width wins.
    return `.${uid}-wrapper{background:transparent;padding:12px 8px 0}` +
      `.${uid}-wrapper img{max-width:none}` +
      `.${uid}-wrapper>section.${uid}{box-shadow:0 1px 6px rgba(0,0,0,.35);margin-bottom:16px}` +
      `.${uid}-wrapper .landed{outline:2px solid #c2410c;outline-offset:-2px;` +
        `box-shadow:inset 0 0 0 9999px rgba(253,224,71,.38)}`;
  },
});
