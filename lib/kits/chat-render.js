// chat-render.js: chat transcript renderer: markdown in, readable
// conversation out, with fenced code blocks promoted to live artifacts.
//
// Assistant output is markdown, because it is. A user turn is not: it is
// whatever someone typed or pasted into a chat box, so it renders as plain
// text, truncated with an expander (see "raw turns" below). Pass
// `raw: true|false` to override the split for a turn.
//
// Sibling to vanilla-demo.js: a framework-free, DOM-rendering module loaded
// via gh.load. openTranscript needs swipe-deck.js loaded first. Depends on Tailwind + daisyUI + Phosphor on the host page for
// styling, and on the typography CSS for prose (see pages/chat-results.html
// for the combine link). marked loads lazily via ready(); CM6, Tabulator and
// kits/proof.js (the sandboxed frame) load when a block's Edit, Table or Render
// is used.
//
//   await chatRender.ready();                    // loads marked, once
//   chatRender.parse(md)          -> [{role, md}]    // house-format splitter
//   chatRender.exchanges(msgs)    -> [[msg]]     // the deck's slide grouping
//   chatRender.markdown(md, o?)   -> element     // prose + block artifacts
//   chatRender.block({lang,code}, o?) -> element // one fenced-block artifact
//                                                // (o.fill: fill the parent, code scrolling
//                                                // inside it, instead of the line clamp)
//   chatRender.message(msg, o?)   -> element     // one chat turn
//   chatRender.openTranscript(msgs, o?) -> {el, close}  // fullscreen takeover: one chat
//                                                // fills the screen as the deck, back/Esc/✕ close
//                                                // (o: {title, provider, date, url})
//
// The block artifact is the point: every fenced block renders instantly as a
// static <pre> (no editor cost), with a view row that builds on demand —
// viewer.js's registry idea keyed on fence language instead of file
// extension, backed by proof.js's sandboxes instead of Prism:
//
//   lang        views
//   html/svg    Code | Render   (sandboxed iframe; full documents srcdoc'd)
//   json array  Code | Table    (Tabulator, lazy)
//   md          Code | Preview  (marked)
//   other       Code
//
// The chats arrive as regular provider output — they don't know this
// renderer exists — so a view is offered only where an arbitrary block
// stands on its own. Markup fragments do; a js block is usually a piece
// of some larger thing, so js gets no Run view (executing it out of
// context just produces reference errors). Nothing executes on load:
// Render and Table build on first click. Chat code is arbitrary, so
// there is no unsandboxed 'parent' kind here. The Edit pencil always
// lands on the Code view and swaps the static <pre> for a CM6 editor
// (kits/cm6.js, lazy-loaded) — editing is editing the source text, never
// the rendered view (Tabulator stays read-only). Views built from older
// text rebuild from the edited text when re-activated.
//
// opts (markdown/message pass it through to block):
//   { tw?: bool           // Tailwind in Render frames (default true)
//     daisy?: bool        // daisyUI + Phosphor in Render frames
//     collapse?: number   // px height beyond which a message collapses
//                         // (default 460; 0 disables; ignored on a raw turn)
//     dense?: bool        // log density: see "dense mode" below. For a
//                         // transcript read in a panel rather than a page
//     raw?: bool          // force plain-text (true) or markdown (false)
//                         // rendering, past the per-role default
//     tap?: fn(m, el, ev) }  // message() only: make the turn tappable and
//                         // report the tap. The guard (links, buttons, the
//                         // editor, a live text selection) is applied here;
//                         // what the tap DOES is the caller's, since only the
//                         // caller knows whether it holds more of this turn
//
// A message may also carry `dropped: <n>`, the characters a caller cut off the
// end of that turn. It renders as a chip on the turn's last line, whose title
// offers `tap` where the caller passed one and the session otherwise.

