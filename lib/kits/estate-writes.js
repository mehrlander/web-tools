// kits/estate-writes.js: the Writes pane (window.EstateWrites): the commits of every
// repository by who wrote them.
//
// A part of the estate (alpineComponents/estate.js, ESTATE_PARTS, which says when it
// opens): its members become the estate's own, so `this` is the estate.
window.EstateWrites = {
  members({ IN_JOB, WHERE }) {
    return {
      writesDeepBusy: false,
      writesDeepLeft: null,
      // The repositories whose period stopped at WRITE_PAGES.
      writesShort: [],
      WRITE_PERIODS: [{ days: 0, label: 'Newest 30 each' }, { days: 1, label: '1 day' }, { days: 7, label: '7 days' }, { days: 30, label: '30 days' }],
      // KINDS order with counts folded in, so the row is stable as the data
      // moves and a kind with nothing in it still reads as present.
      get writeKindsWithCount(){
        const K = window.WriteKinds;
        if (!K) return [];
        const t = K.tally(this.queriedWriteRows);
        return K.KINDS.map(k => ({ ...k, count: t[k.key] }));
      },
      // The two sides of the row: the records that keep the app's state, and
      // the work on the code.
      get writeGroups(){
        const kinds = this.writeKindsWithCount;
        return [{ key: 'state', label: 'State' }, { key: 'development', label: 'Development' }]
          .map(g => ({ ...g, kinds: kinds.filter(k => !!k.state === (g.key === 'state')) }))
          .map(g => ({ ...g, n: g.kinds.reduce((a, k) => a + (k.count || 0), 0) }));
      },
      // A count, told as a guess where the kind is one. None is a count only
      // where every repository was read for the whole window.
      writeCount(k){
        const n = k.count || 0;
        if (n) return (k.sure === false ? '~' : '') + n;
        return this.writeDays && !this.writesDeepBusy && !this.writesDeepLeft && !this.writesShort.length ? '0' : '';
      },
      // GitHub's merge line, without the words every one of them has.
      writeLine(w){
        const m = /^Merge pull request (#\d+) from [^/\s]+\/(\S+)$/.exec(w.msg);
        return m ? m[1] + ' ' + m[2] : w.msg;
      },
      get writesShortNote(){
        return this.writesShort.map(r => r.repo.split('/').pop() + ' from ' + window.GH.ago(r.from)).join(', ');
      },
      // Every repository's commits of the last `days`, a hundred a page. A
      // repository that fails is named rather than taking the batch down.
      async setWriteDays(days, job){
        if (this.writesDeepBusy) return;
        if (!days) { this.writeDays = 0; this.writesDeep = []; this.writesShort = []; this.writesDeepLeft = null; return; }
        if (job !== IN_JOB) return window.GH.job('Writes: ' + days + (days === 1 ? ' day' : ' days'), 'tap', () => this.setWriteDays(days, IN_JOB));
        const WRITE_PAGES = 10;
        this.writesDeepBusy = true;
        try {
          const since = new Date(Date.now() - days * 864e5).toISOString(), short = [];
          const { got, unread } = await window.GH.readEach(Object.keys(this.activity || {}), async (repo) => {
            const g = new window.GH({ token: window.TOKEN, repo }), out = [];
            for (let page = 1; page <= WRITE_PAGES; page++) {
              const list = await g.req('commits?since=' + since + '&per_page=100&page=' + page) || [];
              for (const c of list) out.push({ repo, sha: c.sha, msg: (c.commit?.message || '').split('\n')[0],
                date: c.commit?.committer?.date || c.commit?.author?.date || '', author: c.commit?.author?.name || c.author?.login || '' });
              if (list.length < 100) return out;
            }
            short.push({ repo, from: out.at(-1).date });
            return out;
          }, { where: WHERE, what: 'commits of' });
          this.writesDeep = got.flat();
          this.writesShort = short;
          this.writesDeepLeft = window.GH.leftOut(unread, 'repo');
          this.writeDays = days;
        } finally { this.writesDeepBusy = false; }
      },
    };
  },
  seats({ moreButton, readFailure, signedOut }) {
    return {
      writes: `
            ${signedOut('The commit stream comes from the private registry.')}

            <div x-show="authed">
              <!-- The mix, as the filter: each kind's count rides on the chip
                   that narrows the stream to it, so the numbers ARE the control
                   (html-style rule 1) rather than a line of totals above it. -->
              <div class="flex flex-wrap items-center gap-x-1.5 gap-y-2 mb-3" data-slot="frame:count-chips">
                <button @click="writeKind = ''"
                        class="px-2.5 py-1 rounded-md text-sm transition-colors"
                        :class="writeKind === '' ? 'bg-primary/10 text-primary' : 'text-base-content/60 hover:text-base-content'">
                  All <span class="font-mono text-xs" x-text="queriedWriteRows.length"></span>
                </button>
                <template x-for="g in writeGroups" :key="g.key">
                  <div class="flex flex-wrap items-center gap-1 border-l border-base-300 pl-2.5" :data-at="'writes-' + g.key">
                    <span class="text-xs font-mono uppercase tracking-wide text-base-content/60 whitespace-nowrap max-sm:w-full"><span x-text="g.label"></span> <span x-show="g.n" x-text="g.n"></span></span>
                    <template x-for="k in g.kinds" :key="k.key">
                      <button @click="writeKind = (writeKind === k.key ? '' : k.key)" :data-title-tip="k.what"
                              class="flex items-center gap-1 px-2 py-1 rounded-md text-sm transition-colors"
                              :class="writeKind === k.key ? 'bg-primary/10 text-primary' : 'text-base-content/60 hover:text-base-content'">
                        <i class="ph text-base" :class="k.icon"></i>
                        <span x-text="k.label"></span>
                        <span class="font-mono text-xs" x-text="writeCount(k)"></span>
                      </button>
                    </template>
                  </div>
                </template>
              </div>

              <!-- The window. The cache's list opens the pane and costs no
                   call; a number of days reads every repository for them. -->
              <div class="flex flex-wrap items-center gap-2 mb-3">
                <div class="flex items-center gap-1" role="group" aria-label="Period" data-slot="frame:period">
                  <template x-for="p in WRITE_PERIODS" :key="p.days">
                    <button @click="setWriteDays(p.days)" :disabled="writesDeepBusy" :aria-pressed="writeDays === p.days"
                            class="px-2.5 py-1 rounded-full text-sm whitespace-nowrap transition-colors disabled:opacity-50"
                            :class="writeDays === p.days ? 'bg-primary/10 text-primary' : 'bg-base-200/60 text-base-content/60 hover:text-base-content'"
                            x-text="p.label"></button>
                  </template>
                </div>
                <span x-show="writesDeepBusy" class="loading loading-spinner loading-xs"></span>
                <span x-show="writesShort.length" class="text-sm text-base-content/60" x-text="writesShortNote"></span>
                <span x-show="writesDeepLeft" class="text-sm text-error" x-text="writesDeepLeft?.text" :data-title-tip="writesDeepLeft?.tip || null"></span>
              </div>

              ${readFailure('activity', 'branch')}
              <p x-show="!writeRows.length && !activityLoading && !activityReadError" class="text-base text-base-content/60">
                No commits cached yet. On Branches, “checked” opens the cache's State row, which has Refresh.
              </p>
              <p x-show="writeRows.length && !writeList.length && activityQuery.trim()"
                 class="text-base text-base-content/60">
                <span x-show="!queriedWriteRows.length" x-text="'No cached commit matches ' + JSON.stringify(activityQuery.trim()) + '.'"></span>
                <span x-show="queriedWriteRows.length">
                  <span x-text="window.plural(queriedWriteRows.length, 'commit matches', 'commits match') + ' under another kind.'"></span>
                  <button type="button" class="link link-primary" @click="showQueryIn('writes')">Show all</button></span></p>

              <!-- The separator is a per-row border keyed on the loop index,
                   not divide-y + divide-base-200: daisyUI ships no divide-*
                   family and Tailwind has no base-200 in its own palette, so the
                   colour utility would compile to nothing and divide-y alone
                   paints in the TEXT colour. The html-style skill's
                   references/mechanics.md states it at Key Conventions 7, and 8
                   says to take the position from the loop rather than from an
                   adjacency selector inside an x-for.

                   No backticks anywhere in this comment, deliberately: this
                   markup is a JS template literal, so one ends the string. -->
              <!-- data-pattern and data-part declare this a List and name its
                   parts (data/ui-units/codebook.md, "Declaring a pattern in
                   markup"); nothing at runtime reads them. -->
              <div data-pattern="list" data-part="list">
                <template x-for="(w, i) in writeList.slice(0, writeShowN)" :key="w.repo + w.sha">
                  <div class="flex items-baseline gap-2 py-1.5"
                       :class="i && 'border-t border-base-200'" data-part="item">
                    <i class="ph shrink-0 text-base translate-y-0.5" data-part="meta"
                       :class="[w.kind.icon, 'text-base-content/50']" :data-title-tip="w.kind.label"></i>
                    <div class="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-2">
                      <span class="block text-sm text-base-content/60 sm:w-36 sm:shrink-0 sm:truncate" data-part="meta" x-text="w.short"></span>
                      <a :href="window.RepoAddress.github.commit(w.repo, w.sha)" target="_blank" rel="noopener" data-write-line
                         class="block min-w-0 break-words text-base hover:text-primary" data-part="title" x-text="writeLine(w)"></a>
                    </div>
                    <span class="text-xs font-mono text-base-content/60 shrink-0" data-part="meta" x-text="w.when"></span>
                  </div>
                </template>
              </div>
              ${moreButton('writeShowN', 'writeList.length', 'writeShowN += LIST_PAGE', 'writeShowN >= LIST_PAGE && ')}
            </div>`,
    };
  },
};
