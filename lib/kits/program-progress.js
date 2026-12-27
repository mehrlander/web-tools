// kits/program-progress.js: the Progress tab of a program (window.ProgramProgress):
// its items in the registry's daily and weekly digests.
//
// A part of the Program view (alpineComponents/program.js, PROGRAM_PARTS, which
// says when it opens): its members become the view's own, so `this` is the view.
window.ProgramProgress = {
  seats: () => ({
    progress: `
                <!-- Progress: this program's items in one digest from the
                     registry's progress/ folder (loadProgress), a day's or a
                     week's, picked from the index; the Markdown digest covers
                     every program. -->
                <section x-show="tabOf(p) === 'progress' && hasToken()" x-effect="visible && tabOf(p) === 'progress' && loadProgress()" role="tabpanel" class="flex flex-col gap-3 min-w-0 pb-8" data-program-progress>
                  <div class="flex flex-wrap items-center gap-2">
                    <div role="tablist" aria-label="Day or week" class="inline-flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5">
                      <template x-for="s in [['daily', 'Day'], ['weekly', 'Week']]" :key="s[0]">
                        <button type="button" role="tab" @click="pickProgress(s[0])" :aria-selected="progress.kind === s[0]" :data-progress-kind="s[0]"
                                class="px-2.5 py-1 rounded-md text-sm font-medium transition-colors cursor-pointer"
                                :class="progress.kind === s[0] ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'"
                                x-text="s[1]"></button>
                      </template>
                    </div>
                    <select x-show="progressList().length" class="select select-sm w-auto" aria-label="Window" data-progress-pick
                            :value="progressRow()?.label" @change="pickProgress(progress.kind, $event.target.value)">
                      <template x-for="r in progressList()" :key="r.label">
                        <option :value="r.label" :selected="r === progressRow()" x-text="r.label + ' (' + progressCount(p, r) + ')'"></option>
                      </template>
                    </select>
                    <a x-show="progressFileUrl()" :href="progressFileUrl()" target="_blank" rel="noopener"
                       class="ml-auto inline-flex items-center gap-1.5 text-sm text-base-content/60 hover:text-primary" data-progress-file>
                      <i class="ph ph-file-text"></i><span>Every program</span></a>
                  </div>
                  <p x-show="(progressDigest() || progressIndex()).state === 'loading'" class="text-base text-base-content/40">Loading…</p>
                  <p data-shown="empty" x-show="progressIndex().state === 'none'" class="text-base text-base-content/50">No digests yet.</p>
                  <p x-show="(progressDigest() || progressIndex()).state === 'error'" class="text-sm text-error font-mono break-all" x-text="(progressDigest() || progressIndex()).err"></p>
                  <p data-shown="empty" x-show="progressDigest()?.state === 'ok' && !progressGroups(p).length" data-progress-empty class="text-base text-base-content/50">Nothing moved for this program.</p>
                  <template x-for="g in progressGroups(p)" :key="g.k">
                    <div data-shown="content" class="flex flex-col gap-1 min-w-0" data-progress-group :data-kind="g.k">
                      <h3 class="text-sm font-medium text-base-content/60"><span x-text="g.n"></span> <span class="tabular-nums" x-text="g.items.length"></span></h3>
                      <ul class="flex flex-col gap-1">
                        <template x-for="(i, n) in g.items" :key="g.k + n">
                          <li class="flex items-baseline gap-2 min-w-0" data-progress-item>
                            <span class="shrink-0 w-24 text-xs tabular-nums text-base-content/50" x-text="progressWhen(i)"></span>
                            <a :href="i.url" target="_blank" rel="noopener" class="min-w-0 text-base break-words hover:text-primary"
                               :data-title-tip="(i.why?.[p.name] || []).join('; ')" x-text="progressLine(i)"></a>
                          </li>
                        </template>
                      </ul>
                    </div>
                  </template>
                </section>`,
  }),
  members({ keep }) {
    const PROGRESS_INDEX = 'progress/index.json';
    return {
      progress: { kind: 'daily', label: '' },

      // ── The progress digests ─────────────────────────────────────────────
      // python/progress-digest.py writes a digest a day and a week into the
      // registry's progress/ folder, each item already attributed to the
      // programs it touches, and lists them in progress/index.json. The index is
      // read, then the digest picked, else the newest, and the tab shows this
      // program's items by kind. Signed in only: the registry is private.
      progressKinds: [['pr-merged', 'Pull requests merged'], ['pr-opened', 'Pull requests opened'],
        ['task-opened', 'Tasks opened'], ['task-closed', 'Tasks closed'], ['inquiry-opened', 'Inquiries opened'],
        ['inquiry-closed', 'Inquiries closed'], ['inquiry-log', 'Inquiry log entries'], ['task-log', 'Task log entries'],
        ['call-filed', 'User calls filed'], ['call-answered', 'User calls answered'],
        ['charter-note', 'Charter notes'], ['note', 'Notes']],
      loadProgress(){
        if (!this.hasToken()) return;
        this.loadDigest(PROGRESS_INDEX);
        const row = this.progressRow();
        if (row) this.loadDigest(row.path);
      },
      loadDigest(path){
        return keep(this.digests, path, 'progress', 'The progress digest ' + path,
          async () => JSON.parse((await this.notesGh().get(path, window.GH.FRESH)).text), { none: { items: [] }, absent: 'none' });
      },
      progressIndex(){ return this.digests[PROGRESS_INDEX] || { state: 'loading' }; },
      progressList(){ return this.progressIndex()[this.progress.kind] || []; },
      progressRow(){ const list = this.progressList(); return list.find(r => r.label === this.progress.label) || list[0] || null; },
      pickProgress(kind, label = ''){ this.progress = { kind, label }; },
      progressDigest(){
        const row = this.progressRow();
        return row ? this.digests[row.path] || { state: 'loading', items: [] } : null;
      },
      progressGroups(p){
        const d = this.progressDigest();
        if (!d || d.state !== 'ok') return [];
        const mine = (d.items || []).filter(i => (i.programs || []).includes(p.name));
        return this.progressKinds.map(([k, n]) => ({ k, n, items: mine.filter(i => i.kind === k) })).filter(g => g.items.length);
      },
      progressCount(p, row){ return row?.counts?.[p.name] || 0; },
      progressWhen(i){
        const t = new Date(/T/.test(i.at) ? i.at : i.at + 'T12:00:00');
        const day = t.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', timeZone: 'America/Los_Angeles' });
        return /T/.test(i.at) ? day + ' ' + t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' }) : day;
      },
      progressLine(i){
        if (i.kind === 'note' || i.kind === 'charter-note') return (i.author ? i.author + ': ' : '') + (i.text || '');
        return (i.ref ? i.ref + ' ' : '') + i.title + (i.answer ? ': ' + i.answer : '') + (i.text ? ': ' + i.text : '');
      },
      progressFileUrl(){
        const row = this.progressRow();
        return row ? window.RepoAddress.github.blob(this.registry(), 'main', row.path.replace(/\.json$/, '.md')) : '';
      },
    };
  },
};
