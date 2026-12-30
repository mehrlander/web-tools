document.addEventListener('alpine:init', function() {
  Alpine.data('repo', function(opts) {
    opts = opts || {};
    const inline = !!opts.inline;
    const refDropdown = `
              <div class="dropdown-content z-10 p-3 shadow-lg bg-base-200 rounded-box w-80 mt-1 border border-base-300">
                <div class="text-sm font-bold mb-1.5 opacity-70">Switch ref (branch / tag / SHA)</div>
                <div class="flex gap-1.5 mb-2">
                  <input type="text" x-model="refInput" placeholder="branch-name or sha or full URL"
                    class="input input-xs input-bordered flex-1 font-mono text-sm"
                    @keyup.enter="applyRefInput(); $el.closest('details').open = false">
                  <button @click="applyRefInput(); $el.closest('details').open = false" :disabled="!refInput.trim()" class="btn btn-xs btn-primary">Go</button>
                </div>
                <div x-show="defaultRef && ref !== defaultRef" class="mb-2">
                  <button @click="setRef(defaultRef); $el.closest('details').open = false" class="btn btn-xs btn-ghost gap-1 w-full">
                    <i class="ph ph-arrow-counter-clockwise"></i>
                    Back to <span class="font-mono" x-text="defaultRef"></span>
                  </button>
                </div>
                <div class="text-sm font-bold mb-1 opacity-70">Branches</div>
                <div x-show="$store.browser.branchesLoading" class="flex justify-center py-2">
                  <span class="loading loading-dots loading-xs opacity-50"></span>
                </div>
                <div x-show="!$store.browser.branchesLoading" class="max-h-48 overflow-y-auto">
                  <template x-for="b in $store.browser.branches" :key="b.name">
                    <a @click="setRef(b.name); $el.closest('details').open = false" class="flex items-center gap-1 p-1 hover:bg-base-300 rounded cursor-pointer text-sm font-mono"
                      :class="b.name === ref ? 'bg-primary/10 text-primary font-bold' : ''">
                      <i class="ph ph-git-branch text-sm opacity-50"></i>
                      <span class="truncate" x-text="b.name"></span>
                    </a>
                  </template>
                  <div x-show="!$store.browser.branchesLoading && !$store.browser.branches.length" class="text-sm opacity-50 py-1">No branches loaded.</div>
                </div>
              </div>`;
    const repoDropdown = `
              <div class="dropdown-content z-10 py-2 shadow-lg bg-base-200 rounded-box w-80 max-h-[32rem] overflow-y-auto mt-1 border border-base-300">
                <div class="text-[12px] font-bold uppercase tracking-wider opacity-40 px-3 mb-1" x-text="owner"></div>
                <template x-for="r in repos" :key="r.name">
                  <a @click="pick(r)" class="flex items-start gap-2.5 px-3 py-2 cursor-pointer hover:bg-base-300 transition-colors"
                    :class="r.name === name ? 'bg-primary/10' : ''">
                    <i class="ph text-base shrink-0 mt-0.5" :class="r.private ? 'ph-lock-simple opacity-40' : 'ph-globe-simple opacity-25'"></i>
                    <div class="min-w-0 flex-1">
                      <div class="font-mono text-base truncate" :class="r.name === name ? 'text-primary font-semibold' : ''" x-text="r.name"></div>
                      <div class="flex items-center gap-2 mt-0.5 text-[12px] text-base-content/40 leading-tight">
                        <span x-show="r.language" x-text="r.language"></span>
                        <span x-show="r.stargazers_count" class="flex items-center gap-0.5"><i class="ph ph-star text-[11px]"></i><span x-text="r.stargazers_count"></span></span>
                        <span x-show="r.pushed_at" x-text="gh.ago(r.pushed_at)"></span>
                      </div>
                    </div>
                  </a>
                </template>
                <div x-show="!repos.length" class="text-sm opacity-40 px-3 py-2">No repositories loaded.</div>
              </div>`;
    // The dialog has two scopes. With a repository it has three tabs, about
    // dlg.repo, which need not be the open one:
    //   Info      repo facts + token + a Public-browse shortcut
    //   Settings  its .web-tools.json as a form (the common fields)
    //   Config    the same file as raw JSON
    // Asked for with { estate: true } it is the account panel: the token control
    // alone. The box keeps its size, so switching tabs never resizes it. The
    // Config view edits the open repository's file with every field; both read
    // and save it through kits/repo-config.js.
    const RC = () => window.RepoConfig;
    const job = (what, fn) => window.GH.job('Repository: ' + what, fn);
    const note = (e, why) => window.__note?.(e, { where: 'alpineComponents/repo.js', why });
    let opened = 0;   // how often the dialog was opened
    // Both scopes hold it, interpolated rather than bound with x-html, which
    // would not wire its input and buttons.
    const authBlock = `
                <div>
                  <div x-show="auth" class="flex items-center justify-between gap-2 text-sm">
                    <div class="flex items-center gap-2">
                      <i class="ph ph-shield-check text-success"></i>
                      <span>Authenticated as <span class="font-mono" x-text="user"></span></span>
                    </div>
                    <button @click="clearToken()" class="text-[12px] text-base-content/40 hover:text-error underline">clear</button>
                  </div>
                  <div x-show="!auth" class="flex flex-col gap-1.5">
                    <div class="flex items-center gap-2 text-sm">
                      <i class="ph" :class="tokenExpired ? 'ph-warning text-warning' : 'ph-globe text-base-content/40'"></i>
                      <span x-text="tokenExpired ? 'Token expired, enter a new one' : 'Public access only, paste a token for auth'"></span>
                    </div>
                    <div class="flex items-center gap-1.5">
                      <input type="password" x-model="tokenInput" placeholder="ghp_..." class="input input-xs input-bordered flex-1 font-mono text-sm" @keyup.enter="saveToken()">
                      <button @click="saveToken()" :disabled="!tokenInput" class="btn btn-xs btn-primary">Save</button>
                    </div>
                    <div data-token-note class="text-sm text-error" :class="tokenNote ? '' : 'hidden'" x-text="tokenNote"></div>
                    <a href="https://github.com/settings/tokens/new?scopes=repo&description=web-tools"
                       target="_blank" rel="noopener" class="link link-primary text-sm flex items-center gap-1 w-fit">
                      <i class="ph ph-arrow-square-out"></i>Get a token</a>
                  </div>
                  <!-- Inside the app only: the view that explains the token,
                       holds the browser note and lists what this origin stores. -->
                  <button type="button" x-show="!!window.__app?.goHere"
                          @click="document.getElementById('repoModal')?.close(); window.__app.goHere()"
                          class="link link-hover text-sm text-base-content/60 flex items-center gap-1 w-fit mt-2">
                    <i class="ph ph-browser"></i>This browser</button>
                </div>`;
    const dialogHtml = `
        <dialog id="repoModal" class="modal" onclick="if(event.target===this)this.close()">
          <template x-if="dlgSeen">
          <!-- Fixed box height in repo scope, so switching tabs never resizes
               the dialog. The account panel has no tabs and one short control,
               so it sizes to its content instead of standing mostly empty. -->
          <div class="modal-box shadow-none border border-base-300 bg-base-100 p-0 w-[32rem] max-w-[calc(100vw-2rem)] max-h-[calc(100vh-4rem)] flex flex-col overflow-hidden"
               :class="dlg.estate ? '' : 'h-[34rem]'">
            <!-- Header: target repo + tab switch (fixed). In estate scope the
                 title reads "Account" and the tabs are hidden, since the panel
                 is about the token, not a repo. In repo scope the repo name
                 links to GitHub. -->
            <div class="flex items-center justify-between gap-2 p-4 pb-2 shrink-0">
              <div class="min-w-0">
                <div x-show="dlg.estate" class="font-mono text-base font-bold flex items-center gap-1.5">
                  <i class="ph ph-key text-primary"></i>Account
                </div>
                <a x-show="!dlg.estate" :href="window.RepoAddress.github.tree(dlg.repo, dlg.ref)" target="_blank"
                   rel="noopener" class="font-mono text-base font-bold truncate flex items-center gap-1 hover:text-primary transition-colors">
                  <span class="truncate" x-text="dlg.repo"></span>
                  <i class="ph ph-github-logo text-sm opacity-50 shrink-0"></i>
                </a>
                <div x-show="!dlg.estate" class="text-[12px] text-base-content/40 font-mono leading-tight" x-text="dlg.ref"></div>
              </div>
              <div x-show="!dlg.estate" class="join shrink-0">
                <button @click="dlgTab('info')" class="btn btn-xs btn-square join-item" data-title-tip="Info" aria-label="Info"
                        :class="tab==='info' ? 'btn-primary btn-active' : 'btn-ghost'">
                  <i class="ph ph-info text-base"></i></button>
                <button @click="dlgTab('settings')" class="btn btn-xs btn-square join-item" data-title-tip="Settings" aria-label="Settings"
                        :class="tab==='settings' ? 'btn-primary btn-active' : 'btn-ghost'">
                  <i class="ph ph-sliders-horizontal text-base"></i></button>
                <button @click="dlgTab('config')" class="btn btn-xs btn-square join-item" data-title-tip="Config" aria-label="Config"
                        :class="tab==='config' ? 'btn-primary btn-active' : 'btn-ghost'">
                  <i class="ph ph-code text-base"></i></button>
              </div>
            </div>

            <!-- Body: a flex column filling the fixed box, so the box size is
                 constant across tabs. Info/Settings scroll their content; the
                 Config editor's textarea flexes to fill the height. -->
            <div class="flex-1 min-h-0 px-4 pb-2 flex flex-col">

              <div x-show="dlg.loading" class="flex justify-center py-16">
                <span class="loading loading-dots loading-md opacity-30"></span>
              </div>

              <!-- INFO tab (repo scope): the repo's facts and the token control. -->
              <div x-show="!dlg.loading && !dlg.estate && tab==='info'" class="flex-1 min-h-0 overflow-y-auto flex flex-col">
                <div x-show="dlg.repoObj?.description" class="mb-3 text-sm text-base-content/60 italic" x-text="dlg.repoObj?.description"></div>
                <div x-show="dlg.repoObj" class="flex flex-wrap gap-1.5 mb-3">
                  <span class="badge badge-sm badge-ghost font-mono" x-text="dlg.repoObj?.private ? 'private' : 'public'"></span>
                  <span class="badge badge-sm badge-ghost font-mono" x-text="(dlg.repoObj?.stargazers_count || 0) + ' stars'"></span>
                  <span class="badge badge-sm badge-ghost font-mono" x-text="(dlg.repoObj?.forks_count || 0) + ' forks'"></span>
                  <span class="badge badge-sm badge-ghost font-mono" x-text="dlg.repoObj?.default_branch"></span>
                  <span class="badge badge-sm badge-ghost font-mono" x-text="dlg.repoObj ? 'pushed ' + gh.ago(dlg.repoObj.pushed_at) : ''"></span>
                </div>
                <div class="mb-1">${authBlock}</div>
                <div class="mt-3">
                  <button @click="document.getElementById('repoModal')?.close(); window.__app?.goPublicBrowse(dlg.repo)"
                          class="btn btn-ghost btn-xs gap-1.5 border border-base-300 text-base-content/70">
                    <i class="ph ph-cloud-arrow-down"></i>Browse files (no token, via jsDelivr)</button>
                </div>
              </div>

              <!-- ESTATE scope: the account panel. -->
              <div x-show="!dlg.loading && dlg.estate" class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 pt-1">
                <div class="text-sm text-base-content/50">
                  Account-level: the GitHub token this browser reads and writes with, not any one repo.
                  Choose Config in a repo's menu to edit that repo.
                </div>
                ${authBlock}
              </div>

              <!-- Shared editor header: the config's fully-qualified path and an
                   info link to the docs, for both editing tabs. No bottom notes. -->
              <div x-show="!dlg.loading && (tab==='settings' || tab==='config')" class="flex items-center gap-2 mb-3">
                <i class="ph ph-file-code text-base text-base-content/40 shrink-0"></i>
                <span class="font-mono text-sm text-base-content/60 truncate"
                      :data-title-tip="dlg.repo + '/.web-tools.json'"
                      x-text="dlg.repo + '/.web-tools.json'"></span>
                <span x-show="!dlg.sha && !dlg.readErr" data-config-new class="badge badge-ghost badge-xs shrink-0">new</span>
                <div class="grow"></div>
                <a :href="window.RepoAddress.github.blob('mehrlander/web-tools', 'main', 'docs/manifest.md')" target="_blank" rel="noopener"
                   class="text-base-content/40 hover:text-primary transition-colors shrink-0"
                   data-title-tip="Config format &amp; fields"><i class="ph ph-info text-base leading-none"></i></a>
              </div>
              <!-- No form over a file that could not be read: what is typed there
                   could not be saved. A file that is not JSON shows its text. -->
              <div :class="!dlg.loading && !dlg.estate && tab!=='info' && (dlg.readErr || dlg.broken) ? 'flex' : 'hidden'" data-config-problem
                   class="items-center gap-2 flex-wrap text-sm text-error mb-2">
                <i class="ph ph-warning shrink-0"></i><span class="min-w-0 break-words" x-text="dlg.readErr || dlg.broken"></span>
                <button :class="dlg.readErr ? '' : 'hidden'" @click="openDialog(dlg.repo, { tab })" class="btn btn-ghost btn-xs">Read again</button>
              </div>
              <!-- SETTINGS tab: the config as a form -->
              <div x-show="!dlg.loading && !dlg.readErr && tab==='settings'" class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2">
                <div class="flex items-center gap-5 flex-wrap">
                  <label class="flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" class="checkbox checkbox-xs" x-model="dlg.obj.estate">
                    <span class="font-semibold">On dashboard</span>
                  </label>
                </div>
                <div class="flex gap-2">
                  <div class="flex flex-col gap-1 flex-1 min-w-0">
                    <span class="text-[13px] font-semibold text-base-content/60 flex items-center gap-1">
                      <span class="inline-flex" x-html="markPreview(dlg.obj)"></span>Icon</span>
                    <input x-model="dlg.obj.icon" placeholder="ph-bookmark-simple"
                           autocapitalize="off" autocorrect="off" spellcheck="false"
                           class="input input-xs input-bordered font-mono text-sm">
                  </div>
                  <div class="flex flex-col gap-1 flex-1 min-w-0">
                    <span class="text-[13px] font-semibold text-base-content/60">Group</span>
                    <input x-model="dlg.obj.group" placeholder="core, data, …"
                           autocapitalize="off" autocorrect="off" spellcheck="false"
                           class="input input-xs input-bordered text-sm">
                  </div>
                  <div class="flex flex-col gap-1 w-16 shrink-0">
                    <span class="text-[13px] font-semibold text-base-content/60">Order</span>
                    <input type="number" x-model.number="dlg.obj.order" placeholder="0"
                           class="input input-xs input-bordered text-sm">
                  </div>
                </div>
                <div class="flex flex-col gap-1">
                  <span class="text-[13px] font-semibold text-base-content/60">Note</span>
                  <textarea x-model="dlg.obj.note" rows="2" placeholder="one-line description (overrides GitHub's)"
                            class="textarea textarea-bordered text-sm leading-snug"></textarea>
                </div>
                <!-- The rest of the mark (lib/kits/repo-mark.js), as on the
                     config view: a drawn SVG, a tone, the glyph's weight. -->
                <div class="flex gap-2">
                  <div class="flex flex-col gap-1 flex-1 min-w-0">
                    <span class="text-[13px] font-semibold text-base-content/60">Mark</span>
                    <input x-model="dlg.obj.mark" placeholder="an .svg path (optional)"
                           autocapitalize="off" autocorrect="off" spellcheck="false"
                           class="input input-xs input-bordered font-mono text-sm">
                  </div>
                  <div class="flex flex-col gap-1 w-24 shrink-0">
                    <span class="text-[13px] font-semibold text-base-content/60">Tone</span>
                    <select x-model="dlg.obj.tone" class="select select-xs select-bordered text-sm">
                      <option value="">none</option>
                      <template x-for="t in markTones" :key="t"><option :value="t" x-text="t"></option></template>
                    </select>
                  </div>
                  <div class="flex flex-col gap-1 w-24 shrink-0">
                    <span class="text-[13px] font-semibold text-base-content/60">Weight</span>
                    <select x-model="dlg.obj.weight" class="select select-xs select-bordered text-sm">
                      <option value="">default</option>
                      <template x-for="w in markWeights" :key="w"><option :value="w" x-text="w"></option></template>
                    </select>
                  </div>
                </div>
                <div class="flex flex-col gap-1">
                  <span class="text-[13px] font-semibold text-base-content/60">Landing</span>
                  <input x-model="dlg.obj.landing" placeholder="pages/landing.html (optional)"
                         autocapitalize="off" autocorrect="off" spellcheck="false"
                         class="input input-xs input-bordered font-mono text-sm">
                </div>
                <div class="flex flex-col gap-1">
                  <span class="text-[13px] font-semibold text-base-content/60">Pins (one per line)</span>
                  <textarea x-model="pinsText" rows="2" spellcheck="false"
                            placeholder="pages&#10;docs/CONVENTIONS.md"
                            class="textarea textarea-bordered font-mono text-sm leading-snug"></textarea>
                </div>
              </div>

              <!-- CONFIG tab: the whole file as raw JSON, filling the height -->
              <div x-show="!dlg.loading && !dlg.readErr && tab==='config'" class="flex-1 min-h-0 flex flex-col gap-1">
                <textarea x-model="dlg.draft" spellcheck="false"
                  class="textarea textarea-bordered w-full flex-1 min-h-0 resize-none font-mono text-sm leading-snug"
                  :class="dlgErr && 'textarea-error'" placeholder="{ }"></textarea>
                <div class="flex items-center justify-between gap-2 min-h-[1.25rem] shrink-0">
                  <span x-show="dlgErr" class="text-error text-sm flex items-center gap-1 min-w-0">
                    <i class="ph ph-warning shrink-0"></i><span class="truncate" x-text="dlgErr"></span></span>
                  <span x-show="!dlgErr" class="text-success text-sm flex items-center gap-1">
                    <i class="ph ph-check"></i>Valid JSON</span>
                  <button @click="dlgFormat()" :disabled="!!dlgErr" class="btn btn-ghost btn-xs shrink-0">Format</button>
                </div>
              </div>
            </div>

            <!-- Footer (fixed) -->
            <div class="flex items-center gap-2 p-4 pt-2 border-t border-base-300 shrink-0">
              <button x-show="(tab==='settings' || tab==='config') && !auth" @click="dlgTab('info')" class="text-[13px] text-primary underline mr-auto">Sign in to save</button>
              <div class="grow"></div>
              <button onclick="repoModal.close()" class="btn btn-ghost text-sm">Done</button>
              <button x-show="tab==='settings' || tab==='config'" @click="dlgSave()" :disabled="!!dlgErr || dlg.loading || !!dlg.readErr || dlg.saving || !auth"
                      class="btn btn-primary text-sm gap-1.5">
                <span x-show="dlg.saving" class="loading loading-spinner loading-xs"></span>
                <span x-text="dlg.saving ? 'Saving…' : 'Save'"></span>
              </button>
            </div>
          </div>
          </template>
        </dialog>`;
    return {
      description: 'Repo picker with branch/tag/SHA switching for the GitHub browser store',

      template: (inline ? `
        <!-- Headless in the app's header: the component is the repo/auth
             controller and hosts the token dialog (appended below), but renders
             no visible readout of its own. The open repo is shown at the top of
             the app's sidebar, so a header copy was redundant; callers on the
             page open the dialog via __repo.openDialog() (the Repos dashboard's
             account control, Config in a repository's menu). -->`
      : `
        <div class="mb-4 border-b border-base-200 pb-3">
          <div class="flex items-center justify-between">
            <div class="flex items-baseline gap-2 text-xl font-bold font-mono flex-wrap">
              <span class="text-base-content/70" x-text="owner||'Select'"></span>
              <span class="text-base-content/30">/</span>
              <details class="dropdown dropdown-bottom" data-auto-close>
                <summary class="hover:text-primary cursor-pointer flex items-center gap-1">
                  <span x-text="name||'Repository...'"></span>
                  <i class="ph ph-caret-down text-sm opacity-50" style="text-decoration:none"></i>
                </summary>
                ${repoDropdown}
              </details>
              <span class="text-base-content/30 text-base" x-show="repo">@</span>
              <details class="dropdown dropdown-bottom" x-show="repo" @toggle="if($event.target.open) $store.browser.ensureBranches()">
                <summary class="cursor-pointer flex items-center gap-1 text-base"
                  :class="offMain ? 'text-warning' : 'text-base-content/70'">
                  <i class="ph" :class="offMain ? 'ph-git-branch' : 'ph-git-commit'" style="text-decoration:none"></i>
                  <span x-text="ref||'main'"></span>
                  <i class="ph ph-caret-down text-sm opacity-50" style="text-decoration:none"></i>
                </summary>
                ${refDropdown}
              </details>
            </div>
            <!-- A NOTE, since the icon alone is the fact: which of three auth
                 states this session is in. A daisyUI tooltip carried it to a
                 mouse and to nothing else, so on a phone a shield and a globe
                 were two glyphs with no legend. The tap still opens the dialog,
                 which is where the state can be changed. -->
            <button @click="openDialog()" class="flex items-center gap-1 btn btn-ghost"
                    :aria-label="auth?'Authenticated as '+user:(tokenExpired?'Token expired':'Public access only')"
                    :data-title-tip="auth?'Authenticated: '+user:(tokenExpired?'Token expired':'Public only')">
              <i class="ph text-xl" :class="auth?'ph-shield-check text-success':(tokenExpired?'ph-warning text-warning':'ph-globe text-base-content/50')"></i>
              <span x-show="auth" class="text-sm text-base-content/50 hidden sm:inline" x-text="user"></span>
            </button>
          </div>
          <div x-show="offMain" class="mt-2 alert alert-warning py-1.5 px-3 text-sm flex items-center gap-2">
            <i class="ph ph-warning"></i>
            <span>On <span class="font-mono font-bold" x-text="ref"></span>, not <span class="font-mono" x-text="defaultRef"></span>.</span>
          </div>
        </div>`) + dialogHtml,

      repos: [],
      owner: '',
      name: '',
      repo: '',
      repoObj: null,
      auth: false,
      user: '',
      tokenInput: '',
      tokenNote: '',
      tokenExpired: false,
      reposErr: '',     // why the list of repositories is empty, when a read failed
      ref: '',
      defaultRef: '',
      refInput: '',
      tab: 'info',
      dlgSeen: false,
      // The dialog's own state, so opening it for a repository that is not open
      // navigates nowhere. `obj` is the form's object and `draft` the raw JSON,
      // synced on a change of tab. `readErr` is a failed read, which also keeps
      // Save off; `broken` says the file is there and is no JSON object.
      dlg: { repo: '', ref: 'main', repoObj: null, sha: null, readErr: '', broken: '',
             gh: null, obj: {}, draft: '{}', loading: false, saving: false, estate: false },

      init() {
        this.$root.__repo = this;
        window.mountTemplate(this);
        // The title-tip kit, for the auth glyph's legend. Delegated, so arriving
        // after the header is drawn costs nothing.
        if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js');
      },

      get gh() {
        return Alpine.store('browser').gh;
      },

      // Its box is drawn from the first opening, before the dialog shows, which puts
      // the focus on what is in it.
      dlgShow() {
        this.dlgSeen = true;
        this.$nextTick(() => { try { document.getElementById('repoModal')?.showModal(); } catch {} });
      },
      // ── The dialog: Info / Settings / Config for dlg.repo. An answer that comes
      // after the dialog was opened again is dropped.
      async openDialog(repo, opts = {}) {
        const target = repo || this.repo || '', dlg = this.dlg;
        const n = ++opened, gone = () => n !== opened;
        dlg.estate = opts.estate === true;
        this.tab = opts.tab || 'info';
        dlg.repo = target;
        this.dlgShow();
        if (dlg.estate || !target) { dlg.loading = false; return; }
        dlg.loading = true;
        dlg.readErr = dlg.broken = ''; dlg.sha = dlg.repoObj = null; dlg.ref = 'main';
        try {
          // Metadata: reuse the open repo's, else one direct read.
          const about = target === this.repo && this.repoObj
            || await job('the repository in the dialog', () => this.gh.req('/repos/' + target, { quiet: true }));
          if (gone()) return;
          dlg.repoObj = about;
          dlg.ref = (target === this.repo && this.defaultRef) || about.default_branch || 'main';
          await this.dlgLoadConfig(target, dlg.ref, gone);
        } catch (e) {
          // Without its default branch a file on another one would read as missing.
          if (gone()) return;
          dlg.readErr = 'could not read ' + target + ' (' + (e?.message || e) + ')';
          note(e, 'the dialog has no facts or settings for ' + target);
        }
        if (!gone()) dlg.loading = false;
      },
      async dlgLoadConfig(repo, ref, gone = () => false) {
        const g = new window.GH({ token: this.gh?.token || '', repo, ref });
        // As in alpineComponents/config.js: the sha read here makes the save
        // strict, and a failed read blocks it.
        let r = { config: null, sha: null, broken: '' }, readErr = '';
        try {
          if (!RC()) await window.gh.load('kits/repo-config.js');
          r = await job('settings file', () => RC().read(g));
        } catch (e) { readErr = 'could not read .web-tools.json (' + (e?.message || e) + ')'; note(e, 'the settings of ' + repo + ' are not shown'); }
        if (gone()) return;
        const obj = JSON.parse(JSON.stringify(r.config || RC()?.TEMPLATE || {}));
        Object.assign(this.dlg, { gh: g, sha: r.sha, readErr, broken: r.broken, obj, draft: r.broken ? r.text : RC()?.print(obj) || '{}' });
        if (r.broken && this.tab === 'settings') this.tab = 'config';
      },
      // Only the raw-JSON (Config) tab can be malformed; the Settings form is
      // always valid.
      get dlgErr() {
        return this.tab === 'config' ? RC()?.problem(this.dlg.draft) || '' : '';
      },
      // Switch tabs, syncing the two editors: entering Config renders the form's
      // object as JSON, and leaving it reads the JSON back. JSON that does not
      // parse has nowhere else to be kept, so it stays on screen.
      dlgTab(name) {
        if (this.dlg.broken && name === 'settings') name = 'config';
        if (name === this.tab || this.dlgErr) return;
        if (this.tab === 'config') { this.dlg.obj = JSON.parse(this.dlg.draft); this.dlg.broken = ''; }
        if (name === 'config' && !this.dlg.broken) this.dlg.draft = RC()?.print(this.dlg.obj) || '{}';
        this.tab = name;
      },
      dlgFormat() { if (!this.dlgErr) this.dlg.draft = JSON.stringify(JSON.parse(this.dlg.draft), null, 2); },
      // Pins as a newline list, held as typed (a save trims it); stage and any
      // other structured field are edited in JSON.
      get pinsText() { return (this.dlg.obj.pins || []).join('\n'); },
      set pinsText(v) {
        if (v) this.dlg.obj.pins = v.split('\n'); else delete this.dlg.obj.pins;
      },
      // The Icon field's preview, as on the config view (config.js markPreview).
      markPreview(o) { return window.RepoMark?.html(window.RepoMark.spec({ ...o, mark: '' })) || ''; },
      get markTones() { return Object.keys(window.RepoMark?.TONES || {}); },
      get markWeights() { return Object.keys(window.RepoMark?.WEIGHTS || {}); },
      async dlgSave() {
        if (this.dlgErr || !this.auth || this.dlg.loading) return;
        const toast = Alpine.store('toast');
        const dlg = this.dlg, { repo } = dlg;
        if (dlg.readErr) {
          if (toast) toast('warning', 'Not saved: ' + dlg.readErr + '. Reopen the dialog, then save again.', 'alert-error', 6000);
          return;
        }
        dlg.saving = true;
        try {
          const config = this.tab === 'config' ? JSON.parse(dlg.draft) : RC().clean(dlg.obj);
          const sha = await RC().save(dlg.gh, config, dlg.sha);
          if (dlg.repo === repo) { dlg.sha = sha; dlg.broken = ''; }
          if (toast) toast('check-circle', 'Config saved for ' + repo, 'alert-success', 4000);
          // The shell re-reads configs, refreshes the cache, and reloads the
          // estate / quick-link row on this event.
          document.dispatchEvent(new CustomEvent('web-tools:config-saved', { detail: { repo } }));
        } catch (e) {
          if (toast) toast('warning', RC().saveFailed(e, 'Reopen the dialog to see that change, then save again.'), 'alert-error', 8000);
        } finally {
          dlg.saving = false;
        }
      },
      get offMain() {
        return !!(this.ref && this.defaultRef && this.ref !== this.defaultRef);
      },
      // quiet: identity + repo-list failures stay non-fatal (no modal, no
      // gh-auth prompt takeover), for pages that already picked a repo
      // directly (pickByName) and only want the dropdown populated.
      async setup(gh, opts = {}) {
        const quiet = !!opts.quiet;
        const hasToken = !!gh.headers.Authorization;
        if (hasToken) {
          try {
            this.user = (await job('sign-in', () => gh.req('/user', { quiet }))).login;
            this.auth = true;
            this.tokenExpired = false;
            // The "last accepted" the This browser view reports.
            window.ghAuth?.noteAccepted?.(this.user, gh.headers.Authorization);
          } catch(e) {
            // Only GitHub's refusal of the token signs the reader out. After any
            // other failure the last sign-in it accepted stands.
            this.tokenExpired = e?.status === 401;
            this.user = !this.tokenExpired && window.ghAuth?.meta?.()?.login || '';
            this.auth = !!this.user;
            if (!this.tokenExpired) note(e, this.auth ? 'the sign-in shown is the last one GitHub accepted' : 'the sign-in could not be checked');
          }
        } else {
          this.auth = false;
          this.tokenExpired = false;
          this.user = '';
        }
        // Signed out there is no account to list.
        this.reposErr = '';
        if (!hasToken) { this.repos = []; return; }
        try {
          this.repos = await job('the account\'s repositories', () => gh.repos(undefined, { quiet }));
        } catch(e) {
          this.repos = [];
          this.reposErr = 'the repository list could not be read (' + (e?.message || e) + ')';
          note(e, 'no repository is offered to pick');
          if (quiet) return;
          const toast = Alpine.store('toast');
          if (toast) {
            if (e.status === 401) toast('warning', 'Token rejected — paste a new one', 'alert-error', 6000);
            else if (e.status === 403) toast('warning', 'GitHub rate-limited this IP — add a token', 'alert-error', 6000);
            else toast('warning', 'Could not load repos: ' + (e.message || e), 'alert-error', 6000);
          }
          this.dlgShow();
          return;
        }
        // Don't clobber a repo the page already picked (e.g. from URL state)
        // while this ran in the background.
        if (!this.repo && this.repos[0]) this.pick(this.repos[0]);
      },

      // Pick a repo by name without listing anyone's repos first: the
      // identity-free boot path. /repos/<name> works unauthenticated for
      // public repos; if even that fails, a minimal stub lets browsing
      // proceed and the file tree becomes the real reachability test.
      // `defaultRef` is the default branch where the caller knows it: the repository
      // opens at once, and its facts, such as its description, follow.
      async pickByName(fullName, opts = {}) {
        const [login, name] = fullName.split('/'), still = () => !opts.still || opts.still();   // another may be asked for during the read
        const bare = { full_name: fullName, name, owner: { login }, default_branch: opts.defaultRef || opts.ref || 'main', private: false };
        const read = job('open ' + fullName, () => this.gh.req('/repos/' + fullName, { quiet: true }))
          .catch(e => note(e, fullName + ' is opened without its facts, on ' + (opts.ref || 'main')));
        if (!opts.defaultRef) {
          const target = await read || bare;
          if (!still()) return null;
          await this.pick(target, opts);
          return target;
        }
        await this.pick(bare, opts);
        read.then(r => {
          if (!r || !still() || this.repo !== fullName) return;
          if (r.full_name !== fullName || r.default_branch !== opts.defaultRef) return this.pick(r, opts);
          this.repoObj = Alpine.store('browser').repoObj = r;
        });
        return bare;
      },

      async saveToken() {
        const t = this.tokenInput.trim();
        if (!t) return;
        this.tokenNote = window.ghAuth.looksLikeToken(t) ? ''
          : 'Not a token shape: ' + t.length + ' characters; expected ghp_, github_pat_ or 40 hex';
        if (this.tokenNote) return;
        if (!window.ghAuth.save(t)) { Alpine.store('toast')?.('warning', window.ghAuth.NOT_SAVED, 'alert-error', 6000); return; }
        this.tokenInput = '';
        if (!window.__app) location.reload();   // the app has its views read again (tokenSaved)
      },

      async clearToken() {
        if (window.ghAuth.signOut()) location.reload();
      },

      async pick(r, opts = {}) {
        this.repo = r.full_name;
        this.owner = r.owner.login;
        this.name = r.name;
        this.repoObj = r;
        this.defaultRef = r.default_branch || 'main';
        this.ref = opts.ref || this.defaultRef;
        const gh = Alpine.store('browser').gh;
        gh.repo = r.full_name;
        gh.ref = this.ref;
        Alpine.store('browser').repo = r.full_name;
        Alpine.store('browser').repoObj = r;
        Alpine.store('browser').activeFile = null;
        Alpine.store('browser').ref = this.ref;
        Alpine.store('browser').defaultRef = this.defaultRef;
        Alpine.store('browser').resetBranches();
      },

      setRef(ref) {
        if (!ref || ref === this.ref) return;
        this.ref = ref;
        // The store owns the actual switch (gh instance, persistence, toast);
        // this component just mirrors it for its own template state.
        Alpine.store('browser').setRef(ref);
      },

      applyRefInput() {
        const v = this.refInput.trim();
        if (!v) return;
        if (v.startsWith('http')) {
          const gh = Alpine.store('browser').gh;
          const parsed = gh && gh.parseUrl ? gh.parseUrl(v) : null;
          if (parsed && parsed.repo === this.repo) {
            this.setRef(parsed.ref || this.defaultRef);
          } else if (parsed) {
            Alpine.store('toast')('warning',
              'URL points to ' + parsed.repo + ', current repo is ' + this.repo, 'alert-warning', 4000);
          }
        } else {
          this.setRef(v);
        }
        this.refInput = '';
      }
    };
  });
});
