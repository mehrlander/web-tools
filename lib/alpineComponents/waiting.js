document.addEventListener('alpine:init', function() {
  // <agent-prompts from lib/kits/agent-prompts-strings.csv>
  const wording = (key, blanks) => ({
    call_adjust_go: "then **go**: make the change and carry on",
    call_adjust_return: "then **come back**: draft the change and file a new call before acting",
  })[key].replace(/\{(\w+)\}/g, (_, name) => blanks[name]);
  // </agent-prompts>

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
      ? { view: 'props', call: 'propsCall', group: 'propsGroup', session: 'propsSession', role: 'propsRole', tab: '', ev: 'web-tools:props-' }
      : DOCS
      ? { view: 'docs', call: 'docsCall', group: 'docsGroup', session: '', tab: '', ev: 'web-tools:docs-' }
      : { view: 'calls', call: 'waitingCall', group: 'waitingGroup', session: 'waitingSession', tab: 'waitingTab', ev: 'web-tools:waiting-' };
    // Every read here is a job (gh-boot.js, the job ledger), named for the mount.
    // One started and not awaited is a job of its own.
    const asJob = (what, fn, cause = 'arrival') => window.GH.job((PROPS ? 'Props: ' : DOCS ? 'Context: ' : 'Calls: ') + what, cause, fn);
    const WHERE = 'alpineComponents/waiting.js';
    // WHAT WAITS ON THE OWNER, in one place. A tab a kind of call, a list, and
    // a strip of cards, one per row the list shows: a swipe moves to the next
    // row's card and the list's selection follows it, and a pick in the list
    // moves the strip. At @3xl the two sit side by side instead of stacked. The
    // expander draws the same cards (CARD) in the deck takeover, and back
    // closes it onto the list with the selection where the swipe left it. A
    // card mounts when the strip comes within one card of it and then stays
    // mounted, so swiping back is instant.
    //
    // A CALL IS ANSWERED WHERE IT IS READ:
    //
    //   Header  the call's status, read from GitHub rather than claimed: its
    //           PR in its state's colour, CI on the PR's head commit, GitHub's
    //           mergeable_state, the other PRs it names still open, and a
    //           count of what moved since it was filed. Each says what it
    //           checked in its title-tip, and on a merge call what Merge does
    //           about it. The header holds status and ways out, never an
    //           action, and no refresh: a reload reads it all again, and the
    //           address carries the call in view, so it lands back on it.
    //   Body    what the answer rests on: the brief and the recommendation,
    //           or for a merge what ships, what is loose and what changes on
    //           main, then the materials one link each. These are the filing
    //           session's words at filing time and nothing re-verifies them;
    //           the moved count is what says they may be stale.
    //   Footer  the answers as buttons, each two taps with the second on
    //           Confirm in the same place, because a session acts on the
    //           answer as soon as it is commented on the PR. A message instead
    //           of a merge, a note with a decision, and a question for Gemini
    //           each open from a button of their own, in the footer itself.
    //
    // The answer is written by kits/call-answer.js and then, where the call
    // names a PR, commented there, which wakes the session watching it.
    const U = () => window.UserCalls;
    let programRead = null, noted = { notes: null, F: null, found: [] };
    const esc = (s) => window.esc(s);
    const client = (repo, ref) => new window.GH({ token: window.TOKEN, repo, ref });
    const answerKit = async () => { if (!window.CallAnswer) await window.gh.load('kits/call-answer.js'); return window.CallAnswer; };
    // What an adjustment sets off (user-call.py, `then`).
    const THEN = [
      { k: 'go', label: 'Adjust and go', icon: 'ph-arrow-right', hint: 'The session makes the change and carries on.' },
      { k: 'return', label: 'Come back first', icon: 'ph-arrow-u-up-left', hint: 'The session drafts the change and files a new call to show you before it acts.' },
    ];
    // A click the browser should not answer itself: one that asks for no new tab.
    const plain = (e) => !(e.button > 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey);
    // The mount's own, out of Alpine's reach: three of these can be on a page,
    // and a field no component declares lands on the shell, for all of them.
    let host = null, splits = null, held = false, holdT = 0, deckView = '', deckCall = '', afterDeck = null, gone = false;
    const off = [];
    const on = (target, type, fn) => { target.addEventListener(type, fn); off.push(() => target.removeEventListener(type, fn)); };
    // Another component mounted in a card, its options on a scope of its own.
    const mount = (el, name, options, cls = '') => {
      const w = document.createElement('div');
      w.className = 'min-h-0 flex-1 ' + cls;
      w.setAttribute('x-data', name + '(options)');
      window.Alpine.addScopeToNode(w, { options });
      el.append(w);
      if (el.isConnected) window.Alpine.initTree(w);
    };
    // The file that draws a card, or the card saying why it is not drawn.
    const cardKit = async (el, name, path) => {
      try { if (!window[name]) await window.gh.load(path); return true; }
      catch (e) {
        delete el.dataset.mounted;
        el.innerHTML = '<p class="p-4 text-sm text-error">' + esc('This card could not be drawn: ' + window.GH.why(e)) + '</p>';
        window.__note?.(e, { where: WHERE, why: 'A document\'s card is not drawn' });
        return false;
      }
    };
    // Every row of a list GitHub gives a hundred at a time.
    const all = async (g, path, opt) => {
      const rows = [];
      for (let page = 1; ; page++) {
        const some = await g.req(path + (page > 1 ? '&page=' + page : ''), opt) || [];
        rows.push(...some);
        if (some.length < 100) return rows;
      }
    };
    // WHAT MOVED SINCE THE CALL WAS FILED, read from GitHub rather than asked of
    // anyone: on the call's own PR, the commits, comments and reviews dated
    // after the call; each other PR it names; and each file or task it names,
    // with the commits to it since. What could not be read is null here and
    // named in `unread`. `fresh` reads past the cache; `most` bounds the PRs and
    // the files.
    async function movedSince(c, { fresh = false, most = Infinity } = {}) {
      const A = await answerKit(), opt = fresh ? window.GH.FRESH : {}, unread = [];
      const t0 = Date.parse(c.created) || 0, after = (d) => (Date.parse(d || '') || 0) > t0;
      const read = async (id, ask) => {
        const r = await window.GH.readEach([id], ask, { where: WHERE, what: 'reading' });
        unread.push(...r.unread);
        return r.got[0] ?? null;
      };
      const p = A.prOf(c.pr), g = p && client(p.slug), since = encodeURIComponent(c.created || '');
      const own = (what, path, at) => p && read(what + ' of ' + c.pr, () => all(g, path, opt)).then((rows) => rows?.filter((x) => after(at(x))) ?? null);
      const mats = c.materials || [];
      const prs = [...new Set(mats.filter((l) => l.kind === 'pr' && l.ref !== c.pr).map((l) => l.ref))].slice(0, most);
      const files = mats.filter((l) => l.kind === 'file' || l.kind === 'task').map((l) => window.RepoAddress.parse(l.ref)).filter(Boolean).slice(0, most);
      const [commits, comments, reviews, others, paths] = await Promise.all([
        own('commits', 'pulls/' + p?.n + '/commits?per_page=100', (x) => x.commit?.committer?.date),
        own('comments', 'issues/' + p?.n + '/comments?per_page=100&since=' + since, (x) => x.created_at),
        own('reviews', 'pulls/' + p?.n + '/reviews?per_page=100', (x) => x.submitted_at),
        Promise.all(prs.map(async (ref) => {
          const q = A.prOf(ref);
          return { ref, pr: q && await read(ref, () => client(q.slug).req('pulls/' + q.n, opt)) };
        })),
        Promise.all(files.map(async ({ repo, ref, path }) => ({ repo, path, commits: await read(repo + ':' + path, () => client(repo).req('commits?sha='
          + encodeURIComponent(ref || 'main') + '&path=' + encodeURIComponent(path) + '&since=' + since + '&per_page=5', opt)) }))),
      ]);
      return { after, commits, comments, reviews, prs: others, files: paths, unread };
    }
    // ONE ROW FOR EVERY LIST (owner, 2026-12-25): the Inquiries list's type
    // and rules, so Calls reads at the size of its neighbours. A name, the
    // recommendation under it, then the program and inquiry the call belongs
    // to, less whichever the grouping's heading already says. The kind's mark
    // leaves the Decisions tab, where every row would wear the same one.
    const ROW = `<div class="border-b border-base-200 px-2 py-1.5 hover:bg-base-200/60" data-part="item"
                      :class="[isOn('call:' + c.id) && 'bg-primary/10 hover:bg-primary/10', (settled(c) || !c.open) && 'opacity-60']">
                   <button type="button" @click="pickRow(c.id)" data-waiting-call :data-kind="c.kind" :data-key="'call:' + c.id"
                           class="flex w-full min-w-0 cursor-pointer items-start gap-2.5 text-left" :aria-current="isOn('call:' + c.id) ? 'true' : null">
                     <i x-show="tab !== 'decision'" class="ph mt-0.5 shrink-0 text-lg text-base-content/50" :class="kindIcon(c)" aria-hidden="true"></i>
                     <span class="flex min-w-0 flex-1 flex-col">
                       <span class="flex min-w-0 items-start gap-2">
                         <span class="min-w-0 flex-1 text-base font-medium line-clamp-2" data-part="title" x-text="c.name || c.question"
                               :data-title-tip="c.name ? c.question : ''"></span>
                         <span x-show="c.open && ((c.pr && (!!ciIcon(c) || !!mergeIcon(c))) || easy(c) || unmet(c).length > 0)"
                               class="flex h-6 shrink-0 items-center gap-1 text-lg leading-none" data-waiting-row-status>
                           <span x-show="easy(c)" data-waiting-row-easy data-title-tip="Firm, reversible, small, and waiting on nothing."
                                 class="inline-flex items-center gap-0.5 text-success-content"><i class="ph ph-lightning" aria-hidden="true"></i><span class="text-sm font-medium">Easy</span></span>
                           <span x-show="unmet(c).length > 0" data-waiting-row-waits :data-title-tip="depsTip(c)"
                                 class="text-warning"><i class="ph ph-hourglass-medium"></i></span>
                           <span x-show="!!ciIcon(c)" :data-title-tip="ciTip(c)" :class="ciTone(c)"><i class="ph" :class="ciIcon(c)"></i></span>
                           <span x-show="!!mergeIcon(c)" :data-title-tip="mergeTip(c)" :class="mergeTone(c)"><i class="ph" :class="mergeIcon(c)"></i></span>
                         </span>
                         <span class="shrink-0 font-mono text-xs leading-6 tabular-nums text-base-content/50" data-part="meta"
                               x-text="window.GH.ago(c.created)" :data-title-tip="whoTip(c)"></span>
                       </span>
                       <span x-show="!!rowLine(c)" class="text-sm leading-snug text-base-content/70 line-clamp-2" data-waiting-line data-part="summary" x-html="rowHtml(c)"></span>
                     </span>
                   </button>
                   <div class="min-w-0 truncate text-sm leading-snug text-base-content/50" :class="tab !== 'decision' && 'pl-7'" data-waiting-context
                        @click="openCallContext($event)" x-html="callContextHtml(c, group || 'row')"></div>
                 </div>`;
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
                        <span x-show="movedCount(r.c) > 0 || !!since[r.c.id]?.left" data-waiting-moved :data-title-tip="sinceLine(r.c)"
                              class="badge badge-sm badge-warning gap-1 shrink-0"><i class="ph ph-pulse"></i><span x-text="movedText(r.c)"></span></span>
    `;
    const FOOT = `
                        <div class="flex flex-col gap-2" data-waiting-actions>
                          <template x-if="!r.c.open">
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
                          <template x-if="r.c.open && noteOpen[r.c.id]">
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
                          <template x-if="r.c.open && adjOpen[r.c.id]">
                            <div class="flex flex-col gap-2" data-waiting-adjust>
                              <textarea x-model="adjText[r.c.id]" rows="2" :disabled="!!sending[r.c.id]"
                                        x-init="$nextTick(() => $el.focus({ preventScroll: true }))"
                                        class="textarea textarea-bordered w-full text-base leading-snug"
                                        placeholder="What should change?" aria-label="What should change?"></textarea>
                              <div class="flex flex-wrap items-center gap-2">
                                <div role="radiogroup" aria-label="Then" class="flex flex-wrap gap-1.5">
                                  <template x-for="t in THEN" :key="t.k">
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
                              <p class="text-sm leading-snug text-base-content/70" x-text="THEN.find((t) => t.k === thenOf(r.c))?.hint || ''"></p>
                            </div>
                          </template>
                          <!-- A question for Gemini, opened from its mark like the
                               note: empty asks whether the call still holds, and
                               nothing is filed until Ask. -->
                          <template x-if="r.c.open && askOpen[r.c.id]">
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
                          <template x-if="r.c.open && r.c.kind === 'merge' && !!prDone(r.c)">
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
                          <template x-if="r.c.open && (r.c.consultation || answersOf(r.c).length)">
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
                          <template x-if="r.c.open && r.c.kind === 'pick'">
                            <a :href="boardOf(r.c)" data-waiting-board class="btn btn-sm btn-primary self-start gap-1.5"
                               data-title-tip="Pick on the call's board"><i class="ph ph-images"></i><span>Open board</span></a>
                          </template>
                          <p x-show="!!sendErr[r.c.id]" class="text-sm text-error" x-text="sendErr[r.c.id]"></p>
                        </div>
    `;
    const CARD = `
                    <!-- A documentation call's card is its form (userCallForm),
                         the document with each edit drawn inline, recorded
                         there. -->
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
                            <div x-show="r.c.open">
                              <button type="button" class="cursor-pointer text-primary w-fit" data-request-comments @click="asking = !asking" :aria-expanded="String(asking)"
                                      x-text="r.c.consultation ? 'Invite another reviewer' : 'Invite a reviewer'"></button>
                              <form x-show="asking" class="flex flex-col gap-1.5 mt-2" @submit.prevent="requestReview(r.c)">
                                <input required x-model="recipient" class="input input-sm input-bordered w-full"
                                       placeholder="Program, session or persona" aria-label="Program, session or persona">
                                <textarea required x-model="prompt" class="textarea textarea-bordered w-full" rows="2"
                                          placeholder="What should the reviewer consider?" aria-label="Review question"></textarea>
                                <button class="btn btn-sm btn-primary self-start" :disabled="busy || !recipient.trim() || !prompt.trim()">Write invitation to copy</button>
                                <p role="alert" class="text-error" x-show="problem" x-text="problem"></p>
                              </form>
                            </div>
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
                        <p x-show="!!notesErr" class="text-sm text-error break-words" x-text="notesErr" data-waiting-notes-unread></p>
                        <section x-show="noteRows(r.c).length" class="flex flex-col gap-3" data-waiting-notes>
                          <template x-for="x in noteRows(r.c)" :key="x.n.id">
                            <div class="flex gap-2.5" :class="x.d && 'ml-6'" data-waiting-note-row :data-vote="x.n.vote || ''">
                              <i class="ph mt-1 shrink-0 text-base-content/50" :class="x.n.finding ? 'ph-magnifying-glass' : x.d ? 'ph-arrow-bend-down-right' : 'ph-note'"></i>
                              <div class="min-w-0 flex flex-col gap-0.5">
                                <div class="flex items-center gap-1.5 flex-wrap text-sm text-base-content/50">
                                  <span x-text="whoOf(x.n.author)"></span><span x-text="'· ' + window.GH.ago(x.n.at)"></span>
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
                             @click="openSessionCalls(r.c, $event)" x-text="'Filed by session ' + r.c.session"></a>
                        </div>
                        <!-- In the deck the actions ride at the foot of the card,
                             held on screen while it scrolls. -->
                        <template x-if="deck">
                          <div class="mt-auto sticky bottom-0 z-10 -mx-4 sm:-mx-8 -mb-5 sm:-mb-8 px-4 sm:px-8 py-3 border-t border-base-300 bg-base-100">${FOOT}</div>
                        </template>
                      </article>
                    </template>

    `;

    // The strip's driver (swipeDeck.strip), outside Alpine's reactive state.
    let sd = null;
    // The view's tabs, by key, in their order.
    const TABS = DOCS ? ['docs'] : ['decision', 'merge', 'other', 'you', 'comment'];
    // Where this device keeps the list/strip split.
    const SPLIT_KEY = 'web-tools:calls-split';
    // What a list of calls says over its rows, by either grouping.
    const LIST_STATE = (none) => `
                    <div x-show="loadingCalls && !calls.length" class="flex px-2 py-2"><span class="loading loading-dots loading-sm opacity-40"></span></div>
                    <div x-show="callsErr" class="text-sm text-error px-2 py-1 break-words" data-calls-unread>
                      <span x-text="callsErr" :data-title-tip="callsErrTip || null"></span>
                      <button type="button" @click="load(true)" :disabled="loadingCalls" class="ml-1 inline-flex cursor-pointer items-center gap-1 text-primary hover:underline"><i class="ph ph-arrows-clockwise"></i>Read again</button></div>
                    <div x-show="!!lost" class="text-sm text-error px-2 py-1 break-words" x-text="lost" data-calls-lost></div>
                    <div x-show="!loadingCalls && !callsErr && !${none}.length" class="text-sm text-base-content/50 px-2 py-1">None open.</div>`;

    return {
      description: 'The open user calls by kind, answered in place; as props or docs, the documents',

      calls: [],
      callsErr: '',
      callsErrTip: '',
      loadingCalls: false,
      // When the calls and the titles of the inquiries they name were last known
      // current, while they may not be; the calls' at any time, what they were
      // read from, and load()'s run.
      asOfs: { calls: 0, titles: 0 }, _at: 0, _rev: '', reading: null,
      lost: '',          // why the call an address named is not in the list
      showAnswered: false,
      sessIdx: {},       // session short id -> { ask, agent }, from the session index
      deps: {},          // a dependency's ref (a PR or a task) -> { met, state }, as read
      allNotes: [],      // the notes store, for notes and findings about a call
      notesErr: '',
      me: '',            // the signed-in login, once a note has been written here
      noting: {},        // call id -> a note being saved
      checks: {},        // call id -> a Gemini check filed from here: { id, at, stage, message }
      askOpen: {},       // call id -> its Ask Gemini form is open in the footer
      questions: {},     // call id -> the question typed there, empty for the standard check
      POLL_MS: 30000,    // how often a filed check's result is looked for
      RECHECK_MS: 4000,  // how long GitHub gets to work out an unknown mergeability
      THEN,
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
      role: '',            // a standing role's name (&role=, Props): its propositions alone
      roles: [],           // the declared roles, { name, label, emoji }, once a role is asked for
      session: '',         // a session's short id (&session=): its calls alone in every tab
      docsSeen: false,     // the Docs tab has been opened, so its list stays mounted
      docsCfg: null,       // what the Docs list (alpineComponents/docs-held.js) takes from here
      docOrder: [],        // the documentation call ids in the Docs list's order
      docBy: [],           // how the Docs list is grouped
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
      facts: {}, sending: {}, sendErr: {}, armed: '', _armT: 0, noteOpen: {}, notes: {}, linkKit: !!window.UserCallForm,
      briefs: false,
      adjOpen: {}, adjText: {}, adjThen: {},   // call id -> its Adjust form is open, its text (never sent with Take), and what it sets off
      since: {},           // call id -> what moved since it was filed, counted

      template: `
        <div class="@container h-full flex flex-col gap-3" data-waiting>
          <!-- THE VIEW HEAD: which calls (a pill a kind, with its count, in the
               Props filter rows' style), then how they are grouped (the Group
               row Inquiries draws, kits/list-facets.js). data-pattern and
               data-slot name the unit's body and its tabs
               (data/ui-units/codebook.md, "Slots"); nothing at runtime reads
               them. -->
          <div class="flex min-w-0 shrink-0 flex-wrap items-center gap-x-6 gap-y-2">
            <div x-show="!docsOnly" class="scroll-strip flex min-w-0 max-w-full items-center gap-0.5 overflow-x-auto no-scrollbar rounded-lg bg-base-200/60 p-0.5" role="tablist" data-waiting-tabs data-slot="frame:tabs">
              <template x-for="t in tabs" :key="t.key">
                <button type="button" role="tab" :data-waiting-tab="t.key" @click="setTab(t.key)" :aria-selected="String(tab === t.key)"
                        class="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-sm font-medium transition-colors"
                        :class="tab === t.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                  <i x-show="t.icon" class="ph text-base" :class="t.icon" aria-hidden="true"></i><span x-text="t.label"></span>
                  <span x-show="t.n != null" class="font-mono text-xs tabular-nums" x-text="t.n"></span>
                </button>
              </template>
            </div>
            <!-- Grouping preserves the selected kind, session and role. -->
            <div x-show="!docsOnly" class="flex min-w-0 max-w-full" x-html="groupRowHtml"></div>
            <a x-show="!docsOnly" :href="window.RepoAddress.github.tree(store, 'main', 'user-calls')" target="_blank" rel="noopener"
               class="shrink-0 text-base-content/50 hover:text-primary" aria-label="user-calls/ on GitHub" data-title-tip="user-calls/ on GitHub"><i class="ph ph-github-logo text-lg leading-none"></i></a>
            <span x-show="callsAsOf && !docsOnly" class="shrink-0 text-xs text-base-content/50" data-waiting-asof x-text="callsAsOf ? 'as of ' + window.GH.ago(callsAsOf) : ''"></span>
            <!-- &session=<short>: every tab holds that session's calls alone.
                 The chip opens the session's page; its x shows every call. -->
            <span x-show="!!session" x-cloak data-waiting-session-chip
                  class="flex min-w-0 max-w-full items-center gap-1 rounded-full border border-base-300 bg-base-100 py-0.5 pr-1 pl-2.5 text-sm">
              <a :href="sessionHref({ session })" @click="openSessionCalls({ session }, $event)" class="flex min-w-0 items-center gap-1.5 cursor-pointer hover:text-primary" data-waiting-session-link>
                <i class="ph ph-chats-circle shrink-0 text-base"></i>
                <span class="shrink-0 font-mono" x-text="session"></span>
                <span x-show="!!sessIdx[session]?.ask" class="min-w-0 truncate text-base-content/60" x-text="sessIdx[session]?.ask"></span>
                <span x-show="!!keptText" class="shrink-0 text-base-content/60" data-waiting-kept-count x-text="keptText"></span>
              </a>
              <button type="button" @click="clearKept('session')" data-waiting-session-clear aria-label="Show every session's calls"
                      class="btn btn-ghost btn-xs btn-circle shrink-0 cursor-pointer hover:text-primary"><i class="ph ph-x"></i></button>
            </span>
            <!-- &role=<name>: Props holds that standing role's propositions
                 alone; its x shows every one. -->
            <span x-show="!!role" x-cloak data-waiting-role-chip
                  class="flex min-w-0 max-w-full items-center gap-1 rounded-full border border-base-300 bg-base-100 py-0.5 pr-1 pl-2.5 text-sm">
              <span class="min-w-0 truncate" data-waiting-role x-text="roleTitle"></span>
              <span x-show="!!keptText" class="shrink-0 text-base-content/60" data-waiting-kept-count x-text="keptText"></span>
              <button type="button" @click="clearKept('role')" data-waiting-role-clear aria-label="Show every role's propositions"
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
                              splitH != null && '@max-3xl:h-(--list-h)! @max-3xl:max-h-none! @max-3xl:flex-none!',
                              split.w != null && '@3xl:w-(--list-w)!']"
                     :style="(splitH != null ? '--list-h:' + splitH + '%;' : '') + (split.w != null ? '--list-w:' + split.w + '%;' : '')">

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
${LIST_STATE('inquiryCalls')}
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
${LIST_STATE('tabCalls')}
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
                          <span x-text="(allAnswered.length > tabAnswered.length ? tabAnswered.length + ' of ' : '') + allAnswered.length + ' answered'"></span></button>
                        <template x-if="showAnswered">
                          <div class="flex flex-col">
                            <template x-for="c in tabAnswered" :key="c.id">
                              ${ROW}
                            </template>
                          </div>
                        </template>
                      </div>
                    </template>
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
                <span :data-shown="/^No /.test(emptyLine) ? 'empty' : null" x-show="!cur" class="grow text-sm text-base-content/50" x-text="emptyLine"></span>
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
              <div x-show="!!cur && !isDoc(cur)" data-waiting-foot class="shrink-0 border-t border-base-300 bg-base-200/60 px-3 py-2">
                <template x-for="r in (cur && !isDoc(cur) ? [cur] : [])" :key="r.id">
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
            { source: 'mehrlander/web-tools-private:inquiries/*.json', kind: 'file', role: 'joined', on: 'the inquiry id in inquiry_record', cache: 'indexedDB:web-tools-inquiry-records/blobs', note: 'the inquiry title and its program on the row\'s context line' },
            { source: 'mehrlander/web-tools-private:.web-tools.json', kind: 'file', role: 'joined', on: 'program name', note: 'the program each call belongs to' },
            { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'the repository in the call\'s file, else its pr', note: 'leaves out calls whose repository is hidden from the estate; read from shell memory' },
          ],
        } /* /view-model */ });
        this.docsCfg = { list: K.view, bar: '[data-waiting-docs-bar=' + K.view + ']', query: () => '', registry: () => this.store,
                         keep: (c) => this.inKept(c),
                         select: (id) => this.pickRow(id), selected: () => (this.lk === 'docs' ? this._wantDoc || this.picked.docs : ''),
                         onRows: (ids, total, by) => { this.docOrder = ids; this.docTotal = total ?? null; this.docBy = by || []; },
                         // The session index this view already reads, for
                         // the list's sessions marks (loadAgents).
                         sessions: () => this.sessIdx,
                         // A branch's "Release all" answered a call: the same
                         // bookkeeping as a form's answer (mountForm's onAnswer).
                         onAnswer: (id, entry) => this.answered({ id }, entry) };
        this.session = window.__app?.[K.session] || '';
        on(document, K.ev + 'session', (e) => { this.session = e.detail?.session || ''; this.ensurePick(); });
        if (K.role) {
          const role = (name) => { this.role = name || ''; if (this.role && !this.roles.length) asJob('roles', () => this.loadCallPrograms()); };
          role(window.__app?.[K.role]);
          on(document, K.ev + 'role', (e) => { role(e.detail?.role); this.ensurePick(); });
        }
        const want = K.tab ? window.__app?.[K.tab] : '';
        if (TABS.includes(want)) { this.tab = want; this.tabChosen = true; }
        if (this.tab === 'docs') this.docsSeen = true;
        on(document, K.ev + 'tab', (e) => { if (TABS.includes(e.detail?.tab)) this.setTab(e.detail.tab, true); });
        // The Docs view's grouping is the Docs list's own (docs-held.js hears
        // it); By inquiry is the Calls view's.
        this.group = !DOCS && ['inquiry', 'program'].includes(window.__app?.[K.group]) ? window.__app[K.group] : '';
        on(document, K.ev + 'group', (e) => { if (!DOCS) this.setGroup(e.detail?.group || '', true); });
        host = this.$el;
        window.mountTemplate(this, this.template, () => {
          // The strip's kit. Once it is here the strip lands on its card, and the
          // arrows move it while the pointer or focus is in the view
          // (swipeDeck.keys).
          const kit = () => {
            this.jump();
            off.push(window.swipeDeck.keys(host, (d) => this.go(this.at + d), () => this.rows.length));
          };
          if (window.swipeDeck) kit(); else window.gh.load('kits/swipe-deck.js').then(kit).catch((e) => window.__note?.(e, { where: WHERE, why: 'The cards do not swipe' }));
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
        on(document, K.ev + 'call', (e) => this.focusCall(e.detail?.id));
        // Any view writing to the notes store announces it (kits/notes.js).
        on(window, 'notes:changed', (e) => { if (e.detail?.repo === this.store) this.allNotes = e.detail.notes || []; });
        if (!DOCS) this.loadFacets().catch((e) => window.__note?.(e, { where: WHERE, why: 'The calls cannot be grouped' }));
        asJob('calls', () => this.load());
      },
      destroy() {
        gone = true;
        for (const f of off.splice(0)) f?.();
        splits?.forEach((x) => x?.destroy?.());
        sd?.destroy(); sd = null;
      },

      get store() { return U()?.STORE || 'mehrlander/web-tools-private'; },

      load(fresh = false) { return this.reading = this.read(fresh); },
      async read(fresh) {
        this.loadingCalls = true; this.callsErr = ''; this.callsErrTip = ''; this.lost = '';
        if (this.calls.length) this.asOfs.calls = this._at;
        if (!DOCS) { this.linkIn(); this.readBriefs(); }
        if (!Object.keys(this.sessIdx).length) asJob('session index', () => this.loadAgents());
        // Documents no call holds have no notes.
        if (!DOCS || PROPS) asJob('notes', () => this.loadNotes());
        const from = Date.now();
        try {
          if (!window.UserCalls) await window.gh.load('kits/user-calls.js');
          if (PROPS && !window.DocReleases) await window.gh.load('kits/doc-releases.js');
          const kit = DOCS && !PROPS ? null : PROPS ? window.DocReleases : U();
          // The calls show at once as this device last read them.
          this.take(kit ? await kit.list({ fresh, kept: this.calls.length ? null : (calls, at) => {
            this.asOfs.calls = this._at = at;
            this.take(calls); this.chooseTab(); this.contexts(); this.focusNamed();
          } }) : []);
          this.asOfs.calls = 0; this._at = from;
        }
        catch (e) {
          const what = PROPS ? 'held documents' : 'user calls', why = window.GH.why(e);
          this.callsErr = this.calls.length ? 'Could not refresh: ' + why : (PROPS ? 'The held documents' : 'User calls') + ' could not be read: ' + why;
          window.__note?.(e, { where: WHERE, why: this.calls.length ? 'The ' + what + ' are shown as last read' : 'The list of ' + what + ' is empty' });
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
        const left = window.GH.leftOut(calls.unread, 'call');
        this.callsErr = left?.text || ''; this.callsErrTip = left?.tip || '';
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
        off.push(window.PillDrag.on(this.dragScope, {
          drop: (d) => { const ks = L.drop(this.by, d); if (ks !== this.by) this.setGroup(ks.find((k) => k !== this.group) || ks[0] || ''); },
          tag: (d) => L.tag(this.by, d, (k) => this.facetLabel(k)),
          still: (d, el) => L.peek(this.dragScope, d.key, el, { pinned: true }) }));
        off.push(L.peekOn(this.dragScope, (k) => this.facetValues(k)));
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
      inquiryTitle(id) { const t = this.inqTitles[id]; return t || id; },
      inquiryHref(id) { return '?view=inquiries&item=' + encodeURIComponent(id); },
      // Each inquiry the calls name, from the registry's records
      // (kits/inquiry-records.js, readAll: one read a page). One that is not
      // there, or did not read, is null, and its call says so.
      async loadInquiryTitles(fresh = false) {
        const ids = [...new Set(this.calls.flatMap((c) => [U().inquiryRecord(c)?.id, ...(c.related_inquiries || [])]))].filter((id) => /^[a-z0-9-]+-[a-z0-9]{6}$/.test(id || ''));
        if (!ids.length) return;
        const set = (of) => {
          this.inquiryContext = { ...this.inquiryContext, ...Object.fromEntries(ids.map((id) => [id, of(id)]).filter(([, r]) => r !== undefined)) };
          this.inqTitles = Object.fromEntries(Object.entries(this.inquiryContext).map(([id, r]) => [id, r?.title || '']));
        };
        // A record the last copy lacks may be new, so that copy says nothing of
        // it; one that did not read this time stays as it was.
        const take = ({ dir, records, unread = [] }, early) => {
          const by = new Map();
          for (const rec of records) {
            try { const r = window.InquiryRecords.parse(rec.name, rec.text, dir); if (!r || !['.json', '.md'].includes(rec.name.replace(r.id, ''))) continue;
              // The questions' own words, which parse() only counts.
              if (ids.includes(r.id)) r.asked = window.InquiryRecords.read(rec.text).questions;
              by.set(r.id, r); }
            catch (e) { window.__note?.(e, { where: WHERE, why: 'The inquiry record ' + rec.name + ' names no call' }); }
          }
          const left = (id) => early || unread.some((u) => u.id.replace(/\.\w+$/, '') === id);
          set((id) => by.get(id) || (left(id) && this.inquiryContext[id]) || (early ? undefined : null));
        };
        try {
          if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js');
          take(await window.InquiryRecords.readAll(client(this.store, 'main'), { fresh, kept: (got, at) => { this.asOfs.titles = at; take(got, true); } }));
          this.asOfs.titles = 0;
        } catch (e) {
          window.__note?.(e, { where: WHERE, why: 'The inquiries the calls name are shown as last read' });
          set((id) => this.inquiryContext[id] || null);
        }
      },
      loadCallPrograms(fresh = false) {
        return programRead ||= (async () => {
          try {
            const cfg = JSON.parse((await client(this.store, 'main').get('.web-tools.json', fresh ? window.GH.FRESH : undefined)).text);
            this.callPrograms = Array.isArray(cfg.programs) ? cfg.programs.filter((p) => p?.name) : [];
            this.roles = [cfg.standing, cfg.programs].flatMap((l) => (Array.isArray(l) ? l : [])).filter((p) => p?.name)
              .map((p) => ({ name: p.name, label: p.label || p.name, emoji: p.emoji || '' }));
          } catch (e) { window.__note?.(e, { where: WHERE, why: 'The programs the calls belong to are not named' }); }
        })().finally(() => { programRead = null; });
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
          const said = this.inquiryContext[ctx.inquiry.id]?.asked;
          for (const n of ctx.inquiry.questions) {
            const q = said?.find((x) => x.n === n);
            bits.push('<span>Q' + n + (q ? ' ' + esc(q.title || q.text || '') : '') + '</span>');
          }
        } else if (ctx.inquiry) {
          const q = under !== 'heading' && ctx.inquiry.questions.length ? ' · Q' + ctx.inquiry.questions.join(', ') : '';
          bits.push(`<a class="${link}" data-call-inquiry="${esc(ctx.inquiry.id)}" href="${esc(this.inquiryHref(ctx.inquiry.id))}">${esc(ctx.inquiry.title + q)}</a>`);
        } else if (ctx.scope === 'program' && !under) bits.push('<span>Program call</span>');
        if (ctx.issue) bits.push(`<span class="text-warning" data-call-context-issue>${esc(ctx.issue)}</span>`);
        return bits.join(under === 'row' ? ' ' : ' · ');
      },
      openCallContext(e) {
        const a = e.target.closest?.('[data-call-program],[data-call-inquiry]'), S = window.__app;
        if (!a || !S || !plain(e)) return;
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
      // (the open ones, then the answered while the fold is open) or a document.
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
        const cs = [...this.callsOf(t, this.listCalls), ...(this.showAnswered ? this.answeredOf(t) : [])];
        return cs.map((c) => ({ id: 'call:' + c.id, key: c.id, kind: 'call', c }));
      },
      // Which tab a call is listed under: its kind, and Other for a kind
      // with no tab of its own (a pick, answered on its board).
      tabOf(c) { return c.purpose === 'consultation' ? 'comment' : c.kind === 'documentation' ? 'docs' : c.kind === 'merge' ? 'merge' : !c.kind || c.kind === 'decision' ? 'decision' : 'other'; },
      callsOf(t, list) {
        if (t === 'comment') return list.filter((c) => c.consultation);
        if (t === 'you') return list;
        return list.filter((c) => this.tabOf(c) === t);
      },
      get tabCalls() { return this.callsOf(this.tab, this.listCalls); },
      get tabSettled() { return this.callsOf(this.tab, this.settledCalls); },
      get allAnswered() { return this.callsOf(this.tab, this.answeredCalls); },
      get tabAnswered() { return this.answeredOf(this.tab); },
      // Eight of a tab's answered calls, and the one picked wherever it stands.
      answeredOf(t) {
        const mine = this.callsOf(t, this.answeredCalls);
        return mine.filter((c, i) => i < 8 || c.id === this.picked[t]);
      },
      // The list's share of the body, as the drag-splitter measures it.
      listPct(axis) {
        const body = this.$refs.body?.getBoundingClientRect(), list = host?.querySelector('[data-waiting-list]')?.getBoundingClientRect();
        if (!body || !list) return 40;
        return axis === 'h' ? list.height / body.height * 100 : list.width / body.width * 100;
      },
      // A phone's list gives its room to the call while its adjustment is being
      // written, so the reasons stay in sight, unless the reader drags it back.
      splitFree: false,
      get splitH() {
        const r = this.cur;
        return !this.splitFree && window.innerWidth < 640 && r?.kind === 'call' && r.c.open && this.adjOpen[r.c.id] ? 15 : this.split.h;
      },
      async attachSplits() {
        try { if (!window.dragSplitter) await window.gh.load('kits/drag-splitter.js'); }
        catch (e) { window.__note?.(e, { where: WHERE, why: 'The list and the card cannot be resized' }); return; }
        if (gone || !this.$refs.splitRow) return;
        const save = () => { try { localStorage.setItem(SPLIT_KEY, JSON.stringify(this.split)); } catch {} };
        const one = (axis, el) => window.dragSplitter.attach(el, {
          axis: axis === 'h' ? 'row' : 'col', from: 'start', label: 'Resize the list and the card',
          bounds: () => this.$refs.body.getBoundingClientRect(),
          value: () => (axis === 'h' ? this.splitH : this.split.w) ?? this.listPct(axis),
          onChange: (p) => { this.splitFree = true; this.split = { ...this.split, [axis]: Math.round(p) }; },
          onCommit: (p) => { this.split = { ...this.split, [axis]: Math.round(p) }; save(); },
          min: 15, max: 85, step: 2,
        });
        splits = [one('h', this.$refs.splitRow), one('w', this.$refs.splitCol)];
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
        if (!await cardKit(el, 'UserCallForm', 'alpineComponents/user-call-form.js')) return;
        const strip = { ...this.stripOf(c.id), agent: () => this.agentHref({ kind: 'call', c }),
          // The call's talk: its notes, and a comment added to them.
          notes: () => this.noteRows(c).map((x) => ({ ...x, who: this.whoOf(x.n.author) + ' · ' + window.GH.ago(x.n.at) })),
          note: async (t) => { await this.saveNote(c, t); return this.sendErr[c.id] || ''; } };
        // The strip's card shows Changes alone and hands its tool row to the
        // strip's header; the takeover keeps the full form, opened on the view
        // the strip asked for (the Critic badge).
        // On a phone the form's card keeps no side inset of its own: the
        // pane's gutter is the only one. A change block's top bar (the edit's
        // pill and md-diff's stops, 20px tall from 8px above the block) clears
        // its first line by the block's top padding (14px).
        mount(el, 'userCallForm', { call: c, repo: c._repo, ref: c._ref, path: c._path, hosted: true, onAnswer: (entry) => this.answered(c, entry),
                                    ...(inDeck ? { startView: c.id === deckCall ? deckView : '' } : { strip }) },
          '[&_.md-diff-change]:pt-3.5 [&_[data-call-card]]:pt-0 max-sm:[&_[data-doc-list]]:hidden max-sm:[&_[data-doc-drag-splitter]]:hidden!');
      },
      // What a card's own header row draws of the strip it is in: its place, and
      // the ways to move and to open the takeover.
      stripOf(key) {
        return { pos: () => { const i = this.rows.findIndex((x) => x.key === key); return i < 0 ? '' : (i + 1) + '/' + Math.max(this.docTotal || 0, this.rows.length); },
                 go: (d) => this.go(this.at + d), deck: (view = '') => this.openDeck(view, key),
                 headed: () => this.lk === 'docs' && this.docBy.includes('matter') };
      },
      // A document no call holds, read only, in the strip's card.
      async mountPlain(d, el) {
        if (!el || el.dataset.mounted) return;
        el.dataset.mounted = '1';
        if (!await cardKit(el, 'HeldDoc', 'alpineComponents/held-doc.js')) return;
        const { pos, go } = this.stripOf('doc:' + d.repo + ':' + d.path);
        mount(el, 'heldDoc', { doc: d, strip: { pos, go } });
      },
      // One documentation call's document in the strip's card (held-doc.js).
      async mountDoc(c, el) {
        if (!await cardKit(el, 'HeldDoc', 'alpineComponents/held-doc.js')) return;
        mount(el, 'heldDoc', { call: c, onAnswer: (entry) => this.answered(c, entry),
                               strip: { ...this.stripOf(c.id), agent: () => this.agentHref({ kind: 'call', c }) || this.sessionHref(c) } });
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
          onSlide: (i) => { if (!held && this.rows[i]) { this.moveTo(this.rows[i].key); this.reveal(); } },
          onArrive: () => this.unhold(),
        });
        return sd;
      },
      // Hold the strip's readings while it is put back on the selected card;
      // the landing (onArrive) ends the hold, or a second, for a strip that
      // never lands (no width, a slide not drawn).
      hold() { held = true; clearTimeout(holdT); holdT = setTimeout(() => this.unhold(), 1000); },
      unhold() { held = false; clearTimeout(holdT); },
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
          if (c && !this.inKept(c)) this.clearKept();
          this._wantDoc = id;
          if (!this.moved) { this.moved = true; this.stampCall(id); }
          this.ensurePick();
          return;
        }
        if (!c) return this.loadingCalls ? undefined : this.findCall(id);
        // A call from another session than the one filtered on drops the filter.
        if (!this.inKept(c)) this.clearKept();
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
      // A named call the live folder does not hold: closed since, so it is
      // shown as answered, or gone, or not read, and the list says which.
      async findCall(id) {
        try {
          const c = await asJob('closed call', () => U().get(id), 'tap');
          if (c && !this.calls.some((x) => x.id === id)) { this.calls = [...this.calls, { ...c, open: false }]; this.lost = ''; return this.focusCall(id); }
          if (!c) this.lost = 'No user call is named ' + id + '.';
        } catch (e) {
          this.lost = 'The call ' + id + ' could not be read: ' + window.GH.why(e);
          window.__note?.(e, { where: WHERE, why: 'The call an address names is not shown' });
        }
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
        deckView = view; deckCall = callId;
        if (!window.swipeDeck) await window.gh.load('kits/swipe-deck.js');
        const rows = this.rows;
        if (!rows.length || this._deck) return;
        const chrome = (i) => {
          const r = rows[i];
          const P = r?.c?.proposition;
          // A held document is headed by its proposition, as on that page.
          if (P?.title) return { title: [P.animal, P.title].filter(Boolean).join(' '), subtitle: [this.shortFile(r.c).split('/').slice(-2).join('/'), window.GH.ago(r.c.created)].filter(Boolean).join(' · '), icon: this.kindIcon(r.c) };
          return r?.c ? { title: r.c.name || r.c.question, subtitle: this.callLine(r.c), icon: this.kindIcon(r.c) }
            : r ? { title: r.d.path, icon: 'ph-file-text' } : {};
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
        this._deck = window.swipeDeck.open({
          count: rows.length, start: this.at, render, ...chrome(this.at), link: link(this.at),
          // A column as tall as the slide, so a short card's footer still
          // sits at the bottom edge.
          innerClass: 'min-h-full flex flex-col',
          index: (i) => chrome(i),
          onClose: () => {
            this._deck = null;
            const after = afterDeck; afterDeck = null;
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

      // A call whose repo the estate hides (the registry's .web-tools.json
      // `hidden`) stays out of every tab and count. The repo is the one its
      // `file` names, else its `pr`'s; a call naming neither always shows.
      repoOfCall(c) { return String(c.file || c.pr || '').split(/[@#:]/)[0]; },
      get liveCalls() { return this.calls.filter((c) => c.open && !window.__app?.isRepoHidden?.(this.repoOfCall(c))); },
      // `&session=<short>` keeps one session's calls: those its `session`
      // names, or whose id leads with its short id. The shell's badge still
      // counts every call (syncCount).
      inSession(c) { return !this.session || c?.session === this.session || String(c?.id || '').startsWith(this.session + '-'); },
      // `&role=<name>` keeps one standing role's propositions, by the `role`
      // each records (kits/propositions.js), in Props alone.
      inRole(c) { return !this.role || c?.proposition?.role === this.role; },
      inKept(c) { return this.inSession(c) && this.inRole(c); },
      get roleTitle() { const r = this.roles.find((x) => x.name === this.role); return r ? (r.emoji + ' ' + r.label).trim() : this.role; },
      // The propositions a session or role filter leaves in Props, which the
      // session detail caption counts beside its link here
      // (skills/hooks/session-detail-caption.py, open_items).
      get keptText() {
        if (!PROPS || !(this.session || this.role) || this.loadingCalls && !this.calls.length) return '';
        const n = new Set(this.calls.filter((c) => (c.open || c.undecided?.length) && c.proposition && this.inKept(c)
          && !window.__app?.isRepoHidden?.(this.repoOfCall(c))).map((c) => c.proposition.n)).size;
        return this.atLeast(n) + (n === 1 ? ' proposition' : ' propositions');
      },
      // Drops the session filter, the role filter, or with no name both.
      clearKept(which = '') {
        const s = window.__app;
        let was = false;
        for (const k of ['session', 'role']) {
          if (which && k !== which) continue;
          this[k] = '';
          if (s && K[k] && s[K[k]]) { s[K[k]] = ''; was = true; }
        }
        if (was) s.syncUrl?.();
        this.ensurePick();
      },
      inKindScope(c) { return !DOCS || c?.kind === 'documentation'; },
      get openCalls() { return this.liveCalls.filter((c) => this.inKindScope(c) && this.inKept(c)); },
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
      atLeast(n) { return window.GH.atLeast(n, !!this.callsErr); },
      // Calls' count, on its tab and on Activity's entry, is the calls it lists;
      // Props' is the doc holds, a document held twice counted twice as its rows are.
      syncCount() {
        const S = window.__app;
        if (!S) return;
        if (PROPS) {
          const held = this.liveCalls.filter((c) => c.kind === 'documentation' && /:\S+/.test(c.file || ''));
          const docs = new Set(held.map((c) => window.RepoAddress.parse(String(c.file).trim())).map((a) => a?.repo + ':' + a?.path)).size;
          S.propsCount = this.atLeast(held.length);
          S.propsTip = window.plural(held.length, 'doc hold') + ' on ' + window.plural(docs, 'document');
        }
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
          if (!window.Notes) await window.gh.load('kits/notes.js');
          if (!window.Findings) await window.gh.load('kits/findings.js');
          const gh = new window.GH({ token: window.TOKEN, repo: this.store, ref: 'main' });
          this.allNotes = await window.Notes.load(gh); this.notesErr = '';
        } catch (e) {
          this.notesErr = 'The notes on this call could not be read: ' + window.GH.why(e);
          window.__note?.(e, { where: WHERE, why: 'The calls are shown without their notes and votes' });
        }
      },
      // A finding is drawn once, as the findings kit folds its thread: its
      // current title and status, dated by its last move. Its updates are
      // replies carrying `finding`, so they never draw as notes of their own.
      notesOf(c) {
        const N = window.Notes, F = window.Findings, notes = Alpine.raw(this.allNotes), loc = this.callLoc(c);
        // The store folds once for all the calls, and again when it changes.
        if (noted.notes !== notes || noted.F !== F) noted = { notes, F, found: F ? F.fold(notes) : [] };
        if (!N || !notes.length) return [];
        const found = noted.found.filter((f) => f.about !== loc && f.subjects.includes(loc))
          .map((f) => ({ id: f.id, at: f.lastAt, author: f.author, text: f.title, finding: { status: f.status }, replies: [] }));
        const own = (ns) => ns.filter((n) => !n.finding).map((n) => ({ ...n, replies: own(n.replies || []) }));
        return [...found, ...own(N.thread(notes, loc))].sort((a, b) => a.at.localeCompare(b.at));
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
          recipient: '', prompt: '', asking: false, busy: false, problem: '', copied: -1, manual: '',
          async copyInvite(c, person, i) {
            this.manual = ''; this.copied = -1;
            const text = U().invitation(c, person);
            if (await window.copy.text(text)) this.copied = i; else this.manual = text;
          },
          async requestReview(c) {
            if (this.busy) return;
            this.busy = true; this.problem = '';
            try {
              c.consultation = await U().addInvite(c, this.recipient, this.prompt);
              this.recipient = this.prompt = this.manual = ''; this.copied = -1;
              this.asking = false;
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
          if (!window.Notes) await window.gh.load('kits/notes.js');
          const gh = client(this.store, 'main');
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
        if (k.stage === 'sent') return 'Filed ' + window.GH.ago(k.at) + '. The Lenovo picks it up within a few minutes while it is awake.';
        if (k.stage === 'thinking') return 'Gemini is reading it.';
        if (k.stage === 'failed') return 'The last check did not finish: ' + k.message;
        return 'Checked ' + window.GH.ago(k.at) + ': ' + k.message + ' Ask again to check anew.';
      },
      askGemini(c, question = '') { return c && !this.geminiBusy(c) ? asJob('ask Gemini', () => this.fileCheck(c, String(question || '').trim()), 'tap') : undefined; },
      async fileCheck(c, q) {
        this.checks[c.id] = { stage: 'gathering', at: new Date().toISOString() };
        try {
          if (!window.Errands) await window.gh.load('kits/errands.js');
          const g = client(this.store, window.Errands.BRANCH);
          if (typeof g.save !== 'function') await window.gh.load('gh-store.js');
          const req = window.Errands.callCheckRequest({ call: c.id, evidence: await this.evidenceOf(c), question: q, title: c.name || c.question, registry: this.store });
          await g.save(window.Errands.DIR.req + '/' + req.id + '.json', req, (q ? 'Ask Gemini about user call ' : 'Ask Gemini to check user call ') + c.id + ' via Web Tools');
          this.checks[c.id] = { id: req.id, stage: 'sent', at: req.createdAt };
          this.questions[c.id] = '';
          this.pollCheck(c, g);
        } catch (e) { this.checks[c.id] = { stage: 'failed', at: new Date().toISOString(), message: String(e?.message || e) }; }
      },
      // About twenty minutes of looking, while this view is on the page.
      async pollCheck(c, g) {
        const { id, at } = this.checks[c.id];
        let err = '';
        const read = async (dir) => {
          try { const f = await window.GH.found(g.get(dir + '/' + id + '.json', window.GH.FRESH)); err = ''; return f && JSON.parse(f.text); }
          catch (e) { err = window.GH.why(e); return null; }
        };
        for (let n = 0; n <= 40; n++) {
          await new Promise((r) => setTimeout(r, Math.max(this.POLL_MS, window.__ghRateWait?.() || 0)));
          if (gone || this.checks[c.id]?.id !== id) return;
          const res = await asJob('poll Gemini check', () => read(window.Errands.DIR.res), 'timer');
          if (res) {
            this.checks[c.id] = { id, stage: res.ok ? 'done' : 'failed', at: res.closedAt || at, message: res.message || '' };
            if (res.ok) asJob('notes', () => this.loadNotes(), 'timer');
            return;
          }
          if (this.checks[c.id].stage === 'sent' && await read('errands/claims')) this.checks[c.id] = { id, at, stage: 'thinking' };
        }
        this.checks[c.id] = { id, stage: 'failed', at: new Date().toISOString(), message: err ? 'its result could not be read: ' + err : 'no answer came in ' + Math.round(41 * this.POLL_MS / 60000) + ' minutes. The Lenovo may be asleep.' };
      },
      // What GitHub shows now about the call, as plain text for Gemini: the
      // call's PR and what moved on it since filing, the other PRs and files it
      // names, and its dependencies. Read fresh; bounded so the errand stays small.
      async evidenceOf(c) {
        const A = await answerKit(), one = (t, n = 300) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);
        const out = ['Filed ' + (c.created || 'at an unknown time') + '; checked ' + new Date().toISOString() + '.'], p = A.prOf(c.pr);
        const [m, pr] = await Promise.all([movedSince(c, { fresh: true, most: 20 }), p && client(p.slug).req('pulls/' + p.n, window.GH.FRESH).catch(() => null)]);
        const stands = (x) => (x.merged_at ? 'merged ' + x.merged_at : x.state === 'closed' ? 'closed unmerged ' + x.closed_at : x.draft ? 'open, a draft' : 'open');
        const part = (title, rows, line) => out.push(title + (!rows ? ' could not be read.' : rows.length ? '' : ' none.'), ...(rows || []).map((x) => '- ' + line(x)));
        if (p) {
          const ci = this.facts[c.id]?.ci;
          out.push('Its PR, ' + c.pr + (!pr ? ', could not be read.' : (pr.title ? ', "' + one(pr.title, 120) + '"' : '') + ': ' + stands(pr)
            + '; mergeable_state ' + (pr.mergeable_state || 'unknown') + (ci ? '; CI ' + ci : '') + '.'));
          part('Commits since filing:', m.commits?.slice(-15), (x) => String(x.sha || '').slice(0, 7) + ' ' + one(x.commit?.message, 120));
          part('Comments since filing:', m.comments?.slice(-10), (x) => (x.user?.login || '?') + ', ' + x.created_at + ': ' + one(x.body));
          part('Reviews since filing:', m.reviews?.slice(-10), (x) => (x.user?.login || '?') + ' ' + x.state + ': ' + one(x.body, 200));
        }
        if (m.prs.length) part('Other PRs it names:', m.prs, ({ ref, pr: x }) => ref + (x ? (x.title ? ' "' + one(x.title, 100) + '"' : '') + ': ' + stands(x) : ': could not be read'));
        if (m.files.length) part('Files it names:', m.files, ({ repo, path, commits: hits }) => repo + ':' + path + ': ' + (!hits ? 'could not be read' : hits.length
          ? 'changed since filing (' + (hits.length === 1 ? '1 commit' : hits.length + (hits.length === 5 ? '+' : '') + ' commits')
            + (hits[0].commit?.message ? '; latest "' + one(hits[0].commit.message, 100) + '"' : '') + ')' : 'unchanged since filing'));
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
      get answeredCalls() { return this.calls.filter((c) => !c.open && this.inKindScope(c) && this.inKept(c) && !window.__app?.isRepoHidden?.(this.repoOfCall(c))); },
      // The tab row: a count once its queue has been read, a spinner before.
      get tabs() {
        if (DOCS) return [];
        const none = this.loadingCalls && !this.calls.length;
        const pill = (key, label, icon) => ({ key, label, icon, n: none ? null : this.atLeast(this.callsOf(key, this.waitingCalls).length) });
        const has = (key) => this.tab === key || this.callsOf(key, this.waitingCalls).length > 0;
        return [pill('you', 'All', ''), pill('decision', 'Decisions', 'ph-scales'), pill('merge', 'Merges', 'ph-git-merge'),
          ...(has('other') ? [pill('other', 'Other', 'ph-dots-three-circle')] : []),
          ...(this.tab === 'comment' || this.calls.some((c) => c.consultation) ? [pill('comment', 'For comment', 'ph-chats')] : [])];
      },
      get emptyLine() {
        if (PROPS) return this.loadingCalls ? 'Reading the held documents' : this.callsErr ? (this.calls.length ? 'Not every held document could be read.' : '') : 'No documentation is held.';
        if (DOCS) return this.docTotal == null && window.TOKEN ? 'Reading the documents' : '';
        return this.loadingCalls ? 'Reading user calls' : this.callsErr ? (this.calls.length ? 'Not every user call could be read.' : '') : 'No user call is open.';
      },

      // The session that filed a call, in Claude Code, when the index has it.
      agentHref(r) {
        return window.RepoAddress.session(r?.kind === 'call' && this.sessIdx[r.c.session]?.agent);
      },
      // The store's short-id index: each row leads with the short id, and its
      // fourth field is the claude.ai session id (repo-sessions-cache.js,
      // buildMenuIndex). Read once; a call it does not name gets no mark.
      async loadAgents() {
        try {
          const m = JSON.parse((await client(this.store, 'main').get('state/session-menu.json')).text), idx = {};
          for (const [short, , ask, agent] of [...(m.recent || []), ...Object.values(m.branches || {})])
            if (short) idx[short] ??= { ask: ask || '', agent: /^session_/.test(agent || '') ? agent : '' };
          this.sessIdx = idx;
        } catch (e) { window.__note?.(e, { where: WHERE, why: 'The sessions that filed the calls are named by id alone' }); }
      },

      // ── Answering in place ──────────────────────────────────────────────
      // The call page's link builder, for the materials.
      async linkIn() {
        try { if (!window.UserCallForm) await window.gh.load('alpineComponents/user-call-form.js'); this.linkKit = true; }
        catch (e) { window.__note?.(e, { where: WHERE, why: 'A call\'s materials are plain links' }); }
      },
      // THE HEADER'S FACTS ARE READ, NOT CLAIMED. For a call naming a PR:
      // its state, CI as the check runs on its head commit report it, and
      // GitHub's own mergeable_state (CallAnswer.prFacts, which asks again for
      // one GitHub has not worked out). What the session wrote when it filed
      // the call (what ships, what is loose) is its claim at filing and is not
      // re-verified: the moved count is what says it may be stale. A PR that
      // did not read keeps the reason, and is read again when next drawn.
      async readFacts(c, fresh = false) {
        const set = (f) => { this.facts[c.id] = f; this.syncCount(); };
        try { const A = await answerKit(), f = await A.prFacts(c.pr, { fresh, again: fresh ? null : set, wait: this.RECHECK_MS }); if (f) set(f); }
        catch (e) {
          set({ state: '', err: window.GH.why(e) });
          window.__note?.(e, { where: WHERE, why: 'The pull request ' + c.pr + ' is shown without its state' });
        }
      },
      loadFacts(c) {
        const f = this.facts[c?.id];
        if (c?.pr && (!f || f.err)) return asJob('pull request', () => this.readFacts(c));
      },
      // The PR's branch, opened in Activity's branch takeover: its guide,
      // verdict, files and the views it changes, where a merge is looked over.
      // Known once the PR is read; a fork's branch is outside the estate, so
      // only a branch of the PR's own repo gets the button.
      branchOf(c) {
        const f = this.facts[c?.id];
        return f?.branch && f.branchRepo === f.slug ? { repo: f.slug, name: f.branch } : null;
      },
      // From the deck, close it first and go once its history entry is
      // unwound, or the Back it pops would land after the new address.
      openBranch(c) {
        const b = this.branchOf(c);
        if (!b) return;
        if (this._deck) { afterDeck = () => this.openBranch(c); this._deck.close(); return; }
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
        try { if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js'); }
        catch (e) { window.__note?.(e, { where: WHERE, why: 'A brief\'s lettered options are shown as written' }); }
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
          this.splitFree = false;
          this.adjOpen[c.id] = !this.adjOpen[c.id]; this.noteOpen[c.id] = false; this.armed = '';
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
      // One answer line beside the call, then commented on its PR when it
      // names one, in the call page's words. The call leaves the open list. One
      // answered elsewhere since it was read here is not answered over.
      async answer(c, opt, note = '', then = '') {
        if (!opt || c.purpose === 'consultation' || this.sending[c.id]) return;
        this.sending[c.id] = opt; this.sendErr[c.id] = '';
        try {
          if (!window.TOKEN) throw new Error('no GitHub token in this browser');
          const A = await answerKit();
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
            + (adj ? ', ' + (then === 'go' ? wording('call_adjust_go') : wording('call_adjust_return'))
              : opt === 'Take' ? ', the recommendation: ' + c.recommend : '')
            + (note ? '\n\n> ' + note : '') + '\n\n_' + (c.id || '') + ', sent from the Waiting view._';
          await asJob('answer', () => A.postAnswer({ repo: c._repo, ref: c._ref || 'main', path: A.logPath(c, c._path), entry,
            seen: c.answers?.length || 0, pr: A.prOf(c.pr), comment: body }), 'tap');
          this.noteOpen[c.id] = false; this.adjOpen[c.id] = false; this.adjText[c.id] = ''; this.notes[c.id] = '';
          this.answered(c, entry);
        } catch (e) {
          this.sendErr[c.id] = 'Not sent: ' + (e?.message || e);
          if (e?.answered) this.load(true);
        }
        this.sending[c.id] = false;
      },
      // What moved since the call was filed (movedSince), counted for the header.
      // Of the other PRs it names, those closed or merged after it, by their own
      // timestamps, and how many stand open: one already merged when the call
      // was filed is not news. Read once per load, and again where some of it
      // did not read.
      async loadSince(c) {
        const was = this.since[c?.id];
        if (!c || c.kind === 'documentation' || was && !was.left) return;
        this.since[c.id] = { busy: true };
        await asJob('what moved', async () => {
          try {
            const m = await movedSince(c), prs = m.prs.map((x) => x.pr).filter(Boolean), n = (rows) => rows?.length || 0;
            this.since[c.id] = { at: new Date().toISOString(), left: window.GH.leftOut(m.unread), unread: m.unread,
              commits: n(m.commits), comments: n(m.comments), reviews: n(m.reviews), known: prs.length, open: prs.filter((x) => x.state === 'open').length,
              shut: prs.filter((x) => x.state !== 'open' && m.after(x.merged_at || x.closed_at)).length,
              files: m.files.length, changed: m.files.filter((f) => f.commits?.length).length };
          } catch (e) {   // the kit that reads a PR's address did not load
            this.since[c.id] = { at: new Date().toISOString(), left: { text: window.GH.why(e) }, unread: [{ id: c.id }] };
            window.__note?.(e, { where: WHERE, why: 'What moved since a call was filed is not counted' });
          }
        });
      },
      movedCount(c) { const s = this.since[c?.id]; return s ? ['commits', 'comments', 'reviews', 'shut', 'changed'].reduce((n, k) => n + (s[k] || 0), 0) : 0; },
      movedText(c) { return window.GH.atLeast(this.movedCount(c), this.since[c?.id]?.unread) + ' new'; },
      // The same counts as a sentence, for the moved badge's tip.
      sinceLine(c) {
        const s = this.since[c.id];
        if (!s?.at) return '';
        const of = (k, verb1, verbN) => (k === s.known ? (s.known === 1 ? 'its PR ' + verb1 : 'its ' + s.known + ' PRs ' + verbN)
                                                       : k + ' of its ' + s.known + ' PRs ' + (k === 1 ? verb1 : verbN));
        const parts = [];
        const moved = [s.commits && window.plural(s.commits, 'commit'), s.comments && window.plural(s.comments, 'comment'), s.reviews && window.plural(s.reviews, 'review')].filter(Boolean);
        if (moved.length) parts.push(moved.join(', ') + ' on ' + this.prLabel(c));
        if (s.shut) parts.push(of(s.shut, 'was closed or merged', 'were closed or merged'));
        if (s.changed) parts.push(s.changed + ' of ' + window.plural(s.files, 'file') + ' changed');
        const standing = s.open ? of(s.open, 'is still open', 'are still open') : '', cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
        return [parts.length && 'Since it was filed ' + window.GH.ago(c.created) + ': ' + parts.join('; ') + '.', standing && cap(standing) + '.',
                s.left && 'Not all of what changed since could be checked. ' + (s.left.tip || s.left.text)].filter(Boolean).join(' ');
      },
      // Which rows carry a status in the header: a call answered here.
      hasStatus(r) { return !!r && r.kind === 'call' && r.c.kind !== 'documentation'; },
      prNum(c) { return (/#(\d+)$/.exec(String(c?.pr || '')) || [])[1] || ''; },
      prTip(c) { const l = this.factsLine(c); return this.prLabel(c) + (l ? ': ' + l : ''); },
      // A PR with no checks at all draws nothing: a grey mark there read as a
      // control to tap, and said nothing the owner could act on.
      ciIcon(c) {
        const ci = this.facts[c?.id]?.ci || '';
        return !ci || ci === 'no checks' ? '' : { passing: 'ph-check-circle', running: 'ph-circle-notch', 'not read': 'ph-question' }[ci] || 'ph-x-circle';
      },
      ciTone(c) {
        const ci = this.facts[c?.id]?.ci || '';
        return { passing: 'text-success', running: 'text-warning animate-spin', 'not read': 'text-base-content/50' }[ci] || 'text-error';
      },
      ciTip(c) {
        const ci = this.facts[c?.id]?.ci || '';
        return ci === 'not read' ? 'The checks on the PR\'s latest commit could not be read.' : 'CI ' + ci + ' on the PR\'s latest commit.' + (/failing/.test(ci) && c.kind === 'merge' ? ' Merge has the session fix it first.' : '');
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
      prsLine(c) { const s = this.since[c?.id]; return s && s.known && (s.open || s.shut) ? (s.open === s.known ? '' : s.open + ' of ') + window.plural(s.known, 'PR open', 'PRs open') : ''; },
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
        if (this.linkKit) return window.UserCallForm.linkOf(l);
        return { href: l?.kind === 'pr' ? this.prUrl(l.ref) : l?.ref || '#', label: l?.label || l?.ref || '', icon: 'ph-link' };
      },
      proofOf(x) { const p = x && typeof x === 'object' ? x.proof : null; return p ? this.linkOf(p) : null; },
      shipText(x) { return this.linkKit ? window.UserCallForm.shipText(x) : ''; },
      changeOf(x) { return this.linkKit ? window.UserCallForm.changeOf(x) : { icon: '', tone: '', label: '' }; },
      prLabel(c) { const m = /^[\w.-]+\/([\w.-]+)#(\d+)$/.exec(String(c?.pr || '')); return m ? m[1] + ' #' + m[2] : String(c?.pr || ''); },
      prTone(c) { return (this.linkKit && window.UserCallForm.PR_TONE[this.facts[c.id]?.state]) || 'border-base-300'; },
      // The PR in one line: its state, CI on its head, and its size.
      factsLine(c) {
        const f = this.facts[c.id];
        if (!f) return 'reading the PR';
        if (f.err) return 'it could not be read: ' + f.err;
        const size = f.files != null ? window.plural(f.files, 'file') + ' · +' + (f.add || 0) + ' −' + (f.del || 0) : '';
        return [f.state, f.ci ? 'CI ' + f.ci : '', f.mergeable === 'clean' ? 'merges cleanly' : '', size].filter(Boolean).join(' · ');
      },
      href(c) { return U()?.href(c) || '#'; },
      // The turn that filed the call, which links back to it: the session page
      // opened at the instant the call was filed.
      sessionHref(c) { const h = U()?.sessionHref(c) || ''; return h && c.created ? h + '&at=' + encodeURIComponent(c.created) : h; },
      // In the app, the session that filed the call opens in Sessions at that
      // turn; from the deck, once the deck has closed.
      openSessionCalls(c, e) {
        if (!window.__app || !c?.session || e && !plain(e)) return;
        e?.preventDefault();
        if (this._deck) { afterDeck = () => this.openSessionCalls(c); this._deck.close(); return; }
        document.dispatchEvent(new CustomEvent('web-tools:open-session', { detail: { id: c.session, ...(c.created ? { pane: 'turns', at: c.created } : {}) } }));
      },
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
        return [c.open ? rec : 'Answered: ' + this.lastAnswer(c), this.settledAs(c), ...this.votedOn(c)].filter(Boolean).join(' · ');
      },
      // The line as drawn: a mark tells a recommendation from an answer.
      rowHtml(c) {
        const line = esc(this.rowLine(c));
        return c.open && c.recommend && c.kind !== 'merge'
          ? `<i class="ph ph-lightbulb mr-1 align-[-0.1em] text-base text-amber-600" role="img" aria-label="Recommended" data-title-tip="Recommended"></i>${line}` : line;
      },
      // The deck's subtitle: who filed the call and what they recommend, what
      // has happened since, and the call's age.
      callLine(c) {
        const n = (c.edits || []).length, asks = !['merge', 'documentation'].includes(c.kind) && c.recommend;
        return [c.consultation ? 'RfC' : '', [c.session && 'Filed by session ' + c.session, asks && 'recommends ' + asks].filter(Boolean).join(' '), this.settledAs(c).toLowerCase().replace('github', 'GitHub'),
          c.kind === 'documentation' && n ? window.plural(n, 'edit') : '', window.GH.ago(c.created), ...this.votedOn(c)].filter(Boolean).join(' · ');
      },
      settledAs(c) { return !this.settled(c) ? '' : this.facts[c.id].state === 'merged' ? 'Merged on GitHub' : 'Closed on GitHub'; },
      votedOn(c) { return this.votesOf(c).map((x) => this.whoOf(x.author) + ' ' + this.VOTE[x.vote][1] + ' ' + window.GH.ago(x.at)); },
      // The line's tip: which session filed the call, by its first ask.
      whoTip(c) {
        if (!c?.session) return '';
        const ask = String(this.sessIdx[c.session]?.ask || '').trim();
        return 'Filed by session ' + c.session + (ask ? ': "' + ask + '"' : '');
      },
      prUrl(pr) {
        const m = /^([\w.-]+\/[\w.-]+)#(\d+)$/.exec(String(pr || ''));
        return m ? window.RepoAddress.github.pull(m[1], m[2]) : '#';
      },
      lastOf(c) { const as = c.answers || []; return as[as.length - 1] || null; },
      lastAnswer(c) { const a = this.lastOf(c); return a ? a.answer : (c.status === 'closed' ? 'closed' : ''); },
      lastNote(c) { return this.lastOf(c)?.note || ''; },
      answerBy(c) { const a = this.lastOf(c); return a ? [a.by, window.GH.ago(a.at)].filter(Boolean).join(' · ') : ''; },
    };
  });
});
