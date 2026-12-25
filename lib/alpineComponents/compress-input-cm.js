document.addEventListener('alpine:init', function() {
  Alpine.data('compressInputCm', function(opts) {
    opts = opts || {};
    const ns = opts.path || 'compress-helper';
    const PATH_INPUT = ns + '.input';
    const PATH_SEL   = ns + '.sel';

    // The badge's help is a title-tip (kits/title-tip.js), bound so it follows
    // the detected kind: html.tip, the hover tooltip it once used, was removed
    // from vanilla-bundle.js.
    const typeBadge =
      `<span :data-title-tip-lead="'Detected: ' + inputType" :data-title-tip="typeHelp()">` +
      `<span class="badge badge-sm badge-neutral" x-text="inputType"></span></span>`;

    const note = (e, why) => window.__note?.(e, { where: 'alpineComponents/compress-input-cm.js', why });

    return {
      description: 'CodeMirror input panel for the compression helper with selection chunks',

      template: `
        <div class="absolute inset-0 flex flex-col">
          <div class="flex flex-wrap items-center gap-2 mb-2 flex-none">
            <b>Input</b>
            ${typeBadge}
            <div class="flex-1"></div>
            <button class="btn btn-xs" :class="sel ? 'btn-primary' : 'btn-ghost opacity-50'"
              x-text="sel ? 'Selection ('+sel.start+'-'+sel.end+')' : 'Selection'"></button>
            <template x-for="c in chunks">
              <button @click="selectChunk(c)" class="btn btn-xs"
                :class="sel && sel.start===c.start && sel.end===c.end ? 'btn-primary' : 'btn-ghost'"
                x-text="c.label ? (c.alg==='brotli'?'BR64':'GZ64')+'(\\''+c.label+'\\')' : (c.alg==='brotli'?'BR64':'GZ64')+'('+c.start+'-'+c.end+')'"></button>
            </template>
            <button @click="clearSelection" class="btn btn-xs btn-ghost" :class="!sel && 'opacity-50'">Clear</button>
            <button @click="isWrapped=!isWrapped" class="btn btn-xs btn-ghost" data-title-tip="Toggle wrap">
              <i :class="isWrapped ? 'ph ph-text-aa' : 'ph ph-text-t'"></i>
            </button>
          </div>
          <div x-ref="editor"
            class="flex-1 min-h-0 w-full text-xs rounded-box border border-base-300 overflow-hidden bg-base-100
                   [&_.cm-editor]:h-full [&_.cm-editor]:outline-none
                   [&_.cm-scroller]:overflow-auto [&_.cm-scroller]:font-mono
                   [&_.cm-gutters]:bg-base-200/30 [&_.cm-gutters]:border-none"></div>
        </div>`,

      input: '',
      sel: null,
      chunks: [],
      isWrapped: true,
      inputType: 'Text/HTML',
      inputKind: 'text',
      inputDetails: null,

      // The badge's title-tip: every kind, the detected one marked, and a data
      // URL's details when there are some.
      typeHelp() {
        const kinds = [['compressed', 'Compressed: BR64: / GZ64: prefix'], ['dataUrl', 'Data URL: data: scheme'],
          ['js', 'JavaScript: parses as JS'], ['text', 'Text/HTML: fallback']];
        const out = kinds.map(([k, t]) => (k === this.inputKind ? '▸ ' : '• ') + t);
        const d = this.inputKind === 'dataUrl' && this.inputDetails;
        if (d) out.push('', `Media: ${d.mediaType}`, `Encoding: ${d.encoding}`, `Body size: ${d.bodySize} bytes`,
          ...(d.seed ? [`Seed: ${d.seed.alg}`] : []));
        return out.join('\n');
      },

      cm: null,
      view: null,
      _currentLang: null,

      init() {
        this.$root.__compressInput = this;
        this.$el.innerHTML = this.template;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });

        (async () => {
          const { messaging, persistence, compression } = window;

          const v = await persistence.load(PATH_INPUT).catch(e => note(e, 'the kept text could not be read, so the box starts empty'));
          if (v) {
            if ('input' in v) this.input = v.input;
            if ('isWrapped' in v) this.isWrapped = v.isWrapped;
          }

          await new Promise(r => this.$nextTick(r));
          await this.mountEditor().catch(e => {
            note(e, 'the editor did not load');
            this.$refs.editor.textContent = 'The editor did not load: ' + e.message;
          });

          const read = () => {
            this.chunks = compression.text.findCompressedChunks(this.input);
            this.detectType();
            messaging.publish(PATH_INPUT, 'change', this.input);
          };
          this.$watch('input', () => { read(); this.saveInput(); });
          this.$watch('isWrapped', () => {
            this.applyWrap();
            this.saveInput();
          });
          read();
        })();
      },

      async mountEditor() {
        if (!window.cm6) {
          console.error('compressInputCm: window.cm6 is missing — gh.load("kits/cm6.js") before this component');
          return;
        }

        this.cm = await cm6.create(this.$refs.editor, {
          value: this.input,
          language: 'plain',
          wrap: this.isWrapped,
          setup: 'basic',
          onChange: (text) => { this.input = text; },
          onSelection: (sel) => {
            if (!sel && !this.sel) return;   // the cursor moved and nothing was selected
            this.sel = sel;
            this.detectType();
            window.messaging.publish(PATH_SEL, 'change', this.sel);
          }
        });
        this.view = this.cm.view;
      },

      applyWrap() {
        this.cm?.setWrap(this.isWrapped);
      },

      applyLanguage(kind) {
        if (!this.cm || this._currentLang === kind) return;
        this._currentLang = kind;
        this.cm.setLanguage(kind === 'js' ? 'js' : kind === 'html' ? 'html' : 'plain');
      },

      async saveInput() {
        await window.persistence.save(PATH_INPUT, { input: this.input, isWrapped: this.isWrapped });
      },

      async detectType() {
        const { compression } = window;
        const text = () => this.sel?.text || this.input;
        const effective = text();
        const trimmed = effective.trim();

        if (compression.text.detectCompressionType(trimmed)) {
          this.inputKind = 'compressed';
          this.applyLanguage('plain');
        } else if (trimmed.startsWith('data:')) {
          this.inputKind = 'dataUrl';
          this.applyLanguage('plain');
        } else {
          const js = await compression.acorn.isJS(effective);
          if (effective !== text()) return;   // changed meanwhile, and asked again for
          this.inputKind = js ? 'js' : 'text';
          this.applyLanguage(js ? 'js' : 'html');
        }

        this.inspect();
      },

      // Cheap, per-keystroke wrapper sniff for the badge. Mirrors the layer
      // taxonomy of compression.text.assess but does no decompression — assess
      // runs in the output pane where the cost is paid once per process().
      inspect() {
        const { compression } = window;
        const effective = this.sel?.text || this.input;
        const trimmed = effective.trim();

        if (this.inputKind === 'compressed') {
          const det = compression.text.detectCompressionType(trimmed);
          this.inputDetails = det;
          this.inputType = `Compressed (${det.alg === 'brotli' ? 'Brotli' : 'Gzip'})`;
        } else if (this.inputKind === 'dataUrl') {
          const parsed = compression.text.fromDataUrl(trimmed);
          if (parsed) {
            const header = trimmed.slice(5, trimmed.indexOf(','));
            const encoding = header.split(';').includes('base64') ? 'base64' : 'urlencoded';
            const seed = parsed.seed ? compression.text.detectCompressionType(parsed.seed) : null;
            this.inputDetails = {
              mediaType: parsed.mediaType,
              encoding,
              params: parsed.params,
              bodySize: parsed.body.length,
              seed,
            };
            const bits = [parsed.mediaType];
            if (seed) bits.push(`+${seed.alg} seed`);
            this.inputType = `Data URL (${bits.join(', ')})`;
          } else {
            this.inputDetails = null;
            this.inputType = 'Data URL (invalid)';
          }
        } else if (this.inputKind === 'js') {
          this.inputDetails = null;
          this.inputType = 'JavaScript';
        } else {
          this.inputDetails = null;
          this.inputType = 'Text/HTML';
        }

      },

      selectChunk(c) {
        if (!this.view) return;
        this.view.focus();
        this.view.dispatch({
          selection: { anchor: c.start, head: c.end },
          scrollIntoView: true
        });
      },

      clearSelection() {
        if (!this.view) return;
        const pos = this.view.state.selection.main.from;
        this.view.dispatch({ selection: { anchor: pos, head: pos } });
      }
    };
  });
});
