// map-relations.js: the Map's Relations tab (map.js, MAP_PARTS), in a file of its own.
// Which registry holds another registry's keys (docs/registries.csv and
// docs/properties.csv), as arrows and as a matrix.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapRelations() {
  window.ViewDeclarations?.declare?.('map', { model: /* view-model */ {
    part: true,
    tabs: [
      {
        tab: 'relations',
        shape: 'collection',
        row: 'One pair of registries in which a column of the first holds keys of the second, or of the first itself.',
        key: 'registry + references (several columns of one registry that name the same registry share a mark)',
        sources: [
          { source: 'mehrlander/web-tools:docs/properties.csv', kind: 'file', role: 'base', note: 'only rows with a value in references' },
          { source: 'mehrlander/web-tools:docs/registries.csv', kind: 'file', role: 'joined', on: 'registry and references, each a registry\'s id', note: 'gives each end its title, path and key; a pair with an end missing here is dropped; each box of the figure beside the matrix is one of its registries, among those joined to the picked one' },
        ],
      },
    ],
  } /* /view-model */ });
  Alpine.data('mapRelations', function () {
    const {
      esc, PROPS_MANIFEST, PROPS_DECLS, tally, mapToolbar,
    } = window.MapUi;

    return {
      tabReads() { return Promise.all([this.loadPropsReg(), this.loadMapKit()]); },

      tabSources({ add }) {
        add(PROPS_DECLS, 'References'); add(PROPS_MANIFEST, 'Registries');
      },

      template: `
          <!-- Relations: the registries that hold one another's keys, from the
               references column of docs/properties.csv, which the properties
               gate holds. The matrix shows every reference; beside it, or
               under it where the pane is narrow, the picked registry among
               the registries it joins, drawn by kits/diagram.js's flow. -->
          <section x-show="mapTab==='relations'" class="min-w-0" data-at="map-relations">
            <p x-show="!propsReg && !propsErr" class="text-sm text-base-content/50">Loading the registries…</p>
            <p x-show="propsErr" class="text-sm text-error" x-text="propsErr"></p>
            <div x-show="propsReg">${mapToolbar(tally('registry', 'relationsCount', 'propsReg?.registries.length'))}</div>
            <!-- A row for a registry that holds keys, a column for one whose
                 keys are held. The tab opens with a mark picked. -->
            <div x-show="propsReg" class="grid gap-x-10 gap-y-4 items-start @4xl:grid-cols-[auto_minmax(0,1fr)]">
              <div class="min-w-0 overflow-x-auto" data-pattern="figure" data-at="diagram-map-relations-matrix"
                   @click="relationsMatrixClick($event)" x-html="relationsMatrixHtml"></div>
              <div class="min-w-0" data-pattern="figure" data-diagram="map-relations" x-init="figMeasure('relations', $el)"
                   @click="relationsOpen($event)" @keydown.enter="relationsOpen($event)" x-html="relationsSvg"></div>
            </div>
          </section>
      `,

      // ── Relations: the joins between registries ─────────────────────────────
      // Each registry that holds another's keys, or is held, is a node; the
      // joins are docs/properties.csv's references column. A group is the
      // registries joined to one another, drawn by kits/diagram.js's flow: a
      // registry sits one layer past every registry that references it, each
      // join is an arrow from the referencing registry to the one it names,
      // and a box lists its key and its referencing columns in the registry's
      // own words. A self-reference stays a line on its box. Phone (below
      // 640px of pane): flow's indented stack, each join named in its box.
      // The registries by id, and each column that references another's keys.
      get relationEdges(){
        const byId = new Map((this.propsReg?.registries || []).map(r => [r.id, r]));
        return { byId, edges: (this.propsReg?.properties || []).filter(p => p.references && byId.has(p.registry) && byId.has(p.references))
          .map(p => ({ from: p.registry, column: p.property, to: p.references })) };
      },
      get relationGroups(){
        const { byId, edges } = this.relationEdges;
        const ids = [...new Set(edges.flatMap(e => [e.from, e.to]))];
        const link = new Map(ids.map(i => [i, new Set()]));
        for (const e of edges) if (e.from !== e.to) { link.get(e.from).add(e.to); link.get(e.to).add(e.from); }
        const placed = new Set(), groups = [];
        for (const id of ids) {
          if (placed.has(id)) continue;
          const members = [], stack = [id];
          placed.add(id);
          while (stack.length) {
            const n = stack.pop();
            members.push(n);
            for (const m of link.get(n)) if (!placed.has(m)) { placed.add(m); stack.push(m); }
          }
          const nodes = members.sort((x, y) => x.localeCompare(y)).map(m => {
            const r = byId.get(m);
            return { id: m, title: r.title || m, path: r.path, key: r.key,
                     out: edges.filter(e => e.from === m).map(e => ({ column: e.column, to: e.to, self: e.to === m })) };
          });
          groups.push({ nodes, edges: edges.filter(e => members.includes(e.from)) });
        }
        return groups.sort((a, b) => b.nodes.length - a.nodes.length || a.nodes[0].id.localeCompare(b.nodes[0].id));
      },
      // The picked registry's group as one SVG string, at its column's width.
      get relationsSvg(){
        const D = this.mapKit && window.Diagram, w = Math.round(this.figW.relations || 0);
        const g = D && w && this.relationGroups.find(x => x.nodes.some(n => n.id === this.relationsPicked.id));
        if (!g) return '';
        const columns = w >= 640;
        const titles = new Map(g.nodes.map(n => [n.id, n.title]));
        const nodes = g.nodes.map(n => ({ key: n.id, title: n.title + ' ↗', sub: n.path, tone: 'plain', tip: 'Open ' + n.path + ' on GitHub',
          lines: ['key: ' + n.key, ...n.out.map(e => e.column + ' → ' + (e.self ? 'itself' : titles.get(e.to)))] }));
        const edges = g.edges.filter(e => e.from !== e.to).map(e => ({ from: e.from, to: e.to, tip: titles.get(e.from) + ', ' + e.column + ' → ' + titles.get(e.to) }));
        // A box is as wide as a column allows, but no wider than a card needs.
        const cols = columns ? D.layers(nodes, edges).cols.length : 1;
        const width = columns ? Math.min(w, cols * 300 + (cols - 1) * 56) : w;
        const fig = D.flow(nodes, edges, { width, columns, colGap: 56, sel: this.relationsPicked.id });
        const label = 'Registries joined by their referencing columns: ' + g.nodes.map(n => n.title).join(', ');
        return `<svg viewBox="0 0 ${fig.w} ${fig.h}" width="${fig.w}" class="block max-w-full h-auto" font-family="inherit" role="img" aria-label="${D.esc(label)}">${fig.svg}</svg>`;
      },
      get relationsCount(){ return this.relationGroups.reduce((n, g) => n + g.nodes.length, 0); },
      // ── The references as a matrix ────────────────────────────────────────
      // The same joins as relationGroups, on one screen: a row for each
      // registry with a referencing column, most columns first; a column for
      // each registry another references, most referenced first; and a last
      // column, Itself, for a registry that references its own keys. A cell
      // holds a mark where the row's registry has a column naming the column's
      // registry, and the count where it has more than one. A row's name
      // carries the number of registries it names, the order the rows run in. Every coordinate is
      // computed here, so the figure is the same size at every pane width.
      // relationsPick is 'r:<registry>' or 'e:<from>:<to>' ('e:<id>:<id>' for
      // a self-reference); before a tap it is the first mark.
      relationsPick: '',
      get relationsAt(){
        const c = this.relationsPick ? null : this.relationsMatrix?.cells[0];
        return c ? 'e:' + c.from + ':' + c.to : this.relationsPick;
      },
      get relationsPicked(){
        const [kind, a, b] = this.relationsAt.split(':');
        return kind === 'r' ? { id: a } : kind === 'e' ? { id: a, from: a, to: b } : {};
      },
      get relationsMatrix(){
        const { byId, edges } = this.relationEdges;
        if (!edges.length) return null;
        const count = pick => { const n = new Map(); for (const e of edges) if (e.from !== e.to) n.set(pick(e), (n.get(pick(e)) || 0) + 1); return n; };
        const outN = count(e => e.from), inN = count(e => e.to);
        const title = id => byId.get(id).title || id;
        const order = (ids, n) => [...new Set(ids)].sort((x, y) => (n.get(y) || 0) - (n.get(x) || 0) || title(x).localeCompare(title(y)));
        const rows = order(edges.map(e => e.from), outN), cols = order(edges.filter(e => e.from !== e.to).map(e => e.to), inN);
        const self = edges.some(e => e.from === e.to);
        const G = { label: 156, cell: 20, row: 24, head: 140 };
        const cells = [];
        rows.forEach((f, i) => [...cols, ...(self ? [f] : [])].forEach((t, j) => {
          const own = j >= cols.length;
          if (!own && t === f) return;   // its own keys are marked under Itself
          const es = edges.filter(e => e.from === f && e.to === t);
          if (es.length) cells.push({ from: f, to: t, self: own, columns: es.map(e => e.column), x: G.label + j * G.cell, y: G.head + i * G.row });
        }));
        const n = cols.length + (self ? 1 : 0);
        return { G, rows, cols, self, cells, byId, outN, inN, w: G.label + n * G.cell, h: G.head + rows.length * G.row };
      },
      get relationsMatrixHtml(){
        const m = this.relationsMatrix;
        if (!m) return '';
        const { G } = m, at = this.relationsAt, pk = this.relationsPicked, title = id => m.byId.get(id).title || id;
        const press = 'cursor-pointer transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] aria-pressed:bg-primary/15 aria-pressed:text-primary';
        const on = id => at === 'r:' + id;
        const stripe = m.rows.map((id, i) => `<div class="absolute ${i % 2 ? '' : 'bg-base-200/60'} ${pk.from === id || (!pk.to && pk.id === id) ? '!bg-primary/10' : ''}" style="left:0;top:${G.head + i * G.row}px;width:${m.w}px;height:${G.row}px"></div>`).join('');
        const rule = [...m.cols, ...(m.self ? [''] : [])].map((id, j) => `<div class="absolute border-l ${id ? 'border-base-300/70' : 'border-base-content/30'} ${id && (pk.to === id || (!pk.from && pk.id === id)) ? 'bg-primary/10' : ''}" style="left:${G.label + j * G.cell}px;top:${G.head}px;width:${G.cell}px;height:${m.h - G.head}px"></div>`).join('');
        const rowLabel = (id, i) => `<button type="button" data-rel="r:${esc(id)}" aria-pressed="${on(id)}" data-title-tip="${esc(m.byId.get(id).path)}"`
          + ` class="absolute inline-flex items-center justify-end rounded text-xs pr-1 ${press}" style="left:0;top:${G.head + i * G.row}px;width:${G.label}px;height:${G.row}px"><span class="truncate">${esc(title(id))}</span><span class="w-4 shrink-0 text-right tabular-nums text-base-content/50" aria-label="names ${m.outN.get(id) || 0}">${m.outN.get(id) || ''}</span></button>`;
        const headAt = j => `style="left:${G.label + j * G.cell}px;top:0;width:${G.cell}px;height:${G.head}px"`;
        const upright = text => `<span class="[writing-mode:vertical-rl] rotate-180 whitespace-nowrap">${esc(text)}</span>`;
        const colLabel = (id, j) => `<button type="button" data-rel="r:${esc(id)}" aria-pressed="${on(id)}" data-title-tip="${esc(m.byId.get(id).path)}" class="absolute inline-flex items-end justify-center rounded text-xs pb-1.5 ${press}" ${headAt(j)}>${upright(title(id))}</button>`;
        const selfLabel = `<span class="absolute inline-flex items-end justify-center text-xs pb-1.5 italic text-base-content/60" ${headAt(m.cols.length)}>${upright('Itself')}</span>`;
        // Where the names meet: the rows point across and up to the columns.
        const corner = `<span class="absolute inline-flex items-end justify-end pb-1.5 pr-1 text-xs text-base-content/60" style="left:0;top:0;width:${G.label}px;height:${G.head}px" aria-hidden="true"><span class="inline-flex items-center gap-1">holds keys of<i class="ph ph-arrow-bend-right-up text-base"></i></span></span>`;
        const cell = c => { const key = 'e:' + c.from + ':' + c.to, tip = c.columns.map(k => title(c.from) + ', ' + k + ' → ' + (c.self ? 'itself' : title(c.to))).join('; ');
          return `<button type="button" data-rel="${esc(key)}" data-part="cell" aria-pressed="${at === key}" aria-label="${esc(tip)}" data-title-tip="${esc(tip)}"`
            + ` class="group absolute inline-flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]" style="left:${c.x}px;top:${c.y}px;width:${G.cell}px;height:${G.row}px">`
            + `<span class="inline-flex items-center justify-center h-3.5 w-3.5 rounded-full text-[10px] leading-none font-semibold ${c.self ? 'border-2 border-base-content/50' : 'bg-primary text-primary-content'} group-hover:ring-2 group-aria-pressed:ring-2 ring-[var(--color-primary)] ring-offset-1 ring-offset-base-100">${c.columns.length > 1 ? c.columns.length : ''}</span></button>`; };
        const two = (icon, first, second, mono) => `<i class="ph ${icon} shrink-0 text-xl text-primary" aria-hidden="true"></i><span class="min-w-0 flex flex-col"><span class="font-semibold [overflow-wrap:anywhere] ${mono ? 'font-mono text-sm leading-6' : ''}">${esc(first)}</span>`
          + (second ? `<span class="[overflow-wrap:anywhere]">${esc(second)}</span>` : '') + '</span>';
        const pc = pk.from ? m.cells.find(c => c.from === pk.from && c.to === pk.to) : null, pr = !pk.from && pk.id ? m.byId.get(pk.id) : null;
        const caption = pc ? two('ph-arrow-right', pc.columns.map(k => k + ' → ' + (pc.self ? 'itself' : title(pc.to))).join('; '),
              pc.self ? title(pc.from) + ' references its own keys' : title(pc.from) + ' holds keys of ' + title(pc.to), true)
          : pr ? two('ph-table', pr.title || pr.id, pr.path + ' · names ' + window.plural(m.outN.get(pr.id) || 0, 'registry', 'registries') + ', named by ' + (m.inN.get(pr.id) || 0))
          : '';
        return `<div class="flex flex-col gap-1 min-w-0" data-diagram="map-relations-matrix">`
          + `<div class="relative shrink-0" role="group" aria-label="Which registry names which: a row for each registry with a referencing column, a column for each registry named" style="width:${m.w}px;height:${m.h}px">`
          + stripe + rule + corner + m.cols.map(colLabel).join('') + (m.self ? selfLabel : '')
          + m.rows.map(rowLabel).join('') + m.cells.map(cell).join('') + '</div>'
          + `<div class="flex items-start gap-1.5 min-h-12 min-w-0 text-base leading-6" data-part="compact-caption" aria-live="polite" style="max-width:${Math.max(m.w, 330)}px">${caption}</div></div>`;
      },
      // A tapped name or mark is named in the caption, and its registry drawn
      // among those it joins (a mark's is the registry that holds the column).
      relationsMatrixClick(e){
        const key = e.target.closest?.('[data-rel]')?.getAttribute('data-rel');
        if (key) this.relationsPick = key;
      },
      // A tap on a registry's box opens its file on GitHub.
      relationsOpen(e){
        const id = window.Diagram?.keyAt(e);
        const r = id && this.propsReg?.registries.find(x => x.id === id);
        const url = r && window.SourcePeek?.blobUrl?.(window.RepoAddress?.parse(this.peek(r.path)));
        if (url) window.open(url, '_blank', 'noopener');
      },
    };
  });
}
if (window.Alpine?.data) registerMapRelations();
else document.addEventListener('alpine:init', registerMapRelations);
(window.__mapParts = window.__mapParts || {}).relations = true;
