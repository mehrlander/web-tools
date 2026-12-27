// kits/program-search.js: the search on the Sessions program's page
// (window.ProgramSearch): one box under the masthead, and its answer, which stands
// in for the tabs while the box holds a query. The caption on every reply links
// that page, and the question a reader most often brings there is which session
// dealt with something.
//
// It runs no search of its own: EstateSearch.sessions for what was said or named
// (the call the finder's Sessions pass and the floor panel's Sessions group make),
// sessionsById and commitSessions for an id, link or sha, and the registry's finds
// log. A hit opens the session page at the match; the floor panel lists the same
// answer beside any view.
//
// A part of the Program view (alpineComponents/program.js, PROGRAM_PARTS, which
// says when it opens): its members become the view's own, so `this` is the view.

// The answer holds three kinds of row, each under its own heading: the session an id,
// link or sha names; the owner's finds whose question or answer holds the words;
// and the sessions that said or are named by them, ranked
// (Programs.rankSessions). A session row leads with its program seat where
// it is one, then its name and day; under them the field that matched,
// quoted with the words marked, and the icons of every kind of field that
// matched. A row opens the session page at the match.
const searchKinds = { title: ['ph-text-t', 'Title'], summary: ['ph-text-align-left', 'Summary'], ask: ['ph-chat-teardrop-text', 'Ask'],
  files: ['ph-file', 'Files'], branch: ['ph-git-branch', 'Branch or repo'], said: ['ph-chats', 'Said in the conversation'], other: ['ph-hash', 'Other'] };

// The finds log, read once per registry.
const FINDS_PATH = 'lists/finds.json', FINDS = new Map();

