// filed-times.js: which parts of the app are slow to open, by device and day, from
// the files each browser leaves once a day (window.FiledTimes).
//
// kits/traffic-log.js files logs/load-timing/<day>/<browser>.json in
// web-tools-private, and kits/load-timing.js says what is in one. A program that names
// that folder among its measures has it drawn on its Measures tab, and in short on the
// tile of the plot it belongs to (kits/program-measures.js, which loads this file then).
//
//   await read(gh, dir)      the files of the newest DAYS days that have one, each kept in
//                            this browser by its sha, which never changes
//   model(files, opts)       opts { kind, side, own }: see below
//   html(model, opts)        the figure, a string for x-html. A row is a button stamped
//                            data-times-row, a day in it data-times-day
//   tile(model)              the slowest of each device opened more than once, for a tile
//   said(device, model, pick) the sentence over a device's rows
//
// TWO TIMES, NEVER ADDED UP. `kind` is 'drawn', to the view's frame, which is all the
// files before 2026-12-27 have, or 'content', to its first content. Nor are the two ways
// of opening: `side` is 'cold', the view a page load opened on, timed from when the page
// was asked for, or 'warm', one opened inside the page, timed from the tap.
//
// A FILE HOLDS NO SINGLE READING, but for each view its count, sum, largest and a count
// in each of seven steps (LoadTiming.BUCKETS). One or two readings of a day follow from
// the first three exactly. Of more, all but the largest are placed within their step so
// that they add up to the sum, and a figure that rests on them is written with a ~. The
// usual time is the middle reading.
//
// LEFT OUT is what nobody waited for: a reading over LoadTiming.MOST_MS, whose page was on
// no screen (gh-boot.js, "The load-timing ledger", which no longer records one). It is
// taken out of its count, sum and step, and the figure says so. Where what is then left of
// a sum cannot be that few readings, the day's figure for that view goes with it.
(function () {
  const DAYS = 14, CACHE = 'web-tools-load-timing', TALL = 8000;
  const esc = (s) => window.esc(s);
  const secs = (ms) => ms < 1000 ? Math.round(ms) + ' ms' : ms < 60000 ? (ms / 1000).toFixed(1) + ' s' : Math.round(ms / 60000) + ' min';
  const short = (ms) => ms < 9950 ? (ms / 1000).toFixed(1) : String(Math.round(ms / 1000));
  const plural = (n, one) => window.plural(n, one);
  const dayName = (d, o = { month: 'short', day: 'numeric' }) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', o);
  const addDays = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

  // ── The files ─────────────────────────────────────────────────────────────
  async function read(gh, dir) {
    const at = dir.replace(/\/$/, '');
    for (const [name, path] of [['LoadTiming', 'kits/load-timing.js'], ['UserCalls', 'kits/user-calls.js']]) if (!window[name]) await window.gh.load(path);
    const tree = await gh.req('git/trees/' + encodeURIComponent(gh.ref || 'main') + ':' + at + '?recursive=1', window.GH.FRESH);
    const all = (tree.tree || []).filter((e) => e.type === 'blob' && /^\d{4}-\d\d-\d\d\/[^/]+\.json$/.test(e.path)).map((e) => ({ day: e.path.slice(0, 10), sha: e.sha, path: at + '/' + e.path }));
    const newest = all.reduce((m, f) => (f.day > m ? f.day : m), ''), want = all.filter((f) => f.day > addDays(newest || '2000-01-01', -DAYS));
    const store = window.UserCalls.shaStore(CACHE), kept = await store.getMany(want.map((f) => f.sha)).catch(() => new Map()), fresh = [];
    const files = await Promise.all(want.map(async (f) => {
      let text = kept.get(f.sha);
      if (typeof text !== 'string') { text = new TextDecoder().decode(await gh._blobBytes(f.sha)); fresh.push([f.sha, text]); }
      return { ...JSON.parse(text), day: f.day };
    }));
    if (fresh.length) await store.putMany(fresh).catch((e) => window.__note?.(e, { where: 'kits/filed-times.js', why: 'The filed load times are read again next time' }));
    await store.keep(new Set(want.map((f) => f.sha))).catch(() => {});   // an old text left behind changes nothing
    return files;
  }

  // ── One stat as readings ──────────────────────────────────────────────────
  function readings(stat, edges = window.LoadTiming.BUCKETS, most = window.LoadTiming.MOST_MS) {
    let { n, sum, max } = stat;
    const h = [...stat.h], left = [], last = h.length - 1;
    if (max > most) {
      left.push(max);
      n--; sum -= max; h[last]--; max = n === 1 ? sum : null;
      // What the steps below can hold at most says whether the rest of the last one is as long.
      const over = sum - h.slice(0, last).reduce((t, c, i) => t + c * edges[i], 0);
      if (h[last] > 0 && over / h[last] > most) return { values: [], about: false, left: [...left, ...Array(h[last]).fill(null)] };
    }
    if (n <= 0) return { values: [], about: false, left };
    if (n === 1) return { values: [sum], about: false, left };
    if (n === 2 && max != null) return { values: [sum - max, max], about: false, left };
    const at = h.flatMap((c, i) => {
      const lo = i ? edges[i - 1] : 0, hi = Math.max(lo, Math.min(edges[i] ?? max ?? most, max ?? most));
      return Array.from({ length: c }, (_, k) => ({ ms: lo + (hi - lo) * (k + 0.5) / c, lo, hi }));
    });
    if (max != null) at[at.length - 1] = { ms: max, lo: max, hi: max };
    for (let turn = 0; turn < 8; turn++) {
      const off = sum - at.reduce((t, r) => t + r.ms, 0), free = at.filter((r) => (off > 0 ? r.ms < r.hi : r.ms > r.lo));
      if (Math.abs(off) < 1 || !free.length) break;
      for (const r of free) r.ms = Math.max(r.lo, Math.min(r.hi, r.ms + off / free.length));
    }
    return { values: at.map((r) => r.ms), about: true, left };
  }
  const middle = (v) => { const s = [...v].sort((a, b) => a - b), i = s.length / 2; return s.length % 2 ? s[Math.floor(i)] : (s[i - 1] + s[i]) / 2; };
  const figure = (values, about) => ({ n: values.length, usual: middle(values), worst: Math.max(...values), about: about && values.length > 2 });

  // ── The model ─────────────────────────────────────────────────────────────
  function model(files, { kind = '', side = 'cold', own = '' } = {}) {
    const days = [], sorted = files.map((f) => f.day).sort(), first = sorted[0], end = sorted[sorted.length - 1];
    for (let d = first; d && d <= end; d = addDays(d, 1)) days.push(d);
    const has = (k, ds = files) => new Set(ds.filter((f) => Object.keys(f.views?.[k] || {}).length).map((f) => f.day)).size;
    const by = new Map();
    for (const f of files) by.set(f.browserId, [...(by.get(f.browserId) || []), f]);
    // First content once every device has filed one; else the frame, which all have.
    kind ||= [...by.values()].every((fs) => has('content', fs)) ? 'content' : 'drawn';
    const devices = [...by].map(([id, fs]) => {
      const newest = fs.reduce((a, b) => (a.day > b.day ? a : b)), rows = new Map(), left = [];
      for (const f of fs) for (const [k, views] of Object.entries(f.views || {})) for (const [view, sides] of Object.entries(views)) for (const [s, brief] of Object.entries(sides)) {
        const got = readings(brief.stat, f.buckets);
        if (k !== kind || s !== side) continue;
        for (const ms of got.left) left.push({ ms, view, day: f.day });
        if (!got.values.length) continue;
        const row = rows.get(view) || rows.set(view, { view, all: [], about: false, days: {} }).get(view);
        row.all.push(...got.values); row.about ||= got.about;
        row.days[f.day] = figure(got.values, got.about);
      }
      return { id, name: newest.browserNote || newest.browser || newest.device || id, own: id === own, filed: new Set(fs.filter((f) => kind === 'drawn' || f.v >= 2).map((f) => f.day)), left, hidden: fs.reduce((n, f) => n + (f.hidden || 0), 0),
               rows: [...rows.values()].map((r) => ({ view: r.view, days: r.days, ...figure(r.all, r.about) })).sort((a, b) => b.usual - a.usual || b.worst - a.worst),
               waits: waits(fs), opened: openings(fs) };
    });
    for (const d of devices) d.n = d.rows.reduce((n, r) => n + r.n, 0);
    // Two browsers of one kind are told apart by their own names.
    for (const d of devices) if (devices.some((x) => x !== d && x.name === d.name)) d.label = d.name + ' ' + d.id;
    devices.sort((a, b) => b.own - a.own || b.n - a.n);
    return { days, kind, side, devices, kinds: { drawn: has('drawn'), content: has('content') }, failures: failures(files), told: new Set(files.filter((f) => f.v >= 2).map((f) => f.day)) };
  }

  // What a device's slowest page loads waited on, the ten of each day: each wait with how
  // often it was the longest, its usual time, and its share of all their time.
  function waits(files) {
    const loads = files.flatMap((f) => f.loads || []).filter((l) => l.ms <= window.LoadTiming.MOST_MS && l.waits), by = new Map();
    let all = 0;
    for (const l of loads) for (const [name, ms] of Object.entries(l.waits)) {
      if (!(ms >= 0)) continue;   // 'unknown'
      const w = by.get(name) || by.set(name, { name, longest: 0, times: [], files: new Map() }).get(name);
      w.times.push(ms); all += ms;
      if (l.longest !== name) continue;
      w.longest++;
      if (l.on?.file) w.files.set(l.on.file, (w.files.get(l.on.file) || 0) + 1);
    }
    return { n: loads.length, rows: [...by.values()].map((w) => { const ms = w.times.reduce((a, b) => a + b, 0), on = [...w.files].sort((a, b) => b[1] - a[1])[0];
      return { name: w.name, longest: w.longest, usual: middle(w.times), share: all ? ms / all : 0, on: on ? on[0] : '' }; }).sort((a, b) => b.share - a.share) };
  }
  // And its slow taps: how much of their time went by with a read under way.
  function openings(files) {
    const all = files.flatMap((f) => f.openings || []).filter((o) => o.ms <= window.LoadTiming.MOST_MS), ms = all.reduce((n, o) => n + o.ms, 0);
    return { n: all.length, share: ms ? all.reduce((n, o) => n + (o.readMs || 0), 0) / ms : 0 };
  }

  // Each different failure once, as gh-boot.js folds them, by how many days met it.
  function failures(files) {
    const by = new Map();
    for (const f of files) for (const x of f.failures || []) {
      const key = [x.where, x.why, x.message.replace(/\d+/g, '#')].join('\n');
      const was = by.get(key) || by.set(key, { key, where: x.where, why: x.why, message: x.message, job: x.job || '', count: 0, days: new Set(), on: new Set(), views: new Set() }).get(key);
      was.count += x.count; was.days.add(f.day); was.on.add(f.browserNote || f.browser || f.browserId);
      for (const v of x.views || []) was.views.add(v);
    }
    return [...by.values()].sort((a, b) => b.days.size - a.days.size || b.on.size - a.on.size || b.count - a.count);
  }

  // ── In words ──────────────────────────────────────────────────────────────
  // 'map: tests' is a tab of Map. A framed page's view keeps its page's name.
  function label(view, name = (v) => v) {
    const framed = /^([\w.-]+):(.+?) · (.+)$/.exec(view);
    if (framed) return (framed[1] === 'web-tools' ? framed[2].split('/').pop().replace(/\.html$/, '') : framed[1]) + ' · ' + framed[3];
    const [a, ...tab] = view.split(': '), says = name(a) || a;
    return says.charAt(0).toUpperCase() + says.slice(1) + (tab.length ? ': ' + tab.join(': ') : '');
  }
  const about = (f, ms = f.usual) => (f.about ? '~' : '') + secs(ms);
  const TO = { drawn: 'its frame', content: 'its first content' };
  const times = (f) => f.n === 1 ? secs(f.usual) + ' the one time it opened' : 'usually ' + about(f) + ' over ' + f.n + ' openings, ' + secs(f.worst) + ' at worst';
  function said(d, m, pick = null, name) {
    const end = m.days[m.days.length - 1], r = pick && d.rows.find((x) => x.view === pick.view);
    if (r) {
      const day = pick.day || end, on = r.days[day], last = Object.keys(r.days).sort().pop(), who = label(r.view, name);
      const then = (at) => { const f = r.days[at]; return f.n === 1 ? secs(f.usual) : about(f) + ' over ' + f.n + ' openings, ' + secs(f.worst) + ' at worst'; };
      if (on) return who + ' on ' + dayName(day) + ' took ' + then(day) + ' to ' + TO[m.kind] + '.';
      return who + ' was not opened on ' + dayName(day) + (d.filed.has(day) ? '' : ', a day with no such time from this device') + '. Last on ' + dayName(last) + ': ' + then(last) + ' to ' + TO[m.kind] + '.';
    }
    const [top] = d.rows, often = d.rows.find((x) => x.n > 1);
    if (!top) return '';
    return 'Slowest: ' + label(top.view, name) + ', ' + times(top) + (top.n === 1 && often ? '. Of those opened more than once: ' + label(often.view, name) + ', ' + times(often) : '') + '.';
  }

  // ── The drawing ───────────────────────────────────────────────────────────
  const DIM = 'font-mono text-xs text-base-content/60';
  const GRID = 'grid grid-cols-[minmax(0,1fr)_minmax(5rem,1fr)_2.75rem_2.5rem_2.25rem_2.25rem] @xl:grid-cols-[minmax(0,1fr)_minmax(8rem,1.4fr)_3rem_3rem_3rem_2.5rem] gap-x-1.5 items-center';
  // A column a day, as tall as that day's usual time against TALL; a day the view was not
  // opened is a dot, and one with no such time from the device is blank.
  function strip(d, r, m, pick) {
    return `<span class="flex items-end gap-px h-7 min-w-0">` + m.days.map((day) => {
      const f = r.days[day], h = f ? Math.max(6, Math.min(100, f.usual / TALL * 100)) : 0, on = pick?.view === r.view && pick.day === day;
      return `<span class="flex-1 min-w-0 h-full flex flex-col justify-end items-center ${on ? 'bg-primary/15' : ''}" data-times-day="${day}">`
        + (f ? `<span class="w-full rounded-t-[1px] ${f.usual > TALL ? 'bg-primary border-t-2 border-base-content' : 'bg-primary/60'}" style="height:${h.toFixed(1)}%"></span>`
          : d.filed.has(day) ? '<span class="size-0.5 rounded-full bg-base-content/30"></span>' : '') + `</span>`;
    }).join('') + `</span>`;
  }
  function row(d, r, m, { pick, name }) {
    const last = Object.keys(r.days).sort().pop(), picked = pick?.view === r.view && pick.id === d.id;
    const cell = (text, under = '') => `<span class="text-right tabular-nums text-sm leading-4 whitespace-nowrap">${text}${under && `<span class="block ${DIM} leading-4">${under}</span>`}</span>`, usual = (x) => (x.about ? '~' : '') + short(x.usual);
    return `<button type="button" data-times-row="${esc(r.view)}" data-times-device="${esc(d.id)}" aria-pressed="${picked}" class="${GRID} w-full text-left px-1 border-t border-base-200 cursor-pointer hover:bg-base-200/60${picked ? ' bg-primary/10' : ''}">`
      + `<span class="min-w-0 truncate text-sm leading-7">${esc(label(r.view, name))}</span>${strip(d, r, m, picked ? pick : null)}`
      + cell(usual(r.days[last]), dayName(last)) + cell(usual(r)) + cell(short(r.worst)) + `<span class="text-right ${DIM} tabular-nums">${r.n}</span></button>`;
  }
  const left = (d, name) => [
    d.left.length && plural(d.left.length, 'reading') + ' left out, ' + d.left.map((x) => (x.ms ? secs(x.ms) + ' for ' : '') + label(x.view, name) + ' on ' + dayName(x.day)).join(' and ') + ': the page was on no screen',
    d.hidden && plural(d.hidden, 'reading') + ' in a hidden tab left out',
  ].filter(Boolean).join('. ');

  // One table a device, the same at every width: beside each other from 48rem, and on a
  // phone one under the other, the reader's own first.
  function html(m, { pick = null, name, limits = {} } = {}) {
    if (!m.days.length) return '<p class="text-base text-base-content/50">No day is filed yet.</p>';
    const end = m.days[m.days.length - 1], span = dayName(m.days[0]) + ' to ' + (m.days[0].slice(0, 7) === end.slice(0, 7) ? dayName(end, { day: 'numeric' }) : dayName(end));
    const seg = (attr, on, list) => `<span class="join" role="group">${list.map(([k, text]) => `<button type="button" ${attr}="${k}" aria-pressed="${k === on}" class="btn btn-xs sm:btn-sm join-item font-normal cursor-pointer${k === on ? ' btn-active' : ''}">${text}</button>`).join('')}</span>`;
    const head = `<div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 mb-3">`
      + seg('data-times-side', m.side, [['cold', 'Page load'], ['warm', 'Tap']])
      + (m.kinds.content ? seg('data-times-kind', m.kind, [['drawn', 'To the frame'], ['content', 'To first content']]) : `<span class="text-sm text-base-content/60">To the view's frame</span>`)
      + `<span class="${DIM}">${span}, seconds</span></div>`;
    const device = (d) => {
      const n = limits[d.id] || 8, more = d.rows.length - n, says = said(d, m, pick?.id === d.id ? pick : null, name), out = left(d, name);
      return `<section class="@container min-w-0" data-times-of="${esc(d.id)}"><h4 class="font-semibold">${esc(d.label || d.name)}</h4>`
        + `<p class="text-sm leading-5 min-h-15" data-times-said>${esc(says) || (m.side === 'cold' ? 'No view was opened by a page load.' : 'No view was opened by a tap.')}</p>`
        + (d.rows.length ? `<div class="${GRID} px-1 ${DIM}"><span></span><span class="whitespace-nowrap">${dayName(m.days[0])} →</span>`
          + `<span class="text-right">last</span><span class="text-right">usual</span><span class="text-right">worst</span><span class="text-right">opens</span></div>` : '')
        + d.rows.slice(0, n).map((r) => row(d, r, m, { pick, name })).join('')
        + (more > 0 ? `<button type="button" data-times-more="${esc(d.id)}" class="w-full text-left px-1 py-1 border-t border-base-200 text-sm text-base-content/60 hover:bg-base-200/60 cursor-pointer">Show ${more} more</button>` : '')
        + (out ? `<p class="mt-1 text-xs leading-4 text-base-content/60" data-times-left>${esc(out)}.</p>` : '') + `</section>`;
    };
    // The moment each wait ended at, as gh-boot.js names them ("What this load waited on").
    const WAIT = { page: 'the page', library: 'the library', code: 'its code', drawn: 'the frame', content: 'first content', painted: 'largest paint', left: 'the reader left', empty: 'nothing to show', failed: 'said it failed' };
    const loads = (d) => {
      const w = d.waits, o = d.opened;
      return `<section class="min-w-0" data-times-waits="${esc(d.id)}"><h4 class="font-semibold">${esc(d.label || d.name)}</h4>`
        + (w.n || o.n ? '' : '<p class="text-sm text-base-content/60">No file from this device says yet.</p>')
        + (w.n ? `<p class="text-sm leading-5" data-times-waited>Longest wait of ${plural(w.n, 'slow page load')}: ${esc(WAIT[w.rows[0].name] || w.rows[0].name)}, ${Math.round(w.rows[0].share * 100)}% of ${w.n === 1 ? 'its' : 'their'} time.</p>` + w.rows.map((x) =>
          `<div class="grid grid-cols-[6.5rem_minmax(0,1fr)_2.25rem_4.5rem] gap-x-2 items-center border-t border-base-200 text-sm" data-times-wait="${esc(x.name)}"><span class="truncate leading-7">${esc(WAIT[x.name] || x.name)}</span>`
          + `<span class="min-w-0 flex items-center gap-1.5"><span class="h-2 shrink-0 rounded-[2px] bg-primary/60" style="width:${(x.share * 60).toFixed(1)}%"></span><span class="min-w-0 truncate ${DIM}">${esc(x.on)}</span></span>`
          + `<span class="text-right tabular-nums">${short(x.usual)}</span><span class="text-right ${DIM}">${x.longest ? 'longest ' + x.longest : ''}</span></div>`).join('') : '')
        + (o.n ? `<p class="mt-1 text-sm leading-5">${plural(o.n, 'slow tap')}: a read was under way for ${Math.round(o.share * 100)}% of ${o.n === 1 ? 'its' : 'their'} time.</p>` : '') + `</section>`;
    };
    const fails = m.failures, shown = fails.slice(0, limits.failures || 8);
    const failure = (f) => `<div class="grid grid-cols-[minmax(0,1fr)_auto] @xl:grid-cols-[minmax(0,1fr)_8rem_5rem] gap-x-2 items-start border-t border-base-200 py-1" data-times-failure>`
      + `<span class="min-w-0 col-span-2 @xl:col-span-1"><span class="block text-sm leading-5 break-words">${esc(f.why || f.where)}</span><span class="block text-xs leading-4 font-mono text-error break-words line-clamp-2">${esc(f.message)}</span><span class="block truncate ${DIM}">${esc([[...f.on].join(', '), f.job, f.where].filter(Boolean).join(' · '))}</span></span>`
      + `<span class="flex gap-px h-5 items-center">${m.days.map((d) => `<span class="flex-1 min-w-0 flex justify-center">${f.days.has(d) ? '<span class="size-1.5 rounded-full bg-error/70"></span>' : m.told.has(d) ? '<span class="size-0.5 rounded-full bg-base-content/20"></span>' : ''}</span>`).join('')}</span>`
      + `<span class="text-right ${DIM} leading-5 whitespace-nowrap">${plural(f.days.size, 'day')} · ${f.count}×</span></div>`;
    const TWO = 'grid grid-cols-1 @3xl:grid-cols-2 gap-x-10 gap-y-6';
    return `<div data-diagram="filed-times" class="min-w-0">${head}<div class="${TWO}">${m.devices.map(device).join('')}</div>`
      + `<h3 class="mt-7 mb-2 text-base font-semibold">What slow openings waited on</h3><div class="${TWO}">${m.devices.map(loads).join('')}</div>`
      + `<h3 class="mt-7 mb-2 text-base font-semibold">Failures by the days that met them</h3>`
      + (fails.length ? shown.map(failure).join('') + (fails.length > shown.length ? `<button type="button" data-times-more="failures" class="w-full text-left px-1 py-1 border-t border-base-200 text-sm text-base-content/60 hover:bg-base-200/60 cursor-pointer">Show ${Math.min(20, fails.length - shown.length)} more of ${fails.length}</button>` : '')
        : `<p class="text-sm text-base-content/60">No file says yet.</p>`) + `</div>`;
  }

  // The tile: the three slowest views of each device by usual page load, each with how
  // often it opened. One opening has no usual time, so a view opened once is named only
  // where the device opened none twice.
  function tile(m, { name } = {}) {
    if (!m.devices.some((d) => d.rows.length)) return '';
    return `<div class="text-xs leading-5 text-base-content/60" data-times-caption>Views slowest to open, usual time</div>` + m.devices.filter((d) => d.rows.length).map((d) => {
      const often = d.rows.filter((r) => r.n > 1);
      return `<div class="min-w-0" data-times-tile="${esc(d.id)}"><div class="truncate text-xs leading-5 text-base-content/60">${esc(d.label || d.name)}</div>`
        + (often.length ? often : d.rows).slice(0, 3).map((r) => `<div class="flex gap-2 text-sm leading-5"><span class="min-w-0 flex-1 truncate">${esc(label(r.view, name))}</span><span class="shrink-0 ${DIM} leading-5">${r.n === 1 ? 'once' : r.n + ' opens'}</span><span class="shrink-0 tabular-nums font-semibold">${about(r)}</span></div>`).join('') + `</div>`;
    }).join('');
  }

  window.FiledTimes = { DAYS, CACHE, read, readings, model, said, html, tile, label };
})();
