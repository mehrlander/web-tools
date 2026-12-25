// kits/fab-stage.js: the floor panel's Stage tab, the staged set (window.FabStage).
// The app's staged files as rows, with a preview, the bundle's verbs and the
// declared inboxes. The reception card for a dropped link (fab-drop.js) leads it.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

// This tab's anatomy (FLOOR_ANATOMY in alpineComponents/fab.js says what an entry holds).
const FLOOR_ANATOMY = {
  stage: {
    template: 'inline', pattern: 'list-detail',
    departs: 'One card per repo@ref, the preview toggled in place, and a drop reception card and a button bar above the list.',
    loaders: ['_stageRead'],
    parts: [
      { part: 'Frame', fields: [
        { field: 'file count', kind: 'derived', from: 'the staged items' },
        { field: 'inbox chips', kind: 'file', from: '{owner}/{repo}:.web-tools.json', key: 'stage.targets, beside the estate repos' },
        { field: 'reception card', kind: 'browser', from: 'the link last dropped on the FAB' },
      ] },
      { part: 'Item group', fields: [
        { field: 'repo@ref', kind: 'derived', from: 'the staged items' },
        { field: 'count', kind: 'derived', from: 'the staged items' },
      ] },
      { part: 'Item', fields: [
        { field: 'staged files', kind: 'browser', from: 'memory:Alpine.store("browser").stage' },
      ] },
      { part: 'Title', fields: [
        { field: 'path or name', kind: 'browser', from: 'memory:Alpine.store("browser").stage' },
      ] },
      { part: 'Meta', fields: [
        { field: 'size', kind: 'browser', from: 'memory:Alpine.store("browser").stage' },
        { field: 'has a note', kind: 'derived', from: 'another staged item\'s noteFor' },
      ] },
      { part: 'Links', fields: [
        { field: 'GitHub', kind: 'derived', from: 'repo, ref and path' },
      ] },
      { part: 'Detail', fields: [
        { field: 'preview', kind: 'endpoint', from: 'GET /repos/{owner}/{repo}/contents/{path}?ref={ref}', key: 'content' },
      ] },
    ],
    models: [
      { row: 'One staged file: a file in a repository, or one held in the browser.',
        key: 'the repository, branch and path, or the local item\'s id',
        base: ['memory:Alpine.store("browser").stage'],
        joined: {
          'GET /repos/{owner}/{repo}/contents/{path}?ref={ref}': 'repository, branch and path',
        },
      },
    ],
    outside: {
      '{owner}/{repo}:.web-tools.json': 'the inbox buttons above the list',
      'the link last dropped on the FAB': 'the reception card above the list',
    },
  },
}; // FLOOR_ANATOMY end

