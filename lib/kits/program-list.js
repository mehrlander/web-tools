// kits/program-list.js: every program compared, which the Program view shows when
// its address names none (window.ProgramList): a row a program, with the counts of
// its paths, measures, reviewers and inquiries, each opening what it counts.
//
// A part of the Program view (alpineComponents/program.js, PROGRAM_PARTS, which
// says when it opens): its members become the view's own, so `this` is the view.
window.ProgramList = {
  seats: () => ({
    list: `
          <template x-if="!name && hasToken()">
            <section class="@container min-h-0 overflow-y-auto px-4 sm:px-6 pb-6" data-at="program-comparison" data-program-comparison>
              <header class="flex items-center gap-3 py-3">
                <h1 class="text-xl font-bold">Programs</h1>
                <span class="text-base-content/60 tabular-nums" x-text="rows.length"></span>
                <button type="button" @click="refresh()" :disabled="loading" class="btn btn-ghost btn-sm ml-auto"><i class="ph ph-arrows-clockwise"></i>Refresh</button>
              </header>
              <p data-shown="empty" x-show="!rows.length && !loading && !error" class="text-base-content/60">No programs available.</p>
              <div class="sticky top-0 z-[1] bg-base-100 grid grid-cols-4 @3xl:grid-cols-[minmax(0,1fr)_repeat(4,5.5rem)] items-center text-center text-sm font-medium text-base-content/60 py-2" data-compare-head>
                <span class="hidden @3xl:block"></span><span>Paths</span><span>Measures</span><span>Reviewers</span><span>Inquiries</span>
              </div>
              <template x-for="p in rows" :key="p.key">
                <article class="grid grid-cols-4 @3xl:grid-cols-[minmax(0,1fr)_repeat(4,5.5rem)] gap-y-2 py-3 items-center border-t border-base-200" data-shown="content" :data-compare-program="p.name">
                  <div class="col-span-full @3xl:col-span-1 flex items-start gap-3 min-w-0 pr-2">
                    <button type="button" class="mt-0.5 shrink-0" @click="openComparison(p)" :aria-label="'Open ' + p.label">
                      <img x-show="iconSrc(p)" :src="iconSrc(p)" alt="" class="size-8">
                      <i x-show="!iconSrc(p)" class="ph text-2xl" :class="p.icon"></i>
                    </button>
                    <div class="min-w-0">
                      <button type="button" class="font-semibold hover:text-primary" @click="openComparison(p)"><span x-text="p.label"></span><i class="ph ph-arrow-right ml-1 text-sm text-base-content/50"></i></button>
                      <span x-show="p.proposed" class="badge badge-sm badge-ghost">proposed</span>
                      <p class="text-sm text-base-content/70 break-words" x-text="p.scope"></p>
                    </div>
                  </div>
                  <template x-for="metric in comparisonMetrics(p)" :key="metric.key">
                    <button type="button" class="flex flex-col items-center gap-0.5 rounded-lg p-1 enabled:hover:bg-base-200 disabled:opacity-50 tabular-nums"
                            :class="comparisonIs(p, metric.key) && 'bg-primary/10 text-primary'"
                            :disabled="!metric.count" :aria-label="p.label + ' · ' + metric.label + ' · ' + (metric.count ?? 'unavailable')"
                            :aria-expanded="metric.key === 'inquiries' ? null : String(comparisonIs(p, metric.key))"
                            :data-compare-metric="metric.key" @click="compareMetric(p, metric.key)">
                      <span class="flex items-center gap-1"><span x-text="metric.count ?? '·'"></span>
                        <i x-show="metric.count" class="ph text-xs" :class="metric.key === 'inquiries' ? 'ph-arrow-right' : comparisonIs(p, metric.key) ? 'ph-caret-up' : 'ph-caret-down'"></i>
                      </span>
                    </button>
                  </template>
                  <template x-if="comparisonKey === p.key">
                    <div class="col-span-full flex flex-wrap items-center gap-x-4 gap-y-1.5 bg-base-200/50 rounded-lg p-3 text-sm" data-compare-detail>
                      <template x-for="g in (comparisonPart === 'watches' ? watchGroups(p) : [])" :key="g.key">
                        <div class="w-full grid @3xl:grid-cols-[10rem_minmax(0,1fr)] gap-x-4 gap-y-0.5" data-compare-folder :data-folder="g.key">
                          <span class="font-mono text-base-content/60 break-all" x-text="g.label"></span>
                          <div class="flex flex-wrap gap-x-4 gap-y-0.5 min-w-0">
                            <template x-for="f in g.files" :key="f.path">
                              <a class="min-w-0 break-all hover:text-primary" :href="commitHref(p, f, f.path)" :data-peek="commitPeek(p, f, f.path)" target="_blank" rel="noopener" x-text="f.name"></a>
                            </template>
                          </div>
                        </div>
                      </template>
                      <template x-for="m in (comparisonPart === 'measures' ? p.measures : [])" :key="m">
                        <button type="button" class="text-primary hover:underline" @click="openComparison(p, 'measures')" x-text="measureTitle(p, m)"></button>
                      </template>
                      <template x-for="r in (comparisonPart === 'reviewers' ? p.reviewers : [])" :key="r">
                        <button type="button" class="text-primary hover:underline" @click="openAgent(r)" x-text="r.split(':').pop()"></button>
                      </template>
                    </div>
                  </template>
                </article>
              </template>
            </section>
          </template>`,
  }),
  members() {
    return {
      comparisonKey: '', comparisonPart: '',
      openComparison(p, tab = ''){ window.__app?.goProgram?.(p.name, tab); },
      comparisonMetrics(p){
        return [
          { key: 'watches', label: 'Paths', count: p.watches.length },
          { key: 'measures', label: 'Measures', count: p.measures.length },
          { key: 'reviewers', label: 'Reviewers', count: p.reviewers.length },
          { key: 'inquiries', label: 'Inquiries', count: this.tasksOf(p) },
        ];
      },
      // The watched paths under their top folders, each folder named once, with
      // its repository where the program watches more than one.
      watchGroups(p){
        const by = new Map(), many = new Set(p.watches.map(w => w.repo)).size > 1;
        for (const w of p.watches) {
          const cut = w.path.replace(/\/+$/, '').indexOf('/') + 1, dir = w.path.slice(0, cut), key = w.repo + ':' + dir;
          if (!by.has(key)) by.set(key, { key, label: (many ? w.repo.split('/').pop() + '/' : '') + dir || '/', files: [] });
          by.get(key).files.push({ repo: w.repo, path: w.path, name: w.path.slice(cut) });
        }
        for (const g of by.values()) g.files.sort((a, b) => a.name.localeCompare(b.name));
        return [...by.values()].sort((a, b) => a.key.localeCompare(b.key));
      },
      // A reviewer's own row in the Map's Agents tab.
      openAgent(r){
        const agent = String(r).split(':').pop();
        if (window.__app?.goMapItem) return window.__app.goMapItem('agents', agent);
        this.openView('?view=map&tab=agents&agent=' + encodeURIComponent(agent));
      },
      comparisonIs(p, part){ return this.comparisonKey === p.key && this.comparisonPart === part; },
      compareMetric(p, part){
        if (part === 'inquiries') return this.openComparison(p, 'tasks');
        this.comparisonKey = this.comparisonIs(p, part) ? '' : p.key;
        this.comparisonPart = part;
      },
    };
  },
};
