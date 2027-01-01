// inquiries.js: the Inquiries view (?view=inquiries). The inquiry records in
// mehrlander/web-tools-private inquiries/, one JSON or Markdown file a record, as a
// list beside, or over, a strip of one card per record (html-style rule 11, through kits/linked-swiper.js).
// A card is the record's inquiry page
// (inquiry-brief.js), whose Record panel renders the Markdown through the app's
// shared reader (alpineComponents/viewer.js), so its relative links resolve
// in the registry at main; a link to a sibling record opens that record's card here.
//
// The files are read from main of the registry (mehrlander/web-tools-private)
// when signed in, with the folder listed by one tree read; signed out, the
// registry is unreadable and the view prompts to sign in.
// kits/inquiry-records.js parses each file into a row.
//
// The list's facets (status, program, subject) are declared once and
// drawn twice through kits/list-facets.js (inquiry list-grouping-crz1pn):
// as filter rows, by program and, once a record names one, by subject, and as the list's grouping, at most two levels. The grouping
// defaults to status, seed, open, closed and dropped; the Group row
// shows the levels in force and the facets that can be added. A tap on a
// facet in the Group row or on a filter row's label adds it or takes it
// away, and on a wide screen a filter row's label can be dragged into the
// list to add it and a level dragged out of the list to take it away. The
// grouping is in the address as `&group=` (none for flat), left out at the
// default, and each filter pick as `&program=` or `&subject=`. Inside a group the rows run by latest action. A seed is an
// idea not yet a question for an inquiry. A box narrows by
// words in a record's id, title or text (data-find-input). A record's
// `subject:` (a view or a page) is flair on its row.
//
// A record names no lead: its program's standing session keeps it, and the
// sessions that worked it are the ones Gemini's session-level reading found
// addressing it (the `inquiries` field of each session in the topics rollup,
// state/session-topics.json on the registry's background branch, read signed
// in). A row shows them as session marks: the standing session first, as its
// program's emoji, then any other standing session that addressed the record,
// then one ⛺ with the number of the rest, each a button opening a card with
// the sessions' titles (from the rollup, else the short id) and when each
// first and last addressed the record.
//
// Signed in, each live user call a record links is read from the registry
// (web-tools-private user-calls/), and so is every open call naming the
// record in its `inquiry_record` field (kits/user-calls.js inquiryRecord).
// A linked call that has closed lives in user-calls/closed/ and is read only
// when the record's card opens (loadClosed). A row and its card carry a
// yellow badge counting the open ones, and the card a Calls panel above the
// text, a naming call's line led by the question numbers it names: each call
// by name or question, open first.
//
// The shell (app/index.html) hands nothing in: it holds the open record's id
// as `inquiriesItem` (`&item=`) and takes a pick through setInquiriesItem.
(() => {
  const WHERE = 'alpineComponents/inquiries.js';
  const esc = (s) => window.esc(String(s ?? ''));
  // The view's reads run as jobs (gh-boot.js, the job ledger), so the Traffic
  // page can say which calls they made and why: 'arrival' when the view
  // mounts, 'tap' for a re-read. A read started and not awaited is a job of
  // its own, since its calls are off the await chain of the one that started it.
  const asJob = (what, cause, fn) => window.GH.job('Inquiries: ' + what, cause, fn);
  const IN_JOB = Symbol('in a job');
  // Text read, by id, outside Alpine: nothing on the page reacts to it.
  const TEXT = new Map();
  // The linked user calls, by id, each whole with its answers and `open`.
  const CALLS = new Map();
  // The ids of linked calls whose state is not known, since a read failed.
  const UNREAD = new Set();
  // Call ids already looked for in user-calls/closed/ (loadClosed).
  const TRIED = new Set();
  // Record id -> Map(call id -> question numbers) for the open calls naming
  // the record in `inquiry_record`; outside Alpine, as CALLS is.
  const NAMING = new Map();
  // Each record read whole (InquiryRecords.read), by id, for a row's
  // question card; outside Alpine, as TEXT is.
  const READ = new Map();
  // The house hover delays (app/index.html HOVER_OPEN_MS, HOVER_CLOSE_MS).
  const HOVER_OPEN = 140, HOVER_CLOSE = 220;
  // A session that is not a standing session: ⛺, the floor panel's rule
  // (kits/lists.js Lists.sessionEmoji), and this icon where that rule is not
  // loaded. Its title and its link are in the card its mark opens.
  const NON_STANDING_ICON = 'ph-terminal-window';
  const sessionEmoji = (key) => { try { return window.Lists?.sessionEmoji?.(key) || ''; } catch { return ''; } };
  // A row shows at most this many standing sessions' marks; the rest join its count of other sessions.
  const MAX_MARKS = 6;
  const markOf = (st) => window.InquiryRecords.markOf(st);
  // Status excludes finished records by default across every grouping (owner,
  // 2026-12-22, inquiry list-grouping-crz1pn question 7). Readers can still
  // re-include closed or dropped from the Status pill, or manually collapse
  // any status heading once shown (stored under SHUT_KEY).
  const STATUS_DEFAULT = '!closed,!dropped';
  const SHUT_KEY = 'inquiries:shut', SHUT_DEFAULT = {};
  const shutRead = () => {
    try { return { ...SHUT_DEFAULT, ...(JSON.parse(localStorage.getItem(SHUT_KEY) || '{}') || {}) }; } catch { return { ...SHUT_DEFAULT }; }
  };
  const shutKeep = (shut) => { try { localStorage.setItem(SHUT_KEY, JSON.stringify(shut)); } catch {} };

  document.addEventListener('alpine:init', () => Alpine.data('inquiries', () => ({
    description: 'Inquiries view: the inquiry records in inquiries/, seeds and open by default (closed and dropped excluded via the Status pill filter badge, any facet grouped or filtered in place), each by latest action, most recent first, each row giving its program, the sessions that addressed it, date of latest action, title, questions by state and open calls, beside the selected record rendered in full.',
    rows: [], loading: true, needsToken: false, err: '', errTip: '', ref: 'main', sel: '',
    asOf: 0,        // when the rows were last known current, while they may not be
    _at: 0, _rev: '',   // the same at any time, and what they were read from
    status: STATUS_DEFAULT, program: '', subject: '',
    by: ['status'],   // the grouping in force, outer level first (ListFacets)
    shut: shutRead(), // status -> true for a status group drawn as its heading alone
    dragScope: 'inquiries',   // the pill drags' scope (kits/pill-drag.js)
    facetsReady: false,       // kits/list-facets.js has loaded, so the Group row can draw
    q: '',          // the view's own filter: every word in the id, title or text
    known: {},      // full session id -> short id, from the sessions index
    titles: {},     // short id -> topic title, from the topics rollup
    addressed: {},  // record id -> [{ short, first, last, how }] (InquiryRecords.addressed)
    standing: {},   // session id -> program label, from the .web-tools.json programs
    seat: {},       // session id -> the name of the program it stands for
    emoji: {},      // program name -> its .web-tools.json emoji
    progs: {},      // program name -> window.Programs row, for its icon
    // The view's own element, its strip, the ids the strip last drew, and
    // whether a redraw waits or questions are being read. Declared, since a
    // name Alpine finds in no component is kept on the app, where every view
    // that writes it shares one.
    _asked: '',   // the record the address named, once it has been looked for
    _host: null, _swiper: null, _lastIdsKey: '', _redrawQueued: false, _reading: false, _offDrag: null, _offPeek: null,
    // The row card: its panel, the button it is open for, pinned or not, its
    // delay, and whether the list listens for it.
    _rowCard: null, _rcBtn: null, _rcPinned: false, _rcT: 0, _rcWired: false,

    template: `
      <div class="flex h-full min-h-0 flex-col gap-2">
        <!-- No header row since 2026-12-02 (owner): the count is on each
             status heading, each record's card links its file on GitHub, and
             the filter box is reached through the header's find pill, which
             finds it by its search slot. A re-read is a reload until the
             refresh inquiry (inquiries/) settles a shortcut for it. -->
        <label class="input input-sm flex min-w-0 items-center gap-2 sm:max-w-xs" data-slot="frame:search">
          <i class="ph ph-magnifying-glass text-base-content/40" aria-hidden="true"></i>
          <input type="search" x-model.debounce.150ms="q" data-find-input data-find-noun="inquiry" :data-find-count="shown.length"
                 placeholder="Inquiries by word" aria-label="Filter inquiries" class="grow min-w-0 text-base">
        </label>
        <span x-show="ref !== 'main'" class="badge badge-ghost badge-sm flex-none self-start font-mono" x-text="'@' + ref"></span>
        <!-- Unified facet pills (kits/list-facets.js): grouping and value
             filtering share one line (Status, Program, Subject). -->
        <div x-show="rows.length" class="flex min-w-0 items-center gap-2">
          <div class="min-w-0 flex-1" x-html="groupRowHtml"></div>
          <span x-show="asOf" class="flex-none text-xs text-base-content/50" data-inquiries-asof x-text="asOf ? 'as of ' + window.GH.ago(asOf) : ''"></span>
        </div>
        <template x-if="needsToken && window.__app?.view === 'inquiries'">
          <section data-inquiries-sign-in data-slot="token-form" x-data="window.FabToken.inline()"
                   class="w-full max-w-md self-center mt-4 sm:mt-10 rounded-box border border-base-300 bg-base-100 p-4 sm:p-5">
            <h2 class="flex items-center gap-2 text-base font-semibold">
              <i class="ph ph-key text-primary text-xl" aria-hidden="true"></i>Sign in to view inquiries
            </h2>
            <p class="mt-1 mb-4 text-sm text-base-content/70">Use a GitHub token with read access to
              <span class="inline-block max-w-full font-mono break-all" x-text="registry()"></span>.</p>
            <div x-html="window.FabToken.fields"></div>
          </section>
        </template>
        <p x-show="err" class="flex-none text-sm text-error break-words" x-text="err" :data-title-tip="errTip || null" data-inquiries-unread></p>
        <div x-show="loading && !rows.length" class="flex flex-none items-center gap-2 py-3 text-base text-base-content/70">
          <span class="loading loading-spinner loading-sm"></span> Reading the records</div>
        <div x-show="rows.length" class="flex min-h-0 flex-1 flex-col rounded data-[pill-armed]:outline-2 data-[pill-armed]:outline-dashed data-[pill-armed]:-outline-offset-1 data-[pill-armed]:outline-[color-mix(in_oklab,var(--color-primary)_55%,transparent)] data-[pill-over]:outline-solid data-[pill-over]:outline-[var(--color-primary)] data-[pill-over]:bg-primary/10" data-group-drop
             data-pill-zone="list" :data-pill-scope="dragScope">
          <!-- On a phone the list and the card run the screen's width, as the
               Calls view's do: the page gutter is padding inside the list's
               scroller, so its scrollbar rides the screen edge. -->
          <div x-ref="root" class="max-sm:-mx-4" data-pattern="linked-swiper">
            <div x-ref="list" role="listbox" aria-label="Inquiry records" data-part="list" class="max-sm:px-4"
                 @click="onGroupHead($event)" @contextmenu="onGroupHeadContext($event)" @keydown.enter="onGroupHead($event)" @keydown.space="onGroupHead($event)"></div>
            <div x-ref="card" data-part="detail" data-props="detail"></div>
          </div>
        </div>
      </div>`,

    init() {
      // The view's own element, held for el(): $refs resolves from the
      // element whose handler is running, and a Group row pill that removes
      // its own level is out of the page by the time a redraw's next tick
      // asks, so its $refs is empty and the list was never redrawn.
      this._host = this.$el;
      window.mountTemplate(this);
      this.start();
      this.$watch('q', () => this.redraw());
      // The programs' icons arrive after the rows.
      this.$watch(() => Object.values(this.progs).map((x) => (window.Programs?.iconSrc(x) ? 1 : 0)).join(''), () => this.redraw());
      // Its re-read, declared (kits/view-declarations.js): the FAB's Refresh
      // section and Ctrl or Cmd+R run it.
      // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
      // what the rows are built from, for the FAB sidebar's Data tab and
      // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
      window.ViewDeclarations?.declare?.('inquiries', { model: /* view-model */ {
        shape: 'collection', row: 'One inquiry record.',
        key: 'the record id',
        sources: [
          { source: 'mehrlander/web-tools-private:inquiries/{id}.json', kind: 'file', role: 'base', cache: 'indexedDB:web-tools-inquiry-records/blobs', note: 'Listed by GET git/trees/main:inquiries, each file read by blob sha and parsed into a row' },
          { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'joined', on: 'session id', note: 'Turns a program\'s standing session id into the short session id its mark and link use; on the card, the sessions\' dates' },
          { source: 'mehrlander/web-tools-private:state/session-topics.json', kind: 'file', role: 'joined', on: 'record id', note: 'Read at the background branch' },
          { source: 'mehrlander/web-tools-private:user-calls/*', kind: 'file', role: 'joined', on: 'user call id linked in the record, or the record id in inquiry_record', cache: 'indexedDB:web-tools-user-calls/blobs', note: 'The live calls and their .answers.jsonl files, for the row\'s open-call count and the card\'s Calls panel' },
          { source: 'mehrlander/web-tools-private:user-calls/closed/{call id}.json', kind: 'file', role: 'joined', on: 'user call id linked in the record', note: 'On the opened card: linked calls that have closed, read when the card opens' },
          { source: 'mehrlander/web-tools-private:.web-tools.json', kind: 'file', role: 'joined', on: 'program name', note: 'Its `programs` entries: label, emoji, icon and standing session; and its `standing` entries, matched on session id: the label and emoji of a standing session no program owns' },
          { source: 'mehrlander/web-tools-private:{program icon path}.svg', kind: 'file', role: 'joined', on: 'program name', note: 'The program\'s mark, where its declaration names an SVG' },
          { source: 'GET /repos/{owner}/{repo}/pulls/{number}', kind: 'endpoint', role: 'joined', on: 'repository and pull request number named in the record', note: 'On the opened card: the state and title of each pull request the record names' },
          { source: 'mehrlander/web-tools-private:state/connected-web/backlinks/inquiry.json', kind: 'file', role: 'joined', on: 'record id', note: 'On the opened card: what links to the record' },
        ],
        slots: [
          { key: 'program', name: 'program', flair: { icon: 'The program\'s mark', tip: [{ in: '.web-tools.json', field: 'programs[{program}].label' }], tap: 'Opens the program\'s page' }, from: { all: [{ in: 'inquiries/{id}.json', field: 'program' }, { in: '.web-tools.json', field: 'programs[{program}].icon, .emoji', note: 'The mark, from the program the record names.' }] } },
          { key: 'name', name: 'name', from: { all: [{ in: 'inquiries/{id}.json', field: 'id', note: 'Its words, without the six characters at the end.' }] } },
          { key: 'latest', name: 'latest action', flair: { tip: [{ in: 'inquiries/{id}.json', field: 'log[], positions[], decisions[] .date', note: 'The same date, with its year.' }] }, from: { all: [{ in: 'inquiries/{id}.json', field: 'log[], positions[], decisions[] .date', note: 'The latest of them.' }] } },
          { key: 'title', name: 'title', flair: { tip: [{ in: 'inquiries/{id}.json', field: 'title', note: 'Whole, on the opened record.' }] }, from: { all: [{ in: 'inquiries/{id}.json', field: 'title' }] } },
          { key: 'questions', name: 'questions', flair: { icon: 'One dot for each question, colored by its state' }, panel: { each: 'questions[]', slots: [{ name: 'number', in: 'inquiries/{id}.json', field: 'questions[].n' }, { name: 'title', in: 'inquiries/{id}.json', field: 'questions[].title', note: 'Its text, where it has no title.' }, { name: 'state', in: 'inquiries/{id}.json', field: 'decisions[], positions[], landing[]', note: 'How far the question has come.' }] }, from: { all: [{ in: 'inquiries/{id}.json', field: 'questions[]', note: 'A dot each, colored by how far the question has come: read from the decisions, positions and pull requests that name it.' }] } },
          { key: 'calls', name: 'open calls', flair: { icon: 'Scales, for a call the owner decides' }, panel: { slots: [{ name: 'call', in: 'user-calls/*', field: 'title' }, { name: 'answer', in: 'user-calls/*', field: 'recommend, or the answer', note: 'What an open call recommends, or how a closed one was answered.' }] }, from: { all: [{ in: 'user-calls/*', field: 'inquiry_record, or a link in the record', note: 'How many open user calls belong to the record.' }] } },
          { key: 'subject', name: 'subject', flair: { icon: 'A window for a view, a file for a page', tip: [{ in: 'inquiries/{id}.json', field: 'subject', note: 'The view or page it names.' }] }, from: { all: [{ in: 'inquiries/{id}.json', field: 'subject' }] } },
          { key: 'sessions', name: 'sessions', flair: { icon: 'A standing session\'s emoji. One tent, with a count, stands for the other sessions.' }, panel: { slots: [{ name: 'session', in: 'state/session-topics.json', field: 'title, name' }, { name: 'role', in: '.web-tools.json', field: 'programs[].label, standing[].label' }, { name: 'dates', in: 'state/session-topics.json', field: 'inquiries', note: 'When the session first and last addressed the record.' }] }, from: { all: [{ in: '.web-tools.json', field: 'programs[{program}].session', note: 'The standing session that keeps the record.' }, { in: 'state/session-topics.json', field: 'inquiries', note: 'The other sessions that addressed the record.' }] } },
          { key: 'status', name: 'status', flair: { icon: 'One icon for each status', tip: [{ in: 'inquiries/{id}.json', field: 'status' }] }, from: { all: [{ in: 'inquiries/{id}.json', field: 'status' }] } },
          { key: 'initiative', name: 'initiative', flair: { icon: 'A target, for the initiative' }, from: { all: [{ in: 'inquiries/{id}.json', field: 'initiative' }] } },
          { key: 'opened', name: 'opened', flair: { icon: 'A calendar, before the first and last dates', tip: [{ in: 'inquiries/{id}.json', field: 'opened, closed', note: 'With the latest action, each with its year.' }] }, from: { all: [{ in: 'inquiries/{id}.json', field: 'opened' }] } },
          { key: 'goal', name: 'goal', panel: { slots: [{ name: 'goal', in: 'inquiries/{id}.json', field: 'goal', note: 'Whole.' }, { name: 'introduction', in: 'inquiries/{id}.json', field: 'intro' }, { name: 'where things stand', in: 'inquiries/{id}.json', field: 'standing' }] }, from: { all: [{ in: 'inquiries/{id}.json', field: 'goal' }] } },
          { key: 'prior', name: 'prior discussion', flair: { icon: 'A quotation mark, for what was said before', tip: [{ note: 'A fixed label.' }] }, panel: { slots: [{ name: 'text', in: 'inquiries/{id}.json', field: 'background' }] }, from: { all: [{ in: 'inquiries/{id}.json', field: 'background' }] } },
          { key: 'background', name: 'more background', flair: { icon: 'A page of text', tip: [{ note: 'A fixed label.' }] }, panel: { each: 'other[]', slots: [{ name: 'heading', in: 'inquiries/{id}.json', field: 'other[].heading' }, { name: 'text', in: 'inquiries/{id}.json', field: 'other[].body' }] }, from: { all: [{ in: 'inquiries/{id}.json', field: 'other[]' }] } },
          { key: 'general', name: 'general positions', flair: { icon: 'Two speech bubbles', tip: [{ note: 'A fixed label.' }] }, panel: { each: 'positions[]', slots: [{ name: 'author', in: 'inquiries/{id}.json', field: 'positions[].author' }, { name: 'date', in: 'inquiries/{id}.json', field: 'positions[].date' }, { name: 'text', in: 'inquiries/{id}.json', field: 'positions[].parts[].text' }] }, from: { all: [{ in: 'inquiries/{id}.json', field: 'positions[]', note: 'How many positions answer no one question.' }] } },
          { key: 'decisions', name: 'decisions', flair: { icon: 'A gavel', tip: [{ note: 'A fixed label.' }] }, panel: { slots: [{ name: 'decision', in: 'inquiries/{id}.json', field: 'decisions[].text' }, { name: 'questions', in: 'inquiries/{id}.json', field: 'decisions[].questions' }, { name: 'user call', in: 'user-calls/*', field: 'title, answered' }] }, from: { all: [{ in: 'inquiries/{id}.json', field: 'decisions[]', note: 'The number adds the user calls the record links.' }] } },
          { key: 'landing', name: 'landing', flair: { icon: 'A branch merging, for pull requests', tip: [{ note: 'A fixed label.' }] }, panel: { each: 'landing[]', slots: [{ name: 'what landed', in: 'inquiries/{id}.json', field: 'landing[].text' }, { name: 'questions', in: 'inquiries/{id}.json', field: 'landing[].questions' }, { name: 'pull request', in: 'GET /repos/{owner}/{repo}/pulls/{number}', field: 'title, state' }] }, from: { all: [{ in: 'inquiries/{id}.json', field: 'landing[]' }] } },
          { key: 'related', name: 'related', flair: { icon: 'A stack of files', tip: [{ note: 'A fixed label.' }] }, panel: { each: 'related[]', slots: [{ name: 'record', in: 'inquiries/{id}.json', field: 'related[].id', note: 'Shown as the title in that record\'s own file.' }, { name: 'how it bears', in: 'inquiries/{id}.json', field: 'related[].note' }] }, from: { all: [{ in: 'inquiries/{id}.json', field: 'related[]' }] } },
          { key: 'research', name: 'research', flair: { icon: 'A flask', tip: [{ note: 'A fixed label.' }] }, panel: { slots: [{ name: 'write-up', in: '', field: '', note: 'Its title and question, read from the write-up the record links.' }] }, from: { all: [{ in: 'inquiries/{id}.json', field: 'research/ links anywhere in the record' }] } },
          { key: 'backlinks', name: 'linked from', flair: { icon: 'An arrow turning in', tip: [{ note: 'A fixed label.' }] }, panel: { each: 'targets[{id}][]', slots: [{ name: 'source', in: 'state/connected-web/backlinks/inquiry.json', field: 'targets[{id}][].l', note: 'Its name, linked by .u.' }, { name: 'field', in: 'state/connected-web/backlinks/inquiry.json', field: 'targets[{id}][].f', note: 'The part of the source that holds the link.' }, { name: 'context', in: 'state/connected-web/backlinks/inquiry.json', field: 'targets[{id}][].c' }] }, from: { all: [{ in: 'state/connected-web/backlinks/inquiry.json', field: 'targets[{id}]' }] } },
          { key: 'question-number', name: 'number', from: { all: [{ in: 'inquiries/{id}.json', field: 'questions[].n', note: 'Its color is how far the question has come.' }] } },
          { key: 'question-title', name: 'question title', from: { all: [{ in: 'inquiries/{id}.json', field: 'questions[].title' }] } },
          { key: 'question-text', name: 'question text', from: { all: [{ in: 'inquiries/{id}.json', field: 'questions[].text' }] } },
          { key: 'question-stands', name: 'stands', flair: { icon: 'One icon for each state of a question', tap: 'Opens the question' }, from: { all: [{ in: 'inquiries/{id}.json', field: 'questions[].route, decisions[], landing[]', note: 'What the question waits on, or how it was settled.' }] } },
          { key: 'question-answered-by', name: 'answered by', flair: { icon: 'A speech bubble, for the sessions that answered', tap: 'Opens the question' }, from: { all: [{ in: 'inquiries/{id}.json', field: 'positions[].author', note: 'The sessions whose positions name the question.' }] } },
          { key: 'open-text', name: 'question text', from: { all: [{ in: 'inquiries/{id}.json', field: 'questions[].text', note: 'Whole, for the question that is open.' }] } },
          { key: 'option', name: 'option', from: { all: [{ in: 'inquiries/{id}.json', field: 'questions[].options[].text' }] } },
          { key: 'position-author', name: 'author', flair: { icon: 'The kind of author: a person, a standing session, another session or a worker', tip: [{ in: 'inquiries/{id}.json', field: 'positions[].author', note: 'The author\'s full name.' }], tap: 'Opens the session' }, from: { all: [{ in: 'inquiries/{id}.json', field: 'positions[].author' }] } },
          { key: 'position-date', name: 'date', from: { all: [{ in: 'inquiries/{id}.json', field: 'positions[].date' }] } },
          { key: 'position-text', name: 'answer', from: { all: [{ in: 'inquiries/{id}.json', field: 'positions[].parts[].text', note: 'The part that names the open question.' }] } },
          { key: 'next-who', name: 'next, who', flair: { icon: 'The kind of actor: a person, a standing session, another session or a worker', tip: [{ in: 'inquiries/{id}.json', field: 'log[-1].next_by', note: 'The actor\'s full name.' }], tap: 'Opens the session' }, from: { all: [{ in: 'inquiries/{id}.json', field: 'log[-1].next_by' }, { or: true, in: 'inquiries/{id}.json', field: 'log[-1].next', note: 'The actors its words name.' }] } },
          { key: 'next', name: 'next step', flair: { tip: [{ in: 'inquiries/{id}.json', field: 'log[].date', note: 'When the step was logged, and the last entry since that left it unchanged.' }] }, from: { all: [{ in: 'inquiries/{id}.json', field: 'log[-1].next' }] } },
          { key: 'next-calls', name: 'calls to answer', flair: { icon: 'Scales, for a call the owner decides', tap: 'Opens the call' }, from: { all: [{ in: 'user-calls/*', field: 'title, answered', note: 'The open user calls the record links.' }] } },
        ],
      } /* /view-model */ });
      window.ViewDeclarations?.declare?.('inquiries', { item: () => this.onScreen(), refresh: [{
        label: 'Read the inquiries again', kind: 're-read', run: () => this.load(true) }] });
      // The grouping the address names, now and on a later address.
      this.$watch(() => window.__app?.inquiriesGroup, (v) => this.readGroup(v));
      this.$watch(() => JSON.stringify(window.__app?.inquiriesPicks || {}), () => this.readPicks());
      // An address may land before or after the rows: held either way, and
      // shown once the strip exists.
      this.$watch(() => window.__app?.inquiriesItem, (id) => {
        if (!id || id === this.sel) return;
        this._asked = id;
        if (this.rows.length && !this.ids.includes(id)) {
          if (this.openFor(id)) { this.sel = id; this.redraw(); }
          else this._asked = '';   // not read yet
          return;
        }
        this.sel = id;
        this._swiper?.show(id);
        this.reveal();
      });
    },
    // The record on screen, for the Data tab's drawing (kits/data-wireframe.js).
    onScreen() {
      const r = this.rowOf(this.sel);
      return r && { kind: 'record', fill: { id: r.id, ...(r.program ? { program: r.program } : {}) }, has: {} };
    },
    destroy() { this._swiper?.destroy(); this._offDrag?.(); this._offPeek?.(); this._rowCard?.remove(); },
    el(name) { return this._host?.querySelector('[x-ref="' + name + '"]') || null; },

    hasToken() { return !!window.GH.token(); },
    registry() { return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },

    async start() {
      try {
        if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js');
        if (!window.TitleTip) await window.gh.load('kits/title-tip.js');
        if (!window.swipeDeck) await window.gh.load('kits/swipe-deck.js');
        if (!window.dragSplitter) await window.gh.load('kits/drag-splitter.js');
        if (!window.linkedSwiper) await window.gh.load('kits/linked-swiper.js');
        if (!window.ListFacets) await window.gh.load('kits/list-facets.js');
        if (!window.PillDrag) await window.gh.load('kits/pill-drag.js');
        if (!window.PanelTip) await window.gh.load('kits/panel-tip.js');
        if (!window.UserCalls) await window.gh.load('kits/user-calls.js');
      } catch (e) { this.err = 'Could not load the view: ' + (e?.message || e); this.loading = false; return; }
      // The floor panel's session emoji, for a session with no seat; without it the marks keep an icon.
      try { if (!window.Lists) await window.gh.load('kits/lists.js'); } catch (e) { window.__note?.(e, { where: WHERE, why: 'Sessions are marked by icon, not emoji' }); }
      this.facetsReady = true;
      this._offDrag = window.PillDrag.on(this.dragScope, { drop: (d) => this.dropPill(d), tag: (d) => window.ListFacets.tag(this.by, d, (k) => this.facetLabel(k)),
                                                          still: (d, el) => window.ListFacets.peek(this.dragScope, d.key, el, { pinned: true }) });
      this._offPeek = window.ListFacets.peekOn(this.dragScope, (k) => this.facetValues(k));
      this.wireRowCards();
      this.readGroup(window.__app?.inquiriesGroup);
      this.readPicks();
      await this.load();
    },

    // ── Reading ───────────────────────────────────────────────────────────
    async load(force = false, job) {
      if (job !== IN_JOB) return asJob('records', force ? 'tap' : 'arrival', () => this.load(force, IN_JOB));
      if (force) window.__inquiryBriefClearCache?.();
      const R = window.InquiryRecords, reg = this.registry(), cause = force ? 'tap' : 'arrival';
      this.loading = true; this.needsToken = false; this.err = ''; this.errTip = ''; this.ref = 'main';
      if (this.rows.length) this.asOf = this._at;
      try {
        if (!this.hasToken()) {
          this.rows = []; this._rev = '';
          if (!window.FabToken) await window.gh.load('kits/fab-token.js');
          this.needsToken = !this.hasToken();
          return;
        }
        const gh = new window.GH({ token: window.TOKEN, repo: reg, ref: 'main' });
        const from = Date.now();
        // What marks the rows is read once some are drawn, so that none waits for it.
        let marked = false;
        const mark = () => {
          if (marked || !this.rows.length) return;
          marked = true;
          asJob('standing sessions', cause, () => this.loadStanding());
          asJob('session index', cause, () => this.loadSessions(force));
        };
        mark();
        // The rows show at once as this device last read them.
        this.take(await R.readAll(gh, { fresh: force, kept: this.rows.length ? null : (got, at) => { this.asOf = this._at = at; this.take(got); mark(); } }));
        mark();
        this.asOf = 0; this._at = from;
        asJob('calls', cause, () => this.loadCalls(force));
      } catch (e) {
        const why = window.GH.why(e);
        this.err = this.rows.length ? 'Could not refresh: ' + why : 'Inquiry records unavailable: ' + why;
        window.__note?.(e, { where: WHERE, why: this.rows.length ? 'The inquiry records are shown as last read' : 'No inquiry record is shown' });
      } finally { this.loading = false; if (!this.rows.length) this.redraw(); }
    },
    // The records as read (InquiryRecords.readAll). One whose text has not moved
    // keeps its row; one that has, and whose card is drawn, is read again there.
    take({ dir, records, unread = [], rev }) {
      const R = window.InquiryRecords, rows = [], moved = [];
      const left = window.GH.leftOut(unread, 'record');
      this.err = left?.text || ''; this.errTip = left?.tip || '';
      if (rev && rev === this._rev) return;
      this._rev = rev;
      const had = new Map(Alpine.raw(this.rows).map((r) => [r.file, r]));
      for (const { name, text } of records) {
        const was = had.get(dir + '/' + name);
        if (was && TEXT.get(was.id) === text) { rows.push(was); continue; }
        const row = R.parse(name, text, dir);
        if (!row) continue;
        TEXT.set(row.id, text); READ.delete(row.id); rows.push(row);
        if (was) moved.push(row.id);
      }
      this.rows = rows;
      this.markWaiting();
      this.redraw();
      for (const id of moved) {
        const slot = this.el('card')?.querySelector('[data-calls-for="' + id + '"]')?.nextElementSibling;
        if (slot) Alpine.$data(slot).take?.(TEXT.get(id));
      }
    },
    // Each session's short id, its title and the records it addressed
    // (InquiryRecords.sessions). Without them no row shows session marks.
    async loadSessions(fresh = false) {
      try {
        const { known, titles, addressed } = await window.InquiryRecords.sessions(this.registry(), { fresh });
        Object.assign(this, { known, titles, addressed });
        this.redraw();
      } catch (e) { window.__note?.(e, { where: WHERE, why: 'No row shows the sessions that worked it' }); }
    },

    // The user calls the records link and those that name a record in
    // `inquiry_record`, from the whole live store (UserCalls.list: one tree
    // read, blobs kept by sha, shared with the Calls view). A call is open while
    // its status is and no answer has come back; a record with one has a call
    // waiting for the owner. A closed call is read when its record's card opens
    // (loadClosed).
    async loadCalls(fresh = false) {
      if (!this.hasToken()) return;
      const U = window.UserCalls;
      let all;
      try { all = await U.list({ fresh }); }
      catch (e) {   // the calls stay as they were
        if (!this.err) Object.assign(this, { err: 'No row marks its open calls: the calls were not read', errTip: window.GH.why(e) });
        window.__note?.(e, { where: WHERE, why: 'The calls the records link are not marked' });
        return;
      }
      const lost = new Set((all.unread || []).map((u) => u.id)), byId = new Map(all.map((c) => [c.id, c]));
      UNREAD.clear();
      for (const id of lost) if (!CALLS.has(id)) UNREAD.add(id);
      for (const id of new Set(this.rows.flatMap((r) => r.calls || []))) {
        if (byId.has(id)) CALLS.set(id, byId.get(id));
        else if (!lost.has(id) && !/(^|\/)closed\//.test(CALLS.get(id)?._path || '')) { CALLS.delete(id); TRIED.delete(id); }
      }
      NAMING.clear();
      for (const c of all) {
        const ref = c.open ? U.inquiryRecord(c) : null;
        if (!c.open || !(ref || c.related_inquiries?.length)) continue;
        CALLS.set(c.id, c);
        for (const id of new Set([ref?.id, ...(c.related_inquiries || [])].filter(Boolean))) {
          if (!NAMING.has(id)) NAMING.set(id, new Map());
          NAMING.get(id).set(c.id, ref?.id === id ? ref.questions : null);
        }
      }
      this.markWaiting();
      this.redraw();
      // A card is drawn from the records alone where they were in first.
      for (const el of this.el('card')?.querySelectorAll('[data-calls-for]') || []) this.paintCalls(el.dataset.callsFor);
    },
    // The question numbers a call names for this record, or null when it
    // does not name the record.
    namedQs(r, id) { return NAMING.get(r.id)?.get(id) || null; },
    // A record's linked calls that the live list did not hold, read from
    // user-calls/closed/ when its card opens, once each; the panel is drawn
    // again with them. One that does not read is counted as unread, and asked
    // for again when the card is next opened.
    async loadClosed(r) {
      if (!r || !this.hasToken()) return;
      const want = (r.calls || []).filter((id) => !CALLS.has(id) && !TRIED.has(id));
      if (!want.length) return;
      for (const id of want) TRIED.add(id);
      const { got, unread } = await asJob('closed calls', 'tap', () => window.GH.readEach(want, async (id) => ({ id, call: await window.UserCalls.get(id) }), { where: WHERE, what: 'call' }));
      for (const { id, call } of got) { UNREAD.delete(id); if (call) CALLS.set(id, call); }
      for (const { id } of unread) { TRIED.delete(id); UNREAD.add(id); }
      this.markWaiting();
      this.paintCalls(r.id);
      if (unread.length) this.redraw();
    },
    // A row's calls: those its text links, then the open ones naming it that
    // the text does not link.
    callIdsOf(r) {
      const linked = r.calls || [];
      return [...linked, ...[...(NAMING.get(r.id)?.keys() || [])].filter((id) => !linked.includes(id))];
    },
    // A closed or dropped record has nothing left for a linked call to move;
    // a call naming the record counts whatever the record's status, since it
    // says itself that it serves the record.
    markWaiting() {
      for (const r of this.rows) {
        const linked = ['seed', 'open'].includes(r.status) ? (r.calls || []).filter((id) => CALLS.get(id)?.open) : [];
        r.waiting = [...new Set([...linked, ...(NAMING.get(r.id)?.keys() || [])])]
          .filter((id) => CALLS.get(id)?.purpose !== 'consultation' && NAMING.get(r.id)?.get(id) !== null);
        r.callsUnread = ['seed', 'open'].includes(r.status) ? (r.calls || []).filter((id) => UNREAD.has(id)).length : 0;
      }
    },
    // What a row says of its calls: the count waiting, '2+' or '?' where a
    // linked call did not read, and the words for its tip. Null for neither.
    callsSaid(r) {
      const n = r.waiting?.length || 0, u = r.callsUnread || 0;
      if (!n && !u) return null;
      const tip = [n === 1 ? 'An open user call waits for the owner' : n ? n + ' open user calls wait for the owner' : '',
        u ? window.plural(u, 'linked call') + ' could not be read' : ''].filter(Boolean).join('. ');
      return { count: window.GH.atLeast(n, u), tip };
    },
    // The count of open calls in a yellow badge, the scales and the number
    // only; the tooltip says what it counts.
    callBadge(r, link) {
      const said = this.callsSaid(r);
      if (!said) return '';
      const { tip } = said;
      const inner = `<i class="ph-fill ph-scales" aria-hidden="true"></i><span class="tabular-nums">${said.count}</span>`;
      const cls = 'badge badge-warning badge-sm flex-none gap-1';
      return link && r.waiting?.length
        ? `<a class="${cls} cursor-pointer hover:opacity-80" href="${esc(this.callHref(r.waiting[0]))}" target="_blank" rel="noopener" data-title-tip="${esc(tip)}" aria-label="${esc(tip)}">${inner}</a>`
        : `<span class="${cls}" data-title-tip="${esc(tip)}" aria-label="${esc(tip)}">${inner}</span>`;
    },
    callHref(id) {
      const c = CALLS.get(id);
      return c?.open && c.consultation ? window.RepoAddress.app({ view: 'calls', tab: 'comment', item: id }) : window.UserCalls.href(c);
    },

    // ── Row flair and its cards ───────────────────────────────────────────
    // A row's question count and open-call count, each an icon and a number
    // as the Sessions view draws a session's counts (kits/estate-sessions.js, the row's
    // turns, tools and files), and each a button that opens a card: on a
    // mouse's hover after HOVER_OPEN, pinned by a click, and on touch by a
    // tap, which does not also pick the row. The card is a panel-tip
    // (kits/panel-tip.js) with the Sessions card's head: the icon, the count
    // in bold and what it counts, then a line an item.
    flairHtml(kind, icon, n, label, warn = false) {
      return `<button type="button" data-row-card="${kind}" aria-label="${esc(label)}" data-prop="calls"`
        + ` class="flex flex-none cursor-pointer items-center gap-0.5 font-mono text-sm tabular-nums hover:text-primary ${warn ? 'text-amber-600' : 'text-base-content/60'}">`
        + `<i class="${warn ? 'ph-fill' : 'ph'} ${icon} text-base${warn ? '' : ' opacity-70'}" aria-hidden="true"></i>${n}</button>`;
    },
    // A row's questions, a dot each in its state's color, in one button that
    // opens the question card. A record not read yet has its dots hollow
    // until readStates gets to it.
    questionDots(r) {
      const R = window.InquiryRecords, rec = READ.get(r.id)?.text === TEXT.get(r.id) ? READ.get(r.id)?.rec : null;
      const states = rec ? rec.questions.map((q) => R.questionState(rec, q.n)) : Array(r.questions || 0).fill('');
      if (!states.length) return '';
      const n = {};
      for (const s of states) if (s) n[s] = (n[s] || 0) + 1;
      const label = window.plural(states.length, 'question')
        + (rec ? ': ' + Object.keys(R.QSTATE).filter((s) => n[s]).map((s) => n[s] + ' ' + R.QSTATE[s].label).join(', ') : '');
      return `<button type="button" data-row-card="questions" aria-label="${esc(label)}" data-prop="questions" class="flex h-6 flex-none cursor-pointer items-center gap-1 rounded px-1 -ml-1 hover:bg-base-200">`
        + states.map((s) => `<span class="size-2.5 flex-none rounded-full border-[1.5px] ${(R.QSTATE[s] || R.QSTATE.open).mark}"></span>`).join('') + `</button>`;
    },
    // Reads the listed records whole, a few at a time once the list is up, and
    // draws each row's dots again as its record is read.
    readStates() {
      if (this._reading) return;
      this._reading = true;
      const step = () => {
        const until = performance.now() + 12;
        let left = null;
        if (this._host?.isConnected) for (const id of this.ids) {
          const r = this.rowOf(id);
          if (!r?.questions || !TEXT.has(id) || READ.get(id)?.text === TEXT.get(id)) continue;
          if (performance.now() > until) { left = id; break; }
          this.recOf(r);
          const el = this.el('list')?.querySelector('[data-inq="' + CSS.escape(id) + '"] [data-row-card="questions"]');
          if (el) el.outerHTML = this.questionDots(r);
        }
        if (left) setTimeout(step, 30); else this._reading = false;
      };
      setTimeout(step, 30);
    },
    // The connected sessions' marks: each a button that opens the session's
    // card (rowCardHtml, kind 'session'), on the same hover, click and tap as
    // the counts. The keeper, its program's standing session, is drawn first.
    // A standing session has an emoji of its own, so it has a mark of its own;
    // the others share ⛺, so one ⛺ and their number stands for them all.
    othersOf(list) {
      const own = list.filter((x) => x.role).slice(0, MAX_MARKS);
      return { own, others: list.filter((x) => !own.includes(x)) };
    },
    sessionMarks(r) {
      const list = this.sessionsOf(r);
      if (!list.length) return '';
      const { own: shown, others } = this.othersOf(list);
      const tent = others.find((x) => !x.role)?.emoji;
      const said = others.length + (shown.length ? ' other' : '') + (others.length === 1 ? ' session' : ' sessions') + ' addressed the record';
      return `<span class="flex flex-none items-center gap-0.5" data-part="sessions" data-prop="sessions">` + shown.map((x) => {
        const label = (x.keeper ? 'Keeps the record: ' : 'Addressed the record: ') + x.title;
        const glyph = x.emoji ? `<span class="text-[13px] leading-none">${esc(x.emoji)}</span>`
          : `<i class="ph ${x.icon} text-[17px] text-base-content/60" aria-hidden="true"></i>`;
        return `<button type="button" data-row-card="session" data-who="${esc(x.key)}" aria-label="${esc(label)}"`
          + ` class="inline-flex size-6 flex-none cursor-pointer items-center justify-center rounded hover:bg-base-200${x.keeper ? '' : ' opacity-80'}">${glyph}</button>`;
      }).join('') + (others.length ? `<button type="button" data-row-card="sessions" aria-label="${esc(said)}"`
          + ` class="inline-flex h-6 flex-none cursor-pointer items-center gap-0.5 rounded px-1 font-mono text-sm tabular-nums text-base-content/60 hover:bg-base-200 hover:text-primary">`
          + (tent ? `<span class="text-[13px] leading-none opacity-80" aria-hidden="true">${esc(tent)}</span>` : `<i class="ph ${NON_STANDING_ICON} text-base opacity-70" aria-hidden="true"></i>`)
          + `${others.length}</button>` : '') + `</span>`;
    },
    // One session's line in a card: its mark, its title linking its session
    // page, and when it last addressed the record (and first, where earlier).
    sessionLine(x) {
      const when = (t) => (t ? (window.GH?.ago?.(Date.parse(t)) || t.slice(0, 10)) : '');
      const glyph = x.emoji ? `<span class="text-[13px] leading-none">${esc(x.emoji)}</span>`
        : `<i class="ph ${x.icon} text-[17px] text-base-content/50" aria-hidden="true"></i>`;
      const said = x.last ? 'Last addressed it ' + when(x.last) + (x.first && x.first.slice(0, 10) !== x.last.slice(0, 10) ? ', first ' + (+x.first.slice(5, 7)) + '/' + x.first.slice(8, 10) : '')
          + (x.how === 'named' ? '; named it' : '; by Gemini\'s reading')
        : x.keeper ? 'Keeps the record; no session reading names it yet' : '';
      const title = x.href ? `<a class="link link-hover font-semibold" href="${esc(x.href)}" target="_blank" rel="noopener">${esc(x.title)}</a>`
        : `<span class="font-semibold">${esc(x.title)}</span>`;
      return `<li class="flex items-start gap-2 px-3 py-1.5" data-card-session="${esc(x.key)}"><span class="mt-0.5 flex w-5 flex-none justify-center">${glyph}</span>`
        + `<span class="flex min-w-0 flex-1 flex-col text-sm leading-snug">${title}`
        + (x.role && x.role !== x.title ? `<span class="text-base-content/60">${esc(x.role)}</span>` : '')
        + (said ? `<span class="text-base-content/60">${esc(said)}</span>` : '') + `</span></li>`;
    },
    // The record read whole, for its questions' titles and states; kept by id.
    recOf(r) {
      const R = window.InquiryRecords, text = TEXT.get(r.id);
      if (!R || text == null) return null;
      const hit = READ.get(r.id);
      if (hit?.text === text) return hit.rec;
      const rec = R.read(text);
      READ.set(r.id, { text, rec });
      return rec;
    },
    rowCardHtml(r, kind, pinned, who = '') {
      const R = window.InquiryRecords;
      const headOf = (icon, n, unit) => `<div class="sticky top-0 z-10 flex items-baseline gap-2 border-b border-base-200 bg-base-100 px-3 pt-2.5 pb-2" data-card-head>`
        + `<i class="ph ${icon} self-center text-base text-base-content/50" aria-hidden="true"></i><span class="font-mono font-semibold tabular-nums">${n}</span>`
        + `<span class="whitespace-nowrap text-sm text-base-content/70">${unit}</span></div>`;
      if (kind === 'session' || kind === 'sessions') {
        const all = this.sessionsOf(r), list = kind === 'session' ? all.filter((x) => x.key === who) : this.othersOf(all).others;
        return headOf('ph-users-three', list.length, kind === 'session' ? (list[0]?.keeper ? 'keeps the record' : 'addressed the record') : list.length === 1 ? 'session' : 'sessions')
          + `<ul class="flex flex-col py-1">` + list.map((x) => this.sessionLine(x)).join('') + `</ul>`;
      }
      if (kind === 'questions') {
        const rec = this.recOf(r), qs = rec?.questions || [];
        return headOf('ph-question', qs.length, qs.length === 1 ? 'question' : 'questions')
          + `<ul class="flex flex-col py-1">` + qs.map((q) => {
            const st = R.QSTATE[R.questionState(rec, q.n)] || R.QSTATE.open;
            const what = q.title ? `<span class="font-semibold">${esc(R.plain(q.title))}</span>`
              : `<span class="line-clamp-2">${esc(R.plain(q.text))}</span>`;
            return `<li class="flex items-baseline gap-2 px-3 py-1" data-card-q="${q.n}"><span class="w-5 flex-none text-right font-mono text-sm tabular-nums text-base-content/50">${q.n}</span>`
              + `<span class="min-w-0 flex-1 text-sm leading-snug">${what}</span>${R.stateBadge(st)}</li>`;
          }).join('') + `</ul>`;
      }
      const cs = this.callIdsOf(r).map((id) => CALLS.get(id)).filter(Boolean).sort((a, b) => b.open - a.open);
      const open = cs.filter((c) => c.open).length;
      return headOf('ph-scales', open, (open === 1 ? 'open call' : 'open calls') + (cs.length > open ? ` <span class="text-base-content/40">of ${cs.length}</span>` : ''))
        + `<ul class="flex flex-col py-1">` + cs.map((c) => {
          const label = `<span class="font-semibold">${esc(c.name || c.question || c.id)}</span>`;
          const icon = c.open ? `<i class="ph-fill ph-scales flex-none self-center text-amber-500" aria-hidden="true"></i>`
            : `<i class="ph ph-check-circle flex-none self-center text-base-content/40" aria-hidden="true"></i>`;
          const tail = c.open && c.consultation ? 'RfC' : c.open ? c.recommend || '' : this.callAnswer(c);
          return `<li class="flex items-baseline gap-2 px-3 py-1${c.open ? '' : ' text-base-content/55'}" data-card-call="${esc(c.id)}">${icon}`
            + `<span class="min-w-0 flex-1 truncate text-sm">${label}</span>`
            + (tail ? `<span class="badge badge-ghost badge-sm max-w-[40%] flex-none truncate font-normal text-base-content/60">${esc(tail)}</span>` : '') + `</li>`;
        }).join('') + `</ul>`;
    },
    // One card for the view, made on first use and placed under its button
    // where it fits, else above.
    showRowCard(btn, pinned) {
      const row = btn.closest('[data-inq]'), r = row && this.rowOf(row.dataset.inq);
      if (!r) return;
      let el = this._rowCard;
      if (!el) {
        el = this._rowCard = document.createElement('div');
        el.setAttribute('role', 'dialog');
        el.setAttribute('data-row-card-panel', '');
        el.className = 'fixed z-[56] w-80 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border border-base-300 bg-base-100 shadow-lg';
        el.hidden = true;
        el.addEventListener('mouseenter', () => clearTimeout(this._rcT));
        el.addEventListener('mouseleave', () => { if (!this._rcPinned) this._rcT = setTimeout(() => this.hideRowCard(), HOVER_CLOSE); });
        document.body.appendChild(el);
        window.PanelTip?.wire(el, { onClose: () => this.hideRowCard(), except: ['[data-row-card]'], stale: 'geometry', label: 'inquiry row card' });
      }
      const kind = btn.dataset.rowCard;
      el.innerHTML = this.rowCardHtml(r, kind, pinned, btn.dataset.who || '');
      el.setAttribute('aria-label', btn.getAttribute('aria-label') || kind);
      el.dataset.rowCardPanel = kind;
      el.hidden = false;
      this._rcBtn = btn; this._rcPinned = pinned;
      // From 12px left of the button, under it where it fits, else on the
      // roomier side, at the card's own width (PanelTip.place).
      if (window.PanelTip) window.PanelTip.place(btn, el, { shift: -12, gutter: 8, apply: true });
    },
    hideRowCard() {
      clearTimeout(this._rcT);
      if (this._rowCard && !this._rowCard.hidden) this._rowCard.hidden = true;
      this._rcBtn = null; this._rcPinned = false;
    },
    wireRowCards() {
      const host = this._host;
      if (!host || this._rcWired) return;
      this._rcWired = true;
      const fine = () => window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
      host.addEventListener('pointerover', (e) => {
        const btn = e.pointerType === 'mouse' && fine() && e.target.closest?.('[data-row-card]');
        if (!btn || this._rcPinned || btn === this._rcBtn) return;
        clearTimeout(this._rcT);
        this._rcT = setTimeout(() => this.showRowCard(btn, false), HOVER_OPEN);
      });
      host.addEventListener('pointerout', (e) => {
        const btn = e.target.closest?.('[data-row-card]');
        if (!btn || btn.contains(e.relatedTarget) || this._rcPinned) return;
        clearTimeout(this._rcT);
        if (this._rcBtn) this._rcT = setTimeout(() => this.hideRowCard(), HOVER_CLOSE);
      });
      // Capture, ahead of the strip's own click on the list, so a tap on the
      // flair opens its card without also picking the row.
      host.addEventListener('click', (e) => {
        const btn = e.target.closest?.('[data-row-card]');
        if (!btn) return;
        e.preventDefault(); e.stopPropagation();
        if (this._rcPinned && this._rcBtn === btn) return this.hideRowCard();
        this.showRowCard(btn, true);
      }, true);
      host.addEventListener('scroll', () => { if (this._rcBtn) this.hideRowCard(); }, true);
    },

    // ── The Calls panel ───────────────────────────────────────────────────
    // On the card, above the record's text: its linked calls as Decisions.
    // The open calls come first, on a yellow ground with a solid icon; the
    // closed ones follow in a collapsed block, each with the answer that
    // closed it as a pill on its line. A call is named by its name, else its
    // question, with its recommendation as a pill. Beneath an open call is
    // what it addresses. Every line opens its call page.
    callsPanel(r) {
      const calls = this.callIdsOf(r).map((id) => CALLS.get(id)).filter(Boolean);
      if (!calls.length) return '';
      const reviews = calls.filter((c) => c.purpose === 'consultation');
      const decisions = calls.filter((c) => c.purpose !== 'consultation');
      return (decisions.length ? this.callGroup(r, 'dec', 'Decisions', 'ph-scales', decisions) : '')
        + (reviews.length ? this.callGroup(r, 'comment', 'Requests for comment', 'ph-chats', reviews) : '');
    },
    callGroup(r, key, label, icon, calls) {
      const open = calls.filter((c) => c.open), shut = calls.filter((c) => !c.open);
      const head = `<div class="flex min-h-8 flex-wrap items-center gap-x-1.5 gap-y-1 text-sm font-medium text-base-content/70">`
        + `<i class="ph ${icon} text-base" aria-hidden="true"></i>${label}`
        + `<span class="whitespace-nowrap font-mono text-xs tabular-nums opacity-60">${open.length ? open.length + ' open' + (shut.length ? ' · ' : '') : ''}${shut.length ? shut.length + ' closed' : ''}</span>`
        + `</div>`;
      const line = (c) => this.decisionLine(c, this.qsChip(r, c));
      const closed = shut.length
        ? `<details class="group mt-1"><summary class="flex cursor-pointer list-none items-center gap-1 py-0.5 text-sm text-base-content/50 hover:text-base-content/80 [&::-webkit-details-marker]:hidden">`
          + `<i class="ph ph-caret-right text-xs transition-transform group-open:rotate-90" aria-hidden="true"></i>${shut.length} closed</summary>`
          + `<div class="flex flex-col">${shut.map(line).join('')}</div></details>`
        : '';
      return `<div data-call-group="${key}" class="mb-2">${head}<div class="flex flex-col gap-1">${open.map(line).join('')}</div>${closed}</div>`;
    },
    // The answer a call closed on (its `closed.answer`, else its status), or,
    // for one still filed open, the answer line that came back.
    callAnswer(c) {
      if (c.closed?.answer) return c.closed.answer;
      const a = c.answers?.at(-1);
      return a ? (a.answer || 'answered') + ', awaiting a session' : c.status || '';
    },
    // One line a call: its icon, its label and, at the line's end, a pill;
    // beneath an open call, `sub`, what it addresses. The pill is a closed call's
    // answer, or an open decision's recommendation.
    callLine(c, chip, icon, main, pill, sub = '') {
      const shell = c.open
        ? 'border-l-2 border-amber-400 bg-warning/20 px-2 py-1'
        : 'px-2 py-0.5 text-base-content/55';
      // Winter's warning is a pale beige (oklch 89% 0.045), grey as a line or
      // an icon, so an open call's accents are drawn in amber.
      const glyph = c.open ? `<i class="ph-fill ${icon} mt-0.5 flex-none text-amber-500" aria-hidden="true"></i>`
        : `<i class="ph ph-check-circle mt-0.5 flex-none text-base-content/40" aria-hidden="true"></i>`;
      if (!c.open) sub = '';
      return `<a data-call="${esc(c.id)}" href="${esc(this.callHref(c.id))}" target="_blank" rel="noopener"`
        + ` class="flex cursor-pointer items-start gap-2 rounded-r ${shell} hover:bg-base-200">${glyph}`
        + `<span class="min-w-0 flex-1"><span class="flex min-w-0 items-center gap-2">${chip}<span class="min-w-0 flex-1 truncate text-sm">${main}</span>`
        + (pill ? `<span class="badge badge-ghost badge-sm max-w-[45%] flex-none truncate font-normal text-base-content/60" data-title-tip="${esc(pill)}">${esc(pill)}</span>` : '')
        + `</span>`
        + (sub ? `<span class="block text-xs leading-snug text-base-content/55 line-clamp-2">${esc(sub)}</span>` : '')
        + `</span></a>`;
    },
    // A call naming the record in `inquiry_record` leads its line with the
    // question numbers it names ("Q1, 4"), or "Record" when it names none.
    qsChip(r, c) {
      const qs = this.namedQs(r, c.id);
      if (!qs) return '';
      const label = qs.length ? 'Q' + qs.join(', ') : 'Record';
      const tip = qs.length ? 'Names question' + (qs.length > 1 ? 's ' : ' ') + qs.join(', ') + ' of this record in its inquiry_record'
        : 'Names this record in its inquiry_record';
      return `<span class="badge badge-sm flex-none border-amber-400 bg-base-100 font-mono tabular-nums text-base-content/70" data-call-qs data-title-tip="${esc(tip)}">${esc(label)}</span>`;
    },
    // A decision is labelled by its name, else its question, so the line
    // beneath is its `addresses` alone: the name would repeat the label.
    decisionLine(c, chip) {
      if (c.purpose === 'consultation') return this.callLine(c, chip, 'ph-chats', esc(c.name || c.question || c.id),
        c.open ? 'RfC' : this.callAnswer(c), c.consultation?.request);
      return this.callLine(c, chip, 'ph-scales', esc(c.name || c.question || c.id), c.open ? c.recommend || '' : this.callAnswer(c),
                           String(c.addresses || '').trim());
    },

    // A drawn card's calls, again: its panel, and their count in its head.
    paintCalls(id) {
      const r = this.rowOf(id);
      if (!r) return;
      const html = this.callsPanel(r);
      for (const el of document.querySelectorAll('[data-calls-for="' + CSS.escape(id) + '"]')) {
        if (el.__calls !== html) { el.innerHTML = el.__calls = html; el.hidden = !html; }
        const { opts } = window.Alpine.$data(el.nextElementSibling);
        if (opts) opts.headHtml = this.briefHead(r);
      }
    },
    // ── The rows ──────────────────────────────────────────────────────────
    // The standing sessions: each declared program names the session that
    // stands for it, and `standing` lists those no program owns, such as
    // Search. Both are declared in the registry alone.
    async loadStanding() {
      try {
        const repo = this.registry(), got = await window.GH.found(new window.GH({ token: window.TOKEN, repo, ref: 'main' }).get('.web-tools.json'));
        const config = got ? JSON.parse(got.text) : {}, standing = {}, seat = {}, emoji = {};
        for (const p of [...(config.programs || []), ...(config.standing || [])]) {
          if (p?.name && p.emoji && !emoji[p.name]) emoji[p.name] = p.emoji;
          if (p?.session && !seat[p.session]) { standing[p.session] = p.label || p.name; seat[p.session] = p.name; }
        }
        this.standing = standing; this.seat = seat; this.emoji = emoji;
        // Each program's row as the Program view reads it, for its icon and
        // the colour the icon is drawn in (window.Programs, kits/programs.js).
        if (window.Programs) this.progs = Object.fromEntries(window.Programs.rows([{ repo, ref: 'main', config }]).map((x) => [x.name, x]));
        this.redraw();
      } catch (e) { window.__note?.(e, { where: WHERE, why: 'Programs and standing sessions have no marks' }); }
    },
    // The sessions connected to a record, as its row's marks show them: the
    // standing session of its program first, as the record's keeper, then
    // each session Gemini found addressing it, last to address it first.
    // A session is { key, short, keeper, emoji, icon, title, first, last, how,
    // href }. A standing session is drawn as its own emoji; any other as
    // sessionEmoji's ⛺, else NON_STANDING_ICON.
    sessionsOf(r) {
      const out = [], seen = new Set();
      const addr = this.addressed[r.id] || [];
      const shortOf = (full) => this.known[full] || '';
      const keeperFull = Object.keys(this.seat).find((k) => this.seat[k] === r.program) || '';
      const ofShort = (short) => addr.find((a) => a.short === short) || null;
      const make = (short, full, a) => {
        full ||= Object.keys(this.seat).find((k) => short && this.known[k] === short) || '';
        const prog = full ? this.seat[full] : '';
        const label = prog ? (this.progs[prog]?.label || this.standing[full] || prog) + ' standing session' : '';
        return { key: short || full, short, keeper: !!full && full === keeperFull, emoji: prog ? this.emoji[prog] || '' : sessionEmoji(short || full),
                 icon: prog ? 'ph-armchair' : NON_STANDING_ICON,
                 title: this.titles[short] || label || (short ? 'Session ' + short : 'Session ' + full.replace(/^session_/, '').slice(0, 8)),
                 role: label, first: a?.first || '', last: a?.last || '', how: a?.how || '',
                 href: window.RepoAddress.session(short || full) };
      };
      if (keeperFull) {
        const short = shortOf(keeperFull);
        out.push(make(short, keeperFull, ofShort(short)));
        seen.add(short || keeperFull);
      }
      for (const a of addr) if (!seen.has(a.short)) { seen.add(a.short); out.push(make(a.short, '', a)); }
      return out;
    },
    // ── Facets ────────────────────────────────────────────────────────────
    // The one declaration both the grouping and the pill value filters draw from.
    get facets() {
      const R = window.InquiryRecords;
      return [
        { key: 'status', label: 'Status', value: (r) => r.status, filter: true, group: true, rank: (v) => R?.statusRank(v) ?? 0 },
        { key: 'program', label: 'Program', value: (r) => r.program, filter: true, group: true,
          rank: (v) => this.progs[v]?.label || v },
        { key: 'subject', label: 'Subject', value: (r) => r.subject, filter: true, group: true },
      ];
    },
    get depth() { return window.ListFacets?.DEPTH || 2; },
    get groupable() { return this.facets.filter((f) => f.group).map((f) => f.key); },
    facetLabel(k) { return this.facets.find((f) => f.key === k)?.label || k; },
    facetIcon(k) { return this.facets.find((f) => f.key === k)?.icon || ''; },
    facetFilterable(k) { return !!this.facets.find((f) => f.key === k)?.filter; },
    defaultPickOf(k) { return k === 'status' ? STATUS_DEFAULT : ''; },
    allValuesOf(k) {
      const L = window.ListFacets, f = this.facets.find((x) => x.key === k);
      if (!L || !f) return [];
      return L.values(this.rows, f).map(([v]) => v);
    },
    facetBadge(k) {
      const L = window.ListFacets;
      if (!L) return '';
      return L.filterSummary(this[k], this.allValuesOf(k)).badge;
    },
    facetFilterTip(k) {
      const L = window.ListFacets;
      if (!L) return '';
      const s = L.filterSummary(this[k], this.allValuesOf(k));
      return s.active ? this.facetLabel(k) + ': ' + s.tip + ' (click to filter)' : 'Filter ' + this.facetLabel(k).toLowerCase();
    },
    picks() { return { status: this.status, program: this.program, subject: this.subject }; },
    addrPicks() {
      const L = window.ListFacets;
      if (!L) return { status: '', program: '', subject: '' };
      return {
        status: L.stampPick(this.status, STATUS_DEFAULT),
        program: L.stampPick(this.program),
        subject: L.stampPick(this.subject),
      };
    },
    get shown() {
      return window.ListFacets ? window.ListFacets.filter(this.rows, this.facets, this.picks(), this.matcher()) : [];
    },
    // The text box's test: every word in the record's id, title or text.
    matcher() {
      const hit = window.hasWords(this.q);
      return (r) => hit(r.id, r.title, TEXT.get(r.id));
    },
    // The grouping as a tree, rows by latest action inside each group; flat
    // is one group with no key.
    get groups() {
      const L = window.ListFacets, R = window.InquiryRecords;
      if (!L || !R) return [];
      const rows = R.byAction(this.shown);
      return this.by.length ? L.group(rows, this.facets, this.by) : [{ key: '', value: '', rows, groups: null }];
    },
    // The ids the list draws and the strip holds a card for, in list order:
    // a collapsed group's records are in neither.
    get ids() {
      return this.groups.flatMap((g) => (this.isShut(g) ? [] : (g.groups || [g]).filter((h) => !this.isShut(h)).flatMap((h) => h.rows.map((r) => r.id))));
    },
    // ── Collapsed groups ──────────────────────────────────────────────────
    // A status group, at either level, collapses; other facets' groups do not.
    isShut(g) { return g.key === 'status' && !!this.shut[g.value]; },
    toggleShut(status) {
      this.shut = { ...this.shut, [status]: !this.shut[status] };
      shutKeep(this.shut);
      this.redraw();
    },
    // Brings a record the address or a link names into the list: a filter or a
    // word that hides it is let go, its status added to the ones shown and its
    // group opened. Answers whether anything had to move.
    openFor(id) {
      const r = this.rowOf(id), L = window.ListFacets;
      if (!r || !L || this.ids.includes(id)) return false;
      for (const f of this.facets) {
        if (L.passes(r, f, this[f.key])) continue;
        this[f.key] = f.key === 'status' ? L.toggleValue(this.status, r.status, this.allValuesOf('status')) : '';
      }
      if (!this.matcher()(r)) this.q = '';
      if (this.shut[r.status]) this.shut = { ...this.shut, [r.status]: false };
      window.__app?.setInquiriesPicks?.(this.addrPicks());
      return this.ids.includes(id);
    },
    onGroupHead(ev) {
      const h = ev.target instanceof Element ? ev.target.closest('[data-group-toggle]') : null;
      if (!h) return;
      ev.preventDefault();
      this.toggleShut(h.dataset.groupToggle);
    },
    // Right-clicking a group heading excludes that group's value via its facet pill.
    onGroupHeadContext(ev) {
      const h = ev.target instanceof Element ? ev.target.closest('[data-group-head]') : null;
      const L = window.ListFacets;
      if (!h || !L) return;
      const key = h.dataset.groupHead, val = h.dataset.groupValue;
      if (!key || val == null || !this.facetFilterable(key)) return;
      ev.preventDefault();
      const next = L.excludeValue(this[key], val, this.allValuesOf(key));
      this.setFilter(key, next);
    },
    rowOf(id) { return this.rows.find((r) => r.id === id); },
    // ── Grouping ──────────────────────────────────────────────────────────
    readGroup(v) {
      if (!window.ListFacets) return;
      const keys = window.ListFacets.read(v, this.facets, ['status']);
      if (keys.join() === this.by.join()) return;
      this.by = keys;
      this.redraw();
    },
    toggleGroup(key) {
      const L = window.ListFacets;
      if (!L) return;
      this.by = L.toggle(this.by, key);
      window.__app?.setInquiriesGroup?.(L.stamp(this.by, ['status']));
      this.redraw();
    },
    // A pill dropped (kits/pill-drag.js): a filter row's label on the list
    // or the Group row adds its facet; a level dropped anywhere else takes it
    // away (ListFacets.drop).
    dropPill(d) {
      const L = window.ListFacets;
      if (!L) return;
      const keys = L.drop(this.by, d);
      if (keys === this.by) return;
      this.by = keys;
      window.__app?.setInquiriesGroup?.(L.stamp(this.by, ['status']));
      this.redraw();
    },
    // A facet's interactive values card (ListFacets.peekOn): each distinct value
    // counted against the other filters and the text box, with checkboxes,
    // All/None, Default reset (when applicable), and Only.
    facetValues(k) {
      const L = window.ListFacets, f = this.facets.find((x) => x.key === k);
      if (!L || !f) return null;
      const pairs = L.facetCounts(this.rows, this.facets, k, this.picks(), this.matcher());
      const all = this.allValuesOf(k);
      const dflt = this.defaultPickOf(k);
      return {
        title: f.label,
        icon: { status: 'ph-circle-half', program: 'ph-folders', subject: 'ph-app-window' }[k] || 'ph-rows',
        filterable: true,
        pick: this[k],
        defaultPick: dflt,
        items: pairs.map(([v, n]) => ({
          value: v,
          checked: L.isValueIncluded(this[k], v),
          html: this.groupLabel(k, v).replace(/ data-title-tip="[^"]*"/g, ''),
          n,
        })),
        onToggle: (v) => this.setFilter(k, L.toggleValue(this[k], v, all)),
        onOnly: (v) => this.setFilter(k, L.onlyValue(v)),
        onAll: () => this.setFilter(k, ''),
        onNone: () => this.setFilter(k, '!*'),
        onReset: () => this.setFilter(k, dflt),
      };
    },
    get groupRowHtml() { return this.facetsReady ? window.ListFacets.groupRow({ at: 'inquiries-facets' }) : ''; },
    setFilter(key, value) { this[key] = value; window.__app?.setInquiriesPicks?.(this.addrPicks()); this.redraw(); },
    // The picks the address names, now and on a later address.
    readPicks() {
      const p = window.__app?.inquiriesPicks, L = window.ListFacets;
      if (!p || !L) return;
      const next = {
        status: L.readPick(p.status, STATUS_DEFAULT),
        program: L.readPick(p.program, ''),
        subject: L.readPick(p.subject, ''),
      };
      if (['status', 'program', 'subject'].every((k) => next[k] === this[k])) return;
      this.status = next.status; this.program = next.program; this.subject = next.subject;
      this.redraw();
    },

    redraw() {
      if (this.loading && !this.rows.length) return;
      const named = window.__app?.inquiriesItem || '';
      // Once, when the rows it is among are first in: after that a filter the
      // reader sets may hide it.
      if (named && this._asked !== named && this.rowOf(named)) { this._asked = named; this.openFor(named); }
      const ids = this.ids;
      this.sel = ids.includes(named) ? named : ids.includes(this.sel) ? this.sel : ids[0] || '';
      if (this._redrawQueued) return;
      this._redrawQueued = true;
      this.$nextTick(() => {
        this._redrawQueued = false;
        if (!this.el('list')) return;
        const curIds = this.ids;
        const idsKey = curIds.join('\0');
        this.el('list').innerHTML = this.listHtml();
        this.readStates();
        if (!this._swiper) this.mount();
        else if (this._lastIdsKey === idsKey && typeof this._swiper.paint === 'function') this._swiper.paint();
        else this._swiper.mount();
        this._lastIdsKey = idsKey;
        this.reveal();
      });
    },
    // The selected row scrolled into view once the stacked list has its
    // height, which the strip's first mark runs ahead of: an address that
    // names a record far down the list otherwise selects it out of sight.
    reveal() {
      const run = () => { if (this.el('list') && this.sel) window.linkedSwiper?.mark(this.el('list'), 'inq', this.sel); };
      requestAnimationFrame(() => requestAnimationFrame(run));
      setTimeout(run, 400);
    },
    // A program's mark: its SVG icon, drawn in its own colour, with its name
    // in a title-tip; a Phosphor glyph where it declares no SVG or the SVG
    // has not arrived; an empty slot of the same size for a record with no program.
    programMark(name, size = 'size-5', say = '') {
      const p = this.progs[name], src = p ? window.Programs?.iconSrc(p) : '';
      if (!name) return `<span class="${size} flex-none"></span>`;
      const tip = say || p?.label || name;
      const glyph = src ? `<img src="${esc(src)}" alt="" class="block ${size}">`
        : `<i class="ph ${p?.icon || 'ph-folders'} text-lg text-base-content/50"></i>`;
      return `<span class="relative inline-flex ${size} flex-none items-center justify-center" data-title-tip="${esc(tip)}" aria-label="${esc(tip)}">${glyph}</span>`;
    },
    // One heading a group: sticky at the outer level; indented one step and
    // lighter at the inner, with its rows indented beneath it; flat, no
    // heading. Each row carries its program's mark, so a row's program reads
    // without a program heading.
    // A status heading is also the toggle that collapses its group: a caret
    // before its mark, its count kept, its rows left undrawn while shut.
    listHtml() {
      const head = (g, inner) => {
        const tog = g.key === 'status', shut = this.isShut(g);
        const say = (shut ? 'Show the ' : 'Hide the ') + markOf(g.value).label.toLowerCase() + ' records';
        return `<div data-group-head="${esc(g.key)}" data-group-value="${esc(g.value)}" data-group-level="${inner ? 1 : 0}" data-part="group" class="${window.ListFacets.HEAD[inner ? 1 : 0]}${tog ? ' cursor-pointer select-none' : ''}"`
          + (tog ? ` data-group-toggle="${esc(g.value)}" role="button" tabindex="0" aria-expanded="${!shut}" data-title-tip="${esc(say)}"` : '') + '>'
          + (tog ? `<i class="ph ph-caret-right text-xs text-base-content/50 transition-transform${shut ? '' : ' rotate-90'}" aria-hidden="true"></i>` : '')
          + this.groupLabel(g.key, g.value) + `<span class="font-mono tabular-nums opacity-60" data-part="meta">${g.rows.length}</span></div>`;
      };
      const body = (g, inner) => (this.isShut(g) ? '' : g.rows.map((r) => this.rowHtml(r, inner)).join(''));
      return this.groups.map((g) => (g.key ? head(g, false) : '')
        + (this.isShut(g) ? '' : g.groups ? g.groups.map((h) => head(h, true) + body(h, true)).join('') : body(g, false))).join('');
    },
    // A group's mark and name, by its facet: a status's icon, a program's
    // mark, a subject's icon.
    groupLabel(key, v) {
      const none = v === window.ListFacets?.NONE;
      if (key === 'status') { const m = markOf(none ? '' : v); return `<i class="ph ${m.icon} ${m.cls} text-base" aria-hidden="true"></i>${esc(m.label)}`; }
      if (key === 'program') return this.programMark(none ? '' : v, 'size-4') + esc(none ? 'No program' : this.progs[v]?.label || v);
      if (key === 'subject') {
        const sj = none ? null : window.InquiryRecords?.subject(v);
        return `<i class="ph ${this.subjectIcon(sj)} text-base" aria-hidden="true"></i>` + esc(none ? 'No subject' : sj?.label || v);
      }
      return esc(v);
    },
    subjectIcon(sj) { return sj?.kind === 'view' ? 'ph-app-window' : sj?.kind === 'page' ? 'ph-file-html' : ''; },
    // A record's subject as flair: the view's or page's icon and short name.
    subjectFlair(r) {
      const sj = window.InquiryRecords?.subject(r.subject);
      if (!sj) return '';
      const tip = (sj.kind === 'view' ? 'About the ' + sj.target + ' view' : 'About ' + sj.target);
      return `<span class="flex min-w-0 items-center gap-0.5 truncate text-sm text-base-content/60" data-prop="subject" data-subject="${esc(r.subject)}" data-title-tip="${esc(tip)}">`
        + `<i class="ph ${this.subjectIcon(sj)}" aria-hidden="true"></i><span class="truncate">${esc(sj.label)}</span></span>`;
    },
    // Three lines: the program's mark and the record's short name with, at the
    // right, the date of its latest action, which the list is sorted by; its
    // title; then its flair (its questions, its open calls, its subject, the
    // connected sessions), whose line stands from the first draw, since the
    // sessions arrive after the rows. A closed or dropped record dims
    // its mark and name.
    rowHtml(r, nested = false) {
      const done = r.status === 'closed' || r.status === 'dropped';
      // Grouped by program, the row leaves off its program mark.
      const byProg = this.by.includes('program');
      const mark = byProg ? '' : `<span data-prop="program" class="flex flex-none${done ? ' opacity-40 grayscale' : ''}">${this.programMark(r.program, 'size-5')}</span>`;
      const who = this.sessionMarks(r);
      const said = this.callsSaid(r);
      const calls = said ? this.flairHtml('calls', 'ph-scales', said.count, said.tip, true) : '';
      const inset = byProg ? '' : 'pl-[1.875rem] ';
      const flair = this.questionDots(r) + calls + (this.by.includes('subject') ? '' : this.subjectFlair(r)) + who;
      return `<div data-inq="${esc(r.id)}" tabindex="-1" data-part="item" data-props="row"`
        + ` class="cursor-pointer border-b border-base-200 ${nested ? 'pl-7 pr-3' : 'px-3'} py-1.5 hover:bg-base-200/60 aria-selected:bg-primary/10 [content-visibility:auto] [contain-intrinsic-size:auto_6rem]">`
        + `<div class="flex items-center gap-2.5">${mark}`
        + `<span class="min-w-0 flex-1 truncate text-base font-medium${done ? ' text-base-content/50' : ''}" data-part="title" data-prop="name">${esc(r.name)}</span>`
        + `${this.actedHtml(r)}${this.pageLink(r)}</div>`
        + `<div class="mt-0.5 line-clamp-2 ${inset}text-sm leading-snug text-base-content/60" data-part="summary" data-prop="title">${esc(this.summaryOf(r))}</div>`
        + `<div class="mt-0.5 flex min-h-6 min-w-0 items-center gap-2.5 ${inset}" data-part="flair">${flair}</div></div>`;
    },
    // The title under the row's name, less that name where the title opens on it.
    summaryOf(r) {
      const own = (r.name || '') + ':', t = r.title || '';
      return t.toLowerCase().startsWith(own.toLowerCase()) && t.slice(own.length).trim() || t;
    },
    // The record's own page (pages/inquiry.html), from its row and its card.
    // A tap on it also picks the row, so the list keeps its place. On a card it
    // is named as the record's other ways out are (inquiry-brief.js).
    pageHref(r) { return window.RepoAddress.page('inquiry.html', '#id=' + encodeURIComponent(r.id)); },
    pageLink(r, card = false) {
      const tip = 'Inquiry page';
      return `<a href="${esc(this.pageHref(r))}" target="_blank" rel="noopener" data-inquiry-page="${esc(r.id)}"`
        + ` class="inline-flex flex-none cursor-pointer items-center gap-1 hover:text-primary${card ? ' @max-3xl:h-10 @max-3xl:px-2' : ' -m-2.5 p-2.5 text-base-content/50'}"`
        + ` data-title-tip="${esc(tip)}" aria-label="${esc(tip)}"><i class="ph ph-compass ${card ? 'text-lg' : 'text-base'}" aria-hidden="true"></i>${card ? `<span class="text-sm @3xl:hidden @5xl:inline">${esc(tip)}</span>` : ''}</a>`;
    },
    // The date of the record's latest action, the one byAction sorts by, as
    // the estate's session rows write a date (9/08). When it opened and how
    // long it has run are on its card.
    actedHtml(r) {
      const on = window.InquiryRecords.acted(r), d = /^(\d{4})-(\d{2})-(\d{2})/.exec(on);
      return d ? `<span class="flex-none font-mono text-xs tabular-nums text-base-content/60" data-prop="latest" data-title-tip="${esc('Latest action ' + d[0])}">${+d[2]}/${d[3]}</span>` : '';
    },

    // ── The cards ─────────────────────────────────────────────────────────
    mount() {
      this._swiper = window.linkedSwiper.attach({
        root: this.el('root'), list: this.el('list'), detail: this.el('card'), key: 'inq',
        ids: () => this.ids, sel: () => this.sel,
        noun: 'inquiry', dragSplitter: 'inquiries-list', listMax: 'max-h-[36dvh]', slim: true, keepDrawn: true, preload: 0,
        slidePad: 'px-3.5 pt-2 pb-3 max-sm:px-1.5',
        head: ({ i, n, tight }) => this.headHtml(this.ids[i], i, n, tight),
        body: (id, el) => { this.fill(id, el); },
        release: (i, el) => { el.replaceChildren(); },
        empty: '<p class="py-12 text-center text-base text-base-content/60">No record matches.</p>',
        onPick: (id) => {
          this.sel = this._asked = id;
          window.__app?.setInquiriesItem?.(id);
        },
      });
    },
    headHtml(id, i, n, tight) {
      const r = this.rowOf(id), m = markOf(r?.status);
      return `<i class="ph ${m.icon} ${m.cls} mr-2 flex-none text-lg" data-prop="status" role="img" aria-label="${esc(m.label)}" data-title-tip="${esc(m.label)}"></i>`
        + window.linkedSwiper.head({ title: r?.title || id }, i, n, 'inquiry', { tight, slim: true, prop: 'title' });
    },
    // A card is the record's inquiry page (alpineComponents/inquiry-brief.js),
    // mounted on the text this view already read, under the Calls panel. The
    // page's Record panel renders the Markdown through the app's reader, so each
    // heading keeps its pencil and copy; the page's head has a copy of the
    // whole record.
    fill(id, el) {
      const r = this.rowOf(id);
      el.replaceChildren();
      if (!r) return;
      // The Calls panel, drawn again in place once its closed calls are read.
      const calls = document.createElement('div');
      calls.dataset.callsFor = id;
      calls.className = 'mb-2 max-sm:px-[10px]';
      calls.innerHTML = calls.__calls = this.callsPanel(r);
      calls.hidden = !calls.__calls;
      this.loadClosed(r);
      const slot = document.createElement('div');
      slot.className = 'flex min-w-0 flex-col';
      slot.__inquiryOpts = { ...this.briefOpts(r), titled: true };
      slot.setAttribute('x-data', 'inquiryBrief($el.__inquiryOpts)');
      // Everything the card holds sits in one box, its listeners with it, so
      // the strip can move a drawn card to a new strip whole (keepDrawn).
      const box = document.createElement('div');
      box.className = 'contents';
      box.append(calls, slot);
      el.append(box);
      window.Alpine.initTree(slot);
      // A link to a sibling record, as a file or as its inquiry page, opens
      // its card here, ahead of the reader's own handler, which would open
      // the file in the renderer.
      box.addEventListener('click', (ev) => {
        const a = ev.target instanceof Element ? ev.target.closest('a[href]') : null;
        if (!a || ev.metaKey || ev.ctrlKey || ev.shiftKey || a.dataset.inquiryPage) return;
        const R = window.InquiryRecords, href = a.getAttribute('href') || '';
        const page = /pages\/inquiry\.html#id=([\w-]+)$/.exec(href);
        const raw = a.dataset.repoPath || (/^[\w.-]+\.(?:md|json)$/.test(href) ? R.DIR + '/' + href : '');
        const sib = page ? page[1] : R.siblingId(raw);
        if (!sib || sib === id || !this.rowOf(sib)) return;
        ev.preventDefault(); ev.stopPropagation();
        if (this.openFor(sib)) { this.sel = this._asked = sib; this.redraw(); window.__app?.setInquiriesItem?.(sib); return; }
        this._swiper?.pick(sib, 'follow');
      }, true);
    },
    briefHead(r) { return [this.callBadge(r, true), this.subjectFlair(r)].filter(Boolean).join(''); },
    // What a card hands inquiryBrief: the text this view
    // already read, the head's extra facts, and the app's reader for the
    // Record panel.
    briefOpts(r) {
      return {
        id: r.id, text: TEXT.get(r.id), repo: this.registry(), ref: 'main', path: r.file, inView: true,
        shared: { textOf: (id) => TEXT.get(id), callOf: (id) => CALLS.get(id) },
        headHtml: this.briefHead(r),
        tailHtml: this.pageLink(r, true), acted: window.InquiryRecords.acted(r),
        reader: (box, text) => this.readRecord(box, r, text),
        mark: (name, tip) => (this.progs[name] ? this.programMark(name, 'size-5', tip) : ''),
      };
    },
    // The Record panel of a card: the app's shared reader. On a phone the
    // record runs the card's width (`flush`, the viewer's 10px Markdown
    // inset) without the viewer's frame.
    readRecord(box, r, text) {
      const view = document.createElement('div');
      view.className = 'min-w-0 max-sm:[&>.border]:rounded-none max-sm:[&>.border]:border-0';
      view.setAttribute('x-data', "viewer({ bindStore: false, identify: false, flush: true, defaultMode: (f) => window.ViewRegistry.READ_MODE(f) })");
      box.replaceChildren(view);
      window.Alpine.initTree(view);
      queueMicrotask(() => {
        if (view.isConnected) view.__viewer?.show(r.file, text || '', { repo: this.registry(), ref: 'main' });
      });
    },
  })));
})();
