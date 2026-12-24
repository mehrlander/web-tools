// kits/fab-token.js: the card that takes a GitHub token, and the way to Shortcuts for one (window.FabToken).
// Opened from the launcher's badge while a browser holds no token. The bridge
// test on the Probe tab hands off the same way.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

// ── The Shortcuts bridge ─────────────────────────────────────────────────
//
// A home-screen web app on iOS gets its OWN storage partition: the token saved
// in Safari is not the token the installed app reads, and the app's own copy
// went missing overnight at least once (reported 2026-09-19). Why it went is
// not settled, and these rows do not depend on settling it. They make
// re-supplying the credential cost a tap and a paste instead of a trip to
// GitHub's token page on a phone, which is worth doing whatever the cause
// turns out to be.
//
// AN ANCHOR, NOT location.href. Handing a custom scheme to the system is a
// navigation a standalone web app does not come back from if iOS declines it,
// and an <a href> tapped by a finger is the form pages/shortcuts.html has used
// since before this file existed. Whether that form reaches Shortcuts FROM A
// HOME-SCREEN APP is the open question these rows were added to answer.
//
// SO THE FIRST ROW FILES ITS OWN ANSWER rather than asking for one. Log-Repo
// puts its input on the clipboard and commits it to shortcuts/log/ in
// web-tools-private, so a tap that reaches Shortcuts is legible from a
// checkout (shortcut-tools: python3 tools/log.py) and a tap that does not is
// legible as silence. The payload carries the browsing context because the log
// cannot learn that any other way, and the standalone/Safari split is the whole
// subject here.
const runShortcut = (name, text) =>
  'shortcuts://run-shortcut?name=' + encodeURIComponent(name)
  + (text == null ? '' : '&input=text&text=' + encodeURIComponent(text));
// The gesture router already on the device: one label in, that label's
// shortcut run on the clipboard, falling back to the back-tap dispatcher when
// the label is unknown (shortcut-tools workflows/route-gesture.json). Adding a
// route is one line in its table, so the web side can name its label now and
// the device side can learn it later. Until it does, this label is unknown and
// the tap raises the back-tap menu, which is a visible answer to the same
// question the bridge row answers silently.
const GESTURE_ROUTER = 'Route-Gesture';
const TOKEN_LABEL    = 'web-token';

