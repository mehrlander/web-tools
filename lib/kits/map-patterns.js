// kits/map-patterns.js: the coded page units the Map reads (window.MapPatterns).
// data/ui-units/ as one object (units, codes, parts, dimensions, instances) with
// the screenshots taken of each, read once and used by the Structure,
// Components and page-unit tabs.
//
// The Map's component takes these members as its own (map.js, mix), so `this`
// is the Map, or the part that called.
(function () {
  const {
    useRef, esc, UI_CODES, UI_UNITS, UI_CODED, UI_PARTS, UI_DIMS, UI_INSTANCES, UI_PRIVATE, UI_THUMBS,
    UI_THUMBS_PRIVATE,
  } = window.MapUi;

  window.MapPatterns = {
    members() {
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
        patBlobs: {},    // 'unit|kind' -> object URL, for the shots fetched under a token
        // The units' filter, which Dimensions and Model set before opening Units.
        // patPick is each filter row's code, '' for All and '(none)' for the
        // units with no code on it; patAxis, the row whose label sorts the
        // cards into sections.
        patAxis: 'job',
        patPick: { job: '', answer: '', body: '', frame: '' },
        // Two yes-or-no chips beside the repositories: hand-built, which is no
        // dimension and so narrows Dimensions too (patRows), and whether a unit
        // has a layout of its own below 640 pixels (anything but Same).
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
        async loadPatterns(){
          if (this.patReg || this.patLoading) return;
          this.patLoading = true;
          this.patErr = '';
          this.patNote = '';
          try {
            const rowsOf = (gh, p) => gh.get(p).then(r => window.Csv.rows(r.text));
            const hub = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
            // The parts and the checks are additions to the coding, so either
            // missing leaves the gallery as it was rather than failing the tab.
            const quiet = (gh, p) => rowsOf(gh, p).catch(() => []);
            const [dims, codes, units, coded, parts, inst] = await Promise.all([
              rowsOf(hub, UI_DIMS), rowsOf(hub, UI_CODES), rowsOf(hub, UI_UNITS), rowsOf(hub, UI_CODED),
              quiet(hub, UI_PARTS), quiet(hub, UI_INSTANCES)]);
            if (!codes.length) throw new Error('no codes');
            let pUnits = [], pCoded = [], pInst = [];
            if (this.hasToken()) {
              try {
                const home = new window.GH({ token: window.TOKEN, repo: UI_PRIVATE });
                [pUnits, pCoded, pInst] = await Promise.all([rowsOf(home, UI_UNITS), rowsOf(home, UI_CODED), quiet(home, UI_INSTANCES)]);
              } catch (e) { this.patNote = 'budget-drs pages unread: ' + UI_PRIVATE + ' ' + UI_CODED + ' (' + (e?.message || e) + ')'; }
            } else this.patNote = 'budget-drs pages live in the private home repository and need a token';
            const byUnit = new Map([...units, ...pUnits].map(u => [u.unit, u]));
            const byInst = new Map([...inst, ...pInst].map(r => [r.unit, r]));
            const split = (v) => String(v || '').split(';').map(x => x.trim()).filter(Boolean);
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
                frameList: split(c.frame),
                phoneCode: String(c.phone || '').split(':')[0],
                inst: byInst.get(c.unit) || null,
              };
            });
            this.patReg = { dims, codes, rows, parts };
            if (!this.patShot) this.patShot = window.matchMedia?.('(max-width: 639px)').matches ? 'phone' : 'desk';
            this.loadPatternThumbs(hub);
          } catch (e) {
            this.patErr = 'UI units load failed: ' + (e?.message || e);
          } finally { this.patLoading = false; }
        },
        // The shots are a nicety over the coding, so a missing manifest leaves a
        // card with its placeholder rather than failing the tab.
        async loadPatternThumbs(hub){
          const thumbs = {};
          const take = (rows, store) => {
            for (const r of rows) thumbs[r.unit] = { desk: r.desk, phone: r.phone, store };
          };
          if (!this.hasToken()) { this.patThumbs = thumbs; return; }
          let reg;
          try { reg = new window.GH({ token: window.TOKEN, repo: this.registry() }); } catch { this.patThumbs = thumbs; return; }
          try { take(window.Csv.rows((await reg.get(UI_THUMBS + 'thumbs.csv')).text), 'public'); } catch {}
          try { take(window.Csv.rows((await reg.get(UI_THUMBS_PRIVATE + 'thumbs.csv')).text), 'private'); } catch {}
          // What can be drawn over a shot (node/build/ui-shots.mjs, ui-unit-marks.json):
          // the unit's frame controls and body, and every component's box. A
          // shot is the plain page; shotMarks draws what a tab asks for.
          reg.get(UI_THUMBS + 'ui-unit-marks.json').then(r => { this.patMarks = JSON.parse(r.text); }).catch(() => {});
          this.patThumbs = thumbs;
          // Six at a time, none of them blocking the page: every unit's two shots,
          // then each component photographed where the app shows it
          // (node/build/component-shots.mjs), for the Components tab's gallery.
          const jobs = Object.entries(thumbs)
            .flatMap(([unit, t]) => ['desk', 'phone'].filter(k => t[k])
              .map(k => [unit + '|' + k, (t.store === 'public' ? UI_THUMBS : UI_THUMBS_PRIVATE) + t[k]]));
          try {
            this.componentShots = JSON.parse((await reg.get(UI_THUMBS + 'component-shots.json')).text);
            for (const c of Object.values(this.componentShots || {}))
              for (const k of ['desk', 'phone']) if (c?.[k]?.file) jobs.push(['component|' + c[k].file, UI_THUMBS + c[k].file]);
          } catch {}
          const run = async () => {
            for (let job = jobs.shift(); job; job = jobs.shift()) {
              const [key, file] = job;
              try {
                const b = await reg.bytes(file);
                this.patBlobs[key] = URL.createObjectURL(new Blob([b.bytes], { type: 'image/jpeg' }));
              } catch { /* the card keeps its placeholder */ }
            }
          };
          // ON DEMAND, not on load: Structure, the Map's front tab, reads the
          // units for its counts and draws no shot, yet the queue used to start
          // here and read all ~390 images (19.5 MB, one contents call each) on
          // every Map open. The queue now starts at the first patThumb() on a
          // tab in SHOT_TABS, or at componentGallery().
          this._thumbStart = () => { this._thumbStart = null; return Promise.all(Array.from({ length: 6 }, run)); };
          if (this._thumbWanted) this._thumbStart();
        },
        // A tab that draws shots says so here (patThumb calls it); the first
        // call starts the read queue loadPatternThumbs prepared.
        patShotsWanted(){
          this._thumbWanted = true;
          if (this._thumbStart) this._thumbStart();
        },
        shotMarks(u, kind, { page = false, comp = null, labels = false } = {}){
          const o = this.patMarks?.[u?.unit]?.[kind === 'phone' ? 'phone' : 'desk'];
          if (!o) return '';
          const at = b => 'left:' + (b[0] * 100) + '%;top:' + (b[1] * 100) + '%;width:' + (b[2] * 100) + '%;height:' + (b[3] * 100) + '%';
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
        // The Units gallery is an x-show section, so its hidden cards call this
        // on every tab; only a tab that draws shots starts the reads. Reading
        // mapTab here also re-runs a hidden card's binding when its tab opens.
        patThumb(u, kind){
          if (!this._thumbWanted && SHOT_TABS.has(this.mapTab)) this.patShotsWanted();
          const t = this.patThumbs[u.unit];
          if (!t || !t[kind]) return '';
          return this.patBlobs[u.unit + '|' + kind] || '';
        },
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
