// traffic-openings.js: one opening of a view as a timeline, for the Traffic pane's
// Live page (alpineComponents/traffic-view.js, window.TrafficOpenings).
//
// An opening is a page load, or a view, a tab, the ring or a file opened inside the
// page. Everything drawn comes from the ledgers gh-boot.js keeps in the open page:
// when each opening was asked for, showed its frame and showed its first content
// (window.__loadTiming), the jobs and their reads (window.__jobs, window.__traffic),
// the failures (window.__notes), and the files that ran (window.__loadedScripts).
// The pane loads this file when its Live page is first shown.
//
//   ledgers(w)           what a window has kept, for model()
//   list(lt)             its openings, the newest first
//   model(o, ledgers)    one of them as lanes, in ms from the tap (or, for a page load,
//                        from when the page was asked for):
//                        { wait, end, marks, lanes, left, said }
//   said(o, model, name) the sentence that answers "how long, and what was it doing"
//   html(model, opts)    the drawing, a string for x-html. A lane is a button stamped
//                        data-opening-lane, a bar in it data-opening-bar
//   detail(lane, bar)    what a tap on one says: { title, facts, rows }
//
// THE LANES. The first is the code: the document, the library file, the library
// running, Alpine starting, and any file run since. Then one for each job that was
// under way before the first content, by name, with a bar for each read it made; jobs
// of one name share a lane. Reads no job made come last. A job with more than three
// reads folds those of one folder into one bar with a count.
//
// WHAT THE SENTENCE CLAIMS is about time, not cause: that a read which ended before the
// first content was under way for so much of the wait, or that none was.
(function () {
  const FOLD = 3, LINES = 4;
  const esc = (s) => window.esc(s);
  const secs = (ms) => ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(ms < 9950 ? 1 : 0) + ' s';
  const bytes = (n) => window.Traffic.fmtBytes(n);
  const plural = (n, one) => window.plural(n, one);

  function ledgers(w) {
    const perf = w.performance, entries = (t) => { try { return perf.getEntriesByType(t); } catch (e) { return []; } };
    let load = null;
    try { load = w.__loadOf?.() || null; } catch (e) { /* its library is drawn without where it came from */ }
    return {
      lt: w.__loadTiming || null, jobs: w.__jobs || [], calls: w.__traffic || [], notes: w.__notes || [], scripts: w.__loadedScripts || [],
      sizes: w.__ghFiles || {}, nav: entries('navigation')[0] || null, load,
      library: entries('resource').find((e) => /\/dist\/(app|web-tools)\.js(\?|$)/.test(e.name)) || null,
      origin: perf.timeOrigin, now: perf.now(),
    };
  }

  function list(lt) {
    const by = new Map();
    for (const r of lt?.views || []) {
      if (r.frame) continue;   // a framed page's own, on its own clock
      const key = r.view + '@' + r.ask;
      if (!by.has(key)) by.set(key, { key, view: r.view, ask: r.ask, cold: !!r.cold, frame: null, content: null, outcome: '', hidden: false });
      const o = by.get(key);
      if (r.kind === 'drawn') o.frame = r.ms;
      else if (r.kind === 'content') { o.content = r.ms; o.outcome = r.outcome || 'content'; }
      o.hidden ||= !!r.hidden;
    }
    return [...by.values()].sort((a, b) => b.ask - a.ask);
  }

  // ── The reads, named ──────────────────────────────────────────────────────
  // A read's file by its repository path, or the endpoint it asked.
  function where(e) {
    if (e.via) return { path: e.via, repo: '' };
    const s = String(e.url || ''), api = /^https:\/\/api\.github\.com\/(?:repos\/([^/?#]+\/[^/?#]+)\/?)?([^?#]*)/.exec(s);
    if (!api) return { path: window.Traffic.label(s), repo: '' };
    const file = /^contents\/(.+)$/.exec(api[2]);
    return { path: decodeURIComponent(file ? file[1] : api[2] || '/'), repo: (api[1] || '').split('/').pop() };
  }
  const base = (p) => p.replace(/\/$/, '').split('/').pop() || p;
  // The folder reads are folded by: a dated one by its store, a blob or a commit by its kind.
  const folder = (p) => p.replace(/\/?[^/]*$/, '').replace(/(\/\d{4}(\/\d{2})?|\/\d{4}-\d{2}-\d{2})+$/, '') || p;

  const union = (spans) => {
    let ms = 0, to = -Infinity;
    for (const [a, b] of spans.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0])) { ms += Math.max(0, b - Math.max(a, to)); to = Math.max(to, b); }
    return ms;
  };

  // A lane's bars: each read alone, or those of one folder as one. A read half as long
  // again as any other is never folded away.
  function bars(items) {
    const one = (r) => ({ from: r.from, to: r.to, label: r.short, n: 1, items: [r], failed: r.failed });
    const fold = (rs, label) => ({ from: Math.min(...rs.map((r) => r.from)), to: Math.max(...rs.map((r) => r.to)), n: rs.length, items: rs,
                                   label: rs.length + ' × ' + label, failed: rs.some((r) => r.failed) });
    let out = items.map(one);
    if (items.length > FOLD) {
      const by = new Map(), [a, b] = [...items].sort((p, q) => (q.to - q.from) - (p.to - p.from)), alone = a.to - a.from >= 1.5 * (b.to - b.from) ? a : null;
      for (const r of items) if (r === alone) by.set(r, [r]); else by.set(r.folder, [...(by.get(r.folder) || []), r]);
      out = [...by].map(([f, rs]) => rs.length === 1 ? one(rs[0]) : fold(rs, f));
      if (out.length > LINES) {
        const long = [...out].sort((a, b) => (b.to - b.from) - (a.to - a.from)), rest = long.slice(LINES - 1).flatMap((b) => b.items);
        out = [...long.slice(0, LINES - 1), fold(rest, 'other reads')];
      }
    }
    return out.sort((a, b) => a.from - b.from);
  }

  // ── The model ─────────────────────────────────────────────────────────────
  function model(o, L) {
    const wall = (t) => t - L.origin - o.ask;          // a ledger's wall time
    const now = L.now - o.ask, wait = o.content ?? o.frame ?? 0;
    const lanes = [], next = (L.lt?.views || []).map((r) => r.ask - o.ask).filter((d) => d > wait).sort((a, b) => a - b)[0] ?? Infinity;

    // The code. A page load's is its document, its library and what they started; a tap's,
    // the files run since.
    const code = [], ran = (from, to) => L.scripts.filter((f) => f.status === 'ok' && wall(f.t) >= from && wall(f.t) < to);
    const size = (f) => L.sizes['lib/' + f.path]?.bytes ?? null;
    const asRead = (f) => ({ from: wall(f.t), to: Math.max(wall(f.t), wall(f.endT || f.t)), short: base(f.path), path: 'lib/' + f.path, folder: 'files run', size: size(f), by: f.by?.file || '', kind: 'code' });
    if (o.cold) {
      const { ran: began, alpine } = L.lt || {}, first = o.frame ?? wait;
      if (L.nav?.responseEnd) code.push({ from: 0, to: L.nav.responseEnd, short: 'the page', path: 'the page itself', size: L.nav.encodedBodySize || null, download: true, kind: 'code' });
      if (L.library?.responseEnd) code.push({ from: L.library.startTime, to: L.library.responseEnd, short: 'the library', path: new URL(L.library.name).pathname, download: true, kind: 'code',
        size: L.library.encodedBodySize || null, came: { network: 'from the network', cache: "from the browser's cache", checked: 'a kept copy, checked' }[L.load?.library?.from] || '' });
      if (began != null) code.push({ from: began, to: alpine ?? first, short: 'its code', path: plural(ran(began - 5, alpine ?? first).length, 'file') + ' run', size: null, kind: 'code' });
      if (alpine != null && first > alpine) code.push({ from: alpine, to: first, short: 'Alpine, to the frame', path: 'Alpine starts the page and draws its frame', size: null, kind: 'code' });
      if (code.length) lanes.push({ key: 'code', name: 'Code', kind: 'code', bars: code.sort((a, b) => a.from - b.from).map((r) => ({ from: r.from, to: r.to, label: r.short, n: 1, items: [r] })) });
    } else {
      const files = ran(0, Math.min(next, Math.max(wait, 1))).map(asRead);
      if (files.length) lanes.push({ key: 'code', name: 'Code', kind: 'code', bars: bars(files) });
    }

    const read = (e) => {
      const { path, repo } = where(e), over = e.status || e.error;
      return { from: wall(e.t), to: over ? wall(e.t) + e.ms : now, short: base(path), path, repo, folder: folder(path), size: e.wire, by: e.caller || '', running: !over,
               write: window.Traffic.isWrite(e), status: e.status, failed: !!over && window.Traffic.isFailed(e), said: e.error || e.msg || '', view: e.where, kind: 'read' };
    };
    // Under way before the first content, or, where that came at once, begun soon after.
    const until = o.content == null ? wait + 1000 : wait, during = (from, to) => to > 0 && from <= until;
    const byName = new Map();
    for (const j of L.jobs) {
      const from = wall(j.t), to = j.end ? wall(j.end) : now;
      if (!during(from, to)) continue;
      const lane = byName.get(j.name) || byName.set(j.name, { key: 'job:' + j.name, name: j.name, kind: 'job', n: 0, ids: new Set(), causes: new Set(), spans: [], failed: '', running: false }).get(j.name);
      lane.n++; lane.ids.add(j.id); lane.spans.push([from, to]);
      if (j.cause) lane.causes.add(j.cause);
      if (j.state === 'running') lane.running = true;
      if (j.state === 'failed') lane.failed = j.error || j.result?.error || 'failed';
    }
    for (const lane of byName.values()) {
      lane.from = Math.min(...lane.spans.map(([a]) => a)); lane.to = Math.max(...lane.spans.map(([, b]) => b));
      lane.bars = bars(L.calls.filter((e) => lane.ids.has(e.job)).map(read));
    }
    const free = L.calls.filter((e) => e.job == null && !e.frame).map(read).filter((r) => during(r.from, r.to));
    lanes.push(...[...byName.values()].sort((a, b) => a.from - b.from));
    if (free.length) lanes.push({ key: 'free', name: 'Not in a job', kind: 'free', bars: bars(free) });
    for (const l of lanes) {
      l.from ??= Math.min(...l.bars.map((b) => b.from)); l.to ??= Math.max(...l.bars.map((b) => b.to));
      l.items = l.bars.flatMap((b) => b.items);
      l.size = l.items.reduce((n, r) => n + (r.size || 0), 0);
      l.fails = [];
    }

    // To the end of what began in the wait, but never more than twice the wait past it, and
    // not into the next opening.
    const last = Math.max(wait, ...lanes.map((l) => l.to)), end = Math.max(wait * 1.1, Math.min(last, wait * 3, next), 1);
    const loose = [];
    for (const n of L.notes) {
      const at = [n.t, n.last].map(wall).find((t) => t >= 0 && t <= end);
      if (at == null) continue;
      const f = { at, why: n.why || n.where, message: n.message, where: n.where };
      (lanes.find((l) => l.name === n.job)?.fails || loose).push(f);
    }
    if (loose.length) lanes.push({ key: 'loose', name: 'Failed outside a job', kind: 'free', bars: [], items: [], size: 0, from: Math.min(...loose.map((f) => f.at)), to: Math.max(...loose.map((f) => f.at)), fails: loose });
    // A job whose failure nothing noted.
    for (const l of lanes) if (l.failed && !l.fails.length && l.to <= end) l.fails.push({ at: l.to, why: '', message: l.failed, where: '' });

    // What the wait was spent on: the longest read that ended in it, or with nothing under way.
    const waited = [], done = (b) => b.to <= wait + 5, clip = (b) => [Math.max(0, b.from), Math.min(wait, b.to)];
    for (const l of lanes) for (const b of l.bars) {
      const own = b.items.filter((r) => (r.kind === 'read' || r.download) && done(r));
      if (!own.length) continue;
      // Of a fold, the one read that filled nearly all of it.
      const ms = union(own.map(clip)), one = own.find((r) => union([clip(r)]) >= 0.9 * ms);
      waited.push({ ms, what: one ? one.short : own.length + ' files of ' + own[0].folder, many: !one, download: own[0].download, spans: own.map(clip) });
    }
    const top = waited.sort((a, b) => b.ms - a.ms)[0] || null, idle = Math.max(0, wait - union(waited.flatMap((x) => x.spans)));
    // The lanes shown first: the code, the three with most of the wait in their reads, those
    // that failed, then the rest by how much of the wait they filled.
    for (const l of lanes) l.weight = union(l.kind === 'job' ? l.spans.map(([from, to]) => clip({ from, to })) : l.bars.map(clip)) + (l.fails.length ? 1e9 : 0);
    const read3 = lanes.map((l) => [union(l.items.filter((r) => r.kind === 'read' && done(r)).map(clip)), l]).filter(([ms]) => ms > 0).sort((a, b) => b[0] - a[0]).slice(0, 3);
    for (const [ms, l] of read3) l.weight = 2e9 + ms;
    if (lanes[0]?.key === 'code') lanes[0].weight = Infinity;
    const kept = L.calls[0], left = !!kept && kept.n > 1 && wall(kept.t) > 0;
    return { wait, end, frame: o.frame, content: o.content, outcome: o.outcome, lanes, left, top, idle, fails: lanes.flatMap((l) => l.fails.map((f) => ({ ...f, lane: l.name }))) };
  }

  function said(o, m, name) {
    const since = o.cold ? ' after the page was asked for' : ' after the tap';
    const parts = [];
    if (o.content == null) parts.push(name + ' showed its frame ' + secs(m.wait) + since + '. Its first content is not timed.');
    else {
      const what = { failed: ' said it could not load ', empty: ' said it has nothing to show ' }[o.outcome] || ' showed its first content ';
      const of = m.top && m.top.ms >= m.idle ? '; for ' + secs(m.top.ms) + ' of that ' + m.top.what + (m.top.many ? ' were' : ' was') + ' being ' + (m.top.download ? 'fetched' : 'read')
        : m.idle >= 1 ? '; ' + (m.idle > m.wait * 0.99 ? 'nothing was being read' : 'for ' + secs(m.idle) + ' of that nothing was being read') : '';
      parts.push(name + what + secs(m.wait) + since + of + '.');
    }
    if (o.hidden) parts.push('The page was out of sight for part of it.');
    return parts.join(' ');
  }

  // ── The drawing ───────────────────────────────────────────────────────────
  // The same lanes at every width: where the pane is narrow a lane's name stands over its
  // track, and from 36rem beside it. The axis is the opening, so nothing scrolls sideways.
  const GRID = 'grid grid-cols-[minmax(0,1fr)_auto] @xl:grid-cols-[11rem_minmax(0,1fr)_6.5rem] gap-x-2 px-1.5';
  const DIM = 'font-mono text-[11px] text-base-content/60';
  const TRACK = 'relative col-span-2 @xl:col-span-1 order-3 @xl:order-2 min-w-0';
  const step = (end) => { const raw = end / 4, mag = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw); };
  const tick = (ms, by) => ms === 0 ? '0' : ms < 1000 && by < 1000 ? Math.round(ms) + ' ms' : +(ms / 1000).toFixed(2) + ' s';

  function html(m, { limit = 8 } = {}) {
    const x = (ms) => Math.max(0, Math.min(100, ms / m.end * 100)), at = (v) => +v.toFixed(2);
    const show = new Set([...m.lanes].sort((a, b) => b.weight - a.weight).slice(0, limit)), lanes = m.lanes.filter((l) => show.has(l));
    const line = (ms, cls) => ms == null ? '' : `<span class="absolute inset-y-0 w-px ${cls}" style="left:${at(x(ms))}%"></span>`;
    const FRAME = 'border-l border-dashed border-base-content/50', CONTENT = 'bg-base-content';
    const marks = line(m.content == null ? m.frame : m.frame !== m.content ? m.frame : null, FRAME) + line(m.content, CONTENT);
    // A bar with its name in it, or beside it on the side that has room, on the track's
    // own ground, so that the frame, content and failure lines pass behind the name. A track is no
    // narrower than 340 px, and a letter no wider than 6.7.
    const bar = (b, i, tone) => {
      const l = x(b.from), r = x(b.to), w = Math.max(0.4, r - l), need = (b.label.length * 6.7 + 8) / 340 * 100;
      const side = w >= need ? 'in' : 100 - r >= need ? 'right' : l >= need ? 'left' : 'in';
      const text = `<span class="absolute inset-y-0 z-20 max-w-full truncate leading-[14px] text-[11px] font-mono pointer-events-none ${side === 'in' ? 'text-base-content' : 'bg-base-100 text-base-content/70'}" style="${side === 'left' ? `right:${at(100 - l)}%;padding-right:4px` : `left:${at(side === 'right' ? r : l)}%;padding-left:4px` + (side === 'in' ? `;max-width:${at(100 - l)}%` : '')}">${esc(b.label)}</span>`;
      return `<span class="relative block h-[14px] mt-px" data-opening-bar="${i}"><span class="absolute inset-y-[2px] bg-base-100" style="left:${at(l)}%;width:${at(w)}%"><span class="block h-full rounded-[2px] ${b.failed ? 'bg-error/50' : tone}"></span></span>${text}</span>`;
    };
    const lane = (l) => {
      const tone = l.kind === 'code' ? 'bg-base-content/25' : 'bg-primary/40';
      const spans = l.kind === 'job' ? l.spans.map(([a, b]) => `<span class="absolute top-0 h-0.5 bg-base-300" style="left:${at(x(a))}%;width:${at(Math.max(0.4, x(b) - x(a)))}%"></span>`).join('') : '';
      const fig = [l.size ? bytes(l.size) : '', l.kind === 'code' && m.content != null ? '' : l.running ? 'running' : secs(l.to - l.from)].filter(Boolean).join(' · ');
      const flags = l.fails.map((f) => `<span class="absolute inset-y-0 z-10 w-0.5 -ml-px bg-error" style="left:${at(x(f.at))}%"></span>`).join('');
      const says = l.fails.slice(0, 2).map((f) => f.why || f.message).concat(l.fails.length > 2 ? 'and ' + (l.fails.length - 2) + ' more' : []);
      return `<button type="button" data-opening-lane="${esc(l.key)}" class="${GRID} w-full text-left py-0.5 items-start cursor-pointer hover:bg-base-200/60 aria-expanded:bg-primary/10" aria-expanded="false">`
        + `<span class="order-1 min-w-0 truncate leading-4">${esc(l.name)}${l.n > 1 ? ` <span class="${DIM}">${l.n}×</span>` : ''}</span>`
        + `<span class="order-2 @xl:order-3 ${DIM} leading-4 tabular-nums text-right whitespace-nowrap">${esc(fig)}</span>`
        + `<span class="${TRACK} isolate block min-h-[15px] pt-0.5 bg-base-100">${spans}${marks}${flags}${l.bars.map((b, i) => bar(b, i, tone)).join('')}</span>`
        + says.map((t, i) => `<span class="order-4 col-span-2 @xl:col-span-1 @xl:col-start-2 min-w-0 truncate leading-4 text-error" data-opening-fail>${i < 2 ? '<i class="ph-fill ph-x-circle"></i> ' : ''}${esc(t)}</span>`).join('')
        + `</button>`;
    };
    const by = step(m.end), ticks = Array.from({ length: Math.floor(m.end / by * 0.97) + 1 }, (_, i) => i * by);
    const key = (mark, text) => `<span class="inline-flex items-center gap-1 whitespace-nowrap"><span class="inline-block h-3 w-0 ${mark}"></span>${text}</span>`;
    const legend = [m.frame != null && key('border-l border-dashed border-base-content/50', 'frame ' + secs(m.frame)),
      m.content != null && key('border-l border-base-content', ({ failed: 'said it failed ', empty: 'said it is empty ' }[m.outcome] || 'first content ') + secs(m.content))].filter(Boolean);
    return `<div data-diagram="opening-timeline" class="min-w-0">`
      + `<div class="flex flex-wrap gap-x-3 px-1.5 ${DIM}" data-opening-marks>${legend.join('')}${m.fails.length ? `<span class="inline-flex items-center gap-1 whitespace-nowrap text-error"><i class="ph-fill ph-x-circle"></i>${m.fails.length} failed</span>` : ''}</div>`
      + `<div class="${GRID}" aria-hidden="true"><span class="hidden @xl:block order-1"></span><span class="${TRACK} block h-4 border-b border-base-300">${ticks.map((t, i) => `<span class="absolute bottom-0 ${DIM} leading-4 whitespace-nowrap ${i ? '-translate-x-1/2' : ''}" style="left:${at(x(t))}%">${tick(t, by)}</span>`).join('')}</span></div>`
      + lanes.map(lane).join('')
      + (m.left ? `<p class="px-1.5 ${DIM}">Its first reads have scrolled out of the 400 kept</p>` : '')
      + (m.lanes.length > lanes.length ? `<button type="button" data-opening-more class="w-full text-left px-1.5 py-0.5 border-t border-base-200 ${DIM} hover:bg-base-200/60 cursor-pointer">Show ${Math.min(12, m.lanes.length - lanes.length)} more of ${m.lanes.length}</button>` : '')
      + `</div>`;
  }

  // What a tap on a lane or one of its bars says: what it is, who asked, how long, how much
  // came, and each file. `causes` are the words the pane has for what began a job.
  function detail(l, i, { cause = (c) => c, view = (v) => v } = {}) {
    const b = l.bars[i] || null, rs = (b ? b.items : l.items), own = [...l.bars.flatMap((x) => x.items)];
    const callers = [...new Set(own.map((r) => r.by).filter(Boolean))], views = [...new Set(own.map((r) => r.view).filter(Boolean))].map(view);
    const facts = [
      l.kind === 'job' && l.causes.size && ['Began on', [...l.causes].map(cause).join(', ')],
      callers.length && ['Asked by', callers.join(', ')],
      views.length && ['While on', views.join(', ')],
      ['From', secs(Math.max(0, (b || l).from)) + ' to ' + secs((b || l).to)],
      rs.length > 1 && ['Files', String(rs.length)],
      rs.some((r) => r.size) && ['Came', bytes(rs.reduce((n, r) => n + (r.size || 0), 0))],
    ].filter(Boolean);
    return { title: l.name, facts, fails: l.fails,
             rows: [...rs].sort((p, q) => (q.to - q.from) - (p.to - p.from)).map((r) => ({ path: r.path, repo: r.repo || '', came: r.came || '', ms: secs(r.to - r.from), size: r.size ? bytes(r.size) : '', failed: r.failed ? r.said || String(r.status) : '', status: r.status === 404 ? 'not found' : r.running ? 'still out' : '' })) };
  }

  window.TrafficOpenings = { ledgers, list, model, said, html, detail, secs };
})();
