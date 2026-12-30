// A tap-through repo/path selector: a button-shaped trigger opens a navigable
// tree panel right below (repos, then folders, then files), and selection is
// taps all the way down — crumbs jump back up, "Here" commits a folder. Where
// mention embeds a path inside prose (type @ mid-text), this component is for
// the case where the path is the whole point. Anchored to the trigger rather
// than a bottom sheet, so it stays inside the mobile viewport with visible
// boundaries.
//
// NO TEXT INPUT OF ITS OWN, which is not the same as no filtering. An input
// here would invite the keyboard and iOS's focus zoom for what is mostly
// navigation, and where a host already has a field (an address box the user is
// typing in), a second one is worse than none. So the component owns `query`
// and `active` but never renders a box: a host feeds keystrokes in through
// setQuery/move/commitActive, and a host without a field just taps. The
// scoring, the containers-first ordering, and the always-set active row are
// mention's, deliberately, so the two pickers filter the same way.
//
// Options:
//   mode: 'file' (default) — choosing a file emits it and stays open for the
//         next grab; 'dir' — the target is a folder: "Here" commits the
//         current folder, and a file tap commits its containing folder.
//   roots: [{repo, ref?, label?}], or a function returning them, or an async
//         function, awaited lazily at first open (roots often resolve after
//         mount: config, quick links, or a token-gated repo listing).
//   placeholder, value: the trigger's idle label and initial committed label.
//   trigger: false — render the PANEL ONLY and let the host own the opener.
//         The built-in trigger is a btn-block, right where the path IS the
//         control; a host whose chrome already names the path (the fab's render
//         tab, where it sits in a compact row beside a menu) would otherwise
//         have to show that path twice. The instance publishes itself on its
//         root element as __pathPicker, so the host's own control calls
//         toggle() on it.
//   dense: true — tighter rows and smaller type, for a host with a narrow
//         panel (the fab's drawer). Every row keeps a title with its full name,
//         dense or not, since truncation is what a narrow panel buys.
//   inline: true — the panel is part of the page rather than a dropdown: open
//         from the start, no close button, filling its host's height. For a
//         host whose job IS the tree (the project and repo Files views,
//         alpineComponents/file-browser.js).
//   base: {repo, ref?, dir?} — start inside that folder and never climb above
//         it: the crumbs begin at the base, "Up" stops there, and `roots` is
//         not consulted. The picker enters the repo and descends on first
//         open, so a project's tree opens on the project.
//   start: a folder under the base (a path from the repo root) to open on,
//         with the floor still at the base: a repo's tree opening on the
//         folder of a file it was asked to show, with the crumbs above it
//         still walkable.
//   startRepo: a repo name, or a function returning one, to enter initially
//         from `roots`. Unlike `base`, this still lets Up reach the repo list.
//   gh: a GH instance, or a function returning one. The app's `browser` store
//         holds the default, so a page without that store names its own.
//
// A repo's tree loads when it is ENTERED, not at first open: the root list
// costs no call to show and one to enter, so it can name every repo a token
// can see.
//
// Host-driven filtering (all no-ops for a host that does not use them):
//   setQuery(text)   filter the current level; resets the active row to the top
//   move(delta)      move the active row, wrapping
//   commitActive()   choose the active row: descend a container, emit a file
//   query, active    read them to render a hint or mirror state
//
// Events (bubbling, from $root):
//   path-pick — file mode: {repo, ref, path}; dir mode: {repo, ref, dir, spec}
//   path-descend — after entering a container, so a host can clear its query

