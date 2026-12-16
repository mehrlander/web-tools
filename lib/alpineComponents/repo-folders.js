// repo-folders.js: the folder panel beside the Repos grid (Map, Estate ›
// Repos, ?view=map&tab=estate; repos-view.js mounts it). It draws one
// repository's folders as a radial tree and lists a picked folder's contents
// in place, so reading a repository's layout never leaves the Map.
//
// THE FIGURE. One recursive tree read for the picked repository, its folders
// to FOLDER_DEPTH levels drawn as a radial tree: the repository at the
// centre, each ring one level deeper, each folder's arc sized by the square
// root of the files under it. The shape follows home's
// tools/common-ground-map.html, which maps one repository's folders this way.
//
// THE CONTENTS. A tap on a folder (on the figure, or on a row of the list)
// picks it, and the list under the figure shows its subfolders and files from
// the same tree read, at any depth. The breadcrumb walks back up. The one way
// out is the header's Files button, which opens the picked folder in the
// repository's Files view.
//
// The host passes the repository with x-effect="pick(folderRepo)". Overview ›
// Repos (map-repos.js) until 2026-12-16, which listed the repositories itself
// and opened a tapped folder in the Files view.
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

  // A folder's direct contents from the tree read: subfolders with the files
  // under each, then files.
  const contentsOf = (entries, path) => {
    const pre = path ? path + '/' : '';
    const dirs = new Map(), files = [];
    for (const e of entries) {
      if (e.type !== 'blob' || !e.path.startsWith(pre)) continue;
      const rest = e.path.slice(pre.length), cut = rest.indexOf('/');
      if (cut < 0) files.push({ name: rest, size: e.size || 0 });
      else { const d = rest.slice(0, cut); dirs.set(d, (dirs.get(d) || 0) + 1); }
    }
    return {
      dirs: [...dirs].map(([name, files]) => ({ name, path: pre + name, files })).sort((a, b) => a.name.localeCompare(b.name)),
      files: files.sort((a, b) => a.name.localeCompare(b.name)),
    };
  };

  Alpine.data('repoFolders', () => ({
    description: 'The Repos grid\'s folder panel: the picked repository\'s folders as a radial tree, each arc sized by the square root of its file count, and the picked folder\'s subfolders and files listed under it.',
    SIZE,
    sel: '',
    entries: [],
    tree: null,
    treeBusy: false,
    treeErr: '',
    hover: null,
    folder: '',

    get figure() { return this.tree ? layout(this.tree) : null; },
    get labels() {
      // A folder is named where its arc has room: a first-level folder whose
      // arc spans a sixtieth of the circle, a deeper one a twentieth. Hover
      // names the rest.
      return (this.figure?.nodes || []).filter(n => (n.depth === 1 && n.span > Math.PI / 30) || (n.depth > 1 && n.span > Math.PI / 10));
    },
    // The figure as markup: an Alpine <template> inside <svg> is parsed into
    // the SVG namespace and has no content to clone, so the loops are here.
    // Each node is a focusable button; the picked folder is ringed.
    get svgMarkup() {
      const f = this.figure;
      if (!f) return '';
      const esc = window.esc;
      const fix = (v) => v.toFixed(1);
      const lines = f.links.map(l => `<line x1="${fix(l.x1)}" y1="${fix(l.y1)}" x2="${fix(l.x2)}" y2="${fix(l.y2)}" class="stroke-current text-base-content/20" stroke-width="1"></line>`).join('');
      const dots = f.nodes.map((n, i) => {
        const on = n.path === this.folder;
        const tone = on ? 'text-primary' : n.depth === 0 ? 'text-primary' : n.depth === 1 ? 'text-secondary' : 'text-base-content/40';
        const ring = on ? `<circle cx="${fix(n.x)}" cy="${fix(n.y)}" r="${fix(this.radius(n) + 4)}" class="fill-none stroke-current text-primary" stroke-width="2"></circle>` : '';
        return `<g data-i="${i}" role="button" tabindex="0" aria-label="${esc(n.path || this.sel)}" class="cursor-pointer outline-none">${ring}<circle cx="${fix(n.x)}" cy="${fix(n.y)}" r="${fix(this.radius(n))}" class="fill-current ${tone}"></circle></g>`;
      }).join('');
      const texts = this.labels.map(n => `<text x="${fix(this.labelX(n))}" y="${fix(n.y + 3)}" text-anchor="${this.anchor(n)}" class="pointer-events-none fill-current text-base-content text-[15px] ${n.depth === 1 ? 'font-semibold' : 'opacity-60'}">${esc(n.name)}</text>`).join('');
      return lines + dots + texts;
    },
    nodeAt(e) {
      const i = e.target.closest?.('[data-i]')?.dataset.i;
      return i === undefined ? null : this.figure?.nodes[+i] || null;
    },
    hoverAt(e) { this.hover = this.nodeAt(e); },
    tapAt(e) { const n = this.nodeAt(e); if (n) this.folder = n.path; },
    anchor(n) { return Math.cos(n.mid) >= 0 ? 'start' : 'end'; },
    labelX(n) { return n.x + (Math.cos(n.mid) >= 0 ? 6 : -6); },
    radius(n) { return n.depth === 0 ? 7 : Math.max(2.5, Math.min(7, 2 + Math.sqrt(n.files) / 3)); },

    get contents() { return contentsOf(this.entries, this.folder); },
    // The breadcrumb: the repository, then each folder down to the picked one.
    get crumbs() {
      const parts = this.folder ? this.folder.split('/') : [];
      return [{ name: (this.sel.split('/')[1] || this.sel), path: '' },
        ...parts.map((name, i) => ({ name, path: parts.slice(0, i + 1).join('/') }))];
    },
    size(n) { return window.Traffic?.fmtBytes ? window.Traffic.fmtBytes(n) : ''; },
    // The one way out: the picked folder in the repository's Files view.
    filesHref() { return '?repo=' + this.sel + '&view=files' + (this.folder ? '&path=' + encodeURIComponent(this.folder).replace(/%2F/g, '/') : ''); },

    async pick(repo) {
      if (!repo || this.sel === repo) return;
      this.sel = repo; this.tree = null; this.entries = []; this.treeErr = ''; this.hover = null; this.folder = '';
      this.treeBusy = true;
      try {
        const gh = new window.GH({ token: window.TOKEN, repo });
        const res = await gh.req('git/trees/HEAD?recursive=1');
        if (this.sel !== repo) return;
        this.entries = res.tree || [];
        this.tree = folderTree(this.entries);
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
    },

    template: `
      <section class="flex min-w-0 flex-col gap-2 rounded-box border border-base-300 bg-base-100 p-3" data-at="repos-folders" data-repo-folders>
        <div class="flex items-center gap-2">
          <i class="ph ph-tree-structure text-lg text-primary"></i>
          <div class="flex min-w-0 flex-col">
            <h3 class="font-mono font-semibold truncate" x-text="sel.split('/')[1] || sel"></h3>
            <span class="text-xs tabular-nums text-base-content/50" x-show="tree" x-text="(tree?.files || 0) + ' files · ' + ((figure?.nodes.length || 1) - 1) + ' folders to ' + ${FOLDER_DEPTH} + ' levels'"></span>
          </div>
          <span class="loading loading-spinner loading-sm" x-show="treeBusy"></span>
          <div class="grow"></div>
          <a class="btn btn-ghost btn-sm gap-1 shrink-0" :href="filesHref()" x-show="sel" :data-title-tip="'Open ' + (folder || 'the root') + ' in the Files view'">
            <i class="ph ph-folder-open"></i>Files</a>
        </div>
        <p class="text-sm text-warning" x-show="treeErr" x-text="treeErr"></p>
        <template x-if="figure">
          <div class="relative">
            <svg viewBox="0 0 ${SIZE} ${SIZE}" class="mx-auto block aspect-square w-full max-w-[26rem] overflow-visible" role="img" :aria-label="'Folders of ' + sel"
                 x-html="svgMarkup" @click="tapAt($event)" @keydown.enter="tapAt($event)" @keydown.space.prevent="tapAt($event)"
                 @mouseover="hoverAt($event)" @mouseout="hover = null" @focusin="hoverAt($event)" @focusout="hover = null"></svg>
            <div class="pointer-events-none absolute left-2 top-2 rounded-box bg-base-100/90 px-2 py-1 text-sm shadow" x-show="hover && hover.depth">
              <span class="font-mono" x-text="hover?.path"></span> <span class="text-base-content/60" x-text="(hover?.files || 0) + ' files'"></span>
            </div>
          </div>
        </template>
        <!-- The picked folder's contents, read from the same tree. -->
        <div x-show="tree" class="flex min-w-0 flex-col gap-1 border-t border-base-200 pt-2" data-part="list">
          <div class="flex flex-wrap items-center gap-1 font-mono text-sm" data-part="crumbs">
            <template x-for="(c, i) in crumbs" :key="c.path">
              <span class="flex items-center gap-1">
                <i x-show="i" class="ph ph-caret-right text-xs text-base-content/40"></i>
                <button type="button" @click="folder = c.path" x-text="c.name"
                        class="cursor-pointer hover:text-primary" :class="c.path === folder ? 'font-semibold text-primary' : 'text-base-content/60'"></button>
              </span>
            </template>
          </div>
          <ul class="flex max-h-[24rem] flex-col overflow-y-auto">
            <template x-for="d in contents.dirs" :key="'d:' + d.path">
              <li><button type="button" @click="folder = d.path" :data-folder="d.path"
                          class="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left cursor-pointer hover:bg-base-200 hover:text-primary">
                <i class="ph ph-folder text-base-content/50"></i><span class="font-mono truncate" x-text="d.name"></span>
                <span class="ml-auto shrink-0 text-xs tabular-nums text-base-content/50" x-text="d.files"></span></button></li>
            </template>
            <template x-for="f in contents.files" :key="'f:' + f.name">
              <li class="flex items-center gap-2 px-1 py-0.5">
                <i class="ph ph-file text-base-content/40"></i><span class="font-mono truncate" x-text="f.name"></span>
                <span class="ml-auto shrink-0 text-xs tabular-nums text-base-content/50" x-text="size(f.size)"></span></li>
            </template>
          </ul>
        </div>
      </section>`,
  }));
});
