// alpineComponents/repo-menu.js: the rows of the shell's menu, whatever it is
// about (window.__app.menuKind): a repository's actions, its GitHub
// destinations, the projects, the programs, a view's own rows or the
// repositories.
//
// Reads window.__app.repoMenuItems, so the shell owns the list and where to put
// it. The list is flat and short: things done TO its subject, never what is
// inside it, so no row expands. A row that leaves the app carries an out-arrow.

document.addEventListener('alpine:init', function () {
  Alpine.data('repoMenu', function () {
    return {
      description: 'Flat, compact menu that draws the rows the shell gives for its menuKind: a repository\'s actions or GitHub destinations, projects, programs, repositories, or a view\'s own rows',

      // Dense on purpose: below the 44 px floor, which is for a COLD target in
      // chrome, where these rows sit inside a panel the pointer has already
      // aimed at and opened. The same reasoning lets path-picker run its option
      // rows and crumbs below full size. .wt-menu-row (the app's <style>)
      // carries the height, 26 px for a fine pointer and 32 px for a thumb, so
      // this panel and the Activity view's branch menu stay one size.
      // What an item may carry:
      //
      // item.head says the row's label is a REPO NAME rather than a phrase, so
      // it is set in mono; the first such row has a rule above it, between the
      // caller's row and the destinations below.
      //
      // item.current marks the row the reader is already on, the open
      // project in the Project view's switcher (menuKind 'projects').
      //
      // item.child indents a row under the row above it by the sidebar's 1 px
      // rule, and item.hint is a trailing qualifier in the label tier. Both
      // serve the satellite rows of the shell's estateRepoMenuItems.
      //
      // item.img is a picture in place of the glyph: a data URL, drawn as an
      // <img> at 14 px, the project icon a manifest declares. It keeps its own
      // colour, which is the point of a project's icon; the app mark below is
      // the case where a picture should not, and is drawn inline instead.
      //
      // item.markHtml is a repository's mark as lib/kits/repo-mark.js draws it,
      // markup the caller builds (the shell's repoMarkHtml), so a repository
      // wears the same mark in this menu as in the sidebar beside it.
      //
      // item.mark: 'app' draws the app's own mark INLINE rather than as an
      // <img>, and that is the point: an <img> cannot take currentColor, so a
      // file would sit there in brand blue beside a column of muted glyphs and
      // stay blue on hover. Drawn inline with stroke:currentColor it behaves
      // like every Phosphor glyph in the panel, including going primary with
      // the row. It is an OUTLINE rendition of lib/favicon.svg (the filled
      // original): the same hexagon, bore and centre slot, with the slot
      // widened so the two halves still read as < > at 16 px. Change one and
      // look at the other.
      // Its two numbers come from Phosphor. The VIEWBOX is padded to 29 units
      // around a 22-unit-wide mark (~76%), because a Phosphor glyph keeps
      // margin inside its own box and a mark drawn edge-to-edge in the same
      // 16 px reads a size larger. The STROKE is 29 * 16/256 = 1.81,
      // Phosphor's regular weight (a 16-unit stroke on a 256 canvas) carried
      // onto this viewBox; it scales with the box, so the two move together. No backticks in here: this markup is a JS template
      // literal, and one would end it mid-component.
      template: `
        <div class="flex flex-col p-0.5">
          <template x-for="(item, i) in items" :key="item.key">
            <div :class="item.child && 'ml-3 pl-1 border-l border-base-300'">
              <div x-show="item.head && i && !items[i-1]?.head" class="mx-1.5 my-1 border-t border-base-200"></div>
              <button @click="run(item.key)" :data-title-tip="item.title || ''"
                      class="wt-menu-row w-full flex items-center gap-1.5 rounded px-1.5 text-left transition-colors hover:bg-base-200 active:bg-base-300">
                <template x-if="item.mark === 'app'">
                  <svg viewBox="1.5 1.5 29 29" fill="none" stroke="currentColor" aria-hidden="true"
                       stroke-width="1.81" stroke-linejoin="round" stroke-linecap="round"
                       class="w-4 h-4 shrink-0 text-base-content/50">
                    <path d="M10.5 6.474 L14 6.474 L14 11.969 A4.5 4.5 0 0 0 14 20.031 L14 25.526 L10.5 25.526 L5 16 Z"/>
                    <path d="M21.5 6.474 L18 6.474 L18 11.969 A4.5 4.5 0 0 1 18 20.031 L18 25.526 L21.5 25.526 L27 16 Z"/>
                  </svg>
                </template>
                <template x-if="item.img">
                  <img :src="item.img" alt="" class="w-3.5 h-3.5 shrink-0">
                </template>
                <template x-if="item.markHtml">
                  <span class="inline-flex shrink-0" x-html="item.markHtml"></span>
                </template>
                <template x-if="item.mark !== 'app' && !item.img && !item.markHtml">
                  <i class="ph shrink-0 text-sm"
                     :class="[item.icon, item.head ? 'text-base-content/70' : 'text-base-content/50']"></i>
                </template>
                <span class="min-w-0 flex-1 truncate" :class="[item.head && 'font-mono', item.current && 'text-primary font-medium']"
                      x-text="item.label"></span>
                <span x-show="item.hint" class="shrink-0 font-mono text-xs text-base-content/40" x-text="'› ' + item.hint"></span>
                <i x-show="item.external && !allExternal" class="ph ph-arrow-square-out shrink-0 text-xs text-base-content/30"></i>
              </button>
            </div>
          </template>
        </div>`,

      get items() { return window.__app?.repoMenuItems || []; },

      // The out-arrow marks the odd row out, so a list where EVERY row leaves
      // the app (the GitHub one) drops the column rather than repeating itself
      // seven times: the github-logo that opened it already said so, and the
      // width goes back to the labels. A grouped list keeps the arrows, since
      // there the in-app rows are exactly what the arrow distinguishes.
      get allExternal() { const it = this.items; return it.length > 0 && it.every(i => i.external); },

      run(key) {
        window.__app?.runRepoMenu(key);
        this.$dispatch('repo-menu-done');
      },

      init() {
        this.$el.innerHTML = this.template;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      },
    };
  });
});
