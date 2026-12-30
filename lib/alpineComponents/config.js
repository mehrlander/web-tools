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
    // pane (@3xl) they sit side by side with no pill. draft is what a save writes.
    //
    // The file's reading, cleaning and saving are kits/repo-config.js's, which
    // the repository dialog uses too. The form holds what is typed as it is
    // typed; the kit trims it on its way into the draft.
    const FIELDS_CSV = 'docs/manifest-fields.csv';   // the field reference, one row a key
    const HUB = 'mehrlander/web-tools';
    const RC = () => window.RepoConfig;
    const job = (what, fn) => window.GH.job('Config: ' + what, fn);
    const note = (e, why) => window.__note?.(e, { where: 'alpineComponents/config.js', why });
    const textLines = (v) => String(v) ? String(v).split('\n') : null;
    // Not on `this`: a name Alpine does not know lands on the app and outlives
    // the view.
    let onSaved = null, tipWire = null, tipBox = null, marks = 0;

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
            <span x-show="!connected && !loading && !readErr" data-config-new class="badge badge-ghost badge-sm shrink-0">new</span>
            <div class="grow"></div>
            <a x-show="connected" :href="blobUrl" target="_blank" rel="noopener"
               class="text-base-content/40 hover:text-base-content/70 transition-colors shrink-0"
               data-title-tip=".web-tools.json on GitHub"><i class="ph ph-github-logo text-base leading-none"></i></a>
            <a href="${window.RepoAddress.github.blob(HUB, 'main', 'docs/manifest.md')}" target="_blank" rel="noopener"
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

          <!-- No form over a file that could not be read: what is typed there
               could not be saved. A file that is not JSON shows its text. -->
          <div :class="!loading && (readErr || broken) ? 'flex' : 'hidden'" data-config-problem class="items-center gap-2 flex-wrap text-base text-error">
            <i class="ph ph-warning shrink-0"></i><span class="min-w-0 break-words" x-text="readErr || broken"></span>
            <button :class="readErr ? '' : 'hidden'" @click="load()" class="btn btn-ghost btn-sm text-base">Read again</button>
          </div>

          <div data-shown="content" x-show="!loading && !readErr" class="flex flex-col @3xl:flex-row @3xl:gap-8 @3xl:items-start">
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
            <div x-show="!broken" class="@container flex-col gap-5 @3xl:flex @3xl:flex-[3] @3xl:min-w-0"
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
                  <!-- Note and Scope both describe the repo; the note is the one
                       on its card. Scope is inline text or a path to a .md. -->
                  <label class="flex flex-col gap-1 min-w-0 @md:col-span-6">
                    <span class="text-sm font-medium text-base-content/60 flex items-center gap-1.5">Card note${fieldTip('note')}</span>
                    <textarea x-model="obj.note" rows="2" placeholder="GitHub's description"
                              class="textarea textarea-bordered field-sizing-content min-h-0 text-base leading-snug w-full"></textarea>
                  </label>
                  <label class="flex flex-col gap-1 min-w-0 @md:col-span-6">
                    <span class="text-sm font-medium text-base-content/60 flex items-center gap-1.5">Scope${fieldTip('scope')}</span>
                    <textarea x-model="obj.scope" rows="2"
                              placeholder="what this repo holds and why, or a path like docs/SCOPE.md"
                              class="textarea textarea-bordered field-sizing-content min-h-0 text-base leading-snug w-full"
                              :class="scopeIsPath && 'font-mono'"></textarea>
                  </label>
                  <label class="flex flex-col gap-1 min-w-0 @md:col-span-6">
                    <span class="text-sm font-medium text-base-content/60 flex items-center gap-1.5">Pins${fieldTip('pins')}</span>
                    <textarea x-model="pinsText" :rows="lines(pinsText)" spellcheck="false"
                              placeholder="pages&#10;docs/CONVENTIONS.md"
                              class="textarea textarea-bordered field-sizing-content min-h-0 text-base leading-snug w-full font-mono"></textarea>
                  </label>
                  <label class="flex flex-col gap-1 min-w-0 @md:col-span-6">
                    <span class="text-sm font-medium text-base-content/60 flex items-center gap-1.5">Landing${fieldTip('landing')}</span>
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
                  <span class="text-sm text-base-content/40" x-show="!declaredProjects.length">none</span>
                </div>

                <template x-for="row in projectRows" :key="row.path">
                  <div class="rounded-lg border border-base-300 p-2.5 flex flex-col gap-2">
                    <div class="flex items-center gap-2">
                      <i class="ph ph-folder-simple shrink-0 text-base-content/40"></i>
                      <span class="font-mono text-base truncate" :data-title-tip="row.path" x-text="row.path"></span>
                      <div class="grow"></div>
                      <button @click="removeProject(row.path)"
                              class="btn btn-ghost btn-xs text-base-content/40" data-title-tip="Undeclare">
                        <i class="ph ph-minus-circle"></i></button>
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
                        x-show="!pageRows.length">none</span>
                </div>
                <template x-for="(row, i) in pageRows" :key="i">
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
                              data-title-tip="Remove from the catalog"><i class="ph ph-minus-circle"></i></button>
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
                    <span class="text-sm text-base-content/50">Files</span>
                    <textarea x-model="stageFilesText" :rows="lines(stageFilesText)" spellcheck="false"
                              placeholder="docs/CONVENTIONS.md&#10;owner/repo:path/file.md"
                              class="textarea textarea-bordered field-sizing-content min-h-0 text-base leading-snug w-full font-mono"></textarea>
                  </label>
                  <label class="flex flex-col gap-1 min-w-0">
                    <span class="text-sm text-base-content/50">Targets</span>
                    <textarea x-model="stageTargetsText" :rows="lines(stageTargetsText)" spellcheck="false"
                              placeholder="owner/repo:docs&#10;owner/repo:chron/dump"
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
              <textarea x-show="!(showChanges && changed.length)" x-model="draft" @input="$nextTick(() => jsonEdited())" spellcheck="false" rows="18"
                class="textarea textarea-bordered w-full font-mono text-base leading-snug
                       @3xl:h-[calc(100dvh-13rem)] @3xl:min-h-[24rem]"
                :class="err && 'textarea-error'" placeholder="{ }"></textarea>
              <!-- What Save would write, against the file as it was read. -->
              <div x-show="showChanges && changed.length" data-config-changes
                   class="w-full overflow-auto rounded-lg border border-base-300 py-2 font-mono text-base leading-snug h-[28rem] @3xl:h-[calc(100dvh-13rem)] @3xl:min-h-[24rem]">
                <template x-for="(r, i) in changedRows" :key="i">
                  <div :data-changed="r.type === 'add' || r.type === 'del' || null" class="flex gap-2 whitespace-pre-wrap break-words px-2" :class="{ add: 'bg-success/15', del: 'bg-error/15' }[r.type] || 'text-base-content/60'">
                    <span class="w-3 shrink-0" x-text="{ add: '+', del: '-' }[r.type] || ''"></span><span class="min-w-0" x-text="r.text"></span>
                  </div>
                </template>
              </div>
              <div class="flex items-center gap-2 min-h-[1.25rem]">
                <span x-show="err" class="text-error text-sm flex items-center gap-1 min-w-0">
                  <i class="ph ph-warning shrink-0"></i><span class="truncate" x-text="err"></span></span>
                <button type="button" x-show="changed.length" @click="toggleChanges()" :aria-pressed="showChanges" data-config-changes-toggle
                        class="btn btn-sm shrink-0 text-base" :class="showChanges ? 'btn-active' : 'btn-ghost'">
                  <i class="ph ph-git-diff"></i>Changed lines <span class="tabular-nums" x-text="changed.length"></span></button>
                <button @click="format()" :disabled="!!err" class="ml-auto btn btn-ghost btn-sm shrink-0">Format</button>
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
          <details x-show="!loading" @toggle="$el.open && loadFields()"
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
              <div x-show="fieldsFailed" class="py-3 text-sm text-base-content/40">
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
          <div x-show="!loading && !readErr"
               class="flex items-center gap-2 sticky bottom-0 -mx-1 px-1 py-3
                      bg-base-100 border-t border-base-200">
            <button x-show="!authed" @click="document.getElementById('repo')?.__repo?.openDialog(null, { estate: true })" data-config-token
                    class="btn btn-primary gap-1.5"><i class="ph ph-key"></i>Add a token</button>
            <button x-show="authed" @click="save()" :disabled="!!err || saving || !authed || !dirty"
                    class="btn gap-1.5" :class="dirty ? 'btn-primary' : 'btn-ghost'">
              <span x-show="saving" class="loading loading-spinner loading-sm"></span>
              <span x-text="saving ? 'Saving…' : 'Save config'"></span>
            </button>
            <span class="flex items-center gap-1 min-w-0 text-base text-base-content/60">
              <i class="ph ph-git-branch shrink-0"></i><span class="font-mono truncate" x-text="ref"></span></span>
            <button x-show="dirty && connected" @click="discard()" class="btn btn-ghost btn-sm text-base">Discard edits</button>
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
        try { if (!window.PanelTip) await window.gh?.load?.('kits/panel-tip.js'); }
        catch (e) { note(e, 'what a field sets is not shown'); this.tip = null; return; }
        await this.loadFields();
        const box = this.$refs.fieldTip;
        if (!window.PanelTip || !box) return;
        if (tipBox !== box) {
          tipWire?.detach();
          tipBox = box;
          tipWire = window.PanelTip.wire(box, { onClose: () => { this.tip = null; }, except: ['[data-field-tip]'], stale: 'geometry' });
        }
        await this.$nextTick();
        const p = window.PanelTip.place(el, box, { width: 340 });
        if (this.tip?.key === key) this.tip = { key, x: p.left, y: p.top, w: p.width, mh: p.maxHeight };
      },
      lines(t){ return Math.max(2, String(t || '').split('\n').length); },

      tab: 'settings',   // the narrow-screen pane; ignored from @3xl (both show)
      // The field reference, fetched from the hub when it is first opened. A
      // failure leaves the form untouched, and the next opening asks again.
      fields: null,
      fieldsFailed: false,
      fieldsLoading: false,
      fieldQ: '',
      async loadFields(){
        if (this.fields || this.fieldsLoading) return;
        this.fieldsLoading = true;
        try {
          // No ref: the field catalog follows the selection for the hub.
          const gh = new window.GH({ token: window.TOKEN, repo: HUB });
          this.fields = window.Csv.rows((await job('field reference', () => gh.get(FIELDS_CSV))).text);
          this.fieldsFailed = false;
        } catch (e) { this.fieldsFailed = true; note(e, 'the field reference is not shown'); }
        finally { this.fieldsLoading = false; }
      },
      // A key naming a member reads dotted or bracketed (stage.files,
      // pages[].path). Splitting on that is the grouping a person editing the
      // file actually wants: what may sit at the top level, and what may sit
      // inside something.
      get fieldGroups(){
        const hit = window.hasWords(this.fieldQ);
        const rows = (this.fields || []).filter(f => hit(f.key, f.summary));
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
      sha: null,       // the blob sha load() read; save() is strict against it
      readErr: '',     // a failed read that is not a 404; save() refuses while set
      broken: '',      // the file is there and is no JSON object: its text is the draft
      connected: false,
      obj: {},
      draft: '{}',
      _key: '',
      base: null,             // the draft as the file reads; null where no file exists yet
      _held: {},              // unsaved drafts by repo@ref, kept while another repo is open
      _suppressForm: false,   // set while a JSON edit rewrites obj, so the form
                              // watch doesn't re-clean the raw text being typed

      init(){
        window.mountTemplate(this);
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
        this.$watch('draft', () => { this.needDiff(); if (!this.dirty) this.showChanges = false; });
        this.$watch('base', () => { if (!this.dirty) this.showChanges = false; });
        // Reload when the open repo (or its ref) changes, so the view always
        // shows the current repo's config.
        this.$watch(() => Alpine.store('browser').repo + '@' + Alpine.store('browser').ref, () => this.load());
        // A save elsewhere (the header dialog) can rewrite the same file; re-read
        // when it lands, but skip the echo of our own save (already fresh).
        document.addEventListener('web-tools:config-saved', onSaved = (e) => {
          if (e.detail && e.detail.repo === this.repo && e.detail.via === 'config-view') return;
          if (!e.detail || e.detail.repo === this.repo) this.load();
        });
      },
      destroy(){ document.removeEventListener('web-tools:config-saved', onSaved); tipWire?.detach(); },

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
        const n = ++marks;   // a later draw supersedes a slower read
        this.mark = R.html(s, o);
        const read = await R.load(s);
        if (marks === n) this.mark = R.html(read, o);
      },
      get markTones(){ return Object.keys(window.RepoMark?.TONES || {}); },
      get markWeights(){ return Object.keys(window.RepoMark?.WEIGHTS || {}); },
      get blobUrl(){
        return window.RepoAddress.github.blob(this.repo, this.ref || 'main', '.web-tools.json');
      },
      // The draft is the authoritative save serialization, so it is always the
      // validity check (both panes can be on screen at once on desktop).
      get err(){ return RC()?.problem(this.draft) || ''; },
      // Whether Save would write anything. Compared as parsed, so reformatting
      // the JSON is not an edit. A file that does not exist yet is one.
      get dirty(){
        if (this.base === null) return true;
        if (this.draft === this.base) return false;
        try { return JSON.stringify(JSON.parse(this.draft)) !== JSON.stringify(JSON.parse(this.base)); }
        catch { return true; }
      },
      // The draft's lines against the file's, both printed one way so a reformat
      // is no change. kits/text-diff.js is read with the first edit.
      showChanges: false,
      diffReady: !!window.textDiff,
      toggleChanges(){
        this.showChanges = !this.showChanges;
        if (this.showChanges) this.$nextTick(() => this.$root.querySelector('[data-config-changes] [data-changed]')?.scrollIntoView({ block: 'nearest' }));
      },
      needDiff(){
        if (this.diffReady || !this.dirty || this.base === null) return;
        window.gh?.load?.('kits/text-diff.js').then(() => { this.diffReady = !!window.textDiff; })
          .catch((e) => note(e, 'the changed lines are not shown'));
      },
      get changedRows(){
        if (!this.diffReady || this.base === null || !this.dirty) return [];
        const flat = (t) => { try { return JSON.stringify(JSON.parse(t), null, 2); } catch { return t; } };
        return window.textDiff.numbered(flat(this.base), flat(this.draft));
      },
      get changed(){ return this.changedRows.filter(r => r.type === 'add' || r.type === 'del'); },
      async discard(){ this.base = this.draft; await this.load(); },
      get pinsText(){ return (this.obj.pins || []).join('\n'); },
      set pinsText(v){
        const list = textLines(v);
        if (list) this.obj.pins = list; else delete this.obj.pins;
      },
      setStageList(key, v){
        const list = textLines(v), stage = { ...(this.obj.stage || {}) };
        if (list) stage[key] = list; else delete stage[key];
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
        if (!Array.isArray(list) || list[i] == null) return;
        const entry = typeof list[i] === 'string' ? { path: list[i] } : { ...list[i] };
        if (value === true) entry[key] = true;
        else if (value === false) delete entry[key];
        else if (key === 'path' || String(value).trim()) entry[key] = value;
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
        if (String(value).trim()) entry[key] = value;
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
      formEdited(){ this.draft = RC().print(this.obj); },
      jsonEdited(){
        if (this.err) return;
        this.fromFile();
        this.obj = JSON.parse(this.draft);
        this.broken = '';
      },
      // Writing obj trips the form watch; held off here, so the text being typed
      // or read is not re-serialized under the reader.
      fromFile(){
        this._suppressForm = true;
        this.$nextTick(() => { this._suppressForm = false; });
      },

      async load(){
        const s = Alpine.store('browser');
        const key = s.repo + '@' + s.ref;
        // Opening another repo keeps this one's unsaved draft for the return,
        // under the sha it was read at, so a commit made meanwhile still fails
        // the strict save.
        if (this._key && !this.loading && this.connected && !this.readErr && this.dirty) {
          this._held[this._key] = { draft: this.draft, sha: this.sha };
          if (this._key !== key) Alpine.store('toast')?.('floppy-disk', 'Unsaved edits to ' + this.repo + ' are kept until you return', 'alert-info', 5000);
        }
        this._key = key;
        this.showChanges = false;
        this.repo = s.repo || '';
        this.ref = s.ref || s.defaultRef || 'main';
        if (!s.repo) { this.loading = false; return; }
        this.loading = true;
        // The sha read here rides into save(), so a commit that lands while the
        // editor is open fails the save. A failed read is not an empty file:
        // the form is not drawn and nothing is saved until a read succeeds.
        let r = { config: null, sha: null, broken: '' }, readErr = '';
        try {
          if (!RC()) await window.gh.load('kits/repo-config.js');
          r = await job('settings file', () => RC().read(new window.GH({ token: this.hasToken() ? window.TOKEN : '', repo: s.repo, ref: this.ref })));
        } catch (e) { readErr = 'could not read .web-tools.json (' + (e?.message || e) + ')'; note(e, 'the settings of ' + s.repo + ' are not shown'); }
        if (this._key !== key) return;   // the repo changed while this was in flight
        this.fromFile();
        this.sha = r.sha; this.readErr = readErr; this.broken = r.broken;
        this.connected = !!r.config || !!r.broken;
        this.obj = JSON.parse(JSON.stringify(r.config || RC()?.TEMPLATE || {}));
        this.draft = r.broken ? r.text : RC()?.print(this.obj) || '{}';
        this.base = this.connected ? this.draft : null;
        const held = this._held[key];
        if (held && this.connected) { delete this._held[key]; this.draft = held.draft; this.sha = held.sha; this.jsonEdited(); }
        this.tab = this.broken ? 'json' : 'settings';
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
        // Another repository can be opened, or this draft typed in, while the
        // save is out: what comes back is about the file and the text sent.
        const { _key: key, repo, draft } = this, config = JSON.parse(draft);
        this.saving = true;
        try {
          const sha = await RC().save(new window.GH({ token: window.TOKEN || '', repo, ref: this.ref }), config, this.sha);
          if (toast) toast('check-circle', 'Config saved' + (this._key === key ? '' : ' for ' + repo), 'alert-success', 4000);
          if (this._key === key) {
            this.sha = sha;
            this.connected = true;
            this.base = RC().print(config);
            if (this.draft === draft) { this.obj = config; this.draft = this.base; }
          } else if (this._held[key]?.draft === draft) delete this._held[key];
          else if (this._held[key]) this._held[key].sha = sha;
          // The shell rebuilds the config cache and reloads the estate / sidebar
          // on this event (the same one the header dialog fires); the via tag
          // lets this view skip re-reading its own write.
          document.dispatchEvent(new CustomEvent('web-tools:config-saved', { detail: { repo, via: 'config-view' } }));
        } catch (e) {
          if (toast) toast('warning', RC().saveFailed(e, 'Discard these edits to see that change.'), 'alert-error', 8000);
        } finally {
          this.saving = false;
        }
      },
    };
  });
});
