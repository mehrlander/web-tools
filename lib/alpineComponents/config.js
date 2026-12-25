document.addEventListener('alpine:init', function() {
  // ?names=alt labels a promoted page Hosted page, leaving "app" to the Web
  // Tools app (inquiry top-level-views-f4ii4j, question 4).
  const APP_VIEW_LABEL = new URLSearchParams(location.search).get('names') === 'alt' ? 'Hosted page' : 'App view';
  Alpine.data('config', function() {
    // Per-repo .web-tools.json editor as a full view: the roomy counterpart to
    // the shared repo dialog's cramped Settings/Config tabs. Same fields, same
    // minimal save (absent === off), same web-tools:config-saved event the shell
    // reloads the estate / sidebar on. Reads the open repo from the browser
    // store and reloads when it changes. The dialog stays for auth and for
    // configuring a repo you are not currently in (estate cards, the Map view).
    //
    // Two panes, form and raw JSON, kept in sync both ways (obj <-> draft): a
    // form edit re-serializes the draft, a JSON edit re-parses into the form. So
    // in a NARROW pane a segmented pill switches between them, and from a 48rem
    // pane (@3xl) they sit side by side with no pill. The estate's Activity view used to do the
    // same and stopped (its two side panes were short lists nobody watched);
    // this one keeps it, because the two panes here are two views of the SAME
    // object being edited and seeing the JSON move as the form does is the
    // point. draft is the authoritative save serialization.
    const TEMPLATE = { icon: '', estate: false, group: '', note: '', order: 0,
                       landing: '', pins: [],
                       stage: { files: [], targets: [] } };
    const DOCS_URL = 'https://github.com/mehrlander/web-tools/blob/main/docs/manifest.md';
    // The field list, rendered here rather than linked out to. docs/manifest.md
    // already delegates it correctly ("the field list itself stays data, one row
    // per key in manifest-fields.csv... this doc is the prose around that
    // registry, not a second copy of it"), and that chop landed on 2026-08-16
    // when 3,000 words of prose field reference in APP.md became the
    // registry. What it stopped short of was rendering: the reference a person
    // needs while editing this file sat one GitHub click away in a raw CSV, and
    // manifest-fields was the last registry the estate could not see. Reading it
    // here is what finishes the move rather than a new idea.
    const FIELDS_CSV = 'docs/manifest-fields.csv';
    const HUB = 'mehrlander/web-tools';
    // Drop empty/default keys so a saved config stays minimal, the one shape the
    // estate and the config cache read (mirrors the dialog's dlgClean).
    const clean = (o) => {
      const c = JSON.parse(JSON.stringify(o || {}));
      for (const k of ['icon', 'mark', 'tone', 'weight', 'group', 'note', 'landing', 'scope']) {
        if (!c[k] || !String(c[k]).trim()) delete c[k]; else c[k] = String(c[k]).trim();
      }
      if (c.estate !== true) delete c.estate;
      if (!c.order) delete c.order; else c.order = Number(c.order);
      if (Array.isArray(c.pins) && !c.pins.length) delete c.pins;
      // Projects: drop pathless junk and empty string fields, keep each entry's
      // authored shape (a bare string stays a string), drop the key when empty.
      if (Array.isArray(c.projects)) {
        c.projects = c.projects.map((e) => {
          if (typeof e === 'string') return e.trim().replace(/\/+$/, '');
          if (!e || typeof e !== 'object' || !String(e.path || '').trim()) return null;
          const p = { ...e, path: String(e.path).trim().replace(/\/+$/, '') };
          for (const k of ['label', 'landing']) {
            if (typeof p[k] !== 'string' || !p[k].trim()) delete p[k]; else p[k] = p[k].trim();
          }
          return p;
        }).filter(Boolean);
        if (!c.projects.length) delete c.projects;
      }
      // Pages: same rules as projects one field over, and the same reason.
      if (Array.isArray(c.pages)) {
        c.pages = c.pages.map((e) => {
          if (typeof e === 'string') return e.trim();
          if (!e || typeof e !== 'object' || !String(e.path || '').trim()) return null;
          const p = { ...e, path: String(e.path).trim() };
          for (const k of ['title', 'note', 'icon', 'thumb', 'project', 'viewLabel']) {
            if (typeof p[k] === 'string' && !p[k].trim()) delete p[k];
            else if (typeof p[k] === 'string') p[k] = p[k].trim();
          }
          if (p.appView !== true) delete p.appView;
          return p;
        }).filter(Boolean);
        if (!c.pages.length) delete c.pages;
      }
      if (c.stage && typeof c.stage === 'object') {
        for (const k of ['files', 'targets']) {
          if (!Array.isArray(c.stage[k])) continue;
          c.stage[k] = c.stage[k].map(x => String(x).trim()).filter(Boolean);
          if (!c.stage[k].length) delete c.stage[k];
        }
        const noFiles = !Array.isArray(c.stage.files) || !c.stage.files.length;
        const noTargets = !Array.isArray(c.stage.targets) || !c.stage.targets.length;
        if (noFiles && noTargets) delete c.stage;
      }
      return c;
    };

    // The door to a field's tip. A span, because a button inside a label would
    // be the control that label names.
    const fieldTip = (key) => `<span role="button" tabindex="0" data-field-tip aria-label="What ${key} sets"
      @click.prevent.stop="openTip('${key}', $el)" @keydown.enter.prevent="openTip('${key}', $el)"
      class="inline-flex cursor-pointer text-base-content/40 hover:text-primary"><i class="ph ph-info text-base leading-none"></i></span>`;

    return {
      description: 'Per-repo .web-tools.json editor as a full view: a Settings form and a raw JSON pane over the open repo\'s config, kept in sync (tabbed on mobile, side by side on desktop), saving through GH with the config-saved event the shell reloads on. The roomy counterpart to the shared repo dialog\'s config tabs.',

      template: `
        <div class="flex flex-col gap-4">
          <!-- Header: the config path, a new-file badge, the file on GitHub, and
               the format docs. -->
          <div class="flex items-center gap-2">
            <i class="ph ph-file-code text-lg text-base-content/40 shrink-0"></i>
            <span class="font-mono text-base text-base-content/70 truncate"
                  :data-title-tip="repo + '/.web-tools.json'" x-text="repo + '/.web-tools.json'"></span>
            <span x-show="!connected && !loading" class="badge badge-ghost badge-sm shrink-0">new</span>
            <div class="grow"></div>
            <a x-show="connected" :href="blobUrl" target="_blank" rel="noopener"
               class="text-base-content/40 hover:text-base-content/70 transition-colors shrink-0"
               :data-title-tip="(configName || '.web-tools.json') + ' on GitHub'"><i class="ph ph-github-logo text-base leading-none"></i></a>
            <a :href="'${DOCS_URL}'" target="_blank" rel="noopener"
               class="text-base-content/40 hover:text-primary transition-colors shrink-0"
               data-title-tip="Config format &amp; fields"><i class="ph ph-info text-base leading-none"></i></a>
          </div>

          <!-- Tabs: narrow panes only (the Branches-view segmented pill). From a
               48rem pane (@3xl) both show side by side, so the pill hides. -->
          <div class="flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5 w-fit flex-wrap @3xl:hidden" role="tablist">
            <button role="tab" @click="tab='settings'"
                    class="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                    :class="tab==='settings' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
              <i class="ph ph-sliders-horizontal text-lg"></i>Settings</button>
            <button role="tab" @click="tab='json'"
                    class="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                    :class="tab==='json' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
              <i class="ph ph-brackets-curly text-lg"></i>JSON</button>
          </div>

          <div x-show="loading" class="flex justify-center py-16">
            <span class="loading loading-dots loading-md opacity-30"></span>
          </div>

          <div x-show="!loading" class="flex flex-col @3xl:flex-row @3xl:gap-8 @3xl:items-start">
            <!-- SETTINGS: four sections, General / Projects / Pages / Stage, built the same
                 way: a header line, then a bordered card. A form edit
                 re-serializes the JSON pane through a reactive $watch on the
                 fields (see init), not an input handler, so it never depends on
                 event delegation.

                 Widths are CONTAINER queries (@container here, @md:/@xl: on the
                 grids), not viewport breakpoints, because this column is half a
                 pane on desktop and the whole screen on a phone: a viewport rule
                 would put six columns in a 360px column at lg. Every control
                 carries w-full, since daisyUI's .input and .textarea default to
                 width:20rem and would otherwise stop short of their label on a
                 narrow screen (measured at 390px: label 342, field 320). -->
            <div class="@container flex-col gap-5 @3xl:flex @3xl:flex-[3] @3xl:min-w-0"
                 :class="tab==='settings' ? 'flex' : 'hidden'">

              <section class="flex flex-col gap-2">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-sm font-medium text-base-content/60">General</span>
                </div>
                <div class="rounded-lg border border-base-300 p-3 grid gap-3 @md:grid-cols-6">
                  <div class="flex items-center gap-1.5 @md:col-span-6">
                    <label class="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" class="checkbox checkbox-sm" x-model="obj.estate">
                      <span class="font-medium">On dashboard</span>
                    </label>${fieldTip('estate')}
                  </div>
                  <!-- The repository's mark and the four keys that draw it
                       (lib/kits/repo-mark.js). The box holds the mark the repo
                       wears everywhere else: a declared SVG, else the hub's
                       drawing, else the glyph. -->
                  <div class="flex items-start gap-3 @md:col-span-6">
                    <span class="size-14 shrink-0 rounded-lg border border-base-300 flex items-center justify-center" x-html="mark"></span>
                    <div class="grid grow min-w-0 gap-3 @md:grid-cols-2 @2xl:grid-cols-4">
                      <label class="flex flex-col gap-1 min-w-0">
                        <span class="text-sm font-medium text-base-content/60 flex items-center gap-1.5">Icon${fieldTip('icon')}</span>
                        <input x-model="obj.icon" placeholder="ph-bookmark-simple" autocapitalize="off" autocorrect="off" spellcheck="false"
                               class="input input-bordered input-sm font-mono text-base w-full">
                      </label>
                      <label class="flex flex-col gap-1 min-w-0">
                        <span class="text-sm font-medium text-base-content/60 flex items-center gap-1.5">Mark${fieldTip('mark')}</span>
                        <input x-model="obj.mark" placeholder="an .svg path" autocapitalize="off" autocorrect="off" spellcheck="false"
                               class="input input-bordered input-sm font-mono text-base w-full">
                      </label>
                      <label class="flex flex-col gap-1 min-w-0">
                        <span class="text-sm font-medium text-base-content/60 flex items-center gap-1.5">Tone${fieldTip('tone')}</span>
                        <select x-model="obj.tone" class="select select-bordered select-sm text-base w-full">
                          <option value="">none</option>
                          <template x-for="t in markTones" :key="t"><option :value="t" x-text="t"></option></template>
                        </select>
                      </label>
                      <label class="flex flex-col gap-1 min-w-0">
                        <span class="text-sm font-medium text-base-content/60 flex items-center gap-1.5">Weight${fieldTip('weight')}</span>
                        <select x-model="obj.weight" class="select select-bordered select-sm text-base w-full">
                          <option value="">default</option>
                          <template x-for="w in markWeights" :key="w"><option :value="w" x-text="w"></option></template>
                        </select>
                      </label>
                    </div>
                  </div>
                  <label class="flex flex-col gap-1 min-w-0 @md:col-span-3">
                    <span class="text-sm font-medium text-base-content/60 flex items-center gap-1.5">Group${fieldTip('group')}</span>
                    <input x-model="obj.group" placeholder="core, data, …" autocapitalize="off" autocorrect="off" spellcheck="false"
                           class="input input-bordered input-sm text-base w-full">
                  </label>
                  <label class="flex flex-col gap-1 min-w-0 @md:col-span-3">
                    <span class="text-sm font-medium text-base-content/60 flex items-center gap-1.5">Order${fieldTip('order')}</span>
                    <input type="number" x-model.number="obj.order" placeholder="0"
                           class="input input-bordered input-sm text-base w-full">
                  </label>
                  <!-- Note and Scope both describe the repo, so each says where it
                       shows. Scope is inline text or a path to a .md. -->
                  <label class="flex flex-col gap-1 min-w-0 @md:col-span-6">
                    <span class="text-sm font-medium text-base-content/60 flex items-center gap-1.5">Note <span class="font-normal text-base-content/50">on the repository card</span>${fieldTip('note')}</span>
                    <textarea x-model="obj.note" rows="2" placeholder="GitHub's description"
                              class="textarea textarea-bordered field-sizing-content min-h-0 text-base leading-snug w-full"></textarea>
                  </label>
                  <label class="flex flex-col gap-1 min-w-0 @md:col-span-6">
                    <span class="text-sm font-medium text-base-content/60 flex items-center gap-1.5">Scope <span class="font-normal text-base-content/50">behind the card's scope button</span>${fieldTip('scope')}</span>
                    <textarea x-model="obj.scope" rows="2"
                              placeholder="what this repo holds and why, or a path like docs/SCOPE.md"
                              class="textarea textarea-bordered field-sizing-content min-h-0 text-base leading-snug w-full"
                              :class="scopeIsPath && 'font-mono'"></textarea>
                  </label>
                  <label class="flex flex-col gap-1 min-w-0 @md:col-span-6">
                    <span class="text-sm font-medium text-base-content/60 flex items-center gap-1.5">Pins <span class="font-normal text-base-content/50">one per line</span>${fieldTip('pins')}</span>
                    <textarea x-model="pinsText" :rows="lines(pinsText)" spellcheck="false"
                              placeholder="pages&#10;docs/CONVENTIONS.md"
                              class="textarea textarea-bordered field-sizing-content min-h-0 text-base leading-snug w-full font-mono"></textarea>
                  </label>
                  <label class="flex flex-col gap-1 min-w-0 @md:col-span-6">
                    <span class="text-sm font-medium text-base-content/60 flex items-center gap-1.5">Landing</span>
                    <input x-model="obj.landing" placeholder="pages/landing.html" autocapitalize="off" autocorrect="off" spellcheck="false"
                           class="input input-bordered input-sm font-mono text-base w-full">
                  </label>
                </div>
              </section>
              <!-- Projects: the repo's workspaces, as the projects array
                   declares them. -->
              <section class="flex flex-col gap-2">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-sm font-medium text-base-content/60">Projects</span>${fieldTip('projects')}
                  <span class="text-sm text-base-content/40" x-text="projectCount"></span>
                </div>

                <template x-for="row in projectRows" :key="row.path">
                  <div class="rounded-lg border border-base-300 p-2.5 flex flex-col gap-2">
                    <div class="flex items-center gap-2">
                      <i class="ph ph-folder-simple shrink-0 text-base-content/40"></i>
                      <span class="font-mono text-base truncate" :data-title-tip="row.path" x-text="row.path"></span>
                      <div class="grow"></div>
                      <button @click="removeProject(row.path)"
                              class="btn btn-ghost btn-xs text-base-content/40" data-title-tip="Undeclare">
                        <i class="ph ph-x"></i></button>
                    </div>
                    <!-- Same container-query grid as General, one level in: the
                         two fields sit on one line once the card is wide
                         enough for them and stack when it is not. -->
                    <div class="grid gap-2 @xl:grid-cols-2">
                      <label class="flex flex-col gap-1 min-w-0">
                        <span class="text-sm text-base-content/50">Label</span>
                        <input :value="row.label" @input="setProjField(row.path, 'label', $event.target.value)"
                               :placeholder="row.defaultLabel"
                               autocapitalize="off" autocorrect="off" spellcheck="false"
                               class="input input-bordered input-xs text-base w-full">
                      </label>
                      <label class="flex flex-col gap-1 min-w-0">
                        <span class="text-sm text-base-content/50">Landing</span>
                        <input :value="row.landing" @input="setProjField(row.path, 'landing', $event.target.value)"
                               placeholder="blank = the workspace README"
                               autocapitalize="off" autocorrect="off" spellcheck="false"
                               class="input input-bordered input-xs font-mono text-base w-full">
                      </label>
                    </div>
                  </div>
                </template>
              </section>

              <!-- Pages: the hand-declared catalog. Path, title, and note are
                   the fields anyone edits; icon, thumb, project, and the
                   app-view label are carried through untouched (setPageField
                   spreads the entry), so this form never costs a key it does
                   not render. An entry is cross-repo when its path is
                   qualified, which is worth a badge: the file is not here. -->
              <section class="flex flex-col gap-2">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-sm font-medium text-base-content/60">Pages</span>${fieldTip('pages')}
                  <span class="text-sm text-base-content/40"
                        x-text="pageRows.length ? pageRows.length + ' declared' : 'none'"></span>
                </div>
                <template x-for="(row, i) in pageRows" :key="i + ':' + row.path">
                  <div class="rounded-lg border border-base-300 p-2.5 flex flex-col gap-2">
                    <div class="flex items-center gap-2">
                      <i class="ph shrink-0 text-base-content/40"
                         :class="(row.icon || '').trim() || 'ph-file-html'"></i>
                      <input :value="row.path" @input="setPageField(i, 'path', $event.target.value)"
                             autocapitalize="off" autocorrect="off" spellcheck="false"
                             class="input input-bordered input-xs font-mono text-base w-full min-w-0">
                      <span x-show="row.crossRepo" class="badge badge-ghost badge-sm shrink-0"
                            data-title-tip="A qualified owner/repo[@ref]:path, so the file lives in another repo">cross-repo</span>
                      <button @click="removePage(i)" class="btn btn-ghost btn-xs text-base-content/40 shrink-0"
                              data-title-tip="Remove from the catalog"><i class="ph ph-x"></i></button>
                    </div>
                    <div class="grid gap-2 @xl:grid-cols-3">
                      <label class="flex flex-col gap-1 min-w-0">
                        <span class="text-sm text-base-content/50">Title</span>
                        <input :value="row.title" @input="setPageField(i, 'title', $event.target.value)"
                               :placeholder="row.defaultTitle"
                               class="input input-bordered input-xs text-base w-full">
                      </label>
                      <label class="flex flex-col gap-1 min-w-0 @xl:col-span-2">
                        <span class="flex items-center gap-2">
                          <span class="text-sm text-base-content/50">Note</span>
                          <span class="grow"></span>
                          <span class="flex items-center gap-1.5 cursor-pointer shrink-0"
                                data-title-tip="appView: promote this page to an estate-level view in the header nav"
                                @click="setPageField(i, 'appView', !row.appView)">
                            <input type="checkbox" class="checkbox checkbox-xs pointer-events-none"
                                   :checked="!!row.appView">
                            <span class="text-sm text-base-content/50 whitespace-nowrap">${APP_VIEW_LABEL}</span>
                          </span>
                        </span>
                        <textarea :value="row.note" @input="setPageField(i, 'note', $event.target.value)"
                                  rows="2" placeholder="shown on the card"
                                  class="textarea textarea-bordered text-base leading-snug w-full"></textarea>
                      </label>
                    </div>
                  </div>
                </template>
                <div class="flex items-center gap-2">
                  <input x-model="newPage" @keydown.enter.prevent="addPage()"
                         placeholder="pages/thing.html, or owner/repo:pages/thing.html"
                         autocapitalize="off" autocorrect="off" spellcheck="false"
                         class="input input-bordered input-xs font-mono text-base w-full min-w-0">
                  <button @click="addPage()" :disabled="!newPage.trim()"
                          class="btn btn-ghost btn-xs shrink-0">Add</button>
                </div>
              </section>

              <!-- Stage: two path lists the repo declares for itself. Both are
                   line-per-entry text, the same shape as Pins, because both are
                   lists of bare or qualified paths with no per-entry options. -->
              <section class="flex flex-col gap-2">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-sm font-medium text-base-content/60">Stage</span>${fieldTip('stage')}
                </div>
                <div class="rounded-lg border border-base-300 p-3 grid gap-3">
                  <label class="flex flex-col gap-1 min-w-0">
                    <span class="text-sm text-base-content/50">Files (one per line)</span>
                    <textarea x-model="stageFilesText" :rows="lines(stageFilesText)" spellcheck="false"
                              placeholder="docs/CONVENTIONS.md&#10;owner/repo:path/file.md"
                              class="textarea textarea-bordered field-sizing-content min-h-0 text-base leading-snug w-full font-mono"></textarea>
                  </label>
                  <label class="flex flex-col gap-1 min-w-0">
                    <span class="text-sm text-base-content/50">Targets (one per line)</span>
                    <textarea x-model="stageTargetsText" :rows="lines(stageTargetsText)" spellcheck="false"
                              placeholder="owner/repo:docs"
                              class="textarea textarea-bordered field-sizing-content min-h-0 text-base leading-snug w-full font-mono"></textarea>
                  </label>
                </div>
              </section>

            </div>

            <!-- JSON: the whole file. A JSON edit re-parses into the form. -->
            <!-- The JSON pane takes the smaller share (2 of 5): it is a mirror
                 of the form, and the form is what people came to use. On desktop
                 it STICKS and fills the viewport: the form runs to two or three
                 screens once a repo declares projects and pages, and a pane that
                 scrolls away after 600px left a tall empty column beside the
                 rest and stopped mirroring exactly when there was something to
                 mirror. Sticky needs the row's @3xl:items-start, which is already
                 there for the same reason. -->
            <div class="flex-col gap-1 @3xl:flex @3xl:flex-[2] @3xl:min-w-0 @3xl:sticky @3xl:top-4 @3xl:self-start"
                 :class="tab==='json' ? 'flex' : 'hidden'">
              <div class="hidden @3xl:block text-sm font-medium uppercase tracking-wide text-base-content/40">JSON</div>
              <textarea x-model="draft" @input="$nextTick(() => jsonEdited())" spellcheck="false" rows="18"
                class="textarea textarea-bordered w-full font-mono text-base leading-snug
                       @3xl:h-[calc(100dvh-13rem)] @3xl:min-h-[24rem]"
                :class="err && 'textarea-error'" placeholder="{ }"></textarea>
              <div class="flex items-center justify-between gap-2 min-h-[1.25rem]">
                <span x-show="err" class="text-error text-sm flex items-center gap-1 min-w-0">
                  <i class="ph ph-warning shrink-0"></i><span class="truncate" x-text="err"></span></span>
                <span x-show="!err" class="text-success text-sm flex items-center gap-1">
                  <i class="ph ph-check"></i>Valid JSON</span>
                <button @click="format()" :disabled="!!err" class="btn btn-ghost btn-sm shrink-0">Format</button>
              </div>
            </div>
          </div>

          <!-- The field reference, from docs/manifest-fields.csv. It sits
               above the save bar rather than in the header, because it is read
               while filling the form in and not before opening it. Closed by
               default and fetched on first open, so a reader who knows the
               fields pays nothing. A deprecated key is struck through rather
               than dropped: an existing manifest may still carry it, and this
               is the one place someone would look to find out why. -->
          <details x-show="!loading" @toggle="loadFields()"
                   class="border border-base-300 rounded-lg bg-base-100/60">
            <summary class="cursor-pointer px-3 py-2 text-base text-base-content/60 hover:text-base-content flex items-baseline gap-2">
              <i class="ph ph-list-magnifying-glass"></i>
              <span>Field reference</span>
              <span x-show="fields" class="badge badge-ghost badge-sm font-mono" x-text="(fields || []).length"></span>
              <span class="grow"></span>
              <span class="font-mono text-[11px] opacity-40">docs/manifest-fields.csv</span>
            </summary>
            <div class="px-3 pb-3">
              <div x-show="fieldsLoading" class="py-3 text-sm text-base-content/40">loading…</div>
              <div x-show="fields && !fields.length" class="py-3 text-sm text-base-content/40">
                The reference could not be read from the hub. The editor is unaffected.
              </div>
              <template x-if="fields && fields.length">
                <div>
                  <label class="input input-sm input-bordered flex items-center gap-2 max-w-sm mb-3">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <!-- data-find-input: the only search on the Config view. -->
                    <input type="search" class="grow" placeholder="filter keys" data-find-input x-model="fieldQ">
                  </label>
                  <template x-for="g in fieldGroups" :key="g.key">
                    <div class="mb-3">
                      <div class="text-sm font-semibold uppercase tracking-wide text-base-content/40 mb-1"
                           x-text="g.label"></div>
                      <div class="flex flex-col gap-0.5">
                        <template x-for="f in g.rows" :key="f.key">
                          <div class="text-sm leading-snug">
                            <span class="font-mono font-semibold"
                                  :class="f.status === 'deprecated' ? 'line-through text-base-content/40' : 'text-base-content/70'"
                                  x-text="f.key"></span>
                            <span class="badge badge-ghost badge-xs align-middle ml-1" x-text="f.type"></span>
                            <span x-show="f.required === 'yes'"
                                  class="badge badge-warning badge-xs align-middle ml-1">required</span>
                            <span x-show="f.consumer && f.consumer !== 'app'"
                                  class="badge badge-outline badge-xs align-middle ml-1"
                                  :data-title-tip="'read by ' + f.consumer" x-text="f.consumer"></span>
                            <span x-show="f.status" class="badge badge-error badge-xs align-middle ml-1"
                                  x-text="f.status"></span>
                            <span class="text-base-content/50" x-text="' ' + f.summary"></span>
                          </div>
                        </template>
                      </div>
                    </div>
                  </template>
                </div>
              </template>
            </div>
          </details>

          <!-- Save, stuck to the bottom of the scrolling pane. The form is
               several screens long once a repo declares projects and pages, and
               a save button at the far end of that is a scroll each time. -->
          <div x-show="!loading"
               class="flex items-center gap-2 sticky bottom-0 -mx-1 px-1 py-3
                      bg-base-100 border-t border-base-200">
            <button @click="save()" :disabled="!!err || saving || !authed || !dirty"
                    class="btn gap-1.5" :class="dirty ? 'btn-primary' : 'btn-ghost'">
              <span x-show="saving" class="loading loading-spinner loading-sm"></span>
              <span x-text="saving ? 'Saving…' : 'Save config'"></span>
            </button>
            <span class="flex items-center gap-1 min-w-0 text-base text-base-content/60">
              <i class="ph ph-git-branch shrink-0"></i><span class="font-mono truncate" x-text="ref"></span></span>
            <button x-show="dirty && connected" @click="discard()" class="btn btn-ghost btn-sm text-base">Discard edits</button>
            <span x-show="!authed" class="text-sm text-base-content/50">needs a token (Repos)</span>
          </div>
          <!-- What one field sets: its row of docs/manifest-fields.csv. -->
          <div x-ref="fieldTip" x-show="tip" x-cloak role="dialog" aria-label="What this field sets"
               class="fixed z-50 overflow-y-auto rounded-lg border border-base-300 bg-base-100 p-3 shadow-lg text-base leading-snug"
               :style="tip ? 'left:' + tip.x + 'px;top:' + tip.y + 'px;width:' + tip.w + 'px;max-height:' + tip.mh + 'px' : ''">
            <span class="font-mono font-semibold" x-text="tip?.key"></span>
            <span class="text-sm text-base-content/50" x-text="tipField?.type"></span>
            <p class="mt-1" x-text="fieldsLoading ? 'Loading…' : (tipField?.summary || 'The field reference could not be read.')"></p>
          </div>
        </div>`,

      // One panel-tip for every field label (kits/panel-tip.js); the anchor
      // stays off the reactive object.
      tip: null,
      get tipField(){ return (this.fields || []).find(f => f.key === this.tip?.key); },
      async openTip(key, el){
        if (this.tip?.key === key) { this.tip = null; return; }
        this.tip = { key, x: -9999, y: -9999, w: 340, mh: 400 };
        await window.gh?.load?.('kits/panel-tip.js');
        await this.loadFields();
        const box = this.$refs.fieldTip;
        if (!window.PanelTip || !box) return;
        if (!this._tipWired) {
          this._tipWired = true;
          window.PanelTip.wire(box, { onClose: () => { this.tip = null; }, except: ['[data-field-tip]'], stale: 'geometry' });
        }
        await this.$nextTick();
        const p = window.PanelTip.place(el, box, { width: 340 });
        if (this.tip?.key === key) this.tip = { key, x: p.left, y: p.top, w: p.width, mh: p.maxHeight };
      },
      lines(t){ return Math.max(2, String(t || '').split('\n').length); },

      tab: 'settings',   // the narrow-screen pane; ignored from @3xl (both show)
      // The field reference. Fetched from the hub on first open of the details,
      // never on mount: this is help, and help must not delay the editor or
      // break it when the hub is unreachable. A failure leaves the block empty
      // and the form untouched.
      fields: null,
      fieldsLoading: false,
      fieldQ: '',
      async loadFields(){
        if (this.fields || this.fieldsLoading) return;
        this.fieldsLoading = true;
        try {
          // No ref: the field catalog follows the selection for the hub.
          const gh = new window.GH({ token: window.TOKEN, repo: HUB });
          this.fields = window.Csv.rows(await gh.get(FIELDS_CSV).then(r => r.text));
        } catch { this.fields = []; }
        finally { this.fieldsLoading = false; }
      },
      // A key naming a member reads dotted or bracketed (stage.files,
      // pages[].path). Splitting on that is the grouping a person editing the
      // file actually wants: what may sit at the top level, and what may sit
      // inside something.
      get fieldGroups(){
        const q = this.fieldQ.trim().toLowerCase();
        const rows = (this.fields || []).filter(f => !q
          || f.key.toLowerCase().includes(q) || (f.summary || '').toLowerCase().includes(q));
        const member = (f) => f.key.includes('.') || f.key.includes('[');
        return [
          { key: 'top', label: 'Top-level keys', rows: rows.filter(f => !member(f)) },
          { key: 'member', label: 'Inside an array or object', rows: rows.filter(member) },
        ].filter(g => g.rows.length);
      },
      loading: true,
      saving: false,
      repo: '',
      ref: '',
      configName: null,
      sha: null,       // the blob sha load() read; save() is strict against it
      readErr: '',     // a failed read that is not a 404; save() refuses while set
      connected: false,
      obj: {},
      draft: '{}',
      _key: '',
      base: null,             // the draft as the file reads; null where no file exists yet
      _held: {},              // unsaved drafts by repo@ref, kept while another repo is open
      _suppressForm: false,   // set while a JSON edit rewrites obj, so the form
                              // watch doesn't re-clean the raw text being typed

      init(){
        this.$el.innerHTML = this.template;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
        this.load();
        // Form -> JSON: re-serialize the draft whenever a form field changes.
        // A reactive watch on the fields is the reliable path (x-model already
        // drives obj), so the sync never rides on event delegation. Skipped when
        // a JSON edit is the source (that path writes obj directly, and re-
        // serializing would reformat the text mid-type).
        this.$watch(() => [this.obj.estate, this.obj.icon,
                           this.obj.mark, this.obj.tone, this.obj.weight,
                           this.obj.group, this.obj.order, this.obj.note, this.obj.landing,
                           this.obj.scope,
                           JSON.stringify(this.obj.pins || []),
                           JSON.stringify(this.obj.projects || []),
                           JSON.stringify(this.obj.pages || []),
                           JSON.stringify(this.obj.stage || {})].join('\x1f'),
          () => { if (!this._suppressForm) this.formEdited(); });
        this.$watch(() => [this.repo, this.obj.icon, this.obj.mark, this.obj.tone, this.obj.weight].join('\x1f'),
          () => this.drawMark());
        // Reload when the open repo (or its ref) changes, so the view always
        // shows the current repo's config.
        this.$watch(() => Alpine.store('browser').repo + '@' + Alpine.store('browser').ref, () => this.load());
        // A save elsewhere (the header dialog) can rewrite the same file; re-read
        // when it lands, but skip the echo of our own save (already fresh).
        document.addEventListener('web-tools:config-saved', (e) => {
          if (e.detail && e.detail.repo === this.repo && e.detail.via === 'config-view') return;
          if (!e.detail || e.detail.repo === this.repo) this.load();
        });
      },

      hasToken(){ return !!window.__app?.hasToken?.(); },
      get authed(){ return window.__app?._authState === 'auth'; },
      // The mark this repo wears, as the draft has it, drawn by the kit that
      // draws it everywhere else. Drawn twice when a file is behind it: once
      // while the read is out, once with the file.
      mark: '',
      async drawMark(){
        const R = window.RepoMark;
        if (!R) return;
        const s = R.spec(this.obj, this.repo), o = { cls: 'text-4xl' };
        const n = this._drawn = (this._drawn || 0) + 1;   // a later draw supersedes a slower read
        this.mark = R.html(s, o);
        const read = await R.load(s);
        if (this._drawn === n) this.mark = R.html(read, o);
      },
      get markTones(){ return Object.keys(window.RepoMark?.TONES || {}); },
      get markWeights(){ return Object.keys(window.RepoMark?.WEIGHTS || {}); },
      get blobUrl(){
        return window.RepoAddress.github.blob(this.repo, this.ref || 'main', this.configName || '.web-tools.json');
      },
      // The draft is the authoritative save serialization, so it is always the
      // validity check (both panes can be on screen at once on desktop).
      get err(){
        let v;
        try { v = JSON.parse(this.draft); }
        catch (e) { return String(e.message || e).replace(/^JSON\.parse:\s*/, ''); }
        if (v === null || typeof v !== 'object' || Array.isArray(v)) return 'Top-level value must be an object';
        return '';
      },
      // Whether Save would write anything. Compared as parsed, so reformatting
      // the JSON is not an edit. A file that does not exist yet is one.
      get dirty(){
        if (this.base === null) return true;
        try { return JSON.stringify(JSON.parse(this.draft)) !== JSON.stringify(JSON.parse(this.base)); }
        catch { return true; }
      },
      async discard(){ this.base = this.draft; await this.load(); },
      get pinsText(){ return (this.obj.pins || []).join('\n'); },
      set pinsText(v){ this.setList('pins', v); },
      // One line per path, empty lines dropped, the key removed when nothing is
      // left: Pins and both Stage lists are the same shape, so they share it.
      setList(key, v){
        const arr = String(v).split('\n').map(s => s.trim()).filter(Boolean);
        if (arr.length) this.obj[key] = arr; else delete this.obj[key];
      },
      setStageList(key, v){
        const arr = String(v).split('\n').map(s => s.trim()).filter(Boolean);
        const stage = { ...(this.obj.stage || {}) };
        if (arr.length) stage[key] = arr; else delete stage[key];
        if (Object.keys(stage).length) this.obj.stage = stage; else delete this.obj.stage;
      },
      get stageFilesText(){ return (this.obj.stage?.files || []).join('\n'); },
      set stageFilesText(v){ this.setStageList('files', v); },
      get stageTargetsText(){ return (this.obj.stage?.targets || []).join('\n'); },
      set stageTargetsText(v){ this.setStageList('targets', v); },
      // A scope that is a path renders monospaced, the one hint that the field
      // takes two forms; the registry accepts either and so does this.
      get scopeIsPath(){ return /^[\w./-]+\.md$/.test(String(this.obj.scope || '').trim()); },

      // ── Pages ────────────────────────────────────────────────────────────────
      // The catalog, by index rather than by path: two entries may legitimately
      // point at one file (a page promoted under two labels), so the position is
      // the only stable handle.
      get pageRows(){
        const list = Array.isArray(this.obj.pages) ? this.obj.pages : [];
        return list.map((e) => {
          const o = typeof e === 'string' ? { path: e } : (e && typeof e === 'object' ? e : {});
          const path = String(o.path || '');
          return {
            path,
            title: typeof o.title === 'string' ? o.title : '',
            note: typeof o.note === 'string' ? o.note : '',
            icon: typeof o.icon === 'string' ? o.icon : '',
            appView: o.appView === true,
            crossRepo: /^[\w.-]+\/[\w.-]+(@[\w./-]+)?:/.test(path),
            defaultTitle: path.split('/').pop() || 'the page',
          };
        });
      },
      // Same two rules as a project entry: keep the shape the file was authored
      // in, and let an empty value delete rather than store "".
      setPageField(i, key, value){
        const list = this.obj.pages;
        if (!Array.isArray(list) || !list[i]) return;
        const entry = typeof list[i] === 'string' ? { path: list[i] } : { ...list[i] };
        if (value === true) entry[key] = true;
        else if (value === false) delete entry[key];
        else if (typeof value === 'string' && value.trim()) entry[key] = value.trim();
        else delete entry[key];
        const keys = Object.keys(entry).filter(k => k !== 'path');
        list[i] = keys.length ? entry : entry.path;
      },
      newPage: '',
      addPage(){
        const p = this.newPage.trim();
        if (!p) return;
        if (!Array.isArray(this.obj.pages)) this.obj.pages = [];
        this.obj.pages.push(p);
        this.newPage = '';
      },
      removePage(i){
        if (!Array.isArray(this.obj.pages)) return;
        this.obj.pages.splice(i, 1);
        if (!this.obj.pages.length) delete this.obj.pages;
      },

      // ── Projects ─────────────────────────────────────────────────────────────
      // An entry is a bare path string or a { path, label, landing } object (a
      // leftover `tracker` key rides along untouched), and the form KEEPS
      // whichever shape the file already used: a string stays a string until a
      // field is set on it, at which point it has to become an object.
      // Converting on sight would rewrite every entry in a manifest the moment
      // anyone opened the form.
      get declaredProjects(){
        const list = Array.isArray(this.obj.projects) ? this.obj.projects : [];
        return list.map(e => (typeof e === 'string' ? { path: e } : (e && typeof e === 'object' ? e : null)))
                   .filter(e => e && typeof e.path === 'string' && e.path.trim())
                   .map(e => ({ ...e, path: e.path.trim().replace(/\/+$/, '') }));
      },
      // Declared, in file order.
      get projectRows(){
        return this.declaredProjects.map(e => ({
          path: e.path,
          label: typeof e.label === 'string' ? e.label : '',
          landing: typeof e.landing === 'string' ? e.landing : '',
          defaultLabel: e.path.split('/').pop(),
        }));
      },
      get projectCount(){
        const n = this.declaredProjects.length;
        return n ? n + ' declared' : 'none declared';
      },
      _projIndex(path){
        const list = Array.isArray(this.obj.projects) ? this.obj.projects : [];
        return list.findIndex(e => {
          const p = typeof e === 'string' ? e : (e && e.path);
          return typeof p === 'string' && p.trim().replace(/\/+$/, '') === path;
        });
      },
      // Write one field. An empty string clears the key rather than storing "",
      // which is the same minimality the repo-level clean() applies: absent is
      // the default, and the placeholder already says what the default is.
      setProjField(path, key, value){
        const i = this._projIndex(path);
        if (i < 0) return;
        const list = this.obj.projects;
        const entry = typeof list[i] === 'string' ? { path: list[i] } : { ...list[i] };
        if (typeof value === 'string' && value.trim()) entry[key] = value.trim();
        else delete entry[key];
        // Back to a bare string once nothing but the path is left, so a row that
        // is set and then cleared does not leave a one-key object behind.
        const keys = Object.keys(entry).filter(k => k !== 'path');
        list[i] = keys.length ? entry : entry.path;
      },
      removeProject(path){
        const i = this._projIndex(path);
        if (i < 0) return;
        this.obj.projects.splice(i, 1);
        if (!this.obj.projects.length) delete this.obj.projects;
      },

      // ── The two-way sync ─────────────────────────────────────────────────────
      // A form edit re-serializes the draft from the (now-updated) obj; a JSON
      // edit re-parses into obj when it is a valid object. obj carries every
      // field (pages, scope, stage), so re-serializing after a form edit never
      // drops the ones the form doesn't show. Programmatic value changes don't
      // fire input events, so the two handlers never loop.
      formEdited(){ this.draft = JSON.stringify(clean(this.obj), null, 2); },
      jsonEdited(){
        try {
          const v = JSON.parse(this.draft);
          if (v && typeof v === 'object' && !Array.isArray(v)) {
            // Writing obj trips the form watch; suppress it so the raw draft the
            // user is typing is not re-serialized under them.
            this._suppressForm = true;
            this.obj = v;
            this.$nextTick(() => { this._suppressForm = false; });
          }
        } catch {}
      },

      async load(){
        const s = Alpine.store('browser');
        const key = s.repo + '@' + s.ref;
        // Opening another repo keeps this one's unsaved draft for the return,
        // under the sha it was read at, so a commit made meanwhile still fails
        // the strict save.
        if (this._key && !this.loading && this.connected && this.dirty) {
          this._held[this._key] = { draft: this.draft, sha: this.sha };
          if (this._key !== key) Alpine.store('toast')?.('floppy-disk', 'Unsaved edits to ' + this.repo + ' are kept until you return', 'alert-info', 5000);
        }
        this._key = key;
        this.repo = s.repo || '';
        this.ref = s.ref || s.defaultRef || 'main';
        if (!s.repo) { this.loading = false; return; }
        this.loading = true;
        const g = new window.GH({ token: this.hasToken() ? window.TOKEN : '', repo: s.repo, ref: this.ref });
        // The sha read here rides into save() with `strict`, so a commit that
        // lands while the editor is open fails the save rather than being
        // replaced by this edit of the older file. A read that fails for any
        // reason but a 404 is remembered, and save() refuses until a reload
        // reads the file: the template shown in its place would replace it.
        let cfg = null, name = null, sha = null, readErr = '';
        try {
          const r = await g.get('.web-tools.json', window.GH.FRESH);
          sha = r.sha || null;
          const p = JSON.parse(r.text);
          if (p && typeof p === 'object' && !Array.isArray(p)) { cfg = p; name = '.web-tools.json'; }
          else readErr = '.web-tools.json is not a JSON object';
        } catch (e) {
          if (e?.status !== 404) readErr = 'could not read .web-tools.json (' + (e?.message || e) + ')';
        }
        if (this._key !== key) return;   // the repo changed while this was in flight
        this.sha = sha; this.readErr = readErr;
        this.configName = name;
        this.connected = !!cfg;
        this.obj = JSON.parse(JSON.stringify(cfg || TEMPLATE));
        this.draft = JSON.stringify(clean(this.obj), null, 2);
        this.base = cfg ? this.draft : null;
        const held = this._held[key];
        if (held && cfg) { delete this._held[key]; this.draft = held.draft; this.sha = held.sha; this.jsonEdited(); }
        this.tab = 'settings';
        this.loading = false;
      },

      format(){ if (!this.err) { this.draft = JSON.stringify(JSON.parse(this.draft), null, 2); this.jsonEdited(); } },

      async save(){
        if (this.err || !this.authed || !this.repo) return;
        const toast = Alpine.store('toast');
        if (this.readErr) {
          if (toast) toast('warning', 'Not saved: ' + this.readErr + '. Reload, then save again.', 'alert-error', 6000);
          return;
        }
        this.saving = true;
        try {
          const obj = JSON.parse(this.draft);   // the draft is the source of truth
          const g = new window.GH({ token: window.TOKEN || '', repo: this.repo, ref: this.ref });
          // save() lives in gh-store.js, which not every host page loads.
          if (typeof g.save !== 'function' && window.gh?.load) await window.gh.load('gh-store.js');
          const res = await g.save('.web-tools.json', obj, 'Update .web-tools.json via Web Tools',
                                   { sha: this.sha || undefined, strict: true });
          this.sha = res?.content?.sha || null;
          if (toast) toast('check-circle', 'Config saved', 'alert-success', 4000);
          this.configName = '.web-tools.json';
          this.connected = true;
          this.obj = JSON.parse(JSON.stringify(obj));
          this.base = this.draft = JSON.stringify(clean(this.obj), null, 2);
          // The shell rebuilds the config cache and reloads the estate / sidebar
          // on this event (the same one the header dialog fires); the via tag
          // lets this view skip re-reading its own write.
          document.dispatchEvent(new CustomEvent('web-tools:config-saved', { detail: { repo: this.repo, via: 'config-view' } }));
        } catch (e) {
          const conflict = e?.status === 409 || e?.status === 422;
          if (toast) toast('warning', conflict
            ? 'Not saved: .web-tools.json changed on GitHub after it was loaded. Discard these edits to see that change.'
            : 'Save failed: ' + (e?.message || e), 'alert-error', 8000);
        } finally {
          this.saving = false;
        }
      },
    };
  });
});
