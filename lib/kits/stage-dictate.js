// kits/stage-dictate.js: a file spoken onto the Stage (window.StageDictate): the
// bar under the staged set's buttons, its pad of marks, and the gestures that
// select in what was said. kits/dictate.js listens and holds the text.
//
// A part of the Stage (alpineComponents/stage.js, STAGE_PARTS, which says when it
// opens): its members become the Stage's own, so `this` is the Stage.
window.StageDictate = {
  seats: () => ({
    dictate: `
                <!-- The dictation bar. Open only while dictating, and it owns
                     no state of its own: the buffer lives in kits/dictate.js
                     and this renders it, the same relation the FAB's Notes tab
                     has to the annotator. The committed text is plain and the
                     hypothesis still being heard is muted italic, so the reader
                     can tell what the engine has settled from what it may yet
                     revise; Stage commits the hypothesis either way, since they
                     have read it. -->
                <!-- data-no-swipe: extending a selection in here is a
                     horizontal drag over nothing scrollable, so the app's view
                     pager cannot infer that this region owns the axis and would
                     page the whole app out from under the gesture. -->
                <!-- Also the handles' LAYER (relative, and it does not clip),
                     so a ball may hang above the text box's first line into the
                     card's own padding rather than being cut off by the box.
                     Its taps are delegated, since the painter rebuilds those
                     elements and a per-element handler would not survive. -->
                <div x-show="dictOpen" x-cloak data-no-swipe x-ref="dictLayer"
                     @pointerdown="dictLayerTap($event)"
                     class="relative border border-base-300 rounded-lg p-2 flex flex-col gap-2">
                  <!-- whitespace-pre-wrap sits on the SPANS, not on this box.
                       A paragraph mark writes \n\n into the buffer so the text
                       needs it, but on the container it also preserves the
                       markup's own indentation as a leading text node, which
                       renders as a first-line indent under the real text.
                       Caught by the headless shot; invisible in the source. -->
                  <!-- Text and pad side by side, the pad on the right where a
                       thumb already rests. Same three-plus-shift arrangement
                       as the annotator's composer, for the same reasons: a
                       vertical key can be tall AND wide where six across a
                       narrow card could only be narrow, and three of them are
                       big enough to hit without looking. -->
                  <div x-show="!dictEdit" class="flex gap-1.5 items-stretch">
                    <!-- Painted by the kit, not by x-text: the buffer, the
                         hypothesis, the caret and the selection all render here
                         exactly as they do in the annotator's composer, because
                         the offsets are the kit's and so are the spans showing
                         them. What this component owns is the gestures. -->
                    <!-- text-lg: this is the surface being dictated INTO, read
                         at arm's length while speaking rather than leaned over,
                         so it runs a size above the card's other type. -->
                    <!-- The height is WHOLE LINES. max-h-40 against a relaxed
                         line-height came to five and a half, so the box ended
                         mid-glyph and the half was the newest line, the one
                         being spoken. 1.75rem lines, six of them. -->
                    <div class="flex-1 min-w-0 min-h-[3.5rem] max-h-[10.5rem] overflow-y-auto text-lg leading-[1.75rem] px-1"
                         @scroll="dictPaint()">
                      <div class="whitespace-pre-wrap" x-ref="dictBody"
                           x-init="dictBind($el)" @contextmenu.prevent></div>
                      <div x-show="!dictText && !dictInterim" class="opacity-40 italic">Listening…</div>
                    </div>
                    <div class="flex flex-col gap-1 w-12 shrink-0">
                      <!-- The stitch key carries a glyph where the others
                           carry their own mark, so the face is two children
                           rather than an x-text: the button that writes a full
                           stop is the button that takes one back, and it tints
                           because it appeared under a thumb aimed at something
                           else. -->
                      <template x-for="(m, i) in dictMarks" :key="i">
                        <button @pointerdown.prevent="dictMark(m)"
                                class="btn btn-sm h-10 min-h-0 px-0 text-xl font-semibold"
                                :class="m === 'stitch' ? 'btn-warning' : ''"
                                :data-title-tip="m === 'stitch' ? 'Undo the sentence break the pause invented: the full stop goes and the capital comes down'
                                        : m === '¶' ? 'New paragraph' : 'Insert ' + m">
                          <i x-show="m === 'stitch'" class="ph ph-arrows-in-line-horizontal"></i>
                          <span x-show="m !== 'stitch'" x-text="m"></span>
                        </button>
                      </template>
                      <!-- Sticky in fact, momentary in feel: a shifted mark
                           drops it the way a phone keyboard does, since the
                           held case is the one asked for by tapping again. -->
                      <!-- While a selection is live this key drops it, which
                           is the way back to the marks: the pad and the
                           selection are one state, so one key ends both rather
                           than leaving a mode with no exit. -->
                      <button @pointerdown.prevent="dictSel ? dictDrop() : (dictShift = !dictShift)"
                              class="btn btn-sm h-8 min-h-0 px-0 font-mono text-sm"
                              :class="dictSel ? 'btn-info btn-outline' : (dictShift ? 'btn-warning' : '')"
                              :data-title-tip="dictSel ? 'Drop the selection' : 'The other three marks'"
                              x-text="dictSel ? '✕' : (dictShift ? 'abc' : '·!¶')"></button>
                      <!-- Backspace joins the pad rather than the bottom row.
                           It is tapped AS YOU GO, at the same rhythm as the
                           marks and by the same thumb, so a row away made the
                           one control reached for mid-sentence the only one to
                           look for. Styled apart, not alike: it is the only key
                           here that destroys rather than inserts. -->
                      <button @pointerdown.prevent="dictBack()"
                              class="btn btn-sm btn-outline btn-error h-10 min-h-0 px-0"
                              data-title-tip="Delete the last word">
                        <i class="ph ph-backspace text-xl"></i>
                      </button>
                    </div>
                  </div>
                  <!-- The keyboard half. Same textarea the annotator's pencil
                       opens, and the same rule: what is typed here is the truth
                       on the way out, so dictation resumes from it. -->
                  <textarea x-show="dictEdit" x-cloak x-ref="dictTa" x-model="dictDraft"
                            rows="3" class="textarea textarea-bordered w-full text-lg leading-relaxed"
                            placeholder="Type the note"></textarea>
                  <!-- flex-wrap, because the row is one control wider in edit
                       mode now that the mic holds its slot, and the sidebar is
                       narrow. Without it Stage was clipped off the right edge
                       rather than moving to a second line. -->
                  <div class="flex flex-wrap items-center gap-2">
                    <!-- In edit mode the mic STAYS and goes dim rather than
                         vanishing. Hiding it collapsed the row and slid the
                         Done button into its place, which is half of why that
                         button read as a live microphone. A dimmed mic holds
                         the slot and says the plain thing: dictation is off. -->
                    <button @click="dictToggle()" :disabled="dictEdit"
                            class="btn btn-square h-11 min-h-0 w-11"
                            :class="dictEdit ? 'btn-ghost opacity-40' : (dictOn ? 'btn-error' : 'btn-ghost')"
                            :data-title-tip="dictEdit ? 'Dictation is paused while you type'
                                             : (dictOn ? 'Recording. Tap to stop.' : 'Resume')">
                      <i class="ph ph-microphone text-2xl"></i>
                    </button>

                    <!-- The pencil is a MODE SWITCH, not a one-way door, which
                         is the annotator's rule: dictation is the default and
                         typing is the other half of one toggle. In edit mode it
                         grows the word DONE and wears a CHECK, green, matching
                         the pin cluster's confirm key. NOT A MICROPHONE and not
                         an amber fill: with the real mic button dimmed beside
                         it, those signals stack into "recording" while the
                         keyboard is open and nothing is being heard. -->
                    <button @click="dictEdit ? dictEditClose() : dictEditOpen()"
                            class="btn h-11 min-h-0 gap-1.5"
                            :class="dictEdit ? 'btn-success btn-outline px-3' : 'btn-ghost btn-square w-11'"
                            :data-title-tip="dictEdit ? 'Done: back to dictation' : 'Type instead (opens the keyboard)'">
                      <i class="ph text-2xl" :class="dictEdit ? 'ph-check' : 'ph-pencil-simple'"></i>
                      <span x-show="dictEdit" class="text-base">Done</span>
                    </button>
                    <!-- The pause record made visible. The kit knows where the
                         silences were, so the breaks are read off the dictation
                         rather than guessed at; the toggle is here because it
                         is a proposal and the reader is the one accepting it. -->
                    <label class="flex items-center gap-1.5 text-base"
                           :class="!dictBreakable ? 'opacity-40' : (dictBreaks ? 'cursor-pointer' : 'opacity-60 cursor-pointer')"
                           :data-title-tip="dictBreakable ? 'Break into paragraphs where you paused longest'
                                   : 'Needs the pause record, which typing replaces'">
                      <input type="checkbox" x-model="dictBreaks" :disabled="!dictBreakable"
                             class="checkbox checkbox-sm">
                      <span>Breaks</span>
                    </label>
                    <div class="grow"></div>
                    <button @click="dictStage()"
                            :disabled="!dictText && !dictInterim && !dictDraft.trim()"
                            class="btn btn-primary h-11 min-h-0 gap-1.5 px-4 text-base">
                      <i class="ph ph-check text-xl"></i>Stage
                    </button>
                  </div>
                  <div x-show="dictErr" class="text-base text-error" x-text="dictErr"></div>
                </div>`,
  }),
  members() {
    return {
      // `dictText` and `dictInterim` are mirrors kits/dictate.js writes; the buffer
      // itself lives in its handle, `_dict`, never here.
      dictOn: false,
      dictText: '',
      dictInterim: '',
      dictBreaks: true,
      dictErr: '',
      dictEdit: false,     // keyboard mode; dictDraft is the textarea's value
      dictDraft: '',
      dictShift: false,    // the pad's second set
      dictArmed: null,     // 'start' | 'end' while a selection handle is armed
      // The pad's face turns on where the RANGE is, and the range lives in the
      // kit rather than in this component, so nothing reactive changes when the
      // caret moves: `dictText` is assigned the same string and a reactive set
      // to an equal value notifies nobody. This counter is what a binding
      // depends on instead. Bumped in dictPaint(), which every gesture already
      // ends with, so the beat and the paint cannot fall out of step.
      dictBeat: 0,
      _dict: null,
      _dictHost: null,
      _dictStyled: false,
      _dictResume: false,  // was the engine live when the keyboard opened?

      // ── Dictation ─────────────────────────────────────────────────────────
      // The stage's third intake, and the second caller of kits/dictate.js.
      // Attach and Paste both move material that already exists somewhere; this
      // one makes a file out of something that exists nowhere, which is the
      // case the stage's local-item and gz-carried link were built for.
      //
      // The component holds no buffer. `dictText` is a mirror the kit writes
      // through onText, so there is one answer to "what has been said" and this
      // is a view of it. Everything it can do is a call into the handle.
      async dictStart() {
        this.dictErr = '';
        try {
          if (!window.Dictate && window.gh?.load) await window.gh.load('kits/dictate.js');
          if (!window.Dictate) throw new Error('dictate kit unavailable');
          this._dict = window.Dictate.create({
            onText: (t) => { this.dictText = t; this.dictPaint(); },
            onInterim: (t) => { this.dictInterim = t; this.dictPaint(); },
            onState: () => { this.dictOn = !!(this._dict && this._dict.listening); },
            onError: (m) => { this.dictErr = m; },
          });
          this.dictText = ''; this.dictInterim = ''; this.dictArmed = null;
          this.dictOpen = true;
          this.dictPaint();
          this._dict.start();
        } catch (e) {
          Alpine.store('toast')('warning', 'Dictate: ' + (e?.message || e), 'alert-error', 5000);
        }
      },
      dictToggle() { this._dict && this._dict.toggle(); },

      // ── The painted surface and its gestures ─────────────────────────────
      // The same three the annotator's composer has, and deliberately no drag
      // among them: a LONG PRESS selects the word under the finger (or drops a
      // caret, on whitespace), tapping a HANDLE arms it, and the next tap in
      // the text places the armed edge there. Dragging a handle puts the finger
      // over the words being aimed at, which is the problem every platform then
      // patches with a floating magnifier; not dragging means nothing to
      // magnify. The card carries data-no-swipe so the app's pager keeps out.
      // The painted span is the host; the SCROLL BOX around it is where the
      // listeners go. A span shrink-wraps to its text, so the blank canvas
      // under the last line belongs to the box, and a tap there reaches no
      // handler at all while every tap on words works.
      dictBind(host) {
        this._dictHost = host;
        const surface = host.parentElement || host;
        let timer = null, x = 0, y = 0, long = false, lastTap = 0, taps = 0;
        const clear = () => { if (timer) { clearTimeout(timer); timer = null; } };
        // A tap on the canvas means: back to the end, start appending. Drops
        // the selection, disarms, and puts the caret past the last character,
        // which in this buffer is the same state as having no range at all.
        const toEnd = () => {
          this._dict.caretAt(this._dict.text.length);
          this.dictArmed = null;
          this.dictPaint();
        };
        const at = (cx, cy) => {
          const d = host.ownerDocument;
          const r = d.caretRangeFromPoint ? d.caretRangeFromPoint(cx, cy) : null;
          const p = !r && d.caretPositionFromPoint ? d.caretPositionFromPoint(cx, cy) : null;
          const node = r ? r.startContainer : p ? p.offsetNode : null;
          const off = r ? r.startOffset : p ? p.offset : 0;
          return node && window.Dictate ? window.Dictate.offsetAt(host, node, off) : null;
        };
        surface.addEventListener('pointerdown', (e) => {
          if (this.dictEdit || !this._dict) return;
          x = e.clientX; y = e.clientY; long = false;
          clear();
          timer = setTimeout(() => {
            timer = null; long = true;
            // A long press that misses the text leaves everything alone: a tap
            // is a commit, a held press over blank canvas is an aim that
            // missed, and it should not collapse the selection being refined.
            if (!window.Dictate.hitsText(host, x, y)) return;
            const i = at(x, y);
            if (i == null) return;
            this._dict.selectWordAt(i);
            this.dictArmed = null;
            this.dictPaint();
          }, 450);
        });
        surface.addEventListener('pointermove', (e) => {
          if (timer && (Math.abs(e.clientX - x) > 10 || Math.abs(e.clientY - y) > 10)) clear();
        });
        surface.addEventListener('pointercancel', clear);
        // The pointerUP is heard on the LAYER, not on the scroll box. A double
        // tap paints a handle at the point that was tapped, so the third tap
        // of a triple lands on the pin, and a pin is not inside the box: the
        // run was broken by furniture the run itself had just put there.
        // Everything else in the layer (the pad, the bottom row) ends the run
        // and is handled by its own listener.
        (this.$refs.dictLayer || surface).addEventListener('pointerup', (e) => {
          clear();
          if (this.dictEdit || !this._dict || long) return;
          const target = e.target;
          const pin = target?.closest?.('[data-edge],[data-d="nudge"]');
          if (!pin && !surface.contains(target)) { taps = 0; return; }
          // The canvas wins before the count, so a tap past the text always
          // means the end even when it lands third in a quick run.
          if (!pin && !window.Dictate.hitsText(host, e.clientX, e.clientY)) { taps = 0; toEnd(); return; }
          // Taps in a run, counted rather than paired. A DOUBLE takes the word
          // (the same as a long press, faster when the target is in view); a
          // TRIPLE takes the whole buffer, the selection wanted most often
          // after a bad stretch and the one with no other gesture. Counted
          // before the point is resolved, since select-all does not need one,
          // and it overrides the pin the second tap just painted there.
          const t = Date.now();
          taps = (t - lastTap) < 300 ? taps + 1 : 1;
          lastTap = t;
          if (taps >= 3) {
            this._dict.select(0, this._dict.text.length);
            this.dictArmed = null; this.dictPaint(); return;
          }
          if (pin) return;                // pointerdown already armed or stepped it
          // The run survives a null offset: hitsText already said the point is
          // on text, so a caret-from-point answering nothing is an anomaly,
          // not a gesture, and resetting would swallow a triple's third tap.
          const i = at(e.clientX, e.clientY);
          if (i == null) { toEnd(); return; }
          if (taps === 2) { this._dict.selectWordAt(i); this.dictArmed = null; this.dictPaint(); return; }
          if (this.dictArmed) this._dict.moveEdge(this.dictArmed, i);
          else if (this._dict.range) { this._dict.caretAt(i); this.dictArmed = null; }
          else return;                    // a single tap on plain text with nothing live waits
          this.dictPaint();
        });
      },
      // A tap anywhere in the layer: on a handle it arms, on an arrow it
      // steps. Delegated because the painter rebuilds both on every repaint.
      dictLayerTap(e) {
        const t = e.target;
        const dir = t?.getAttribute?.('data-nudge');
        if (dir && this._dict && this.dictArmed) {
          e.preventDefault(); e.stopPropagation();
          this._dict.nudge(this.dictArmed, +dir); this.dictPaint(); return;
        }
        // Confirm: the edge is where it should be. Disarms and keeps the
        // selection, which is what tapping the pinhead again does, said with
        // a word instead of a reach back into the text.
        if (t?.getAttribute?.('data-disarm')) {
          e.preventDefault(); e.stopPropagation();
          this.dictArmed = null; this.dictPaint(); return;
        }
        const edge = t?.closest?.('[data-edge]');
        if (edge) {
          e.preventDefault(); e.stopPropagation();
          const which = edge.getAttribute('data-edge');
          this.dictArmed = this.dictArmed === which ? null : which;
          this.dictPaint();
        }
      },
      dictPaint() {
        this.dictBeat++;
        if (!this._dictHost || !window.Dictate?.paint) return;
        // Applied here rather than at bind time, because x-init runs at
        // component mount and the kit is fetched on the first tap: at bind
        // there was no Dictate to ask. Once, and to the style ATTRIBUTE, since
        // -webkit-touch-callout is not a CSSOM property and an assignment
        // through .style is dropped by anything validating.
        if (!this._dictStyled) {
          this._dictStyled = true;
          this._dictHost.setAttribute('style',
            (this._dictHost.getAttribute('style') || '') + window.Dictate.SUPPRESS);
        }
        window.Dictate.paint(this._dictHost, {
          text: this.dictText, interim: this.dictInterim,
          range: this._dict ? this._dict.range : null, armed: this.dictArmed,
          overlay: this.$refs.dictLayer,     // outside the scroll box, so nothing clips
        });
      },
      dictNudge(delta) {
        if (!this._dict || !this.dictArmed) return;
        this._dict.nudge(this.dictArmed, delta);
        this.dictPaint();
      },
      dictDrop() {
        if (!this._dict) return;
        this._dict.clearRange();
        this.dictArmed = null;
        this.dictPaint();
      },

      // The pad's three keys. `.` `,` `?` carry ordinary prose; `;` `!` `¶`
      // are reached for deliberately and can afford the shift's second tap.
      // With a SELECTION live the pad has a better job than inserting marks:
      // fixing the casing the recognizer got wrong, which is the correction a
      // selection is most often made for. Same three keys, no new control.
      // And a fourth face, one key rather than three. A pause the reader did
      // not mean as an ending writes a full stop and the engine capitalizes
      // behind it; drop a CARET in that gap and the top key becomes the key
      // that closes it, since a full stop cannot be wanted where one is
      // already sitting. `,` and `?` stay put, because the aim here is the
      // caret rather than a word and the pad must not rearrange under a thumb.
      // Same swap as the annotator's card (kits/annotate.js), same kit verb.
      get dictSel() { this.dictBeat; return !!(this._dict && this._dict.hasSelection); },
      // A CARET IN THE GAP, AND ONLY THAT. kits/dictate.js `stitchAim` also
      // answers 'back' (no caret aim, so the newest break in the buffer), which
      // is true of almost any buffer holding two sentences: a cell borrowed for
      // it would never hand the full stop back. With a caret in the gap the
      // cell is free, since a full stop cannot be wanted where one already
      // sits. So the reach, and the step-back key that walks to an older break,
      // are pages/dictate.html's, whose keys lie across the page where a
      // seventh cell fits and this three-cell column has no room for a fourth.
      get dictStitch() { this.dictBeat; return (this._dict && this._dict.stitchAim) === 'caret'; },
      get dictMarks() {
        if (this.dictSel) return ['AB', 'ab', 'Ab'];
        if (this.dictShift) return [';', '!', '¶'];
        return [this.dictStitch ? 'stitch' : '.', ',', '?'];
      },

      // Keyboard mode, the annotator's pencil in Alpine. Two rules carry it and
      // both are the kit's, not this component's. Opening STOPS the engine,
      // since dictating into a focused textarea is two writers on one buffer.
      // Closing hands the typed text back through the kit's setter, which is
      // what clears the provisional period and the pause record: the reader
      // rewrote it, so neither derived thing describes this text any more.
      dictEditOpen() {
        if (!this._dict) return;
        // Flush BEFORE stopping. The phrase still on screen is part of what is
        // being edited, and stop() runs the engine's end handler, which clears
        // the interim: the other order opens the keyboard on a draft missing
        // the sentence the reader was looking at when they reached for it.
        this._dict.flush();
        // Remember whether the engine was actually running. Starting it
        // unconditionally on close, on the reading that "dictation is the
        // default mode", hands a reader who had stopped listening, tapped the
        // pencil and tapped Done a live microphone they never asked for.
        // Resume what was interrupted, nothing more.
        this._dictResume = this.dictOn;
        this._dict.stop();
        this.dictDraft = this._dict.text;
        this.dictEdit = true;
        this.$nextTick(() => this.$refs.dictTa && this.$refs.dictTa.focus());
      },
      dictEditClose() {
        if (!this._dict) return;
        this._dict.text = this.dictDraft;
        this.dictEdit = false;
        // Resume only if the keyboard interrupted a live engine. Coming back
        // to where you were is worth not charging for; being switched on is
        // not. The annotator's closeEditor does the same.
        if (this._dictResume && this._dict.available()) this._dict.start();
        this._dictResume = false;
      },
      dictMark(m) {
        if (!this._dict) return;
        if (m === 'stitch') { this._dict.stitch(); this.dictPaint(); return; }
        const cased = { AB: 'upper', ab: 'lower', Ab: 'title' }[m];
        if (cased && this.dictSel) { this._dict.recase(cased); this.dictPaint(); return; }
        this._dict.punct(m);
        this.dictShift = false;
      },
      dictBack() { this._dict && this._dict.backWord(); },
      // Cancel discards. The buffer is one utterance old at most and staging is
      // one tap away, so a confirm here would cost more than the mistake.
      dictCancel() {
        if (this._dict) { this._dict.stop(); this._dict = null; }
        this.dictOpen = false; this.dictOn = false;
        this.dictText = ''; this.dictInterim = ''; this.dictErr = '';
        this.dictEdit = false; this.dictDraft = '';
        this.dictArmed = null; this._dictResume = false;
        this.dictPaint();
      },

      // Whether the pause record can still say anything. An edit through the
      // kit's setter clears it, so paragraphs() would return the buffer
      // untouched and the toggle would be a control that does nothing without
      // saying so. Reads dictText so Alpine re-evaluates as the buffer moves.
      get dictBreakable() {
        // No the moment the keyboard OPENS, not only once it closes. Staging
        // from edit mode writes the draft through the same setter that clears
        // the record, so a toggle still reading as live there is a control
        // that will quietly do nothing.
        if (this.dictEdit) return false;
        return !!this.dictText && !!(this._dict && this._dict.segments.length);
      },
      // Flush first, so the phrase still on screen when Stage was tapped is in
      // the file. Then the paragraph proposal, read off the pauses rather than
      // inferred from the words, and only where the reader asked for it.
      dictStage() {
        if (!this._dict) return;
        // In keyboard mode the textarea is the truth; otherwise the phrase
        // still on screen is committed. Either way the kit holds the answer
        // before it is read, so there is one buffer and not two.
        if (this.dictEdit) this._dict.text = this.dictDraft;
        else this._dict.flush();
        const text = this.dictBreaks ? this._dict.paragraphs() : this._dict.text;
        if (!text.trim()) return this.dictCancel();
        const before = this.items.length;
        this.onDropped({ text, size: text.length });
        this.dictCancel();
        const name = this.items[this.items.length - 1]?.name || 'the dictation';
        Alpine.store('toast')('success',
          this.items.length > before ? 'Staged ' + name : 'Staged the dictation', '', 3000);
      },
    };
  },
};