window.ProgramSearch = {
  seats() {
    const { mapChip: chip, mapChipOn: chipOn, mapChipOff: chipOff } = window.MapUi;
    const searchHead = (icon, label, count) => `
                    <h2 class="flex items-center gap-1.5 pt-3 pb-1 text-xs font-medium text-base-content/50">
                      <i class="ph ${icon} text-sm"></i><span>${label}</span><span class="tabular-nums" x-text="${count}"></span></h2>`;
    const sessionSearchBox = `
                <label x-show="searchable(p)" class="input flex items-center gap-2 w-full h-10 mt-2.5" data-program-search>
                  <i class="ph ph-magnifying-glass text-lg text-base-content/50"></i>
                  <input type="search" x-model.debounce.300ms="sfQ" data-find-input data-program-search-input
                         placeholder="Find a session: words, id, link or sha" enterkeyhint="search"
                         autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
                         class="grow min-w-0 text-base [&::-webkit-search-cancel-button]:hidden"
                         @keydown.enter.prevent="sfQ = $el.value; sfRun()" @keydown.escape.prevent="sfClear()">
                  <i x-show="sf.busy" aria-hidden="true" class="ph ph-circle-notch animate-spin shrink-0 text-base-content/50"></i>
                  <button type="button" x-show="sfQ" @click="sfClear()" aria-label="Clear the search"
                          class="shrink-0 -mr-1 h-8 w-8 grid place-items-center rounded-md text-base-content/50 hover:text-base-content cursor-pointer">
                    <i class="ph ph-x-circle text-lg"></i></button>
                </label>`;
    const sessionSearchResults = `
              <div x-show="sfOn(p)" class="grow min-h-0 overflow-y-auto px-4 sm:px-6 pt-1 pb-8 min-w-0" data-program-search-results>
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-base-content/60">
                  <span role="status" class="tabular-nums" data-search-tally x-text="sfTally()"></span>
                  <button type="button" x-show="sf.reach && (sf.older || sf.reach.fromAll < sf.reach.from)" @click="sfOlder()" :disabled="!!sf.busy"
                          :data-title-tip="sf.older ? 'Conversations read from every indexed month; tap for the recent months only' : 'Conversations read from this month on; tap to read every month'"
                          class="${chip} font-mono cursor-pointer" :class="sf.older ? '${chipOn}' : '${chipOff}'" data-search-reach>
                    <i class="ph ph-clock-counter-clockwise"></i><span x-text="(sf.older ? sf.reach?.fromAll : sf.reach?.from) + ' →'"></span></button>
                  <button type="button" x-show="sf.ran && sf.kind !== 'id'" @click="sfOpenSearch()" data-search-open-view
                          class="ml-auto inline-flex items-center gap-1 text-sm text-base-content/60 hover:text-primary cursor-pointer">
                    <i class="ph ph-rows"></i><span>In the floor panel</span></button>
                </div>
                <p x-show="!hasToken()" class="pt-3 text-base text-base-content/50">Sign in to search sessions.</p>
                <p x-show="sf.err" class="pt-2 text-sm text-error break-words" x-text="sf.err"></p>
                <section x-show="sf.named.length" data-search-named>${searchHead('ph-crosshair', 'Named', 'sf.named.length')}
                  <ul class="flex flex-col">
                    <template x-for="n in sf.named" :key="n.key">
                      <li class="min-w-0"><a :href="sfHref(n.id, '')" target="_blank" rel="noopener" data-search-named-hit :data-id="n.id"
                         class="block -mx-2 px-2 py-2 rounded-md border-b border-base-200 hover:bg-base-200/60">
                        <div class="flex items-baseline gap-2 min-w-0">
                          <i class="ph shrink-0 text-base-content/50" :class="n.icon"></i>
                          <span class="min-w-0 truncate text-base font-medium" x-text="n.label"></span>
                          <span class="ml-auto shrink-0 text-xs tabular-nums text-base-content/50" x-text="sfDay(n.day)"></span>
                        </div>
                        <p x-show="n.sub" class="pl-6 text-sm text-base-content/60 truncate" x-text="n.sub"></p>
                      </a></li>
                    </template>
                  </ul>
                </section>
                <section x-show="sf.finds.length" data-search-finds>${searchHead('ph-binoculars', 'Finds', 'sf.finds.length')}
                  <ul class="flex flex-col">
                    <template x-for="f in sf.finds" :key="f.id">
                      <li class="min-w-0 py-2 border-b border-base-200" data-search-find :data-id="f.id">
                        <div class="flex items-baseline gap-2 min-w-0">
                          <span class="min-w-0 text-base font-medium break-words" x-html="sfMark(f.text)"></span>
                          <span class="ml-auto shrink-0 text-xs tabular-nums text-base-content/50" x-text="sfDay(f.day)"></span>
                        </div>
                        <p x-show="f.ask" class="text-sm text-base-content/60 break-words line-clamp-2" x-html="sfMark(f.ask)"></p>
                        <p x-show="f.note" class="text-sm break-words" x-html="sfNote(f.note)"></p>
                      </li>
                    </template>
                  </ul>
                </section>
                <section x-show="sf.hits.length" data-search-sessions>${searchHead('ph-chat-circle-text', 'Sessions', 'sf.hits.length')}
                  <ul class="flex flex-col">
                    <template x-for="h in sf.hits.slice(0, sf.shown)" :key="h.id">
                      <li class="min-w-0"><a :href="sfHref(h.id, sf.find)" target="_blank" rel="noopener" data-search-hit :data-id="h.id"
                         class="block -mx-2 px-2 py-2 rounded-md border-b border-base-200 hover:bg-base-200/60">
                        <div class="flex items-baseline gap-2 min-w-0">
                          <template x-if="sfSeat(h.id)">
                            <span class="shrink-0 inline-flex items-center gap-1 self-center text-sm font-medium" data-search-seat>
                              <img x-show="iconSrc(sfSeat(h.id))" :src="iconSrc(sfSeat(h.id))" alt="" class="size-4">
                              <i x-show="!iconSrc(sfSeat(h.id))" class="ph-duotone" :class="sfSeat(h.id).icon"></i>
                              <span x-text="sfSeat(h.id).label"></span></span>
                          </template>
                          <span class="min-w-0 truncate text-base font-medium" data-search-label x-html="sfMark(h.label)"></span>
                          <span class="ml-auto shrink-0 text-xs tabular-nums text-base-content/50" x-text="sfDay(h.day)"></span>
                        </div>
                        <div class="flex items-start gap-1.5 min-w-0 text-sm text-base-content/70">
                          <template x-if="sfQuote(h)">
                            <span class="min-w-0 flex items-baseline gap-1.5" data-search-quote :data-in="sfQuote(h).in">
                              <i class="ph shrink-0 text-base-content/40 translate-y-0.5" :class="sfKind(sfQuote(h).in)[0]"></i>
                              <span class="min-w-0 line-clamp-2 break-words" x-html="sfMark(sfQuote(h).text)"></span></span>
                          </template>
                          <span x-show="!sfQuote(h)" class="min-w-0 text-base-content/50">Said in the conversation</span>
                          <span class="ml-auto shrink-0 flex items-center gap-1 pt-0.5 text-base-content/40" data-search-kinds>
                            <template x-for="k in sfKinds(h)" :key="k">
                              <i class="ph" :class="sfKind(k)[0]" :data-in="k" :data-title-tip="sfKind(k)[1]" :aria-label="sfKind(k)[1]"></i>
                            </template></span>
                        </div>
                      </a></li>
                    </template>
                  </ul>
                  <button type="button" x-show="sf.hits.length > sf.shown" @click="sf.shown += 30" data-search-more
                          class="w-full py-2.5 text-left text-sm text-primary hover:bg-base-200/60 cursor-pointer"
                          x-text="'Show ' + Math.min(30, sf.hits.length - sf.shown) + ' more of ' + (sf.hits.length - sf.shown)"></button>
                </section>
              </div>`;
    return { searchBox: sessionSearchBox, searchResults: sessionSearchResults };
  },
  members({ HUB, job }) {
    const { inlineMd } = window.MapUi;
    // The searches run, so only the latest one's answer is drawn, and whether
    // the programs' own sessions have been looked up.
    let searches = 0, seated = false;
    return {
      // The answer to the last search run: `find` is what a session page is opened to
      // mark, `named` the sessions an id, link or sha names, and `sfSeats` short id
      // -> program.
      sf: { q: '', ran: false, busy: false, err: '', kind: 'text', find: '', older: false, reach: null,
            named: [], finds: [], hits: [], shown: 30 },
      sfSeats: {},
      sfBlank(q = ''){
        return { q, ran: false, busy: false, err: '', kind: 'text', find: '', older: false, reach: null, named: [], finds: [], hits: [], shown: 30 };
      },
      sfClear(){ this.sfQ = ''; searches++; this.sf = this.sfBlank(); },
      sfOlder(){ this.sf.older = !this.sf.older; return this.sfRun(true); },
      sfOpenSearch(){ if (this.sf.q) window.__app?.goSearch?.({ q: this.sf.q, mode: 'sessions' }); },
      // Every lane runs at once and lands on its own, so an id answers before
      // the conversation index has loaded; the latest query wins and an answer
      // to an older one is dropped.
      async sfRun(force = false){
        const q = String(this.sfQ || '').trim();
        if (q.length < 2) { searches++; this.sf = this.sfBlank(); return; }
        if (!force && this.sf.q === q && (this.sf.ran || this.sf.busy)) return;
        const run = ++searches, live = () => run === searches;
        const ES = window.EstateSearch, registry = this.registry(), token = window.TOKEN || '';
        const k = window.Programs.queryKind(q);
        const older = this.sf.q === q && this.sf.older;
        this.sf = { ...this.sfBlank(q), busy: true, kind: k.kind, find: k.kind === 'id' ? '' : q, older };
        if (!this.hasToken() || !ES) { this.sf.busy = false; this.sf.ran = true; return; }
        await job('session search', () => {
          this.sfSeatsRead(registry, token);
          // What a lane could not read, said over the answer: with it, an empty
          // answer is not "nothing found".
          const left = (text) => { if (live() && text) this.sf.err = [this.sf.err, text].filter(Boolean).join(' '); };
          const lanes = [];
          if (k.kind !== 'text') lanes.push((async () => {
            const [ids, commits] = await Promise.all([
              ES.sessionsById({ id: k.id, registry, token }).catch(e => { left('The list of sessions could not be read: ' + window.GH.why(e) + '.'); return []; }),
              k.sha ? ES.commitSessions({ sha: k.sha, repos: this.sfRepos(), registry, token }) : { hits: [], unread: [] }]);
            if (!live()) return;
            const missed = window.GH.leftOut(commits.unread);
            left(missed && missed.text + '.');
            const rows = (ids || []).map(s => ({ key: 's:' + s.id, id: s.id, day: s.day, icon: 'ph-chat-circle-text',
              label: s.title || s.id, sub: s.title ? s.id : '' }));
            for (const c of commits.hits) if (c.session) rows.push({ key: 'c:' + c.repo + c.sha, id: c.session.id, day: c.session.day,
              icon: 'ph-git-commit', label: c.session.title || c.session.id,
              sub: c.repo.split('/').pop() + '@' + c.sha.slice(0, 7) + ' · ' + c.subject });
            this.sf.named = rows;
          })());
          if (k.kind !== 'id') lanes.push((async () => {
            if (!window.SessionIndex) await window.gh?.load?.('kits/session-index.js', { retry: true });
            if (!live()) return;
            const res = await ES.sessions({ q, registry, token, older, hidden: window.__app?.estateHidden });
            if (!live()) return;
            this.sf.reach = res.from ? { from: res.from, fromAll: res.fromAll || res.from } : null;
            left(res.note);
            this.sf.hits = window.Programs.rankSessions(res.hits).map(h => ({ id: h.id, day: h.day || '', where: h.where || [],
              label: h.title || String(h.ask || '').replace(/\s+/g, ' ').slice(0, 100) || h.id }));
          })().catch(e => left('Session search failed: ' + window.GH.why(e) + '.')));
          lanes.push(this.sfFindsList(registry, token).then(items => { if (live()) this.sf.finds = window.Programs.matchFinds(items, q); })
            .catch(e => left('The finds could not be read: ' + window.GH.why(e) + '.')));
          return Promise.all(lanes);
        }, 'tap');
        if (live()) { this.sf.busy = false; this.sf.ran = true; }
      },
      // Every estate repository a commit may sit in, and the registry.
      sfRepos(){ return [...new Set([HUB, ...this.estateRepos(), this.registry()])]; },
      // The finds log, read once per registry; one that is not there holds none.
      sfFindsList(registry, token){
        return window.GH.once(FINDS, registry, async () => {
          const file = await window.GH.found(new window.GH({ token, repo: registry, ref: 'main' }).get(FINDS_PATH));
          return file && JSON.parse(file.text)?.items || [];
        });
      },
      // Each program's standing session, by its short id, so a hit that is
      // one is named by its seat; read once, off the cache sessionsById holds.
      // The search itself says where the list did not read; the next asks again.
      sfSeatsRead(registry, token){
        if (seated) return;
        seated = true;
        for (const p of this.rows.filter(r => r.session))
          window.EstateSearch.sessionsById({ id: p.session, registry, token }).then(ids => {
            if (ids?.[0]?.id) this.sfSeats = { ...this.sfSeats, [ids[0].id]: p };
          }).catch(e => { seated = false; window.__note?.(e, { where: 'kits/program-search.js', why: 'A program\'s own session is not marked as one' }); });
      },
      sfSeat(id){ return this.sfSeats[id] || null; },
      sfHref(id, find){ return window.RepoAddress.session(id, find ? '&find=' + encodeURIComponent(find) : ''); },
      sfTally(){
        if (this.sf.busy) return 'Searching…';
        if (!this.sf.ran || !this.hasToken()) return '';
        const { named, finds, hits } = this.sf;
        if (!named.length && !finds.length && !hits.length) return this.sf.err ? 'Nothing found in what was read' : 'Nothing found';
        return [hits.length && window.plural(hits.length, 'session'), finds.length && window.plural(finds.length, 'find')].filter(Boolean).join(' · ')
          || window.plural(named.length, 'session');
      },
      // Captured text as escaped HTML with the query's words marked.
      sfMark(text){
        const s = String(text || ''), terms = this.sf.q.toLowerCase().split(/\s+/).filter(Boolean).sort((a, b) => b.length - a.length);
        if (!terms.length) return window.esc(s);
        const re = new RegExp('(' + terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
        return s.split(re).map((part, i) => i % 2 ? '<mark class="bg-warning/30 text-inherit rounded-sm">' + window.esc(part) + '</mark>' : window.esc(part)).join('');
      },
      sfNote(md){ return inlineMd(md); },
      // The field a hit is quoted from: the first that has text other than
      // the name the row already shows.
      sfQuote(h){ return (h.where || []).find(w => w.text && w.text !== h.label) || null; },
      // Every kind of field that matched, as icons; a row whose only line is
      // "Said in the conversation" already says the one it would show.
      sfKinds(h){
        const ks = [...new Set((h.where || []).map(w => w.in))];
        return this.sfQuote(h) ? ks : ks.filter(k => k !== 'said');
      },
      sfKind(k){ return searchKinds[k] || searchKinds.other; },
    };
  },
};
