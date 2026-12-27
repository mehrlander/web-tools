// map-zoning.js: Zoning, a section of the Context view (map.js, MAP_PARTS), in a file of its own.
// The documentation files grouped into zones and desks, read from the
// catalog research in the private registry.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapZoning() {
  Alpine.data('mapZoning', function () {
    const {
      PROPS_VOCAB, treeOpener, LIT, memo,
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
    // What an empty value means on a dimension that feeds a band.
    const CAT_BLANK = { edit: 'undeclared', function: 'not coded' };
    // What the tab draws, each worked out once per read (zoneData).
    const bandsOf = memo(), zonesOf = memo(), lotsOf = memo();
    // The grouped files outside the catalog (group-files.json, beside
    // DOC_CATALOG).
    const DOC_GROUP_FILES = 'research/2026-11-22-doc-catalog-codes/group-files.json';
    // Zoning (owner, 2026-12-15: "Zoning is fine for now."): each folder's
    // retention class, a row of zoning.csv beside DOC_CATALOG. A file takes
    // its repo's row with the longest matching folder prefix, zoning.py's
    // rule; a prefix '' is the repo root's own files. A row's prefixes
    // column lists the prefixes it covers, ';'-joined; a row without one is
    // read as its folder path. A row with neither marks no file. Each zone
    // has a glyph, its editing rule, the rule in brief for the map (`short`), a
    // tone for its panel and its lots, the kind that agrees with it (`own`),
    // for the marks below, and the edit markings that state its rule (`marks`).
    // A zone is a proposal: most of its files carry another marking or none.
    const DOC_ZONING = 'research/2026-11-22-doc-catalog-codes/zoning.csv';
    const CAT_ZONE = {
      garden: { icon: 'ph-plant', gloss: 'tended, edited in place', short: 'edited in place',
        tone: { box: 'border-emerald-500/30 bg-emerald-500/5', text: 'text-emerald-700', lot: 'border-emerald-600/50 bg-emerald-500/20' },
        own: 'in place', marks: ['in-place'] },
      stream: { icon: 'ph-waves', gloss: 'written once, corrected by a later entry', short: 'written once',
        tone: { box: 'border-sky-500/30 bg-sky-500/5', text: 'text-sky-700', lot: 'border-sky-600/50 bg-sky-500/20' },
        own: 'write-once', marks: ['write-once'] },
      scaffold: { icon: 'ph-hammer', gloss: 'for one job, then promoted or deleted', short: 'temporary',
        tone: { box: 'border-amber-500/30 bg-amber-500/5', text: 'text-amber-700', lot: 'border-dashed border-amber-600/70 bg-amber-500/20' },
      },
      generated: { icon: 'ph-gear-six', gloss: 'rebuilt from a source',
        tone: { box: 'border-slate-500/30 bg-slate-500/5', text: 'text-slate-600', lot: 'border-slate-500/50 bg-slate-500/20' },
        own: 'generated', marks: ['regenerated', 'tool-written'] },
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
    // A desk's face, by persona: a monogram disc in the desk's own tint.
    const CAT_FACE = {
      'Denis Diderot': 'bg-violet-100 text-violet-800',
      Plutarch: 'bg-orange-100 text-orange-800',
      'John Wilkins': 'bg-teal-100 text-teal-800',
      Justinian: 'bg-blue-100 text-blue-800',
      'Karl Baedeker': 'bg-cyan-100 text-cyan-800',
      'Samuel Pepys': 'bg-emerald-100 text-emerald-800',
      Herodotus: 'bg-fuchsia-100 text-fuchsia-800',
    };
    const catFace = persona => ({ cls: CAT_FACE[persona] || 'bg-base-200 text-base-content/60', initial: persona ? persona.split(' ').pop().charAt(0) : '–' });
    // The zones and desks as the rows of zoning.csv and first-desks.csv give them.
    const catMarksBuild = (zoning, desks) => {
      const zones = new Map(), edits = {};
      for (const r of zoning) {
        // edit_now: the files of a row by the marking they carry today, "blank 281; write-once 1".
        for (const [, v, n] of (r.edit_now || '').matchAll(/([\w-]+) (\d+)/g)) (edits[r.zoning] ||= {})[v] = (edits[r.zoning][v] || 0) + +n;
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
      return { zones, edits, rows, paths, of: new Map() };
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
    // On a phone (`small`) a name two repositories share loses the repository's
    // own to its mark, and a lot too small for any name says its count.
    const lotName = (l, w, h, small) => {
      const full = lotFolder(l), seg = full.split('/'), short = [full, seg.slice(-2).join('/'), seg.at(-1)];
      const tries = (names, leads) => names.flatMap(name => leads.map(lead => [name, lead]));
      for (const [name, lead] of l.shared ? [...tries([l.repo + '/' + full], [16, 0]), ...(small ? tries(short, [16]) : [])] : tries(short, [16, 0])) { // the repository's mark, where it fits
        let rows = 1, at = lead;
        for (const part of name.split(/(?<=[/\- ])/)) {
          const px = part.length * 6;
          if (px > w - 8) { rows = Infinity; break; }
          if (at + px > w - 8) { rows++; at = 0; }
          at += px;
        }
        if (rows * 15 + 4 <= h) return { name, lead, count: (rows + 1) * 15 + 4 <= h };
      }
      const n = l.weight.toLocaleString().length * 7 + 4;
      if (small && h >= 17 && w >= n) return { name: '', lead: w >= n + 16 ? 16 : 0, count: true };
      return null;
    };
    // The catalog's files and those outside it, one row per file. A file
    // outside takes its band from the rule that placed it.
    const filesOf = ({ catalog, extra }) => {
      const out = [], group = {};
      for (const b of catalog.hierarchy.bands) for (const g of b.groups) for (const r of g.rules) group[r.rule] = g.key;
      for (const [repo, rows] of Object.entries(catalog.repos)) for (const [path, r] of Object.entries(rows))
        out.push({ ...r, repo, path, id: repo + ':' + path, base: path.slice(path.lastIndexOf('/') + 1) });
      for (const [repo, dirs] of Object.entries(extra.repos)) for (const [dir, files] of Object.entries(dirs)) for (const [base, rule] of files) {
        const path = dir ? dir + '/' + base : base;
        out.push({ repo, path, base, group: group[rule] || '', rule, extra: true, id: repo + ':' + path });
      }
      return out;
    };

    return {
      tokenReads() { if (this.mapTab === 'zoning') return this.tabReads('zoning'); },

      tabReads() { return Promise.all([this.loadZoning(), this.loadZoneMap()]); },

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
            <div x-show="zoneLoading" class="flex justify-center py-10"><span class="loading loading-dots loading-md opacity-30"></span></div>
            <p x-show="zoneErr" class="text-base text-error font-mono" x-text="zoneErr"></p>
            <p x-show="authed && zoneData && !catHier" class="text-base text-base-content/60">The catalog on main carries no hierarchy.</p>
            <!-- What every count on the tab is of, and its day. -->
            <div x-show="zoneView.length && zoneData?.catalog.generated" class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums text-base-content/60" data-zone-asof>
              <span x-text="window.plural(zoneView.reduce((n, z) => n + z.n, 0), 'Markdown file') + ' in ' + window.plural(zoneRepoCount, 'repo')"></span>
              <span class="ml-auto" data-title-tip="The day the files were sorted; a file added since is not counted" x-text="'as of ' + zoneData?.catalog.generated"></span></div>
            <div data-at="diagram-map-zoning-lots">${treeOpener('map-zoning-lots', 'zoneMapHtml', 'zoneMapTap')}</div>
            <div x-show="zoneView.length && zoneMapTried" data-zones class="flex flex-col gap-3 min-w-0 pt-3 pb-3">
              <template x-for="z in zoneView.filter(z => z.key === zoneShown)" :key="z.key">
                <section data-shown="content" :data-zone="z.key" :aria-label="z.label + ' zone, ' + z.n.toLocaleString() + ' files'"
                         class="rounded-box border-2 p-2 min-w-0 sm:p-3" :class="z.tone.box">
                  <header class="flex flex-wrap items-center gap-x-2 px-1 pb-2 min-w-0">
                    <i class="ph-fill text-xl shrink-0" :class="[z.icon, z.tone.text]" aria-hidden="true"></i>
                    <h3 class="text-base font-semibold" :class="z.tone.text" x-text="z.label"></h3>
                    <span class="min-w-0 text-sm text-base-content/60 max-sm:order-last max-sm:basis-full" x-text="z.rule"></span>
                    <span x-show="z.marked" class="ml-auto shrink-0 text-sm tabular-nums text-base-content/60" data-zone-marked
                          :data-title-tip="z.marked?.tip" x-text="z.marked?.text"></span>
                  </header>
                  <div class="grid grid-cols-1 gap-2 min-w-0 md:grid-cols-2 2xl:grid-cols-3">
                    <template x-for="d in z.desks" :key="d.key">
                      <div :data-zone-desk="d.key" class="flex flex-col rounded-box border border-base-300 bg-base-100 min-w-0">
                        <div class="flex items-center gap-2 border-b border-base-200 px-2 py-1.5 min-w-0">
                          <span class="grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold" :class="d.face.cls" aria-hidden="true" x-text="d.face.initial"></span>
                          <span class="shrink-0 font-medium" x-text="d.name" :data-title-tip="d.tip"></span>
                          <span class="min-w-0 truncate text-sm text-base-content/50" x-text="d.desk"></span>
                          <span class="ml-auto shrink-0 text-sm tabular-nums text-base-content/50" x-text="d.n.toLocaleString()"></span>
                        </div>
                        <div class="flex flex-col py-1 min-w-0">
                          <template x-for="k in d.kinds" :key="k.key">
                            <button type="button" :data-zone-kind="k.key" @click="zoneOpen(z, k)"
                                    :aria-label="k.label + ', ' + window.plural(k.n, 'file') + (k.of !== k.n ? ' of ' + k.of : '')"
                                    class="flex items-center gap-2 px-2 py-0.5 text-left cursor-pointer hover:text-primary min-w-0">
                              <i class="ph shrink-0" :class="[k.icon, k.hue]" aria-hidden="true"></i>
                              <span class="shrink-0 max-w-full truncate" x-text="k.label" :data-title-tip="k.about || null"></span>
                              <span x-show="k.about" class="min-w-0 truncate text-sm text-base-content/50" x-text="k.about"></span>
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

      // The tab's four files, read together once under a token: { catalog,
      // extra, marks }. A count drawn without one of them would be wrong, so any
      // that does not read is the tab's error, by name.
      zoneData: null,
      zoneLoading: false,
      zoneErr: '',
      async loadZoning(){
        if (this.hasToken()) await this.readOnce('zoneData', 'zone', 'Zoning', async () => {
          const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' });
          const text = async p => { try { return (await reg.get(p)).text; } catch (e) { throw new Error(p.split('/').pop() + ': ' + window.GH.why(e)); } };
          const [catalog, extra, zoning, desks] = await Promise.all([...[DOC_CATALOG, DOC_GROUP_FILES, DOC_ZONING, DOC_DESKS].map(text), this.loadPropsReg()]);
          return { catalog: JSON.parse(catalog), extra: JSON.parse(extra), marks: catMarksBuild(window.Csv.rows(zoning), window.Csv.rows(desks)) };
        });
      },
      // The answer itself: six thousand rows are slow to walk through Alpine.
      get zoneRaw(){ return Alpine.raw(this.zoneData); },
      // A file's zoning row: its repo's row with the longest prefix that
      // matches its path, null where none does.
      catZone(f){
        const { of: m, zones } = this.zoneRaw.marks;
        if (!m.has(f.id)) {
          let best = null;
          for (const z of zones.get(f.repo) || []) {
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
        const kind = k.label.toLowerCase(), { paths, rows } = this.zoneRaw.marks;
        return paths.find(d => d.bandLabel === c.label.toLowerCase() && d.kind === kind && d.repo === f.repo && f.path.startsWith(d.prefix))
          || rows.find(d => d.band === c.key && d.kind === kind) || null;
      },
      // The zones in CAT_ZONE's order, each with its desks in first-desks
      // order and Unstaffed last, each desk with its kind rows, largest
      // first. A row is a band's kinds of one label, so a rule and a
      // catalog value that share a label are one row; `of` is the row's
      // files in every zone, and `split` names its counts elsewhere.
      zonePick: '',
      // The zone whose desks show: the one picked, else the map's first.
      get zoneShown(){ return (this.zoneView.find(z => z.key === this.zonePick) || this.zoneLots.reduce((a, z) => !a || z.n > a.n ? z : a, null))?.key || ''; },
      get zoneView(){ return this.catHier ? zonesOf([this.zoneData, this.propsReg], () => this.zonesNow()) : []; },
      zonesNow(){
        const order = [...new Set(this.zoneRaw.marks.rows.map(d => d.key))];
        const zones = new Map(), totals = new Map();
        for (const c of this.catBands) for (const k of c.kinds) {
          for (const f of k.files) {
            const zk = this.catZone(f)?.zoning || 'unzoned', d = this.catDeskOf(f, c, k), dk = d?.key || '';
            // Files a desk keeps by folder are named by the folder, since
            // their kind in the band is only what is left over.
            const label = d?.prefix ? this.catFolderLabel(d.prefix, f) : k.label, key = c.key + ':' + label;
            if (!zones.has(zk)) zones.set(zk, new Map());
            const desks = zones.get(zk);
            if (!desks.has(dk)) desks.set(dk, { key: dk || 'unstaffed', name: d ? d.persona : 'Unstaffed', desk: d ? d.desk : '',
              tip: d ? d.persona + ' · ' + d.desk + ': ' + d.why : '', face: catFace(d?.persona || ''), n: 0, kinds: new Map() });
            const desk = desks.get(dk);
            if (!desk.kinds.has(key)) desk.kinds.set(key, { key, label, icon: d?.prefix ? 'ph-folder-simple' : k.icon, hue: CAT_BAND[c.key] || '', band: c.label, about: d?.prefix ? '' : k.about || '', files: [] });
            desk.kinds.get(key).files.push(f);
            desk.n++;
            if (!totals.has(key)) totals.set(key, new Map());
            totals.get(key).set(zk, (totals.get(key).get(zk) || 0) + 1);
          }
        }
        const rank = dk => dk ? (order.indexOf(dk) + 1 || order.length + 1) : order.length + 2;
        return Object.keys(CAT_ZONE).filter(zk => zones.has(zk)).map(zk => {
          const desks = [...zones.get(zk)].sort((a, b) => rank(a[0]) - rank(b[0])).map(([, d]) => ({ ...d,
            kinds: [...d.kinds.values()].sort((a, b) => b.files.length - a.files.length).map(k => {
              const t = totals.get(k.key), of = [...t.values()].reduce((a, b) => a + b, 0);
              return { ...k, n: k.files.length, of, clash: catClash(k.label, zk) ? 'Marked ' + k.label.toLowerCase() + ' in a folder zoned ' + zk : '', split: t.size > 1 ? [...t].filter(([z]) => z !== zk).map(([z, n]) => z + ' ' + n.toLocaleString()).join(' · ') : '' };
            }) }));
          return { key: zk, label: zk.charAt(0).toUpperCase() + zk.slice(1), icon: CAT_ZONE[zk].icon, tone: CAT_ZONE[zk].tone,
            rule: CAT_ZONE[zk].gloss, short: CAT_ZONE[zk].short || '', marked: this.zoneMarked(zk), n: desks.reduce((a, d) => a + d.n, 0), desks };
        });
      },
      // A desk's folder, and the part of it that zoning.csv lists as a folder
      // of its own, when `f` sits there: Inquiries, and Inquiries materials.
      catFolderLabel(p, f){
        const s = p.replace(/\/$/, '').split('/').pop(), deep = (this.catZone(f)?.prefixes || '').split(';').find(x => x.length > p.length && x.startsWith(p) && f.path.startsWith(x));
        return s.charAt(0).toUpperCase() + s.slice(1) + (deep ? ' ' + deep.slice(p.length).replace(/\/$/, '') : '');
      },
      // How many of a zone's files carry a marking that states its rule
      // (.gitattributes edit), as zoning.csv counted them.
      zoneMarked(zk){
        const by = this.zoneRaw.marks.edits[zk], own = CAT_ZONE[zk].marks;
        if (!by || !own) return null;
        const name = v => v === 'blank' ? 'no marking' : this.vocabOf('gitattributes', 'edit', v)?.label || v;
        const n = own.reduce((s, v) => s + (by[v] || 0), 0);
        return { text: n.toLocaleString() + ' marked ' + own.map(v => name(v).toLowerCase()).join(' or '),
          tip: Object.entries(by).sort((a, b) => b[1] - a[1]).map(([v, k]) => name(v) + ' ' + k.toLocaleString()).join(' · ') };
      },
      get zoneRepoCount(){ return new Set(this.zoneLots.flatMap(z => z.lots.map(l => l.repo))).size; },
      // A kind row's files in its zone, in the deck; k is a kind row or a lot.
      zoneOpen(z, k){
        return this.openRepoFiles(k.files, 0, { icon: CAT_ZONE[z.key].icon, key: 'zoning:' + z.key + ':' + k.key, context: z.label + ' · ' + k.label });
      },
      // Tried settles the kit's load, so the panels below wait for the map and
      // do not move when it draws.
      zoneMapReady: false,
      zoneMapTried: false,
      async loadZoneMap(){
        const kit = (has, path, why) => has || window.gh?.load?.(path).catch(e => this.noteOf(e, why));
        await Promise.all([kit(window.treemap?.squarify, 'kits/treemap.js', 'The map of the zones is left out'), kit(window.RepoMark, 'kits/repo-mark.js', 'The repositories show no marks')]);
        this.zoneMapReady = !!window.treemap?.squarify;
        this.zoneMapTried = true;
      },
      // The zones' lots: a lot per folder zoning.csv names, holding the files
      // zoneView places by it, largest first. A file no row covers goes to a
      // lot for its repo's top folder, in Unzoned.
      get zoneLots(){
        const view = this.zoneView;
        return lotsOf([view], () => view.map(z => {
          const by = new Map();
          for (const d of z.desks) for (const k of d.kinds) for (const f of k.files) {
            const row = this.catZone(f), label = row?.folder || (f.path.includes('/') ? f.path.split('/')[0] : 'root'), key = f.repo + ':' + label;
            if (!by.has(key)) by.set(key, { key, label, repo: f.repo, reason: row?.reason || '', files: [] });
            by.get(key).files.push(f);
          }
          const names = [...by.values()].map(lotFolder);
          return { ...z, lots: [...by.values()].map(l => ({ ...l, weight: l.files.length, shared: names.filter(n => n === lotFolder(l)).length > 1 })).sort((a, b) => b.weight - a.weight) };
        }));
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
        const num = n => n.toLocaleString(), files = n => window.plural(n, 'file');
        const shown = this.zoneShown, marks = {};
        const mark = repo => marks[repo] ??= this.zoneRepoMark(repo);
        const draw = ({ w: W, h: H, cls }) => {
          const pct = x => (x / W * 100).toFixed(3) + '%', box = (x, y, w, h) => `left:${pct(x)};top:${y.toFixed(1)}px;width:${pct(w)};height:${h.toFixed(1)}px`;
          const foot = rest.length ? HD + GAP : 0, hl = H - foot - HD, hr = H - foot - right.length * HD - (right.length - 1) * GAP;
          const sum = right.reduce((n, z) => n + z.n, 0), px = (W - GAP) / (left.n / hl + sum / hr), wl = left.n * px / hl, xr = wl + GAP, wr = W - xr;
          const head = (z, x, y, w) => `<div class="absolute flex items-center min-w-0" style="${box(x, y, w, HD)}">`
            + `<button type="button" data-zone-pick="${z.key}" aria-pressed="${z.key === shown}" class="flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-left cursor-pointer hover:bg-base-200 ${z.key === shown ? 'bg-base-200 ring-1 ring-current ' + z.tone.text : ''}" data-title-tip="${esc(z.rule)}">`
            + `<i class="ph-fill text-xl shrink-0 ${z.icon} ${z.tone.text}" aria-hidden="true"></i>`
            + `<span class="min-w-0 leading-tight"><span class="block truncate font-semibold ${z.tone.text}">${esc(z.label)}</span><span class="block text-xs tabular-nums text-base-content/60">${files(z.n)}${W >= 768 && z.short ? ' · ' + esc(z.short) : ''}</span></span></button></div>`;
          const lot = (z, l, r) => {
            const t = lotName(l, r.w, r.h, W < 768);
            return `<button type="button" data-node="${esc(l.key)}" aria-label="${esc(l.label + ', ' + l.repo + ', ' + files(l.weight))}"${t?.count && t.name ? '' : ` data-title-tip-lead="${esc(l.label)}" data-title-tip="${esc(l.repo + ', ' + files(l.weight))}"`} class="absolute cursor-pointer overflow-hidden rounded-sm border border-solid text-left hover:brightness-90 ${LIT} ${z.tone.lot}" style="${box(r.x, r.y, r.w, r.h)}">`
              + (t ? `<span class="absolute left-1 top-0.5 right-0 text-xs leading-[15px]">${t.lead ? `<span class="mr-1 inline-flex align-[-1px]">${mark(l.repo)}</span>` : ''}${esc(t.name).replace(/\//g, '/<wbr>')}${t.count ? `<span class="${t.name ? 'block ' : ''}tabular-nums text-base-content/60">${num(l.weight)}</span>` : ''}</span>` : '') + '</button>';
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
        // The zone's panel stands under the outline, off a phone's screen.
        if (pick) {
          this.zonePick = pick;
          return void this.$nextTick(() => { if (this.$root.querySelector('[data-zones]')?.getBoundingClientRect().top > window.innerHeight * 2 / 3) this.openerReveal('[data-zones]'); });
        }
        const el = e.target.closest?.('[data-node]'), key = el?.getAttribute('data-node');
        const z = this.zoneLots.find(z => z.lots.some(l => l.key === key)), l = z?.lots.find(l => l.key === key);
        if (!l) return;
        this.zonePick = z.key;
        this.showNodeTip(el, { key, title: l.label, icon: z.icon, go: 'Open its files',
          lines: [l.repo + ' · ' + window.plural(l.weight, 'file'), z.label + ': ' + z.rule, l.reason].filter(Boolean),
          run: () => this.zoneOpen(z, l) });
      },
      // A repository's mark (kits/repo-mark.js), read once per repository.
      zoneRepoMarks: {},
      zoneRepoMark(name){
        const R = window.RepoMark, repo = this.wholeRepo(name);
        if (!R) return '';
        if (!(repo in this.zoneRepoMarks)) {
          this.zoneRepoMarks[repo] = null;
          R.of(repo).then(sp => { this.zoneRepoMarks = { ...this.zoneRepoMarks, [repo]: sp || R.spec(null, repo) }; }, () => {});
        }
        return R.html(this.zoneRepoMarks[repo] || R.spec(null, repo), { cls: 'text-[11px] leading-none', color: 'text-current', pending: 'glyph' });
      },
      get catHier(){ return this.zoneData?.catalog.hierarchy || null; },
      get catSource(){ return this.zoneData?.catalog.source || DOC_CATALOG.split('/').slice(0, -1).join('/'); },
      // A file's kind in a band, before the band folds its smallest into
      // Other (CAT_KIND).
      catKindRaw(f, c){
        const b = f.base, p = f.path;
        if (c.key === 'policy') return /^(CLAUDE|AGENTS|GEMINI)\.md$/.test(b) ? 'contract' : 'general';
        if (c.key === 'resources') return /(^|\/)agents\//.test(p) ? 'agent' : b === 'SKILL.md' ? 'skill'
          : f.rule === 'script-prompts' || /(^|\/)prompts?\//.test(p) ? 'prompt' : b === 'README.md' ? 'readme' : 'reference';
        if (f.extra) return 'rule:' + f.rule;
        // The catalog view leaves out a file's rule. An export's own guides
        // carry no edit value and were placed by chat-export (groups.csv).
        if (c.key === 'records' && !f.edit && f.repo === 'chat-histories' && /^\d{4}-\d\d-\d\d-[^/]*-export\//.test(p)) return 'rule:chat-export';
        return c.feedKey ? c.feedKey + ':' + (f[c.feedKey] || '').split(';')[0] : 'other';
      },
      // A kind's label: the edit vocabulary's where it has the value, so a
      // rule and a catalog value naming one policy read alike; else a rule
      // with its hyphens as spaces, or the catalog value.
      catKindInfo(raw){
        if (CAT_KIND[raw]) return { key: raw, ...CAT_KIND[raw] };
        const cut = raw.indexOf(':'), k = raw.slice(0, cut), v = raw.slice(cut + 1);
        const label = (['rule', 'edit'].includes(k) && this.vocabOf('gitattributes', 'edit', v)?.label) || (k === 'rule' ? v.replace(/-/g, ' ') : v || CAT_BLANK[k] || 'none');
        return { key: raw, label: label.charAt(0).toUpperCase() + label.slice(1), icon: k === 'rule' ? 'ph-signpost' : 'ph-tag',
          // A row named for a sorting rule says what the rule takes.
          about: k === 'rule' ? this.zoneRaw.catalog.hierarchy.bands.flatMap(b => b.groups).flatMap(g => g.rules).find(r => r.rule === v)?.reason || '' : '' };
      },
      // The bands in the catalog's order, each with its kinds, largest first,
      // and each kind with its files; the files of every kind past
      // CAT_KIND_MAX go to Other.
      get catBands(){
        return bandsOf([this.zoneData, this.propsReg], () => {
          const all = filesOf(this.zoneRaw);
          return this.zoneRaw.catalog.hierarchy.bands.flatMap(b => b.groups).map(g => {
            const c = { key: g.key, label: g.label, feedKey: g.feeds[0]?.key || '' }, by = new Map();
            for (const f of all) if (f.group === c.key) { const k = this.catKindRaw(f, c); if (!by.has(k)) by.set(k, []); by.get(k).push(f); }
            let ks = [...by].sort((a, b) => b[1].length - a[1].length);
            if (ks.length > CAT_KIND_MAX) ks = [...ks.slice(0, CAT_KIND_MAX - 1), ['other', ks.slice(CAT_KIND_MAX - 1).flatMap(r => r[1])]];
            return { ...c, kinds: ks.map(([raw, files]) => ({ ...this.catKindInfo(raw), n: files.length, files })) };
          });
        });
      },
    };
  });
}
if (window.Alpine?.data) registerMapZoning();
else document.addEventListener('alpine:init', registerMapZoning);
(window.__mapParts = window.__mapParts || {}).zoning = true;
