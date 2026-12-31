// map-aims.js: the Map's Purpose tab (map.js, MAP_PARTS), in a file of its own.
// docs/aims.json with its goals, initiatives and reading paths, set as a
// document.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapAims() {
  window.ViewDeclarations?.declare?.('map', { model: /* view-model */ {
    part: true,
    tabs: [
      {
        tab: 'aims',
        shape: 'mixed',
        row: 'The mission, a goal, an initiative, an inquiry that names an initiative, or a file to read.',
        key: 'key for a goal or an initiative, the record id for an inquiry, path for a file to read; the mission is one line with no key',
        sources: [
          { source: 'mehrlander/web-tools:docs/aims.json', kind: 'file', role: 'base', note: 'the mission' },
          { source: 'mehrlander/web-tools:docs/aims-goals.csv', kind: 'file', role: 'base', note: 'the goals' },
          { source: 'mehrlander/web-tools:docs/aims-initiatives.csv', kind: 'file', role: 'base', note: 'the initiatives' },
          { source: 'mehrlander/web-tools:docs/aims-reading.csv', kind: 'file', role: 'base', note: 'the files to read' },
          { source: 'mehrlander/web-tools-private:inquiries/{id}.json', kind: 'file', role: 'base', cache: 'indexedDB:web-tools-inquiry-records/blobs', note: 'the inquiries, read only with a token; each is listed under the initiative its front matter names, at the picked status; the cache holds texts by blob sha; the folder listing is always fetched' },
        ],
      },
    ],
  } /* /view-model */ });
  Alpine.data('mapAims', function () {
    const {
      mapToolbar, mapChip, mapChipOn, mapChipOff,
    } = window.MapUi;

    // The Overview/Purpose subview. The mission the estate's material serves and
    // the goals it is held to. Not a registry: the suite holds a registry to being a CSV, and
    // four goals classify nothing, so this reads like routes.json.
    const AIMS_MANIFEST = 'docs/aims.json';
    const AIMS_GOALS = 'docs/aims-goals.csv';
    const AIMS_INITIATIVES = 'docs/aims-initiatives.csv';
    const INQUIRY = `<li class="min-w-0"><a :href="aimsInquiryUrl(q.id)" target="_blank" rel="noopener" class="text-primary hover:underline underline-offset-4 break-words first-letter:uppercase inline-block" :data-title-tip="q.title" x-text="q.name"></a></li>`;
    const AIMS_READING = 'docs/aims-reading.csv';

    return {
      tabReads() { return Promise.all([this.loadAims(), this.loadAimsInquiries()]); },

      tokenReads() { return this.loadAimsInquiries(); },

      tabSources({ add }) {
        [AIMS_MANIFEST, AIMS_GOALS, AIMS_INITIATIVES, AIMS_READING].forEach(p => add(p));
        if (this.hasToken()) add('inquiries', 'Inquiries', 'Each record\'s initiative and status', this.registry());
      },

      template: `
          <section x-show="mapTab==='aims'">
            ${mapToolbar(`<button type="button" @click="copyAimsMd()" :disabled="!aims"
                      class="flex items-center gap-1.5 text-base text-base-content/60 hover:text-primary px-2 py-1 rounded-lg hover:bg-base-200 transition-colors disabled:opacity-40">
                <i class="ph ph-copy text-lg"></i>Copy as Markdown</button>`)}

            <template x-if="aimsErr">
              <div class="text-error text-sm mb-4" x-text="aimsErr"></div>
            </template>
            <template x-if="aims">
              <div data-shown="content" class="flex flex-col gap-10" data-pattern="fields">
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
                      <a :href="inquiriesHref()" class="inline-flex items-center gap-1.5 text-base-content/60 hover:text-primary hover:underline underline-offset-4"><i class="ph ph-seal-question text-base" aria-hidden="true"></i>Inquiries<i class="ph ph-arrow-right text-xs" aria-hidden="true"></i></a>
                      <template x-for="s in aimsStatuses" :key="s.status">
                        <button type="button" role="radio" :aria-checked="String(aimsStatus === s.status)" @click="aimsStatus = s.status" :data-aims-status="s.status"
                                class="${mapChip} cursor-pointer" :class="aimsStatus === s.status ? '${mapChipOn}' : '${mapChipOff}'">
                          <span x-text="s.status"></span><span class="tabular-nums opacity-70" x-text="s.n"></span></button>
                      </template>
                      <button type="button" x-show="aimsApart.length" @click="aimsApartOpen = !aimsApartOpen" :aria-expanded="String(aimsApartOpen)"
                              class="${mapChip} cursor-pointer" :class="aimsApartOpen ? '${mapChipOn}' : '${mapChipOff}'" data-aims-apart>
                        <span x-text="aimsStatus + ' with no initiative'"></span><span class="tabular-nums opacity-70" x-text="aimsApart.length"></span><i class="ph" :class="aimsApartOpen ? 'ph-caret-up' : 'ph-caret-down'" aria-hidden="true"></i></button>
                    </div>
                    <ul x-show="aimsApartOpen && aimsApart.length" class="flex flex-wrap gap-x-5 gap-y-0.5 text-base leading-7" data-aims-apart-list>
                      <template x-for="q in aimsApartOpen ? aimsApart : []" :key="q.id">${INQUIRY}</template>
                    </ul>
                    <p x-show="aimsInqErr" class="text-sm text-error" x-text="aimsInqErr"></p>
                    <ol class="flex flex-col gap-5">
                      <template x-for="init in aims.initiatives" :key="init.key">
                        <li class="text-xl leading-8 min-w-0" :data-initiative="init.key">
                          <span class="font-semibold" x-text="init.name + '.'"></span>
                          <span x-text="' ' + init.gloss"></span>
                          <ul x-show="aimsInquiriesOf(init.key).length" class="mt-1 flex flex-wrap gap-x-5 gap-y-0.5 text-base leading-7">
                            <template x-for="q in aimsInquiriesOf(init.key)" :key="q.id">${INQUIRY}</template>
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

      // The inquiry records, from the private registry: read with a token, through the store the Inquiries view
      // keeps, and left out without one.
      aimsInq: null,
      aimsInqLoading: false,
      aimsInqErr: '',
      aimsStatus: 'open',
      aimsApartOpen: false,
      async loadAimsInquiries(){
        if (this.hasToken()) await this.readOnce('aimsInq', 'aimsInq', 'Inquiries', async () => {
          if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js');
          const R = window.InquiryRecords;
          const { dir, records } = await R.readAll(new window.GH({ token: window.TOKEN, repo: this.registry() }));
          return R.byAction(records.map(r => R.parse(r.name, r.text, dir)).filter(Boolean));
        });
      },
      // Counted over the initiatives this page lists, so a pill's number is
      // the number of records it shows.
      get aimsStatuses(){
        const keys = new Set((this.aims?.initiatives || []).map(i => i.key)), n = new Map();
        for (const q of this.aimsInq || []) if (keys.has(q.initiative)) n.set(q.status, (n.get(q.status) || 0) + 1);
        const rank = window.InquiryRecords?.statusRank;
        return [...n].map(([status, k]) => ({ status, n: k })).sort((a, b) => rank(a.status) - rank(b.status));
      },
      // The records of the picked status that name none of these.
      get aimsApart(){
        const keys = new Set((this.aims?.initiatives || []).map(i => i.key));
        return (this.aimsInq || []).filter(q => q.status === this.aimsStatus && !keys.has(q.initiative));
      },
      inquiriesHref(){ return window.RepoAddress.app({ view: 'inquiries' }); },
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
        const list = (name, rows) => rows?.length ? ['', '## ' + name, ''].concat(rows.map((r, i) => (i + 1) + '. **' + r.name + '.** ' + r.gloss)) : [];
        return ['# Purpose', '', '## Mission', '', d.mission].concat(list('Goals', d.goals), list('Initiatives', d.initiatives), ['', '## Reading', ''])
          .concat(d.reading.map(r => '- [' + (r.repo ? r.repo + ' ' : '') + r.path + '](' +
                  this.readingUrl(r) + ')' + (r.private ? ' (private)' : '') + ' ' + r.gloss))
          .concat(['']).join('\n');
      },
      copyAimsMd(){ return this.deckCopy(this.aimsMd(), 'Purpose copied as Markdown'); },

      loadAims(){
        return this.readOnce('aims', 'aims', 'Purpose', async () => {
          const [raw, ...lists] = await this.hubTexts([AIMS_MANIFEST, AIMS_GOALS, AIMS_INITIATIVES, AIMS_READING]);
          const [goals, initiatives, reading] = lists.map(window.Csv.rows);
          if (!goals.length) throw new Error('no goals in the registry');
          return { ...JSON.parse(raw), goals, initiatives, reading };
        });
      },
    };
  });
}
if (window.Alpine?.data) registerMapAims();
else document.addEventListener('alpine:init', registerMapAims);
(window.__mapParts = window.__mapParts || {}).aims = true;