// Registered at once when Alpine is already running (the fab's drawer, which
// mounts this, is loaded after a page's own chain since 2026-09-02), and on
// alpine:init otherwise.
const registerPathPicker = function() {
  Alpine.data('pathPicker', function(opts) {
    const cfg = opts || {};
    const job = (what, fn) => window.GH.job('Paths: ' + what, fn);
    const note = (e, why) => window.__note?.(e, { where: 'alpineComponents/path-picker.js', why });
    return {
      mode: cfg.mode === 'dir' ? 'dir' : 'file',
      // A host that owns its own opener passes trigger:false; the panel then
      // anchors to whatever wrapper the host put this mount in.
      showTrigger: cfg.trigger !== false,
      // Row density. The default is sized for touch in a full-width form, which
      // is where this picker started; dropped into a 22rem drawer those rows
      // eat the panel and truncate every name. `dense` is a host declaring it
      // has less width to give, not a preference: the tap target stays a row,
      // it just stops being 40 px tall.
      dense: cfg.dense === true,
      placeholder: cfg.placeholder || 'Pick a file',
      label: cfg.value || '',
      inline: cfg.inline === true,
      open: cfg.inline === true,
      scope: [],
      floor: 0,                   // with a base, the scope depth the reader cannot climb above
      picked: '',                 // file mode: the last picked path, marked in the list
      tree: [],
      loading: false,
      error: '',
      query: '',
      // Always a real row, so Tab and Enter always have something to commit.
      active: 0,
      _loaded: false,

      template: `
        <div class="relative" :class="inline && 'h-full'" @click.outside="inline || (open = false)">
          <!-- The trigger is a button, not an input: no keyboard, no iOS
               focus zoom. It shows the last committed pick, else the idle
               label. -->
          <button x-show="showTrigger" type="button" @click="toggle()" :aria-expanded="open"
                  class="btn btn-block h-auto min-h-10 justify-start gap-2 border-base-300 bg-base-100 py-1.5 font-normal hover:bg-base-200">
            <i class="ph shrink-0 opacity-60" :class="mode === 'dir' ? 'ph-crosshair-simple' : 'ph-hand-grabbing'"></i>
            <!-- A committed pick stacks: the repo on top, its @ref:dir under
                 it. One line could not hold all three on a phone, so the
                 branch and the folder were the parts that got truncated away,
                 which are exactly the parts a deposit is scoped by. A label
                 that is not a repo address (file mode, a bare path) has no
                 second part and renders as the single line it always was. -->
            <span x-show="label" class="flex min-w-0 flex-col items-start leading-tight">
              <span class="max-w-full truncate font-mono text-sm"
                    x-text="labelParts && labelParts.main"></span>
              <!-- The FOLDER holds its ground and the branch truncates: a
                   branch name is long and recognizable from its front, while
                   the folder is short and is the half that answers "where
                   does this land". Truncating the whole line dropped the
                   folder first, which is backwards. -->
              <span x-show="labelParts && (labelParts.ref || labelParts.dir)"
                    class="flex max-w-full items-baseline gap-0.5 font-mono text-xs opacity-60">
                <span class="truncate" x-text="labelParts && labelParts.ref"></span>
                <span class="shrink-0" x-text="labelParts && labelParts.dir"></span>
              </span>
            </span>
            <span x-show="!label" class="min-w-0 truncate font-mono text-sm opacity-50"
                  x-text="placeholder"></span>
            <!-- Two glyphs, not one rotated: Tailwind's browser build makes no
                 rule for a utility that only arrives by toggling a class. -->
            <i x-show="!open" class="ph ph-caret-down ml-auto shrink-0 opacity-40"></i>
            <i x-show="open" class="ph ph-caret-up ml-auto shrink-0 opacity-40"></i>
          </button>

          <section x-cloak x-show="open" x-menu.match="!inline && $root.querySelector('button')"
                   class="flex flex-col overflow-hidden rounded-box border border-base-300 bg-base-100"
                   :class="inline ? 'h-full' : 'fixed z-40 max-h-[50vh] shadow-xl'">
            <!-- Compact crumb row: a repo crumb shows its short name (full
                 name in the tooltip) so deep paths fit a phone width. Actions
                 bind to click, not pointerdown, so a touch that starts a
                 scroll never triggers them. -->
            <header class="flex min-h-8 pointer-coarse:min-h-9 shrink-0 items-center gap-0.5 border-b border-base-300 px-1">
              <button type="button" class="btn btn-ghost btn-xs btn-square pointer-coarse:size-9 shrink-0" :disabled="scope.length <= floor"
                      aria-label="Go up one level" @click="up()">
                <i class="ph ph-caret-left"></i>
              </button>
              <nav aria-label="Current path"
                   class="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button x-show="!floor" type="button" class="shrink-0 rounded px-1 py-0.5 pointer-coarse:min-h-8 text-sm hover:bg-base-200"
                        :class="!scope.length && 'bg-base-200 font-medium'" @click="jump(0)">Repos</button>
                <template x-for="(node, index) in scope" :key="index + ':' + node.name">
                  <span class="contents" x-show="index >= floor - 1">
                    <span x-show="index > floor - 1 || !floor" class="shrink-0 text-base-content/30 text-sm">/</span>
                    <button type="button" class="max-w-[9rem] truncate shrink-0 rounded px-1 py-0.5 pointer-coarse:min-h-8 font-mono text-sm hover:bg-base-200"
                            :class="index === scope.length - 1 && 'bg-base-200 font-medium'"
                            :data-title-tip="node.name" @click="jump(index + 1)"
                            x-text="node.kind === 'repo' ? node.name.split('/').pop() : node.name"></button>
                  </span>
                </template>
              </nav>
              <button x-show="mode === 'dir'" type="button" :disabled="!dirSpec()"
                      class="btn btn-primary btn-xs shrink-0 gap-1" @click="pickDir()">
                <i class="ph ph-check"></i>Here
              </button>
              <button x-show="!inline" type="button" class="btn btn-ghost btn-xs btn-square shrink-0"
                      aria-label="Close" @click="open = false">
                <i class="ph ph-x"></i>
              </button>
            </header>

            <!-- Inline, the tree is the list of the Files views' linked
                 swiper (file-browser.js), so it names its parts there
                 (data/ui-units/codebook.md, "Declaring a pattern in markup");
                 as a dropdown it is a control inside some other unit. -->
            <div x-ref="options" role="listbox" class="min-h-0 flex-1 overscroll-contain overflow-y-auto p-1"
                 :data-part="inline ? 'list' : null">
              <div x-show="loading" class="grid min-h-20 place-items-center">
                <span class="loading loading-dots loading-md opacity-30"></span>
              </div>
              <template x-for="(node, index) in (loading ? [] : matches())" :key="index + ':' + node.name">
                <!-- Inline, the band marks the file being read and nothing
                     else: a pointer passing over a row takes the hover tint and
                     leaves the cursor where the host put it. scroll-my-20 keeps
                     about two rows showing past the one scrolled to. -->
                <button type="button" role="option" :data-index="index" :aria-selected="inline ? !!picked && picked === pathOf(node) : active === index" :data-part="inline ? 'item' : null"
                        :data-title-tip="node.name"
                        class="flex w-full touch-manipulation items-center rounded-field text-left transition-colors scroll-my-20"
                        :class="[(!inline && active === index) || (picked && picked === pathOf(node)) ? 'bg-primary/10 text-primary' : 'hover:bg-base-200',
                                 dense ? 'min-h-8 gap-2 px-2 py-0.5' : 'min-h-10 gap-2.5 px-2.5 py-1.5']"
                        @mouseenter="inline || (active = index)" @click="choose(node)">
                  <i class="ph shrink-0" :class="[dense && 'text-sm',
                     node.kind === 'repo' ? 'ph-git-branch text-primary' : node.children ? 'ph-folder text-warning' : 'ph-file text-info']"></i>
                  <span class="min-w-0 flex-1 truncate font-mono" :class="dense ? 'text-sm' : 'text-base'"
                        x-text="node.name"></span>
                  <!-- The files under it at any depth. The count needs a loaded array; the caret only needs the
                       row to be enterable, which a repo is before it loads. -->
                  <span x-show="Array.isArray(node.children)" class="badge badge-ghost badge-xs shrink-0"
                        x-text="fileCount(node).toLocaleString('en-US')"></span>
                  <span x-show="node.kind === 'repo' || node.children"
                        class="shrink-0 text-base-content/30"><i class="ph ph-caret-right text-sm"></i></span>
                </button>
              </template>
              <div x-show="!loading && !matches().length"
                   class="grid min-h-20 place-items-center px-3 text-center text-base text-base-content/50">
                <span x-text="query ? ('Nothing here matches \u201c' + query + '\u201d.') : 'Empty.'"></span>
              </div>
            </div>
            <div x-show="scope[0]?.truncated" class="shrink-0 border-t border-base-300 px-3 py-1 text-sm">
              <i class="ph ph-warning text-warning mr-1"></i>Tree truncated by GitHub; deep paths may be missing.
            </div>
            <div :class="error ? '' : 'hidden'" class="shrink-0 border-t border-base-300 px-3 py-1 text-sm text-error"><span x-text="error"></span>
              <button type="button" class="link" @click="again()">Read again</button></div>
            <!-- Shown only when a host is driving from a field: with taps alone
                 there are no keys to advertise. -->
            <div x-show="query !== ''" class="shrink-0 border-t border-base-300 px-3 py-1 text-sm opacity-50">
              &uarr;&darr; navigate &middot; Tab or Enter select &middot; Esc close
            </div>
          </section>
        </div>`,

      init() {
        this.$root.__pathPicker = this;
        window.mountTemplate(this);
        if (this.inline) this.ensureTree();
      },

      get gh() {
        if (cfg.gh) {
          const g = typeof cfg.gh === 'function' ? cfg.gh() : cfg.gh;
          if (g) return g;
        }
        try { return Alpine.store('browser').gh; } catch (e) { return null; }
      },

      // Roots resolve lazily at first open, so sets that arrive after mount are
      // seen: config, quick links, or an awaited repo listing. A root node
      // starts with children === null, meaning "not loaded yet"; entering it
      // fills them in (see loadRepo).
      async ensureTree() {
        if (this._loaded || this.loading) return;
        const base = typeof cfg.base === 'function' ? cfg.base() : cfg.base;
        this.loading = true; this.error = '';
        let roots = [];
        try {
          roots = base?.repo ? [{ repo: base.repo, ref: base.ref || '' }]
            : (await (typeof cfg.roots === 'function' ? cfg.roots() : cfg.roots)) || [];
        } catch (e) { this.error = 'Could not list repositories: ' + (e.message || e); note(e, 'no repository is offered'); }
        this.loading = false;
        // Until there is a list, the next opening asks again.
        if (!this.gh || !roots.length) return;
        this._loaded = true;
        this.tree = roots.map(raw => {
          const r = typeof raw === 'string' ? { repo: raw, ref: '' } : raw;
          return {
            name: r.label || (r.repo + (r.ref ? '@' + r.ref : '')),
            kind: 'repo', repo: r.repo, ref: r.ref || '', children: null,
          };
        });
        if (base?.repo) await this.enterBase(String(base.dir || '').replace(/^\/+|\/+$/g, ''),
          String((typeof cfg.start === 'function' ? cfg.start() : cfg.start) || '').replace(/^\/+|\/+$/g, ''));
        else {
          const startRepo = typeof cfg.startRepo === 'function' ? cfg.startRepo() : cfg.startRepo;
          const node = this.tree.find(n => n.repo === startRepo);
          if (node) await this.choose(node);
        }
      },
      again() {
        this._loaded = false; this.scope = []; this.floor = 0;
        return this.ensureTree();
      },
      // Walk into the base: the repo, then each folder of `dir`. The floor is
      // where that walk ends, so the crumbs and "Up" treat it as the top. A
      // folder the tree does not have (renamed, or not on this ref) stops the
      // walk where it failed and says so, rather than showing the repo root as
      // though it were the folder.
      async enterBase(dir, start = '') {
        const repoNode = this.tree[0];
        if (!repoNode) return;
        await this.loadRepo(repoNode);
        const scope = [repoNode];
        // A tree that could not be read already says so; the folder walk
        // would only replace that reason with a wrong one.
        if (this.error) { this.scope = scope; this.floor = 1; return; }
        for (const name of dir ? dir.split('/') : []) {
          const next = (scope[scope.length - 1].children || []).find(n => n.children && n.name === name);
          if (!next) { this.error = 'No folder ' + dir + ' in ' + repoNode.repo + (repoNode.ref ? '@' + repoNode.ref : '') + '.'; break; }
          scope.push(next);
        }
        this.floor = scope.length;
        // Then on to the start folder, when it lies under the base; a start
        // outside it is ignored rather than allowed to lift the floor.
        const within = !dir || start === dir || start.startsWith(dir + '/');
        const rest = start && within ? start.slice(dir ? dir.length + 1 : 0) : '';
        for (const name of rest ? rest.split('/') : []) {
          const next = (scope[scope.length - 1].children || []).find(n => n.children && n.name === name);
          if (!next) break;
          scope.push(next);
        }
        this.scope = scope;
      },
      // A node's path inside its repo, for marking the picked file.
      pathOf(node) { return [...this.scope.slice(1).map(n => n.name), node.name].join('/'); },

      // One repo's tree, on entry. Failure leaves an empty repo rather than a
      // broken picker: the row above it still reads, and the panel says Empty.
      async loadRepo(node) {
        const base = this.gh;
        if (!base) { node.children = []; return; }
        this.loading = true;
        this.error = '';
        node.unread = false;
        try {
          // A root with no ref reads where the selection puts its repo.
          const at = node.ref || base.constructor.refFor?.(node.repo) || '';
          const inst = new base.constructor({ token: base.token, repo: node.repo, ...(at ? { ref: at } : {}) });
          const res = await job('files of ' + node.repo, () => inst.req('git/trees/' + encodeURIComponent(at || 'HEAD') + '?recursive=1'));
          node.truncated = !!res.truncated;
          node.children = this.buildTree(res.tree || []);
        } catch (e) {
          node.children = [];
          node.unread = true;
          this.error = 'Could not read ' + node.repo + ': ' + (e.message || e);
          note(e, 'the files of ' + node.repo + ' are not listed');
        }
        this.loading = false;
      },

      buildTree(flat) {
        const root = [];
        const dirs = new Map([['', root]]);
        const ensureDir = key => {
          if (dirs.has(key)) return dirs.get(key);
          const cut = key.lastIndexOf('/');
          const parent = cut === -1 ? '' : key.slice(0, cut);
          const name = cut === -1 ? key : key.slice(cut + 1);
          const siblings = ensureDir(parent);
          let node = siblings.find(n => n.children && n.name === name);
          if (!node) { node = { name, kind: 'folder', children: [] }; siblings.push(node); }
          dirs.set(key, node.children);
          return node.children;
        };
        for (const e of flat) {
          if (!e || !e.path) continue;
          if (e.type === 'tree') { ensureDir(e.path); continue; }
          if (e.type === 'blob') {
            const cut = e.path.lastIndexOf('/');
            const parent = cut === -1 ? '' : e.path.slice(0, cut);
            const name = cut === -1 ? e.path : e.path.slice(cut + 1);
            ensureDir(parent).push({ name, kind: 'file' });
          }
        }
        const sort = nodes => {
          nodes.sort((a, b) =>
            (a.children ? 0 : 1) - (b.children ? 0 : 1) ||
            a.name.localeCompare(b.name));
          nodes.forEach(n => n.children && sort(n.children));
          return nodes;
        };
        return sort(root);
      },

      toggle() {
        this.open = !this.open;
        if (this.open) this.ensureTree();
        else this.setQuery('');
      },

      fileCount(node) { return (node.children || []).reduce((n, c) => n + (c.children ? this.fileCount(c) : 1), 0); },
      children() {
        if (!this.scope.length) return this.tree;
        return this.scope[this.scope.length - 1].children || [];
      },

      // The current level, filtered and ranked. Same scoring as mention:
      // exact, then prefix, then substring, containers before leaves, original
      // order breaking ties. An unranked substring match is what makes typing a
      // filename work without knowing where it sits in the list.
      matches() {
        const query = this.query.trim().toLocaleLowerCase();
        return this.children()
          .map((node, order) => {
            const name = node.name.toLocaleLowerCase();
            const score =
              !query ? 0 :
              name === query ? 0 :
              name.startsWith(query) ? 1 :
              name.includes(query) ? 2 : 99;
            return { node, order, score, container: node.children || node.kind === 'repo' ? 0 : 1 };
          })
          .filter(item => item.score < 99)
          .sort((a, b) => a.score - b.score || a.container - b.container || a.order - b.order)
          .map(item => item.node);
      },

      // ── host-driven filtering ───────────────────────────────────────────
      // The component keeps no input of its own; a host with a field pushes
      // keystrokes in here. Any query change puts the active row back at the
      // top, so the highlighted row is always the best current match.
      setQuery(text) {
        const next = String(text == null ? '' : text);
        if (next === this.query) return;
        this.query = next;
        this.active = 0;
        this.resetScroll();
      },

      move(delta) {
        const n = this.matches().length;
        if (!n) { this.active = 0; return; }
        this.active = ((this.active + delta) % n + n) % n;
        this.scrollActiveIntoView();
      },

      commitActive() {
        const node = this.matches()[this.active];
        if (!node) return false;
        this.choose(node);
        return true;
      },

      scrollActiveIntoView() {
        const box = this.$refs.options;
        const row = box && box.querySelector('[data-index="' + this.active + '"]');
        if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
      },

      // The committed label, split for the two-line trigger: the repo, and
      // everything that scopes it. Regex rather than RepoAddress.parse because
      // this must also survive a label that is NOT an address (file mode
      // commits a bare path), which the parser rejects and the trigger still
      // has to render.
      get labelParts() {
        const s = String(this.label || '');
        if (!s) return null;
        const m = /^([\w.-]+\/[\w.-]+)(@[^:]+)?(:.*)?$/.exec(s);
        if (!m) return { main: s, ref: '', dir: '' };
        return { main: m[1], ref: m[2] || '', dir: m[3] || '' };
      },

      // The current scope as a destination: null until a repo is entered.
      dirSpec() {
        const head = this.scope[0];
        if (!head || head.kind !== 'repo') return null;
        const dir = this.scope.slice(1).map(n => n.name).join('/');
        return { repo: head.repo, ref: head.ref || '', dir,
                 spec: head.repo + (head.ref ? '@' + head.ref : '') + (dir ? ':' + dir : '') };
      },

      async choose(node) {
        // A second press while a repo is being read would enter it twice.
        if (!node || this.loading) return;
        // Read before the await below: $root is found from the row that was
        // tapped, and loading a repo redraws the rows.
        const root = this.$root, scope = this.scope;
        // An unentered repo loads here. Nothing is awaited for a node that is
        // already loaded, so descent stays synchronous in the common case.
        // A repo that could not be read is read again, and entering one clears
        // the last repo's failure, whether or not this one needs a load.
        if (node.kind === 'repo') this.error = '';
        if (node.kind === 'repo' && (node.unread || !Array.isArray(node.children))) await this.loadRepo(node);
        if (this.scope !== scope) return;   // the reader went elsewhere meanwhile
        if (node.children) {
          this.scope = [...this.scope, node];
          // A new level starts unfiltered, with the top row active. The event
          // lets a host reset its own field to match.
          this.query = '';
          this.active = 0;
          this.resetScroll();
          root?.dispatchEvent(new CustomEvent('path-descend', {
            bubbles: true, detail: { scope: this.scope.map(n => n.name) },
          }));
          return;
        }
        if (this.mode === 'dir') {
          // A file names its folder: the current scope is the destination.
          this.pickDir();
          return;
        }
        // File mode: emit the pick, stay open in place for the next grab.
        const head = this.scope[0];
        if (!head || head.kind !== 'repo') return;
        const detail = { repo: head.repo, ref: head.ref || '', path: [...this.scope.slice(1), node].map(n => n.name).join('/') };
        this.label = detail.path;
        this.picked = detail.path;
        this.$root.dispatchEvent(new CustomEvent('path-pick', { bubbles: true, detail }));
      },

      pickDir() {
        const d = this.dirSpec();
        if (!d) return;
        this.label = d.spec;
        this.$root.dispatchEvent(new CustomEvent('path-pick', { bubbles: true, detail: d }));
        this.open = false;
      },

      // Walking back up is a level change like descending, so the filter and the
      // active row reset with it. Otherwise a query typed three folders down
      // silently keeps filtering the level you just returned to.
      jump(depth) {
        this.scope = this.scope.slice(0, Math.max(depth, this.floor));
        if (!this.scope.length) this.error = '';
        this.query = '';
        this.active = 0;
        this.resetScroll();
      },
      up() { this.jump(Math.max(this.floor, this.scope.length - 1)); },

      resetScroll() {
        this.$nextTick(() => { if (this.$refs.options) this.$refs.options.scrollTop = 0; });
      }
    };
  });
};
if (window.Alpine && window.Alpine.data) registerPathPicker();
else document.addEventListener('alpine:init', registerPathPicker);
