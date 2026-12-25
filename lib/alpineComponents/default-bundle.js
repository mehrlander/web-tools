// The Docs view's Default tab (?view=docs&tab=default): the portable default
// skill as one bundle. A list of its parts, each with its role, its source of
// truth and the hooks that deliver it, beside the selected part rendered by
// the shared reader (alpineComponents/viewer.js). `item` in the address names
// the selected path; the shell stamps it (app/index.html, docsDefaultItem).
//
// window.DefaultBundle is the bundle as data, read by this tab and by the Docs
// list's "loaded by default" mark (docs-held.js). node/test/default-bundle.test.mjs
// holds PARTS to skills/default/ and the plugin-copies rule to COPIES.
(function () {
  const HUB = 'mehrlander/web-tools';
  const HOOKS = {
    'invoke-default': { path: 'skills/hooks/invoke-default.sh', when: 'SessionStart: startup and compaction' },
    'default-files-hint': { path: 'skills/hooks/default-files-hint.py', when: 'UserPromptSubmit: a file changed since the last load' },
    'session-detail-caption': { path: 'skills/hooks/session-detail-caption.py', when: 'imports cite_kinds.py to link the caption' },
    'inquiry-pending': { path: 'skills/hooks/inquiry-pending.py', when: 'imports cite_kinds.py to link an inquiry' },
  };
  // In load order. `copyOf` names the original a byte copy is written from
  // (docs/commit-rules.csv, rule plugin-copies); `skill` marks a part that is
  // a skill of its own, loaded by path.
  const PARTS = [
    { path: 'skills/default/SKILL.md', icon: 'ph-rocket-launch', role: 'Loader: the four reads',
      hooks: ['invoke-default', 'default-files-hint'] },
    { path: 'skills/default/CONVERSATION.md', icon: 'ph-chats-circle', role: 'How a reply reaches the reader',
      copyOf: 'docs/CONVERSATION.md', hooks: ['invoke-default', 'default-files-hint'] },
    { path: 'skills/default/QUALIFIED-WRITING.md', icon: 'ph-pen-nib', role: 'The prose of every document, commit, PR body and reply',
      copyOf: 'docs/QUALIFIED-WRITING.md', hooks: ['invoke-default', 'default-files-hint'] },
    { path: 'skills/documentation/SKILL.md', icon: 'ph-book-open-text', role: 'Every edit to documentation',
      skill: 'documentation', hooks: ['invoke-default', 'default-files-hint'] },
    { path: 'skills/default/WORKING-MANDATE.md', icon: 'ph-gavel', role: 'What a session decides itself and what it brings to the owner',
      copyOf: 'docs/WORKING-MANDATE.md', hooks: ['invoke-default', 'default-files-hint'] },
    { path: 'skills/default/cite-kinds.csv', icon: 'ph-link-simple', role: 'Citation kinds: glyph, id forms, URL template',
      hooks: ['default-files-hint', 'session-detail-caption', 'inquiry-pending'] },
    { path: 'skills/default/cite_kinds.py', icon: 'ph-file-py', role: 'Reads cite-kinds.csv for python/cite.py and the hooks',
      hooks: ['default-files-hint', 'session-detail-caption', 'inquiry-pending'] },
  ];
  const COPIES = PARTS.filter((p) => p.copyOf);
  const ORIGINALS = new Set(COPIES.map((p) => p.copyOf));
  window.DefaultBundle = {
    HUB, HOOKS, PARTS, COPIES,
    // Whether a document is an original the default skill ships a copy of.
    isOriginal: (repo, path) => repo === HUB && ORIGINALS.has(path),
    copyOf: (path) => COPIES.find((p) => p.copyOf === path) || null,
  };

  document.addEventListener('alpine:init', () => Alpine.data('defaultBundle', () => ({
    description: 'Docs view, Default tab: the portable default skill as one bundle, each part with its role, its source of truth and the hooks that deliver it, the selected part rendered beside the list.',
    B: window.DefaultBundle,
    sel: '',
    err: '',
    get ref() {
      try { return window.GH?.refFor?.(HUB) || 'main'; } catch { return 'main'; }
    },
    blob(path) { return window.RepoAddress?.github?.blob?.(HUB, this.ref, path) || ''; },
    get tree() { return window.RepoAddress?.github?.tree?.(HUB, this.ref, 'skills/default') || ''; },
    hookOf(k) { return this.B.HOOKS[k]; },
    partOf(path) { return this.B.PARTS.find((p) => p.path === path) || null; },
    template: `
      <div class="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start" data-default-bundle>
        <div class="flex min-w-0 flex-col" role="list" aria-label="The default skill's parts">
          <div class="flex items-center gap-2 pb-2">
            <code class="text-base text-primary/80">/portable:default</code>
            <span class="flex-1"></span>
            <a :href="tree" target="_blank" rel="noopener"
               class="cursor-pointer text-lg text-base-content/50 hover:text-primary" aria-label="skills/default on GitHub"
               data-title-tip="skills/default on GitHub"><i class="ph ph-github-logo"></i></a>
          </div>
          <template x-for="p in B.PARTS" :key="p.path">
            <div role="listitem" class="flex min-w-0 cursor-pointer flex-col gap-1 rounded-sm border-b border-base-200 px-2 py-2"
                 :class="sel === p.path ? 'bg-primary/10' : 'hover:bg-base-200/50'" :aria-current="sel === p.path ? 'true' : null"
                 :data-default-part="p.path" @click="pick(p.path)">
              <div class="flex min-w-0 items-center gap-2">
                <i class="ph text-lg text-base-content/60" :class="p.icon" aria-hidden="true"></i>
                <span class="min-w-0 truncate font-mono text-base" x-text="p.path.replace(/^skills\\//, '')" :data-title-tip="p.path"></span>
                <span class="flex-1"></span>
                <template x-if="p.copyOf">
                  <button type="button" class="badge badge-sm badge-ghost cursor-pointer gap-1 hover:text-primary" data-default-source="copy"
                          @click.stop="pick(p.copyOf)" :data-title-tip="'Byte copy of ' + p.copyOf + ', written by commit rule plugin-copies; open the original'">
                    <i class="ph ph-copy"></i>copy</button>
                </template>
                <template x-if="p.skill">
                  <span class="badge badge-sm badge-ghost gap-1" data-default-source="skill"
                        :data-title-tip="'A separate skill, ' + p.skill + ', loaded by path'"><i class="ph ph-sparkle"></i>skill</span>
                </template>
                <template x-if="!p.copyOf && !p.skill">
                  <span class="badge badge-sm badge-success badge-soft gap-1" data-default-source="original"
                        data-title-tip="The original: edit it here"><i class="ph ph-seal-check"></i>original</span>
                </template>
              </div>
              <span class="pl-7 text-sm text-base-content/70" x-text="p.role"></span>
              <div class="flex flex-wrap items-center gap-1.5 pl-7">
                <template x-if="p.copyOf">
                  <button type="button" class="cursor-pointer font-mono text-sm text-base-content/70 hover:text-primary" @click.stop="pick(p.copyOf)"
                          x-text="'← ' + p.copyOf" data-title-tip="The source of truth"></button>
                </template>
                <template x-for="h in p.hooks" :key="h">
                  <button type="button" class="badge badge-sm badge-outline cursor-pointer gap-1 hover:text-primary" @click.stop="pick(hookOf(h).path)"
                          :data-default-hook="h" :data-title-tip="hookOf(h).when"><i class="ph ph-plugs-connected"></i><span x-text="h"></span></button>
                </template>
              </div>
            </div>
          </template>
        </div>
        <div class="flex min-w-0 flex-col gap-2 lg:sticky lg:top-2" data-held-edits-host>
          <div class="flex min-w-0 items-center gap-2">
            <span class="min-w-0 truncate font-mono text-base" x-text="sel" data-default-open></span>
            <template x-if="partOf(sel)?.copyOf">
              <span class="badge badge-sm badge-ghost gap-1"><i class="ph ph-copy"></i>copy</span>
            </template>
            <template x-if="B.copyOf(sel)">
              <span class="badge badge-sm badge-success badge-soft gap-1" :data-title-tip="'Copied to ' + B.copyOf(sel).path"><i class="ph ph-seal-check"></i>original</span>
            </template>
            <span class="flex-1"></span>
            <span class="contents" data-held-edits-slot></span>
            <a :href="blob(sel)" target="_blank" rel="noopener" class="cursor-pointer text-lg text-base-content/50 hover:text-primary"
               aria-label="Open on GitHub" data-title-tip="Open on GitHub"><i class="ph ph-github-logo"></i></a>
          </div>
          <p x-show="err" class="text-base text-error" x-text="err"></p>
          <div x-ref="reader" class="min-w-0" data-default-reader></div>
        </div>
      </div>`,
    init() {
      const box = document.createElement('div');
      box.innerHTML = this.template;
      this.$el.replaceChildren(box.firstElementChild);
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el.firstElementChild); });
      const want = window.__app?.docsDefaultItem || '';
      this.$nextTick(() => this.pick(want || this.B.PARTS[0].path, true));
      // Back and forward: the shell rewrites docsDefaultItem from the address.
      this.$watch(() => window.__app?.docsDefaultItem, (v) => { if (v && v !== this.sel) this.pick(v, true); });
    },
    async pick(path, quiet = false) {
      if (!path) return;
      this.sel = path;
      this.err = '';
      if (!quiet && window.__app) { window.__app.docsDefaultItem = path === this.B.PARTS[0].path ? '' : path; window.__app.syncUrl?.(); }
      const box = this.$refs.reader || this.$el.querySelector('[data-default-reader]');
      if (!box) return;
      this.$el.querySelector('[data-held-edits-slot]')?.replaceChildren();
      box.innerHTML = '<span class="loading loading-dots loading-sm opacity-30"></span>';
      try {
        const out = await window.SourcePeek.read(HUB + '@' + this.ref + ':' + path);
        if (out.err) throw new Error(out.err);
        if (this.sel !== path || !box.isConnected) return;
        const view = document.createElement('div');
        view.className = 'min-w-0';
        view.setAttribute('x-data', "viewer({ bindStore: false, identify: false, flush: true, defaultMode: (f) => window.ViewRegistry.READ_MODE(f) })");
        box.replaceChildren(view);
        window.Alpine.initTree(view);
        queueMicrotask(() => { if (view.isConnected) view.__viewer?.show(path, out.text || '', { repo: HUB, ref: this.ref }); });
      } catch (e) {
        if (this.sel === path) { box.replaceChildren(); this.err = 'Could not read ' + path + ': ' + (e?.message || e); }
      }
    },
  })));
})();
