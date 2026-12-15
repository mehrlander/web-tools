// map-repos.js: the Map's Overview › Repos tab (?view=map&tab=repos), every
// repository in the estate as the Repos view groups them, beside a radial map
// of the selected repository's folders.
//
// THE LIST. The shell's estateRepos and estateConfigs (app/index.html,
// loadEstateSidebar), the same set the Repos view's cards and the sidebar
// draw, so it costs no fetch. Each row gives the repository's icon, name, its
// manifest `note`, and how many pages and app views it declares. The Repos
// view stays the place to add, hide or regroup a repository.
//
// THE FOLDER MAP. One recursive tree read for the selected repository, its
// folders to FOLDER_DEPTH levels drawn as a radial tree: the repository at the
// centre, each ring one level deeper, each folder's arc sized by the square
// root of the files under it. A tapped folder opens in the repository's Files view. The shape
// follows home's tools/common-ground-map.html, which maps one repository's
// folders and terms this way.
//
// mapRepos() is mounted by the Map component (map.js) inside the tab's section.
document.addEventListener('alpine:init', () => {
  const FOLDER_DEPTH = 3;
  const SIZE = 560, RING = 78;

  // Folders as a tree with file counts, from a recursive git tree listing.
  const folderTree = (entries) => {
    const root = { name: '', path: '', files: 0, kids: new Map() };
    for (const e of entries) {
      if (e.type !== 'blob') continue;
      const parts = e.path.split('/');
      parts.pop();
      let node = root;
      root.files++;
      for (let d = 0; d < Math.min(parts.length, FOLDER_DEPTH); d++) {
        const name = parts[d];
        if (!node.kids.has(name)) node.kids.set(name, { name, path: parts.slice(0, d + 1).join('/'), files: 0, kids: new Map() });
        node = node.kids.get(name);
        node.files++;
      }
    }
    return root;
  };

  // Polar layout: each node's angular span is its share of its parent's files.
  const layout = (root) => {
    const nodes = [], links = [];
    const place = (node, depth, a0, a1, parent) => {
      const mid = (a0 + a1) / 2, r = depth * RING;
      const pt = { x: SIZE / 2 + r * Math.cos(mid), y: SIZE / 2 + r * Math.sin(mid) };
      const n = { ...pt, depth, a0, a1, mid, name: node.name, path: node.path, files: node.files, span: a1 - a0 };
      nodes.push(n);
      if (parent) links.push({ x1: parent.x, y1: parent.y, x2: n.x, y2: n.y, depth });
      const kids = [...node.kids.values()].sort((a, b) => b.files - a.files);
      // Square-root weights, so a folder of three files still gets room
      // beside one of three thousand.
      const weight = (k) => Math.sqrt(k.files);
      const total = kids.reduce((t, k) => t + weight(k), 0) || 1;
      let a = a0;
      for (const k of kids) {
        const w = (a1 - a0) * weight(k) / total;
        place(k, depth + 1, a, a + w, n);
        a += w;
      }
    };
    place(root, 0, -Math.PI / 2, Math.PI * 1.5, null);
    return { nodes, links };
  };

  Alpine.data('mapRepos', () => ({
    description: 'Map, Overview › Repos: every estate repository grouped as the Repos view groups them, each with its note and declared pages, beside a radial map of the selected repository\'s folders, each arc sized by the square root of its file count.',
    SIZE,
    sel: '',
    tree: null,
    treeBusy: false,
    treeErr: '',
    hover: null,

    get shell() { return window.__app || {}; },
    get authed() { return !!window.TOKEN; },
    get rows() {
      const configs = this.shell.estateConfigs || {};
      return (this.shell.estateRepos || []).map(r => {
        const cfg = configs[r.repo] || {};
        const pages = Array.isArray(cfg.pages) ? cfg.pages : [];
        return { ...r, note: cfg.note || '', pages: pages.length, views: pages.filter(p => p?.appView).length };
      });
    },
    get groups() {
      const out = [];
      for (const r of this.rows) {
        let g = out.find(x => x.k === r.group);
        if (!g) out.push(g = { k: r.group, n: r.group || 'Ungrouped', rows: [] });
        g.rows.push(r);
      }
      return out;
    },
    get figure() { return this.tree ? layout(this.tree) : null; },
    get labels() {
      // A folder is named where its arc has room: a first-level folder whose
      // arc spans a sixtieth of the circle, a deeper one a twentieth. Hover
      // names the rest.
      return (this.figure?.nodes || []).filter(n => (n.depth === 1 && n.span > Math.PI / 30) || (n.depth > 1 && n.span > Math.PI / 10));
    },
    // The figure as markup: an Alpine <template> inside <svg> is parsed into
    // the SVG namespace and has no content to clone, so the loops are here.
    get svgMarkup() {
      const f = this.figure;
      if (!f) return '';
      const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
      const fix = (v) => v.toFixed(1);
      const lines = f.links.map(l => `<line x1="${fix(l.x1)}" y1="${fix(l.y1)}" x2="${fix(l.x2)}" y2="${fix(l.y2)}" class="stroke-current text-base-content/20" stroke-width="1"></line>`).join('');
      const dots = f.nodes.map((n, i) => {
        const tone = n.depth === 0 ? 'text-primary' : n.depth === 1 ? 'text-secondary' : 'text-base-content/40';
        return `<a href="${esc(n.depth ? this.folderHref(n) : this.repoHref(this.sel))}" data-i="${i}"><circle cx="${fix(n.x)}" cy="${fix(n.y)}" r="${fix(this.radius(n))}" class="fill-current ${tone}"></circle></a>`;
      }).join('');
      const texts = this.labels.map(n => `<text x="${fix(this.labelX(n))}" y="${fix(n.y + 3)}" text-anchor="${this.anchor(n)}" class="pointer-events-none fill-current text-base-content text-[10px] ${n.depth === 1 ? 'font-semibold' : 'opacity-60'}">${esc(n.name)}</text>`).join('');
      return lines + dots + texts;
    },
    hoverAt(e) {
      const i = e.target.closest?.('[data-i]')?.dataset.i;
      this.hover = i === undefined ? null : this.figure?.nodes[+i] || null;
    },
    anchor(n) { return Math.cos(n.mid) >= 0 ? 'start' : 'end'; },
    labelX(n) { return n.x + (Math.cos(n.mid) >= 0 ? 6 : -6); },
    radius(n) { return n.depth === 0 ? 7 : Math.max(2.5, Math.min(7, 2 + Math.sqrt(n.files) / 3)); },
    repoHref(repo) { return '?repo=' + repo; },
    folderHref(n) { return '?repo=' + this.sel + '&view=files&path=' + encodeURIComponent(n.path).replace(/%2F/g, '/'); },

    async pick(repo) {
      if (this.sel === repo) return;
      this.sel = repo; this.tree = null; this.treeErr = ''; this.hover = null;
      this.treeBusy = true;
      try {
        const gh = new window.GH({ token: window.TOKEN, repo });
        const res = await gh.req('git/trees/HEAD?recursive=1');
        if (this.sel !== repo) return;
        this.tree = folderTree(res.tree || []);
        if (res.truncated) this.treeErr = 'GitHub truncated this tree, so the map is partial.';
      } catch (e) {
        if (this.sel === repo) this.treeErr = 'Could not read the tree: ' + (e?.message || e);
      } finally { if (this.sel === repo) this.treeBusy = false; }
    },

    init() {
      const box = document.createElement('div');
      box.innerHTML = this.template;
      this.$el.replaceChildren(box.firstElementChild);
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el.firstElementChild); });
      const first = () => { if (!this.sel && this.rows.length) this.pick(this.rows[0].repo); };
      this.$watch(() => this.rows.length, first);
      first();
    },

    template: `
      <div class="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:items-start" data-map-repos>
        <div class="flex min-w-0 flex-col gap-3">
          <div x-show="!authed" class="alert text-sm">
            <i class="ph ph-key"></i>
            <span>The estate's repositories are read from each one's manifest, which needs a token. The Repos view offers the public browser.</span>
            <button class="btn btn-sm" @click="shell.goRepos?.()">Repos view</button>
          </div>
          <template x-for="g in groups" :key="g.k">
            <section class="flex flex-col gap-1">
              <h3 class="text-sm font-semibold text-base-content/70"><span x-text="g.n"></span> <span class="font-normal text-base-content/40" x-text="g.rows.length"></span></h3>
              <ul class="divide-y divide-[var(--color-base-200)] rounded-box border border-base-200">
                <template x-for="r in g.rows" :key="r.repo">
                  <li :data-map-repo="r.repo">
                    <button type="button" class="flex w-full items-start gap-2 px-3 py-2 text-left" @click="pick(r.repo)"
                            :class="sel === r.repo ? 'bg-primary/5' : 'hover:bg-base-200/60'">
                      <i class="ph mt-0.5 shrink-0 text-lg text-base-content/60" :class="r.icon || 'ph-bookmark-simple'"></i>
                      <span class="flex min-w-0 flex-col">
                        <span class="font-medium" :class="sel === r.repo && 'text-primary'" x-text="r.short"></span>
                        <span class="text-sm text-base-content/60" x-text="r.note" x-show="r.note"></span>
                      </span>
                      <span class="ml-auto shrink-0 text-xs text-base-content/50" x-show="r.pages"
                            x-text="r.pages + (r.pages === 1 ? ' page' : ' pages') + (r.views ? ' · ' + r.views + (r.views === 1 ? ' app view' : ' app views') : '')"></span>
                    </button>
                  </li>
                </template>
              </ul>
            </section>
          </template>
          <button class="btn btn-ghost btn-sm w-fit gap-1" @click="shell.goRepos?.()" x-show="authed">
            <i class="ph ph-squares-four"></i>Repos view: add, hide or regroup</button>
        </div>

        <div class="flex min-w-0 flex-col gap-2 rounded-box border border-base-200 p-3" data-at="map-repos-folders">
          <div class="flex flex-wrap items-baseline gap-2">
            <h3 class="font-semibold">Folders</h3>
            <a class="link link-hover font-mono text-sm text-base-content/60" :href="repoHref(sel)" x-text="sel" x-show="sel"></a>
            <span class="text-xs text-base-content/50" x-show="tree" x-text="(tree?.files || 0) + ' files, ' + ((figure?.nodes.length || 1) - 1) + ' folders to ' + ${FOLDER_DEPTH} + ' levels'"></span>
            <span class="loading loading-spinner loading-sm" x-show="treeBusy"></span>
          </div>
          <p class="text-sm text-warning" x-show="treeErr" x-text="treeErr"></p>
          <p class="text-sm text-base-content/50" x-show="!sel && authed">Pick a repository to map its folders.</p>
          <template x-if="figure">
            <div class="relative">
              <svg :viewBox="'0 0 ' + SIZE + ' ' + SIZE" class="mx-auto block aspect-square w-full max-w-[40rem] overflow-visible" role="img" :aria-label="'Folders of ' + sel"
                   x-html="svgMarkup" @mouseover="hoverAt($event)" @mouseout="hover = null" @focusin="hoverAt($event)" @focusout="hover = null"></svg>
              <div class="pointer-events-none absolute left-2 top-2 rounded-box bg-base-100/90 px-2 py-1 text-sm shadow" x-show="hover && hover.depth">
                <span class="font-mono" x-text="hover?.path"></span> <span class="text-base-content/60" x-text="(hover?.files || 0) + ' files'"></span>
              </div>
            </div>
          </template>
        </div>
      </div>`,
  }));
});
