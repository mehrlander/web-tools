// repo-front.js: the open repository's front page (?repo=owner/name), shaped as the
// project view is: the mark with the repo switcher, the name, the badges, and a strip
// of Overview (the README), App, Pages, Files and Atlas.
//
// The open tab and the route into the app are the shell's (landingTab, landingAppRoute),
// since the address holds them; a name not defined here is the shell's.
document.addEventListener('alpine:init', () => {
  // A Phosphor icon by its class, whether a manifest wrote the ph- or not.
  const phIcon = name => name.startsWith('ph-') ? name : 'ph-' + name;
  const TEMPLATE = `
      <div class="shrink-0 px-6 pt-6">
        <!-- Masthead -->
        <div class="flex items-center gap-2.5 min-w-0">
          <button @click="toggleRepoMenu($store.browser.repo, $event.currentTarget, 'repos', { align: 'left' })"
                  class="relative shrink-0 size-9 rounded-xl flex items-center justify-center transition-colors bg-primary/10 text-primary hover:bg-primary/20"
                  :aria-expanded="!!repoMenuAt && menuKind === 'repos'" aria-haspopup="menu"
                  :data-title-tip="'Switch repository'" :aria-label="'Switch repository'" data-repo-switch data-at="repo-menu-open">
            <i class="ph-duotone text-xl" :class="repoGlyph($store.browser.repo)"></i>
            <i class="ph-bold ph-caret-down absolute -bottom-0.5 -right-0.5 text-[10px] leading-none rounded-full bg-base-100 p-0.5 text-base-content/60"></i>
          </button>
          <h1 class="text-xl font-bold tracking-tight font-mono truncate" x-text="$store.browser.repo"></h1>
          <template x-if="repoLanding">
            <button @click="openRepoApp('')" :aria-pressed="landingPane==='app'" data-repo-app
                    :data-title-tip="'Open ' + ($store.browser.repo.split('/')[1] || $store.browser.repo) + '\\'s app'"
                    :aria-label="'Open ' + ($store.browser.repo.split('/')[1] || $store.browser.repo) + '\\'s app'"
                    class="shrink-0 rounded p-0.5 transition-colors"
                    :class="landingPane==='app' ? 'bg-primary/10 ring-1 ring-[var(--color-primary)]/30' : 'hover:bg-base-200'">
              <i class="ph ph-app-window text-base text-primary"></i>
            </button>
          </template>
          <a :href="githubUrlFor($store.browser.repo)" target="_blank" rel="noopener"
             class="text-base-content/40 hover:text-base-content shrink-0 transition-colors"
             :data-title-tip="$store.browser.repo + ' on GitHub'">
            <i class="ph ph-github-logo text-base"></i>
          </a>
        </div>

        <p x-show="$store.browser.repoObj?.description" class="text-sm text-base-content/60 mt-1 truncate" x-text="$store.browser.repoObj?.description"></p>
        <div x-show="$store.browser.repoObj" class="flex flex-wrap items-center gap-1.5 mt-2">
          <span class="badge badge-ghost badge-sm gap-1">
            <i class="ph" :class="$store.browser.repoObj?.private ? 'ph-lock' : 'ph-globe'"></i>
            <span x-text="$store.browser.repoObj?.private ? 'private' : 'public'"></span>
          </span>
          <span class="badge badge-ghost badge-sm gap-1">
            <i class="ph ph-star"></i><span x-text="$store.browser.repoObj?.stargazers_count ?? 0"></span>
          </span>
          <span class="badge badge-ghost badge-sm gap-1">
            <i class="ph ph-git-fork"></i><span x-text="$store.browser.repoObj?.forks_count ?? 0"></span>
          </span>
          <span class="badge badge-ghost badge-sm gap-1">
            <i class="ph ph-git-branch"></i><span x-text="$store.browser.repoObj?.default_branch || $store.browser.defaultRef || ''"></span>
          </span>
          <span x-show="repoPushed" class="badge badge-ghost badge-sm gap-1">
            <i class="ph ph-clock"></i><span x-text="'pushed ' + repoPushed"></span>
          </span>
          <!-- A satellite usually has no manifest, so its page cannot say
               whose it is; this badge does, and opens the parent. -->
          <button x-show="satelliteParent($store.browser.repo)" @click="openSatelliteParent()" data-satellite-parent
                  class="badge badge-sm badge-outline badge-primary gap-1 cursor-pointer"
                  :data-title-tip="'Satellite of ' + satelliteParentLabel($store.browser.repo) + (satelliteParent($store.browser.repo)?.by === 'listed' ? ', listed in its manifest' : ', by name')">
            <i class="ph ph-planet"></i><span x-text="'satellite of ' + satelliteParentLabel($store.browser.repo)"></span>
            <i class="ph ph-arrow-right"></i>
          </button>
        </div>

        <!-- Tabstrip -->
        <div class="mt-2 inline-flex max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="tablist" data-slot="frame:tabs">
          <button role="tab" @click="goLandingTab('overview')" :aria-selected="landingPane==='overview'"
                  class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                  :class="landingPane==='overview' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
            <i class="ph ph-house text-base hidden sm:inline"></i>Overview</button>
          <button role="tab" x-show="repoLanding" @click="goLandingTab('app')" :aria-selected="landingPane==='app'"
                  class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                  :class="landingPane==='app' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
            <i class="ph ph-app-window text-base hidden sm:inline"></i>App</button>
          <button role="tab" x-show="repoPagesCount > 0 || isDefaultRepo" @click="goLandingTab('pages')" :aria-selected="landingPane==='pages'"
                  class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                  :class="landingPane==='pages' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
            <i class="ph ph-squares-four text-base hidden sm:inline"></i>Pages
            <span x-show="repoPagesCount" class="font-mono text-xs opacity-60" x-text="repoPagesCount"></span></button>
          <button role="tab" @click="goLandingTab('files')" :aria-selected="landingPane==='files'"
                  class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                  :class="landingPane==='files' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
            <i class="ph ph-folder-simple text-base hidden sm:inline"></i>Files</button>
          <button role="tab" @click="goLandingTab('atlas')" :aria-selected="landingPane==='atlas'"
                  class="shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors"
                  :class="landingPane==='atlas' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
            <i class="ph ph-map-trifold text-base hidden sm:inline"></i>Atlas</button>
        </div>
      </div>

      <!-- App: live toss-render iframe -->
      <template x-if="landingPane==='app'">
        <iframe :src="repoLandingUrl" data-pattern="host" class="grow w-full border-0 bg-base-100 mt-4"
                sandbox="allow-scripts allow-same-origin allow-popups allow-downloads"></iframe>
      </template>

      <!-- Atlas: the same frame ?view=atlas fills the window with -->
      <template x-if="landingPane==='atlas'">
        <iframe :src="atlasUrl" data-pattern="figure" class="grow w-full border-0 bg-base-100 mt-4"
                sandbox="allow-scripts allow-same-origin allow-popups allow-downloads"></iframe>
      </template>

      <!-- Files: fileBrowser component -->
      <template x-if="landingPane==='files'">
        <div class="grow min-h-0 flex flex-col px-6 pb-6 mt-4">
          <template x-for="r in [$store.browser.repo]" :key="r + '@' + $store.browser.ref">
            <div class="grow min-h-0" data-pattern="linked-swiper" x-data="fileBrowser({ repo: r, ref: $store.browser.ref || '', dir: '' })"></div>
          </template>
        </div>
      </template>

      <!-- Content Panes (Overview, Pages) -->
      <div x-show="!['files', 'app', 'atlas'].includes(landingPane)"
           class="grow min-h-0 overflow-y-auto px-6 pb-8 mt-4">

        <!-- Overview: README reader -->
        <div x-show="landingPane==='overview'">
          <div x-show="texts.repo.loading" class="flex justify-center py-16">
            <span class="loading loading-dots loading-md opacity-30"></span>
          </div>
          <article x-show="texts.repo.html" data-pattern="document" class="prose !text-xl !leading-8 !max-w-none prose-pre:bg-base-200 prose-pre:text-base-content"
                   @click="followDocLink($event)"
                   x-html="texts.repo.html"></article>
          <p x-show="texts.repo.error" class="text-error text-base py-8" x-text="texts.repo.error"></p>
          <p x-show="texts.repo.key && !texts.repo.loading && !texts.repo.html" class="text-base-content/40 italic text-base py-8">
            No README found on this ref. Use the tabs above to browse files, or open the atlas.
          </p>
        </div>

        <!-- Pages: gallery component -->
        <div x-show="landingPane==='pages'" x-effect="if (landingPane==='pages') cardsSeen = true">
          <template x-if="cardsSeen">
          <div x-data="gallery({ framed: false })"></div>
          </template>
        </div>

      </div>`;

  Alpine.data('repoFront', () => ({
    description: "A repository's front page: its mark with the repository switcher, its name and badges, and tabs for its README, its app, its pages, its files and its atlas",
    template: TEMPLATE,
    ...window.RepoDoc.reader('repo'),
    cardsSeen: false,       // the page cards are drawn from the tab's first opening
    loadRepoReadme(){ return this.readText('repo', window.RepoDoc.READMES, (Alpine.store('browser').repo || '').split('/')[1]); },

    get isDefaultRepo(){
      const s = Alpine.store('browser');
      return s.repo === this.DEFAULT_REPO;
    },
    repoGlyph(repo){
      const s = Alpine.store('browser');
      const r = repo || s.repo;
      const item = (this.estateRepos || []).find(x => x.repo === r);
      if (item?.icon) return phIcon(item.icon);
      const cfg = s.config || this.estateConfigs?.[r];
      const icon = cfg?.icon;
      if (icon) return phIcon(icon);
      if (this.satelliteParent(r)) return 'ph-planet';
      return 'ph-folder-simple';
    },
    get repoLandingUrl(){
      const path = this.repoLanding;
      if (!path) return '';
      const s = Alpine.store('browser');
      const declRef = s.ref && s.ref !== s.defaultRef ? s.ref : '';
      return window.RepoAddress.toss(window.RepoAddress.from(path, s.repo, declRef), this.landingAppRoute);
    },
    get repoPagesCount(){
      const s = Alpine.store('browser');
      if (this.isDefaultRepo) return '';
      const cfg = s.config || this.estateConfigs?.[s.repo];
      return Array.isArray(cfg?.pages) ? cfg.pages.length : 0;
    },
    get repoPushed(){
      const s = Alpine.store('browser');
      const p = s.repoObj?.pushed_at;
      return s.gh ? window.GH.ago(p) : '';
    },
    openRepoApp(route){
      this.landingAppRoute = String(route || '').replace(/^\?/, '');
      this.goLandingTab('app');
    },

    init(){
      window.mountTemplate(this);
      // The README is read when its tab is the one on screen, and again on coming back to
      // one that did not read.
      const at = () => { const s = Alpine.store('browser'); return this.view === 'landing' && this.landingPane === 'overview' ? s.repo + '@' + s.ref : ''; };
      const read = (on) => { if (on) this.loadRepoReadme(); };
      this.$watch(at, read);
      read(at());
      // The view's data model (kits/view-declarations.js), which
      // node/test/view-models.test.mjs holds to the code.
      window.ViewDeclarations?.declare?.('landing', { model: /* view-model */ {
        default: 'overview',
        tabs: [
          { tab: 'pages',
            shape: 'collection', row: 'One page in a repository\'s page catalog.',
            key: 'the page address (href): the page path for the hub; the target repository, ref, path and query for any other repository',
            sources: [
              { source: 'mehrlander/web-tools:pages/pages.csv', kind: 'file', role: 'base', note: 'when the repository in view is the hub; fetched from the deployed site as ../pages/pages.csv, not through the GitHub API' },
              { source: '{repo}:.web-tools.json', kind: 'file', role: 'base', note: 'its pages entries, when the repository in view is not the hub' },
              { source: 'GET /repos/mehrlander/web-tools-private/git/trees/main:thumbs?recursive=1', kind: 'endpoint', role: 'joined', on: 'the thumbs/ path: the thumb column for the hub, else built from target repository, path and query', note: 'gives the blob sha of each cached screenshot; read only with a token' },
              { source: 'GET /repos/mehrlander/web-tools-private/git/blobs/{sha}', kind: 'endpoint', role: 'joined', on: 'the blob sha of the thumbs/ path', cache: 'indexedDB:web-tools-thumbs/png', note: 'the screenshot bytes' },
              { source: '{target repo}:{page path}', kind: 'file', role: 'joined', on: 'the target repository, ref and path', note: 'the page drawn live on its card when it has no cached screenshot and is not a project landing; repositories other than the hub' },
            ],
          },
          { tab: 'files',
            shape: 'collection', row: 'One folder or file in the folder shown.',
            key: 'the path inside the repository',
            sources: [
              { source: 'GET /repos/{owner}/{repo}/git/trees/{ref}?recursive=1', kind: 'endpoint', role: 'base', note: 'the repository at the selected ref, from its root' },
            ],
          },
        ],
      } /* /view-model */ });
    },
  }));
});
