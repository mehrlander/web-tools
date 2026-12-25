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
      // KINDS order with counts folded in, so the row is stable as the data
      // moves and a kind with nothing in it still reads as present.
      get writeKindsWithCount(){
        const K = window.WriteKinds;
        if (!K) return [];
        const t = K.tally(this.queriedWriteRows);
        return K.KINDS.map(k => ({ ...k, count: t[k.key] }));
      },
      // The span the rows actually cover. A share of an unknown window is not a
      // share, and the cache's window is three hours in the repo the app writes
      // to most and a month in a quiet one.
      get writeWindow(){
        const d = this.writeRows.map(r => r.date).filter(Boolean).sort();
        if (!d.length) return '';
        const day = s => String(s).slice(0, 10);
        return day(d[0]) === day(d.at(-1)) ? day(d[0]) : day(d[0]) + ' … ' + day(d.at(-1));
      },
      // One page of commits per estate repo, on request. The cache keeps thirty
      // per repo, which in web-tools-private is about three hours, so the app's
      // own writes are usually outside it: this is how the pane reaches the
      // thing it exists to show. A repo that fails is skipped rather than
      // taking the batch down, since a partial read is still a longer window.
      async loadDeepWrites(job){
        if (this.writesDeepBusy) return;
        if (job !== IN_JOB) return window.GH.job('Writes: deep scan', 'tap', () => this.loadDeepWrites(IN_JOB));
        this.writesDeepBusy = true;
        try {
          const { got, unread } = await window.GH.readEach(Object.keys(this.activity || {}), async (repo) =>
            (await new window.GH({ token: window.TOKEN, repo }).commits(100)).map(c => ({ ...c, repo })), { where: WHERE, what: 'commits of' });
          this.writesDeep = got.flat();
          this.writesDeepLeft = window.GH.leftOut(unread, 'repo');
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
              <div class="flex flex-wrap items-center gap-1.5 mb-3" data-slot="frame:count-chips">
                <button @click="writeKind = ''"
                        class="px-2.5 py-1 rounded-md text-sm transition-colors"
                        :class="writeKind === '' ? 'bg-base-200 text-base-content' : 'text-base-content/60 hover:text-base-content'">
                  All <span class="font-mono text-xs" x-text="queriedWriteRows.length"></span>
                </button>
                <template x-for="k in writeKindsWithCount" :key="k.key">
                  <button @click="writeKind = (writeKind === k.key ? '' : k.key)"
                          class="flex items-center gap-1 px-2.5 py-1 rounded-md text-sm transition-colors"
                          :class="writeKind === k.key
                            ? (k.state ? 'bg-primary/10 text-primary' : 'bg-base-200 text-base-content')
                            : (k.state ? 'text-primary/70 hover:text-primary' : 'text-base-content/60 hover:text-base-content')">
                    <i class="ph text-base" :class="k.icon"></i>
                    <span x-text="k.label"></span>
                    <span class="font-mono text-xs" x-text="k.count"></span>
                    <span x-show="!k.sure" class="text-xs opacity-60">?</span>
                  </button>
                </template>
                <div class="grow"></div>
                <!-- The window, stated rather than assumed. The cache keeps the
                     newest 30 commits per repo, so in a repo taking 200 a day
                     that is three hours and in a quiet one it is a month. A
                     share read without this is a share of an unknown span. -->
                <span class="text-xs font-mono text-base-content/50" x-text="writeWindow"></span>
              </div>

              <!-- Deeper: the cache's window is short where the app writes
                   most, which is exactly where this pane is worth reading. One
                   page of commits per repo, on request, merged into the same
                   list. Not automatic: ten calls is what the activity cache
                   exists to avoid paying on every visit. -->
              <div class="flex items-center gap-2 mb-3">
                <button @click="loadDeepWrites()" :disabled="writesDeepBusy"
                        class="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm border border-base-300 hover:bg-base-200 transition-colors disabled:opacity-50">
                  <i class="ph text-base" :class="writesDeepBusy ? 'ph-circle-notch animate-spin' : 'ph-clock-counter-clockwise'"></i>
                  <span x-text="writesDeepBusy ? 'Reading…' : 'Read 100 per repo'"></span>
                </button>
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
                   not divide-y + divide-base-200, which is how this shipped and
                   what drew BLACK hairlines. daisyUI ships no divide-* family
                   and Tailwind has no base-200 in its own palette, so the
                   colour utility compiled to nothing and was dropped silently;
                   Tailwind v4 then defaults border-color to currentColor, so
                   divide-y alone paints in the TEXT colour. The html-style
                   skill's references/mechanics.md states it at Key Conventions
                   7, and 8 says to take the position from the loop rather than
                   from an adjacency selector inside an x-for.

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
                       :class="[w.kind.icon, w.kind.state ? 'text-primary' : 'text-base-content/40']"></i>
                    <a :href="window.RepoAddress.github.commit(w.repo, w.sha)" target="_blank" rel="noopener"
                       class="font-mono text-xs text-base-content/50 hover:text-primary shrink-0" data-part="meta"
                       x-text="w.sha.slice(0, 7)"></a>
                    <span class="text-xs text-base-content/50 shrink-0 hidden sm:inline" data-part="meta" x-text="w.short"></span>
                    <span class="text-base min-w-0 break-words" data-part="title" x-text="w.msg"></span>
                    <div class="grow"></div>
                    <span class="text-xs font-mono text-base-content/40 shrink-0" data-part="meta" x-text="w.when"></span>
                  </div>
                </template>
              </div>
              ${moreButton('writeShowN', 'writeList.length', 'writeShowN += LIST_PAGE', 'writeShowN >= LIST_PAGE && ')}
            </div>`,
    };
  },
};
