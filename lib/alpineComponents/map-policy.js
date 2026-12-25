// map-policy.js: Policy, a section of the Context view (map.js, MAP_PARTS), in a file of its own.
// docs/house-policies.md as entries, by group, with the Qualified writing rules
// drawn as a diagram.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapPolicy() {
  Alpine.data('mapPolicy', function () {
    const {
      tally, mapPillStrip, mapToolbar, mapChip, mapChipOn, mapChipOff, mapChipNone,
    } = window.MapUi;

    // The endorsed policies. node/build/policy-skills.mjs reads the same
    // headings into the h plugin's skills, and lib/kits/estate-search.js into
    // the finder's Policies rows.
    const HOUSE_POLICIES = 'docs/house-policies.md';
    const QUALIFIED_WRITING = 'docs/QUALIFIED-WRITING.md';

    return {
      // A policy link, or Back and Forward to one. The filters clear, since a
      // narrowed list may not hold the entry; no entry named is the first.
      addressed({ h }) {
        this.policyGroup = 'all'; this.policyBack = ''; this.policyQ = '';
        this.policySel = h || null;
        this.$nextTick(() => this.policyMount(this.$root.querySelector('[data-policy-root]')));
      },

      tabReads() { return Promise.all([this.loadPolicies(), this.loadQw()]); },

      tabSources({ add }) {
        add(HOUSE_POLICIES); add(QUALIFIED_WRITING, 'Figure', 'Its rules, drawn on the Qualified writing card'); add('node/build/policy-skills.mjs', 'Skills', 'Writes each entry as a skill in the h plugin');
      },

      template: `
          <section x-show="mapTab==='policy'">
            ${mapToolbar(`<label class="input input-sm text-base w-full sm:w-64" data-slot="frame:search">
                <i class="ph ph-magnifying-glass opacity-50"></i>
                <input type="search" data-find-input x-model="policyQ" data-find-noun="policy" :data-find-count="filteredPolicies.length" placeholder="Policies by name, shortcut or text" class="grow min-w-0" />
              </label>
              ${tally('policy', 'filteredPolicies.length', 'policies?.length')}`)}

            <div x-show="policies" class="${mapPillStrip} items-center gap-1 mb-1 text-sm" data-at="policy-groups" data-slot="frame:count-chips">
              <span class="w-14 shrink-0 text-base-content/60">Group</span>
              <template x-for="g in [{ name: 'all', title: 'All', count: (policies || []).length }, ...policyGroups]" :key="g.name">
                <button type="button" @click="policyGroup = g.name" class="${mapChip}"
                        :class="policyGroup === g.name ? '${mapChipOn}' : '${mapChipOff}'">
                  <span x-text="g.title"></span><span class="opacity-60 tabular-nums" x-text="g.count"></span></button>
              </template>
            </div>
            <div x-show="policies" class="${mapPillStrip} items-center gap-1 mb-3 max-sm:mb-2 text-sm" data-at="policy-backing" data-slot="frame:count-chips">
              <span class="w-14 shrink-0 text-base-content/60">Backing</span>
              <template x-for="b in policyBackings" :key="b.icon">
                <button type="button" @click="policyBack = policyBack === b.icon ? '' : b.icon" class="${mapChip}" :data-title-tip="b.tip" :aria-pressed="policyBack === b.icon"
                        :class="policyBack === b.icon ? '${mapChipOn}' : b.count ? '${mapChipOff}' : '${mapChipNone}'">
                  <i class="ph text-base" :class="b.icon" aria-hidden="true"></i><span x-text="b.name"></span><span class="opacity-60 tabular-nums" x-text="b.count"></span></button>
              </template>
            </div>

            <div x-show="policiesLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="policiesErr" class="text-base text-error font-mono" x-text="policiesErr"></div>

            <!-- The list and the strip: linkedSwiper (kits/linked-swiper.js), as
                 Themes uses it; the root takes what the Map pane has left
                 (paneFit), so the list and the card scroll inside themselves. -->
            <div x-show="filteredPolicies.length" data-policy-root data-pattern="linked-swiper" data-at="policy-strip"
                 x-effect="mapTab === 'policy' && policyIds && (qwText, qwErr, $nextTick(() => policyMount($el)))">
              <div data-policy-list role="listbox" aria-label="House policies" data-slot="list" data-part="list">
                <template x-for="(p, i) in filteredPolicies" :key="p.id">
                  <div>
                  <div x-show="policyGroup === 'all' && (!i || filteredPolicies[i - 1]?.group !== p.group)" class="flex items-baseline gap-2 px-2.5 pb-1 pt-3 text-sm font-medium text-base-content/60" data-policy-head>
                    <span x-text="p.group"></span><span class="font-normal tabular-nums" x-text="filteredPolicies.filter(o => o.group === p.group).length"></span></div>
                  <div :data-row="p.id" data-part="item" role="option" :tabindex="p.id === policySel ? 0 : -1" :aria-selected="String(p.id === policySel)"
                       class="flex cursor-pointer items-center gap-2 border-b border-base-200 px-2.5 py-1 hover:bg-base-200 aria-selected:bg-primary/10">
                    <i class="ph flex-none w-4 text-base-content/50" :class="policyBacking(p.backing).icon"
                       :data-title-tip="policyBacking(p.backing).tip"></i>
                    <span class="min-w-0 flex-1 truncate text-base" x-text="p.title"></span>
                    <span class="flex-none font-mono text-sm text-base-content/50" x-text="'h:' + p.id"></span>
                  </div>
                  </div>
                </template>
              </div>
              <div data-policy-card data-part="detail"></div>
            </div>
            <div x-show="policies && !filteredPolicies.length" class="text-base text-base-content/40 py-10 text-center">
              No policy matches
            </div>
          </section>
      `,

      policies: null,
      policiesLoading: false,
      policiesErr: '',
      policyGroup: 'all',
      policyBack: '',
      policyQ: '',
      // A link names one entry as &h=<shortcut> (docs/CONVERSATION.md,
      // "Reference is a link"); policyMount falls back to the first row.
      policySel: (() => { try { const q = new URLSearchParams(location.search); return q.get('tab') === 'policy' ? q.get('h') : null; } catch { return null; } })(),

      loadPolicies(){
        return this.readOnce('policies', 'policies', 'Policies', async gh => {
          const { text } = await gh.get(HOUSE_POLICIES);
          window.SourcePeek?.seed(this.peek(HOUSE_POLICIES), text);
          return this.houseEntries(text);
        });
      },
      qwText: '',
      qwLoading: false,
      qwErr: '',
      loadQw(){ return this.readOnce('qwText', 'qw', 'The figure\'s document', async gh => (await gh.get(QUALIFIED_WRITING)).text); },

      // Each `### Title · `h:a`` heading opens an entry under the `## `
      // group above it, and `h:a` is its name. Text
      // before the first `- ` line is the policy, `- ` lines its points, a
      // paragraph after them goes in `after`, and the **Backed by:** line is
      // its own field.
      houseEntries(text){
        const out = [];
        let group = '', cur = null, gap = false;
        for (const line of String(text || '').split('\n')) {
          if (line.startsWith('## ')) { group = line.slice(3).trim(); cur = null; continue; }
          if (line.startsWith('### ')) {
            const [title, list = ''] = line.slice(4).split(' · ');
            const names = [...list.matchAll(/`h:([^`]+)`/g)].map(m => m[1]);
            cur = { id: names[0] || title.trim(), group, title: title.trim(), names,
                    lede: '', points: [], after: [], backing: '' };
            out.push(cur);
            continue;
          }
          if (!line.trim()) { gap = true; continue; }
          if (!cur) continue;
          const field = line.match(/^\*\*Backed by:\*\*\s*(.*)$/);
          if (field) cur.backing = field[1];
          else if (line.startsWith('- ')) cur.points.push(line.slice(2));
          else if (!cur.points.length) cur.lede += (cur.lede ? (gap ? '\n\n' : ' ') : '') + line.trim();
          else if (gap || !cur.after.length) cur.after.push(line.trim());
          else cur.after[cur.after.length - 1] += ' ' + line.trim();
          gap = false;
        }
        return out;
      },

      get policyGroups(){
        const groups = new Map();
        for (const p of this.policies || []) groups.set(p.group, (groups.get(p.group) || 0) + 1);
        return [...groups].map(([name, count]) => ({ name, title: name, count }));
      },

      // Escaped first, then the four marks the entries use: code, bold,
      // italic and links.
      policyInline(md){
        return window.esc(md || '')
          .replace(/`([^`]+)`/g, '<code class="text-xs bg-base-200 px-1 rounded">$1</code>')
          .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
          .replace(/\*([^*\s][^*]*)\*/g, '<em>$1</em>')
          .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a class="link link-primary" href="$2" target="_blank" rel="noopener">$1</a>');
      },

      get filteredPolicies(){
        if (!this.policies) return [];
        const q = (this.policyQ || '').trim().toLowerCase();
        return this.policies.filter(p =>
          (this.policyGroup === 'all' || p.group === this.policyGroup) &&
          (!this.policyBack || this.policyBacking(p.backing).icon === this.policyBack) &&
          (!q || [p.title, p.lede, p.backing, ...p.points, ...p.after, ...p.names.map(n => 'h:' + n)]
            .some(v => (v || '').toLowerCase().includes(q))));
      },
      get policyIds(){ return this.filteredPolicies.map(p => p.id).join(' '); },

      // What carries a policy, read from the targets its Backed-by line links:
      // a document every session loads (the four the default skill loads), a
      // check (a test or an npm command), a peeve, or a document read when
      // opened. The first that applies names it; a policy with no line has none.
      POLICY_BACKING: [
        { icon: 'ph-broadcast', name: 'Every session', tip: 'Backed by a document every session loads' },
        { icon: 'ph-flask', name: 'Check', tip: 'Backed by a check' },
        { icon: 'ph-cat', name: 'Peeve', tip: 'Backed by peeves' },
        { icon: 'ph-file-text', name: 'Document', tip: 'Backed by a document' },
        { icon: 'ph-minus', name: 'None', tip: 'Names nothing that backs it' },
      ],
      get policyBackings(){
        const in_ = (this.policies || []).filter(p => this.policyGroup === 'all' || p.group === this.policyGroup).map(p => this.policyBacking(p.backing).icon);
        return this.POLICY_BACKING.map(b => ({ ...b, count: in_.filter(i => i === b.icon).length }));
      },
      policyBacking(md){
        const [session, check, peeve, doc, none] = this.POLICY_BACKING;
        if (!md) return none;
        const paths = [...md.matchAll(/\]\(([^)\s#]+)/g)].map(m => m[1]);
        if (paths.some(u => /(docs\/(QUALIFIED-WRITING|CONVERSATION|WORKING-MANDATE)\.md|skills\/documentation\/SKILL\.md)$/.test(u)))
          return session;
        if (/`[^`]*(\.test\.mjs|npm run )[^`]*`/.test(md)) return check;
        return paths.length && paths.every(u => /[?&]tab=peeves\b/.test(u)) ? peeve : doc;
      },

      // The qualified-writing diagram, drawn from QUALIFIED-WRITING.md itself so
      // it cannot drift from it: the document's three sections are the regions
      // of a clarity and precision Venn (the first is clarity's alone, the
      // second the overlap, the third precision's alone; a later one stands
      // below both circles), and each numbered
      // rule is a badge in its region and a row under the diagram, in the
      // rule's own first sentence. A badge and its row mark each other.
      qwParse(text){
        const sections = [], rules = [];
        for (const line of String(text || '').split('\n')) {
          if (line.startsWith('## ')) { sections.push(line.slice(3).trim()); continue; }
          const m = line.match(/^(\d+)\.\s+\*\*(.+?)\.\*\*\s+(.*)$/);
          if (m && sections.length) rules.push({ n: m[1], name: m[2], first: m[3].split(/(?<=\.)\s/)[0], sec: sections.length - 1 });
        }
        return { sections, rules };
      },
      qwDiagram({ sections, rules }){
        const esc = window.esc, ink = (k) => ['#2563eb', '#7c3aed', '#d97706'][k] || '#475569', head = ['#1e3a8a', '#5b21b6', '#92400e'];
        const at = [[134, 250], [372, 335], [652, 275]];   // each region's column: left x, heading baseline
        // A long name takes two lines, broken at the space nearest its middle.
        const lines = (t) => { if (t.length <= 12) return [t]; const sp = [...t.matchAll(/ /g)].map(m => m.index);
          const k = sp.reduce((a, b) => Math.abs(b - t.length / 2) < Math.abs(a - t.length / 2) ? b : a, sp[0]); return k == null ? [t] : [t.slice(0, k), t.slice(k + 1)]; };
        let svg = '<svg viewBox="0 0 960 ' + (640 + 60 * Math.max(0, sections.length - 3)) + '" class="hidden w-full h-auto @md:block" font-family="inherit" role="img" aria-label="Qualified writing: clarity and precision">'
          + '<circle cx="340" cy="365" r="265" fill="#2563eb" fill-opacity="0.08" stroke="#2563eb" stroke-width="3"/>'
          + '<circle cx="620" cy="365" r="265" fill="#d97706" fill-opacity="0.08" stroke="#d97706" stroke-width="3"/>'
          + '<text x="230" y="44" text-anchor="middle" font-size="38" font-weight="700" fill="#1e3a8a">Clarity</text>'
          + '<text x="230" y="80" text-anchor="middle" font-size="24" fill="#475569">Can the reader follow?</text>'
          + '<text x="730" y="44" text-anchor="middle" font-size="38" font-weight="700" fill="#92400e">Precision</text>'
          + '<text x="730" y="80" text-anchor="middle" font-size="24" fill="#475569">Is the claim exact?</text>';
        sections.slice(0, 3).forEach((name, k) => {
          const [x, y] = at[k];
          let yy = y + 58;
          svg += '<text x="' + x + '" y="' + y + '" font-size="30" font-weight="700" fill="' + head[k] + '">' + esc(name) + '</text>';
          rules.filter(r => r.sec === k).forEach((r) => {
            const ls = lines(r.name);
            svg += '<g data-qw="' + r.n + '"><circle cx="' + (x + 17) + '" cy="' + (yy - 9) + '" r="17" fill="' + ink(k) + '"/>'
              + '<text x="' + (x + 17) + '" y="' + (yy - 3) + '" text-anchor="middle" font-size="18" font-weight="700" fill="#fff">' + r.n + '</text>'
              + ls.map((l, i) => '<text x="' + (x + 44) + '" y="' + (yy + i * 30) + '" font-size="26" font-weight="600" fill="#0f172a">' + esc(l) + '</text>').join('') + '</g>';
            yy += 30 * ls.length + 30;
          });
        });
        sections.slice(3).forEach((name, j) => {
          const y = 680 + 60 * j, badge = (r, x) => '<g data-qw="' + r.n + '"><circle cx="' + (x + 17) + '" cy="' + (y - 9) + '" r="17" fill="' + ink(3) + '"/>'
            + '<text x="' + (x + 17) + '" y="' + (y - 3) + '" text-anchor="middle" font-size="18" font-weight="700" fill="#fff">' + r.n + '</text>'
            + '<text x="' + (x + 44) + '" y="' + y + '" font-size="26" font-weight="600" fill="#0f172a">' + esc(r.name) + '</text></g>';
          svg += '<text x="134" y="' + y + '" font-size="30" font-weight="700" fill="#334155">' + esc(name) + '</text>';
          let x = 134 + 30 + name.length * 17;
          for (const r of rules.filter(r => r.sec === 3 + j)) { svg += badge(r, x); x += 70 + r.name.length * 14; }
        });
        svg += '</svg>';
        // Too narrow for the circles, the sections head the list instead.
        const rows = rules.map((r, i) => (r.sec === rules[i - 1]?.sec ? '' : '<li class="px-1 pt-2 font-semibold @md:hidden ' + (['text-blue-900', 'text-violet-800', 'text-amber-800'][r.sec] || 'text-slate-700') + '">' + esc(sections[r.sec]) + '</li>') + '<li data-qw="' + r.n + '" class="flex items-baseline gap-3 rounded px-1 py-0.5">'
          + '<span class="flex-none inline-flex size-6 items-center justify-center rounded-full text-sm font-bold text-white" style="background:' + ink(r.sec) + '">' + r.n + '</span>'
          + '<span><b>' + esc(r.name) + '.</b> ' + esc(r.first) + '</span></li>').join('');
        return '<div data-diagram="map-qw-venn" class="grid gap-3 @xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] @xl:items-start">'
          + svg + '<ol class="flex flex-col gap-1">' + rows + '</ol></div>';
      },
      qwFill(el){
        const box = el.querySelector('[data-qw-venn]');
        if (!box || (!this.qwText && !this.qwErr)) return;
        if (this.qwErr) return void (box.innerHTML = '<p class="text-base text-error">' + window.esc(this.qwErr) + '</p>');
        box.innerHTML = this.qwDiagram(this.qwParse(this.qwText));
        const mark = (n) => box.querySelectorAll('[data-qw]').forEach(x => {
          const on = x.dataset.qw === n;
          if (x.tagName === 'LI') x.classList.toggle('bg-base-200', on);
          else x.querySelector('circle').setAttribute('stroke', on ? '#0f172a' : 'none'), x.querySelector('circle').setAttribute('stroke-width', '4');
        });
        box.addEventListener('pointerover', (e) => mark(e.target.closest('[data-qw]')?.dataset.qw));
        box.addEventListener('pointerleave', () => mark(null));
      },

      // One card: the whole entry, its shortcuts first, each a button that
      // copies the form a session takes.
      policyCopy(n){
        return '<button type="button" data-policy-copy="/h:' + window.esc(n) + '" class="inline-flex shrink-0 cursor-pointer items-center gap-1.5 font-mono text-sm text-base-content/60 hover:text-primary" aria-label="Copy /h:' + window.esc(n) + '">'
          + '/h:' + window.esc(n) + '<i class="ph ph-copy text-base" aria-hidden="true"></i></button>';
      },
      policyFill(el, p){ el.innerHTML = this.policyCard(p); el.onclick = (e) => this.policyCopyTap(e); this.qwFill(el); },
      policyCopyTap(e){
        const b = e.target.closest?.('[data-policy-copy]');
        if (!b) return;
        e.stopPropagation();
        window.copy(b.dataset.policyCopy);
        const i = b.querySelector('i');
        i.classList.replace('ph-copy', 'ph-check');
        setTimeout(() => i.classList.replace('ph-check', 'ph-copy'), 1500);
      },
      policyCard(p){
        const field = (label, md) => md ? '<div class="flex gap-2"><span class="text-xs text-base-content/60 pt-1 shrink-0 whitespace-nowrap">'
          + label + '</span><span class="wrap-anywhere">' + this.policyInline(md) + '</span></div>' : '';
        return '<article class="flex flex-col gap-3 text-base leading-relaxed">'
          + '<div class="flex flex-wrap gap-3" data-policy-names>' + p.names.map(n => this.policyCopy(n)).join('') + '</div>'
          + p.lede.split('\n\n').map(l => '<p>' + this.policyInline(l) + '</p>').join('')
          + (p.points.length ? '<ul class="list-disc pl-5 flex flex-col gap-1.5">'
            + p.points.map(b => '<li>' + this.policyInline(b) + '</li>').join('') + '</ul>' : '')
          + p.after.map(a => '<p>' + this.policyInline(a) + '</p>').join('')
          + (/QUALIFIED-WRITING\.md#/.test(p.backing) ? '<div data-qw-venn class="@container"><div class="aspect-[3/2]"></div></div>' : '')
          + field('Backed by', p.backing)
          + '</article>';
      },

      // Stamped on a pick only, so a bare ?tab=policy is not rewritten with the
      // first row the mount selects.
      syncPolicyAddress(){
        if (this.mapTab === 'policy') window.__app?.setMapCtx?.({ h: this.policySel || '' });
      },
      policyMount(root){
        return this.strip(root, { sel: 'policySel', rows: () => this.filteredPolicies, name: p => ({ title: p.title }),
          card: (p, el) => this.policyFill(el, p), picked: () => this.syncPolicyAddress(),
          noun: 'policy', splitter: 'map-policy', listMax: 'max-h-[min(26dvh,11rem)]', deck: { title: 'House policies', icon: 'ph-tree-structure' } });
      },
    };
  });
}
if (window.Alpine?.data) registerMapPolicy();
else document.addEventListener('alpine:init', registerMapPolicy);
(window.__mapParts = window.__mapParts || {}).policy = true;
