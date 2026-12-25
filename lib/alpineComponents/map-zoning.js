// map-zoning.js: Zoning, a section of the Context view (map.js, MAP_PARTS), in a file of its own.
// The documentation files grouped into zones and desks, read from the
// catalog research in the private registry.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapZoning() {
  Alpine.data('mapZoning', function () {
    const {
      useRef, PROPS_VOCAB, treeOpener, LIT,
    } = window.MapUi;

    // The documentation catalog's codes per file (position, folder kind, role,
    // function, approval, edit), read from the private registry with the
    // viewer's token because it names paths in private repos. A research
    // snapshot, written by build_view.py beside it, not a maintained registry:
    // where the catalog data lives long term is the owner's pending decision
    // (user call 4d3c77ad-doc-catalog-data-home).
    const DOC_CATALOG = 'research/2026-11-22-doc-catalog-codes/catalog-view.json';
    // The Zoning subview's bands, one hue each, which a kind row's icon takes
    // so a kind reads as its band's wherever a zone or desk places it. The
    // description band's key is quoted: a bare description: at a line's
    // start reads as the component's own description to the suite
    // (component-descriptions, map-tabs).
    const CAT_BAND = {
      policy: 'text-blue-600', resources: 'text-violet-600', 'description': 'text-cyan-600', procedural: 'text-emerald-600',
      research: 'text-fuchsia-600', domain: 'text-rose-600', records: 'text-stone-500',
    };
    // A band's kinds: one per kind of file in it. Policy and resources take
    // their kinds from the path (the catalog's position code files an agent
    // definition under skill); every other group from the catalog value that
    // feeds it, or, outside the catalog, from the rule that placed the file.
    // A band past CAT_KIND_MAX kinds folds its smallest into Other.
    const CAT_KIND_MAX = 10;
    const CAT_KIND = {
      contract: { label: 'Contract', icon: 'ph-handshake' },
      general: { label: 'General', icon: 'ph-book-open' },
      skill: { label: 'Skill', icon: 'ph-lightning' },
      reference: { label: 'Reference', icon: 'ph-bookmark-simple' },
      agent: { label: 'Agent', icon: 'ph-robot' },
      prompt: { label: 'Prompt', icon: 'ph-chat-text' },
      readme: { label: 'Readme', icon: 'ph-file-text' },
      other: { label: 'Other', icon: 'ph-dots-three' },
    };
    // Each band's kinds, once per catalog, group-files and marks read.
    let catKindMemo = { c: null, x: null, v: 0, m: new Map() };
    // What an empty value means on each dimension.
    const CAT_BLANK = { edit: 'undeclared', program: 'none', sets: 'none', function: 'not coded', role: 'not read' };
    // The catalog flattened to one row per file, once per read.
    const catFlat = new WeakMap();
    // The bands, once per hierarchy.
    const catCardsMemo = new WeakMap();
    // The grouped files outside the catalog (group-files.json, beside
    // DOC_CATALOG), read when the subview opens; without it a band lists
    // its catalog files only.
    const DOC_GROUP_FILES = 'research/2026-11-22-doc-catalog-codes/group-files.json';
    // Zoning (owner, 2026-12-15: "Zoning is fine for now."): each folder's
    // retention class, a row of zoning.csv beside DOC_CATALOG. A file takes
    // its repo's row with the longest matching folder prefix, zoning.py's
    // rule; a prefix '' is the repo root's own files. A row's prefixes
    // column lists the prefixes it covers, ';'-joined; a row without one is
    // read as its folder path. A row with neither marks no file. Each zone
    // has a glyph, its editing rule, a tone for its panel and its lots, and
    // the kinds that agree with it (`own`), for the marks below.
    const DOC_ZONING = 'research/2026-11-22-doc-catalog-codes/zoning.csv';
    const CAT_ZONE = {
      garden: { icon: 'ph-plant', gloss: 'tended, edited in place',
        tone: { box: 'border-emerald-500/30 bg-emerald-500/5', text: 'text-emerald-700', lot: 'border-emerald-600/50 bg-emerald-500/20' },
      },
      stream: { icon: 'ph-waves', gloss: 'written once, corrected by a later entry',
        tone: { box: 'border-sky-500/30 bg-sky-500/5', text: 'text-sky-700', lot: 'border-sky-600/50 bg-sky-500/20' },
        own: 'write-once' },
      scaffold: { icon: 'ph-hammer', gloss: 'for one job, then promoted or deleted',
        tone: { box: 'border-amber-500/30 bg-amber-500/5', text: 'text-amber-700', lot: 'border-dashed border-amber-600/70 bg-amber-500/20' },
      },
      generated: { icon: 'ph-gear-six', gloss: 'rebuilt from a source',
        tone: { box: 'border-slate-500/30 bg-slate-500/5', text: 'text-slate-600', lot: 'border-slate-500/50 bg-slate-500/20' },
        own: 'generated' },
      unzoned: { icon: 'ph-question', gloss: 'no zoning row covers its folder',
        tone: { box: 'border-dashed border-base-300 bg-base-200/30', text: 'text-base-content/60', lot: 'border-dashed border-base-300 bg-base-200' } },
    };
    // A kind that is a file's own edit marking and is named for one zone's
    // rule: in any other zone the marking and the folder's zone disagree.
    const catClash = (kind, zone) => Object.entries(CAT_ZONE).some(([k, z]) => z.own === kind.toLowerCase() && k !== zone);
    // The first desks (owner, 2026-12-15, closing 5bb7471f-first-desks:
    // "Adopt the seven"): first-desks.csv beside DOC_CATALOG. A documentation
    // desk's kind_rows name the kind rows it keeps, "Label N" in its band or
    // "Label N (<band> band)" in another. Its also_by_path names files it
    // keeps in a row of another desk, "<repo> <folder>/ (N files the tab
    // files under <Band>: <Kind>)"; those files go to that desk. An
    // also_by_path in any other form is a note, not a cover. Program-work
    // desks have no band and do not show here.
    const DOC_DESKS = 'research/2026-11-22-doc-catalog-codes/first-desks.csv';
    // A desk's face, by persona: a portrait's address as `src` when one
    // exists, else a monogram disc in the desk's own tint. The one map a
    // portrait replaces a monogram in.
    const CAT_FACE = {
      'Denis Diderot': { cls: 'bg-violet-100 text-violet-800' },
      Plutarch: { cls: 'bg-orange-100 text-orange-800' },
      'John Wilkins': { cls: 'bg-teal-100 text-teal-800' },
      Justinian: { cls: 'bg-blue-100 text-blue-800' },
      'Karl Baedeker': { cls: 'bg-cyan-100 text-cyan-800' },
      'Samuel Pepys': { cls: 'bg-emerald-100 text-emerald-800' },
      Herodotus: { cls: 'bg-fuchsia-100 text-fuchsia-800' },
    };
    const catFace = (persona) => {
      const f = CAT_FACE[persona] || { cls: 'bg-base-200 text-base-content/60' };
      return { src: f.src || '', cls: f.cls, initial: persona ? persona.split(' ').pop().charAt(0) : '–' };
    };
    // The zones, desks and the edit vocabulary's labels, built once per
    // read, outside Alpine's state.
    let CAT_MARKS = null;
    const catMarksBuild = (zoning, desks, vocab) => {
      const zones = new Map();
      for (const r of zoning) {
        const pre = r.prefixes ? r.prefixes.split(';') : (/^[\w./-]+$/.test(r.folder) ? [r.folder.replace(/\/?$/, '/')] : null);
        if (!pre || !CAT_ZONE[r.zoning]) continue;
        if (!zones.has(r.repo)) zones.set(r.repo, []);
        for (const p of pre) zones.get(r.repo).push({ p, row: r });
      }
      const rows = [], paths = [];
      for (const d of desks.filter(d => d.remit_kind === 'documentation kind' && d.band)) {
        const desk = { key: d.desk, desk: d.desk, persona: d.persona, why: d.why_this_persona };
        for (const item of (d.kind_rows || '').split(';')) {
          const m = item.trim().match(/^(.*?)\s+(\d+)(?:\s+\((.*)\))?$/);
          if (!m) continue;
          const band = m[3]?.match(/^(\w+) band$/)?.[1];
          rows.push({ ...desk, band: band || d.band, kind: m[1].toLowerCase() });
        }
        const p = (d.also_by_path || '').match(/^(\S+) (\S+\/) \((\d+) files the tab files under (.+?): (.+)\)$/);
        if (p) paths.push({ ...desk, repo: p[1], prefix: p[2], bandLabel: p[4].toLowerCase(), kind: p[5].toLowerCase() });
      }
      // The gitattributes edit values' labels (docs/vocabularies.csv), so a
      // rule and a catalog value that name one policy show one spelling.
      const labels = Object.fromEntries(vocab.filter(v => v.registry === 'gitattributes' && v.property === 'edit').map(v => [v.value, v.label]));
      return { zones, rows, paths, labels, of: new Map() };
    };
    // The zoning map's shapes, in px: its width as laid out, which is the
    // least width it is shown at (a name must fit there), and its height.
    const ZONE_MAP = [{ w: 340, h: 612, cls: '@3xl:hidden' }, { w: 768, h: 480, cls: 'hidden @3xl:@max-5xl:block' },
      { w: 1024, h: 480, cls: 'hidden @5xl:@max-7xl:block' }, { w: 1280, h: 480, cls: 'hidden @7xl:@max-[97rem]:block' },
      { w: 1552, h: 480, cls: 'hidden @[97rem]:block' }];
    // A folder's name on its lot: the whole path, else its last two parts or
    // its last, broken after a slash, a hyphen or a space; none where none
    // fits. A name two lots of a zone share leads with its repository, and is
    // whole or left out.
    const lotFolder = l => l.label.split(' (')[0];
    const lotName = (l, w, h) => {
      const full = lotFolder(l), seg = full.split('/');
      for (const name of l.shared ? [l.repo + '/' + full] : [full, seg.slice(-2).join('/'), seg.at(-1)]) for (const lead of [16, 0]) { // the repository's mark, where it fits
        let rows = 1, at = lead;
        for (const part of name.split(/(?<=[/\- ])/)) {
          const px = part.length * 6;
          if (px > w - 8) { rows = Infinity; break; }
          if (at + px > w - 8) { rows++; at = 0; }
          at += px;
        }
        if (rows * 15 + 4 <= h) return { name, lead, count: (rows + 1) * 15 + 4 <= h };
      }
      return null;
    };
    // The zoning map's lots, once per zoneView.
    const zoneLotsMemo = new WeakMap();
    // The zones' rows, once per catalog, group-files and marks read.
    let zoneMemo = { stamp: null, out: [] };

    return {
      init() { this.partOpened('zoning', this); },
      tokenReads() { if (this.mapTab === 'zoning') return this.tabReads('zoning'); },

      tabReads() { return Promise.all([this.loadDocCatalog(), this.loadCatGroupFiles(), this.loadCatMarks(), this.loadZoneMap()]); },

      tabSources({ add }) {
        add(DOC_CATALOG, 'Catalog', 'Documentation catalog codes, a research snapshot', this.registry());
        add(this.catSource + '/groups-rules.csv', 'Rules', 'The ordered rules that place each file in a band', this.registry());
        add(this.catSource + '/groups.py', 'Classifier', 'Sorts every Markdown file in the five repos into the bands', this.registry());
        add(this.catSource + '/build_view.py', 'Builder', 'Writes the catalog view, its hierarchy, dimensions and disagreements', this.registry());
        add(DOC_GROUP_FILES, 'Band files', 'The files outside the catalog, so a band lists every file it counts', this.registry());
        add(DOC_ZONING, 'Zoning', 'Each folder\'s zone, which places its files', this.registry());
        add(DOC_DESKS, 'Desks', 'The first desks, and the kinds and folders each keeps', this.registry());
        add(PROPS_VOCAB, 'Vocabulary', 'The edit values\' labels');
      },

      template: `
          <!-- Zoning: the documentation by zone, then desk, then kind (owner,
               2026-12-16). Each zone a tinted, bordered panel (CAT_ZONE) with
               its glyph, label, file count and editing rule. One zone shows at a time, the one picked by its name
               or by a lot on the map. Inside it a panel per desk that keeps files there,
               its avatar (catFace) and name said once, and an Unstaffed panel
               for the kinds no desk keeps. Inside a desk its kind rows with
               counts; a kind that straddles zones shows in each with the
               zone's share of it. A kind row opens its files in that zone in the deck. -->
          <section x-show="mapTab==='zoning'" data-at="zoning">
            <p x-show="!authed" class="text-base text-base-content/60" x-text="'Zoning reads ' + registry() + ', which only a token reads.'"></p>
            <p x-show="authed && docCatalog && !catHier" class="text-base text-base-content/60">The catalog on main carries no hierarchy.</p>
            <div data-at="diagram-map-zoning-lots">${treeOpener('map-zoning-lots', 'zoneMapHtml', 'zoneMapTap')}</div>
            <div x-show="zoneView.length && zoneMapTried" data-zones class="flex flex-col gap-3 min-w-0 pt-3 pb-3">
              <template x-for="z in zoneView.filter(z => z.key === zoneShown)" :key="z.key">
                <section :data-zone="z.key" :aria-label="z.label + ' zone, ' + z.n.toLocaleString() + ' files'"
                         class="rounded-box border-2 p-2 min-w-0 sm:p-3" :class="z.tone.box">
                  <header class="flex flex-wrap items-center gap-x-2 px-1 pb-2 min-w-0">
                    <i class="ph-fill text-xl shrink-0" :class="[z.icon, z.tone.text]" aria-hidden="true"></i>
                    <h3 class="text-base font-semibold" :class="z.tone.text" x-text="z.label"></h3>
                    <span class="text-sm tabular-nums text-base-content/60" x-text="z.n.toLocaleString()"></span>
                    <span class="min-w-0 text-sm text-base-content/60 max-sm:order-last max-sm:basis-full" x-text="z.rule"></span>
                    <span x-show="docCatalog?.generated" class="ml-auto shrink-0 text-sm tabular-nums text-base-content/60" data-zone-asof
                          data-title-tip="The day the files were sorted; a file added since is not counted" x-text="'as of ' + docCatalog?.generated"></span>
                  </header>
                  <div class="grid grid-cols-1 gap-2 min-w-0 md:grid-cols-2 2xl:grid-cols-3">
                    <template x-for="d in z.desks" :key="d.key">
                      <div :data-zone-desk="d.key" class="flex flex-col rounded-box border border-base-300 bg-base-100 min-w-0">
                        <div class="flex items-center gap-2 border-b border-base-200 px-2 py-1.5 min-w-0">
                          <template x-if="d.face.src"><img :src="d.face.src" alt="" class="size-7 shrink-0 rounded-full object-cover"></template>
                          <template x-if="!d.face.src">
                            <span class="grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold" :class="d.face.cls" aria-hidden="true" x-text="d.face.initial"></span>
                          </template>
                          <span class="shrink-0 font-medium" x-text="d.name" :data-title-tip="d.tip"></span>
                          <span class="min-w-0 truncate text-sm text-base-content/50" x-text="d.desk"></span>
                          <span class="ml-auto shrink-0 text-sm tabular-nums text-base-content/50" x-text="d.n.toLocaleString()"></span>
                        </div>
                        <div class="flex flex-col py-1 min-w-0">
                          <template x-for="k in d.kinds" :key="k.key">
                            <button type="button" :data-zone-kind="k.key" @click="zoneOpen(z, k)"
                                    :aria-label="k.label + ', ' + k.n + ' file' + (k.n === 1 ? '' : 's') + (k.of !== k.n ? ' of ' + k.of : '')"
                                    class="flex items-center gap-2 px-2 py-0.5 text-left cursor-pointer hover:text-primary min-w-0">
                              <i class="ph shrink-0" :class="[k.icon, k.hue]" aria-hidden="true"></i>
                              <span class="min-w-0 truncate" x-text="k.label"></span>
                              <i x-show="k.clash" class="ph ph-warning shrink-0 text-warning" role="img" :aria-label="k.clash" :data-title-tip="k.clash"></i>
                              <span class="ml-auto shrink-0 tabular-nums" x-text="k.n.toLocaleString()"></span>
                              <span class="w-14 shrink-0 text-right text-xs tabular-nums text-base-content/50" :class="!k.split && 'invisible'" x-text="'of ' + k.of.toLocaleString()"
                                    :data-title-tip="k.split"></span>
                            </button>
                          </template>
                        </div>
                      </div>
                    </template>
                  </div>
                </section>
              </template>
            </div>
          </section>
      `,

      // The catalog's codes, keyed by repo name then path (DOC_CATALOG). Read
      // once per page under a token; without one, or on a failed read, it
      // stays null and every catalog control and badge below is absent.
      docCatalog: null,
      _docCatalogTried: false,
      async loadDocCatalog(){
        if (this.docCatalog || this._docCatalogTried || !this.hasToken()) return;
        this._docCatalogTried = true;
        try {
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' });
          const doc = JSON.parse((await reg.get(DOC_CATALOG)).text);
          this.docCatalog = doc?.repos ? doc : null;
        } catch { this.docCatalog = null; }
      },
      // ── Zoning: the documentation by zone, then desk, then kind ───────
      // Reads the same catalog-view.json as the Inventory's role badges
      // (loadDocCatalog), the files outside it (loadCatGroupFiles), and the
      // zoning, desks and edit vocabulary (loadCatMarks).
      catExtraData: null,
      _catExtraTried: false,
      async loadCatGroupFiles(){
        if (this.catExtraData || this._catExtraTried || !this.hasToken()) return;
        this._catExtraTried = true;
        try {
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' });
          const doc = JSON.parse((await reg.get(DOC_GROUP_FILES)).text);
          this.catExtraData = doc?.repos ? doc : null;
        } catch { this.catExtraData = null; }
      },
      // Zoning and desks (DOC_ZONING, DOC_DESKS) from the registry, and the
      // hub's vocabulary (PROPS_VOCAB); without the first two every file is
      // unzoned and unstaffed. catMarksAt is the reactive stamp; the marks
      // live in CAT_MARKS.
      catMarksAt: 0,
      _catMarksTried: false,
      async loadCatMarks(){
        if (this.catMarksAt || this._catMarksTried || !this.hasToken()) return;
        this._catMarksTried = true;
        try {
          if (!window.Csv) await window.gh?.load?.('kits/csv.js');
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' });
          const hub = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const rows = (gh, p) => gh.get(p).then(r => window.Csv.rows(r.text)).catch(() => []);
          const [z, d, v] = await Promise.all([rows(reg, DOC_ZONING), rows(reg, DOC_DESKS), rows(hub, PROPS_VOCAB)]);
          CAT_MARKS = catMarksBuild(z, d, v);
          this.catMarksAt = Date.now();
        } catch { CAT_MARKS = null; }
      },
      // A file's zoning row: its repo's row with the longest prefix that
      // matches its path, null where none does or before the read.
      catZone(f){
        if (!this.catMarksAt || !CAT_MARKS || !f) return null;
        const m = CAT_MARKS.of;
        if (!m.has(f.id)) {
          let best = null;
          for (const z of CAT_MARKS.zones.get(f.repo) || []) {
            const hit = z.p === '' ? !f.path.includes('/') : f.path.startsWith(z.p);
            if (hit && (!best || z.p.length > best.p.length)) best = z;
          }
          m.set(f.id, best?.row || null);
        }
        return m.get(f.id);
      },
      // The desk that keeps a file of kind k in band c: the desk that keeps
      // its folder by path, else the kind's desk, else null.
      catDeskOf(f, c, k){
        if (!this.catMarksAt || !CAT_MARKS) return null;
        const kind = k.label.toLowerCase();
        return CAT_MARKS.paths.find(d => d.bandLabel === c.label.toLowerCase() && d.kind === kind && d.repo === f.repo && f.path.startsWith(d.prefix))
          || CAT_MARKS.rows.find(d => d.band === c.key && d.kind === kind) || null;
      },
      // The zones in CAT_ZONE's order, each with its desks in first-desks
      // order and Unstaffed last, each desk with its kind rows, largest
      // first. A row is a band's kinds of one label, so a rule and a
      // catalog value that share a label are one row; `of` is the row's
      // files in every zone, and `split` names its counts elsewhere.
      zonePick: '',
      // The zone whose desks show: the one picked, else the map's first.
      get zoneShown(){ return (this.zoneView.find(z => z.key === this.zonePick) || this.zoneLots.reduce((a, z) => !a || z.n > a.n ? z : a, null))?.key || ''; },
      get zoneView(){
        if (!this.catHier) return [];
        const stamp = [this.docCatalog, this.catExtraData, this.catMarksAt];
        if (zoneMemo.stamp && zoneMemo.stamp.every((x, i) => x === stamp[i])) return zoneMemo.out;
        const order = CAT_MARKS ? [...new Set(CAT_MARKS.rows.map(d => d.key))] : [];
        const zones = new Map(), totals = new Map();
        for (const c of this.catCards) for (const k of this.catKinds(c).list) {
          for (const f of k.files) {
            const zk = this.catZone(f)?.zoning || 'unzoned', d = this.catDeskOf(f, c, k), dk = d?.key || '';
            // Files a desk keeps by folder are named by the folder, since
            // their kind in the band is only what is left over.
            const label = d?.prefix ? this.catFolderLabel(d.prefix) : k.label, key = c.key + ':' + label;
            if (!zones.has(zk)) zones.set(zk, new Map());
            const desks = zones.get(zk);
            if (!desks.has(dk)) desks.set(dk, { key: dk || 'unstaffed', name: d ? d.persona : 'Unstaffed', desk: d ? d.desk : '',
              tip: d ? d.persona + ' · ' + d.desk + ': ' + d.why : '', face: catFace(d?.persona || ''), n: 0, kinds: new Map() });
            const desk = desks.get(dk);
            if (!desk.kinds.has(key)) desk.kinds.set(key, { key, label, icon: d?.prefix ? 'ph-folder-simple' : k.icon, hue: CAT_BAND[c.key] || '', band: c.label, files: [] });
            desk.kinds.get(key).files.push(f);
            desk.n++;
            if (!totals.has(key)) totals.set(key, new Map());
            totals.get(key).set(zk, (totals.get(key).get(zk) || 0) + 1);
          }
        }
        const rank = dk => dk ? (order.indexOf(dk) + 1 || order.length + 1) : order.length + 2;
        const out = Object.keys(CAT_ZONE).filter(zk => zones.has(zk)).map(zk => {
          const desks = [...zones.get(zk)].sort((a, b) => rank(a[0]) - rank(b[0])).map(([, d]) => ({ ...d,
            kinds: [...d.kinds.values()].sort((a, b) => b.files.length - a.files.length).map(k => {
              const t = totals.get(k.key), of = [...t.values()].reduce((a, b) => a + b, 0);
              return { ...k, n: k.files.length, of, clash: catClash(k.label, zk) ? 'Marked ' + k.label.toLowerCase() + ' in a folder zoned ' + zk : '', split: t.size > 1 ? [...t].filter(([z]) => z !== zk).map(([z, n]) => z + ' ' + n.toLocaleString()).join(' · ') : '' };
            }) }));
          return { key: zk, label: zk.charAt(0).toUpperCase() + zk.slice(1), icon: CAT_ZONE[zk].icon, tone: CAT_ZONE[zk].tone,
            rule: CAT_ZONE[zk].gloss, n: desks.reduce((a, d) => a + d.n, 0), desks };
        });
        zoneMemo = { stamp, out };
        return out;
      },
      catFolderLabel(p){ const s = p.replace(/\/$/, '').split('/').pop(); return s.charAt(0).toUpperCase() + s.slice(1); },
      // A kind row's files in its zone, in the deck; k is a kind row or a lot.
      zoneOpen(z, k){
        const owner = this.hub().split('/')[0];
        return this.openFileDeck(k.files.map(f => ({ path: owner + '/' + f.repo + '@main:' + f.path, local: f.repo + '/' + f.path })), 0, {
          icon: CAT_ZONE[z.key].icon, key: 'zoning:' + z.key + ':' + k.key, context: z.label + ' · ' + k.label,
          label: f => ({ title: f.local }) });
      },
      // Tried settles the kit's load, so the panels below wait for the map and
      // do not move when it draws.
      zoneMapReady: false,
      zoneMapTried: false,
      async loadZoneMap(){
        if (!window.treemap?.squarify) await window.gh?.load?.('kits/treemap.js').catch(() => {});
        if (!window.RepoMark) await window.gh?.load?.('kits/repo-mark.js').catch(() => {});
        this.zoneMapReady = !!window.treemap?.squarify;
        this.zoneMapTried = true;
      },
      // The zones' lots: a lot per folder zoning.csv names, holding the files
      // zoneView places by it, largest first. A file no row covers goes to a
      // lot for its repo's top folder, in Unzoned.
      get zoneLots(){
        const view = this.zoneView;
        if (!zoneLotsMemo.has(view)) zoneLotsMemo.set(view, view.map(z => {
          const by = new Map();
          for (const d of z.desks) for (const k of d.kinds) for (const f of k.files) {
            const row = this.catZone(f), label = row?.folder || (f.path.includes('/') ? f.path.split('/')[0] : 'root'), key = f.repo + ':' + label;
            if (!by.has(key)) by.set(key, { key, label, repo: f.repo, reason: row?.reason || '', files: [] });
            by.get(key).files.push(f);
          }
          const names = [...by.values()].map(lotFolder);
          return { ...z, lots: [...by.values()].map(l => ({ ...l, weight: l.files.length, shared: names.filter(n => n === lotFolder(l)).length > 1 })).sort((a, b) => b.weight - a.weight) };
        }));
        return zoneLotsMemo.get(view);
      },
      // The zoning map: a lot per folder, its area true to its files at one
      // scale, inside its zone. Stream fills the left column; Garden and
      // Generated share the right; the zones left over are a strip below,
      // their lots squares at the same scale. A zone's name
      // picks it, and its desks show under the map. On a phone it is a taller
      // shape of the same map; wider panes draw it at their own width
      // (ZONE_MAP). A named lot carries its repository's mark. A lot too small for
      // its folder's name has the name in its accessible name and its tip.
      get zoneMapHtml(){
        if (!this.zoneMapReady || !this.zoneLots.length) return '';
        const esc = window.esc, zones = this.zoneLots, HD = 40, GAP = 8, at = k => zones.find(z => z.key === k);
        const left = at('stream'), right = ['garden', 'generated'].map(at).filter(Boolean), rest = zones.filter(z => z !== left && !right.includes(z));
        if (!left || !right.length) return '';
        const num = n => n.toLocaleString(), files = n => num(n) + (n === 1 ? ' file' : ' files');
        const shown = this.zoneShown, marks = {};
        const mark = repo => marks[repo] ??= this.zoneRepoMark(repo);
        const draw = ({ w: W, h: H, cls }) => {
          const pct = x => (x / W * 100).toFixed(3) + '%', box = (x, y, w, h) => `left:${pct(x)};top:${y.toFixed(1)}px;width:${pct(w)};height:${h.toFixed(1)}px`;
          const foot = rest.length ? HD + GAP : 0, hl = H - foot - HD, hr = H - foot - right.length * HD - (right.length - 1) * GAP;
          const sum = right.reduce((n, z) => n + z.n, 0), px = (W - GAP) / (left.n / hl + sum / hr), wl = left.n * px / hl, xr = wl + GAP, wr = W - xr;
          const head = (z, x, y, w) => `<div class="absolute flex items-center min-w-0" style="${box(x, y, w, HD)}">`
            + `<button type="button" data-zone-pick="${z.key}" aria-pressed="${z.key === shown}" class="flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-left cursor-pointer hover:bg-base-200 ${z.key === shown ? 'bg-base-200 ring-1 ring-current ' + z.tone.text : ''}" data-title-tip="${esc(z.rule)}">`
            + `<i class="ph-fill text-xl shrink-0 ${z.icon} ${z.tone.text}" aria-hidden="true"></i>`
            + `<span class="min-w-0 leading-tight"><span class="block truncate font-semibold ${z.tone.text}">${esc(z.label)}</span><span class="block text-xs tabular-nums text-base-content/60">${files(z.n)}</span></span></button></div>`;
          const lot = (z, l, r) => {
            const t = lotName(l, r.w, r.h);
            return `<button type="button" data-node="${esc(l.key)}" aria-label="${esc(l.label + ', ' + l.repo + ', ' + files(l.weight))}"${t?.count ? '' : ` data-title-tip-lead="${esc(l.label)}" data-title-tip="${esc(l.repo + ', ' + files(l.weight))}"`} class="absolute cursor-pointer overflow-hidden rounded-sm border border-solid text-left hover:brightness-90 ${LIT} ${z.tone.lot}" style="${box(r.x, r.y, r.w, r.h)}">`
              + (t ? `<span class="absolute left-1 top-0.5 right-0 text-xs leading-[15px]">${t.lead ? `<span class="mr-1 inline-flex align-[-1px]">${mark(l.repo)}</span>` : ''}${esc(t.name).replace(/\//g, '/<wbr>')}${t.count ? `<span class="block tabular-nums text-base-content/60">${num(l.weight)}</span>` : ''}</span>` : '') + '</button>';
          };
          const fill = (z, x, y, w, h) => head(z, x, y, w) + window.treemap.squarify(z.lots, x, y + HD, w, h).map((r, i) => lot(z, z.lots[i], { x: r.x + 0.5, y: r.y + 0.5, w: Math.max(r.w - 1, 2), h: Math.max(r.h - 1, 2) })).join('');
          let out = fill(left, 0, 0, wl, hl), y = 0;
          for (const z of right) { const h = z.n * px / wr; out += fill(z, xr, y, wr, h); y += HD + h + GAP; }
          let x = 0;
          for (const z of rest) {
            const top = H - HD;
            const wide = 172; out += head(z, x, top, wide); x += wide + 8;
            // A strip lot's name stands beside it, its last part on up to two
            // lines, while the zone has three lots or fewer.
            for (const l of z.lots) {
              const s = Math.sqrt(l.weight * px); out += lot(z, l, { x, y: top + (HD - s) / 2, w: s, h: s }); x += s + 4;
              if (z.lots.length > 3) continue;
              const name = lotFolder(l).split('/').at(-1), wn = (Math.max(...name.split(/(?<=[- ])/).map(t => t.length)) * 6 + 4);
              out += `<span class="absolute flex items-center text-xs leading-[15px]" style="${box(x, top, wn, HD)}"><span>${esc(name)}<span class="block tabular-nums text-base-content/60">${num(l.weight)}</span></span></span>`; x += wn + 4;
            }
            x += 12;
          }
          return `<div class="relative ${cls}" style="height:${H}px">${out}</div>`;
        };
        return `<div class="@container" role="group" aria-label="The documentation's folders by zone, each lot sized by its files">${ZONE_MAP.map(draw).join('')}</div>`;
      },
      zoneMapTap(e){
        const pick = e.target.closest?.('[data-zone-pick]')?.getAttribute('data-zone-pick');
        if (pick) { this.zonePick = pick; return; }
        const el = e.target.closest?.('[data-node]'), key = el?.getAttribute('data-node');
        const z = this.zoneLots.find(z => z.lots.some(l => l.key === key)), l = z?.lots.find(l => l.key === key);
        if (!l) return;
        this.zonePick = z.key;
        this.showNodeTip(el, { key, title: l.label, icon: z.icon, go: 'Open its files',
          lines: [l.repo + ' · ' + l.weight.toLocaleString() + (l.weight === 1 ? ' file' : ' files'), z.label + ': ' + z.rule, l.reason].filter(Boolean),
          run: () => this.zoneOpen(z, l) });
      },
      // A repository's mark (kits/repo-mark.js), read once per repository.
      zoneRepoMarks: {},
      zoneRepoMark(name){
        const R = window.RepoMark, repo = this.hub().split('/')[0] + '/' + name;
        if (!R) return '';
        if (!(repo in this.zoneRepoMarks)) {
          this.zoneRepoMarks[repo] = null;
          R.of(repo).then(sp => { this.zoneRepoMarks = { ...this.zoneRepoMarks, [repo]: sp || R.spec(null, repo) }; }, () => {});
        }
        return R.html(this.zoneRepoMarks[repo] || R.spec(null, repo), { cls: 'text-[11px] leading-none', color: 'text-current', pending: 'glyph' });
      },
      get catHier(){ return this.docCatalog?.hierarchy || null; },
      get catSource(){ return this.docCatalog?.source || DOC_CATALOG.split('/').slice(0, -1).join('/'); },
      // The bands in the catalog's order, flattened from its three groups.
      get catCards(){
        const h = this.catHier;
        if (!h) return [];
        if (!catCardsMemo.has(h)) catCardsMemo.set(h, h.bands.flatMap(b => b.groups.map(g =>
          ({ id: 'g:' + g.key, key: g.key, label: g.label, feedKey: g.feeds[0]?.key || '' }))));
        return catCardsMemo.get(h);
      },
      // A file's kind in a band, before the band folds its smallest into
      // Other (CAT_KIND).
      catKindRaw(f, c){
        const b = f.base, p = f.path;
        if (c.key === 'policy') return /^(CLAUDE|AGENTS|GEMINI)\.md$/.test(b) ? 'contract' : 'general';
        if (c.key === 'resources') return /(^|\/)agents\//.test(p) ? 'agent' : b === 'SKILL.md' ? 'skill'
          : f.rule === 'script-prompts' || /(^|\/)prompts?\//.test(p) ? 'prompt' : b === 'README.md' ? 'readme' : 'reference';
        if (f.extra) return 'rule:' + f.rule;
        return c.feedKey ? c.feedKey + ':' + (this.catVals(f, c.feedKey)[0] || '') : 'other';
      },
      // A kind's label: the edit vocabulary's where it has the value, so a
      // rule and a catalog value naming one policy read alike; else a rule
      // with its hyphens as spaces, or the catalog value.
      catKindInfo(raw){
        if (CAT_KIND[raw]) return { key: raw, ...CAT_KIND[raw] };
        const cut = raw.indexOf(':'), k = raw.slice(0, cut), v = raw.slice(cut + 1);
        const label = (['rule', 'edit'].includes(k) && CAT_MARKS?.labels[v]) || (k === 'rule' ? v.replace(/-/g, ' ') : this.catLabel(k, v));
        return { key: raw, label: label.charAt(0).toUpperCase() + label.slice(1), icon: k === 'rule' ? 'ph-signpost' : 'ph-tag' };
      },
      // A band's kinds, largest first, each with its files; the files of
      // every kind past CAT_KIND_MAX go to Other.
      catKinds(c){
        if (!c) return { list: [] };
        if (catKindMemo.c !== this.docCatalog || catKindMemo.x !== this.catExtraData || catKindMemo.v !== this.catMarksAt)
          catKindMemo = { c: this.docCatalog, x: this.catExtraData, v: this.catMarksAt, m: new Map() };
        if (!catKindMemo.m.has(c.id)) {
          const files = [...this.catAll.filter(f => f.group === c.key), ...this.catExtra.filter(f => f.group === c.key)];
          const by = new Map();
          for (const f of files) { const k = this.catKindRaw(f, c); if (!by.has(k)) by.set(k, []); by.get(k).push(f); }
          let ks = [...by].sort((a, b) => b[1].length - a[1].length);
          if (ks.length > CAT_KIND_MAX) {
            const rest = ks.slice(CAT_KIND_MAX - 1);
            ks = [...ks.slice(0, CAT_KIND_MAX - 1), ['other', rest.flatMap(r => r[1])]];
          }
          catKindMemo.m.set(c.id, { list: ks.map(([raw, fs]) => ({ ...this.catKindInfo(raw), n: fs.length, files: fs })) });
        }
        return catKindMemo.m.get(c.id);
      },
      get catAll(){
        const c = this.docCatalog;
        if (!c?.dimensions) return [];
        if (!catFlat.has(c)) {
          const out = [];
          for (const [repo, rows] of Object.entries(c.repos || {}))
            for (const [path, r] of Object.entries(rows)) {
              const cut = path.lastIndexOf('/') + 1;
              out.push({ ...r, repo, path, id: repo + ':' + path, base: path.slice(cut) });
            }
          catFlat.set(c, out);
        }
        return catFlat.get(c);
      },
      catVals(f, k){
        const v = f[k] || '';
        if (k === 'sets') return v ? v.split(';') : [''];
        if (k === 'function') return [v.split(';')[0]];
        return [v];
      },
      // The files outside the catalog, one row each, their group from the
      // rule that placed them (hierarchy.bands[].groups[].rules).
      get catExtra(){
        const x = this.catExtraData, h = this.catHier;
        if (!x?.repos || !h) return [];
        if (!catFlat.has(x)) {
          const ruleGroup = {};
          for (const b of h.bands) for (const g of b.groups) for (const r of g.rules) ruleGroup[r.rule] = g.key;
          const out = [];
          for (const [repo, dirs] of Object.entries(x.repos))
            for (const [dir, files] of Object.entries(dirs))
              for (const [base, rule] of files) {
                const path = dir ? dir + '/' + base : base;
                out.push({ repo, path, base, group: ruleGroup[rule] || '', rule, extra: true, id: repo + ':' + path });
              }
          catFlat.set(x, out);
        }
        return catFlat.get(x);
      },
      catLabel(k, v){ return v || CAT_BLANK[k] || 'none'; },
    };
  });
}
if (window.Alpine?.data) registerMapZoning();
else document.addEventListener('alpine:init', registerMapZoning);
(window.__mapParts = window.__mapParts || {}).zoning = true;
