// lineup.js — the LINEUP, a choice form (docs/forms/README.md): one page drawn
// several ways under a strip of option pills, so the reader compares working
// versions and picks one. A page declares its options and gets the strip, the
// mark, the menu, `#v=<key>` in its address, and the look panel as its notes.
//
//   Lineup.mount({ options: [{ key, name, say }], at?, notes? })  → handle
//     options  key: a short id for #v= ('a', 'columns'); name: the pill's
//              words; say: the one-line description the menu and the look
//              panel show. A `mark` (one to three characters) is optional and
//              defaults to A, B, C… in order.
//     at       an element or selector the strip goes into; default: the top
//              of <body>.
//     notes    false to leave the look panel alone; default: one folded note
//              step per option, kept in step with the pills.
//   handle.key, handle.option, handle.choose(key), handle.el
//   Lineup.MARK   the mark's SVG, as markup
//
// The page draws each option itself and either marks its regions
// `data-lineup-option="<key>"` (the kit sets `hidden` on every region whose key
// is not chosen, several keys separated by spaces), or listens for the
// `lineup:change` event on window, `{ key, i, option }`, which also fires once
// at mount. Framework-free and DOM-only, like title-tip.js and swipe-deck.js;
// a page that wants Alpine state binds `@lineup:change.window`.
//
// The word: "lineup" names this form alone (lineup-form-r7993a, question 1).
// Runs that took the same assignments, in pages/inspection.html, have shared
// assignments.
//
// With look.js loaded and no walkthrough in the address, the kit starts the
// panel folded, one step per option with the option's mark in place of a
// number, and follows `look:step` both ways (look.js's header, "A page may
// drive a walkthrough as its own chooser"). A walkthrough that arrived by link
// keeps the panel, so a look link through this page still runs.
(() => {
  // Fanned prints: three photographs, the front one showing a hill under the
  // sun. Drawn to docs/favicons' drawn-mark rules; the file is
  // docs/favicons/lineup.svg, and this copy draws the same paths.
  const MARK = `<svg viewBox="1.5 1.75 29 29" class="size-5" fill="currentColor" aria-hidden="true">
<desc>Three photographs fanned behind one another, the front one showing a hill under the sun</desc>
<mask id="lineup-front-gap"><rect width="32" height="32" fill="#fff"/><rect x="8.5" y="6.5" width="15" height="18" rx="2.2" fill="#000"/></mask>
<g mask="url(#lineup-front-gap)" opacity=".55"><rect x="11" y="9" width="10" height="13" rx="1.3" transform="rotate(-32 16 27)"/><rect x="11" y="9" width="10" height="13" rx="1.3" transform="rotate(32 16 27)"/></g>
<path fill-rule="evenodd" d="M12.3 9h7.4a1.3 1.3 0 0 1 1.3 1.3v10.4a1.3 1.3 0 0 1-1.3 1.3h-7.4a1.3 1.3 0 0 1-1.3-1.3V10.3A1.3 1.3 0 0 1 12.3 9Zm.2 1.5v10h7v-10Z"/>
<path d="M12.5 20.5V18l2.31-3.3 1.82 2.4 1.26-1.5 1.61 2.2v2.7Z"/><circle cx="17.4" cy="13.1" r=".98"/></svg>`;

  const PILL_ON = 'border-warning bg-warning/40 font-semibold';
  const PILL_OFF = 'border-base-300 bg-base-100 text-base-content/70 hover:text-base-content';
  const cls = (el, s, on) => s.split(' ').forEach(c => el.classList.toggle(c, on));
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
  };

  // The key the address names, and writing it back beside whatever else the
  // fragment carries (a look link's `look=` and `stop=`, a page's own keys),
  // without a history entry. Both through kits/url-params.js, which a page
  // loads before this kit.
  const asked = () => (window.UrlParams.get('v') || '').toLowerCase();
  const writeKey = key => {
    const hash = window.UrlParams.withKey(location.hash || '#', 'v', key);
    if (hash !== location.hash) history.replaceState(history.state, '', location.pathname + location.search + hash);
  };

  function normalize(options) {
    if (!Array.isArray(options) || !options.length) throw new Error('Lineup.mount: options must be a non-empty array');
    return options.map((o, i) => {
      const key = String(o.key ?? '').trim();
      if (!key) throw new Error(`Lineup.mount: option ${i} has no key`);
      return { key, name: String(o.name ?? key), say: String(o.say ?? ''), mark: String(o.mark ?? String.fromCharCode(65 + i)).slice(0, 3) };
    });
  }

  function mount(cfg = {}) {
    const options = normalize(cfg.options);
    const at = typeof cfg.at === 'string' ? document.querySelector(cfg.at) : cfg.at;
    const named = () => { const k = asked(); return options.findIndex(o => o.key.toLowerCase() === k); };
    let i = Math.max(0, named());
    let ownPanel = false;

    // ── The strip: the mark (opens the menu), then one pill per option ──
    const strip = make('div', 'lineup-strip relative flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-warning/40 bg-warning/10 px-2 py-1.5 text-sm');
    strip.setAttribute('role', 'toolbar');
    strip.setAttribute('aria-label', 'Options in this lineup');
    const markBtn = make('button', 'shrink-0 rounded-md p-1 text-warning-content/80 hover:bg-warning/30');
    markBtn.type = 'button';
    markBtn.setAttribute('aria-label', 'The options');
    markBtn.setAttribute('aria-haspopup', 'menu');
    markBtn.setAttribute('aria-expanded', 'false');
    markBtn.innerHTML = MARK;
    strip.append(markBtn);

    const pills = options.map((o, j) => {
      const b = make('button', 'shrink-0 rounded-full border px-2.5 py-0.5 transition-colors', o.mark + ' · ' + o.name);
      b.type = 'button';
      b.dataset.lineupPill = o.key;
      b.addEventListener('click', () => choose(j));
      strip.append(b);
      return b;
    });

    // ── The menu: every option with its letter and description ──
    // Fixed, so the strip's sideways scroll on a phone does not clip it, and
    // placed at the mark, by kits/panel-tip.js where the page has it.
    const menu = make('div', 'fixed z-30 w-[min(24rem,calc(100vw-1rem))] rounded-lg border border-base-300 bg-base-100 py-1 shadow-lg');
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    const rows = options.map((o, j) => {
      const r = make('button', 'flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-base-200');
      r.type = 'button';
      r.setAttribute('role', 'menuitemradio');
      const badge = make('span', 'flex size-6 shrink-0 items-center justify-center rounded-full bg-warning text-sm font-bold text-warning-content', o.mark);
      const text = make('span', 'text-base');
      text.append(make('span', 'font-semibold', o.name));
      if (o.say) text.append(document.createTextNode(': ' + o.say));
      r.append(badge, text);
      r.addEventListener('click', () => { choose(j); open(false); });
      menu.append(r);
      return r;
    });
    const open = on => {
      menu.hidden = !on;
      if (on && window.PanelTip?.put) window.PanelTip.put(markBtn, menu);
      else if (on) {
        const box = markBtn.getBoundingClientRect();
        menu.style.top = box.bottom + 4 + 'px';
        menu.style.left = Math.max(8, box.left) + 'px';
      }
      markBtn.setAttribute('aria-expanded', String(on));
    };
    markBtn.addEventListener('click', e => { e.stopPropagation(); open(menu.hidden); });
    document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target)) open(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { open(false); markBtn.focus(); } });
    addEventListener('scroll', () => open(false), { passive: true });
    strip.append(menu);

    if (at) at.prepend(strip); else document.body.prepend(strip);

    // ── Drawing the choice ──
    function draw() {
      const o = options[i];
      pills.forEach((b, j) => { cls(b, PILL_ON, j === i); cls(b, PILL_OFF, j !== i); b.setAttribute('aria-pressed', String(j === i)); });
      rows.forEach((r, j) => { r.classList.toggle('bg-warning/25', j === i); r.setAttribute('aria-checked', String(j === i)); });
      document.querySelectorAll('[data-lineup-option]').forEach(el => {
        el.hidden = !el.dataset.lineupOption.split(/\s+/).includes(o.key);
      });
      document.documentElement.dataset.lineup = o.key;
      writeKey(o.key);
      dispatchEvent(new CustomEvent('lineup:change', { detail: { key: o.key, i, option: o } }));
    }
    function choose(k) {
      const j = typeof k === 'number' ? k : options.findIndex(o => o.key === k);
      if (j < 0 || j >= options.length || j === i) return;
      i = j;
      draw();
      if (ownPanel) window.Look?.go?.(i);
    }

    // ── Notes: the look panel, one step per option ──
    if (cfg.notes !== false && window.Look && !window.Look.fromHash?.()) {
      addEventListener('look:step', e => { const j = e.detail?.i; if (ownPanel && Number.isInteger(j) && j !== i && j < options.length) { i = j; draw(); } });
      ownPanel = window.Look.start(options.map(o => ({ say: `${o.mark} · ${o.name}${o.say ? ': ' + o.say : ''}`, mark: o.mark })), { folded: true, from: i }) !== false;
    }

    // A link to another option of the page already open, or Back.
    addEventListener('hashchange', () => { const j = named(); if (j >= 0) choose(j); });

    draw();
    return {
      get key() { return options[i].key; },
      get option() { return options[i]; },
      choose,
      el: strip,
    };
  }

  window.Lineup = { mount, MARK };
})();
