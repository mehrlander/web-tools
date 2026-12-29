// alpineComponents/personas.js: every persona, and one persona as a page, at
// ?view=personas&persona=<name>.
//
// A persona is a named character a session or a subagent takes on, or whose voice or
// method it borrows. The list has four groups: the cabinet, the writing voices, the
// analysis lenses and the subagents. A cabinet member has a folder of its own in
// web-tools-private, personas/<name>/, and opens as a page with a tab for each file
// there and one for its resources. Any other persona opens on its one document.
//
// The records are read in kits/personas.js (window.Personas), and the shell owns the
// address (personaName, personaTab and goPersona in app/index.html), so a persona or
// a tab opened is a history entry.
document.addEventListener('alpine:init', function() {
  const WHERE = 'alpineComponents/personas.js';
  Alpine.data('personas', function() {
    return {
      description: 'Personas view: the cabinet, the writing voices, the analysis lenses and the subagents, and a page for each with its role, resources, memory or sheet',
      groups: [], loading: false, err: '', left: '', shown: '',

      template: `
        <div class="h-full" data-shown="list">
          <template x-if="!hasToken()"><p class="p-6 text-base text-base-content/60">Save a GitHub token to read the personas: they are in a private repository.</p></template>
          <template x-if="hasToken() && !name">
            <section class="h-full overflow-y-auto px-4 sm:px-6 pb-8" data-at="personas-list">
              <header class="flex items-center gap-3 py-3" data-part="title">
                <h1 class="text-xl font-bold">Personas</h1>
                <span class="text-base-content/60 tabular-nums" x-show="groups.length" x-text="groups.reduce((n, g) => n + g.rows.length, 0)"></span>
                <button type="button" @click="load('refresh')" :disabled="loading" class="btn btn-ghost btn-sm btn-square ml-auto" aria-label="Read again" data-title-tip="Read again"><i class="ph ph-arrows-clockwise text-lg"></i></button>
              </header>
              <p x-show="err" class="text-base text-error break-words" x-text="err"></p>
              <p x-show="left" class="text-base text-error break-words" x-text="left"></p>
              <p x-show="loading && !groups.length" class="text-base text-base-content/60">Loading…</p>
              <div class="flex flex-col gap-6">
                <template x-for="g in groups" :key="g.key">
                  <section :data-at="'personas-' + g.key" :data-persona-group="g.key">
                    <h2 class="flex items-center gap-2 pb-2 text-base font-semibold"><i class="ph text-lg text-base-content/60" :class="g.icon"></i><span x-text="g.label"></span><span class="font-normal tabular-nums text-base-content/60" x-text="g.rows.length"></span></h2>
                    <div class="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      <template x-for="p in g.rows" :key="p.name">
                        <button type="button" @click="open(p)" :data-persona-row="p.name" data-part="item"
                                class="flex min-w-0 items-start gap-3 rounded-lg p-3 text-left hover:bg-base-200" :class="p.member ? 'bg-base-200/60' : ''">
                          <span x-show="p.emoji" class="shrink-0 text-2xl leading-7" x-text="p.emoji"></span>
                          <img x-show="p.icon" :src="p.icon" alt="" class="size-7 shrink-0">
                          <span class="min-w-0 flex-1">
                            <span class="flex flex-wrap items-baseline gap-x-2"><span class="text-base font-semibold" x-text="p.label"></span><span class="text-sm text-base-content/60" x-text="p.under"></span></span>
                            <span class="block break-words text-sm text-base-content/70" x-text="p.line"></span>
                          </span>
                        </button>
                      </template>
                    </div>
                  </section>
                </template>
              </div>
            </section>
          </template>
          <template x-if="hasToken() && name">
            <section class="flex h-full min-h-0 flex-col" data-at="persona-page" :data-persona="name">
              <header class="shrink-0 px-4 sm:px-6 pt-3">
                <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div class="flex min-w-0 items-center gap-2.5" data-part="title">
                    <button type="button" @click="open(null)" class="btn btn-ghost btn-sm btn-square" aria-label="All personas" data-title-tip="All personas"><i class="ph ph-arrow-left text-lg"></i></button>
                    <span x-show="p?.emoji" class="text-2xl" x-text="p?.emoji"></span>
                    <img x-show="p?.icon" :src="p?.icon || ''" alt="" class="size-7">
                    <h1 class="truncate text-xl font-bold" x-text="p?.label || name"></h1>
                  </div>
                  <div x-show="tabs.length > 1" class="scroll-strip inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg bg-base-200/60 p-0.5 [scrollbar-width:none]" role="tablist" aria-label="Persona" data-slot="frame:tabs">
                    <template x-for="t in tabs" :key="t.k">
                      <button type="button" role="tab" @click="setTab(t.k)" :aria-selected="tab === t.k" :data-persona-tab="t.k"
                              class="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-sm font-medium"
                              :class="tab === t.k ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"><i class="ph hidden text-base sm:inline" :class="t.i"></i><span x-text="t.n"></span></button>
                    </template>
                  </div>
                </div>
                <div x-show="p?.member" class="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 text-sm text-base-content/70" data-at="persona-facts">
                  <span x-show="p?.motto" class="italic" x-text="p?.motto"></span>
                  <span x-show="p?.figure" x-text="'Named for ' + (p?.figure || '').replace(/\\.$/, '')"></span>
                  <template x-for="g in p?.programs || []" :key="g.name">
                    <button type="button" @click="openProgram(g.name)" class="inline-flex items-center gap-1 py-1 hover:text-primary" :data-persona-program="g.name"><span x-text="g.emoji"></span><span x-text="g.label"></span></button>
                  </template>
                  <a x-show="p?.session" :href="p?.session ? 'https://claude.ai/code/' + p.session : null" target="_blank" rel="noopener" class="inline-flex items-center gap-1 py-1 text-primary" data-persona-session><i class="ph ph-chat-circle"></i>Session</a>
                </div>
              </header>
              <p x-show="err" class="px-4 sm:px-6 pt-3 text-base text-error break-words" x-text="err"></p>
              <p x-show="loading && !p" class="px-4 sm:px-6 pt-3 text-base text-base-content/60">Loading…</p>
              <p x-show="!loading && !err && groups.length && !p" class="px-4 sm:px-6 pt-3 text-base text-base-content/60">No persona has this name.</p>
              <p x-show="p?.member && !tabs.length" class="px-4 sm:px-6 pt-3 text-base text-base-content/60">No role page or resources yet.</p>
              <ul x-show="tab === 'resources'" class="min-h-0 grow divide-y divide-base-200 overflow-y-auto px-4 sm:px-6 pb-8 pt-3" data-at="persona-resources" data-pattern="list">
                <template x-for="r in p?.resources || []" :key="r.at">
                  <li><button type="button" @click="openFile(r)" class="group flex w-full items-start gap-3 py-3 text-left" data-part="item" :data-persona-resource="r.at">
                    <i class="ph mt-0.5 text-xl text-base-content/60" :class="r.icon"></i>
                    <span class="min-w-0 flex-1"><span class="block text-base font-medium group-hover:text-primary" x-text="r.label"></span>
                      <span class="block break-words text-sm text-base-content/70" x-text="r.for"></span></span>
                    <span x-show="r.reloads" class="inline-flex shrink-0 items-center gap-1 text-sm text-base-content/60" data-title-tip="Read again by the session at start and after each compaction"><i class="ph ph-arrow-counter-clockwise"></i>Reloads</span>
                  </button></li>
                </template>
              </ul>
              <div x-show="tab !== 'resources'" class="min-h-0 grow pt-2" x-ref="doc" x-effect="mountDoc(doc)" data-persona-doc></div>
            </section>
          </template>
        </div>`,

      init() {
        window.mountTemplate(this);
        window.ViewDeclarations?.declare?.('personas', { model: /* view-model */ {
          shape: 'collection', row: 'One persona.',
          key: 'the member\'s folder name, the sheet\'s file name or the subagent\'s name',
          sources: [
            { source: 'mehrlander/web-tools-private:personas/{name}/persona.json', kind: 'file', role: 'base', note: 'a cabinet member: its motto, figure, programs, subagent, sheet and resources' },
            { source: 'mehrlander/web-tools-private:.web-tools.json', kind: 'file', role: 'joined', on: 'the member\'s name', note: 'standing[]: the session, the glyph and the documents that reload; programs[]: each program\'s label and glyph' },
            { source: 'mehrlander/web-tools-private:personas/README.md', kind: 'file', role: 'base', note: 'the groups of the writing voices and the analysis lenses' },
            { source: 'mehrlander/web-tools-private:personas/sparks.md', kind: 'file', role: 'joined', on: 'the sheet\'s file name', note: 'each voice\'s one line' },
            { source: 'mehrlander/web-tools:docs/agents.csv', kind: 'file', role: 'base', note: 'the subagents that have a definition file' },
          ],
        } /* /view-model */ });
        window.ViewDeclarations?.declare?.('personas', { refresh: [{ label: 'Read the personas again', kind: 're-read', run: () => this.load('refresh') }] });
        // The list waits for the shell's token and declarations.
        this.$watch(() => this.hasToken() && !!this.config, (on) => { if (on && !this.groups.length) this.load(); });
        if (this.config) this.load();
      },
      destroy() { window.ViewDeclarations?.forget('personas', 'Read the personas again'); },

      hasToken() { return !!window.__app?.hasToken?.(); },
      get config() { return window.__app?.estateConfigs?.[window.Programs?.HOME] || null; },
      get name() { return window.__app?.personaName || ''; },
      get p() { return this.groups.flatMap(g => g.rows).find(p => p.name === this.name) || null; },
      get tabs() { return this.p?.tabs || []; },
      get tab() { const asked = window.__app?.personaTab || ''; return this.tabs.some(t => t.k === asked) ? asked : this.tabs[0]?.k || ''; },
      get doc() { return this.tabs.find(t => t.k === this.tab)?.at || ''; },
      open(p) { window.__app?.goPersona?.(p?.name || ''); },
      setTab(k) { window.__app?.goPersona?.(this.name, k); },
      openProgram(name) { window.__app?.goProgram?.(name); },

      load(cause = 'arrival') { if (this.hasToken()) return window.__job('Personas', { cause }, () => this.read()); },
      async read() {
        this.loading = true; this.err = ''; this.left = '';
        try {
          if (!window.Personas) await window.gh.load('kits/personas.js', { retry: true });
          const { groups, unread } = await window.Personas.read({ token: window.TOKEN, config: this.config });
          this.groups = groups;
          this.left = unread.length ? 'Not read: ' + unread.map(u => u.id).join(', ') : '';
        } catch (e) {
          this.err = 'The personas could not be read: ' + window.GH.why(e);
          window.__note?.(e, { where: WHERE, why: 'The personas are shown as last read' });
        } finally { this.loading = false; }
      },

      // The document of the open tab, in the shared reader (viewer.js).
      mountDoc(at) {
        const box = this.$refs.doc;
        if (!box || this.shown === at && box.firstChild) return;
        this.shown = at; box.replaceChildren();
        if (at) window.Alpine.nextTick(() => { if (this.shown === at) this.mountFile(at, box); });
      },
      mountFile(at, box) {
        const [repo, path] = at.split(/:(.*)/s), el = document.createElement('div');
        el.className = 'flex h-full w-full min-w-0 flex-col overflow-hidden';
        el.setAttribute('x-data', 'viewer({ bindStore: false, fill: true, identify: false, defaultMode: (f) => window.ViewRegistry.READ_MODE(f) })');
        el.dataset.personaFile = at;
        box.append(el); window.Alpine.initTree(el);
        return window.__job('Personas: a file', { cause: 'tap' }, async () => {
          try {
            const { text } = await new window.GH({ token: window.TOKEN, repo, ref: 'main' }).get(path);
            if (el.isConnected) await el.__viewer?.show(path, text, { repo, ref: 'main' });
          } catch (e) {
            if (!el.isConnected) return;
            const note = document.createElement('p');
            note.className = 'px-6 py-4 text-base text-error';
            note.textContent = 'Could not load it: ' + window.GH.why(e);
            el.replaceWith(note);
          }
        });
      },
      // A resource, in the house deck over the page.
      async openFile(r) {
        const [repo, path] = r.at.split(/:(.*)/s);
        try { if (!window.swipeDeck) await window.gh.load('kits/swipe-deck.js', { retry: true }); }
        catch (e) { this.err = 'The file did not open: ' + window.GH.why(e); return; }
        const list = this.p.resources, at = list.indexOf(r), file = (i) => list[i].at.split(/:(.*)/s);
        window.swipeDeck.open({
          count: list.length, start: Math.max(0, at), title: r.label, subtitle: repo.split('/').pop() + ' · ' + path, icon: 'ph-file-text',
          index: (i) => ({ title: list[i].label, subtitle: file(i)[1], icon: list[i].icon }),
          render: (i, slide) => this.mountFile(list[i].at, slide),
          release: (i, slide) => { slide.replaceChildren(); },
          slideScroll: false, innerClass: 'h-full w-full min-w-0', immersive: true,
        });
      },
    };
  });
});