window.FabToken = {
  seats: () => ({ token: `
          <!-- THE PASTE CARD, which is where the token actually arrives.
               A FIELD RATHER THAN A CLIPBOARD READ, and the reason is the
               platform. navigator.clipboard.read() on iOS raises a system
               Paste confirmation that a page cannot style, cannot explain and
               does not always get, so a row that reads the clipboard silently
               is a row that sometimes does nothing for reasons nobody can see.
               A field takes the platform's own long-press Paste, which every
               reader already knows, and the clipboard button beside it is the
               shortcut for when the read IS permitted. Two routes, one field,
               and the field shows what landed either way.

               IT OPENS ITSELF ON THE WAY BACK. The trip is: tap Get token,
               Shortcuts runs, swipe back. Asking for a second long press at
               that point is asking the reader to remember what the first one
               was for, which is the cost "a probe carries its own instructions"
               exists to remove. So a Get token tap arms _awaitingToken, and the
               next time this document becomes visible with the token still
               missing, the card is already up.

               TELEPORTED TO THE BODY, for the reason the selection offer is:
               the launcher's root carries a transform for the drag, and a
               transform is a containing block for fixed descendants, so a
               fixed child inside it is positioned against that box and travels
               with the launcher.

               AT THE TOP, not above the launcher. The keyboard rises from the
               bottom and this card exists to be typed into.

               ABOVE THE LAUNCHER in the stack, since it is raised BY the
               launcher and covering it with the thing that opened it is the
               dead end the annotate card was corrected for. -->
          <template x-teleport="body">
            <div x-show="tokenCard" x-cloak x-transition.opacity.duration.150ms
                 @pointerdown.stop @pointerup.stop @pointermove.stop @contextmenu.stop
                 data-fab-token-card
                 class="fixed inset-x-4 top-6 z-[2147483000] mx-auto max-w-sm rounded-box border border-base-300 bg-base-100 p-3 shadow-2xl">
              <div class="flex items-center gap-2 mb-2">
                <i class="ph ph-key text-[17px] text-primary"></i>
                <span class="text-sm font-semibold">Paste your token</span>
                <button @click="tokenCard = false" aria-label="Close"
                        class="btn btn-ghost btn-xs btn-square ml-auto">
                  <i class="ph ph-x text-[14px]"></i>
                </button>
              </div>
              <div class="flex gap-2">
                <input x-model="tokenDraft" type="password" placeholder="ghp_..."
                       autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
                       @keydown.enter="saveTokenDraft()"
                       class="input input-bordered input-sm flex-1 min-w-0 font-mono">
                <button @click="pasteIntoToken()" aria-label="Read the clipboard"
                        class="btn btn-sm btn-square" data-title-tip="Read the clipboard into the field">
                  <i class="ph ph-clipboard-text text-[16px]"></i>
                </button>
                <button @click="saveTokenDraft()" class="btn btn-sm btn-primary">Save</button>
              </div>
              <p x-show="tokenMsg" x-cloak class="mt-2 text-xs text-error" x-text="tokenMsg"></p>
              <!-- GET TOKEN, the other half of the loop: it leaves for
                   Shortcuts, which puts a token on the clipboard, and the
                   card raises itself again on the way back. -->
              <a :href="tokenUrl" @click="runShortcutRow($event, tokenUrl)" data-fab-get-token
                 class="mt-2 flex items-center gap-1.5 text-sm link link-hover text-primary"
                 data-title-tip="Hand this browsing context off to Shortcuts, which puts a token where the clipboard button can read it">
                <i class="ph ph-device-mobile text-[16px]"></i>Get token
              </a>
            </div>
          </template>` }),
  members() {
    return {
      // Where "Get token" goes: the gesture router, carrying a label rather
      // than a shortcut name. Naming the router is what makes the device side
      // a one-line change instead of a second install, and an unknown label
      // there falls back to the back-tap menu rather than to silence.
      get tokenUrl() { return runShortcut(GESTURE_ROUTER, TOKEN_LABEL); },

      // Where "Test the bridge" goes. Everything the sender can decide, the
      // sender decides, so the payload carries the one fact the log has no
      // other way to learn: which browsing context tapped it. navigator
      // .standalone is the iOS answer and the display-mode query is everyone
      // else's; either one is enough, so both are asked and the first that
      // says standalone wins.
      get bridgeUrl() {
        let mode = 'browser';
        try {
          if (window.navigator.standalone) mode = 'standalone';
          else if (window.matchMedia('(display-mode: standalone)').matches) mode = 'standalone';
        } catch (e) {}
        // standalone/browser does not separate a phone from a laptop, and the
        // two fail for different reasons: a desktop browser may have no handler
        // at all. maxTouchPoints is the coarse answer that iPadOS does not lie
        // about, unlike the user-agent string.
        let plat = 'desktop';
        try { if ((navigator.maxTouchPoints || 0) > 1) plat = 'touch'; } catch (e) {}
        return runShortcut('Log-Repo', JSON.stringify({
          op: 'web-fab', name: 'bridge', mode, plat,
          page: location.pathname.split('/').pop() || 'index.html'
        }));
      },

      // ── Handing a custom scheme to the system ───────────────────────────
      //
      // The anchor's own href does the work; this only WATCHES, because a scheme nothing is registered for fails in
      // total silence. There is no error event, no rejected promise and no
      // change to the page: a desktop browser with no Shortcuts app and a tap
      // that was never made are indistinguishable from script. That silence is
      // what sent the first report back as "it did not work on desktop" with
      // nothing to say whether the link was wrong or the platform was.
      //
      // WHAT IS OBSERVABLE IS LEAVING. A handoff the system takes backgrounds
      // this document, which fires visibilitychange or pagehide first. So arm
      // both, wait, and if the document is still here and still visible, say
      // so and show the exact URL that was tried. A reader who can see the
      // string can test it somewhere that does have a handler.
      //
      // IT REPORTS A CONDITION, NOT A VERDICT, and the difference is not
      // pedantry. A modal "Open in Shortcuts?" prompt leaves the page visible
      // while it is up, so a wait that expires under one would call a working
      // link broken. The elapsed check covers the other direction: a timer
      // that comes back far later than it was set for was throttled, which
      // only happens to a document that went away, so that reads as leaving.
      runShortcutRow(ev, url) {
        if (!url) return;
        // A Get token tap is the one whose answer comes back on the clipboard,
        // so the return trip is part of the row rather than a second gesture
        // the reader has to remember to make.
        if (url === this.tokenUrl) this._awaitingToken = true;
        let left = false;
        const mark = () => { left = true; };
        const onVis = () => { if (document.visibilityState === 'hidden') mark(); };
        window.addEventListener('pagehide', mark);
        document.addEventListener('visibilitychange', onVis);
        const at = Date.now();
        setTimeout(() => {
          window.removeEventListener('pagehide', mark);
          document.removeEventListener('visibilitychange', onVis);
          if (left || document.visibilityState === 'hidden') return;
          if (Date.now() - at > 4000) return;
          this._reportInDrawer(
            'This page never went away, so nothing here took the link. That is '
            + 'what a browser with no Shortcuts app does, and also what a blocked '
            + 'hand-off looks like; only a device with the app tells them apart. '
            + 'Tried: ' + url);
        }, 2000);
      },

      // Raising the card, from the no-token badge or from the way back. _warmPaste
      // loads the clipboard kit now so the button inside has something to call
      // without awaiting on the tap that presses it, which is the rule
      // pasteToStage carries: iOS spends a tap's user activation on the first
      // await, and a clipboard read that arrives after one is refused.
      openTokenCard() {
        this.tokenMsg = '';
        this.tokenDraft = '';
        this._warmPaste();
        this.tokenCard = true;
      },

      // The clipboard button. It FILLS the field rather than saving, so what
      // arrived is visible before it is committed: a read that returns the
      // wrong thing is the case worth seeing, and saving it silently would
      // spend the trip and fail later as a 401 on some unrelated request.
      pasteIntoToken() {
        this.tokenMsg = '';
        if (!window.io || !window.io.pasteItems) {
          this.tokenMsg = 'the clipboard kit is still loading; paste into the field instead';
          return Promise.resolve();
        }
        return window.io.pasteItems().then((flavors) => {
          const t = this._tokenFromFlavors(flavors);
          if (t) { this.tokenDraft = t; return; }
          this.tokenMsg = this._noTokenOnClipboard(flavors);
        }).catch((e) => {
          // A refused read is the ordinary case on iOS, not a fault: the field
          // is still there and the platform's own Paste still fills it.
          this.tokenMsg = 'Could not read the clipboard ('
            + ((e && e.message) || String(e)) + '). Paste into the field instead.';
        });
      },

      // Saving is where the shape is checked, whichever route filled the field.
      // gh-auth owns the write and the announcement; the reload is what
      // repo.js's own account control does, and for the same reason: a token
      // is an account boundary and half a page painted without one is not
      // worth reconciling.
      saveTokenDraft() {
        const t = String(this.tokenDraft || '').trim();
        if (!t) { this.tokenMsg = 'Nothing in the field yet'; return; }
        if (!this._looksLikeToken(t)) {
          this.tokenMsg = 'That is ' + t.length + ' characters and does not look like a '
            + 'GitHub token (ghp_, github_pat_, or 40 hex characters)';
          return;
        }
        window.ghAuth.save(t);
        this.tokenDraft = '';
        this.tokenCard = false;
        location.reload();
      },

      // GitHub's own prefixes, plus the 40-hex classic token. Refusing what
      // does not match is the point: a wrong string saved here fails later as
      // a 401 on some unrelated read, which is the silent failure this whole
      // section exists to end. The rule lives with the credential, in gh-auth,
      // where the app's This browser view reads it too.
      _looksLikeToken(t) {
        return !!window.ghAuth?.looksLikeToken?.(t);
      },

      // A GitHub token is one word, and the clipboard usually offers the same
      // string more than once: a copy from a web page arrives as text/plain and
      // text/html, and the second is the token wrapped in tags. So this takes
      // the first flavor that IS a token rather than the first flavor, asking
      // the same question saveTokenDraft asks, from the one place that answers
      // it. Two copies of that test would be two answers to give a reader.
      _tokenFromFlavors(flavors) {
        for (const f of (flavors || [])) {
          if (!f || f.kind !== 'text') continue;
          const t = String(f.text || '').trim();
          if (this._looksLikeToken(t)) return t;
        }
        return '';
      },

      // Say what WAS there, since "nothing looks like a token" on its own
      // cannot tell an empty clipboard from a token with a newline on it.
      _noTokenOnClipboard(flavors) {
        const texts = (flavors || []).filter(f => f && f.kind === 'text');
        if (!texts.length) return 'Nothing on the clipboard to read';
        const longest = texts.reduce((n, f) => Math.max(n, String(f.text || '').trim().length), 0);
        return 'Nothing on the clipboard looks like a GitHub token ('
          + texts.length + ' text flavor' + (texts.length === 1 ? '' : 's')
          + ', longest ' + longest + ' characters)';
      },
    };
  },
};
