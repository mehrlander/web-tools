// kits/viewer-structure.js: the viewer's Structure mode, what a workbook is made of
// (window.ViewerStructure). Overview picks the readings to share, Links says which
// sheets feed which, and Details lists the parts.
//
// A kit of the viewer (alpineComponents/viewer.js, VIEW_KITS, which says when it
// loads and what it joins). kits/viewer-workbook.js opens the file.
window.ViewerStructure = (ViewRegistry) => ({
  modes: {
    'xlsx-structure': {
      // WHAT THE FILE IS MADE OF, which is the half the grid cannot show. The
      // grid draws the values; this draws the parts, each sheet's own
      // properties, the sources the workbook reaches outside itself, and what
      // each column holds. kits/xlsx.js has returned all of it as plain rows
      // since 2026-08-15 and nothing rendered any of it, so until 2026-09-13
      // the only way to see a pivot's source range, a hidden sheet, or a web
      // query was a browser console.
      //
      // Tabulator draws the tables: they are wide, and what a wide table needs
      // (sort, copy, hide a column) is what a grid's header menu gives.
      render: () => `<div data-xs="root" class="h-full w-full flex flex-col bg-base-200">
        <div data-xs="tabs" class="hidden shrink-0 flex-wrap items-center gap-1 px-2 py-1.5 border-b border-base-300 bg-base-100"></div>
        <div data-xs="stage" class="flex-1 min-h-0 overflow-auto">
          <div data-xs="msg" class="p-6 text-sm text-base-content/50 flex items-center gap-2">
            <span class="loading loading-spinner loading-sm"></span> Opening the workbook…
          </div>
        </div>
      </div>`,
      after: async (f, host) => {
        const root = host?.root?.querySelector('[data-xs="root"]');
        if (!root) return;
        const el = (k) => root.querySelector(`[data-xs="${k}"]`);
        const stage = el('stage'), msg = el('msg'), tabs = el('tabs');
        if (!stage || !msg) return;

        // The same staleness guard the grid, pdf and docx modules carry:
        // unzipping a workbook outlasts a row change in a list, and a
        // superseded render must stop rather than paint the previous file's
        // parts over the current one.
        const stale = () => !host.alive();
        const fail = (why) => { if (!stale()) msg.textContent = why; };
        const esc = ViewRegistry.esc;

        try {
          const { xl, sheets, size, result } = await ViewRegistry.openWorkbook(f, host, ViewRegistry.progressInto(msg));
          if (stale()) return;
          const K = window.xlsxKit;
          const queries = xl.powerQuery?.sections || [];

          // The selection kit is an ENHANCEMENT, like the title-tip kit the grid
          // loads: without it Links and Details still draw and only the
          // Overview has nothing to say. Awaiting it unguarded would mean
          // one unreachable CDN turns a readable workbook into an error pane.
          if (!window.XlsxExtract) await ViewRegistry.loadLib('kits/xlsx-extract.js').catch(() => {});
          if (stale()) return;
          const X = window.XlsxExtract || null;

          // THE NAMES CHECK, an enhancement on the same terms: whose names
          // this workbook holds, read before anything is picked to share. The
          // name lists are a fetch of about 430 KB, bounded so a slow CDN
          // costs a few seconds rather than the mode; without them the check
          // still finds addresses, comment authors and the file's properties,
          // and says so. `people` stays null only when the check itself did
          // not run, which the People tab and the roster report as unknown
          // rather than as "none found".
          if (!window.XlsxPeople) await ViewRegistry.loadLib('kits/xlsx-people.js').catch(() => {});
          if (stale()) return;
          const P = window.XlsxPeople || null;
          let people = null, peopleErr = 'did not load', linksErr = '';
          const left = (e, what) => window.__note?.(e, { where: 'kits/viewer-structure.js', why: what + ' of ' + f.name + ' is not shown' });
          if (P) {
            const lists = await Promise.race([
              P.loadLists().catch(e => { left(e, 'Whom the text names'); return null; }),
              new Promise(r => setTimeout(() => r(null), 8000)),
            ]);
            if (stale()) return;
            try { people = P.scan(result, { lists }); }
            catch (e) { peopleErr = 'could not be made: ' + (e?.message || e); left(e, 'The names check'); }
          }
          // The sheets a finding sits on, for the roster's mark. A cached
          // field belongs to its cache, which is picked on its own.
          const peopleSheets = new Set((people?.findings || [])
            .filter(f => f.sheet && !f.object && f.kind !== 'property').map(f => f.sheet));

          // THE LINKS AND THE GIST, a third enhancement on the same terms:
          // which sheets feed which, and what each sheet holds. Without it the
          // Overview still lists the sheets and the share still works; only
          // the links and each sheet's shape go unsaid.
          if (!window.XlsxMap) await ViewRegistry.loadLib('kits/xlsx-map.js').catch(() => {});
          if (stale()) return;
          const M = window.XlsxMap || null;
          let gists = [], links = [];
          if (M) {
            try { gists = M.gist(result); links = M.links(result); }
            catch (e) { links = []; linksErr = 'The links could not be read: ' + (e?.message || e); left(e, 'The map'); }
          }
          const gistOf = (name) => gists.find(g => g.name === name) || null;

          // WHAT IS EASY TO SEND WITHOUT LOOKING, in the one warning colour.
          // People's names, a hidden sheet, and hidden rows or columns on a
          // visible one are each something an extract carries that the reader
          // may never have seen on screen. Each wears the same yellow chip,
          // says which it is in a word or an icon, and says where in a
          // title-tip, which a tap opens on a phone. Asked for 2026-10-23.
          // Yellow by name rather than the theme's `warning`, which this
          // app's theme draws as peach: the ask was for yellow, and a chip
          // that reads as a pale tan does not stand out.
          const warn = (text, tip, icon) => `<span class="inline-flex items-center gap-0.5 rounded bg-yellow-300 px-1 font-mono text-xs font-normal text-yellow-950"${
            tip ? ` data-title-tip="${esc(tip)}"` : ''}${!text && tip ? ` aria-label="${esc(tip)}"` : ''}>${
            icon ? `<i class="ph ${icon}" aria-hidden="true"></i>` : ''}${esc(text || '')}</span>`;
          const namesOn = (name) => (people?.findings || []).filter(f => f.sheet === name && !f.object && f.kind !== 'property');
          const nameWhere = (f) => P.where(f) + (f.header || f.label ? ` ${f.header || f.label}` : '');
          const namesTip = (name) => {
            const all = [...new Set(namesOn(name).flatMap(f => f.names))];
            return 'Names: ' + all.slice(0, 8).join('; ') + (all.length > 8 ? `; and ${all.length - 8} more` : '');
          };
          const hiddenCells = (g) => !g ? '' : [
            g.hiddenRows.length && `${g.hiddenRows.length === 1 ? 'row' : 'rows'} ${g.hiddenRows.slice(0, 8).join(', ')}${g.hiddenRows.length > 8 ? ', …' : ''}`,
            g.hiddenCols.length && `${g.hiddenCols.length === 1 ? 'column' : 'columns'} ${g.hiddenCols.slice(0, 8).join(', ')}${g.hiddenCols.length > 8 ? ', …' : ''}`,
          ].filter(Boolean).join(' · ');

          // Which sheet the Columns view profiles, and which of its rows holds
          // the headings. Both are the reader's to say rather than the kit's to
          // guess: row 1 of a form is a title band spanning A:M, so profiling
          // against it names one column and leaves the rest blank, which is
          // what the first real workbook opened here did. Held out so the
          // controls rebuild the table without re-reading the workbook.
          let pick = 0;
          let headerRow = 1;
          const profileRows = () => sheets[pick] ? K.profileRows(sheets[pick].s, xl, headerRow) : [];

          // EVERY TAB STAYS IN THE STRIP, including the empty ones, disabled
          // and showing a zero. The strip is what answers "does this workbook
          // have pivots at all", and a tab that hides itself when empty cannot
          // say no; it just looks like a workbook with fewer views.
          // `String Ids` is the one column of views.connections that belongs in
          // a console rather than a table: it is every shared-string index the
          // sheet touches, so one cell runs to hundreds of numbers and sets the
          // row height for the whole table. The `Strings` count beside it is
          // the fact a reader wanted.
          const sheetRows = () => K.views.connections(result)
            .map(({ 'String Ids': _ids, ...rest }) => rest);

          // The caches that actually carry rows. A workbook saved to refresh on
          // open has a definition and nothing behind it, which is a different
          // answer from "the pivot has no rows", so those caches are not
          // offered rather than offered empty.
          const caches = Object.keys(xl.pivotCaches || {})
            .filter(part => K.pivotRecords(xl, part));
          let cache = 0;
          // 500, not the kit's own 20,000: this is a table in a pane, and a
          // reader who needs every row wants the sheet the cache was built
          // from, which the Pivots tab names.
          const RECORD_ROWS = 500;
          const recordRows = () => {
            const got = caches.length ? K.pivotRecords(xl, caches[cache], { limit: RECORD_ROWS }) : null;
            return got ? got.rows : [];
          };

          // ---- EXTRACT: sheets first, related objects by explicit choice --
          // Each sheet carries its own kinds of reading. Pivots and caches
          // appear under associated sheets for orientation, but selecting a
          // sheet never silently includes an object that may hold other data.
          const survey = X ? X.catalog(result) : null;
          const SHEET_KINDS = survey ? survey.kinds.filter(k => k.scope === 'sheet') : [];
          const cellCount = (sheetName, kindId) =>
            survey.sheets.find(s => s.name === sheetName)?.counts[kindId] || 0;

          // A RECEIVING REPO'S STANDING PICK. A repo's .web-tools.json may
          // declare `receptions`: for a workbook whose sheets match, which
          // sheets to take, which to leave, and where the extract lands. The
          // receiver declares it and this tab runs it, so nothing about any
          // one workbook lives in this file. Collected across the estate the
          // way appView is, so a workbook dropped while browsing any repo
          // still meets the reception another repo declared; the current
          // repo's own config is read too, for a shell with no estate cache.
          const declared = () => {
            const seen = new Map();
            const add = (repo, cfg) => {
              for (const r of cfg?.receptions || []) {
                const k = `${repo}:${r.id || r.label || ''}`;
                if (!seen.has(k)) seen.set(k, { ...r, repo });
              }
            };
            for (const [repo, cfg] of Object.entries(window.__app?.estateConfigs || {})) add(repo, cfg);
            const b = window.Alpine?.store?.('browser');
            if (b?.repo && b.config) add(b.repo, b.config);
            return [...seen.values()];
          };
          const reception = survey ? (X.receptions(survey, declared())[0] || null) : null;

          // A workbook's own defined names, without Excel's reserved ones
          // (print areas, filter ranges), which every saved file may carry.
          const definedRows = () => (xl.definedNames || [])
            .filter(d => !String(d.name).startsWith('_xlnm.'))
            .map(d => ({
              Name: d.name,
              Scope: d.sheetId === 'global' ? 'workbook'
                : sheets.find(({ s }) => String(s.index) === String(d.sheetId))?.s.name || d.sheetId,
              'Refers to': d.reference,
            }));

          // THREE SURFACES, replacing ten peer tabs on 2026-10-23. The tabs
          // were the file's anatomy (Parts, Unmapped, Records) beside the one
          // thing a reader came to do, Extract, which sat last; nothing said
          // what any of it was for. Overview is the sheets as a list over the
          // one picked, with the share pick made where each sheet is
          // described. Links is every connection kits/xlsx-map.js finds
          // between the parts. Details keeps the kit's tables, one grid each.
          //
          // EVERY DETAIL STAYS IN THE ROW, including the empty ones, disabled.
          // The row is what answers "does this workbook have pivots at all",
          // and a pill that hides itself when empty cannot say no.
          const DETAILS = [
            { id: 'sheets', label: 'Sheets', rows: sheetRows },
            { id: 'columns', label: 'Columns', rows: profileRows, picker: 'sheets' },
            { id: 'people', label: 'People', rows: () => people ? P.rows(people) : [],
              // Unknown when the check did not run, never "none": an enabled
              // pill over an empty table would say no names, which nobody
              // established.
              n: () => people ? people.findings.length : 1,
              empty: () => people ? 'No names found.' : 'The names check ' + peopleErr + ', so this workbook has not been checked.' },
            { id: 'sources', label: 'Connections', rows: () => K.views.sources(result) },
            { id: 'pivots', label: 'Pivots', rows: () => K.views.pivots(result) },
            { id: 'records', label: 'Records', rows: recordRows, picker: 'caches' },
            { id: 'queries', label: 'Queries', n: () => queries.length, surface: () => mSource() },
            { id: 'names', label: 'Defined names', rows: definedRows },
            { id: 'parts', label: 'File parts', rows: () => K.views.files(result) },
            { id: 'unconnected', label: 'Unmapped', rows: () => K.views.unconnected(result) },
          ];
          for (const v of DETAILS) v.count = v.n ? v.n() : v.rows().length;

          let detail = DETAILS[0];
          let seg = 'overview';
          let filter = '';

          // A cell is text, never markup: every value here came out of a file
          // somebody else wrote. Long values are cut to a line rather than
          // allowed to set the row height for the table: a defined name's
          // reference or a connection string runs past any useful width, and
          // the filter above still matches the whole value.
          const CELL_MAX = 160;
          const cell = (v) => {
            // A BLANK IS NOT AN EMPTY STRING, and the kit goes out of its way
            // to keep them apart: a text field can hold '', and a cell nobody
            // filled in is a different fact. Flattening both to nothing made a
            // pivot record of eleven blanks draw as a bare line, which reads as
            // a broken table rather than as an empty template row (measured on
            // OFM's TECM template, whose cache is one blank record over
            // HeadCounts&CostPerCredit!A7:K8).
            if (v === null) return '<span class="opacity-30">·</span>';
            const t = v == null ? '' : String(v);
            return esc(t.length > CELL_MAX ? t.slice(0, CELL_MAX - 1) + '…' : t);
          };

          // The M a query runs is source code, so it is shown as source and
          // not squeezed into a table cell.
          const mSource = () => queries.length
            ? queries.map(q => `<section class="border-b border-base-300">
                <h3 class="px-3 py-1.5 font-mono text-xs bg-base-100 sticky top-0">${esc(q.path)}</h3>
                <pre class="px-3 py-2 text-sm overflow-x-auto whitespace-pre">${esc(q.m || '')}</pre>
              </section>`).join('')
            : `<div class="p-6 text-sm text-base-content/50">This workbook carries no Power Query source.</div>`;

          // ONE GRID AT A TIME.
          let grid = null;
          const dropGrid = () => { try { grid?.destroy(); } catch { /* already gone */ } grid = null; };
          host.onLeave?.(dropGrid);
          const gridCell = (c) => cell(c.getValue());
          const drawGrid = (host, rows, empty) => {
            dropGrid();
            if (!rows.length) {
              host.innerHTML = `<div class="p-6 text-sm text-base-content/50">${esc(empty || 'Nothing of this kind in this workbook.')}</div>`;
              return;
            }
            const target = document.createElement('div');
            target.className = 'absolute inset-0';
            host.replaceChildren(target);
            const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
            const config = {
              data: rows,
              columns: cols.map(c => ({ title: esc(c), field: c, maxWidth: 420, formatter: gridCell, tooltip: ViewRegistry.plainTip })),
              layout: 'fitData',
              height: '100%',
              // A cache field may be called "Amt. Paid", and a dot in a field
              // is a path to Tabulator unless this is off.
              nestedFieldSeparator: false,
            };
            grid = window.rowMenu?.grid ? window.rowMenu.grid(target, config, { noun: 'row' }) : new Tabulator(target, config);
            if (filter) grid.on?.('tableBuilt', () => applyFilter());
          };
          // The search box narrows whichever grid is showing, across every
          // column, as the table it replaced did.
          const applyFilter = () => {
            if (!grid?.setFilter) return;
            if (!filter) grid.clearFilter?.();
            else grid.setFilter((row) => Object.values(row).some(v => String(v ?? '').toLowerCase().includes(filter)));
          };

          // One option list, whichever thing the current view picks between. A
          // cache is named by the range it was built from, since a cache has no
          // name of its own and the part filename says nothing a reader knows.
          const options = () => detail.picker === 'caches'
            ? caches.map((part, i) => {
                const src = xl.pivotCaches[part]?.source;
                const label = src ? `${src.sheet || src.name}!${src.ref}` : part.split('/').pop();
                return `<option value="${i}"${i === cache ? ' selected' : ''}>${esc(label)}</option>`;
              })
            : sheets.map(({ key, s }, i) =>
                `<option value="${i}"${i === pick ? ' selected' : ''}>${esc(s.name || key)}</option>`);

          // What the file holds against what is drawn. A cut table that does
          // not say so reads as the whole of a small cache.
          const recordNote = () => {
            const got = caches.length ? K.pivotRecords(xl, caches[cache], { limit: RECORD_ROWS }) : null;
            if (!got?.truncated) return '';
            return `<span class="text-xs opacity-60">${got.rows.length} of ${got.total} records</span>`;
          };

          // ---- the extract surface ------------------------------------

          // A sheet owns its own set of included readings. Objects are separate
          // choices even when their pivot/source relationship points at a
          // selected sheet: a cache can hold rows from a different sheet.
          const picked = { sheets: new Map(), objects: new Set() };
          // The cap is a control rather than a constant because the honest
          // answer depends on where the extract is going: a link has a length
          // and a downloaded file does not.
          let cap = 2000;
          // The reception's pick is the opening state, not a lock: every tick
          // below still works, and what is ticked when Stage is pressed is
          // what travels.
          if (reception) {
            for (const sh of reception.pick.sheets) picked.sheets.set(sh.name, new Set(sh.kinds));
            cap = reception.cap;
          }
          // The link this surface can hand over is a URL, and a URL has a
          // length past which nothing carries it: chat clients truncate,
          // address bars refuse, and the failure is silent. 30k characters is
          // conservative against every practical limit; past it the two link
          // actions go dark and the figure line says the number, which is the
          // structural way to say "too big" without a sentence about it.
          const LINK_MAX = 30000;
          const HOSTED = ViewRegistry.sitePage('data-view.html');

          let built = null;         // { env, json, gz, url } for the current pick
          let previewName = '';
          let buildSeq = 0;
          let buildTimer = null;

          const source = () => {
            const name = (f.name || '').split('/').pop();
            const src = { name, bytes: size };
            // A dropped or pasted workbook has bytes and a name and nothing
            // else. Saying so beats minting a repo path it never had.
            if (f.repo) { src.repo = f.repo; src.path = f.name; if (f.ref) src.ref = f.ref; }
            return src;
          };

          const envelope = () => X.extractSelected(result, {
            sheets: [...picked.sheets].map(([name, kinds]) => ({ name, kinds: [...kinds] })),
            objects: [...picked.objects], headerRow,
          }, { source: source(), maxRows: cap, catalog: survey });

          // The payload as it will travel, which is the only size worth
          // showing: a link carries the gzipped bytes, not the JSON. The codec
          // is kits/gz-payload.js's.
          const pack = async (json) => {
            if (typeof CompressionStream === 'undefined') return null;
            if (!window.GzPayload) await ViewRegistry.loadLib('kits/gz-payload.js');
            return window.GzPayload.encode(json);
          };

          const kb = (n) => window.Traffic.fmtBytes(n);

          // Rebuild on a short debounce: a tick has to feel immediate, and
          // serialising every value of a large sheet does not. The checklist
          // repaints synchronously off the survey; only the figures and the
          // three actions wait for this.
          const rebuild = () => {
            const seq = ++buildSeq;
            clearTimeout(buildTimer);
            built = null;
            paintFigures();
            paintPreview();
            if (!picked.sheets.size && !picked.objects.size) return;
            buildTimer = setTimeout(async () => {
              let env, json;
              try { env = envelope(); json = JSON.stringify(env, null, 2); }
              catch (e) { if (seq === buildSeq && !stale()) paintFigures(String(e?.message || e)); return; }
              // Save needs no link, so a kit that did not load costs only that.
              let gz = null, noLink = '';
              try { gz = await pack(json); } catch (e) { noLink = 'no link: ' + (e?.message || e); }
              if (seq !== buildSeq || stale()) return;
              built = { env, json, gz, noLink, url: gz ? `${HOSTED}#gz=${gz}` : null };
              paintFigures();
              paintPreview();
            }, 200);
          };

          const figures = () => {
            if (!picked.sheets.size && !picked.objects.size) return '';
            if (!built) return '…';
            const rows = built.env.items.reduce((n, i) => n + (i.rows || 0), 0);
            // A row count only where an item is a table: the cells reading is
            // one object per sheet, and "0 rows" beside eight of them reads
            // as an empty extract.
            const tabular = built.env.items.some(i => i.rows != null);
            const bits = [
              window.plural(built.env.items.length, 'item'),
              tabular ? window.plural(rows, 'row') : null,
              kb(new TextEncoder().encode(built.json).length),
            ];
            // The link's own length, and only when there is one: a page with
            // no CompressionStream has a download and no link at all, and a
            // figure about a link it cannot mint would be a fiction.
            bits.push(built.url ? `link ${kb(built.url.length)}` : built.noLink);
            return bits.filter(Boolean).join('\u00a0\u00b7 ');
          };

          const paintFigures = (err) => {
            const fig = stage.querySelector('[data-xs="ex-fig"]');
            if (fig) fig.textContent = err || figures();
            // A pick can be non-empty and still produce nothing if the model
            // has no serializable rows for the selected object.
            // The figure line says "0 items" rather than going blank, and the
            // actions stay dark, since an envelope of nothing is not something
            // to hand over.
            const any = !!built?.env.items.length;
            const linkable = any && !!built.url && built.url.length <= LINK_MAX;
            // A SHEET THE RECEIVER NAMED `never` STOPS THE HANDOVER, and the
            // button says which rather than going quietly grey: a disabled
            // control with no reason is the thing a reader argues with.
            // Save, Link and Open stay live, since those hand the extract to
            // the reader rather than to the repo, and the rule is about what
            // lands there.
            const breach = breached();
            const b = stage.querySelector('[data-xs="ex-stage"]');
            if (b) {
              b.disabled = !any || !!breach.length;
              b.classList.toggle('btn-error', !!breach.length);
              b.classList.toggle('btn-primary', !breach.length);
              b.innerHTML = breach.length
                ? `<i class="ph ph-prohibit"></i> ${esc(breach.join(', '))}: never`
                : `<i class="ph ph-stack"></i> Stage for ${esc(stageRepo)}`;
            }
            for (const [k, on] of [['ex-save', any], ['ex-copy', linkable], ['ex-open', linkable]]) {
              const el = stage.querySelector(`[data-xs="${k}"]`);
              if (el) el.disabled = !on;
            }
          };

          // This is the same string sent through Save and compressed into the
          // link. The item selector displays its content verbatim, so a reader
          // can inspect one chosen reading without scrolling the whole payload.
          const paintPreview = () => {
            const selector = stage.querySelector('[data-xs="ex-preview-pick"]');
            const pre = stage.querySelector('[data-xs="ex-preview-json"]');
            if (!selector || !pre) return;
            selector.replaceChildren(new Option('Full export', ''));
            for (const item of built?.env.items || []) selector.add(new Option(item.name, item.name));
            selector.value = [...selector.options].some(o => o.value === previewName) ? previewName : '';
            if (built) previewName = selector.value;
            pre.textContent = !built ? 'Select a sheet or object to preview its JSON.'
              : selector.value ? built.env.items.find(i => i.name === selector.value)?.content || ''
                : built.json;
          };

          const lit = (sheetName, kindId) =>
            !!picked.sheets.get(sheetName)?.has(kindId) && cellCount(sheetName, kindId) > 0;

          // Each leaf carries its own label and row count. The number names a
          // cut when the row cap is lower than the source count.
          const cellLabel = (kind, n) => {
            const kept = cap != null && n > cap ? `${cap} of ${n}` : String(n);
            return `<span class="min-w-0 whitespace-normal leading-tight">${esc(kind.label)}</span>
                    <span class="font-mono text-xs leading-tight ml-auto ${n ? 'opacity-70' : 'opacity-30'}">${kept}</span>`;
          };

          const ON = 'bg-primary/10 text-primary border-primary';
          const OFF = 'btn-ghost border border-base-300';
          const GRID = `display:grid;gap:0.25rem;`
            + `grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr))`;

          const cellBtn = (sheetName, kind) => {
            const n = cellCount(sheetName, kind.id);
            const on = lit(sheetName, kind.id);
            return `<button type="button" data-ex-cell="${esc(kind.id)}" data-ex-sheet="${esc(sheetName)}"
                      aria-pressed="${on}"
                      class="btn btn-xs h-auto min-h-0 flex-wrap items-baseline justify-start gap-x-2 gap-y-0 px-2 py-1 text-left border ${on ? ON : OFF}"
                      ${n ? '' : 'disabled'}>${cellLabel(kind, n)}</button>`;
          };

          // THE ROW ANSWERS INCLUSION, NOT COMPLETENESS, and the difference
          // was a live misreading rather than a nicety. The state used to
          // compare selected readings against available ones, so a pick of one
          // reading drew the half-filled box on every sheet it took: eleven
          // rows reading "partly", none reading "in". The readings sit
          // directly below and say which; the row says whether this sheet is
          // in the extract at all, which is the question asked of it.
          const sheetIn = (sh) => !!picked.sheets.get(sh.name)?.size;
          const sheetNever = (name) => !!reception?.never?.includes(name);

          const objectBtn = (o) => {
            const on = picked.objects.has(o.id);
            const label = { pivots: 'Pivot table', records: 'Pivot records',
              sources: 'Connection', queries: 'Power Query' }[o.kind] || o.kind;
            const kept = cap != null && o.count > cap ? `${cap} of ${o.count}` : String(o.count);
            return `<button type="button" data-ex-object="${esc(o.id)}" aria-pressed="${on}"
                      class="btn btn-xs h-auto min-h-0 flex-wrap items-start justify-start gap-x-2 gap-y-0 px-2 py-1 text-left border ${on ? ON : OFF}">
                <i class="ph ${on ? 'ph-check-square' : 'ph-square'}" aria-hidden="true"></i>
                <span class="min-w-0 break-words">${esc(label)}: ${esc(o.label)}</span>
                <span class="ml-auto font-mono text-xs opacity-60">${esc(kept)}</span>
              </button>`;
          };

          const objectGroup = (objects, heading) => !objects.length ? '' : `
            <div class="pl-5 pt-2">
              <div class="pb-1 text-xs font-medium text-base-content/60">${esc(heading)}</div>
              <div style="${GRID}">${objects.map(objectBtn).join('')}</div>
            </div>`;

          // The reception, stated where the pick is made: what it is, whose it
          // is, where the extract will land, and what it leaves behind. The
          // privacy line is not decoration: the reason a whole workbook can be
          // dropped here is that only the extract travels.
          // THE ROSTER: every sheet, on one of two lines, by name. The
          // checklist below already carries this, spread over one section per
          // sheet; on an eleven-sheet workbook that is a scroll rather than an
          // answer, and the question ("is Cash in this?") deserves a glance.
          // Names rather than counts, because a count cannot be checked
          // against the sheet you are actually worried about.
          const rosterLine = (label, marks, tone) => `
            <div class="flex min-w-0 gap-2 leading-snug">
              <span class="w-12 shrink-0 font-mono text-xs uppercase opacity-50">${label}</span>
              <span class="min-w-0 font-mono text-xs ${tone}">${
                marks.length ? marks.join('\u00a0· ') : '\u2014'}</span>
            </div>`;

          // The names in breach right now, which is a live question: `never`
          // is a standing list and the pick changes with every tick.
          const breached = () => survey
            ? survey.sheets.filter(sh => sheetIn(sh) && sheetNever(sh.name)).map(sh => sh.name)
            : [];

          const rosterSurface = () => {
            // ONE NAME IS MARKED, NOT THE LINE. Colouring the whole `in` line
            // on a breach paints every innocent sheet in the alarm colour and
            // buries the one that is actually wrong, which is the opposite of
            // what the roster is for.
            const mark = (sh) => {
              const bad = sheetIn(sh) && sheetNever(sh.name);
              const hidden = sh.visibility && sh.visibility !== 'visible';
              const cells = hidden ? '' : hiddenCells(gistOf(sh.name));
              const tags = [
                hidden ? warn('hidden', 'Hidden in Excel; left out unless ticked') : '',
                cells ? warn('hidden cells', `Hidden ${cells}; the sheet's readings carry them`) : '',
                sheetNever(sh.name) ? '<span class="text-error">never</span>' : '',
                peopleSheets.has(sh.name) ? warn('names', namesTip(sh.name)) : '',
              ].filter(Boolean).join(' ');
              return `<span class="${bad ? 'text-error font-medium' : ''}">${esc(sh.name)}${tags ? ` ${tags}` : ''}</span>`;
            };
            const breach = breached().length;
            // WHOSE NAMES THE PICK CARRIES, each name once and where it sits
            // in its title-tip, re-read on every tick. The question is whose
            // names would travel, which a list of places answers only after a
            // tap on each. Only findings the picked readings would put in the
            // extract: a sheet ticked for styles alone carries no names, and
            // the file's own properties never travel in an extract. `?` when
            // the check did not run, so silence here always means "checked,
            // none".
            const carried = people ? P.carried(people, picked) : null;
            const at = new Map();
            for (const c of carried || []) for (const n of c.names) at.set(n, [...(at.get(n) || []), nameWhere(c)]);
            const shown = [...at].slice(0, 12);
            const unsure = '<span data-title-tip="The name lists did not load, so names are not checked: only addresses, comment authors and the file\'s properties">?</span>';
            const names = !carried ? ['?'] : [
              ...shown.map(([n, where]) => warn(n, where.join(' · '))),
              at.size > shown.length ? `<span class="opacity-60">and ${at.size - shown.length} more in Details, People</span>` : '',
              people.lists ? '' : unsure,
            ].filter(Boolean);
            return `<div data-xs="ex-roster" class="rounded border ${
              breach ? 'border-error' : 'border-base-300'} bg-base-100 p-2">
              ${rosterLine('in', survey.sheets.filter(sheetIn).map(mark), '')}
              ${rosterLine('out', survey.sheets.filter(sh => !sheetIn(sh)).map(mark), 'opacity-60')}
              ${rosterLine('names', names, carried?.length ? '' : 'opacity-60')}
            </div>`;
          };

          const stageRepo = reception ? String(reception.reception.repo || '').split('/').pop() : '';

          const receptionBand = () => {
            const r = reception.reception;
            const t = X.receptionTarget(r, source(), null, picked.sheets.size === 1 ? [...picked.sheets.keys()][0] : '');
            const dest = [r.repo, t.dest].filter(Boolean).join(':');
            // No sentence about what is left behind or what Send carries:
            // the unticked sheets below say the first, and the stage says
            // the second when it opens holding the extract alone.
            return `<div data-xs="ex-reception" class="rounded border border-primary/40 bg-primary/10 p-2 text-sm">
              <div class="flex flex-wrap items-center gap-2">
                <i class="ph ph-tray-arrow-down text-primary" aria-hidden="true"></i>
                <span class="font-medium">${esc(r.label || r.id || 'Reception')}</span>
                <span class="font-mono text-xs opacity-70">${esc(r.repo)}</span>
                <button data-xs="ex-stage" class="btn btn-xs btn-primary ml-auto" disabled>
                  <i class="ph ph-stack"></i> Stage for ${esc(stageRepo)}</button>
              </div>
              <div class="pt-1 font-mono text-xs opacity-70">→ ${esc(dest)}/${esc(t.file)}</div>
            </div>`;
          };

          // ---- the overview: the sheets as a list over the one picked --------
          //
          // A LIST OVER A DETAIL, not a stack of cards. The first comparison a
          // reader makes is between sheets (which is the table, which is the
          // cover, which feeds which), so the sheets sit in one table whose
          // rows share columns, capped near 40% of the pane; the one picked is
          // described in full below it, and the share pick for a sheet is made
          // there, beside what it holds and where its names are. No horizontal
          // strip: this reading sits inside the reader's own swipe deck, and a
          // second sideways gesture inside it would fight the first.

          // What a sheet holds, in its own words: a table's headings, a
          // form's first labels.
          const holds = (g) => !g ? '' : g.shape === 'table' ? g.header.map(h => h.label).join(' · ')
            : g.shape === 'form' ? g.labels.join(' · ') : '';

          // A link touches a sheet from one side. A sheet reads what is
          // upstream of anything on it (a pivot on Summary reads Ledger, so
          // Summary does) and feeds what is downstream of anything on it.
          const readsOf = (name) => links.filter(l => l.to.sheet === name && l.from.sheet !== name);
          const feedsOf = (name) => links.filter(l => l.from.sheet === name && l.to.sheet !== name);

          let sel = { kind: 'sheet', id: (gists.find(g => g.rows) || {}).name || survey?.sheets[0]?.name || '' };
          let showJson = false;

          const OBJECT_KIND = { pivots: 'pivot', records: 'pivot records', sources: 'connection', queries: 'query' };
          // A query object is one M file, named for the file (`Section1.m`);
          // the queries inside it are what a reader knows, so they name it.
          const allQueries = M ? M.queries(result) : [];
          const queriesIn = (o) => o.kind === 'queries'
            ? allQueries.filter(q => q.section === queries[o.index]?.path) : [];
          const objectName = (o) => queriesIn(o).map(q => q.name).join(', ') || o.label;

          // A ticked sheet takes the reading its destination wants: the
          // reception's where one is declared, else the values. Until
          // 2026-10-23 a tick took every reading the sheet had, which on an
          // 800-row sheet was 1.5 MB and a link too long to mint; the other
          // readings are a tap away in the sheet's detail.
          const defaultKinds = (sh) => {
            const have = SHEET_KINDS.filter(k => sh.counts[k.id]).map(k => k.id);
            const want = reception ? (reception.reception.readings || ['cells']) : ['values'];
            const kinds = want.filter(k => have.includes(k));
            return new Set(kinds.length ? kinds : have.slice(0, 1));
          };

          const includeBtn = (attr, value, on, label, bad) => `<button type="button" ${attr}="${esc(value)}" data-ov-icon
              aria-pressed="${on}" aria-label="${esc(label)}"
              class="btn btn-ghost btn-xs btn-square ${on ? (bad ? 'text-error' : 'text-primary') : ''}">
              <i class="ph ${on ? 'ph-check-square' : 'ph-square'} text-base"></i></button>`;

          const linkMark = (name) => {
            const r = readsOf(name).length, f = feedsOf(name).length;
            if (!r && !f) return '';
            return `<span class="inline-flex items-center gap-1" data-title-tip="Reads from ${r} · feeds ${f}">${
              r ? `<i class="ph ph-arrow-down-right"></i>${r}` : ''}${f ? `<i class="ph ph-arrow-up-right"></i>${f}` : ''}</span>`;
          };

          const rowClass = (on) => `cursor-pointer ${on ? 'bg-base-200' : 'hover:bg-base-200/60'}`;

          const sheetRow = (sh) => {
            const g = gistOf(sh.name);
            const hidden = sh.visibility && sh.visibility !== 'visible';
            const bad = sheetIn(sh) && sheetNever(sh.name);
            return `<tr data-ov-row="sheet" data-ov-id="${esc(sh.name)}" class="${rowClass(sel.kind === 'sheet' && sel.id === sh.name)}">
              <td class="w-0 px-1 py-0.5">${SHEET_KINDS.some(k => sh.counts[k.id])
                ? includeBtn('data-ex-sheetrow', sh.name, sheetIn(sh), `Share ${sh.name}`, bad) : ''}</td>
              <td class="whitespace-nowrap font-medium ${bad ? 'text-error' : ''}">${esc(sh.name)}${
                hidden ? ` ${warn('hidden', 'Hidden in Excel; left out unless ticked', 'ph-eye-slash')}` : ''}${
                !hidden && hiddenCells(g) ? ` ${warn('', `Hidden ${hiddenCells(g)}; the sheet's readings carry them`, 'ph-eye-slash')}` : ''}${
                sheetNever(sh.name) ? ` <span class="font-mono text-xs font-normal text-error">never</span>` : ''}</td>
              <td class="whitespace-nowrap font-mono text-xs opacity-60">${g ? esc(g.rows ? `${g.shape} ${g.rows.toLocaleString()} × ${g.cols}` : 'empty') : ''}</td>
              <td class="hidden w-full max-w-0 truncate opacity-80 sm:table-cell">${esc(holds(g))}</td>
              <td class="whitespace-nowrap font-mono text-xs opacity-60">${linkMark(sh.name)}</td>
              <td class="w-0 pr-2">${peopleSheets.has(sh.name) ? warn('', namesTip(sh.name), 'ph-user-focus') : ''}</td>
            </tr>`;
          };

          const objectRow = (o) => `<tr data-ov-row="object" data-ov-id="${esc(o.id)}" class="${rowClass(sel.kind === 'object' && sel.id === o.id)}">
              <td class="w-0 px-1 py-0.5">${includeBtn('data-ex-object', o.id, picked.objects.has(o.id), `Share ${o.label}`)}</td>
              <td class="whitespace-nowrap">${esc(objectName(o))}</td>
              <td class="whitespace-nowrap font-mono text-xs opacity-60">${esc(queriesIn(o).length > 1 ? 'queries' : OBJECT_KIND[o.kind] || o.kind)}</td>
              <td class="hidden w-full max-w-0 truncate opacity-80 sm:table-cell">${esc([o.sheet ? `on ${o.sheet}` : '', o.detail].filter(Boolean).join(' · '))}</td>
              <td class="whitespace-nowrap font-mono text-xs opacity-60">${o.count > 1 ? esc(o.count.toLocaleString()) : ''}</td>
              <td></td>
            </tr>`;

          const listSurface = () => `<table class="table table-sm w-full"><tbody>${
              survey.sheets.map(sheetRow).join('')}${survey.objects.length
              ? `<tr><td colspan="6" class="pt-3 pb-1 font-mono text-xs uppercase opacity-50">Objects</td></tr>${survey.objects.map(objectRow).join('')}`
              : ''}</tbody></table>`;

          // ---- the detail of the one picked ----

          const nodeLabel = (n) => n.type === 'sheet' ? n.name : `${n.type} ${n.name}`;
          // A sheet, or a thing on one, is a way to that sheet; anything
          // outside the workbook is only named.
          const goto = (n) => (n.type === 'sheet' || n.sheet)
            ? `<button type="button" data-ov-goto="${esc(n.sheet || n.name)}" class="link font-medium decoration-base-content/30 underline-offset-2">${esc(nodeLabel(n))}</button>${
              n.type !== 'sheet' ? `<span class="opacity-60"> on ${esc(n.sheet)}</span>` : ''}`
            : `<span class="font-medium break-all">${esc(nodeLabel(n))}</span>`;

          const linkWhat = (l, side) => {
            const cells = l.cells.length ? `: ${l.cells.join(', ')}${l.count > l.cells.length ? ', …' : ''}` : '';
            switch (l.kind) {
              case 'formula': return `formulas in ${window.plural(l.count, 'cell')}${cells}`;
              case 'validation': return `dropdown list${l.cells.length ? ` at ${l.cells.join(', ')}` : ''}`;
              case 'chart': return side === 'reads' ? `drawn in ${nodeLabel(l.to)}` : 'draws its ranges';
              case 'pivot': return (side === 'reads' ? `source of ${nodeLabel(l.to)}` : `built from ${l.detail}`)
                + (l.count != null ? ` · ${window.plural(l.count, 'record')}` : '');
              case 'load': return `loads ${nodeLabel(l.to)}`;
              case 'source': return side === 'feeds' ? `reads ${nodeLabel(l.from)}` : `feeds ${nodeLabel(l.to)}`;
              default: return l.kind;
            }
          };
          const linkList = (ls, side) => !ls.length ? '' : `<ul class="space-y-1">${ls.map(l => `<li class="min-w-0">${
              goto(side === 'reads' ? l.from : l.to)}<span class="opacity-70"> · ${esc(linkWhat(l, side))}</span>${
              l.via?.length ? `<span class="font-mono text-xs opacity-50"> via ${esc(l.via.join(', '))}</span>` : ''}</li>`).join('')}</ul>`;

          const dlRow = (label, body) => body
            ? `<dt class="pt-0.5 font-mono text-xs uppercase opacity-50">${esc(label)}</dt><dd class="min-w-0">${body}</dd>` : '';

          // The top of a sheet as the grid draws it: formatted values, the
          // first rows only, so a reader sees what the headings sit over.
          const PREVIEW_ROWS = 8;
          const preview = (rows) => {
            if (!rows.length) return '';
            const cols = ViewRegistry.sheetFields(rows);
            return `<div class="pt-3">
                <div class="pb-1 font-mono text-xs uppercase opacity-50">First rows</div>
                <div class="overflow-x-auto rounded border border-base-300">
                  <table class="table table-sm w-max min-w-full">
                    <thead><tr>${cols.map(c => `<th class="font-mono font-normal">${esc(c)}</th>`).join('')}</tr></thead>
                    <tbody>${rows.map(r => `<tr>${cols.map(c => `<td class="whitespace-nowrap">${cell(r[c])}</td>`).join('')}</tr>`).join('')}</tbody>
                  </table>
                </div>
              </div>`;
          };

          const sheetDetail = (name) => {
            const sh = survey.sheets.find(s => s.name === name);
            if (!sh) return '';
            const g = gistOf(name);
            const s = sheets.find(x => (x.s.name || x.key) === name)?.s;
            const hidden = sh.visibility && sh.visibility !== 'visible';
            const facts = g ? [
              g.formulas && window.plural(g.formulas, 'formula'),
              g.comments && window.plural(g.comments, 'comment'),
              g.validations && window.plural(g.validations, 'input rule'),
              g.merges && window.plural(g.merges, 'merged range'),
              ...g.tables.map(t => `table ${t}`),
              ...g.pivots.map(p => `pivot ${p}`),
              ...g.charts.map(c => `chart ${c}`),
              ...g.named.map(n => `name ${n}`),
            ].filter(Boolean) : [];
            const heads = g?.shape === 'table'
              ? `<div class="flex flex-wrap gap-x-3 gap-y-1">${g.header.map(h =>
                  `<span class="whitespace-nowrap"><span class="font-mono text-xs opacity-50">${esc(h.col)}</span> ${esc(h.label)}</span>`).join('')}</div>`
              : g?.labels.length ? esc(g.labels.join(' · ')) : '';
            // Where this sheet names people, and which reading carries each:
            // a comment's author travels only with Comments.
            const found = (people?.findings || []).filter(f => f.sheet === name && !f.object && f.kind !== 'property');
            const names = !people || (!people.lists && !found.length) ? '<span class="opacity-60">not checked</span>' : !found.length ? '' : `<ul class="space-y-1">${
              found.map(f => `<li>${warn(nameWhere(f), '', 'ph-user-focus')}${
                f.names.length ? `<span class="opacity-70"> ${esc(f.names.slice(0, 5).join('; '))}${
                  f.names.length > 5 ? ` and ${(f.total || f.names.length) - 5} more` : ''}${
                  f.kind === 'column' ? ` · in ${window.plural(f.count, 'cell')}` : ''}</span>` : ''}${
                ['author', 'comment', 'validation'].includes(f.kind) ? `<span class="font-mono text-xs opacity-50"> shared only with ${f.kind === 'validation' ? 'Validations' : 'Comments'}</span>` : ''}</li>`).join('')}</ul>`;
            // Out of sight in Excel, and in the extract all the same.
            const cells = hiddenCells(g);
            const hiddenNote = hidden ? `${warn('hidden sheet', '', 'ph-eye-slash')}<span class="opacity-70"> left out unless ticked</span>`
              : cells ? `${warn(cells, '', 'ph-eye-slash')}<span class="opacity-70"> carried by the readings below</span>` : '';
            const share = SHEET_KINDS.some(k => sh.counts[k.id])
              ? `<div style="${GRID}">${SHEET_KINDS.map(k => cellBtn(name, k)).join('')}</div>${
                  objectGroup(survey.objects.filter(o => o.sheet === name), 'Related objects')}`
              : '';
            let rows = [];
            if (s) { try { rows = K.sheetRows({ ...s, rows: (s.rows || []).slice(0, PREVIEW_ROWS) }, xl); } catch { rows = []; } }
            return `<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 pb-3">
                <h3 class="font-semibold">${esc(name)}</h3>
                ${hidden ? `<span class="font-mono text-xs opacity-60">${esc(sh.visibility)}</span>` : ''}
                ${g?.rows ? `<span class="font-mono text-xs opacity-60">${esc(g.shape)} · ${window.plural(g.rows, 'row')} × ${window.plural(g.cols, 'column')}</span>` : ''}
              </div>
              <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5">
                ${dlRow(g?.shape === 'table' ? 'Columns' : 'Labels', heads)}
                ${dlRow('Holds', facts.length ? esc(facts.join(' · ')) : '')}
                ${dlRow('Reads', linkList(readsOf(name), 'reads'))}
                ${dlRow('Feeds', linkList(feedsOf(name), 'feeds'))}
                ${dlRow('Hidden', hiddenNote)}
                ${dlRow('Names', names)}
                ${dlRow('Share', share)}
              </dl>
              ${preview(rows)}`;
          };

          // A pivot, its cached rows, a connection or a query: the kit's own
          // row for it, what it is linked to, and its share toggle.
          const objectDetail = (id) => {
            const o = survey.objects.find(x => x.id === id);
            if (!o) return '';
            const facts = (r) => Object.entries(r || {})
              .filter(([k, v]) => k !== 'Part' && v !== '' && v != null)
              .map(([k, v]) => dlRow(k, esc(String(v)))).join('');
            let body = '', extra = '';
            if (o.kind === 'pivots') body = facts(K.views.pivots(result)[o.index]);
            if (o.kind === 'sources') body = facts(K.views.sources(result)[o.index]);
            if (o.kind === 'records') {
              const got = K.pivotRecords(xl, o.id.slice('records:'.length), { limit: PREVIEW_ROWS });
              body = dlRow('Source', esc(o.label)) + dlRow('Records', esc(String(o.count)));
              extra = preview(got?.rows || []);
            }
            const members = queriesIn(o);
            if (o.kind === 'queries') {
              // Each query's own M under its name; the whole file where the
              // links kit did not load to split it.
              extra = (members.length ? members : [{ name: '', m: queries[o.index]?.m || '' }]).map(q =>
                `<div class="pt-3">${q.name ? `<div class="pb-1 font-mono text-xs uppercase opacity-50">${esc(q.name)}</div>` : ''}
                  <pre class="overflow-x-auto whitespace-pre rounded border border-base-300 p-3 text-sm">${esc(q.m)}</pre></div>`).join('');
            }
            const name = objectName(o);
            const touching = links.filter(l => [l.from, l.to].some(n =>
              (o.kind === 'pivots' && n.type === 'pivot' && n.name === o.label) ||
              (o.kind === 'queries' && n.type === 'query' && members.some(q => q.name === n.name)) ||
              (o.kind === 'sources' && n.type === 'connection' && n.name === o.label)));
            const linked = !touching.length ? '' : `<ul class="space-y-1">${touching.map(l =>
              `<li class="min-w-0">${esc(M.phrase(l))}</li>`).join('')}</ul>`;
            return `<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 pb-3">
                <h3 class="font-semibold">${esc(name)}</h3>
                <span class="font-mono text-xs opacity-60">${esc(members.length > 1 ? 'queries' : OBJECT_KIND[o.kind] || o.kind)}</span>
              </div>
              <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5">
                ${body}
                ${dlRow('Links', linked)}
                ${dlRow('Share', `<div style="${GRID}">${objectBtn(o)}</div>`)}
              </dl>
              ${extra}`;
          };

          const detailBody = () => sel.kind === 'object' ? objectDetail(sel.id) : sheetDetail(sel.id);

          // ONE READING ACROSS EVERY TICKED SHEET. The detail picks readings
          // for one sheet; this row picks a reading for all of them, which is
          // the usual share (the raw values of three sheets) in one tap rather
          // than three. A pill is on when every ticked sheet that has the
          // reading takes it, dashed when some do; a tap turns it on for all
          // or, when on, off for all. A sheet left with no reading leaves the
          // pick, as it does from its own detail.
          const kindState = (kindId) => {
            const has = survey.sheets.filter(sh => sheetIn(sh) && sh.counts[kindId]);
            const taking = has.filter(sh => picked.sheets.get(sh.name).has(kindId)).length;
            return { has, all: has.length > 0 && taking === has.length, some: taking > 0 && taking < has.length };
          };
          const readingsRow = () => `<div data-xs="ov-kinds" class="flex items-center gap-1 overflow-x-auto">
              <span class="shrink-0 pr-1 font-mono text-xs uppercase opacity-50">Every ticked sheet</span>
              ${SHEET_KINDS.map(k => {
                const st = kindState(k.id);
                return `<button type="button" data-ov-kind="${esc(k.id)}" aria-pressed="${st.all}"
                    class="btn btn-xs shrink-0 border ${st.all ? ON : st.some ? 'border-dashed border-primary text-primary btn-ghost' : OFF}"
                    ${st.has.length ? '' : 'disabled'}>${esc(k.label)}</button>`;
              }).join('')}
            </div>`;

          const overviewSurface = () => {
            if (!X) {
              return `<div class="p-6 text-sm text-base-content/50">The selection kit did not load, so nothing can be picked here. Links and Details still read.</div>`;
            }
            const caps = [[500, '500 rows'], [2000, '2,000 rows'], [20000, '20,000 rows'], [null, 'all parsed rows']];
            return `<div data-xs="ex" class="flex h-full min-h-0 flex-col">
              <div class="shrink-0 space-y-2 border-b border-base-300 bg-base-100 p-2">
                ${reception ? receptionBand() : ''}
                ${rosterSurface()}
                <div class="flex flex-wrap items-center gap-2">
                  <span data-xs="ex-fig" class="font-mono text-xs opacity-70 basis-full sm:basis-auto">${figures()}</span>
                  <select data-xs="ex-cap" class="select select-xs select-bordered w-auto" aria-label="Rows per reading">
                    ${caps.map(([v, l]) => `<option value="${v == null ? '' : v}"${
                      (v == null ? cap == null : cap === v) ? ' selected' : ''}>${l}</option>`).join('')}
                  </select>
                  <button data-xs="ex-copy" class="btn btn-xs" disabled><i class="ph ph-link"></i> Link</button>
                  <button data-xs="ex-save" class="btn btn-xs" aria-label="Save" data-title-tip="Download the extract as JSON" disabled><i class="ph ph-download-simple"></i><span class="hidden sm:inline"> Save</span></button>
                  <button data-xs="ex-open" class="btn btn-xs" aria-label="Open" data-title-tip="Open the link in a new tab" disabled><i class="ph ph-arrow-square-out"></i><span class="hidden sm:inline"> Open</span></button>
                  <button data-xs="ov-json" class="btn btn-xs btn-ghost" aria-label="JSON" data-title-tip="Show the JSON as it travels" aria-pressed="false"><i class="ph ph-brackets-curly"></i><span class="hidden sm:inline"> JSON</span></button>
                </div>
                ${readingsRow()}
              </div>
              <div data-xs="ov-list" tabindex="0" class="max-h-[40%] shrink-0 overflow-auto border-b border-base-300 bg-base-100 outline-none">${listSurface()}</div>
              <div data-xs="ov-pane" class="min-h-0 flex-1 overflow-auto bg-base-100">
                <div data-xs="ov-detail" class="p-3 text-sm">${detailBody()}</div>
                <div data-xs="ov-json-box" class="hidden min-w-0">
                  <div class="flex flex-wrap items-center gap-2 border-b border-base-300 px-2 py-1.5">
                    <span class="text-sm font-medium">Serialized JSON preview</span>
                    <select data-xs="ex-preview-pick" class="select select-xs select-bordered ml-auto max-w-full" aria-label="Preview item">
                      <option value="">Full export</option>
                    </select>
                  </div>
                  <pre data-xs="ex-preview-json" class="overflow-auto whitespace-pre p-3 font-mono text-xs">Select a sheet or object to preview its JSON.</pre>
                </div>
              </div>
            </div>`;
          };

          // Repaint in place. The list is redrawn whole, keeping its scroll:
          // a row carries the tick, the never mark and the selection, and one
          // rule drawing all three cannot drift from the first draw. The
          // detail's buttons are patched, so a reader's scroll there holds.
          const repaintExtract = () => {
            const box = stage.querySelector('[data-xs="ex"]');
            if (!box) return;
            const mark = (el, on) => {
              for (const c of ON.split(' ')) el.classList.toggle(c, on);
              for (const c of OFF.split(' ')) el.classList.toggle(c, !on);
            };
            const list = box.querySelector('[data-xs="ov-list"]');
            if (list) { const top = list.scrollTop; list.innerHTML = listSurface(); list.scrollTop = top; }
            const roster = box.querySelector('[data-xs="ex-roster"]');
            if (roster) roster.outerHTML = rosterSurface();
            const kinds = box.querySelector('[data-xs="ov-kinds"]');
            if (kinds) { const left = kinds.scrollLeft; kinds.outerHTML = readingsRow(); box.querySelector('[data-xs="ov-kinds"]').scrollLeft = left; }
            for (const b of box.querySelectorAll('[data-ex-cell]')) {
              const sheetName = b.dataset.exSheet;
              const kind = survey.kinds.find(k => k.id === b.dataset.exCell);
              mark(b, lit(sheetName, kind.id));
              b.setAttribute('aria-pressed', String(lit(sheetName, kind.id)));
              b.innerHTML = cellLabel(kind, cellCount(sheetName, kind.id));
            }
            for (const b of box.querySelectorAll('[data-xs="ov-detail"] [data-ex-object]')) {
              const on = picked.objects.has(b.dataset.exObject);
              mark(b, on);
              b.setAttribute('aria-pressed', String(on));
              const i = b.querySelector('i');
              if (i) i.className = 'ph ' + (on ? 'ph-check-square' : 'ph-square');
              const o = survey.objects.find(o => o.id === b.dataset.exObject);
              const count = b.querySelector('span:last-child');
              if (count && o) count.textContent = cap != null && o.count > cap ? `${cap} of ${o.count}` : String(o.count);
            }
            rebuild();
          };

          const wireExtract = () => {
            const box = stage.querySelector('[data-xs="ex"]');
            if (!box) return;
            const list = box.querySelector('[data-xs="ov-list"]');
            const pane = box.querySelector('[data-xs="ov-pane"]');

            const toggleJson = (force) => {
              showJson = force ?? !showJson;
              box.querySelector('[data-xs="ov-detail"]').classList.toggle('hidden', showJson);
              box.querySelector('[data-xs="ov-json-box"]').classList.toggle('hidden', !showJson);
              const b = box.querySelector('[data-xs="ov-json"]');
              b.classList.toggle('btn-active', showJson);
              b.setAttribute('aria-pressed', String(showJson));
            };

            // A pick in the list, a link to a sheet, or an arrow key: the
            // detail follows and the row stays in view.
            const select = (kind, id) => {
              sel = { kind, id };
              if (showJson) toggleJson(false);
              box.querySelector('[data-xs="ov-detail"]').innerHTML = detailBody();
              pane.scrollTop = 0;
              for (const tr of list.querySelectorAll('[data-ov-row]')) {
                const on = tr.dataset.ovRow === kind && tr.dataset.ovId === id;
                tr.className = rowClass(on);
                if (on) tr.scrollIntoView({ block: 'nearest' });
              }
            };

            list.addEventListener('keydown', (e) => {
              if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
              const rows = [...list.querySelectorAll('[data-ov-row]')];
              const at = rows.findIndex(tr => tr.dataset.ovRow === sel.kind && tr.dataset.ovId === sel.id);
              const next = rows[Math.min(rows.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))];
              if (!next) return;
              e.preventDefault();
              select(next.dataset.ovRow, next.dataset.ovId);
            });

            box.addEventListener('click', (e) => {
              const cell = e.target.closest('[data-ex-cell]');
              const sheetBtn = e.target.closest('[data-ex-sheetrow]');
              const objectBtn = e.target.closest('[data-ex-object]');
              const go = e.target.closest('[data-ov-goto]');
              const row = e.target.closest('[data-ov-row]');
              if (e.target.closest('[data-xs="ov-json"]')) return toggleJson();
              const kindBtn = e.target.closest('[data-ov-kind]');
              if (kindBtn) {
                const id = kindBtn.dataset.ovKind;
                const st = kindState(id);
                for (const sh of st.has) {
                  const kinds = picked.sheets.get(sh.name);
                  if (st.all) kinds.delete(id); else kinds.add(id);
                  if (!kinds.size) picked.sheets.delete(sh.name);
                }
                // The repaint patches the detail's reading buttons, which show
                // the same pick, without moving the reader's scroll there.
                return repaintExtract();
              }
              if (cell) {
                const kindId = cell.dataset.exCell;
                const sheetName = cell.dataset.exSheet;
                const kinds = picked.sheets.get(sheetName) || new Set();
                if (kinds.has(kindId)) kinds.delete(kindId);
                else kinds.add(kindId);
                if (kinds.size) picked.sheets.set(sheetName, kinds);
                else picked.sheets.delete(sheetName);
              } else if (sheetBtn) {
                const name = sheetBtn.dataset.exSheetrow;
                const sh = survey.sheets.find(s => s.name === name);
                if (sheetIn(sh)) picked.sheets.delete(name);
                else picked.sheets.set(name, defaultKinds(sh));
                // The sheet just ticked is the one whose readings are worth
                // seeing next.
                select('sheet', name);
              } else if (objectBtn) {
                const id = objectBtn.dataset.exObject;
                if (picked.objects.has(id)) picked.objects.delete(id);
                else picked.objects.add(id);
                if (objectBtn.hasAttribute('data-ov-icon')) select('object', id);
              } else if (go) {
                return select('sheet', go.dataset.ovGoto);
              } else if (row) {
                return select(row.dataset.ovRow, row.dataset.ovId);
              } else return;
              repaintExtract();
            });
            box.querySelector('[data-xs="ex-preview-pick"]').onchange = () => {
              const selector = box.querySelector('[data-xs="ex-preview-pick"]');
              const pre = box.querySelector('[data-xs="ex-preview-json"]');
              previewName = selector.value;
              if (pre && built) pre.textContent = selector.value
                ? built.env.items.find(i => i.name === selector.value)?.content || '' : built.json;
            };
            box.querySelector('[data-xs="ex-cap"]').onchange = (e) => {
              cap = e.target.value === '' ? null : Number(e.target.value);
              repaintExtract();
            };
            const saved = async (name) => {
              if (!window.io) await ViewRegistry.loadLib('kits/io.js').catch(() => {});
              window.io?.saveJson(built.env, name);
              return !!window.io;
            };
            box.querySelector('[data-xs="ex-save"]').onclick = async () => {
              if (!built) return;
              const name = (source().name || 'workbook').replace(/\.[^.]+$/, '') + '.extract.json';
              if (!await saved(name)) paintFigures('Not saved: kits/io.js did not load');
            };
            box.querySelector('[data-xs="ex-copy"]').onclick = async () => {
              if (!built?.url) return;
              paintFigures(await window.copy.text(built.url) ? 'Link copied' : 'The copy failed');
              setTimeout(() => { if (!stale()) paintFigures(); }, 1500);
            };
            box.querySelector('[data-xs="ex-open"]').onclick = () => {
              if (built?.url) window.open(built.url, '_blank', 'noopener');
            };
            // STAGE FOR THE RECEIVER. The envelope becomes a local text item on
            // the stage under the reception's file name, the stage is aimed at
            // the reception's destination, and the shell switches to it. Send
            // stays the reader's own tap, as it is for every deposit; nothing
            // here writes to a repo. The workbook's bytes are never staged.
            const stageBtn = box.querySelector('[data-xs="ex-stage"]');
            if (stageBtn) stageBtn.onclick = async () => {
              // The disabled attribute is the visible half; this is the half
              // that holds when something else calls the handler.
              if (!built || !reception || breached().length) return;
              const r = reception.reception;
              const t = X.receptionTarget(r, source(), null, picked.sheets.size === 1 ? [...picked.sheets.keys()][0] : '');
              const intake = window.StageIntake;
              if (!intake?.take) {
                // A page with no stage (data-view opened on its own) saves
                // instead, and says so rather than doing nothing.
                const ok = await saved(t.file);
                host?.report?.('No stage on this page; ' + (ok ? 'the extract was saved instead' : 'and the extract could not be saved: kits/io.js did not load'));
                return;
              }
              const spec = [r.repo, t.dest].filter(Boolean).join(':');
              const store = window.Alpine?.store?.('browser');
              // Aimed before the switch, so a bench that mounts on the way in
              // reads it at init; a bench already mounted takes it directly.
              intake.aim(spec);
              const added = intake.take({ text: built.json, name: t.file, size: built.json.length });
              // THE WORKBOOK COMES OFF THE STAGE AS THE EXTRACT GOES ON. A
              // dropped workbook is itself a staged item, and a Send carries
              // every staged item, so leaving it there would commit the bytes
              // the reception exists to keep back. Only a local item is
              // removed: a workbook opened from a repo is not on the stage.
              if (f.local && store) {
                store.stage = (store.stage || []).filter(it => !(it.local &&
                  ((f.id != null && it.id === f.id) || (it.name === f.name && !it.isText))));
              }
              window.__app?.goStage?.();
              if (added?.length === 1) intake.focus?.(added[0]);
            };
            // A REPAINT, NOT ONLY THE FIGURES. A reception arrives with sheets
            // already ticked, and until 2026-09-14 the first build waited for
            // a tick that never came: the figure line read "…" and Stage
            // stayed dark on a pick the reader had not touched. The repaint
            // is what schedules the build.
            repaintExtract();
          };

          // ---- links and details ----

          // Every link as a row: the same three words the Overview uses, so a
          // line read there is a row found here.
          const KIND_ORDER = ['formula', 'pivot', 'load', 'source', 'chart', 'validation'];
          const linkRows = () => [...links]
            .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)
              || a.from.name.localeCompare(b.from.name) || a.to.name.localeCompare(b.to.name))
            .map(l => {
              const w = M.words(l);
              return { From: w.from, Link: w.verb, To: w.to, Count: l.count ?? '', Cells: l.cells.join(', '),
                Via: (l.via || []).join(', '), Detail: l.detail || '' };
            });

          const detailsSurface = () => {
            const picks = detail.picker ? options() : [];
            const bar = [
              picks.length > 1 ? `<select data-xs="pick" class="select select-sm select-bordered">${picks.join('')}</select>` : '',
              detail.picker === 'sheets' ? `<label class="flex items-center gap-1.5 text-xs">Header row
                <input data-xs="hdr" type="number" min="0" value="${headerRow}" class="input input-sm input-bordered w-16"></label>` : '',
              detail.picker === 'caches' ? recordNote() : '',
              detail.id === 'people' && people && !people.lists
                ? `<span class="text-xs opacity-70">name lists unavailable: addresses, comment authors and file properties only</span>` : '',
            ].filter(Boolean).join('');
            // The pills scroll sideways on one line rather than wrapping, so
            // the grid below starts at the same height whichever is picked.
            return `<div class="flex h-full min-h-0 flex-col">
              <div class="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-base-300 bg-base-100 px-2 py-1.5">
                ${DETAILS.map(v => `<button type="button" data-dt="${v.id}" class="btn btn-xs shrink-0 ${
                  v === detail ? 'btn-active' : 'btn-ghost'}" ${v.count ? '' : 'disabled'}>${esc(v.label)}</button>`).join('')}
              </div>
              ${bar ? `<div class="flex shrink-0 flex-wrap items-center gap-2 border-b border-base-300 bg-base-100 px-3 py-1.5">${bar}</div>` : ''}
              <div data-xs="dt-body" class="relative min-h-0 flex-1 bg-base-100 ${detail.surface ? 'overflow-auto' : ''}"></div>
            </div>`;
          };

          const wireDetails = () => {
            for (const b of stage.querySelectorAll('[data-dt]')) b.onclick = () => {
              detail = DETAILS.find(v => v.id === b.dataset.dt) || detail;
              paint();
            };
            const picker = stage.querySelector('[data-xs="pick"]');
            if (picker) picker.onchange = (e) => {
              const i = Number(e.target.value);
              if (detail.picker === 'caches') cache = i; else pick = i;
              paint();
            };
            // 0 means "no header row": profile every row and name no heading.
            const hdr = stage.querySelector('[data-xs="hdr"]');
            if (hdr) hdr.onchange = (e) => { headerRow = Math.max(0, Number(e.target.value) || 0); paint(); };
            const body = stage.querySelector('[data-xs="dt-body"]');
            if (detail.surface) body.innerHTML = detail.surface();
            else drawGrid(body, detail.rows(), detail.empty?.());
          };

          const SEGMENTS = [['overview', 'Overview'], ['links', 'Links'], ['details', 'Details']];
          let find = null;
          const paint = () => {
            dropGrid();
            for (const b of tabs.querySelectorAll('[data-seg]')) {
              const on = b.dataset.seg === seg;
              b.classList.toggle('tab-active', on);
              b.setAttribute('aria-selected', String(on));
            }
            find?.classList.toggle('hidden', seg === 'overview');
            stage.scrollTop = 0;
            if (seg === 'overview') { stage.innerHTML = overviewSurface(); wireExtract(); return; }
            if (seg === 'links') {
              stage.innerHTML = `<div data-xs="ln-body" class="relative h-full bg-base-100"></div>`;
              drawGrid(stage.firstElementChild, M ? linkRows() : [],
                linksErr || (M ? 'No links between the parts of this workbook.' : 'The links kit did not load.'));
              return;
            }
            stage.innerHTML = detailsSurface();
            wireDetails();
          };

          msg.remove();
          tabs.classList.remove('hidden');
          tabs.classList.add('flex');
          tabs.innerHTML = `<div role="tablist" class="tabs tabs-box tabs-sm">${SEGMENTS.map(([id, label]) =>
            `<button type="button" role="tab" data-seg="${id}" class="tab">${label}</button>`).join('')}</div>`;
          for (const b of tabs.querySelectorAll('[data-seg]')) b.onclick = () => { seg = b.dataset.seg; paint(); };
          find = document.createElement('input');
          find.type = 'search';
          find.placeholder = 'Filter rows';
          find.className = 'input input-xs input-bordered ml-auto w-40';
          find.oninput = () => { filter = find.value.trim().toLowerCase(); applyFilter(); };
          tabs.append(find);
          paint();
        } catch (e) {
          fail(e?.reader ? e.message : 'Could not read the workbook: ' + ((e && e.message) || String(e)));
        }
      }
    },
  },
});
