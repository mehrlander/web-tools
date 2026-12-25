// repos-view.js: the Repos grid, the Map's Estate › Repos subview
// (?view=map&tab=estate; ?view=repos and ?tab=repos open it). A card per
// repo that opts in: membership and every descriptive field live in each
// repo's own .web-tools.json (estate:true, group, note, icon, order), read
// through the registry's config cache. Three tabs: Members (the cards, beside
// the picked card's folders, drawn by repo-folders.js), Unfiled (the account
// repos not on the estate, one list with a standing column) and Hidden; and
// the Add form that files a repo.
//
// Its own component since 2026-12-15, under the inquiries estate-split-qo2am1
// and one-view-per-file-exc9kl in web-tools-private: until then it was one of
// the routes estate.js rendered from a single shared `this`. Since 2026-12-16
// it is the Map's Estate › Repos subview (map.js), and ?view=repos opens it
// there; the header has no Repos button.
//
// What it shares with the estate is read through `host`, the estate's scope,
// because Branches and Sessions read the same state: the membership list
// (entries, hiddenEntries, adoptRows), the load flag, the activity cache with
// its branch rows, the open findings, the repo marks and the age pill's
// reading. The estate still loads all of it, in the same pass as before. The
// Map is not inside the estate, so the scope comes from a store the estate
// registers when it mounts, Alpine.store('estate').scope, and the shell mounts
// the estate (hidden) whenever this subview opens. Until the store names a
// scope, the pane waits and draws nothing. It reaches back only through
// attachRepos, to refresh the card metadata and the Unfiled rows after a load
// pass or a hide (afterLoad, enrichMeta, loadUnfiled), which are this pane's
// alone.
document.addEventListener('alpine:init', function() {

  // Verdict styling for the per-card adoption read (lib/kits/portable-align.js
  // grades; this only colours). 'optout' is a stated position, not a failure,
  // so it reads neutral rather than as a missing check.
  const ADOPT_VERDICT = {
    aligned:   { cls: 'badge-success' },
    partial:   { cls: 'badge-warning' },
    optout:    { cls: 'badge-neutral' },
    unaligned: { cls: 'badge-ghost' },
    hub:       { cls: 'badge-primary' },
    registry:  { cls: 'badge-primary' },
  };

  Alpine.data('reposView', function() {
    // The estate's scope, from the store the estate registers on mount. Read
    // through a function rather than held on the reactive object, so this
    // state never holds the estate's; reads through it are still tracked.
    const est = () => Alpine.store('estate')?.scope || null;

    return {
      description: 'The Repos grid, the Map\'s Estate › Repos subview: a grouped grid of the opted-in repo cards beside the picked one\'s folders, with Unfiled and Hidden tabs and the Add form',

      template: `
          <!-- No page title, prose, or top add bar: the header nav marks the
               active view, and adding a repo is per-category (the + on each
               group header, which prefills that group and lets you retype it
               for a new category). So the grid starts at the top. -->

          <!-- Signed-out actions: a token, or the rate-safe public browser.
               The two buttons name themselves and the subtitle above states
               the signed-out state, so no explanatory prose. -->
          <div x-show="!authed" class="flex flex-wrap items-center gap-2 mb-6">
            <button @click="accountPanel()"
                    class="btn btn-primary gap-1"><i class="ph ph-key"></i>Add a token</button>
            <button @click="window.__app?.goPublicBrowse()"
                    class="btn btn-ghost gap-1 border border-base-300"><i class="ph ph-cloud-arrow-down"></i>Public browse</button>
            <a href="https://github.com/settings/tokens/new?scopes=repo&description=web-tools" target="_blank"
               rel="noopener" class="text-base text-base-content/40 hover:text-primary underline flex items-center gap-1">
              <i class="ph ph-arrow-square-out"></i>Get a token</a>
          </div>

          <!-- Add a repo to the estate (authed): sets estate:true in the
               chosen repo's OWN .web-tools.json, so membership lives with the
               repo, not in a registry list. -->
          <div x-show="addOpen" class="card bg-base-100 border border-base-300 shadow-sm max-w-md mb-6">
            <div class="card-body p-4 gap-2">
              <div class="text-base font-semibold flex items-center gap-1.5">
                <i class="ph ph-plus-circle text-primary"></i>
                <span x-text="addGroup ? ('Add a repository to ' + addGroup) : 'Add a repository'"></span>
              </div>
              <input list="estate-repo-candidates" x-model="addName" placeholder="owner/repo"
                     autocapitalize="off" autocorrect="off" spellcheck="false"
                     @keyup.enter="addRepo()"
                     class="input input-bordered font-mono text-base">
              <datalist id="estate-repo-candidates">
                <template x-for="c in candidates" :key="c"><option :value="c"></option></template>
              </datalist>
              <div class="flex gap-1.5">
                <!-- group is a combobox: type a new one or pick an existing
                     group (the datalist lists the estate's current groups, so
                     the group names are visible before you commit to one). -->
                <input list="estate-group-options" x-model="addGroup" placeholder="group (optional)"
                       autocapitalize="off" autocorrect="off" spellcheck="false"
                       class="input input-bordered text-base flex-1">
                <datalist id="estate-group-options">
                  <template x-for="g in groupOptions" :key="g"><option :value="g"></option></template>
                </datalist>
                <input x-model="addRepoNote" placeholder="note (optional)"
                       class="input input-bordered text-base flex-[2]">
              </div>
              <div class="flex items-center justify-end gap-2">
                <button @click="addOpen=false" class="btn btn-ghost">Cancel</button>
                <button @click="addRepo()" :disabled="!!(!addName.trim() || adding)"
                        class="btn btn-primary gap-1">
                  <span x-show="adding" class="loading loading-spinner loading-md"></span>
                  <span x-text="adding ? 'Adding…' : 'Add'"></span>
                </button>
              </div>
            </div>
          </div>

          <!-- The signed-in ACCOUNT BAR: the two app-level controls, right-
               aligned above the grid.

               Account is the one thing the retired header shield did that no
               per-repo surface covers, naming the identity in play and letting
               you replace or clear the token. It belongs to the account, so it
               sits on the account's own view (Repos, the dashboard) rather than
               in the chrome of every repo. Quiet: a status line you can act on,
               not a button competing with the grid.

               The second is the AGE of what these cards are drawn from: the
               config cache. It used to be a Refresh button with no reading
               beside it at all, which asked for a decision ("is this current
               enough to re-crawl?") while withholding the only fact that
               answers it. The pill states the age and opens State, where the
               crawl is one tap away with its cost and throttle named. The
               shield's estate panel held the old button, which is why
               retiring the shield cost nothing; State is now its address. -->
          <div x-show="authed" class="flex flex-wrap items-center gap-3 mb-3">
            <!-- The pane's three readings, one at a time: the members' cards,
                 the account's other repositories, and the members kept out of
                 sight. Tabs since 2026-12-16; until then Unfiled and Hidden
                 were folded sections under the cards. -->
            <div class="flex flex-none items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="tablist" aria-label="Repos" data-part="tabs">
              <template x-for="t in paneTabs" :key="t.k">
                <button role="tab" @click="paneTab = t.k" :aria-selected="paneTab === t.k" :data-repos-tab="t.k"
                        class="flex-none flex items-center gap-1.5 px-2 md:px-3 py-1.5 rounded-md text-base font-medium transition-colors cursor-pointer"
                        :class="paneTab === t.k ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                  <i class="ph text-lg" :class="t.i"></i><span x-text="t.n"></span>
                  <span x-show="t.count !== null" class="text-xs tabular-nums text-base-content/50" x-text="t.count"></span></button>
              </template>
            </div>
            <div class="grow"></div>
            <button @click="accountPanel()" data-title-tip="GitHub token"
                    class="flex items-center gap-1.5 text-base text-base-content/40 hover:text-primary transition-colors">
              <i class="ph text-base leading-none"
                 :class="window.__app?._authState === 'expired' ? 'ph-warning text-warning' : 'ph-shield-check text-success'"></i>
              <span class="font-mono" x-text="window.__app?._authUser || 'token'"></span>
            </button>
            <!-- age-pill -->
          </div>

          <div x-show="loading" class="flex justify-center py-16">
            <span class="loading loading-dots loading-md opacity-30"></span>
          </div>

          <!-- The grid: a section per group (header + count), each a full-width
               three-wide grid of cards, like the pages index. Group order and
               within-group order come from each repo's own order weight; a
               -private companion's card follows its parent's. -->
          <!-- data-pattern and data-part declare the div below a Card grid and
               name its parts (data/ui-units/codebook.md, "Declaring a pattern
               in markup"); nothing at runtime reads them. The div exists only
               to carry them: the only element already holding every group is
               the Repos tab itself, which also holds the Hidden and Unfiled
               rows and would read as declared on every other estate tab. It
               has no classes, so the sections lay out as they did. -->
          <!-- Members: the cards beside the picked repository's folders
               (alpineComponents/repo-folders.js). On a narrow screen a picked
               card's folders take the cards' place, with a way back. Overview › Repos until 2026-12-16. -->
          <div x-show="paneTab === 'members' || !authed" class="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start">
          <div class="@container min-w-0" :class="foldersOpen && 'max-lg:hidden'">
          <div data-pattern="card-grid" data-part="list">
          <template x-for="sec in groupSections" :key="sec.group">
            <section class="mb-8">
              <h2 x-show="sec.group" class="text-base font-mono uppercase tracking-widest text-base-content/40 mb-3 flex items-center gap-2" data-part="group">
                <i class="ph ph-folder"></i><span x-text="sec.group"
                  :data-title-tip="repoGroupTip().text" :data-title-tip-lead="repoGroupTip().lead" :data-title-tip-lead-icon="repoGroupTip().icon"></span>
                <span class="badge badge-ghost badge-sm" x-text="sec.items.length" data-part="meta"></span>
                <!-- Per-category add: prefills this group, so adding a repo here
                     is one fewer field. The group stays editable in the form. -->
                <button x-show="authed" @click="openAdd(sec.group)"
                        class="text-base-content/30 hover:text-primary transition-colors"
                        :data-title-tip="'Add a repo to ' + sec.group" data-part="actions">
                  <i class="ph ph-plus text-base leading-none"></i></button>
              </h2>
              <div class="grid gap-4 @xl:grid-cols-2 @3xl:grid-cols-3">
                <template x-for="e in sec.items" :key="e.repo">
                  <div class="card bg-base-100 border shadow-sm hover:border-primary/40 transition-colors w-full cursor-pointer" data-part="item"
                       :class="folderRepo === e.repo ? 'border-base-300 lg:border-primary lg:ring-1 lg:ring-[var(--color-primary)]' : 'border-base-300'"
                       :data-repo-card="e.repo"
                       @click="if (!$event.target.closest('a,button,input,select,textarea,[role=button],[role=menu]')) openFolders(e.repo)">
                    <div class="card-body p-4 gap-1.5">
                      <div class="flex items-center gap-1.5">
                        <span class="inline-flex shrink-0" data-part="meta"
                              x-html="repoMarkHtml(e.repo, { cls: 'text-xl', color: 'text-primary' })"></span>
                        <button @click="openRepo(e.repo)"
                                class="font-mono text-base font-semibold truncate hover:text-primary transition-colors cursor-pointer text-left"
                                x-text="e.repo.split('/')[1]" data-part="title"></button>
                        <div class="grow"></div>
                        <!-- Folders: picks this card for the panel beside the
                             grid, as a tap on the card's body does. -->
                        <button @click.stop="openFolders(e.repo)" :aria-pressed="folderRepo === e.repo"
                                :data-title-tip="'Folders of ' + e.repo"
                                class="transition-colors shrink-0 cursor-pointer hover:text-primary"
                                :class="folderRepo === e.repo ? 'text-base-content/30 lg:text-primary' : 'text-base-content/30'" data-part="actions">
                          <i class="ph ph-tree-structure text-base leading-none"></i></button>
                        <!-- The sidebar row's pair of triggers, on the card:
                             the github button opens the GitHub destinations,
                             the visibility marker opens the actions menu, and
                             the gear left for that menu's Config row, so
                             acting on a repo is one gesture on both surfaces
                             (task estate-cards-icon-cluster). -->
                        <button @click.stop="cardMenu(e, $event, 'github')"
                                @mouseenter="cardMenuHover(e, $event, 'github')" @mouseleave="menuLeave()"
                                :data-title-tip="'GitHub links for ' + e.repo"
                                class="text-base-content/30 hover:text-primary transition-colors shrink-0 cursor-pointer"
                                :class="menuTint(e, 'github')" data-part="links">
                          <i class="ph ph-github-logo text-base leading-none"></i></button>
                        <button @click.stop="cardMenu(e, $event, 'actions')"
                                @mouseenter="cardMenuHover(e, $event, 'actions')" @mouseleave="menuLeave()"
                                :data-title-tip="(e.meta ? (e.meta.priv ? 'Private. ' : 'Public. ') : '') + 'Actions for ' + e.repo"
                                class="text-base-content/40 hover:text-primary transition-colors shrink-0 cursor-pointer"
                                :class="menuTint(e, 'actions')" data-part="actions">
                          <i class="ph text-base leading-none"
                             :class="!e.meta ? 'ph-dots-three-vertical' : (e.meta.priv ? 'ph-lock' : 'ph-globe')" data-part="meta"></i></button>
                      </div>
                      <p class="text-base text-base-content/70 min-h-8" x-text="e.note || e.meta?.desc || ''" data-part="summary"></p>

                      <!-- Pins and projects were here until 2026-07-31, as two
                           bands of static navigation sitting directly above
                           the only row that reports live state. Both are one
                           sidebar tap away and neither changes, so on a card
                           they cost the branch and warning badges the place
                           the eye lands first. A card answers "does this repo
                           need me?", and a list that reads the same every day
                           cannot help answer it. -->

                      <!-- Scope and adoption, live per card. These were a
                           separate Map tab, which meant "what is this repo
                           for, and does it carry the set" lived one view away
                           from the cards that answer everything else about a
                           repo. A card exists to say whether a repo needs you;
                           a second grid of the same repos was a copy of the
                           roster with different columns. The row names
                           the shared parts a repo lacks and says nothing of a
                           repo that has all four; the scope opens in a
                           panel-tip, so it moves no card. -->
                      <div x-show="adopt(e)" class="flex flex-col gap-1 mt-0.5">
                        <div class="flex items-center gap-1.5 flex-wrap">
                          <span x-show="adopt(e)?.role || adopt(e)?.verdict === 'optout'" class="badge badge-sm" :class="verdictCls(adopt(e))" x-text="adopt(e)?.verdict" data-part="meta"></span>
                          <span x-show="adoptMissing(e)" class="text-sm text-base-content/70" data-adopt-missing
                                :data-title-tip="adoptTip(e)" x-text="'Not set up: ' + adoptMissing(e)" data-part="meta"></span>
                          <!-- The repo's OWN skills, which the plugin's set
                               never includes: a pulled skill lives in the
                               plugin cache, so a committed .claude/skills/
                               holds exactly what the hub did not ship. Read
                               from the manifest the crawl already fetches,
                               so the chip costs no request. A fork reads as
                               a warning and a local skill does not, the same
                               posture optout gets on the verdict beside it:
                               a stated position is not a defect. -->
                          <button x-show="skillsOf(e).length" @click.stop="skillsOpen = skillsOpen === e.repo ? '' : e.repo"
                                  class="badge badge-sm gap-1 cursor-pointer transition-colors"
                                  :class="skillsForked(e).length ? 'badge-warning' : 'badge-outline hover:bg-sky-100 hover:text-primary'"
                                  :data-title-tip="skillsTitle(e)" data-part="actions">
                            <i class="ph ph-sparkle text-xs"></i><span x-text="skillsOf(e).length + (skillsOf(e).length === 1 ? ' skill' : ' skills')"></span>
                          </button>
                          <button x-show="scopeOf(e)" @click.stop="toggleScope(e, $el)" data-scope-tip :aria-expanded="scopeTip?.repo === e.repo"
                                  class="badge badge-sm badge-ghost gap-1 cursor-pointer hover:bg-sky-100 hover:text-primary transition-colors"
                                  data-title-tip="What this repository is for, in its own words" data-part="actions">
                            <i class="ph ph-book-open text-base"></i>scope
                          </button>
                        </div>
                        <template x-if="skillsOpen === e.repo">
                          <div class="flex flex-wrap items-center gap-1 border-l-2 border-base-300 pl-2" data-part="links">
                            <template x-for="s in skillsOf(e)" :key="s.name">
                              <a :href="window.RepoAddress.github.blob(e.repo, 'main', '.claude/skills/' + s.name + '/SKILL.md')"
                                 target="_blank" rel="noopener"
                                 class="badge badge-sm font-mono hover:badge-primary transition-colors"
                                 :class="s.origin === 'forked' ? 'badge-warning' : 'badge-ghost'"
                                 :data-title-tip="s.origin === 'forked'
                                   ? 'A copy of a hub skill. The plugin ships this one, so the copy is drift: it fires instead of the current version and ages against it.'
                                   : 'Grown in this repo. Its subject is local, so the hub does not ship it and should not.'"
                                 x-text="s.name"></a>
                            </template>
                          </div>
                        </template>
                      </div>

                      <div class="flex items-center gap-2 text-base text-base-content/50">
                        <span x-show="e.meta?.ago" class="flex items-center gap-1" data-part="meta">
                          <i class="ph ph-clock"></i><span x-text="'pushed ' + (e.meta?.ago || '')"></span>
                        </span>
                        <span x-show="e.err" class="text-warning flex items-center gap-1" data-part="meta">
                          <i class="ph ph-warning"></i>unreachable
                        </span>
                      </div>

                      <!-- Branch rollup from the activity cache: a one-tap route
                           into the repo's branch review, plus stranded / open-PR
                           counts, each named in words and each opening what it
                           counts. Absent until the crawl has covered the repo. -->
                      <template x-if="cardActivity(e.repo)">
                        <div class="flex flex-wrap items-center gap-1 mt-0.5">
                          <button @click="openRepoBranches(e.repo)"
                                  class="badge badge-sm badge-ghost gap-1 cursor-pointer hover:bg-sky-100 hover:text-primary transition-colors"
                                  :data-title-tip="branchCapped(e.repo) ? 'Branches, every scope. The crawl reads the ' + cardActivity(e.repo).counts.branches + ' newest and stops' : 'Branches, every scope'" data-part="links">
                            <i class="ph ph-git-branch text-base"></i><span x-text="branchCount(e.repo)"></span>
                          </button>
                          <!-- The one badge in this row that means something is
                               wrong, so it is the one that carries fill. As
                               badge-ghost + text-warning it was the faintest
                               element of the three, which is backwards: the
                               counts beside it are neutral facts and this is
                               the call to act. -->
                          <button x-show="cardActivity(e.repo)?.counts?.stranded" @click="openRepoBranches(e.repo, 'stranded')"
                                class="badge badge-sm badge-warning gap-1 cursor-pointer"
                                data-title-tip="Older branches holding content that is nowhere on the default branch" data-part="links">
                            <i class="ph ph-warning-circle text-base"></i><span x-text="cardActivity(e.repo)?.counts?.stranded + ' stranded'"></span>
                          </button>
                          <!-- Open tending findings that touch this repo, a
                               branch, a pull request, a task or a snag. A tap
                               opens the Tending view narrowed to the repo. -->
                          <button x-show="cardFindings(e.repo)"
                                  @click="openRepoFindings(e.repo)"
                                  class="badge badge-sm badge-primary badge-soft gap-1 cursor-pointer"
                                  :data-title-tip="cardFindings(e.repo) + ' open tending findings touch this repo'" data-part="links">
                            <i class="ph ph-plant text-base"></i><span x-text="cardFindings(e.repo) + (cardFindings(e.repo) === 1 ? ' finding' : ' findings')"></span>
                          </button>
                          <!-- Abandoned: a branch whose PR was closed
                               unmerged. It sits beside stranded because it
                               is the same kind of fact (something here wants
                               a decision) and the opposite answer: stranded
                               content wants rescuing, abandoned wants
                               deleting. Ghost rather than filled, since it
                               asks for a cleanup pass and not for attention
                               now, which is what the stranded badge's fill
                               is for; it carries the same weight as the
                               open-PR badge beside it, which is the other
                               ghost-plus-colored-glyph fact on this row.
                               A tap opens the pane already on that scope. -->
                          <button x-show="cardAbandoned(e.repo)"
                                  @click="openRepoBranches(e.repo, 'abandoned')"
                                  class="badge badge-sm badge-ghost gap-1 text-error cursor-pointer hover:bg-error/10 transition-colors"
                                  :data-title-tip="cardAbandoned(e.repo) + ' branches whose pull request was closed without merging'" data-part="links">
                            <i class="ph ph-x-circle text-base"></i><span x-text="cardAbandoned(e.repo) + ' abandoned'"></span>
                          </button>
                          <!-- GitHub's list, since the Branches view's Open scope
                               adds the stranded branches to the open ones. -->
                          <a x-show="cardActivity(e.repo)?.counts?.openPRs" :href="window.RepoAddress.github.repo(e.repo, 'pulls')" target="_blank" rel="noopener"
                                class="badge badge-sm badge-ghost gap-1 text-primary hover:bg-sky-100 transition-colors"
                                data-title-tip="Open pull requests on GitHub" data-part="links">
                            <i class="ph ph-git-pull-request text-base"></i><span x-text="cardActivity(e.repo)?.counts?.openPRs + (cardActivity(e.repo)?.counts?.openPRs === 1 ? ' open PR' : ' open PRs')"></span><i class="ph ph-arrow-square-out"></i>
                          </a>
                          <!-- Declared checks, judged here rather than in the
                               crawl: the cache stores each check's time-
                               independent FACT, so this is where a clock
                               turns "2026-07-18" into "13d since". That split
                               is what keeps the cache from rehashing daily,
                               and it means a card opened weeks after a crawl
                               still reports a correct, staler answer. Only
                               what is not passing renders. -->
                          <template x-for="c in cardChecks(e.repo)" :key="c.label">
                            <span class="badge badge-sm gap-1 h-auto max-w-full whitespace-normal text-left"
                                  :class="c.ok === false ? 'badge-warning' : 'badge-ghost text-base-content/40'"
                                  :data-title-tip="c.label + ': ' + c.detail" data-part="meta">
                              <i class="ph text-base"
                                 :class="c.ok === false ? 'ph-warning-circle' : 'ph-question'"></i>
                              <span x-text="checkText(c)"></span>
                            </span>
                          </template>
                        </div>
                      </template>
                    </div>
                  </div>
                </template>
              </div>
            </section>
          </template>
          </div>

          <p x-show="authed && configsReadError" role="alert" class="text-base text-error" x-text="'Could not read the repo settings: ' + configsReadError"></p>
          <p x-show="authed && !loading && !configsReadError && !groupSections.length && !hiddenEntries.length" class="text-base text-base-content/50">
            No repos opt in yet.
          </p>
          </div>
          <div class="min-w-0 lg:sticky lg:top-2" x-show="folderRepo" :class="!foldersOpen && 'max-lg:hidden'" data-at="repo-folders-pane">
            <button @click="closeFolders()" data-folders-back
                    class="lg:hidden mb-2 flex min-h-11 items-center gap-1.5 text-base text-primary cursor-pointer">
              <i class="ph ph-arrow-left"></i>All repositories</button>
            <div x-data="repoFolders()" x-effect="pick(folderRepo)"></div>
          </div>
          </div>

          <!-- The scope a repository wrote about itself, one panel for every
               card. kits/panel-tip.js owns the way out and the placement. -->
          <div x-ref="scopePanel" x-show="scopeTip" x-cloak role="dialog" data-scope-panel :aria-label="'Scope of ' + (scopeTip?.repo || '')"
               class="fixed z-[56] w-96 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border border-base-300 bg-base-100 px-4 py-3 text-base text-base-content/80 shadow-lg">
            <h3 class="font-mono font-semibold" x-text="scopeTip?.repo.split('/')[1]"></h3>
            <p x-show="scopeText(scopeTip)" x-text="scopeText(scopeTip)"></p>
            <template x-if="scopeFile(scopeTip)">
              <a :href="scopeFileGh(scopeTip)" :data-peek="scopeTip.repo + ':' + scopeFile(scopeTip)" target="_blank" rel="noopener"
                 class="text-primary hover:underline inline-flex items-center gap-1">
                <i class="ph ph-book-open"></i><span x-text="scopeFile(scopeTip)"></span></a>
            </template>
          </div>

          <!-- ── Hidden ────────────────────────────────────────────────────
               The estate members kept off the dashboard. Rows rather than
               cards, because the whole request was not to see them; what the
               tab owes is a way back, which is the Show button on each row. -->
          <template x-if="authed && !loading && paneTab === 'hidden'">
            <section class="flex flex-col gap-1.5" data-repos-pane="hidden">
              <p x-show="!hiddenEntries.length" class="text-base text-base-content/50">No hidden members.</p>
              <template x-for="e in hiddenEntries" :key="e.repo">
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-base-300 bg-base-100 px-3 py-2">
                  <span class="inline-flex shrink-0" x-html="repoMarkHtml(e.repo, { tint: 'text-base-content/40' })"></span>
                  <button @click="openRepo(e.repo)" x-text="e.repo.split('/')[1]"
                          class="font-mono text-base font-semibold hover:text-primary transition-colors cursor-pointer shrink-0"></button>
                  <span class="text-base text-base-content/50 truncate grow min-w-0" x-text="e.note"></span>
                  <button @click="showHidden(e.repo)" class="btn btn-ghost btn-sm gap-1 shrink-0"
                          :data-title-tip="'Put ' + e.repo + ' back on the sidebar and this grid'">
                    <i class="ph ph-eye"></i>Show</button>
                </div>
              </template>
            </section>
          </template>

          <!-- ── Unfiled ────────────────────────────────────────────────────
               The rest of the account: the repos the cards filter out, as one
               list with a standing column (undecided first, then satellites,
               set aside and retired, newest push first within each). Rows,
               not cards, so a repo you have decided nothing about cannot
               compete with one you have. Each row carries the outcomes it
               actually has (adopt, set aside, retire on GitHub). One list
               since 2026-12-16; until then the settled standings folded. -->
          <template x-if="authed && !loading && paneTab === 'unfiled'">
            <section class="flex flex-col gap-1.5" data-repos-pane="unfiled">
              <p x-show="!unfiledRepos.length" class="text-base text-base-content/50">Every account repository is on the estate.</p>
              <template x-for="r in unfiledList" :key="r.repo">
                  <div class="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-base-300 bg-base-100 px-3 py-2"
                       :class="r.archived ? 'opacity-60' : ''" :data-standing="unfiledState(r)">
                    <!-- Standing: undecided, a member's satellite, set
                         aside, or retired on GitHub, in a fixed-width
                         column so the names line up. -->
                    <span class="inline-flex w-28 shrink-0 items-center gap-1.5 text-sm"
                          :class="unfiledState(r) === 'open' ? 'text-base-content/80 font-medium' : 'text-base-content/50'" data-part="meta">
                      <i class="ph text-base leading-none" :class="standingOf(r).icon"></i><span x-text="standingOf(r).label"></span></span>
                    <!-- One glyph, three states: a retired repo says so
                         where every other row says public or private,
                         because "finished" outranks "who can see it".
                         Only the retired state gets a WORD beside it. A
                         lock and a globe are conventions a reader already
                         holds, so labelling those spends width on what
                         the glyph already said; an archive box is not,
                         and read-only is the state that changes what the
                         row is for. -->
                    <i class="ph text-base leading-none shrink-0 text-base-content/40"
                       :class="r.archived ? 'ph-archive' : (r.priv ? 'ph-lock' : 'ph-globe')"
                       :data-title-tip="r.archived ? 'Archived on GitHub (read-only)' : (r.priv ? 'Private' : 'Public')"></i>
                    <span x-show="r.archived" class="text-sm text-base-content/40 shrink-0">archived</span>
                    <!-- Browsing stays open for every row, archived
                         included: the point of archiving instead of
                         deleting is that it stays readable. -->
                    <button @click="openRepo(r.repo)" x-text="r.name"
                            class="font-mono text-base font-semibold hover:text-primary transition-colors cursor-pointer shrink-0"></button>
                    <span class="text-base text-base-content/50 truncate grow min-w-0" x-text="r.desc"></span>
                    <!-- A satellite row names its parent; the badge
                         opens it (or the project). -->
                    <button x-show="unfiledState(r) === 'satellites'" @click="openSatelliteParent(r)"
                            class="badge badge-sm badge-outline gap-1 shrink-0 cursor-pointer hover:badge-primary transition-colors"
                            :data-title-tip="'Satellite of ' + satelliteOf(r) + (satelliteClaims_[r.repo]?.by === 'listed' ? ', listed in its manifest' : ', by name')">
                      <i class="ph ph-planet"></i><span x-text="'of ' + satelliteOf(r)"></span></button>
                    <span x-show="r.lang" class="badge badge-ghost badge-sm font-mono shrink-0" x-text="r.lang"></span>
                    <span x-show="r.ago" class="text-base text-base-content/40 flex items-center gap-1 shrink-0">
                      <i class="ph ph-clock"></i><span x-text="r.ago"></span>
                    </span>
                    <div class="flex items-center gap-1 shrink-0">
                      <!-- An archived repo is read-only, so the two write
                           actions are withdrawn rather than offered and
                           refused by the API. -->
                      <button x-show="!r.archived && unfiledState(r) !== 'satellites'" @click="adoptUnfiled(r)"
                              class="btn btn-ghost btn-sm gap-1" data-title-tip="Add to the estate">
                        <i class="ph ph-plus-circle"></i>Adopt</button>
                      <button x-show="!r.archived && unfiledState(r) === 'open'" @click="setAside(r)"
                              :disabled="unfiledBusy === r.repo"
                              class="btn btn-ghost btn-sm gap-1"
                              data-title-tip="Mark it not part of the estate (conventions: optout)">
                        <span x-show="unfiledBusy === r.repo" class="loading loading-spinner loading-xs"></span>
                        <i x-show="unfiledBusy !== r.repo" class="ph ph-eye-closed"></i>Set aside</button>
                      <a :href="repoSettingsUrl(r.repo)" target="_blank" rel="noopener"
                         class="btn btn-ghost btn-sm gap-1"
                         :data-title-tip="r.archived ? 'Repository settings on GitHub (unarchive lives here)' : 'Repository settings on GitHub: archive, or delete'">
                        <i class="ph ph-arrow-square-out"></i>
                        <span x-text="r.archived || unfiledState(r) === 'satellites' ? 'Settings' : 'Retire'"></span></a>
                    </div>
                  </div>
              </template>
              <!-- The other end of the same errand. Creating a repo is the one
                   move this view cannot make either, and it lands you back
                   here: create on GitHub, adopt on this row, it gets a card. -->
              <a :href="newRepoUrl()" target="_blank" rel="noopener"
                 class="inline-flex items-center gap-1.5 text-base text-base-content/40 hover:text-primary transition-colors">
                <i class="ph ph-plus-square"></i>New repository on GitHub
              </a>
            </section>
          </template>`,

      // What the pane reads from the estate, which loads it for Branches and
      // Sessions too. Getters, so every binding below stays tracked.
      get tab(){ return est()?.tab || ''; },
      get authed(){ return !!est()?.authed; },
      get loading(){ const h = est(); return h ? h.loading : true; },
      get configsReadError(){ return est()?.configsReadError || ''; },
      get entries(){ return est()?.entries || []; },
      get hiddenEntries(){ return est()?.hiddenEntries || []; },
      get adoptRows(){ return est()?.adoptRows || {}; },
      get activity(){ return est()?.activity || {}; },
      get allBranchRows(){ return est()?.allBranchRows || []; },
      get openFindings(){ return est()?.openFindings || []; },
      branchState(row){ return est().branchState(row); },
      repoMarkHtml(repo, o){ return est().repoMarkHtml(repo, o); },
      pillRead(keys){ return est().pillRead(keys); },
      pillText(keys){ return est().pillText(keys); },
      pillTip(keys, tail){ return est().pillTip(keys, tail); },
      registry(){ return est().registry(); },
      hasToken(){ return est().hasToken(); },
      goSub(key){ return est().goSub(key); },
      // Whether the estate has mounted and named its scope in the store.
      get hostReady(){ return !!est(); },

      init(){
        if (est()) return this.mount();
        // The shell mounts the estate in the same pass that opens this
        // subview, and either may initialise first.
        this.$watch('hostReady', ok => { if (ok && !this._mounted) this.mount(); });
      },
      mount(){
        this._mounted = true;
        const host = est();
        // The folder panel opens on the first card until a card is picked.
        const firstCard = () => { if (!this.folderRepo) this.folderRepo = this.groupSections[0]?.items[0]?.repo || ''; };
        this.$watch(() => this.groupSections.length, firstCard);
        firstCard();
        host.attachRepos?.(this);
        // The age pill is the estate's fragment (agePill), which Branches and
        // Sessions draw too, so it is built there rather than copied here.
        this.$el.innerHTML = this.template.replace('<!-- age-pill -->',
          host.agePill?.('configs', "['configs']", 'Repo configs') || '');
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
        // Mounted after the estate finished a load pass: fill the cards'
        // metadata and the Unfiled rows now. Mounted during one, the estate
        // calls afterLoad itself when the pass reaches it.
        if (!host.loading) this.afterLoad(host.confMap_);
      },

      // The pane's share of a load pass, which the estate runs: card metadata
      // and the Unfiled rows, from one account list per pass. Signed out there
      // is no account to ask, so Unfiled empties and the default card's
      // metadata is read on its own.
      afterLoad(confMap){
        this._acct = null;   // fresh account list per load pass
        if (!this.authed){
          this.unfiledRepos = [];
          this.enrichMeta();
          return Promise.resolve();
        }
        return Promise.all([this.enrichMeta(), this.loadUnfiled(confMap)]);
      },

      skillsOpen: '',  // repo whose own-skills list is expanded
      scopeTip: null,  // the adoption row whose scope the panel-tip shows
      _scopeWire: null,
      async toggleScope(e, btn){
        if (this.scopeTip?.repo === e.repo) return void (this.scopeTip = null);
        if (!window.PanelTip) await window.gh?.load?.('kits/panel-tip.js').catch(() => {});
        if (!btn.isConnected) return;
        const el = this.$refs.scopePanel;
        this._scopeWire ||= window.PanelTip?.wire(el, { onClose: () => { this.scopeTip = null; }, except: ['[data-scope-tip]'], stale: 'geometry', label: 'repository scope' });
        this.scopeTip = this.adopt(e);
        // After x-show has drawn the panel, so the kit measures its real height.
        this.$nextTick(() => requestAnimationFrame(() => window.PanelTip?.place(btn, el, { width: 384, gutter: 8, apply: true })));
      },
      _acct: null,     // memoized account-repos list, one call per load pass

      // The pane's tab (members, unfiled, hidden) and the member whose
      // folders the panel beside the cards draws.
      paneTab: 'members',
      folderRepo: '',
      // Under lg the panel replaces the cards once one is picked.
      foldersOpen: false,
      openFolders(repo){
        this.folderRepo = repo; this.foldersOpen = true;
        this.scrollTo_('[data-at="repo-folders-pane"]', 'start');
      },
      closeFolders(){
        this.foldersOpen = false;
        this.scrollTo_('[data-repo-card="' + this.folderRepo + '"]', 'center');
      },
      scrollTo_(sel, block){
        if (!window.matchMedia?.('(max-width: 1023px)').matches) return;
        this.$nextTick(() => document.querySelector(sel)?.scrollIntoView?.({ block }));
      },

      showHidden(repo){ window.__app?.toggleRepoHidden?.(repo); },

      // Live GitHub metadata (description, visibility, pushed-ago) for the shown
      // cards, from one account-repos list call, matched by name. A member the
      // list doesn't cover (e.g. beyond per_page, or not owned) simply shows
      // without meta.
      // The account's repos, fetched once per load pass and shared by every
      // consumer that needs it (card meta, repo-surface ref resolution), so a
      // load is one list call, not one per consumer. Reset to null at load top.
      accountRepos(){
        // Signed out there is no account to list; the anonymous fallback the
        // client reaches for answered a question nobody asked (see repo.js).
        if (!this.authed) return Promise.resolve([]);
        if (!this._acct){
          const gh = new window.GH({ token: window.TOKEN });
          this._acct = Promise.resolve().then(() => gh.repos()).catch(() => []);
        }
        return this._acct;
      },

      async enrichMeta(){
        const gh = new window.GH({ token: this.authed ? window.TOKEN : '' });
        const acct = await this.accountRepos();
        const byName = new Map(acct.map(r => [r.full_name, r]));
        for (const en of this.entries){
          const r = byName.get(en.repo);
          if (r){
            en.meta = {
              desc: r.description || '', priv: !!r.private,
              ago: (r.pushed_at && gh.ago) ? gh.ago(r.pushed_at) : '', ref: r.default_branch || 'main',
            };
          } else if (!en.meta){
            // Not in the list: one direct metadata read so the card still fills.
            try {
              const rr = await gh.req('/repos/' + en.repo);
              en.meta = { desc: rr.description || '', priv: !!rr.private,
                          ago: (rr.pushed_at && gh.ago) ? gh.ago(rr.pushed_at) : '', ref: rr.default_branch || 'main' };
            } catch { en.err = true; }
          }
        }
      },

      // The card's menu triggers, routed through the shell so a card and a
      // sidebar row fill the same panel with the same lists.
      cardMenu(e, ev, kind){
        window.__app?.toggleRepoMenu?.(e.repo, ev, kind);
      },
      cardMenuHover(e, ev, kind){
        window.__app?.hoverRepoMenu?.(e.repo, ev, kind);
      },
      menuLeave(){ window.__app?.hoverLeaveMenu?.(); },
      menuTint(e, kind){
        const s = window.__app;
        return s?.repoMenuAt && s.menuRepo === e.repo && s.menuKind === kind ? 'text-primary' : '';
      },

      // A card's cached activity, or null (public, uncrawled, or pre-cache).
      cardActivity(repo){ return this.activity[repo] || null; },
      // Verdicts from the cache's stored facts, judged against now. Returns only
      // what is not passing, so a current repo adds no badges at all: badging
      // green states would turn the row into furniture, and furniture stops
      // being read. The crawl probed; this judges. lib/kits/repo-checks.js explains
      // why those are two steps.
      // Abandoned branches per repo, for the card badge beside stranded.
      // Derived HERE rather than counted in the crawl, and the reason is the
      // rule about one property having one derivation: the pane's Abandoned
      // chip counts rows, so a crawl-side count over the full branch list
      // would report a larger number for the same word, and a card saying 5
      // beside a chip saying 2 makes a reader distrust both. One map, built
      // once per read, so a dozen cards do not each walk the list.
      get abandonedByRepo(){
        const by = new Map();
        for (const r of this.allBranchRows){
          if (this.branchState(r) !== 'closed') continue;
          by.set(r.repo, (by.get(r.repo) || 0) + 1);
        }
        return by;
      },
      cardAbandoned(repo){ return this.abandonedByRepo.get(repo) || 0; },

      // Per repo, for the card count: findings touching any subject in the repo,
      // branch or not, since a snag or a task is the repo's as much as a branch is.
      get findingsByRepo(){
        const by = new Map();
        for (const f of this.openFindings){
          const repos = new Set(f.subjects.map(s => window.Findings.repoOf(s)).filter(Boolean));
          for (const r of repos) by.set(r, (by.get(r) || 0) + 1);
        }
        return by;
      },
      cardFindings(repo){ return this.findingsByRepo.get(repo) || 0; },

      openRepoFindings(repo){ window.__app?.goTending?.({ repo }); },

      cardChecks(repo){
        const facts = this.activity[repo]?.checks;
        if (!Array.isArray(facts) || !facts.length || !window.RepoChecks) return [];
        return window.RepoChecks.notable(window.RepoChecks.verdict(facts, new Date()));
      },

      // A failing check in one phrase: its label and how far it is out. The
      // tip keeps the limit and, for a file behind its sources, their names.
      checkText(c){
        const said = c.ok === false && c.kind === 'newer-than' ? c.detail.replace(/ behind .*/s, ' behind its sources') : c.detail.split(', over ')[0];
        return c.label + ': ' + said;
      },

      // The branch walk stops at 500, so a capped count is a floor.
      branchCapped(repo){ return !!this.cardActivity(repo)?.scan?.listCapped; },
      branchCount(repo){
        const n = this.cardActivity(repo)?.counts?.branches || 0;
        return n + (this.branchCapped(repo) ? '+' : '') + (n === 1 ? ' branch' : ' branches');
      },

      // Each branch badge's destination: the Branches pane, narrowed to this
      // repo and to the scope the badge counts. The filter fields are the
      // Branches pane's, held by the estate, so they are written there.
      // Through goSub, not straight to the shell: `tab` is a getter over the
      // shell's view, so the pane is switched by navigating, which is also
      // what stamps the URL and the history entry.
      openRepoBranches(repo, scope = 'all'){
        est().branchScope = scope;
        est().openRepoFilter = repo;
        this.goSub('branches');
      },

      // ── Repos grid layout ────────────────────────────────────────────────
      // A section per group. Group order and within-group order both come from
      // each repo's own `order` (group weight = its lowest member's order), so
      // arrangement, like everything else, is a repo property. A -private
      // companion (nested) takes the place after its parent, in its group.
      // A group heading is the registry's per-repo group, written by the
      // owner or a session, unrecorded which; its tip names the kind and the
      // source (kits/authored-tip.js).
      repoGroupTip(){
        return window.AuthoredTip ? window.AuthoredTip.tip('repo-group', { what: 'group', source: 'the registry .web-tools.json, per-repo group' }) : { lead: '', icon: '', text: '' };
      },
      get groupSections(){
        const visible = this.entries.filter(e => !e.nested);
        const by = new Map();
        for (const e of visible){
          const g = e.group || '';
          if (!by.has(g)) by.set(g, []);
          by.get(g).push(e);
        }
        for (const arr of by.values()) arr.sort((a, b) => (a.order - b.order) || a.repo.localeCompare(b.repo));
        const groups = [...by.keys()].sort((ga, gb) => {
          const minA = Math.min(...by.get(ga).map(e => e.order));
          const minB = Math.min(...by.get(gb).map(e => e.order));
          return (minA - minB) || ga.localeCompare(gb);
        });
        const kid = p => this.entries.filter(c => c.nested && c.repo === p.repo + '-private');
        return groups.map(g => ({ group: g, items: by.get(g).flatMap(p => [p, ...kid(p)]) }));
      },

      // Card jumps for pins and projects (pinIsFile, pinLabel, openRepoAt,
      // openProjectFrom) went with those bands on 2026-07-31; the card no
      // longer routes to either. The shell keeps its own pinIsFile for the
      // sidebar's pin list, which is unaffected.

      // ── Add a repo to the estate: set estate:true in ITS OWN config ─────────
      // Membership is a repo property, so adding writes the target repo's
      // .web-tools.json (needs write access to that repo). Candidates come from
      // the header repo picker's already-loaded account list, minus current
      // members.
      addOpen: false,
      adding: false,
      addName: '',
      addGroup: '',
      addRepoNote: '',
      candidates: [],
      loadCandidates(){
        const rc = document.getElementById('repo')?.__repo;
        // Hidden members are already on the estate, so they are not candidates
        // to add; the Hidden section's Show button is their route back.
        const have = new Set([...this.entries, ...this.hiddenEntries].map(e => e.repo));
        this.candidates = (rc?.repos || []).map(r => r.full_name).filter(n => !have.has(n)).sort();
      },
      // Open the add form, optionally with a group preset (the per-category +).
      // The group stays editable, so a new category is still one keystroke away.
      openAdd(group){ this.addGroup = group || ''; this.addOpen = true; this.loadCandidates(); },
      // The estate's current group names, for the group comboboxes.
      get groupOptions(){
        return [...new Set(this.entries.map(e => e.group).filter(Boolean))].sort();
      },
      // Resolve a repo's default branch from the header picker's list, else a
      // direct metadata read, else 'main'.
      async repoRef(full){
        const rc = document.getElementById('repo')?.__repo;
        const known = (rc?.repos || []).find(r => r.full_name === full);
        if (known?.default_branch) return known.default_branch;
        try { return (await new window.GH({ token: window.TOKEN }).req('/repos/' + full)).default_branch || 'main'; }
        catch { return 'main'; }
      },
      // One write path for every membership decision. Read the repo's own
      // .web-tools.json, merge the patch, save it back. Both decisions this view
      // offers (join the estate, set aside) are properties OF THE REPO, so both
      // write the repo and neither touches a registry list; sharing the path is
      // what keeps that true of the second one by construction rather than by
      // remembering.
      //
      // Only a 404 starts from an empty config. Any other failed read throws,
      // because saving after it would replace the repo's whole manifest with the
      // patch alone. The read is fresh and its sha rides into a strict save, so
      // a commit that landed in between fails the save instead of being lost.
      async patchRepoConfig(full, patch, message){
        const ref = await this.repoRef(full);
        const g = new window.GH({ token: window.TOKEN, repo: full, ref });
        let cfg = {}, sha;
        try {
          const r = await g.get('.web-tools.json', window.GH.FRESH);
          sha = r.sha; cfg = JSON.parse(r.text);
        } catch (e) {
          if (e?.status !== 404) throw new Error('could not read .web-tools.json, so nothing was saved (' + (e?.message || e) + ')');
        }
        if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg))
          throw new Error('.web-tools.json is not a JSON object, so nothing was saved');
        Object.assign(cfg, patch);
        if (typeof g.save !== 'function' && window.gh?.load) await window.gh.load('gh-store.js');
        await g.save('.web-tools.json', cfg, message, { sha, strict: true });
        return cfg;
      },
      async addRepo(){
        const full = this.addName.trim();
        if (!full || !this.hasToken()) return;
        if (!/^[^/\s]+\/[^/\s]+$/.test(full)){
          Alpine.store('toast')?.('warning', 'Enter owner/repo', 'alert-warning', 4000); return;
        }
        if (this.entries.some(e => e.repo === full)){
          Alpine.store('toast')?.('info', full + ' is already on the estate', 'alert-info', 3000);
          this.addOpen = false; this.addName = ''; return;
        }
        this.adding = true;
        try {
          const patch = { estate: true };
          if (this.addGroup.trim()) patch.group = this.addGroup.trim();
          if (this.addRepoNote.trim()) patch.note = this.addRepoNote.trim();
          await this.patchRepoConfig(full, patch, 'Join the web-tools estate (estate: true) via Web Tools');
          Alpine.store('toast')?.('check-circle', 'Added ' + full, 'alert-success', 3000);
          this.addOpen = false; this.addName = ''; this.addGroup = ''; this.addRepoNote = '';
          this.unfiledMoved[full] = 'adopted';   // if it came off an Unfiled row, retire the row now
          // The shell's config-saved handler force-rebuilds the cache and reloads
          // the cards; don't rebuild here too, since a second concurrent write to
          // the registry cache would collide with it.
          document.dispatchEvent(new CustomEvent('web-tools:config-saved', { detail: { repo: full } }));
        } catch(e){
          Alpine.store('toast')?.('warning', 'Add failed: ' + (e?.message || e), 'alert-error', 6000);
        } finally { this.adding = false; }
      },

      // ── Unfiled: the account repos that are NOT on the estate ──────────────
      // Every load already fetches the whole account list (accountRepos, one
      // /user/repos call) and then discards everything that did not opt in, so a
      // repo you own but have not filed was invisible here. Non-membership was
      // modelled as "not yet added" and surfaced only inside the Add form's
      // datalist, which means the decision itself had no representation: there
      // was no way to say "I looked at this one and it does not belong on the
      // dashboard."
      //
      // Three states, on two independent axes, because they answer different
      // questions and both have a real population:
      //
      //   archived (GitHub)      is this finished?        → Retired
      //   conventions:'optout'   is it on my dashboard?   → Set aside
      //   neither                undecided                → Unfiled
      //
      // A live repo can be off the dashboard, so neither subsumes the other.
      // `archived` is the cheaper of the two and the only one needing no file in
      // the repo, which is what makes it reachable for a 2018 repo that will
      // never carry a .web-tools.json. It also rides in free on the list call
      // already being made, so a repo archived on GitHub moves itself into
      // Retired on the next load with nothing stored here.
      //
      // That self-correction is the whole argument for the Retire action being a
      // link out rather than a write. Deleting needs a delete_repo-scoped token
      // and this one is repo-scoped deliberately (the view's own "Get a token"
      // link says so), so widening it for a twice-a-year action would put a
      // delete-capable credential in localStorage and into every tossed page.
      // GitHub's danger zone also offers Archive above Delete and demands the
      // name typed, which is better space in front of the decision than a dialog
      // of ours. The page names the destination; GitHub performs the act; the
      // next read tells the truth.
      unfiledRepos: [],       // account rows not on the estate, normalized at load
      unfiledConf: {},        // name -> its own config, for the optout read
      unfiledMoved: {},       // optimistic state after a write (see below)
      // A fourth state: the repo is a member's satellite, by its name or by
      // the member's `satellites` field (docs/manifest-fields.csv), so the row
      // folds into Satellites and offers no Adopt. The shell owns the rule
      // (satelliteClaims); this reads it over this view's own map.
      satelliteClaims_: {},
      unfiledBusy: '',

      async loadUnfiled(confMap){
        this.unfiledConf = confMap || {};
        this.satelliteClaims_ = window.__app?.satelliteClaims?.(this.unfiledConf, Object.keys(this.unfiledConf)) || {};
        // The optimism is deliberately NOT cleared here. A write lands in the
        // repo at once but reaches these rows only through the registry's config
        // cache, which rebuilds asynchronously; clearing on every load would
        // bounce a just-filed row back to Unfiled for a pass, which reads as a
        // failed write. Each entry drops itself once the cache agrees with it,
        // so the override is self-retiring rather than sticky.
        for (const [name, want] of Object.entries(this.unfiledMoved)){
          const cfg = this.unfiledConf[name];
          if (want === 'aside' && cfg?.conventions === 'optout') delete this.unfiledMoved[name];
          if (want === 'adopted' && cfg?.estate === true) delete this.unfiledMoved[name];
        }
        const acct = await this.accountRepos();
        // Hidden members count as filed: they opted in and were then set out of
        // sight, so listing them as undecided would offer to adopt a repo that
        // is already on the estate.
        const have = new Set([...this.entries, ...this.hiddenEntries].map(e => e.repo));
        const gh = new window.GH({ token: window.TOKEN });
        this.unfiledRepos = acct.filter(r => !have.has(r.full_name)).map(r => ({
          repo: r.full_name,
          name: r.full_name.split('/')[1] || r.full_name,
          desc: r.description || '',
          priv: !!r.private,
          archived: !!r.archived,
          lang: r.language || '',
          pushedAt: r.pushed_at || '',
          ago: (r.pushed_at && gh.ago) ? gh.ago(r.pushed_at) : '',
        }));
      },

      // A satellite outranks archived: an archived satellite is read-only,
      // which suits a store of fetched files, and it still belongs to its parent.
      unfiledState(r){
        const moved = this.unfiledMoved[r.repo];
        if (moved) return moved;
        if (this.satelliteClaims_[r.repo]) return 'satellites';
        if (r.archived) return 'retired';
        if (this.unfiledConf[r.repo]?.conventions === 'optout') return 'aside';
        return 'open';
      },

      // The standings in the Unfiled list's order: undecided first, then the
      // settled ones, empty ones dropped. Newest push first inside each: the
      // age column then carries the sort, so the grouping does not have to.
      // Satellites sort by parent, then by name, so each parent's set reads as
      // one run under its label.
      get unfiledSections(){
        const buckets = { open: [], satellites: [], aside: [], retired: [] };
        for (const r of this.unfiledRepos) buckets[this.unfiledState(r)]?.push(r);
        for (const arr of Object.values(buckets)){
          arr.sort((a, b) => String(b.pushedAt).localeCompare(String(a.pushedAt)) || a.repo.localeCompare(b.repo));
        }
        const hostKey = (r) => this.satelliteOf(r);
        buckets.satellites.sort((a, b) => hostKey(a).localeCompare(hostKey(b)) || a.repo.localeCompare(b.repo));
        return [
          { key: 'open',      label: 'Unfiled',   icon: 'ph-tray',       items: buckets.open },
          { key: 'satellites', label: 'Satellites', icon: 'ph-planet',   items: buckets.satellites },
          { key: 'aside',     label: 'Set aside', icon: 'ph-eye-closed', items: buckets.aside },
          { key: 'retired',   label: 'Retired',   icon: 'ph-archive',    items: buckets.retired },
        ].filter(s => s.items.length);
      },
      // "budget-wa", or "home › budget-drs" when the parent is a project.
      satelliteOf(r){
        const c = this.satelliteClaims_[r?.repo];
        return c ? (c.host.split('/')[1] || c.host) + (c.projectLabel ? ' › ' + c.projectLabel : '') : '';
      },
      openSatelliteParent(r){
        const c = this.satelliteClaims_[r?.repo];
        if (!c) return;
        if (c.project && window.__app?.openProject) window.__app.openProject(c.host, { path: c.project });
        else this.openRepo(c.host);
      },

      // The Unfiled tab's one list, in the sections' order.
      get unfiledList(){ return this.unfiledSections.flatMap(sec => sec.items); },
      standingOf(r){
        const k = this.unfiledState(r);
        return k === 'satellites' ? { label: 'Satellite', icon: 'ph-planet' }
          : ({ open: { label: 'Undecided', icon: 'ph-tray' }, aside: { label: 'Set aside', icon: 'ph-eye-closed' }, retired: { label: 'Retired', icon: 'ph-archive' } })[k];
      },
      get paneTabs(){
        return [
          { k: 'members', n: 'Members', i: 'ph-cards', count: this.entries.length },
          { k: 'unfiled', n: 'Unfiled', i: 'ph-tray', count: this.unfiledRepos.length },
          { k: 'hidden', n: 'Hidden', i: 'ph-eye-closed', count: this.hiddenEntries.length },
        ];
      },

      // Adopt routes into the existing Add form rather than writing directly, so
      // group and note stay available on the one decision that wants them, and
      // membership keeps a single implementation.
      adoptUnfiled(r){
        this.addName = r.repo; this.addGroup = ''; this.addRepoNote = '';
        this.addOpen = true;
        this.loadCandidates();
        // The form is above the rule and the row is below it, so on a long
        // account the field it just filled would be off screen. Guarded: a host
        // without a real scrollTo (jsdom, an embed) must not lose the adopt.
        try { window.scrollTo?.({ top: 0, behavior: 'smooth' }); } catch {}
      },

      // Set aside writes the one field the conventions already define
      // (`"conventions": "optout"`, landed in PR #222 and graded by
      // lib/kits/portable-align.js), which until now had a schema entry and a
      // reader but no way to set it.
      async setAside(r){
        if (!this.hasToken() || this.unfiledBusy) return;
        this.unfiledBusy = r.repo;
        try {
          await this.patchRepoConfig(r.repo, { conventions: 'optout' },
            'Set aside: not part of the estate (conventions: optout) via Web Tools');
          this.unfiledMoved[r.repo] = 'aside';
          Alpine.store('toast')?.('check-circle', 'Set aside ' + r.repo, 'alert-success', 3000);
          document.dispatchEvent(new CustomEvent('web-tools:config-saved', { detail: { repo: r.repo } }));
        } catch(e){
          Alpine.store('toast')?.('warning', 'Set aside failed: ' + (e?.message || e), 'alert-error', 6000);
        } finally { this.unfiledBusy = ''; }
      },

      // The two GitHub destinations. Settings is where archive and delete both
      // live, so one address serves Retire and the un-retire of an archived row.
      repoSettingsUrl(repo){ return window.RepoAddress.github.repo(repo, 'settings'); },
      newRepoUrl(){ return 'https://github.com/new'; },

      // The account panel: the same dialog opened with no repo, so it shows the
      // token control alone. The Repos view is its only opener now that the
      // header shield is gone, in both auth states (add one, or replace/clear
      // the one in play).
      accountPanel(){
        document.getElementById('repo')?.__repo?.openDialog(null, { estate: true });
      },

      // ── Scope and adoption, per card ──────────────────────────────────────
      // Moved off the Map's own tab: the grading is about a repo, and the card
      // is where a repo is described. Map keeps the SET and the TRANSPORT, the
      // two things that belong to no single repo.
      //
      // Three live reads per repo (.claude/settings.json, CLAUDE.md,
      // .web-tools.json), graded by lib/kits/portable-align.js, which is pure and
      // tested. Probed once per estate load and only for cards on screen, so
      // this stays the cost it was when one tab carried it rather than
      // multiplying by however many repos the dashboard shows.
      adopt(e){ return this.adoptRows[e.repo] || null; },

      // A repo's own committed skills, from its manifest. A bare string is
      // shorthand for { name }, matching how projects and pins already read,
      // and origin defaults to local because that is the ordinary case: a
      // fork has to be declared, which is what keeps it from hiding.
      skillsOf(e){
        const repo = e.repo;
        const raw = this.adopt(e)?.skills
          || window.__app?.estateConfigs?.[repo]?.skills
          || [];
        if (!Array.isArray(raw)) return [];
        return raw
          .map(s => (typeof s === 'string' ? { name: s } : s))
          .filter(s => s && s.name)
          .map(s => ({ name: String(s.name), origin: s.origin === 'forked' ? 'forked' : 'local' }))
          .sort((a, b) => a.name.localeCompare(b.name));
      },
      skillsForked(e){ return this.skillsOf(e).filter(s => s.origin === 'forked'); },
      skillsTitle(e){
        const all = this.skillsOf(e), forked = this.skillsForked(e);
        if (!all.length) return '';
        const head = all.length + (all.length === 1 ? ' skill' : ' skills') +
          ' committed in this repo, which the plugin does not ship';
        const names = all.map(s => s.origin === 'forked' ? s.name + ' (forked)' : s.name).join(', ');
        return head + (forked.length ? '; ' + forked.length + ' a fork of a hub skill' : '') + '. ' + names;
      },
      verdictCls(r){ return (ADOPT_VERDICT[r?.verdict] || { cls: 'badge-ghost' }).cls; },

      // The four checks in the order they happen to a repo: it subscribes, it
      // enables plugins, it wires the conventions into CLAUDE.md, it declares a
      // config. The card names the ones that are off (adoptMissing), each the
      // next step.
      adoptChips(e){
        const r = this.adopt(e);
        if (!r || r.role) return [];
        return [
          { label: 'marketplace', on: !!r.marketplace },
          { label: 'plugins', on: !!(r.plugins || []).length,
            title: (r.plugins || []).join(', ') },
          { label: 'conventions', on: !!r.conventionsWired,
            title: r.hasClaudeMd && !r.conventionsWired ? 'CLAUDE.md present, conventions not wired in' : '' },
          { label: 'config', on: !!r.hasConfig },
        ];
      },

      adoptMissing(e){ return this.adoptChips(e).filter(c => !c.on).map(c => c.label).join(', '); },
      adoptTip(e){
        const has = this.adoptChips(e).filter(c => c.on).map(c => c.label).join(', ');
        return 'The shared set from web-tools: ' + (has ? 'has ' + has + ', ' : '') + 'lacks ' + this.adoptMissing(e);
      },

      // A repo's `scope` is either inline prose or a pointer to a markdown file
      // in that repo. The repo owns the story either way; this only shows it.
      scopeIsFile(s){ return typeof s === 'string' && /^[\w./-]+\.md$/.test(s.trim()); },
      scopeOf(e){ const r = this.adopt(e); return r ? (r.scope || '') : ''; },
      scopeText(r){ return (r?.scope && !this.scopeIsFile(r.scope)) ? r.scope : ''; },
      scopeFile(r){ return this.scopeIsFile(r?.scope) ? r.scope.trim() : ''; },
      scopeFileGh(r){ return window.RepoAddress.github.blob(r.repo, 'HEAD', this.scopeFile(r)); },

      // Route through openPinned so the landing flip is explicit: ensureBrowser
      // alone leaves the view untouched when the card's repo is already open
      // (always true for the default repo tapped from the estate).
      async openRepo(repo){ await window.__app?.openPinned(repo); },
    };
  });
});
