// kits/fab-drop.js: what a link dropped on the launcher meets (window.FabDrop).
// The ears round the disc while a link is dragged, a page's own buttons among
// them, and the reception card that says what a dropped link is before anything
// is done with it. With them, the floor panel as a target, which rises for a drag
// while it is shut, and, on a page outside the app, the hearing of the drag itself.
// fab.js lights the launcher and brings it to the drop.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

// Each framed window under `win`, nested frames included, cross-origin ones
// too: postMessage needs no access to the frame's document.
const framesUnder = (win, out = []) => {
  try {
    for (let i = 0; i < win.frames.length; i++) { const f = win.frames[i]; out.push(f); framesUnder(f, out); }
  } catch (e) {}
  return out;
};
// Where each declared button came from, by id: { win, origin }. Kept out of
// the component's reactive state, which would wrap a Window in a proxy.
const DROP_SOURCES = new Map();

window.FabDrop = {
  seats: () => ({ ears: `
          <!-- THE DROP EARS, what a link dragged onto the launcher opens: round
               icon buttons on an arc above it (dropEars), Go on the left and
               Open on the right, then any a page
               declared (the shape is at DROP_BUTTONS_ASK, near the top of
               alpineComponents/fab.js). No backing
               disc. Each is an 80px circle with its icon and a one-word label
               inside it (Go, Open), the label below the icon, and says
               the rest in its aria-label; the one under the pointer
               (dropAim) grows a little and lights at once, with no colour
               transition (the owner, 2026-12-08: "a little bigger", "the
               text label is inside the circle", "respond more quickly"). Go
               takes the link rules: a Web Tools link opens in the app, any
               other link stages. Open
               leaves the app for the link itself, the browser's own
               navigation (the owner, 2026-12-11: "'Open' would then just be
               to ultimately navigate to that link"); a link drag always
               carries a URL (dragIsLink reads text/uri-list), so Open is
               always offered. A page's button hands the link to that page.
               Stage, which stages even a Web Tools link, is no ear: the floor
               panel is its target, open or shut (the owner, 2026-12-17: "we
               could just remove the 'Stage' button that appears up by the
               FAB"). The
               disc itself opens the reception card in the floor panel, which
               says what the link is before anything is done with it
               (inquiries/drop-reception-ty6mwn.json, a trial of its
               questions 1 (B), 2 (A), 3 (A) and 4 (C)). The app reads which
               from data-fab-drop at the drop (app/index.html, fabDropChoice).
               An invisible disc behind the ears keeps the pointer inside the
               launcher's wrapper between them; its data-fab-drop is empty, a
               miss. Until 2026-12-08 the two were labelled segments of a
               wheel on a white backing disc, and the disc opened the link.

               No text hint stands beside the launcher while a link drag is in
               flight; the lit disc is the cue (the owner, 2026-12-08: remove
               "Drop on the button", keep the ears labelled). -->
          <div x-show="linkDrop" x-cloak data-fab-drop-wheel class="absolute left-1/2 top-1/2 size-0">
            <div x-show="dropWheel" data-fab-drop="" aria-hidden="true" class="absolute rounded-full"
                 :style="dropBackdropStyle"
                 @dragenter="if (linkDrop) { $event.preventDefault(); dropAim = '' }" @dragover="if (linkDrop) { $event.preventDefault(); dropAim = '' }"></div>
            <template x-for="g in dropEars" :key="g.key">
              <div x-show="dropWheel" :data-fab-drop="g.key" :aria-label="g.title"
                   class="absolute left-0 top-0 size-20 rounded-full border-2 flex flex-col items-center justify-center gap-0.5 transition-transform duration-75 motion-reduce:transition-none before:absolute before:-inset-2 before:rounded-full before:content-['']"
                   :class="dropAim === g.key ? 'bg-info text-info-content border-info scale-110 shadow-[0_0_16px_var(--color-info)]' : 'bg-base-100 text-base-content border-info shadow-md'"
                   :style="g.style"
                   @dragenter="if (linkDrop) { $event.preventDefault(); dropAim = g.key }" @dragover="if (linkDrop) { $event.preventDefault(); dropAim = g.key }">
                <i class="ph text-3xl leading-none pointer-events-none" :class="g.icon"></i>
                <span x-text="g.label" data-fab-drop-label class="pointer-events-none max-w-15 truncate text-xs font-medium leading-tight"></span>
              </div>
            </template>
          </div>`, rise: `
        <!-- THE DRAG WASH: while a link drag is in flight the page under the
             launcher goes a little pale, so the FAB, its ears and the floor
             panel, which stand above the wash, read against a busy page.
             It takes no events. In the panel's layer and before the panel, so
             the panel is drawn over it. -->
        <div data-fab-drag-wash aria-hidden="true" :data-state="linkDrop ? 'on' : null"
             class="fixed inset-0 pointer-events-none bg-base-100/40 transition-opacity duration-150 motion-reduce:transition-none"
             :class="linkDrop ? 'opacity-100' : 'opacity-0'"></div>
        <div x-show="linkDrop &amp;&amp; !bottom &amp;&amp; !floorRise &amp;&amp; !footerOn" x-cloak data-fab-floor-rise
             :data-fab-drop="linkDrop ? 'stage' : null" aria-hidden="true"
             @dragenter="if (linkDrop) { $event.preventDefault(); riseFloor() }"
             @dragover="if (linkDrop) { $event.preventDefault(); riseFloor() }"
             @drop="floorCaught()"
             class="pointer-events-auto absolute inset-x-0 bottom-0 h-6.5 pointer-coarse:h-7.5"></div>`, face: `
        <!-- THE FLOOR PANEL IS A DROP TARGET while a link drag is in flight,
             open or shut, and it is Stage: a link let go on it stages, even a
             Web Tools link (data-fab-drop 'stage'; the app's fabDropChoice,
             and _recvChoice off the app). The disc keeps 'info', the
             reception card (inquiries/drop-reception-ty6mwn.json in
             web-tools-private, question 6 (B)).

             OPEN, the whole panel is the target, and its drop face says so:
             an info border round the panel's body (between the header and
             the footer, which it leaves uncovered), a tint, and a label at
             its centre of what a drop does. Available, the border is dashed,
             the tint faint and the label outlined; with the pointer over the
             panel (floorOver) the border turns solid, the tint deepens and
             the label fills. The face is drawn over the panel's own
             contents, since an inset ring on the panel itself is painted
             under its children and showed only at the sides. The label reads
             "Stage". A page zone inside the panel that takes the drag
             (linkQuiet) keeps it, and the label stands down.

             SHUT, the panel rises for the drag (floorRise) when the pointer
             reaches the window's bottom zone: the standing footer, or, where
             no footer stands, the invisible rise strip below, as tall as the
             footer. Risen, it is the open panel's target with the same face
             and drop, over an empty body; the reader's saved state and tab
             (bottom, bottomLast) are untouched. It goes down again 400 ms
             after the pointer leaves it (floorSink), or as the drag ends
             anywhere else; a drop in it holds it up until the Stage page
             opens on what staged (floorRelease). -->
          <div x-show="linkDrop &amp;&amp; (bottom || floorRise)" x-cloak data-fab-floor-face :data-state="floorOver ? 'over' : 'lit'"
               class="pointer-events-none absolute inset-x-0 z-20 border-4 flex items-center justify-center p-3 bottom-[calc(1.25rem+1px+env(safe-area-inset-bottom))] pointer-coarse:bottom-[calc(1.5rem+1px+env(safe-area-inset-bottom))]"
               :class="(!bottom &amp;&amp; footerOn ? 'top-6.5 pointer-coarse:top-7.5 ' : 'top-5.5 pointer-coarse:top-6.5 ')
                       + (floorOver ? 'border-solid border-info bg-info/20' : 'border-dashed border-info bg-info/5')">
            <div x-show="!linkQuiet" class="flex items-center gap-2 rounded-2xl border-2 border-info px-4 py-3 text-sm font-medium shadow-lg"
                 :class="floorOver ? 'bg-info text-info-content scale-105 shadow-[0_0_24px_var(--color-info)]' : 'bg-base-100 text-base-content'">
              <i class="ph ph-tray-arrow-down text-2xl" :class="floorOver ? '' : 'text-info'"></i>
              <span>Stage</span>
            </div>
          </div>` }),
  joined() {
    // Read after the tree's other components have run their init, so the app's
    // (which sets window.__app first thing) has said it is here.
    setTimeout(() => this.receptionWire());
  },
  left() { this.receptionUnwire(); },
  members() {
    const { DROP_BUTTONS_ASK, DROP_BUTTONS, DROP_BUTTON, cleanDropButtons, dropButtonsIn } = window.FabDropButtons;
    const radialOffset = window.FabRing.radialOffset;
    return {
      _floorRiseT: 0, _floorCaught: false,
      riseFloor() {
        clearTimeout(this._floorRiseT);
        if (!this.linkDrop || this.bottom || this.floorRise) return;
        this._bottomRead();
        this.openPart('floor');
        this.floorRise = true;
      },
      // Down again after the pointer has been off the risen panel for 400 ms
      // (a drag that comes back in time keeps it up), or `ms` after the drag
      // ends, unless a drop in it is held.
      floorSink(ms = 400) {
        clearTimeout(this._floorRiseT);
        if (!this.floorRise || this._floorCaught) return;
        this._floorRiseT = setTimeout(() => { if (!this.floorOver || !this.linkDrop) this.floorRise = false; }, ms);
      },
      // A drop in the risen panel: held up until the Stage page opens on what
      // staged (openFloor sets bottom, and the watch releases), the app says
      // it is done (floorRelease), or 4 s pass.
      floorCaught() {
        if (!this.floorRise) return;
        clearTimeout(this._floorRiseT);
        this._floorCaught = true;
        this._floorRiseT = setTimeout(() => this.floorRelease(), 4000);
      },
      floorRelease() {
        clearTimeout(this._floorRiseT);
        this._floorCaught = false;
        this.floorRise = false;
      },
      // THE DROP EARS' SIZE: an ear is 80px (DROP_HALF 40), 88px lit
      // (scale-110). Adjacent ears' centres stand DROP_CHORD apart at least,
      // a lit ear's width and 8px. On the base radius of 104, adjacent ears 56
      // degrees apart (DROP_STEP) stand about 98px apart, and clear the disc,
      // ringed and grown while the pointer is over it, by about 20px.
      // Centred, up to six ears (two built-ins and four a page declared) keep
      // that step and radius and wrap down around the disc; at a corner the
      // arc stays within a quarter turn, so more ears narrow the step and
      // push the radius out (dropSpread). The app keeps its dock pads clear
      // of the wheel's keep (dropKeep).
      DROP_R: 104, DROP_HALF: 40, DROP_STEP: 56, DROP_CHORD: 96,
      get dropSpread() {
        const n = 2 + this.dropExtras.length;
        const step = Math.min(this.DROP_STEP, this.dropCentred ? 360 / n : 90 / (n - 1));
        return { step, r: Math.max(this.DROP_R, Math.ceil(this.DROP_CHORD / 2 / Math.sin(step * Math.PI / 360))) };
      },
      // Which way the ears open, as a sign per axis: into the page, away
      // from the nearer edge on each axis. Set at the drag's start.
      dropDir: { x: -1, y: -1 },
      // The buttons pages declared at the drag's start (the declaration
      // shape is at DROP_BUTTONS_ASK, near the top of fab.js).
      dropExtras: [],
      // THE WHEEL'S KEEP: the boxes the disc and each ear take while the
      // ears stand, each as large as when lit (an ear 88px, the disc 62px),
      // as offsets from the disc's centre { l, t, r, b }. The app keeps its
      // dock pads 12px clear of each (kits/shell-dock.js, dropPads). dropKeep is
      // their bounding box, 12px larger, to which the hit area between the
      // ears is clipped (dropBackdropStyle).
      get dropKeeps() {
        const e = Math.ceil(this.DROP_HALF * 1.1), d = 31;
        return [{ l: -d, t: -d, r: d, b: d }, ...this.dropEars.map(g => ({ l: g.dx - e, t: g.dy - e, r: g.dx + e, b: g.dy + e }))];
      },
      get dropKeep() {
        const k = this.dropKeeps;
        return { l: Math.min(...k.map(b => b.l)) - 12, t: Math.min(...k.map(b => b.t)) - 12,
          r: Math.max(...k.map(b => b.r)) + 12, b: Math.max(...k.map(b => b.b)) + 12 };
      },
      // The ears rise as soon as the launcher reaches the centre, without
      // waiting for the pointer to reach it (the owner, 2026-12-08: "the bunny
      // ear buttons can just appear when it comes center, not needing to wait
      // for me to actually hover over the fab"). Where the launcher stays home
      // (docked, tucked, or a page zone takes the drag) they still wait.
      get dropWheel() { return this.linkOver || this.dropCentred; },
      // THE EARS (the owner, 2026-12-08: "bunny ear position", no backing
      // circle; "the two bunny ear options could still be labeled cleanly"): round icon buttons on an arc about one axis,
      // the built-ins first (Go, Open), then a page's own.
      // With the launcher at the viewport's centre the axis points straight
      // up, so Go stands up-left of it and Open up-right, mirrored about the
      // axis (the owner, 2026-12-17: "back to two buttons up there with the
      // FAB that would go back to mickey mouse ear position"; Stage is the
      // floor panel's, not an ear); at a
      // corner it points along the diagonal into the page. Screen degrees: 0
      // points right, 90 down, so the first ear is the left one.
      get dropEars() {
        let axis = 270;
        if (!this.dropCentred) {
          const h = this.dropDir.x < 0 ? 180 : 0;
          let v = this.dropDir.y < 0 ? 270 : 90;
          if (Math.abs(v - h) > 180) v -= 360;
          axis = (h + v) / 2;
        }
        const ears = [
          { key: 'go', label: 'Go', title: 'Go: a Web Tools link opens in the app, any other link stages', icon: 'ph-arrow-square-in' },
          { key: 'open', label: 'Open', title: 'Open: leave the app for the link itself', icon: 'ph-arrow-square-out' },
          ...this.dropExtras.map(b => ({ key: 'page:' + b.id, label: b.label, title: b.label, icon: b.icon })),
        ];
        const { step, r } = this.dropSpread;
        return ears.map((g, i) => {
          const at = radialOffset(axis + (i - (ears.length - 1) / 2) * step, r);
          // The CSS translate property, not transform: Tailwind's scale-110 is
          // the scale property, which the browser applies outside transform,
          // so a translate in transform would grow with the ear and push it
          // off its place on the arc.
          return { ...g, ...at, style: { translate: (at.dx - this.DROP_HALF) + 'px ' + (at.dy - this.DROP_HALF) + 'px' } };
        });
      },
      // Style objects, not strings: a string :style replaces the element's
      // whole style attribute, x-show's display:none with it.
      // The hit area between the ears: an invisible disc 12px past a lit
      // ear's reach, centred on the launcher, so the pointer can cross from one ear
      // to the next without leaving the launcher's wrapper. A drop on it is a
      // miss (data-fab-drop empty). It is clipped to the wheel's keep
      // (dropKeep), and clip-path clips hit-testing too: with the ears
      // above the disc, the half of the disc below it took the pointer over
      // the floor panel for nothing. The app's dock pads stand above it
      // where the two meet.
      get dropBackdropStyle() {
        const r = this.dropSpread.r + this.DROP_HALF * 1.1 + 12, k = this.dropKeep;
        const at = (v) => Math.max(0, Math.round(v)) + 'px';
        return { left: -r + 'px', top: -r + 'px', width: 2 * r + 'px', height: 2 * r + 'px',
          clipPath: `inset(${at(r + k.t)} ${at(r - k.r)} ${at(r - k.b)} ${at(r + k.l)})` };
      },
      // The page buttons, read at the drag's start: this document's, at
      // once, and each framed page's as its answer arrives
      // (_dropButtonsHeard). A frame that does not load this file says
      // nothing, and gets no button.
      _askDropButtons() {
        DROP_SOURCES.clear();
        this.dropExtras = [];
        this._addDropButtons(dropButtonsIn(window), { win: window, origin: '' });
        for (const f of framesUnder(window)) try { f.postMessage({ type: DROP_BUTTONS_ASK }, '*'); } catch (e) {}
      },
      _addDropButtons(list, src) {
        const add = cleanDropButtons(list).filter(b => !DROP_SOURCES.has(b.id)).slice(0, Math.max(0, 4 - this.dropExtras.length));
        add.forEach(b => DROP_SOURCES.set(b.id, src));
        if (add.length) this.dropExtras = [...this.dropExtras, ...add];
      },
      _dropButtonsHeard(e) {
        const d = e.data;
        if (!this.linkDrop || !d || d.type !== DROP_BUTTONS || !e.source) return;
        if (!framesUnder(window).includes(e.source)) return;
        this._addDropButtons(d.buttons, { win: e.source, origin: e.origin });
      },
      // THE RECEPTION CARD (the Stage page's markup comment says what it
      // shows). The app hands it the drop it read at release, since a
      // DataTransfer is unreadable afterwards: { uri, text, reading, lookup },
      // reading being LinkRoute.describe's and lookup the app's answer to
      // "does the estate know this?" (kits/shell-intake.js, dropLookup), given as
      // a value or as a promise of one:
      //   { state: 'found', source, rows: [[label, value]…] }
      //   { state: 'missing', note, link? }   the shape matched, no record
      //   { state: 'unchecked', note }        a lookup exists but could not run
      //   { state: 'none' }                   no lookup for this kind; the
      //                                       card then shows no lookup line
      // While a promise runs the card says 'pending'; a later drop replaces
      // the card, and the earlier answer is then dropped. The page buttons
      // are the ones declared for this drag. The card leads the Stage page,
      // and the panel stays there when the card is put away or acted on.
      // THE REFERENT (kits/link-referent.js) is what the card is about: the
      // walkthrough, view, pull request, file, session or page the link
      // names, not the link. `referent` is the caller's resolve(), a value or
      // a promise; until it answers, or where none is given, the card draws
      // the kit's sketch from the address alone, and with no kit loaded a
      // bare one of its own (dropSketch).
      receiveDrop({ uri = '', text = '', reading = null, lookup = null, referent = null } = {}) {
        const r = { kind: 'other', repo: '', ref: '', path: '', pr: '', opens: 'the Stage', ...(reading || {}) };
        const pending = !!lookup && typeof lookup.then === 'function';
        const refPending = !!referent && typeof referent.then === 'function';
        this.dropCard = { uri: String(uri), text: String(text), reading: r, buttons: this.dropExtras.map(b => ({ ...b })),
          lookup: pending ? { state: 'pending' } : (lookup || { state: 'none' }),
          ref: (!refPending && referent) || this.dropSketch(String(uri || text), r), refPending, imgFailed: false };
        const card = this.dropCard;
        if (pending) lookup.then(
          (res) => { if (this.dropCard === card) card.lookup = res || { state: 'none' }; },
          () => { if (this.dropCard === card) card.lookup = { state: 'unchecked', note: 'The lookup failed' }; });
        if (refPending) referent.then(
          (res) => { if (this.dropCard === card) { if (res) card.ref = res; card.refPending = false; } },
          () => { if (this.dropCard === card) card.refPending = false; });
        this.openFloor('stage');
      },
      dropSketch(uri, reading) {
        if (window.LinkReferent) return window.LinkReferent.sketch(uri, reading, { viewIcon: (k) => window.__app?.viewIconOf?.(k) || '' });
        let host = '';
        try { host = new URL(uri).host; } catch (e) {}
        return { noun: 'Link', icon: 'ph-link-simple', img: '', title: host || uri, sub: '', note: '', preview: '', state: null, chips: [] };
      },
      // The referent as drawn: the kit's, with what the app's lookup found
      // folded in. A session's record names it (its title, else its opening
      // ask) and gives its state; a branch the activity cache lists is marked.
      get dropRef() {
        const card = this.dropCard;
        if (!card) return { chips: [] };
        const ref = { chips: [], ...card.ref }, lk = card.lookup || {};
        if (lk.state === 'found' && card.reading.kind === 'session') {
          const row = Object.fromEntries(lk.rows || []);
          Object.assign(ref, { title: row.Title || row.Ask || ref.title, sub: [row.Record, row.Length, row.Repos].filter(Boolean).join(' · '),
            note: row.Title && row.Ask ? row.Ask : ref.note,
            state: row.State ? this.dropSessionState(row.State) : ref.state });
        }
        if (lk.state === 'found' && card.reading.kind === 'branch') ref.state = { label: 'In the activity cache', tone: 'success' };
        if (lk.state === 'missing' && card.reading.kind === 'session') ref.state = { label: 'No record yet', tone: 'warning' };
        return ref;
      },
      // A session record's State is a closing-state key ('look', 'merged');
      // the badge reads it as the reader's replies do, glyph and name
      // ("👁️‍🗨️ Have a look"), from kits/closing-state.js. A key the kit does
      // not know shows as it came.
      dropSessionState(key) {
        const CS = window.ClosingState, gloss = CS?.GLOSS?.[key];
        if (!gloss) return { label: key, tone: 'neutral' };
        const tone = { merged: 'secondary', closed: 'error', clean: 'neutral', ready: 'success', pending: 'warning', attention: 'warning' }[key] || 'neutral';
        return { label: (CS.GLYPH?.[key] ? CS.GLYPH[key] + ' ' : '') + gloss.split(':')[0], tone };
      },
      get dropCardBusy() { return !!this.dropCard && (this.dropCard.refPending || this.dropCard.lookup?.state === 'pending'); },
      // The provenance line: that this came from a dropped link, as its host
      // and path, the whole address in the tip.
      get dropCardSource() {
        const c = this.dropCard;
        if (!c) return '';
        try { const u = new URL(c.uri); return u.host.replace(/^www\./, '') + decodeURIComponent(u.pathname).replace(/\/$/, '') + (u.search || u.hash ? '…' : ''); }
        catch (e) { return c.uri || c.text; }
      },
      // A web address, which Open can leave the app for.
      get dropCardWeb() { return /^https?:\/\//i.test(this.dropCard?.uri || ''); },
      // THE CARD'S ACTIONS, BY KIND (inquiries/drop-reception-ty6mwn.json,
      // questions 6 (B) and the owner's 2026-12-15 22:07Z review): the first
      // is the card itself, so a tap on the referent opens it; the rest are
      // icons on the card's provenance line. Each is { how, label, icon, tip,
      // href? }, `how` being dropCardDo's 'stage' or 'go', or 'link', an
      // anchor to `href` in a new tab.
      //   app address, page     go; Stage. A new tab would reach the same
      //                         address, so it is not offered.
      //   session, branch       go (its deck); Stage, and the session on
      //                         claude.ai or the branch on GitHub
      //   session, no record    the session on claude.ai; Stage
      //   placed file, repo, PR go (the view it opens); Stage, and the link
      //                         itself on GitHub
      //   unplaced web address  the page, in a new tab; Stage
      //   anything else         Stage
      get dropCardActions() {
        const card = this.dropCard;
        if (!card) return [];
        const r = card.reading, lk = card.lookup || {}, k = r.kind;
        const placed = r.opens !== 'the Stage';
        const stage = { how: 'stage', label: 'Stage', icon: 'ph-tray-arrow-down', tip: 'Stage the link, even a Web Tools one' };
        const go = (label) => ({ how: 'go', label, icon: 'ph-arrow-square-in', tip: r.where ? 'Opens ' + r.where : label });
        const link = (href, label) => ({ how: 'link', href, label, icon: 'ph-arrow-square-out', tip: label + ', in a new tab' });
        let host = '';
        try { host = new URL(card.uri).host; } catch (e) {}
        const open = this.dropCardWeb ? [link(card.uri, host === 'github.com' ? 'Open on GitHub' : 'Open the page')] : [];
        if (k === 'session' && lk.state === 'missing') return lk.link ? [link(lk.link, lk.linkLabel || 'Open on claude.ai'), stage] : [stage, ...open];
        if (!placed) return [...open, stage];
        if (k === 'app address' || k === 'page') return [go('Open here'), stage];
        if (k === 'session' || k === 'branch') {
          const out = this.dropCardOutside;
          return [go('Open deck'), stage, ...(out ? [link(out.href, out.label)] : [])];
        }
        const v = r.view || '';
        return [go(!v ? 'Open here' : / page$/.test(v) ? 'Open ' + v.toLowerCase() : 'Open in ' + v), stage, ...open];
      },
      get dropCardPrimary() { return this.dropCardActions[0] || null; },
      get dropCardMore() { return this.dropCardActions.slice(1); },
      // Where a session or branch lives outside the app: the lookup's link
      // when it gave one, else claude.ai for a full session id, or GitHub for
      // a branch whose repository is named in full.
      get dropCardOutside() {
        const card = this.dropCard, r = card?.reading;
        if (!r) return null;
        if (card.lookup?.link) return { href: card.lookup.link, label: card.lookup.linkLabel || 'Open it' };
        const sid = r.kind === 'session' && window.RepoAddress.sessionId(card.uri || card.text);
        if (sid) return { href: window.RepoAddress.session(sid), label: 'Open on claude.ai' };
        const GH = window.RepoAddress?.github;
        if (GH && r.kind === 'branch' && /^[\w.-]+\/[\w.-]+$/.test(r.repo || '') && r.ref) return { href: GH.tree(r.repo, r.ref), label: 'Open on GitHub' };
        return null;
      },
      // A tap on the card or one of its icons: a link leaves in a new tab and
      // puts the card away after the click has done its default; the rest
      // take the drop as that ear would have.
      dropCardPick(a, e) {
        if (!a) { e?.preventDefault(); return; }
        if (a.how === 'link') { setTimeout(() => this.dropCardClose(), 0); return; }
        e?.preventDefault();
        this.dropCardDo(a.how);
      },
      // The lookup line speaks only when the lookup could not answer: no
      // record, or why it could not run. A running lookup is the spinner by
      // the noun, and an answer is drawn into the referent (dropRef).
      get dropCardLookupShown() { return ['missing', 'unchecked'].includes(this.dropCard?.lookup?.state) && !!this.dropCard.lookup.note; },
      async dropCardDo(how) {
        const card = this.dropCard;
        if (!card) return;
        this.dropCardClose();
        if (how.startsWith('page:')) {
          if (!this.deliverDrop(how.slice(5), card)) Alpine.store('toast')?.('warning', 'That page is no longer listening for drops', 'alert-warning', 4000);
          return;
        }
        if (typeof window.__app?.takeDropped === 'function') await window.__app.takeDropped(card, how);
        else await this.takeLinkDrop(card, how);
      },
      dropCardClose() { this.dropCard = null; },
      // A drop on a page's button, or the reception card's copy of it: the
      // page that declared it gets its event. `drop` is { uri, text }.
      deliverDrop(id, drop = {}) {
        const src = DROP_SOURCES.get(id);
        if (!src) return false;
        const detail = { id, uri: String(drop.uri || ''), text: String(drop.text || '') };
        try {
          if (src.win === window) window.dispatchEvent(new CustomEvent(DROP_BUTTON, { detail }));
          else src.win.postMessage({ type: DROP_BUTTON, ...detail }, src.origin && src.origin !== 'null' ? src.origin : '*');
          return true;
        } catch (e) { return false; }
      },
      // Read from where the launcher stands or is gliding to, so a wheel
      // opened mid-glide faces the right way. A launcher within a pixel of
      // the centre line opens up and left, as from the resting corner.
      readDropDir() {
        const r = this._wrapRect();
        if (!r || !r.width) return;
        const cx = this.dropCentred ? window.innerWidth / 2 : r.left + r.width / 2;
        const cy = this.dropCentred ? window.innerHeight / 2 : r.top + r.height / 2;
        this.dropDir = { x: cx >= window.innerWidth / 2 - 1 ? -1 : 1, y: cy >= window.innerHeight / 2 - 1 ? -1 : 1 };
      },
      // A drag that ended while this file was on its way opens nothing: no
      // later event would close the ears again.
      openDropWheel() {
        if (this.linkOver || !this.linkDrop) return;
        this.readDropDir();
        this.linkOver = true;
      },
      // The pointer left the launcher's wrapper, wheel included, and not for
      // one of its own parts.
      // Centred, the ears stand without linkOver (dropWheel), so leaving
      // clears the aim either way: an ear left lit would claim a drop the
      // app reads as a miss (app/index.html, fabDropChoice).
      dropLeave(e) {
        const to = e.relatedTarget;
        if (to && this.$root.querySelector('[data-fab-wrap]')?.contains(to)) return;
        this.dropAim = '';
        if (!this.linkOver) return;
        this.closeDropWheel();
      },
      // The resolver's context, read against the app this launcher opens
      // (appBase) rather than this page, so a Web Tools link resolves to the
      // app address it would open there.
      _recvContext() {
        let loc;
        try { loc = new URL(this.appBase, location.href); } catch (e) { loc = location; }
        return { loc, hub: this.HUB, appViews: [], estate: [], branches: {}, gesture: 'drop' };
      },
      async _recvRoute(uri) {
        if (!window.LinkRoute && !await this._selfLoad('kits/link-route.js', () => !!window.LinkRoute)) return { route: null, reading: null };
        const LR = window.LinkRoute, ctx = this._recvContext();
        let route = null, reading = null;
        try { route = LR.resolve(uri, ctx); } catch (e) {}
        try { reading = LR.describe(uri, route, ctx); } catch (e) {}
        return { route, reading };
      },
      // Off the app, the referent is read with what this page holds: the
      // reader's token, if any, and the walkthrough kit, if loaded.
      async _recvReferent(uri, reading) {
        if (!window.LinkReferent && !await this._selfLoad('kits/link-referent.js', () => !!window.LinkReferent)) return null;
        return window.LinkReferent.resolve(uri, reading, {
          gh: (repo, ref) => window.GH ? new window.GH({ token: window.TOKEN || '', repo, ...(ref ? { ref } : {}) }) : null,
          look: window.Look?.record ? (id) => window.Look.record(id) : null,
        });
      },
      // A LINK TAKEN OFF THE APP, by the target it fell on (or the reception
      // card's button). Open goes to the link itself. Go opens it in the app:
      // an app address directly, anything else through the app's #go= address,
      // which runs the app's own link rules on it (app/index.html, goLink), so
      // a session, branch or repository file opens there as a drop inside the
      // app would. Stage opens the app on a #take= link, staging the link's
      // text as a paste of it would. The disc and the open floor panel
      // ('info') open the reception card with what the address alone says,
      // and its buttons come back here with the same three moves; the
      // estate's lookups need the app's caches, so a kind that has one says
      // the app looks it up. Each move
      // leaves in this tab: a drop is not a user activation, so a new tab
      // would meet the popup blocker.
      async takeLinkDrop({ uri = '', text = '' } = {}, how = 'go') {
        const toast = Alpine.store('toast');
        if (how.startsWith('page:')) {
          if (!this.deliverDrop(how.slice(5), { uri, text })) toast?.('warning', 'That page is no longer listening for drops', 'alert-warning', 4000);
          return;
        }
        const link = uri || text;
        if (!link) return;
        if (how === 'open') {
          if (/^https?:\/\//i.test(uri)) this._recvGo(uri);
          else toast?.('warning', 'Only a web address can be opened', 'alert-warning', 4000);
          return;
        }
        const app = new URL(this.appBase, location.href);
        if (how === 'stage') { this._recvGo(app.origin + app.pathname + '#take=' + encodeURIComponent(link)); return; }
        const { route, reading } = await this._recvRoute(link);
        if (how === 'info') {
          const k = reading?.kind;
          const lookup = k === 'session' || k === 'branch'
            ? { state: 'unchecked', note: 'The app looks this up when it opens it' }
            : { state: 'none' };
          this.receiveDrop({ uri, text: text || uri, reading, lookup, referent: this._recvReferent(uri || text, reading) });
          return;
        }
        if (route?.kind === 'app') {
          try { this._recvGo(new URL(route.href, app).href); return; } catch (e) {}
        }
        this._recvGo(app.origin + app.pathname + (app.search || '') + '#go=' + encodeURIComponent(link));
      },
      _recvGo(href) { location.assign(href); },

      // ── Reception off the app ────────────────────────────────────────────
      // A LINK DRAGGED ONTO A PAGE OUTSIDE THE APP gets the reception it gets
      // inside (inquiries/drop-reception-ty6mwn.json in web-tools-private,
      // question 5 (A)): the launcher lights, the ears open, and a drop does
      // what the target names. Inside the app the shell announces and takes
      // the drop (app/index.html, wireAppDrop; kits/shell-intake.js, noteLinkDrag) and this stands
      // aside, so there is one announcer per tab. It runs only in the topmost
      // window this script can reach and only while no window.__app is there:
      // a page framed by the app, or by toss-render, is reached from above.
      //
      // What it reaches. This document, and every frame under it that is
      // same-origin (toss-render's address mode, the owner's #gh= render), so
      // a drag over the framed page lights the launcher as it does in the
      // app. A frame that is cross-origin, or sandboxed without
      // allow-same-origin (toss-render's #gz=, #html= and #url= modes), hides
      // its drags, so there the launcher lights only once the pointer reaches
      // it, and stays where it stands (`stay`) rather than gliding to the
      // centre and out from under the pointer.
      //
      // What it changes. A link drop is taken only on the launcher and its
      // ears. Off them, this page and its frames keep what they did before:
      // a page's own drop handler, or the browser's navigation to the link.
      // Unlike the app, nothing here prevents that or answers with a toast.
      _recv: null,
      receptionWire() {
        if (this._recv || this.hosted) return;
        if (window.__app) return;
        try { if (window.top !== window && window.parent.document) return; } catch (e) { /* the parent is cross-origin: this is the top this script can reach */ }
        // One launcher per window receives; a holder that has left the page
        // gives way.
        const prev = window.__fabReception;
        if (prev && prev !== this) {
          if (prev.$root?.isConnected) return;
          try { prev.receptionUnwire(); } catch (e) {}
        }
        window.__fabReception = this;
        const ctl = new AbortController();
        this._recv = { ctl, on: false, quiet: false, stay: false, t: 0, docs: new WeakSet() };
        this._recvWindow(window, true);
        this._recvFrames(document);
      },
      receptionUnwire() {
        const r = this._recv;
        if (!r) return;
        clearTimeout(r.t);
        r.ctl.abort();
        this._recv = null;
        if (window.__fabReception === this) window.__fabReception = null;
      },
      _recvLive() { return !!this._recv && !window.__app; },
      _recvIsLink(dt) { return Array.from(dt?.types || []).includes('text/uri-list'); },
      // A page zone or a field that takes this drag (the app's dropClaimed,
      // the same `data-own-drop` grammar): the launcher stays a target, and
      // its hint stands down.
      _recvClaimed(e) {
        const t = e.target, types = Array.from(e.dataTransfer?.types || []);
        if (!t?.closest) return false;
        if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '') || t.isContentEditable) return !types.includes('Files');
        const zone = t.closest('[data-own-drop]');
        if (!zone) return false;
        const k = String(zone.getAttribute('data-own-drop') ?? '').trim().split(/\s+/).filter(Boolean);
        return !k.length || (k.includes('files') && types.includes('Files'))
          || (k.includes('link') && types.includes('text/uri-list'))
          || (k.includes('text') && types.some(x => /^text\//.test(x)));
      },
      // The app's noteLinkDrag and endLinkDrag, for this launcher alone: the
      // same event, lapsing 700 ms after the last dragover.
      _recvNote(quiet, stay) {
        const r = this._recv;
        if (!r) return;
        clearTimeout(r.t);
        r.t = setTimeout(() => this._recvEnd(), 700);
        if (!r.on) r.stay = !!stay;
        else if (!stay && r.stay) r.stay = false;
        if (r.on && r.quiet === !!quiet) return;
        r.on = true; r.quiet = !!quiet;
        window.dispatchEvent(new CustomEvent('web-tools:link-drag', { detail: { active: true, quiet: !!quiet, stay: r.stay } }));
        // The resolver is wanted at the drop; fetch it while the drag is in flight.
        this._selfLoad('kits/link-route.js', () => !!window.LinkRoute);
      },
      _recvEnd() {
        const r = this._recv;
        if (!r) return;
        clearTimeout(r.t);
        if (!r.on) return;
        r.on = false; r.quiet = false; r.stay = false;
        window.dispatchEvent(new CustomEvent('web-tools:link-drag', { detail: { active: false } }));
      },
      _recvOnFab(t) { return !!t?.closest?.('[data-fab-wrap]') && this.$root.contains(t); },
      // `own`: this launcher's document, where a drop on it is taken. In a
      // frame the drag only lights the launcher, which sits above the frame.
      _recvWindow(w, own) {
        const on = { signal: this._recv.ctl.signal, capture: true };
        const seen = (e) => {
          if (!this._recvLive() || !this._recvIsLink(e.dataTransfer)) return;
          this._recvNote(this._recvClaimed(e), own && this._recvOnFab(e.target) && !this._recv.on);
        };
        w.addEventListener('dragenter', seen, on);
        w.addEventListener('dragover', seen, on);
        w.addEventListener('drop', (e) => {
          if (!this._recvLive()) return;
          const link = this._recvIsLink(e.dataTransfer);
          this._recvEnd();
          if (!own || !link || e.defaultPrevented) return;
          const how = this._recvChoice(e.target);
          if (!how) return;
          e.preventDefault();
          // Stopped here, so the panel's own @drop never hears it.
          if (e.target?.closest?.('[data-fab-bottom], [data-fab-floor-rise]')) this.floorCaught();
          e.stopPropagation();
          let uri = '', text = '';
          try { uri = (window.LinkRoute?.firstUri || ((l) => String(l || '').split(/\r?\n/).map(x => x.trim()).find(x => x && !x.startsWith('#')) || ''))(e.dataTransfer.getData('text/uri-list')); } catch (err) {}
          try { text = e.dataTransfer.getData('text/plain') || ''; } catch (err) {}
          this.takeLinkDrop({ uri, text: text || uri }, how);
        }, on);
      },
      // The app's fabDropChoice: which target a link fell on, or null. The
      // floor panel, open or risen, and the rise strip under a shut one are
      // targets too (data-fab-drop 'stage' while lit), though they sit
      // outside the launcher's wrapper. Off the app a link dropped on the
      // page itself (null here) stays the browser's: staging would leave
      // this page for the app's #take=, which is no gentler than what the
      // browser does with it.
      _recvChoice(t) {
        if (!this._recvOnFab(t) && !(t?.closest?.('[data-fab-bottom], [data-fab-floor-rise]') && this.$root.contains(t))) return null;
        const how = t.closest('[data-fab-drop]')?.getAttribute('data-fab-drop') || '';
        return ['info', 'go', 'open', 'stage'].includes(how) || /^page:[\w.-]{1,40}$/.test(how) ? how : null;
      },
      // Same-origin frames, nested ones too, each again whenever it loads a new
      // document (keyed on the document, as the app's wireFrame is). A frame's
      // `load` does not bubble, so it is caught on the way down.
      _recvFrames(doc) {
        const r = this._recv;
        if (!r) return;
        const wire = (f) => {
          if (f?.tagName !== 'IFRAME') return;
          try {
            const w = f.contentWindow, d = w?.document;
            if (!w || !d || r.docs.has(d)) return;
            r.docs.add(d);
            this._recvWindow(w, false);
            this._recvFrames(d);
          } catch (e) { /* cross-origin or opaque: its drags stay its own */ }
        };
        doc.querySelectorAll('iframe').forEach(wire);
        doc.addEventListener('load', (e) => wire(e.target), { capture: true, signal: r.ctl.signal });
      },
    };
  },
};
