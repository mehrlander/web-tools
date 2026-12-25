// kits/stage-paste.js: what a paste carried besides the text the Stage took
// (window.StagePaste): a pill for each form the clipboard held, to stage or not,
// and what can be made from one (Markdown, Base64 and back).
//
// A part of the Stage (alpineComponents/stage.js, STAGE_PARTS, which says when it
// opens): its members become the Stage's own, so `this` is the Stage.
window.StagePaste = {
  seats: () => ({
    paste: `
                <!-- WHAT THE PASTE CARRIED, and which of it you want. One copy
                     out of a spreadsheet puts the cells, an HTML table, and a
                     picture of the range on the clipboard at once; a copy off a
                     web page puts the labels in one flavor and the addresses in
                     another. The stage takes the one it always took and this bar
                     is the choice over the rest.

                     EVERY flavor is listed, the taken one ticked. A list of
                     leftovers alone is an ADD list: bringing the html in costs
                     one tap and choosing it INSTEAD costs a tap plus hunting
                     the text down in the list below. A tick that toggles says
                     both in one control.

                     EACH PILL IS TWO CONTROLS, and the second one is the answer
                     to "which of these do I want" that a title tooltip could
                     never give: an eye that shows the actual bytes, an image
                     drawn rather than described. A tooltip is also nothing at
                     all on a phone, which is where this bar mostly gets read,
                     so without the eye the flavor with the addresses in it
                     cannot be opened before you commit to staging it.

                     A bar rather than a dialog: the common case is "take the
                     obvious one and carry on", which a modal would tax to serve
                     the rare one, and this row is also the only place that ever
                     says what a copy actually put on the clipboard. -->
                <div x-show="offers.length" x-cloak
                     class="border border-primary/30 bg-primary/10 rounded-lg px-2.5 py-2 flex flex-col gap-1.5">
                  <!-- THE CLOSE IS A CHECK, not an X. Every tap on a pill has
                       already staged or unstaged its flavor, so closing the bar
                       keeps the stage as it stands; an X that reddened on hover
                       promised an undo it never performed. Green by name rather
                       than text-success, whose winter teal is too pale to find
                       on this tint. -->
                  <div class="flex items-center gap-1.5 text-base text-base-content/60">
                    <i class="ph ph-clipboard-text text-primary"></i>
                    <span>Paste received: select which to stage</span>
                    <div class="grow"></div>
                    <button @click="dismissOffers()" class="text-green-600 text-xl leading-none cursor-pointer"
                            data-title-tip="Done: keep what is staged" aria-label="Done">
                      <i class="ph-fill ph-check-circle"></i></button>
                  </div>
                  <!-- ONE PILL PER FLAVOR, and its menu is what can be done
                       with that flavor. A conversion on a pill of its own puts
                       a derivation beside the formats it is made from; on the
                       flavor it converts, "to markdown" sits
                       next to "copy" and "to base64" and the row stops growing
                       by one pill per verb.

                       The tap still stages and unstages, which is the thing
                       wanted most and the one that should not cost a menu. -->
                  <div class="flex flex-wrap gap-1" x-effect="seedPeeks()">
                    <template x-for="fl in offers" :key="fl.name">
                      <!-- NO overflow-hidden on the badge, which is what the
                           split pill wanted for its corners and what clipped the
                           menu to a 28px box: daisyUI positions dropdown-content
                           absolutely inside the .dropdown, and an ancestor that
                           hides its overflow hides the menu with it. -->
                      <!-- A DERIVED pill is dashed, and stays dashed once it is
                           staged: the border is saying where the thing came
                           from, which does not change, while the tick says
                           whether it is on the stage, which does. A flavor the
                           clipboard carried is solid. -->
                      <div class="badge badge-lg h-auto gap-0 p-0"
                           :class="[flavorStaged(fl) ? 'badge-primary' : 'badge-outline',
                                    fl.label ? 'border-dashed' : '']">
                        <button @click="toggleFlavor(fl)" :data-peek="peekKey(fl)"
                                :data-title-tip="(flavorStaged(fl) ? 'Remove ' : 'Stage ') + fl.name + ' (' + fl.type + ')'"
                                class="flex items-center gap-1.5 px-2.5 py-1 cursor-pointer">
                          <i class="ph text-sm" :class="flavorStaged(fl) ? 'ph-check' : 'ph-plus'"></i>
                          <template x-if="flavorThumb(fl)">
                            <img :src="flavorThumb(fl)" alt=""
                                 class="h-6 w-9 object-cover object-left-top rounded-sm border border-current/30 bg-base-100">
                          </template>
                          <span class="font-mono" x-text="flavorLabel(fl)"></span>
                          <span class="opacity-50" x-text="fmtSize(fl.size)"></span>
                        </button>
                        <div class="dropdown dropdown-bottom dropdown-end self-stretch flex">
                          <button tabindex="0" :data-title-tip="'What to do with ' + fl.name"
                                  class="flex items-center px-1.5 border-l cursor-pointer opacity-60 hover:opacity-100 focus:outline-none focus:opacity-100"
                                  :class="flavorStaged(fl) ? 'border-primary-content/30' : 'border-current/30'">
                            <i class="ph ph-dots-three-outline text-sm"></i>
                          </button>
                          <ul tabindex="0" class="dropdown-content menu menu-sm bg-base-100 rounded-box z-10 mt-1 w-52 p-1 shadow-lg border border-base-300">
                            <template x-for="a in flavorActions(fl)" :key="a.id">
                              <li><a @click="runAction(fl, a); $el.blur()" class="flex items-center gap-2">
                                <i class="ph text-base" :class="a.icon"></i>
                                <span x-text="a.label"></span>
                                <span class="grow"></span>
                                <span class="opacity-50" x-text="a.note || ''"></span>
                              </a></li>
                            </template>
                          </ul>
                        </div>
                      </div>
                    </template>
                  </div>
                </div>`,
  }),
  members() {
    const { nameForFlavor, extOf } = window.StageIntake;
    // The pills' image thumbnails, source to object URL (see flavorThumb).
    const thumbs = new Map();
    return {
      // ── WHAT A PILL CAN DO WITH ITS FLAVOR ────────────────────────────────
      //
      // The pill is the SUBJECT and its menu is the verbs. A conversion belongs
      // on the flavor it converts rather than on a pill of its own, which would
      // put a derivation beside the formats it is made from; as a menu item it
      // gets base64, its inverse, and copying as siblings rather than as three
      // more pills.
      //
      // Ordered by how often it is wanted, not by kind: copy first, since the
      // reason to reach for a pill you already pasted is usually to take it out
      // again in another form.
      flavorActions(fl) {
        const IN = window.StageIntake;
        const out = [];
        if (fl.kind === 'file') {
          // A screenshot is the case base64 exists for, and the only one of
          // these a byte flavor can answer at all.
          out.push({ id: 'base64', icon: 'ph-brackets-curly', label: 'Base64' });
          return out;
        }
        out.push({ id: 'copy', icon: 'ph-copy', label: 'Copy', note: this.fmtSize(fl.size) });
        // ph-markdown-logo, the FORMAT mark, which is what this row converts
        // into. kits/annotate.js spends the same glyph on the reading that
        // shows a note set as markdown; the document mark (ph-file-md) belongs
        // to the aim that points AT a markdown render, and docs/routes-kinds.csv
        // owns that one.
        if (IN.isMarkup(fl.name)) out.push({ id: 'markdown', icon: 'ph-markdown-logo', label: 'Markdown' });
        out.push({ id: 'base64', icon: 'ph-brackets-curly', label: 'Base64' });
        // The inverse, offered only where it will work: base64Info runs the
        // decode it is deciding about, so an item that appears always produces
        // something. Its label names the version too, with the kind the decode
        // turned out to be, since "decoded" alone says nothing about what lands.
        const b64 = IN.base64Info(fl.text);
        if (b64) out.push({ id: 'unbase64', icon: 'ph-brackets-angle', label: 'Decoded', note: b64.ext });
        return out;
      },

      // One action, run. Each lands a file except the copy, and each names its
      // result after the flavor it came from, so the pair reads as a pair in the
      // staged list below.
      async runAction(fl, a) {
        const IN = window.StageIntake;
        // AWAITED, not returned. A returned promise's rejection walks straight
        // past the try around it, so the markdown converter failing to load
        // reported nothing at all and the caller saw a resolved action.
        try {
          if (a.id === 'copy') return await this.copyFlavor(fl);
          if (a.id === 'markdown') return await this.stageMd(fl);
          if (a.id === 'base64') {
            const b64 = fl.kind === 'file'
              ? IN.b64OfBytes(new Uint8Array(await fl.file.arrayBuffer()))
              : IN.b64OfText(fl.text);
            return this.landDerived({ name: IN.derivedName(fl.name, 'base64', 'txt'),
                                      text: b64, tag: 'base64' });
          }
          if (a.id === 'unbase64') {
            const b64 = IN.base64Info(fl.text);
            if (!b64) throw new Error('that is not base64 after all');
            const name = IN.derivedName(fl.name, 'decoded', b64.ext);
            // Text where it decodes to text, BYTES where it decodes to a file.
            // A pasted data: URI is almost always the second, which is what put
            // the byte route here at all.
            return this.landDerived(b64.text != null
              ? { name, text: b64.text, tag: 'decoded' }
              : { name, b64, tag: 'decoded' });
          }
        } catch (e) {
          Alpine.store('toast')('warning', a.label + ': ' + (e?.message || e), 'alert-error', 5000);
        }
      },

      // WHAT A CONVERSION LANDS AS: a file on the stage AND a pill on the bar,
      // and no jump to the reader, which would take the screen away from the bar
      // you are working in. The bar says what this paste has produced, so a
      // conversion can be converted again: the markdown that just landed has its
      // own Copy and its own Base64.
      //
      // Written to the store rather than through the setter, since the setter is
      // the reader's own assignment and this is an append to what the paste
      // carried.
      landDerived({ name, text, b64, tag, pill = true, focus = false }) {
        const IN = window.StageIntake;
        const added = b64
          ? IN.take({ bytes: b64.bytes, name, size: b64.bytes.length, type: b64.mime })
          : IN.take({ text, name });
        const it = added[0];
        if (!it) return null;
        // `pill` is false for the reader's header, whose subject is a STAGED file
        // rather than a flavor of the paste on the bar: adding its conversion to
        // somebody else's bar would say the wrong thing about where it came from.
        // That path focuses instead, since the reader is already open and the
        // conversion is what it should now be showing.
        if (focus) IN.focus(it);
        if (!pill) return it;
        const store = Alpine.store('browser'), at = { name: it.name, label: tag };   // the name it was staged under
        if ((store.stageOffers || []).some(o => o.name === it.name)) return it;
        store.stageOffers = [...(store.stageOffers || []), b64
          ? { kind: 'file', type: b64.mime, size: b64.bytes.length, file: new File([b64.bytes], it.name, { type: b64.mime }), ...at }
          : { kind: 'text', type: 'text/plain', text, size: text.length, ...at }];
        return it;
      },

      copyFlavor(fl) { return this.copied(fl.text, 'Copied ' + fl.name, '', 'success'); },

      // ── THE MARKDOWN CONVERSION, which the host has to load for ────────────
      //
      // Async where the links are sync, so both the pill and its eye go through
      // here and the preview panel stays a synchronous getter reading a cache.
      // Cached per flavor name, since peeking and then staging is the ordinary
      // sequence rather than the rare one.
      mdBusy: false,
      _mdText: null,
      // KEYED BY NAME, VALIDATED AGAINST THE SOURCE TEXT, which makes it a
      // cache of the text rather than of the name: two pastes on one day carry
      // the same sniffed name (a dated `-paste.html`), so an entry whose `src`
      // is not this flavor's text is a miss and the conversion runs again.
      // Clearing on a new paste would not do instead, since takePaste writes
      // the store directly rather than through this component's setter.
      async mdFor(fl) {
        this._mdText ??= new Map();
        const hit = this._mdText.get(fl.name);
        if (hit && hit.src === fl.text) return hit.md;
        this.mdBusy = true;
        try {
          await this.loadMarkdownDeps();
          const md = window.StageIntake.mdOf(fl.text);
          this._mdText.set(fl.name, { src: fl.text, md });
          return md;
        } finally { this.mdBusy = false; }
      },
      async stageMd(fl, opts) {
        const md = await this.mdFor(fl);
        this.landDerived({ name: window.StageIntake.derivedName(fl.name, 'markdown'),
                           text: md, tag: 'markdown', ...opts });
      },

      // Turndown plus the GFM plugin, on the shared loadAsset cache the viewer's
      // own modes use. Two files and 31 KB, fetched the first time somebody asks
      // for markdown and never on a paste where nobody does.
      async loadMarkdownDeps() {
        if (window.TurndownService && window.turndownPluginGfm) return;
        await window.ViewRegistry.loadAsset('https://cdn.jsdelivr.net/npm/turndown@7.2.0/dist/turndown.js');
        await window.ViewRegistry.loadAsset('https://cdn.jsdelivr.net/npm/turndown-plugin-gfm@1.0.2/dist/turndown-plugin-gfm.js');
      },
      offer(flavors) {
        // Never offer what is already on the stage under the same name, which
        // is what makes pasting the same thing twice quiet rather than
        // cumulative. The naming and the dedupe are the intake's, so a host
        // recording an offer without the bench gets the same answer.
        this.offers = window.StageIntake.offerable(flavors);
      },
      dismissOffers() {
        this.offers = [];
        for (const url of thumbs.values()) URL.revokeObjectURL(url);
        thumbs.clear();
      },

      // ── WHAT A PILL LOOKS LIKE INSIDE ────────────────────────────────────
      //
      // THE HOUSE HOVER CARD, not one of this component's own and not a daisyUI
      // tooltip, which is a dark box in a light app. kits/source-peek.js owns
      // the card: its theme, its head and body, its placement and flip, the
      // hover dwell, the keyboard path, and the absence of a touch path.
      //
      // Widening the kit's convention rather than copying it: a peek's subject
      // was "an exact file on GitHub", and is now "a named text", of which a
      // repo file is one case. Nothing in the kit had to change. `data-peek`
      // carries the name, `seed` puts the bytes in its cache, and a key that is
      // not an address never reaches the network: the card's head falls back to
      // showing the key as the path, which is exactly the file name wanted here.
      //
      // The extension is what decides the rendition, so a `-markdown.md` peek
      // renders as the list it will become and a `.html` flavor shows as
      // source. Two pills carry no peek: an image, since this card reads text,
      // and the markdown pill until its conversion exists.
      peekKey(fl) { return fl.kind === 'file' ? '' : fl.name; },

      // AN IMAGE PILL SHOWS ITS IMAGE, since the card above cannot: "png
      // 30 KB" says a picture came in, not which one. The source is the paste's
      // own File, else the staged item of the same name, which is all a
      // decoded base64 flavor carries. One object URL per source, held in the
      // closure rather than on the component so a render never writes reactive
      // state, and revoked when the bar is closed.
      flavorThumb(fl) {
        if (!fl || !this.isBitmap(fl)) return '';
        if (!fl.file) return '';
        if (!thumbs.has(fl.file)) thumbs.set(fl.file, URL.createObjectURL(fl.file));
        return thumbs.get(fl.file);
      },

      // The bytes behind every key on the bar, handed to the kit rather than
      // fetched by it. Driven by x-effect, so a staged flavor, a removed one, or
      // a conversion landing all re-seed without anything calling this.
      seedPeeks() {
        const IN = window.StageIntake, P = window.SourcePeek;
        if (!P) return;
        for (const fl of this.offers) {
          // 'source' for a file this stage CONVERTED, not the markdown rendition
          // its extension would pick: it opens raw when read (opensRaw), and a
          // card that renders what the reader is about to see as source would be
          // previewing a different thing.
          if (fl.kind !== 'file' && fl.text) {
            P.seed(fl.name, fl.text, IN.opensRaw(fl.name) ? 'source' : undefined);
          }
        }
      },

      // Label a flavor by its subtype, which is the word a reader recognizes:
      // "html", "png", "tsv" rather than "text/html", "image/png".
      //
      // A DERIVED pill carries its own label instead, because the extension is
      // not what distinguishes it: a markdown conversion is `md`, which says
      // nothing next to a paste that sniffed `.md`, and a decode can land on any
      // extension at all. The tag that made it is the answer to "what is this".
      flavorLabel(fl) {
        if (fl.label) return fl.label;
        return extOf(fl.name) || fl.type.split('/').pop();
      },

      // WHETHER A FLAVOR IS ON THE STAGE, read off the stage rather than held on
      // the chip. A flag would have to be corrected every time the row below is
      // removed, renamed, or re-staged, and would be wrong in between.
      flavorStaged(fl) {
        const name = fl?.name;
        return !!name && this.localItems.some(it => (it.path || it.name) === name);
      },

      // ONE TAP EACH WAY: an add-only bar makes choosing the html INSTEAD of
      // the text mean staging both and then hunting the wrong one down in the
      // list. Tapping a staged flavor removes it, and the chip stays on the bar
      // afterwards, since the paste still carried it and taking the row away
      // would leave no way back.
      async toggleFlavor(fl) {
        if (!fl) return;
        const name = fl.name || nameForFlavor(fl);
        const have = this.localItems.find(it => (it.path || it.name) === name);
        if (have) return this.rm(have);
        await window.StageIntake.takeFlavor(fl);
      },
    };
  },
};
