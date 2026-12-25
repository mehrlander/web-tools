// kits/fab-probe.js: the floor panel's Probe tab, a page's events and timings as they happen (window.FabProbe).
// Starts and stops kits/probe.js on the view in front, holds its trace, and files
// or copies a snapshot of it.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

window.FabProbe = {
  seats() {
    const FOOT_BTN = window.FabParts.footBtn();
    return { probeNote: `
              <!-- THE SNAPSHOT ROW: a one-line note on why the reader is
                   leaving this, then Snapshot, which files the capture with the
                   note, the page chain and this page's Traffic to the log repo
                   where a token is saved and hands it to the share sheet where
                   none is, and Copy, which writes the same snapshot as text
                   inside the tap (kits/probe.js, "THE SNAPSHOT"). The input is
                   16px so iOS does not zoom the page when it takes focus. -->
              <template x-if="bottom === 'probe' &amp;&amp; probeArmed">
              <div class="shrink-0 flex flex-wrap items-center gap-1.5 px-2 py-1.5 border-b border-base-300" data-fab-probe-snap>
                <input type="text" x-model="probeNote" @input="probeMemo()" maxlength="300" enterkeyhint="done"
                       placeholder="Why I'm leaving this" aria-label="Snapshot note"
                       class="input input-sm text-base flex-1 min-w-0" data-fab-probe-note>
                <button @click="probeVerb('send')" class="btn btn-sm btn-primary" aria-label="Snapshot the capture" data-fab-probe-snapshot
                        :data-title-tip="probeCanFile ? 'File the snapshot to the log repo' : 'Hand the snapshot to the share sheet'">
                  <i class="ph text-base" :class="probeCanFile ? 'ph-camera' : 'ph-share-network'"></i>Snapshot
                </button>
                <button @click="probeSnapCopy()" class="btn btn-sm" aria-label="Copy the snapshot as text" data-fab-probe-copy data-title-tip="Copy the snapshot as text">
                  <i class="ph ph-copy text-base"></i>Copy
                </button>
                <p x-show="probeErr" class="basis-full text-xs text-error break-words" data-fab-probe-err x-text="probeErr"></p>
              </div>
              </template>`,
    probeHold: `
              <!-- THE PROBE'S VERB, beside the reading it acts on. It is
                 here because a phone cannot press the chord that reaches it:
                 Hold freezes the trace so it can be read. Filing moved to the
                 Snapshot row over the reading (2026-12-06), which files the
                 same capture with the reader's note. There is no Off and no
                 Move here: leaving the view turns an unheld probe off, and a
                 drag on the panel's header takes it off what it covers (the
                 owner asked for both buttons gone, 2026-12-03). The keys still
                 reach both. -->
            <template x-if="bottom === 'probe' &amp;&amp; probeArmed">
              <div class="flex items-center gap-0.5 pointer-coarse:gap-2">
                <button @click="probeVerb('hold')" :aria-label="probeHeld ? 'Resume the trace' : 'Hold the trace'" data-fab-probe-hold
                        class="${FOOT_BTN}" :class="probeHeld ? '!bg-primary/15 !text-primary' : ''"
                        :data-title-tip="probeHeld ? 'Let the trace run again' : 'Freeze the trace so it can be read'">
                  <i class="ph text-sm" :class="probeHeld ? 'ph-play' : 'ph-pause'"></i>
                </button>
              </div>
            </template>`,
    bridge: `
            <!-- THE BRIDGE TEST, an instrument beside the probe's: it sends a
                 shortcuts:// link that logs its own arrival, and says so when
                 nothing takes it (runShortcutRow). An anchor, so the system
                 sees a real link tapped. Offered whether or not a probe runs. -->
            <a x-show="bottom === 'probe'" :href="bridgeUrl" @click="runShortcutRow($event, bridgeUrl)"
               class="${FOOT_BTN}" data-fab-bridge aria-label="Test the bridge"
               data-title-tip="Test the bridge: send a shortcuts:// link and log its arrival; says so if nothing takes it">
              <i class="ph ph-broadcast text-sm"></i>
            </a>` };
  },
  members() {
    return {
      probeErr: '',   // why the last Copy or Snapshot made none, under their row

      // One guarded read of the probe in the watched realm, since every caller
      // here wants the same try/catch around a cross-origin frame.
      _probeRead(fn, dflt) {
        try {
          const w = this._probeWin();
          const P = w && w.Probe;
          return (P && P.on) ? fn(P) : dflt;
        } catch (e) { return dflt; }
      },

      // Whether a filed capture can actually be written, asked of the store
      // rather than of gh: kits/page-report.js carries the note that the token
      // is not on the gh instance after construction, because gh-auth.js patches
      // the `headers` getter and only pulls it in when a request is about to go
      // out. localStorage is what that getter reads, and the shell and a blob
      // frame share this origin, so either realm answers the same.
      _probeCanFile() { return this._readToken(); },

      // The verbs on the probe row. Each one exists because a phone cannot
      // press the chord that used to be the only way to it.
      async probeVerb(verb) {
        const w = this._probeWin();
        let P = null;
        this.probeErr = '';
        try { P = w && w.Probe; } catch (e) {}
        if (!P || !P.on) { this.probeArmed = false; this.outMsg = 'No probe on this view'; return; }

        if (verb === 'hold') {
          let held = false;
          try { held = !!P.hold(); } catch (e) {}
          this.probeHeld = held;
          this.outMsg = held ? 'Trace held: it will not move while you read it' : 'Trace running again';
          return;
        }
        if (verb !== 'send') return;

        // FILE, OR SHARE, DECIDED BEFORE THE AWAIT. With a token the capture
        // goes where a session can read it without the reader relaying
        // anything, which is the whole point of filing. Without one there is
        // nothing to write with, and the honest answer on a phone is the share
        // sheet: the same JSON, handed to whatever the reader wants to put it
        // in. The clipboard is the last resort, for a browser with no share.
        if (this.probeCanFile) {
          this.outMsg = 'Filing the capture…';
          let res = null;
          try { res = await P.file('probe:snapshot', { note: this.probeNote }); } catch (e) { res = { ok: false, why: String(e && e.message || e) }; }
          this.outMsg = (res && res.ok)
            ? 'Filed ' + String(res.path || '').split('/').pop()
            : 'Not filed: ' + ((res && res.why) || 'unknown');
          return;
        }
        let cap = null;
        try { cap = P.snapshot ? P.snapshot({ note: this.probeNote }).doc : P.state(); }
        catch (e) { this._probeSnapFailed(P, 'probe:send', e); return; }
        if (!cap) { this.outMsg = 'Nothing to send'; return; }
        const text = JSON.stringify(cap, null, 2);
        const name = 'probe-' + (cap.probeId || 'capture') + '.json';
        // SAID IN THE TRACE, not only in the drawer. Filing reports itself on
        // the overlay through the kit's own note; this path builds the JSON
        // here, so nothing would appear where the reader is looking. A trace
        // line is the surface they already have open.
        const said = (line) => { try { P.log('probe:send', line); } catch (e) {} };
        try {
          const f = new File([text], name, { type: 'application/json' });
          if (navigator.canShare && navigator.canShare({ files: [f] })) {
            await navigator.share({ files: [f], title: name });
            this.outMsg = 'Capture shared';
            said('handed to the share sheet');
            return;
          }
        } catch (e) {
          // A reader who backs out of the share sheet has not failed at anything.
          if (e && e.name === 'AbortError') { this.outMsg = 'Share cancelled'; said('share cancelled'); return; }
        }
        try {
          await navigator.clipboard.writeText(text);
          const kb = Math.round(text.length / 1024);
          this.outMsg = 'Capture copied to the clipboard (' + kb + 'KB)';
          said('copied to the clipboard, ' + kb + 'KB');
        } catch (e) {
          this.outMsg = 'Could not send the capture: no token, no share sheet, no clipboard';
          said('nowhere to send it: no token, no share sheet, no clipboard');
        }
      },

      // The Snapshot row's note goes to the kit as it is typed, so the
      // reading draws it as the preview of what will be filed.
      probeMemo() {
        this._probeRead((P) => { if (typeof P.memo === 'function') P.memo(this.probeNote); }, null);
      },
      // A snapshot that failed to build is said under the buttons, and where a
      // finished one is: the drawer's line and the trace.
      _probeSnapFailed(P, tag, e) {
        const why = String((e && e.message) || e);
        this.probeErr = this.outMsg = 'Could not build the snapshot: ' + why;
        try { P.log(tag, 'snapshot failed: ' + why); } catch (err) {}
        window.__note?.(e, { where: 'kits/fab-probe.js', why: 'The probe\'s snapshot was not made' });
      },
      // Copy writes before any await: iOS Safari refuses a clipboard write
      // once the tap's activation is spent (skills/ios-clipboard).
      probeSnapCopy() {
        const P = this._probeRead((p) => p, null);
        this.probeErr = '';
        let s = null;
        try { s = P && typeof P.snapshot === 'function' ? P.snapshot({ note: this.probeNote }) : null; }
        catch (e) { this._probeSnapFailed(P, 'probe:copy', e); return; }
        if (!s) { this.outMsg = 'No probe on this view'; return; }
        try { (window.copy || ((t) => navigator.clipboard.writeText(t)))(s.text); } catch (e) {}
        const kb = Math.round(s.text.length / 1024);
        this.outMsg = 'Snapshot copied (' + kb + 'KB)';
        try { P.log('probe:copy', 'snapshot copied, ' + kb + 'KB'); } catch (e) {}
      },

      // THE PROBE'S TAB. Arms the probe on the watched view when it is off,
      // then draws its reading in the floor panel's Probe tab. The kit runs
      // in the watched realm and draws into an element of this document
      // (Probe.host), which a same-origin subject frame can do. Putting the
      // panel away sends the reading back to the kit's corner overlay, so an
      // armed probe is never out of sight; probeOff() takes it off whole.
      async openProbe(opts) {
        const w = this._probeWin();
        if (!w) { this.outMsg = 'The probe cannot reach this view'; return; }
        let P = null;
        try { P = w.Probe; } catch (e) {}
        if (!(P && P.on)) {
          // ARMED STRAIGHT INTO THE PANEL. The panel is built first so its
          // host element exists, and the kit is armed with it, so the first
          // draw lands in the panel; armed bare and hosted after, the first
          // frame drew the dark corner overlay (the owner saw it flash).
          this.bottomBuilt = true;
          await this.$nextTick();
          if (!this.$refs.probeHost) await new Promise(r => requestAnimationFrame(() => r()));
          const host = this.$refs.probeHost || null;
          const armWith = host ? { host } : true;
          // Loaded already but idle (a page that pulled the kit with no
          // ?probe=): arm the object, since gh.load caches by path and a
          // second load would return the first one's promise without
          // re-executing the file.
          if (P && typeof P.arm === 'function') {
            try { P.arm(host ? { host } : undefined); } catch (e) {}
          } else {
            try { w.__probeArm = armWith; } catch (e) {}
            if (w === window) {
              await this._selfLoad('kits/probe.js', () => !!(window.Probe && window.Probe.on));
            } else if (w.gh && typeof w.gh.load === 'function') {
              try { await w.gh.load('kits/probe.js', { by: 'alpineComponents/fab.js' }); } catch (e) {}
            }
          }
          this.probeHeld = false;
        }
        let ok = false;
        try { ok = !!(w.Probe && w.Probe.on); } catch (e) {}
        this.probeArmed = ok;
        this.probeCanFile = this._probeCanFile();
        if (ok && this.probeNote) this.probeMemo();
        // WHERE THE ANSWER IS READ. `outMsg` is a line inside the sidebar's
        // take area, so a failure tapped from the launcher menu would write
        // its reason into a panel that is shut: the reader taps Probe, nothing
        // happens, and the sentence saying why is behind a sidebar they have
        // no reason to open. So a failure opens it.
        if (!ok) {
          this.open = true;
          this.outMsg = 'The probe cannot load into this view: it has no loader of its own.';
          return;
        }
        // From the sidebar's own footer the sidebar stays up on a wide screen,
        // as it does for the console; openFloor still puts it away on a phone.
        if (!opts?.keepSidebar) this.open = false;
        this.openFloor('probe');
        await this.$nextTick();
        if (!this.$refs.probeHost) await new Promise(r => requestAnimationFrame(() => r()));
        this._probeHost(true);
        this.outMsg = 'Probe on: its reading is in the panel. alt+shift+W opens the window, alt+shift+P files the capture.';
      },

      _probeHost(on) {
        this._probeRead((P) => { if (typeof P.host === 'function') P.host(on ? (this.$refs.probeHost || null) : null); }, null);
      },

      // Off means gone: stop() is the kit's, so the listeners, the overlay,
      // the stylesheet, the window and the card hook all go back where they
      // were.
      probeOff() {
        this._probeRead((P) => { try { P.stop(); } catch (e) {} }, null);
        this.probeArmed = false;
        this.probeHeld = false;
        if (this.bottom === 'probe') this.bottom = this.peekHosted ? 'peek' : '';
        this.outMsg = 'Probe off';
      },
    };
  },
};