window.FabStage = {
  joined() {
    // The ring reads the open row's file again (floorRefresh).
    this.floorPartHandle('stage', { busy: () => false, refresh: () => {
      this.stageTexts = {};
      const r = this.floorStaged.find(x => x.key === this.stageOpen);
      if (r) this._stageShow(r);
    } });
  },
  seats: () => ({ stage: `
              <!-- THE STAGE PAGE, since 2026-12-08: the app's staged fileset
                   (Alpine.store('browser').stage, the one array the Stage
                   view's bench works on), drawn as the bench draws it, at the
                   floor's width: a card per repo@ref, then a card of local
                   items with a note under its subject, each row marked as the
                   bench marks it (stage.js, the groups and localItems
                   templates). A drop of a file or text on the launcher, or of
                   a link on its Stage ear, stages through the app's intake
                   (app/index.html, takeAppDrop) and opens this page on what
                   landed (showStaged). A row picks the item for the one
                   preview, beside the list when the floor is wide and under it
                   when not: local text as written, a repo file read at its ref
                   with the bench's own client, a binary by its size.
                   THE STAGE VIEW CARD leads the page, in the app as off it:
                   since the header's Stage stop opens this page (2026-12-16),
                   it is the visible way from here to the Stage view, the
                   bench, which works on the same set. Off the app it is a
                   link to the app's Stage view; in the app it opens the view
                   in the page area above (stageOpenView).
                   THE BAR is the bench's set and bundle verbs as icons: copy
                   the set as one block in the bench's format, copy a stage
                   link, clear (the bench's broom).
                   SEND stays the bench's, behind its two-tap arm and its
                   folder picker; the page offers the declared inboxes the
                   bench offers (destPills), and a tap aims the bench at one
                   and opens it. Off the app nothing stages, so the page is one
                   link to the app's Stage view.
                   THE RECEPTION CARD leads the page while a link dropped on
                   the launcher's disc, or on the open floor panel, waits on
                   it (receiveDrop). The card is about the thing the link
                   names, not the link (the owner, 2026-12-15 22:07Z): its
                   referent (dropRef, from kits/link-referent.js through the
                   app's dropReferent, with a session's record from the
                   app's dropLookup folded in) as an icon or favicon, a
                   noun, a title, a line of where it lives, a quoted note
                   (a walkthrough's first step, a view's gloss), a file's
                   head, and chips for the view it opens. The whole body is
                   one link: a tap opens the referent (dropCardActions'
                   first). Under it a muted line says it came from a
                   dropped link, as host and path with the address in the
                   tip. The other choices are icons in the card's top
                   corner, clear of the launcher drawn over the panel's
                   bottom corner: Stage, the thing on GitHub or claude.ai,
                   any page's own buttons, and ✕, which puts the card away
                   and stages nothing. One line
                   appears only when the lookup could not answer. Built for
                   inquiries/drop-reception-ty6mwn.md, questions 1 (B),
                   2 (A) and 6 (B). -->
                <div class="flex flex-col gap-2">
                <template x-if="dropCard">
                <article class="relative @3xl:mr-16 rounded-box border border-base-300 bg-base-100 shadow-sm overflow-hidden min-w-0" data-fab-floor-drop :data-kind="dropCard.reading.kind">
                  <a :href="dropCardPrimary?.href || dropCard.uri || null" :target="dropCardPrimary?.how === 'link' ? '_blank' : null" rel="noopener"
                     @click="dropCardPick(dropCardPrimary, $event)" data-fab-drop-primary :data-fab-drop-do="dropCardPrimary?.how === 'link' ? null : dropCardPrimary?.how"
                     :data-fab-drop-elsewhere="dropCardPrimary?.how === 'link' ? '' : null"
                     :aria-label="(dropCardPrimary?.label || 'Open') + ': ' + dropRef.title" :data-title-tip="dropCardPrimary?.tip"
                     class="group flex flex-col gap-2 p-3 pr-2 min-w-0 cursor-pointer hover:bg-base-200/60 focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2">
                    <div class="flex items-start gap-3 min-w-0">
                      <div class="size-11 shrink-0 rounded-box grid place-items-center" data-fab-drop-glyph
                           :class="{ primary: 'bg-primary/15 text-primary', secondary: 'bg-secondary/15 text-secondary', accent: 'bg-accent/15 text-accent', info: 'bg-info/15 text-info',
                                     success: 'bg-success/15 text-success', warning: 'bg-warning/20 text-warning-content', error: 'bg-error/15 text-error' }[dropRef.tone] || 'bg-base-200 text-base-content/70'">
                        <template x-if="dropRef.img &amp;&amp; !dropCard.imgFailed">
                          <img :src="dropRef.img" alt="" class="size-6" @error="dropCard.imgFailed = true">
                        </template>
                        <i x-show="!dropRef.img || dropCard.imgFailed" class="ph text-2xl" :class="dropRef.icon"></i>
                      </div>
                      <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-1.5 min-w-0 text-xs text-base-content/60" :style="{ paddingRight: (1 + dropCardMore.length + dropCard.buttons.length) * 1.75 + 'rem' }">
                          <span class="uppercase tracking-wide font-medium truncate" x-text="dropRef.noun" data-fab-drop-noun></span>
                          <span x-show="dropRef.state" class="badge badge-xs shrink-0 normal-case tracking-normal"
                                :class="{ primary: 'badge-primary', secondary: 'badge-secondary', accent: 'badge-accent', info: 'badge-info', success: 'badge-success', warning: 'badge-warning', error: 'badge-error' }[dropRef.state?.tone] || 'badge-neutral'" x-text="dropRef.state?.label" data-fab-drop-state></span>
                          <i x-show="dropCardBusy" class="ph ph-circle-notch animate-spin shrink-0" aria-label="Looking it up" data-fab-drop-busy></i>
                        </div>
                        <div class="font-semibold leading-snug line-clamp-3 break-words group-hover:text-primary"><span x-text="dropRef.title" data-fab-drop-title></span><i class="ph ml-1 align-[-2px] text-base-content/40 group-hover:text-primary"
                           :class="{ link: 'ph-arrow-up-right', stage: 'ph-tray-arrow-down' }[dropCardPrimary?.how] || 'ph-arrow-right'"></i></div>
                        <div x-show="dropRef.sub" class="text-sm text-base-content/60 truncate" x-text="dropRef.sub" :data-title-tip="dropRef.sub" data-fab-drop-sub></div>
                      </div>
                    </div>
                    <p x-show="dropRef.note" class="border-l-2 border-base-300 pl-2 text-sm text-base-content/80 line-clamp-3 break-words" x-text="dropRef.note" data-fab-drop-note></p>
                    <pre x-show="dropRef.preview" class="max-h-32 overflow-hidden rounded bg-base-200 p-2 font-mono text-xs whitespace-pre text-base-content/80" x-text="dropRef.preview" data-fab-drop-preview></pre>
                    <div x-show="dropCardLookupShown" class="flex items-start gap-1.5 min-w-0 text-sm text-base-content/70" :data-state="dropCard.lookup.state" data-fab-drop-lookup>
                      <i class="ph ph-info text-base text-warning shrink-0 mt-0.5"></i><span class="min-w-0 flex-1" x-text="dropCard.lookup.note"></span>
                    </div>
                    <div x-show="dropRef.chips.length" class="flex flex-wrap items-center gap-1 min-w-0" data-fab-drop-chips>
                      <template x-for="ch in dropRef.chips" :key="ch.icon + ch.label">
                        <span class="badge badge-sm badge-ghost gap-1 max-w-full min-w-0"><i class="ph shrink-0" :class="ch.icon"></i><span class="truncate" x-text="ch.label"></span></span>
                      </template>
                    </div>
                  </a>
                  <div class="flex items-center gap-1 min-w-0 border-t border-base-300 bg-base-200/40 pl-3 pr-16 @3xl:pr-3 py-1 text-xs text-base-content/50" data-fab-drop-source>
                    <i class="ph ph-link-simple shrink-0"></i>
                    <span class="min-w-0 truncate font-mono" x-text="dropCardSource" :data-title-tip="'Dropped link: ' + (dropCard.uri || dropCard.text)" data-fab-drop-uri></span>
                  </div>
                  <div class="absolute top-1.5 right-1.5 flex items-center text-base-content/50" data-fab-drop-choices>
                    <template x-for="a in dropCardMore" :key="a.how + a.label">
                      <a :href="a.how === 'link' ? a.href : null" :target="a.how === 'link' ? '_blank' : null" rel="noopener" role="button"
                         @click="dropCardPick(a, $event)" class="btn btn-ghost btn-xs btn-square cursor-pointer hover:text-primary"
                         :data-fab-drop-do="a.how === 'link' ? null : a.how" :data-fab-drop-elsewhere="a.how === 'link' ? '' : null"
                         :aria-label="a.label" :data-title-tip="a.tip">
                        <i class="ph text-base" :class="a.icon"></i>
                      </a>
                    </template>
                    <template x-for="b in dropCard.buttons" :key="b.id">
                      <button type="button" @click="dropCardDo('page:' + b.id)" class="btn btn-ghost btn-xs btn-square cursor-pointer hover:text-primary" :data-fab-drop-do="'page:' + b.id"
                              :aria-label="b.label" :data-title-tip="b.label">
                        <i class="ph text-base" :class="b.icon"></i>
                      </button>
                    </template>
                    <button type="button" @click="dropCardClose()" class="btn btn-ghost btn-xs btn-square cursor-pointer hover:text-error" aria-label="Put the card away, staging nothing" data-title-tip="Put the card away, staging nothing" data-fab-drop-close>
                      <i class="ph ph-x text-base"></i>
                    </button>
                  </div>
                </article>
                </template>
                <a x-show="!stageHere" :href="appBase + '?view=stage'" data-fab-stage-away
                   class="flex items-center gap-2 min-w-0 rounded-box border border-base-300 p-2 hover:bg-base-200 hover:text-primary cursor-pointer">
                  <i class="ph ph-stack text-xl text-primary shrink-0"></i>
                  <span class="text-sm min-w-0 flex-1">Stage view</span>
                  <i class="ph ph-arrow-square-out text-base text-base-content/50 shrink-0"></i>
                </a>
                <template x-if="stageHere">
                <div class="flex flex-col gap-2 min-w-0">
                  <button type="button" @click="stageOpenView()" data-fab-stage-do="view" data-at="floor-stage-view" aria-label="Open the Stage view"
                          data-title-tip="Opens in the page area above: the Stage view, the bench, on this set. Compare, notes, conversions, a git change, a typed destination"
                          class="flex items-center gap-2 min-w-0 rounded-box border border-base-300 p-2 text-left hover:bg-base-200 hover:text-primary cursor-pointer">
                    <i class="ph ph-stack text-xl text-primary shrink-0"></i>
                    <span class="text-sm min-w-0 flex-1">Stage view</span>
                    <i class="ph ph-arrow-up text-base text-base-content/50 shrink-0"></i>
                  </button>
                  <div class="flex items-center gap-0.5 min-w-0" data-fab-stage-bar>
                    <span class="mr-auto flex items-baseline gap-1.5 px-1 min-w-0 font-mono text-xs text-base-content/60 tabular-nums" data-fab-stage-stat>
                      <span x-show="floorStaged.length" x-text="floorStaged.length + (floorStaged.length === 1 ? ' file' : ' files')" data-fab-stage-count-text></span>
                      <span x-show="floorStageLocalSize" class="truncate" x-text="'· ' + floorStageLocalSize + ' local'"></span>
                    </span>
                    <button type="button" @click="stageCopyAll()" :disabled="!floorStaged.length || !!stageBusy" class="btn btn-ghost btn-sm btn-square cursor-pointer hover:text-primary" data-fab-stage-do="copy" aria-label="Copy the set as one block" data-title-tip="Copy the set as one block, each file under its own header">
                      <i class="ph text-lg" :class="stageBusy ? 'ph-circle-notch animate-spin' : stageDone === 'copy' ? 'ph-check text-success' : 'ph-copy'"></i>
                    </button>
                    <button type="button" @click="stageCopyLink()" :disabled="!floorStaged.length" class="btn btn-ghost btn-sm btn-square cursor-pointer hover:text-primary" data-fab-stage-do="link" aria-label="Copy a stage link" data-title-tip="Copy a stage link that reopens this set (local binaries left out)">
                      <i class="ph text-lg" :class="stageDone === 'link' ? 'ph-check text-success' : 'ph-link'"></i>
                    </button>
                    <div class="w-px self-stretch bg-base-300 mx-0.5"></div>
                    <button type="button" @click="stageClear()" :disabled="!floorStaged.length" class="btn btn-ghost btn-sm btn-square cursor-pointer hover:text-error" data-fab-stage-do="clear" aria-label="Clear the stage" data-title-tip="Clear the stage">
                      <i class="ph ph-broom text-lg"></i>
                    </button>
                  </div>
                  <div x-show="floorStaged.length &amp;&amp; floorStageInboxes.length" class="flex items-center gap-1 flex-wrap min-w-0" data-fab-stage-send data-at="floor-stage-send">
                    <i class="ph text-base text-base-content/50 shrink-0 px-0.5" :class="stageSending ? 'ph-circle-notch animate-spin' : 'ph-paper-plane-tilt'"
                       data-title-tip="Declared inboxes: tap one, then tap again within 3 seconds to send the set there in one commit"></i>
                    <template x-for="p in floorStageInboxes" :key="p.spec">
                      <button type="button" @click="stageSendTo(p.spec)" :data-fab-stage-inbox="p.spec" :disabled="stageSending"
                              class="btn btn-xs gap-1 font-normal cursor-pointer min-w-0" :class="stageArmed === p.spec ? 'btn-warning' : 'btn-ghost border border-base-300 hover:text-primary'"
                              :aria-label="(stageArmed === p.spec ? 'Tap again to send to ' : 'Send to ') + p.spec"
                              :data-title-tip="stageSendTip(p)">
                        <i class="ph shrink-0" :class="stageArmed === p.spec ? 'ph-paper-plane-tilt' : (p.kind === 'repo' ? 'ph-package text-base-content/60' : 'ph-kanban text-base-content/60')"></i>
                        <span x-text="stageArmed === p.spec ? 'Send ' + floorStaged.length + '?' : p.label"></span>
                        <span x-show="stageArmed !== p.spec" class="font-mono text-base-content/60" x-text="p.dir"></span>
                      </button>
                    </template>
                  </div>
                  <p x-show="stageSendNote" class="px-1 text-xs text-base-content/70 break-words" x-text="stageSendNote" data-fab-stage-sent></p>
                  <div x-show="!floorStaged.length &amp;&amp; !dropCard" class="flex items-center gap-2 px-1 py-2 text-sm text-base-content/50" data-fab-stage-empty>
                    <i class="ph ph-tray-arrow-down text-lg shrink-0"></i><span>Nothing staged</span>
                  </div>
                  <div x-show="floorStaged.length" class="grid gap-2 items-start min-w-0" :class="stageSel ? '@3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]' : ''">
                  <div class="grid gap-2 grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] items-start min-w-0" data-at="floor-stage-list">
                  <template x-for="g in floorStageGroups" :key="g.key">
                    <section class="rounded-box border border-base-300 overflow-hidden min-w-0" :data-fab-stage-group="g.key">
                      <div class="px-2 py-1 bg-base-200/60 font-mono text-sm flex items-center gap-1.5 min-w-0">
                        <i class="ph text-base-content/60 shrink-0" :class="g.icon"></i>
                        <span class="truncate" x-text="g.label" :data-title-tip="g.label"></span>
                        <span class="text-base-content/40 shrink-0 tabular-nums" x-text="'· ' + g.rows.length"></span>
                      </div>
                      <ul role="list" class="p-1 flex flex-col" :aria-label="g.label">
                        <template x-for="r in g.rows" :key="r.key">
                          <li class="min-w-0" :data-fab-staged="r.key">
                            <div class="group flex items-center gap-1 min-w-0 rounded hover:bg-base-200" :class="stageOpen === r.key ? 'bg-base-200' : recentOpened === 'stage:' + r.key ? 'ring-1 ring-primary' : ''">
                              <button type="button" @click="stageGo(r)" :aria-pressed="stageOpen === r.key ? 'true' : 'false'" data-fab-staged-toggle
                                      :data-title-tip="r.local ? 'Read it here' : 'Opens in the page area above: ' + r.label"
                                      class="flex-1 min-w-0 flex items-center gap-1.5 px-1.5 py-1 text-left cursor-pointer hover:text-primary" :class="stageOpen === r.key ? 'text-primary' : ''">
                                <i class="ph text-base shrink-0" :class="r.icon"></i>
                                <span class="truncate font-mono text-sm min-w-0" x-text="r.shown"></span>
                                <span x-show="r.home" class="shrink-0 rounded px-1 text-[0.65rem] font-semibold uppercase tracking-wide bg-base-200 text-base-content/60" x-text="r.home" data-fab-staged-home></span>
                                <span x-show="r.size" class="font-mono text-xs text-base-content/50 tabular-nums shrink-0" x-text="r.size"></span>
                                <i x-show="r.hasNote" class="ph-fill ph-chat-teardrop-text text-sm text-primary shrink-0" data-title-tip="Has a note" data-fab-staged-noted></i>
                              </button>
                              <a x-show="r.href" :href="r.href" target="_blank" rel="noopener" data-fab-staged-gh
                                 class="shrink-0 px-0.5 text-base-content/40 hover:text-primary cursor-pointer" :aria-label="r.label + ' on GitHub'" :data-title-tip="r.label + ' on GitHub'">
                                <i class="ph ph-github-logo text-base"></i></a>
                              <button type="button" @click="stageCopy(r)" x-show="!r.binary" class="btn btn-ghost btn-xs btn-square text-base-content/40 cursor-pointer hover:text-primary" aria-label="Copy this file's text" data-title-tip="Copy this file's text" data-fab-staged-copy>
                                <i class="ph text-base" :class="stageDone === r.key ? 'ph-check text-success' : 'ph-copy'"></i>
                              </button>
                              <button type="button" @click="stageRemove(r)" class="btn btn-ghost btn-xs btn-square text-base-content/40 cursor-pointer hover:text-error" aria-label="Take it off the stage" data-title-tip="Take it off the stage" data-fab-staged-remove>
                                <i class="ph ph-x text-base"></i>
                              </button>
                            </div>
                          </li>
                        </template>
                      </ul>
                    </section>
                  </template>
                  </div>
                  <!-- ONE PREVIEW, beside the list from 48rem and under it
                       below that, so the list keeps its shape while an item
                       is read (house style rules 11 and 12). -->
                  <template x-for="r in (stageSel ? [stageSel] : [])" :key="r.key">
                    <section class="rounded-box border border-base-300 overflow-hidden min-w-0" :data-fab-stage-preview="r.key">
                      <div class="px-2 py-1 bg-base-200/60 flex items-center gap-1.5 min-w-0">
                        <i class="ph text-base shrink-0" :class="r.icon"></i>
                        <span class="truncate font-mono text-sm min-w-0 flex-1" x-text="r.label" :data-title-tip="r.label"></span>
                        <span x-show="r.size" class="font-mono text-xs text-base-content/50 tabular-nums shrink-0" x-text="r.size"></span>
                        <button type="button" @click="stageOpen = ''" class="btn btn-ghost btn-xs btn-square text-base-content/50 cursor-pointer hover:text-primary" aria-label="Close the preview" data-title-tip="Close the preview" data-fab-stage-preview-close>
                          <i class="ph ph-x text-base"></i>
                        </button>
                      </div>
                      <div class="p-1" data-fab-staged-body>
                        <span x-show="r.binary" class="block px-1 py-1 font-mono text-xs text-base-content/60" x-text="'binary · ' + r.size"></span>
                        <span x-show="!r.binary &amp;&amp; stageTexts[r.key] == null &amp;&amp; !r.local &amp;&amp; !stageErr" class="loading loading-dots loading-sm text-base-content/40 m-1"></span>
                        <p x-show="stageErr" class="px-1 py-1 text-sm text-error break-words" x-text="stageErr"></p>
                        <pre x-show="stagePreview(r) != null" class="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded bg-base-200 p-2 font-mono text-sm" x-text="stagePreview(r)" data-fab-staged-text></pre>
                      </div>
                    </section>
                  </template>
                  </div>
                </div>
                </template>
                </div>` }),
  members() {
    const floorHomeOf = window.FabParts.homeOf;
    return {
      // ── The Stage page ─────────────────────────────────────────────────
      // The app's staged set, the array the Stage view's bench reads
      // (Alpine.store('browser').stage), drawn as rows. Only the app stages
      // (StageIntake, alpineComponents/stage.js), so elsewhere the page
      // points at it. A repo file's text is read when its row opens, with
      // the client the bench reads by (srcGh), and kept by key.
      stageOpen: '', stageTexts: {}, stageErr: '', stageBusy: false, stageDone: '',
      stageArmed: '', stageSending: false, stageSendNote: '',
      STAGE_PREVIEW: 6000,
      get stageHere() { return !!(window.StageIntake && window.__app); },
      // One row per staged item, in the stage's own order (the order the
      // bench's bundle keeps, so Copy matches the view's block). Each row is
      // marked as the bench marks it: a ref as a file, a local item as a
      // dashed file, a note as a note, a git change as a commit.
      get floorStaged() {
        const IN = window.StageIntake, items = Alpine.store('browser')?.stage;
        if (!IN || !Array.isArray(items)) return [];
        const noted = new Set(items.map(it => it.noteFor).filter(Boolean));
        return items.map(it => {
          const key = IN.keyOf(it), hasNote = noted.has(key);
          if (it.local) return { key, it, local: true, binary: !it.isText, name: it.name, label: it.name, shown: it.name, href: '', hasNote,
            size: this.fmtB(it.size),
            icon: it.isGitChange ? 'ph-git-commit text-primary' : it.noteFor ? 'ph-chat-teardrop-text text-primary' : 'ph-file-dashed text-warning' };
          const label = window.StageLink.fmtItem(it);
          return { key, it, local: false, binary: false, name: String(it.path).split('/').pop(), label, shown: it.path, size: '', hasNote, home: floorHomeOf(it.path).label,
            icon: 'ph-file text-info', group: it.repo + (it.ref ? '@' + it.ref : ''),
            href: window.RepoAddress?.github.of(it) || '' };
        });
      },
      // The bench's grouping (stage.js groups, localItems): a card per
      // repo@ref, then one card of local items, where a note sits directly
      // under the item it is about.
      get floorStageGroups() {
        const rows = this.floorStaged, out = new Map();
        for (const r of rows) if (!r.local) {
          if (!out.has(r.group)) out.set(r.group, { key: r.group, label: r.group, icon: 'ph-git-branch', rows: [] });
          out.get(r.group).rows.push(r);
        }
        const local = rows.filter(r => r.local), notes = local.filter(r => r.it.noteFor), placed = new Set(), lrows = [];
        for (const r of local) {
          if (r.it.noteFor) continue;
          lrows.push(r);
          for (const n of notes) if (n.it.noteFor === r.key) { lrows.push(n); placed.add(n); }
        }
        lrows.push(...notes.filter(n => !placed.has(n)));
        const groups = [...out.values()];
        if (lrows.length) groups.push({ key: 'local', label: 'local', icon: 'ph-upload-simple', rows: lrows });
        return groups;
      },
      get stageSel() { return this.stageOpen ? this.floorStaged.find(r => r.key === this.stageOpen) || null : null; },
      get floorStageLocalSize() {
        const local = this.floorStaged.filter(r => r.local);
        return local.length ? this.fmtB(local.reduce((n, r) => n + (r.it.size || 0), 0)) : '';
      },
      // The declared inboxes the bench offers beside its Send (stage.js
      // destPills, over pickerRoots): the open repo's, each estate repo's,
      // and each stage target's, then each repo's projects'.
      get floorStageInboxes() {
        const shell = window.__app, RA = window.RepoAddress, s = Alpine.store('browser');
        if (!shell || !RA?.box || !s) return [];
        const roots = [], seenRoot = new Set();
        const root = (repo) => { if (repo && !seenRoot.has(repo)) { seenRoot.add(repo); roots.push(repo); } };
        root(s.repo);
        for (const r of (shell.estateRepos || [])) root(r.repo);
        for (const t of (s.config?.stage?.targets || [])) { try { root(RA.parse(t)?.repo); } catch { /* not an address */ } }
        const out = [], seen = new Set();
        const push = (label, kind, box) => {
          if (!box?.repo) return;
          const spec = box.repo + (box.ref ? '@' + box.ref : '') + ':' + (box.dir || '');
          if (seen.has(spec)) return;
          seen.add(spec);
          out.push({ label, kind, spec, dir: box.dir || '(root)' });
        };
        for (const repo of roots) {
          const cfg = (repo === s.repo && s.config) ? s.config : shell.estateConfigs?.[repo];
          if (!cfg) continue;
          push(repo.split('/').pop(), 'repo', RA.box(cfg, 'inbox', repo));
          for (const p of (shell.repoProjects?.(repo, cfg) || [])) push(p.label, 'project', p.inbox);
        }
        return out;
      },
      // A row's tap. A repo file opens in the page area above by its kind
      // (FLOOR_HOMES, through openRecentRow) and stays ringed here; a local
      // item has no address to open, so it reads in the preview here.
      stageGo(r) {
        if (!r) return;
        if (r.local) return this.stageToggle(r);
        this.stageOpen = '';
        this.recentOpened = 'stage:' + r.key;
        return this.openRecentRow({ key: 'stage:' + r.key, repo: r.it.repo, branch: r.it.ref || '', path: r.it.path });
      },
      stageSendTip(p) {
        const n = this.floorStaged.length;
        if (this.stageArmed === p.spec) return 'Tap again to send ' + n + (n === 1 ? ' file' : ' files') + ' to ' + p.spec + ' in one commit';
        return 'Send the set to ' + p.spec + ': tap, then tap again';
      },
      // SENDING FROM THE PANEL, as the bench's send() does (stage.js): one
      // commit for the whole set at the inbox's repo and branch, each repo
      // file under its own path below the inbox's folder and each local
      // item under its name, read in full before anything is written; a
      // source that cannot be read is reported and left out. Two taps, the
      // first arming the pill for 3 seconds. A set holding a git change, or
      // copying a repo file onto itself, goes to the bench instead, which
      // handles both.
      async stageSendTo(spec) {
        if (this.stageSending) return;
        const rows = this.floorStaged, dest = this._stageDest(spec);
        if (!rows.length || !dest) return;
        const selfCopy = rows.some(r => !r.local && r.it.repo === dest.repo && !dest.dir && (dest.ref || '') === (r.it.ref || ''));
        if (selfCopy || rows.some(r => r.it.isGitChange)) return this._stageAimBench(spec);
        if (this.stageArmed !== spec) {
          this.stageArmed = spec; this.stageSendNote = '';
          clearTimeout(this._stageArmT);
          this._stageArmT = setTimeout(() => { if (this.stageArmed === spec) this.stageArmed = ''; }, 3000);
          return;
        }
        this.stageArmed = '';
        clearTimeout(this._stageArmT);
        this.stageSending = true;
        const toast = Alpine.store('toast');
        try {
          const destGh = this._stageGh(dest.repo, dest.ref);
          if (!destGh.commitFiles && !await this._selfLoad('gh-transfer.js', () => !!destGh.commitFiles)) throw new Error('gh-transfer.js did not load');
          const G = destGh.constructor && destGh.constructor.toBase64 ? destGh.constructor : window.GH;
          const join = (dir, name) => dir ? dir.replace(/\/+$/, '') + '/' + name : name;
          const files = [], failed = [];
          let sha = '';
          await window.GH.job('Stage: send', 'tap', async () => {
            for (const r of rows) {
              const to = join(dest.dir, r.local ? r.it.name : r.it.path);
              try {
                if (r.local) files.push({ path: to, content: G.toBase64(r.it.isText ? r.it.text : r.it.bytes) });
                else files.push({ path: to, content: (await this._stageGh(r.it.repo, r.it.ref).getRaw(r.it.path)).content });
              } catch (e) { failed.push(to); }
            }
            if (files.length) {
              const res = await destGh.commitFiles(files, { message: this._stageMessage(files, dest) });
              sha = String(res?.sha || '').slice(0, 7);
            }
          });
          const where = dest.repo + (dest.dir ? ':' + dest.dir : '');
          this.stageSendNote = files.length + ' of ' + rows.length + ' sent to ' + where + (sha ? ' in ' + sha : '') + (failed.length ? '; not read: ' + failed.join(', ') : '');
          toast?.(failed.length ? 'warning' : 'paper-plane-tilt', this.stageSendNote, failed.length ? 'alert-error' : 'alert-success', 5000);
        } catch (e) {
          this.stageSendNote = 'Send failed: ' + (e?.message || e);
          toast?.('warning', this.stageSendNote, 'alert-error', 6000);
        } finally { this.stageSending = false; }
      },
      // An inbox's spec, as floorStageInboxes writes it: repo[@ref]:dir.
      _stageDest(spec) {
        const RA = window.RepoAddress, t = String(spec || '').trim();
        if (!RA) return null;
        const a = t.endsWith(':') ? RA.parseRepo(t.slice(0, -1)) : RA.parse(t);
        return a ? { repo: a.repo, ref: a.ref || '', dir: a.path || '' } : null;
      },
      // The bench's deposit message (stage.js depositMessage), word for word.
      _stageMessage(files, dest) {
        const n = files.length, where = dest.repo + (dest.dir ? ':' + dest.dir : '');
        const lines = files.slice(0, 20).map(f => '- ' + f.path);
        if (n > 20) lines.push('- …and ' + (n - 20) + ' more');
        return 'Add ' + n + ' file' + (n === 1 ? '' : 's') + ' to ' + where + ' via Web Tools\n\n' + lines.join('\n') + '\n';
      },
      // Aim the bench and open it, as the viewer's reception does
      // (viewer.js): parked on the store for a bench that mounts on the way
      // in, handed straight to one already mounted. The send then is the
      // bench's, behind its two-tap arm.
      _stageAimBench(spec) {
        const s = Alpine.store('browser');
        if (s) s.stageAim = spec;
        this.stageOpenView();
        const bench = [...document.querySelectorAll('[x-data]')]
          .map(el => { try { return Alpine.$data(el); } catch { return null; } })
          .find(d => d && typeof d.aim === 'function' && 'destSpec' in d);
        if (bench) { bench.aim(spec); if (s) s.stageAim = ''; }
      },
      _stageMark(what) {
        this.stageDone = what;
        clearTimeout(this._stageDoneT);
        this._stageDoneT = setTimeout(() => { if (this.stageDone === what) this.stageDone = ''; }, 1500);
      },
      // The app's report of what a drop on the launcher staged: the page
      // opens, on the one item when one landed.
      showStaged(added = []) {
        const IN = window.StageIntake;
        this.stageOpen = IN && added.length === 1 ? IN.keyOf(added[0]) : '';
        this.openFloor('stage');
        if (this.stageOpen) { const r = this.floorStaged.find(x => x.key === this.stageOpen); if (r) this._stageShow(r); }
      },
      stageToggle(r) {
        this.stageOpen = this.stageOpen === r.key ? '' : r.key;
        if (this.stageOpen) { this._stageShow(r); this._stageReveal(); }
      },
      // Under the list on a narrow floor, the preview can open below the
      // fold: it scrolls into view, as little as it has to.
      _stageReveal() {
        this.$nextTick?.(() => document.querySelector('[data-fab-stage-preview]')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
      },
      stagePreview(r) {
        const t = r.local ? (r.binary ? null : String(r.it.text || '')) : this.stageTexts[r.key];
        if (t == null) return null;
        return t.length > this.STAGE_PREVIEW ? t.slice(0, this.STAGE_PREVIEW) + '\n…' : t;
      },
      _stageGh(repo, ref) {
        const base = Alpine.store('browser')?.gh;
        const G = base?.constructor && base.constructor !== Object ? base.constructor : window.GH;
        const inst = new G({ token: base?.token || this._savedToken(), repo });
        inst.ref = ref || '';
        return inst;
      },
      // An item's whole text: a local text's own, a repo file's as read at
      // its ref, a binary's none. A read that fails throws.
      async _stageRead(r) {
        if (r.local) return r.binary ? null : String(r.it.text || '');
        if (this.stageTexts[r.key] == null) {
          const { text } = await window.GH.job('Stage: read a file', 'tap', () => this._stageGh(r.it.repo, r.it.ref).get(r.it.path));
          this.stageTexts = { ...this.stageTexts, [r.key]: text };
        }
        return this.stageTexts[r.key];
      },
      // The same for the preview, the reason in the text's place.
      async _stageShow(r) {
        this.stageErr = '';
        try { await this._stageRead(r); }
        catch (e) { if (this.stageOpen === r.key) this.stageErr = 'Could not read ' + r.label + ': ' + (e?.message || e); }
      },
      async _stageClip(text, msg) {
        const toast = Alpine.store('toast');
        try { await navigator.clipboard.writeText(text); toast?.('copy', msg, 'alert-success', 2500); return true; }
        catch (e) { toast?.('warning', 'Copy failed: ' + (e?.message || e), 'alert-error', 5000); return false; }
      },
      async stageCopy(r) {
        let text;
        try { text = await this._stageRead(r); }
        catch (e) { return Alpine.store('toast')?.('warning', 'Could not read ' + r.label + ': ' + (e?.message || e), 'alert-error', 5000); }
        if (text != null && await this._stageClip(text, 'Copied ' + r.name)) this._stageMark(r.key);
      },
      // The set as one block, each file as it is under a `// === key ===`
      // header and a binary as a note. A file that did not read has the reason
      // under its header, and is named.
      async stageCopyAll() {
        const rows = this.floorStaged;
        if (!rows.length || this.stageBusy) return;
        this.stageBusy = true;
        try {
          const unread = [];
          const parts = await Promise.all(rows.map(async r => '// === ' + (r.local ? '(local) ' + r.name : r.label) + ' ===\n'
            + (r.binary ? '// (binary, ' + r.size + ', staged for copy)' : await this._stageRead(r).catch((e) => {
              unread.push({ id: r.label, error: e?.message || String(e) });
              return '// Could not read ' + r.label + ': ' + (e?.message || e);
            }))));
          const n = rows.length - unread.length;
          if (n && await this._stageClip(parts.join('\n\n'), 'Copied ' + n + (n === 1 ? ' file' : ' files') + ' as text')) this._stageMark('copy');
          if (unread.length) Alpine.store('toast')?.('warning', window.GH.leftOut(unread).text, 'alert-error', 5000);
        } finally { this.stageBusy = false; }
      },
      // A stage link to the app this page runs in, carrying refs and local
      // text (StageLink.mintWithLocals); a local binary cannot ride a link.
      async stageCopyLink() {
        const rows = this.floorStaged, toast = Alpine.store('toast');
        const carried = rows.filter(r => !r.binary).map(r => r.it), left = rows.length - carried.length;
        if (!carried.length) return toast?.('warning', 'Nothing to link: a local binary can\'t ride a link', 'alert-error', 5000);
        let url;
        try { url = await window.StageLink.mintWithLocals(carried, location.origin + location.pathname); }
        catch (e) { return toast?.('warning', 'Link too long: ' + (e?.message || e), 'alert-error', 6000); }
        if (await this._stageClip(url, 'Stage link copied' + (left ? ' (' + left + (left === 1 ? ' binary' : ' binaries') + ' left out)' : ''))) this._stageMark('link');
      },
      stageOpenView() {
        if (typeof window.__app?.goStage === 'function') window.__app.goStage();
        else this._go(this.appBase + '?view=stage');
      },
      // As the bench's own ✕ (rm): a note bound to the item goes with it.
      stageRemove(r) {
        const s = Alpine.store('browser'), IN = window.StageIntake;
        s.stage = (s.stage || []).filter(x => IN.keyOf(x) !== r.key && x.noteFor !== r.key);
        if (this.stageOpen === r.key) this.stageOpen = '';
      },
      stageClear() {
        Alpine.store('browser').stage = [];
        this.stageOpen = '';
      },
    };
  },
};
