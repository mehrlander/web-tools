// The Context view's Default tab (?view=docs&tab=default): the portable default
// skill as one bundle. A list of its parts, each with its role, its source of
// truth and the hooks that deliver it, beside the selected part rendered by
// the shared reader (alpineComponents/viewer.js). `item` in the address names
// the selected path; the shell stamps it (app/index.html, docsDefaultItem).
//
// window.DefaultBundle is the bundle as data, read by this tab and by the Docs
// tab's "loaded by default" mark (docs-held.js). node/test/default-bundle.test.mjs
// holds PARTS to skills/default/ and the plugin-copies rule to COPIES.
(function () {
  const HUB = 'mehrlander/web-tools';
  // `does` is the hook's relation to a part: it tells a session to load the
  // part, watches the part for changes, or imports it as code.
  const DOES = { load: 'ph-rocket-launch', watch: 'ph-eye', import: 'ph-plugs-connected' };
  const HOOKS = {
    'invoke-default': { does: 'load', path: 'skills/hooks/invoke-default.sh', when: 'SessionStart: startup and compaction' },
    'default-files-hint': { does: 'watch', path: 'skills/hooks/default-files-hint.py', when: 'UserPromptSubmit: a file changed since the last load' },
    'session-detail-caption': { does: 'import', path: 'skills/hooks/session-detail-caption.py', when: 'imports cite_kinds.py to link the caption' },
    'inquiry-pending': { does: 'import', path: 'skills/hooks/inquiry-pending.py', when: 'imports cite_kinds.py to link an inquiry' },
    'cite.py': { does: 'import', path: 'python/cite.py', when: 'imports cite_kinds.py to print a citation' },
    'user-call.py': { does: 'import', path: 'skills/user-calls/user-call.py', when: 'imports cite_kinds.py to link a user call' },
  };
  // The hook that watches the whole bundle, drawn once beside its name.
  const WATCH = 'default-files-hint';
  // In load order. `copyOf` names the original a byte copy is written from
  // (docs/commit-rules.csv, rule plugin-copies), under the same file name;
  // `under` marks a part another one reads, which the list hangs from it;
  // `hooks` are the hooks and scripts that load or import this part itself.
  const PARTS = [
    { path: 'skills/default/SKILL.md', icon: 'ph-sparkle', role: '', hooks: ['invoke-default'] },
    { path: 'skills/default/CONVERSATION.md', icon: 'ph-chats-circle', role: 'Governs replies',
      under: true, copyOf: 'docs/CONVERSATION.md', hooks: [] },
    { path: 'skills/default/QUALIFIED-WRITING.md', icon: 'ph-pen-nib', role: 'Governs all prose',
      under: true, copyOf: 'docs/QUALIFIED-WRITING.md', hooks: [] },
    { path: 'skills/documentation/SKILL.md', icon: 'ph-book-open-text', role: 'Governs documentation edits',
      under: true, hooks: [] },
    { path: 'skills/default/WORKING-MANDATE.md', icon: 'ph-gavel', role: 'Governs decisions',
      under: true, copyOf: 'docs/WORKING-MANDATE.md', hooks: [] },
    { path: 'skills/default/cite-kinds.csv', icon: 'ph-link-simple', role: 'Citation kinds: glyph, id forms, URL template', hooks: [] },
    { path: 'skills/default/cite_kinds.py', icon: 'ph-file-py', role: '',
      under: true, hooks: ['cite.py', 'session-detail-caption', 'inquiry-pending', 'user-call.py'] },
  ];
  const COPIES = PARTS.filter((p) => p.copyOf);
  const ORIGINALS = new Set(COPIES.map((p) => p.copyOf));
  window.DefaultBundle = {
    HUB, HOOKS, DOES, WATCH, PARTS, COPIES,
    // Whether a document is an original the default skill ships a copy of.
    isOriginal: (repo, path) => repo === HUB && ORIGINALS.has(path),
    copyOf: (path) => COPIES.find((p) => p.copyOf === path) || null,
  };

  document.addEventListener('alpine:init', () => Alpine.data('defaultBundle', () => {
  let root = null;   // `this.$el` in a method is the row that was tapped
  return {
    description: 'Context view, Default tab: the portable default skill as one bundle, each part with its role, its source of truth and the hooks that deliver it, the selected part rendered beside the list.',
    B: window.DefaultBundle,
    sel: '',
    held: {},   // an original's path -> the id of the hold with edits to it
    get ref() {
      try { return window.GH?.refFor?.(HUB) || 'main'; } catch { return 'main'; }
    },
    blob(path) { return window.RepoAddress?.github?.blob?.(HUB, this.ref, path) || ''; },
    get tree() { return window.RepoAddress?.github?.tree?.(HUB, this.ref, 'skills/default') || ''; },
    hookOf(k) { return this.B.HOOKS[k]; },
    partOf(path) { return this.B.PARTS.find((p) => p.path === path) || null; },
    // A row stays marked while its original is open.
    isOn(p) { return this.sel === p.path || (!!p.copyOf && this.sel === p.copyOf); },
    heldOn(p) { return this.held[p.copyOf || p.path] || ''; },
    first(i) { const P = this.B.PARTS; return i > 0 && !P[i].under && !!P[i - 1].under; },
    folderOf: (path) => path.slice(0, path.lastIndexOf('/') + 1),
    template: `
      <div class="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start" data-default-bundle>
        <div class="flex min-w-0 flex-col" role="list" aria-label="The default skill's parts">
          <div class="flex items-center gap-2 pb-2">
            <code class="text-base">/portable:default</code>
            <button type="button" class="badge badge-sm badge-ghost cursor-pointer gap-1 hover:text-primary" @click="pick(hookOf(B.WATCH).path)"
                    :data-default-hook="B.WATCH" :data-title-tip="hookOf(B.WATCH).when"><i class="ph" :class="B.DOES.watch"></i><span x-text="B.WATCH"></span></button>
            <span class="flex-1"></span>
            <a :href="tree" target="_blank" rel="noopener"
               class="cursor-pointer text-lg text-base-content/50 hover:text-primary" aria-label="skills/default on GitHub"
               data-title-tip="skills/default on GitHub"><i class="ph ph-github-logo"></i></a>
          </div>
          <!-- A part another one reads hangs from it on a rail: the four
               files SKILL.md names, and the script that reads the CSV. -->
          <template x-for="(p, i) in B.PARTS" :key="p.path">
            <div data-shown="content" role="listitem" class="flex min-w-0 cursor-pointer flex-col gap-1 border-b border-base-200 px-2 py-2"
                 :class="[isOn(p) ? 'bg-primary/10' : 'hover:bg-base-200/50', p.under ? 'ml-4 border-l-2 border-l-base-300 pl-4' : 'rounded-sm', first(i) && 'mt-6']" :aria-current="isOn(p) ? 'true' : null"
                 :data-default-part="p.path" @click="pick(p.path)">
              <div class="flex min-w-0 items-center gap-2">
                <i class="ph text-lg text-base-content/60" :class="p.icon" aria-hidden="true"></i>
                <span class="min-w-0 truncate font-mono text-base" x-text="p.path.replace(/^skills\\//, '')" :data-title-tip="p.path"></span>
                <span class="flex-1"></span>
                <button type="button" x-show="heldOn(p)" @click.stop="window.__app?.goProps?.({ item: heldOn(p) })" data-default-held
                        class="cursor-pointer text-base-content/50 hover:text-primary" data-title-tip="Open its held edit in Props" aria-label="Open its held edit in Props"><i class="ph ph-pencil-line text-base"></i></button>
              </div>
              <div class="flex min-w-0 items-center gap-2 pl-7 text-sm text-base-content/70" x-show="p.role || p.copyOf">
                <span class="min-w-0" x-text="p.role"></span>
                <span class="flex-1"></span>
                <template x-if="p.copyOf">
                  <button type="button" class="shrink-0 cursor-pointer font-mono hover:text-primary" data-default-source="copy"
                          :class="sel === p.copyOf && 'text-base-content font-medium'" @click.stop="pick(p.copyOf)" :aria-label="'Open the original, ' + p.copyOf"
                          x-text="'← ' + folderOf(p.copyOf)" :data-title-tip="'Edit ' + p.copyOf + ': commit rule plugin-copies writes ' + p.path + ' from it'"></button>
                </template>
              </div>
              <div class="flex flex-wrap items-center gap-1.5 pl-7" x-show="p.hooks.length">
                <template x-for="h in p.hooks" :key="h">
                  <button type="button" class="badge badge-sm badge-ghost cursor-pointer gap-1 hover:text-primary" @click.stop="pick(hookOf(h).path)"
                          :data-default-hook="h" :data-title-tip="hookOf(h).when"><i class="ph" :class="B.DOES[hookOf(h).does]"></i><span x-text="h"></span></button>
                </template>
              </div>
            </div>
          </template>
        </div>
        <div class="flex min-w-0 flex-col gap-2 max-lg:hidden lg:sticky lg:top-2" data-held-edits-host>
          <div class="flex min-w-0 items-center gap-2">
            <span class="min-w-0 truncate font-mono text-base" x-text="sel" data-default-open></span>
            <template x-if="B.copyOf(sel)">
              <span class="shrink-0 font-mono text-sm text-base-content/60" x-text="'→ ' + B.copyOf(sel).path"></span>
            </template>
            <span class="flex-1"></span>
            <span class="contents" data-held-edits-slot></span>
            <a :href="blob(sel)" target="_blank" rel="noopener" class="cursor-pointer text-lg text-base-content/50 hover:text-primary"
               aria-label="Open on GitHub" data-title-tip="Open on GitHub"><i class="ph ph-github-logo"></i></a>
          </div>
          <div class="min-w-0" data-default-reader></div>
        </div>
      </div>`,
    init() {
      window.mountTemplate(this);
      root = this.$el;
      const want = window.__app?.docsDefaultItem || '';
      this.$nextTick(() => this.pick(want || this.B.PARTS[0].path, true));
      // Back and forward: the shell rewrites docsDefaultItem from the address,
      // and an address that names none is the first part's.
      this.$watch(() => window.__app?.docsDefaultItem, (v) => { const to = v || this.B.PARTS[0].path; if (to !== this.sel) this.pick(to, true); });
      this.readHeld();
    },
    async readHeld() {
      if (!window.TOKEN) return;
      try {
        if (!window.DocReleases) await window.gh?.load?.('kits/doc-releases.js');
        const out = {};
        for (const c of await window.DocReleases.list({ token: window.TOKEN })) {
          const f = c.kind === 'documentation' && (c.open || c.undecided?.length) && window.RepoAddress?.parse?.(String(c.file || ''));
          if (f && f.repo === HUB && !out[f.path]) out[f.path] = c.id;
        }
        this.held = out;
      } catch (e) { window.__note?.(e, { where: 'alpineComponents/default-bundle.js', why: 'No part is marked as holding an edit' }); }
    },
    // Below lg there is no reader beside the list, so a tap opens the file in
    // the swipe deck, over the parts, and closing it returns to the row.
    async openDeck(path) {
      if (!window.swipeDeck) await window.gh?.load?.('kits/swipe-deck.js');
      const at = this.B.PARTS.findIndex((p) => p.path === path);
      const paths = at < 0 ? [path] : this.B.PARTS.map((p) => p.path);
      const label = (i) => ({ title: paths[i].replace(/^skills\//, ''), subtitle: this.partOf(paths[i])?.role || '' });
      let deck = null;
      const name = (i) => { deck?.setTitle?.(label(i).title); deck?.setLink?.({ href: this.blob(paths[i]), title: 'Open on GitHub', icon: 'ph-github-logo' }); };
      deck = window.swipeDeck.open({ count: paths.length, start: Math.max(at, 0), title: label(Math.max(at, 0)).title, icon: 'ph-package',
        link: { href: this.blob(path), title: 'Open on GitHub', icon: 'ph-github-logo' }, index: label,
        innerClass: 'w-full', render: (i, slide) => { this.fill(slide, paths[i]); },
        onSlide: (i) => { name(i); if (at >= 0) this.sel = paths[i]; } });
    },
    async pick(path, quiet = false) {
      if (!path) return;
      this.sel = path;
      if (!quiet && window.__app) { window.__app.docsDefaultItem = path === this.B.PARTS[0].path ? '' : path; window.__app.syncUrl?.(); }
      if (window.matchMedia?.('(max-width: 1023px)').matches) return quiet ? null : this.openDeck(path);
      const box = root.querySelector('[data-default-reader]');
      if (!box) return;
      root.querySelector('[data-held-edits-slot]')?.replaceChildren();
      return this.fill(box, path, () => this.sel === path);
    },
    async fill(box, path, live = () => true) {
      box.innerHTML = '<span class="loading loading-dots loading-sm opacity-30"></span>';
      try {
        const read = () => window.SourcePeek.read(HUB + '@' + this.ref + ':' + path);
        const out = await window.GH.job('Default bundle: ' + path.split('/').pop(), read);
        if (out.err) throw new Error(out.err);
        if (!live() || !box.isConnected) return;
        const view = document.createElement('div');
        view.className = 'min-w-0';
        view.setAttribute('x-data', "viewer({ bindStore: false, identify: false, flush: true, defaultMode: (f) => window.ViewRegistry.READ_MODE(f) })");
        box.replaceChildren(view);
        window.Alpine.initTree(view);
        queueMicrotask(() => { if (view.isConnected) view.__viewer?.show(path, out.text || '', { repo: HUB, ref: this.ref }); });
      } catch (e) {
        if (!live()) return;
        const p = document.createElement('p');
        p.className = 'text-base text-error';
        p.textContent = 'Could not read ' + path + ': ' + (e?.message || e);
        box.replaceChildren(p);
      }
    },
  };
  }));
})();
