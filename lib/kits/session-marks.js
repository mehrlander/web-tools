// session-marks.js — a branch's sessions as one Claude mark.
//
// A branch worked by one session shows the plain mark, a link to that session.
// A branch worked by two or more shows one mark with the count beside it, and
// the mark opens a menu with an entry per session, newest first. Each entry
// opens the session on claude.ai in a new tab, as the plain mark does, and
// carries a second link to the session's record page (pages/session.html).
//
// Two surfaces draw it and both read this file, so they cannot drift apart
// again: the branch takeover (alpineComponents/branch-brief.js, both its own
// header and the deck header it moves into) and the Activity list's branch
// row (alpineComponents/estate.js). Settled in the inquiry
// tracker/inquiries/branch-sessions-kwcu6s.md.
//
// The session list is the branch's own, newest first, as BranchStatus.sessionsIn
// returns it: claude.ai URLs and nothing more. What names an entry comes from the
// caller, which holds the registry's sessions cache rows (RepoSessionsCache):
//
//   rows      the cache's rows; a row is matched by the session id inside its
//             `agent` URL, and lends `title`, `day` and `id` (the short id the
//             record page resolves). A session with no row is named by its
//             position and offers no record link, since the record page's short
//             id is not derivable from the claude.ai URL.
//   programs  the programs' declarations ({ label, session }); a session that is
//             a program's standing session is named by that seat. Defaults to
//             the shell's sidebarPrograms.
//
//   sessionMarks.entries(urls, o?) -> [{ url, page, label, day }]
//   sessionMarks.html(urls, o?)    -> markup, for x-html
//   sessionMarks.el(urls, o?)      -> a node, for a DOM kit's append()
//
// Rendering options: `mark` (the mark's classes), `btn` (the control's
// classes), `title` (the single mark's tooltip, which only the caller can word,
// since it states where the link came from), `note` (appended to the count's
// tooltip), `start` (open the menu rightward, for a mark at a row's left
// edge). The menu is a daisyUI `details.dropdown`, the form of the GitHub menu
// beside it in the takeover; a click outside closes any open one.
//
// Read at render time, like claude-mark.js, so a BOOT entry is sufficient.
(() => {
  const PAGE = 'https://mehrlander.github.io/web-tools/pages/session.html#id=';
  const esc = (s) => window.esc(s);   // lib/vanilla-bundle.js, loaded earlier in BOOT
  const keyOf = (u) => (/session_([A-Za-z0-9]+)/.exec(String(u || '')) || [])[1] || '';
  const mark = (cls) => window.claudeMark?.svg?.({ cls }) || '';

  function entries(urls, o = {}) {
    const list = (urls || []).filter(Boolean);
    const rows = new Map();
    for (const r of o.rows || []) { const k = keyOf(r?.agent); if (k && !rows.has(k)) rows.set(k, r); }
    const seats = new Map();
    for (const p of o.programs || window.__shell?.sidebarPrograms || []) {
      const k = keyOf(p?.session); if (k) seats.set(k, p.label || p.name || '');
    }
    return list.map((url, i) => {
      const k = keyOf(url), r = rows.get(k), seat = seats.get(k);
      const label = seat ? seat + ' standing session'
                  : (r?.title || r?.topicTitle || r?.ask || '').trim()
                  || 'Session ' + (i + 1) + ' of ' + list.length;
      return { url, label, day: r?.day || '', page: r?.id ? PAGE + encodeURIComponent(r.id) : '' };
    });
  }

  function html(urls, o = {}) {
    const es = entries(urls, o);
    if (!es.length) return '';
    const markCls = o.mark || 'w-4 h-4 shrink-0';
    const btn = o.btn || 'btn btn-sm btn-ghost';
    if (es.length === 1) {
      const t = esc(o.title || 'Open the session that authored this branch');
      return `<a href="${esc(es[0].url)}" target="_blank" rel="noopener" class="${btn}"`
        + ` data-title-tip="${t}" aria-label="${t}">${mark(markCls)}</a>`;
    }
    const t = esc('Worked across ' + es.length + ' sessions: choose one' + (o.note ? ' ' + o.note : ''));
    const close = `onclick="this.closest('details').open=false"`;
    const items = es.map((e) => `<li class="flex-row flex-nowrap items-center">`
      + `<a href="${esc(e.url)}" target="_blank" rel="noopener" ${close} class="grow min-w-0 gap-2 flex-nowrap"`
      + ` data-title-tip="Open this session on claude.ai">`
      + mark('w-3.5 h-3.5 shrink-0')
      + `<span class="line-clamp-2 min-w-0 leading-snug">${esc(e.label)}</span>`
      + `<span class="grow"></span>`
      + `<span class="font-mono text-xs opacity-50 shrink-0">${esc(e.day)}</span></a>`
      + (e.page ? `<a href="${esc(e.page)}" target="_blank" rel="noopener" ${close} class="shrink-0 px-2"`
        + ` data-title-tip="This session's record page" aria-label="This session's record page">`
        + `<i class="ph ph-chat-text text-base opacity-60"></i></a>` : '')
      + `</li>`).join('');
    return `<details class="dropdown ${o.start ? 'dropdown-start' : 'dropdown-end'}" data-session-marks>`
      + `<summary class="${btn} gap-0.5 flex-nowrap cursor-pointer list-none [&::-webkit-details-marker]:hidden"`
      + ` data-title-tip="${t}" aria-label="${t}">${mark(markCls)}`
      + `<span class="font-mono text-xs leading-none" style="color:${window.claudeMark?.CLAY || '#d97757'}">${es.length}</span></summary>`
      + `<ul class="dropdown-content menu menu-sm z-30 mt-1 w-96 max-w-[calc(100vw-1rem)] rounded-box border border-base-200 bg-base-100 p-1 shadow-lg">`
      + items + `</ul></details>`;
  }

  function el(urls, o) {
    const box = document.createElement('div');
    box.innerHTML = html(urls, o);
    return box.firstElementChild;
  }

  // One listener for every menu on the page: a click outside an open menu
  // closes it, as a menu is expected to.
  document.addEventListener('click', (e) => {
    for (const d of document.querySelectorAll('details[data-session-marks][open]')) {
      if (!d.contains(e.target)) d.open = false;
    }
  });
  // An opened menu is moved sideways to stay on screen. The mark sits at a
  // row's left edge in the list and mid-header in the takeover on a phone, so
  // no one alignment fits every place it is drawn.
  document.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!d?.matches?.('details[data-session-marks]') || !d.open) return;
    const ul = d.querySelector('ul');
    if (!ul) return;
    ul.style.translate = '';
    const r = ul.getBoundingClientRect(), vw = document.documentElement.clientWidth, pad = 8;
    const dx = r.left < pad ? pad - r.left : r.right > vw - pad ? vw - pad - r.right : 0;
    if (dx) ul.style.translate = Math.round(dx) + 'px 0';
  }, true);

  window.sessionMarks = { entries, html, el };
})();
