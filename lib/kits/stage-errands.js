// kits/stage-errands.js: the Stage's errands, what sessions need this browser for,
// and the courier that carries a page's material here (window.StageErrands).
// kits/errands.js owns the record; courier/README.md is the courier's contract.
//
// A part of the Stage (alpineComponents/stage.js, STAGE_PARTS, which says when it
// opens): its members become the Stage's own, so `this` is the Stage.

// Where the courier's default capture goes when no errand names a place: the
// registry, which is private, since a captured page can be anything.
const COURIER_CAPTURES = 'mehrlander/web-tools-private@main:courier/captures';
// The courier's pointer, the bookmarklet the errand panel offers to install.
// Public, in this repo; the errands it runs live in the private registry.
const COURIER_REPO = 'mehrlander/web-tools';
const COURIER_POINTER = 'bookmarklets/courier-stage.js';
window.StageErrands = {
  seats: () => ({
    courier: `
                <!-- THE COURIER INTAKE: what the visited page sent, and the
                     errand that ran on it. Shown only in the popup. -->
                <div x-show="courier" x-cloak class="flex flex-col gap-1 border border-base-300 rounded-lg bg-base-200/40 p-2.5">
                  <div class="flex items-center gap-1.5 font-semibold">
                    <i class="ph ph-person-simple-walk text-lg"></i>
                    <span>Courier</span>
                    <span class="font-mono text-base-content/60 truncate" x-text="courier?.host"></span>
                  </div>
                  <div x-show="courier?.state === 'waiting'" class="text-base-content/60">Waiting for the page.</div>
                  <div x-show="courier && courier.state !== 'waiting'" x-text="(courier?.links ?? 0) + ' links staged'"></div>
                  <div x-show="courier?.errand" class="flex items-center gap-1.5">
                    <span class="badge badge-sm" :class="{ 'badge-info': courier?.state === 'running', 'badge-success': courier?.state === 'ran', 'badge-error': courier?.state === 'failed' }" x-text="courier?.state"></span>
                    <span class="truncate" x-text="courier?.errand?.title"></span>
                  </div>
                  <div x-show="courier?.note" class="text-error font-mono text-sm break-all" x-text="courier?.note"></div>
                  <!-- The page's own storage, read through the same link: This
                       browser's Page tab (here-view.js). -->
                  <button x-show="courier && courier.state !== 'waiting'" type="button"
                          class="link link-primary text-sm w-fit flex items-center gap-1"
                          @click="window.__app?.goHere('', null, 'page')">
                    <i class="ph ph-database"></i><span x-text="'What ' + (courier?.host || 'the page') + ' stores in this browser'"></span></button>
                </div>`,
    errands: `
                <!-- ERRANDS. Everything a session needs your browser for, in one
                     list: a read of one of your repos, code for you to run
                     (its run block: where, how, and how the output returns),
                     or material only you have.
                     Nothing here runs on its own. Each card says in one line
                     whether the errand got what it came for, and the one green
                     button is the next step. The note is plain text through
                     x-text, never markup, since a session wrote it.
                     No backticks in this file's markup: it is a template
                     literal, and one ends the string mid-element.
                     ONE CARD AT A TIME. With two or more open, a row per errand
                     picks the card shown under the list, so a long script in one
                     errand does not push the rest out of sight, and every
                     title stays readable at any width. The check on a row marks
                     an errand that already got what it came for. -->
                <!-- data-pattern and data-part declare this a List and detail and
                     name its parts (data/ui-units/codebook.md, "Declaring a
                     pattern in markup"); nothing at runtime reads them. -->
                <!-- Where the panes stack, the heading alone stands over the
                     staged column until it is pressed, and the card opens under
                     its own row. -->
                <div x-show="errands.length || errandsOpen" x-cloak class="flex flex-col gap-2 pt-2"
                     data-pattern="list-detail">
                  <button type="button" @click="toggleErrands()" :aria-expanded="String(errandsOpen)" data-errands-fold
                          class="@min-[42rem]:hidden flex min-h-10 cursor-pointer items-center gap-1.5 text-base font-semibold uppercase tracking-wide text-base-content/70 hover:text-primary">
                    <i class="ph ph-moped text-lg"></i><span>Errands</span>
                    <span x-show="errands.length" class="tabular-nums text-base-content" x-text="'· ' + errands.length"></span>
                    <span x-show="errandsLoading" class="loading loading-spinner loading-xs"></span>
                    <i class="ph" :class="errandsOpen ? 'ph-caret-up' : 'ph-caret-down'" aria-hidden="true"></i>
                  </button>
                  <div class="@max-[42rem]:hidden flex items-center gap-1.5 text-base font-semibold uppercase tracking-wide text-base-content/70">
                    <i class="ph ph-moped text-lg"></i><span>Errands</span>
                    <span x-show="errands.length" class="tabular-nums text-base-content" x-text="'· ' + errands.length"></span>
                    <span x-show="errandsLoading" class="loading loading-spinner loading-xs"></span>
                  </div>
                  <div x-show="errandsErr" x-cloak class="text-base text-error font-mono" x-text="errandsErr"></div>
                  <div x-show="!errandsLoading &amp;&amp; !errandsErr &amp;&amp; !errands.length" x-cloak
                       class="text-base opacity-60">No errands are open.</div>
                  <div class="flex flex-col gap-2 @max-[42rem]:gap-0 @max-[42rem]:overflow-hidden @max-[42rem]:rounded-lg @max-[42rem]:border @max-[42rem]:border-base-300"
                       :class="!errandsOpen && '@max-[42rem]:hidden'" data-errands-body>
                  <div x-show="errands.length &gt; 1" role="listbox" aria-label="Open errands" data-part="list"
                       class="flex flex-col @max-[42rem]:contents border border-base-300 rounded-lg bg-base-100 overflow-hidden"
                       @keydown.arrow-down.prevent="errandStep(1); $nextTick(() => $el.querySelector('[aria-selected=true]')?.focus())"
                       @keydown.arrow-up.prevent="errandStep(-1); $nextTick(() => $el.querySelector('[aria-selected=true]')?.focus())">
                    <template x-for="(e, i) in errands" :key="e.id">
                      <button type="button" role="option" data-part="item"
                              class="flex items-center gap-2 min-w-0 px-2.5 py-1.5 pointer-coarse:py-2.5 text-left border-b border-base-300 last:border-b-0 transition-colors"
                              :class="e.id === errandShown?.id ? 'bg-base-200 text-primary' : 'hover:bg-base-200/50'"
                              :aria-selected="String(e.id === errandShown?.id)" :tabindex="e.id === errandShown?.id ? 0 : -1"
                              :style="'order:' + i * 2" @click="errandPick(e.id, $el)">
                        <i class="ph text-lg shrink-0" :class="errandIcon(e)" data-part="meta"></i>
                        <span class="truncate grow min-w-0" x-text="e.title" data-part="title"></span>
                        <i x-show="errandGrade(e)?.level === 'green'" class="ph ph-check-circle text-success shrink-0" data-part="meta"></i>
                        <span x-show="e.age" class="text-sm opacity-60 shrink-0" x-text="e.age" data-part="meta"></span>
                      </button>
                    </template>
                  </div>
                  <template x-for="e in (errandShown ? [errandShown] : [])" :key="e.id">
                    <div class="border border-base-300 rounded-lg @max-[42rem]:rounded-none @max-[42rem]:border-0 @max-[42rem]:border-b bg-base-100 p-2.5 flex flex-col gap-2" data-part="detail"
                         :style="'order:' + (errands.indexOf(errandShown) * 2 + 1)">
                      <div class="flex items-start gap-2 min-w-0">
                        <i class="ph text-lg mt-0.5 shrink-0" :class="errandIcon(e)" data-part="meta"></i>
                        <span class="font-semibold min-w-0 break-words" x-text="e.title" data-part="title"></span>
                        <span x-show="errandKind(e)" class="badge badge-ghost badge-sm mt-1 shrink-0" x-text="errandKind(e)" data-part="meta"></span>
                        <span x-show="e.age" class="text-sm opacity-60 mt-0.5 ml-auto shrink-0" x-text="e.age" data-part="meta"></span>
                      </div>
                      <div x-show="errandBody(e)" class="text-base whitespace-pre-line" x-text="errandBody(e)" data-part="summary"></div>
                      <div class="flex items-center gap-x-3 gap-y-1 flex-wrap font-mono text-sm" data-part="meta">
                        <span x-show="e.repo" class="opacity-60 inline-flex items-center gap-1.5 min-w-0">
                          <i class="ph ph-git-branch shrink-0"></i><span class="truncate" x-text="e.repo"></span></span>
                        <span x-show="e.host" class="opacity-60 inline-flex items-center gap-1.5 min-w-0">
                          <i class="ph ph-globe-simple shrink-0"></i><span class="truncate" x-text="e.host"></span></span>
                        <span x-show="e.run?.venue" class="opacity-60 inline-flex items-center gap-1.5 min-w-0">
                          <i class="ph ph-desktop shrink-0"></i><span class="truncate" x-text="e.run?.venue"></span></span>
                        <a x-show="e.run" :href="errandScriptUrl(e)" target="_blank" rel="noopener" data-part="links"
                           class="opacity-60 inline-flex items-center gap-1.5 min-w-0 link link-hover">
                          <i class="ph ph-file-code shrink-0"></i><span class="truncate" x-text="errandScriptPath(e)"></span></a>
                        <!-- Where the answer goes; a tap puts it in the Send to box above. -->
                        <button x-show="e.dest" type="button" @click="aim(e.dest)" :disabled="errandIsRead(e)" data-title-tip="Send to this folder" data-at="errand-aim"
                                class="inline-flex items-center gap-1.5 min-w-0 max-w-full shrink flex-nowrap"
                                :class="errandIsRead(e) ? 'opacity-60' : 'btn btn-sm btn-ghost border border-base-300 font-normal'">
                          <i class="ph shrink-0" :class="errandIsRead(e) ? 'ph-tray-arrow-down' : 'ph-crosshair-simple'"></i><span class="truncate" x-text="e.dest"></span></button>
                      </div>
                      <!-- A run errand's script, whole: what you are about to run. -->
                      <pre x-show="errandByHand(e) &amp;&amp; e.scriptText" class="font-mono text-sm bg-base-200 rounded p-2 max-h-96 overflow-auto whitespace-pre" data-part="body"
                           x-text="e.scriptText"></pre>
                      <div x-show="e.scriptErr" class="text-sm text-error font-mono" x-text="e.scriptErr"></div>
                      <div x-show="errandGrade(e)" class="flex items-center gap-1.5 text-base" data-part="meta"
                           :class="{ 'text-success': errandGrade(e)?.level === 'green', 'text-warning': errandGrade(e)?.level === 'amber', 'opacity-60': errandGrade(e)?.level === 'red' }">
                        <i class="ph shrink-0" :class="{ 'ph-check-circle': errandGrade(e)?.level === 'green', 'ph-warning-circle': errandGrade(e)?.level === 'amber', 'ph-circle-dashed': errandGrade(e)?.level === 'red' }"></i>
                        <span x-text="errandGrade(e)?.text"></span>
                      </div>
                      <div class="flex items-center gap-1.5 flex-wrap" data-part="actions">
                        <button x-show="errandIsRead(e)" type="button" @click="runErrand(e)" :disabled="!!e.busy"
                                class="btn btn-sm btn-ghost border border-base-300 gap-1 font-normal">
                          <i class="ph ph-play"></i><span x-text="e.outcome ? 'Run again' : 'Run'"></span></button>
                        <button x-show="errandByHand(e) &amp;&amp; e.run.method !== 'courier-bookmark'" type="button" @click="copyErrandScript(e)"
                                :disabled="!e.scriptText"
                                class="btn btn-sm btn-ghost border border-base-300 gap-1 font-normal">
                          <i class="ph" :class="e.copied ? 'ph-check' : 'ph-copy'"></i><span x-text="e.run?.method === 'computer-use' ? 'Copy prompt' : 'Copy script'"></span></button>
                        <a x-show="e.run?.method === 'courier-bookmark'" :href="e.url" target="_blank" rel="noopener"
                           class="btn btn-sm btn-ghost border border-base-300 gap-1 font-normal">
                          <i class="ph ph-arrow-square-out"></i>Open the page</a>
                        <a x-show="e.run?.method === 'device-link'" :href="e.url" target="_blank" rel="noopener"
                           class="btn btn-sm btn-primary gap-1 font-normal">
                          <i class="ph ph-device-mobile"></i>Open on this phone</a>
                        <a x-show="e.run?.method === 'step-form'" :href="errandFormUrl(e)" target="_blank" rel="noopener"
                           class="btn btn-sm btn-primary gap-1 font-normal">
                          <i class="ph ph-list-checks"></i>Open the form</a>
                        <span x-show="errandElsewhere(e)" class="inline-flex items-center gap-1.5 text-sm opacity-70">
                          <i class="ph" :class="errandElsewhere(e)?.[0]"></i><span x-text="errandElsewhere(e)?.[1]"></span></span>
                        <a x-show="errandTaskUrl(e)" :href="errandTaskUrl(e)" target="_blank" rel="noopener" data-part="links"
                           class="btn btn-sm btn-ghost border border-base-300 gap-1 font-normal">
                          <i class="ph ph-ticket"></i>Task</a>
                      </div>
                      <div class="flex items-center gap-1.5 flex-wrap" data-part="actions">
                        <input type="text" x-model="e.message" :disabled="!!e.busy"
                               placeholder="Reason" aria-label="Reason"
                               class="input input-sm input-bordered text-lg sm:text-base grow min-w-40">
                        <button type="button" @click="completeErrand(e)"
                                :disabled="!!e.busy || !errandGrade(e) || errandGrade(e).level === 'red'"
                                class="btn btn-sm gap-1 font-normal"
                                :class="errandGrade(e)?.level === 'green' ? 'btn-success' : 'btn-warning'">
                          <i class="ph ph-check"></i><span x-text="errandOkLabel(e)"></span></button>
                        <button type="button" @click="closeErrand(e, false)" :disabled="!!e.busy || !(e.message || '').trim()"
                                class="btn btn-sm btn-ghost border border-base-300 gap-1 font-normal">
                          <i class="ph ph-prohibit"></i>Decline</button>
                      </div>
                    </div>
                  </template>
                  </div>
                  <!-- Drag installs it, tapping copies it. Both are by hand:
                       a page cannot write a bookmark, on any browser. -->
                  <div x-show="pointer &amp;&amp; (errandsOpen || errands.some(x => x.run?.method === 'courier-bookmark'))" x-cloak
                       class="flex items-center gap-1.5 flex-wrap pt-0.5" :class="!errandsOpen && '@max-[42rem]:hidden'">
                    <a :href="pointer" @click.prevent="copyPointer()" draggable="true"
                       class="btn btn-sm btn-ghost border border-base-300 gap-1 font-normal"
                       data-title-tip="Drag to your bookmarks bar to install, or tap to copy it for a new bookmark's URL">
                      <i class="ph" :class="pointerCopied ? 'ph-check' : 'ph-bookmark-simple'"></i>Courier bookmarklet</a>
                    <a href="https://github.com/mehrlander/web-tools/blob/main/courier/README.md"
                       target="_blank" rel="noopener"
                       class="btn btn-sm btn-ghost border border-base-300 gap-1 font-normal">
                      <i class="ph ph-book-open"></i>How the courier works</a>
                  </div>
                </div>`,
  }),
  members({ asJob }) {
    return {
      errands: [],          // every open errand, normalized by kits/errands.js, plus card state
      errandsLoading: false,
      errandsErr: '',
      errandFocus: window.StageLink.boot.errand,   // the card a ?errand= link opened
      errandTab: '',        // the errand tab picked by hand; a new focus clears it
      // The courier intake: this window opened as a popup by the courier
      // bookmarklet, receiving a page's material by postMessage. Plain data
      // only; the opener window is never held in reactive state.
      courier: null,        // { host, url, links, errand, state, note }
      pointer: '',          // the bookmarklet source, read from the same place
      pointerCopied: false,

      // ── The courier intake ───────────────────────────────────────────────
      // THE STAGE AS THE COURIER'S POPUP. The bookmarklet opens this view with
      // `courier=1` and keeps the window; the visited page's code sends its
      // material here by postMessage, and this window holds the token. Three
      // rules make that safe with a sender from any origin:
      //   only the window that opened this one is heard, and only in this mode;
      //   what arrives is content, staged for reading, never sent on arrival;
      //   the destination comes from an errand record read here, never from a
      //   message;
      //   the host is the sender's origin as the browser reports it, never the
      //   url a message claims, so a page is sent only its own errand's script.
      // The one thing that goes back is an errand's script, to run on its page.
      // Contract: courier/README.md.
      courierIntake() {
        const opener = window.opener;   // a local, never state: a reactive proxy probing a cross-origin window throws
        if (!window.StageLink.boot.courier || !opener) return;
        this.courier = { host: '', url: '', links: 0, errand: null, state: 'waiting', note: '' };
        const asks = new Map();         // ask id -> its promise's settle pair
        window.addEventListener('message', (e) => {
          if (e.source !== opener) return;
          const d = e.data;
          if (!d || typeof d !== 'object') return;
          if (d.type === 'courier-page') {
            const reply = (msg) => opener.postMessage(msg, e.origin);
            this.courierLink(d, reply, e.origin, asks);
            this.courierPage(d, reply, e.origin);
          } else if (d.type === 'courier-ran') {
            const a = asks.get(d.id);
            if (!a) return this.courierRan(d);
            asks.delete(d.id);
            if (d.error) a.reject(new Error(String(d.error))); else a.resolve(String(d.text ?? ''));
          }
        });
        opener.postMessage({ type: 'courier-ready' }, '*');
      },

      // THE LINK, FOR THE APP'S OWN READS. Once the page has spoken, any view in
      // this window can ask it something through window.__courier: This
      // browser's Page tab reads the page's storage this way (kits/page-storage.js).
      // What may be asked is the app's own code, never a message's: ask() takes
      // the script from its caller here, and the reply goes only to the origin
      // that sent courier-page. An answer is handed back to the asker and never
      // staged, so nothing a read returns can be sent anywhere by arriving.
      // The host is the sender's origin, as for an errand. Shell.courierHost
      // tells the views a page is on the line.
      courierLink(d, reply, origin, asks) {
        let host = '';
        try { host = new URL(String(origin)).hostname; } catch { return; }
        if (!host) return;
        let seq = 0;
        window.__courier = {
          host, url: String(d.url || ''), title: String(d.title || ''),
          ask(code, request, ms = 30000) {
            return new Promise((resolve, reject) => {
              const id = 'ask-' + (++seq) + '-' + Date.now().toString(36);
              const t = setTimeout(() => { if (asks.delete(id)) reject(new Error('the page did not answer within ' + ms / 1000 + ' seconds')); }, ms);
              asks.set(id, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
              reply({ type: 'courier-run', id, code: String(code), errand: request || {} });
            });
          },
        };
        if (window.__app) window.__app.courierHost = host;
      },

      async courierPage(d, reply, origin) {
        let host = '';
        try { host = new URL(String(origin)).hostname; } catch { return; }
        if (!host) return;
        const links = (Array.isArray(d.links) ? d.links : [])
          .map(l => ({ text: String(l?.text || '').replace(/\s+/g, ' ').trim(), href: String(l?.href || '') }))
          .filter(l => /^https?:/i.test(l.href));
        const cell = (v) => v.replace(/\|/g, '\\|');
        const sel = String(d.selection || '').trim();
        const md = [
          '# ' + (String(d.title || '').trim() || host),
          '',
          '- Page: ' + d.url,
          '- Collected: ' + new Date().toISOString(),
          '- Links: ' + links.length,
          ...(sel ? ['', '## Selection', '', ...sel.split('\n').map(l => '> ' + l)] : []),
          '',
          '| Text | URL |',
          '| --- | --- |',
          ...links.map(l => '| ' + cell(l.text) + ' | ' + cell(l.href) + ' |'),
        ].join('\n') + '\n';
        const stamp = new Date().toISOString().slice(0, 10);
        this.courierStage([window.StageIntake.textItem(host + '-' + stamp + '-links.md', md)]);
        this.courier = { ...this.courier, host, url: String(d.url), links: links.length, state: 'staged' };
        // THE DEFAULT PLACE, so a page with no errand is one send from saved. An
        // errand below re-aims at its own result; a destination you typed wins.
        if (!this.destSpec.trim()) this.aim(COURIER_CAPTURES);
        const errand = await this.courierErrandFor(host);
        if (!errand) return;
        this.courier = { ...this.courier, errand: { id: errand.id, title: errand.title, file: errand.file }, state: 'running' };
        if (errand.dest) this.aim(errand.dest);
        this.errandFocus = errand.id;
        this.errandTab = '';
        reply({ type: 'courier-run', id: errand.id, code: errand.code, errand: { id: errand.id, url: errand.url } });
      },

      courierStage(fresh) {
        window.StageIntake.put(fresh);
      },

      courierRan(d) {
        const e = this.courier?.errand;
        if (!e || d.id !== e.id) return;
        if (d.error) { this.courier = { ...this.courier, state: 'failed', note: String(d.error) }; return; }
        const name = e.file || e.id + '.md';
        this.courierStage([window.StageIntake.textItem(name, String(d.text ?? ''))]);
        this.courier = { ...this.courier, state: 'ran' };
      },

      // The open courier-bookmark errand for a host, with its script read from
      // the repo, ref and path its run block names.
      async courierErrandFor(host) {
        if (!this.errands.length) await this.loadErrands();
        const e = this.errands.find(x => x.run?.method === 'courier-bookmark' && x.host === host);
        if (!e) return null;
        const at = window.Errands.parseScript(e.run.script);
        try { return { ...e, code: (await this.srcGh(at.repo, at.ref).get(at.path)).text }; }
        catch (err) { this.courier = { ...this.courier, state: 'failed', note: 'Could not read ' + e.run.script + ': ' + err.message }; return null; }
      },

      // ── Errands ──────────────────────────────────────────────────────────
      // Every open errand, from the one place one is filed: the errands folder
      // on the private registry's errand branch (kits/errands.js BRANCH), read
      // with the token. Signed out there is nothing to show, and the panel
      // says why.
      async loadErrands() {
        const E = window.Errands;
        const repo = window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private';
        this.errandsLoading = true;
        this.errandsErr = '';
        try {
          if (!E) throw new Error('the errands kit is not loaded');
          if (!Alpine.store('browser').gh?.token) throw new Error('Sign in to see errands: they live in the private registry.');
          const reg = this.srcGh(repo, E.BRANCH);
          const ls = async (dir) => {
            try { return (await reg.ls(dir)).filter(f => f.type === 'file').map(f => f.name); }
            catch (e) { if (e?.status === 404) return []; throw e; }   // 404: that folder does not exist yet
          };
          const out = [];
          await asJob('open errands', 'arrival', async () => {
            const [asked, answered] = await Promise.all([ls(E.DIR.req), ls(E.DIR.res)]);
            // One closed since the listing is a 404, and gone; one that would not load is said.
            const { got, unread } = await window.GH.readEach(E.pending(asked, answered),
              async name => {
                const f = await window.GH.found(reg.get(E.DIR.req + '/' + name));
                return f && { name, text: f.text };
              }, { where: 'kits/stage-errands.js', what: 'errand' });
            this.errandsErr = unread.map(u => 'Could not read ' + u.id + ': ' + u.error).join('\n');
            for (const { name, text } of got) {
              let raw;
              try { raw = JSON.parse(text); } catch { continue; }
              const e = E.normalize(raw, { repo, res: E.DIR.res, name });
              if (e && E.validate(e).ok && !out.some(x => x.id === e.id)) out.push(e);
            }
          });
          const focus = this.errandFocus;
          // The one a link opened, then the longest waiting; an undated one last.
          const at = (e) => Date.parse(e.createdAt) || Infinity;
          out.sort((x, y) => (y.id === focus) - (x.id === focus) || (at(x) < at(y) ? -1 : at(x) > at(y) ? 1 : 0));
          this.errands = out.map(e => ({ ...e, outcome: null, grade: null, message: '', busy: false, armed: false,
                                         scriptText: '', scriptErr: '', copied: false,
                                         age: this.askAge(e.createdAt) }));
          for (const e of this.errands) if (e.run) this.loadErrandScript(e);
          if (focus) {
            this.errandsOpen = true;
            // A read opened by its own link is previewed on arrival: nothing is
            // sent back until OK, and reading your own repo is the preview.
            const f = this.errands.find(x => x.id === focus);
            if (f && this.errandIsRead(f)) await this.runErrand(f);
          }
        } catch (e) {
          this.errandsErr = String(e?.message || e);
        } finally { this.errandsLoading = false; }
        if (!this.pointer) {
          try { this.pointer = (await window.GH.job('Stage: courier bookmarklet', () => this.srcGh(COURIER_REPO, 'main').get(COURIER_POINTER))).text.trim(); }
          catch (e) { window.__note?.(e, { where: 'kits/stage-errands.js', why: 'The courier bookmarklet is not offered' }); }
        }
      },

      async toggleErrands() {
        this.errandsOpen = !this.errandsOpen;
        // The panel is addressable, so the address follows it. Without this a
        // link that opened it would keep `&tab=errands` after you closed it,
        // and a reload would reopen what you had just dismissed.
        const sh = window.__app;
        if (sh) { sh.stageTab = this.errandsOpen ? 'errands' : ''; sh.syncUrl?.(); }
        if (this.errandsOpen && !this.errands.length && !this.errandsLoading) await this.loadErrands();
      },

      errandIsRead(e) { return (window.Errands?.READS || []).includes(e?.action); },
      // What the badge says: the read or the run method. One done by hand has neither.
      errandKind(e) { return e?.action || e?.run?.method || ''; },
      // The errand whose card shows: the tab picked by hand, else the one a
      // link, a paste or the courier focused, else the first open.
      get errandShown() {
        return this.errands.find(x => x.id === this.errandTab)
          || this.errands.find(x => x.id === this.errandFocus)
          || this.errands[0] || null;
      },
      // The row tapped stays under the finger when the card above it closes.
      errandPick(id, row) {
        const was = row.getBoundingClientRect().top;
        this.errandTab = id;
        this.$nextTick(() => {
          const by = row.getBoundingClientRect().top - was;
          let box = row.parentElement;
          while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
          if (by) (box || window).scrollBy(0, by);
        });
      },
      errandStep(d) {
        const n = this.errands.length;
        if (n < 2) return;
        const i = this.errands.findIndex(x => x.id === this.errandShown?.id);
        this.errandTab = this.errands[(i + d + n) % n].id;
      },
      errandIcon(e) {
        if (e?.action) return { tree: 'ph-tree-structure', branches: 'ph-git-branch', fetch: 'ph-file-arrow-down' }[e.action] || 'ph-moped';
        // A browser is not a machine, so the method says the script runs in one.
        if (e?.run?.method === 'step-form') return 'ph-list-checks';
        if (e?.run) return ['console-enter', 'courier-bookmark'].includes(e.run.method) ? 'ph-globe-simple' : 'ph-terminal-window';
        return 'ph-hand-waving';
      },
      // The note past its first line when that line is the title, so the card
      // does not print the same sentence twice.
      errandBody(e) {
        const note = String(e?.note || '');
        const [first, ...rest] = note.split('\n');
        return (first.trim() === String(e?.title || '').trim() ? rest.join('\n') : note).trim();
      },
      errandScriptPath(e) { return window.Errands?.parseScript(e?.run?.script)?.path || ''; },
      errandScriptUrl(e) {
        const at = window.Errands?.parseScript(e?.run?.script);
        return at ? window.RepoAddress.github.blob(at.repo, at.ref, at.path) : '';
      },
      // A step-form errand's page, on the bundle this Stage runs (?use=).
      errandFormUrl(e) {
        let use = '';
        try { use = new URLSearchParams(location.search).get('use') || ''; } catch {}
        return window.Errands?.formUrl(e, { use }) || '';
      },
      // Whether a person runs this errand's script from its card. One that files
      // its own result, or runs as a job, runs elsewhere, and the card says where.
      errandByHand(e) {
        return !!e?.run && !['self-filed', 'job-log'].includes(window.Errands?.METHODS[e.run.method]?.outputReturn);
      },
      errandElsewhere(e) {
        const own = ' Nothing to do here. Decline to cancel.';
        return { 'workflow-run': ['ph-robot', 'Runs on a GitHub runner; nothing to do here.'],
                 'lenovo-daemon': ['ph-laptop', 'Runs on the Gemini Lenovo daemon.' + own],
                 'codex-errand': ['ph-laptop', 'Codex takes it when told to do its errands.' + own],
                 'claude-errand': ['ph-laptop', 'A Claude session takes it when told to look for errands.' + own],
                 'agent-ticket': ['ph-robot', 'An assistant takes it and opens a draft pull request.' + own],
        }[e?.run?.method] || null;
      },
      async loadErrandScript(e) {
        if (!this.errandByHand(e)) return;
        const at = window.Errands?.parseScript(e.run?.script);
        if (!at) return;
        try { e.scriptText = (await this.srcGh(at.repo, at.ref).get(at.path)).text; }
        catch (err) { e.scriptErr = 'Could not read the script: ' + (err?.message || err); }
      },
      // The copy puts the errand's id in, so a signed envelope names it; the
      // committed script stays generic.
      async copyErrandScript(e) {
        if (!e.scriptText) return;
        if (!await this.copied(window.Errands.withErrandId(e.scriptText, e.run.method, e.id))) return;
        e.copied = true;
        setTimeout(() => { e.copied = false; }, 1500);
      },
      // A pasted signed result: open the panel on its errand. The item itself
      // was staged by the fold, tagged with the errand's id.
      async errandFromStore() {
        const store = Alpine.store('browser'), id = store.stageErrand;
        if (!id) return;
        store.stageErrand = '';
        this.errandFocus = id;
        this.errandTab = '';
        if (!this.errandsOpen) await this.toggleErrands();
        else if (!this.errands.length && !this.errandsLoading) await this.loadErrands();
        if (!this.errandsLoading && !this.errands.some(x => x.id === id)) {
          Alpine.store('toast')?.('warning', 'No open errand ' + id + ' for this result', 'alert-warning', 5000);
        }
      },

      // What an errand is graded on and sent: the items a signed result tagged
      // for it when there are any, else every local item no errand has claimed.
      errandItems(e) {
        const mine = this.localItems.filter(it => it.errand && it.errand === e?.id);
        return mine.length ? mine : this.localItems.filter(it => !it.errand);
      },
      errandGrade(e) {
        const E = window.Errands;
        if (!E || !e) return null;
        if (this.errandIsRead(e)) return e.outcome ? E.verdict(e, e.outcome) : null;
        return E.verdict(e, { files: this.errandItems(e).map(it => ({ name: it.name, text: it.text || '' })) });
      },
      errandOkLabel(e) {
        if (this.errandIsRead(e)) return 'OK, send it back';
        const k = this.errandItems(e).length;
        return e.armed ? 'Tap again: send ' + k + ' to ' + e.dest : 'Send and close';
      },

      async runErrand(e) {
        const E = window.Errands;
        if (!E || e.busy) return;
        e.busy = true;
        try {
          e.outcome = await E.fulfill(e, { GH: window.GH, token: Alpine.store('browser').gh?.token });
        } finally { e.busy = false; }
      },

      // The green button. A read closes with what it read; any other errand
      // sends what is staged to its own destination and closes on a
      // clean deposit. Two taps for the send, the Stage's own rule for a write.
      async completeErrand(e) {
        if (e.busy) return;
        if (this.errandIsRead(e)) return this.closeErrand(e, true);
        if (!e.armed) {
          e.armed = true;
          setTimeout(() => { e.armed = false; }, 3000);
          return;
        }
        e.armed = false;
        const dest = this.parseDest(e.dest);
        if (!dest) return Alpine.store('toast')('warning', 'This errand names no repository to send to: ' + (e.dest || '(none)'), 'alert-error', 5000);
        e.busy = true;
        let sent = null;
        try { sent = await this.deposit(this.errandItems(e), dest); } finally { e.busy = false; }
        if (sent?.ok > 0 && !sent.failures.length) await this.closeErrand(e, true);
      },

      // Closing is the answer: a record at the errand's own name in its results
      // folder, the same rule for every source. A decline needs its reason,
      // which the kit enforces rather than this button.
      async closeErrand(e, answered) {
        const E = window.Errands;
        const toast = Alpine.store('toast');
        if (!E || e.busy) return;
        const grade = this.errandGrade(e);
        const rec = E.close(e, { answered, message: e.message, grade: grade || undefined,
                                 data: answered && this.errandIsRead(e) ? e.outcome : undefined });
        if (!rec.ok) return toast('warning', rec.error, 'alert-error', 5000);
        e.busy = true;
        try {
          await this.srcGh(e.src.repo, E.BRANCH).save(e.src.res + '/' + e.src.name, rec,
            (answered ? 'Complete' : 'Decline') + ' errand ' + e.id + ' via the stage');
          this.errands = this.errands.filter(x => x.id !== e.id);
          toast('success', answered ? 'Errand done' : 'Errand declined', '', 3000);
        } catch (err) {
          toast('warning', 'Could not close the errand: ' + (err?.message || err), 'alert-error', 5000);
        } finally { e.busy = false; }
      },

      // Coarse on purpose: "has this been sitting a while", not the hour. A
      // record with no date shows nothing rather than a guess.
      askAge(iso) {
        if (!iso) return '';
        const then = Date.parse(iso);
        if (!Number.isFinite(then)) return '';
        const days = Math.floor((Date.now() - then) / 86400000);
        if (days < 1) return 'today';
        if (days === 1) return '1 day';
        return days + ' days';
      },

      // A task citation is 'owner/repo[@ref]:path'; the card links it so the
      // note can stay short.
      errandTaskUrl(e) {
        const addr = window.RepoAddress?.parse?.(e?.for || '');
        if (!addr) return '';
        return window.RepoAddress.github.blob(addr.repo, addr.ref || 'HEAD', addr.path);
      },

      // The bookmarklet is installed by hand either way: dragged to the bar
      // from the link beside this, or pasted into a new bookmark's URL field.
      // Copying is the phone route, where there is nothing to drag to.
      async copyPointer() {
        await this.copied(this.pointer, 'Courier bookmarklet copied: paste it as a new bookmark\'s URL', 'pointerCopied', 'link');
      },
    };
  },
};
