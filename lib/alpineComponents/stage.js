// The stage: a cross-repo fileset staged for action (view, copy out, send to
// a repo). This component is the BENCH, the working half of the app's Stage
// view: it mounts once, fixed at the top of that view, above the rest of
// saved surfaces the estate component renders below it. One stage above any
// repo, beside Repos, since staged items each carry their own origin and the
// set never belonged to the open repo. The link is the
// transport: a #stage= fragment names a set of refs and opens the view
// preloaded with them. Ref content stays behind the viewer's token; local
// TEXT rides the link itself, gzipped into the fragment (#gz= alone for an
// all-local stage, &gz= beside a spec), so a stage that is nothing but a
// paste opens for a reader with no token and no access to any repo, which
// node/test/stage-gz-review.mjs holds with api.github.com blocked outright.
//
// docs/stage.md says what goes in, how it is read and how it leaves.
//
// A staged item is one of two kinds. A REF ({repo, ref, path}) points at a
// file that already lives in a repo; the bundle fetches it and the transfer
// copies it. A LOCAL item ({local:true, name, bytes|text}) is a file dropped
// straight into the stage, its bytes held in memory. A send reads both kinds
// and writes them in one commit. Only a local BINARY is left out of the link:
// bytes gain nothing from gzip and inflate through base64, so they have to be
// sent to a repo instead.
//
// It is made over two kits, which load first: kits/stage-link.js, the link's grammar
// and what this page was opened with, and kits/stage-intake.js, what a drop or a
// paste becomes.

// THE STAGE'S PARTS IN FILES OF THEIR OWN. This file is the staged set, the box that
// adds to it, the bundle and the send. Each part below is a file that runs when it
// is first wanted and joins this component (window.viewParts in vanilla-bundle.js
// says how). The errands are asked for as the Stage opens, a change package's card
// and the paste bar when there is one to show, and the rest on a tap.
// node/test/stage-parts.test.mjs holds the table to the files.
const STAGE_PARTS = {
  errands: { path: 'kits/stage-errands.js', ns: 'StageErrands', what: 'The errands',
    doors: ['courierIntake', 'loadErrands', 'toggleErrands', 'errandFromStore'] },
  change: { path: 'kits/stage-change.js', ns: 'StageChange', what: 'The change package', ahead: ['kits/git-change.js'],
    doors: ['verifyGitChange', 'executeGitChangeApply'] },
  dictate: { path: 'kits/stage-dictate.js', ns: 'StageDictate', what: 'Dictation', ahead: ['kits/dictate.js'],
    doors: ['dictStart'], rests: ['dictCancel'] },
  paste: { path: 'kits/stage-paste.js', ns: 'StagePaste', what: 'The rest of the paste',
    doors: ['stageMd'] },
  transform: { path: 'kits/stage-transform.js', ns: 'StageTransform', what: 'The transform workbench',
    ahead: ['alpineComponents/transform-workbench.js', 'kits/swipe-deck.js'], doors: ['openTransform'] },
  reader: { path: 'kits/stage-reader.js', ns: 'StageReader', what: 'The reader', ahead: ['kits/swipe-deck.js', 'kits/subject-channel.js'],
    doors: ['readerAt'], rests: ['_rSyncChrome'] },
  compare: { path: 'kits/stage-compare.js', ns: 'StageCompare', what: 'The comparison', needs: ['reader'],
    doors: ['openCompare'], rests: ['_cmpDrop', 'invalidateDiff'] },
};
// Where a part's markup goes, and what stands there when its file did not load:
// why, with a button that makes the call that opens it (again).
const PART_SEAT = (seat, key = '', again = '') => `<div class="contents" x-html="partSeats.${seat} || ''"></div>${key && `
                <div x-show="partErr.${key}" x-cloak class="flex flex-wrap items-center gap-2 text-base text-error" data-stage-part-error>
                  <span x-text="partErr.${key} &amp;&amp; '${STAGE_PARTS[key].what} did not load: ' + partErr.${key}"></span>
                  <button type="button" @click="${again}" class="btn btn-xs">Try again</button></div>`}`;

