// lists-view.js: the Lists view (?view=lists), every list one at a time
// behind a row of tabs: To-do, Jot, Pin, Snag, Ping, Note, and the lists made
// here (kits/lists.js owns their file shape).
//
// Its own component since 2026-12-10, the pilot of the inquiry
// one-view-per-file-exc9kl: until then it was one of the five routes
// estate.js rendered from a single shared `this`. estate.js mounts it on the
// first visit to the view and keeps it, as it mounts Inquiries and Tasks.
//
// What it shares with the estate is read, not held: the registry's name and
// the token from the shell (window.__app), the open list from the shell's
// listsTab, and the notes store through kits/notes.js, whose notes:changed
// event keeps this copy and the estate's (the findings beside Repos,
// Branches and Sessions rows) in step. Nothing here reads estate state.
document.addEventListener('alpine:init', function() {

  // Mark files already asked for (markFor), and satelliteParentOf's memo,
  // kept off the reactive object for the reasons estate.js gives for its own.
  const MARKS_ASKED = new Set();
  let SAT_MEMO = null;
  // Work started on a timer, and each list's read on arrival or return, run
  // as a job (gh-boot.js, the job ledger) so the Traffic pane can name it;
  // bare where the ledger is absent.
  const asJob = (name, cause, fn) => window.__job ? window.__job(name, { cause }, fn) : fn();
  // One card of a Lists tab drawn as a list and detail, as an element. The
  // kit hands over an empty slide and the card is Alpine markup that reads
  // `cardId`, so a form inside it binds to the component as it would in the
  // template. The id goes in through the DOM, never through an HTML string.
  // `all` is the card's own switch for a row of links it shows only the
  // first of, and `deck` says the card is the full-screen takeover's, not the
  // strip's (see listTakeover).
  const listCard = (id, markup, deck = false) => {
    const host = document.createElement('div');
    host.setAttribute('x-data', '{ cardId: ' + JSON.stringify(String(id)) + ', all: false, deck: ' + !!deck + ' }');
    // A column as tall as its slide, so a card that ends in a footer (a note
    // box) can hold it at the slide's lower edge when its content is short.
    host.className = 'flex flex-1 flex-col' + (deck ? ' group is-deck' : '');
    host.innerHTML = markup;
    return host;
  };
  // An element drawn outside the component's own tree, as the takeover is
  // (it hangs off the body), with the scope the component's markup has at
  // `from`: what x-teleport does for the node it moves. `cls` is for a
  // wrapper that must not stand between the element and the row laying it
  // out.
  const scopedLike = (from, el, cls = '') => {
    const wrap = document.createElement('div');
    if (cls) wrap.className = cls;
    Alpine.addScopeToNode(wrap, {}, from);
    wrap.append(el);
    return wrap;
  };

  Alpine.data('listsView', function() {
    // The Note tab's two memos, kept the same way: the threads under the
    // about filter, which the tab's count, its chips and its list each read,
    // and every finding by the id of the note that carries it.
    let threadsMemo = null, foldMemo = null;
    // The Lists view's list-and-detail tabs, by tab: the element holding the
    // strip, the linked-swiper handle, the ids it was last mounted with, and
    // whether the tab has been left since. In the closure because the handle
    // holds DOM and nothing renders from it (see listMount). listWaits is the
    // frames left to a root that had no box when its strip was asked for.
    const listDetails = {}, listWaits = {};
    // The note whose reply form the reader has just opened: see replyReady.
    let replyOpened = null;

    // The personal lists live under lists/ in the registry: authored
    // content written through this UI, kept out of state/ (derived caches).
    // Each file is named for its list; kits/lists.js (BUILT_IN) holds the
    // names they had until 2026-10-19 and reads a list there until it moves.
    const TODO_PATH = 'lists/to-do.json';
    const JOT_PATH = 'lists/jot.json';
    const PIN_PATH = 'lists/pin.json';
    const SNAG_PATH = 'lists/snag.json';
    const NOTES_PATH = 'notes/notes.jsonl';
    // Ping shows this many of the latest questions put to Gemini.
    const PING_SHOW = 10;
    // A read that feeds a write must not come out of the browser's 60-second
    // HTTP cache, or a gesture writes back a copy older than the file and
    // drops whatever landed in the meantime, including this pane's own last
    // write. GH.FRESH is the opt-out, and the fallback keeps a stubbed GH
    // working in tests.
    const FRESH = () => (window.GH && window.GH.FRESH) || { cache: 'no-store' };
    // Clip an item's text for a commit subject line.
    const clip = (s, n = 60) => s.length > n ? s.slice(0, n - 1) + '…' : s;
    // A change to one list item, found by id, so the one function applies to
    // the pane's copy and to the fresh read the write is made against. `edit`
    // gets a copy of the item and returns it.
    const editItem = (id, edit) => (items) => items.map(x => x.id === id ? edit({ ...x }) : x);
    // An undo puts back the one item it is about, as it was before the
    // gesture, after the item that preceded it then. Restoring the whole list
    // the gesture saw would also revert whatever landed in between.
    const restoreItem = (before, id) => (items) => {
      const at = before.findIndex(x => x.id === id);
      if (at < 0) return items;
      if (items.some(x => x.id === id)) return items.map(x => x.id === id ? before[at] : x);
      const prev = at > 0 ? items.findIndex(x => x.id === before[at - 1].id) : -1;
      const i = prev >= 0 ? prev + 1 : Math.min(at, items.length);
      return [...items.slice(0, i), before[at], ...items.slice(i)];
    };

    // ── A jot's kind ──────────────────────────────────────────────────────
    // Open, not enumerated, and the estate has already answered this question
    // twice in opposite directions. links/board.json's `kind` is a closed set
    // of four because the RENDERER switches on it, so the code has to exhaust
    // the cases. A pin's `group` is free text because it only groups,
    // and pinGroups derives the set from the items themselves. A jot's kind is
    // the second sort: every jot renders the same way, and the only thing that
    // acts on the kind is the drain, which reads the text anyway. So nothing
    // declares the set; it grows from use and a kind nobody uses again leaves
    // with its last jot.
    //
    // The one discipline an open vocabulary does need is a normal form, or
    // `Snag`, `snag ` and `Doc Failure` become three kinds and the derived chip
    // row stops converging on anything.
    const KIND = (s) => String(s || '').trim().toLowerCase()
      .replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '').slice(0, 24);
    // The kinds offered before any jot carries one. Exactly one, because a kind
    // earns its chip by naming a DESTINATION the text cannot imply, and snag
    // names the Snag list (lists/snag.json, docs/SNAGS.md before 2026-10-20).
    // A topic ("ui",
    // "budget") is already in the text and grep finds it. Every jot in the pile
    // when this shipped was the same thing, an idea for this app, which is the
    // pile's default and so needs no name at all.
    const JOT_KIND_SEED = ['snag'];

    // The Lists view's built-in tabs, in the order the row draws them, each
    // keyed as &tab= addresses it. Ping and Note are stores of their own; the
    // other four are the lists kit's built-in files.
    const LIST_TABS = ['to-do', 'jot', 'pin', 'snag', 'ping', 'note'];

    // A to-do's due date: a plain YYYY-MM-DD, read in whole LOCAL calendar
    // days, so "today" means today's date and not the next twenty-four hours.
    // `now` is a parameter rather than a call to Date inside, so the bands are
    // testable without pinning a clock.
    //
    // Why a date at all, beside the urgent flag: the flag has no expiry, so it
    // decays into noise once a busy week has flagged everything, and clearing
    // it is a chore nobody does. A date arrives on its own and stops mattering
    // on its own. The two are independent and both route to one signal, `isHot`
    // below, because the rail answers one question: does this need me now.
    const DUE = {
      days(due, now = new Date()) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(due || ''));
        if (!m) return null;
        const then = new Date(+m[1], +m[2] - 1, +m[3]);
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        return Math.round((then - today) / 86400000);
      },
      // Only late and today turn a row hot. `soon` colors its own chip and
      // stays put: a list that shouts three days early is a list that is being
      // ignored by the day it matters.
      state(due, now) {
        const n = DUE.days(due, now);
        if (n === null) return '';
        return n < 0 ? 'late' : n === 0 ? 'today' : n <= 3 ? 'soon' : 'later';
      },
      // Relative up to a week out, where "4d" is easier to act on than a date,
      // then the date itself, where the count of days has stopped meaning
      // anything. The past side never abbreviates to a date: how late a thing
      // is IS the fact.
      label(due, now) {
        const n = DUE.days(due, now);
        if (n === null) return '';
        if (n < 0) return -n + 'd late';
        if (n === 0) return 'today';
        if (n === 1) return 'tomorrow';
        if (n <= 6) return n + 'd';
        const [y, mo, d] = String(due).split('-').map(Number);
        return new Date(y, mo - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      },
    };


    // ── A list and its detail: the Snag and Note tabs ───────────────────────
    // Each is a list of compact rows over a strip of one card per row, beside
    // it in a wide pane: kits/linked-swiper.js (html-style rule 11), mounted
    // by listMount. The kit fills a card by handing over an empty slide, and
    // these cards are Alpine markup (listCard above) that finds its item by
    // `cardId`, so a card redraws when its item is written and its forms bind
    // as they would in the template.
    //
    // A row of either list, and the pill a card links out with. Whole class
    // strings, so the stylesheet sees each one.
    const detailRow = 'flex cursor-pointer flex-col gap-0.5 border-b border-base-200 px-3 py-2 hover:bg-base-200/60 aria-selected:bg-primary/10';
    // A row's one meta line: what it belongs to on the left, cut short when
    // the row is narrow, then its facts, each in a slot of its own width so
    // it sits at the same place on every row, the age last.
    const rowMeta = 'flex items-center gap-x-1.5 text-sm text-base-content/60';
    const rowCount = 'flex w-8 shrink-0 items-center justify-end gap-0.5 tabular-nums';
    const rowAge = 'w-9 shrink-0 text-right tabular-nums';
    // A card's links: one row that scrolls sideways, as a filter's pills do.
    const pillStrip = 'flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';
    const linkPill = 'flex max-w-full shrink-0 items-center gap-1 rounded-md bg-base-200/70 px-2 py-0.5 font-mono text-sm text-base-content/70 hover:text-primary';
    // A snag card's lead: its statement over its pills, tinted. In the strip it
    // is a band from edge to edge under the head row, so its margins undo the
    // slide's padding (listDetail's `pad` for a snag); in a takeover, whose
    // padding is the deck's own, it is a box. Its pills are white on the tint.
    const snagLead = '-mx-3.5 -mt-2 -mb-1 flex flex-col gap-1.5 border-b border-base-200 bg-base-200/50 px-3.5 py-1.5'
      + ' group-[.is-deck]:mx-0 group-[.is-deck]:my-0 group-[.is-deck]:gap-2 group-[.is-deck]:rounded-lg group-[.is-deck]:border group-[.is-deck]:px-4 group-[.is-deck]:py-3';
    const leadKey = 'inline-flex shrink-0 items-center gap-1.5 rounded-full border border-base-300 bg-base-100 px-2.5 py-0.5 text-sm text-base-content';
    const leadLink = 'flex max-w-full shrink-0 items-center gap-1 rounded-md border border-base-300 bg-base-100 px-2 py-0.5 font-mono text-sm text-base-content/70 hover:text-primary';
    // What a card is read for (a snag's title and entry, a note's text, a
    // finding's sentences): the list-and-detail's working size in the strip,
    // and a deck's reading size in the takeover (html-style rule 6), whose
    // card is marked `is-deck` (listCard).
    const cardText = 'text-base group-[.is-deck]:text-xl group-[.is-deck]:leading-8';
    // An icon control of a card: quiet at rest where a pointer hovers, and on
    // a touch screen a 40px target in a tone a thumb can find.
    const iconButton = 'flex shrink-0 items-center justify-center gap-0.5 rounded-md p-2 transition-colors [@media(hover:none)]:min-h-10 [@media(hover:none)]:min-w-10 [@media(hover:none)]:text-lg';
    const quiet = 'text-base-content/40 [@media(hover:none)]:text-base-content/60';
    // A row's verbs behind one menu at its end, so the row's width goes to its
    // text (To-do, Jot). `items` is the menu's rows: menuItem(), or an <li> of
    // the host's own, which sets `menu = false` to close it. The list scrolls,
    // so a menu opened low in the window opens upward: `up` is read from where
    // the button is when it is tapped.
    const menuItem = (label, icon, click, cls = '') => `
                                <li><button type="button" role="menuitem" aria-label="${label}"${cls ? ` class="${cls}"` : ''} @click="menu = false; ${click}"><i class="ph ${icon}"></i>${label}</button></li>`;
    const rowMenu = (items, show = 'true') => `
                          <div class="relative flex-none" x-show="${show}" x-data="{ menu: false, up: false }" @click.outside="menu = false" data-part="actions">
                            <button type="button" @click="up = $el.getBoundingClientRect().bottom + 260 > window.innerHeight; menu = !menu"
                                    class="${iconButton} -my-2 text-base-content hover:text-primary"
                                    data-title-tip="More" aria-label="More" :aria-expanded="menu"><i class="ph-bold ph-dots-three-vertical"></i></button>
                            <template x-if="menu">
                              <ul role="menu" class="menu absolute right-0 z-30 w-60 rounded-box border border-base-300 bg-base-100 p-1 text-base shadow-lg"
                                  :class="up ? 'bottom-full mb-1' : 'top-full mt-1'">${items}
                              </ul>
                            </template>
                          </div>`;
    // A list and strip whose cards are open full screen go out of sight.
    // Docked, the takeover sits beside the
    // list, which stays in use (kits/swipe-deck.js writes data-deck-pane).
    const underDeck = '[:root:not([data-deck-pane=dock])_&]:invisible';

    // One note as a row: its text at the card's full width, then one line
    // under it: who wrote it and on what day (the time behind the day), the
    // passage it quotes, and at the line's end its reply control, whose form
    // opens beneath. How long ago is the list row's to say. Reads `n`, a
    // note with a depth, from the surrounding scope, as branchRowBody reads
    // `row`. A snag's card draws the notes left on the snag with it.
    // A post's or a reply's byline (kits/board.js signer): the author's
    // mark, the name linked to the author's session page where there is
    // one, what kind of author it is, and when. `s` is the signer.
    const boardSig = (box, glyph) => `<div class="flex min-w-0 items-center gap-1.5 text-sm">
                <span class="${box} shrink-0 flex items-center justify-center overflow-hidden rounded-full" :class="boardMark(s) ? 'bg-base-200' : 'bg-primary/15'" aria-hidden="true">
                  <img x-show="boardMark(s)" :src="boardMark(s)" alt="" class="${box}">
                  <i x-show="!boardMark(s)" class="ph-fill ${glyph} text-primary/70" :class="s.kind === 'owner' ? 'ph-user' : s.kind === 'agent' ? 'ph-robot' : 'ph-terminal-window'"></i></span>
                <a x-show="s.href" :href="s.href" target="_blank" rel="noopener" class="font-semibold text-base-content/80 hover:underline truncate min-w-0" x-text="s.name"></a>
                <span x-show="!s.href" class="font-semibold text-base-content/80 truncate min-w-0" x-text="s.name"></span>
                <span x-show="s.kindLabel" class="shrink-0 text-base-content/50" x-text="'· ' + s.kindLabel"></span>
                <span class="shrink-0 tabular-nums text-base-content/50" :data-title-tip="s.at" x-text="'· ' + (agoShort(s.at) || (s.at || '').slice(0, 10))"></span></div>`;

    const noteRow = () => `
                <div class="flex flex-col py-1.5" :class="n.depth ? 'border-l-2 border-base-300 pl-2.5' : ''"
                     :style="'margin-left:' + Math.max(0, Math.min(n.depth, 4) - 1) + 'rem'">
                  <span class="${cardText} whitespace-pre-wrap break-words" x-text="n.text" data-part="body"></span>
                  <div class="mt-1 flex items-center gap-2">
                    <div class="flex min-w-0 flex-1 items-center gap-2 text-sm text-base-content/60" data-part="meta">
                      <span class="font-mono truncate min-w-0" x-text="n.author"></span>
                      <span class="shrink-0 tabular-nums" :data-title-tip="n.at" x-text="(n.at || '').slice(0, 10)"></span>
                      <span x-show="n.anchor" class="truncate italic min-w-0" x-text="n.anchor && '“' + n.anchor.exact + '”'"></span>
                    </div>
                    <button type="button" @click="startReply(n)"
                            class="${iconButton} ${quiet} -my-2 -mr-1 hover:text-primary"
                            data-title-tip="Reply" aria-label="Reply" data-part="actions"><i class="ph ph-arrow-bend-up-left"></i></button>
                  </div>
                  <template x-if="replyTo === n.id && formHere(deck)">
                    <form @submit.prevent="addReply(n)" class="flex gap-2 mt-1.5">
                      <input x-model="replyDrafts[n.id]" x-init="replyReady(n, $el)" placeholder="Reply…" autocomplete="off"
                             @keydown.escape.prevent.stop="replyTo = null" @keydown.left.stop @keydown.right.stop
                             class="input input-bordered input-sm text-base flex-1 min-w-0">
                      <button type="submit" class="btn btn-primary btn-sm shrink-0" :disabled="!replyText(n)" aria-label="Send the reply">
                        <i class="ph ph-arrow-bend-up-left"></i></button>
                    </form>
                  </template>
                </div>`;

    // A snag's card: its title, the files holding the fix as link pills, its
    // id in full (the name a citation uses), the repo and the dates it bit,
    // the entry, the notes left on it, and under them, there whether or not
    // it has any, the box a note about it is written in (addSnagNote). The
    // title and the entry give way to the edit form, which is the form the
    // row had. What acts on the snag rides the card's head row, behind its
    // menu (snagMenu).
    const snagCard = () => `
              <template x-for="it in snagFor(cardId)" :key="it.id">
                <div class="flex flex-1 flex-col gap-2.5">
                  <!-- The lead: the statement, then one row holding the key to
                       the row's flair, each icon with its word, and the files the
                       snag names. While the statement is edited the row stays. -->
                  <div x-show="!(editId === it.id && formHere(deck)) || (it.targets || []).length || snagFlair(it).length"
                       class="${snagLead}" data-lead>
                    <template x-if="!(editId === it.id && formHere(deck))">
                      <h3 class="${cardText} leading-snug break-words" x-text="it.text" data-part="title"></h3>
                    </template>
                    <div x-show="(it.targets || []).length || snagFlair(it).length" class="${pillStrip}" data-part="links">
                      <template x-for="f in snagFlair(it)" :key="f.facet">
                        <span class="${leadKey}" :data-title-tip="f.tip" data-key><i class="ph text-base" :class="f.icon"></i><span x-text="f.label"></span></span>
                      </template>
                      <template x-for="t in it.targets || []" :key="t">
                        <button type="button" @click="openPin({ target: t })" class="${leadLink}"
                                :data-title-tip="'Open ' + t">
                          <i class="ph ph-file-text shrink-0"></i><span class="truncate" x-text="t.split(':').pop()"></span></button>
                      </template>
                    </div>
                  </div>
                  <template x-if="editId === it.id && formHere(deck)">
                    <div class="flex flex-col gap-1" @click.outside="outsideArmed && commitSnagEdit(it)">
                      <div class="flex items-start gap-1">
                        <textarea x-model="editDraft" rows="1"
                                  x-init="$el.focus({ preventScroll: true }); $nextTick(() => grow($el))" @input="grow($el)"
                                  @keydown.enter.prevent="commitSnagEdit(it)"
                                  @keydown.escape.prevent.stop="cancelEdit()" @keydown.left.stop @keydown.right.stop
                                  class="textarea textarea-bordered textarea-sm text-base flex-1 min-w-0 resize-none overflow-hidden leading-snug py-1 min-h-0"></textarea>
                        <button type="button" @click="commitSnagEdit(it)" data-title-tip="Save" aria-label="Save"
                                class="${iconButton} ${quiet} -my-2 -mx-0.5 hover:text-primary">
                          <i class="ph ph-check"></i></button>
                        <button type="button" @click="cancelEdit()" data-title-tip="Discard" aria-label="Discard"
                                class="${iconButton} ${quiet} -my-2 -mx-0.5 hover:text-error">
                          <i class="ph ph-x"></i></button>
                      </div>
                      <textarea x-model="editNote" rows="3" placeholder="What happened, why it was invisible, and the corrected move"
                                x-init="$nextTick(() => grow($el))" @input="grow($el)"
                                @keydown.escape.prevent.stop="cancelEdit()" @keydown.left.stop @keydown.right.stop
                                class="textarea textarea-bordered textarea-sm text-base w-full resize-none overflow-hidden leading-snug py-1 min-h-0"></textarea>
                    </div>
                  </template>
                  <div class="hidden flex-wrap items-baseline gap-x-2.5 gap-y-0.5 font-mono text-sm text-base-content/60 group-[.is-deck]:flex" data-part="meta">
                    <span class="min-w-0 break-all" x-text="it.id"></span>
                    <span x-show="it.repo && snagRepos.length > 1" x-text="repoShort(it.repo)"></span>
                    <span x-text="'Bit ' + snagSeenLabel(it)"></span>
                  </div>
                  <div x-show="it.note && !(editId === it.id && formHere(deck))" class="${cardText} leading-normal break-words"
                       x-html="noteHtml(it.note)" data-part="body"></div>
                  <div x-show="itemNotes(SNAG_PATH, it).length" class="flex flex-col border-t border-base-200 pt-1.5">
                    <template x-for="n in itemNotes(SNAG_PATH, it)" :key="n.id">${noteRow()}</template>
                  </div>
                  <!-- The card's footer: at its lower edge under short content
                       (mt-auto), and held there while long content scrolls
                       (sticky), so it is in one place on every card. pr-16
                       is the FAB's corner, which would cover the send. -->
                  <form @submit.prevent="addSnagNote(it, $event.target)"
                        class="sticky bottom-0 z-10 mt-auto flex gap-2 border-t border-base-200 bg-base-100 py-2 pr-16">
                    <input x-model="snagNoteDrafts[it.id]" placeholder="Note…" autocomplete="off" aria-label="A note about this snag"
                           @keydown.escape.prevent.stop="$el.blur()" @keydown.left.stop @keydown.right.stop
                           class="input input-bordered input-sm text-base flex-1 min-w-0">
                    <button type="submit" class="btn btn-primary btn-sm shrink-0" :disabled="!snagNoteText(it) || !!snagNoteBusy"
                            aria-label="Save the note"><i class="ph ph-paper-plane-tilt"></i></button>
                  </form>
                </div>
              </template>`;

    // What acts on the snag in view, in the card's head row so it stays put
    // while the card scrolls: Edit and Delete. Its notes are in the card,
    // with the box that writes one. In the strip it reads `cardId` as the
    // card does, never the picked id: the kit repaints the head row on a
    // pick, and a loop that followed the pick would redraw inside the row
    // just removed. The takeover's row under its header is drawn once and
    // does follow the pick (`of`).
    // What acts on a snag sits behind one menu at the end of its head row:
    // Edit and Delete. A follow-up on a snag is a note, written in the box at
    // the foot of its card. The list is in the page only while open, so the
    // head row reads as the snag's name and the counter. The button steps
    // aside while the snag is edited, still taking its room.
    const snagMenu = (of = 'cardId') => `
              <template x-for="it in snagFor(${of})" :key="it.id">
                <div class="relative -ml-4 flex-none" :class="editId === it.id && 'invisible'" data-part="actions"
                     x-data="{ menu: false }" @click.outside="menu = false">
                  <button type="button" @click="menu = !menu" class="${iconButton} -my-2.5 text-base-content hover:text-primary"
                          data-title-tip="More" aria-label="More" :aria-expanded="menu"><i class="ph-bold ph-dots-three-vertical"></i></button>
                  <template x-if="menu">
                    <ul role="menu" class="menu absolute right-0 top-full z-30 mt-1 w-60 rounded-box border border-base-300 bg-base-100 p-1 text-base shadow-lg">
                      <li><button type="button" role="menuitem" aria-label="Edit" @click="menu = false; startSnagEdit(it)"><i class="ph ph-pencil-simple"></i>Edit</button></li>
                      <li><button type="button" role="menuitem" aria-label="Delete" class="text-error" @click="menu = false; deleteSnag(it)"><i class="ph ph-trash"></i>Delete</button></li>
                    </ul>
                  </template>
                </div>
              </template>`;

    // A jot's card: its kind, where it has one, as a pill in the tinted lead;
    // its text in full; the notes left on it; and the box that writes one,
    // held at the card's foot. Edited in place, as a snag is.
    const jotCard = () => `
              <template x-for="it in jotFor(cardId)" :key="it.id">
                <div class="flex flex-1 flex-col gap-2.5">
                  <div x-show="it.kind && !(editId === it.id && formHere(deck))" class="${snagLead}" data-lead>
                    <div class="${pillStrip}" data-part="links">
                      <span class="${leadKey} font-mono" x-text="it.kind" data-key
                            :data-title-tip="jotKindTip().text" :data-title-tip-lead="jotKindTip().lead" :data-title-tip-lead-icon="jotKindTip().icon"></span>
                    </div>
                  </div>
                  <template x-if="!(editId === it.id && formHere(deck))">
                    <div class="${cardText} leading-normal break-words whitespace-pre-line" x-text="it.text" data-part="body"></div>
                  </template>
                  <template x-if="editId === it.id && formHere(deck)">
                    <div class="flex flex-col gap-1" @click.outside="outsideArmed && commitJotEdit(it)">
                      <div class="flex items-start gap-1">
                        <input x-model="editNote" placeholder="kind" aria-label="Kind"
                               autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off"
                               @keydown.enter.prevent="commitJotEdit(it)"
                               @keydown.escape.prevent.stop="cancelEdit()" @keydown.left.stop @keydown.right.stop
                               class="input input-bordered input-sm w-28 shrink-0 font-mono text-base">
                        <span class="flex-1"></span>
                        <button type="button" @click="commitJotEdit(it)" data-title-tip="Save" aria-label="Save"
                                class="${iconButton} ${quiet} -my-2 -mx-0.5 hover:text-primary">
                          <i class="ph ph-check"></i></button>
                        <button type="button" @click="cancelEdit()" data-title-tip="Discard" aria-label="Discard"
                                class="${iconButton} ${quiet} -my-2 -mx-0.5 hover:text-error">
                          <i class="ph ph-x"></i></button>
                      </div>
                      <textarea x-model="editDraft" rows="2"
                                x-init="$el.focus({ preventScroll: true }); $nextTick(() => grow($el))" @input="grow($el)"
                                @keydown.escape.prevent.stop="cancelEdit()" @keydown.left.stop @keydown.right.stop
                                class="textarea textarea-bordered textarea-sm text-base w-full resize-none overflow-hidden leading-snug py-1 min-h-0"></textarea>
                    </div>
                  </template>
                  <div x-show="itemNotes(JOT_PATH, it).length" class="flex flex-col border-t border-base-200 pt-1.5">
                    <template x-for="n in itemNotes(JOT_PATH, it)" :key="n.id">${noteRow()}</template>
                  </div>
                  <!-- The card's footer, as a snag's is. -->
                  <form @submit.prevent="addItemNote(JOT_PATH, it)"
                        class="sticky bottom-0 z-10 mt-auto flex gap-2 border-t border-base-200 bg-base-100 py-2 pr-16">
                    <input x-model="itemNoteDrafts[itemAbout(JOT_PATH, it)]" placeholder="Note…" autocomplete="off" aria-label="A note about this jot"
                           @keydown.escape.prevent.stop="$el.blur()" @keydown.left.stop @keydown.right.stop
                           class="input input-bordered input-sm text-base flex-1 min-w-0">
                    <button type="submit" class="btn btn-primary btn-sm shrink-0" :disabled="!itemNoteText(JOT_PATH, it) || !!snagNoteBusy"
                            aria-label="Save the note"><i class="ph ph-paper-plane-tilt"></i></button>
                  </form>
                </div>
              </template>`;

    // What acts on the jot in view, behind one menu in the card's head row,
    // as a snag's is (snagMenu): the move to the to-do list, Edit and Delete.
    const jotMenu = (of = 'cardId') => `
              <template x-for="it in jotFor(${of})" :key="it.id">
                <div class="relative -ml-4 flex-none" :class="editId === it.id && 'invisible'" data-part="actions"
                     x-data="{ menu: false }" @click.outside="menu = false">
                  <button type="button" @click="menu = !menu" class="${iconButton} -my-2.5 text-base-content hover:text-primary"
                          data-title-tip="More" aria-label="More" :aria-expanded="menu"><i class="ph-bold ph-dots-three-vertical"></i></button>
                  <template x-if="menu">
                    <ul role="menu" class="menu absolute right-0 top-full z-30 mt-1 w-60 rounded-box border border-base-300 bg-base-100 p-1 text-base shadow-lg">${
                      menuItem('Move to the to-do list', 'ph-list-checks', 'promoteJot(it)')
                      + menuItem('Edit', 'ph-pencil-simple', 'startJotEdit(it)')
                      + menuItem('Delete', 'ph-trash', 'deleteJot(it)', 'text-error')}
                    </ul>
                  </template>
                </div>
              </template>`;

    // The jot's name, for the takeover's row under its header. With no name
    // it is empty and still takes the row's room, so the menu stays right.
    const jotHeadName = (of = 'cardId') => `
              <template x-for="it in jotFor(${of})" :key="it.id">
                <h2 class="m-0 min-w-0 flex-1 truncate text-base font-bold leading-snug" x-text="jotName(it)"></h2>
              </template>`;

    // The snag's short name, for the takeover's row under its header, where
    // the kit's head row is not drawn.
    const snagHeadName = (of = 'cardId') => `
              <template x-for="it in snagFor(${of})" :key="it.id">
                <h2 class="m-0 min-w-0 flex-1 truncate text-base font-bold leading-snug" x-text="snagName(it)"></h2>
              </template>`;

    // A filter drawn as a labelled row of chips, in the Map view's and Text
    // Lab's classes (map.js mapChip, text-lab.html FILTER): the label stays
    // put, the chips scroll sideways beside it on a phone, and the chosen one
    // is tinted.
    const chipRow = 'flex items-center gap-2 min-w-0 text-sm';
    const chipLabel = 'w-12 shrink-0 text-base-content/60';
    const chipStrip = 'flex flex-nowrap items-center gap-1 min-w-0 overflow-x-auto py-0.5 whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';
    const chip = 'shrink-0 flex items-center gap-1.5 rounded-full px-2.5 py-1 max-sm:px-2 max-sm:py-0.5 text-sm whitespace-nowrap transition-colors cursor-pointer';
    const chipOn = 'bg-primary/10 text-primary', chipOff = 'bg-base-200/60 text-base-content/70 hover:text-base-content';

    // A note's card. What the note is about leads as link pills, each opening
    // where that thing lives; a tend finding links every subject, eight at
    // first. They share one row that scrolls sideways, with the funnel held
    // at its end. Then the note itself, once, with its author and day (noteRow),
    // the finding's reasons and what it leaves outstanding, each a sentence
    // run as text (a next step no longer open is quieter), and the replies.
    // The funnel narrows the list to this subject, which the about label on a
    // row used to do.
    const noteCard = () => `
              <template x-for="root in noteFor(cardId)" :key="root.id">
                <div class="flex flex-col gap-2">
                  <div class="flex min-w-0 items-center gap-1.5" data-part="links">
                   <div class="${pillStrip}">
                    <template x-for="p in notePills(root).slice(0, all ? undefined : 8)" :key="p.about">
                      <a :href="p.href || null" :target="p.out ? '_blank' : null" :rel="p.out ? 'noopener' : null"
                         @click="p.go && ($event.preventDefault(), p.go())" class="${linkPill}"
                         :data-title-tip="p.about">
                        <i class="ph shrink-0" :class="p.icon"></i><span class="truncate" x-text="p.label"></span></a>
                    </template>
                    <template x-if="!all && notePills(root).length > 8">
                      <button type="button" @click="all = true" class="${linkPill}"
                              x-text="'+' + (notePills(root).length - 8)"></button>
                    </template>
                    <template x-if="noteFinding(root) && noteFinding(root).open">
                      <button type="button" @click="afterTakeover(() => openFinding(noteFinding(root)))" class="${linkPill}"
                              data-title-tip="Handle it in Tending">
                        <i class="ph ph-plant shrink-0"></i><span>Tending</span></button>
                    </template>
                   </div>
                    <button type="button" x-show="noteAbout.trim() !== root.about" @click="noteAbout = root.about"
                            class="${iconButton} ${quiet} -my-2 hover:text-primary"
                            data-title-tip="Show only the notes about this" aria-label="Show only the notes about this">
                      <i class="ph ph-funnel"></i></button>
                  </div>
                  <template x-for="n in root.rows.slice(0, 1)" :key="n.id">${noteRow()}</template>
                  <template x-if="noteFinding(root)">
                    <div class="flex flex-col gap-2 ${cardText} break-words" data-part="body">
                      <p x-show="noteFinding(root).why" x-text="noteFinding(root).why"></p>
                      <p x-show="noteFinding(root).next" :class="!noteFinding(root).open && 'text-base-content/60'"
                         x-text="noteFinding(root).next"></p>
                      <p x-show="noteFinding(root).choice" x-text="noteFinding(root).choice"></p>
                      <ul x-show="noteFinding(root).evidence.length" class="list-disc pl-5 space-y-1 text-base-content/75">
                        <template x-for="e in noteFinding(root).evidence" :key="e"><li x-text="e"></li></template>
                      </ul>
                    </div>
                  </template>
                  <div x-show="root.rows.length > 1" class="flex flex-col border-t border-base-200 pt-1">
                    <template x-for="n in root.rows.slice(1)" :key="n.id">${noteRow()}</template>
                  </div>
                </div>
              </template>`;


    return {
      description: 'The Lists view: every list one at a time behind a row of tabs (To-do, Jot, Pin, Snag, Ping, Note, and the lists made here)',

      template: `
        <p x-show="!authed" class="text-base text-base-content/60">
          Set a token (Repos, top right) to see your lists.
        </p>

        <template x-if="authed">
          <div class="flex-1 min-h-0 flex flex-col">

            <!-- ── The tabs: the built-in lists, the created lists, a
                 hairline, the lists a scheduled run writes, and + for a new
                 one. Ping wears the daemon's
                 status dot in place of a count, so a stalled daemon shows
                 from any list.

                 ONE LINE ON A PHONE THAT SCROLLS SIDEWAYS, where every
                 other segmented row in the app wraps. This row grows with
                 every list made, so wrapped it was three lines of tabs
                 over the list at 390px; and the first answer to that,
                 dropping an unopened tab's name to its icon, left the
                 name in a tip that a tap on a tab never opens. Scrolled,
                 every tab keeps its name (html-style rule 4's pill row),
                 and the open one is brought into view whenever it
                 changes. From sm up the row fits and wraps as the others
                 do. -->
            <div class="mb-2.5 shrink-0">
              <div class="flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5 w-fit max-w-full flex-wrap max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:pr-6 max-sm:no-scrollbar max-sm:[mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)]"
                   role="tablist" data-slot="frame:tabs">
                <template x-for="l in listTabs" :key="l.key">
                  <div :class="l.first ? 'flex items-center shrink-0' : 'contents'">
                    <span x-show="l.first" class="mx-1 h-5 w-px shrink-0 bg-base-300"></span>
                    <!-- A watch, not an effect, brings the open tab into
                         view: an effect reads the tab's row data, which
                         x-for rewrites on every count change (a poll, a
                         keystroke in Snag's box), and each rerun pulled
                         the row back while the reader swiped it. -->
                    <button role="tab" type="button" @click="goList(l.key)"
                            :aria-selected="tabOn(l.key)"
                            x-init="$watch(() => tabOn(l.key), on => on && revealTab($el)); tabOn(l.key) && $nextTick(() => revealTab($el))"
                            class="flex items-center gap-1.5 px-2 py-1 rounded-md text-base font-medium whitespace-nowrap shrink-0 max-sm:scroll-mr-6 transition-colors"
                            :class="tabOn(l.key) ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                      <i class="ph text-lg" :class="'ph-' + l.icon"></i><span
                         x-text="l.title" :data-title-tip="listTip(l).text || null" :data-title-tip-lead="listTip(l).lead || null" :data-title-tip-lead-icon="listTip(l).icon || null"></span><span
                         x-show="l.dot" class="status status-sm" :class="l.dot"></span><span
                         x-show="l.count" class="font-mono text-sm" :class="l.hot ? 'text-error' : 'opacity-60'" x-text="l.count"></span></button>
                  </div>
                </template>
                <button type="button" @click="createdNew ? (createdNew = false) : openCreatedNew()"
                        :aria-pressed="createdNew" :aria-label="createdNew ? 'Close the new-list form' : 'Make a new list'"
                        :data-title-tip="createdNew ? 'Close the new-list form' : 'Make a new list'"
                        class="flex items-center px-2 py-1 rounded-md text-base shrink-0 transition-colors"
                        :class="createdNew ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                  <i class="ph text-lg" :class="createdNew ? 'ph-x' : 'ph-plus'"></i></button>
              </div>
            </div>
            <!-- Under the tabs rather than in the created lists' section:
                 a failed read leaves no created tab to open that section
                 with, and a link to one falls back to To-do. -->
            <div x-show="createdErr" class="text-base text-error font-mono mb-2" x-text="createdErr" :data-title-tip="createdErrTip || null"></div>

            <!-- ── Pin: personal memory as internal links ───────────────
                 The keep-at-hand sibling of the sidebar's per-repo Pinned
                 block: same icon, same open rule (extension = file, else
                 the Files view at that folder), but the person's list
                 rather than a repo's, so a target is a full
                 owner/repo[@ref]:path address and the store is the
                 registry (lists/pin.json). Denser than the two lists
                 below because a pin is a title, not a sentence: a
                 multi-column grid grouped by each pin's group (falling
                 back to its repo), in the links board's idiom. -->
            <section x-show="listOpen === 'pin' && !createdNew" class="flex-1 min-h-0 flex flex-col">
              <!-- THE OPEN LIST'S ROW, the same in every section: the add
                   form first, since the tab above already names the list,
                   then the list's own marks. min-w on the form keeps its
                   box readable; below that the marks wrap onto the next
                   line rather than squeezing it. -->
              <div class="flex items-center gap-x-2 gap-y-1.5 flex-wrap mb-2">
                <!-- Two-field add: the address is the pin, the title is
                     optional and defaults to the path's last segment.
                     min-w is higher than the single-input forms below:
                     two fields sharing 14rem left the address a few
                     characters wide on a phone, so this form claims a
                     full row of its own sooner (the header row wraps). -->
                <form @submit.prevent="addPin()" class="flex gap-2 min-w-[20rem] flex-1 max-w-md">
                  <!-- Verb-led like the sibling forms ("Add a to-do…",
                       "Jot an idea…"), keeping the format hint: without
                       the verb this read as a repo filter, not capture. -->
                  <input x-model="pinDraft" placeholder="Pin a file: owner/repo:path"
                         autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off"
                         class="input input-bordered input-sm flex-1 min-w-[9rem] font-mono">
                  <!-- The other way in: the shared tap-through picker
                       (alpineComponents/path-picker, the fab's), estate
                       repos first. Picking fills the address draft, so
                       both routes converge on the same + commit and a
                       title can still be typed before it.
                       .stop is load-bearing: the picker closes on any
                       click outside its own root, and this trigger is
                       outside it (see the fab's identical note). -->
                  <button type="button" @click.stop="togglePinPicker()"
                          data-title-tip="Pick a file from your repos"
                          class="btn btn-ghost btn-sm btn-square border border-base-300 shrink-0">
                    <i class="ph" :class="pinPickerOpen ? 'ph-caret-up' : 'ph-folder-simple'"></i></button>
                  <input x-model="pinTitle" placeholder="title"
                         autocomplete="off" class="input input-bordered input-sm w-24 min-w-0">
                  <button type="submit" class="btn btn-primary btn-sm gap-1 shrink-0" :disabled="!pinDraft.trim()">
                    <i class="ph ph-plus"></i></button>
                </form>
                <!-- Where this list actually lives. See listUrl /
                     listPeek: an exact file, so the glyph peeks the JSON
                     on hover and jumps to the blob on a tap. -->
                <a :href="listUrl(PIN_PATH)" :data-peek="listPeek(PIN_PATH)" target="_blank" rel="noopener"
                   class="text-base-content/30 hover:text-primary transition-colors leading-none shrink-0"
                   :data-title-tip="'Pins are stored at ' + PIN_PATH + ' in ' + registry()">
                  <i class="ph ph-github-logo text-base"></i></a>
              </div>
              <!-- The picker mounts lazily, as a bare panel (trigger:false)
                   anchored here so its tree drops under the add form. Lazy
                   (x-if on first toggle) for the same reason the fab
                   injects its GH: the estate mounts in harnesses that load
                   only its own file, and an always-mounted x-data would
                   demand path-picker everywhere the estate boots. The
                   x-ref sits on a WRAPPER, not the picker's own element
                   (x-ref against the closest component root; see fab). -->
              <template x-if="pinPickerWanted">
                <div x-ref="pinPicker" @path-pick="pinPicked($event.detail)">
                  <div x-data="pathPicker({ trigger: false, dense: true, gh: () => pinPickerGh(), roots: () => pinPickerRoots() })"></div>
                </div>
              </template>
              <div x-show="pinLoading" class="flex justify-center py-4">
                <span class="loading loading-dots loading-md opacity-30"></span>
              </div>
              <div x-show="!pinLoading" class="flex-1 min-h-0 overflow-y-auto -mx-1 px-1" data-pattern="list" data-part="list">
                <template x-for="g in pinGroups" :key="g.label">
                  <div class="mb-1.5">
                    <div class="text-sm font-medium uppercase tracking-wide text-base-content/40 px-2 mb-0.5"
                         x-text="g.label"
                         :data-title-tip="pinGroupTip(g).text" :data-title-tip-lead="pinGroupTip(g).lead" :data-title-tip-lead-icon="pinGroupTip(g).icon"></div>
                    <!-- 20rem, not the 16rem this carried until 2026-08-26.
                         The pane was capped at 548px then (see the shell's
                         w-full note), so 16rem was already splitting a
                         half-width pane into two 266px columns; at full
                         width it made four, and a column that narrow could
                         not hold a one-sentence note even across two
                         lines. 20rem still gives three columns on a wide
                         screen and two on a half one, and one on a phone,
                         which is what auto-fill is for. -->
                    <div class="grid grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] gap-x-4 gap-y-0.5">
                      <template x-for="it in g.items" :key="it.id">
                        <div class="flex items-start gap-2 px-2 py-1 rounded-lg transition-colors duration-75 hover:bg-base-200 group min-w-0" data-part="item">
                          <i class="ph ph-push-pin text-base-content/30 group-hover:text-base-content/60 transition-colors duration-75 mt-0.5 shrink-0"></i>
                          <div class="flex-1 min-w-0">
                            <!-- Two lines, not one. Both of these read
                                 truncate until 2026-08-26, which is one
                                 line and an ellipsis: at four columns a
                                 26-character title missed its box by five
                                 pixels and a one-sentence note by ninety,
                                 so the pane cut a pin's whole reason for
                                 being pinned. The clamp keeps the density
                                 the grid is for (a bound, so a long note
                                 cannot stretch its grid row) while giving
                                 an ordinary title and gloss room to land.
                                 break-words is for the auto-derived title:
                                 addPin falls back to the path's last
                                 segment, which is one long hyphenated
                                 token with no space to wrap at. -->
                            <button x-show="editId !== it.id" @click="openPin(it)" :data-title-tip="it.target"
                                    class="block w-full text-left text-base line-clamp-2 break-words hover:text-primary transition-colors"
                                    x-text="it.title || it.target"></button>
                            <p x-show="it.note && editId !== it.id" :data-title-tip="it.note"
                               class="text-sm text-base-content/40 line-clamp-2 break-words" x-text="it.note"></p>
                            <!-- THREE FIELDS, WHICH IS WHY A PIN EDITS
                                 DOWN THE CELL AND NOT ALONG THE ROW. Two
                                 of them, note and group, have been read by
                                 this pane since it was written and never
                                 had anywhere to be typed: pinGroups keys on
                                 the group key and the paragraph above renders
                                 the note. That is the gap this form closes.

                                 The target is shown and not editable. It is
                                 the pin's identity rather than a caption,
                                 RepoAddress has to accept it, and re-aiming
                                 a pin is an unpin and a pin rather than a
                                 rename. Printing it here says which pin is
                                 open without inviting an edit that addPin's
                                 validation would have to repeat. -->
                            <template x-if="editId === it.id">
                              <div class="flex flex-col gap-1 py-0.5"
                                   @click.outside="outsideArmed && commitPinEdit(it)">
                                <textarea x-model="editDraft" rows="1" placeholder="title"
                                          x-init="$el.focus(); $nextTick(() => grow($el))" @input="grow($el)"
                                          @keydown.enter.prevent="commitPinEdit(it)"
                                          @keydown.escape.prevent.stop="cancelEdit()"
                                          class="textarea textarea-bordered textarea-sm text-base w-full resize-none overflow-hidden leading-snug py-1 min-h-0"></textarea>
                                <textarea x-model="editNote" rows="1" placeholder="note"
                                          x-init="$nextTick(() => grow($el))" @input="grow($el)"
                                          @keydown.enter.prevent="commitPinEdit(it)"
                                          @keydown.escape.prevent.stop="cancelEdit()"
                                          class="textarea textarea-bordered textarea-sm text-base w-full resize-none overflow-hidden leading-snug py-1 min-h-0"></textarea>
                                <div class="flex items-center gap-1">
                                  <input x-model="editGroup" placeholder="group"
                                         autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off"
                                         @keydown.enter.prevent="commitPinEdit(it)"
                                         @keydown.escape.prevent.stop="cancelEdit()"
                                         class="input input-bordered input-sm flex-1 min-w-0 font-mono">
                                  <button type="button" @click="commitPinEdit(it)" data-title-tip="Save"
                                          class="btn btn-ghost btn-sm btn-square text-base-content/40 hover:text-primary">
                                    <i class="ph ph-check"></i></button>
                                  <button type="button" @click="cancelEdit()" data-title-tip="Discard"
                                          class="btn btn-ghost btn-sm btn-square text-base-content/40 hover:text-error">
                                    <i class="ph ph-x"></i></button>
                                </div>
                                <p class="text-sm font-mono text-base-content/30 truncate" x-text="it.target"></p>
                              </div>
                            </template>
                          </div>
                          <button type="button" @click="startPinEdit(it)" x-show="editId !== it.id"
                                  class="p-2 -my-2 -mx-0.5 rounded-md opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 text-base-content/30 hover:text-primary transition-opacity duration-75 shrink-0"
                                  data-title-tip="Edit the title, note and group"><i class="ph ph-pencil-simple"></i></button>
                          <button type="button" @click="deletePin(it)" x-show="editId !== it.id"
                                  class="p-2 -my-2 -mx-0.5 rounded-md opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 text-base-content/30 hover:text-error transition-opacity duration-75 shrink-0"
                                  data-title-tip="Unpin (the target stays where it lives)"><i class="ph ph-push-pin-slash"></i></button>
                        </div>
                      </template>
                    </div>
                  </div>
                </template>
                <p x-show="!pinItems.length" class="text-base text-base-content/40 italic px-2 py-2">
                  Nothing pinned. Paste an address above to keep a file at hand.
                </p>
              </div>
              <div x-show="pinErr" class="text-base text-error font-mono mt-1" x-text="pinErr"></div>
            </section>

            <!-- ── To-do: shaped intentions ──────────────────────────── -->
            <section x-show="listOpen === 'to-do' && !createdNew" class="flex-1 min-h-0 flex flex-col">
              <div class="flex items-center gap-x-2 gap-y-1.5 flex-wrap mb-2">
                <!-- min-w keeps the input readable: below that the row wraps
                     and the form takes its own full-width line, which is
                     what a phone gets. No breakpoint, so there is no width
                     at which the two rules disagree. -->
                <form @submit.prevent="addTodo()" class="flex gap-2 min-w-[14rem] flex-1 max-w-md">
                  <input x-model="todoDraft" placeholder="Add a to-do…" autocomplete="off"
                         class="input input-bordered input-sm flex-1 min-w-0">
                  <button type="submit" class="btn btn-primary btn-sm gap-1 shrink-0" :disabled="!todoDraft.trim()">
                    <i class="ph ph-plus"></i></button>
                </form>
                <!-- Where this list actually lives. See listUrl /
                     listPeek: an exact file, so the glyph peeks the JSON
                     on hover and jumps to the blob on a tap. -->
                <a :href="listUrl(TODO_PATH)" :data-peek="listPeek(TODO_PATH)" target="_blank" rel="noopener"
                   class="text-base-content/30 hover:text-primary transition-colors leading-none shrink-0"
                   :data-title-tip="'To-dos are stored at ' + TODO_PATH + ' in ' + registry()">
                  <i class="ph ph-github-logo text-base"></i></a>
                <!-- The urgent count rides beside the tab's total rather
                     than replacing it, since "2 of 9" is the reading and a
                     lone urgent count hides how much else is waiting. Absent
                     at zero: a permanent "0 urgent" is the page-of-green-rails
                     problem the session list already avoids. -->
                <span x-show="todoHot.length"
                      class="badge badge-error badge-sm gap-1 font-mono"
                      :data-title-tip="todoHot.length + ' needing attention (flagged urgent, or due today or overdue)'">
                  <i class="ph-fill ph-warning text-xs"></i><span x-text="todoHot.length"></span></span>
              </div>

              <div x-show="todoLoading" class="flex justify-center py-10">
                <span class="loading loading-dots loading-md opacity-30"></span>
              </div>

              <!-- The scroll container. -mx-1 px-1 so a row's hover tint
                   still runs to the section's edge without the scrollbar
                   clipping it. -->
              <div x-show="!todoLoading" class="flex-1 min-h-0 overflow-y-auto -mx-1 px-1">
                <!-- One bordered box with a hairline between rows, as the
                     Snag tab's list is. It does not clip, so a row's menu
                     can reach past it. -->
                <div class="flex flex-col rounded-lg border border-base-300 bg-base-100" data-pattern="list" data-part="list">
                 <div class="flex flex-col [&>*:last-child]:border-b-0">
                  <!-- An urgent row takes the colored left rail plus faint
                       tint the branch and session rows use for state, and
                       a non-urgent row takes the same border in transparent
                       so nothing shifts sideways when the flag turns on.
                       Only urgent gets a color, for the reason the session
                       list gives: a page of rails says nothing.

                       The row shows a filled flag only while it is urgent,
                       and a tap on it clears the flag. Marking a row urgent
                       is in the row's menu, with its other verbs. -->
                  <!-- THE ROW TINT NEVER PAINTED AT ALL, AND THE FIRST TWO
                       DIAGNOSES OF THAT WERE WRONG. Every row here carried
                       hover:bg-base-200/60, which was read as a real rule
                       set too faint to see, and replaced with a stronger
                       faint rule, and then with a blue one. None of them
                       painted, because the class shape itself is dead:

                         A DAISYUI THEME COLOUR WITH AN OPACITY MODIFIER
                         GENERATES NO RULE UNDER A VARIANT.

                       Measured 2026-09-15 in headless Chromium against this
                       app's own stylesheet, reading getComputedStyle before
                       and after a real hover:

                         bg-primary/10           static     PAINTS
                         hover:bg-primary        no opacity PAINTS
                         hover:bg-base-200       no opacity PAINTS
                         hover:bg-red-500/10     stock      PAINTS
                         hover:bg-black/5        stock      PAINTS
                         hover:bg-primary/10     theme+op   DEAD
                         hover:bg-base-200/60    theme+op   DEAD
                         hover:bg-base-300/60    theme+op   DEAD
                         hover:bg-error/20       theme+op   DEAD
                         group-hover:bg-...(/n)  theme+op   DEAD

                       It fails silently and it survives review, because the
                       static form of the same class works and the step is on
                       daisyUI's shipped ramp, so python/dead-opacity.py
                       passes it: that scanner reads the colour and the step
                       and never looks left at the variant.

                       So the tint is a STOCK PALETTE colour, which takes a
                       variant and an opacity alike. sky-100 is
                       oklch(95.1% 0.026 236.8): light blue, and a 4.9-point
                       drop against the pure-white base, where the grey it
                       replaces (base-300, the one shape here that did paint)
                       was 6.7 and read as heavy. The urgent row deepens to
                       red-100 for the same reason its bg-error/20 could not.

                       The cost is a colour that does not follow a theme
                       change. This app declares winter and ships no theme
                       switcher, so nothing follows a theme change today. The
                       theme-following alternative is an arbitrary value,
                       hover:bg-[color-mix(in_oklab,var(--color-primary)_10%,var(--color-base-100))],
                       which was measured to paint and was passed over as
                       unreadable for the gain.

                       ONE SIGNAL, THE BACKGROUND. A hover rail shipped
                       beside it for an afternoon, colouring the border-l-4
                       that every to-do row already reserves for the urgent
                       state, and the reader read it as furniture: a stripe
                       appearing at the left edge said nothing the tint was
                       not already saying, and the rounded cap the row's
                       rounded-lg gives it made it read as a stray mark. It
                       is gone, and the tint took its strength. The rail
                       means one thing here now, urgent, which is the whole
                       argument for spending a channel on it.

                       The tint rides the BINDING, not the static class
                       list, because a hover:bg-* in the static list would
                       win over the urgent row's bg-error/10 and turn a
                       flagged row grey under the pointer. The hot branch
                       keeps its own colour and deepens it instead. Note
                       also that this is hover:, not group-hover:, since the
                       group element cannot match its own group-hover
                       variant; only the child icons use that. -->
                  <!-- A DIV, NOT A LABEL, since 2026-09-15. This row was a
                       label wrapping its checkbox, so a click anywhere on it
                       checked the item off. That was a deliberate choice for
                       the tap target it buys, and it was wrong in a way only
                       use showed: a checked item leaves this list for the
                       done pile, which is collapsed, so from the reader's
                       side the row they clicked simply vanished, and they
                       could not name what they had lost. Giving the row a
                       hover made it worse by inviting the click. The
                       checkbox marks a to-do done, and now it is the only
                       thing that does. -->
                  <template x-for="it in todoOpen" :key="it.id">
                    <div class="flex items-center gap-2.5 px-2 py-2 border-b border-b-base-200 border-l-4 transition-colors duration-75 group first:rounded-t-lg" data-part="item"
                         :class="isHot(it) ? 'border-l-error bg-error/10 hover:bg-red-100'
                                           : 'border-l-transparent hover:bg-base-200'">
                      <!-- The checkbox in its OWN label, wearing the same hit
                           box every control in this view now wears:
                           p-2 -my-2 -mx-0.5. Measured at 390px with touch
                           emulation, the verbs on this row were 16 x 24 CSS
                           pixels, 384 square, with the TRASH among them: the
                           one irreversible control was the hardest thing on
                           the row to hit. The recipe pads to 32 x 40, which
                           is 1,280 square, and the negative margins hand the
                           space back so the row does not grow at all.

                           THE SIDEBAR IS THE RULER. Its repo rows are
                           min-h-9, 36px, and a first pass here spent the
                           padding on height instead and took these rows to
                           44, which the reader read as blocky beside it.
                           p-2 -my-2 lands the row back on 36 exactly and
                           still more than triples the target.

                           Tighter than this was measured and refused. Cut
                           the row padding or the 4px gap between rows and
                           the stacked hit boxes start to overlap, by 2 to 8
                           pixels, so a tap meant for one row's trash lands
                           on its neighbour's. At this setting they meet
                           exactly and never cross. -->
                      <label class="flex items-center p-2 -my-2 -mx-0.5 rounded-md cursor-pointer shrink-0">
                        <input type="checkbox" :checked="!!it.done" @change="toggleTodo(it)"
                               class="checkbox checkbox-sm">
                      </label>

                      <!-- The edit field, mounted by x-if rather than
                           revealed by x-show, for one reason: x-init on a
                           freshly inserted element focuses it with no
                           x-ref, and an x-ref inside an x-for collides
                           across rows (the due input's own note says the
                           same). It unmounts on commit, so the next row
                           opened gets a new element and a new focus. It
                           carried a @click.stop until the row stopped being
                           a label; there is nothing left for a click here
                           to reach. -->
                      <template x-if="editId === it.id">
                        <div class="flex items-start gap-1 flex-1 min-w-0"
                             @click.outside="outsideArmed && commitTodoEdit(it)">
                          <textarea x-model="editDraft" rows="1"
                                    x-init="$el.focus(); $nextTick(() => grow($el))" @input="grow($el)"
                                    @keydown.enter.prevent="commitTodoEdit(it)"
                                    @keydown.escape.prevent.stop="cancelEdit()"
                                    class="textarea textarea-bordered textarea-sm text-base flex-1 min-w-0 resize-none overflow-hidden leading-snug py-1 min-h-0"></textarea>
                          <button type="button" @click="commitTodoEdit(it)" data-title-tip="Save"
                                  class="p-2 -my-2 -mx-0.5 rounded-md text-base-content/40 hover:text-primary shrink-0">
                            <i class="ph ph-check"></i></button>
                          <button type="button" @click="cancelEdit()" data-title-tip="Discard"
                                  class="p-2 -my-2 -mx-0.5 rounded-md text-base-content/40 hover:text-error shrink-0">
                            <i class="ph ph-x"></i></button>
                        </div>
                      </template>

                      <!-- The text and its chips share one WRAPPING line. At phone width
                           a row carrying both a due date and the urgent flag
                           gave the chips a third of the line and squeezed the
                           text into a column a word or two wide. The text
                           asks for at least basis-40 before it shares the
                           line, so a lone chip still sits beside it and a
                           pair drops beneath it, left-aligned under the
                           words they belong to. -->
                      <!-- x-if, NOT x-show, and the difference is visible. x-show
                           hides at once and restores through
                           requestAnimationFrame, so committing an edit left
                           the row with no text at all for two frames, about
                           30ms, before the new words appeared: from the
                           reader's side the save looked like it had not
                           taken and then arrived late. Measured in Chromium
                           either way; as an x-if the text is back in 6ms,
                           which is the one frame any repaint costs. -->
                      <template x-if="editId !== it.id">
                       <div class="flex flex-wrap items-center gap-x-1 gap-y-1 flex-1 min-w-0">
                        <span @click="startTodoEdit(it)" class="text-base grow basis-40 min-w-0"
                              :class="isHot(it) && 'font-medium'" x-text="it.text"></span>
                        <!-- What the row shows beside its text is the state it has,
                             and only that: a due date, the urgent flag, a count
                             of notes. Each is also its own control: the date
                             chip opens the date picker, the flag clears urgent,
                             the count opens the notes.

                             The date chip is a transparent native date input
                             over the badge, so one tap anywhere on it opens the
                             platform picker (the iOS wheel) with no showPicker()
                             call and no per-row x-ref to collide inside the
                             x-for. The picker's own clear control hands back
                             '', which setDue reads as "no date". -->
                        <span x-show="it.due" class="p-2 -my-2 -mx-0.5 rounded-md relative shrink-0 flex items-center">
                          <span class="badge badge-sm font-mono whitespace-nowrap"
                                :class="dueClass(it.due)" x-text="dueLabel(it.due)"></span>
                          <input type="date" :value="it.due || ''" @change="setDue(it, $event.target.value)"
                                 :data-title-tip="'Due ' + it.due"
                                 class="absolute inset-0 w-full h-full opacity-0 cursor-pointer">
                        </span>
                        <button type="button" @click="toggleUrgent(it)" x-show="it.urgent"
                                class="p-2 -my-2 -mx-0.5 rounded-md shrink-0 text-error"
                                data-title-tip="Clear urgent" aria-label="Clear urgent">
                          <i class="ph-fill ph-flag"></i></button>
                        <button type="button" @click="noteOn(TODO_PATH, it)" x-show="itemNotes(TODO_PATH, it).length"
                                class="p-2 -my-2 -mx-0.5 rounded-md text-base-content/60 hover:text-primary shrink-0 flex items-center gap-0.5"
                                data-title-tip="Notes about this item"><i class="ph ph-chat-circle-text"></i><span class="font-mono text-xs" x-text="itemNotes(TODO_PATH, it).length"></span></button>
                       </div>
                      </template>
                      <span x-show="editId !== it.id" class="${rowMeta} shrink-0" data-part="meta">
                        <span class="${rowAge}" :data-title-tip="'Added ' + (it.created_at || '').slice(0, 10)" x-text="agoShort(it.created_at)"></span></span>
                      <!-- Everything the row can do is behind one menu, on a
                           phone and with a pointer alike: five icon buttons
                           took half of a phone-width row from its text. The
                           date item is the same transparent date input as the
                           chip's. It closes the menu when the picker lets go
                           of it (blur), not on each change, since a picker
                           can report a change while it is still open. -->
                      ${rowMenu(`
                            <li><label class="relative" role="menuitem" :aria-label="it.due ? 'Change the due date' : 'Set a due date'">
                              <i class="ph ph-calendar-blank"></i><span x-text="it.due ? 'Change the due date' : 'Set a due date'"></span>
                              <input type="date" :value="it.due || ''" @change="setDue(it, $event.target.value)" @blur="menu = false"
                                     class="absolute inset-0 h-full w-full cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"></label></li>
                            <li><button type="button" role="menuitem" :aria-label="it.urgent ? 'Clear urgent' : 'Mark urgent'" @click="menu = false; toggleUrgent(it)">
                              <i :class="it.urgent ? 'ph-fill ph-flag text-error' : 'ph ph-flag'"></i><span x-text="it.urgent ? 'Clear urgent' : 'Mark urgent'"></span></button></li>`
                        + menuItem('Notes', 'ph-chat-circle-text', 'noteOn(TODO_PATH, it)')
                        + menuItem('Edit', 'ph-pencil-simple', 'startTodoEdit(it)')
                        + menuItem('Delete', 'ph-trash', 'deleteTodo(it)', 'text-error'), 'editId !== it.id')}
                    </div>
                  </template>
                 </div>
                  <p x-show="!todoOpen.length && !todoDone.length" class="text-base text-base-content/40 italic px-2 py-6 text-center">
                    Nothing on the list. Add something above.
                  </p>

                  <div x-show="todoDone.length" :class="todoOpen.length && 'border-t border-base-200'">
                    <button @click="todoShowDone = !todoShowDone"
                            class="flex w-full items-center gap-1.5 px-3 py-2 text-base text-base-content/60 hover:text-base-content">
                      <i class="ph text-sm" :class="todoShowDone ? 'ph-caret-down' : 'ph-caret-right'"></i>
                      <span x-text="todoDone.length + ' done'"></span>
                    </button>
                    <template x-if="todoShowDone">
                      <div class="flex flex-col">
                        <!-- No rail and no flag down here. A done item is
                             not urgent, whatever it was on the way in, and
                             the flag it keeps in the file is what it wears
                             again if it is reopened. The transparent border
                             is only so the two lists' rows align. -->
                        <!-- The transparent border-l-4 is only so these rows
                             align with the open ones above, which carry it
                             for the urgent rail. Nothing colours it here.

                             NO PENCIL DOWN HERE, and that is the choice
                             rather than an oversight. A done item's text is
                             a record of what was done, this pile is
                             collapsed until asked for, and the route back
                             is already one tap: reopen it, edit it in the
                             list above, check it off again. A control
                             nobody reaches for is still a control every
                             reader has to read past. -->
                        <template x-for="it in todoDone" :key="it.id">
                          <div class="flex items-center gap-2.5 px-2 py-2 border-t border-t-base-200 border-l-4 border-l-transparent transition-colors duration-75 hover:bg-base-200 group last:rounded-b-lg" data-part="item">
                            <label class="flex items-center p-2 -my-2 -mx-0.5 rounded-md cursor-pointer shrink-0">
                              <input type="checkbox" :checked="!!it.done" @change="toggleTodo(it)"
                                     class="checkbox checkbox-sm">
                            </label>
                            <span class="text-base flex-1 line-through text-base-content/40" x-text="it.text"></span>
                            <button type="button" @click="deleteTodo(it)"
                                    class="p-2 -my-2 -mx-0.5 rounded-md opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 text-base-content/30 hover:text-error transition-opacity duration-75 shrink-0"
                                    data-title-tip="Delete"><i class="ph ph-trash"></i></button>
                          </div>
                        </template>
                      </div>
                    </template>
                  </div>
                </div>
              </div>
              <div x-show="todoErr" class="text-base text-error font-mono mt-1" x-text="todoErr"></div>
            </section>

            <!-- ── Jot: captured ideas ───────────────────────────────────
                 Named in the singular now. A jot has no done state: it sits
                 in the pile, newest first with its age showing, until it is
                 promoted somewhere real (a chron entry, a tracker task, a
                 to-do) or deleted. -->
            <section x-show="listOpen === 'jot' && !createdNew" class="flex-1 min-h-0 flex flex-col">
              <div class="flex items-center gap-x-2 gap-y-1.5 flex-wrap mb-2">
                <!-- The kind chips ride INSIDE the capture form, ahead of
                     the box, rather than on a row of their own. Standing
                     there permanently costs nothing vertically while the
                     two fit on one line, and where they do not the form's
                     own wrap drops the box below the chips, which is the
                     layout a phone gets. The set is jotKinds, derived from
                     the pile, so tapping is the ordinary route and the
                     trailing + is how a kind nobody has used yet is made.
                     A chip is type=button and the new-kind field swallows
                     its own Enter, so neither one submits the form. -->
                <!-- max-w-xl, not the max-w-md a lone box takes above:
                     the chips are inside this form now, so the same cap
                     would spend the box's width on them and leave Jot a
                     visibly shorter box than To-do. The extra 8rem is
                     roughly what the chips occupy, which puts the two
                     boxes back at about one width. -->
                <form @submit.prevent="addJot()"
                      class="flex items-center gap-x-2 gap-y-1 flex-wrap min-w-[14rem] flex-1 max-w-xl">
                  <div class="flex items-center gap-1 flex-wrap">
                    <span class="text-sm text-base-content/40">kind</span>
                    <template x-for="k in jotKinds" :key="k">
                      <button type="button" @click="jotKindDraft = (jotKindDraft === k ? '' : k); jotKindNew = false"
                              class="badge badge-sm font-mono cursor-pointer"
                              :class="jotKindDraft === k ? 'badge-primary' : 'badge-ghost'"
                              x-text="k"></button>
                    </template>
                    <button type="button" x-show="!jotKindNew" data-title-tip="Name a kind that is not here yet"
                            @click="jotKindNew = true; jotKindDraft = ''; $nextTick(() => $refs.jotKindInput?.focus())"
                            class="badge badge-sm badge-ghost cursor-pointer">
                      <i class="ph ph-plus text-xs"></i></button>
                    <input x-show="jotKindNew" x-ref="jotKindInput" x-model="jotKindDraft"
                           @keydown.enter.prevent="jotKindNew = false" @blur="jotKindNew = false"
                           placeholder="new kind" autocapitalize="off" autocorrect="off"
                           spellcheck="false" autocomplete="off"
                           class="input input-bordered input-xs w-28 font-mono">
                  </div>
                  <div class="flex gap-2 flex-1 min-w-[10rem]">
                    <input x-model="jotDraft" placeholder="Jot an idea…" autocomplete="off"
                           class="input input-bordered input-sm flex-1 min-w-0">
                    <button type="submit" class="btn btn-primary btn-sm gap-1 shrink-0" :disabled="!jotDraft.trim()">
                      <i class="ph ph-plus"></i></button>
                  </div>
                </form>
                <a :href="listUrl(JOT_PATH)" :data-peek="listPeek(JOT_PATH)" target="_blank" rel="noopener"
                   class="text-base-content/30 hover:text-primary transition-colors leading-none shrink-0"
                   :data-title-tip="'Jots are stored at ' + JOT_PATH + ' in ' + registry()">
                  <i class="ph ph-github-logo text-base"></i></a>
              </div>

              <div x-show="jotLoading" class="flex justify-center py-10">
                <span class="loading loading-dots loading-md opacity-30"></span>
              </div>

              <!-- A list over a strip of one card per jot, as the Snag tab
                   is (listDetail): a row is the jot's first line, and its
                   card holds the text in full, its kind, the notes left on
                   it and the box that writes one. data-pattern and
                   data-part declare the list and detail; the kit reads
                   data-jot. -->
              <div x-show="!jotLoading && jotPile.length" data-pattern="list-detail"
                   :class="listDeck === 'jot' && '${underDeck}'"
                   x-effect="listDetailWatch('jot', $el)">
                <div role="listbox" aria-label="Jots" data-part="list">
                  <template x-for="it in jotPile" :key="it.id">
                    <div :data-jot="it.id" role="option" :tabindex="it.id === jotPick ? 0 : -1"
                         :aria-selected="String(it.id === jotPick)" class="${detailRow}" data-part="item">
                      <div class="flex min-w-0 items-center gap-2">
                        <div class="min-w-0 flex-1 truncate text-base font-semibold leading-snug" x-text="jotName(it) || it.text" data-part="title"></div>
                        <div class="${rowMeta} shrink-0" data-part="meta">
                          <span x-show="itemNotes(JOT_PATH, it).length" class="flex items-center gap-0.5 tabular-nums">
                            <i class="ph ph-chat-circle-text"></i><span x-text="itemNotes(JOT_PATH, it).length || ''"></span></span>
                          <span class="${rowAge}" :data-title-tip="it.created_at" x-text="agoShort(it.created_at)"></span>
                        </div>
                      </div>
                    </div>
                  </template>
                </div>
                <div data-part="detail"></div>
              </div>
              <p x-show="!jotLoading && !jotPile.length" class="text-base text-base-content/40 italic px-2 py-6 text-center">
                Nothing in the pile. Jot an idea above.
              </p>
              <div x-show="jotErr" class="text-base text-error font-mono mt-1" x-text="jotErr"></div>
            </section>

            <!-- ── Snag: friction learned the hard way ───────────────────
                 Every repo's snags, last bitten first, as a list over a
                 strip of one card per snag (beside it in a wide pane):
                 kits/linked-swiper.js, mounted by listMount. The add box
                 filters the list as it is typed into, so a likely repeat is
                 on screen, its card taking the follow-up as a note,
                 before Enter files a second item (see loadSnags). A row
                 is the snag's short name on one line (snagName), cut
                 short where it runs over, above one meta line: the repo,
                 how often it bit, its notes, and how lately it bit. The
                 card (snagCard) is the statement and the entry, the files
                 holding the fix, its id, the dates it bit, and the notes
                 left on it. -->
            <!-- --ls-list is the list's width until the reader drags the line
                 (kits/linked-swiper.js): a snag's name runs past the kit's own
                 340px, which cut most of them. -->
            <section x-show="listOpen === 'snag' && !createdNew" class="flex-1 min-h-0 flex flex-col [--ls-list:42%]">
              <div class="flex items-center gap-x-2 gap-y-1.5 flex-wrap mb-2">
                <form @submit.prevent="addSnag()"
                      class="flex items-center gap-x-2 gap-y-1 flex-wrap min-w-[14rem] flex-1 max-w-xl">
                  <div class="flex gap-2 flex-1 min-w-[10rem]">
                    <input x-model="snagDraft" placeholder="What tripped you?" autocomplete="off"
                           @keydown.escape.prevent="snagDraft = ''"
                           class="input input-bordered input-sm flex-1 min-w-0">
                    <!-- The repo the new snag belongs to: a pill showing its
                         mark, opening the list of repos by mark and name. -->
                    <template x-if="snagRepos.length > 1">
                    <div class="relative shrink-0" x-data="{ menu: false }" @click.outside="menu = false">
                      <button type="button" @click="menu = !menu" class="btn btn-sm btn-ghost gap-1 rounded-full border border-base-300 px-2.5"
                              :data-title-tip="'For ' + repoShort(snagPickRepo)" :aria-label="'The repo this snag belongs to: ' + repoShort(snagPickRepo)"
                              :aria-expanded="menu">
                        <span class="inline-flex" x-html="repoMarkHtml(snagPickRepo, { cls: 'text-lg' })"></span><i class="ph ph-caret-down text-xs"></i></button>
                      <template x-if="menu">
                        <ul role="menu" class="menu absolute right-0 top-full z-30 mt-1 w-60 rounded-box border border-base-300 bg-base-100 p-1 text-base shadow-lg">
                          <template x-for="r in snagRepos" :key="r">
                            <li><button type="button" role="menuitemradio" :aria-checked="String(r === snagPickRepo)"
                                        :class="r === snagPickRepo && 'font-semibold'" @click="snagRepo = r; menu = false">
                              <span class="inline-flex" x-html="repoMarkHtml(r, { cls: 'text-lg' })"></span><span x-text="repoShort(r)"></span></button></li>
                          </template>
                        </ul>
                      </template>
                    </div>
                    </template>
                    <button type="submit" class="btn btn-primary btn-sm gap-1 shrink-0" :disabled="!snagDraft.trim()"
                            data-title-tip="A new snag, seen today">
                      <i class="ph ph-plus"></i></button>
                  </div>
                </form>
                <a :href="listUrl(SNAG_PATH)" :data-peek="listPeek(SNAG_PATH)" target="_blank" rel="noopener"
                   class="text-base-content/30 hover:text-primary transition-colors leading-none shrink-0"
                   :data-title-tip="'Snags are stored at ' + SNAG_PATH + ' in ' + registry()">
                  <i class="ph ph-github-logo text-base"></i></a>
              </div>

              <div x-show="snagLoading" class="flex justify-center py-10">
                <span class="loading loading-dots loading-md opacity-30"></span>
              </div>

              <!-- data-pattern and data-part declare the list and detail
                   (data/ui-units/codebook.md); the kit reads data-snag. -->
              <div x-show="!snagLoading && snagRows.length" data-pattern="list-detail"
                   :class="listDeck === 'snag' && '${underDeck}'"
                   x-effect="listDetailWatch('snag', $el)">
                <div role="listbox" aria-label="Snags" data-part="list">
                  <template x-for="it in snagRows" :key="it.id">
                    <div :data-snag="it.id" role="option" :tabindex="it.id === snagOpen ? 0 : -1"
                         :aria-selected="String(it.id === snagOpen)" class="${detailRow}" data-part="item">
                      <div class="flex min-w-0 items-center gap-2">
                        <div class="min-w-0 flex-1 truncate text-base font-semibold leading-snug" x-text="snagName(it)" data-part="title"></div>
                        <!-- Beside the title, at the right: how often and its notes
                             where there are any, how lately, then its flair
                             (kits/lists.js) in room for two icons, set to the
                             right so one icon ends where two would, and its
                             repo's mark. -->
                        <div class="${rowMeta} shrink-0" data-part="meta">
                          <span x-show="(it.seen || []).length > 1" class="font-medium tabular-nums text-base-content/80"
                                x-text="(it.seen || []).length > 1 ? '×' + it.seen.length : ''"></span>
                          <span x-show="itemNotes(SNAG_PATH, it).length" class="flex items-center gap-0.5 tabular-nums">
                            <i class="ph ph-chat-circle-text"></i><span x-text="itemNotes(SNAG_PATH, it).length || ''"></span></span>
                          <span class="${rowAge}" :data-title-tip="'Bit ' + snagSeenLabel(it)" x-text="agoShort(snagLast(it))"></span>
                          <span class="flex items-center text-lg text-base-content/60" data-flair>
                            <span class="flex w-12 justify-end">
                              <template x-for="f in snagFlair(it)" :key="f.facet">
                                <span class="flex w-6 justify-center" :data-facet="f.facet">
                                  <i class="ph" :class="f.icon" :data-title-tip="f.tip" :aria-label="f.tip"></i>
                                </span>
                              </template>
                            </span>
                            <!-- The hub's own snags are most of the list, so
                                 its mark is left off and the others show. -->
                            <span class="flex w-6 justify-center" x-show="snagRepos.length > 1"
                                  x-html="snagElsewhere(it) ? repoMarkHtml(it.repo, { cls: 'text-lg' }) : ''"
                                  :data-title-tip="snagElsewhere(it) ? repoShort(it.repo) : null"></span>
                          </span>
                        </div>
                      </div>
                    </div>
                  </template>
                </div>
                <div data-part="detail"></div>
              </div>
              <p x-show="!snagLoading && !snagRows.length" class="text-base text-base-content/40 italic px-2 py-6 text-center"
                 x-text="snagDraft.trim() ? 'No snag matches. + files this one.' : 'No snags yet. What tripped you goes above.'"></p>
              <div x-show="snagErr" class="text-base text-error font-mono mt-1" x-text="snagErr"></div>
            </section>

            <!-- ── Created lists: the open set ───────────────────────────
                 Every titled file in the registry's or the hub's lists/
                 folder that is not one of the three built-ins: a list made here with the
                 + pill, about anything. kits/lists.js owns the file shape,
                 the capability vocabulary and every write.

                 Each one is a tab after the built-in ones in the row above, its
                 pill wearing the list's own icon, which its file names.
                 The row's + opens the new-list form here in place of the
                 open list; a created list's tab opens this section on it.

                 A row is text with an optional note under it: the Pin
                 row's two lines at the Jot row's width. A list that turns
                 on check-off leads each row with a checkbox and moves its
                 done items below the open ones. -->
            <section x-show="createdNew || (listIsCreated && !boardOpen)" class="flex-1 min-h-0 flex flex-col">
              <div x-show="!createdNew" class="flex items-center gap-x-2 gap-y-1.5 mb-2">
                <!-- One line with the marks, a phone's included: the note
                     box narrows there so the text box keeps its room. -->
                <form x-show="createdList && !createdSetOpen" @submit.prevent="addToCreated()"
                      class="flex gap-1.5 sm:gap-2 flex-1 min-w-0 sm:min-w-[14rem] sm:max-w-xl">
                  <input x-model="createdDraft" :placeholder="'Add to ' + (createdList ? createdList.title : '') + '…'"
                         autocomplete="off" class="input input-bordered input-sm flex-1 min-w-0">
                  <input x-model="createdNoteDraft" placeholder="note" autocomplete="off"
                         class="input input-bordered input-sm w-20 sm:w-28 min-w-0">
                  <button type="submit" class="btn btn-primary btn-sm gap-1 shrink-0" :disabled="!createdDraft.trim()">
                    <i class="ph ph-plus"></i></button>
                </form>
                <!-- The same jump-over every list's row carries, and beside
                     it the list's own settings. -->
                <template x-if="createdList">
                  <div class="flex items-center gap-0.5 sm:gap-1 shrink-0">
                    <span x-show="listProposed(createdList)" class="badge badge-ghost badge-sm gap-1 shrink-0"
                          data-title-tip="Sessions propose changes to this list; the owner makes them">
                      <i class="ph ph-git-pull-request"></i><span class="max-sm:hidden">proposed</span></span>
                    <a :href="listUrl(createdList.path, listRepo(createdList))" :data-peek="listPeek(createdList.path, listRepo(createdList))" target="_blank" rel="noopener"
                       class="p-1 text-base-content/30 hover:text-primary transition-colors leading-none shrink-0"
                       :data-title-tip="createdList.title + ' is stored at ' + createdList.path + ' in ' + listRepo(createdList)">
                      <i class="ph ph-github-logo text-base"></i></a>
                    <button type="button" @click="toggleCreatedSettings()"
                            class="p-1 text-base-content/30 hover:text-primary transition-colors leading-none shrink-0"
                            :data-title-tip="createdSetOpen ? 'Close the list settings' : 'Rename the list, change its icon, or turn check-off on or off'">
                      <i class="ph text-base" :class="createdSetOpen ? 'ph-x' : 'ph-sliders-horizontal'"></i></button>
                  </div>
                </template>
              </div>

              <!-- The new-list form. The icon field previews the Phosphor
                   icon the typed name resolves to, and an unknown name falls
                   back to the plain list icon rather than to nothing. -->
              <form x-show="createdNew" @submit.prevent="createList()" class="flex items-center gap-2 flex-wrap mb-2">
                <input x-ref="createdNewTitle" x-model="createdNewTitle" placeholder="List title" autocomplete="off"
                       @keydown.escape.prevent.stop="createdNew = false"
                       class="input input-bordered input-sm flex-1 min-w-[10rem] max-w-xs">
                <label class="input input-bordered input-sm flex items-center gap-1.5 w-48">
                  <i class="ph text-lg text-base-content/60" :class="iconClass(createdNewIcon)"></i>
                  <input x-model="createdNewIcon" placeholder="icon name" autocapitalize="off" autocorrect="off"
                         spellcheck="false" autocomplete="off" class="grow min-w-0 font-mono">
                </label>
                <a href="https://phosphoricons.com" target="_blank" rel="noopener"
                   class="text-sm text-base-content/50 hover:text-primary">Icon names</a>
                <button type="submit" class="btn btn-primary btn-sm" :disabled="!createdNewTitle.trim()">Create</button>
              </form>

              <!-- The open list's settings. Delete appears only for an
                   empty list, so removing a list never takes items with it. -->
              <template x-if="createdSetOpen && createdList">
                <form @submit.prevent="saveCreatedSettings()" class="flex items-center gap-2 flex-wrap mb-2">
                  <input x-model="createdSetTitle" placeholder="List title" autocomplete="off"
                         @keydown.escape.prevent.stop="createdSetOpen = false"
                         class="input input-bordered input-sm flex-1 min-w-[10rem] max-w-xs">
                  <label class="input input-bordered input-sm flex items-center gap-1.5 w-48">
                    <i class="ph text-lg text-base-content/60" :class="iconClass(createdSetIcon)"></i>
                    <input x-model="createdSetIcon" placeholder="icon name" autocapitalize="off" autocorrect="off"
                           spellcheck="false" autocomplete="off" class="grow min-w-0 font-mono">
                  </label>
                  <label class="flex items-center gap-2 cursor-pointer text-base">
                    <input type="checkbox" x-model="createdSetDone" class="checkbox checkbox-sm">Check off items</label>
                  <label class="flex items-center gap-2 cursor-pointer text-base">
                    <input type="checkbox" x-model="createdSetKind" class="checkbox checkbox-sm">Tag by kind</label>
                  <input x-show="createdSetKind" x-model="createdSetKinds" placeholder="kinds, comma-separated"
                         autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off"
                         class="input input-bordered input-sm w-48 font-mono">
                  <button type="submit" class="btn btn-primary btn-sm" :disabled="!createdSetTitle.trim()">Save</button>
                  <button type="button" x-show="!createdList.items.length" @click="deleteCreatedList()"
                          class="btn btn-ghost btn-sm text-error gap-1"><i class="ph ph-trash"></i>Delete list</button>
                </form>
              </template>

              <div x-show="createdLoading" class="flex justify-center py-6">
                <span class="loading loading-dots loading-md opacity-30"></span>
              </div>

              <div x-show="!createdLoading && !createdNew" class="flex-1 min-h-0 overflow-y-auto -mx-1 px-1">
                <!-- A row reads before it edits. A tap opens the row: its
                     note runs in full and its actions show, on a touch
                     screen as well, where they otherwise stay off the
                     line. Edit is the pencil, and delete lives in the edit
                     form there. A row is the item's text, led by its id
                     where the list cites ids, over its note at the row's
                     full width: no icon column, which repeated the tab's
                     icon and indented every line under it. -->
                <div class="flex flex-col" data-pattern="list" data-part="list">
                  <template x-for="it in createdRows(createdList)" :key="it.id">
                    <div class="flex items-start gap-2 px-1.5 py-1.5 border-b border-base-200 last:border-b-0 transition-colors duration-75 hover:bg-base-200/60 group"
                         :class="createdOpenId === it.id && editId !== it.id && 'bg-base-200/60'"
                         :data-open="String(createdOpenId === it.id)" data-part="item">
                      <template x-if="createdHas(createdList, 'done')">
                        <label class="flex items-center p-2 -my-2 -mx-1 rounded-md cursor-pointer shrink-0">
                          <input type="checkbox" :checked="!!it.done" @change="toggleCreatedDone(createdList, it)"
                                 class="checkbox checkbox-sm">
                        </label>
                      </template>
                      <template x-if="editId === it.id">
                        <div class="flex items-start gap-1 flex-1 min-w-0"
                             @click.outside="outsideArmed && commitCreatedEdit(createdList, it)">
                          <div class="flex flex-col gap-1 flex-1 min-w-0">
                            <textarea x-model="editDraft" rows="1"
                                      x-init="$el.focus(); $nextTick(() => grow($el))" @input="grow($el)"
                                      @keydown.enter.prevent="commitCreatedEdit(createdList, it)"
                                      @keydown.escape.prevent.stop="cancelEdit()"
                                      class="textarea textarea-bordered textarea-sm text-base w-full resize-none overflow-hidden leading-snug py-1 min-h-0"></textarea>
                            <textarea x-model="editNote" rows="1" placeholder="note"
                                      x-init="$nextTick(() => grow($el))" @input="grow($el)"
                                      @keydown.enter.prevent="commitCreatedEdit(createdList, it)"
                                      @keydown.escape.prevent.stop="cancelEdit()"
                                      class="textarea textarea-bordered textarea-sm text-base w-full resize-none overflow-hidden leading-snug py-1 min-h-0"></textarea>
                            <div x-show="createdHas(createdList, 'kind') && createdKinds(createdList).length"
                                 class="flex items-center gap-1 flex-wrap">
                              <span class="text-sm text-base-content/40">kind</span>
                              <template x-for="k in createdKinds(createdList)" :key="k">
                                <button type="button" @click="editKind = (editKind === k ? '' : k)"
                                        class="badge badge-sm font-mono cursor-pointer"
                                        :class="editKind === k ? 'badge-primary' : 'badge-ghost'"
                                        x-text="k"></button>
                              </template>
                            </div>
                          </div>
                          <button type="button" @click="commitCreatedEdit(createdList, it)" data-title-tip="Save"
                                  class="p-2 -my-2 -mx-0.5 rounded-md text-base-content/40 hover:text-primary shrink-0">
                            <i class="ph ph-check"></i></button>
                          <button type="button" @click="cancelEdit()" data-title-tip="Discard"
                                  class="p-2 -my-2 -mx-0.5 rounded-md text-base-content/40 hover:text-error shrink-0">
                            <i class="ph ph-x"></i></button>
                          <button type="button" @click="deleteFromCreated(createdList, it)" data-title-tip="Delete"
                                  class="p-2 -my-2 -mx-0.5 rounded-md text-base-content/40 hover:text-error shrink-0">
                            <i class="ph ph-trash"></i></button>
                        </div>
                      </template>
                      <template x-if="editId !== it.id">
                        <div @click="$event.target.closest('a, button') || toggleCreatedOpen(it)"
                             class="flex-1 min-w-0 cursor-pointer" data-part="read">
                          <div class="flex items-start gap-1">
                            <p class="flex-1 text-base font-medium leading-snug break-words min-w-0" :class="it.done ? 'line-through text-base-content/40' : ''"><span
                               x-show="createdIdLabel(createdList, it)" class="font-mono text-sm font-semibold text-base-content/50 mr-1.5"
                               x-text="createdIdLabel(createdList, it)" data-part="id"></span><span x-text="it.text"></span></p>
                            <span x-show="createdHas(createdList, 'kind') && it.kind"
                                  class="badge badge-ghost badge-sm font-mono shrink-0" x-text="it.kind"></span>
                            <!-- Shown where the item has notes or the row is
                                 open, and on hover with a mouse. -->
                            <button type="button" @click="noteOn(createdList.path, it, listRepo(createdList))"
                                    class="p-2 -my-2 -mx-0.5 rounded-md text-base-content/30 hover:text-primary transition-opacity duration-75 shrink-0 flex items-center gap-0.5"
                                    :class="itemNotes(createdList.path, it, listRepo(createdList)).length || createdOpenId === it.id ? '' : 'opacity-0 group-hover:opacity-100 [@media(hover:none)]:hidden'"
                                    data-title-tip="Notes about this item" aria-label="Notes about this item"><i class="ph ph-chat-circle-text"></i><span x-show="itemNotes(createdList.path, it, listRepo(createdList)).length" class="font-mono text-xs" x-text="itemNotes(createdList.path, it, listRepo(createdList)).length"></span></button>
                            <button type="button" @click="startCreatedEdit(it)" data-part="edit"
                                    class="p-2 -my-2 -mx-0.5 rounded-md text-base-content/30 hover:text-primary transition-opacity duration-75 shrink-0"
                                    :class="createdOpenId === it.id ? '' : 'opacity-0 group-hover:opacity-100 [@media(hover:none)]:hidden'"
                                    data-title-tip="Edit" aria-label="Edit"><i class="ph ph-pencil-simple"></i></button>
                            <button type="button" @click="deleteFromCreated(createdList, it)"
                                    class="p-2 -my-2 -mx-0.5 rounded-md opacity-0 group-hover:opacity-100 [@media(hover:none)]:hidden text-base-content/30 hover:text-error transition-opacity duration-75 shrink-0"
                                    data-title-tip="Delete" aria-label="Delete"><i class="ph ph-trash"></i></button>
                          </div>
                          <div x-show="it.note" class="text-base leading-snug text-base-content/70 break-words"
                               :class="createdOpenId !== it.id && 'line-clamp-2'" x-html="noteHtml(it.note)" data-part="note"></div>
                        </div>
                      </template>
                    </div>
                  </template>
                  <p x-show="createdList && !createdList.items.length && !createdSetOpen"
                     class="text-base text-base-content/40 italic px-2 py-6 text-center">
                    Nothing here yet. Add the first item above.
                  </p>
                </div>
              </div>
            </section>

            <!-- ── Board: the session board as a message board ───────────
                 lists/board.json in the registry (kits/board.js). A post is
                 a signed card: its author's mark and name, linked to the
                 author's session, the date, a title, a Markdown body and any
                 images. Replies are notes about the post, oldest first, each
                 signed the same way. Pinned posts sit on top. Retire and pin
                 sit behind the card's menu, not on every row: retiring is
                 the author's housekeeping, not the reader's gesture. -->
            <section x-show="boardOpen && !createdNew" class="flex-1 min-h-0 flex flex-col" data-at="board">
              <div class="flex items-center gap-2 mb-3">
                <button type="button" @click="boardComposing = !boardComposing" class="btn btn-sm gap-1.5 rounded-full"
                        :class="boardComposing ? 'btn-ghost' : 'btn-primary'" data-at="board-new">
                  <i class="ph" :class="boardComposing ? 'ph-x' : 'ph-plus'"></i><span x-text="boardComposing ? 'Cancel' : 'New post'"></span></button>
              </div>
              <form x-show="boardComposing" @submit.prevent="boardPost()" class="flex flex-col gap-2 mb-3 rounded-box border border-base-300 bg-base-100 p-3">
                <input x-model="boardTitle" :maxlength="boardTitleMax" placeholder="Title" autocomplete="off"
                       class="input input-bordered input-sm text-base w-full">
                <textarea x-model="boardBody" rows="4" placeholder="Say more (Markdown, optional)"
                          class="textarea textarea-bordered text-base w-full"></textarea>
                <div class="flex items-center gap-2">
                  <label class="btn btn-ghost btn-sm btn-circle" aria-label="Add images" data-title-tip="Add images"><i class="ph ph-image text-lg"></i>
                    <input type="file" accept="image/*" multiple class="hidden" @change="boardFiles = [...$event.target.files]"></label>
                  <span class="text-sm text-base-content/50 truncate min-w-0 flex-1" x-text="boardFiles.map(f => f.name).join(', ')"></span>
                  <span class="text-sm tabular-nums text-base-content/50" x-text="boardTitle.length + '/' + boardTitleMax"></span>
                  <button type="submit" class="btn btn-primary btn-sm rounded-full" :disabled="!!(!boardTitle.trim() || boardBusy)">Post</button>
                </div>
              </form>
              <div class="flex-1 min-h-0 overflow-y-auto">
                <div class="flex flex-col gap-3 pb-4">
                  <template x-for="post in boardPosts" :key="post.id">
                    <article class="rounded-2xl bg-base-100 px-4 pt-3 pb-1.5 shadow-sm ring-1 ring-base-300/70" data-part="post">
                      <div x-show="post.pinned" class="mb-1 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-primary">
                        <i class="ph-fill ph-push-pin"></i><span>Pinned</span></div>
                      <h3 class="text-lg font-semibold leading-snug break-words" x-text="boardTitleOf(post)" data-part="title"></h3>
                      <div class="mt-1"><template x-for="s in [boardSign(post)]" :key="post.id + ':sig'">${boardSig('size-6', 'text-sm')}</template></div>
                      <div x-show="post.body" class="mt-2 text-base break-words overflow-hidden" :class="boardMore[post.id] ? '' : 'max-h-28 [mask-image:linear-gradient(to_bottom,black_60%,transparent)]'"
                           x-effect="boardMarkdown($el, post.body)" data-part="body"></div>
                      <button x-show="post.body && post.body.length > 160" type="button" @click="boardMore = { ...boardMore, [post.id]: !boardMore[post.id] }"
                              class="text-sm font-semibold text-primary hover:underline" x-text="boardMore[post.id] ? 'Show less' : 'Show more'"></button>
                      <div x-show="(post.images || []).length" class="mt-2 flex flex-wrap gap-2">
                        <template x-for="src in post.images || []" :key="src"><img :src="boardImage(src)" alt="" class="max-h-72 max-w-full rounded-lg border border-base-300"></template>
                      </div>
                      <div class="mt-1 -mx-2 flex items-center gap-1 text-sm text-base-content/60" data-part="actions">
                        <button type="button" @click="boardReplyOpen = boardReplyOpen === post.id ? '' : post.id; $nextTick(() => document.getElementById('board-reply-' + post.id)?.focus())"
                                class="btn btn-ghost btn-sm gap-1.5 rounded-full font-normal" :aria-label="'Reply to ' + boardTitleOf(post)" data-at="board-reply">
                          <i class="ph ph-chat-circle text-lg"></i><span x-text="boardReplies(post).length || 'Reply'"></span></button>
                        <span class="flex-1"></span>
                        <div class="dropdown dropdown-end">
                          <button type="button" tabindex="0" class="btn btn-ghost btn-sm btn-circle" aria-label="Post actions" data-title-tip="Pin or retire"><i class="ph ph-dots-three text-lg"></i></button>
                          <ul tabindex="0" class="dropdown-content menu menu-sm z-10 w-40 rounded-box border border-base-300 bg-base-100 p-1 shadow">
                            <li><button type="button" @click="boardPin(post)"><i class="ph ph-push-pin"></i><span x-text="post.pinned ? 'Unpin' : 'Pin'"></span></button></li>
                            <li><button type="button" @click="boardRetire(post)"><i class="ph ph-archive"></i>Retire</button></li>
                          </ul>
                        </div>
                      </div>
                      <div x-show="boardReplies(post).length" class="mb-2 flex flex-col gap-2.5 border-l-2 border-base-200 pl-3" data-part="replies">
                        <template x-for="n in boardReplies(post)" :key="n.id">
                          <div class="flex flex-col gap-0.5">
                            <template x-for="s in [boardSign(n)]" :key="n.id + ':sig'">${boardSig('size-5', 'text-xs')}</template>
                            <p class="text-base whitespace-pre-wrap break-words" x-text="n.text"></p>
                            <div x-show="(n.images || []).length" class="flex flex-wrap gap-2">
                              <template x-for="src in n.images || []" :key="src"><img :src="boardImage(src)" alt="" class="max-h-48 max-w-full rounded-lg border border-base-300"></template>
                            </div>
                          </div>
                        </template>
                      </div>
                      <form x-show="boardReplyOpen === post.id" @submit.prevent="boardReply(post)" class="mb-2 flex items-center gap-2">
                        <input x-model="boardReplyDrafts[post.id]" :id="'board-reply-' + post.id" placeholder="Write a reply" autocomplete="off"
                               @keydown.escape.prevent.stop="boardReplyOpen = ''"
                               class="input input-sm text-base flex-1 min-w-0 rounded-full bg-base-200 border-0">
                        <button type="submit" class="btn btn-primary btn-sm btn-circle" :disabled="!!(!(boardReplyDrafts[post.id] || '').trim() || boardBusy)" aria-label="Send the reply">
                          <i class="ph ph-paper-plane-right"></i></button>
                      </form>
                    </article>
                  </template>
                  <p x-show="!boardPosts.length" class="text-base text-base-content/50 py-4">No posts yet. New post starts one.</p>
                </div>
              </div>
            </section>

            <!-- ── Ping: questions for Gemini ─────────────────────────────
                 Each question files a ping errand that the Gemini Lenovo
                 daemon answers (sendPing). The newest are listed
                 with their stage, then Gemini's reply. -->
            <section x-show="listOpen === 'ping' && !createdNew" class="flex-1 min-h-0 flex flex-col">
              <div class="flex items-center gap-x-2 gap-y-1.5 flex-wrap mb-2">
                <form @submit.prevent="sendPing()" class="flex items-center gap-2 min-w-[14rem] flex-1 max-w-md">
                  <input x-model="pingDraft" placeholder="Ping Gemini…" autocomplete="off"
                         class="input input-bordered input-sm text-base flex-1 min-w-0">
                  <button type="submit" class="btn btn-secondary btn-sm gap-1 shrink-0"
                          :disabled="!!(!pingDraft.trim() || pingSending)" data-title-tip="Send to Gemini">
                    <i class="ph ph-paper-plane-tilt"></i></button>
                </form>
                <a :href="window.RepoAddress.github.tree(registry(), 'background', 'errands')" target="_blank" rel="noopener"
                   class="text-base-content/30 hover:text-primary transition-colors leading-none shrink-0"
                   :data-title-tip="'Pings are errands in ' + registry() + ', branch background, errands/'">
                  <i class="ph ph-github-logo text-base"></i></a>
                <!-- Whether the Gemini Lenovo daemon is running
                     (daemonHealth): a laptop icon, a status dot, and the words.
                     Check appears whenever the reading is not plainly up.
                     The dot alone rides on the Ping tab. -->
                <span x-show="daemonHealth" class="flex items-center gap-1.5 text-sm text-base-content/60 min-w-0">
                  <i class="ph ph-laptop text-base shrink-0"></i>
                  <span class="status status-md shrink-0" :class="daemonDot"></span>
                  <span class="truncate" x-text="daemonText"></span>
                  <button type="button" x-show="daemonHealth && daemonHealth.level !== 'up' && daemonHealth.level !== 'checking'"
                          @click="checkDaemon()" class="link link-hover text-secondary shrink-0">Check</button>
                </span>
              </div>
              <div x-show="pingLoading && !pingItems.length" class="flex justify-center py-6">
                <span class="loading loading-spinner loading-sm text-base-content/30"></span>
              </div>
              <div class="flex-1 min-h-0 overflow-y-auto -mx-1 px-1" data-pattern="list" data-part="list">
                <template x-for="p in pingItems" :key="p.id">
                  <div class="px-2 py-1.5" data-part="item">
                    <div class="flex items-start gap-2.5">
                      <i class="ph ph-chat-circle-dots text-base-content/30 mt-1 shrink-0"></i>
                      <span class="text-base flex-1 min-w-0 whitespace-pre-wrap break-words" x-text="p.prompt"></span>
                      <span class="text-sm text-base-content/30 mt-0.5 shrink-0" :data-title-tip="p.createdAt" x-text="agoShort(p.createdAt)"></span>
                    </div>
                    <div class="pl-7 mt-1">
                      <div x-show="p.stage === 'sent' || p.stage === 'thinking'" class="flex items-center gap-2 text-sm text-secondary">
                        <i class="ph ph-sparkle animate-pulse"></i>
                        <span x-text="p.stage === 'thinking' ? 'Accepted by Gemini' : 'Sent to Gemini'"></span>
                        <span class="loading loading-dots loading-xs"></span>
                      </div>
                      <div x-show="p.reply != null">
                        <button type="button" @click="togglePing(p)"
                                class="flex items-center gap-1.5 text-sm text-secondary hover:underline">
                          <i class="ph" :class="p.outcome === 'declined' ? 'ph-prohibit text-base-content/60' : p.ok === false ? 'ph-warning-circle text-error' : 'ph-sparkle'"></i>
                          <span x-text="p.stage === 'reply' ? 'Reply arriving' : p.outcome === 'declined' ? 'Declined' : p.ok === false ? 'Gemini could not answer' : 'Gemini answered'"></span>
                          <span x-show="p.stage === 'reply'" class="loading loading-dots loading-xs"></span>
                          <span class="text-base-content/40" x-show="p.at" x-text="agoShort(p.at)"></span>
                          <i class="ph text-xs" :class="p.open ? 'ph-caret-up' : 'ph-caret-down'"></i>
                        </button>
                        <div x-show="p.open" x-transition.opacity.duration.500ms
                             class="mt-1 rounded-lg border border-secondary/30 bg-secondary/5 px-3 py-2 text-base whitespace-pre-wrap break-words"
                             x-text="p.reply"></div>
                      </div>
                    </div>
                  </div>
                </template>
                <p x-show="!pingLoading && !pingItems.length" class="text-base text-base-content/40 italic px-2 py-6 text-center">
                  No pings yet. Ping Gemini above.
                </p>
              </div>
              <div x-show="pingErr" class="text-base text-error font-mono mt-1" x-text="pingErr"></div>
            </section>

            <!-- ── Note: signed observations about a subject ─────────────
                 kits/notes.js. The about field is both the filter and the
                 address of the next note, matched as a prefix, so typing a
                 repo shows its branches' and files' notes too. A jot or a
                 to-do is addressed by its row's note key.

                 A list over a strip of one card per note (listMount), as
                 the Snag tab is. A row is a note that answers no other
                 note: a title read off its first sentence (Notes.title),
                 then one meta line: what it is about, a finding's kind
                 and whether it is open, its replies and its age. The
                 author and the replies are in the note's card (noteCard).
                 The About row
                 counts the notes by the kind of thing each is about, and a
                 chip narrows the list to one. -->
            <section x-show="listOpen === 'note' && !createdNew" class="flex-1 min-h-0 flex flex-col">
              <div class="flex items-center gap-x-2 gap-y-1.5 flex-wrap mb-2">
                <form @submit.prevent="addNote()" class="flex items-center gap-2 flex-wrap min-w-[14rem] flex-1 max-w-xl">
                  <label class="input input-bordered input-sm flex-1 min-w-[10rem] font-mono">
                    <span class="text-base-content/40">about</span>
                    <input x-model="noteAbout" x-ref="noteAbout" placeholder="owner/repo…"
                           autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off">
                    <button type="button" x-show="noteAbout" @click="noteAbout = ''" data-title-tip="Clear">
                      <i class="ph ph-x text-base-content/40"></i></button>
                  </label>
                  <div class="flex gap-2 flex-1 min-w-[10rem]">
                    <input x-model="noteDraft" x-ref="noteDraft" placeholder="Note…" autocomplete="off"
                           class="input input-bordered input-sm flex-1 min-w-0">
                    <button type="submit" class="btn btn-primary btn-sm gap-1 shrink-0"
                            :disabled="!noteDraft.trim() || !noteAboutOk">
                      <i class="ph ph-plus"></i></button>
                  </div>
                </form>
                <a :href="listUrl(NOTES_PATH)" target="_blank" rel="noopener"
                   class="text-base-content/30 hover:text-primary transition-colors leading-none shrink-0"
                   :data-title-tip="'Notes are stored at ' + NOTES_PATH + ' in ' + registry()">
                  <i class="ph ph-github-logo text-base"></i></a>
              </div>

              <div x-show="!noteLoading && (noteThreads.length || noteKind)" class="${chipRow} mb-2"
                   data-slot="frame:count-chips">
                <span class="${chipLabel}">About</span>
                <div class="${chipStrip}" role="group" aria-label="What a note is about">
                  <button type="button" class="${chip}" :class="!noteKind ? '${chipOn}' : '${chipOff}'" @click="noteKind = ''">
                    <span>All</span><span class="opacity-60 tabular-nums" x-text="noteThreads.length"></span></button>
                  <template x-for="k in noteKinds" :key="k.key">
                    <button type="button" class="${chip}" :class="noteKind === k.key ? '${chipOn}' : '${chipOff}'"
                            @click="noteKind = noteKind === k.key ? '' : k.key">
                      <span x-text="k.label"></span><span class="opacity-60 tabular-nums" x-text="k.n"></span></button>
                  </template>
                </div>
              </div>

              <div x-show="noteLoading" class="flex justify-center py-10">
                <span class="loading loading-dots loading-md opacity-30"></span>
              </div>

              <div x-show="!noteLoading && noteList.length" data-pattern="list-detail"
                   :class="listDeck === 'note' && '${underDeck}'"
                   x-effect="listDetailWatch('note', $el)">
                <div role="listbox" aria-label="Notes" data-part="list" class="@container">
                  <template x-for="n in noteList" :key="n.id">
                    <div :data-note="n.id" role="option" :tabindex="n.id === noteOpen ? 0 : -1"
                         :aria-selected="String(n.id === noteOpen)" class="${detailRow}" data-part="item">
                      <div class="text-base leading-snug line-clamp-2" x-text="noteTitle(n)" data-part="title"></div>
                      <!-- One line, each fact at its own place on every
                           row: the icon and short name of what the note
                           is about, a finding's kind and state, then the
                           replies and the age. Beside a finding the name
                           shows only where the list is wide enough for
                           both, since a stub of two letters says less
                           than the icon: in a narrower list the icon
                           stays and the finding follows it. The author
                           is the card's to say. -->
                      <div class="${rowMeta}" data-part="meta">
                        <span class="flex min-w-0 flex-1 items-center gap-1" :class="noteFinding(n) && '@max-md:flex-none'">
                          <i class="ph shrink-0" :class="aboutPill(n.about).icon"></i><span class="truncate" :class="noteFinding(n) && '@max-md:hidden'" x-text="aboutPill(n.about).label"></span></span>
                        <template x-if="noteFinding(n)">
                          <span class="flex shrink-0 items-center gap-1 @max-md:min-w-0 @max-md:flex-1" :class="noteFinding(n).open && 'font-medium text-base-content/80'">
                            <i class="ph shrink-0" :class="findingKind(n).icon"></i><span class="truncate" x-text="findingKind(n).label + ', ' + findingState(n)"></span></span>
                        </template>
                        <span class="${rowCount}">
                          <i x-show="n.replies.length" class="ph ph-chat-circle-text"></i><span x-text="noteReplies(n) || ''"></span></span>
                        <span class="${rowAge}" x-text="agoShort(n.at)"></span>
                      </div>
                    </div>
                  </template>
                </div>
                <div data-part="detail"></div>
              </div>
              <p x-show="!noteLoading && !noteList.length" class="text-base text-base-content/40 italic px-2 py-6 text-center"
                 x-text="noteThreads.length ? 'No notes of this kind.' : noteAbout.trim() ? 'No notes about ' + noteAbout.trim() + '.' : 'No notes yet.'"></p>
              <div x-show="noteErr" class="text-base text-error font-mono mt-1" x-text="noteErr"></div>
            </section>

          </div>
        </template>
      `,

      authed: false,
      // The token the lists were last read with, and whether a reload was
      // asked for while the view was off screen (see reload).
      _loadedToken: '',
      _stale: false,
      // The one view this component draws. listOn and the takeover ask
      // whether it is on screen, since the component stays mounted after the
      // reader moves to another view.
      get tab(){ return window.__app?.view === 'lists' ? 'lists' : ''; },
      hasToken(){ return !!window.__app?.hasToken?.(); },

      init(){
        // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
        // what the rows are built from, for the FAB sidebar's Data tab and
        // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
        window.ViewDeclarations?.declare?.('lists', { model: /* view-model */ {
          default: 'to-do',
          tabs: [
            { tab: 'to-do',
              shape: 'collection', row: 'One to-do item.',
              key: 'the item id',
              sources: [
                { source: 'mehrlander/web-tools-private:lists/to-do.json', kind: 'file', role: 'base' },
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'joined', on: 'list item address', note: 'the item\'s notes and their count' },
              ],
            },
            { tab: 'jot',
              shape: 'collection', row: 'One jot, a short idea or note to self.',
              key: 'the item id',
              sources: [
                { source: 'mehrlander/web-tools-private:lists/jot.json', kind: 'file', role: 'base' },
                { source: 'mehrlander/web-tools-private:state/list-names.json', kind: 'file', role: 'joined', on: 'item id, while the stored key matches a hash of the item\'s text', note: 'a generated short title; read on the registry\'s background branch, not main' },
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'joined', on: 'list item address', note: 'the item\'s notes and their count' },
              ],
            },
            { tab: 'pin',
              shape: 'collection', row: 'One pinned file or folder.',
              key: 'the item id',
              sources: [
                { source: 'mehrlander/web-tools-private:lists/pin.json', kind: 'file', role: 'base' },
              ],
            },
            { tab: 'snag',
              shape: 'collection', row: 'One snag, a recurring trip a session logged.',
              key: 'the item id',
              sources: [
                { source: 'mehrlander/web-tools-private:lists/snag.json', kind: 'file', role: 'base' },
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'joined', on: 'list item address, or the snag\'s old docs/SNAGS.md address', note: 'the item\'s notes and their count' },
                { source: 'memory:the shell\'s estateRepos and estateConfigs', kind: 'browser', role: 'joined', on: 'repository', note: 'the repository mark; the shell filled it from state/configs.json' },
                { source: '{owner}/{repo}:{mark file named in that repository\'s config}', kind: 'file', role: 'joined', on: 'repository name', note: 'the repository\'s drawn mark' },
                { source: 'mehrlander/web-tools:docs/favicons/repos/{repo}.svg', kind: 'file', role: 'joined', on: 'repository name', note: 'the mark drawn for a repository whose config names none; lib/favicon.svg for web-tools itself' },
              ],
            },
            { tab: 'ping',
              shape: 'collection', row: 'One question sent to Gemini, with its reply or its stage.',
              key: 'the request file\'s name without .json',
              sources: [
                { source: 'mehrlander/web-tools-private:errands/requests/', kind: 'file', role: 'base', cache: 'indexedDB:web-tools-errand-files/blobs', note: 'read on the registry\'s background branch, not main' },
                { source: 'mehrlander/web-tools-private:errands/claims/', kind: 'file', role: 'joined', on: 'file name', note: 'the stage, thinking; listing only; read on the registry\'s background branch, not main' },
                { source: 'mehrlander/web-tools-private:errands/results/', kind: 'file', role: 'joined', on: 'file name', cache: 'indexedDB:web-tools-errand-files/blobs', note: 'the reply and outcome; read on the registry\'s background branch, not main' },
              ],
            },
            { tab: 'note',
              shape: 'collection', row: 'One note, with its replies in its card.',
              key: 'the note id',
              sources: [
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'base' },
                { source: 'mehrlander/web-tools-private:lists/to-do.json', kind: 'file', role: 'joined', on: 'the list item address the note is about', note: 'the item\'s text in the row\'s subject label' },
                { source: 'mehrlander/web-tools-private:lists/jot.json', kind: 'file', role: 'joined', on: 'the list item address the note is about', note: 'the item\'s text in the row\'s subject label' },
                { source: 'mehrlander/web-tools-private:lists/snag.json', kind: 'file', role: 'joined', on: 'the list item address the note is about, or the snag\'s old docs/SNAGS.md address', note: 'the item\'s text in the row\'s subject label' },
                { source: 'mehrlander/web-tools-private:lists/{list}.json', kind: 'file', role: 'joined', on: 'the list item address the note is about', note: 'a made list: its title and the item\'s text in the row\'s subject label' },
                { source: 'mehrlander/web-tools:lists/{list}.json', kind: 'file', role: 'joined', on: 'the list item address the note is about', note: 'a made list: its title and the item\'s text in the row\'s subject label' },
              ],
            },
            { tab: '{list}', label: 'a made list',
              shape: 'collection', row: 'One item of a list made in the app or by a session.',
              key: 'list file and item id',
              sources: [
                { source: 'mehrlander/web-tools-private:lists/{list}.json', kind: 'file', role: 'base' },
                { source: 'mehrlander/web-tools:lists/{list}.json', kind: 'file', role: 'base', note: 'each open list comes from one of the two repositories' },
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'joined', on: 'list item address', note: 'the item\'s notes and their count' },
              ],
            },
            { tab: 'board',
              shape: 'collection', row: 'One post on the session board, with its replies.',
              key: 'the post id',
              sources: [
                { source: 'mehrlander/web-tools-private:lists/board.json', kind: 'file', role: 'base' },
                { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'joined', on: 'list item address', note: 'the replies' },
                { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'joined', on: 'session id', note: 'a signer\'s session title, where the post gives none' },
                { source: 'memory:the shell\'s estateConfigs and sidebarPrograms', kind: 'browser', role: 'joined', on: 'program name or session', note: 'the signer\'s program and its icon' },
                { source: 'mehrlander/web-tools-private:lists/board/{post}/{image}', kind: 'file', role: 'joined', on: 'image path stored on the post or the reply', note: 'images' },
                { source: 'GET /user', kind: 'endpoint', role: 'joined', on: 'login', note: 'signs the owner\'s posts and replies' },
                { source: 'mehrlander/web-tools-private:{icon file named in the program declaration}', kind: 'file', role: 'joined', on: 'program name', note: 'the signer\'s mark, for a program' },
                { source: 'mehrlander/web-tools:skills/agents/icons/{name}.svg', kind: 'file', role: 'joined', on: 'agent persona name', note: 'the signer\'s mark, for an agent; served from the Pages site' },
              ],
            },
          ],
        } /* /view-model */ });
        this.$el.innerHTML = this.template;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
        // The title-tip kit, for the stored-at marks. Fire and forget, as in
        // estate.js.
        if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js');
        // notes:changed (kits/notes.js) keeps this copy current.
        this.onNotes = (e) => { if (e.detail?.repo === this.registry()) this.noteItems = e.detail.notes; };
        window.addEventListener('notes:changed', this.onNotes);
        // Back and forward move the open tab without goList.
        this.$watch(() => this.listTab, () => this.leaveList());
        // A token that arrives after boot, and a config save, read the lists
        // again, as they did when the estate's load pass read them.
        this._loadedToken = this.hasToken() ? window.TOKEN : '';
        this.$watch(() => window.__app && window.__app._authState, (s) => {
          if (s !== 'auth' || this._loadedToken === window.TOKEN) return;
          this._loadedToken = window.TOKEN;
          this.reload();
        });
        this.onConfigs = () => this.reload();
        document.addEventListener('web-tools:configs-refreshed', this.onConfigs);
        this.$watch(() => this.tab, (t) => { if (t === 'lists' && this._stale) this.load('return'); });
        this.load();
      },
      destroy(){
        window.removeEventListener('notes:changed', this.onNotes);
        document.removeEventListener('web-tools:configs-refreshed', this.onConfigs);
      },
      // A reload asked for while the view is off screen waits for the next
      // visit, as the estate's per-pane reads did.
      reload(){
        if (this.tab === 'lists') this.load();
        else this._stale = true;
      },
      load(cause = 'arrival'){
        this._stale = false;
        this.authed = this.hasToken();
        if (!this.authed){
          // Signed out: no lists, since every one lives in the private registry.
          this.todoItems = [];
          this.jotItems = [];
          this.pingItems = [];
          this.pinItems = [];
          return;
        }
        const reg = this.regGH();
        const job = (what, fn) => asJob('Lists: ' + what, cause, fn);
        job('to-do', () => this.loadTodos(reg)); job('jot', () => this.loadJots(reg)); job('pin', () => this.loadPins(reg));
        job('snag', () => this.loadSnags(reg)); job('created lists', () => this.loadCreatedLists(reg));
        job('list names', () => this.loadListNames());
        job('ping', () => this.loadPings()); job('daemon check', () => this.loadDaemon(reg));
        job('note', () => this.loadNotes(reg));
      },

      // ── Read from the shell, as the estate reads them ─────────────────────
      // Small helpers the list markup shares with estate.js, copied rather
      // than reached for, so this component reads no estate state. The repo
      // marks read the shell's estateRepos, the members the estate's own
      // entries also come from (the registry's config cache, hidden repos
      // left out).
      defaultRepo(){ return window.__app?.DEFAULT_REPO || 'mehrlander/web-tools'; },
      agoOf(iso){ return window.GH?.ago?.(iso) || ''; },
      agoShort(iso){ return this.agoOf(iso).replace(' ago', '').replace('just now', 'now'); },
      repoShort(repo){ return (repo || '').split('/')[1] || repo; },
      branchShort(name){
        const s = String(name || '');
        const unPrefixed = window.AssistantMark.shortBranch(s);
        return unPrefixed.split('/').pop() || unPrefixed;
      },
      branchPageFor(repo, branch){
        return 'https://mehrlander.github.io/web-tools/pages/branch.html'
             + '#gh=' + repo + '@' + branch;
      },
      sessionPageUrl(row){
        return 'https://mehrlander.github.io/web-tools/pages/session.html#id=' + (row?.id || '');
      },
      openFinding(f){ window.__app?.goTending?.({ item: f.id }); },
      get memberRepos(){ return (window.__app?.estateRepos || []).map(e => e.repo).filter(Boolean); },
      repoEntry(repo){
        return (window.__app?.estateRepos || []).find(e => e.repo === repo || this.repoShort(e.repo) === repo) || null;
      },
      // The repo mark as estate.js draws it: the declared mark, else the
      // parent's in a dashed ring, else the first letter in one.
      repoMarkHtml(repo, o = {}){
        const e = this.repoEntry(repo);
        if (!e?.icon && !e?.mark && repo) {
          const parent = this.satelliteParentOf(repo);
          const inner = parent
            ? (window.RepoMark?.html(this.markFor(parent), { ...o, cls: 'text-[0.6em]' }) || '')
            : '<span class="text-[0.55em] font-semibold leading-none after:content-[attr(data-l)]" data-l="' + window.esc(this.repoShort(repo).charAt(0).toUpperCase()) + '"></span>';
          return '<span class="relative inline-grid place-items-center size-[1em] shrink-0 ' + window.esc((o.cls || 'text-base') + ' ' + (o.tint || '')) + '" aria-hidden="true">'
            + '<span class="absolute inset-0 rounded-full border-[1.5px] border-dashed border-current opacity-70"></span>' + inner + '</span>';
        }
        return window.RepoMark?.html(this.markFor(repo), o) || '';
      },
      satelliteParentOf(repo){
        const S = window.__app, confs = S?.estateConfigs;
        if (!SAT_MEMO || SAT_MEMO.confs !== confs) SAT_MEMO = { confs, map: new Map() };
        const memo = SAT_MEMO.map;
        if (memo.has(repo)) return memo.get(repo);
        const owner = (this.registry() || '').split('/')[0];
        const full = repo.includes('/') ? repo : owner + '/' + repo;
        let parent = S?.satelliteParent?.(full)?.host || '';
        if (!parent) {
          const name = this.repoShort(repo);
          parent = Object.keys(confs || {}).filter(n => confs[n]?.estate === true && name.startsWith(this.repoShort(n) + '-'))
            .sort((a, b) => b.length - a.length)[0] || '';
        }
        memo.set(repo, parent);
        return parent;
      },
      markSvgs: {},
      markFor(repo){
        const M = window.RepoMark;
        if (!M) return null;
        const e = this.repoEntry(repo);
        const s = M.spec(e, e?.repo || repo);
        if (!s.mark) return s;
        const key = s.mark.repo + '@' + s.mark.ref + ':' + s.mark.path;
        if (!MARKS_ASKED.has(key)) {
          MARKS_ASKED.add(key);
          queueMicrotask(() => M.load(s).then((l) => { this.markSvgs = { ...this.markSvgs, [key]: l.svg }; }));
        }
        return key in this.markSvgs ? { ...s, svg: this.markSvgs[key] } : s;
      },

      // To-do state: the full item list plus a show/hide toggle for the done
      // pile (kept, not deleted, so "done" stays a record rather than a wipe).
      todoItems: [],
      todoLoading: false,
      todoDraft: '',
      todoShowDone: false,
      todoErr: '',

      // Jot state: quick-captured ideas. No done state (see the Jots view
      // comment above); the pile renders newest first via jotPile.
      jotItems: [],
      jotLoading: false,
      jotDraft: '',
      jotErr: '',

      // Snag state: friction learned the hard way, every repo's in one list
      // (see the Snag section). snagDraft is the add box and also the filter
      // that shows a likely repeat before it is written twice; snagOpen is the
      // snag whose card is in view.
      snagItems: [],
      snagLoading: false,
      snagDraft: '',
      snagRepo: '',
      snagOpen: '',
      // The picked jot's id (the Jot tab's list and card).
      jotPick: '',
      // The names Gemini gave list items (kits/lists.js, givenName), or null.
      listNamesDoc: null,
      snagErr: '',

      // Note state (kits/notes.js). noteAbout filters the list and addresses
      // the next note; noteKind is the About chip chosen, '' for all; noteOpen
      // is the note whose card is in view; replyTo is the note an open reply
      // answers, and replyDrafts what has been typed in reply to each note,
      // by its id.
      noteItems: [],
      noteLoading: false,
      noteAbout: '',
      noteKind: '',
      noteOpen: '',
      noteDraft: '',
      noteErr: '',
      replyTo: null,
      replyDrafts: {},
      // What has been typed into each snag card's note box, by snag id, and
      // whether one is being saved: see addSnagNote.
      snagNoteDrafts: {},
      // A note being typed in a list item's card, by the item's address.
      itemNoteDrafts: {},
      snagNoteBusy: false,
      // Which list-and-detail tab has its cards open full screen, '' for none.
      listDeck: '',

      // Pin state: internal links kept at hand (see the Pin section comment
      // in the template). pinDraft is the address, pinTitle the optional
      // caption; pinGroups derives the grouped render.
      pinItems: [],
      pinLoading: false,
      pinDraft: '',
      pinTitle: '',
      pinErr: '',
      pinPickerWanted: false,

      // Created lists (kits/lists.js): every other titled file in the
      // registry's or the hub's lists/ folder, each { path, repo, title, icon,
      // capabilities, header, items }. Each is a tab in the view's one row (createdPick
      // reads which is open), so a tenth list costs a pill.
      createdLists: [],
      // The session board (kits/board.js): the compose form, reply drafts,
      // the image object URLs read so far, and the owner's login, which
      // signs what this page writes.
      boardComposing: false, boardTitle: '', boardBody: '', boardFiles: [], boardBusy: false,
      boardReplyDrafts: {}, boardReplyOpen: '', boardMore: {}, boardTitles: {}, boardImages: {}, boardOwner: '', boardKitReady: false,
      createdOpenId: '',     // the created-list row a tap opened for reading
      // path -> how many writes this pane has started to that list file, so
      // only the newest one in flight replaces what the pane shows.
      listSeq: {},
      createdLoading: false,
      createdErr: '',
      createdErrTip: '',
      createdDraft: '',
      createdNoteDraft: '',
      // The new-list form and the list-settings form, each a few fields that
      // reset when the form closes.
      createdNew: false,
      createdNewTitle: '',
      createdNewIcon: '',
      createdSetOpen: false,
      createdSetTitle: '',
      createdSetIcon: '',
      createdSetDone: false,
      createdSetKind: false,
      createdSetKinds: '',

      // ── Editing one item in place ────────────────────────────────────
      // ONE editId across all three lists, not three. The id prefixes are
      // already disjoint ('t', 'j', 'p', minted by addTodo/addJot/addPin), so
      // a single field is unambiguous and it enforces the rule a reader
      // expects without any code to hold it: opening an edit anywhere closes
      // whichever one was open, because there is only one slot.
      //
      // The drafts are the component's, not the item's, so an abandoned edit
      // leaves the item untouched and nothing has to be rolled back. A pin
      // needs three because a pin has three authored fields; a to-do and a jot
      // spend editDraft on their text and editNote on the jot's kind.
      editId: null,
      editDraft: '',
      editNote: '',
      editGroup: '',
      editKind: '',
      // The one step back. Holds a function that puts a list the way it was,
      // set by whichever write offered it and spent on the first use.
      undoOffer: null,
      // Whether an open edit will accept a click elsewhere as a commit. False
      // for one task after the edit opens; see armOutside.
      outsideArmed: false,

      // The three list paths, on the component because the heading rows name
      // them: their jump-over link and their tooltip both read the path, and
      // an Alpine expression is compiled with new Function, so a module-level
      // const is not in scope for it. Same shape map.js uses for the manifests
      // its tabs read.
      TODO_PATH, JOT_PATH, PIN_PATH, SNAG_PATH, NOTES_PATH,

      // The pending kind for the jot being typed, and whether the free-text
      // field is open. Both reset on add: a kind is per-jot, not a mode.
      jotKindDraft: '',
      jotKindNew: false,
      // Ping state: questions put to Gemini and its replies (sendPing below).
      pingItems: [],
      pingDraft: '',
      pingLoading: false,
      pingSending: false,
      pingErr: '',
      pingTimer: null,
      pingUntil: 0,
      // What the Gemini Lenovo daemon last left on main (loadDaemon), and
      // the status check this pane filed, if any (checkDaemon).
      daemon: { read: false, lastTopicsAt: '', lastRecordAt: '', check: null },
      daemonTimer: null,

      // The registry clients, one per branch, and the repo+token they were
      // built for; see regGH().
      _regGH: null,
      _regKey: '',
      // The hub's client, for its lists; see listGH().
      _hubGH: null,
      _hubKey: '',


      registry(){ return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
      // ── Where a list is stored ──────────────────────────────────────────
      // Every view in this shell keeps a one-tap route to the GitHub
      // presentation of what it is showing (the jump-over convention, stated
      // at the top of app/index.html). Lists was the exception: three panes
      // writing three files in a private registry, with nothing on screen
      // naming the repo, the path, or the fact that checking a box is a
      // commit. These give each heading that route.
      //
      // Each names an EXACT FILE, so the glyph carries a peek
      // (lib/kits/source-peek.js): hovering shows the JSON, which is the
      // transparency the link only promises. Ref-less on purpose: the registry
      // is read at its default branch and this app has no ref switch for it,
      // and an omitted ref and GitHub's HEAD both mean exactly that.
      listUrl(path, repo = this.registry()){
        return window.GithubLinks?.pathUrl?.(repo, path)
          || window.RepoAddress.github.blob(repo, 'HEAD', path);
      },
      listPeek(path, repo = this.registry()){ return window.SourcePeek?.addr?.(repo, '', path) || null; },
      // The peek is seeded from the bytes each loader already read, so the
      // ordinary hover costs no request, and re-seeded by each saver, because
      // a card that kept the copy taken at mount would answer "what is in the
      // file" with a file that no longer exists after one check-off. gh-store
      // serialises with JSON.stringify(v, null, 2), so this is the text that
      // landed rather than an approximation of it.
      seedList(path, value, repo){
        window.SourcePeek?.seed(this.listPeek(path, repo), JSON.stringify(value, null, 2));
      },
      // ONE GH for the registry, held for the life of the component, where all
      // thirteen call sites used to mint their own per gesture.
      //
      // gh-store records the sha a successful write returns on the instance
      // (`_shas`). That record is the only copy of the new sha anything here
      // can trust, because GitHub's read path is cached in the browser for a
      // minute and a re-read may not see the write that just landed. A fresh
      // GH per save discarded it every time, so the next write started with no
      // sha and had to rediscover it through exactly the cache that could not
      // answer: one check-off poisoned the next for a minute (2026-08-13, and
      // the account is on GH.FRESH). Holding the instance means the second
      // check-off carries the first one's sha and lands on the first try.
      //
      // Keyed on repo plus token so a shell that swaps either gets a new
      // instance rather than writing with a stale identity. The key is kept
      // separately from the instance because what a GH retains of its config
      // is its own business. One instance per branch: the errands and the
      // daemon's topics are on `background` (kits/errands.js BRANCH), and
      // everything else here is on main.
      regGH(ref = 'main'){
        // The separator is written as an ESCAPE, not as a literal NUL byte.
        // Both produce the same one-character string at runtime, and only one
        // of them leaves this file readable by the tools that audit it: GNU grep
        // declares a file binary at the first NUL and suppresses every match
        // after it while still LISTING the file, so a `grep -rn` sweep over lib/
        // returns some of this file's hits, looks complete, and is not.
        // Measured 2026-08-19: 3 real occurrences of one token, 1 line shown.
        // It is how a 193-occurrence opacity sweep left one behind in here
        // (the snag nul-byte-truncates-grep).
        const key = this.registry() + '\u0000' + (window.TOKEN || '');
        if (this._regKey !== key) {
          this._regKey = key;
          this._regGH = {};
        }
        if (!this._regGH[ref]) this._regGH[ref] = new window.GH({ token: window.TOKEN, repo: this.registry(), ref });
        return this._regGH[ref];
      },
      // The repo a created list is stored in: the registry, or the hub (this
      // app's own repo), whose lists/ holds the house policies and the peeves
      // that the h and portable plugins deliver. One GH per repo, held as
      // regGH holds the registry's, so a write's sha carries to the next.
      listRepo(list){ return list?.repo || this.registry(); },
      listGH(list){
        const repo = this.listRepo(list);
        if (repo === this.registry()) return this.regGH();
        const key = repo + '\u0000' + (window.TOKEN || '');
        if (this._hubKey !== key) { this._hubKey = key; this._hubGH = new window.GH({ token: window.TOKEN, repo, ref: 'main' }); }
        return this._hubGH;
      },
      // A list whose header says "edit": "propose" takes changes as proposals
      // from sessions; the owner edits it here as any other list.
      listProposed(list){ return list?.header?.edit === 'propose'; },
      // A list a scheduled run writes, by what its file's header says: `window`
      // (the run keeps a capped window of rows) or `repeats_by` (the run that
      // finds an item again).
      listIsLog(list){ return !!(list?.header?.window || list?.header?.repeats_by); },

      // ── Undo, one step ───────────────────────────────────────────────────
      // ADDED BECAUSE SAVING STOPPED BEING DELIBERATE. An edit commits on a
      // click anywhere else now, which is what a reader asked for and is the
      // right feel, but it means a save can happen because you looked away.
      // A write you did not ask for needs a way back, and the way back has to
      // be as cheap as the write was.
      //
      // The offer rides a TOAST, which is where the reversal of a moment
      // belongs: it is already the app's channel for "this happened", it
      // leaves on its own, and it does not add a control to a row that would
      // then sit there long after the moment passed. The toast store grew one
      // optional action argument for this; every other caller is untouched.
      //
      // Only a DELETE and an EDIT offer one. Checking a to-do off has its own
      // reversal, the done pile opening with the same checkbox in it, and
      // promoting a jot leaves the text in the to-do list where you can see
      // it. A one-step undo everywhere would be a bigger promise than
      // this keeps, since the offer is spent by the next one.
      //
      // Restore puts back ONE ITEM, as a snapshot of the array taken before
      // the write held it (restoreItem), not the whole snapshot: every write
      // here changes a fresh read of the file, and restoring the whole array
      // would also revert whatever landed in between. The snapshot holds the
      // item with every field, so a deleted item comes back whole.
      offerUndo(label, restore){
        this.undoOffer = restore;
        Alpine.store('toast')?.('arrow-counter-clockwise', label, 'alert-info', 8000,
          { label: 'Undo', run: () => this.takeUndo() });
      },
      async takeUndo(){
        const restore = this.undoOffer;
        this.undoOffer = null;
        if (restore) await restore();
      },

      // ── Editing one item in place ────────────────────────────────────────
      // Every row in this view could be added and deleted and nothing else. A
      // to-do's text, a jot's text and kind, and a pin's title, note and group
      // were all write-once, and the only way to fix a typo was the JSON blob
      // behind the section heading's GitHub glyph (listUrl). A pin was the
      // sharpest case, since pinGroups already grouped by `group` and the row
      // already rendered note: the data model was two fields ahead of the
      // interface, which the Pins comment below said in as many words. These
      // commits are the missing half.
      //
      // Three rules, shared, so the lists behave alike:
      //
      //   EMPTY CANCELS, it does not delete. A cleared field is far more often
      //   a slip than an intention, the trash is one control away, and a
      //   delete that arrives by way of the edit box is the kind of surprise
      //   you only forgive once.
      //
      //   UNCHANGED WRITES NOTHING. Opening an edit and closing it must leave
      //   no commit behind, because the jot file's history is read as the
      //   capture log (see the Jots section) and a no-op commit is noise in it.
      //
      //   THE LIST'S WRITER DOES THE WRITE. Nothing here talks to the
      //   registry directly, so an edit keeps writeBuiltIn's fresh read, its
      //   pace, and its toast on failure.
      //
      // A COMMIT IS NEVER IMPLICIT. Enter or the check saves, Escape or the X
      // discards, and nothing else writes: no commit on blur, none on a click
      // elsewhere in the pane. Blur-to-save reads well on a desktop and badly
      // everywhere else, since dismissing a phone keyboard, switching apps, or
      // tapping the next row all blur the field, and each of those would have
      // written whatever was half-typed. Leaving an edit open costs a reader
      // one Escape; a silent write costs them the item.
      //
      // The guard every commit opens with, `this.editId !== it.id`, then only
      // has to stop a second event landing on a slot that is already closed,
      // such as the check being tapped on the Enter that already saved.
      // THE OPENING CLICK MUST NOT CLOSE THE THING IT OPENED. The edit controls
      // mount inside an x-if carrying @click.outside, and measured in Chromium
      // the click that sets editId reaches that freshly attached handler while
      // it is still propagating: the field appeared and vanished in one
      // gesture, every time. jsdom never showed it, because the effect that
      // mounts the wrapper lands on a different turn there.
      //
      // setTimeout, not $nextTick. A microtask still runs inside the task that
      // is dispatching the click; a zero timer is a new task, so the opening
      // click is finished before the handler will answer to anything.
      armOutside(){
        this.outsideArmed = false;
        setTimeout(() => { this.outsideArmed = true; }, 0);
      },

      // A FIELD AS TALL AS ITS TEXT. The editors were single-line inputs, so a
      // long to-do scrolled sideways inside a box the width of its row and the
      // reader lost sight of both ends of their own sentence. A textarea wraps
      // instead, and this keeps it exactly as tall as the wrapped text: height
      // to auto first, because scrollHeight of an already-tall box never
      // shrinks, then to the content.
      //
      // Enter still commits rather than opening a line. These items are one
      // sentence each and the textarea is here to WRAP one, not to hold
      // several, so nothing in the file gains a newline it did not have.
      grow(el){
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = el.scrollHeight + 'px';
      },
      // MOVING AN EDIT IS ALSO A CLICK OUTSIDE ONE. Clicking a second row's text
      // used to lose the first row's typing: the span's own handler runs before
      // the document-level outside handler, so by the time the open row asked
      // to commit, editId already named the new row and its guard refused.
      // Measured in Chromium; the field simply moved and the words were gone.
      //
      // So a start closes whatever is open first, and NOT with await. An async
      // function runs synchronously up to its first await, and every commit
      // here checks the slot, clears it, and reads its draft before it awaits
      // the save. Calling it bare therefore finishes all the deciding now and
      // leaves only the write pending, which is what lets the next line take
      // the slot in the same breath without racing it.
      closeOpenEdit(){
        const id = this.editId;
        if (!id) return;
        const todo = this.todoItems.find(x => x.id === id);
        if (todo) { this.commitTodoEdit(todo); return; }
        const jot = this.jotItems.find(x => x.id === id);
        if (jot) { this.commitJotEdit(jot); return; }
        const pin = this.pinItems.find(x => x.id === id);
        if (pin) { this.commitPinEdit(pin); return; }
        const snag = this.snagItems.find(x => x.id === id);
        if (snag) { this.commitSnagEdit(snag); return; }
        for (const list of this.createdLists) {
          const it = list.items.find(x => x.id === id);
          if (it) { this.commitCreatedEdit(list, it); return; }
        }
        this.editId = null;   // the row went away under the open edit
      },
      startTodoEdit(it){
        this.closeOpenEdit();
        this.editId = it.id; this.editDraft = it.text || ''; this.armOutside();
      },
      startJotEdit(it){
        this.closeOpenEdit();
        this.editId = it.id;
        this.editDraft = it.text || '';
        this.editNote = it.kind || '';
        this.armOutside();
      },
      startPinEdit(it){
        this.closeOpenEdit();
        this.editId = it.id;
        this.editDraft = it.title || '';
        this.editNote = it.note || '';
        this.editGroup = it.group || '';
        this.armOutside();
      },
      cancelEdit(){ this.editId = null; this.outsideArmed = false; },

      async commitTodoEdit(it){
        if (this.editId !== it.id) return;
        const text = this.editDraft.trim();
        this.editId = null;
        if (!text || text === it.text || !this.hasToken()) return;
        const before = this.todoItems.slice();
        const was = it.text;
        const ok = await this.writeTodos(editItem(it.id, x => { x.text = text; return x; }),
          'Edit to-do "' + clip(was, 32) + '" to "' + clip(text, 32) + '" via Web Tools');
        if (ok) this.offerUndo('Edited "' + clip(was, 30) + '"', () =>
          this.writeTodos(restoreItem(before, it.id), 'Undo the edit back to "' + clip(was, 32) + '" via Web Tools'));
      },

      // A jot carries two authored fields, so this one compares both before it
      // decides there is nothing to write. The kind goes through KIND, the same
      // slug filter the add form uses, so an edited kind cannot become a value
      // the chips could never produce.
      //
      // The rewrite deletes `kind` rather than setting it empty, which is the
      // absent-when-unset rule addJot states: a jot that never had a kind and
      // one whose kind was cleared have to read identically in the file. A
      // spread alone would have kept the old key, so this builds the item.
      async commitJotEdit(it){
        if (this.editId !== it.id) return;
        const before = this.jotItems.slice();
        const was = it.text;
        const text = this.editDraft.trim();
        const kind = KIND(this.editNote);
        this.editId = null;
        if (!text || !this.hasToken()) return;
        if (text === it.text && kind === (it.kind || '')) return;
        const ok = await this.writeJots(
          editItem(it.id, x => { x.text = text; if (kind) x.kind = kind; else delete x.kind; return x; }),
          'Edit jot "' + clip(was, 32) + '" to "' + clip(text, 32) + '"'
            + (kind ? ' [' + kind + ']' : '') + ' via Web Tools');
        if (ok) this.offerUndo('Edited "' + clip(was, 30) + '"', () =>
          this.writeJots(restoreItem(before, it.id), 'Undo the edit back to "' + clip(was, 32) + '" via Web Tools'));
      },

      // Three fields, and the two optional ones follow the same absent-when-
      // unset rule as a jot's kind. `target` is deliberately NOT editable here:
      // it is the pin's identity rather than a caption, RepoAddress has to
      // accept it, and re-aiming a pin is an unpin and a pin rather than a
      // rename. An empty title falls back to the old one instead of to the
      // target, since openPin's tooltip already shows the address.
      async commitPinEdit(it){
        if (this.editId !== it.id) return;
        const title = this.editDraft.trim();
        const note = this.editNote.trim();
        const group = this.editGroup.trim();
        this.editId = null;
        if (!title || !this.hasToken()) return;
        if (title === (it.title || '') && note === (it.note || '') && group === (it.group || '')) return;
        const before = this.pinItems.slice();
        const was = it.title || title;
        const ok = await this.writePins(editItem(it.id, x => {
          x.title = title;
          if (note) x.note = note; else delete x.note;
          if (group) x.group = group; else delete x.group;
          return x;
        }), 'Edit pin "' + clip(title, 40) + '" via Web Tools');
        if (ok) this.offerUndo('Edited "' + clip(was, 30) + '"', () =>
          this.writePins(restoreItem(before, it.id), 'Undo the edit of "' + clip(was, 40) + '" via Web Tools'));
      },

      // ── To-do ────────────────────────────────────────────────────────────
      // A flat list in one registry file,
      // {items:[{id,text,done,created_at,done_at?,urgent?,due?}]}. Not a
      // surface: no kind/curation, just text, done, and the two attention
      // fields, so it gets the plainest shape rather than reusing the surfaces
      // schema. 404 (no file yet) is a quiet empty list, matching
      // loadSurfaces' no-dir case.
      //
      // The optional keys are read where present and written only when set,
      // which is what lets the file be edited by hand or by an agent session
      // without this pane needing to know: every write changes a fresh read of
      // the file, so a key nothing here understands survives the round trip.
      // `urgent` worked that way before this pane could set it.
      async loadTodos(reg){
        this.todoLoading = true;
        this.todoErr = '';
        try {
          const { items, text } = await (await this.listsKit()).read(reg, TODO_PATH);
          if (text) window.SourcePeek?.seed(this.listPeek(TODO_PATH), text);
          this.todoItems = items;
        } catch (e) {
          this.todoItems = [];
          if (e?.status !== 404) this.todoErr = 'Load failed: ' + (e.message || e);
        } finally { this.todoLoading = false; }
      },
      async reloadTodos(){
        if (!this.hasToken()) return;
        const reg = this.regGH();
        await this.loadTodos(reg);
      },
      // Does this need me now: flagged by hand, or its date has arrived. One
      // signal from two routes, since the rail answers one question.
      isHot(it){
        const s = DUE.state(it.due);
        return !!it.urgent || s === 'late' || s === 'today';
      },
      dueLabel(due){ return DUE.label(due); },
      dueClass(due){
        const s = DUE.state(due);
        return s === 'late' || s === 'today' ? 'badge-error'
             : s === 'soon' ? 'badge-warning' : 'badge-ghost';
      },
      // Three bands: needs me now, dated but not yet, undated. Within a band,
      // soonest first, and the original index breaks every remaining tie so the
      // file's own order (the order things were added) survives. Flagging one
      // item or dating it must not quietly reshuffle the rest around it.
      get todoOpen(){
        const key = it => { const n = DUE.days(it.due); return n === null ? Infinity : n; };
        const band = it => this.isHot(it) ? 0 : (it.due ? 1 : 2);
        return this.todoItems
          .filter(it => !it.done)
          .map((it, i) => ({ it, i }))
          .sort((a, b) => band(a.it) - band(b.it) || key(a.it) - key(b.it) || a.i - b.i)
          .map(x => x.it);
      },
      get todoHot(){ return this.todoOpen.filter(it => this.isHot(it)); },
      // Newest-done-first, so a just-checked item surfaces at the top of the pile.
      get todoDone(){
        return this.todoItems.filter(it => it.done)
          .sort((a, b) => (b.done_at || '').localeCompare(a.done_at || ''));
      },
      async addTodo(){
        const text = this.todoDraft.trim();
        if (!text || !this.hasToken()) return;
        this.todoDraft = '';
        const row = { id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                      text, done: false, created_at: new Date().toISOString() };
        await this.writeTodos(items => [...items, row], 'Add to-do via Web Tools');
      },
      // CHECKING OFF OPENS THE DONE PILE, and that is the undo. A checked item
      // leaves todoOpen for todoDone, which is collapsed behind its own "N
      // done" disclosure, so the row does not move where the reader can see it:
      // it disappears, and nothing on screen says where to. Opening the pile
      // puts the item back in view, one list down, wearing the checkbox that
      // reverses the gesture.
      //
      // This is the undo rather than a toast with an Undo button because the
      // reversal already existed and was only hidden. The toast store here
      // takes (icon, message, class, ms) and carries no action, so a button
      // there would mean changing a primitive the whole app shares to solve one
      // list's problem.
      //
      // It only ever OPENS. Collapsing the pile again on an uncheck would take
      // the disclosure out of the reader's hands a second time, and they may
      // well be working through several.
      async toggleTodo(it){
        if (!this.hasToken()) return;
        const done = !it.done;
        const at = done ? new Date().toISOString() : null;
        if (done) this.todoShowDone = true;
        await this.writeTodos(editItem(it.id, x => { x.done = done; x.done_at = at; return x; }),
          (done ? 'Check off ' : 'Reopen ') + '"' + clip(it.text) + '" via Web Tools');
      },
      // Urgent is a plain boolean, deleted rather than set false when cleared,
      // so an item that was never urgent and one that stopped being urgent read
      // the same in the file. The list's shape stays the smallest thing that
      // works, which is the whole reason it is not a surface: a priority scale
      // would ask to be groomed, and this is a list you check off.
      //
      // Nothing here expires it. A flag that has to be cleared by hand decays
      // into noise if a busy week flags everything, and the list itself is
      // already asking for the other answer: three of the open items name a
      // date or a trigger in their text. A `due` field would carry those
      // without a gesture, and would stop mattering on its own. It is a
      // separate change, and this one does not stand in its way.
      async toggleUrgent(it){
        if (!this.hasToken()) return;
        const urgent = !it.urgent;
        await this.writeTodos(editItem(it.id, x => { if (urgent) x.urgent = true; else delete x.urgent; return x; }),
          (urgent ? 'Flag "' + clip(it.text) + '" urgent'
                  : 'Clear urgent on "' + clip(it.text) + '"') + ' via Web Tools');
      },
      // Same absent-when-unset shape as urgent. Anything that is not a bare
      // YYYY-MM-DD clears the date rather than being stored: the native picker
      // hands back '' when it is cleared, and a half-typed value from a
      // keyboard-entered date field should not land in the file.
      async setDue(it, value){
        if (!this.hasToken()) return;
        const v = /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value : '';
        if ((it.due || '') === v) return;   // the picker fires on open in some browsers
        await this.writeTodos(editItem(it.id, x => { if (v) x.due = v; else delete x.due; return x; }),
          (v ? 'Set "' + clip(it.text) + '" due ' + v
             : 'Clear due date on "' + clip(it.text) + '"') + ' via Web Tools');
      },
      async deleteTodo(it){
        if (!this.hasToken()) return;
        const before = this.todoItems.slice();
        const ok = await this.writeTodos(items => items.filter(x => x.id !== it.id),
          'Delete to-do "' + clip(it.text) + '" via Web Tools');
        if (ok) this.offerUndo('Deleted "' + clip(it.text, 30) + '"', () =>
          this.writeTodos(restoreItem(before, it.id), 'Undo the delete of "' + clip(it.text) + '" via Web Tools'));
      },

      // ── The built-in lists' writer ───────────────────────────────────────
      // To-do, Jot and Pin write as a created list does, through kits/lists.js:
      // a fresh read of the file, the gesture's change, then the save, one
      // write at a time per file. Until 2026-10-19 the To-do and Pin savers
      // committed the pane's own copy, which dropped anything written since
      // the pane loaded (an item an agent session added, a second tab), and
      // only the jot writer read first.
      //
      // The change is applied to the pane's copy as well, before anything is
      // awaited, so a row answers the tap at once and the gesture's deciding
      // is done synchronously (closeOpenEdit depends on that). When the newest
      // write in flight lands, the file's items replace the copy. A failed
      // write puts back what the pane showed before the gesture and says so in
      // a toast.
      //
      // It RETURNS whether the write landed. Most gestures let the toast speak.
      // promoteJot cannot: it writes the to-do file and then deletes from the
      // jot file, so it has to know whether the first half is on disk before
      // it spends the second. The undo offers read it too, since a write that
      // failed leaves nothing to undo.
      async writeBuiltIn(path, field, change, message, label){
        const before = this[field];
        this[field] = change(before);
        const n = this.listSeq[path] = (this.listSeq[path] || 0) + 1;
        try {
          const L = await this.listsKit();
          const res = await L.mutate(this.regGH(), path, change, message);
          if (this.listSeq[path] === n) this[field] = res.items;
          this.seedList(path, res.value);
          return true;
        } catch (e) {
          if (this.listSeq[path] === n) this[field] = before;
          Alpine.store('toast')?.('warning', label + ' save failed: ' + (e?.message || e), 'alert-error', 6000);
          return false;
        }
      },
      writeTodos(change, message){ return this.writeBuiltIn(TODO_PATH, 'todoItems', change, message, 'To-do'); },
      writeJots(change, message){ return this.writeBuiltIn(JOT_PATH, 'jotItems', change, message, 'Jot'); },
      writePins(change, message){ return this.writeBuiltIn(PIN_PATH, 'pinItems', change, message, 'Pin'); },
      writeSnags(change, message){ return this.writeBuiltIn(SNAG_PATH, 'snagItems', change, message, 'Snag'); },

      // ── Jots ───────────────────────────────────────────────────────────────
      // The capture sibling of the to-do methods above: the same writer
      // (writeBuiltIn), no done state. The add message carries the jot's text, so
      // the jot file's commit history reads as a capture log on its own.
      // The registry is in agent-session scope, so a session can read the file
      // and run the promotion pass (jot -> entry / task / to-do) as a drain.
      // ── Note ─────────────────────────────────────────────────────────────
      // Notes are appended, never rewritten, through kits/notes.js, whose
      // append re-reads and re-appends on a conflict rather than saving the
      // same bytes again.
      async loadNotes(reg){
        this.noteLoading = true;
        this.noteErr = '';
        try {
          if (!window.Notes && window.gh?.load) await window.gh.load('kits/notes.js');
          this.noteItems = await window.Notes.load(reg);
        } catch (e) {
          this.noteItems = [];
          this.noteErr = 'Load failed: ' + (e?.message || e);
        } finally { this.noteLoading = false; }
      },
      get noteAboutOk(){ return !!window.Notes?.isLocator(this.noteAbout.trim()); },
      // A thread as rows, each note with its depth, for one x-for.
      flatNotes(n, depth = 0){ return [{ ...n, depth }, ...n.replies.flatMap(r => this.flatNotes(r, depth + 1))]; },
      // The notes under the about filter that answer no other note, newest
      // first, each with its replies nested.
      // The store and the filter are read before the kit is asked for, so a
      // binding drawn while the kit is still loading redraws when the notes
      // arrive (a token set after the page loaded draws this tab that early).
      // A filter that names a snag at either of its addresses takes the notes
      // at both, which is what the snag's own count and card do (itemAbouts):
      // the funnel on a note about a snag narrows this list to that snag.
      get noteThreads(){
        const notes = this.noteItems, pre = this.noteAbout.trim(), snags = this.snagItems;
        if (!window.Notes) return [];
        if (!threadsMemo || threadsMemo.notes !== notes || threadsMemo.pre !== pre || threadsMemo.snags !== snags) {
          const it = pre.includes('#') && snags.find(x => this.itemAbouts(SNAG_PATH, x).includes(pre));
          const same = it ? this.itemAbouts(SNAG_PATH, it) : [];
          threadsMemo = { notes, pre, snags, list: window.Notes.threads(notes, a => a.startsWith(pre) || same.includes(a)) };
        }
        return threadsMemo.list;
      },
      // The About row's chips: the kinds of thing those notes are about
      // (Notes.kind), most first, each with its count. The chosen kind keeps
      // its chip at zero, so it can be let go.
      get noteKinds(){
        const N = window.Notes, n = {}, threads = this.noteThreads;
        if (!N) return [];
        for (const t of threads) { const k = N.kind(t.about); n[k] = (n[k] || 0) + 1; }
        if (this.noteKind && !n[this.noteKind]) n[this.noteKind] = 0;
        return Object.keys(n).filter(k => N.KINDS[k]).map(k => ({ key: k, label: N.KINDS[k].label, n: n[k] }))
          .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
      },
      // The list: those notes, narrowed to the chosen kind.
      get noteList(){
        const k = this.noteKind;
        return k ? this.noteThreads.filter(t => window.Notes.kind(t.about) === k) : this.noteThreads;
      },
      get noteIds(){ return this.noteList.map(t => t.id); },
      // The note a card draws, as the one-item list an x-for reads (see
      // snagFor): the note with its replies, and the thread as rows, the note
      // first.
      noteFor(id){
        const N = window.Notes, n = N && this.noteItems.find(x => x.id === id);
        if (!n) return [];
        const root = { ...n, replies: N.thread(this.noteItems, 'note:' + id) };
        return [{ ...root, rows: this.flatNotes(root) }];
      },
      noteTitle(n){ return window.Notes ? window.Notes.title(n.text) : n.text; },
      noteReplies(n){ return window.Notes ? window.Notes.count(n.replies) : 0; },
      // The finding a note carries, folded with its thread (kits/findings.js),
      // and how a row words it. A plain note, or a page without the kit, has
      // none.
      noteFinding(n){
        if (!n || !n.finding || !window.Findings) return null;
        const notes = this.noteItems;
        if (!foldMemo || foldMemo.notes !== notes) foldMemo = { notes, by: new Map(window.Findings.fold(notes).map(f => [f.id, f])) };
        return foldMemo.by.get(n.id) || null;
      },
      findingKind(n){ return window.Findings.kindOf(this.noteFinding(n).kind); },
      findingState(n){ const f = this.noteFinding(n); return f.open ? 'open' : f.status === 'resolved' ? 'handled' : 'settled'; },
      // One subject as a link pill: its kind's icon, a short name, and where
      // it opens. A session record opens its session page, a pull request and
      // a repo GitHub, a branch its branch page, a user call its call page, a
      // file its blob, and a list item its Lists tab, in this view, when a
      // tab here holds it (listTabOf) and its file otherwise.
      aboutPill(about){
        const N = window.Notes, A = window.RepoAddress.github;
        const t = N ? N.subject(about) : { kind: '' };
        const pill = { about, icon: N?.KINDS[t.kind]?.icon || 'ph-link', label: about, href: '', out: true };
        const repo = this.repoShort(t.repo || '');
        if (t.kind === 'pull') return { ...pill, label: repo + ' #' + t.number, href: A.pull(t.repo, t.number) };
        if (t.kind === 'branch') return { ...pill, label: repo + ' / ' + this.branchShort(t.ref), href: this.branchPageFor(t.repo, t.ref) };
        if (t.kind === 'repo') return { ...pill, label: repo, href: A.repo(t.repo) };
        if (t.kind === 'session') return { ...pill, label: 'session ' + t.short, href: this.sessionPageUrl({ id: t.short }) };
        if (t.kind === 'call') return { ...pill, label: 'call ' + t.name.replace(/^[0-9a-f]{8}-/, ''),
          href: window.UserCalls?.href({ _repo: t.repo, _ref: t.ref, _path: t.path }) || A.blob(t.repo, t.ref, t.path) };
        const tab = t.kind === 'list' ? this.listTabOf(t) : '';
        if (tab) return { ...pill, label: this.aboutLabel(about), out: false,
                          href: '?view=lists&tab=' + encodeURIComponent(tab), go: () => this.openListItem(t) };
        // A file, and a list item no tab here holds: another repo's list, or
        // a list this registry does not have.
        if (t.kind === 'file' || t.kind === 'list') return { ...pill, label: repo + ' ' + t.path.split('/').pop() + (t.fragment ? '#' + t.fragment : ''),
          href: A.blob(t.repo, t.ref, t.path) + (t.fragment ? '#' + t.fragment : '') };
        return pill;
      },
      // What a note's card links: a finding's subjects, or the one thing a
      // plain note is about. Two locators that open one place under one name
      // (a snag at its list address and at its docs/SNAGS.md one) are one pill.
      notePills(n){
        const f = this.noteFinding(n), seen = new Set();
        return (f ? f.subjects : [n.about]).map(a => this.aboutPill(a)).filter(p => {
          const k = p.label + '\n' + p.href;
          return !seen.has(k) && seen.add(k);
        });
      },
      // The Lists tab a list item (Notes.subject) lives in. A locator naming
      // this registry: a built-in list's own tab, or a created list's. A snag
      // at its old docs/SNAGS.md address names the snag's own repo, and is in
      // the Snag tab whichever that is. '' for another repo's list and for a
      // list this registry does not hold.
      listTabOf(t){
        if (!t.path.startsWith('lists/')) return 'snag';
        if (this.createdLists.some(l => l.path === t.path && this.listRepo(l) === t.repo)) return this.listKey(t.path);
        if (t.repo !== this.registry()) return '';
        return { [TODO_PATH]: 'to-do', [JOT_PATH]: 'jot', [PIN_PATH]: 'pin', [SNAG_PATH]: 'snag' }[t.path] || '';
      },
      // Open that tab; a snag's card with it, out from under the add box's
      // filter.
      openListItem(t){
        const tab = this.listTabOf(t);
        if (!tab) return;
        this.afterTakeover(() => {
          if (tab === 'snag' && this.snagItems.some(x => x.id === t.id)) { this.snagDraft = ''; this.snagOpen = t.id; }
          if (tab === 'jot' && this.jotItems.some(x => x.id === t.id)) this.jotPick = t.id;
          this.goList(tab);
        });
      },
      // A list item's locator, and the notes about it. A snag also answers
      // to the address its entry had in its repo's docs/SNAGS.md, which is
      // where notes written before 2026-10-20 point, since a note is never
      // edited.
      itemAbout(path, it, repo = this.registry()){ return window.Notes?.listItem(repo, path, it.id) || ''; },
      itemAbouts(path, it, repo){
        const own = this.itemAbout(path, it, repo);
        return [own, path === SNAG_PATH && it.repo ? it.repo + ':docs/SNAGS.md#' + it.id : ''].filter(Boolean);
      },
      // The notes left on a list item, newest thread first, as rows; a row's
      // count of them is this list's length.
      itemNotes(path, it, repo){
        const abouts = this.itemAbouts(path, it, repo), notes = this.noteItems;
        if (!window.Notes || !abouts.length) return [];
        return window.Notes.threads(notes, a => abouts.includes(a)).flatMap(t => this.flatNotes(t));
      },
      // A row's note button opens the Note tab on the item, so the tie that
      // crossed sections when they were stacked now crosses tabs.
      noteOn(path, it, repo){
        this.afterTakeover(() => {
          this.noteAbout = this.itemAbout(path, it, repo);
          this.noteKind = '';
          this.goList('note');
          this.$nextTick(() => this.$refs.noteDraft?.focus());
        });
      },
      // A list item (Notes.subject) reads as its list's name and its own text,
      // a snag at its old docs/SNAGS.md address as the snag; anything else as
      // its locator.
      aboutLabel(about){
        const t = window.Notes ? window.Notes.subject(about) : { kind: '' };
        if (t.kind !== 'list') return about;
        const named = (list, items) => { const it = items.find(x => x.id === t.id); return list + ': ' + (it ? clip(it.text || it.title || '', 50) : t.id); };
        if (!t.path.startsWith('lists/')) return named('snag', this.snagItems.filter(x => x.repo === t.repo));
        const list = this.createdLists.find(l => l.path === t.path && this.listRepo(l) === t.repo);
        if (list) return named(list.title, list.items);
        if (t.repo !== this.registry()) return about;
        const own = { [JOT_PATH]: ['jot', this.jotItems], [TODO_PATH]: ['to-do', this.todoItems],
                      [SNAG_PATH]: ['snag', this.snagItems] }[t.path];
        return own ? named(...own) : about;
      },
      // The reply control opens the form under its note, or closes it. What
      // was typed stays in replyDrafts under the note's id until it is sent,
      // so a form closed, or left behind by a swipe, comes back with its text.
      startReply(n){ replyOpened = this.replyTo = this.replyTo === n.id ? null : n.id; },
      replyText(n){ return (this.replyDrafts[n.id] || '').trim(); },
      // A reply form's input takes focus when the reader has just opened it,
      // and not when a card is drawn again with its form open, which would
      // pull focus from whatever is being typed into. The form opens under
      // its note, at the end of what a card shows, so it is brought into
      // view a frame on.
      replyReady(n, el){
        if (replyOpened !== n.id) return;
        replyOpened = null;
        el.focus({ preventScroll: true });
        requestAnimationFrame(() => el.form?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }));
      },
      async writeNote(about, text, anchor){
        if (!this.hasToken()) return false;
        try {
          const reg = this.regGH();
          const note = window.Notes.make({ about, text, anchor, author: await window.Notes.author(reg) });
          this.noteItems = await window.Notes.append(reg, note);
          return true;
        } catch (e) {
          Alpine.store('toast')?.('warning', 'Note save failed: ' + (e?.message || e), 'alert-error', 6000);
          return false;
        }
      },
      // The note just written is the newest under the filter, and takes the
      // card when the chosen chip lets it into the list: its row arriving
      // rebuilds the strip (listMount), which opens on the picked note.
      async addNote(){
        const text = this.noteDraft.trim();
        if (!text || !this.noteAboutOk) return;
        const about = this.noteAbout.trim();
        this.noteDraft = '';
        if (!await this.writeNote(about, text)) { this.noteDraft = text; return; }
        const top = this.noteThreads[0];
        if (top && top.about === about && this.noteIds.includes(top.id)) this.noteOpen = top.id;
      },
      async addReply(n){
        const text = this.replyText(n);
        if (!text) return;
        this.replyTo = null;
        delete this.replyDrafts[n.id];
        if (!await this.writeNote('note:' + n.id, text)) { this.replyTo = n.id; this.replyDrafts[n.id] = text; }
      },

      // A note about a snag is written in its card, addressed to the snag's
      // list address (itemAbout), through the writer the Note tab's add
      // uses. What is typed stays in snagNoteDrafts under the snag's id, as a
      // reply stays under its note's: a card swiped away comes back with its
      // text, and the text is let go only once the note is saved. The notes
      // over the box run newest first, so the one just saved lands above and
      // moves the box down: it is brought back into view.
      snagFlair(it){ return window.Lists?.flair ? window.Lists.flair(it) : []; },
      snagNoteText(it){ return (this.snagNoteDrafts[it.id] || '').trim(); },
      async addSnagNote(it, form){
        const text = this.snagNoteText(it);
        if (!text || this.snagNoteBusy) return;
        this.snagNoteBusy = true;
        const ok = await this.writeNote(this.itemAbout(SNAG_PATH, it), text);
        this.snagNoteBusy = false;
        if (!ok) return;
        if (this.snagNoteText(it) === text) delete this.snagNoteDrafts[it.id];
      },

      // A note about a list item, written in its card as a snag's is
      // (addSnagNote), for a list whose drafts are kept by the item's address.
      itemNoteText(path, it){ return (this.itemNoteDrafts[this.itemAbout(path, it)] || '').trim(); },
      async addItemNote(path, it){
        const about = this.itemAbout(path, it), text = this.itemNoteText(path, it);
        if (!text || this.snagNoteBusy) return;
        this.snagNoteBusy = true;
        const ok = await this.writeNote(about, text);
        this.snagNoteBusy = false;
        if (ok && this.itemNoteText(path, it) === text) delete this.itemNoteDrafts[about];
      },
      // The jot a card draws, as the one-item list an x-for reads (snagFor).
      jotFor(id){ return this.jotItems.filter(x => x.id === id).slice(0, 1); },
      // The names the laptop's Gemini process gave list items, read from the
      // registry's `background` branch. Best effort: with no file, or a read
      // that fails, every item is titled by its own words. The Jot card's
      // head row is drawn by the kit on a pick, so it is painted again once
      // the names are in.
      async loadListNames(){
        try {
          const L = await this.listsKit();
          this.listNamesDoc = JSON.parse((await this.regGH(L.NAMES_REF).get(L.NAMES_PATH)).text);
        } catch { this.listNamesDoc = null; }
        listDetails.jot?.swiper?.paint?.();
      },
      // A jot's name: its own, else the one Gemini gave the text it has now,
      // else none, and the row shows its words.
      jotName(it){ return window.Lists?.givenName ? window.Lists.givenName(this.listNamesDoc, 'jot', it) : ''; },
      get jotIds(){ return this.jotPile.map(r => r.id); },

      async loadJots(reg){
        this.jotLoading = true;
        this.jotErr = '';
        try {
          const { items, text } = await (await this.listsKit()).read(reg, JOT_PATH);
          if (text) window.SourcePeek?.seed(this.listPeek(JOT_PATH), text);
          this.jotItems = items;
        } catch (e) {
          this.jotItems = [];
          if (e?.status !== 404) this.jotErr = 'Load failed: ' + (e.message || e);
        } finally { this.jotLoading = false; }
      },
      async reloadJots(){
        if (!this.hasToken()) return;
        const reg = this.regGH();
        await this.loadJots(reg);
      },
      // Newest first: the pile is a stack, and the freshest idea sits on top.
      get jotPile(){
        return [...this.jotItems].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      },
      // The kinds on offer: whatever the pile already uses, commonest first,
      // plus the seed. Derived rather than declared, which is what makes an
      // open vocabulary converge instead of sprawl: the chip is always the
      // cheaper route, so nobody types snag twice.
      get jotKinds(){
        const n = {};
        for (const it of this.jotItems) if (it.kind) n[it.kind] = (n[it.kind] || 0) + 1;
        for (const k of JOT_KIND_SEED) if (!(k in n)) n[k] = 0;
        return Object.keys(n).sort((a, b) => (n[b] - n[a]) || a.localeCompare(b));
      },
      // `kind` is written only when set and absent otherwise, the rule `urgent`
      // and `due` already follow on a to-do, so "never had a kind" and "had one
      // cleared" read identically and an untagged jot is byte-for-byte what it
      // was before this field existed. The commit subject carries it too: this
      // file's history is the capture log, so the kind belongs in the log.
      async addJot(){
        const text = this.jotDraft.trim();
        if (!text || !this.hasToken()) return;
        const kind = KIND(this.jotKindDraft);
        this.jotDraft = ''; this.jotKindDraft = ''; this.jotKindNew = false;
        const row = { id: 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                      text, ...(kind ? { kind } : {}), created_at: new Date().toISOString() };
        await this.writeJots(items => [...items, row],
          'Jot "' + clip(text) + '"' + (kind ? ' [' + kind + ']' : '') + ' via Web Tools');
      },
      async deleteJot(it){
        if (!this.hasToken()) return;
        const before = this.jotItems.slice();
        const ok = await this.writeJots(items => items.filter(x => x.id !== it.id),
          'Delete jot "' + clip(it.text) + '" via Web Tools');
        if (ok) this.offerUndo('Deleted "' + clip(it.text, 30) + '"', () =>
          this.writeJots(restoreItem(before, it.id), 'Undo the delete of "' + clip(it.text) + '" via Web Tools'));
      },

      // ── Promoting a jot to a to-do ───────────────────────────────────────
      // The Jot section says a jot "sits in the pile ... until it is promoted
      // somewhere real (a chron entry, a tracker task, a to-do) or deleted".
      // Only the third of those belongs in this pane, and the other two are
      // left alone on purpose rather than left undone:
      //
      //   A CHRON ENTRY needs a date, a slug and a folder, and it lands in a
      //   different repo. Those are readings of the material, not transforms
      //   of it.
      //
      //   A TRACKER TASK is gated by design. The tasks convention holds that a
      //   new task is PROPOSED and not filed unprompted, and a button that
      //   files one is that gate removed. It also wants a title, a tracker and
      //   a board regeneration, none of which this pane knows.
      //
      // Both are already somebody's job: the Jots section notes that the
      // registry is in agent-session scope so a session can run the promotion pass as a
      // drain. A to-do is the one destination that is a move rather than a
      // judgement, so it is the one with a control.
      //
      // TO-DO FIRST, JOT SECOND, and the order is the whole design. These are
      // two files and two writes with no transaction across them, so one of
      // them can land alone. Written this way the survivable failure is a
      // DUPLICATE, the jot still in the pile beside its new to-do, which is
      // visible and costs one tap to clear. Reversed, the same failure is a
      // LOSS: the jot deleted and the to-do never written. A local push is
      // rolled back when the write fails, so the pane never shows a to-do that
      // is not on disk.
      //
      // The kind does not travel. A to-do has no such field and the schema is
      // deliberately the smallest thing that works (see toggleUrgent), so the
      // kind rides in the commit message instead, where this file's history is
      // already read as the capture log. created_at is minted fresh, since the
      // field means when this to-do began and the jot's own age is in
      // the jot file's history either way.
      async promoteJot(it){
        if (!this.hasToken()) return;
        const text = (it.text || '').trim();
        if (!text) return;
        const row = { id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                      text, done: false, created_at: new Date().toISOString() };
        const landed = await this.writeTodos(items => [...items, row], 'Promote jot "' + clip(text, 40) + '"'
          + (it.kind ? ' [' + it.kind + ']' : '') + ' to a to-do via Web Tools');
        if (!landed) return;
        await this.writeJots(items => items.filter(x => x.id !== it.id),
          'Clear "' + clip(text, 40) + '" from the jot pile, now a to-do, via Web Tools');
      },

      // ── Snag ───────────────────────────────────────────────────────────────
      // Friction learned the hard way: a trip worth noting so it bites once,
      // not three times. One list for every repo, each item naming the `repo`
      // the trip belongs to, {id, text, note?, repo, seen: [YYYY-MM-DD…],
      // targets?: [owner/repo:path…], created_at}. It was a Markdown log,
      // docs/SNAGS.md in web-tools, until 2026-10-20; `id` is the slug that
      // log's heading carried, and `note` the entry's paragraph.
      //
      // RECURRENCE IS THE SIGNAL. A trip that is already here belongs on the
      // item that owns it, as another date in `seen`, not as a second item,
      // and the third date earns a tracker task that removes the cause. So
      // the add box filters the list as it is typed into: a likely repeat is
      // on screen, its card taking the follow-up as a note, before Enter can
      // file it twice. The log did this with a slug-overlap warning at commit
      // time, which a reader saw only after writing the entry.
      async loadSnags(reg){
        this.snagLoading = true;
        this.snagErr = '';
        try {
          const { items, text } = await (await this.listsKit()).read(reg, SNAG_PATH);
          if (text) window.SourcePeek?.seed(this.listPeek(SNAG_PATH), text);
          this.snagItems = items;
        } catch (e) {
          this.snagItems = [];
          if (e?.status !== 404) this.snagErr = 'Load failed: ' + (e.message || e);
        } finally { this.snagLoading = false; }
      },
      snagLast(it){ return (it.seen || []).at(-1) || (it.created_at || '').slice(0, 10); },
      // The repos the list already names, plus the one this app opens on, for
      // the add form's picker. The chip on a row is shown only when there is
      // more than one, since a column of identical names says nothing.
      // The repo a new snag is filed for: the one picked, else the app's own.
      get snagPickRepo(){ return this.snagRepo || window.__app?.DEFAULT_REPO || ''; },
      get snagRepos(){
        const set = new Set(this.snagItems.map(it => it.repo).filter(Boolean));
        if (window.__app?.DEFAULT_REPO) set.add(window.__app.DEFAULT_REPO);
        return [...set].sort();
      },
      snagElsewhere(it){ return !!it.repo && it.repo !== window.__app?.DEFAULT_REPO; },
      // A row's title: the snag's short name (kits/lists.js itemName), its
      // own `name` or its id read as words. The statement is the card's.
      snagName(it){ return window.Lists ? window.Lists.itemName(it) : String(it.id); },
      // Last bitten first. With text in the add box, only the items that hold
      // every typed word (in the statement, the entry, the id or the name)
      // remain.
      get snagRows(){
        const words = this.snagDraft.toLowerCase().split(/\s+/).filter(w => w.length > 2);
        const hit = it => {
          const hay = (it.id + ' ' + (it.name || '') + ' ' + it.text + ' ' + (it.note || '')).toLowerCase();
          return words.every(w => hay.includes(w));
        };
        return this.snagItems.filter(it => !words.length || hit(it))
          .sort((a, b) => this.snagLast(b).localeCompare(this.snagLast(a))
                       || (b.created_at || '').localeCompare(a.created_at || ''));
      },
      // The snag a card or the head row draws, as the one-item list an x-for
      // reads, so the markup names it `it` as a row does and redraws when the
      // list is written.
      snagFor(id){ return this.snagItems.filter(x => x.id === id).slice(0, 1); },
      get snagIds(){ return this.snagRows.map(r => r.id); },

      // ── A list and its detail (the Snag tab, the Note tab) ───────────────
      // What differs between the two: the rows, which field holds the picked
      // id, the card's markup, its padding, and the card's head row.
      listDetail(which){
        const head = (...a) => window.linkedSwiper.head(...a);
        // A card that ends in a footer: its slide in the strip, the wrapper
        // inside a slide, and its slide in the takeover.
        const FOOT_PAD = 'flex flex-col px-3.5 pt-2', FOOT_INNER = 'flex w-full flex-1 flex-col',
          FOOT_DECK_PAD = 'flex flex-col px-4 pt-5 sm:px-8 sm:pt-8';
        if (which === 'snag') return {
          rows: () => this.snagRows, sel: 'snagOpen', key: 'snag', noun: 'snag', card: snagCard(),
          title: 'Snags', icon: 'ph-warning-diamond', name: (id) => this.snagFor(id)[0]?.text || id,
          // A snag's card ends in its note box, which is the card's footer:
          // the slide adds no end padding, and it and its inner wrapper are
          // columns so the card can reach the slide's lower edge (listCard).
          pad: FOOT_PAD, inner: FOOT_INNER, deckPad: FOOT_DECK_PAD,
          // The takeover's row under its header: the snag's short name, and
          // the menu at its right end.
          acts: snagHeadName('snagOpen') + snagMenu('snagOpen'),
          // The snag's short name, the kit's counter, arrows and door, then
          // the menu. The card under it gives the statement and the id.
          head: ({ i, n, tight }) => {
            const it = this.snagFor(this.snagOpen)[0];
            return head({ title: it ? this.snagName(it) : '' }, i, n, 'snag', { tight, deck: true, slim: true, count: 'text-base-content' })
              + '<div class="contents" x-data="{ cardId: ' + window.esc(JSON.stringify(String(this.snagOpen))) + ' }">' + snagMenu() + '</div>';
          },
        };
        if (which === 'jot') return {
          rows: () => this.jotPile, sel: 'jotPick', key: 'jot', noun: 'jot', card: jotCard(),
          title: 'Jots', icon: 'ph-lightbulb',
          name: (id) => { const it = this.jotFor(id)[0]; return it ? this.jotName(it) || clip(it.text, 60) : id; },
          // A jot's card ends in its note box, as a snag's does.
          pad: FOOT_PAD, inner: FOOT_INNER, deckPad: FOOT_DECK_PAD,
          acts: jotHeadName('jotPick') + jotMenu('jotPick'),
          // The jot's name where it has one, then the kit's counter, arrows
          // and door, then the menu. A jot with no name leaves the name's
          // place empty: its row and its card already give its words.
          head: ({ i, n, tight }) => {
            const it = this.jotFor(this.jotPick)[0], name = it ? this.jotName(it) : '';
            return head(name ? { title: name } : null, i, n, 'jot', { tight, deck: true, slim: true, count: 'text-base-content' })
              + '<div class="contents" x-data="{ cardId: ' + window.esc(JSON.stringify(String(this.jotPick))) + ' }">' + jotMenu() + '</div>';
          },
        };
        return {
          rows: () => this.noteList, sel: 'noteOpen', key: 'note', noun: 'note', card: noteCard(),
          title: 'Notes', icon: 'ph-chat-circle-text',
          name: (id) => { const n = this.noteItems.find(x => x.id === id); return n ? this.noteTitle(n) : id; },
          // The counter, arrows and door alone: the picked row and the chosen
          // chip already say what kind of record the card is.
          head: ({ i, n, tight }) => head(null, i, n, 'note', { tight, deck: true, slim: true, count: 'text-base-content' }),
        };
      },
      // Whether a tab's list and strip are what the pane is showing.
      listOn(which){ return this.tab === 'lists' && this.listOpen === which && !this.createdNew; },
      // The root's x-effect: the tab coming into view, or its rows changing,
      // looks at the strip again. Read here so the effect depends on each.
      listDetailWatch(which, root){
        const on = this.listOn(which);
        const loading = which === 'snag' ? this.snagLoading : which === 'jot' ? this.jotLoading : this.noteLoading;
        const ids = which === 'snag' ? this.snagIds : which === 'jot' ? this.jotIds : this.noteIds;
        if (!on && listDetails[which]) listDetails[which].away = true;
        // A tab left with its takeover open (docked, the tab row stays in
        // reach) lets the takeover go, as the shell does on a change of view:
        // dropped, not closed, since closing walks history back and the tab
        // change is already the history event.
        if (!on && listDetails[which] && listDetails[which].deck) listDetails[which].deck.drop();
        if (on && !loading && ids.length) this.$nextTick(() => this.listMount(which, root));
      },
      // linkedSwiper lays the list beside the strip in a wide pane and over it
      // in a narrow one, where the list is capped and scrolls inside itself so
      // the card stays in view. Attached once per root. After that the strip
      // is rebuilt only when its rows or their order changed, or the tab was
      // left and opened again: a card redraws itself when its item is written,
      // and a rebuild would lose the reader's place in it.
      //
      // A call that arrives after its tab was left does nothing. x-show hides
      // a frame late as it reveals a frame late, so the root still has a box
      // then, and a rebuild would count as the one the tab is owed when it is
      // opened again, leaving it on a strip that lost its place while hidden.
      async listMount(which, root){
        if (!root || !root.isConnected) return;
        if (!window.linkedSwiper) {
          if (!window.gh?.load) return;
          for (const k of ['kits/swipe-deck.js', 'kits/drag-splitter.js', 'kits/linked-swiper.js']) await window.gh.load(k);
        }
        if (!this.listOn(which)) return;
        if (!root.getClientRects().length) { this.listAwait(which, root); return; }
        const d = this.listDetail(which);
        const ids = d.rows().map(r => r.id);
        let had = listDetails[which];
        if (had && had.root !== root) { had.swiper.destroy(); had = listDetails[which] = null; }
        // A picked row that left the list hands over to the row that took its
        // place when it alone went (a delete), and to the first row otherwise
        // (a filter).
        if (ids.length && !ids.includes(this[d.sel])) {
          const was = had ? had.ids : [], at = was.indexOf(this[d.sel]);
          this[d.sel] = ids[at >= 0 && was.length - ids.length === 1 ? Math.min(at, ids.length - 1) : 0];
        }
        // A takeover holds the rows it opened on. One of them gone (a delete,
        // a filter) closes it on the list as it now is; a row added or moved
        // leaves it be.
        if (had && had.deck && had.deckIds.some(id => !ids.includes(id))) had.deck.close();
        if (had) {
          const same = !had.away && had.ids.length === ids.length && had.ids.every((id, i) => id === ids[i]);
          had.ids = ids; had.away = false;
          if (!same) had.swiper.mount();
          return;
        }
        const swiper = window.linkedSwiper.attach({
          root, list: root.querySelector('[data-part="list"]'), detail: root.querySelector('[data-part="detail"]'),
          key: d.key, noun: d.noun, dragSplitter: 'lists-' + which, stackBelow: 720, listMax: 'max-h-[34dvh]', slim: true,
          innerClass: d.inner,
          // A tab whose card ends in a control says so with a `pad` of its own.
          slidePad: d.pad || 'px-3.5 pt-2 pb-3',
          ids: () => d.rows().map(r => r.id), sel: () => this[d.sel],
          head: d.head,
          body: (id, el) => { el.replaceChildren(listCard(id, d.card)); },
          // Moving to another card commits an open edit, as a click outside
          // one does: a swipe is no click, and would leave it open out of
          // sight. An empty reply form closes; one holding text stays open on
          // its card, since closing it would hide what was typed.
          onPick: (id) => {
            if (this[d.sel] === id) return;
            this.closeOpenEdit();
            if (this.replyTo && !this.replyText({ id: this.replyTo })) this.replyTo = null;
            this[d.sel] = id;
            // A row picked beside a docked takeover moves it too.
            const open = listDetails[which], at = open && open.deck ? open.deckIds.indexOf(id) : -1;
            if (at >= 0 && open.deck.deck.active() !== at) open.deck.deck.go(at, 'instant');
          },
          deck: () => this.listTakeover(which),
        });
        listDetails[which] = { root, swiper, ids, away: false };
      },
      // html-style rule 11: the door in the strip's head row opens the cards
      // full screen (kits/swipe-deck.js open(), rule 4) at the card in view,
      // and closing returns to the list at the card it closed on, since each
      // slide the takeover lands on is picked in the strip under it.
      //
      // The takeover hangs off the body, outside this component's tree, so
      // each of its cards is given the component's scope (scopedLike) and
      // binds as the strip's does: edit, reply, note and Delete act from
      // there. A snag's controls ride a row under the takeover's header.
      // The strip keeps its own card for the same item, so a form is drawn
      // in one of the two only (formHere): two would each take a click in
      // the other as a click outside, and commit.
      listTakeover(which){
        const had = listDetails[which], d = this.listDetail(which);
        if (!had || had.deck || !window.swipeDeck?.open || !had.ids.length) return;
        const ids = had.deckIds = had.ids.slice(), start = Math.max(0, ids.indexOf(this[d.sel]));
        // The kit reports slide 0 as it opens, before it has moved to the
        // card in view: that report is not a pick.
        let there = !start;
        const sub = d.acts ? document.createElement('div') : null;
        if (sub) { sub.className = 'flex flex-1 items-center justify-between'; sub.innerHTML = d.acts; }
        this.listDeck = which;
        had.deck = window.swipeDeck.open({
          count: ids.length, start, title: d.title, icon: d.icon, innerClass: d.inner || 'w-full', slidePad: d.deckPad,
          index: (i) => ({ title: d.name(ids[i]) }),
          subheader: sub && scopedLike(had.root, sub, 'contents'),
          // The scope wrapper is a column too where the card ends in a footer,
          // so the height reaches the card (listCard).
          render: (i, slide) => { slide.replaceChildren(scopedLike(had.root, listCard(ids[i], d.card, true), d.inner ? 'flex flex-1 flex-col' : '')); },
          onSlide: (i) => {
            if (!there && !(there = i === start)) return;
            had.swiper.pick(ids[i]);
          },
          onClose: () => {
            had.deck = null;
            this.listDeck = '';
            const then = had.afterDeck;
            had.afterDeck = null;
            if (then) then();
          },
        });
      },
      // A form (a snag's edit, a reply) is drawn in the card the reader has
      // in front: the takeover's while one is open, the strip's otherwise.
      formHere(deck){ return !!deck === !!this.listDeck; },
      // Something a takeover's card does that leaves the tab (a list item's
      // tab, Tending) closes the takeover first and goes once it has closed:
      // closing walks history back one entry, and a tab stamped before that
      // finished would be the entry walked back.
      afterTakeover(go){
        const had = listDetails[this.listDeck];
        if (!had || !had.deck) { go(); return; }
        had.afterDeck = go;
        had.deck.close();
      },
      // A root with no box yet is looked at again on each animation frame, for
      // two seconds of them. x-show reveals an element on the next frame, and
      // the watcher's tick can run before it: without this the tab opened on
      // bare rows, with no card and no row tap. One wait per tab; a second
      // call while one runs starts its count again.
      listAwait(which, root){
        const waiting = listWaits[which] > 0;
        listWaits[which] = 120;
        if (waiting) return;
        const look = () => {
          if (!this.listOn(which)) listWaits[which] = 0;
          else if (root.isConnected && root.getClientRects().length) { listWaits[which] = 0; this.listMount(which, root); }
          else if (--listWaits[which] > 0) requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      },
      // A list item's note, for every list that shows one: bold, italics, code
      // and http links over escaped text, and a run of `- ` lines as a bulleted
      // list. Code spans are set aside first, so an asterisk inside one stays
      // an asterisk.
      noteHtml(note){
        const code = [];
        const inline = (p) => window.esc(p.replace(/`([^`]+)`/g, (_, c) => '\u0000' + (code.push(c) - 1) + '\u0000'))
          .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener" class="link link-hover text-primary">$1</a>')
          .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
          .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,;:]|$)/g, '$1<em>$2</em>')
          .replace(/\u0000(\d+)\u0000/g, (_, i) => '<code class="font-mono text-sm">' + window.esc(code[i]) + '</code>');
        const para = (lines) => '<p class="mb-2 last:mb-0 whitespace-pre-line">' + inline(lines.join('\n')) + '</p>';
        const bullets = (lines) => '<ul class="list-disc pl-5 mb-2 last:mb-0">'
          + lines.map(l => '<li>' + inline(l.slice(2)) + '</li>').join('') + '</ul>';
        return String(note || '').split(/\n{2,}/).map(p => {
          const runs = [];
          for (const line of p.split('\n')) {
            const li = line.startsWith('- ');
            if (runs.length && runs[runs.length - 1].li === li) runs[runs.length - 1].lines.push(line);
            else runs.push({ li, lines: [line] });
          }
          return runs.map(r => (r.li ? bullets : para)(r.lines)).join('');
        }).join('');
      },
      snagSeenLabel(it){
        const n = {};
        for (const d of it.seen || []) n[d] = (n[d] || 0) + 1;
        return Object.entries(n).map(([d, k]) => k > 1 ? d + ' ×' + k : d).join(', ');
      },
      todayYmd(){
        const d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      },
      // The id is a slug of the title's first six words, as the log's were
      // short names, made unique against the list.
      async addSnag(){
        const text = this.snagDraft.trim();
        if (!text || !this.hasToken()) return;
        const L = await this.listsKit();
        const base = L.slug(text.split(/\s+/).slice(0, 6).join(' ')) || 'snag';
        let id = base;
        for (let n = 2; this.snagItems.some(x => x.id === id); n++) id = base + '-' + n;
        const repo = this.snagRepo || window.__app?.DEFAULT_REPO || '';
        const row = { id, text, ...(repo ? { repo } : {}), seen: [this.todayYmd()], created_at: new Date().toISOString() };
        this.snagDraft = '';
        // The new snag takes the card: seen today, it is the list's first row.
        this.snagOpen = id;
        const ok = await this.writeSnags(items => [...items, row], 'Snag "' + clip(text) + '" via Web Tools');
        if (!ok) this.snagDraft = text;
      },
      async deleteSnag(it){
        if (!this.hasToken()) return;
        const before = this.snagItems.slice();
        const ok = await this.writeSnags(items => items.filter(x => x.id !== it.id),
          'Delete snag "' + clip(it.text) + '" via Web Tools');
        if (ok) this.offerUndo('Deleted "' + clip(it.text, 30) + '"', () =>
          this.writeSnags(restoreItem(before, it.id), 'Undo the delete of "' + clip(it.text) + '" via Web Tools'));
      },
      startSnagEdit(it){
        this.closeOpenEdit();
        this.editId = it.id;
        this.editDraft = it.text || '';
        this.editNote = it.note || '';
        this.snagOpen = it.id;
        this.armOutside();
      },
      // The title and the entry together, the absent-when-unset rule for the
      // entry. Synchronous up to the write, as closeOpenEdit needs.
      async commitSnagEdit(it){
        if (this.editId !== it.id) return;
        const before = this.snagItems.slice();
        const was = it.text;
        const text = this.editDraft.trim();
        const note = this.editNote.trim();
        this.editId = null;
        if (!text || !this.hasToken()) return;
        if (text === it.text && note === (it.note || '')) return;
        const ok = await this.writeSnags(editItem(it.id, x => { x.text = text; if (note) x.note = note; else delete x.note; return x; }),
          'Edit snag "' + clip(was, 32) + '" via Web Tools');
        if (ok) this.offerUndo('Edited "' + clip(was, 30) + '"', () =>
          this.writeSnags(restoreItem(before, it.id), 'Undo the edit of "' + clip(was, 32) + '" via Web Tools'));
      },

      // ── Ping ───────────────────────────────────────────────────────────────
      // Questions put to Gemini. Sending one files a lenovo-daemon `ping`
      // errand on the registry's `background` branch (kits/errands.js
      // pingRequest, BRANCH); the Gemini Lenovo daemon in web-tools-private
      // forwards the prompt to Gemini and writes the reply to
      // errands/results/<id>.json there. Each question shows its
      // stage as it happens: sent, thinking once the daemon claims it, then
      // the reply.
      //
      // The errand folders are the whole store; no list file is kept. The
      // listings say what needs reading, and name each file's blob sha. A
      // blob under a sha never changes, so each ask and reply is kept in this
      // browser's IndexedDB by sha (UserCalls.shaStore, its own database) and
      // read by sha only when new: an open costs the three listings, not a
      // contents read per file. Final replies are held by blob SHA;
      // interim replies keep polling. Asks filed from a session's command line
      // show here too. While an ask is open the pane re-lists every 15
      // seconds, and stops when none is left open or after an hour.
      async errandsKit(){
        if (!window.Errands && window.gh?.load) await window.gh.load('kits/errands.js');
        return window.Errands;
      },
      async loadPings({ quiet = false } = {}){
        if (!quiet) { this.pingLoading = true; this.pingErr = ''; }
        try {
          const E = await this.errandsKit();
          const reg = this.regGH(E.BRANCH);
          const listing = async (dir) => {
            try { return (await reg.ls(dir, FRESH())).filter(f => f.type === 'file'); }
            catch (e) { if (e?.status === 404) return []; throw e; }
          };
          const [requests, claims, results] = await Promise.all([E.DIR.req, 'errands/claims', E.DIR.res].map(listing));
          const store = window.UserCalls?.shaStore?.('web-tools-errand-files') || null;
          const shas = new Map([[E.DIR.req, requests], [E.DIR.res, results]].flatMap(([dir, files]) => files.map(f => [dir + '/' + f.name, f.sha])));
          let have = new Map();
          try { if (store) have = await store.getMany([...new Set(shas.values())]); } catch {}
          const fetched = [];
          const text = async (path) => {
            const sha = shas.get(path);
            if (sha && typeof have.get(sha) === 'string') return have.get(sha);
            if (!sha) return (await reg.get(path, FRESH())).text;
            const t = new TextDecoder().decode(await reg._blobBytes(sha));
            have.set(sha, t); fetched.push([sha, t]);
            return t;
          };
          const claimNames = claims.map(f => f.name), resultNames = results.map(f => f.name);
          const resultFiles = new Map(results.map(f => [f.name, f]));
          const held = new Map(this.pingItems.map(p => [p.id, p]));
          const rows = (await Promise.all(E.pingNames(requests.map(f => f.name)).slice(0, PING_SHOW + 5).map(async (name) => {
            const id = name.slice(0, -5);
            let p = held.get(id);
            if (!p) {
              try {
                const r = JSON.parse(await text(E.DIR.req + '/' + name));
                p = { id, prompt: String(r?.run?.args?.prompt ?? ''), createdAt: r.createdAt || '', open: true };
              } catch (e) { return null; }
            }
            const resultFile = resultFiles.get(name);
            if (p.stage === 'answered' && p.reply != null && p.resultSha && p.resultSha === resultFile?.sha)
              return { ...p, local: false };
            p = { ...p, local: false, stage: E.pingStage(name, claimNames, resultNames) };
            if (p.stage !== 'answered' && p.reply != null) p.stage = 'reply';
            if (p.stage !== 'answered') return p;
            try {
              const res = JSON.parse(await text(E.DIR.res + '/' + name));
              const outcome = E.resultState(res);
              if (!outcome) throw new Error('Unreadable ping result');
              const bodies = outcome === 'declined' ? [res.message, res.data?.reply, res.data?.report]
                : [res.data?.reply, res.data?.report, res.message];
              return { ...p, stage: outcome === 'reply' ? 'reply' : 'answered', outcome,
                       resultSha: resultFile?.sha || '', ok: outcome !== 'failed',
                       at: outcome === 'declined' ? res.closedAt || res.fulfilledAt || res.data?.updatedAt || ''
                         : res.data?.updatedAt || res.closedAt || '',
                       reply: bodies.find(value => typeof value === 'string' && value.trim()) || '' };
            } catch (e) { return { ...p, stage: p.reply != null ? 'reply' : 'thinking' }; }   // keep reading an unavailable result
          }))).filter(Boolean);
          try { if (store && fetched.length) await store.putMany(fetched); } catch {}
          try { if (store) await store.keep(new Set(shas.values())); } catch {}
          // A listing can lag the write that filed an ask, so a question this
          // pane just sent is kept until the listing catches up.
          const listed = new Set(rows.map(p => p.id));
          const fresh = this.pingItems.filter(p => p.local && !listed.has(p.id));
          this.pingItems = [...fresh, ...rows]
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, PING_SHOW);
          this.armPingPoll();
        } catch (e) {
          if (!quiet) this.pingErr = 'Load failed: ' + (e?.message || e);
        } finally { this.pingLoading = false; }
      },
      armPingPoll(){
        const open = this.pingItems.some(p => p.stage === 'sent' || p.stage === 'thinking' || p.stage === 'reply');
        if (!open) { clearTimeout(this.pingTimer); this.pingTimer = null; this.pingUntil = 0; window.__jobDisarm?.('ping'); return; }
        if (this.pingTimer) return;
        if (!this.pingUntil) this.pingUntil = Date.now() + 60 * 60 * 1000;
        // Every 15 seconds, or at the reset when the counter is spent
        // (gh-boot.js, __ghRateWait), when the turn only re-arms.
        const wait = Math.max(15000, window.__ghRateWait?.() || 0);
        this.pingTimer = setTimeout(async () => {
          this.pingTimer = null;
          window.__jobDisarm?.('ping');
          if (Date.now() > this.pingUntil) { this.pingUntil = 0; return; }
          if (window.__ghRateWait?.() > 0) return this.armPingPoll();
          if (this.hasToken()) await asJob('Poll Gemini pings', 'timer', () => this.loadPings({ quiet: true }));
        }, wait);
        window.__jobArm?.('ping', 'Poll Gemini pings', Date.now() + wait);
      },
      async sendPing(){
        const prompt = this.pingDraft.trim();
        if (!prompt || this.pingSending || !this.hasToken()) return;
        this.pingSending = true;
        try {
          const E = await this.errandsKit();
          const reg = this.regGH(E.BRANCH);
          if (typeof reg.save !== 'function' && window.gh?.load) await window.gh.load('gh-store.js');
          const req = E.pingRequest({ prompt, registry: this.registry() });
          await reg.save(E.DIR.req + '/' + req.id + '.json', req, 'Ping Gemini: "' + clip(prompt, 40) + '" via Web Tools');
          this.pingDraft = '';
          this.pingItems = [{ id: req.id, prompt, createdAt: req.createdAt, stage: 'sent', open: true, local: true },
                            ...this.pingItems].slice(0, PING_SHOW);
          this.pingUntil = 0;
          this.armPingPoll();
        } catch (e) {
          Alpine.store('toast')?.('warning', 'Could not ping Gemini: ' + (e?.message || e), 'alert-error', 6000);
        } finally { this.pingSending = false; }
      },
      togglePing(p){ p.open = !p.open; },

      // ── The daemon's status ────────────────────────────────────────────────
      // Whether the Gemini Lenovo daemon is running, read from what it
      // leaves (kits/errands.js daemonHealth holds the rule). Two reads when
      // the view opens: the topics rollup on `background`, which only the
      // daemon writes, for when it last worked; and the newest commit to this
      // year's session records on main, for whether work is waiting on it. Ping's own
      // questions count as well. Silence cannot tell a running daemon from a
      // stopped one, so Check files a `status` errand, which the daemon
      // answers at once.
      async loadDaemon(reg){
        try {
          const E = await this.errandsKit();
          const [roll, commits] = await Promise.all([
            this.regGH(E.BRANCH).get('state/session-topics.json', FRESH()).then(f => JSON.parse(f.text)).catch(() => null),
            reg.req('commits?path=sessions/' + new Date().getUTCFullYear() + '&per_page=1', FRESH()).catch(() => []),
          ]);
          const lastTopicsAt = Object.values(roll?.sessions || {}).map(r => r.analyzed_at || '')
            .filter(Boolean).sort().pop() || '';
          const c = Array.isArray(commits) ? commits[0] : null;
          this.daemon = { ...this.daemon, read: true, lastTopicsAt,
                          lastRecordAt: c?.commit?.committer?.date || c?.commit?.author?.date || '' };
        } catch (e) { /* the marker is an extra; Ping stands without it */ }
      },
      // The reading as a status dot's class, for the Ping row and the Ping tab.
      get daemonDot(){
        const h = this.daemonHealth;
        if (!h) return '';
        if (h.level === 'up') return 'status-success';
        if (h.level === 'checking') return 'status-info animate-pulse';
        if (h.level === 'behind') return h.why === 'check' ? 'status-error' : 'status-warning';
        return 'bg-base-content/30';
      },
      get daemonHealth(){
        if (!this.daemon.read || !window.Errands) return null;
        const { lastTopicsAt, lastRecordAt, check } = this.daemon;
        return window.Errands.daemonHealth({ lastTopicsAt, lastRecordAt, check, pings: this.pingItems });
      },
      get daemonText(){
        const h = this.daemonHealth;
        if (!h) return '';
        const ago = h.at ? this.agoShort(h.at) : '';
        if (h.level === 'checking') return 'Checking the daemon';
        if (h.level === 'up') return ago === 'now' ? 'Daemon active just now' : 'Daemon active ' + ago + ' ago';
        if (h.level === 'quiet') return 'Daemon quiet for ' + ago;
        if (h.level === 'unknown') return 'Daemon not heard from yet';
        if (h.why === 'check') return 'Daemon not answering';
        if (h.why === 'ping') return 'Daemon behind: a Ping has waited ' + ago;
        return 'Daemon behind: sessions waiting ' + ago;
      },
      async checkDaemon(){
        const c = this.daemon.check;
        if ((c && !c.closedAt) || !this.hasToken()) return;
        try {
          const E = await this.errandsKit();
          const reg = this.regGH(E.BRANCH);
          if (typeof reg.save !== 'function' && window.gh?.load) await window.gh.load('gh-store.js');
          const req = E.statusRequest({ registry: this.registry() });
          await reg.save(E.DIR.req + '/' + req.id + '.json', req, 'Check the Gemini Lenovo daemon via Web Tools');
          this.daemon = { ...this.daemon, check: { id: req.id, createdAt: req.createdAt } };
          this.armDaemonPoll();
        } catch (e) {
          Alpine.store('toast')?.('warning', 'Could not check the daemon: ' + (e?.message || e), 'alert-error', 6000);
        }
      },
      // Every 10 seconds while the check is out, for at most ten minutes.
      armDaemonPoll(){
        const c = this.daemon.check;
        if (!c || c.closedAt || Date.now() - Date.parse(c.createdAt) > 10 * 60000) {
          clearTimeout(this.daemonTimer); this.daemonTimer = null; window.__jobDisarm?.('daemon'); return;
        }
        if (this.daemonTimer) return;
        // At the reset instead when the counter is spent (gh-boot.js,
        // __ghRateWait); the ten-minute limit still ends it.
        const wait = Math.max(10000, window.__ghRateWait?.() || 0);
        this.daemonTimer = setTimeout(async () => {
          this.daemonTimer = null;
          window.__jobDisarm?.('daemon');
          if (this.hasToken() && !(window.__ghRateWait?.() > 0)) await asJob('Poll daemon check', 'timer', () => this.readCheck());
          this.armDaemonPoll();
        }, wait);
        window.__jobArm?.('daemon', 'Poll daemon check', Date.now() + wait);
      },
      async readCheck(){
        const c = this.daemon.check;
        if (!c || c.closedAt) return;
        try {
          const E = await this.errandsKit();
          const res = JSON.parse((await this.regGH(E.BRANCH).get(E.DIR.res + '/' + c.id + '.json', FRESH())).text);
          const outcome = E.resultState(res);
          if (!outcome) return;
          this.daemon = { ...this.daemon, check: { ...c, ok: outcome !== 'failed', outcome,
            closedAt: outcome === 'reply' ? '' : res.closedAt || new Date().toISOString(), host: res?.data?.host || '' } };
        } catch (e) { /* not answered yet */ }
      },

      // ── Pins ───────────────────────────────────────────────────────────────
      // The estate Pin list: personal memory as internal links, same
      // registry-file mechanics as the two lists above. The item is richer
      // ({id, target, title, note?, group?, created_at}) because a pin points
      // rather than says; target speaks the estate's one addressing grammar
      // (owner/repo[@ref]:path, lib/kits/repo-address.js). The name is shared with
      // the per-repo `pins` manifest field on purpose: both mean keep-at-hand,
      // that one a repo describing its own entry points, this one the person
      // across the estate. The exit asymmetry is the contract: deleting a jot
      // is the jot's exit, while unpinning removes only the pointer and the
      // target stays where it lives. note and group have no form fields yet;
      // they are honored when present (edit lists/pin.json, or let an agent
      // session enrich the file).
      async loadPins(reg){
        this.pinLoading = true;
        this.pinErr = '';
        try {
          const { items, text } = await (await this.listsKit()).read(reg, PIN_PATH);
          if (text) window.SourcePeek?.seed(this.listPeek(PIN_PATH), text);
          this.pinItems = items;
        } catch (e) {
          this.pinItems = [];
          if (e?.status !== 404) this.pinErr = 'Load failed: ' + (e.message || e);
        } finally { this.pinLoading = false; }
      },
      async reloadPins(){
        if (!this.hasToken()) return;
        const reg = this.regGH();
        await this.loadPins(reg);
      },
      // Stored order is the sort, like the links board: groups appear in the
      // order their first pin does, items in authored order within one. An
      // ungrouped pin files under its repo's short name, so the fallback
      // grouping still says something.
      get pinGroups(){
        const groups = [], at = {};
        for (const it of this.pinItems){
          const addr = window.RepoAddress?.parse?.(it.target);
          const label = it.group || (addr ? addr.repo.split('/').pop() : 'pins');
          if (!(label in at)){ at[label] = groups.length; groups.push({ label, written: !!it.group, items: [] }); }
          groups[at[label]].items.push(it);
        }
        return groups;
      },
      async addPin(){
        const spec = this.pinDraft.trim();
        if (!spec || !this.hasToken()) return;
        const addr = window.RepoAddress?.parse?.(spec);
        // A rejected draft stays in the input: the fix is usually one
        // character, and clearing it would charge the typo twice.
        if (!addr){ this.pinErr = 'Not an address (owner/repo[@ref]:path)'; return; }
        this.pinErr = '';
        const title = this.pinTitle.trim() || addr.path.replace(/\/+$/, '').split('/').pop();
        this.pinDraft = ''; this.pinTitle = '';
        const row = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                      target: spec, title, created_at: new Date().toISOString() };
        await this.writePins(items => [...items, row], 'Pin "' + clip(title) + '" via Web Tools');
      },
      async deletePin(it){
        if (!this.hasToken()) return;
        const before = this.pinItems.slice();
        const ok = await this.writePins(items => items.filter(x => x.id !== it.id),
          'Unpin "' + clip(it.title || it.target) + '" via Web Tools');
        if (ok) this.offerUndo('Unpinned "' + clip(it.title || it.target, 30) + '"', () =>
          this.writePins(restoreItem(before, it.id), 'Undo the unpin of "' + clip(it.title || it.target) + '" via Web Tools'));
      },

      // ── Created lists ────────────────────────────────────────────────────
      // Every titled file in the registry's or the hub's lists/ folder other
      // than the three above. kits/lists.js owns the file shape, the capability vocabulary
      // and every write; this half holds what is on screen. The gestures keep
      // the built-in lists' rules: a whole-file write per gesture, made
      // through a fresh read, a toast on failure, an undo offer after a delete
      // or an edit that puts back one item, and the one shared editId slot
      // (ids here start with 'l').
      async listsKit(){
        if (!window.Lists && window.gh?.load) await window.gh.load('kits/lists.js');
        return window.Lists;
      },
      async loadCreatedLists(reg){
        this.createdLoading = true;
        this.createdErr = ''; this.createdErrTip = '';
        try {
          const L = await this.listsKit();
          const own = this.registry(), hub = this.defaultRepo();
          // A repository or a file that does not read leaves the rest on
          // screen, and is said under the tabs.
          const unread = [], said = [];
          const homes = [[reg, own], ...(hub === own ? [] : [[this.listGH({ repo: hub }), hub]])];
          const found = (await Promise.all(homes.map(async ([gh, repo]) => {
            try {
              const got = await L.discover(gh);
              unread.push(...(got.unread || []));
              return got.map(l => ({ ...l, repo }));
            } catch (e) {
              said.push('The lists in ' + this.repoShort(repo) + ' could not be read: ' + (e?.message || e));
              window.__note?.(e, { where: 'alpineComponents/lists-view.js', why: 'The lists in ' + repo + ' are left out' });
              return [];
            }
          }))).flat().sort((a, b) => a.title.localeCompare(b.title));
          for (const l of found) window.SourcePeek?.seed(this.listPeek(l.path, l.repo), l.text);
          this.createdLists = found.map(({ text, ...l }) => l);
          if (unread.length) {
            const names = unread.map(u => u.path.split('/').pop());
            said.push(unread.length + (unread.length === 1 ? ' list' : ' lists') + ' could not be read: '
              + names.slice(0, 3).join(', ') + (names.length > 3 ? ' and ' + (names.length - 3) + ' more' : ''));
            this.createdErrTip = unread.map(u => u.path.split('/').pop() + ': ' + u.error).join('\n');
          }
          this.createdErr = said.join(' · ');
        } catch (e) {
          this.createdLists = [];
          this.createdErr = 'Load failed: ' + (e?.message || e);
        } finally { this.createdLoading = false; }
      },

      // ── The Lists view's tabs ─────────────────────────────────────────────
      // The open list is the shell's listsTab, stamped as &tab=, so back and
      // forward walk the lists and a link opens one. listOpen is what the pane
      // draws: the shell's key while the created lists are still being read,
      // so a link to one does not flash To-do first, and To-do for a key no
      // list answers to.
      get listTab(){ return window.__app?.listsTab || 'to-do'; },
      get listOpen(){
        const t = this.listTab;
        if (LIST_TABS.includes(t) || this.createdLoading) return t;
        if (this.createdLists.some(l => this.listKey(l.path) === t)) return t;
        // A renamed list's header keeps its old file names in `formerly`, so
        // a link made before the rename still opens it.
        const moved = this.createdLists.find(l => (l.header?.formerly || []).some(n => this.listKey(n) === t));
        return moved ? this.listKey(moved.path) : 'to-do';
      },
      get listIsCreated(){ return !LIST_TABS.includes(this.listOpen); },
      // ── The session board ─────────────────────────────────────────────
      get boardList(){
        return this.createdLists.find(l => l.path === 'lists/board.json' && this.listRepo(l) === this.registry()) || null;
      },
      get boardOpen(){
        const l = this.boardList;
        if (l && !this.boardKitReady) this.boardKit();
        return !!l && this.listIsCreated && this.createdList === l;
      },
      get boardTitleMax(){ return window.Board?.TITLE_MAX || 140; },
      get boardPosts(){ return this.boardKitReady && this.boardList ? window.Board.posts(this.boardList.items) : []; },
      async boardKit(){
        if (this._boardLoading) return;
        this._boardLoading = true;
        try {
          if (!window.Board && window.gh?.load) await window.gh.load('kits/board.js');
          if (!window.Notes && window.gh?.load) await window.gh.load('kits/notes.js');
          this.boardKitReady = !!window.Board;
          if (this.hasToken() && window.Notes) this.boardOwner = await window.Notes.author(this.regGH()).catch(() => '');
        } finally { this._boardLoading = false; }
      },
      boardTitleOf(post){ return window.Board?.title(post) || ''; },
      // The programs a signature can name: each declaration's name, label and
      // standing session, with its row for the icon.
      boardPrograms(){
        const home = window.Programs?.HOME || this.registry();
        const decl = window.__app?.estateConfigs?.[home]?.programs || [];
        const rows = window.__app?.sidebarPrograms || [];
        return decl.filter(d => d && d.name).map(d => {
          const row = rows.find(r => r.name === d.name) || null;
          return { name: d.name, label: row?.label || d.label || d.name, session: d.session || '', row };
        });
      },
      // A post's or a reply's signer, with the date it was written.
      boardSign(x){
        const B = window.Board;
        if (!B) return { name: '', kind: 'unmarked', img: '', href: '', at: '' };
        const isNote = Object.prototype.hasOwnProperty.call(x, 'about');
        const who = isNote ? B.noteAuthor(x) : B.author(x);
        const alias = !who.session && !who.short && !who.persona && this.boardList?.header?.signers?.[who.name];
        if (alias && !who.title) who.title = alias.title || '';
        if (!who.title) who.title = this.boardSessionTitle(alias || who);
        return { ...B.signer(who, { programs: this.boardPrograms(), owner: this.boardOwner, signers: this.boardList?.header?.signers || {} }), at: isNote ? x.at : x.created_at };
      },
      // A worker session's title, from the registry's session cache
      // (kits/estate-search.js sessionsById), read once per session.
      boardSessionTitle(who){
        const key = who.short || who.session;
        if (!key) return '';
        if (this.boardTitles[key] !== undefined) return this.boardTitles[key];
        this.boardTitles[key] = '';
        (async () => {
          if (!window.EstateSearch && window.gh?.load) await window.gh.load('kits/estate-search.js');
          const rows = await window.EstateSearch.sessionsById({ id: key, registry: this.registry(), token: window.TOKEN, cap: 1 });
          const t = rows[0]?.title || '';
          if (t) this.boardTitles = { ...this.boardTitles, [key]: t };
        })().catch(() => {});
        return '';
      },
      boardMark(s){
        if (s.img) return s.img;
        if (s.kind === 'program' && s.program) return window.Programs?.iconSrc(s.program) || '';
        return '';
      },
      // Every note in a post's thread, the replies to replies included,
      // oldest first, so the newest sits last above the reply box.
      boardReplies(post){
        if (!window.Notes || !this.boardList) return [];
        const about = window.Notes.listItem(this.registry(), 'lists/board.json', post.id);
        const flat = (ns) => ns.flatMap(n => [n, ...flat(n.replies || [])]);
        return flat(window.Notes.threads(this.noteItems, a => a === about)).sort((a, b) => a.at.localeCompare(b.at));
      },
      boardMarkdown(el, md){
        if (!md) { el.replaceChildren(); return; }
        el.textContent = md;
        (async () => {
          if (!window.chatRender && window.gh?.load) await window.gh.load('kits/chat-render.js');
          if (!window.chatRender) return;
          await window.chatRender.ready();
          el.replaceChildren(window.chatRender.markdown(md));
        })().catch(() => {});
      },
      // An image in the registry, read with the token (the repository is
      // private, so an <img> cannot fetch it) and shown from an object URL.
      boardImage(path){
        if (this.boardImages[path] !== undefined) return this.boardImages[path];
        this.boardImages[path] = '';
        this.regGH().bytes(path).then(r => {
          const type = /\.png$/i.test(path) ? 'image/png' : /\.gif$/i.test(path) ? 'image/gif' : /\.webp$/i.test(path) ? 'image/webp' : /\.svg$/i.test(path) ? 'image/svg+xml' : 'image/jpeg';
          this.boardImages = { ...this.boardImages, [path]: URL.createObjectURL(new Blob([r.bytes], { type })) };
        }).catch(() => {});
        return '';
      },
      async boardUpload(id, files){
        const reg = this.regGH();
        if (typeof reg.saveBytes !== 'function' && window.gh?.load) await window.gh.load('gh-store.js');
        const paths = [];
        for (const [i, f] of files.entries()) {
          const name = String(f.name || 'image').toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+/, '').slice(-60) || 'image';
          const path = 'lists/board/' + id + '/' + (i + 1) + '-' + name;
          await reg.saveBytes(path, await f.arrayBuffer(), 'board: image for ' + id + ' via Web Tools');
          paths.push(path);
        }
        return paths;
      },
      boardAuthor(){ return { name: this.boardOwner || '', persona: 'owner' }; },
      async boardPost(){
        const list = this.boardList, title = this.boardTitle.trim();
        if (!list || !title || this.boardBusy || !this.hasToken()) return;
        this.boardBusy = true;
        try {
          const L = await this.listsKit();
          const id = L.newId('b');
          const images = this.boardFiles.length ? await this.boardUpload(id, this.boardFiles) : [];
          const body = this.boardBody.trim();
          const post = { id, title: title.slice(0, this.boardTitleMax), ...(body ? { body } : {}), ...(images.length ? { images } : {}),
                         author: this.boardAuthor(), created_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z') };
          if (await this.mutateCreated(list, items => [...items, post], 'board: post ' + id + ' via Web Tools')) {
            this.boardTitle = ''; this.boardBody = ''; this.boardFiles = []; this.boardComposing = false;
          }
        } catch (e) {
          Alpine.store('toast')?.('warning', 'Post failed: ' + (e?.message || e), 'alert-error', 6000);
        } finally { this.boardBusy = false; }
      },
      async boardReply(post){
        const text = (this.boardReplyDrafts[post.id] || '').trim();
        if (!text || this.boardBusy) return;
        this.boardBusy = true;
        try {
          const about = window.Notes.listItem(this.registry(), 'lists/board.json', post.id);
          if (await this.writeNote(about, text)) { this.boardReplyDrafts = { ...this.boardReplyDrafts, [post.id]: '' }; this.boardReplyOpen = ''; }
        } finally { this.boardBusy = false; }
      },
      async boardPin(post){
        const list = this.boardList;
        if (!list) return;
        await this.mutateCreated(list, items => items.map(x => x.id !== post.id ? x
          : (({ pinned, ...rest }) => post.pinned ? rest : { ...rest, pinned: true })(x)),
          'board: ' + (post.pinned ? 'unpin ' : 'pin ') + post.id + ' via Web Tools');
      },
      async boardRetire(post){
        const list = this.boardList;
        if (!list || !confirm('Retire "' + this.boardTitleOf(post) + '"? It leaves the board and stays in the file.')) return;
        await this.mutateCreated(list, items => items.map(x => x.id !== post.id ? x
          : { ...x, done: true, done_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z') }), 'board: retire ' + post.id + ' via Web Tools');
      },
      // A created list's key is its file name in the kit's slug, which a hand
      // named file may not already be, unless a built-in holds that name, as a
      // list titled Ping or Note would; that one takes "-list".
      listKey(path){
        const name = String(path).replace(/^lists\//, '').replace(/\.json$/, '');
        const k = window.Lists ? window.Lists.slug(name) : name;
        return LIST_TABS.includes(k) ? k + '-list' : k;
      },
      // What one list's forms leave open goes when another list opens: a tap
      // on a tab (goList, which also covers a tap on the open tab while the
      // new-list form is up) and back or forward, which reach the shell
      // without passing here (the listTab watch in init). Left open, a list's
      // settings form outlived Back to another list, and Save renamed that one.
      leaveList(){
        this.createdNew = false;
        this.createdSetOpen = false;
        this.createdOpenId = '';
        this.closeOpenEdit();
      },
      goList(key, replace = false){
        this.leaveList();
        window.__app?.goListsTab?.(key, replace);
      },
      tabOn(key){ return !this.createdNew && this.listOpen === key; },
      revealTab(el){ el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); },
      // One tab per list: the icon and title its section used to head with,
      // and the count that sat beside them. Snag's reads "3 of 168" while the
      // add box filters it; To-do's turns red while any item is hot; Note's
      // counts the notes its list holds, a reply being in its note's card.
      // The lists a scheduled run writes come last, after the hairline. A
      // created list that checks off counts its open items, as To-do does.
      get listTabs(){
        const created = [...this.createdLists.filter(l => !this.listIsLog(l)), ...this.createdLists.filter(l => this.listIsLog(l))];
        return [
          { key: 'to-do', title: 'To-do', icon: 'list-checks', count: this.todoOpen.length, hot: this.todoHot.length },
          { key: 'jot', title: 'Jot', icon: 'lightbulb', count: this.jotItems.length },
          { key: 'pin', title: 'Pin', icon: 'push-pin', count: this.pinItems.length },
          { key: 'snag', title: 'Snag', icon: 'warning-diamond',
            count: this.snagDraft.trim() && this.snagItems.length ? this.snagRows.length + ' of ' + this.snagItems.length : this.snagItems.length },
          { key: 'ping', title: 'Ping', icon: 'sparkle', dot: this.daemonDot },
          { key: 'note', title: 'Note', icon: 'chat-circle-text', count: this.noteThreads.length },
          ...created.map((l, i) => ({ key: this.listKey(l.path), title: l.title, icon: l.icon,
                                      count: l === this.boardList && window.Board ? window.Board.posts(l.items).length
                                        : this.createdHas(l, 'done') ? l.items.filter(it => !it.done).length : l.items.length,
                                      first: this.listIsLog(l) && !this.listIsLog(created[i - 1]) })),
        ];
      },
      get createdPick(){ return this.createdLists.find(l => this.listKey(l.path) === this.listOpen)?.path || ''; },
      get createdList(){ return this.createdLists.find(l => l.path === this.createdPick) || null; },
      createdHas(list, cap){ return !!list && list.capabilities.includes(cap); },
      // ── Authored labels ────────────────────────────────────────────────
      // A created list's title, a pin group and a jot's kind are written by
      // the owner or a session, unrecorded which. Each shows the tip
      // kits/authored-tip.js composes. The built-in tabs' titles are the app's.
      authoredTip(kind, o){ return window.AuthoredTip ? window.AuthoredTip.tip(kind, o) : { lead: '', icon: '', text: '' }; },
      listTip(l){
        const c = l.first !== undefined && this.createdLists.find(x => this.listKey(x.path) === l.key);
        return c ? this.authoredTip('list', { what: 'title', source: (c.repo ? c.repo + ' ' : '') + c.path })
                 : { lead: '', icon: '', text: '' };
      },
      // A pin group the pins name, or, where none does, the repo's short
      // name the view falls back to, which nobody wrote as a group.
      pinGroupTip(g){
        if (!g.written) return { lead: 'Repo name', icon: 'ph ph-git-fork', text: 'The repo’s short name; these pins name no group' };
        return this.authoredTip('pin-group', { what: 'group', source: PIN_PATH + ' group' });
      },
      jotKindTip(){
        const t = this.authoredTip('jot', { what: 'kind', source: JOT_PATH + ' kind' });
        return { ...t, lead: 'Jot kind' };
      },
      // An item's id beside its title, for a list whose ids are what citations
      // name: one whose header sets `show_id`, prefixed by its `id_prefix`
      // (`h:` for a house policy, nothing for a peeve's P number).
      createdIdLabel(list, it){
        const h = list?.header;
        return h?.show_id && it?.id ? String(h.id_prefix || '') + it.id : '';
      },
      // A created list's kinds: the header's `kinds` in their order, then any
      // other kind its items carry, so a kind typed into the file still gets a chip.
      createdKinds(list){
        if (!list) return [];
        const seed = (Array.isArray(list.header?.kinds) ? list.header.kinds : []).map(KIND).filter(Boolean);
        const used = list.items.map(it => KIND(it.kind)).filter(Boolean);
        return [...new Set([...seed, ...used])];
      },
      // File order, which is the order things were added. A list that checks
      // off puts its done items after the open ones, file order within each,
      // so checking one off moves only that one.
      createdRows(list){
        // The board draws its own section (boardPosts), so its items, which
        // carry a title rather than text, never reach the generic rows.
        if (!list || list === this.boardList) return [];
        if (!this.createdHas(list, 'done')) return list.items;
        return [...list.items.filter(it => !it.done), ...list.items.filter(it => it.done)];
      },
      // The one writer for this section. It returns whether the write landed,
      // as writeBuiltIn does, because the undo offers and the add form's restore
      // both decide on it. A change to the header (title, icon, capabilities)
      // goes through here too, so describe() re-reads what the file now says.
      // `to` is a new path for a rename that moves the file (Lists.move).
      async mutateCreated(list, change, message, to){
        try {
          const L = await this.listsKit();
          const res = to ? await L.move(this.listGH(list), list.path, to, change, message)
                         : await L.mutate(this.listGH(list), list.path, change, message);
          // A rename that moves the open list's file moves its tab's key too.
          const wasOpen = this.createdPick === list.path;
          if (to) list.path = to;
          Object.assign(list, L.describe(list.path, res.header), { header: res.header, items: res.items });
          if (to && wasOpen) this.goList(this.listKey(to), true);
          this.seedList(list.path, res.value, list.repo);
          return true;
        } catch (e) {
          Alpine.store('toast')?.('warning', list.title + ' save failed: ' + (e?.message || e), 'alert-error', 6000);
          return false;
        }
      },
      // `note` is written only when set, the absent-when-unset rule a jot's
      // kind and a pin's note follow. A failed write puts both drafts back.
      async addToCreated(){
        const list = this.createdList;
        const text = this.createdDraft.trim();
        if (!list || !text || !this.hasToken()) return;
        const note = this.createdNoteDraft.trim();
        this.createdDraft = ''; this.createdNoteDraft = '';
        const L = await this.listsKit();
        const item = { id: L.newId('l'), text, ...(note ? { note } : {}), created_at: new Date().toISOString() };
        const ok = await this.mutateCreated(list, items => [...items, item],
          'Add "' + clip(text) + '" to ' + list.title + ' via Web Tools');
        if (!ok) { this.createdDraft = text; this.createdNoteDraft = note; }
      },
      async toggleCreatedDone(list, it){
        if (!this.hasToken()) return;
        const done = !it.done;
        await this.mutateCreated(list, items => items.map(x => {
          if (x.id !== it.id) return x;
          const next = { ...x };
          if (done) { next.done = true; next.done_at = new Date().toISOString(); }
          else { delete next.done; delete next.done_at; }
          return next;
        }), (done ? 'Check off "' : 'Reopen "') + clip(it.text) + '" in ' + list.title + ' via Web Tools');
      },
      async deleteFromCreated(list, it){
        if (!this.hasToken()) return;
        const before = list.items.slice();
        const ok = await this.mutateCreated(list, items => items.filter(x => x.id !== it.id),
          'Delete "' + clip(it.text) + '" from ' + list.title + ' via Web Tools');
        if (ok) this.offerUndo('Deleted "' + clip(it.text, 30) + '"', () =>
          this.mutateCreated(list, restoreItem(before, it.id), 'Undo the delete of "' + clip(it.text) + '" via Web Tools'));
      },
      // A tap reads: it opens the row, or closes it if it was open. Only one
      // row is open at a time.
      toggleCreatedOpen(it){
        this.createdOpenId = this.createdOpenId === it.id ? '' : it.id;
      },
      startCreatedEdit(it){
        this.closeOpenEdit();
        this.createdOpenId = it.id;
        this.editId = it.id;
        this.editDraft = it.text || '';
        this.editNote = it.note || '';
        this.editKind = KIND(it.kind);
        this.armOutside();
      },
      // Everything before the first await is synchronous, which closeOpenEdit
      // depends on: the slot is checked, cleared and read here, and only the
      // write is left pending.
      async commitCreatedEdit(list, it){
        if (this.editId !== it.id) return;
        const before = list.items.slice();
        const was = it.text;
        const text = this.editDraft.trim();
        const note = this.editNote.trim();
        // A list without the kind capability leaves an item's kind as the file has it.
        const kind = this.createdHas(list, 'kind') ? KIND(this.editKind) : KIND(it.kind);
        this.editId = null;
        if (!text || !this.hasToken()) return;
        if (text === it.text && note === (it.note || '') && kind === KIND(it.kind)) return;
        const ok = await this.mutateCreated(list, items => items.map(x => {
          if (x.id !== it.id) return x;
          const next = { ...x, text };
          if (note) next.note = note; else delete next.note;
          if (kind) next.kind = kind; else delete next.kind;
          return next;
        }), 'Edit "' + clip(was, 32) + '" in ' + list.title + ' via Web Tools');
        if (ok) this.offerUndo('Edited "' + clip(was, 30) + '"', () =>
          this.mutateCreated(list, restoreItem(before, it.id), 'Undo the edit back to "' + clip(was, 32) + '" via Web Tools'));
      },

      // A new list is a title and an icon. The title also names the file
      // (Lists.pathFor), once; renaming later changes only the title.
      openCreatedNew(){
        this.createdSetOpen = false;
        this.createdNew = true;
        this.createdNewTitle = '';
        this.createdNewIcon = '';
        this.$nextTick(() => this.$refs.createdNewTitle?.focus());
      },
      async createList(){
        const title = this.createdNewTitle.trim();
        if (!title || !this.hasToken()) return;
        try {
          const L = await this.listsKit();
          const list = await L.create(this.regGH(), { title, icon: this.createdNewIcon });
          this.seedList(list.path, { ...list.header, items: [] });
          this.createdLists = [...this.createdLists, list].sort((a, b) => a.title.localeCompare(b.title));
          this.goList(this.listKey(list.path));
        } catch (e) {
          Alpine.store('toast')?.('warning', 'List not created: ' + (e?.message || e), 'alert-error', 6000);
        }
      },
      // The icon a typed name would get, so the field previews it as it is typed.
      iconClass(name){ return 'ph-' + (window.Lists ? window.Lists.icon(name) : 'list-bullets'); },

      // The list's own settings: its title, its icon, whether its items check
      // off, and whether they carry a kind, with the kinds offered as chips.
      // Capabilities the pane cannot render for a created list are kept as the
      // file has them; only `done` and `kind` are set from here.
      toggleCreatedSettings(){
        const list = this.createdList;
        if (!list) return;
        this.createdNew = false;
        this.createdSetOpen = !this.createdSetOpen;
        this.createdSetTitle = list.title;
        this.createdSetIcon = list.icon;
        this.createdSetDone = this.createdHas(list, 'done');
        this.createdSetKind = this.createdHas(list, 'kind');
        this.createdSetKinds = (Array.isArray(list.header?.kinds) ? list.header.kinds : []).join(', ');
      },
      async saveCreatedSettings(){
        const list = this.createdList;
        const title = this.createdSetTitle.trim();
        if (!list || !title || !this.hasToken()) return;
        const L = await this.listsKit();
        const icon = L.icon(this.createdSetIcon);
        const done = this.createdSetDone;
        const tag = this.createdSetKind;
        const kinds = [...new Set(this.createdSetKinds.split(',').map(KIND).filter(Boolean))];
        const hadKinds = (Array.isArray(list.header?.kinds) ? list.header.kinds : []).join(',');
        this.createdSetOpen = false;
        if (title === list.title && icon === list.icon && done === this.createdHas(list, 'done')
            && tag === this.createdHas(list, 'kind') && kinds.join(',') === hadKinds) return;
        const was = list.title;
        // A title whose file name differs moves the file, so the name in the
        // folder always matches the list. A title that slugs to nothing keeps
        // the file where it is.
        const to = this.listProposed(list) ? '' : L.pathFor(title);
        const ok = await this.mutateCreated(list, (items, header) => {
          const caps = (Array.isArray(header.capabilities) ? header.capabilities : []).filter(c => c !== 'done' && c !== 'kind');
          if (done) caps.push('done');
          if (tag) caps.push('kind');
          const next = { ...header, title, icon };
          if (caps.length) next.capabilities = caps; else delete next.capabilities;
          if (kinds.length) next.kinds = kinds; else delete next.kinds;
          return { items, header: next };
        }, (title === was ? 'Edit the list "' + clip(title, 40) + '"'
                          : 'Rename the list "' + clip(was, 32) + '" to "' + clip(title, 32) + '"') + ' via Web Tools',
        to && to !== list.path ? to : undefined);
        if (ok) this.createdLists = [...this.createdLists].sort((a, b) => a.title.localeCompare(b.title));
      },
      // Only an empty list goes, and the button says so by being absent
      // otherwise (Lists.remove refuses a list with items either way).
      async deleteCreatedList(){
        const list = this.createdList;
        if (!list || list.items.length || !this.hasToken()) return;
        try {
          const L = await this.listsKit();
          await L.remove(this.listGH(list), list.path, 'Delete the empty list "' + clip(list.title, 40) + '" via Web Tools');
          this.createdLists = this.createdLists.filter(l => l.path !== list.path);
          // To the next created list, or to To-do when that was the last.
          this.goList(this.createdLists[0] ? this.listKey(this.createdLists[0].path) : 'to-do');
        } catch (e) {
          Alpine.store('toast')?.('warning', 'List not deleted: ' + (e?.message || e), 'alert-error', 6000);
        }
      },
      // ── The pin picker: the tap route into the add form ──────────────────
      // The shared path-picker (the fab's), mounted lazily on first toggle
      // (see the template note). Picking a file fills pinDraft with the
      // formatted address and closes the panel; the + commit stays the one
      // add path, so paste and pick converge and a title can ride either.
      _pinPicker(){
        const host = this.$refs && this.$refs.pinPicker;
        const el = host && host.firstElementChild;
        return (el && el.__pathPicker) || null;
      },
      get pinPickerOpen(){ const p = this._pinPicker(); return !!(p && p.open); },
      togglePinPicker(){
        if (!this.pinPickerWanted){
          this.pinPickerWanted = true;
          this.$nextTick(() => this._pinPicker()?.toggle?.());
          return;
        }
        this._pinPicker()?.toggle?.();
      },
      // The picker reads through a GH with the viewer's token; repo/ref here
      // are only the instance's defaults, since every root names its own.
      pinPickerGh(){
        if (!window.GH) return null;
        return new window.GH({ token: window.TOKEN, repo: this.defaultRepo() });
      },
      // Estate members first (the cards this view already loaded), then every
      // other repo the token can see: a pin usually names the estate, but is
      // not fenced to it. Owner prefix dropped where it matches the registry's,
      // as in the fab's roots. Resolved lazily at first open, which is the
      // shape path-picker is built for.
      async pinPickerRoots(){
        const owner = this.registry().split('/')[0] + '/';
        const short = n => (n.startsWith(owner) ? n.slice(owner.length) : n);
        const members = this.memberRepos;
        const roots = members.map(n => ({ repo: n, ref: '', label: short(n) }));
        const gh = this.pinPickerGh();
        if (gh && typeof gh.repos === 'function'){
          try {
            const list = await gh.repos('', { quiet: true });
            for (const r of (list || [])){
              const n = r.full_name;
              if (n && !members.includes(n)) roots.push({ repo: n, ref: '', label: short(n) });
            }
          } catch {}
        }
        return roots;
      },
      pinPicked(d){
        if (!d || !d.repo || !d.path) return;
        const addr = { repo: d.repo, ref: d.ref || '', path: d.path };
        this.pinDraft = window.RepoAddress?.fmt?.(addr) ||
          (addr.repo + (addr.ref ? '@' + addr.ref : '') + ':' + addr.path);
        this.pinErr = '';
        // File mode stays open for the next grab by design; a pin add is one
        // grab, so close it and hand the eye back to the filled draft.
        const p = this._pinPicker();
        if (p) p.open = false;
      },

      // Open a pin where the sidebar's per-repo Pinned block opens: in the
      // browser, a last segment with an extension as a file, otherwise the
      // Files view at that folder.
      async openPin(it){
        const addr = window.RepoAddress?.parse?.(it.target);
        if (!addr || !window.__app) return;
        await window.__app.ensureBrowser(addr.repo, addr.ref || '');
        const last = addr.path.replace(/\/+$/, '').split('/').pop();
        if (/\.[A-Za-z0-9]+$/.test(last)) await window.__app.openFile(addr.path);
        else await window.__app.openFolder(addr.path);
      },

    };
  });
});
