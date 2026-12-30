// Public browse: a no-token file browser for any PUBLIC GitHub repo. The
// listing is one anonymous GitHub API call (GH.flatTree, git trees recursive)
// and a file's bytes come from raw.githubusercontent (GH.rawUrl), which is not
// rate-limited. This is the intentional non-auth capability of the app: the
// GitHub API allows 60 anonymous requests an hour, and a browse spends one of
// them rather than one per folder. It works signed in too, but earns its place
// in the public case. Limits: public repos only, and a repo too large for one
// tree response lists truncated. Registered as Alpine.data('publicBrowse').
document.addEventListener('alpine:init', function() {
  Alpine.data('publicBrowse', function() {

    // Text this pane will inline-preview: a small extension whitelist and a size
    // cap, so we never pull a multi-MB binary into a <pre>. Anything else gets a
    // "open raw / on GitHub" card instead of an inline body.
    const TEXT_EXT = /\.(md|markdown|txt|json|jsonc|js|mjs|cjs|ts|tsx|jsx|css|scss|html|htm|xml|svg|yml|yaml|toml|ini|cfg|conf|sh|bash|zsh|py|rb|go|rs|c|h|cpp|java|php|sql|csv|tsv|lock|gitignore|env|map)$/i;
    const PREVIEW_MAX = 256 * 1024;
    const PAGE = 150;
    const STEP = 200;
    let fMemo = { files: null, q: null, out: [] };
    // Which listing and which file were asked for last: an earlier one that
    // answers late changes nothing.
    let listing = 0, opening = 0;
    const job = (what, fn) => window.GH.job('Public browse: ' + what, fn);
    const note = (e, why) => window.__note?.(e, { where: 'alpineComponents/public-browse.js', why });

    return {
      description: 'No-token public-repo file browser, read through one GitHub tree call and raw.githubusercontent, the rate-safe non-auth capability of the app',

      input: '',
      repo: '',
      ref: 'main',
      files: [],
      totalSize: 0,
      filter: '',
      limit: PAGE,
      loading: false,
      error: '',
      sel: '',
      preview: { path: '', text: '', size: 0, loading: false, error: '', binary: false },

      template: `
        <div class="mx-auto max-w-5xl px-1">
          <div class="mb-4">
            <h1 class="text-lg font-semibold flex items-center gap-2">
              <i class="ph ph-cloud-arrow-down text-primary"></i>Public browse
            </h1>
          </div>

          <div class="flex items-center gap-2 mb-4">
            <label class="input input-bordered flex items-center gap-2 flex-1 font-mono text-base" data-slot="frame:selector">
              <i class="ph ph-git-branch text-base-content/40"></i>
              <input type="text" x-model="input" @keyup.enter="browse()"
                     placeholder="public owner/repo[@ref]" class="grow" />
            </label>
            <button @click="browse()" :disabled="loading" class="btn btn-primary gap-1">
              <i class="ph" :class="loading ? 'ph-circle-notch animate-spin' : 'ph-magnifying-glass'"></i>
              Browse
            </button>
          </div>

          <div data-shown="failed" x-show="error" class="alert alert-warning py-2 px-3 text-base mb-4">
            <i class="ph ph-warning shrink-0"></i><span x-text="error"></span>
          </div>

          <template x-if="!error && files.length">
            <div>
              <div class="flex flex-wrap items-center gap-x-3 text-base text-base-content/50 mb-2">
                <span class="min-w-0 break-all font-mono font-semibold text-base-content/70" x-text="named(repo, /^[0-9a-f]{40}$/.test(ref) ? ref.slice(0, 7) : ref)"></span>
                <span x-text="files.length + (files.truncated ? '+' : '') + ' files'" :data-title-tip="files.truncated ? 'GitHub sent only part of the list' : null" data-public-count></span>
                <span x-text="fmtSize(totalSize)"></span>
                <a :href="window.RepoAddress.github.tree(repo, ref)" target="_blank"
                   class="ml-auto link link-hover flex items-center gap-1">
                  <i class="ph ph-github-logo"></i>GitHub</a>
              </div>

              <!-- data-pattern and data-part declare a List and detail and name
                   its parts (data/ui-units/codebook.md, "Declaring a pattern in
                   markup"); nothing at runtime reads them. aria-current marks
                   the picked path in a standard attribute beside its class. -->
              <div class="grid gap-3 @2xl:grid-cols-2" data-pattern="list-detail">
                <!-- File list -->
                <div class="border border-base-300 rounded-lg overflow-hidden flex flex-col min-h-0 max-h-[35dvh] @2xl:max-h-[70dvh]">
                  <!-- No padding or border on the row: the app hides the label, and
                       find-pill.js reads whether the view is shown off the row. -->
                  <div class="flex shrink-0">
                    <label class="input input-bordered grow m-2 flex items-center gap-2 font-mono" data-slot="frame:search">
                      <i class="ph ph-funnel text-base-content/40"></i>
                      <!-- data-find-input: the way this view's file list is narrowed. -->
                      <input type="text" x-model="filter" placeholder="Files by path" data-find-input data-find-noun="file" :data-find-count="filtered.length" class="grow" />
                    </label>
                  </div>
                  <div class="overflow-y-auto flex-1" data-part="list">
                    <template x-for="f in visible" :key="f.path">
                      <button @click="open(f.path); $nextTick(() => $root.querySelector('[data-part=detail]')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }))"
                              class="w-full flex items-center gap-2 px-2 py-1 text-left hover:bg-base-200 transition-colors"
                              :class="sel === f.path ? 'bg-primary/10' : ''" :aria-current="sel === f.path ? 'true' : 'false'" data-part="item">
                        <i class="ph ph-file text-base text-base-content/40 shrink-0"></i>
                        <span class="flex min-w-0 flex-1 font-mono text-base" :data-title-tip="f.path" data-part="title">
                          <!-- A long path gives up its folder before its name. -->
                          <span x-show="f.path.includes('/')" class="truncate shrink-[9999] text-base-content/50" x-text="f.path.slice(0, f.path.lastIndexOf('/') + 1)"></span>
                          <span class="min-w-0 truncate" x-text="f.path.split('/').pop()"></span></span>
                        <span class="text-base text-base-content/40 shrink-0 font-mono" x-text="fmtSize(f.size)" data-part="meta"></span>
                      </button>
                    </template>
                    <div x-show="more > 0" class="flex items-center gap-2 px-2 py-2 border-t border-base-200 text-sm text-base-content/60" data-public-more>
                      <button type="button" @click="limit += ${STEP}" class="link link-hover flex items-center gap-1" data-public-more-page>
                        <i class="ph ph-caret-down"></i>
                        <span x-text="'Show ' + Math.min(more, ${STEP}) + ' more of ' + more"></span>
                      </button>
                      <button type="button" @click="limit = filtered.length" class="ml-auto link link-hover" data-public-more-all>
                        Show all (<span x-text="filtered.length"></span>)
                      </button>
                    </div>
                    <div x-show="!filtered.length" class="text-base text-base-content/40 p-3 text-center">
                      No paths match "<span x-text="filter"></span>".
                    </div>
                  </div>
                </div>

                <!-- Preview -->
                <div class="border border-base-300 rounded-lg overflow-hidden flex flex-col min-h-0 h-[60dvh] @2xl:h-auto @2xl:max-h-[70dvh]" data-part="detail">
                  <template x-if="sel">
                    <div class="flex flex-col min-h-0 flex-1">
                      <div class="flex items-center gap-2 p-2 border-b border-base-200 shrink-0">
                        <span class="flex min-w-0 flex-1 font-mono text-base" :data-title-tip="sel">
                          <span x-show="sel.includes('/')" class="truncate shrink-[9999] text-base-content/50" x-text="sel.slice(0, sel.lastIndexOf('/') + 1)"></span>
                          <span class="min-w-0 truncate" x-text="sel.split('/').pop()"></span></span>
                        <a :href="rawHref(sel)" target="_blank" class="btn btn-ghost btn-square" data-title-tip="Raw" aria-label="Raw">
                          <i class="ph ph-cloud-arrow-down text-base"></i></a>
                        <a :href="window.RepoAddress.github.blob(repo, ref, sel)" target="_blank"
                           class="btn btn-ghost btn-square" data-title-tip="On GitHub" aria-label="On GitHub">
                          <i class="ph ph-github-logo text-base"></i></a>
                      </div>
                      <div x-show="preview.loading" class="flex justify-center py-10">
                        <span class="loading loading-dots loading-md opacity-30"></span>
                      </div>
                      <div x-show="!preview.loading && preview.error" class="text-base text-warning p-3" x-text="preview.error"></div>
                      <div x-show="!preview.loading && preview.binary" class="text-base text-base-content/50 p-4 flex flex-col gap-2">
                        <span>Not previewed inline (<span x-text="fmtSize(preview.size)"></span>, or a binary type).</span>
                        <a :href="rawHref(sel)" target="_blank" class="link link-primary flex items-center gap-1 w-fit">
                          <i class="ph ph-cloud-arrow-down"></i>Open the raw file</a>
                      </div>
                      <!-- Prose wraps, since its lines are paragraphs; code keeps its lines. -->
                      <pre x-show="!preview.loading && !preview.error && !preview.binary"
                           class="overflow-auto flex-1 text-base leading-snug p-3 font-mono"
                           :class="/\\.(md|markdown|txt)$/i.test(sel) ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : 'whitespace-pre'"><code x-text="preview.text"></code></pre>
                    </div>
                  </template>
                </div>
              </div>
            </div>
          </template>

          <div x-show="!error && !files.length && !loading" class="text-base text-base-content/40 py-10 text-center">
            Enter a public <span class="font-mono">owner/repo</span> and press Browse.
          </div>
        </div>`,

      init() {
        // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
        // what the rows are built from, for the FAB sidebar's Data tab and
        // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
        window.ViewDeclarations?.declare?.('public', { model: /* view-model */ {
          shape: 'collection', row: 'One file in a public repository.',
          key: 'the path inside the repository',
          sources: [
            { source: 'GET /repos/{owner}/{repo}/git/trees/{ref}?recursive=1', kind: 'endpoint', role: 'base', note: 'sent without a token' },
          ],
        } /* /view-model */ });
        window.mountTemplate(this);
        // Seed from a repo an estate card asked to open (publicSeed), else the
        // open repo, else the public default, so a signed-out visitor lands on
        // something rather than a blank box.
        const seed = window.__app?.publicSeed || Alpine.store('browser')?.repo || window.__app?.DEFAULT_REPO || '';
        if (seed) { this.input = seed; this.browse(); }
        this.$watch('filter', () => { this.limit = PAGE; });
        // A card tapped while this is already mounted just changes publicSeed;
        // re-browse to it.
        this.$watch(() => window.__app?.publicSeed, (v) => {
          if (v && v !== this.parse(this.input).repo) { this.input = v; this.browse(); }
        });
      },

      get filtered() {
        const q = this.filter.trim().toLowerCase();
        if (fMemo.files === this.files && fMemo.q === q) return fMemo.out;
        const out = q ? this.files.filter(f => f.path.toLowerCase().includes(q)) : this.files;
        fMemo = { files: this.files, q, out };
        return out;
      },
      get visible() {
        const all = this.filtered;
        return all.length <= this.limit ? all : all.slice(0, this.limit);
      },
      get more() {
        return Math.max(0, this.filtered.length - this.limit);
      },

      // "owner/repo", "owner/repo@ref" or a pasted GitHub address, whose /tree/
      // or /blob/ names the ref: its first part, or first two under an
      // assistant's prefix, since the address does not mark where a branch name
      // ends. ref is '' when none is named; browse() resolves it.
      parse(s) {
        const t = (s || '').trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//, '').replace(/[?#].*$/, '');
        const m = t.match(/^([^/@]+\/[^/@]+)(?:@(.+)|\/(?:tree|blob)\/(.+)|\/.*)?$/);
        if (!m) return { repo: '', ref: '' };
        const at = m[3] || '', prefix = window.AssistantMark?.PREFIX_RE?.exec(at)?.[0] || '';
        return { repo: m[1], ref: m[2] || prefix + at.slice(prefix.length).split('/')[0] };
      },
      named(repo, ref) { return repo + (ref === 'HEAD' ? '' : '@' + ref); },

      async browse() {
        const parsed = this.parse(this.input), repo = parsed.repo;
        // HEAD is the repository's own default branch, whatever it is called.
        const ref = parsed.ref || window.GH.refFor(repo) || 'HEAD', n = ++listing, what = this.named(repo, ref);
        opening++;
        if (!repo) { this.error = 'Enter a repo as owner/repo (optionally owner/repo@ref).'; return; }
        this.loading = true; this.error = ''; this.sel = ''; this.files = []; this.totalSize = 0; this.limit = PAGE;
        this.preview = { path: '', text: '', size: 0, loading: false, error: '', binary: false };
        try {
          const files = await job('files of ' + repo, () => window.GH.flatTree(repo, ref));
          if (n !== listing) return;
          this.repo = repo; this.ref = ref;
          this.files = files.sort((a, b) => a.path.localeCompare(b.path));
          this.totalSize = this.files.reduce((s, f) => s + (f.size || 0), 0);
          // The repository's README stands open until a file is picked, else its first file.
          if (files.length) this.open((files.find(f => /^readme(\.(md|markdown|txt))?$/i.test(f.path)) || files[0]).path);
          else this.error = 'GitHub returned no files for ' + what + '. The ref may be empty.';
        } catch (e) {
          note(e, 'the files of ' + what + ' are not listed');
          if (n !== listing) return;
          // Specific over vague: name why the listing is empty, and what to do.
          if (e.status === 404) {
            this.error = 'GitHub has no public ' + what + '. Without a token it answers for public repos only, '
              + 'so a private repo, a wrong name, and a missing branch all look like this. '
              + 'Check the name, or sign in (shield icon) to browse private repos through the GitHub API.';
          } else if (e.status === 403) {
            this.error = 'GitHub refused the listing (HTTP 403), most likely the 60-an-hour anonymous limit. '
              + 'Try again within the hour, or open the repository in the Files view signed in.';
          } else {
            this.error = 'Could not list ' + what + ' (' + (e.message || e) + ').';
          }
        } finally {
          if (n === listing) this.loading = false;
        }
      },

      rawHref(path) { return new window.GH({ repo: this.repo, ref: this.ref }).rawUrl(path); },

      async open(path) {
        const n = ++opening;
        this.sel = path;
        const f = this.files.find(x => x.path === path);
        const size = f?.size || 0;
        if (!TEXT_EXT.test(path) || size > PREVIEW_MAX) {
          this.preview = { path, text: '', size, loading: false, error: '', binary: true };
          return;
        }
        this.preview = { path, text: '', size, loading: true, error: '', binary: false };
        try {
          const res = await job('read ' + path.split('/').pop(), () => fetch(this.rawHref(path)));
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const text = await res.text();
          if (n !== opening) return;
          this.preview = { path, text, size, loading: false, error: '', binary: false };
        } catch (e) {
          note(e, path + ' is not shown');
          if (n !== opening) return;
          this.preview = { path, text: '', size, loading: false, error: 'Could not fetch this file from raw.githubusercontent (' + (e.message || e) + ').', binary: false };
        }
      },

      fmtSize(n) { return window.Traffic.fmtBytes(n || 0); },
    };
  });
});
