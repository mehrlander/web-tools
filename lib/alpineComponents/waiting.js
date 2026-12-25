document.addEventListener('alpine:init', function() {
  Alpine.data('waiting', function(opts = {}) {
    // THREE MOUNTS. Activity's Calls tab mounts this with no mode and lists
    // decisions, merges and other kinds; its Props tab mounts it as
    // waiting({ mode: 'props' }) and lists the documents with held edits; the
    // Context view's Documents mounts it as waiting({ mode: 'docs' }) and
    // lists the documents as main holds them. DOCS is either document list,
    // PROPS the held one. Each mount keeps its own keys on the shell (K
    // below) and hears its own events, so a pick in one does not move another.
    const PROPS = opts.mode === 'props', DOCS = PROPS || opts.mode === 'docs';
    const K = PROPS
      ? { view: 'props', call: 'propsCall', group: 'propsGroup', session: 'propsSession', tab: '', ev: 'web-tools:props-' }
      : DOCS
      ? { view: 'docs', call: 'docsCall', group: 'docsGroup', session: '', tab: '', ev: 'web-tools:docs-' }
      : { view: 'calls', call: 'waitingCall', group: 'waitingGroup', session: 'waitingSession', tab: 'waitingTab', ev: 'web-tools:waiting-' };
    // The view's reads on arrival run as jobs (gh-boot.js, the job ledger),
    // named for the mount, so the Traffic page can say which calls they made.
    // A read started and not awaited is a job of its own: its calls are off
    // the await chain of the job that started it.
    const asJob = (what, fn) => window.__job ? window.__job((PROPS ? 'Props: ' : DOCS ? 'Context: ' : 'Calls: ') + what, { cause: 'arrival' }, fn) : fn();
    // The Waiting view: what waits on the owner, in one place (owner,
    // 2026-10-04: "is there somewhere in the app I can see them, and does it
    // include doc calls?"). Two queues, read by lib/kits/user-calls.js: the
    // open user calls, and the Text collection's proposals Dictate would stage
    // on each file as it stands.
    //
    // THREE TABS: Calls, Edits, Tighten (owner, 2026-10-06: "group and
    // rename"). The proposals split by what their variant's purpose does to
    // the text (mdVariants.kind): an edit changes what a paragraph says, most
    // often an update after a change elsewhere made a claim wrong; a
    // tightening keeps what it says in fewer or plainer words. The two differ
    // in urgency, since an unapplied edit leaves a wrong statement and an
    // unapplied tightening costs nothing, so Edits comes first. A file with
    // both kinds is a row in each tab, and its Review opens Dictate with only
    // that tab's kind staged (&proposed=edit or &proposed=tighten).
    //
    // TWO CONTAINERS AND NOTHING ABOVE THEM (owner, 2026-10-06, on a phone:
    // "the list on the top and then the embedded swiper basically on the
    // bottom in its own container ... the standing calls would be in one tab,
    // and then the list of the other proposals would be in another tab"). The
    // list holds the tabs in its own head row, so the view spends no height on
    // a title. Below the list, a STRIP of detail cards, one per row the list
    // shows: a swipe moves to the next row's card and the list's selection
    // follows it, kept in view inside the list and never by scrolling the
    // page; a pick in the list moves the strip. One head row above the strip
    // counts the card in view and carries its ways out. At @3xl the two
    // containers sit side by side instead of stacked.
    //
    // THE EXPANDER IS THE DECK TAKEOVER (owner, 2026-10-06: "the natural way
    // ... is that it would just have the ability to go into the swipe deck
    // cards and swipe through everything in the list above"). It replaced a
    // mode that hid the list and gave the strip the whole height, which was a
    // second full-screen idiom beside the house one. The deck shows the same
    // cards (CARD) over the same rows, opened on the row in view; back closes
    // it onto the list with the selection where the swipe left it.
    //
    // The pattern is budget-drs's corpusSwiper (mehrlander/budget-drs, app/view/views/
    // corpora.js, the Comp and CSM tabs), which took it from this repo's
    // branch page (branch-brief.js, its file strip). The strip is built the
    // branch page's way, in Alpine, rather than on swipeDeck.core(): a card
    // here is Alpine markup with md-diff mounted into it, and a core slide is
    // filled by a render callback outside Alpine's tree.
    //
    // The detail is what was a click away before 2026-10-05: a call's brief
    // and recommendation, and each edit's reason above the edit itself, drawn
    // as md-diff's inline reading (the words that leave struck, the words that
    // arrive tinted); a file's staged proposals the same way, with who
    // proposed each and on what basis. A card mounts when the strip comes
    // within one card of it and then stays mounted, so swiping back is instant.
    //
    // A CALL IS ANSWERED WHERE IT IS READ (owner, 2026-10-06, on a phone, of
    // two merge calls whose card was empty and whose Answer opened another
    // page: "there's a lot of extra steps there for no reason. And the
    // decision could be made right here"). The detail container is built as a
    // header, a body and a footer (owner, later the same day: "to the extent
    // that we have like button content for taking action, it would make
    // sense to put that in a footer ... right there on the surface always").
    //
    //   Header  the call's status, read from GitHub rather than claimed: its
    //           PR in its state's colour, CI on the PR's head commit, GitHub's
    //           mergeable_state, the other PRs it names still open, and a
    //           count of what moved since it was filed. Each says what it
    //           checked in its title-tip, and on a merge call what Merge does
    //           about it; none asks the owner to act, since answering Merge
    //           sends the session to resolve conflicts and failing checks
    //           first. The header holds status and ways out, never an action.
    //           It has no refresh (owner, 2026-10-18: "I'm not convinced we
    //           want a refresh button. Can always refresh browser"): a reload
    //           reads it all again, at most a minute old since GitHub lets the
    //           browser keep each read that long, and the address carries the
    //           call in view (`call`), so a reload lands back on it.
    //   Body    what the answer rests on: the brief and the recommendation,
    //           or for a merge what ships, what is loose and what changes on
    //           main, then the materials one link each. These are the filing
    //           session's words at filing time and nothing re-verifies them;
    //           the moved count is what says they may be stale.
    //   Footer  the answers as buttons, each two taps with the second on
    //           Confirm in the same place, because a session acts on the
    //           answer as soon as it is commented on the PR. A message instead
    //           of a merge, or a note with a decision, opens from its own
    //           button in the footer itself, not in a modal. So does a
    //           question for Gemini (owner, 2026-10-18, after one tap on the
    //           header's Gemini mark filed a check at once: "I should need to
    //           confirm that ... possibly there should be a mechanism for a
    //           custom inquiry. The bottom container could hold the form"):
    //           the mark opens the form, and only its Ask files anything. A
    //           documentation call puts Review here, opening its call page,
    //           and a file puts Review in Dictate.
    //
    // The answer is written as the call page writes it (UserCallForm.postAnswer)
    // and, where the call names a PR, commented there, which wakes the session
    // watching it.
    //
    // THE HEAD ROW'S WAYS OUT ARE ICONS (owner, 2026-10-06: the Open link "is
    // kind of superfluous at this point ... it should be more minimal and just
    // an icon"). A call answered here keeps one: the Claude mark, opening the
    // session that filed it in Claude Code, as the session page and the
    // Activity view's session deck draw it. The call's own page dropped out
    // (owner, same day: "we don't need that"), since the card and the deck
    // now carry everything the page did but render the materials, which the
    // card links one by one. The session is resolved
    // from state/session-menu.json, the store's short-id index, and the mark
    // is left off a call whose session the index no longer carries. A
    // documentation call and a file keep a labelled Review, since their call
    // page and Dictate are where they are answered.
    //
    // Calls are cheap (one listing and a read each) and come first; the
    // proposals need the collection's passages, so they arrive after, their tab
    // saying so meanwhile. The nav entry is standing, with the count of open
    // calls as its badge (the shell's waitingCount).
    const U = () => window.UserCalls;
    const inquiryReads = new Map();
    let programRead = null;
    const esc = (s) => window.esc(s);
    // ONE ROW FOR EVERY LIST (owner, 2026-12-25): the Inquiries list's type
    // and rules, so Calls reads at the size of its neighbours. A name, the
    // recommendation under it, then the program and inquiry the call belongs
    // to, less whichever the grouping's heading already says.
    const ROW = `<div class="border-b border-base-200 px-2 py-1.5 hover:bg-base-200/60" data-part="item"
                      :class="[isOn('call:' + c.id) && 'bg-primary/10 hover:bg-primary/10', (settled(c) || !c.open) && 'opacity-60']">
                   <button type="button" @click="pickRow(c.id)" data-waiting-call :data-kind="c.kind" :data-key="'call:' + c.id"
                           class="flex w-full min-w-0 cursor-pointer items-start gap-2.5 text-left" :aria-current="isOn('call:' + c.id) ? 'true' : null">
                     <i class="ph mt-0.5 shrink-0 text-lg text-base-content/50" :class="kindIcon(c)" aria-hidden="true"></i>
                     <span class="flex min-w-0 flex-1 flex-col">
                       <span class="flex min-w-0 items-start gap-2">
                         <span class="min-w-0 flex-1 text-base font-medium line-clamp-2" data-part="title" x-text="c.name || c.question"
                               :data-title-tip="c.name ? c.question : ''"></span>
                         <span x-show="c.open && ((c.pr && (!!ciIcon(c) || !!mergeIcon(c))) || easy(c) || unmet(c).length > 0)"
                               class="flex h-6 shrink-0 items-center gap-1 text-lg leading-none" data-waiting-row-status>
                           <span x-show="easy(c)" data-waiting-row-easy data-title-tip="Easy: firm, reversible, small, and waiting on nothing."
                                 class="text-success-content"><i class="ph ph-lightning"></i></span>
                           <span x-show="unmet(c).length > 0" data-waiting-row-waits :data-title-tip="depsTip(c)"
                                 class="text-warning"><i class="ph ph-hourglass-medium"></i></span>
                           <span x-show="!!ciIcon(c)" :data-title-tip="ciTip(c)" :class="ciTone(c)"><i class="ph" :class="ciIcon(c)"></i></span>
                           <span x-show="!!mergeIcon(c)" :data-title-tip="mergeTip(c)" :class="mergeTone(c)"><i class="ph" :class="mergeIcon(c)"></i></span>
                         </span>
                         <span class="shrink-0 font-mono text-xs leading-6 tabular-nums text-base-content/50" data-part="meta"
                               x-text="ago(c.created)" :data-title-tip="whoTip(c)"></span>
                       </span>
                       <span x-show="!!rowLine(c)" class="text-sm leading-snug text-base-content/70 line-clamp-2" data-waiting-line data-part="summary" x-html="rowHtml(c)"></span>
                     </span>
                   </button>
                   <div class="min-w-0 truncate pl-7 text-sm leading-snug text-base-content/50" data-waiting-context
                        @click="openCallContext($event)" x-html="callContextHtml(c, group || 'row')"></div>
                 </div>`;
    // One row's card, drawn by the strip and by the deck takeover alike: in
    // scope it needs `r`, the row, and `deck`, true only inside the deck.
    // The call's status (header), its actions (footer) and its card (body),
    // each drawn by the container and by the deck takeover alike. In scope
    // they need `r`, the row, and `deck`, true only inside the deck.
    const STATUS = `
                        <span class="hidden" x-init="loadFacts(r.c); loadSince(r.c)"></span>
                        <template x-if="r.c.pr">
                          <a :href="prUrl(r.c.pr)" target="_blank" rel="noopener" data-waiting-pr :data-title-tip="prTip(r.c)"
                             class="inline-flex items-center gap-1 rounded-full border px-2 text-sm leading-6 shrink-0 hover:bg-base-200" :class="prTone(r.c)">
                            <i class="ph ph-git-pull-request"></i><span x-text="'#' + prNum(r.c)"></span></a>
                        </template>
                        <button type="button" x-show="!!branchOf(r.c)" @click="openBranch(r.c)" data-waiting-branch
                                class="btn btn-sm btn-ghost btn-square shrink-0" data-title-tip-lead="Open in Activity"
                                :data-title-tip="branchOf(r.c)?.name" aria-label="Open the branch in Activity">
                          <i class="ph ph-git-branch text-lg"></i></button>
                        <span x-show="!!ciIcon(r.c)" data-waiting-ci :data-title-tip="ciTip(r.c)"
                              class="inline-flex text-xl leading-none shrink-0" :class="ciTone(r.c)"><i class="ph" :class="ciIcon(r.c)"></i></span>
                        <span x-show="!!mergeIcon(r.c)" data-waiting-mergeable :data-title-tip="mergeTip(r.c)"
                              class="inline-flex text-xl leading-none shrink-0" :class="mergeTone(r.c)"><i class="ph" :class="mergeIcon(r.c)"></i></span>
                        <span x-show="!!prsLine(r.c)" data-waiting-prs :data-title-tip="prsTip(r.c)"
                              class="inline-flex items-center gap-1 text-sm text-base-content/70 shrink-0"><i class="ph ph-git-pull-request"></i><span x-text="prsLine(r.c)"></span></span>
                        <span x-show="movedCount(r.c) > 0" data-waiting-moved :data-title-tip="sinceLine(r.c)"
                              class="badge badge-sm badge-warning gap-1 shrink-0"><i class="ph ph-pulse"></i><span x-text="movedCount(r.c) + ' new'"></span></span>
    `;
    const FOOT = `
                        <div class="flex flex-col gap-2" data-waiting-actions>
                          <template x-if="r.kind === 'call' && !r.c.open">
                            <div class="flex items-start gap-2 text-sm" data-waiting-answer>
                              <i class="ph ph-check-circle text-lg text-success shrink-0"></i>
                              <div class="min-w-0">
                                <span class="font-medium" x-text="'Answered: ' + lastAnswer(r.c)"></span>
                                <span class="text-base-content/50" x-text="answerBy(r.c)"></span>
                                <p x-show="lastNote(r.c)" class="text-base-content/70" x-text="lastNote(r.c)"></p>
                              </div>
                            </div>
                          </template>
                          <!-- The message or note opens from its button, in
                               place, rather than standing open or in a modal. -->
                          <template x-if="r.kind === 'call' && r.c.open && noteOpen[r.c.id]">
                            <div class="flex items-center gap-2" :class="r.c.kind !== 'merge' && 'sm:hidden'" data-waiting-note-field>
                              <input type="text" x-model="notes[r.c.id]" x-init="$nextTick(() => $el.focus({ preventScroll: true }))"
                                     class="input input-sm input-bordered w-auto grow basis-40 min-w-0"
                                     :placeholder="r.c.kind === 'merge' ? 'A message, or a note on the call' : 'A note, with your answer or on its own'">
                              <template x-if="r.c.kind === 'merge'">
                                <button type="button" class="btn btn-sm btn-primary shrink-0" data-waiting-send-message
                                        :disabled="!(notes[r.c.id] || '').trim() || !!sending[r.c.id]" @click="answer(r.c, 'Message', notes[r.c.id])">Send</button>
                              </template>
                              <!-- A note on the call answers nothing: it waits in the
                                   notes store, where the card and the next session read it. -->
                              <button type="button" class="btn btn-sm btn-ghost shrink-0 gap-1" data-waiting-save-note
                                      :disabled="!(notes[r.c.id] || '').trim() || !!noting[r.c.id]" @click="saveNote(r.c, notes[r.c.id])"
                                      data-title-tip="Keep this as a note on the call, without answering it">
                                <span x-show="noting[r.c.id]" class="loading loading-spinner loading-xs"></span>
                                <i x-show="!noting[r.c.id]" class="ph ph-note-pencil"></i><span>Note</span></button>
                            </div>
                          </template>
                          <!-- THE ADJUSTMENT, as the call form draws it: what to
                               change, then whether the session goes ahead or
                               comes back with a new call first. -->
                          <template x-if="r.kind === 'call' && r.c.open && adjOpen[r.c.id]">
                            <div class="flex flex-col gap-2" data-waiting-adjust>
                              <textarea x-model="adjText[r.c.id]" rows="2" :disabled="!!sending[r.c.id]"
                                        x-init="$nextTick(() => $el.focus({ preventScroll: true }))"
                                        class="textarea textarea-bordered w-full text-base leading-snug"
                                        placeholder="What should change?" aria-label="What should change?"></textarea>
                              <div class="flex flex-wrap items-center gap-2">
                                <div role="radiogroup" aria-label="Then" class="flex flex-wrap gap-1.5">
                                  <template x-for="t in (ucf?.THEN || [])" :key="t.k">
                                    <button type="button" role="radio" :aria-checked="String(thenOf(r.c) === t.k)" :data-then="t.k" @click="adjThen[r.c.id] = t.k"
                                            class="btn btn-sm btn-ghost gap-1.5 border" :class="thenOf(r.c) === t.k ? 'border-primary/50 bg-primary/10 text-primary' : 'border-base-300'">
                                      <i class="ph" :class="t.icon"></i><span x-text="t.label"></span></button>
                                  </template>
                                </div>
                                <button type="button" class="btn btn-sm btn-primary shrink-0 gap-1.5" data-waiting-adjust-send
                                        :disabled="!(adjText[r.c.id] || '').trim() || !!sending[r.c.id]"
                                        @click="answer(r.c, 'Adjust', adjText[r.c.id], thenOf(r.c))">
                                  <span x-show="sending[r.c.id] === 'Adjust'" class="loading loading-spinner loading-xs"></span>
                                  <i x-show="sending[r.c.id] !== 'Adjust'" class="ph ph-paper-plane-tilt"></i><span>Send</span></button>
                              </div>
                              <p class="text-sm leading-snug text-base-content/70" x-text="(ucf?.THEN || []).find((t) => t.k === thenOf(r.c))?.hint || ''"></p>
                            </div>
                          </template>
                          <!-- A question for Gemini, opened from its mark like the
                               note: empty asks whether the call still holds, and
                               nothing is filed until Ask. -->
                          <template x-if="r.kind === 'call' && r.c.open && askOpen[r.c.id]">
                            <div class="flex flex-col gap-2" data-waiting-ask>
                              <textarea x-model="questions[r.c.id]" rows="2" :disabled="geminiBusy(r.c)"
                                        x-init="$nextTick(() => $el.focus({ preventScroll: true }))"
                                        class="textarea textarea-bordered w-full text-base leading-snug"
                                        placeholder="Your question, or leave empty to ask whether the call still holds"></textarea>
                              <p x-show="!!checks[r.c.id]" class="text-sm text-base-content/60" data-waiting-ask-stage
                                 x-text="geminiTip(r.c)"></p>
                              <div class="flex items-center gap-2">
                                <button type="button" class="btn btn-sm btn-primary shrink-0 gap-1.5" data-waiting-ask-send
                                        :disabled="geminiBusy(r.c)" @click="askGemini(r.c, questions[r.c.id])">
                                  <span x-show="geminiBusy(r.c)" class="loading loading-spinner loading-xs"></span><span>Ask</span></button>
                                <button type="button" class="btn btn-sm btn-ghost shrink-0" @click="askOpen[r.c.id] = false">Close</button>
                              </div>
                            </div>
                          </template>
                          <template x-if="r.kind === 'call' && r.c.open && r.c.kind === 'merge' && !!prDone(r.c)">
                            <div class="flex items-center gap-2 text-sm text-base-content/70" data-waiting-pr-done>
                              <i class="ph ph-info text-lg shrink-0"></i><span x-text="prDone(r.c)"></span></div>
                          </template>
                          <!-- A DECISION'S NOTE STANDS INLINE (owner, 2026-12-01):
                               the answers, then the note they carry, then a Note
                               button that keeps it without answering. A call
                               with several options keeps the note behind its
                               button on a phone, where the row has no room.
                               Ask Gemini stays, last and quiet. A merge keeps
                               its message behind its button. -->
                          <template x-if="r.kind === 'call' && r.c.open && (r.c.consultation || answersOf(r.c).length)">
                            <div class="flex flex-wrap items-center gap-2" data-waiting-answer-row>
                              <template x-for="o in answersOf(r.c)" :key="o">
                                <button type="button" data-waiting-answer-btn :data-option="o" :disabled="!!sending[r.c.id]" @click="tapAnswer(r.c, o)"
                                        class="btn btn-sm gap-1.5 max-w-full" :class="answerClass(r.c, o)" :aria-expanded="isAdjust(r.c, o) ? String(!!adjOpen[r.c.id]) : null" :data-title-tip="answerTip(r.c, o)">
                                  <span x-show="sending[r.c.id] === o" class="loading loading-spinner loading-xs"></span>
                                  <i x-show="sending[r.c.id] !== o && !!answerIcon(r.c, o)" class="ph" :class="answerIcon(r.c, o)"></i>
                                  <span class="truncate max-w-80" x-text="answerLabel(r.c, o)"></span>
                                </button>
                              </template>
                              <template x-if="(r.c.kind !== 'merge' || r.c.consultation) && !adjOpen[r.c.id]">
                                <div class="flex min-w-0 grow basis-40 items-center gap-1" :class="answersOf(r.c).length > 1 && 'max-sm:hidden'" data-waiting-note-inline>
                                  <input type="text" x-model="notes[r.c.id]" class="input input-sm input-bordered min-w-0 grow"
                                         :placeholder="r.c.consultation ? 'Add a comment' : 'A note, with your answer or on its own'">
                                  <button type="button" x-show="!!(notes[r.c.id] || '').trim()" class="btn btn-sm btn-ghost btn-square shrink-0" data-waiting-save-note
                                          :disabled="!!noting[r.c.id]" @click="saveNote(r.c, notes[r.c.id])"
                                          data-title-tip="Keep this as a note on the call, without answering it" aria-label="Keep as a note">
                                    <span x-show="noting[r.c.id]" class="loading loading-spinner loading-xs"></span>
                                    <i x-show="!noting[r.c.id]" class="ph ph-note-pencil text-lg"></i></button>
                                </div>
                              </template>
                              <button type="button" data-waiting-note @click="noteOpen[r.c.id] = !noteOpen[r.c.id]"
                                      x-show="r.c.kind === 'merge' || (answersOf(r.c).length > 1 && !adjOpen[r.c.id])"
                                      class="btn btn-sm btn-ghost btn-square" :class="[noteOpen[r.c.id] && 'btn-active', r.c.kind !== 'merge' && 'sm:hidden']"
                                      :aria-label="r.c.kind === 'merge' ? 'Message instead' : 'Add a note'"
                                      :data-title-tip="r.c.kind === 'merge' ? 'A message instead of merging, or a note on the call' : 'A note with your answer, or on its own'">
                                <i class="ph text-lg" :class="r.c.kind === 'merge' ? 'ph-chat-circle-text' : 'ph-note-pencil'"></i></button>
                              <button type="button" data-waiting-gemini x-show="r.c.kind !== 'documentation'" @click="askOpen[r.c.id] = !askOpen[r.c.id]"
                                      :data-stage="checks[r.c.id]?.stage || ''" :class="askOpen[r.c.id] ? 'btn-active' : 'opacity-50 grayscale hover:opacity-100 hover:grayscale-0'"
                                      class="btn btn-xs btn-ghost btn-square ml-auto" data-title-tip-lead="Ask Gemini"
                                      :data-title-tip="geminiTip(r.c)" aria-label="Ask Gemini about this call">
                                <span x-show="geminiBusy(r.c)" class="loading loading-spinner loading-xs"></span>
                                <span x-show="!geminiBusy(r.c)" class="inline-flex" x-html="geminiMark()"></span></button>
                            </div>
                          </template>
                          <!-- A pick is answered on its board, so its footer opens it. -->
                          <template x-if="r.kind === 'call' && r.c.open && r.c.kind === 'pick'">
                            <a :href="boardOf(r.c)" data-waiting-board class="btn btn-sm btn-primary self-start gap-1.5"
                               data-title-tip="Pick on the call's board"><i class="ph ph-images"></i><span>Open board</span></a>
                          </template>
                          <p x-show="r.kind === 'call' && !!sendErr[r.c.id]" class="text-sm text-error" x-text="r.kind === 'call' ? sendErr[r.c.id] : ''"></p>
                          <template x-if="r.kind === 'file' ? r.f.staged > 0 : r.kind === 'call' && r.c.kind === 'documentation'">
                            <a :href="actionHref(r)" target="_blank" rel="noopener" data-waiting-open :data-kind="r.kind"
                               class="btn btn-sm btn-primary self-start gap-1.5"><i class="ph ph-pencil-line"></i><span x-text="r.kind === 'file' ? 'Review in Dictate' : 'Review the edits'"></span></a>
                          </template>
                        </div>
    `;
    const CARD = `
                    <!-- A documentation call's card is its form (userCallForm),
                         the document with each edit drawn inline, recorded
                         there, as on the session page's Calls tab. -->
                    <template x-if="mounted[r.id] && r.kind === 'call' && isDoc(r)">
                      <div class="h-full min-h-0 flex flex-col" data-waiting-doc-form :data-id="r.c.id" x-init="mountForm(r.c, $el, deck)"></div>
                    </template>
                    <!-- A document no call holds, read only, as the viewer
                         renders it (held-doc.js without a call). -->
                    <template x-if="mounted[r.id] && r.kind === 'doc'">
                      <div class="h-full min-h-0 flex flex-col" data-waiting-doc-plain :data-id="r.key" x-init="mountPlain(r.d, $el)"></div>
                    </template>
                    <template x-if="mounted[r.id] && r.kind === 'call' && !isDoc(r)">
                      <article class="grow flex flex-col gap-4" data-waiting-detail-call :data-id="r.c.id">
                        <div class="text-sm text-base-content/70" data-waiting-detail-context
                             @click="openCallContext($event)" x-html="callContextHtml(r.c)"></div>
                        <!-- In the deck the header is the kit's, so the call's
                             status rides at the head of its card. -->
                        <template x-if="deck && hasStatus(r)">
                          <div class="flex items-center gap-1.5 flex-wrap" data-waiting-status>${STATUS}</div>
                        </template>
                        <!-- The call's own text wraps plainly: Safari's
                             evens the rag of a whole paragraph, so
                             its lines stopped short of the card's right edge
                             (owner, 2026-10-19). -->
                        <p x-show="r.c.name && r.c.question" class="text-lg font-medium" data-waiting-question x-text="r.c.question"></p>
                        <!-- What sort of call it is, as filed: size, how firm,
                             one-way or not, what it waits on, and the derived
                             Easy. GitHub's live state is the header's. -->
                        <div x-show="shapeOf(r.c).length" class="flex items-center gap-1.5 flex-wrap" data-waiting-shape
                             x-init="loadDeps(r.c)">
                          <template x-for="t in shapeOf(r.c)" :key="t.key">
                            <span class="badge gap-1" :class="[t.tone, t.go && 'cursor-pointer']" :data-shape="t.key" :data-title-tip="t.tip"
                                  :role="t.go ? 'button' : null" :tabindex="t.go ? 0 : null" @click="t.go && focusCall(t.go)" @keydown.enter="t.go && focusCall(t.go)">
                              <i class="ph" :class="t.icon"></i><span x-text="t.label"></span></span>
                          </template>
                        </div>
                        <!-- A brief that letters its options, "(A) … (B) …", lays
                             them out one to a line, the recommended one marked
                             as its row is. -->
                        <template x-for="b in [briefOf(r.c)]" :key="r.c.id">
                          <div x-show="r.c.brief" class="flex flex-col gap-2 text-base text-base-content/80" data-waiting-brief>
                            <p x-show="b.stem" x-text="b.stem"></p>
                            <ul x-show="b.options.length" class="flex flex-col gap-1.5" data-waiting-options>
                              <template x-for="o in b.options" :key="o.key">
                                <li class="flex gap-2" :class="o.key === b.rec && 'text-base-content'" :data-option="o.key">
                                  <span class="w-5 shrink-0 font-medium" x-text="o.key"></span>
                                  <span class="min-w-0"><span x-text="o.text"></span><i x-show="o.key === b.rec" class="ph ph-lightbulb ml-1.5 align-[-0.1em] text-amber-600"
                                     role="img" aria-label="Recommended" data-title-tip="Recommended"></i></span></li>
                              </template>
                            </ul>
                            <p x-show="b.after" x-text="b.after"></p>
                          </div>
                        </template>
                        <div x-show="r.c.recommend" class="text-base" data-waiting-recommend>
                          <span class="font-medium">Recommended:</span>
                          <span x-text="r.c.recommend"></span><span x-show="r.c.why" class="text-base-content/60" x-text="', since ' + r.c.why"></span>
                        </div>
                        <template x-if="r.c.kind !== 'documentation' && (r.c.open || r.c.consultation)">
                          <section class="flex flex-col gap-2 text-sm" data-call-review
                                   x-data="reviewForm()">
                            <div x-show="r.c.consultation" class="flex flex-col gap-1.5">
                              <strong x-text="r.c.purpose === 'consultation' ? 'Request for comment · No decision needed' : 'Request for comment'"></strong>
                              <p x-text="r.c.consultation?.request"></p>
                              <div class="flex flex-wrap gap-x-3 gap-y-1">
                                <template x-for="id in r.c.related_inquiries || []" :key="id">
                                  <a :href="inquiryHref(id)" class="link link-primary" x-text="inquiryTitle(id)"></a>
                                </template>
                              </div>
                              <template x-for="(person, i) in r.c.consultation?.invitees || []" :key="i">
                                <div class="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-base-300 pt-1.5">
                                  <p class="min-w-0 grow basis-48"><b x-text="person.to"></b> <span x-show="person.question !== r.c.consultation?.request" x-text="' · ' + person.question"></span></p>
                                  <button type="button" class="btn btn-xs btn-ghost text-primary" data-copy-invitation
                                          x-show="r.c.open" @click="copyInvite(r.c, person, i)"
                                          x-text="copied === i ? 'Copied' : 'Copy invitation'"></button>
                                </div>
                              </template>
                              <textarea x-show="manual" readonly class="textarea textarea-bordered w-full" aria-label="Invitation to copy"
                                        :value="manual" @focus="$el.select()"></textarea>
                            </div>
                            <details x-show="r.c.open">
                              <summary class="cursor-pointer text-primary w-fit" data-request-comments
                                       x-text="r.c.consultation ? 'Add reviewer' : 'Request comments'"></summary>
                              <form class="flex flex-col gap-1.5 mt-2" @submit.prevent="requestReview(r.c, $el)">
                                <input required x-model="recipient" class="input input-sm input-bordered w-full"
                                       placeholder="Program, session or persona" aria-label="Program, session or persona">
                                <textarea required x-model="prompt" class="textarea textarea-bordered w-full" rows="2"
                                          placeholder="What should the reviewer consider?" aria-label="Review question"></textarea>
                                <div class="flex flex-wrap items-center gap-2">
                                  <button class="btn btn-sm btn-primary" :disabled="busy || !recipient.trim() || !prompt.trim()">Save invitation</button>
                                  <span class="text-base-content/70">Copy and send each invitation yourself.</span>
                                </div>
                                <p role="alert" class="text-error" x-show="problem" x-text="problem"></p>
                              </form>
                            </details>
                          </section>
                        </template>
                        <!-- A MERGE CALL: what ships, what stays loose, and what
                             changes on main. The PR itself is in the header. -->
                        <template x-if="r.c.kind === 'merge'">
                          <div class="flex flex-col gap-4" data-waiting-merge>
                            <ul class="flex flex-col gap-3" data-waiting-shipped>
                              <template x-for="(x, i) in (r.c.shipped || [])" :key="r.c.id + ':s' + i">
                                <li class="flex gap-2.5">
                                  <span class="mt-0.5 size-6 shrink-0 rounded-full grid place-items-center" :class="changeOf(x).tone" :data-title-tip="changeOf(x).label">
                                    <i class="ph text-sm" :class="changeOf(x).icon"></i></span>
                                  <div class="min-w-0 flex flex-col gap-0.5 text-base">
                                    <div class="flex items-baseline gap-x-2 flex-wrap">
                                      <span class="font-semibold" x-text="x.head || shipText(x)"></span>
                                      <a x-show="proofOf(x)" :href="proofOf(x)?.href" target="_blank" rel="noopener"
                                         class="text-sm text-base-content/50 hover:text-primary inline-flex items-center gap-1">
                                        <i class="ph" :class="proofOf(x)?.icon"></i><span x-text="proofOf(x)?.label"></span></a>
                                    </div>
                                    <div x-show="x.old" class="text-base-content/60"><span class="text-sm">Was </span><span x-text="x.old"></span></div>
                                    <div x-show="x.new"><span x-show="x.old" class="text-sm text-base-content/60">Now </span><span x-text="x.new"></span></div>
                                    <div x-show="x.head && x.text" class="text-base-content/70" x-text="x.text"></div>
                                  </div>
                                </li>
                              </template>
                            </ul>
                            <ul x-show="(r.c.loose || []).length" class="flex flex-col gap-1 text-base" data-waiting-loose>
                              <template x-for="x in (r.c.loose || [])" :key="x">
                                <li class="flex gap-2 leading-snug"><i class="ph ph-circle-dashed mt-1 shrink-0 text-warning"></i><span x-text="x"></span></li>
                              </template>
                            </ul>
                            <p x-show="r.c.effect" class="text-base text-base-content/80" data-waiting-effect>
                              <span class="font-medium">Once merged:</span> <span x-text="r.c.effect"></span></p>
                          </div>
                        </template>
                        <!-- What the answer rests on, one link each. -->
                        <ul x-show="r.c.kind !== 'documentation' && matsOf(r.c).length" class="flex flex-col gap-1.5 text-base" data-waiting-materials>
                          <template x-for="(m, i) in matsOf(r.c)" :key="r.c.id + ':m' + i">
                            <li><a :href="m.href" target="_blank" rel="noopener" class="inline-flex items-start gap-2 hover:text-primary">
                              <i class="ph mt-1 shrink-0 text-base-content/50" :class="m.icon"></i><span x-text="m.label"></span></a>
                              <p x-show="!!m.note" class="pl-6 text-base-content/60" data-waiting-material-note x-text="m.note"></p></li>
                          </template>
                        </ul>
                        <!-- NOTES ON THE CALL: second opinions and the owner's own
                             notes (the notes store, addressed to the call), and the
                             tending findings that name it among their subjects. -->
                        <section x-show="noteRows(r.c).length" class="flex flex-col gap-3" data-waiting-notes>
                          <template x-for="x in noteRows(r.c)" :key="x.n.id">
                            <div class="flex gap-2.5" :class="x.d && 'ml-6'" data-waiting-note-row :data-vote="x.n.vote || ''">
                              <i class="ph mt-1 shrink-0 text-base-content/50" :class="x.n.finding ? 'ph-magnifying-glass' : x.d ? 'ph-arrow-bend-down-right' : 'ph-note'"></i>
                              <div class="min-w-0 flex flex-col gap-0.5">
                                <div class="flex items-center gap-1.5 flex-wrap text-sm text-base-content/50">
                                  <span x-text="whoOf(x.n.author)"></span><span x-text="'· ' + ago(x.n.at)"></span>
                                  <span x-show="!!VOTE[x.n.vote]" class="badge badge-sm border-0 gap-1" :class="VOTE[x.n.vote]?.[3]">
                                    <i class="ph" :class="VOTE[x.n.vote]?.[2]"></i><span x-text="VOTE[x.n.vote]?.[0]"></span></span>
                                  <span x-show="!!x.n.finding" class="badge badge-sm badge-ghost" x-text="'Finding' + (x.n.finding?.status && x.n.finding.status !== 'open' ? ', ' + x.n.finding.status : '')"></span>
                                </div>
                                <p class="text-base" x-text="x.n.text"></p>
                              </div>
                            </div>
                          </template>
                        </section>
                        <div class="flex items-center gap-x-3 gap-y-1 flex-wrap text-sm text-base-content/50">
                          <a x-show="r.c.file" :href="fileGh(r.c)" target="_blank" rel="noopener" class="font-mono hover:text-primary break-all" x-text="shortFile(r.c)"></a>
                          <a x-show="r.c.session" :href="sessionHref(r.c)" target="_blank" rel="noopener" class="hover:text-primary" data-waiting-session
                             @click="if (window.__app) { $event.preventDefault(); openSessionCalls(r.c); }" x-text="'Filed by session ' + r.c.session"></a>
                        </div>
                        <ol class="flex flex-col gap-5" data-waiting-edits>
                          <template x-for="(e, i) in (r.c.edits || [])" :key="r.c.id + ':' + i + e.to">
                            <li class="flex flex-col gap-1.5" data-waiting-edit>
                              <div class="flex items-baseline gap-2">
                                <span class="badge badge-sm tabular-nums shrink-0" x-text="i + 1"></span>
                                <span x-show="decisionOf(r.c, i)" class="badge badge-sm shrink-0" :class="decisionTone(decisionOf(r.c, i))" x-text="decisionOf(r.c, i)"></span>
                                <span class="text-base text-base-content/80" x-text="e.why || ''"></span>
                              </div>
                              <div class="rounded-lg border border-base-300 px-3 py-2" x-init="mountDiff($el, e.from, e.to)" data-waiting-diff></div>
                            </li>
                          </template>
                        </ol>
                        <!-- In the deck the actions ride at the foot of the card,
                             held on screen while it scrolls. -->
                        <template x-if="deck">
                          <div class="mt-auto sticky bottom-0 z-10 -mx-4 sm:-mx-8 -mb-5 sm:-mb-8 px-4 sm:px-8 py-3 border-t border-base-300 bg-base-100">${FOOT}</div>
                        </template>
                      </article>
                    </template>

                    <template x-if="mounted[r.id] && r.kind === 'file'">
                      <article class="grow flex flex-col gap-4" data-waiting-detail-file :data-file="r.f.file">
                        <div class="flex items-center gap-x-3 gap-y-1 flex-wrap text-sm text-base-content/50">
                          <span x-text="r.f.repo"></span>
                          <a :href="window.RepoAddress.github.blob(r.f.repo, 'main', r.f.path)" target="_blank" rel="noopener"
                             class="flex items-center gap-1 hover:text-primary"><i class="ph ph-github-logo"></i>on GitHub</a>
                        </div>
                        <ol class="flex flex-col gap-5" data-waiting-items>
                          <template x-for="(it, i) in r.f.items" :key="r.f.file + ':' + i">
                            <li class="flex flex-col gap-1.5" data-waiting-item>
                              <div class="flex items-baseline gap-2 flex-wrap text-sm text-base-content/50">
                                <span class="badge badge-sm tabular-nums shrink-0" x-text="i + 1"></span>
                                <span x-text="[it.author, it.purpose].filter(Boolean).join(' · ')"></span>
                                <a x-show="it.basis" :href="it.basis" target="_blank" rel="noopener" class="hover:text-primary" x-text="basisLabel(it.basis)"></a>
                              </div>
                              <div class="rounded-lg border border-base-300 px-3 py-2" x-init="mountDiff($el, it.from, it.to)" data-waiting-diff></div>
                            </li>
                          </template>
                        </ol>
                        <!-- What Dictate cannot stage here, after what it can:
                             counted by reason, each reason's tip saying why,
                             then each proposal under its reason. -->
                        <template x-if="r.f.unstaged.length">
                          <section class="flex flex-col gap-4" data-waiting-unstaged-list>
                            <div class="flex items-center gap-2 flex-wrap text-sm text-base-content/60">
                              <i class="ph ph-link-break"></i><span>Dictate cannot stage</span>
                              <template x-for="x in reasonsOf(r.f)" :key="x.reason">
                                <span class="badge badge-sm badge-ghost tabular-nums" :data-reason="x.reason"
                                      :data-title-tip="x.tip" x-text="x.n + ' ' + x.label"></span>
                              </template>
                            </div>
                            <ol class="flex flex-col gap-5">
                              <template x-for="(it, i) in r.f.unstaged" :key="r.id + ':u' + i">
                                <li class="flex flex-col gap-1.5" data-waiting-unstaged-item :data-reason="it.reason">
                                  <div class="flex items-baseline gap-2 flex-wrap text-sm text-base-content/50">
                                    <span class="badge badge-sm badge-ghost shrink-0" :data-title-tip="REASONS[it.reason]?.[1] || ''"
                                          x-text="REASONS[it.reason]?.[0] || it.reason"></span>
                                    <span x-text="[it.author, it.purpose].filter(Boolean).join(' · ')"></span>
                                    <a x-show="it.basis" :href="it.basis" target="_blank" rel="noopener" class="hover:text-primary" x-text="basisLabel(it.basis)"></a>
                                  </div>
                                  <div class="rounded-lg border border-dashed border-base-300 px-3 py-2" x-init="mountDiff($el, it.from, it.to)" data-waiting-diff></div>
                                </li>
                              </template>
                            </ol>
                          </section>
                        </template>
                        <!-- In the deck the actions ride at the foot of the card,
                             held on screen while it scrolls. -->
                        <template x-if="deck && r.f.staged">
                          <div class="mt-auto sticky bottom-0 z-10 -mx-4 sm:-mx-8 -mb-5 sm:-mb-8 px-4 sm:px-8 py-3 border-t border-base-300 bg-base-100">${FOOT}</div>
                        </template>
                      </article>
                    </template>
    `;

    // The strip's driver (swipeDeck.strip), outside Alpine's reactive state.
    let sd = null;
    // The view's tabs, by key, in their order; and a counter for the
    // documentation forms' hand-off objects on window.
    const TABS = DOCS ? ['docs'] : ['decision', 'merge', 'other', 'you', 'comment'];
    // Where this device keeps the list/strip split.
    const SPLIT_KEY = 'web-tools:calls-split';
    let FORM_SEQ = 0;

    return {
      description: 'Waiting view: the open user calls (decision, merge, documentation) from web-tools-private user-calls/, a merge or a decision answered in place from its row or its card, and the Text collection\'s proposals that Dictate would stage, by file, each file also counting those Dictate cannot stage and why, and one line counting those whose text or file is gone, split into edits (what a paragraph says changes) and tightenings (only its wording does), in three tabs, each a list over a strip of detail cards that a swipe moves through with the list following.',

      calls: [],
      callsErr: '',
      callsErrTip: '',
      loadingCalls: false,
      // When the calls and the titles of the inquiries they name were last known
      // current, while they may not be; the calls' at any time, what they were
      // read from, and load()'s run.
      asOfs: { calls: 0, titles: 0 }, _at: 0, _rev: '', reading: null,
      pending: null,
      pendingErr: '',
      loadingPending: false,
      showAnswered: false,
      asks: {},          // session short id -> its first ask, from the session index
      sessIdx: {},       // session short id -> { ask, agent }, every index row, for the Docs list
      deps: {},          // a dependency's ref (a PR or a task) -> { met, state }, as read
      allNotes: [],      // the notes store, for notes and findings about a call
      me: '',            // the signed-in login, once a note has been written here
      noting: {},        // call id -> a note being saved
      checks: {},        // call id -> a Gemini check filed from here: { id, at, stage, message }
      askOpen: {},       // call id -> its Ask Gemini form is open in the footer
      questions: {},     // call id -> the question typed there, empty for the standard check
      POLL_MS: 30000,    // how often a filed check's result is looked for
      RECHECK_MS: 4000,  // how long GitHub gets to work out an unknown mergeability
      // THE CALLS VIEW (owner, 2026-11-30): Waiting became a top-level view
      // of the open user calls, its tabs one per kind of call in a head row
      // over the list and its strip. Docs leads and is the default: the
      // documentation calls grouped by the branch that holds them
      // (alpineComponents/docs-held.js), the selected one's form
      // (userCallForm) in the strip, where its edits are read and recorded.
      // The Edits and Tighten tabs (the Text collection's proposals) left the
      // view; their methods stay below, unused, and the collection is no
      // longer read here.
      tab: DOCS ? 'docs' : 'decision',   // 'docs' in the Docs view; 'decision' | 'merge' | 'other' in Calls
      docsOnly: DOCS,      // the Docs view's mount: no kind tabs and no By inquiry
      // BY INQUIRY (inquiry call-presentation-i0de91, question 5): `group`
      // 'inquiry' groups the selected kind's calls under
      // the inquiry record its `inquiry_record` names (UserCalls.byInquiry),
      // the calls naming none last. '' is the default, the kind tabs. It
      // rides in the address as &group=inquiry or &group=program.
      group: '',
      inqTitles: {},       // inquiry id -> its record's title, once read; '' for a record not found
      inquiryContext: {}, // inquiry id -> its current record, null when unreadable
      callPrograms: null, // canonical declarations from web-tools-private alone
      session: '',         // a session's short id (&session=): its calls alone in every tab
      docsSeen: false,     // the Docs tab has been opened, so its list stays mounted
      docsCfg: null,       // what the Docs list (alpineComponents/docs-held.js) takes from here
      docOrder: [],        // the documentation call ids in the Docs list's order
      docTotal: null,      // how many documents the Docs list's picks leave; null while it reads them
      _wantDoc: '',        // a document an address named, picked once the Docs list draws it
      split: { h: null, w: null },   // the list's share of the view, in %: h stacked, w side by side; null is the default layout
      tabChosen: false,    // the reader picked a tab, so loading stops choosing
      picked: { you: '', comment: '', docs: '', decision: '', merge: '', other: '', inquiry: '', program: '' },   // each list's selected row key
      moved: false,   // the reader has moved to a call, so the address names it
      mounted: {},         // row ids whose card has mounted
      deck: false,         // shadowed true inside the deck takeover's slides
      _deck: null,         // the deck takeover's handle while it is open
      // Answering in place: each call's PR facts once read, a send in flight
      // or its error, the row whose button waits for Confirm, and a
      // decision's picked option and note, all keyed by call id.
      facts: {}, sending: {}, sendErr: {}, armed: '', _armT: 0, noteOpen: {}, notes: {}, ucf: null,
      briefs: false,
      adjOpen: {}, adjText: {}, adjThen: {},   // call id -> its Adjust form is open, its text (never sent with Take), and what it sets off
      agents: {},          // short session id -> its claude.ai session id
      since: {},           // call id -> { text, busy }: what moved since it was filed

      template: `
        <div class="@container h-full flex flex-col gap-3" data-waiting>
          <!-- THE VIEW HEAD: which calls (a pill a kind, with its count, in the
               Props filter rows' style), then how they are grouped (the Group
               row Inquiries draws, kits/list-facets.js). data-pattern and
               data-slot name the unit's body and its tabs
               (data/ui-units/codebook.md, "Slots"); nothing at runtime reads
               them. -->
          <div class="flex min-w-0 shrink-0 flex-wrap items-center gap-x-6 gap-y-2">
            <div x-show="!docsOnly" class="flex min-w-0 max-w-full items-center gap-1 overflow-x-auto no-scrollbar" role="tablist" data-waiting-tabs data-slot="frame:tabs">
              <template x-for="t in tabs" :key="t.key">
                <button type="button" role="tab" :data-waiting-tab="t.key" @click="setTab(t.key)" :aria-selected="String(tab === t.key)"
                        class="flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-sm transition-colors"
                        :class="tab === t.key ? 'bg-base-200 text-base-content' : 'text-base-content/60 hover:text-base-content'">
                  <i x-show="t.icon" class="ph text-base" :class="t.icon" aria-hidden="true"></i><span x-text="t.label"></span>
                  <span x-show="t.n != null" class="font-mono text-xs tabular-nums" x-text="t.n"></span>
                </button>
              </template>
            </div>
            <!-- Grouping preserves the selected kind and session scope. -->
            <div x-show="!docsOnly" class="flex min-w-0 max-w-full" x-html="groupRowHtml"></div>
            <span x-show="callsAsOf && !docsOnly" class="ml-auto shrink-0 text-xs text-base-content/50" data-waiting-asof x-text="callsAsOf ? 'as of ' + ago(callsAsOf) : ''"></span>
            <!-- &session=<short>: every tab holds that session's calls alone.
                 The chip opens the session's page; its x shows every call. -->
            <span x-show="!!session" x-cloak data-waiting-session-chip
                  class="flex min-w-0 max-w-full items-center gap-1 rounded-full border border-base-300 bg-base-100 py-0.5 pr-1 pl-2.5 text-sm">
              <a :href="'../pages/session.html#id=' + session" class="flex min-w-0 items-center gap-1.5 cursor-pointer hover:text-primary" data-waiting-session-link>
                <i class="ph ph-chats-circle shrink-0 text-base"></i>
                <span class="shrink-0 font-mono" x-text="session"></span>
                <span x-show="!!asks[session]" class="min-w-0 truncate text-base-content/60" x-text="asks[session]"></span>
              </a>
              <button type="button" @click="clearSession()" data-waiting-session-clear aria-label="Show every session's calls"
                      class="btn btn-ghost btn-xs btn-circle shrink-0 cursor-pointer hover:text-primary"><i class="ph ph-x"></i></button>
            </span>
          </div>
          <!-- The Docs list's filters and sort, in a row of their own over
               the list and the strip (docs-held.js draws them here, cfg.bar). -->
          <div x-show="lk === 'docs'" class="min-w-0 shrink-0 -my-1" data-waiting-docs-bar="${K.view}"></div>
          <div x-ref="body" class="flex-1 min-h-0 flex flex-col gap-1 max-sm:gap-0 @3xl:flex-row @3xl:gap-1" data-pattern="linked-swiper">

            <!-- THE LIST: the tabs as its head row, then the tab's rows. As
                 tall as its rows up to 40% of the view, so one open call
                 leaves the strip nearly all of it. -->
            <section data-waiting-list
                     class="shrink-0 min-h-0 max-h-[40%] flex flex-col overflow-hidden rounded-box border border-base-300 bg-base-100
                            max-sm:-mx-4 max-sm:rounded-none max-sm:border-0 @3xl:max-h-none @3xl:w-[28rem]"
                     :class="[lk === 'docs' && 'max-h-[45%] @3xl:w-[28rem] @6xl:w-[36rem]', group && 'max-h-[45%]',
                              split.h != null && '@max-3xl:h-(--list-h)! @max-3xl:max-h-none! @max-3xl:flex-none!',
                              split.w != null && '@3xl:w-(--list-w)!']"
                     :style="(split.h != null ? '--list-h:' + split.h + '%;' : '') + (split.w != null ? '--list-w:' + split.w + '%;' : '')">

              <!-- On a phone the list runs the screen's width and the page gutter
                   is padding inside its scroller, so its scrollbar rides the
                   screen edge, where the platform puts it. -->
              <div x-ref="list" class="min-h-0 overflow-y-auto overscroll-contain max-sm:px-4" data-waiting-rows data-part="list"
                   @keydown.down.prevent="key(1)" @keydown.up.prevent="key(-1)">
                <!-- Docs: the documentation calls by the branch that holds
                     them (alpineComponents/docs-held.js). A row picks its call,
                     and the strip beside or below shows the call's form. -->
                <div x-show="lk === 'docs'" class="px-3 pt-1.5 pb-2 max-sm:px-0 max-sm:pb-1" data-waiting-docs>
                  <template x-if="docsSeen"><div x-data="docsHeld(docsCfg)"></div></template>
                </div>
                <!-- By inquiry: one group a record, headed by its title, which
                     opens the record in the Inquiries view; the calls naming
                     no record last. A row picks its call, as in the tabs. -->
                <template x-if="lk === 'inquiry' || lk === 'program'">
                  <div class="flex flex-col max-sm:-mx-4" data-waiting-inquiries>
                    <div x-show="loadingCalls && !calls.length" class="flex px-2 py-2"><span class="loading loading-dots loading-sm opacity-40"></span></div>
                    <div x-show="callsErr" class="text-sm text-error px-2 py-1 break-words" x-text="callsErr" :data-title-tip="callsErrTip || null"></div>
                    <div x-show="!loadingCalls && !callsErr && !inquiryCalls.length" class="text-sm text-base-content/50 px-2 py-1">None open.</div>
                    <template x-for="g in callGroups" :key="group + ':' + (g.id || '-')">
                      <section class="flex flex-col" :data-waiting-inquiry="group === 'inquiry' ? g.id || '-' : null"
                               :data-waiting-program="group === 'program' ? g.id || 'unassigned' : null">
                        <div :class="groupHead">
                          <div class="min-w-0 flex-1 truncate" @click="openCallContext($event)"
                               data-waiting-group-context x-html="group === 'program' ? programGroupHtml(g) : g.id ? callContextHtml(g.calls[0], 'heading') : 'No inquiry'"></div>
                          <span class="shrink-0 font-mono font-normal tabular-nums opacity-60" x-text="g.calls.length"></span>
                        </div>
                        <template x-for="c in g.calls" :key="c.id">${ROW}</template>
                      </section>
                    </template>
                  </div>
                </template>
                <template x-if="lk !== 'docs' && lk !== 'inquiry' && lk !== 'program'">
                  <div class="flex flex-col max-sm:-mx-4" data-waiting-calls>
                    <div x-show="loadingCalls && !calls.length" class="flex px-2 py-2"><span class="loading loading-dots loading-sm opacity-40"></span></div>
                    <div x-show="callsErr" class="text-sm text-error px-2 py-1 break-words" x-text="callsErr" :data-title-tip="callsErrTip || null"></div>
                    <div x-show="!loadingCalls && !callsErr && !tabCalls.length" class="text-sm text-base-content/50 px-2 py-1">None open.</div>
                    <template x-for="c in tabCalls" :key="c.id">
                      <div class="flex flex-col">
                      <div x-show="c === tabSettled[0]" data-waiting-settled-label
                           class="flex items-center gap-1.5 px-2 pt-2 pb-1 text-sm text-base-content/50">
                        <i class="ph ph-check-square-offset"></i><span>Settled on GitHub</span></div>
                      ${ROW}
                      </div>
                    </template>
                    <template x-if="tabAnswered.length">
                      <div class="flex flex-col">
                        <button type="button" @click="showAnswered = !showAnswered" data-waiting-answered-toggle
                                class="self-start flex cursor-pointer items-center gap-1.5 px-2 py-1.5 text-sm text-base-content/60 hover:text-primary">
                          <i class="ph" :class="showAnswered ? 'ph-caret-down' : 'ph-caret-right'"></i>
                          <span x-text="tabAnswered.length + ' answered'"></span></button>
                        <template x-if="showAnswered">
                          <div class="flex flex-col">
                            <template x-for="c in tabAnswered" :key="c.id">
                              ${ROW}
                            </template>
                          </div>
                        </template>
                      </div>
                    </template>
                    <a :href="window.RepoAddress.github.tree(store, 'main', 'user-calls')" target="_blank" rel="noopener"
                       class="self-start flex items-center gap-1.5 px-2 py-1.5 text-sm text-base-content/50 hover:text-primary">
                      <i class="ph ph-github-logo"></i><span>user-calls/ on GitHub</span></a>
                  </div>
                </template>

              </div>
            </section>

            <!-- THE DRAG-SPLITTER between the list and the strip (owner,
                 2026-12-01): a horizontal line while they are stacked, a
                 vertical one side by side, each its own handle on the
                 drag-splitter kit (kits/drag-splitter.js), whose handle cancels
                 touchstart and touchmove so a drag inside an iPhone sheet
                 does not dismiss it (docs/ios-sheet-drags.md). The split is
                 remembered per device (SPLIT_KEY). -->
            <!-- On a phone the stacked split is a 1px line across the screen,
                 directly on the card's top edge, with no space around it; the
                 grip sits on the line and an invisible zone 12px above and
                 below it takes the touch (after:-inset-y-3). -->
            <div class="shrink-0 @3xl:hidden max-sm:-mx-4 relative z-10"><div x-ref="splitRow" class="h-3 max-sm:h-px max-sm:after:-inset-y-3 max-sm:[--drag-splitter-line:var(--color-primary)]" data-waiting-split="row"></div></div>
            <div class="hidden shrink-0 self-stretch @3xl:flex"><div x-ref="splitCol" class="w-3 h-full" data-waiting-split="col"></div></div>

            <!-- THE STRIP: one card per row the list shows, under one head row
                 that counts the card in view. -->
            <!-- On a phone neither container draws a frame or a side inset of
                 its own: the pane's 16px gutter is the only one (owner,
                 2026-11-30, at 390 wide: the gutter, the card's border and
                 padding and the row's padding stacked to about 45px). -->
            <section data-waiting-detail data-part="detail" class="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden rounded-box border border-base-300 bg-base-100 max-sm:-mx-4 max-sm:rounded-none max-sm:border-0">
              <!-- ONE HEADER OVER A DOCUMENTATION CARD (owner, 2026-11-30: "a
                   double header problem"): the card draws its own header row
                   (its userCallForm's, o.strip), with this header's pager,
                   session mark and takeover in it, so this one stands aside. -->
              <div x-show="!isDoc(cur)" data-waiting-head class="flex items-center gap-1 shrink-0 min-h-11 pl-3 pr-1 py-0.5 border-b border-base-300 bg-base-200/60 max-sm:pl-1">
                <span x-show="!cur" class="grow text-sm text-base-content/50" x-text="emptyLine"></span>
                <div x-show="rows.length > 1" data-waiting-pager class="flex items-center shrink-0 sm:-ml-2 max-sm:pr-1">
                  <button type="button" class="btn btn-xs btn-ghost btn-square max-sm:hidden" @click="go(at - 1)"
                          :disabled="at <= 0" data-title-tip="Previous" aria-label="Previous"><i class="ph ph-caret-left"></i></button>
                  <span class="font-mono text-xs opacity-60 tabular-nums px-1" data-waiting-pos x-text="(at + 1) + '/' + rows.length"></span>
                  <button type="button" class="btn btn-xs btn-ghost btn-square max-sm:hidden" @click="go(at + 1)"
                          :disabled="at >= rows.length - 1" data-title-tip="Next" aria-label="Next"><i class="ph ph-caret-right"></i></button>
                </div>
                <template x-for="r in (hasStatus(cur) ? [cur] : [])" :key="r.id">
                  <div class="min-w-0 flex items-center gap-1.5 overflow-hidden" data-waiting-status>${STATUS}</div>
                </template>
                <span x-show="!!cur" class="grow"></span>
                <a x-show="!!agentHref(cur)" :href="agentHref(cur)" target="_blank" rel="noopener" data-waiting-agent
                   class="btn btn-sm btn-square btn-ghost shrink-0" aria-label="Open this session in Claude Code"
                   data-title-tip="Open the session that filed this call, in Claude Code"
                   x-html="window.claudeMark?.svg?.({ cls: 'w-4 h-4 shrink-0' }) || ''"></a>
                <button type="button" class="btn btn-sm btn-ghost btn-square shrink-0" @click="openDeck()" data-waiting-full :disabled="!rows.length"
                        data-title-tip="Swipe through these, full screen" aria-label="Swipe through these, full screen">
                  <i class="ph ph-cards-three text-lg"></i></button>
              </div>

              <div x-show="!rows.length" class="flex-1 min-h-0"></div>
              <!-- data-no-swipe: a sideways drag here is the strip's, never the
                   shell's view pager, even with one card and nothing to scroll. -->
              <div x-ref="strip" x-show="rows.length > 0" data-waiting-strip data-no-swipe @scroll.passive="stripScroll()"
                   class="flex-1 min-h-0 flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain
                          [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <template x-for="r in rows" :key="r.id">
                  <div data-slide :data-key="r.id" class="w-full shrink-0 snap-center min-h-0 overflow-y-auto overscroll-y-contain px-3 py-3 max-sm:px-4 @3xl:px-5 @3xl:py-4" :class="isDoc(r) && 'p-0! @3xl:p-0!'">

${CARD}
                  </div>
                </template>
              </div>
              <!-- THE FOOTER: the row's actions, on the surface whatever the
                   card's scroll. -->
              <div x-show="!!cur && (cur.kind !== 'file' || cur.f.staged > 0) && !isDoc(cur)" data-waiting-foot class="shrink-0 border-t border-base-300 bg-base-200/60 px-3 py-2">
                <template x-for="r in (cur ? [cur] : [])" :key="r.id">
                  <div>${FOOT}</div>
                </template>
              </div>
            </section>
          </div>
        </div>
      `,

      init() {
        // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
        // what the rows are built from, for the FAB sidebar's Data tab and
        // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
        window.ViewDeclarations?.declare?.('calls', { model: /* view-model */ {
          shape: 'collection', row: 'One user call.',
          key: 'the call id',
          sources: [
            { source: 'mehrlander/web-tools-private:user-calls/*.json', kind: 'file', role: 'base', cache: 'indexedDB:web-tools-user-calls/blobs', note: 'listed by GET git/trees/main:user-calls, always fetched; closed/ is not read' },
            { source: 'mehrlander/web-tools-private:user-calls/*.answers.jsonl', kind: 'file', role: 'joined', on: 'call id (file name)', cache: 'indexedDB:web-tools-user-calls/blobs', note: 'whether the call is open, and its last answer' },
            { source: 'mehrlander/web-tools-private:state/session-menu.json', kind: 'file', role: 'joined', on: 'short session id', note: 'the first ask in the row\'s tip and the claude.ai session link' },
            { source: 'mehrlander/web-tools-private:notes/notes.jsonl', kind: 'file', role: 'joined', on: 'the call file\'s address', note: 'latest vote per author on the row, and the notes on the card' },
            { source: 'GET /repos/{owner}/{repo}/pulls/{number}', kind: 'endpoint', role: 'joined', on: 'the call\'s pr, or a depends_on reference (repository and number)', note: 'state, mergeability and size; for a dependency, whether it is met' },
            { source: 'GET /repos/{owner}/{repo}/commits/{sha}/check-runs', kind: 'endpoint', role: 'joined', on: 'the pull request\'s head sha' },
            { source: '{owner}/{repo}:{path}', kind: 'file', role: 'joined', on: 'a depends_on file reference', note: 'the status line of a task the call waits on' },
            { source: 'mehrlander/web-tools-private:inquiries/*.md', kind: 'file', role: 'joined', on: 'the inquiry id in inquiry_record', cache: 'indexedDB:web-tools-inquiry-records/blobs', note: 'the inquiry title and its program on the row\'s context line' },
            { source: 'mehrlander/web-tools-private:.web-tools.json', kind: 'file', role: 'joined', on: 'program name', note: 'the program each call belongs to' },
            { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'the repository in the call\'s file, else its pr', note: 'leaves out calls whose repository is hidden from the estate; read from shell memory' },
          ],
        } /* /view-model */ });
        this.docsCfg = { list: K.view, bar: '[data-waiting-docs-bar=' + K.view + ']', query: () => '', registry: () => this.store,
                         keep: (c) => this.inSession(c),
                         select: (id) => this.pickRow(id), selected: () => (this.lk === 'docs' ? this._wantDoc || this.picked.docs : ''),
                         onRows: (ids, total) => { this.docOrder = ids; this.docTotal = total ?? null; },
                         // The session index this view already reads, for
                         // the list's sessions marks (loadAgents).
                         sessions: () => this.sessIdx,
                         // A branch's "Release all" answered a call: the same
                         // bookkeeping as a form's answer (mountForm's onAnswer).
                         onAnswer: (id, entry) => this.answered({ id }, entry) };
        this.session = window.__app?.[K.session] || '';
        this._onSession = (e) => { this.session = e.detail?.session || ''; this.ensurePick(); };
        document.addEventListener(K.ev + 'session', this._onSession);
        const want = K.tab ? window.__app?.[K.tab] : '';
        if (TABS.includes(want)) { this.tab = want; this.tabChosen = true; }
        if (this.tab === 'docs') this.docsSeen = true;
        this._onTab = (e) => { if (TABS.includes(e.detail?.tab)) this.setTab(e.detail.tab, true); };
        document.addEventListener(K.ev + 'tab', this._onTab);
        // The Docs view's grouping is the Docs list's own (docs-held.js hears
        // it); By inquiry is the Calls view's.
        this.group = !DOCS && ['inquiry', 'program'].includes(window.__app?.[K.group]) ? window.__app[K.group] : '';
        this._onGroup = (e) => { if (!DOCS) this.setGroup(e.detail?.group || '', true); };
        document.addEventListener(K.ev + 'group', this._onGroup);
        this.$el.innerHTML = this.template;
        if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js');
        this.$nextTick(() => {
          if (!this.$el.isConnected) return;
          Alpine.initTree(this.$el);
          // The strip's kit. Once it is here the strip lands on its card, and the
          // arrows move it while the pointer or focus is in the view
          // (swipeDeck.keys).
          const kit = () => {
            this.jump();
            this._offKeys = window.swipeDeck.keys?.(this.$el, (d) => this.go(this.at + d), () => this.rows.length);
          };
          if (window.swipeDeck) kit(); else window.gh?.load?.('kits/swipe-deck.js').then(kit).catch(() => {});
        });
        try { const v = JSON.parse(localStorage.getItem(SPLIT_KEY) || '{}'); this.split = { h: v.h ?? null, w: v.w ?? null }; } catch {}
        this.$nextTick(() => this.attachSplits());
        // Mount the card in view and its neighbours.
        this.$watch(() => this.lk + '|' + this.at + '|' + this.rows.length, () => this.markNear());
        // The call in view rides in the address, so a reload, which is this
        // view's refresh, lands back on it. Only once the reader has moved to
        // a call (`moved`): the first row the view selects on its own is not
        // one they chose, so a bare ?view=calls stays bare until then.
        // Not while a named row is still awaited (_wantDoc): the row standing
        // in for it is not the reader's choice either.
        this.$watch(() => this.idOf(this.cur), (id) => { if (this.moved && !this._wantDoc) this.stampCall(id); });
        // The rows changed under the strip (a tab, the answered fold, a load),
        // so the strip is rebuilt and has to be put on the selected card.
        // Until the strip lands back on that card, its scroll readings are
        // the rebuild's, not the reader's: rows drawn ahead of the card leave
        // the strip's offset on another card, and reading that back as a
        // swipe moved a link's held CONVERSATION.md on to facets (2026-12-07).
        this.$watch(() => this.lk + '|' + this.rows.map((r) => r.id).join('\n'), () => {
          this.ensurePick();
          this.hold();
          this.$nextTick(() => { this.jump(); this.reveal(); });
        });
        // An address or a board's task naming a call (the shell's waitingCall)
        // while this view is already mounted.
        this._onCall = (e) => this.focusCall(e.detail?.id);
        document.addEventListener(K.ev + 'call', this._onCall);
        // Any view writing to the notes store announces it (kits/notes.js).
        this._onNotes = (e) => { if (e.detail?.repo === this.store) this.allNotes = e.detail.notes || []; };
        window.addEventListener('notes:changed', this._onNotes);
        if (!DOCS) this.loadFacets().catch(() => {});
        asJob('calls', () => this.load());
      },
      destroy() {
        this._offKeys?.(); this._offDrag?.(); this._offPeek?.();
        this._splits?.forEach((x) => x?.destroy?.());
        document.removeEventListener(K.ev + 'call', this._onCall);
        document.removeEventListener(K.ev + 'tab', this._onTab);
        document.removeEventListener(K.ev + 'group', this._onGroup);
        document.removeEventListener(K.ev + 'session', this._onSession);
        window.removeEventListener('notes:changed', this._onNotes);
        sd?.destroy(); sd = null;
      },

      get store() { return U()?.STORE || 'mehrlander/web-tools-private'; },

      load(fresh = false) { return this.reading = this.read(fresh); },
      async read(fresh) {
        if (!window.UserCalls) await window.gh?.load?.('kits/user-calls.js');
        if (PROPS && !window.DocReleases) await window.gh?.load?.('kits/doc-releases.js').catch(() => {});
        if (!U()) { this.callsErr = 'The user-calls kit did not load.'; return; }
        this.loadingCalls = true; this.callsErr = ''; this.callsErrTip = '';
        if (this.calls.length) this.asOfs.calls = this._at;
        this.helpers().catch(() => {});
        this.readBriefs();
        if (!Object.keys(this.agents).length) asJob('session index', () => this.loadAgents());
        asJob('notes', () => this.loadNotes());
        const from = Date.now(), kit = DOCS && !PROPS ? null : PROPS ? window.DocReleases : U();
        try {
          // The calls show at once as this device last read them.
          this.take(kit ? await kit.list({ fresh, kept: this.calls.length ? null : (calls, at) => {
            this.asOfs.calls = this._at = at;
            this.take(calls); this.chooseTab(); this.contexts(); this.focusNamed();
          } }) : []);
          this.asOfs.calls = 0; this._at = from;
        }
        catch (e) {
          const what = PROPS ? 'held documents' : 'user calls', why = window.KeptFiles?.why(e) || e?.message || e;
          this.callsErr = this.calls.length ? 'Could not refresh: ' + why : 'User calls could not be read: ' + why;
          window.__note?.(e, { where: 'alpineComponents/waiting.js', why: this.calls.length ? 'The ' + what + ' are shown as last read' : 'The list of ' + what + ' is empty' });
        }
        finally { this.loadingCalls = false; }
        this.syncCount();
        const live = this.liveCalls;
        if (live.some((c) => c.pr || c.depends_on?.length))
          asJob('pull requests', () => Promise.all(live.map((c) => Promise.all([c.pr && this.loadFacts(c), this.loadDeps(c)]))));
        this.chooseTab();
        this.contexts(fresh);
        this.focusNamed();
      },
      contexts(fresh = false) {
        if (!DOCS) { asJob('programs', () => this.loadCallPrograms(fresh)); asJob('inquiry titles', () => this.loadInquiryTitles(fresh)); }
      },
      get callsAsOf() { const at = [this.asOfs.calls, this.asOfs.titles].filter(Boolean); return at.length ? Math.min(...at) : 0; },
      // The call the address names, unless it is the one in view.
      focusNamed() { const id = window.__app?.[K.call]; if (id && id !== this.idOf(this.cur)) this.focusCall(id); },
      // The calls as read (UserCalls.list, DocReleases.list), drawn where they
      // are not those on screen. A call that did not move is the same object. A
      // held document's form is drawn once, so one whose hold moved is drawn
      // again; what the reader had half decided on it is kept by the form.
      take(calls) {
        const unread = calls.unread || [], n = unread.length;
        this.callsErr = !n ? '' : n + (n === 1 ? ' call' : ' calls') + ' could not be read: '
          + unread.slice(0, 3).map((u) => u.id).join(', ') + (n > 3 ? ' and ' + (n - 3) + ' more' : '');
        this.callsErrTip = unread.map((u) => u.id + ': ' + u.error).join('\n');
        if (calls.rev && calls.rev === this._rev) return;
        this._rev = calls.rev;
        const raw = window.Alpine?.raw || ((x) => x), was = new Map(raw(this.calls).map((c) => [c.id, raw(c)]));
        this.calls = calls;
        const moved = this.rowsOf('docs').filter((r) => r.c && this.mounted[r.id] && was.has(r.c.id) && was.get(r.c.id) !== raw(r.c));
        for (const r of moved) this.mounted[r.id] = false;
        if (moved.length) this.$nextTick(() => this.markNear());
      },
      // Until the reader picks one, the Calls view's tab is Decisions, or the
      // first with something in it when Decisions has nothing. The Docs
      // view's mount has the one tab.
      chooseTab() {
        if (!DOCS && !this.tabChosen && !this.callsOf('decision', this.waitingCalls).length) this.tab = this.tabs.find((t) => t.key !== 'you' && parseInt(t.n, 10) > 0)?.key || 'decision';
        if (this.tab === 'docs') this.docsSeen = true;
        this.ensurePick();
      },
      // The tab rides in the address as &tab=, written in place; Decisions,
      // the default, stays out of it.
      setTab(t, fromShell = false) {
        this.tabChosen = true; this.tab = t;
        if (t === 'docs') this.docsSeen = true;
        const s = window.__app;
        if (!fromShell && K.tab && s && s[K.tab] !== t) { s[K.tab] = t; s.syncUrl?.(); }
      },
      // The grouping, a flat list ('') or by inquiry/program, written into
      // the address as &group= unless the shell asked for it.
      setGroup(g, fromShell = false) {
        this.group = ['inquiry', 'program'].includes(g) ? g : '';
        if (this.group) this.loadInquiryTitles();
        const s = window.__app;
        if (!fromShell && s && s[K.group] !== this.group) { s[K.group] = this.group; s.syncUrl?.(); }
      },
      // What the shared Group row asks of its list (kits/list-facets.js): two
      // facets, one level at a time.
      dragScope: 'calls', facetsReady: false, depth: 1, groupable: ['program', 'inquiry'],
      get by() { return this.group ? [this.group] : []; },
      facetLabel(k) { return { program: 'Program', inquiry: 'Inquiry' }[k] || k; },
      facetIcon(k) { return { program: 'ph-folders', inquiry: 'ph-seal-question' }[k] || ''; },
      toggleGroup(k) { this.setGroup(this.group === k ? '' : k); },
      get groupRowHtml() { return this.facetsReady ? window.ListFacets.groupRow({ slot: 'data-waiting-group' }) : ''; },
      get groupHead() { return this.facetsReady ? window.ListFacets.HEAD[0] : ''; },
      facetValues(k) {
        const gs = k === 'program' ? this.programGroups : this.inquiryGroups;
        return { title: this.facetLabel(k), icon: this.facetIcon(k), items: gs.map((g) => ({
          text: g.id ? (k === 'program' ? g.program?.label || g.id : this.inquiryTitle(g.id)) : 'None', n: g.calls.length })) };
      },
      async loadFacets() {
        if (!window.ListFacets) await window.gh?.load?.('kits/list-facets.js');
        if (!window.PillDrag) await window.gh?.load?.('kits/pill-drag.js');
        const L = window.ListFacets;
        if (!L || !window.PillDrag || !this.$el.isConnected) return;
        this._offDrag = window.PillDrag.on(this.dragScope, {
          drop: (d) => { const ks = L.drop(this.by, d); if (ks !== this.by) this.setGroup(ks.find((k) => k !== this.group) || ks[0] || ''); },
          tag: (d) => L.tag(this.by, d, (k) => this.facetLabel(k)),
          still: (d, el) => L.peek(this.dragScope, d.key, el, { pinned: true }) });
        this._offPeek = L.peekOn(this.dragScope, (k) => this.facetValues(k));
        this.facetsReady = true;
      },
      // The list on screen: the tab's, or the inquiry grouping's.
      get lk() { return this.group || this.tab; },
      // Kind and session filters apply equally to the list and its groups.
      get inquiryCalls() { return this.callsOf(this.tab, this.listCalls); },
      get inquiryGroups() { return U()?.byInquiry?.(this.inquiryCalls) || []; },
      get programGroups() {
        const groups = new Map(), repair = [];
        for (const c of this.inquiryCalls) {
          const ctx = this.callContext(c), p = ctx?.program;
          if (!p || ctx.issue) { repair.push(c); continue; }
          if (!groups.has(p.name)) groups.set(p.name, { id: p.name, program: p, calls: [] });
          groups.get(p.name).calls.push(c);
        }
        return [...groups.values(), ...(repair.length ? [{ id: '', program: null, calls: repair }] : [])];
      },
      get callGroups() { return this.group === 'program' ? this.programGroups : this.inquiryGroups; },
      programGroupHtml(g) {
        const p = g.program;
        return p ? `<a class="inline-flex items-center gap-1 hover:text-primary" data-call-program="${esc(p.name)}" href="?view=program&program=${encodeURIComponent(p.name)}">${esc(p.emoji || '')} ${esc(p.label || p.name)}</a>`
          : '<span class="text-warning" data-call-context-issue>Unassigned or invalid context</span>';
      },
      // The question numbers a call names, as "Q1, 4", or ''.
      qsOf(c) { const q = U()?.inquiryRecord?.(c)?.questions || []; return q.length ? 'Q' + q.join(', ') : ''; },
      inquiryTitle(id) { const t = this.inqTitles[id]; return t || id; },
      inquiryHref(id) { return '?view=inquiries&item=' + encodeURIComponent(id); },
      // In the app the record opens in the Inquiries view in place; elsewhere
      // the link is followed.
      openInquiry(e, id) {
        const S = window.__app;
        if (!S?.goInquiries) return;
        e.preventDefault();
        S.goInquiries({ item: id });
      },
      // Each named record's title, from its file in the registry's
      // inquiries/ (kits/inquiry-records.js parse), read once. A
      // record that cannot be read is headed by its id.
      async loadInquiryTitles(fresh = false) {
        const ids = [...new Set(this.calls.flatMap((c) => [U()?.inquiryRecord?.(c)?.id, ...(c.related_inquiries || [])]))]
          .filter((id) => id && /^[a-z0-9-]+-[a-z0-9]{6}$/.test(id) && (fresh || !(id in this.inquiryContext)));
        if (!ids.length || !window.GH) return;
        try { if (!window.InquiryRecords) await window.gh?.load?.('kits/inquiry-records.js'); } catch {}
        try { if (!window.UserCalls) await window.gh?.load?.('kits/user-calls.js'); } catch {}
        const R = window.InquiryRecords;
        if (!R) return;
        const g = new window.GH({ token: window.TOKEN, repo: this.store, ref: 'main' });
        const pending = ids.filter((id) => inquiryReads.has(id)).map((id) => inquiryReads.get(id));
        const want = ids.filter((id) => !inquiryReads.has(id));
        if (!want.length) {
          await Promise.all(pending);
          return;
        }
        let batchOk = false;
        if (typeof R.readAll === 'function' && typeof g.req === 'function' && typeof g._blobBytes === 'function') {
          let resolveBatch;
          const batch = new Promise((r) => { resolveBatch = r; });
          for (const id of want) inquiryReads.set(id, batch);
          // One the last copy lacks may be new, so it says nothing of it.
          const take = ({ dir, records }, early) => {
            const byId = new Map();
            for (const rec of records || []) {
              try {
                const r = typeof R.parse === 'function' ? R.parse(rec.name, rec.text, dir) : R.read(rec.text);
                if (r?.id && (!rec.name || rec.name === r.id + '.md')) byId.set(r.id, r);
              } catch {}
            }
            const nextCtx = { ...this.inquiryContext };
            const nextTitles = { ...this.inqTitles };
            for (const id of want) {
              const record = byId.get(id) || null;
              if (early && !record) continue;
              nextCtx[id] = record;
              nextTitles[id] = record?.title || '';
            }
            this.inquiryContext = nextCtx;
            this.inqTitles = nextTitles;
          };
          try {
            take(await R.readAll(g, { fresh, kept: (got, at) => { this.asOfs.titles = at; take(got, true); } }));
            this.asOfs.titles = 0;
            batchOk = true;
          } catch {
            // Fall back to per-file reads below if the tree-and-blob batch read fails.
          } finally {
            for (const id of want) if (inquiryReads.get(id) === batch) inquiryReads.delete(id);
            resolveBatch();
          }
        }
        if (batchOk) {
          await Promise.all(pending);
          return;
        }
        let whole = true;
        await Promise.all(ids.map((id) => {
          if (inquiryReads.has(id)) return inquiryReads.get(id);
          const read = (async () => {
            let record = null;
            try {
              const { text } = await R.get(g, id, fresh ? window.GH.FRESH : undefined);
              record = R.read(text);
              if (record.id !== id) record = null;
            } catch (e) {   // the call stays visible, with the title last read or with unavailable context
              if (e?.status !== 404) { whole = false; if (this.inquiryContext[id]) return; }
            }
            this.inquiryContext = { ...this.inquiryContext, [id]: record };
            this.inqTitles = { ...this.inqTitles, [id]: record?.title || '' };
          })().finally(() => inquiryReads.delete(id));
          inquiryReads.set(id, read);
          return read;
        }));
        if (whole) this.asOfs.titles = 0;
      },
      async loadCallPrograms(fresh = false) {
        if (programRead) return programRead;
        if (!fresh && this.callPrograms) return;
        programRead = (async () => {
          try {
            const g = new window.GH({ token: window.TOKEN, repo: U()?.STORE || 'mehrlander/web-tools-private', ref: 'main' });
            const cfg = JSON.parse((await g.get('.web-tools.json', fresh ? window.GH.FRESH : undefined)).text);
            this.callPrograms = Array.isArray(cfg.programs) ? cfg.programs.filter((p) => p?.name) : [];
          } catch { this.callPrograms = null; }
        })().finally(() => { programRead = null; });
        return programRead;
      },
      callContext(c) { return U()?.context?.(c, { inquiries: this.inquiryContext, programs: this.callPrograms }) || null; },
      // `under` is what the row sits under: 'program' or 'inquiry' leaves that
      // part out, since the heading says it; 'heading' is the heading itself.
      callContextHtml(c, under = '') {
        const ctx = this.callContext(c);
        if (!ctx || c?.kind === 'documentation') return '';
        // In a row, a program with an inquiry beside it is its emoji alone.
        const short = under === 'row' && ctx.inquiry && ctx.program?.emoji;
        const bits = [], link = 'cursor-pointer hover:text-primary';
        if (ctx.program && under !== 'program' && !(under === 'inquiry' && ctx.inquiry)) bits.push(`<a class="${link}" data-call-program="${esc(ctx.program.name)}" aria-label="${esc(ctx.program.label || ctx.program.name)}"${short ? ` data-title-tip="${esc(ctx.program.label || ctx.program.name)}"` : ''} href="?view=program&program=${encodeURIComponent(ctx.program.name)}">${esc(ctx.program.emoji || '')}${short ? '' : ' ' + esc(ctx.program.label || ctx.program.name)}</a>`);
        if (ctx.inquiry && under === 'inquiry') {
          if (ctx.inquiry.questions.length) bits.push('<span>Q' + ctx.inquiry.questions.join(', ') + '</span>');
        } else if (ctx.inquiry) {
          const q = under !== 'heading' && ctx.inquiry.questions.length ? ' · Q' + ctx.inquiry.questions.join(', ') : '';
          bits.push(`<a class="${link}" data-call-inquiry="${esc(ctx.inquiry.id)}" href="${esc(this.inquiryHref(ctx.inquiry.id))}">${esc(ctx.inquiry.title + q)}</a>`);
        } else if (ctx.scope === 'program' && !under) bits.push('<span>Program call</span>');
        if (ctx.issue) bits.push(`<span class="text-warning" data-call-context-issue>${esc(ctx.issue)}</span>`);
        return bits.join(under === 'row' ? ' ' : ' · ');
      },
      openCallContext(e) {
        const a = e.target.closest?.('[data-call-program],[data-call-inquiry]'), S = window.__app;
        if (!a || !S || e.button > 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        if (a.dataset.callInquiry && S.goInquiries) { e.preventDefault(); S.goInquiries({ item: a.dataset.callInquiry }); }
        else if (a.dataset.callProgram && S.goProgram) { e.preventDefault(); S.goProgram(a.dataset.callProgram); }
      },
      // Each list keeps its own selection, and never shows a blank card while
      // it has a row: a selection the rows no longer hold falls to the first.
      ensurePick() {
        for (const t of [...TABS, 'inquiry', 'program']) {
          const rows = this.rowsOf(t);
          if (t === 'docs' && this._wantDoc) {
            // A document named as doc:owner/repo:path is the row of the call
            // holding it when one does, since a held row is keyed by its call.
            const hit = rows.find((r) => r.key === this._wantDoc || this.docKeyOf(r) === this._wantDoc);
            if (!hit) continue;
            this.picked.docs = hit.key; this._wantDoc = '';
            this.$nextTick(() => { this.jump(); this.reveal(); });
            continue;
          }
          if (!rows.some((r) => r.key === this.picked[t])) this.picked[t] = rows[0]?.key || '';
        }
      },

      // ── The rows and the strip ──────────────────────────────────────────
      // A row is what the list draws and the strip shows a card for: a call
      // (the open ones, then the answered while the fold is open) or a file,
      // holding only the proposals of the tab's kind.
      rowsOf(t) {
        if (t === 'inquiry' || t === 'program') {
          return (t === 'program' ? this.programGroups : this.inquiryGroups).flatMap((g) => g.calls).map((c) => ({ id: 'call:' + c.id, key: c.id, kind: 'call', c }));
        }
        if (t === 'docs') {
          const by = new Map(this.openCalls.map((c) => [c.id, c]));
          // A held document is its call; any other, `doc:owner/repo:path`,
          // is the document alone (docs-held.js).
          return this.docOrder.map((id) => {
            if (id.startsWith('doc:')) {
              const rest = id.slice(4), i = rest.indexOf(':');
              return { id, key: id, kind: 'doc', d: { repo: rest.slice(0, i), path: rest.slice(i + 1) } };
            }
            const c = by.get(id);
            return c ? { id: 'call:' + c.id, key: c.id, kind: 'call', c } : null;
          }).filter(Boolean);
        }
        const cs = [...this.callsOf(t, this.listCalls), ...(this.showAnswered ? this.callsOf(t, this.answeredCalls) : [])];
        return cs.map((c) => ({ id: 'call:' + c.id, key: c.id, kind: 'call', c }));
      },
      // Which tab a call is listed under: its kind, and Other for a kind
      // with no tab of its own (a pick, answered on its board).
      tabOf(c) { return c.purpose === 'consultation' ? 'comment' : c.kind === 'documentation' ? 'docs' : c.kind === 'merge' ? 'merge' : !c.kind || c.kind === 'decision' ? 'decision' : 'other'; },
      callsOf(t, list) {
        if (t === 'comment') return list.filter((c) => c.consultation);
        if (t === 'you') return list.filter((c) => c.purpose !== 'consultation');
        return list.filter((c) => this.tabOf(c) === t);
      },
      get tabCalls() { return this.callsOf(this.tab, this.listCalls); },
      get tabSettled() { return this.callsOf(this.tab, this.settledCalls); },
      get tabAnswered() { return this.callsOf(this.tab, this.answeredCalls); },
      // The list's share of the body, as the drag-splitter measures it.
      listPct(axis) {
        const body = this.$refs.body?.getBoundingClientRect(), list = this._host?.querySelector('[data-waiting-list]')?.getBoundingClientRect();
        if (!body || !list) return 40;
        return axis === 'h' ? list.height / body.height * 100 : list.width / body.width * 100;
      },
      async attachSplits() {
        if (this._splits) return;
        this._host = this.$el;
        if (!window.dragSplitter && window.gh?.load) await window.gh.load('kits/drag-splitter.js').catch(() => {});
        const K = window.dragSplitter;
        if (!K || !this.$refs.splitRow) return;
        const save = () => { try { localStorage.setItem(SPLIT_KEY, JSON.stringify(this.split)); } catch {} };
        const one = (axis, el) => K.attach(el, {
          axis: axis === 'h' ? 'row' : 'col', from: 'start', label: 'Resize the list and the card',
          bounds: () => this.$refs.body.getBoundingClientRect(),
          value: () => this.split[axis] ?? this.listPct(axis),
          onChange: (p) => { this.split = { ...this.split, [axis]: Math.round(p) }; },
          onCommit: (p) => { this.split = { ...this.split, [axis]: Math.round(p) }; save(); },
          min: 15, max: 85, step: 2,
        });
        this._splits = [one('h', this.$refs.splitRow), one('w', this.$refs.splitCol)];
      },
      // A documentation card draws its own header: a held call's, or a
      // document's alone.
      isDoc(r) { return !!r && (r.kind === 'doc' || (r.kind === 'call' && r.c.kind === 'documentation')); },
      // The document a row shows, as doc:owner/repo:path: a held call's file
      // without its branch, or a document row's own key.
      docKeyOf(r) {
        if (r?.kind === 'doc') return r.key;
        const m = r?.kind === 'call' && String(r.c.file || '').match(/^([^@:]+)(?:@[^:]*)?:([^#]+)/);
        return m ? 'doc:' + m[1] + ':' + m[2] : '';
      },
      // The id a row rides in the address as: a document's
      // doc:owner/repo:path, or a call's id. In the Docs view a held document
      // rides as its document too, so the address names what the reader sees;
      // its call's id stays only where two calls hold one document.
      idOf(r) {
        if (r?.kind === 'doc') return r.key;
        if (r?.kind !== 'call') return '';
        const k = DOCS && this.docKeyOf(r);
        return k && this.rows.filter((x) => this.docKeyOf(x) === k).length === 1 ? k : r.c.id;
      },
      // Mount a documentation call's form into its card, once. In the deck
      // the form keeps its own views; in the strip it hands them over.
      async mountForm(c, el, inDeck = false) {
        if (!el || el.dataset.mounted) return;
        el.dataset.mounted = '1';
        // THE DOCS VIEW READS A MARKDOWN DOCUMENT AS ITSELF (phase 1b): its
        // card is the document with the call's edits on its text and a strip
        // with Approve (alpineComponents/held-doc.js). Any other kind of file,
        // and the full-screen deck, keep the form.
        const path = String(c.file || '').split(':').pop().split('#')[0];
        if (DOCS && !inDeck && /\.(md|markdown)$/i.test(path)) return this.mountDoc(c, el);
        if (!window.UserCallForm && window.gh?.load) await window.gh.load('alpineComponents/user-call-form.js').catch(() => {});
        const key = '__callsForm_' + (FORM_SEQ++);
        window[key] = { call: c, repo: c._repo, ref: c._ref, path: c._path, onHead: () => {}, listed: true,
                        // The strip's card shows Changes alone and hands its tool row
                        // to the strip's header; the takeover keeps the full form,
                        // opened on the view the strip asked for (the Critic badge).
                        ...(inDeck ? { startView: c.id === this._deckCall ? this._deckView || '' : '' }
                                   : { strip: { pos: () => { const i = this.rows.findIndex((x) => x.key === c.id); return i < 0 ? '' : (i + 1) + '/' + this.rows.length; },
                                                agent: () => this.agentHref(this.rows.find((x) => x.key === c.id) || null),
                                                go: (d) => this.go(this.at + d),
                                                deck: (view = '') => this.openDeck(view, c.id),
                                                // The call's talk: its notes, and a comment added to them.
                                                notes: () => this.noteRows(c).map((x) => ({ ...x, who: this.whoOf(x.n.author) + ' · ' + this.ago(x.n.at) })),
                                                note: async (t) => { await this.saveNote(c, t); return this.sendErr[c.id] || ''; } } }),
                        onAnswer: (entry) => this.answered(c, entry) };
        const w = document.createElement('div');
        // On a phone the form's card keeps no side inset of its own: the
        // pane's gutter is the only one.
        // A change block's top bar (the edit's pill and md-diff's stops, 20px
        // tall from 8px above the block) clears its first line by the block's
        // top padding (14px).
        w.className = 'min-h-0 flex-1 [&_.md-diff-change]:pt-3.5 [&_[data-call-card]]:pt-0 [&_[data-doc-send]]:mr-14 max-sm:[&_[data-doc-list]]:hidden max-sm:[&_[data-doc-drag-splitter]]:hidden!';
        w.setAttribute('x-data', 'userCallForm(window.' + key + ')');
        el.appendChild(w);
        if (el.isConnected) Alpine.initTree(w);
      },
      // A document no call holds, read only, in the strip's card.
      async mountPlain(d, el) {
        if (!el || el.dataset.mounted) return;
        el.dataset.mounted = '1';
        if (!window.HeldDoc && window.gh?.load) await window.gh.load('alpineComponents/held-doc.js').catch(() => {});
        const key = '__heldDoc_' + (FORM_SEQ++), id = 'doc:' + d.repo + ':' + d.path;
        window[key] = { doc: d,
                        strip: { pos: () => { const i = this.rows.findIndex((x) => x.key === id); return i < 0 ? '' : (i + 1) + '/' + Math.max(this.docTotal || 0, this.rows.length); } } };
        const w = document.createElement('div');
        w.className = 'min-h-0 flex-1';
        w.setAttribute('x-data', 'heldDoc(window.' + key + ')');
        el.appendChild(w);
        if (el.isConnected) Alpine.initTree(w);
      },
      // One documentation call's document in the strip's card (held-doc.js).
      async mountDoc(c, el) {
        if (!window.HeldDoc && window.gh?.load) await window.gh.load('alpineComponents/held-doc.js').catch(() => {});
        const key = '__heldDoc_' + (FORM_SEQ++);
        window[key] = { call: c,
                        strip: { pos: () => { const i = this.rows.findIndex((x) => x.key === c.id); return i < 0 ? '' : (i + 1) + '/' + this.rows.length; },
                                 agent: () => this.agentHref(this.rows.find((x) => x.key === c.id) || null)
                                   || (c.session ? 'https://mehrlander.github.io/web-tools/pages/session.html#id=' + c.session : ''),
                                 go: (d) => this.go(this.at + d),
                                 deck: (view = '') => this.openDeck(view, c.id) },
                        onAnswer: (entry) => this.answered(c, entry) };
        const w = document.createElement('div');
        w.className = 'min-h-0 flex-1';
        w.setAttribute('x-data', 'heldDoc(window.' + key + ')');
        el.appendChild(w);
        if (el.isConnected) Alpine.initTree(w);
      },
      get rows() { return this.rowsOf(this.lk); },
      get at() { const i = this.rows.findIndex((r) => r.key === this.picked[this.lk]); return i < 0 ? 0 : i; },
      get cur() { return this.rows[this.at] || null; },
      isOn(id) { return this.cur?.id === id; },
      markNear() {
        const rows = this.rows;
        for (let i = Math.max(0, this.at - 1); i <= Math.min(rows.length - 1, this.at + 1); i++) {
          if (!this.mounted[rows[i].id]) this.mounted[rows[i].id] = true;
        }
      },
      // The strip's machinery is swipe-deck's (swipeDeck.strip). Until the kit
      // arrives a pick still moves the selection, and init's jump() lands the
      // strip once it has.
      drive() {
        if (!sd && window.swipeDeck?.strip) sd = window.swipeDeck.strip({
          el: () => this.$refs.strip, at: () => this.at,
          onSlide: (i) => { if (!this._held && this.rows[i]) { this.moveTo(this.rows[i].key); this.reveal(); } },
          onArrive: () => this.unhold(),
        });
        return sd;
      },
      // Hold the strip's readings while it is put back on the selected card;
      // the landing (onArrive) ends the hold, or a second, for a strip that
      // never lands (no width, a slide not drawn).
      hold() { this._held = true; clearTimeout(this._holdT); this._holdT = setTimeout(() => this.unhold(), 1000); },
      unhold() { this._held = false; clearTimeout(this._holdT); },
      stripScroll() { this.drive()?.scrolled(); },
      // Move to row i: the selection at once, the strip after it. `instant`
      // for a pick in the list, where animating past twenty cards is noise.
      go(i, instant = false) {
        const rows = this.rows;
        if (!rows.length) return;
        i = Math.max(0, Math.min(rows.length - 1, i));
        this.moveTo(rows[i].key);
        this.reveal();
        this.drive()?.go(i, instant);
      },
      // Be on the selected card, without travelling to it.
      jump() { this.drive()?.jump(this.at); },
      pickRow(key) {
        const i = this.rows.findIndex((r) => r.key === key);
        // A tap is the reader's choice and ends any wait for a named row; a
        // strip's slide is not, since a strip rebuilt under a loading list
        // reports one too.
        if (i >= 0 && this._wantDoc && key !== this._wantDoc) { this._wantDoc = ''; this.stampCall(this.idOf(this.rows[i])); }
        if (i >= 0) this.go(i, true);
      },
      // The reader moved to row `key` (a swipe, a tap, an arrow, the deck):
      // from here on the call in view rides in the address. The stamp is
      // written here as well as by the watcher, since a move onto the row
      // already selected changes nothing the watcher sees.
      moveTo(key) {
        this.picked[this.lk] = key;
        if (!this.moved) { this.moved = true; this.stampCall(this.idOf(this.cur)); }
      },
      // The call in view, kept as the shell's waitingCall, which its address
      // stamps as `item`, and written into the address in place rather than
      // as a history entry, since a swipe is not a visit.
      stampCall(id) {
        const S = window.__app;
        if (!S) return;
        S[K.call] = id;
        if (S.view !== K.view) return;
        try {
          const u = new URL(location.href);
          // `item`, the open record's key on every view (docs/APP.md);
          // `call` is this view's key before 2026-12-04, read on arrival.
          u.searchParams.delete('call');
          if (id) u.searchParams.set('item', id); else u.searchParams.delete('item');
          if (u.href !== location.href) history.replaceState(history.state, '', u);
        } catch { /* an address that cannot be rewritten keeps its old call */ }
      },
      // Open on one call, as an address or a board's task asked: the Calls
      // tab, the answered fold opened if that is where it sits.
      focusCall(id) {
        // A document no call holds (the Docs view): picked once the Docs
        // list draws its row, which waits on the document index.
        if (DOCS && String(id || '').startsWith('doc:')) {
          this._wantDoc = id;
          if (!this.moved) { this.moved = true; this.stampCall(id); }
          this.ensurePick();
          return;
        }
        if (!id) return;
        // An old hold's id names a proposition's document once the holds are read.
        if (DOCS) id = window.DocReleases?.canon?.(id) ?? id;
        const c = this.calls.find((x) => x.id === id);
        // THE DOCS LIST ARRIVES IN STAGES (docs-held.js reports its order as
        // its facets, calls and index load), and every stage that lacked the
        // named call let ensurePick fall to the first row and stamp that row
        // into the address: a link naming a held CONVERSATION.md landed on
        // another document (2026-12-07). So a documentation call, or one not
        // listed yet, waits as the document does, until its row is drawn.
        if (DOCS && (!c || this.tabOf(c) === 'docs')) {
          if (c && !this.inSession(c)) this.clearSession();
          this._wantDoc = id;
          if (!this.moved) { this.moved = true; this.stampCall(id); }
          this.ensurePick();
          return;
        }
        if (!c) return;
        // A call from another session than the one filtered on drops the filter.
        if (!this.inSession(c)) this.clearSession();
        const t = this.callsOf(this.tab, [c]).length ? this.tab : this.tabOf(c);
        // By inquiry, an open call selects its kind before its group; an answered one,
        // which the grouping does not list, returns the view to its tabs.
        if (this.group && c.open) {
          this.setTab(t);
          this.picked[this.group] = id;
          this.$nextTick(() => { this.jump(); this.reveal(); });
          return;
        }
        if (this.group) this.setGroup('');
        this.tabChosen = true; this.tab = t;
        if (t === 'docs') this.docsSeen = true;
        if (!c.open) this.showAnswered = true;
        this.picked[t] = id;
        // An address or an event named this call: the reader is on it.
        if (!this.moved) { this.moved = true; this.stampCall(id); }
        this.$nextTick(() => { this.jump(); this.reveal(); });
      },
      // Up and down in the list step the selection, the strip following, and
      // focus moves to the row without scrolling anything but the list.
      key(d) {
        this.go(this.at + d, true);
        this.$nextTick(() => this.rowEl()?.focus({ preventScroll: true }));
      },
      rowEl() {
        const id = this.cur?.id;
        return id ? this.$refs.list?.querySelector('[data-key="' + CSS.escape(id) + '"]') : null;
      },
      // Keep the selected row in view INSIDE THE LIST, never by scrolling the
      // page: a swipe through the cards walks the selection down rows the
      // reader may have scrolled away from. The lead clears the sticky
      // repository label over the proposed edits.
      reveal() {
        this.$nextTick(() => {
          const list = this.$refs.list, row = this.rowEl();
          if (!list || !row || !list.clientHeight) return;
          const box = list.getBoundingClientRect(), r = row.getBoundingClientRect();
          const lead = this.lk === 'docs' ? 30 : 4;
          if (r.top < box.top + lead) list.scrollTop -= box.top + lead - r.top;
          else if (r.bottom > box.bottom - 4) list.scrollTop += r.bottom - box.bottom + 4;
        });
      },
      // The deck takeover over the same rows, opened on the row in view: the
      // card is CARD, rendered in this component's scope with `deck` true, so
      // an answer given there is the same write and the list follows the
      // swipe. Its header names the row and carries the filing session's mark.
      // `view` opens the card for call `callId` on that view of its form (the
      // Critic badge); every other card opens as it would.
      async openDeck(view = '', callId = '') {
        this._deckView = view; this._deckCall = callId;
        if (!window.swipeDeck) await window.gh?.load?.('kits/swipe-deck.js');
        const D = window.swipeDeck, rows = this.rows, host = this.$el;
        if (!D || !rows.length || this._deck) return;
        const chrome = (i) => {
          const r = rows[i];
          if (!r) return {};
          return r.kind === 'call' ? { title: r.c.name || r.c.question, subtitle: this.callLine(r.c), icon: this.kindIcon(r.c) }
                                   : { title: r.f.path, subtitle: this.fileLine(r.f, r.k), icon: 'ph-file-text' };
        };
        const link = (i) => {
          const href = this.agentHref(rows[i]);
          return href ? { href, title: 'Open this session in Claude Code', svg: window.claudeMark?.svg?.({ cls: 'w-3.5 h-3.5 shrink-0' }) } : null;
        };
        const render = (i, slide) => {
          const r = rows[i];
          if (!r) return;
          this.mounted[r.id] = true;
          const el = document.createElement('div');
          el.className = 'grow flex flex-col';
          el.innerHTML = CARD;
          window.Alpine.addScopeToNode(el, { r, deck: true }, host);
          slide.append(el);
          window.Alpine.initTree(el);
        };
        this._deck = D.open({
          count: rows.length, start: this.at, render, ...chrome(this.at), link: link(this.at),
          // A column as tall as the slide, so a short card's footer still
          // sits at the bottom edge.
          innerClass: 'min-h-full flex flex-col',
          index: (i) => chrome(i),
          onClose: () => {
            this._deck = null;
            const after = this._afterDeck; this._afterDeck = null;
            this.$nextTick(() => { if (after) after(); else { this.jump(); this.reveal(); } });
          },
        });
        this._deck.deck.onSlide((i) => {
          if (rows[i] && this.rows.some((x) => x.key === rows[i].key)) this.moveTo(rows[i].key);
          const c = chrome(i);
          this._deck?.setTitle?.(c.title); this._deck?.setSubtitle?.(c.subtitle);
          this._deck?.setIcon?.(c.icon); this._deck?.setLink?.(link(i));
        });
      },

      // One edit as md-diff draws a change's `both` stop, mounted when its card
      // is: the words that leave struck, the words that arrive tinted.
      async mountDiff(host, from, to) {
        try {
          if (!window.mdDiff) await window.gh?.load?.('kits/md-diff.js');
          const box = await window.mdDiff.inline(from, to);
          if (host.isConnected || host.parentNode) host.replaceChildren(box);
        } catch (e) {
          host.textContent = String(to || '');
        }
      },

      // A call whose repo the estate hides (the registry's .web-tools.json
      // `hidden`) stays out of every tab and count. The repo is the one its
      // `file` names, else its `pr`'s; a call naming neither always shows.
      repoOfCall(c) { return String(c.file || c.pr || '').split(/[@#:]/)[0]; },
      get liveCalls() { return this.calls.filter((c) => c.open && !window.__app?.isRepoHidden?.(this.repoOfCall(c))); },
      // `&session=<short>` keeps one session's calls: those its `session`
      // names, or whose id leads with its short id. The shell's badge still
      // counts every call (syncCount).
      inSession(c) { return !this.session || c?.session === this.session || String(c?.id || '').startsWith(this.session + '-'); },
      clearSession() {
        this.session = '';
        const s = window.__app;
        if (s && s[K.session]) { s[K.session] = ''; s.syncUrl?.(); }
        this.ensurePick();
      },
      inKindScope(c) { return !DOCS || c?.kind === 'documentation'; },
      get openCalls() { return this.liveCalls.filter((c) => this.inKindScope(c) && this.inSession(c)); },
      // A merge call whose PR GitHub already merged or closed is SETTLED: still
      // open in the store, since nobody has answered it, but nothing waits on
      // the owner. It leaves the count and sorts after the calls that do wait.
      // Derived from the PR read, never written; a session closes the call
      // itself with user-call.py close.
      settled(c) { return c?.kind === 'merge' && !!this.prDone(c); },
      get waitingCalls() { return this.openCalls.filter((c) => !this.settled(c)); },
      get settledCalls() { return this.openCalls.filter((c) => this.settled(c)); },
      get listCalls() { return [...this.waitingCalls, ...this.settledCalls]; },
      // A count of what was read: '3+', or '?' for none, when some of it was not.
      atLeast(n) { return U()?.atLeast?.(n, !!this.callsErr) ?? n; },
      // Calls' count, on its tab and on Activity's entry, is the calls it lists;
      // Props' is the held documents.
      syncCount() {
        const S = window.__app;
        if (!S) return;
        if (PROPS) S.propsCount = this.atLeast(this.liveCalls.filter((c) => c.kind === 'documentation' && /:\S+/.test(c.file || '')).length);
        else if (!DOCS) S.waitingCount = this.atLeast(this.callsOf('you', this.liveCalls).filter((c) => !this.settled(c)).length);
      },

      // ── Notes on a call ─────────────────────────────────────────────────
      // A call is a subject in the notes store by its file's address. Notes
      // about it, replies nested, and the tending findings that name it among
      // their subjects, oldest first. A note may vote up or down on the call's
      // recommendation, as the Text collection's reviews vote on a variant; the
      // row's line reports each author's latest vote and when.
      callLoc(c) { return (c?._repo || this.store) + ':' + (c?._path || ((c?._source === 'doc-release' ? 'doc-holds/' : 'user-calls/') + c?.id + '.json')); },
      async loadNotes() {
        try {
          if (!window.Notes) await window.gh?.load?.('kits/notes.js');
          if (!window.Findings) window.gh?.load?.('kits/findings.js');
          const gh = new window.GH({ token: window.TOKEN, repo: this.store, ref: 'main' });
          this.allNotes = await window.Notes.load(gh);
        } catch { /* no store, no notes */ }
      },
      // A finding is drawn once, as the findings kit folds its thread: its
      // current title and status, dated by its last move. Its updates are
      // replies carrying `finding`, so they never draw as notes of their own.
      notesOf(c) {
        const N = window.Notes;
        if (!c || !N || !this.allNotes.length) return [];
        const loc = this.callLoc(c);
        const F = window.Findings;
        const found = F ? F.fold(this.allNotes).filter((f) => f.about !== loc && f.subjects.includes(loc))
            .map((f) => ({ id: f.id, at: f.lastAt, author: f.author, text: f.title, finding: { status: f.status }, replies: [] }))
          : this.allNotes.filter((n) => n.finding && !n.about.startsWith('note:') && n.about !== loc && (n.finding.subjects || []).includes(loc))
            .map((n) => ({ ...n, replies: [] }));
        const plain = (ns) => ns.filter((n) => !n.finding).map((n) => ({ ...n, replies: plain(n.replies || []) }));
        return [...found, ...plain(N.thread(this.allNotes, loc))].sort((a, b) => a.at.localeCompare(b.at));
      },
      noteRows(c) {
        const out = [], walk = (ns, d) => ns.forEach((n) => { out.push({ n, d }); walk(n.replies || [], d + 1); });
        walk(this.notesOf(c), 0);
        return out;
      },
      // The owner's notes read "You": the store's owner is the owner, and the
      // login is asked of GitHub only when a note is written, as the other
      // views do (a /user read on load costs a request, and in a tokenless
      // render its 401 raises the shell's token gate over the whole app).
      whoOf(a) {
        const s = String(a || '');
        if (s && (s === this.me || s === this.store.split('/')[0])) return 'You';
        const m = s.match(/^(claude|gemini|codex|grok)\b/i);
        return m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : s;
      },
      // A vote's badge label, the row's verb, its icon (Text Lab's), its tone.
      VOTE: { up: ['Votes up', 'votes up', 'ph-thumbs-up', 'bg-success/30 text-success-content'],
              down: ['Votes down', 'votes down', 'ph-thumbs-down', 'bg-error/20 text-error'] },
      // Each author's latest vote, newest first; an empty one withdraws theirs.
      votesOf(c) {
        const last = new Map();
        for (const { n } of this.noteRows(c)) if ('vote' in n && (!last.has(n.author) || last.get(n.author).at < n.at)) last.set(n.author, n);
        return [...last.values()].filter((n) => this.VOTE[n.vote]).sort((a, b) => b.at.localeCompare(a.at));
      },
      reviewForm() {
        return {
          recipient: '', prompt: '', busy: false, problem: '', copied: -1, manual: '',
          async copyInvite(c, person, i) {
            this.manual = ''; this.copied = -1;
            const text = U().invitation(c, person);
            try { await navigator.clipboard.writeText(text); this.copied = i; }
            catch { this.manual = text; }
          },
          async requestReview(c, form) {
            if (this.busy) return;
            this.busy = true; this.problem = '';
            try {
              c.consultation = await U().addInvite(c, this.recipient, this.prompt);
              this.recipient = this.prompt = this.manual = ''; this.copied = -1;
              form.parentElement.open = false;
            } catch (e) { this.problem = 'Invitation not saved. ' + (e.message || e); }
            finally { this.busy = false; }
          },
        };
      },
      async saveNote(c, text) {
        const t = String(text || '').trim();
        if (!t || this.noting[c.id]) return;
        this.noting[c.id] = true; this.sendErr[c.id] = '';
        try {
          if (!window.Notes) await window.gh?.load?.('kits/notes.js');
          const gh = new window.GH({ token: window.TOKEN, repo: this.store, ref: 'main' });
          const author = this.me || (this.me = await window.Notes.author(gh));
          this.allNotes = await window.Notes.append(gh, window.Notes.make({ about: this.callLoc(c), text: t, author }));
          this.notes[c.id] = ''; this.noteOpen[c.id] = false;
        } catch (e) { this.sendErr[c.id] = 'Note not saved: ' + (e?.message || e); }
        this.noting[c.id] = false;
      },

      // ── A Gemini check of a call ────────────────────────────────────────
      // The Lenovo daemon's `call-check` errand (web-tools-private
      // sessions/tools/errand_runner.py): this view gathers what GitHub shows
      // now about the call, files the errand with the owner's question if the
      // Ask form carried one, and looks for its result every half minute.
      // Gemini's verdict lands as its note on the call, answering the
      // question first, voting up or down, or with no vote when the call is
      // moot, so it reaches the card and the row's line like any other note.
      geminiMark() { return window.assistantMark?.svg?.('gemini', { cls: 'w-4 h-4 shrink-0' }) || '<i class="ph ph-sparkle text-lg"></i>'; },
      geminiBusy(c) { const st = this.checks[c?.id]?.stage; return st === 'gathering' || st === 'sent' || st === 'thinking'; },
      geminiTip(c) {
        const k = this.checks[c?.id];
        if (!k) return 'Gemini, on the Lenovo, reads this call and what GitHub shows now, and answers your question or says whether the call still holds, in a note. A few minutes, while the Lenovo is awake.';
        if (k.stage === 'gathering') return 'Reading GitHub for the evidence.';
        if (k.stage === 'sent') return 'Filed ' + this.ago(k.at) + '. The Lenovo picks it up within a few minutes while it is awake.';
        if (k.stage === 'thinking') return 'Gemini is reading it.';
        if (k.stage === 'failed') return 'The last check did not finish: ' + k.message;
        return 'Checked ' + this.ago(k.at) + ': ' + k.message + ' Ask again to check anew.';
      },
      async askGemini(c, question = '') {
        if (!c || this.geminiBusy(c)) return;
        const q = String(question || '').trim();
        this.checks[c.id] = { stage: 'gathering', at: new Date().toISOString() };
        try {
          if (!window.Errands) await window.gh?.load?.('kits/errands.js');
          const g = new window.GH({ token: window.TOKEN, repo: this.store, ref: window.Errands.BRANCH });
          if (typeof g.save !== 'function' && window.gh?.load) await window.gh.load('gh-store.js');
          const req = window.Errands.callCheckRequest({ call: c.id, evidence: await this.evidenceOf(c), question: q, title: c.name || c.question, registry: this.store });
          await g.save(window.Errands.DIR.req + '/' + req.id + '.json', req, (q ? 'Ask Gemini about user call ' : 'Ask Gemini to check user call ') + c.id + ' via Web Tools');
          this.checks[c.id] = { id: req.id, stage: 'sent', at: req.createdAt };
          this.questions[c.id] = '';
          this.pollCheck(c, g, 0);
        } catch (e) { this.checks[c.id] = { stage: 'failed', at: new Date().toISOString(), message: String(e?.message || e) }; }
      },
      async pollCheck(c, g, n) {
        const k = this.checks[c.id];
        if (!k?.id || !this.$el.isConnected || n > 40) return;
        await new Promise((r) => setTimeout(r, Math.max(this.POLL_MS, window.__ghRateWait?.() || 0)));
        const read = (dir) => g.get(dir + '/' + k.id + '.json', window.GH.FRESH).then((f) => JSON.parse(f.text), () => null);
        const res = await read(window.Errands.DIR.res);
        if (res) {
          this.checks[c.id] = { ...k, stage: res.ok ? 'done' : 'failed', at: res.closedAt || k.at, message: res.message || '' };
          if (res.ok) this.loadNotes();
          return;
        }
        if (k.stage === 'sent' && await read('errands/claims')) this.checks[c.id] = { ...k, stage: 'thinking' };
        this.pollCheck(c, g, n + 1);
      },
      // What GitHub shows now about the call, as plain text for Gemini: the
      // call's PR and what moved on it since filing, the other PRs and files it
      // names, and its dependencies. Read fresh; bounded so the errand stays small.
      async evidenceOf(c) {
        const H = await this.helpers().catch(() => null), opt = window.GH.FRESH;
        const gh = (slug) => new window.GH({ token: window.TOKEN, repo: slug });
        const t0 = Date.parse(c.created) || 0, after = (d) => (Date.parse(d || '') || 0) > t0;
        const one = (s, n = 300) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
        const out = ['Filed ' + (c.created || 'at an unknown time') + '; checked ' + new Date().toISOString() + '.'];
        const p = c.pr && H?.prOf(c.pr);
        if (p) {
          const g = gh(p.slug);
          const [pr, commits, comments, reviews] = await Promise.all([
            g.req('pulls/' + p.n, opt).catch(() => null),
            g.req('pulls/' + p.n + '/commits?per_page=100', opt).catch(() => []),
            g.req('issues/' + p.n + '/comments?per_page=100&since=' + encodeURIComponent(c.created || ''), opt).catch(() => []),
            g.req('pulls/' + p.n + '/reviews?per_page=100', opt).catch(() => []),
          ]);
          const f = this.facts[c.id] || {};
          if (pr) out.push('Its PR, ' + c.pr + (pr.title ? ', "' + one(pr.title, 120) + '"' : '') + ': ' + (pr.merged_at ? 'merged ' + pr.merged_at
            : pr.state === 'closed' ? 'closed unmerged ' + pr.closed_at : (pr.draft ? 'open, a draft' : 'open'))
            + '; mergeable_state ' + (pr.mergeable_state || 'unknown') + (f.ci ? '; CI ' + f.ci : '') + '.');
          const cs = (commits || []).filter((x) => after(x.commit?.committer?.date));
          out.push('Commits since filing:' + (cs.length ? '' : ' none.'), ...cs.slice(-15).map((x) => '- ' + String(x.sha || '').slice(0, 7) + ' ' + one(x.commit?.message, 120)));
          const ms = (comments || []).filter((x) => after(x.created_at));
          out.push('Comments since filing:' + (ms.length ? '' : ' none.'), ...ms.slice(-10).map((x) => '- ' + (x.user?.login || '?') + ', ' + x.created_at + ': ' + one(x.body)));
          const rs = (reviews || []).filter((x) => after(x.submitted_at));
          out.push('Reviews since filing:' + (rs.length ? '' : ' none.'), ...rs.slice(-10).map((x) => '- ' + (x.user?.login || '?') + ' ' + x.state + ': ' + one(x.body, 200)));
        }
        const mats = c.materials || [];
        const prs = [...new Set(mats.filter((l) => l.kind === 'pr' && l.ref !== c.pr).map((l) => l.ref))].slice(0, 20);
        if (prs.length && H) {
          out.push('Other PRs it names:');
          for (const ref of prs) {
            const q = H.prOf(ref), x = q ? await gh(q.slug).req('pulls/' + q.n, opt).catch(() => null) : null;
            out.push('- ' + ref + (x ? (x.title ? ' "' + one(x.title, 100) + '"' : '') + ': ' + (x.merged_at ? 'merged ' + x.merged_at : x.state === 'closed' ? 'closed unmerged ' + x.closed_at : 'open') : ': could not be read'));
          }
        }
        const files = mats.filter((l) => l.kind === 'file' || l.kind === 'task').map((l) => window.RepoAddress.parse(l.ref)).filter(Boolean).slice(0, 20);
        if (files.length) {
          out.push('Files it names:');
          for (const { repo: slug, ref, path } of files) {
            const hits = await gh(slug).req('commits?sha=' + encodeURIComponent(ref || 'main') + '&path=' + encodeURIComponent(path)
              + '&since=' + encodeURIComponent(c.created || '') + '&per_page=5', opt).catch(() => null);
            out.push('- ' + slug + ':' + path + ': ' + (!hits ? 'could not be read' : hits.length
              ? 'changed since filing (' + (hits.length === 1 ? '1 commit' : hits.length + (hits.length === 5 ? '+' : '') + ' commits')
                + (hits[0].commit?.message ? '; latest "' + one(hits[0].commit.message, 100) + '"' : '') + ')' : 'unchanged since filing'));
          }
        }
        const deps = this.depsOf(c);
        if (deps.length) out.push('Its dependencies:', ...deps.map((d) => '- ' + d.label + ': ' + d.state));
        const own = this.noteRows(c).filter((x) => !x.n.finding);
        if (own.length) out.push('Notes on it so far:', ...own.map((x) => '- ' + this.whoOf(x.n.author) + (this.VOTE[x.n.vote] ? ' (votes ' + x.n.vote + ')' : '') + ': ' + one(x.n.text, 200)));
        return out.join('\n').slice(0, 20000);
      },

      // ── What sort of call it is ─────────────────────────────────────────
      // Five fields the filing session may write (user-call.py states them):
      // name, size, confidence, reversible, depends_on. Each dependency is
      // checked here: a PR is met once merged, a task once its status is
      // done, another call once answered or settled. A call is EASY when it
      // is firm, reversible, XS or S, and waits on nothing; derived, never
      // filed, so it cannot disagree with the fields it reads.
      SIZES: { XS: 'folds into another pass', S: 'one session with room to spare', M: 'one full session',
               L: 'several sessions', XL: 'a project', '?': 'not sizable until it is designed' },
      depKind(ref) {
        // A task is a path, owner/repo[@ref]:path; a call's id holds no colon.
        return /^[^/\s]+\/[^#\s]+#\d+$/.test(ref) ? 'pr' : ref.includes(':') ? 'task' : 'call';
      },
      depLabel(ref) {
        const k = this.depKind(ref);
        if (k === 'pr') { const [slug, n] = ref.split('#'); return slug.split('/').pop() + ' #' + n; }
        if (k === 'call') { const o = this.calls.find((x) => x.id === ref); return o?.name || 'call ' + ref.replace(/^[0-9a-f]{8}-/, ''); }
        return 'task ' + ref.split('/').pop().replace(/\.md$/, '');
      },
      async loadDeps(c) {
        for (const ref of c?.depends_on || []) {
          if (this.depKind(ref) === 'call' || this.deps[ref]) continue;
          this.deps[ref] = { met: null, state: 'reading' };
          this.deps[ref] = await this.readDep(ref);
        }
      },
      async readDep(ref) {
        try {
          if (this.depKind(ref) === 'pr') {
            const [slug, n] = ref.split('#');
            const pr = await new window.GH({ token: window.TOKEN, repo: slug }).req('pulls/' + n);
            return { met: !!pr.merged_at, state: pr.merged_at ? 'merged' : pr.state === 'closed' ? 'closed unmerged' : 'open' };
          }
          const a = window.RepoAddress.parse(ref);
          if (a) {
            const text = (await new window.GH({ token: window.TOKEN, repo: a.repo, ref: a.ref || 'main' }).get(a.path)).text;
            const st = (String(text).match(/^status:\s*(\S+)/m) || [])[1] || '';
            return { met: st === 'done', state: st || 'no status' };
          }
        } catch { /* unread below */ }
        return { met: null, state: 'could not be read' };
      },
      // Each dependency with its state; another call's is read off the list
      // live, since answering it here changes it.
      depsOf(c) {
        return (c?.depends_on || []).map((ref) => {
          if (this.depKind(ref) !== 'call') return { ref, label: this.depLabel(ref), ...(this.deps[ref] || { met: null, state: 'not read' }) };
          const o = this.calls.find((x) => x.id === ref);
          const st = !o ? 'not found' : !o.open ? 'answered' : this.settled(o) ? 'settled on GitHub' : 'open';
          return { ref, label: this.depLabel(ref), met: o ? !o.open || this.settled(o) : null, state: st };
        });
      },
      unmet(c) { return this.depsOf(c).filter((d) => d.met !== true); },
      depsTip(c) { return this.depsOf(c).map((d) => d.label + ': ' + d.state).join('; ') + '.'; },
      easy(c) {
        return c?.confidence === 'firm' && c.reversible === true && (c.size === 'XS' || c.size === 'S') && !this.unmet(c).length;
      },
      shapeOf(c) {
        if (!c) return [];
        const out = [], easy = this.easy(c), deps = this.depsOf(c), u = deps.filter((d) => d.met !== true);
        // This theme's success is too pale for a soft badge: a tinted fill
        // with dark ink, as user-call-form's CHANGE_KIND does.
        if (easy) out.push({ key: 'easy', icon: 'ph-lightning', label: 'Easy', tone: 'border-0 bg-success/30 text-success-content',
                             tip: 'Firm, reversible, small, and waiting on nothing.' });
        if (c.size) out.push({ key: 'size', icon: 'ph-t-shirt', label: c.size, tone: 'badge-ghost',
                               tip: 'Size ' + c.size + ', ' + (this.SIZES[c.size] || '') + ': the work the recommended answer sets off.' });
        if (!easy && c.confidence === 'firm') out.push({ key: 'conf', icon: 'ph-seal-check', label: 'Firm', tone: 'badge-ghost',
          tip: 'The filing session would act on its recommendation unasked if it could.' });
        // The cautions take the same tinted fill and dark ink: the soft
        // warning badge drew them so pale they read as disabled (owner,
        // 2026-10-18, of a card whose "Waits on" chip went unread).
        const caution = 'border-0 bg-warning/30 text-warning-content';
        if (c.confidence === 'lean') out.push({ key: 'conf', icon: 'ph-scales', label: 'Lean', tone: caution,
          tip: 'Another option has a real case.' });
        if (c.reversible === false) out.push({ key: 'oneway', icon: 'ph-lock-simple', label: 'One-way', tone: caution,
          tip: 'The answer cannot be cheaply undone.' });
        // Waiting on one open call, the chip opens that call, the one to
        // answer first.
        const first = u.length === 1 && this.depKind(u[0].ref) === 'call' && this.calls.some((x) => x.id === u[0].ref) ? u[0].ref : '';
        if (deps.length) out.push(u.length
          ? { key: 'deps', icon: 'ph-hourglass-medium', label: u.length === 1 ? 'Waits on ' + u[0].label : 'Waits on ' + u.length,
              tone: caution, tip: this.depsTip(c) + (first ? ' Tap to open it.' : ''), go: first }
          : { key: 'deps', icon: 'ph-check', label: deps.length === 1 ? deps[0].label + ' met' : 'All ' + deps.length + ' met',
              tone: 'badge-ghost', tip: this.depsTip(c) });
        return out;
      },
      get answeredCalls() { return this.calls.filter((c) => !c.open && this.inKindScope(c) && this.inSession(c) && !window.__app?.isRepoHidden?.(this.repoOfCall(c))).slice(0, 8); },
      // NOTHING SILENTLY ABSENT (web-tools #870, thread 8). A file's entry
      // also lists the proposals Dictate cannot stage on it and a person still
      // could (UserCalls pendingEdits, `unstaged`), so the file is listed
      // while it has either, muted and after the files with work when it has
      // only those. A proposal whose text or file is gone is moot (`moot`): it
      // takes no row, and one line under the list counts it. The tab's count
      // stays what Dictate would stage.
      get files() {
        return [...(this.pending?.values() || [])].filter((f) => f.staged || f.unstaged?.length)
          .map((f) => { const i = f.file.indexOf(':'); return { ...f, repo: f.file.slice(0, i), path: f.file.slice(i + 1) }; });
      },
      // One kind's files: each file's proposals of that kind, staged and not,
      // and the files that have any.
      filesOf(k) {
        return this.files.map((f) => {
          const items = f.items.filter((it) => it.kind === k), unstaged = (f.unstaged || []).filter((u) => u.kind === k);
          return { ...f, items, staged: items.length, unstaged };
        }).filter((f) => f.staged || f.unstaged.length);
      },
      // By repository, the repository with most waiting first, and within it
      // the file with most; what cannot be staged orders only what ties.
      groupsOf(k) {
        const by = new Map();
        for (const f of this.filesOf(k)) {
          if (!by.has(f.repo)) by.set(f.repo, { repo: f.repo, staged: 0, stagedFiles: 0, unstaged: 0, files: [] });
          const g = by.get(f.repo);
          g.staged += f.staged; g.stagedFiles += f.staged ? 1 : 0; g.unstaged += f.unstaged.length; g.files.push(f);
        }
        const u = (x) => (Array.isArray(x.unstaged) ? x.unstaged.length : x.unstaged);
        const most = (a, b) => b.staged - a.staged || u(b) - u(a);
        for (const g of by.values()) g.files.sort((a, b) => most(a, b) || a.path.localeCompare(b.path));
        return [...by.values()].sort((a, b) => most(a, b) || a.repo.localeCompare(b.repo));
      },
      // Why Dictate cannot stage a proposal (mdVariants.unstaged): a label for
      // its chip and a line for the chip's tip.
      REASONS: {
        spans: ['across paragraphs', 'Its old text runs across paragraphs, and Dictate stages one paragraph at a time.'],
        inside: ['part of a paragraph', 'Its old text is part of a longer paragraph, and Dictate stages whole paragraphs.'],
        gone: ['text gone', 'The file holds neither its old text nor the proposed text.'],
        file: ['file gone', 'The file is no longer on main.'],
        behind: ['behind another', 'Another proposal on the same paragraph is staged first.'],
        unpaired: ['no variant', 'No variant in the collection holds this pair.'],
      },
      // Proposals counted by reason, the most first.
      tally(us) {
        const n = {};
        for (const u of us || []) n[u.reason] = (n[u.reason] || 0) + 1;
        return Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .map(([reason, k]) => ({ reason, n: k, label: this.REASONS[reason]?.[0] || reason, tip: this.REASONS[reason]?.[1] || '' }));
      },
      reasonsOf(f) { return this.tally(f?.unstaged); },
      unstagedTip(f) {
        const xs = this.reasonsOf(f);
        return xs.length ? 'Dictate cannot stage ' + f.unstaged.length + ': ' + xs.map((x) => x.n + ' ' + x.label).join(', ') + '.' : '';
      },
      // One kind's moot proposals, across every file the collection names.
      mootOf(k) { return [...(this.pending?.values() || [])].flatMap((f) => (f.moot || []).filter((u) => u.kind === k)); },
      mootLine(k) { const n = this.mootOf(k).length; return n + (n === 1 ? ' proposal whose text is gone' : ' proposals whose text is gone'); },
      mootTip(k) { return this.tally(this.mootOf(k)).map((x) => x.n + ' ' + x.label).join(', ') + '.'; },
      count(k) { return this.filesOf(k).reduce((t, f) => t + f.staged, 0); },
      // The tab row: a count once its queue has been read, a spinner before.
      get tabs() {
        const none = this.loadingCalls && !this.calls.length;
        if (DOCS) return [{ key: 'docs', label: 'Held', icon: 'ph-pause-circle', n: none ? null : this.atLeast(this.heldDocs) }];
        return this.kindTabs;
      },
      get kindTabs() {
        const none = this.loadingCalls && !this.calls.length;
        const pill = (key, label, icon) => ({ key, label, icon, n: none ? null : this.atLeast(this.callsOf(key, this.waitingCalls).length) });
        const has = (key) => this.tab === key || this.callsOf(key, this.waitingCalls).length > 0;
        return [pill('you', 'All', ''), pill('decision', 'Decisions', 'ph-scales'), pill('merge', 'Merges', 'ph-git-merge'),
          ...(has('other') ? [pill('other', 'Other', 'ph-dots-three-circle')] : []),
          ...(this.tab === 'comment' || this.calls.some((c) => c.consultation) ? [pill('comment', 'For comment', 'ph-chats')] : [])];
      },
      // Open documentation calls naming a branch: the rows the Docs tab lists.
      get heldDocs() { return this.openCalls.filter((c) => c.kind === 'documentation' && /@[^:]+:/.test(c.file || '')).length; },
      get summary() {
        const n = this.waitingCalls.length, parts = [n + (n === 1 ? ' call' : ' calls')];
        if (this.pending) parts.push(this.count('edit') + ' edits', this.count('tighten') + ' tightenings');
        return parts.join(' · ');
      },
      get emptyLine() {
        if (PROPS) return this.loadingCalls ? 'Reading the held documents' : this.callsErr ? 'Not every held document could be read.' : 'No documentation is held.';
        if (DOCS) return this.docTotal == null && window.TOKEN ? 'Reading the documents' : '';
        if (this.tab !== 'edit' && this.tab !== 'tighten') return this.loadingCalls ? 'Reading user calls' : this.callsErr ? 'Not every user call could be read.' : 'No user call is open.';
        if (this.loadingPending) return 'Reading the Text collection';
        return this.tab === 'edit' ? 'No edit is proposed.' : 'No tightening is proposed.';
      },

      // The head row's action: a documentation call opens its call page and
      // a file opens Dictate, which is where they are answered; any other call is
      // answered here, so its call page is only a way out, to the materials
      // rendered.
      actionHref(r) { return !r ? '#' : r.kind === 'call' ? this.href(r.c) : this.dictate(r.f, r.k); },
      // The session that filed a call, in Claude Code, when the index has it.
      agentHref(r) {
        const id = r && r.kind === 'call' ? this.agents[r.c.session] : '';
        return id ? 'https://claude.ai/code/' + id : '';
      },
      // The store's short-id index: each row leads with the short id, and its
      // fourth field is the claude.ai session id (repo-sessions-cache.js,
      // buildMenuIndex). Read once; a call it does not name gets no mark.
      async loadAgents() {
        try {
          const g = new window.GH({ token: window.TOKEN, repo: this.store, ref: 'main' });
          const m = JSON.parse((await g.get('state/session-menu.json')).text);
          const out = {}, asks = {}, idx = {};
          for (const row of [...(m.recent || []), ...Object.values(m.branches || {})]) {
            if (Array.isArray(row) && row[0] && /^session_/.test(row[3] || '') && !out[row[0]]) { out[row[0]] = row[3]; asks[row[0]] = row[2] || ''; }
            if (Array.isArray(row) && row[0] && !idx[row[0]]) idx[row[0]] = { ask: row[2] || '', agent: /^session_/.test(row[3] || '') ? row[3] : '' };
          }
          this.agents = out; this.asks = asks; this.sessIdx = idx;
        } catch { /* no index, no marks */ }
      },

      // ── Answering in place ──────────────────────────────────────────────
      // The call page's helpers (prFacts, postAnswer, linkOf), loaded once.
      async helpers() {
        if (!window.UserCallForm) await window.gh?.load?.('alpineComponents/user-call-form.js');
        if (window.UserCallForm && !this.ucf) this.ucf = window.UserCallForm;
        return window.UserCallForm;
      },
      // THE HEADER'S FACTS ARE READ, NOT CLAIMED. For a call naming a PR:
      // its state, CI as the check runs on its head commit report it, and
      // GitHub's own mergeable_state, read from the API. GitHub works out
      // mergeability lazily: the first read of a PR it has not checked lately
      // answers `unknown` and starts the check, so an unknown is read once
      // more, past the cache, a few seconds on. What the session wrote
      // when it filed the call (what ships, what is loose) is its claim at
      // filing and is not re-verified: the moved count is what says it may
      // be stale.
      async readFacts(c, fresh = false) {
        const H = await this.helpers().catch(() => null), p = H?.prOf(c?.pr);
        if (!p) return;
        const opt = fresh ? window.GH.FRESH : {}, g = new window.GH({ token: window.TOKEN, repo: p.slug });
        try {
          const pr = await g.req('pulls/' + p.n, opt);
          let ci = '';
          try {
            const runs = (await g.req('commits/' + pr.head.sha + '/check-runs', opt))?.check_runs || [];
            const bad = runs.filter((r) => ['failure', 'timed_out', 'cancelled'].includes(r.conclusion)).length;
            const going = runs.filter((r) => r.status !== 'completed').length;
            ci = !runs.length ? 'no checks' : bad ? bad + ' failing' : going ? 'running' : 'passing';
          } catch { ci = ''; }
          this.facts[c.id] = { state: pr.merged_at ? 'merged' : pr.state === 'closed' ? 'closed' : pr.draft ? 'draft' : 'open',
                               ci, mergeable: pr.mergeable_state || '', files: pr.changed_files, add: pr.additions, del: pr.deletions,
                               repo: p.slug, branch: pr.head?.ref || '', branchRepo: pr.head?.repo?.full_name || p.slug,
                               at: new Date().toISOString() };
          if (!fresh && pr.mergeable_state === 'unknown' && pr.state === 'open') setTimeout(() => this.readFacts(c, true), this.RECHECK_MS);
        } catch { this.facts[c.id] = { state: '', at: new Date().toISOString() }; }
        this.syncCount();
      },
      loadFacts(c) { if (c?.pr && !this.facts[c.id]) return this.readFacts(c); },
      // The PR's branch, opened in Activity's branch takeover: its guide,
      // verdict, files and the views it changes, where a merge is looked over.
      // Known once the PR is read; a fork's branch is outside the estate, so
      // only a branch of the PR's own repo gets the button.
      branchOf(c) {
        const f = this.facts[c?.id];
        return f?.branch && f.branchRepo === f.repo ? { repo: f.repo, name: f.branch } : null;
      },
      // From the deck, close it first and go once its history entry is
      // unwound, or the Back it pops would land after the new address.
      openBranch(c) {
        const b = this.branchOf(c);
        if (!b) return;
        if (this._deck) { this._afterDeck = () => this.openBranch(c); this._deck.close(); return; }
        const S = window.__app;
        if (S?.openBranchSpec) S.openBranchSpec(b.repo, b.name);
        else location.href = '?view=branches&item=' + encodeURIComponent(b.repo + '@' + b.name);
      },
      // The answers a call offers in the footer: Merge for a merge call (a
      // message instead rides the note button), every option for an older
      // decision, the recommended one first, and Take and Adjust for a
      // decision filed without options (user-call.py). Adjust opens its form
      // over the row, since it needs a note and what happens next; every
      // other answer takes two taps, the second on Confirm.
      answersOf(c) {
        if (!c?.open || c.purpose === 'consultation' || c.kind === 'documentation') return [];
        if (c.kind === 'merge') return this.prDone(c) ? [] : ['Merge'];
        const os = this.optsOf(c), rec = c.recommend;
        if (!os.length) return rec ? ['Take', 'Adjust'] : [];
        return os.includes(rec) ? [rec, ...os.filter((o) => o !== rec)] : os;
      },
      isAdjust(c, o) { return o === 'Adjust' && !this.optsOf(c).length; },
      thenOf(c) { return this.adjThen[c.id] || 'go'; },
      answerLabel(c, o) {
        const take = o === 'Take' && !this.optsOf(c).length;
        return this.isArmed(c, o) ? 'Confirm' + (take ? ': ' + c.recommend : '') : take ? 'Take: ' + c.recommend : o;
      },
      // Lettered options are read by the inquiry records' kit; `briefs` turns
      // true once it is in, so what was drawn before it is drawn again.
      async readBriefs() {
        try { if (!window.InquiryRecords) await window.gh?.load?.('kits/inquiry-records.js'); } catch {}
        this.briefs = !!window.InquiryRecords;
      },
      // The brief as { stem, options, after, rec }: its lettered options and
      // the letter the recommendation opens on or gives in parentheses.
      briefOf(c) {
        // A brief the reader would lose words of (a Route, which the kit takes
        // out) stands as written.
        const q = this.briefs && window.InquiryRecords?.questionParts?.(c?.brief || '');
        const p = q && q.options.length && !q.route ? q : { stem: c?.brief || '', options: [], after: '' };
        const m = /^([A-J])(?=[,:.;]|$)|\(([A-J])\)/.exec(c?.recommend || ''), key = m && (m[1] || m[2]);
        return { ...p, rec: p.options.some((o) => o.key === key) ? key : '' };
      },
      armKey(c, o) { return c.id + '\n' + o; },
      isArmed(c, o) { return this.armed === this.armKey(c, o); },
      tapAnswer(c, o) {
        if (this.sending[c.id]) return;
        if (this.isAdjust(c, o)) {
          this.adjOpen[c.id] = !this.adjOpen[c.id]; this.noteOpen[c.id] = false; this.armed = '';
          this.helpers().catch(() => {});
          return;
        }
        const k = this.armKey(c, o);
        if (this.armed !== k) {
          this.armed = k; clearTimeout(this._armT);
          this._armT = setTimeout(() => { if (this.armed === k) this.armed = ''; }, 4000);
          return;
        }
        this.armed = ''; clearTimeout(this._armT);
        this.answer(c, o, this.notes[c.id] || '');
      },
      answerClass(c, o) {
        if (this.isArmed(c, o)) return 'btn-success';
        return o === 'Merge' || (o === 'Take' && !this.adjOpen[c.id]) || o === c.recommend ? 'btn-primary' : 'btn-ghost border-base-300';
      },
      boardOf(c) { return window.UserCalls?.boardHref?.(c) || ''; },
      answerTip(c, o) {
        return o === 'Take' ? 'Take the recommendation: ' + (c.recommend || '')
          : this.isAdjust(c, o) ? 'Say what should change' : o === 'Merge' ? 'Merge the pull request' : o === c.recommend ? 'The recommended answer' : '';
      },
      answerIcon(c, o) {
        if (this.isArmed(c, o)) return 'ph-check-circle';
        // The recommended answer leads the row and carries no mark: a star is
        // Gemini's, on the check button, and a thumb is a vote.
        return o === 'Merge' ? 'ph-git-merge' : this.isAdjust(c, o) ? 'ph-pencil-simple' : '';
      },
      // An answer given here, on the call as it is listed now: a read may have
      // put another object in its place since the card was drawn.
      answered(c, entry) {
        const x = this.calls.find((k) => k.id === c.id) || c;
        x.answers = [...(x.answers || []), entry]; x.open = false;
        this.syncCount();
      },
      // One answer line beside the call, commented on its PR first when it
      // names one, in the call page's words. The call leaves the open list.
      async answer(c, opt, note = '', then = '') {
        if (!opt || c.purpose === 'consultation' || this.sending[c.id]) return;
        this.sending[c.id] = opt; this.sendErr[c.id] = '';
        try {
          if (!window.TOKEN) throw new Error('no GitHub token in this browser');
          const H = await this.helpers();
          if (!H) throw new Error('the call page\'s helpers did not load');
          // A call shown as this device last read it may have closed since.
          if (this.asOfs.calls) {
            await this.reading;
            if (!this.calls.find((x) => x.id === c.id)?.open) throw new Error('it is no longer open');
          }
          note = String(note || '').trim();
          const adj = this.isAdjust(c, opt);
          if (adj && !note) throw new Error('say what should change');
          const entry = { answer: opt, ...(adj ? { then } : {}), note, at: new Date().toISOString() };
          const body = '**User call: ' + c.question + '**\n\nAnswer: **' + opt + '**'
            + (adj ? then === 'go' ? ', then **go**: make the change and carry on' : ', then **come back**: draft the change and file a new call before acting'
              : opt === 'Take' ? ', the recommendation: ' + c.recommend : '')
            + (note ? '\n\n> ' + note : '') + '\n\n_' + (c.id || '') + ', sent from the Waiting view._';
          const pr = H.prOf(c.pr);
          await H.postAnswer({ repo: c._repo, ref: c._ref || 'main', path: c._path.replace(/\.json$/, '.answers.jsonl'),
                               entry, pr, comment: pr ? body : '' });
          this.noteOpen[c.id] = false; this.adjOpen[c.id] = false; this.adjText[c.id] = ''; this.notes[c.id] = '';
          this.answered(c, entry);
        } catch (e) { this.sendErr[c.id] = 'Not sent: ' + (e?.message || e); }
        this.sending[c.id] = false;
      },
      // WHAT MOVED SINCE THE CALL WAS FILED, read from GitHub rather than asked
      // of anyone, and kept as counts the header draws: on the call's own PR,
      // commits, comments and reviews dated after the call; of the other PRs
      // it names, those closed or merged after it, by their own timestamps,
      // and how many stand open; of the files it names, how many were
      // committed to since. A PR already merged when the call was filed is not
      // news and is not counted. Read once per load; a reload reads it again.
      async loadSince(c) {
        if (!c || c.kind === 'documentation' || this.since[c.id]) return;
        this.since[c.id] = { busy: true };
        const opt = {};
        const t0 = Date.parse(c.created) || 0, after = (d) => (Date.parse(d || '') || 0) > t0;
        const out = { commits: 0, comments: 0, reviews: 0, shut: 0, open: 0, known: 0, files: 0, changed: 0, err: '' };
        try {
          const H = await this.helpers();
          const gh = (slug) => new window.GH({ token: window.TOKEN, repo: slug });
          if (c.pr && H?.prOf(c.pr)) {
            const p = H.prOf(c.pr), g = gh(p.slug);
            const [commits, comments, reviews] = await Promise.all([
              g.req('pulls/' + p.n + '/commits?per_page=100', opt).catch(() => []),
              g.req('issues/' + p.n + '/comments?per_page=100&since=' + encodeURIComponent(c.created || ''), opt).catch(() => []),
              g.req('pulls/' + p.n + '/reviews?per_page=100', opt).catch(() => []),
            ]);
            out.commits = (commits || []).filter((x) => after(x.commit?.committer?.date)).length;
            out.comments = (comments || []).filter((x) => after(x.created_at)).length;
            out.reviews = (reviews || []).filter((x) => after(x.submitted_at)).length;
          }
          const mats = c.materials || [];
          const prs = [...new Set(mats.filter((l) => l.kind === 'pr' && l.ref !== c.pr).map((l) => l.ref))];
          if (prs.length && H) {
            const got = (await Promise.all(prs.map(async (ref) => {
              const p = H.prOf(ref);
              return p ? gh(p.slug).req('pulls/' + p.n, opt).catch(() => null) : null;
            }))).filter(Boolean);
            out.known = got.length;
            out.open = got.filter((x) => x.state === 'open').length;
            out.shut = got.filter((x) => x.state !== 'open' && after(x.merged_at || x.closed_at)).length;
          }
          const files = mats.filter((l) => l.kind === 'file').map((l) => window.RepoAddress.parse(l.ref)).filter((a) => a && a.ref);
          if (files.length) {
            const hit = await Promise.all(files.map(({ repo: slug, ref, path }) =>
              gh(slug).req('commits?sha=' + encodeURIComponent(ref) + '&path=' + encodeURIComponent(path)
                + '&since=' + encodeURIComponent(c.created || '') + '&per_page=1', opt).then((x) => (x || []).length > 0, () => false)));
            out.files = files.length;
            out.changed = hit.filter(Boolean).length;
          }
        } catch (e) { out.err = String(e?.message || e); }
        this.since[c.id] = { ...out, busy: false, at: new Date().toISOString() };
      },
      movedCount(c) { const s = this.since[c?.id]; return s ? s.commits + s.comments + s.reviews + s.shut + s.changed : 0; },
      // The same counts as a sentence, for the moved badge's tip.
      sinceLine(c) {
        const s = this.since[c.id];
        if (!s || !s.at) return 'Checking what changed since it was filed';
        if (s.err) return 'Could not check what changed: ' + s.err;
        const n = (k, w) => k + ' ' + w + (k === 1 ? '' : 's');
        const of = (k, verb1, verbN) => (k === s.known ? (s.known === 1 ? 'its PR ' + verb1 : 'its ' + s.known + ' PRs ' + verbN)
                                                       : k + ' of its ' + s.known + ' PRs ' + (k === 1 ? verb1 : verbN));
        const parts = [];
        const moved = [s.commits && n(s.commits, 'commit'), s.comments && n(s.comments, 'comment'), s.reviews && n(s.reviews, 'review')].filter(Boolean);
        if (moved.length) parts.push(moved.join(', ') + ' on ' + this.prLabel(c));
        if (s.shut) parts.push(of(s.shut, 'was closed or merged', 'were closed or merged'));
        if (s.changed) parts.push(s.changed + ' of ' + n(s.files, 'file') + ' changed');
        const standing = s.open ? of(s.open, 'is still open', 'are still open') : '';
        const age = this.ago(c.created), cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
        return parts.length ? 'Since it was filed ' + age + ': ' + parts.join('; ') + '.' + (standing ? ' ' + cap(standing) + '.' : '')
                            : 'Nothing has moved since it was filed ' + age + (standing ? '; ' + standing : '') + '.';
      },
      // Which rows carry a status in the header: a call answered here.
      hasStatus(r) { return !!r && r.kind === 'call' && r.c.kind !== 'documentation'; },
      prNum(c) { return (/#(\d+)$/.exec(String(c?.pr || '')) || [])[1] || ''; },
      prTip(c) { const l = this.factsLine(c); return this.prLabel(c) + (l ? ': ' + l : ''); },
      // A PR with no checks at all draws nothing: a grey mark there read as a
      // control to tap, and said nothing the owner could act on.
      ciIcon(c) {
        const ci = this.facts[c?.id]?.ci || '';
        return !ci || ci === 'no checks' ? '' : ci === 'passing' ? 'ph-check-circle' : ci === 'running' ? 'ph-circle-notch' : 'ph-x-circle';
      },
      ciTone(c) {
        const ci = this.facts[c?.id]?.ci || '';
        return ci === 'passing' ? 'text-success' : ci === 'running' ? 'text-warning animate-spin' : 'text-error';
      },
      ciTip(c) {
        const ci = this.facts[c?.id]?.ci || '';
        return 'CI ' + ci + ' on the PR\'s latest commit.' + (/failing/.test(ci) && c.kind === 'merge' ? ' Merge has the session fix it first.' : '');
      },
      // GitHub's mergeable_state, said plainly, and on a merge call what Merge
      // does about it: nothing here asks the owner to act, since answering
      // Merge sends the session to bring the branch up to date and fix what
      // blocks it first. A decision's PR is a material, so its tip stops at
      // the state.
      MERGEABLE: {
        clean: ['ph-git-merge', 'text-success', 'Merges cleanly.'],
        dirty: ['ph-warning-circle', 'text-error', 'Conflicts with main.', 'Merge has the session resolve them first.'],
        blocked: ['ph-lock-simple', 'text-warning', 'Blocked by a required review or check.'],
        unstable: ['ph-git-merge', 'text-warning', 'Mergeable, but a check is failing.', 'Merge has the session fix it first.'],
        behind: ['ph-git-merge', 'text-base-content/60', 'Behind main, and mergeable.'],
        draft: ['ph-pencil-simple-line', 'text-warning', 'A draft.', 'Merge has the session mark it ready.'],
        has_hooks: ['ph-git-merge', 'text-success', 'Mergeable.'],
        unknown: ['ph-circle-dashed', 'text-base-content/40', 'GitHub has not worked out yet whether it merges cleanly.'],
      },
      prDone(c) {
        const st = this.facts[c?.id]?.state;
        return st === 'merged' ? 'Already merged on GitHub.' : st === 'closed' ? 'Closed on GitHub without merging.' : '';
      },
      mergeIcon(c) { const f = this.facts[c?.id]; return f && f.state === 'open' || f?.state === 'draft' ? (this.MERGEABLE[f.mergeable] || [''])[0] : ''; },
      mergeTone(c) { return (this.MERGEABLE[this.facts[c?.id]?.mergeable] || [, ''])[1]; },
      mergeTip(c) {
        const m = this.MERGEABLE[this.facts[c?.id]?.mergeable];
        return !m ? '' : m[2] + (m[3] && c.kind === 'merge' ? ' ' + m[3] : '');
      },
      // The other PRs a call names, as a count that stands open, shown once
      // any is open or any closed since filing; an already-closed reference
      // is not a status.
      prsLine(c) { const s = this.since[c?.id]; return s && s.known && (s.open || s.shut) ? (s.open === s.known ? '' : s.open + ' of ') + s.known + (s.known === 1 ? ' PR open' : ' PRs open') : ''; },
      prsTip(c) {
        const s = this.since[c?.id];
        return !s ? '' : 'Of the PRs this call names, ' + s.open + ' of ' + s.known + ' open' + (s.shut ? '; ' + s.shut + ' closed or merged since it was filed' : '');
      },
      optsOf(c) { return (c?.options || []).map((o) => typeof o === 'string' ? o : o?.label).filter(Boolean); },
      // The materials as the call page links them, once its helpers are
      // here (until then a plain address), less what the card already shows:
      // the call's own PR, drawn as a chip on a merge, and a shipped line's
      // proof, drawn beside its line.
      matsOf(c) {
        const shown = (c?.shipped || []).map((x) => x && typeof x === 'object' ? x.proof : null).filter(Boolean);
        return (c?.materials || [])
          .filter((l) => !(c.kind === 'merge' && l.kind === 'pr' && l.ref === c.pr))
          .filter((l) => !shown.some((p) => p.kind === l.kind && p.ref === l.ref))
          .map((l) => ({ ...this.linkOf(l), note: l.note || '' }));
      },
      linkOf(l) {
        if (this.ucf) return this.ucf.linkOf(l);
        return { href: l?.kind === 'pr' ? this.prUrl(l.ref) : l?.ref || '#', label: l?.label || l?.ref || '', icon: 'ph-link' };
      },
      proofOf(x) { const p = x && typeof x === 'object' ? x.proof : null; return p ? this.linkOf(p) : null; },
      shipText(x) { return typeof x === 'string' ? x : x?.text || x?.new || x?.old || ''; },
      changeOf(x) {
        return ({
          added: { icon: 'ph-plus', tone: 'bg-success/30 text-success-content', label: 'Added' },
          changed: { icon: 'ph-swap', tone: 'bg-primary/10 text-primary', label: 'Changed' },
          fixed: { icon: 'ph-wrench', tone: 'bg-warning/40 text-warning-content', label: 'Fixed' },
          removed: { icon: 'ph-minus', tone: 'bg-error/20 text-error', label: 'Removed' },
          recorded: { icon: 'ph-bookmark-simple', tone: 'bg-secondary/10 text-secondary', label: 'Recorded' },
        })[x?.kind] || { icon: 'ph-check', tone: 'bg-success/30 text-success-content', label: 'Shipped' };
      },
      prLabel(c) { const m = /^[\w.-]+\/([\w.-]+)#(\d+)$/.exec(String(c?.pr || '')); return m ? m[1] + ' #' + m[2] : String(c?.pr || ''); },
      prTone(c) {
        return ({ draft: 'border-warning/60 bg-warning/20', open: 'border-success/60 bg-success/20',
                  merged: 'border-secondary/60 bg-secondary/20', closed: 'border-error/60 bg-error/20' })[this.facts[c.id]?.state] || 'border-base-300';
      },
      // The PR in one line: its state, CI on its head, and its size.
      factsLine(c) {
        const f = this.facts[c.id];
        if (!f) return 'reading the PR';
        if (!f.state) return '';
        const size = f.files != null ? f.files + (f.files === 1 ? ' file' : ' files') + ' · +' + (f.add || 0) + ' −' + (f.del || 0) : '';
        return [f.state, f.ci ? 'CI ' + f.ci : '', f.mergeable === 'clean' ? 'merges cleanly' : '', size].filter(Boolean).join(' · ');
      },
      href(c) { return U()?.href(c) || '#'; },
      sessionHref(c) { const h = U()?.sessionHref(c) || ''; return h ? h + '&pane=calls' : ''; },
      // In the app, the session that filed the call opens in Sessions on its
      // Calls tab, where the call sits with the session's other calls; from
      // the deck, once the deck has closed.
      openSessionCalls(c) {
        if (!c?.session) return;
        if (this._deck) { this._afterDeck = () => this.openSessionCalls(c); this._deck.close(); return; }
        document.dispatchEvent(new CustomEvent('web-tools:open-session', { detail: { id: c.session, pane: 'calls' } }));
      },
      dictate(f, k) { return U()?.dictateHref({ file: f.file, proposed: k || true }) || '#'; },
      fileOf(c) { return U()?.fileKey(c.file) || c.file || ''; },
      // owner/repo:path, said as the repo's name and the path.
      shortFile(c) { const f = this.fileOf(c), i = f.indexOf(':'); return i < 0 ? f : f.slice(0, i).split('/').pop() + '/' + f.slice(i + 1); },
      fileGh(c) { const f = this.fileOf(c), i = f.indexOf(':'); return i < 0 ? '#' : window.RepoAddress.github.blob(f.slice(0, i), 'main', f.slice(i + 1)); },
      kindIcon(c) { return c.purpose === 'consultation' ? 'ph-chats' : { documentation: 'ph-pencil-line', merge: 'ph-git-merge' }[c.kind] || 'ph-scales'; },
      // A list row's second line: the recommendation, or the answer once
      // there is one, and what has happened since. Who filed it is the age's
      // tip, and the card's Claude mark opens that session.
      rowLine(c) {
        const b = this.briefOf(c), said = b.options.find((o) => o.key === b.rec)?.text;
        const rec = c.kind !== 'merge' && c.recommend ? c.recommend + (said ? ': ' + said : '') : '';
        const done = this.settled(c) ? (this.facts[c.id].state === 'merged' ? 'Merged on GitHub' : 'Closed on GitHub') : '';
        const weighed = this.votesOf(c).map((x) => this.whoOf(x.author) + ' ' + this.VOTE[x.vote][1] + ' ' + this.ago(x.at));
        return [c.open ? rec : 'Answered: ' + this.lastAnswer(c), done, ...weighed].filter(Boolean).join(' · ');
      },
      // The line as drawn: a mark tells a recommendation from an answer.
      rowHtml(c) {
        const line = esc(this.rowLine(c));
        return c.open && c.recommend && c.kind !== 'merge'
          ? `<i class="ph ph-lightbulb mr-1 align-[-0.1em] text-base text-amber-600" role="img" aria-label="Recommended" data-title-tip="Recommended"></i>${line}` : line;
      },
      // A call's second line: the kind, what it holds, and its age.
      // The row's second line: filing provenance and the recommendation,
      // then its age. Ownership comes from the inquiry or canonical program
      // above, never from the identity of the filing session.
      callLine(c) {
        const n = (c.edits || []).length;
        const who = c.session ? 'Filed by session ' + c.session : '';
        const rec = c.kind !== 'merge' && c.kind !== 'documentation' && c.recommend ? 'recommends ' + c.recommend : '';
        const head = [who, rec].filter(Boolean).join(' ');
        const done = this.settled(c) ? (this.facts[c.id].state === 'merged' ? 'merged on GitHub' : 'closed on GitHub') : '';
        const weighed = this.votesOf(c).map((x) => this.whoOf(x.author) + ' ' + this.VOTE[x.vote][1] + ' ' + this.ago(x.at));
        return [c.consultation ? 'RfC' : '', head, done, c.kind === 'documentation' && n ? n + (n === 1 ? ' edit' : ' edits') : '', this.ago(c.created), ...weighed]
          .filter(Boolean).join(' · ');
      },
      // The line's tip: which session filed the call, by its first ask.
      whoTip(c) {
        if (!c?.session) return '';
        const ask = String(this.asks[c.session] || '').trim();
        return 'Filed by session ' + c.session + (ask ? ': "' + ask + '"' : '');
      },
      // A file's second line: its repository, how many of the tab's kind
      // Dictate would stage, and how many it cannot.
      fileLine(f, k) {
        const n = f.staged, u = f.unstaged?.length || 0, noun = k === 'tighten' ? 'tightening' : 'edit';
        return [f.repo.split('/').pop(), n || !u ? n + ' ' + noun + (n === 1 ? '' : 's') : '', u ? u + ' cannot be staged' : '']
          .filter(Boolean).join(' · ');
      },
      prUrl(pr) {
        const m = /^([\w.-]+\/[\w.-]+)#(\d+)$/.exec(String(pr || ''));
        return m ? window.RepoAddress.github.pull(m[1], m[2]) : '#';
      },
      // What proposed an edit, said short: a pull request as repo#n, a run by
      // its folder, anything else by its last path segment.
      basisLabel(b) {
        const s = String(b || '');
        const pr = /github\.com\/[\w.-]+\/([\w.-]+)\/pull\/(\d+)/.exec(s);
        if (pr) return pr[1] + '#' + pr[2];
        const run = /\/runs\/([^/]+)\//.exec(s);
        if (run) return run[1];
        return s.replace(/\/+$/, '').split('/').pop() || s;
      },
      lastOf(c) { const as = c.answers || []; return as[as.length - 1] || null; },
      lastAnswer(c) { const a = this.lastOf(c); return a ? a.answer : (c.status === 'closed' ? 'closed' : ''); },
      lastNote(c) { return this.lastOf(c)?.note || ''; },
      answerBy(c) { const a = this.lastOf(c); return a ? [a.by, this.ago(a.at)].filter(Boolean).join(' · ') : ''; },
      // A documentation answer's decision on edit i, as Dictate recorded it.
      decisionOf(c, i) { return (this.lastOf(c)?.decisions || []).find((d) => d.edit === i + 1)?.decision || ''; },
      decisionTone(d) { return { confirmed: 'badge-success', amended: 'badge-info', discarded: 'badge-error badge-outline' }[d] || 'badge-ghost'; },
      ago(at) { return window.GH?.ago?.(at) || ''; },
    };
  });
});
