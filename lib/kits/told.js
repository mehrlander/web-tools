// told.js: what a model is told at one or more stages of a process. For each
// stage: the instruction word for word, with a mark where the caller puts its
// material, the model that answers, the size limits, the words a second try
// adds, and a door to the stage's real cases.
//
//   Told.usable(stages)        whether every stage has an id, a title and a text
//   Told.html(stages, opts)    the stages, one shown, under a row of names
//   Told.open(stage, opts)     its real cases in the Swipe Deck takeover
//
// html() opts: at, the id of the stage to show; data, the repository and ref
// that hold the cases, as owner/repo@ref.
//
// A stage is { id, title, icon, model, routes?: [{ route, model, when, used?,
// said? }], file, text, slots: { name: { label, icon } }, limits: [{ icon,
// label, value, unit?, route? }], also?: [{ when, text }], cases?, trial? }, and
// `⟦name⟧` in a text marks a slot. `routes` are the ways to a model, `api` or
// `worker`, with what picks each; the one the published answers record is
// `used`, and `said` counts them. A limit with a `route` holds on that route
// alone, and is drawn faint where another is in use. The writer is
// web-tools-private:programs/background/gemini_told.py. `cases` is the path of
// an inspection/1 payload, `trial` the model that answered them when they are a
// trial, drawn by pages/inspection.html in a frame, beside
// the instruction where the pane is wide.
//
// One listener on the document answers the names and the door, so a caller may
// put the HTML anywhere, a takeover included.
(() => {
  const esc = s => window.esc(s ?? '');
  const ph = v => /^ph-[a-z0-9-]+$/.test(v || '') ? v : 'ph-dot';
  const num = v => Number(v).toLocaleString('en-US');
  const BYID = new Map();
  const usable = stages => Array.isArray(stages) && stages.length > 0 && stages.every(s => s?.id && s.title && typeof s.text === 'string');

  const slotHtml = (s, name) => { const x = s.slots?.[name] || { label: name, icon: 'ph-brackets-curly' };
    return `<span data-told-slot="${esc(name)}" class="inline-flex max-w-full items-center gap-1 rounded-md bg-slate-200 px-1.5 font-semibold text-slate-900"><i class="ph ${ph(x.icon)} shrink-0" aria-hidden="true"></i>${esc(x.label)}</span>`; };
  // The words as they are, Markdown marks included; a heading line is bold.
  // A line broken only to keep the script narrow runs on here.
  const wordsHtml = (s, text) => text.replace(/([^\n]{60,}[\w,.;:)])\n(?=[A-Za-z])/g, '$1 ').split(/(⟦\w+⟧)/).map((p, i) => i % 2 ? slotHtml(s, p.slice(1, -1))
    : esc(p).replace(/^#{1,4} .*$/gm, m => `<b class="font-semibold text-slate-900">${m}</b>`)).join('');
  const WORDS = 'whitespace-pre-wrap [overflow-wrap:anywhere] text-base leading-6.5 text-slate-800';

  const limitsHtml = s => {
    const most = Math.max(1, ...(s.limits || []).filter(l => l.unit === 'characters').map(l => l.value));
    const used = s.routes?.find(r => r.used)?.route, faint = l => l.route && used && l.route !== used ? 'opacity-55' : '';
    return (s.limits || []).map(l => `<div class="contents"><i class="ph ${ph(l.icon)} text-lg text-slate-500 ${faint(l)}" aria-hidden="true"></i><span class="min-w-0 ${faint(l)}">${esc(l.label)}</span>
      <span class="hidden @sm:block h-2 rounded-sm ${faint(l)} ${l.unit === 'characters' ? 'bg-slate-100' : ''}" aria-hidden="true">${l.unit === 'characters' ? `<span style="width:${Math.max(1, 100 * l.value / most)}%" class="block h-full rounded-sm bg-slate-400"></span>` : ''}</span>
      <span class="text-right tabular-nums ${faint(l)}"><b class="font-semibold">${num(l.value)}</b> ${esc(l.unit || '')}</span></div>`).join('');
  };
  const WAYS = { api: ['ph-key', 'API'], worker: ['ph-laptop', 'text worker'] };
  // One line to a route, the one in use first and strong.
  const modelHtml = s => s.routes ? `<ul data-told-routes class="flex min-w-0 flex-col gap-1.5">${s.routes.map(r => { const [icon, name] = WAYS[r.route] || ['ph-robot', r.route];
      return `<li data-told-route="${esc(r.route)}" ${r.used ? 'data-used' : ''} class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm ${r.used ? 'text-slate-900' : 'text-slate-500'}">
        <i class="ph ${icon} text-xl ${r.used ? 'text-primary' : ''}" aria-hidden="true"></i><span class="${r.used ? 'text-base font-semibold' : ''}">${esc(r.model)}</span><span>${esc(name)}, ${esc(r.when)}</span>
        ${r.used ? `<span class="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-1.5 font-semibold text-emerald-900"><i class="ph ph-check" aria-hidden="true"></i>in use${r.said ? ': ' + esc(r.said) : ''}</span>` : ''}</li>`; }).join('')}</ul>`
    : `<div class="flex flex-wrap items-center gap-x-4 gap-y-1"><span class="inline-flex items-center gap-1.5 font-semibold text-slate-900"><i class="ph ph-robot text-xl text-primary" aria-hidden="true"></i>${esc(s.model)}</span></div>`;

  const stageHtml = (s, o, on) => `<div data-told-stage="${esc(s.id)}" ${on ? '' : 'hidden'} class="flex flex-col gap-3">
      <div class="flex flex-wrap items-center justify-between gap-2">${modelHtml(s)}
        ${s.cases ? `<span class="flex flex-wrap items-center gap-2">${s.trial ? `<span class="inline-flex items-center gap-1 text-sm text-amber-800" data-title-tip="These cases are a trial on ${esc(s.trial)}, not the daemon's runs"><i class="ph ph-flask text-lg" aria-hidden="true"></i>trial on ${esc(s.trial)}</span>` : ''}${o.bare ? '' : `<button type="button" data-told-cases="${esc(s.id)}" data-told-data="${esc(o.data || '')}" class="btn btn-primary btn-sm max-sm:h-11 max-sm:order-first gap-1.5"><i class="ph ph-columns text-lg" aria-hidden="true"></i>Real cases</button>`}</span>` : ''}</div>
      <div class="@container max-sm:order-last"><div class="grid grid-cols-[auto_minmax(0,1fr)_auto] @sm:grid-cols-[auto_auto_minmax(2rem,1fr)_auto] items-center gap-x-2 gap-y-1 text-sm text-slate-700">${limitsHtml(s)}</div></div>
      <div data-told-words class="rounded-lg border border-slate-300 bg-white px-3.5 py-3 ${WORDS}">${wordsHtml(s, s.text)}</div>
      ${(s.also || []).map(a => `<div class="flex flex-col gap-1.5"><p class="flex items-start gap-1.5 text-sm font-semibold text-amber-800"><i class="ph ph-arrow-bend-down-right text-lg" aria-hidden="true"></i>${esc(a.when)}</p>
        <div data-told-words class="rounded-lg border border-amber-600 bg-white px-3.5 py-3 ${WORDS}">${wordsHtml(s, a.text)}</div></div>`).join('')}
    </div>`;

  const html = (stages, o = {}) => {
    for (const s of stages) BYID.set(s.id, s);
    const at = stages.some(s => s.id === o.at) ? o.at : stages[0].id;
    return `<div data-told data-diagram="told-stage" class="flex min-w-0 flex-col gap-3 text-slate-700">
      ${stages.length > 1 ? `<div role="tablist" aria-label="Instructions" class="scroll-strip flex w-fit max-w-full items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5 max-sm:overflow-x-auto max-sm:[scrollbar-width:none] sm:flex-wrap">${stages.map(s => `<button type="button" role="tab" data-told-pick="${esc(s.id)}" aria-selected="${s.id === at}"
        class="inline-flex shrink-0 whitespace-nowrap min-h-8 max-sm:min-h-9 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-base-content/60 transition-colors hover:text-base-content aria-selected:bg-base-100 aria-selected:text-primary aria-selected:shadow-sm"><i class="ph ${ph(s.icon)} text-base" aria-hidden="true"></i>${esc(s.title)}</button>`).join('')}</div>` : ''}
      ${stages.map(s => stageHtml(s, o, s.id === at)).join('')}</div>`;
  };

  // The page that draws the cases, from this page's own site, on the same ref
  // of the library.
  const frameUrl = (s, data) => {
    const u = new URL('../pages/inspection.html', location.href), use = new URLSearchParams(location.search).get('use');
    if (use) u.searchParams.set('use', use);
    u.hash = 'src=' + data + ':' + s.cases;
    return u.href;
  };
  const open = (s, o = {}) => window.swipeDeck?.open({
    count: 1, title: s.title, icon: 'ph-columns', slideScroll: false, innerClass: 'h-full w-full min-w-0', slideClass: '@container',
    render: (i, el) => {
      el.innerHTML = `<div class="grid h-full min-h-0 grid-cols-1 @min-[1500px]:grid-cols-[minmax(0,1fr)_minmax(0,2.6fr)]">
        <div class="hidden min-h-0 overflow-y-auto border-r border-base-300 p-4 @min-[1500px]:block">${html([s], { bare: true })}</div>
        <iframe src="${esc(frameUrl(s, o.data))}" title="${esc(s.title)}: real cases" class="block h-full w-full border-0 bg-base-200"></iframe></div>`;
    },
  });

  document.addEventListener('click', e => {
    const pick = e.target.closest?.('[data-told-pick]'), door = e.target.closest?.('[data-told-cases]');
    if (door) return void open(BYID.get(door.dataset.toldCases), { data: door.dataset.toldData });
    if (!pick) return;
    const root = pick.closest('[data-told]');
    for (const b of root.querySelectorAll('[data-told-pick]')) b.setAttribute('aria-selected', String(b === pick));
    for (const el of root.querySelectorAll('[data-told-stage]')) el.hidden = el.dataset.toldStage !== pick.dataset.toldPick;
  });

  window.Told = { usable, html, open };
})();
