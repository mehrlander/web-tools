// alpineComponents/personas.js: every persona and every program's standing session, as
// a list over or beside a strip of cards (kits/linked-swiper.js), at
// ?view=personas[&group=<key>]&item=<name>, and one of them alone as a page, at
// ?view=personas&persona=<name>.
//
// A persona is a named character a session or a subagent takes on, or whose voice or
// method it borrows. A cabinet member has a folder of its own in web-tools-private,
// personas/<name>/, and shows a tab for each file there and one for its resources. A
// program's session shows its charter, what it reloads and its memory. Any other row
// shows its one document. A group's header folds its rows to a line of names, and a
// sideways swipe over the list folds or opens every group.
//
// The records are read in kits/personas.js (window.Personas). The shell owns the
// address (personaItem, personaGroup, personaName, personaTab and goPersona in app/index.html): a
// page or a page's tab opened is a history entry, and a pick in the list replaces the
// entry it stands on. personaPage draws one of them, as a card and as the page.
document.addEventListener('alpine:init', function() {
  const WHERE = 'alpineComponents/personas.js', esc = (s) => window.esc(s), { mapPillStrip, mapChip, mapChipOn, mapChipOff } = window.MapUi;
  Alpine.data('personas', function() {
    let swiper = null;
    return {
      description: 'Personas view: the cabinet, the program sessions, the writing voices, the analysis lenses and the subagents as a list with a detail, and a page for each with its role, resources, memory or sheet',
      groups: [], loading: false, err: '', left: '',
      shut: {}, _fold: null,   // the groups folded to a row of names, by key

      template: `
        <div class="h-full" data-shown="list">
          <template x-if="!hasToken()"><p class="p-6 text-base text-base-content/60">Save a GitHub token to read the personas: they are in a private repository.</p></template>
          <template x-if="hasToken() && !name">
            <section class="flex h-full min-h-0 flex-col" data-at="personas-list">
              <p x-show="err" class="px-4 text-base text-error break-words" x-text="err"></p>
              <p x-show="left" class="px-4 text-base text-error break-words" x-text="left"></p>
              <p x-show="loading && !groups.length" class="px-4 text-base text-base-content/60">Loading…</p>
            <div class="flex shrink-0 items-center gap-1 px-4 pb-2">
              <h1 class="sr-only">Personas</h1>
              <div x-show="groups.length" class="${mapPillStrip} min-w-0 items-center gap-1.5" role="group" aria-label="Kind of persona" data-at="personas-groups" data-slot="frame:count-chips">
                <template x-for="g in filters" :key="g.key">
                  <button type="button" @click="setGroup(g.key)" class="${mapChip}" :class="group === g.key ? '${mapChipOn}' : '${mapChipOff}'"
                          x-effect="if (group === g.key && !name) $nextTick(() => reveal($el))"
                          :aria-pressed="String(group === g.key)" :data-persona-filter="g.key"><i x-show="g.icon" class="ph" :class="g.icon"></i><span x-text="g.label"></span><span class="tabular-nums opacity-70" x-text="g.rows.length"></span></button>
                </template>
              </div>
              <button type="button" x-show="!group && groups.length" @click="foldAll(!allShut)" class="btn btn-ghost btn-xs btn-square ml-auto" data-persona-fold-all :aria-label="allShut ? 'Expand all' : 'Collapse all'" :data-title-tip="allShut ? 'Expand all' : 'Collapse all'"><i class="ph text-base" :class="allShut ? 'ph-caret-double-down' : 'ph-caret-double-up'"></i></button>
              <button type="button" @click="load('refresh')" :disabled="loading" class="btn btn-ghost btn-xs btn-square" :class="group && 'ml-auto'" aria-label="Read again" data-title-tip="Read again"><i class="ph ph-arrows-clockwise text-base"></i></button>
            </div>
              <div x-ref="root" x-init="$nextTick(() => attach())" x-show="groups.length" data-pattern="linked-swiper">
                <div x-ref="list" role="listbox" aria-label="Personas" data-part="list" :data-no-swipe="group ? null : ''"
                     @touchstart.passive="foldStart($event)" @touchmove="foldMove($event)" @touchend="foldEnd($event)" @touchcancel="_fold = null">
                  <template x-for="g in shown" :key="g.key">
                    <section role="group" :aria-label="g.label" :data-at="'personas-' + g.key" :data-persona-group="g.key">
                      <div x-show="!group" class="sticky top-0 z-10 flex min-h-9 items-center bg-base-200 pl-4 text-sm" :class="shut[g.key] || 'pr-4'" data-persona-head>
                        <h2 class="shrink-0 font-semibold"><button type="button" @click="toggle(g.key, $el)" :aria-expanded="String(!shut[g.key])" :data-persona-fold="g.key"
                            class="group flex cursor-pointer items-center gap-2 py-1.5 pr-3 hover:text-primary">
                          <i class="ph text-base text-base-content/60 group-hover:text-primary" :class="shut[g.key] ? 'ph-caret-right' : 'ph-caret-down'"></i><i class="ph text-base text-base-content/60" :class="g.icon"></i><span x-text="g.key === 'agents' && all.some(p => p.member && p.agent) ? 'Other subagents' : g.label"></span><span class="font-normal tabular-nums text-base-content/60" x-text="g.rows.length"></span></button></h2>
                        <template x-if="!group && shut[g.key]">
                          <div class="scroll-strip flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto overscroll-x-contain py-1 pr-4 [scrollbar-width:none]" data-persona-pills
                               @wheel="wheelPills($event, $el)" @keydown.left.prevent="stepPill($event, -1)" @keydown.right.prevent="stepPill($event, 1)">
                            <template x-for="p in g.rows" :key="p.name">
                              <div role="option" tabindex="-1" :data-persona-row="p.name" data-part="item"
                                   class="flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full bg-base-100 px-2.5 py-1 hover:text-primary aria-selected:bg-primary/15 aria-selected:text-primary">
                                <span x-show="p.emoji" class="leading-5" x-text="p.emoji"></span><img x-show="p.icon" :src="p.icon" alt="" class="size-4"><span x-text="p.label"></span>
                              </div>
                            </template>
                          </div>
                        </template>
                      </div>
                      <template x-for="p in group || !shut[g.key] ? g.rows : []" :key="p.name">
                        <div role="option" tabindex="-1" :data-persona-row="p.name" data-part="item" data-props="row"
                             class="flex cursor-pointer items-start gap-3 border-b border-base-200 px-4 py-2 hover:bg-base-200/60 aria-selected:bg-primary/10">
                          <span x-show="p.emoji" data-prop="glyph" class="w-7 shrink-0 text-center text-xl leading-6" x-text="p.emoji"></span>
                          <img x-show="p.icon" data-prop="glyph" :src="p.icon" alt="" class="size-6 shrink-0">
                          <span class="min-w-0 flex-1">
                            <span class="flex items-baseline gap-x-2"><span class="shrink-0 text-base font-medium" data-prop="label" x-text="p.label"></span><span class="truncate text-sm text-base-content/60" data-prop="group" x-text="group === 'agents' ? p.agent?.team : p.under"></span></span>
                            <span class="block truncate text-sm text-base-content/70" data-prop="line" x-text="group === 'agents' ? p.agent?.role : p.line"></span>
                          </span>
                        </div>
                      </template>
                    </section>
                  </template>
                </div>
                <div x-ref="card" data-part="detail" data-props="detail" @click="onOpen($event)"></div>
              </div>
            </section>
          </template>
          <template x-if="hasToken() && name">
            <div class="h-full" x-data="personaPage($data)"></div>
          </template>
        </div>`,

      init() {
        window.mountTemplate(this);
        window.ViewDeclarations?.declare?.('personas', { model: /* view-model */ {
          shape: 'collection', row: 'One persona, or one program\'s standing session.',
          key: 'the member\'s folder name, the program\'s or session\'s name, the sheet\'s file name or the subagent\'s name',
          sources: [
            { source: 'mehrlander/web-tools-private:personas/{name}/persona.json', kind: 'file', role: 'base', note: 'a cabinet member: its motto, figure, programs, subagent, sheet and resources' },
            { source: 'mehrlander/web-tools-private:.web-tools.json', kind: 'file', role: 'joined', on: 'the member\'s name', note: 'standing[]: the session, the glyph and the documents that reload; programs[]: each program\'s label and glyph, and a row of its own for its session' },
            { source: 'mehrlander/web-tools-private:personas/README.md', kind: 'file', role: 'base', note: 'the groups of the writing voices and the analysis lenses' },
            { source: 'mehrlander/web-tools-private:personas/sparks.md', kind: 'file', role: 'joined', on: 'the sheet\'s file name', note: 'each voice\'s one line' },
            { source: 'mehrlander/web-tools:docs/agents.csv', kind: 'file', role: 'base', note: 'the subagents that have a definition file' },
            { source: '{owner}/{repo}:{path}', kind: 'file', role: 'joined', on: 'the open tab\'s address', note: 'a role page, charter, memory, sheet or subagent definition, or a resource opened from the list' },
          ],
          slots: [
            { key: 'glyph', flair: { icon: 'The persona\'s own emoji, or a subagent\'s picture' }, from: {
              member: [{ in: '.web-tools.json', field: 'standing[{name}].emoji' }, { or: true, in: 'personas/{name}/persona.json', field: 'emoji' }],
              program: [{ in: '.web-tools.json', field: 'programs[{name}].emoji' }], subject: [{ in: '.web-tools.json', field: 'standing[{name}].emoji' }],
              agent: [{ in: 'docs/agents.csv', field: 'icon' }] } },
            { key: 'label', flair: { tip: [{ note: 'The same words, whole, on the opened persona.' }] }, from: {
              member: [{ in: '.web-tools.json', field: 'standing[{name}].label' }, { or: true, in: 'personas/{name}/persona.json', field: 'label' }],
              program: [{ in: '.web-tools.json', field: 'programs[{name}].label' }], subject: [{ in: '.web-tools.json', field: 'standing[{name}].label' }],
              voice: [{ in: 'personas/README.md', field: 'Roster table, the link\'s text' }], lens: [{ in: 'personas/README.md', field: 'lens table, first cell' }],
              agent: [{ in: 'docs/agents.csv', field: 'id', note: 'The part after the colon, with a capital.' }] } },
            { key: 'group', from: {
              member: [{ in: 'personas/{name}/persona.json', field: 'programs[]', note: 'The names of the programs the member is paired with.' }, { in: '.web-tools.json', field: 'programs[].label', note: 'Each program\'s label.' }],
              subject: [{ in: '', field: '', note: 'The word Domain, written in the page\'s code.' }],
              voice: [{ in: 'personas/README.md', field: 'Roster table, Group' }], lens: [{ in: 'personas/README.md', field: 'the heading above the lens table' }], agent: [{ in: 'docs/agents.csv', field: 'team' }] } },
            { key: 'line', from: {
              member: [{ needs: 'motto', in: 'personas/{name}/persona.json', field: 'motto' }, { in: 'personas/{name}/persona.json', field: 'figure', note: 'Shown on the row only where the member has no motto.' }],
              program: [{ in: '.web-tools.json', field: 'programs[{name}].scope' }, { or: true, in: '.web-tools.json', field: 'programs[{name}].note' }],
              voice: [{ in: 'personas/sparks.md', field: 'the italic line under the voice\'s heading' }], lens: [{ in: 'personas/README.md', field: 'lens table, third cell' }], agent: [{ in: 'docs/agents.csv', field: 'role' }] } },
            { key: 'tabs', name: 'tabs', from: {
              member: [{ in: 'personas/{name}/persona.json', field: 'resources, sheet, agent', note: 'One tab for each the member has. Role and Memory show where the member\'s folder holds role.md and memory.json.' }],
              program: [{ in: '.web-tools.json', field: 'programs[{name}].context', note: 'Memory shows where the list names a memory.json, and Resources where it names anything else. Charter always shows.' }],
              subject: [{ in: '.web-tools.json', field: 'standing[{name}].context', note: 'Memory shows where the list names a memory.json, and Resources where it names anything else. Charter always shows.' }] } },
            { key: 'motto', name: 'motto', from: { member: [{ in: 'personas/{name}/persona.json', field: 'motto' }] } },
            { key: 'figure', name: 'figure', from: { member: [{ in: 'personas/{name}/persona.json', field: 'figure' }] } },
            { key: 'program', name: 'program', flair: { icon: 'The program\'s emoji', tap: 'Opens the program\'s page' }, from: {
              member: [{ in: 'personas/{name}/persona.json', field: 'programs[]', note: 'The names of the programs the member is paired with.' }, { in: '.web-tools.json', field: 'programs[]', note: 'Each program\'s glyph and label.' }],
              program: [{ in: '.web-tools.json', field: 'programs[{name}]', note: 'Its glyph and label.' }], subject: [{ in: '.web-tools.json', field: 'programs[domain]', note: 'Its glyph and label.' }] } },
            { key: 'session', name: 'session', flair: { icon: 'A speech bubble, for a session', tap: 'Opens the session' }, from: {
              member: [{ in: '.web-tools.json', field: 'standing[{name}].session' }], program: [{ in: '.web-tools.json', field: 'programs[{name}].session' }], subject: [{ in: '.web-tools.json', field: 'standing[{name}].session' }] } },
            { key: 'resource', name: 'resource name', flair: { icon: 'One icon for each kind of file', tap: 'Opens the file here' }, from: {
              member: [{ in: 'personas/{name}/persona.json', field: 'resources[].at', note: 'The file\'s name, taken from its address. The icon follows the file\'s kind.' }],
              program: [{ in: '.web-tools.json', field: 'programs[{name}].context[]', note: 'The file\'s name, taken from its address. The icon follows the file\'s kind.' }],
              subject: [{ in: '.web-tools.json', field: 'standing[{name}].context[]', note: 'The file\'s name, taken from its address. The icon follows the file\'s kind.' }] } },
            { key: 'resource-for', name: 'for', from: { member: [{ in: 'personas/{name}/persona.json', field: 'resources[].for' }] } },
            { key: 'reloads', name: 'reloads', flair: { icon: 'An arrow turning back', tip: [{ note: 'Written in the page\'s code.' }], tap: 'Opens the file here' }, from: {
              member: [{ in: '.web-tools.json', field: 'standing[{name}].context', note: 'Shown where the list holds the resource\'s address.' }],
              program: [{ in: '.web-tools.json', field: 'programs[{name}].context' }], subject: [{ in: '.web-tools.json', field: 'standing[{name}].context' }] } },
            { key: 'agent-facts', name: 'agent', from: { all: [{ in: 'docs/agents.csv', field: 'model, tools, preloads, called_by, memory' }] } },
            { key: 'document', name: 'document', from: { all: [{ in: '{path}', field: '', note: 'The whole file, rendered.' }] } },
            { key: 'memory-text', name: 'text', from: { all: [{ in: '{path}', field: 'insights[], owner[], mistakes[] .text' }] } },
            { key: 'memory-seen', name: 'seen', flair: { tip: [{ in: '{path}', field: 'insights[], owner[], mistakes[] .seen', note: 'Each date, with its year.' }] }, from: { all: [{ in: '{path}', field: 'insights[], owner[], mistakes[] .seen' }] } },
          ],
        } /* /view-model */ });
        window.ViewDeclarations?.declare?.('personas', { item: () => this.onScreen(), refresh: [{ label: 'Read the personas again', kind: 're-read', run: () => this.load('refresh') }] });
        // The shell steps along these (its `peers`).
        if (window.__app?.peersOf) window.__app.peersOf.personas = () => this.peers;
        // The list waits for the shell's token and declarations.
        this.$watch(() => this.hasToken() && !!this.config, (on) => { if (on && !this.groups.length) this.load(); });
        if (this.config) this.load();
        // The cards follow the group, set by a pill or by the address.
        this.$watch('group', () => this.$nextTick(() => { swiper?.mount(); this.revealPill(); }));
        this.$watch('item', () => this.$nextTick(() => this.revealPill()));
      },
      destroy() { if (window.__app?.peersOf) window.__app.peersOf.personas = null; window.ViewDeclarations?.forget('personas', 'Read the personas again'); },

      hasToken() { return !!window.__app?.hasToken?.(); },
      get config() { return window.__app?.estateConfigs?.[window.Programs?.HOME] || null; },
      get all() { return this.groups.flatMap(g => g.rows); },
      // The persona on screen, for the Data tab's drawing: its kind, the values its
      // sources' placeholders take, and whether its record has a motto.
      onScreen() {
        const p = this.rowOf(this.name || this.item), at = this.$root.querySelector(`[data-persona="${p?.name}"] [data-persona-at]`)?.dataset.personaAt;
        return p && { kind: p.kind, fill: { name: p.name, ...(at ? { path: at } : {}) }, has: { motto: !!p.motto } };
      },
      rowOf(name) { return this.all.find(p => p.name === name) || this.all.find(p => p.agent?.id.split(':').pop() === name) || null; },
      // The group the pills hold the list to; '' and a key no group has show every one.
      get group() { const k = window.__app?.personaGroup || ''; return this.groups.some(g => g.key === k) ? k : ''; },
      // A person appears once in All. Subagents also finds each cabinet
      // member whose profile carries an agent definition.
      get filters() {
        return [{ key: '', label: 'All', rows: this.all }, ...this.groups.map(g => g.key !== 'agents' ? g
          : { ...g, rows: this.all.filter(p => p.agent).sort((a, b) => a.label.localeCompare(b.label)) })];
      },
      get shown() { return this.group ? this.filters.filter(g => g.key === this.group) : this.groups.filter(g => g.rows.length); },
      reveal(button) {
        const strip = button.parentElement;
        if (!strip?.clientWidth) return;
        const r = button.getBoundingClientRect(), box = strip.getBoundingClientRect();
        if (r.left < box.left || r.right > box.right) strip.scrollLeft += r.left - box.left - (box.width - r.width) / 2;
      },
      get allShut() { return this.groups.length > 0 && this.shown.every(g => this.shut[g.key]); },
      // The header tapped stays where it is, whatever opens or folds around it.
      toggle(key, el) {
        const list = this.$refs.list, head = el.closest('[data-persona-head]'), top = head.getBoundingClientRect().top;
        this.shut[key] = !this.shut[key];
        this.$nextTick(() => { this.remark(); list.scrollTop += head.getBoundingClientRect().top - top; });
      },
      foldAll(on) {
        this.shut = Object.fromEntries(this.groups.map(g => [g.key, on]));
        this.$nextTick(() => this.remark());
      },
      // A fold draws its rows anew, so the pick is marked on them again.
      remark() { window.linkedSwiper?.mark(this.$refs.list, 'persona-row', this.item); this.revealPill(); },
      revealPill() {
        const pill = this.$refs.list?.querySelector('[data-persona-pills] [aria-selected="true"]');
        if (pill) this.reveal(pill);
      },
      // A mouse wheel scrolls a row of names sideways where the list has no scroll to take it.
      wheelPills(ev, strip) {
        const list = this.$refs.list;
        if (Math.abs(ev.deltaY) <= Math.abs(ev.deltaX) || strip.scrollWidth <= strip.clientWidth || list.scrollHeight > list.clientHeight) return;
        ev.preventDefault(); strip.scrollLeft += ev.deltaY;
      },
      stepPill(ev, d) {
        const pill = ev.target.closest('[data-persona-row]'), to = d < 0 ? pill?.previousElementSibling : pill?.nextElementSibling;
        if (!to?.dataset.personaRow) return;
        swiper?.pick(to.dataset.personaRow, 'step'); to.focus({ preventScroll: true });
      },
      // A swipe over the list folds every group, leftward, or opens every one. A row of
      // names keeps its own scroll, and gives up only a rightward drag from its start.
      foldStart(ev) {
        const t = ev.touches, strip = ev.target.closest('[data-persona-pills]');
        this._fold = this.group || t.length !== 1 ? null
          : { x: t[0].clientX, y: t[0].clientY, strip: strip && strip.scrollWidth > strip.clientWidth, start: !strip || strip.scrollLeft <= 0 };
      },
      foldMove(ev) {
        const f = this._fold, t = ev.touches[0];
        if (!f) return;
        if (ev.touches.length > 1) { this._fold = null; return; }
        const dx = t.clientX - f.x, dy = Math.abs(t.clientY - f.y);
        if (f.strip && !(f.start && dx > 0)) return;
        // The first 8 px settle the axis, so a scroll that starts a little aslant stays one.
        if (!f.axis && Math.max(Math.abs(dx), dy) >= 8) f.axis = Math.abs(dx) > dy ? 'x' : 'y';
        if (f.axis === 'x' && ev.cancelable) ev.preventDefault();
      },
      foldEnd(ev) {
        const f = this._fold, t = ev.changedTouches[0];
        this._fold = null;
        if (!f) return;
        const dx = t.clientX - f.x;
        if (Math.abs(dx) < 50 || Math.abs(dx) < 2 * Math.abs(t.clientY - f.y) || (f.strip && !(f.start && dx > 0))) return;
        this.foldAll(dx < 0);
      },
      get rows() { return this.shown.flatMap(g => g.rows); },
      // The persona page's neighbors: the list's rows, or every one where the group the
      // list is held to does not hold this persona.
      get peers() {
        const name = this.rowOf(this.name)?.name, list = this.rows.some(p => p.name === name) ? this.rows : this.all;
        return { list, i: list.findIndex(p => p.name === name) };
      },
      setGroup(key) { window.__app?.setPersonaGroup?.(key); },
      get item() { return this.rows.find(p => p.name === window.__app?.personaItem)?.name || this.rows[0]?.name || ''; },
      get name() { return window.__app?.personaName || ''; },
      load(cause = 'arrival') { if (this.hasToken()) return window.__job('Personas', { cause }, () => this.read()); },
      async read() {
        this.loading = true; this.err = ''; this.left = '';
        try {
          if (!window.Personas) await window.gh.load('kits/personas.js', { retry: true });
          const { groups, unread } = await window.Personas.read({ token: window.TOKEN, config: this.config });
          this.groups = groups;
          this.$nextTick(() => swiper?.mount());
          this.left = unread.length ? 'Not read: ' + unread.map(u => u.id).join(', ') : '';
        } catch (e) {
          this.err = 'The personas could not be read: ' + window.GH.why(e);
          window.__note?.(e, { where: WHERE, why: 'The personas are shown as last read' });
        } finally { this.loading = false; }
      },

      // The list and its cards, attached each time the list is drawn.
      async attach() {
        const { root, list, card } = this.$refs;
        for (const [has, k] of [['swipeDeck', 'swipe-deck'], ['dragSplitter', 'drag-splitter'], ['linkedSwiper', 'linked-swiper']])
          if (!window[has]) await window.gh.load('kits/' + k + '.js', { retry: true });
        if (!root?.isConnected) return;
        swiper = window.linkedSwiper.attach({
          root, list, detail: card, key: 'persona-row', noun: 'persona', dragSplitter: 'personas-list', slim: true,
          listMax: 'max-h-[min(30dvh,14rem)]', innerClass: 'h-full w-full min-w-0', slidePad: '', slideScroll: false, preload: 0,
          ids: () => this.rows.map(p => p.name), sel: () => this.item,
          head: ({ i, n, tight }) => this.headHtml(this.rows[i], i, n, tight),
          body: (name, el) => {
            const box = document.createElement('div');
            box.className = 'h-full w-full min-w-0'; box.__view = this;
            box.setAttribute('x-data', 'personaPage($el.__view, ' + JSON.stringify(name) + ')');
            el.replaceChildren(box); window.Alpine.initTree(box);
          },
          release: (i, el) => { el.replaceChildren(); },
          onPick: (name) => window.__app?.setPersonaItem?.(name),
        });
        this.revealPill();
      },
      // The head's link to the page stays in the app; a modified click is the browser's.
      onOpen(ev) {
        const a = ev.target.closest('[data-persona-open]');
        if (!a || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
        const name = a.dataset.personaOpen;
        const card = [...this.$refs.card.querySelectorAll('[data-persona]')].find(el => el.dataset.persona === name);
        const active = card?.querySelector('[data-persona-tab][aria-selected="true"]');
        ev.preventDefault(); window.__app?.goPersona?.(name, active?.dataset.personaTab || a.dataset.openTab || '');
      },
      headHtml(p, i, n, tight) {
        if (!p) return '';
        const mark = p.emoji ? `<span class="mr-2 flex-none text-lg" data-prop="glyph">${esc(p.emoji)}</span>` : p.icon ? `<img src="${esc(p.icon)}" alt="" class="mr-2 size-5 flex-none" data-prop="glyph">` : '';
        const tab = this.group === 'agents' && p.member ? 'agent' : '';
        const open = `<a href="${esc(window.RepoAddress.app({ view: 'personas', persona: p.name, ...(tab && { tab }) }))}" data-open-tab="${tab}" data-persona-open="${esc(p.name)}" class="btn btn-ghost btn-sm btn-square -my-1 flex-none" aria-label="Open as a page" data-title-tip="Open as a page"><i class="ph ph-arrows-out-simple text-lg"></i></a>`;
        return mark + window.linkedSwiper.head({ title: p.label }, i, n, 'persona', { tight, slim: true, beside: open, prop: 'label' });
      },
    };
  });

  // One persona: a card in the list's strip where `fixed` names it, else the page the
  // address names. `view` is the list's component, which holds the rows.
  Alpine.data('personaPage', function(view, fixed = '') {
    return {
      view, fixed, at: '', err: '', shown: '', summon: '',
      template: `
        <section class="flex h-full min-h-0 flex-col" data-at="persona-page" :data-persona="name" :data-props="fixed ? null : 'detail'">
          <header class="shrink-0 px-4" :class="fixed ? 'pt-1' : 'sm:px-6 pt-3'">
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div x-show="!fixed" class="flex min-w-0 items-center gap-2.5" data-part="title">
                <button type="button" @click="back()" class="btn btn-ghost btn-sm btn-square" aria-label="All personas" data-title-tip="All personas"><i class="ph ph-arrow-left text-lg"></i></button>
                <span class="hidden shrink-0 items-center sm:inline-flex" data-peer-steps>
                  <template x-for="s in [{ d: -1, i: 'ph-caret-left' }, { d: 1, i: 'ph-caret-right' }]" :key="s.d">
                    <button type="button" @click="stepPeer(s.d)" :disabled="!peerAt(s.d)" :data-peer-step="s.d" :data-title-tip="peerAt(s.d)?.label || null"
                            :aria-label="(s.d < 0 ? 'Previous' : 'Next') + (' persona')"
                            class="rounded p-0.5 text-base-content/60 enabled:cursor-pointer enabled:hover:bg-base-200 enabled:hover:text-primary disabled:opacity-25"><i class="ph text-lg" :class="s.i"></i></button>
                  </template>
                </span>
                <span x-show="p?.emoji" class="text-2xl" data-prop="glyph" x-text="p?.emoji"></span>
                <img x-show="p?.icon" :src="p?.icon || ''" alt="" class="size-7" data-prop="glyph">
                <h1 class="truncate text-xl font-bold" data-prop="label" x-text="p?.label || name"></h1>
              </div>
              <div x-show="tabs.length > 1" class="scroll-strip inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg bg-base-200/60 p-0.5 [scrollbar-width:none]" role="tablist" aria-label="Persona" data-prop="tabs" data-slot="frame:tabs">
                <template x-for="t in tabs" :key="t.k">
                  <button type="button" role="tab" @click="setTab(t.k)" :aria-selected="tab === t.k" :data-persona-tab="t.k"
                          class="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-sm font-medium"
                          :class="tab === t.k ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"><i class="ph hidden text-base sm:inline" :class="t.i"></i><span x-text="t.n"></span></button>
                </template>
              </div>
            </div>
            <div x-show="p?.member && !agent" class="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 text-sm text-base-content/70" data-at="persona-facts">
              <span x-show="p?.motto" class="italic" data-prop="motto" x-text="p?.motto"></span>
              <span x-show="p?.figure" data-prop="figure" x-text="p?.figure"></span>
              <template x-for="g in p?.programs || []" :key="g.name">
                <button type="button" @click="openProgram(g.name)" class="inline-flex items-center gap-1 py-1 hover:text-primary" :data-persona-program="g.name" data-prop="program"><span x-text="g.emoji"></span><span x-text="g.label"></span></button>
              </template>
              <a x-show="p?.session" :href="p?.session ? window.RepoAddress.session(p.session) : null" target="_blank" rel="noopener" class="inline-flex items-center gap-1 py-1 text-primary" data-persona-session data-prop="session"><i class="ph ph-chat-circle"></i>Session</a>
            </div>
            <template x-if="agent">
              <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1 pt-1 text-sm text-base-content/75" data-persona-agent data-prop="agent-facts" @click="followAgent($event)">
              <p x-show="!fixed" class="w-full text-base" x-text="agent?.role"></p>
                <button x-show="agentProgram" type="button" class="inline-flex items-center gap-1 text-primary hover:underline" @click="openProgram(agentProgram.name)">
                  <span x-text="agentProgram?.emoji"></span><span x-text="agentProgram?.label"></span>
                </button>
                <span class="contents" x-html="agentFacts"></span>
                <a :href="agentHref" class="inline-flex items-center gap-1 text-primary hover:underline" data-show-agent><i class="ph ph-wrench" aria-hidden="true"></i>Harness</a>
              <div x-show="!fixed && summon" class="w-full" x-html="summon"></div>
              </div>
            </template>
          </header>
          <p x-show="err || view.err" class="px-4 sm:px-6 pt-3 text-base text-error break-words" x-text="err || view.err"></p>
          <p x-show="view.loading && !p" class="px-4 sm:px-6 pt-3 text-base text-base-content/60">Loading…</p>
          <p x-show="!view.loading && !view.err && view.groups.length && !p" class="px-4 sm:px-6 pt-3 text-base text-base-content/60">No persona has this name.</p>
          <p x-show="p?.member && !tabs.length" class="px-4 sm:px-6 pt-3 text-base text-base-content/60">No role page or resources yet.</p>
          <ul x-show="tab === 'resources'" class="min-h-0 grow divide-y divide-base-200 overflow-y-auto px-4 sm:px-6 pb-8 pt-3" data-at="persona-resources" data-pattern="list">
            <template x-for="r in p?.resources || []" :key="r.at">
              <li data-prop-each="resources"><button type="button" @click="openFile(r)" class="group flex w-full items-start gap-3 py-3 text-left" data-part="item" :data-persona-resource="r.at">
                <i class="ph mt-0.5 text-xl text-base-content/60" :class="r.icon"></i>
                <span class="min-w-0 flex-1"><span class="block text-base font-medium group-hover:text-primary" data-prop="resource" x-text="r.label"></span>
                  <span class="block break-words text-sm text-base-content/70" x-show="r.for" data-prop="resource-for" x-text="r.for"></span></span>
                <span x-show="r.reloads" data-prop="reloads" class="inline-flex shrink-0 items-center gap-1 text-sm text-base-content/60" data-title-tip="Read again by the session at start and after each compaction"><i class="ph ph-arrow-counter-clockwise"></i>Reloads</span>
              </button></li>
            </template>
          </ul>
          <div x-show="tab !== 'resources'" class="min-h-0 grow pt-2" x-ref="doc" x-effect="mountDoc(doc)" data-persona-doc data-prop="document" :data-persona-at="doc"></div>
        </section>`,
      init() {
        window.mountTemplate(this);
        // The page stays as a step changes its persona, so what was the last one's goes.
        this.$watch('name', () => { this.err = ''; this.$root.querySelector('[data-at="persona-resources"]')?.scrollTo?.(0, 0); });
      },
      get name() { return this.fixed || this.view.name; },
      get p() { return this.view.rowOf(this.name); },
      get tabs() { return this.p?.tabs || []; },
      get tab() { const asked = this.fixed ? this.at || (this.view.group === 'agents' ? 'agent' : '') : window.__app?.personaTab || ''; return this.tabs.some(t => t.k === asked) ? asked : this.tabs[0]?.k || ''; },
      get doc() { return this.tabs.find(t => t.k === this.tab)?.at || ''; },
      get agent() { return this.tab === 'agent' || this.p?.kind === 'agent' ? this.p?.agent : null; },
      get agentProgram() {
        return this.agent && window.__app?.sidebarPrograms?.find(p => window.RepoAddress.watching(p.watches, 'mehrlander/web-tools', this.agent.path));
      },
      get agentHref() { return this.agent && window.RepoAddress.app({ view: 'map', tab: 'agents', agent: this.agent.id }); },
      get agentFacts() {
        return this.agent && window.MapUi.agentFacts({ agent: this.agent, model: this.agent.model }, (name) =>
          `<a href="${esc(window.RepoAddress.app({ view: 'context', tab: 'skills', skill: name }))}" data-persona-skill="${esc(name)}" class="inline-flex items-center gap-1 text-primary hover:underline"><i class="ph ph-sparkle" aria-hidden="true"></i>${esc(name)}</a>`);
      },
      followAgent(ev) {
        const a = ev.target.closest('a');
        if (!a || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
        ev.preventDefault();
        if (a.dataset.personaSkill) window.__app.goMapItem('skills', a.dataset.personaSkill);
        else window.__app.goMapItem('agents', this.agent.id);
      },
      setTab(k) { if (this.fixed) this.at = k; else window.__app?.goPersona?.(this.name, k); },
      back() {
        const name = this.p?.name || this.name;
        if (!this.view.rows.some(r => r.name === name)) window.__app?.setPersonaGroup?.('');
        window.__app?.goPersonas?.(name);
      },
      openProgram(name) { window.__app?.goProgram?.(name); },
      peerAt(d) { return !this.fixed && window.__app?.peerAt?.(d) || null; },
      stepPeer(d) { window.__app?.stepPeer?.(d); },

      // The document of the open tab, in the shared reader (viewer.js).
      mountDoc(at) {
        const box = this.$refs.doc;
        if (!box || this.shown === at && box.firstChild) return;
        this.shown = at; this.summon = ''; box.replaceChildren();
        if (at) window.Alpine.nextTick(() => { if (this.shown === at) this.tab === 'memory' ? this.mountMemory(at, box) : this.mountFile(at, box); });
      },
      // A memory is data, three short lists (kits/memory-list.js draws them).
      mountMemory(at, box) {
        const [repo, path] = at.split(/:(.*)/s), el = document.createElement('div');
        el.className = 'h-full overflow-y-auto px-4 sm:px-6 pb-8 pt-1';
        el.dataset.personaMemory = at;
        box.append(el);
        return window.__job('Personas: a memory', { cause: 'tap' }, async () => {
          try {
            const { text } = await new window.GH({ token: window.TOKEN, repo, ref: 'main' }).get(path);
            if (!window.MemoryList) await window.gh.load('kits/memory-list.js', { retry: true });
            el.innerHTML = window.MemoryList.html(JSON.parse(text));
          } catch (e) {
            el.innerHTML = `<p class="pt-3 text-base text-error">${esc('Could not load it: ' + window.GH.why(e))}</p>`;
          }
        });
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
            if (!el.isConnected) return;
            if (!this.fixed && this.agent && at === this.doc) {
              const head = window.SourcePeek?.splitFrontmatter(text);
              if (head?.fields) this.summon = window.MapUi.agentSummon(head.fields, this.agent.role);
            }
            await el.__viewer?.show(path, text, { repo, ref: 'main' });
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
