// map-repos.js: the Map's Overview › Repos tab (?view=map&tab=repos), every
// repository in the estate as Reach › Estate groups them, beside a radial map
// of the selected repository's folders.
//
// THE LIST. The shell's estateRepos and estateConfigs (app/index.html,
// loadEstateSidebar), the same set Reach › Estate's cards and the sidebar
// draw, so it costs no fetch. Each row gives the repository's icon, name, its
// manifest `note`, and how many pages and app views it declares. Reach ›
// Estate (repos-view.js) stays the place to add, hide or regroup a repository.
//
// THE FOLDER MAP. One recursive tree read for the selected repository, its
// folders to FOLDER_DEPTH levels drawn as a radial tree: the repository at the
// centre, each ring one level deeper, each folder's arc sized by the square
// root of the files under it. A tapped folder opens in the repository's Files view. The shape
// follows home's tools/common-ground-map.html, which maps one repository's
// folders and terms this way.
//
// THE TERMS RING. Off by default; the Terms ring toggle or ?ring=terms turns it
// on (inquiry top-level-views-f4ii4j, question 5). It reads the hub's
// glossary, docs/glossary/senses.csv, and sets each current term on an outer
// ring at the angle of the deepest drawn folder holding its sense's `home`
// file, a dashed spoke joining the two. A term whose home sits at the root
// takes the root's angle range. Only the hub has a glossary, so another
// repository's map says it has no terms source.
//
// mapRepos() is mounted by the Map component (map.js) inside the tab's section.
document.addEventListener('alpine:init', () => {
  const FOLDER_DEPTH = 3;
  const SIZE = 560, RING = 78, TERM_R = 3 * RING + 34;
  const HUB = 'mehrlander/web-tools';
  const GLOSSARY = 'docs/glossary/senses.csv';

  // Each current term at the angle of the deepest folder holding its home,
  // spread so neighbours keep a minimum gap.
  const termRing = (senses, nodes) => {
    const byPath = new Map(nodes.map(n => [n.path, n]));
    const seen = new Set(), out = [];
    for (const r of senses) {
      if (!r.term || seen.has(r.term) || (r.status && r.status !== 'current')) continue;
      seen.add(r.term);
      const dirs = (r.home || '').split('/').slice(0, -1);
      let node = byPath.get('');
      for (let d = dirs.length; d > 0; d--) { const n = byPath.get(dirs.slice(0, d).join('/')); if (n) { node = n; break; } }
      out.push({ term: r.term, home: r.home || '', gloss: r.gloss || '', node, a: node.mid });
    }
    // Root homes have no folder angle: spread them over the whole circle.
    const loose = out.filter(t => !t.node.depth);
    loose.forEach((t, i) => { t.a = -Math.PI / 2 + (i + 0.5) * 2 * Math.PI / loose.length; });
    out.sort((x, y) => x.a - y.a);
    const gap = Math.min(0.16, 2 * Math.PI / Math.max(out.length, 1));
    for (let i = 1; i < out.length; i++) if (out[i].a - out[i - 1].a < gap) out[i].a = out[i - 1].a + gap;
    for (const t of out) { t.x = SIZE / 2 + TERM_R * Math.cos(t.a); t.y = SIZE / 2 + TERM_R * Math.sin(t.a); }
    return out;
  };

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
    description: 'Map, Overview › Repos: every estate repository grouped as Reach › Estate groups them, each with its note and declared pages, beside a radial map of the selected repository\'s folders, each arc sized by the square root of its file count.',
    SIZE,
    sel: '',
    tree: null,
    treeBusy: false,
    treeErr: '',
    hover: null,
    ring: new URLSearchParams(location.search).get('ring') === 'terms',
    senses: null,
    sensesErr: '',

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
      const esc = window.esc;
      const fix = (v) => v.toFixed(1);
      const lines = f.links.map(l => `<line x1="${fix(l.x1)}" y1="${fix(l.y1)}" x2="${fix(l.x2)}" y2="${fix(l.y2)}" class="stroke-current text-base-content/20" stroke-width="1"></line>`).join('');
      const dots = f.nodes.map((n, i) => {
        const tone = n.depth === 0 ? 'text-primary' : n.depth === 1 ? 'text-secondary' : 'text-base-content/40';
        return `<a href="${esc(n.depth ? this.folderHref(n) : this.repoHref(this.sel))}" data-i="${i}"><circle cx="${fix(n.x)}" cy="${fix(n.y)}" r="${fix(this.radius(n))}" class="fill-current ${tone}"></circle></a>`;
      }).join('');
      const texts = this.labels.map(n => `<text x="${fix(this.labelX(n))}" y="${fix(n.y + 3)}" text-anchor="${this.anchor(n)}" class="pointer-events-none fill-current text-base-content text-[10px] ${n.depth === 1 ? 'font-semibold' : 'opacity-60'}">${esc(n.name)}</text>`).join('');
      return lines + dots + texts + this.termsMarkup;
    },
    get terms() { return this.ring && this.sel === HUB && this.senses && this.figure ? termRing(this.senses, this.figure.nodes) : []; },
    get termsMarkup() {
      const esc = window.esc, fix = (v) => v.toFixed(1);
      return this.terms.map(t => {
        const right = Math.cos(t.a) >= 0;
        return `<line x1="${fix(t.node.x)}" y1="${fix(t.node.y)}" x2="${fix(t.x)}" y2="${fix(t.y)}" class="stroke-current text-accent/30" stroke-width="1" stroke-dasharray="2 3"></line>`
          + `<g data-term="${esc(t.term)}"><title>${esc(t.term + ': ' + t.gloss + ' (' + t.home + ')')}</title>`
          + `<rect x="${fix(t.x - 2.5)}" y="${fix(t.y - 2.5)}" width="5" height="5" transform="rotate(45 ${fix(t.x)} ${fix(t.y)})" class="fill-current text-accent"></rect>`
          + `<text x="${fix(t.x + (right ? 6 : -6))}" y="${fix(t.y + 3)}" text-anchor="${right ? 'start' : 'end'}" class="fill-current text-accent text-[9px]">${esc(t.term)}</text></g>`;
      }).join('');
    },
    async toggleRing() {
      this.ring = !this.ring;
      try {
        const u = new URL(location.href);
        if (this.ring) u.searchParams.set('ring', 'terms'); else u.searchParams.delete('ring');
        history.replaceState(history.state, '', u.pathname + u.search.replace(/%2F/gi, '/') + u.hash);
      } catch {}
      if (this.ring) await this.loadSenses();
    },
    async loadSenses() {
      if (this.senses || this.sensesErr) return;
      try {
        const gh = new window.GH({ token: window.TOKEN, repo: HUB });
        this.senses = window.Csv.rows((await gh.get(GLOSSARY)).text);
      } catch (e) { this.sensesErr = 'Could not read the glossary: ' + (e?.message || e); }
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
      if (this.ring) this.loadSenses();
    },

    template: `
      <div class="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:items-start" data-map-repos>
        <div class="flex min-w-0 flex-col gap-3">
          <div x-show="!authed" class="alert text-sm">
            <i class="ph ph-key"></i>
            <span>The estate's repositories are read from each one's manifest, which needs a token. Reach › Estate offers the public browser.</span>
            <button class="btn btn-sm" @click="shell.goRepos?.()">Estate</button>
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
            <i class="ph ph-cards"></i>Estate: add, hide or regroup</button>
        </div>

        <div class="flex min-w-0 flex-col gap-2 rounded-box border border-base-200 p-3" data-at="map-repos-folders">
          <div class="flex flex-wrap items-baseline gap-2">
            <h3 class="font-semibold">Folders</h3>
            <a class="link link-hover font-mono text-sm text-base-content/60" :href="repoHref(sel)" x-text="sel" x-show="sel"></a>
            <span class="text-xs text-base-content/50" x-show="tree" x-text="(tree?.files || 0) + ' files, ' + ((figure?.nodes.length || 1) - 1) + ' folders to ' + ${FOLDER_DEPTH} + ' levels'"></span>
            <span class="loading loading-spinner loading-sm" x-show="treeBusy"></span>
            <button type="button" class="btn btn-xs ml-auto gap-1 font-normal" :class="ring ? 'btn-accent' : 'btn-ghost border-base-300'"
                    @click="toggleRing()" title="The hub glossary's terms, each at its home folder (?ring=terms)" data-at="map-repos-ring">
              <i class="ph ph-circle-dashed"></i>Terms ring<span class="opacity-60" x-show="terms.length" x-text="terms.length"></span></button>
          </div>
          <p class="text-sm text-base-content/50" x-show="ring && sel && sel !== '${HUB}'">The terms ring reads the hub's glossary (${GLOSSARY}); this repository has no terms source.</p>
          <p class="text-sm text-warning" x-show="ring && sensesErr" x-text="sensesErr"></p>
          <p class="text-sm text-warning" x-show="treeErr" x-text="treeErr"></p>
          <p class="text-sm text-base-content/50" x-show="!sel && authed">Pick a repository to map its folders.</p>
          <template x-if="figure">
            <div class="relative">
              <svg data-diagram="map-repos-radial" :viewBox="'0 0 ' + SIZE + ' ' + SIZE" class="mx-auto block aspect-square w-full max-w-[40rem] overflow-visible" role="img" :aria-label="'Folders of ' + sel"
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
