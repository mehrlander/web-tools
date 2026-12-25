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
// THE TERMS RING. Off by default; the Terms ring toggle or ?ring=terms turns it
// on (inquiry top-level-views-f4ii4j, question 5). It reads the hub's
// glossary, docs/glossary/senses.csv, and sets each current term on an outer
// ring at the angle of the deepest drawn folder holding its sense's `home`
// file, a dashed spoke joining the two. A term whose home sits at the root
// takes the root's angle range. Only the hub has a glossary, so another
// repository's panel says it has no terms source.
//
// The host passes the repository with x-effect="pick(folderRepo)".
document.addEventListener('alpine:init', () => {
  const FOLDER_DEPTH = 3;
  const SIZE = 560, RING = 78, TERM_R = 3 * RING + 34;
  const HUB = 'mehrlander/web-tools';
  const GLOSSARY = 'docs/glossary/senses.csv';
  const job = (what, fn) => window.__job ? window.__job('Folders: ' + what, fn) : fn();
  const note = (e, why) => window.__note?.(e, { where: 'alpineComponents/repo-folders.js', why });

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
    partial: false,   // GitHub cut the list short
    hover: null,
    folder: '',
    ring: new URLSearchParams(location.search).get('ring') === 'terms',
    senses: null,
    sensesErr: '',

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
      return lines + dots + texts + this.termsMarkup;
    },
    get terms() { return this.ring && this.sel === HUB && this.senses && this.figure ? termRing(this.senses, this.figure.nodes) : []; },
    get termsMarkup() {
      const esc = window.esc, fix = (v) => v.toFixed(1);
      return this.terms.map(t => {
        const right = Math.cos(t.a) >= 0;
        return `<line x1="${fix(t.node.x)}" y1="${fix(t.node.y)}" x2="${fix(t.x)}" y2="${fix(t.y)}" class="stroke-current text-accent/30" stroke-width="1" stroke-dasharray="2 3"></line>`
          + `<g data-term="${esc(t.term)}" data-title-tip="${esc(t.term + ': ' + t.gloss + ' (' + t.home + ')')}" class="outline-none">`
          + `<rect x="${fix(t.x - 2.5)}" y="${fix(t.y - 2.5)}" width="5" height="5" transform="rotate(45 ${fix(t.x)} ${fix(t.y)})" class="fill-current text-accent"></rect>`
          + `<text x="${fix(t.x + (right ? 6 : -6))}" y="${fix(t.y + 3)}" text-anchor="${right ? 'start' : 'end'}" class="fill-current text-accent text-[13px]">${esc(t.term)}</text></g>`;
      }).join('');
    },
    async toggleRing() {
      this.ring = !this.ring;
      this.sensesErr = '';   // on again asks again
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
        this.senses = window.Csv.rows((await job('glossary', () => gh.get(GLOSSARY))).text);
      } catch (e) { note(e, 'the terms ring is empty'); this.sensesErr = 'Could not read the glossary: ' + (e?.message || e); }
    },
    nodeAt(e) {
      const i = e.target.closest?.('[data-i]')?.dataset.i;
      return i === undefined ? null : this.figure?.nodes[+i] || null;
    },
    hoverAt(e) { this.hover = this.nodeAt(e); },
    // A pick redraws the figure, so a folder picked from the keyboard is given
    // the focus again.
    tapAt(e) {
      const n = this.nodeAt(e);
      if (!n) return;
      this.folder = n.path;
      const svg = e.currentTarget, at = `[data-i="${e.target.closest('[data-i]').dataset.i}"]`;
      if (e.type === 'keydown') this.$nextTick(() => svg.querySelector(at)?.focus());
    },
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
    filesHref() {
      const use = new URLSearchParams(location.search).get('use');
      const q = { repo: this.sel, view: 'files', ...(this.folder && { path: this.folder }), ...(use && { use }) };
      return '?' + String(new URLSearchParams(q)).replace(/%2F/g, '/');
    },

    pick(repo) {
      if (!repo || this.sel === repo) return;
      this.sel = repo; this.hover = null; this.folder = '';
      return this.readTree();
    },
    async readTree() {
      const repo = this.sel;
      this.tree = null; this.entries = []; this.treeErr = ''; this.partial = false;
      this.treeBusy = true;
      try {
        const res = await job('files of ' + repo, () => new window.GH({ token: window.TOKEN, repo }).req('git/trees/HEAD?recursive=1'));
        if (this.sel !== repo) return;
        this.entries = res.tree || [];
        this.tree = folderTree(this.entries);
        this.partial = !!res.truncated;
      } catch (e) {
        note(e, 'the folders of ' + repo + ' are not drawn');
        if (this.sel === repo) this.treeErr = 'Could not read the tree: ' + (e?.message || e);
      } finally { if (this.sel === repo) this.treeBusy = false; }
    },

    init() {
      const box = document.createElement('div');
      box.innerHTML = this.template;
      this.$el.replaceChildren(box.firstElementChild);
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el.firstElementChild); });
      if (this.ring) this.loadSenses();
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
          <a class="btn btn-ghost btn-sm gap-1 shrink-0" :href="filesHref()" x-show="sel" @click="window.LinkRoute?.follow($event)" :data-title-tip="'Open ' + (folder || 'the root') + ' in the Files view'">
            <i class="ph ph-folder-open"></i>Files</a>
          <button type="button" class="btn btn-sm shrink-0 gap-1 font-normal" :class="ring ? 'btn-accent' : 'btn-ghost'"
                  @click="toggleRing()" data-title-tip="The hub glossary's terms, each at its home folder (?ring=terms)" data-at="repo-folders-ring">
            <i class="ph ph-circle-dashed"></i>Terms<span class="opacity-60" x-show="terms.length" x-text="terms.length"></span></button>
        </div>
        <p class="text-sm text-base-content/50" x-show="ring && sel && sel !== '${HUB}'">The terms ring reads the hub's glossary (${GLOSSARY}); this repository has no terms source.</p>
        <p class="text-sm text-warning" x-show="ring && sensesErr" x-text="sensesErr"></p>
        <p class="text-sm" x-show="partial"><i class="ph ph-warning text-warning mr-1"></i>GitHub truncated this tree, so the map is partial.</p>
        <p class="text-sm" :class="treeErr ? '' : 'hidden'" data-tree-err><i class="ph ph-warning text-warning mr-1"></i><span x-text="treeErr"></span>
          <button type="button" class="btn btn-ghost btn-xs" @click="readTree()">Read again</button></p>
        <template x-if="figure">
          <div class="relative">
            <svg data-diagram="map-repos-radial" viewBox="0 0 ${SIZE} ${SIZE}" class="mx-auto block aspect-square w-full max-w-[26rem] overflow-visible" role="img" :aria-label="'Folders of ' + sel"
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
