// map-aims.js: the Map's Purpose tab (map.js, MAP_PARTS), in a file of its own.
// docs/aims.json with its goals, initiatives and reading paths, set as a
// document.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapAims() {
  Alpine.data('mapAims', function () {
    const {
      useRef, mapToolbar, mapChip, mapChipOn, mapChipOff,
    } = window.MapUi;

    // The Overview/Purpose subview. The mission the estate's material serves and
    // the goals it is held to. Not a registry: the suite holds a registry to being a CSV, and
    // four goals classify nothing, so this reads like routes.json.
    const AIMS_MANIFEST = 'docs/aims.json';
    const AIMS_GOALS = 'docs/aims-goals.csv';
    const AIMS_INITIATIVES = 'docs/aims-initiatives.csv';
    const AIMS_READING = 'docs/aims-reading.csv';

    return {
      init() { this.partOpened('aims', this); },

      tabReads() { return Promise.all([this.loadAims(), this.loadAimsInquiries()]); },

      tokenReads() { return this.loadAimsInquiries(); },

      tabSources({ add }) {
        [AIMS_MANIFEST, AIMS_GOALS, AIMS_INITIATIVES, AIMS_READING].forEach(p => add(p));
        if (this.hasToken()) add('inquiries', 'Inquiries', 'Each record\'s initiative and status', this.registry());
      },

      template: `
          <!-- ── Docs / Purpose ─────────────────────────── -->
          <section x-show="mapTab==='aims'">
            ${mapToolbar(`<button type="button" @click="copyAimsMd()" :disabled="!aims"
                      class="flex items-center gap-1.5 text-base text-base-content/60 hover:text-primary px-2 py-1 rounded-lg hover:bg-base-200 transition-colors disabled:opacity-40">
                <i class="ph ph-copy text-lg"></i>Copy as Markdown</button>`)}

            <template x-if="aimsErr">
              <div class="text-error text-sm mb-4" x-text="aimsErr"></div>
            </template>
            <template x-if="aims">
              <div class="flex flex-col gap-10" data-pattern="fields">
                <div class="grid gap-x-8 gap-y-3 @3xl:grid-cols-[7rem_1fr]">
                  <div class="text-sm uppercase tracking-widest text-base-content/40">Mission</div>
                  <p class="text-2xl leading-9 font-medium" x-text="aims.mission"></p>
                </div>
                <div class="grid gap-x-8 gap-y-3 @3xl:grid-cols-[7rem_1fr]">
                  <div class="text-sm uppercase tracking-widest text-base-content/40">Goals</div>
                  <ol class="flex flex-col gap-5">
                    <template x-for="g in aims.goals" :key="g.key">
                      <li class="text-xl leading-8">
                        <span class="font-semibold" x-text="g.name + '.'"></span>
                        <span x-text="' ' + g.gloss"></span>
                      </li>
                    </template>
                  </ol>
                </div>
                <div class="grid gap-x-8 gap-y-3 @3xl:grid-cols-[7rem_1fr]" x-show="aims.initiatives?.length">
                  <div class="text-sm uppercase tracking-widest text-base-content/40">Initiatives</div>
                  <div class="flex flex-col gap-5 min-w-0">
                    <!-- The inquiries that name an initiative, by status. The
                         picked status lists each initiative's records under it. -->
                    <div x-show="aimsStatuses.length" class="flex flex-wrap items-center gap-1.5 text-sm" role="radiogroup" aria-label="Inquiries by status" data-at="aims-inquiries">
                      <span class="inline-flex items-center gap-1.5 text-base-content/60"><i class="ph ph-seal-question text-base" aria-hidden="true"></i>Inquiries</span>
                      <template x-for="s in aimsStatuses" :key="s.status">
                        <button type="button" role="radio" :aria-checked="String(aimsStatus === s.status)" @click="aimsStatus = s.status" :data-aims-status="s.status"
                                class="${mapChip} cursor-pointer" :class="aimsStatus === s.status ? '${mapChipOn}' : '${mapChipOff}'">
                          <span x-text="s.status"></span><span class="tabular-nums opacity-70" x-text="s.n"></span></button>
                      </template>
                    </div>
                    <p x-show="aimsInqErr" class="text-sm text-error" x-text="aimsInqErr"></p>
                    <ol class="flex flex-col gap-5">
                      <template x-for="init in aims.initiatives" :key="init.key">
                        <li class="text-xl leading-8 min-w-0" :data-initiative="init.key">
                          <span class="font-semibold" x-text="init.name + '.'"></span>
                          <span x-text="' ' + init.gloss"></span>
                          <ul x-show="aimsInquiriesOf(init.key).length" class="mt-1 flex flex-wrap gap-x-5 gap-y-0.5 text-base leading-7">
                            <template x-for="q in aimsInquiriesOf(init.key)" :key="q.id">
                              <li class="min-w-0"><a :href="aimsInquiryUrl(q.id)" target="_blank" rel="noopener" class="text-primary hover:underline underline-offset-4 break-words first-letter:uppercase inline-block" :data-title-tip="q.title" x-text="q.name"></a></li>
                            </template>
                          </ul>
                        </li>
                      </template>
                    </ol>
                  </div>
                </div>
                <div class="grid gap-x-8 gap-y-3 @3xl:grid-cols-[7rem_1fr]">
                  <div class="text-sm uppercase tracking-widest text-base-content/40">Reading</div>
                  <div class="flex flex-col gap-3">
                    <template x-for="r in aims.reading" :key="r.path">
                      <div class="text-lg leading-7">
                        <a :href="readingUrl(r)" target="_blank" rel="noopener"
                           class="font-medium underline underline-offset-4 decoration-[var(--color-base-300)] hover:text-primary"
                           x-text="(r.repo || hub()).split('/')[1] + '/' + r.path"></a>
                        <span x-show="r.private" class="text-sm uppercase tracking-widest text-base-content/40"> private</span>
                        <span class="text-base-content/70" x-text="' ' + r.gloss"></span>
                      </div>
                    </template>
                    <button type="button" @click="goRepos()"
                            class="self-start flex items-center gap-1.5 text-base text-base-content/60 hover:text-primary px-2 py-1 -ml-2 rounded-lg hover:bg-base-200 transition-colors"
                            data-title-tip="Each repo's own scope statement, on its card">
                      <i class="ph ph-squares-four text-lg"></i>What each repo is for</button>
                  </div>
                </div>
              </div>
            </template>
          </section>
      `,

      aims: null,
      aimsLoading: false,
      aimsErr: '',

      // The inquiry records that name an initiative, from the private
      // registry: read with a token, through the store the Inquiries view
      // keeps, and left out without one.
      aimsInq: null,
      aimsInqErr: '',
      aimsStatus: 'open',
      async loadAimsInquiries(){
        if (this.aimsInq || !this.hasToken()) return;
        try {
          if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js');
          const R = window.InquiryRecords;
          const { dir, records } = await R.readAll(new window.GH({ token: window.TOKEN, repo: this.registry() }));
          this.aimsInq = R.byAction(records.map(r => R.parse(r.name, r.text, dir)).filter(r => r?.initiative));
        } catch (e) { this.aimsInqErr = 'Inquiries not read: ' + (e?.message || e); }
      },
      // Counted over the initiatives this page lists, so a pill's number is
      // the number of records it shows.
      get aimsStatuses(){
        const keys = new Set((this.aims?.initiatives || []).map(i => i.key)), n = new Map();
        for (const q of this.aimsInq || []) if (keys.has(q.initiative)) n.set(q.status, (n.get(q.status) || 0) + 1);
        const rank = window.InquiryRecords?.statusRank;
        return [...n].map(([status, k]) => ({ status, n: k })).sort((a, b) => rank(a.status) - rank(b.status));
      },
      aimsInquiriesOf(key){ return (this.aimsInq || []).filter(q => q.initiative === key && q.status === this.aimsStatus); },
      aimsInquiryUrl(id){ return 'https://mehrlander.github.io/web-tools/pages/inquiry.html#id=' + encodeURIComponent(id); },

      // Markdown from the manifest, not from the DOM: the page is one rendering
      // of docs/aims.json and this is another, so both move when the file does.
      readingUrl(r){
        return r.repo ? window.RepoAddress.github.blob(r.repo, 'main', r.path) : this.hubUrl(r.path);
      },
      goRepos(){ window.__app?.goRepos?.(); },
      aimsMd(){
        const d = this.aims;
        if (!d) return '';
        let lines = ['# Purpose', '', '## Mission', '', d.mission, '', '## Goals', '']
          .concat(d.goals.map((g, i) => (i + 1) + '. **' + g.name + '.** ' + g.gloss));
        if (d.initiatives?.length) {
          lines = lines.concat(['', '## Initiatives', ''])
            .concat(d.initiatives.map((init, i) => (i + 1) + '. **' + init.name + '.** ' + init.gloss));
        }
        return lines.concat(['', '## Reading', ''])
          .concat((d.reading || []).map(r => '- [' + (r.repo ? r.repo + ' ' : '') + r.path + '](' +
                  this.readingUrl(r) + ')' + (r.private ? ' (private)' : '') + ' ' + r.gloss))
          .concat(['']).join('\n');
      },
      copyAimsMd(){ return this.deckCopy(this.aimsMd(), 'Purpose copied as Markdown'); },

      async loadAims(){
        if (this.aims || this.aimsLoading) return;
        this.aimsLoading = true;
        this.aimsErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const [raw, goals, initiatives, reading] = await Promise.all(
            [AIMS_MANIFEST, AIMS_GOALS, AIMS_INITIATIVES, AIMS_READING].map(p => gh.get(p).then(r => r.text)));
          const parsed = JSON.parse(raw);
          parsed.goals = window.Csv.rows(goals);
          parsed.initiatives = window.Csv.rows(initiatives);
          parsed.reading = window.Csv.rows(reading);
          if (!parsed.goals?.length) throw new Error('no goals in the registry');
          window.SourcePeek?.seed(this.peek(AIMS_MANIFEST), raw);
          window.SourcePeek?.seed(this.peek(AIMS_GOALS), goals);
          window.SourcePeek?.seed(this.peek(AIMS_INITIATIVES), initiatives);
          window.SourcePeek?.seed(this.peek(AIMS_READING), reading);
          this.aims = parsed;
        } catch (e) {
          this.aimsErr = 'Purpose sources failed to load: ' + (e?.message || e);
        } finally { this.aimsLoading = false; }
      },
    };
  });
}
if (window.Alpine?.data) registerMapAims();
else document.addEventListener('alpine:init', registerMapAims);
(window.__mapParts = window.__mapParts || {}).aims = true;
