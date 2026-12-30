// kits/map-patterns.js: the coded page units the Map reads (window.MapPatterns).
// data/ui-units/ as one object (units, codes, parts, dimensions, instances) with
// the screenshots taken of each, read once and used by the Structure,
// Components and page-unit tabs.
//
// The Map's component takes these members as its own (map.js, mix), so `this`
// is the Map, or the part that called.
(function () {
  const {
    esc, UI_CODES, UI_UNITS, UI_CODED, UI_PARTS, UI_DIMS, UI_INSTANCES, UI_PRIVATE, UI_THUMBS,
    UI_THUMBS_PRIVATE,
  } = window.MapUi;

  // The shots read, file -> object URL, kept while the page is open so that a
  // Map mounted again draws them at once; and those asked for.
  const SHOTS = new Map(), asked = new Set();

  window.MapPatterns = {
    members() {
      // A shot that did not arrive is asked for again by the next Map.
      for (const file of asked) if (!SHOTS.has(file)) asked.delete(file);
      const queue = [];
      let reading = false;
      // The tabs that draw unit or component shots (patThumb, componentGallery).
      const SHOT_TABS = new Set(['units', 'patterns', 'dimensions', 'components', 'forms', 'model']);

      return {
        patReg: null,
        patLoading: false,
        patErr: '',
        patNote: '',
        patThumbs: {},   // unit -> { desk, phone, store }
        patMarks: null,   // unit -> { desk, phone: { slots, comps, unseen } }
        componentShots: null, // component file -> { page, desk, phone: { file, box } }
        // Which shot the cards show. Blank until the tab loads, then the one this
        // screen is closest to: a phone shows phone shots, everything else the
        // desktop ones. The labels are the FAB's width bar's, whose Phone 390 and
        // Desktop 1280 are the widths the shots were taken at.
        patShot: '',
        patBlobs: Object.fromEntries(SHOTS),    // a shot's file -> object URL, for the shots fetched under a token
        // The units' filter, which Dimensions and Model set before opening Units.
        // patPick is each filter row's code, '' for All and '(none)' for the
        // units with no code on it; patAxis, the row whose label sorts the
        // cards into sections.
        patAxis: 'job',
        patPick: { job: '', answer: '', body: '', frame: '' },
        // Two yes-or-no chips beside the repositories: repeats a kit, which is no
        // dimension and so narrows Dimensions too (patRows), and whether a unit
        // has a layout of its own below 640 pixels (patOwnPhone).
        patOnly: { hand: false, phone: false },
        // Leaving Respond drops its answer pick, and the sections by Answer.
        patPickSet(axis, code){
          const pick = { ...this.patPick, [axis]: code };
          if (axis === 'job' && code !== 'respond') {
            pick.answer = '';
            if (this.patAxis === 'answer') this.patAxis = 'job';
          }
          this.patPick = pick;
        },
        patClear(){
          this.patPick = Object.fromEntries(Object.keys(this.patPick).map(k => [k, '']));
          if (this.patAxis === 'answer') this.patAxis = 'job';
          this.patOnly = { hand: false, phone: false };
        },
        loadPatterns(){
          return this.readOnce('patReg', 'pat', 'UI units', async hub => {
            const rowsOf = async (gh, p) => window.Csv.rows((await gh.get(p)).text);
            const home = new window.GH({ token: window.TOKEN, repo: UI_PRIVATE });
            // The parts, the checks and the private repository's pages are
            // additions to the coding, so the tab draws without one that did
            // not read and patNote names it.
            const [dims, codes, units, coded, more, priv] = await Promise.all([rowsOf(hub, UI_DIMS), rowsOf(hub, UI_CODES), rowsOf(hub, UI_UNITS), rowsOf(hub, UI_CODED),
              this.patFiles([UI_PARTS, UI_INSTANCES], p => rowsOf(hub, p)),
              this.hasToken() ? this.patFiles([UI_UNITS, UI_CODED, UI_INSTANCES], p => p === UI_INSTANCES ? window.GH.found(rowsOf(home, p), []) : rowsOf(home, p), UI_PRIVATE + ':', 'budget-drs file') : { left: '' }]);
            if (!codes.length) throw new Error('no codes');
            const { [UI_UNITS]: pUnits = [], [UI_CODED]: pCoded = [], [UI_INSTANCES]: pInst = [] } = priv;
            const byUnit = new Map([...units, ...pUnits].map(u => [u.unit, u]));
            const byInst = new Map([...(more[UI_INSTANCES] || []), ...pInst].map(r => [r.unit, r]));
            const rows = [...coded, ...pCoded].map(c => {
              const u = byUnit.get(c.unit) || {};
              return {
                ...u, ...c,
                // The commit the reader read the unit at, which is where its
                // file:line citations resolve; a census rerun restamps units.csv.
                at: c.at || u.at,
                label: u.label || c.unit,
                repo: u.repo || c.unit.split(':')[0],
                app_ring: u.app_ring ?? '',
                frameList: window.Csv.list(c.frame),
                phoneCode: String(c.phone || '').split(':')[0],
                inst: byInst.get(c.unit) || null,
              };
            });
            if (!this.patShot) this.patShot = window.matchMedia?.('(max-width: 639px)').matches ? 'phone' : 'desk';
            this.patNote = [this.hasToken() ? '' : 'budget-drs pages live in the private home repository and need a token', more.left, priv.left].filter(Boolean).join(' ');
            this.loadPatternThumbs();
            const read = new Set(rows.map(r => r.unit));
            const uncoded = [...units, ...pUnits].filter(u => !read.has(u.unit)).map(u => ({ ...u, label: u.label || u.unit }));
            return { dims, codes, rows, uncoded, parts: more[UI_PARTS] || [] };
          });
        },
        // Several files the tab can draw without: each that read, by its path,
        // and in `left` a line naming those that did not.
        async patFiles(paths, read, where = '', noun = 'file'){
          const { got, unread } = await this.readEach(paths, async p => [p, await read(p)], { id: p => where + p, member: 'patNote' });
          return { ...Object.fromEntries(got), left: window.GH.leftOut(unread, noun)?.text || '' };
        },
        // Which shots there are, and what can be drawn over them
        // (node/build/ui-shots.mjs and component-shots.mjs): a unit's frame
        // controls and body, and every component's box. The images are read
        // as the cards that show them are drawn (patImage).
        async loadPatternThumbs(){
          if (!this.hasToken()) return;
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' });
          const [PUBLIC, PRIVATE, MARKS, COMPONENTS] = [UI_THUMBS + 'thumbs.csv', UI_THUMBS_PRIVATE + 'thumbs.csv', UI_THUMBS + 'ui-unit-marks.json', UI_THUMBS + 'component-shots.json'];
          const { left, ...got } = await this.patFiles([PUBLIC, PRIVATE, MARKS, COMPONENTS], async p => {
            const { text } = await reg.get(p);
            return p.endsWith('.csv') ? window.Csv.rows(text) : JSON.parse(text);
          });
          this.patMarks = got[MARKS] || null;
          this.componentShots = got[COMPONENTS] || null;
          this.patThumbs = Object.fromEntries([[PUBLIC, UI_THUMBS], [PRIVATE, UI_THUMBS_PRIVATE]].flatMap(([p, dir]) =>
            (got[p] || []).map(r => [r.unit, { desk: r.desk && dir + r.desk, phone: r.phone && dir + r.phone }])));
          if (left) this.patNote = [this.patNote, left].filter(Boolean).join(' ');
        },
        // A shot by its file: its address once it is read, and until then '' and
        // a place in the queue, read six at a time. A card drawn as HTML
        // carries the file in data-pat-shot, and its image is filled in.
        patImage(file){
          if (file && !asked.has(file)) { asked.add(file); queue.push(file); this.patRead(); }
          return this.patBlobs[file] || '';
        },
        patImg(file, cls){ const src = this.patImage(file); return '<img data-pat-shot="' + esc(file) + '"' + (src ? ' src="' + esc(src) + '"' : '') + ' alt="" loading="lazy" class="' + cls + '">'; },
        patRead(){
          if (reading) return;
          reading = true;
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' }), unread = [];
          const run = async () => {
            for (let file = queue.shift(); file; file = queue.shift()) {
              try {
                const url = URL.createObjectURL(new Blob([(await reg.bytes(file)).bytes], { type: 'image/jpeg' }));
                SHOTS.set(file, url);
                this.patBlobs[file] = url;
                for (const el of document.querySelectorAll('img[data-pat-shot="' + CSS.escape(file) + '"]')) el.src = url;
              } catch (e) {
                unread.push({ id: file, error: window.GH.why(e) });
                this.noteOf(e, 'The shot ' + file + ' is left out');
              }
            }
          };
          // After this draw, so that the cards drawn with it are in one job.
          queueMicrotask(() => this.tapJob('page shots', () => Promise.all(Array.from({ length: 6 }, run))).finally(() => {
            reading = false;
            if (unread.length) this.patNote = window.GH.leftOut(unread, 'shot').text;
          }));
        },
        // A box given as fractions of its image, as the position of an overlay.
        boxStyle(b){ return 'left:' + (b[0] * 100) + '%;top:' + (b[1] * 100) + '%;width:' + (b[2] * 100) + '%;height:' + (b[3] * 100) + '%'; },
        // What a tab draws over a shot, as absolutely placed boxes for a
        // relative wrapper that is exactly the image's size. `page` draws the
        // unit's own slots, a solid amber box on each frame control and a
        // dashed blue one on the body; `comp`, a set of mount names, those
        // components' boxes in green; `labels` names each slot on its box's
        // top edge, for an image shown large.
        shotMarks(u, kind, { page = false, comp = null, labels = false } = {}){
          const o = this.patMarks?.[u?.unit]?.[kind === 'phone' ? 'phone' : 'desk'];
          if (!o) return '';
          const at = this.boxStyle;
          const out = [];
          if (page) for (const m of o.slots || []) {
            const frame = m.k === 'frame';
            out.push('<span class="pointer-events-none absolute rounded-sm border ' + (frame ? 'border-amber-600' : 'border-dashed border-blue-600') + '" style="' + at(m.box) + '">'
              + (labels ? '<span class="absolute left-0 whitespace-nowrap rounded-sm px-1 text-xs font-bold leading-tight text-white '
                  + (frame ? 'bg-amber-700 ' : 'bg-blue-700 ') + (m.box[1] > 0.03 ? 'top-0 -translate-y-1/2' : 'top-0') + '">' + esc(m.n) + '</span>' : '')
              + '</span>');
          }
          // A sliver is skipped: the next card of a strip, its edge just
          // inside the shot.
          if (comp) for (const c of o.comps || []) if (comp.has(c.n) && c.box[2] > 0.05 && c.box[3] > 0.05)
            out.push('<span class="pointer-events-none absolute rounded-sm border-2 border-emerald-600" style="' + at(c.box) + '"></span>');
          return out.join('');
        },
        // A unit's shot as its file, '' where none was taken.
        patShotFile(u, kind){ return this.patThumbs[u?.unit]?.[kind] || ''; },
        // The Units gallery is an x-show section, so its hidden cards call this
        // on every tab; only a tab that draws shots reads them. Reading mapTab
        // here also re-runs a hidden card's binding when its tab opens.
        patThumb(u, kind){ return SHOT_TABS.has(this.mapTab) ? this.patImage(this.patShotFile(u, kind)) : ''; },
        // Where a unit is: its address as units.csv records it, the first where
        // several are listed, else its first file.
        patAddr(u){
          return String(u.address || '').split(' | ')[0].trim() || String(u.files || '').split(';')[0];
        },
        patCodeName(axis, code){
          const k = String(code || '').split(':')[0];
          const c = (this.patReg?.codes || []).find(x => x.axis === axis && x.code === k);
          return c ? c.name : String(code || '');
        },
        patCodesOf(u, axis){
          if (axis === 'frame') return u.frameList;
          if (axis === 'phone') return u.phoneCode ? [u.phoneCode] : [];
          if (axis === 'ring') return u.app_ring !== '' ? [String(u.app_ring)] : [];
          // Any other dimension, split as frame is, so a dimension
          // of any number (answer) counts each of a unit's codes.
          return String(u[axis] || '').split(';').map(x => x.trim()).filter(Boolean);
        },
      };
    },
  };
})();