document.addEventListener('alpine:init', function() {
  Alpine.data('stager', function() {
    const asJob = (name, cause, fn) => window.GH.job('Stage: ' + name, cause, fn);
    const joinDir = (dir, name) => dir ? dir.replace(/\/+$/, '') + '/' + name : name;
    // The intake owns what an arriving thing becomes; the component owns what the
    // view does with it.
    const { take, takeFile, takeDrop, keyOf, textItem, extOf, KIND_WORDS } = window.StageIntake;
    const { fmtRepo } = window.StageLink;

    // The local rows' image peeks, bytes to object URL (see localPeek).
    const peekUrls = new Map();
    // The change package last parsed, and Search's last answer: both are asked
    // for again at every draw. Out here, so that keeping them draws nothing.
    let parsed = { text: '', env: null };
    let found = { q: '', trees: null, hits: [] };

    const own = {
      description: 'The staged fileset as a main-area view: dropped local files and cross-repo refs in one stage, with view/remove per item and one send/save/mint deposit',

      template: `
        <!-- A CONTAINER, so the bench reflows on the width it actually has.
             Without it the two panes below split on the WINDOW, and the window
             is the wrong question the moment the deck docks: the dock narrows
             this pane through --deck-dock-left and leaves the window where it
             was, so a wide window with a narrow pane still matches the wide
             breakpoint, lays out an aside too big for the pane, and paints it
             over the deposit column. Same fix and same reason as the Docs tab
             (lib/alpineComponents/map.js). -->
        <!-- The Stage takes every file and text drag (data-own-drop), so the
             app's cue and dock zones stand down over it and the bench's
             own cue is the one lit (inquiries/app-link-drop-jur75f.md). -->
        <div class="@container relative min-h-[55vh]" data-own-drop="files text"
             @dragenter.prevent="_dragDepth++"
             @dragover.prevent
             @dragleave.prevent="_dragDepth = Math.max(0, _dragDepth - 1)"
             @drop.prevent="onPageDrop($event)">

          <!-- The Stage split is keyed to this view's CONTAINER, not the
               window: a docked reader can narrow the view without changing
               the viewport. Below 42rem the old single-column flow remains;
               above it the shared drag-splitter handle gets a real track between
               the two panes, and --stage-aside-width records a reader's own
               allocation. -->
          <style>
            .stage-panes{display:grid;grid-template-columns:minmax(0,1fr);row-gap:1rem}
            .stage-split{display:none}
            @container (min-width:42rem){
              .stage-panes{grid-template-columns:minmax(0,1fr) 6px minmax(0,var(--stage-aside-width,clamp(22rem,calc(25cqw + 10rem),30rem)));column-gap:5px}
              .stage-split{display:flex;align-self:stretch;min-height:12rem}
            }
          </style>

          <!-- Browse-to-add, the click path for the whole-page drop. -->
          <input type="file" multiple x-ref="fileInput" class="hidden" @change="onBrowse($event)">

          <!-- No title row and no mode pill. The bench mounts under the Stage
               view's own "Stage" heading (lib/alpineComponents/estate.js),
               which names the place and, when the set came from a saved
               surface, says which one. A title here would be the second copy.
               The stage-wide actions sit on the thing they act on.

               NO EMPTY-STATE DROP BOX. The whole VIEW takes the drop (@drop
               on the root above) and Add file and Paste live in the aside, so
               a dashed "drop files here" panel carries no capability of its
               own: only a caption ABOUT the destination, standing where the
               real sections belong. Both sections render from the start,
               empty, so an aimed stage IS its aim and a reader sees the two
               things a deposit needs (where it goes, what is in it) before
               supplying either. -->
          <!-- Two panes: the lens (Out, and what is asked of you) leads;
               staged items and the adder sit beside it on desktop, below it on
               mobile. The lens is what you came to do; the rest is supply. -->
          <!-- The aside's track GROWS WITH THE VIEWPORT past lg. It was a flat
               20rem at every width above the breakpoint, which is a phone
               measurement that never learned about desktops: the lens column
               absorbed all the extra space while holding one picker and a
               button, and the aside stayed at its narrowest just as the screen
               got widest. The aside is the column with lists in it, so it is
               the one that can spend width. -->
          <!-- The thresholds are the CONTAINER's, so each one is the aside's
               own width plus the gap plus a lens column worth having: 22rem of
               aside wants 42rem of pane, 26rem wants 64rem, 30rem wants 80rem.
               A pane narrower than the first stacks, which is what a phone has
               always done and what a docked pane needs for the same reason. -->
          <div x-ref="splitFrame" class="stage-panes items-start" data-pattern="tool">

            <!-- MAIN: the lens. -->
            <div class="flex flex-col gap-2 min-w-0">
              <div class="flex flex-col gap-2">
                ${PART_SEAT('courier')}
                ${PART_SEAT('change', 'change', "verifyGitChange()")}

                <!-- NO LENS STRIP. Out and Diff are not two views of one
                     thing: Out is where the set LEAVES (bundle, send), and a
                     diff is a way to READ two of its files. Reading happens
                     where reading happens, in the reader, which already walks
                     the staged set and can therefore pair two of it without a
                     second set of controls. So this side keeps only the
                     deposit surface, and it needs no tab to name it. -->
                <div class="flex items-center justify-between gap-2 border-b border-base-300 pb-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="flex items-center gap-1.5 text-base font-medium text-base-content/70 shrink-0">
                      <i class="ph ph-export text-lg"></i>Out</span>
                    <span class="opacity-60 font-mono text-base truncate" x-text="bundleStat"></span>
                  </div>
                  <!-- What acts on the BUNDLE. What acts on the staged SET
                       (add, link, save, clear) sits on the set, in the aside.

                       NO SHOW-THE-BLOCK TOGGLE. The bundle is something you
                       send somewhere else, so the three verbs that leave with
                       it are the whole surface; reading a wall of concatenated
                       files here answered no question the staged list and the
                       reader do not answer better. The size still reads out,
                       which is the part of "show me the block" anyone wanted. -->
                  <!-- Disabled rather than hidden on an empty stage: the row
                       is the same row whether or not anything is in it, and a
                       control that appears only after the fact reads as a new
                       feature rather than one that was waiting. -->
                  <div class="flex items-center gap-0.5 shrink-0">
                    <button @click="rebuild()" :disabled="bundleBusy || !items.length" class="btn btn-square btn-ghost" data-title-tip="Refresh">
                      <i class="ph text-xl" :class="bundleBusy ? 'ph-circle-notch animate-spin' : 'ph-arrows-clockwise'"></i>
                    </button>
                    <button @click="copyBundle()" :disabled="!items.length" class="btn btn-square btn-ghost" data-title-tip="Copy the concatenated block">
                      <i class="ph text-xl" :class="bundleCopied ? 'ph-check' : 'ph-copy'"></i>
                    </button>
                    <button @click="download()" :disabled="!items.length" class="btn btn-square btn-ghost" data-title-tip="Download the concatenated block">
                      <i class="ph ph-download-simple text-xl"></i>
                    </button>
                  </div>
                </div>

                <!-- Send: destination via the dir-mode picker; two-tap arm. -->
                <div class="flex items-center gap-1.5 flex-wrap">
                  <!-- The picker's value option is what makes a dest= link
                       legible on arrival: the picker owns its trigger label,
                       so a destination set from the link showed the
                       placeholder and the stage looked unaimed. Safe to read
                       here because the stager's init sets destSpec
                       synchronously and only then does $nextTick walk this
                       subtree. (No backticks in this comment: the whole
                       template is one backtick-delimited literal, so a stray
                       pair ends the string and the markup after it parses as
                       JS.) -->
                  <div class="grow min-w-48" @path-pick="destSpec = $event.detail.spec">
                    <div x-ref="destPicker" x-data="pathPicker({ mode: 'dir', roots: () => pickerRoots(), value: destSpec, placeholder: 'Send to: pick a repo folder' })"></div>
                  </div>
                  <button @click="send()" :disabled="sending || !destSpec.trim() || !items.length"
                          class="btn gap-1" :class="sendArmed ? 'btn-error' : 'btn-primary'">
                    <i class="ph" :class="sending ? 'ph-circle-notch animate-spin' : (gitChangeItem ? 'ph-git-commit' : 'ph-paper-plane-tilt')"></i>
                    <span x-text="sendLabel"></span>
                  </button>
                </div>

                ${PART_SEAT('changeOptions')}

                <!-- DECLARED destinations, one tap each. The picker above lists
                     every folder that EXISTS, which is a different claim: these
                     are the ones a repo says are for receiving. The distinction
                     is the whole point of the strip. A browser offers plausible
                     folders and cannot tell you which one is drained, so a
                     deposit lands somewhere reasonable and is never seen
                     again. Absent when nothing is declared, so a repo with no
                     pill is visibly missing a declaration rather than quietly
                     defaulting. -->
                <div x-show="destPills.length" class="flex items-center gap-1 flex-wrap">
                  <i class="ph ph-tray-arrow-down text-base opacity-50 shrink-0"
                     data-title-tip="Declared inboxes"></i>
                  <template x-for="p in destPills" :key="p.spec">
                    <button type="button" @click="aim(p.spec)" :data-title-tip="p.spec"
                            class="btn btn-xs gap-1 font-normal"
                            :class="destSpec === p.spec ? 'btn-primary' : 'btn-ghost border border-base-300'">
                      <i class="ph shrink-0 opacity-70" :class="p.kind === 'repo' ? 'ph-package' : 'ph-kanban'"></i>
                      <span x-text="p.label"></span>
                      <span class="font-mono opacity-60" x-text="p.dir"></span>
                    </button>
                  </template>
                </div>

                <div class="flex items-center justify-end gap-2 flex-wrap">
                  <span class="text-base font-mono opacity-60 truncate" x-text="sendStatus"></span>
                </div>

                ${PART_SEAT('errands', 'errands', "courierIntake(); loadErrands()")}
              </div>
            </div>

            <!-- Same house handle as the docked swipe-deck. It is a real grid
                 item rather than an absolutely-positioned decoration, so its
                 centre is the boundary the two pane sizes are measured from. -->
            <!-- The aside's share of the frame, in percent: at least 18rem
                 (288px) so the staged rows and their action strip stay useful,
                 and the same floor kept for Out, plus the line and its two
                 gaps (304px). -->
            <div x-ref="splitHandle" class="stage-split"
                 x-data="dragSplitter({ axis: 'col', from: 'end', unit: '%', sets: '--stage-aside-width', store: 'stageAsidePct', label: 'Resize the Stage panes',
                   min: (el, w) => Math.min(50, Math.ceil(288 / (w || 1) * 100)),
                   max: (el, w) => Math.max(Math.min(50, Math.ceil(288 / (w || 1) * 100)), Math.floor(((w || 1) - 304) / (w || 1) * 100)) })"></div>

            <!-- ASIDE: what is staged, then where to get more. -->
            <div x-ref="splitAside" class="flex flex-col gap-3 min-w-0">

              <!-- Staged items, grouped by source repo@ref, then local. Shown
                   from the start (empty) for the reason above: the section a
                   reader is about to fill should be visible before they fill
                   it. Its set actions disable while there is nothing to act
                   on. -->
              <div class="flex flex-col gap-1.5">
                <!-- The label row carries the set's own actions, in the order
                     they escalate: a link serializes it into a URL, a sweep
                     empties it. Both act on exactly the list beneath them,
                     where the per-item x already removes one. Send lives with the bundle instead,
                     since it moves file CONTENTS into a folder, where these
                     move the LIST; putting them in one row read as variations
                     on each other when they are unrelated acts. -->
                <div class="flex items-center gap-1 text-base font-semibold uppercase tracking-wide text-base-content/40">
                  Staged<span class="normal-case tracking-normal opacity-70" x-text="' · ' + items.length"></span>
                  <div class="grow"></div>
                  <!-- The GLYPHS match the row above (text-xl); the BOXES stay
                       btn-sm. This many default-size buttons plus the label
                       overflow the sidebar, wrapping the row and clipping the
                       last one. The icon is what reads as size, so growing it
                       and leaving the box compact answers the complaint
                       without the wrap.
                       Attach and Paste put material DIRECTLY into this list;
                       everything under Add is a finder over repo files that
                       happens to end in the same place. -->
                  <button @click="$refs.fileInput.click()" class="btn btn-square btn-ghost btn-sm hover:text-primary"
                          data-title-tip="Attach a local file (or drop one anywhere on this view)">
                    <i class="ph ph-paperclip text-xl"></i>
                  </button>
                  <button @click="pasteIn()" class="btn btn-square btn-ghost btn-sm hover:text-primary"
                          data-title-tip="Paste the clipboard as a staged file (or as refs, one per line)">
                    <i class="ph ph-clipboard-text text-xl"></i>
                  </button>
                  <!-- Third intake, same row and the same destination: a file
                       that exists nowhere yet, spoken instead of pasted. The
                       button is hidden rather than disabled where the browser
                       has no recognizer, since a control that can never work
                       is not information. -->
                  <button x-show="dictAvail" @click="dictOpen ? dictCancel() : dictStart()"
                          class="btn btn-square btn-ghost btn-sm"
                          :class="dictOpen ? 'text-error' : 'hover:text-primary'"
                          data-title-tip="Dictate a staged file">
                    <i class="ph text-xl" :class="dictOpen ? 'ph-x' : 'ph-microphone'"></i>
                  </button>
                  <!-- Fourth intake, and the one that was invisible: material
                       on a page no session can reach, carried here by a
                       bookmarklet you run ON that page. The button cannot
                       fetch anything, since reaching the page is the whole
                       capability the app lacks; it shows what is open and
                       hands over the pointer. -->
                  <button @click="toggleErrands()" class="btn btn-square btn-ghost btn-sm" data-slot="frame:panel-toggle"
                          :class="errandsOpen ? 'text-primary' : 'hover:text-primary'"
                          data-title-tip="Errands: what sessions need your browser for, and the courier bookmarklet">
                    <i class="ph ph-moped text-xl"></i>
                  </button>
                  <div class="w-px self-stretch bg-base-300 mx-0.5"></div>
                  <button @click="copyLink()" :disabled="!items.length" class="btn btn-square btn-ghost btn-sm hover:text-primary"
                          data-title-tip="Copy a link that reopens these files. Pasted text travels in the link; images and other binaries do not.">
                    <i class="ph text-xl" :class="linkCopied ? 'ph-check' : 'ph-link'"></i>
                  </button>
                  <button @click="clearAll()" :disabled="!items.length" class="btn btn-square btn-ghost btn-sm hover:text-error" data-title-tip="Clear the stage">
                    <i class="ph ph-broom text-xl"></i>
                  </button>
                </div>

                ${PART_SEAT('dictate', 'dictate', "dictStart()")}

                <!-- Where the items will appear, saying what puts them there. A
                     tap pastes, as the clipboard button above does, since
                     an empty box reads as the place to put something. -->
                <button x-show="!items.length && !dictOpen && !offers.length" @click="pasteIn()"
                        class="block w-full border border-dashed border-base-300 rounded-lg px-3 py-4 text-center text-base text-base-content/50 cursor-pointer transition-colors hover:border-primary/50 hover:bg-primary/5 hover:text-base-content/70">
                  Paste here, drop a file anywhere, or use Add below.
                </button>

                <!-- WHAT ELSE COULD TAKE THIS. A sibling of the flavors bar
                     below and deliberately not merged into it: that bar offers
                     other readings of one paste, this offers another TOOL for
                     what was already read, and collapsing the two would make
                     "carried" mean two things. Same grammar though, a chip that
                     costs nothing to ignore, because the answer to "should this
                     go to the workbench" is usually no and a dialog would ask
                     it every time.

                     One row per staged item that qualifies, since a stage holds
                     several and only some are transform-shaped. -->
                <div x-show="transformables.length" x-cloak
                     class="border border-secondary/30 bg-secondary/10 rounded-lg px-2.5 py-2 flex flex-col gap-1.5">
                  <div class="flex items-center gap-1.5 text-base text-base-content/60">
                    <i class="ph ph-function text-secondary"></i>
                    <span>Transform could take</span>
                  </div>
                  <div class="flex flex-wrap gap-1">
                    <template x-for="t in transformables" :key="t.key">
                      <button @click="openTransform(t.item)"
                              :data-title-tip="t.title"
                              class="badge badge-outline badge-lg gap-1.5 cursor-pointer hover:badge-secondary h-auto py-1">
                        <i class="ph text-sm" :class="tfBusy ? 'ph-circle-notch animate-spin' : 'ph-arrow-square-out'"></i>
                        <span class="font-mono" x-text="t.item.name"></span>
                        <span class="opacity-50" x-text="t.label"></span>
                      </button>
                    </template>
                  </div>
                </div>

                ${PART_SEAT('paste', 'paste', "openPart('paste')")}
                <!-- THE NOTE EDITOR, one panel above the staged set rather than
                     a field inside a row. A note can be about a ref or about a
                     local file, and those are drawn in two different lists, so
                     one panel is also the only place that serves both without
                     being written twice. Enter inserts a newline, because this
                     is prose; the commit is the button or Cmd/Ctrl-Enter. -->
                <template x-if="noteSubject">
                  <div class="border border-primary/40 rounded-lg bg-base-100 p-2 flex flex-col gap-2">
                    <div class="flex items-center gap-1.5 text-base min-w-0">
                      <i class="ph ph-chat-teardrop-text text-primary shrink-0"></i>
                      <span class="opacity-60 shrink-0">Note on</span>
                      <span class="truncate font-mono"
                            x-text="noteSubject.path || noteSubject.name"></span>
                    </div>
                    <textarea x-ref="noteInput" x-model="noteDraft" rows="4"
                              @keydown.escape.prevent.stop="cancelNote()"
                              @keydown.enter.meta.prevent="commitNote()"
                              @keydown.enter.ctrl.prevent="commitNote()"
                              placeholder="What is this file, and why is it going there?"
                              class="textarea textarea-bordered w-full text-lg sm:text-base leading-relaxed"></textarea>
                    <div class="flex items-center gap-2">
                      <!-- The deposited name, shown rather than explained: the
                           whole convention is that the pair is legible by name,
                           so the one place to prove it is where the note is
                           written. -->
                      <span class="font-mono text-sm opacity-50 truncate"
                            x-text="noteName(noteSubject)"></span>
                      <span class="grow"></span>
                      <button @click="cancelNote()" class="btn btn-ghost btn-sm">Cancel</button>
                      <button @click="commitNote()" class="btn btn-primary btn-sm"
                              x-text="noteDraft.trim() ? 'Save note' : 'Remove note'"></button>
                    </div>
                  </div>
                </template>
                <template x-for="g in groups" :key="g.key">
                  <div class="border border-base-300 rounded-lg bg-base-100 overflow-hidden">
                    <div class="px-2.5 py-1 bg-base-200/60 font-mono text-base flex items-center gap-1.5">
                      <i class="ph ph-git-branch opacity-60 shrink-0"></i><span class="truncate" x-text="g.key"></span>
                      <span class="opacity-40 shrink-0" x-text="'· ' + g.items.length"></span>
                    </div>
                    <div class="p-1">
                      <template x-for="it in g.items" :key="itemKey(it)">
                        <div class="group flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-base-200 text-base">
                          <button @click="view(it)" class="flex items-center gap-1.5 min-w-0 cursor-pointer hover:text-primary text-left">
                            <i class="ph ph-file text-info shrink-0"></i>
                            <span class="truncate font-mono text-base" x-text="it.path"></span>
                          </button>
                          <div class="grow"></div>
                          <!-- A ref takes a note as readily as a local file
                               does, and it is the case where one is worth most:
                               a copied file lands under its own name and the
                               deposit keeps no record of the repo it came from,
                               so without the note's source line the origin
                               is simply gone. Filled where a note exists, so
                               the row says whether there is one to read. -->
                          <button @click="startNote(it)" :data-title-tip="noteLabel(it)"
                                  class="btn btn-ghost w-5 h-5 min-h-0 p-0 shrink-0 hover:text-primary"
                                  :class="noteOf(it) ? 'text-primary opacity-100' : 'opacity-30 hover:opacity-100'">
                            <i :class="noteOf(it) ? 'ph-fill ph-chat-teardrop-text' : 'ph ph-chat-teardrop-text'"></i>
                          </button>
                          <!-- The row's jump-over, at the item's OWN repo@ref
                               rather than the shell's: a stage is cross-repo by
                               construction. -->
                          <a :href="itemGh(it)" :data-peek="itemPeek(it)" target="_blank" rel="noopener"
                             :data-title-tip="itemKey(it) + ' on GitHub'"
                             class="opacity-0 group-hover:opacity-100 focus:opacity-100 text-base-content/30 hover:text-primary transition-opacity shrink-0">
                            <i class="ph ph-github-logo"></i></a>
                          <button @click="rm(it)"
                                  class="btn btn-ghost w-5 h-5 min-h-0 p-0 opacity-30 hover:opacity-100 hover:text-error shrink-0">
                            <i class="ph ph-x"></i>
                          </button>
                        </div>
                      </template>
                    </div>
                  </div>
                </template>

                <div x-show="localItems.length" class="border border-base-300 rounded-lg bg-base-100 overflow-hidden">
                  <div class="px-2.5 py-1 bg-base-200/60 font-mono text-base flex items-center gap-1.5">
                    <i class="ph ph-upload-simple opacity-60 shrink-0"></i><span>local</span>
                    <span class="opacity-40" x-text="'· ' + localItems.length"></span>
                  </div>
                  <div class="p-1">
                    <template x-for="it in localItems" :key="itemKey(it)">
                      <div class="group flex items-center gap-2 px-2 py-1 rounded hover:bg-base-200 text-base">
                        <!-- RENAMING REPLACES THE ROW'S OPENER rather than
                             sitting beside it: the input is the name, in the
                             same place and the same font, so nothing on the
                             row moves when it opens and there is never both a
                             name and a field claiming to be it. Only one row
                             renames at a time, which is what lets the input
                             carry a single x-ref inside an x-for. -->
                        <template x-if="renameId === it.id">
                          <input x-ref="renameInput" x-model="renameDraft" type="text"
                                 @keydown.enter.prevent="commitRename()"
                                 @keydown.escape.prevent.stop="cancelRename()"
                                 @blur="commitRename()"
                                 autocomplete="off" autocapitalize="off" spellcheck="false"
                                 class="input input-bordered input-sm grow min-w-0 font-mono text-lg sm:text-base">
                        </template>
                        <template x-if="renameId !== it.id">
                          <button @click="view(it)" :data-peek="localPeek(it)"
                                  class="flex items-center gap-1.5 min-w-0 grow cursor-pointer hover:text-primary text-left">
                            <!-- A note draws as a note. It is an ordinary local
                                 file and deposits as one, so it keeps its row
                                 rather than hiding inside its subject's, but
                                 the icon says which of the two it is without
                                 reading the name. -->
                            <i class="ph shrink-0"
                               :class="it.isGitChange ? 'ph-git-commit text-primary' : (it.noteFor ? 'ph-chat-teardrop-text text-primary' : 'ph-file-dashed text-warning')"></i>
                            <!-- THE EXTENSION IS DRAWN SEPARATELY so a GUESSED
                                 one can look guessed: dotted where the sniff
                                 chose it, plain where a file, a clipboard MIME
                                 type, or a link payload stated it. Dotted and
                                 NOT dimmed, since dimming an extension makes
                                 it harder to notice and the whole point is to
                                 draw the eye to it. The name is otherwise unchanged, and the
                                 two spans sit inside one truncate box so a long
                                 name still ellipsises as one string. This is
                                 the whole marker: the correction it points at
                                 is the pencil, already one tap to its right. -->
                            <span class="truncate font-mono text-base"><span x-text="nameParts(it)[0]"></span><span
                                  x-text="nameParts(it)[1]"
                                  :class="it.sniffed ? 'underline decoration-dotted underline-offset-2' : ''"></span></span>
                            <span x-show="it.isGitChange" class="badge badge-xs badge-primary font-mono shrink-0">git-change</span>
                            <span class="opacity-50 shrink-0 text-base" x-text="fmtSize(it.size)"></span>
                          </button>
                        </template>
                        <!-- Always drawn at low opacity, never hover-revealed:
                             the ref row's GitHub jump-over can hide behind a
                             hover because the row itself is a link to the same
                             place, but a name that cannot be corrected on a
                             phone is the defect this fixes. -->
                        <!-- A note row carries no bubble of its own: a note
                             about a note is a thing this design has no answer
                             for and no call for. -->
                        <button x-show="renameId !== it.id && !it.noteFor" @click="startNote(it)"
                                :data-title-tip="noteLabel(it)"
                                class="btn btn-ghost w-5 h-5 min-h-0 p-0 shrink-0 hover:text-primary"
                                :class="noteOf(it) ? 'text-primary opacity-100' : 'opacity-30 hover:opacity-100'">
                          <i :class="noteOf(it) ? 'ph-fill ph-chat-teardrop-text' : 'ph ph-chat-teardrop-text'"></i>
                        </button>
                        <button x-show="renameId !== it.id" @click="startRename(it)"
                                :data-title-tip="'Rename (the extension picks the preview mode and rides into the'
                                        + ' deposited path)' + (it.sniffed ? '. This type was guessed from the content.' : '')"
                                class="btn btn-ghost w-5 h-5 min-h-0 p-0 opacity-30 hover:opacity-100 hover:text-primary shrink-0">
                          <i class="ph ph-pencil-simple"></i>
                        </button>
                        <button @click="rm(it)"
                                class="btn btn-ghost w-5 h-5 min-h-0 p-0 opacity-30 hover:opacity-100 hover:text-error shrink-0">
                          <i class="ph ph-x"></i>
                        </button>
                      </div>
                    </template>
                  </div>
                </div>
              </div>

              <!-- ── Add: three pills ────────────────────────────────────────
                   Browse, Recent, and Search share one corpus (addRoots) and
                   one outcome (a staged ref), but they are not one question.
                   Folding them into a single query box put recent files in the
                   same list as the repos you navigate, and a list that is half
                   "places to go" and half "things that happened" reads as
                   neither. They are three panes behind the app's segmented
                   pill, the same control the Stage, Activity, and Map use.

                   The part of one box that was about cost rather than layout
                   survives: BROWSE AND SEARCH SHARE ONE TREE CACHE. Entering
                   a repo reads its tree and Search reads only what is still
                   missing, so browsing pays
                   for searching in advance instead of the two each fetching
                   the same thing. The pill tap is the gate on that cost, which
                   is what a tap is for and what a keystroke is not. -->
              <div class="flex flex-col gap-1.5">
                <div class="flex items-center gap-1 text-base font-semibold uppercase tracking-wide text-base-content/40">
                  Add
                  <div class="grow"></div>
                  <button x-show="addTab === 'recent'" @click="loadRecent(true)" class="btn btn-square btn-ghost btn-sm hover:text-primary" data-title-tip="Refresh recent">
                    <i class="ph text-base" :class="recentLoading ? 'ph-circle-notch animate-spin' : 'ph-arrows-clockwise'"></i>
                  </button>
                  <button @click="recentOpen = !recentOpen" class="btn btn-square btn-ghost btn-sm" data-title-tip="Collapse">
                    <i class="ph ph-caret-down text-base transition-transform" :class="!recentOpen && '-rotate-90'"></i>
                  </button>
                </div>

                <div class="flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5 w-fit flex-wrap" role="tablist" data-slot="frame:subtabs">
                  <button role="tab" @click="addTab = 'browse'"
                          class="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                          :class="addTab === 'browse' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                    <i class="ph ph-folder-open text-lg"></i>Browse</button>
                  <button role="tab" @click="addTab = 'recent'"
                          class="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                          :class="addTab === 'recent' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                    <i class="ph ph-clock-counter-clockwise text-lg"></i>Recent
                    <span x-show="recent.length" class="font-mono text-sm opacity-60" x-text="recent.length"></span></button>
                  <button role="tab" @click="addTab = 'search'; loadAllTrees()"
                          class="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                          :class="addTab === 'search' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                    <i class="ph ph-magnifying-glass text-lg"></i>Search</button>
                </div>

                <!-- BROWSE: repos, then folders, then files. Crumbs walk back
                     up; the house returns to the roots. No text input, which is
                     path-picker's rule and its reason: an input invites iOS's
                     focus zoom for what is entirely navigation. -->
                <div x-show="recentOpen && addTab === 'browse' && addScope" class="flex items-center gap-0.5 flex-wrap text-base">
                  <button @click="addUp(-1)" class="px-1.5 py-0.5 rounded hover:bg-base-200 text-base-content/50 hover:text-primary" data-title-tip="All repos">
                    <i class="ph ph-house"></i></button>
                  <template x-for="(c, i) in addCrumbs()" :key="i">
                    <div class="flex items-center gap-0.5 min-w-0">
                      <i class="ph ph-caret-right text-base-content/20 text-sm"></i>
                      <button @click="addUp(i)" class="px-1.5 py-0.5 rounded hover:bg-base-200 truncate font-mono"
                              :class="i === addCrumbs().length - 1 ? 'text-base-content/70' : 'text-base-content/40 hover:text-primary'"
                              x-text="c.label"></button>
                    </div>
                  </template>
                  <div class="grow"></div>
                  <span x-show="addTruncated" class="text-base-content/40" data-title-tip="This repo's tree is too large to list in full">partial</span>
                </div>

                <div x-show="recentOpen && addTab === 'recent' && rootRepos.length > recentRepos.length" class="text-sm text-base-content/50"
                     x-text="'From ' + recentRepos.length + ' of ' + rootRepos.length + ' repositories'"></div>
                <div x-show="recentOpen && addTab === 'search' && searchHits().length > 100" class="text-sm text-base-content/50"
                     x-text="'100 of ' + searchHits().length"></div>

                <!-- RECENT: the cross-repo sweep, with its own repo filter.
                     Badges, not tabs: they narrow one list rather than swapping
                     panes, and reading as a different control is the point. -->
                <div x-show="recentOpen && addTab === 'recent' && repoPills().length > 1" class="flex flex-wrap gap-1" data-slot="frame:rail-filter">
                  <template x-for="pl in repoPills()" :key="pl.repo">
                    <button @click="togglePill(pl.repo)"
                            class="badge badge-sm cursor-pointer gap-1 transition-opacity"
                            :class="pillSel === pl.repo ? 'badge-primary' : pillSel ? 'badge-ghost opacity-40' : 'badge-ghost'">
                      <span x-text="shortRepo(pl.repo)"></span>
                      <span class="opacity-60" x-text="pl.n"></span>
                    </button>
                  </template>
                </div>

                <!-- SEARCH: filename-contains across every root repo. 16px
                     below sm so iOS does not zoom on focus, and never
                     autofocused. Matching is local per keystroke; the trees it
                     reads were paid for when this pill was tapped. -->
                <label x-show="recentOpen && addTab === 'search'" class="input input-bordered flex items-center gap-2" data-slot="frame:search">
                  <i class="ph ph-magnifying-glass opacity-50"></i>
                  <input x-model="addQ" type="text" placeholder="File name contains…"
                         autocomplete="off" autocapitalize="off" spellcheck="false"
                         class="grow font-mono text-lg sm:text-base">
                  <button x-show="addQ" @click="addQ = ''" class="opacity-40 hover:opacity-100 shrink-0" data-title-tip="Clear">
                    <i class="ph ph-x-circle"></i></button>
                </label>

                <div x-show="recentOpen && addBusy" class="flex justify-center py-4">
                  <span class="loading loading-dots loading-md opacity-30"></span>
                </div>

                <!-- The cap earns its keep on a phone, where an unbounded list
                     pushes everything below it off the screen. Above lg there
                     is nothing below it to push, so 18rem was cutting the list
                     off against empty page: the same phone measurement the
                     grid track above carried, in the one pane whose whole job
                     is showing rows. It still scrolls, it just stops being the
                     binding constraint before the viewport is. -->
                <div x-show="recentOpen" class="flex flex-col max-h-72 lg:max-h-[28rem] xl:max-h-[34rem] overflow-y-auto overscroll-contain rounded-lg">
                  <template x-for="row in addRows()" :key="row.key">
                    <div class="group flex items-center rounded-lg hover:bg-base-200 transition-colors">
                      <!-- One row shape for all three panes, and the icon says
                           what the tap does: a caret descends, a plus stages, a
                           check unstages. The GitHub jump rides beside the
                           button, since an anchor inside a button is not a
                           control. -->
                      <button @click="addPick(row)"
                              class="flex items-center gap-2.5 px-2 py-1.5 min-w-0 flex-1 text-left">
                        <i class="ph text-lg shrink-0" :class="addRowIcon(row)"></i>
                        <div class="min-w-0 flex-1">
                          <div class="flex items-baseline justify-between gap-2">
                            <span class="truncate font-mono text-base" x-text="row.label"></span>
                            <span x-show="row.date" class="shrink-0 text-base opacity-50" x-text="window.GH.ago(row.date)"></span>
                          </div>
                          <div x-show="row.sub" class="truncate font-mono text-base opacity-50"
                               :data-title-tip="row.title" x-text="row.sub"></div>
                        </div>
                        <i x-show="row.kind === 'repo' || row.kind === 'dir'"
                           class="ph ph-caret-right text-base-content/20 shrink-0"></i>
                      </button>
                      <a x-show="row.kind === 'file'" :href="itemGh(row)" :data-peek="itemPeek(row)" target="_blank" rel="noopener"
                         :data-title-tip="row.title + ' on GitHub'"
                         class="px-2 py-1.5 opacity-0 group-hover:opacity-100 focus:opacity-100 text-base-content/30 hover:text-primary transition-opacity shrink-0">
                        <i class="ph ph-github-logo"></i></a>
                    </div>
                  </template>

                  <div x-show="addErr" class="px-2 py-1.5 text-base text-error whitespace-pre-wrap" x-text="addErr"></div>
                  <div x-show="addEmpty" class="py-4 text-center text-base text-base-content/50" x-text="addEmpty"></div>
                </div>
              </div>
            </div>
          </div>

          <!-- THE PREVIEW IS NOT HERE. It is a swipe-deck takeover, opened from
               readerAt() below and mounted on document.body by the kit, so
               there is no markup for it in this template. kits/swipe-deck.js
               owns the header title and subtitle, the touch swipe, the arrow
               keys, the jump-out link, history-backed dismissal and correct
               nesting. -->

          <!-- Whole-view drag cue: purely visual (pointer-events-none), so the
               drop lands on the root handler beneath it. -->
          <div x-show="_dragDepth > 0" x-cloak
               class="pointer-events-none absolute inset-0 z-40 rounded-xl border-2 border-dashed border-primary bg-primary/10 flex items-center justify-center">
            <div class="flex items-center gap-2 text-primary font-medium">
              <i class="ph ph-tray-arrow-down text-2xl"></i>Drop to stage
            </div>
          </div>
        </div>`,

      destSpec: '',
      // The reader is a POSITION in the stage: { i, name, note }. The deck
      // owns the walking, so this is all the component still needs to know:
      // which item the header is naming. `_rDeck` is the kit's handle, and its
      // being null is also the test for "closed", since the deck can be
      // dismissed four ways (✕, Escape, Back, a parent cascading) and onClose
      // is the only one of them this component sees.
      //
      // `_cmpDeck` is the COMPARISON, one level down when it is open. It is a
      // second handle rather than a mode on the first, so that leaving it means
      // going back rather than toggling: see openCompare.
      reader: null,
      // A local item's name is authored nowhere: a drop takes the file's own
      // name, a paste and a dictation get one sniffed from the first few
      // characters, and that guess is what the deposit writes. `renameId` is
      // the one row whose name is open for editing; `renameDraft` is its value
      // until Enter or a blur commits it.
      renameId: null,
      renameDraft: '',
      // The note editor is keyed on the SUBJECT'S KEY rather than on an id,
      // because a note can be about a ref as readily as about a local file and
      // only a ref has no id. One subject edits at a time, which is what lets
      // the panel below keep a single x-ref.
      noteId: null,
      noteDraft: '',
      recent: [],          // [{repo, ref, path, date}] merged across root repos
      recentOpen: true,    // header toggles; the list scrolls inside its box
      recentLoading: false,
      recentErr: null,     // the repositories whose commits did not read: { text, tip }
      _recentLoaded: false,
      // ── Add: three panes ───────────────────────────────────────────────
      // Browse (addScope), Recent (pillSel), Search (addQ). Each pane owns its
      // own state and reads none of the others': they are three questions, and
      // the template above says why one box cannot ask them.
      addTab: 'recent',    // 'browse' | 'recent' | 'search'
      addQ: '',            // Search only
      addScope: null,      // Browse only: null | {repo, ref, dir}
      pillSel: '',         // Recent only: single-select repo filter ('' = all)
      // One recursive tree per repo, keyed by repo, filled from either
      // direction: descending into a repo loads its tree, and the deep search
      // loads whatever is still missing. Sharing the cache is what makes the
      // escalation get cheaper the more you have browsed.
      trees: {},           // {repo@ref: {paths:[…], truncated:bool}}
      treeErrs: {},        // {repo@ref: why its last read failed}; cleared by a read that works
      _treeReads: {},      // {repo@ref: the read in flight}
      deepBusy: false,     // the escalation is in flight (all remaining repos)
      diffA: 0, diffB: 0,  // staged-item indexes for the compare shown NOW
      _cmpPair: null,      // the two items last compared, by key, for the link
      linkPrompts: [],     // bespoke review asks carried on the opening #stage= link
      linkMode: '',        // the opening link's intent: 'diff', 'read', or ''
      _linkCmp: '',        // a link's compare pick, held until its item is staged
      _dragDepth: 0,       // whole-view drag counter (nested enter/leave safe)
      _autoDiffed: false,  // a diff-mode link auto-runs its diff once
      sending: false,
      sendArmed: false,
      resolvedDest: null,   // destination after any inbox resolution, for the label
      _inboxCache: {},      // repo -> box|null, one manifest read per repo per session
      errandsOpen: false,   // the errand panel is up (kits/stage-errands.js)
      sendStatus: '',
      linkCopied: false,
      dictOpen: false,      // the dictation bar is up (kits/stage-dictate.js)
      // The staged repository files' text by itemKey, so a remove and re-add
      // reads nothing again, and the reason for each that did not read. The
      // concatenated block is made from them when it is asked for.
      _cache: {},
      _unread: {},
      bundleBusy: false,
      bundleCopied: false,
      // The Stage's standing desktop allocation. Null means the fluid CSS
      // default above; once moved it becomes the percentage occupied by the
      // right-hand staged-items pane. The gesture and accessibility contract
      // stay in kits/drag-splitter.js, shared with the swipe-deck.

      init() {
        this.$root.__stager = this;
        window.mountTemplate(this);
        // The Recent sweep can just run: the bench mounts on the first visit to
        // the Stage (estate.js latches its x-if), not hidden at page load, so
        // reaching here already means the view is being looked at. It is the
        // Add box's landing content, and the only read the box makes without
        // being asked; the per-repo trees behind browsing and the deep search
        // are both pulled on a tap. Cached until the header's refresh.
        this.loadRecent();
        // Its re-read, declared (kits/view-declarations.js): the FAB's Refresh
        // section and Ctrl or Cmd+R run what the bundle row's Refresh runs.
        // The bench stays mounted once opened, so nothing forgets it.
        // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
        // what the rows are built from, for the FAB sidebar's Data tab and
        // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
        window.ViewDeclarations?.declare?.('stage', { model: /* view-model */ {
          tabs: [
            { tab: '',
              shape: 'collection', row: 'One staged file: a repository file, or a local file, paste or note.',
              key: 'repository, ref and path; for a local item, the key itemKey() gives it',
              sources: [
                { source: 'memory:the browser store\'s stage array', kind: 'browser', role: 'base', note: 'filled from a #stage= link, a drop or paste, the Add box, a branch\'s changed files staged from Branches, or the courier' },
                { source: '{repo}:.web-tools.json', kind: 'file', role: 'base', note: 'seeds an empty stage from the open repository\'s stage.files; the shell read the file' },
              ],
            },
            { tab: 'errands',
              shape: 'collection', row: 'One open errand, a request a session filed for this browser to carry out.',
              key: 'the errand id',
              sources: [
                { source: 'mehrlander/web-tools-private:errands/requests/', kind: 'file', role: 'base', note: 'read on the registry\'s background branch, not main' },
                { source: 'mehrlander/web-tools-private:errands/results/', kind: 'file', role: 'joined', on: 'file name', note: 'only excludes a request that has a result; read on the registry\'s background branch, not main' },
                { source: '{owner}/{repo}:{script}', kind: 'file', role: 'joined', on: 'the script address in the errand\'s run field', note: 'the script\'s text' },
                { source: 'memory:the browser store\'s stage array', kind: 'browser', role: 'joined', on: 'the errand id a staged file is tagged with, else every untagged text file', note: 'the check on a row: whether what is staged is what the errand asked for' },
              ],
            },
          ],
        } /* /view-model */ });
        window.ViewDeclarations?.declare?.('stage', { refresh: [{
          label: 'Read the staged files again', kind: 're-read', run: () => this.rebuild() }] });
        // Same reasoning as loadRecent: mounting means the Stage is being looked
        // at, and an ask nobody sees is the failure the whole channel exists to
        // prevent.
        this.loadErrands();
        // `?view=stage&tab=errands` opens the errand panel on arrival, which is
        // where the courier sends you when you fire it on our own origin and it
        // has nothing to run on the page you are reading.
        if (window.__app?.stageTab === 'errands') this.toggleErrands();
        // A drop taken elsewhere in the app names the item it staged; the
        // bench is usually mounting BECAUSE of that drop, so the standing key
        // is read here and the watcher covers the warm case.
        this.focusFromStore();
        this.errandFromStore();
        this.$watch(() => Alpine.store('browser').stageFocus, () => this.focusFromStore());
        this.$watch(() => Alpine.store('browser').stageCompare, () => this.focusFromStore());
        this.$watch(() => Alpine.store('browser').stageErrand, () => this.errandFromStore());
        this.$watch(() => window.__app?.view, view => { if (view === 'stage') this.focusFromStore(); });
        // The repo's .web-tools.json manifest (probed by the shell) can carry
        // a durable staged-files list; fold it in whenever a config lands.
        this.$watch(() => Alpine.store('browser').config, cfg => this.seedStage(cfg));
        this.seedStage(Alpine.store('browser').config);
        // Each staged file is read as it arrives, so that Copy has its text in
        // the tap itself: Safari refuses a clipboard write after a read.
        this.$watch(() => this.items.map(it => this.itemKey(it)).join('|'), () => this.ensureBundle());
        this.ensureBundle();
        // The pair is resolved from the position and the reader's
        // pick (readerPair), so nothing here chooses one. This only CLAMPS: an
        // item removed under an open diff must not leave an index pointing past
        // the end. And it drops a PICK whose item has left the stage, which
        // readerPair would already fall back from; forgetting the key as well
        // is what stops the picker showing a choice that no longer resolves.
        const clampPair = () => {
          const n = this.items.length;
          // A link's pick, taken the moment its item is actually staged. Once
          // taken it is forgotten, so a later removal falls back to the
          // neighbour rather than the link re-asserting a choice about a set
          // the reader has since changed.
          if (this._linkCmp && this.items.some(it => this.itemKey(it) === this._linkCmp)) {
            this.compareKey = this._linkCmp;
            this._linkCmp = '';
          }
          if (this.diffA >= n) { this.diffA = 0; this.invalidateDiff(); }
          if (this.diffB >= n) { this.diffB = Math.max(0, n - 1); this.invalidateDiff(); }
          if (this.compareKey && this.compareIndex() < 0) this.compareKey = '';
        };
        this.$watch(() => this.items.map(it => this.itemKey(it)).join('|'), clampPair);
        clampPair();
        // The opening #stage= link carries commentary and, optionally, a diff
        // intent (the shell seeds the refs from the same hash and leaves it in
        // place). Read both once: the bespoke prompts show first in the panel,
        // and a mode=diff link OPENS THE PREVIEW ON ITS DIFF once the two items
        // have landed (the shell seeds them after mount). The diff lives in the
        // reader, so the link's intent is served by putting the reader in front
        // of it rather than by selecting anything on the page.
        // AN AIM HANDED OVER BEFORE THE BENCH MOUNTED. The viewer's reception
        // stages an extract and opens the stage in one gesture, and the bench
        // mounts on the way in, after the call that aimed it; so the aim is
        // parked on the store and read here, once, ahead of the link's.
        const takeAim = () => {
          const store = Alpine.store('browser'), spec = store.stageAim;
          if (!spec) return;
          store.stageAim = '';
          this.aim(spec);
        };
        takeAim();
        this.$watch(() => Alpine.store('browser').stageAim, takeAim);
        try {
          const lk = window.StageLink.read(location);
          this.linkPrompts = lk.prompts;
          this.linkMode = lk.mode;
          // THE READING THE SENDER WAS ON. `view` applies immediately, since it
          // is a preference and needs no set to resolve against. `cmp` is held
          // until the items are there: a link seeds its stage asynchronously,
          // and compareIndex would not find the item yet. It is applied by the
          // same watcher that clamps the pair, which already runs on every
          // change to the set, so a pick naming something the link did not
          // carry simply never resolves and the neighbour default stands.
          if (lk.view) this.cmpView = lk.view;
          if (lk.cmp) this._linkCmp = lk.cmp;
          // A dest-carrying link opens the stage already aimed (the branch
          // page's add-file plus): the send field prefills, the user still
          // stages content and taps send themselves. A destination the user
          // already typed wins.
          if (lk.dest && !this.destSpec.trim()) this.destSpec = lk.dest;
          // Local text carried in the fragment: decoded after mount (gzip is
          // async) and appended to whatever the shell seeded, so a link that
          // is nothing but a paste reopens as that paste.
          if (lk.gz) {
            window.StageLink.decodeLocals(lk.gz).then(locals => {
              const have = new Set(this.localItems.map(it => it.name));
              window.StageIntake.put(locals.filter(l => !have.has(l.name)).map(l => textItem(l.name, l.text)));
            }).catch(e => this.linkUnread(e));
          }
          if (lk.take) this.takeFromLink(lk);
        } catch (e) { this.linkUnread(e); }
        this.courierIntake();
        // A `read` link opens on the first file rather than on Out, since its
        // whole intent is that file: a script or a document handed over to be
        // read and copied, usually as `#gz=` text, which lands asynchronously.
        const autoDiff = () => {
          if (this._autoDiffed) return;
          if (this.linkMode === 'diff' && this.items.length >= 2) {
            this._autoDiffed = true;
            this.readerAt(0, 'diff');
          } else if (this.linkMode === 'read' && this.items.length >= 1) {
            this._autoDiffed = true;
            this.readerAt(0);
          }
        };
        this.$watch(() => this.items.length, autoDiff);
        autoDiff();
        const checkGitChange = () => {
          if (this.gitChangeItem) {
            this.verifyGitChange();
            const env = this.gitChangeEnv;
            if (env?.repository && env?.proposed_branch && (!this.destSpec?.trim() || this.destSpec === this._lastGitChangeDest)) {
              this._lastGitChangeDest = env.repository + '@' + env.proposed_branch;
              this.aim(this._lastGitChangeDest);
            }
          }
        };
        this.$watch(() => this.gitChangeItem, checkGitChange);
        checkGitChange();
        const pasteBar = () => { if (this.offers.length) this.openPart('paste'); };
        this.$watch(() => this.offers.length, pasteBar);
        pasteBar();
        // THE PASTE LISTENER IS THE HOST'S, and its absence here is deliberate.
        // A window listener registered here would have to gate on
        // `view === 'stage'`, which makes the gesture work only on the view you
        // are pasting INTO and only after the bench has mounted. The fold is
        // window.StageIntake.takePaste and the app owns the gesture,
        // the way it already owns the drop. A second listener here could not
        // coordinate with it in any
        // case: window listeners fire in registration order, the shell's
        // init() runs at boot and this component mounts on the first visit to
        // an estate view, so the shell is always first and `defaultPrevented`
        // would never be set by the time it read it.
      },

      linkUnread(e) {
        window.__note?.(e, { where: 'alpineComponents/stage.js', why: 'What this link carries is not on the Stage' });
        Alpine.store('toast')?.('warning', 'The text in this link could not be read: ' + (e?.message || e), 'alert-error', 8000);
      },

      // ── A change package ──────────────────────────────────────────────────
      // The first one staged, and what it says: Send becomes Apply patch for it.
      _lastGitChangeDest: '',
      get gitChangeItem() {
        return this.items.find(it => it.isGitChange) || null;
      },

      get gitChangeEnv() {
        const text = this.gitChangeItem?.text || '';
        if (text !== parsed.text) {
          let env = null;
          try { env = JSON.parse(text); } catch { /* named as a package and not one: the card shows dashes */ }
          parsed = { text, env };
        }
        return parsed.env;
      },

      // ONE COPY for every control here: copy.text, a toast that says what it did,
      // and `flag`, the field a button draws its check from.
      async copied(text, said, flag, icon = 'copy') {
        if (!text) return false;
        const ok = await window.copy.text(text);
        if (ok && flag) {
          this[flag] = true;
          setTimeout(() => { this[flag] = false; }, 1500);
        }
        if (!ok || said) Alpine.store('toast')?.(ok ? icon : 'warning', ok ? said : 'Copy failed', ok ? 'alert-success' : 'alert-error', ok ? 2500 : 5000);
        return ok;
      },

      // Whether to offer dictation at all. A getter, not an init-time field:
      // asked of the window directly so the button is decided before the kit
      // is loaded (it arrives on the first tap), and read at render so nothing
      // depends on a recognizer existing at the instant init() ran.
      get dictAvail() {
        return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
      },

      // Whole-view file intake: a drop anywhere on the view, or the Browse
      // button. The fold is the shared intake's; what the VIEW adds is the
      // look: one file dropped opens on itself, since the reason to drop a
      // file here is to see it. A batch does not, because a modal over a set
      // nobody has seen listed is the wrong first look at it.
      async onPageDrop(e) {
        this._dragDepth = 0;
        const drop = window.StageIntake.capture(e.dataTransfer);   // before any await empties it
        if (!drop) return;
        if (drop.files.length === 1 && await window.__app?.takeCorrespondenceFile?.(drop.files[0])) return;
        if (!drop.files.length && await window.__app?.takeCorrespondence?.(drop.text, { source: 'drop' })) return;
        const added = await takeDrop(drop);
        if (added.length === 1) this.view(added[0]);
      },
      async ingestFile(file, as) { return takeFile(file, as); },
      onBrowse(e) {
        const input = e.target;
        if (input.files) for (const f of input.files) this.ingestFile(f);
        input.value = '';   // let the same file re-trigger a change next time
      },

      get items() {
        return Alpine.store('browser').stage || [];
      },
      // Ref items (repo/ref/path) vs local (dropped) items, split for the two
      // renderers and the two deposit paths.
      get refItems() { return this.items.filter(it => !it.local); },
      // A NOTE SITS DIRECTLY UNDER ITS SUBJECT rather than wherever the intake
      // appended it, since the pair is the unit a reader is looking at. A note
      // about a REF has no row to sit under here, because the ref groups are
      // drawn above this list, so it trails under its own name, which carries
      // the subject's path and therefore says what it is about.
      get localItems() {
        const all = this.items.filter(it => it.local);
        const notes = all.filter(it => it.noteFor);
        const placed = new Set();
        const out = [];
        for (const it of all) {
          if (it.noteFor) continue;
          out.push(it);
          for (const n of notes) {
            if (n.noteFor === this.itemKey(it)) { out.push(n); placed.add(n); }
          }
        }
        return out.concat(notes.filter(n => !placed.has(n)));
      },
      get groups() {
        const map = new Map();
        for (const it of this.refItems) {
          const key = fmtRepo(it);
          if (!map.has(key)) map.set(key, { key, repo: it.repo, ref: it.ref || '', items: [] });
          map.get(key).items.push(it);
        }
        return [...map.values()];
      },
      get targets() {
        return Alpine.store('browser').config?.stage?.targets || [];
      },
      get sendLabel() {
        if (this.sending) return 'Sending…';
        if (this.gitChangeItem) {
          if (!this.sendArmed) return 'Apply patch';
          const branch = this.resolvedDest?.ref || this.gitChangeEnv?.proposed_branch || 'branch';
          return 'Apply to ' + branch + ' ?';
        }
        if (!this.sendArmed) return 'Send';
        const d = this.resolvedDest;
        // Naming the resolved directory matters most when the user did not
        // type it: an inbox redirect the reader cannot see is a surprise.
        return d && d.dir ? 'Send to ' + d.dir + '/ ?' : 'Sure?';
      },

      // The destination repo's declared inbox, read from ITS manifest (the
      // receiver owns the landing spot). Cached per repo for the session. No
      // manifest is no inbox, and the deposit lands at the root; a manifest
      // that did not read stops the send, which says so.
      async receiverInbox(repo) {
        if (!window.RepoAddress) return null;
        if (this._inboxCache[repo] !== undefined) return this._inboxCache[repo];
        const got = await window.GH.found(this.srcGh(repo, '').get('.web-tools.json'));
        return this._inboxCache[repo] = got ? window.RepoAddress.box(JSON.parse(got.text), 'inbox', repo) : null;
      },

      // The declared destinations across the picker's repos: each repo's own
      // inbox, then each of its projects'. Read from the shell's config cache,
      // which is one pass at load and already in memory (branch-brief reads the
      // same key), so the strip costs no fetches and needs no cache of its own.
      // receiverInbox above stays the resolver for a deposit that names no
      // folder; this is the reverse direction, showing the boxes BEFORE the
      // send rather than naming one on the armed button after it.
      //
      // The open repo's live config wins over the cache, same rule
      // repoProjects follows: inside a repo the honest answer is the manifest
      // on the ref you are standing on.
      get destPills() {
        const shell = window.__app;
        if (!shell || !window.RepoAddress) return [];
        const s = Alpine.store('browser');
        const out = [];
        const seen = new Set();
        const push = (label, kind, box) => {
          if (!box || !box.repo) return;
          const spec = fmtRepo(box) + ':' + (box.dir || '');
          if (seen.has(spec)) return;
          seen.add(spec);
          out.push({ label, kind, spec, dir: box.dir || '(root)' });
        };
        for (const r of this.pickerRoots()) {
          const cfg = (r.repo === s.repo && s.config) ? s.config : shell.estateConfigs?.[r.repo];
          if (!cfg) continue;
          push(r.repo.split('/').pop(), 'repo', window.RepoAddress.box(cfg, 'inbox', r.repo));
          for (const p of (shell.repoProjects?.(r.repo, cfg) || [])) push(p.label, 'project', p.inbox);
        }
        return out;
      },

      // A `#take=` link's text goes through the one fold every intake uses, so
      // it is named, sniffed and drawn exactly as a paste of the same text
      // would be. A reload of the same link re-reads the fragment, so text
      // already on the stage is not staged a second time.
      takeFromLink(lk) {
        const text = String(lk?.take || '');
        if (!text) return [];
        if (this.localItems.some(it => it.text === text)) return [];
        return window.StageIntake.take({ text, name: lk.takeName || undefined });
      },

      // Aim the destination from a pill. The picker owns its trigger label: it
      // commits one on a pick and reads `value` once at mount, so setting
      // destSpec alone would leave the control naming one place while the send
      // went to another, which is worse than showing no aim at all. The
      // instance publishes itself on its root as __pathPicker for exactly this
      // case, a host's own control driving it. Tolerant of a picker that has
      // not mounted, since the strip is still correct without the label.
      aim(spec) {
        this.destSpec = spec;
        // A query, not $refs: the x-ref sits on the picker's own x-data root,
        // which registers it in the picker's scope, so this.$refs.destPicker is
        // undefined here.
        const p = this.$root.querySelector('[x-ref="destPicker"]')?.__pathPicker;
        if (p) p.label = spec;
      },
      // Size only: the count is on the Staged label and on each group's row.
      get bundleStat() {
        if (!this.items.length) return '';
        return window.Traffic.fmtBytes(new Blob([this.bundleText]).size);
      },

      fmtSize(n) { return window.Traffic.fmtBytes(n, ''); },

      itemKey(it) { return keyOf(it); },
      // A staged item's GitHub home. An unspecified ref becomes HEAD in the URL
      // rather than a guessed branch name, which is the same honesty
      // RepoAddress.parse keeps: '' means "the repo's default", and only the
      // link needs it spelled.
      itemGh(it) {
        if (!it || it.local || !it.repo || !it.path) return '';
        return window.RepoAddress.github.blob(it.repo, it.ref || 'HEAD', it.path);
      },
      itemPeek(it) {
        if (!this.itemGh(it)) return null;
        return window.SourcePeek?.addr(it.repo, it.ref || '', it.path) || null;
      },
      // A LOCAL ROW PEEKS FROM ITS NAME, as a paste bar pill does: keyed by the
      // file's name and seeded with what the stage already holds, so the card
      // never fetches. Text shows as text, a bitmap as its picture, and any
      // other binary (a PDF, a workbook) gets no card. An image's object URL
      // lives as long as its bytes are staged; a removed or replaced image's
      // URL is revoked here, the next time any row draws.
      localPeek(it) {
        const P = window.SourcePeek;
        const name = it?.local && (it.path || it.name);
        if (!P || !name) return null;
        if (peekUrls.size) {
          const live = new Set(this.items.filter(x => x.local && x.bytes).map(x => x.bytes));
          for (const [bytes, url] of peekUrls) if (!live.has(bytes)) { URL.revokeObjectURL(url); peekUrls.delete(bytes); }
        }
        if (it.isText) {
          if (typeof it.text !== 'string') return null;
          P.seed(name, it.text, window.StageIntake?.opensRaw?.(name) ? 'source' : undefined);
          return name;
        }
        if (!it.bytes || !this.isBitmap(it)) return null;
        if (!peekUrls.has(it.bytes)) {
          peekUrls.set(it.bytes, URL.createObjectURL(new Blob([it.bytes],
            { type: window.ViewRegistry?.mimeFor?.(extOf(name)) || it.type || 'image/png' })));
        }
        P.seed(name, peekUrls.get(it.bytes), 'image');
        return name;
      },
      // The label a bundle block carries; local items have no ref to name.
      bundleHeader(it) {
        return it.local ? '(local) ' + it.name : this.itemKey(it);
      },

      onDropped(d) { return take(d); },

      // OPEN ON WHAT JUST ARRIVED. A host that takes a drop from outside the
      // Stage stages the file and names it on the store, and the bench may not
      // have existed at that moment, so the key is read at mount as well as
      // watched. Reading it clears it: it is a request, not a selection, and a
      // key left standing would reopen the modal on the next mount.
      focusFromStore() {
        // The bench stays mounted after its first visit. An arrival on Files
        // must wait for the shell to show Stage before opening its reader.
        if (typeof window.__app?.view === 'string' && window.__app.view !== 'stage') return;
        const s = Alpine.store('browser');
        const pair = s.stageCompare;
        if (pair) {
          s.stageCompare = null;
          const i = this.items.findIndex(x => this.itemKey(x) === pair.a);
          const other = this.items.find(x => this.itemKey(x) === pair.b);
          if (i >= 0 && other) {
            this.compareKey = pair.b;
            this.$nextTick(() => this.readerAt(i, 'diff'));
          }
          return;
        }
        const key = s.stageFocus;
        if (!key) return;
        s.stageFocus = '';
        const it = this.items.find(x => this.itemKey(x) === key);
        if (!it) return;
        // A BUNDLE OPENS IN THE TOOL, not in the reader. Every other arrival
        // opens on its content, which is the right first look at a thing you
        // just pasted; a bundle's content is base64 gzip, so the tree shows a
        // handful of unreadable strings and the only thing that can read it is
        // the tool that wrote it. It is also the one kind recognition is exact
        // about (the fn/fn_<tab> key the workbench tests itself for), which is
        // what makes skipping the offer defensible here and nowhere else.
        if (window.StageIntake.transformKindOf(it) === 'bundle') {
          this.$nextTick(() => this.openTransform(it));
          return;
        }
        this.$nextTick(() => this.view(it));
      },

      // The bench's own Paste button. The read and the fold are the intake's
      // (takeClipboard), so this and the shell's app-wide button are one
      // implementation with two triggers; what stays here is the reporting.
      // NOTHING ARRIVING IS NOT A FAILURE. An empty clipboard is the ordinary
      // outcome of tapping Paste before copying anything, and the error colour
      // reads as "this button is broken" rather than "there was nothing to
      // take". It is reported as information instead, and
      // the wording stays honest about what the read actually establishes:
      // io.pasteItems() returns an empty list both for a genuinely empty
      // clipboard and for a read the platform refused without throwing, and
      // from here the two are indistinguishable. So it says what happened
      // rather than guessing why. A read that throws still lands in the catch,
      // which is a real failure and keeps the error colour.
      async pasteIn() {
        if (window.__app?.pasteAnywhere) return window.__app.pasteAnywhere();
        const toast = Alpine.store('toast');
        try {
          const { added } = await window.StageIntake.takeClipboard();
          if (!added.length) return toast('clipboard-text', 'Nothing came off the clipboard', 'alert-info', 2500);
          toast('success', added.length > 1 ? 'Staged ' + added.length + ' refs'
                                            : 'Staged ' + (added[0]?.name || 'the paste'), '', 3000);
        } catch (e) {
          toast('warning', 'Paste: ' + (e?.message || e), 'alert-error', 5000);
        }
      },

      // ── THE TRANSFORM DOOR ────────────────────────────────────────────────
      tfBusy: false,

      // The staged items the workbench could take, with the word for what each
      // one would arrive as. Derived rather than stored, so removing an item or
      // renaming it into another extension moves the chips with it.
      get transformables() {
        return this.localItems
          .map(it => ({ item: it, kind: window.StageIntake.transformKindOf(it) }))
          .filter(t => t.kind)
          .map(t => ({ ...t, key: this.itemKey(t.item), label: KIND_WORDS[t.kind],
                       title: 'Open ' + t.item.name + ' in the transform workbench (' + KIND_WORDS[t.kind] + ')' }));
      },

      // ON THE STORE, not on the component, for the same reason stageFocus is:
      // the paste that produces an offer can happen on any view, and the bench
      // that draws the bar may not have mounted yet. The getter/setter pair
      // keeps every reader in the markup unchanged.
      get offers() { return Alpine.store('browser').stageOffers || []; },
      set offers(v) { Alpine.store('browser').stageOffers = v || []; },

      // ── Renaming a local item ─────────────────────────────────────────────
      //
      // LOCAL ITEMS ONLY, and the asymmetry is the point. A ref item's `path`
      // is its identity at its source: the row states where the file lives,
      // the GitHub jump-over resolves it, and the deposit reads the same field
      // back through copyTo. Editing it there would either lie about where the
      // file came from or silently mean "land it somewhere else", which is a
      // destination override and a different feature. A local item has no
      // source to be honest about, so its name is only ever a proposal.
      //
      // The name is load-bearing in four places, which is why guessing it once
      // at intake was never enough: the row, the bundle header, the `name`
      // field a local item rides on a `#gz=` link, and the deposited path
      // (joinDir(dest.dir, it.name)). The EXTENSION is the whole of what the
      // reader uses to pick a mode and what the destination blob renders as,
      // so a paste sniffed as `.txt` that is really markdown was a wrong file
      // on the branch, correctable only by deleting it and pasting again.
      startRename(it) {
        if (!it || !it.local) return;
        this.renameId = it.id;
        this.renameDraft = it.path || it.name || '';
        // Select the stem, not the whole name: renaming usually keeps the
        // extension, and the one case that does not (a sniff that guessed the
        // type wrong) is one keystroke away from here anyway.
        this.$nextTick(() => {
          const el = this.$refs.renameInput;
          if (!el) return;
          el.focus();
          const dot = this.renameDraft.lastIndexOf('.');
          el.setSelectionRange(0, dot > 0 ? dot : this.renameDraft.length);
        });
      },
      cancelRename() { this.renameId = null; this.renameDraft = ''; },

      // ── Standoff notes ────────────────────────────────────────────────────
      // A note is a staged FILE bound to another staged item, so everything
      // that already moves files moves this one: the deposit writes it, the
      // bundle carries it, the reader opens it, a `#gz=` link takes it along.
      // What is new is only the binding (`noteFor`, holding the subject's key)
      // and the authoring below. Nothing was added to the transport, because a
      // comment that is content needs no transport of its own.
      noteOf(it) {
        const key = this.itemKey(it);
        return this.items.find(x => x.local && x.noteFor === key) || null;
      },
      // The open editor's subject, or null. A link that outlives the set it was
      // minted from can leave `noteId` naming an item nobody has: the panel
      // draws nothing rather than a header about a file that is not there.
      get noteSubject() {
        return this.noteId == null ? null
          : (this.items.find(x => this.itemKey(x) === this.noteId) || null);
      },
      // THE EDITOR IS A PANEL, NOT AN INLINE FIELD, unlike the rename beside
      // it. A filename is one line and belongs where the name is; a note is
      // prose and wants the width, which on a phone is the whole difference
      // between writing a sentence and writing three words.
      startNote(it) {
        if (!it || it.noteFor) return; // a note takes no note of its own
        if (this.noteDraft.trim()) this.commitNote();   // the one open on another row
        this.noteId = this.itemKey(it);
        this.noteDraft = window.StageIntake.noteBody(this.noteOf(it)?.text || '');
        this.$nextTick(() => this.$refs.noteInput?.focus());
      },
      cancelNote() { this.noteId = null; this.noteDraft = ''; },
      // Commit is idempotent and safe to call twice, like commitRename. An
      // EMPTIED note removes the file rather than depositing an empty one,
      // since a note with nothing in it is one more thing to land, read and
      // drain for no reason.
      commitNote() {
        const key = this.noteId;
        if (key == null) return;
        this.noteId = null;
        const body = this.noteDraft.trim();
        this.noteDraft = '';
        const it = this.items.find(x => this.itemKey(x) === key);
        if (!it) return;
        const have = this.noteOf(it);
        if (!body) { if (have) this.rm(have); return; }
        const text = window.StageIntake.noteDoc(it, body);
        if (have) { have.text = text; have.size = text.length; return; }
        const s = Alpine.store('browser');
        s.stage = [...this.items,
                   { ...textItem(window.StageIntake.noteNameFor(it), text), noteFor: key }];
      },
      // What the row's bubble says it will do, and what the panel is headed
      // with. Named for the subject, since the note's own filename is derived
      // and saying it twice tells the reader nothing.
      noteLabel(it) {
        return (this.noteOf(it) ? 'Edit the note on ' : 'Add a note on ') + (it.path || it.name);
      },
      noteName(it) { return window.StageIntake.noteNameFor(it); },
      // Commit is idempotent and safe to call twice: Enter commits and blurs,
      // and the blur that follows finds nothing open.
      commitRename() {
        const id = this.renameId;
        if (id == null) return;
        this.renameId = null;
        const it = this.items.find(x => x.local && x.id === id);
        const name = this.cleanName(this.renameDraft);
        this.renameDraft = '';
        if (!it || !name || name === (it.path || it.name)) return;
        // Both fields, because both are read: `name` by the deposit, the
        // bundle header, and the link payload, `path` by the reader and the
        // diff label, which prefer it when a local item has one.
        it.name = name;
        it.path = name;
        // The name is now authored, so the guess marker comes off. Leaving it
        // on would tell a reader their own correction was still a sniff.
        it.sniffed = false;
        // A NOTE IS NAMED FOR ITS SUBJECT, so the rename has to carry it. The
        // pair is recognized at the destination by name and by nothing else,
        // and a note left under the old name points at a file that will not be
        // there. The `about:` line is rewritten for the same reason. The
        // binding itself survives untouched: a local item's key is its id, not
        // its name.
        const note = this.noteOf(it);
        if (note) {
          note.name = note.path = window.StageIntake.noteNameFor(it);
          note.text = window.StageIntake.noteDoc(it, window.StageIntake.noteBody(note.text));
          note.size = note.text.length;
        }
        // The reader labels itself from the item it opened on, so a rename
        // underneath it would otherwise keep the old caption until the next
        // step through the set.
        if (this.reader && this.items[this.reader.i] === it) {
          this.reader = { ...this.reader, name };
          this._rSyncChrome(this.reader.i);
        }
        // NOTHING IS SAID ON SUCCESS: the row already shows the new name, and
        // a toast for a change the reader is looking at is noise. A COLLISION
        // is the opposite case, since the deposit writes one file over the
        // other and nothing on the screen would show it. It is warned about
        // rather than refused: a stage is a working set, and passing through a
        // half-finished rename is normal.
        if (this.localItems.filter(x => (x.path || x.name) === name).length > 1) {
          Alpine.store('toast')('warning',
            'Two staged files are now named ' + name + ' — a deposit writes one over the other',
            'alert-warning', 6000);
        }
      },
      // A NAME SPLIT AT ITS LAST DOT, so the row can draw a sniffed extension
      // as the guess it is. `docs/note.md` splits at the dot and not the slash,
      // and a name carrying no dot is all stem with an empty tail, which draws
      // as nothing rather than as a stray marker.
      nameParts(it) {
        const n = String((it && (it.path || it.name)) || '');
        const dot = n.lastIndexOf('.');
        return dot > 0 ? [n.slice(0, dot), n.slice(dot)] : [n, ''];
      },
      // A staged name is a path fragment, not a bare filename: `docs/note.md`
      // is a real thing to say about where the file should land under the
      // destination folder, and everything that would escape that folder is
      // not. Empty after cleaning means the rename is dropped, not that the
      // item loses its name.
      cleanName(s) {
        return String(s || '').trim()
          .split('/')
          .map(p => p.trim())
          .filter(p => p && p !== '.' && p !== '..')
          .join('/');
      },

      // A GH instance pointed at a repo. ref '' rides through: the API treats an
      // empty ref param as the default branch. Used for both source reads and
      // destination writes; save/saveBytes send the instance ref as the PUT's
      // branch, so a dest of owner/repo@branch:dir lands local items ON that
      // branch rather than silently on the default.
      srcGh(repo, ref) {
        const base = Alpine.store('browser').gh;
        const inst = new base.constructor({ token: base.token, repo });
        inst.ref = ref || '';
        return inst;
      },

      // Manifest seeding: entries are bare paths ("lib/foo.js", this repo at
      // its default branch) or qualified refs ("owner/repo[@ref]:path"). Only
      // an empty stage is seeded: a working set the user built wins.
      seedStage(cfg) {
        const s = Alpine.store('browser');
        const files = cfg?.stage?.files;
        if (!Array.isArray(files) || !files.length || this.items.length) return;
        s.stage = files
          .map(f => window.StageLink.parseItem(f) || (typeof f === 'string' && f.trim() ? { repo: s.repo, ref: '', path: f.trim() } : null))
          .filter(Boolean);
      },

      // A NOTE GOES WITH ITS SUBJECT. An orphan note deposited on its own is
      // the failure this convention exists to prevent: a file in the tray whose
      // whole content is a pointer at something not there. Removing the note
      // itself is the other direction and takes nothing with it, since nothing
      // is bound to a note.
      rm(it) {
        const s = Alpine.store('browser');
        const key = this.itemKey(it);
        if (this.noteId === key) this.cancelNote();
        s.stage = s.stage.filter(x => this.itemKey(x) !== key && x.noteFor !== key);
      },
      clearAll() {
        Alpine.store('browser').stage = [];
      },

      isBitmap(it) {
        return /^image\/(png|jpeg|gif|webp|bmp|avif)$/.test(window.ViewRegistry?.mimeFor?.(extOf(it.name)) || '');
      },

      // ── The reader: a swipe-deck takeover ─────────────────────────────
      // Read a staged item. The stage is estate-context, so this never
      // routes through a repo's Files view: a ref loads from its origin, a
      // local text item shows its held text, a local binary says why it
      // cannot be shown.
      //
      // The deck kit owns the shell, and what that buys is the header's TITLE
      // and SUBTITLE (the file's name and its repo@ref, without which a link's
      // recipient walks five files knowing only "3 / 5"), touch swipe, arrow
      // keys, Escape, the phone back button, background scroll lock, lazy build
      // with a two-slide keep window, and correct nesting when the stage is
      // itself opened from a deck.
      //
      // The comparison is not a mode over this deck but a deck one level down
      // (openCompare), indexing the same set: the pair is read off the position
      // (readerPair), so every slide has one and stepping re-pairs.
      view(it) {
        const k = this.itemKey(it);
        const i = this.items.findIndex(x => this.itemKey(x) === k);
        return this.readerAt(i < 0 ? 0 : i);
      },

      // ── The pair: where you are, against what you picked ─────────────
      //
      // A IS ALWAYS THE FILE YOU ARE ON, and not `min(i, n-2)`: sliding the
      // pair backwards to keep it valid at the end of the list makes side A the
      // file BEFORE the one on screen, running the diff in a direction the
      // reader did not ask for. Fixing A to the position costs the last slide
      // that old direction, which is the trade.
      //
      // B IS THE PICK, and the neighbour when there is none. The positional rule
      // was a defensible minimum, not a principle: it can only express ADJACENT
      // pairs, so on a stage of five, "compare the first with the last" had no
      // way to be said at all. Position proposes and the picker disposes, which
      // keeps the zero-configuration case (two staged, open it, that is the
      // pair) and adds the reach the rule could not.
      //
      // Held by item KEY rather than index, because the stage moves under a
      // reader: a drop, a paste or a remove renumbers everything, and an index
      // would quietly re-aim the comparison at a file nobody chose. A key whose
      // item has left simply stops resolving and the default takes over.
      compareKey: '',
      compareOpen: false,
      // WHICH READING OF THE COMPARE, not which files: unified, split, or a
      // real patch. It survives closing the comparison, unlike the pick, since
      // it is a preference about how you read rather than a choice about what
      // you are reading.
      //
      // The default follows the width for the reason pages/diff-tool.html does:
      // two columns of code do not fit under about 768px, and a reader who
      // opens a comparison on a phone should not have to fix that first. Read
      // once, at mount, so it does not change under a rotation mid-read.
      cmpView: (typeof window !== 'undefined' && window.innerWidth >= 768) ? 'split' : 'unified',
      compareIndex() {
        if (!this.compareKey) return -1;
        return this.items.findIndex(it => this.itemKey(it) === this.compareKey);
      },

      // Recent committed files across the estate's root repos, so the latest
      // thing is one tap from staged. One recentFiles() sweep per repo (a
      // commits list plus a batch of commit details), run in parallel; a repo
      // that fails just contributes nothing.
      get rootRepos() { return [...new Set(this.pickerRoots().map(r => r.repo))]; },
      get recentRepos() { return this.rootRepos.slice(0, 4); },
      async loadRecent(force) {
        if (this.recentLoading || (this._recentLoaded && !force)) return;
        this._recentLoaded = true;
        this.recentLoading = true;
        const { got, unread } = await asJob('recent files', force ? 'tap' : 'arrival', () => window.GH.readEach(this.recentRepos,
          async repo => (await this.srcGh(repo, 'HEAD').recentFiles(12)).map(f => ({ repo, ref: '', path: f.path, date: f.date })),
          { where: 'alpineComponents/stage.js', what: 'commit list of' }));
        this.recentErr = window.GH.leftOut(unread);
        this.recent = got.flat()
          .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
          .slice(0, 48);
        this.recentLoading = false;
      },
      pathStaged(it) {
        const key = window.StageLink.fmtItem({ repo: it.repo, ref: it.ref || '', path: it.path });
        return this.items.some(x => this.itemKey(x) === key);
      },
      // Tap to stage, tap again to unstage: the row is the whole affordance.
      toggleFile(it) {
        if (this.pathStaged(it)) this.rm({ repo: it.repo, ref: it.ref || '', path: it.path });
        else this.grab({ repo: it.repo, ref: it.ref || '', path: it.path });
      },
      baseName(p) { return (p || '').split('/').pop(); },
      // "web-tools · lib/alpineComponents": repo short name, then the folder.
      whereFrom(it) {
        const repo = (it.repo || '').split('/').pop();
        const dir = it.path.includes('/') ? it.path.slice(0, it.path.lastIndexOf('/')) : '';
        return repo + (dir ? ' · ' + dir : '');
      },

      // ── The Add box: one field, one list ────────────────────────────────
      // Ranking, mirroring path-picker.js's rule so the two finders in this app
      // order alike: exact, then prefix, then substring, then no match; and at
      // equal score a container sorts before a leaf, so descending is never
      // buried under files. Kept as a local function rather than imported
      // because the picker's is internal to its component; if a third caller
      // ever wants it, that is the moment to lift it into a shared kit.
      addRank(text, q) {
        const t = (text || '').toLowerCase();
        if (!q) return 2;
        if (t === q) return 0;
        if (t.startsWith(q)) return 1;
        return t.includes(q) ? 2 : 3;
      },
      shortRepo(r) { return (r || '').split('/').pop(); },
      // The effective query. A leading '@' is eaten, not matched: this whole
      // field is a path finder, so the sigil that mention.js needs mid-prose to
      // say "now I mean a path" is redundant here. But the muscle memory is
      // real and arrives from the other field, and a reader who types it gets
      // a character that matches no filename and an empty list. Eating it makes
      // '@' behave as the picker it was reaching for.
      get addQuery() { return this.addQ.replace(/^@+/, '').trim().toLowerCase(); },

      addRoots() { return this.pickerRoots(); },
      // The repos with no tree read yet, which is what tapping Search has left
      // to fetch. Browsing a repo fills the same cache, so the two never read
      // the same tree twice and Search after browsing costs only the rest.
      addUnread() { return this.rootRepos.filter(r => !this.trees[r]); },
      get addBusy() {
        const at = this.addTab === 'browse' && this.addScope && fmtRepo(this.addScope);
        if (this.addTab === 'browse') return !!at && !this.trees[at] && !this.treeErrs[at];
        if (this.addTab === 'recent') return this.recentLoading && !this.recent.length;
        return this.deepBusy;
      },
      get addTruncated() {
        const sc = this.addScope;
        return !!(sc && this.trees[fmtRepo(sc)]?.truncated);
      },
      // One recursive tree per repo, cached. Both the descent and the deep
      // search fill this, so neither pays for what the other already read.
      loadTree(repo, ref = '') {
        const at = fmtRepo({ repo, ref });
        if (this.trees[at]) return this.trees[at];
        return this._treeReads[at] ||= asJob('list ' + at, 'tap', async () => {
          const { [at]: _, ...errs } = this.treeErrs;
          this.treeErrs = errs;
          try {
            // 409 is GitHub's answer for a repo with no commits. Any other failure
            // is kept apart from an empty tree and asked again next time.
            const res = await this.srcGh(repo, 'HEAD').req('git/trees/' + encodeURIComponent(ref || 'HEAD') + '?recursive=1')
              .catch(e => { if (e?.status === 409) return {}; throw e; });
            this.trees = { ...this.trees, [at]: { paths: (res.tree || []).filter(e => e.type === 'blob').map(e => e.path),
                                                  truncated: !!res.truncated } };
          } catch (e) {
            this.treeErrs = { ...this.treeErrs, [at]: window.GH.why(e) };
          } finally { delete this._treeReads[at]; }
        });
      },
      // Read every root repo still unread, so Search can run across all of
      // them. One recursive tree call per repo: the expensive thing here, and
      // the reason it hangs off the pill tap rather than off a keystroke.
      async loadAllTrees() {
        if (this.deepBusy) return;
        this.deepBusy = true;
        try { await Promise.all(this.addUnread().map(r => this.loadTree(r))); }
        finally { this.deepBusy = false; }
      },

      // Descend into a repo (dir '') or a folder. Browse carries no query of
      // its own, so there is nothing to clear: the search box belongs to the
      // Search pane, which is the split this restores.
      async enter(repo, ref, dir) {
        this.addScope = { repo, ref: ref || '', dir: dir || '' };
        await this.loadTree(repo, ref);
      },
      // Crumbs: the repo, then each folder. addUp(-1) is the root.
      addCrumbs() {
        const sc = this.addScope;
        if (!sc) return [];
        const out = [{ label: this.shortRepo(sc.repo), dir: '' }];
        let acc = '';
        for (const seg of (sc.dir ? sc.dir.split('/') : [])) {
          acc = acc ? acc + '/' + seg : seg;
          out.push({ label: seg, dir: acc });
        }
        return out;
      },
      addUp(i) {
        if (i < 0) { this.addScope = null; return; }
        const c = this.addCrumbs()[i];
        if (c) this.addScope = { ...this.addScope, dir: c.dir };
      },

      // The folder listing at a scope, derived from the flat path list rather
      // than a second API shape: the immediate next segment of every path under
      // this dir, folders first. One recursive read per repo answers every
      // level, so descending never costs another call.
      dirEntries(repo, ref, dir) {
        const t = this.trees[fmtRepo({ repo, ref })];
        if (!t) return [];
        const base = dir ? dir + '/' : '';
        const dirs = new Set(), files = [];
        for (const p of t.paths) {
          if (!p.startsWith(base)) continue;
          const rest = p.slice(base.length);
          const cut = rest.indexOf('/');
          if (cut < 0) files.push({ name: rest, path: p });
          else dirs.add(rest.slice(0, cut));
        }
        const rows = [];
        for (const d of [...dirs].sort())
          rows.push({ kind: 'dir', key: 'd:' + repo + ':' + base + d, repo, ref, dir: base + d,
                      label: d, sub: '', title: repo + ':' + base + d });
        for (const f of files.sort((a, b) => a.name.localeCompare(b.name)))
          rows.push(this.fileRow(repo, ref, f.path, ''));
        return rows;
      },
      fileRow(repo, ref, path, date) {
        return { kind: 'file', key: 'f:' + repo + ':' + path, repo, ref: ref || '', path,
                 label: this.baseName(path), sub: this.whereFrom({ repo, path }),
                 title: repo + ':' + path, date: date || '' };
      },

      // THE LIST, one renderer over three panes. Each reads only its own
      // state, so nothing is mixed: Browse never shows a recent file, Recent
      // never shows a repo to enter, Search never shows either.
      addRows() {
        if (this.addTab === 'browse') {
          const sc = this.addScope;
          if (!sc) return this.addRoots().map(r => ({
            kind: 'repo', key: 'r:' + fmtRepo(r), repo: r.repo, ref: r.ref || '',
            label: this.shortRepo(r.repo), sub: fmtRepo(r), title: fmtRepo(r) }));
          return this.dirEntries(sc.repo, sc.ref, sc.dir);
        }

        if (this.addTab === 'recent') {
          return this.recent
            .filter(it => !this.pillSel || it.repo === this.pillSel)
            .map(it => this.fileRow(it.repo, it.ref, it.path, it.date));
        }

        // Search: filename-contains over every root repo's tree, ranked on the
        // basename so an exact hit is not buried under a path that merely
        // contains the string. The trees were read when the pill was tapped,
        // so this is local string work per keystroke.
        return this.searchHits().slice(0, 100).map(h => this.fileRow(h.repo, '', h.path, ''));
      },
      // Every match, best first, worked out once a letter however often the
      // template asks.
      searchHits() {
        const q = this.addQuery, trees = this.trees;
        if (q.length < 2) return [];
        if (found.q !== q || found.trees !== trees) {
          const hits = [];
          for (const repo of this.rootRepos) {
            for (const path of (trees[repo]?.paths || [])) {
              if (path.toLowerCase().includes(q)) hits.push({ repo, path, rank: this.addRank(this.baseName(path), q) });
            }
          }
          found = { q, trees, hits: hits.sort((x, y) => x.rank - y.rank || x.path.localeCompare(y.path)) };
        }
        return found.hits;
      },
      // The reads that failed behind the pane showing: Browse's own repo, or any
      // repo Search has to go without.
      get addErr() {
        if (this.addTab === 'recent') return this.recentErr?.text || '';
        const repos = this.addTab === 'search' ? this.rootRepos : this.addScope ? [fmtRepo(this.addScope)] : [];
        return repos.filter(r => this.treeErrs[r])
          .map(r => 'Could not read ' + r + ': ' + this.treeErrs[r]).join('\n');
      },
      get addEmpty() {
        if (this.addBusy || this.addErr || this.addRows().length) return '';
        if (this.addTab === 'browse')
          return this.addScope ? 'This folder is empty.' : 'No repos to browse.';
        if (this.addTab === 'recent')
          return this.recentLoading ? '' : 'Nothing recent yet.';
        return this.addQuery.length < 2 ? 'Type at least two characters.' : 'No matching files.';
      },
      addRowIcon(row) {
        if (row.kind === 'repo') return 'ph-git-branch text-primary/70';
        if (row.kind === 'dir') return 'ph-folder text-primary/70';
        return this.pathStaged(row) ? 'ph-check-circle text-success' : 'ph-plus-circle text-primary/70';
      },
      addPick(row) {
        if (row.kind === 'repo') return this.enter(row.repo, row.ref, '');
        if (row.kind === 'dir') return this.enter(row.repo, row.ref, row.dir);
        this.toggleFile(row);
      },
      // Recent's repo filter: single-select, tap again for all. A badge rather
      // than a tab, since it narrows one list instead of swapping panes.
      repoPills() {
        const counts = new Map();
        for (const it of this.recent) counts.set(it.repo, (counts.get(it.repo) || 0) + 1);
        return [...counts.entries()].map(([repo, n]) => ({ repo, n }));
      },
      togglePill(repo) { this.pillSel = this.pillSel === repo ? '' : repo; },

      // A file chosen in the grab picker joins the stage (deduped by key).
      grab(d) {
        if (!d || !d.repo || !d.path) return;
        const it = { repo: d.repo, ref: d.ref || '', path: d.path };
        const key = window.StageLink.fmtItem(it);
        if (this.items.some(x => this.itemKey(x) === key)) {
          return Alpine.store('toast')('stack', d.path + ' is already staged', 'alert-info', 2000);
        }
        Alpine.store('browser').stage = [...this.items, it];
        Alpine.store('toast')('plus-circle', 'Staged ' + d.path, 'alert-success', 2000);
      },

      // The repo set both pickers open at: the open repo (if any), the estate's
      // members, then configured transfer targets, deduped. Estate-level on
      // purpose: the stage belongs to no repo, so its reach is the estate.
      // Members come from the shell's estateRepos (each repo's own
      // `estate: true`, via the config cache), not the shell's quickLinks,
      // which is a second list and does not name every member.
      pickerRoots() {
        const s = Alpine.store('browser');
        const seen = new Set();
        const roots = [];
        const add = (repo, ref) => {
          if (!repo) return;
          const key = repo + '@' + (ref || '');
          if (seen.has(key)) return;
          seen.add(key);
          roots.push({ repo, ref: ref || '' });
        };
        add(s.repo, '');
        for (const r of (window.__app?.estateRepos || [])) add(r.repo, '');
        for (const t of this.targets) {
          const d = this.parseDest(t);
          if (d) add(d.repo, d.ref);
        }
        return roots;
      },

      // Local TEXT rides the link now, gzipped into its fragment, so a stage
      // that is nothing but a paste is still shareable. Only local BINARIES
      // are excluded, and the note says which rather than a blanket "local
      // files excluded" covering both.
      async copyLink() {
        const toast = Alpine.store('toast');
        const binaries = this.localItems.filter(it => !it.isText);
        const carried = this.items.filter(it => !it.local || it.isText);
        if (!carried.length) {
          return toast('warning', binaries.length
            ? 'Nothing to link: a local binary can\'t ride a link, send it to a repo instead'
            : 'Nothing to link: the stage is empty', 'alert-error', 5000);
        }
        // The pair last compared rides at the head of the set, since a diff link
        // opens on the first file against the next; `cmp` names the second where
        // it has an address. A local file set against one of several repository
        // files cannot be put next to it, so that link carries no comparison.
        const pair = (this._cmpPair || []).map(k => carried.find(it => this.itemKey(it) === k)).filter(Boolean);
        const together = pair.length === 2
          && (!pair[0].local === !pair[1].local || carried.filter(it => !it.local).length === 1);
        const set = together ? [...pair, ...carried.filter(it => !pair.includes(it))] : carried;
        let url;
        try {
          url = await window.StageLink.mintWithLocals(set, location.origin + location.pathname,
            { prompts: this.linkPrompts, mode: together ? 'diff' : '', cmp: together ? this._cmpPair[1] : '', view: this.cmpView });
        } catch (e) {
          return toast('warning', e?.overflow
            ? 'Link too long: ' + e.message + '. Send them to a repo and link the refs instead.'
            : 'Could not make the link: ' + (e?.message || e), 'alert-error', 6000);
        }
        const note = binaries.length
          ? ' (' + window.plural(binaries.length, 'local binary', 'local binaries') + ' excluded)'
          : '';
        await this.copied(url, 'Stage link copied' + note, 'linkCopied', 'link');
      },

      // Every staged repository file whose text is not held yet, read. A forced
      // read goes past the browser's HTTP cache (GH.FRESH), so the declared
      // re-read returns what GitHub holds now. What did not read is asked for
      // again at the next copy.
      async ensureBundle(force) {
        const want = this.refItems.filter(it => force || this._cache[this.itemKey(it)] == null);
        if (!want.length) return;
        this.bundleBusy = true;
        const { got, unread } = await asJob('read the staged files', force ? 'tap' : 'arrival', () => window.GH.readEach(want,
          async it => [this.itemKey(it), (await this.srcGh(it.repo, it.ref).get(it.path, force ? window.GH.FRESH : {})).text],
          { where: 'alpineComponents/stage.js', what: 'staged file', id: it => this.itemKey(it) }));
        this._cache = { ...this._cache, ...Object.fromEntries(got) };
        this._unread = Object.fromEntries(unread.map(u => [u.id, u.error]));
        this.bundleBusy = false;
      },
      // The staged files spliced into one block, each under a `// === key ===`
      // header, as they are now. A local binary shows a note, not bytes.
      get bundleText() {
        return this.items.map(it => {
          const k = this.itemKey(it);
          return '// === ' + this.bundleHeader(it) + ' ===\n' + (it.local
            ? it.isText ? it.text || '' : '// (binary, ' + this.fmtSize(it.size) + ', staged for copy)'
            : this._cache[k] ?? '// Could not read ' + k + ': ' + (this._unread[k] || 'still reading'));
        }).join('\n\n');
      },
      get unreadItems() { return this.refItems.filter(it => this._cache[this.itemKey(it)] == null); },
      rebuild() { return this.ensureBundle(true); },
      // The block out, by either door, saying which files it lacks.
      async bundleOut(out) {
        if (!this.items.length) return;
        if (this.unreadItems.length) await this.ensureBundle();
        const left = window.GH.leftOut(this.unreadItems.map(it => ({ id: this.itemKey(it), error: this._unread[this.itemKey(it)] })), 'file');
        const n = this.items.length - this.unreadItems.length;
        const done = await out(window.plural(n, 'file'));
        if (done && left) Alpine.store('toast')('warning', left.text, 'alert-error', 6000);
      },
      copyBundle() {
        return this.bundleOut(n => this.copied(this.bundleText, 'Copied ' + n + ' as text', 'bundleCopied'));
      },
      download() {
        return this.bundleOut(n => {
          window.io.save(this.bundleText, 'stage-bundle.txt', 'text/plain');
          Alpine.store('toast')('download-simple', 'Downloaded ' + n + ' as stage-bundle.txt', 'alert-success', 2500);
          return true;
        });
      },

      // "owner/repo", "owner/repo:dir", or "owner/repo@ref:dir". No dir = root,
      // and so is an empty one ("owner/repo:").
      parseDest(spec) {
        const s = String(spec || '').trim().replace(/:$/, '');
        const a = window.RepoAddress.parse(s) || window.RepoAddress.parseRepo(s);
        return a ? { repo: a.repo, ref: a.ref, dir: (a.path || '').trim() } : null;
      },

      // Two-tap confirm: first tap arms for 3s, second deposits. Cross-repo
      // write with the viewer's token, so the extra gesture stays deliberate.
      // One commit needs one message, where the Contents API took one per file.
      // The subject says what landed and where; the body names each path, since
      // that list is the thing the per-file messages used to carry and the only
      // record of what a deposit contained once it is one commit. Capped, so a
      // hundred-file deposit does not write a hundred-line message.
      depositMessage(files, dest) {
        const n = files.length;
        const where = dest.repo + (dest.dir ? ':' + dest.dir : '');
        // `via Web Tools` marks a write a PERSON made by tapping in the app, as
        // against a Claude session, a hook, or the app's own crawl. The crawl's
        // cache refreshes carry no such trailer: their subject already names a
        // derived file, and claiming a person acted on 563 of them buried the
        // twenty that a person did.
        const subject = 'Add ' + window.plural(n, 'file') + ' to ' + where + ' via Web Tools';
        const CAP = 20;
        const lines = files.slice(0, CAP).map(f => '- ' + f.path);
        if (n > CAP) lines.push('- …and ' + (n - CAP) + ' more');
        return subject + '\n\n' + lines.join('\n') + '\n';
      },

      async send() {
        if (this.sending || !this.items.length) return;
        const toast = Alpine.store('toast');
        let dest = this.parseDest(this.destSpec);
        if (!dest) return toast('warning', 'Destination must be owner/repo, owner/repo:dir, or owner/repo@ref:dir', 'alert-error', 5000);

        if (this.gitChangeItem && this.gitChangeEnv) {
          if (!dest.ref) dest = { ...dest, ref: this.gitChangeEnv.proposed_branch };
          this.resolvedDest = dest;
          if (!this.sendArmed) {
            this.sendArmed = true;
            setTimeout(() => { this.sendArmed = false; }, 3000);
            return;
          }
          this.sendArmed = false;
          return this.executeGitChangeApply(dest);
        }
        // An unaddressed deposit (a repo, no dir) lands where the RECEIVER
        // says, not at its root: the destination repo's own .web-tools.json
        // may declare an `inbox`. One extra read, keyed to the picked repo,
        // and only when no dir was given. Root stays the fallback, so a repo
        // that declares nothing behaves exactly as before. The resolved
        // destination is shown on the armed button, so the second tap is a
        // confirm of where the files actually go.
        if (!dest.dir) {
          let box;
          try { box = await asJob('the destination\'s inbox', 'tap', () => this.receiverInbox(dest.repo)); }
          catch (e) {
            return toast('warning', 'Nothing was sent: ' + dest.repo + ' names its inbox in .web-tools.json, which could not be read ('
              + window.GH.why(e) + '). Try again, or name a folder.', 'alert-error', 8000);
          }
          if (box) dest = { ...dest, dir: box.dir, ref: box.ref || dest.ref };
        }
        this.resolvedDest = dest;
        // A ref copying onto itself (same repo/ref, no dir) is a no-op guard;
        // local files have no source, so they never trip it.
        const selfCopies = this.refItems.filter(it =>
          it.repo === dest.repo && !dest.dir && (dest.ref || '') === (it.ref || ''));
        if (selfCopies.length) {
          return toast('warning', window.plural(selfCopies.length, 'staged file') + ' would copy onto themselves — add a :dir or @ref', 'alert-error', 5000);
        }
        if (!this.sendArmed) {
          this.sendArmed = true;
          setTimeout(() => { this.sendArmed = false; }, 3000);
          return;
        }
        this.sendArmed = false;
        await this.deposit(this.items, dest);
      },

      // Items to a resolved destination, in one commit: { ok, failures }, or null
      // when nothing was written. ONE COMMIT FOR THE WHOLE DEPOSIT, which is why
      // every source is read before anything is written: a set that landed file
      // by file would leave half of itself behind when one read failed late.
      async deposit(items, dest) {
        if (this.sending || !items.length) return null;
        const toast = Alpine.store('toast');
        const to = items.map(it => joinDir(dest.dir, it.local ? it.name : it.path));
        const twice = to.find((p, i) => to.indexOf(p) !== i);
        if (twice) {
          toast('warning', 'Nothing was sent: two staged files would land on ' + twice + '. Rename one, or send them to different folders.', 'alert-error', 8000);
          return null;
        }
        this.sending = true;
        this.sendStatus = '';
        try {
          return await asJob('send', 'tap', async () => {
            const destGh = this.srcGh(dest.repo, dest.ref);
            if (!destGh.commitFiles) await window.gh?.load('gh-transfer.js');
            if (!destGh.commitFiles) throw new Error('gh-transfer.js did not load');
            const files = [], failures = [];
            for (const [i, it] of items.entries()) {
              // A dropped file goes as the bytes it came in: its text has lost
              // any byte-order mark, which Windows PowerShell needs.
              try {
                files.push({ path: to[i], content: it.local ? window.GH.toBase64(it.bytes || it.text)
                  : (await this.srcGh(it.repo, it.ref).getRaw(it.path)).content });
              } catch (e) { failures.push({ path: to[i], error: window.GH.why(e) }); }
              this.sendStatus = 'reading ' + (i + 1) + '/' + items.length + '…';
            }
            let sha = '';
            if (files.length) {
              this.sendStatus = 'committing ' + window.plural(files.length, 'file') + '…';
              sha = ((await destGh.commitFiles(files, { message: this.depositMessage(files, dest) })).sha || '').slice(0, 7);
            }
            const ok = files.length;
            this.sendStatus = ok + '/' + items.length + ' copied to ' + dest.repo + (dest.dir ? ':' + dest.dir : '') + (sha ? ' in ' + sha : '')
              + (failures.length ? '; not read: ' + failures.map(f => f.path).join(', ') : '');
            if (failures.length) toast('warning', failures.map(f => f.path + ' was not sent: ' + f.error).join('\n'), 'alert-error', 8000);
            else toast('paper-plane-tilt', 'Copied ' + window.plural(ok, 'file') + ' to ' + dest.repo, 'alert-success', 4000);
            return { ok, failures };
          });
        } catch (e) {
          this.sendStatus = '';
          toast('warning', 'Copy failed: ' + (e.message || e), 'alert-error', 6000);
          return null;
        } finally { this.sending = false; }
      },
    };
    return window.viewParts(own, 'alpineComponents/stage.js', STAGE_PARTS, { asJob });
  });
});