(() => {
  const ghRef = typeof gh !== 'undefined' ? gh : (window.gh || null);

  const h = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k === 'html') n.innerHTML = v;
      else n.setAttribute(k, v);
    }
    for (const k of kids) n.append(k);
    return n;
  };
  // Escaping is window.esc from vanilla-bundle.js, first in the boot chain.
  const esc = s => window.esc(s);
  // THE CLIPBOARD WRITE IS kits/io.js's, which documents the iOS recipe.
  //
  // It is FETCHED at load time rather than at click time. A clipboard write
  // has to run inside the user gesture that asked for it, and an await before
  // the write can spend the activation Safari is counting; loading the kit
  // when this one loads means it is simply there by the time a finger arrives.
  // The guard survives for the page that never gets it, and falls back to the
  // modern API alone, which is honest: no io.js, no legacy path.
  if (!window.io && ghRef) ghRef.load('kits/io.js').catch(() => {});
  const copyText = async (text) => {
    if (window.io && typeof window.io.copy === 'function') return window.io.copy(text);
    try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
  };

  // ── lazy assets ─────────────────────────────────────────────────────────
  const loadedAssets = new Set();
  const loadAsset = url => {
    if (loadedAssets.has(url)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const isCSS = url.endsWith('.css');
      const el = document.createElement(isCSS ? 'link' : 'script');
      if (isCSS) Object.assign(el, { rel: 'stylesheet', href: url });
      else Object.assign(el, { src: url });
      el.onload = () => { loadedAssets.add(url); resolve(); };
      el.onerror = () => reject(new Error(`Load failed: ${url}`));
      document.head.appendChild(el);
    });
  };

  let readyPromise = null;
  const ready = () => readyPromise || (readyPromise =
    Promise.all([
      window.marked || loadAsset('https://cdn.jsdelivr.net/npm/marked/lib/marked.umd.js'),
      window.DOMPurify || loadAsset('https://cdn.jsdelivr.net/npm/dompurify/dist/purify.min.js'),
    ]).catch((e) => { readyPromise = null; throw e; }));   // the next caller tries again

  const needCm6 = async () => {
    if (!window.cm6 && ghRef) await ghRef.load('kits/cm6.js');
    if (!window.cm6) throw new Error('kits/cm6.js not available');
  };
  const needTabulator = async () => {
    await loadAsset('https://unpkg.com/tabulator-tables@6.3.0/dist/css/tabulator_simple.min.css');
    await loadAsset('https://unpkg.com/tabulator-tables@6.3.0/dist/js/tabulator.min.js');
  };

  // ── small shared UI bits ────────────────────────────────────────────────
  const iconBtn = (icon, label, onClick) => {
    const b = h('button', { class: 'btn btn-ghost btn-xs gap-1 font-mono text-[10px] opacity-60 hover:opacity-100' });
    const ic = h('i', { class: `ph ${icon} text-[13px]` });
    const tx = h('span', {}, label);
    b.append(ic, tx);
    b.addEventListener('click', () => onClick({ ic, tx }));
    return b;
  };
  const copyBtn = getText => iconBtn('ph-copy', 'Copy', async ({ ic, tx }) => {
    const ok = await copyText(getText());
    ic.className = 'ph ' + (ok ? 'ph-check' : 'ph-warning') + ' text-[13px]'; tx.textContent = ok ? 'Copied' : 'Not copied';
    setTimeout(() => { ic.className = 'ph ph-copy text-[13px]'; tx.textContent = 'Copy'; }, 1300);
  });

  // `!max-w-none`, AND THE BANG IS LOAD-BEARING. Typography's stylesheet is
  // plain unlayered CSS and sets `.prose{max-width:65ch}`; Tailwind v4 emits
  // its utilities inside `@layer utilities`, and an unlayered rule beats every
  // layer whatever the source order. So a plain `max-w-none` loses and every
  // prose run in this kit was capped at 65ch: measured 2026-09-02, 470px of a
  // 1280px viewport, with the ask above it running the full width. The bang
  // emits `!important`, which beats the cascade layers outright, and it is what
  // md-doc, source-peek, map and the app's own panes already carry.
  //
  // Headless could not see it. node/render/cdn.mjs serves this stylesheet as a
  // MISS, because the npm package ships no dist CSS, so every screenshot of a
  // prose surface has been taken with no prose styles at all and agreed with
  // nothing. The vendored copy under tools/render/vendor fixes that.
  const proseClass = 'prose prose-sm !max-w-none prose-pre:bg-base-200 prose-pre:text-base-content';
  // Dense prose, one step under prose-sm's 14px.
  const DENSE_PX = 13;
  // Typography's own paragraph rhythm, halved. prose-sm spends 1.14em above and
  // below every block, which is a page's spacing: right where a reply is the
  // whole column, wrong where it is one turn among eleven and the gap between
  // TURNS has to stay the larger of the two or the grouping inverts. Only the
  // closing reply is long enough for this to show, and it is the turn the card
  // is opened for.
  //
  // Written onto the blocks rather than declared as a variant, because the rule
  // it is overriding is typography's `:where()` on the container's children and
  // an arbitrary Tailwind variant reaching that is a bet on the host page's
  // build. The first and last keep their zero, the same edge case typography
  // handles with :first-child.
  // The icon's box plus its gap: the hanging indent every dense turn hangs on.
  const LEAD_INDENT = '17px';
  // ── The ask's fill, in dense mode ─────────────────────────────────────────
  // A rectangle that starts at the TEXT and leaves the icon outside it, which
  // is the whole difference from the band this replaces: that one ran the full
  // width of the turn, so the glyph sat inside its own tint and the ask read as
  // a panel rather than as something said.
  //
  // USER_FILL_X is where the fill starts and USER_FILL_PAD how tightly it hugs;
  // the text column is their sum. X IS LEAD_INDENT's number, so the fill's left
  // edge lands on the one vertical the card already has: the column every other
  // role's text starts at. That is what leaves clear air after the glyph, which
  // occupies 0 to 11px and paints its ink inside about 9 of those.
  //
  // THE ICON LEAVES THE TEXT FLOW for this one role. The hanging indent below
  // exists so a wrapped line clears the glyph; with the lead positioned in the
  // gutter there is nothing to clear, and keeping the hang would pull the FIRST
  // line out of the left edge of its own fill.
  const USER_FILL_X = 17;
  const USER_FILL_PAD = 5;
  // THE FILL ENDS AT THE LONGEST LINE, not at the column. A block-level tint
  // takes its container's full width, so an ask whose last line is three words
  // sat under a bar of colour running the whole card: the shape said "panel"
  // where the content said "sentence". Pinning the width to the widest rendered
  // line box ends it where the text ends and keeps it ONE RECTANGLE, which
  // tinting each line box separately would not: that gives a ragged right edge
  // per line, which is the other way to read "hug the text" and the wrong one.
  //
  // There is no CSS for this. `fit-content` resolves to max-content for a
  // paragraph, meaning the whole turn on one line, so it clamps straight back
  // to the available width and changes nothing. The line boxes only exist after
  // layout, so this is a measurement, taken on the next frame.
  //
  // IT CANNOT RE-WRAP WHAT IT MEASURED. Every line already fits inside the
  // widest one, and the new content box is exactly that width, so each line
  // still fits by construction and the break points hold. What it cannot know
  // is a row whose width is a SUM rather than a line: the long-paste footer
  // puts a size, a spacer and two buttons on one row, and no single text run in
  // it measures the whole. So the pin is checked for overflow and dropped
  // rather than squeezing that row.
  const snugFill = (host) => requestAnimationFrame(() => {
    if (!host.isConnected) return;
    const base = host.getBoundingClientRect().left;
    const walk = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let widest = 0;
    while (walk.nextNode()) {
      if (!walk.currentNode.textContent.trim()) continue;
      range.selectNodeContents(walk.currentNode);
      for (const r of range.getClientRects()) if (r.width) widest = Math.max(widest, r.right - base);
    }
    if (!widest) return;
    host.style.width = Math.ceil(widest + USER_FILL_PAD) + 'px';
    if (host.scrollWidth > host.clientWidth + 1) host.style.width = '';
  });
  const DENSE_GAP = '0.6em';
  const tighten = (el) => {
    const kids = [...el.children];
    for (const n of kids) {
      if (!/^(?:P|UL|OL|BLOCKQUOTE|H[1-6]|DL|TABLE|DIV)$/.test(n.tagName)) continue;
      n.style.marginTop = DENSE_GAP;
      n.style.marginBottom = DENSE_GAP;
    }
    if (kids[0]) kids[0].style.marginTop = '0';
    if (kids.length) kids[kids.length - 1].style.marginBottom = '0';
  };

  // A wide table scrolls inside its own box rather than widening the column it
  // sits in. `marked` emits a bare <table>, and a table's intrinsic min-content
  // width (the longest unbreakable run in each column) is a floor no ancestor
  // can shrink below, so one wide table pushed a whole deck slide past the
  // viewport. swipe-deck's own notes say why that is worse than it looks: go()
  // and active() compute in units of `track.clientWidth`, so the moment any
  // slide is wider than the track, every index past it is wrong and the pager
  // scrolls to an offset landing mid-card.
  //
  // The wrapper does not force `max-content` on the table. Typography's default
  // `width: 100%` still wraps cells, so a table that CAN fit still fits and
  // only one that genuinely cannot starts scrolling. Forcing max-content would
  // make every prose-heavy table scroll rather than wrap, which is the wrong
  // trade for the common case.
  function scrollTables(el) {
    for (const t of el.querySelectorAll('table')) {
      const box = h('div', { class: 'overflow-x-auto max-w-full' });
      t.replaceWith(box);
      box.append(t);
    }
    return el;
  }

  // `data-flow` marks a host whose children are RUNNING TEXT, which is what
  // textEdge below walks to find the first and last line of a turn. A block
  // artifact carries no such marker, so the walk cannot descend into a code
  // fence and print a timestamp inside it.
  //
  // The Markdown, text or marked's tokens, goes in through window.markdownHtml
  // (vanilla-bundle.js), which sanitizes it: a turn quotes repo files and PR
  // bodies that other people wrote.
  const proseEl = (cls, md) => scrollTables(h('div', { class: cls, html: window.markdownHtml(md), 'data-flow': 'prose' }));
  const prose = md => proseEl(proseClass, md);

  // The first or last block of running text in a rendered body, which is where
  // an inline lead-in and an inline trailing marker go. Returns null where the
  // body opens or closes on something that is not prose, and every caller falls
  // back to a standalone line there.
  //
  // It walks the FIRST-child chain (or the last), rather than taking the first
  // `[data-flow]` host anywhere in the tree. The difference is the whole
  // correctness of it: a turn that opens on a fenced block has prose after the
  // fence, and a search would find that prose and print the turn's clock in
  // the MIDDLE of the turn, marking a boundary that is not there. A walk stops
  // at the fence instead, which is what `data-block` is on the card for.
  //
  // PRE is not a text block here. Inside prose a <pre> is a code sample; the
  // only <pre> that is running text is a raw turn's own, and that arrives
  // through the `raw` branch below.
  const TEXT_BLOCK = /^(?:P|H[1-6]|LI|DD|DT)$/;
  const TEXT_GROUP = /^(?:UL|OL|BLOCKQUOTE|DL)$/;
  function textEdge(body, last) {
    let host = body;
    for (let d = 0; d < 4 && !host.dataset?.flow; d++) {
      const kids = [...host.children];
      const pick = last ? kids[kids.length - 1] : kids[0];
      if (!pick || pick.hasAttribute('data-block')) return null;
      host = pick;
    }
    if (!host.dataset?.flow) return null;
    // A raw turn IS its <pre>: the text has no blocks inside it to pick from.
    if (host.dataset.flow === 'raw') return host;
    let el = host;
    for (let d = 0; d < 4; d++) {
      const kids = [...el.children].filter(n => TEXT_BLOCK.test(n.tagName) || TEXT_GROUP.test(n.tagName));
      if (!kids.length) return null;
      el = last ? kids[kids.length - 1] : kids[0];
      if (TEXT_BLOCK.test(el.tagName)) return el;
    }
    return null;
  }

  // ── block views — viewer.js's registry shape, keyed on fence language ──
  const isFullDoc = code => /^\s*(<!doctype|<html)/i.test(code);
  const jsonRows = code => {
    try { const v = JSON.parse(code); return Array.isArray(v) && v.length && typeof v[0] === 'object' ? v : null; }
    catch { return null; }
  };

  // A Render frame posts its height (kits/proof.js); one listener sizes the
  // frame a message came from. Weak, so a closed card is let go.
  let frames = null;
  const sized = frame => {
    if (!frames) {
      frames = new WeakMap();
      addEventListener('message', e => {
        const f = frames.get(e.source);
        if (f && typeof e.data?.__h === 'number') f.style.height = Math.min(720, Math.max(40, e.data.__h + 2)) + 'px';
      });
    }
    frames.set(frame.contentWindow, frame);
  };

  const blockViews = [
    {
      id: 'render', label: 'Render', icon: 'ph-eye',
      test: b => ['html', 'svg', 'xml'].includes(b.lang),
      async build(host, getCode, o) {
        if (!window.proof && ghRef) await ghRef.load('kits/proof.js');
        const proof = window.proof;
        if (!proof) throw new Error('kits/proof.js not available');
        const frame = h('iframe', { class: 'w-full block bg-base-100 rounded-box border border-base-300', sandbox: 'allow-scripts', style: 'height:48px' });
        frame.addEventListener('load', () => sized(frame));
        const build = () => {
          const c = getCode();
          if (isFullDoc(c)) {
            // A complete document renders as-is; splice the reporter in for
            // height, else fall back to a fixed viewport.
            if (/<\/body>/i.test(c)) frame.srcdoc = c.replace(/<\/body>/i, proof.reporter + '</body>');
            else { frame.srcdoc = c; frame.style.height = '320px'; }
          } else {
            frame.srcdoc = proof.doc('render', c, { tw: o.tw !== false, daisy: o.daisy });
          }
        };
        const bar = h('div', { class: 'flex justify-end' }, iconBtn('ph-arrows-clockwise', 'Refresh', build));
        host.append(frame, bar);
        build();
      },
    },
    {
      id: 'table', label: 'Table', icon: 'ph-table',
      test: b => b.lang === 'json' && !!jsonRows(b.code),
      async build(host, getCode) {
        await needTabulator();
        const target = h('div', { class: 'rounded-box border border-base-300 overflow-hidden' });
        host.append(target);
        const rows = jsonRows(getCode());
        if (!rows) { target.replaceWith(h('div', { class: 'text-xs opacity-60 p-2' }, 'Not a JSON array of objects.')); return; }
        // Declared, since Tabulator's autoColumns reads the first record alone
        // and writes a key into the page as markup.
        const keys = [...new Set(rows.flatMap(r => Object.keys(r || {})))];
        new Tabulator(target, {
          data: rows, columns: keys.map(k => ({ field: k, title: esc(k) })), nestedFieldSeparator: false, layout: 'fitDataFill',
          height: Math.min(420, 40 + rows.length * 32) + 'px',
        });
      },
    },
    {
      id: 'preview', label: 'Preview', icon: 'ph-article',
      test: b => ['md', 'markdown'].includes(b.lang),
      build(host, getCode) {
        host.append(proseEl(proseClass + ' rounded-box border border-base-300 bg-base-100 px-4 py-3', getCode()));
      },
    },
  ];

  const COLLAPSE_LINES = 24;

  // `o.fill` makes the card fill its parent instead of sitting in a flow: the
  // code scrolls inside the card, under a header that stays put, and the line
  // clamp below is skipped. It exists for a host that has ALREADY given the
  // block a viewport of its own, where the clamp is a second scroll inside a
  // first and leaves the page half empty under a "Show all 983 lines" button.
  // Default off, since in a chat turn the flow is the whole point.
  function block(spec, o = {}) {
    const lang = String(spec.lang || '').toLowerCase().trim().split(/\s+/)[0];
    const b = { lang, code: spec.code };
    const views = blockViews.filter(v => v.test(b));
    const fill = !!o.fill;

    const card = h('div', { class: 'rounded-box overflow-hidden bg-base-100 border border-base-300 not-prose '
      + (fill ? 'my-0 grow min-h-0 flex flex-col' : 'my-3'),
      // Declared, so textEdge's walk stops here rather than descending into the
      // code and treating a fenced <pre> as the turn's first line.
      'data-block': '' });

    let ed = null;
    const getCode = () => ed ? ed.getValue() : b.code;
    let codeVersion = 0;          // bumped on edit; stale panes rebuild on re-activate
    const builtVersion = {};

    // static code view: instant, no editor cost; long blocks start collapsed
    const pre = h('pre', { class: 'm-0 px-3 py-2.5 overflow-auto text-[11.5px] leading-5 font-mono whitespace-pre text-base-content bg-base-100'
      + (fill ? ' grow min-h-0' : ''), html: esc(b.code) });
    const codeHost = h('div', { class: 'relative' + (fill ? ' grow min-h-0 flex flex-col' : '') }, pre);
    const lines = (b.code.match(/\n/g) || []).length + 1;
    if (!fill && lines > COLLAPSE_LINES) {
      pre.style.maxHeight = '20rem';
      const fade = h('div', { class: 'absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[var(--color-base-100)] to-transparent flex items-end justify-center pb-1.5' });
      const more = h('button', { class: 'btn btn-xs btn-ghost bg-base-100/90 border border-base-300 font-mono text-[10px]' }, `Show all ${lines} lines`);
      more.addEventListener('click', () => { pre.style.maxHeight = 'none'; fade.remove(); });
      fade.append(more);
      codeHost.append(fade);
    }

    // Edit means "edit the source text", so it always lands on the Code
    // view (clicking it from Table/Render would otherwise mount the editor
    // into a hidden pane). The editor mounts detached and swaps in only on
    // success, so a failed CM6 load leaves the static <pre> intact.
    const editBtn = iconBtn('ph-pencil-simple', 'Edit', async ({ tx }) => {
      if (ed) { activate('code'); return; }
      tx.textContent = '…';
      await activate('code');
      try {
        await needCm6();
        const host = h('div', { class: 'px-1 py-1' });
        ed = await cm6.create(host, {
          value: b.code,
          language: lang === 'js' || lang === 'javascript' ? 'js' : lang === 'html' ? 'html' : 'plain',
          wrap: true, fontSize: 12,
          onChange: () => { codeVersion++; },
        });
        codeHost.replaceChildren(host);
        editBtn.remove();
      } catch (e) {
        tx.textContent = 'No editor';
        editBtn.setAttribute('data-title-tip', 'The editor did not load: ' + (e?.message || e) + '. Tap to try again.');
        window.__note?.(e, { where: 'kits/chat-render.js', why: 'A block cannot be edited' });
      }
    });

    // header: language tag, view tabs, actions
    const langTag = h('div', { class: 'flex items-center gap-1.5 font-mono text-[9.5px] opacity-50' },
      h('span', { class: 'inline-block w-1.5 h-1.5 bg-base-content/30 rounded-sm' }),
      h('span', {}, lang || 'text'));
    const tabs = h('div', { class: 'flex items-center gap-0.5' });
    const actions = h('div', { class: 'flex items-center' }, copyBtn(getCode), editBtn);
    const bar = h('div', { class: 'flex items-center justify-between gap-2 bg-base-200/60 pl-2.5 pr-1 py-0.5 border-b border-base-300'
      + (fill ? ' shrink-0' : '') },
      langTag, h('div', { class: 'flex items-center gap-1' }, tabs, actions));

    const body = h('div', { class: fill ? 'grow min-h-0 flex flex-col' : '' });
    body.append(codeHost);

    // view switching: Code is the static host; others build on demand and
    // rebuild if the source was edited since they were last built
    const panes = { code: codeHost };
    const tabBtns = {};
    const activate = async id => {
      for (const [vid, btn] of Object.entries(tabBtns))
        btn.className = 'btn btn-ghost btn-xs gap-1 font-mono text-[10px] ' + (vid === id ? 'opacity-100 bg-base-300/50' : 'opacity-50 hover:opacity-100');
      if (panes[id] && id !== 'code' && builtVersion[id] !== codeVersion) {
        panes[id].remove();
        delete panes[id];
      }
      if (!panes[id]) {
        builtVersion[id] = codeVersion;
        const v = blockViews.find(x => x.id === id);
        const pane = h('div', { class: 'p-2 bg-base-200/40 space-y-1' + (fill ? ' grow min-h-0 overflow-auto' : '') });
        panes[id] = pane;
        body.append(pane);
        try { await v.build(pane, getCode, o); }
        catch (e) {
          builtVersion[id] = -1;   // the next tap builds it again
          pane.replaceChildren(h('div', { class: 'text-xs text-error p-2' }, v.label + ' did not load: ' + (e?.message || e)));
          window.__note?.(e, { where: 'kits/chat-render.js', why: 'A block has no ' + v.label + ' view' });
        }
      }
      for (const [pid, el] of Object.entries(panes)) el.style.display = pid === id ? '' : 'none';
    };
    if (views.length) {
      const mkTab = (id, label, icon) => {
        const btn = h('button', { class: 'btn btn-ghost btn-xs gap-1 font-mono text-[10px] opacity-50' },
          h('i', { class: `ph ${icon} text-[12px]` }), h('span', {}, label));
        btn.addEventListener('click', () => activate(id));
        tabBtns[id] = btn;
        tabs.append(btn);
      };
      mkTab('code', 'Code', 'ph-code');
      views.forEach(v => mkTab(v.id, v.label, v.icon));
      activate('code');
    }

    card.append(bar, body);
    return card;
  }

  // ── markdown → prose runs + block artifacts ─────────────────────────────
  function markdown(md, o = {}) {
    const tokens = marked.lexer(String(md ?? ''));
    const wrap = h('div', {});
    let run = [];
    const flush = () => {
      if (!run.length) return;
      const seg = Object.assign(run, { links: tokens.links });
      const el = proseEl(proseClass, seg);
      // A STYLE, not a utility, and for the reason rawPre gives above: this is
      // one property that has to beat `prose-sm`'s own font-size on the same
      // element, and which of the two wins as classes depends on the order the
      // host page happens to load typography and Tailwind in. Typography sizes
      // every child in `em`, so setting the root scales the block whole.
      if (o.dense) { el.style.fontSize = DENSE_PX + 'px'; tighten(el); }
      wrap.append(el);
      run = [];
    };
    for (const tok of tokens) {
      if (tok.type === 'code') {
        flush();
        const card = block({ lang: tok.lang, code: tok.text }, o);
        // The card sits in the same column as the prose around it, so it
        // answers to the same rhythm. Left at its own my-3 it was the one
        // block still spaced for a page, and a reply carrying a fence read as
        // two turns with a gap between them.
        if (o.dense) { card.style.marginTop = DENSE_GAP; card.style.marginBottom = DENSE_GAP; }
        wrap.append(card);
      }
      else run.push(tok);
    }
    flush();
    return wrap;
  }

  // ── raw turns: what was typed, shown as typed ───────────────────────────
  // A user turn is input someone typed into a chat box, not a markdown
  // document, so it renders as text and nothing else. Interpreting it does
  // damage both ways: it invents structure that was never there and loses the
  // structure that was. Measured on the 318 KB pasted prompt in
  // chat-histories' webi-drs-data envelope, marked found 187 indented code
  // blocks inside one continuous Power Query script (the paste contains no
  // fenced block at all), which became 187 artifact cards carrying 448
  // buttons; a pasted `<Mashup …>` header became a raw html token on an
  // innerHTML path with no sanitizer in front of it. textContent is escaping
  // by construction, and a paste has no syntax worth highlighting anyway.
  //
  // Size is the other half. The reason to open a chat with a huge paste in it
  // is nearly always to read what came back, so a raw turn opens as a short
  // preview and expands into its own bounded scroller: the reply stays one
  // flick away instead of sitting past 130,000 pixels of dump.
  const RAW_INLINE = 2000;    // chars: at or below this, no chrome at all
  const RAW_PREVIEW = 1400;   // chars shown collapsed
  const RAW_SEGMENT = 400;    // lines per pane once expanded
  const isRawRole = role => role === 'user';

  // Wrapping is behavior, not decoration: a paste holds lines far wider than a
  // phone, and a `<pre>` that does not wrap scrolls sideways forever. It goes
  // in the style attribute rather than in Tailwind classes so it holds even
  // where the host page's CSS has not loaded.
  const rawPre = text => {
    const pre = h('pre', {
      class: 'not-prose m-0 font-mono text-[12.5px] leading-[1.55] text-base-content/90',
      style: 'white-space:pre-wrap;overflow-wrap:anywhere;margin:0',
      'data-flow': 'raw',
    });
    pre.textContent = text;
    return pre;
  };

  // Expanded text goes in as panes rather than one node, each pane skipping
  // layout and paint while off screen. Nothing is removed from the DOM, so
  // find-in-page still reaches every pane and there is no height estimation
  // or node recycling to get wrong — the two things that make real
  // virtualization fiddly on variable-height content.
  const rawPanes = text => {
    const lines = text.split('\n');
    const frag = document.createDocumentFragment();
    for (let i = 0; i < lines.length; i += RAW_SEGMENT) {
      const chunk = lines.slice(i, i + RAW_SEGMENT);
      const pane = rawPre(chunk.join('\n'));
      pane.style.contentVisibility = 'auto';
      pane.style.containIntrinsicSize = `auto ${chunk.length * 20}px`;
      frag.append(pane);
    }
    return frag;
  };

  // Cut on a line boundary when there is one in reach, so the preview does not
  // end mid-token, then squeeze runs of blank lines. A paste tends to be full
  // of them (this one carries 4,167 in 8,846 lines), and left alone they spend
  // the preview's whole visible height on nothing: the reader gets the first
  // two paragraphs and a field of white where the rest of the signal should
  // be. Condensing is for the preview only. The expanded text is verbatim.
  const rawCut = text => {
    const slice = text.slice(0, RAW_PREVIEW);
    const nl = slice.lastIndexOf('\n');
    return (nl > RAW_PREVIEW / 2 ? slice.slice(0, nl) : slice)
      .replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '');
  };

  function rawBody(md, o = {}) {
    const text = String(md ?? '');
    if (text.length <= RAW_INLINE) return h('div', {}, rawPre(text));

    const host = h('div', { class: 'relative' });
    const lines = (text.match(/\n/g) || []).length + 1;
    const size = text.length >= 1024 ? window.Traffic.fmtBytes(text.length) : `${text.length} chars`;
    const stat = h('span', { class: 'font-mono text-[10px] opacity-50' },
      `${size} · ${lines.toLocaleString()} lines · pasted text`);

    let open = false;
    const draw = () => {
      if (open) {
        const box = h('div', {
          class: 'rounded-box border border-base-300 bg-base-100 px-3 py-2 overflow-y-auto overscroll-contain',
          style: 'max-height:min(60vh,32rem)',
        });
        box.append(rawPanes(text));
        host.replaceChildren(box);
      } else {
        // The ellipsis is the honest signal and it always applies, since the
        // slice is short by construction. The fade is only for the case where
        // the slice is also taller than the box, so it does not end up
        // gradient-over-nothing under a short one.
        const pre = rawPre(rawCut(text) + '\n…');
        pre.style.maxHeight = '18rem';
        pre.style.overflow = 'hidden';
        host.replaceChildren(pre);
        requestAnimationFrame(() => {
          if (pre.isConnected && pre.scrollHeight > pre.clientHeight)
            host.append(h('div', { class: 'pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[var(--color-base-100)] to-transparent' }));
        });
      }
    };

    const toggle = iconBtn('ph-caret-down', 'Show full text', ({ ic, tx }) => {
      open = !open;
      draw();
      ic.className = `ph ${open ? 'ph-caret-up' : 'ph-caret-down'} text-[13px]`;
      tx.textContent = open ? 'Collapse' : 'Show full text';
    });

    draw();
    return h('div', {}, host,
      h('div', { class: 'flex items-center gap-2 pt-1.5' }, stat, h('div', { class: 'grow' }), copyBtn(() => text), toggle));
  }

  // Which renderer a turn gets. o.raw forces it either way; by default the
  // role decides, and only the user's own turns are raw.
  const bodyFor = (role, md, o = {}) =>
    (o.raw === undefined ? isRawRole(role) : !!o.raw) ? rawBody(md, o) : markdown(md, o);

  // ── chat turns ──────────────────────────────────────────────────────────
  // `tint` is the dense lead's colour, and only the two CONVERSATION roles carry
  // one: the ask takes the theme's primary, the hue of its `edge`, and the reply
  // takes clay, Claude's colour (kits/claude-mark.js, which every page boots).
  //
  // The other three stay neutral rather than taking their rail's hue, and that
  // is a measurement, not an omission: this theme's `warning` and `info` sit at
  // 88 to 89% lightness, which is fine as a 2px rail and unreadable as an 11px
  // glyph on white. A colour that cannot be seen is worse than none, since it
  // reads as the neutral it looks like while claiming to be a signal.
  const ROLES = {
    user:      { label: 'You',       icon: 'ph-user',       edge: 'border-primary/50',
                 tint: 'var(--color-primary, currentColor)' },
    assistant: { label: 'Assistant', icon: 'ph-sparkle',    edge: 'border-base-content/20',
                 tint: window.claudeMark?.CLAY },
    system:    { label: 'System',    icon: 'ph-gear',       edge: 'border-warning/40' },
    tool:      { label: 'Tool',      icon: 'ph-wrench',     edge: 'border-info/40' },
    meta:      { label: 'Note',      icon: 'ph-note',       edge: 'border-base-300' },
  };
  const normRole = r => {
    const s = String(r || '').toLowerCase();
    // An exact role name wins before the prefix tests below, which are loose by
    // design (`claude-3`, `Human:`). Without this, `meta` matched the `me` in
    // the user alternation and every meta note rendered as a user turn.
    if (s in ROLES) return s;
    if (/^(user|human|you|me)/.test(s)) return 'user';
    if (/^(assistant|ai|claude|chatgpt|gpt|gemini|kimi|model|bot)/.test(s)) return 'assistant';
    if (/^system/.test(s)) return 'system';
    if (/^tool/.test(s)) return 'tool';
    return 'meta';
  };

  // ── dense mode ──────────────────────────────────────────────────────────
  // The same turn, read as a LOG rather than as a page of cards. Three things
  // change and each one buys vertical space back:
  //
  //   the head goes INLINE, prepended into the turn's first line instead of
  //   standing on a line of its own, which is one line saved per turn and
  //   eleven on a card that holds eleven turns;
  //
  //   the role WORD goes, for `user` and `assistant` only: in an alternating
  //   transcript the icon, the ask's tinted fill and its smaller sans already
  //   say which is which. Every other role keeps its word, and so does a
  //   caller-set label: the reply card's "closing reply" is a fidelity claim
  //   about that turn and not decoration;
  //
  //   the reply drops to DENSE_PX, and every turn's text stands in one column
  //   with the icon outside it, with no rail.
  //
  // Where a body opens or closes on something that is not running text (a
  // fenced artifact, an expander row) textEdge returns null and that half
  // falls back to the standalone form. Nothing is ever hidden by the fallback.
  // NO CLOCK: what a reader of a card wants from the left edge is WHO. Every
  // turn keeps its time on the icon's title; the session page is where a
  // transcript is read against the clock.
  const denseHead = (m, meta, role) => {
    const showWord = m.label || (role !== 'user' && role !== 'assistant');
    const icon = h('i', { class: `ph ${meta.icon} text-[11px] not-prose `
      + (meta.tint ? 'opacity-80' : 'opacity-50') });
    if (meta.tint) icon.style.color = meta.tint;
    if (m.ts) { icon.setAttribute('data-title-tip', String(m.ts)); }
    // `text-indent: 0` because text-indent INHERITS, and the hanging indent
    // below sets a negative one on the block this lead is prepended into. The
    // lead is the hung item rather than part of the indented flow, and left to
    // inherit it, the glyph and a label beside it would each be pulled a further
    // 17px left, the word on top of the icon.
    const lead = h('span', { class: 'inline-flex items-baseline gap-1 mr-1.5 align-baseline',
                             style: 'text-indent:0' }, icon);
    if (showWord) lead.append(h('span',
      { class: 'font-mono text-[9.5px] tracking-widest uppercase opacity-50' }, m.label || meta.label));
    return lead;
  };

  // What was cut off this turn, said where the text stops rather than under it.
  // A count and not an ellipsis: "there is more" is what an ellipsis says, and
  // the reader deciding whether to open the session is asking how much more.
  // The unit is in the chip because a card on a phone has no hover to carry it.
  // `inline`, NOT `inline-block`, and it is the one thing that makes the chip
  // stay put. An inline-block is an atomic inline, and a browser takes a break
  // opportunity at its leading edge even across a non-breaking space in front
  // of it. As inline text the space is
  // simply glue between two characters, which is what a non-breaking space is
  // defined to be; `whitespace-nowrap` then keeps the chip's own space from
  // being the break instead. Horizontal padding and a background render on an
  // inline box, so nothing is lost by it.
  //
  // The second sentence is the CALLER'S route to the rest, not a fixed one:
  // where the surface can open the turn in place (o.tap) the chip says so, and
  // sending that reader to the session instead would name the long way round
  // as though it were the only way.
  //
  // EXPORTED, because a second surface needs the same mark. The session
  // outline's rows clamp their two lines with CSS rather than cutting the text,
  // so their count is measured rather than carried; what must not differ is the
  // mark itself, since a reader meets both within two taps. `title` is the one
  // thing that legitimately differs: there the chip IS the way to the rest, so
  // the sentence naming a longer route would be wrong.
  const moreChip = (n, tappable, title) => h('span', {
    class: 'inline whitespace-nowrap rounded px-1 bg-base-content/10'
         + ' font-mono text-[9.5px] text-base-content/50 not-prose',
    'data-title-tip': title || (n.toLocaleString() + ' more characters in this turn. '
         + (tappable ? 'Tap the turn to read it whole.' : 'Open the session to read it whole.')),
  }, '+' + n.toLocaleString() + ' chars');
  // The gap is a non-breaking space rather than a margin: with a margin the
  // chip is its own breakable token, and an orphaned chip reads as a fact about
  // the turn rather than about the sentence it ends. Bound to the last word,
  // the two wrap together. It renders at the surrounding font size, so it is
  // also the right gap.
  const chipGap = () => document.createTextNode('\u00A0');

  function message(m, o = {}) {
    const role = normRole(m.role);
    const meta = ROLES[role];
    const dense = !!o.dense;
    const body = bodyFor(role, m.md, o);

    const lead = dense ? denseHead(m, meta, role) : null;
    const leadAt = lead && textEdge(body, false);
    if (leadAt) leadAt.prepend(lead);

    const more = m.dropped ? moreChip(m.dropped, !!o.tap) : null;
    const moreAt = more && textEdge(body, true);
    if (moreAt) moreAt.append(chipGap(), more);

    const head = leadAt ? null : h('div', { class: `flex items-center gap-1.5 ${dense ? 'mb-0.5' : 'mb-1'}` },
      h('i', { class: `ph ${meta.icon} text-[12px] opacity-50` }),
      h('span', { class: 'font-mono text-[9.5px] tracking-widest uppercase opacity-50' }, m.label || meta.label),
      m.ts ? h('span', { class: 'font-mono text-[9.5px] opacity-30' }, String(m.ts)) : '');
    const bodyHost = h('div', { class: 'relative' }, body);
    // SANS AT 11, not rawPre's 12.5px mono. The ask and the reply were within
    // half a pixel of each other, so nothing in the type said which was which
    // and the tint was carrying the whole distinction. Smaller and unmonospaced
    // puts the ask under the reply, which is the reading order: the reply is
    // what the card is opened for and the ask is the context for it.
    if (dense && role === 'user') for (const pre of bodyHost.querySelectorAll('pre')) {
      pre.style.fontFamily = 'ui-sans-serif, system-ui, -apple-system, sans-serif';
      pre.style.fontSize = '11px';
      pre.style.lineHeight = '1.5';
      // Darkened off the THEME's primary rather than pinned to a literal, so
      // the ask tracks a theme change the way its fill does. The fill is the
      // same hue at 11%, which is what makes the pair read as one thing.
      pre.style.color = 'color-mix(in oklch, var(--color-primary, currentColor) 78%, black)';
    }
    // A HANGING INDENT, so the icon is the only thing outside the text column.
    // The turn's whole body is pushed in by the width of the lead and its first
    // line pulled back out by the same amount, which puts the glyph in the
    // margin and every other line, and every later paragraph, on one edge. Read
    // down a card, that edge is what tells the eye where the prose is; a lead
    // sitting inline with nothing behind it made line one start further right
    // than the rest of its own turn, so every turn opened with a small notch.
    //
    // LEAD_INDENT is the icon's box plus its gap, measured rather than derived:
    // the glyph reports 11px at its own 11px font size and mr-1.5 is 6px. Fixed
    // px because the two bodies it has to line up in are different sizes (a raw
    // turn's 12.5px mono, a reply's 13px prose) while the icon between them is
    // not. A turn carrying a LABEL runs its first line further still, which is
    // what a hanging indent does with a long lead-in and reads as one.
    // The ask takes the gutter treatment above instead of the hang: its lead is
    // positioned rather than inline, so the body needs neither the padding nor
    // the pull-back. bodyHost is already `relative`, which is what the lead is
    // absolute against, so the offset is the fill's own margin.
    //
    // THE FILL IS THE ROLE'S, NOT THE LEAD'S: a body textEdge will not descend
    // into falls back to a standalone head and is still an ask. Only the GUTTER
    // needs a lead to position, so only that half is gated.
    const userFill = dense && role === 'user';
    if (userFill) {
      bodyHost.style.marginLeft = USER_FILL_X + 'px';
      bodyHost.style.padding = '3px ' + USER_FILL_PAD + 'px';
      bodyHost.style.background = 'color-mix(in oklch, var(--color-primary, currentColor) 11%, transparent)';
      bodyHost.style.borderRadius = '3px';
      snugFill(bodyHost);
    }
    if (leadAt && userFill) {
      // POSITIONED AGAINST THE FILL, SO IT HAS TO SIT IN THE FILL. `absolute`
      // resolves against the nearest POSITIONED ancestor, which is not the
      // element you prepended into: a paste over RAW_INLINE wraps its text in a
      // `relative` host of its own (rawBody, which needs one for the fade), and
      // a lead left inside that <pre> would measure from there, one padding
      // right of every other turn's glyph.
      //
      // PREPENDED, not appended, and it is not about paint: an absolute box in
      // the gutter overlaps nothing either way. It is that a long paste's body
      // ends in a footer row carrying icon buttons, so a lead added last is no
      // longer the turn's first `i.ph` and every caller reading the glyph off
      // the turn, this kit's own tests included, would find a Copy button.
      bodyHost.prepend(lead);
      lead.style.position = 'absolute';
      lead.style.left = '-' + USER_FILL_X + 'px';
      lead.style.top = '3px';
      leadAt.style.textIndent = '0';
    } else if (leadAt) {
      bodyHost.style.paddingLeft = LEAD_INDENT;
      leadAt.style.textIndent = '-' + LEAD_INDENT;
    }
    // NO RAIL IN DENSE: a rail binds a wrapped line to its turn and colours the
    // role, and the text column, the ask's tint and the gap before each ask do
    // both. The ask's fill is on the BODY (see USER_FILL_X), so the frame keeps
    // nothing for it.
    const frame = !dense ? `border-l-2 ${meta.edge} pl-3.5 py-0.5` : '';
    const el = h('div', { class: frame }, ...(head ? [head] : []), bodyHost);
    if (more && !moreAt) el.append(h('p',
      { class: 'font-mono text-[9.5px] text-base-content/50 leading-snug mt-0.5' },
      '… ' + m.dropped.toLocaleString() + ' more characters'));
    if (m.anchor) el.id = m.anchor;

    // collapse pass: runs after the element is in the document. A raw turn
    // carries its own preview and expander, so the height clamp would only
    // stack a second one on top of it.
    const raw = o.raw === undefined ? isRawRole(role) : !!o.raw;
    const limit = raw ? 0 : (o.collapse === undefined ? 460 : o.collapse);
    if (limit) requestAnimationFrame(() => {
      if (!bodyHost.isConnected || bodyHost.scrollHeight <= limit * 1.25) return;
      bodyHost.style.maxHeight = limit + 'px';
      bodyHost.style.overflow = 'hidden';
      const fade = h('div', { class: 'absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[var(--color-base-200)]/90 to-transparent flex items-end justify-center pb-1' });
      const more = h('button', { class: 'btn btn-xs bg-base-100 border border-base-300 font-mono text-[10px] shadow-sm' }, 'Show full message');
      more.addEventListener('click', () => { bodyHost.style.maxHeight = 'none'; bodyHost.style.overflow = ''; fade.remove(); });
      fade.append(more);
      bodyHost.append(fade);
    });

    // ── The turn as a control ────────────────────────────────────────────
    // `o.tap` makes the whole turn tappable and reports the tap; what happens
    // next is the surface's, since only the surface knows whether it holds
    // more of this turn than it drew. Here because the GUARD belongs with the
    // markup it guards: a turn's body carries links, Copy and Edit buttons and
    // a code editor, and a caller wiring its own listener would have to know
    // that list. It also has to lose to a text selection, or reading a
    // sentence by dragging across it fires the tap on release.
    if (o.tap) {
      // AND IT SAYS SO ON HOVER: a tint on the turn's own box says which turn a
      // tap would take. base-200 is the theme's next surface up, which is what a
      // hovered row is everywhere else in this estate; anything stronger reads
      // as a second blue behind a blue ask.
      el.classList.add('cursor-pointer', 'rounded', 'transition-colors',
                       'hover:bg-base-200');
      el.addEventListener('click', (ev) => {
        if (ev.target.closest('a,button,input,textarea,select,summary,.cm-editor')) return;
        if (String(window.getSelection?.() || '').trim()) return;
        o.tap(m, el, ev);
      });
    }
    return el;
  }

  // ── swipe deck: one exchange per card, paged ────────────────────────────
  // Group messages into exchanges: a user turn starts a new card; the
  // response turns (assistant/tool/system) and any leading preamble attach to
  // the current card. So a card is a prompt and its answer.
  // A leading meta note is preamble, not an exchange. chat-histories'
  // extract_chat.py opens every transcript with a title/uuid/date header, which
  // parse() returns as a `meta` message; left alone it claims the whole first
  // slide, so the reader opens on ~120 characters of header and the
  // conversation starts on slide 2. Fold it into the first real exchange.
  function exchanges(msgs) {
    const groups = [];
    msgs.forEach(m => {
      if (normRole(m.role) === 'user' || !groups.length) groups.push([]);
      groups[groups.length - 1].push(m);
    });
    if (groups.length > 1 && groups[0].every(m => normRole(m.role) === 'meta'))
      groups.splice(0, 2, [...groups[0], ...groups[1]]);
    return groups;
  }

  // One turn as a chat bubble card: an avatar + role + optional timestamp
  // header over the rendered markdown body. The user turn is tinted and
  // indented from the left; the assistant and others are neutral and indented
  // from the right, so the exchange reads as a conversation.
  function turnCard(m) {
    const role = normRole(m.role);
    const meta = ROLES[role];
    const isUser = role === 'user';
    const avatarCls = isUser ? 'bg-primary text-primary-content'
      : role === 'assistant' ? 'bg-base-content text-base-100'
        : 'bg-base-300 text-base-content';
    const icon = isUser ? 'ph-user' : role === 'assistant' ? 'ph-sparkle' : meta.icon;
    const header = h('div', { class: `flex items-center gap-2 border-b px-4 py-2.5 ${isUser ? 'border-primary/10' : 'border-base-300 bg-base-200/50'}` },
      h('div', { class: `grid size-7 shrink-0 place-items-center rounded-full ${avatarCls}` }, h('i', { class: `ph ${icon} text-sm` })),
      h('div', { class: 'flex-1 text-xs font-semibold' }, m.label || meta.label),
      m.ts ? h('time', { class: 'font-mono text-[11px] text-base-content/40' }, String(m.ts)) : '');
    const body = h('div', { class: 'px-4 py-4 text-[15px] leading-6' }, bodyFor(role, m.md, { ...m._o }));
    return h('article', {
      class: 'overflow-hidden rounded-2xl shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_rgb(0_0_0/0.04)] '
        + (isUser ? 'ml-8 border border-primary/10 bg-primary/10' : 'mr-3 border border-base-300 bg-base-100'),
    }, header, body);
  }

  // The track, the snapping, the keyboard and the takeover chrome all live in
  // swipe-deck.js; this only says what a slide contains.
  const sd = () => {
    if (!window.swipeDeck) throw new Error('chat-render: load swipe-deck.js first');
    return window.swipeDeck;
  };
  // chat-histories' extract_chat.py opens every transcript with a header block
  // (title, uuid, created/updated, messages), which parse() returns as a meta
  // note. Anywhere that already names the chat in its own chrome, that note is
  // a second copy of the chrome one line down, in a card the size of a turn. So
  // lift its fields out and drop it. Only when it is nothing but those fields:
  // a meta note carrying real preamble is content and stays put.
  // Where a chat lives, per provider. Gemini is deliberately absent: its
  // sessions have no addressable URL, so there is nothing to link to.
  const CHAT_URL = {
    claude: id => `https://claude.ai/chat/${id}`,
    chatgpt: id => `https://chatgpt.com/c/${id}`,
  };
  const chatUrl = (provider, uuid) =>
    (uuid && CHAT_URL[String(provider || '').toLowerCase()]?.(uuid)) || '';

  const HEADER_LINE = /^(?:#\s|uuid:|created:|updated:|messages:)/;
  function liftHeaderNote(msgs) {
    const first = msgs[0];
    if (!first || normRole(first.role) !== 'meta') return { msgs, facts: null };
    const lines = first.md.split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length || !lines.every(l => HEADER_LINE.test(l))) return { msgs, facts: null };
    const facts = {};
    for (const [, k, v] of first.md.matchAll(/(uuid|created|updated|messages):\s*(\S+)/g)) facts[k] = v;
    return { msgs: msgs.slice(1), facts };
  }

  // Fullscreen takeover: one chat fills the screen as a framed swipe deck, one
  // exchange per slide. A header (icon, title, provider/date/turn count, an
  // open-the-chat link, a n/total pill), the swipe area, and a footer pager
  // (prev, dot indicators or a progress bar for long chats, next). Opening
  // locks the background scroll and pushes a history entry, so the phone back
  // button, Escape, ←/→, and the ✕ all dismiss it. Returns { el, close }.
  // opts: { title, provider, date, url }.
  function openTranscript(messages, opts = {}) {
    const parsed = typeof messages === 'string' ? parse(messages) : (messages || []);
    const { msgs, facts } = liftHeaderNote(parsed);
    const groups = exchanges(msgs);
    // Subtitle carries what the lifted header note used to say, one line up.
    // The lifted note's own count when there is one, else the turns actually
    // present. A meta note is not a turn, so it does not get counted either way.
    const turns = facts?.messages || String(msgs.filter(m => normRole(m.role) !== 'meta').length) || '';
    // The chat's own URL is the useful destination: this renders a copy, the
    // link goes to the live conversation. A caller that knows it wins; failing
    // that, derive it from the uuid the header note just gave up. Absent for a
    // provider with no addressable session (Gemini) and when there is no uuid.
    const href = opts.url || chatUrl(opts.provider, facts?.uuid);
    return sd().open({
      count: groups.length,
      render: (i, slide) => groups[i].forEach(m => slide.append(turnCard({ ...m, _o: opts }))),
      innerClass: 'mx-auto space-y-5',
      title: opts.title || 'Transcript',
      subtitle: [opts.provider, opts.date, turns && `${turns} messages`].filter(Boolean).join('  ·  ')
        || 'Swipe through the exchanges',
      icon: 'ph-chats-circle',
      link: href ? { href, title: 'Open the chat' } : null,
    });
  }

  // ── house-format markdown → messages ────────────────────────────────────
  // A line starts a turn where it is a role and nothing else but a parenthesis,
  // a colon or "said", in one of three forms: a heading (`## User`), a bold
  // lead-in, whose colon may have the turn's text after it (`**User:** text`),
  // or a dashed fence (`--- Tool (name) ---`), which is what chat-histories'
  // extract_chat.py emits. '## System requirements' inside a reply is not one.
  // Anything before the first marker becomes a meta note.
  const NAME = String.raw`\s*(user|human|you|me|assistant|ai|claude|chatgpt|gpt|gemini|kimi|model|bot|system|tool)(?:\s+said)?\s*(?:\([^)]*\)\s*)?`;
  const MARKER = new RegExp(String.raw`^(?:#{1,6}\s+(?:\*\*)?|-{3,})${NAME}:?\s*(?:\*\*)?:?\s*-*\s*$`, 'i');
  const LEAD_IN = new RegExp(String.raw`^\*\*${NAME}(?:\*\*\s*$|(?::\s*\*\*|\*\*\s*:)(.*)$)`, 'i');
  function parse(md) {
    const lines = String(md ?? '').split('\n');
    const out = [];
    let cur = null;
    const push = () => { if (cur && cur.md.trim()) out.push({ role: cur.role, md: cur.md.trim() }); };
    let fence = null;
    for (const line of lines) {
      const f = line.match(/^\s*(```+|~~~+)/);
      if (f) fence = fence && f[1][0] === fence[0] && f[1].length >= fence.length ? null : (fence || f[1]);
      const m = !fence && (line.match(MARKER) || line.match(LEAD_IN));
      if (m) { push(); cur = { role: normRole(m[1]), md: m[2] ? m[2].trim() + '\n' : '' }; continue; }
      if (!cur) cur = { role: 'meta', md: '' };
      cur.md += line + '\n';
    }
    push();
    return out;
  }

  window.chatRender = { ready, parse, exchanges, markdown, block, message, openTranscript, moreChip, ROLES };
})();
