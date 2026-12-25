// lib/kits/wsl.js: browser-facing WSL kit. The page calls `gh.load('kits/wsl.js')`
// after bootstrapping gh-api; this loads the dependency-free core, injects the
// browser's XML libs + idb-keyval, and registers `window.wsl` with:
//   • the parsers (lazy — only fast-xml-parser/flat-loaded on first parse, so a
//     snapshot-only page like pension-dash never pulls them): parseLegislationXml,
//     parsePrefilesXml, parseSponsorsXml, parseRcwXml, parseHistoryXml,
//     parseActionsXml;
//   • fetch-and-parse helpers for CORS-permitting direct sync: getLegislation,
//     getPrefiles, getSponsors, getRcwFor, getActionsFor, getHistoryFor;
//   • loadStore({ stores })/saveStore(k, value) over the committed JSON snapshot,
//     with the bills this browser fetched itself beside it. loadStore's answer
//     has the stores, and `unread`: GH.readEach's list of the files that did not
//     load. Only the keyed stores (rcws, history, actions) are kept here, so a
//     stale paste never shadows the auto-refreshed lists;
//   • BIENNIUM, the biennium shown, and OTHER, the other one with a snapshot:
//     the open biennium once the monthly job has written it, the one before
//     until then, or the one ?biennium= names;
//   • RCW reference lookups + linkify/tooltip/popup display utilities: preload
//     (fetches ./rcw/*.json relative to the page), linkifyTitles, titleTooltip,
//     buildPensionPopup, buildAdjacentPopup;
//   • passed through from wsl-core.js: URLS, PENSION_MAP, classifyPensionBill,
//     consolidate, getBillNumber, groupWithCompanions.
//
// Classic kit body; returns its async wiring so gh.load awaits window.wsl ready.

return (async () => {
  await gh.load('kits/wsl-core.js');
  const core = window.wslCore;
  const { get, set } = await import('https://cdn.jsdelivr.net/npm/idb-keyval@6/+esm');

  // --- lazy XML parsers ---------------------------------------------------
  let parsersP = null;
  const parsers = () => (parsersP ??= (async () => {
    const [fxp, flatMod] = await Promise.all([
      import('https://cdn.jsdelivr.net/npm/fast-xml-parser@4.5.1/+esm'),
      import('https://cdn.jsdelivr.net/npm/flat@6.0.0/+esm')
    ]);
    return core.makeParsers({ XMLParser: fxp.XMLParser, flatten: flatMod.flatten });
  })());
  const lazy = name => async (...a) => (await parsers())[name](...a);

  const parseLegislationXml = lazy('parseLegislationXml');
  const parsePrefilesXml    = lazy('parsePrefilesXml');
  const parseSponsorsXml    = lazy('parseSponsorsXml');
  const parseRcwXml         = lazy('parseRcwXml');
  const parseHistoryXml     = lazy('parseHistoryXml');
  const parseActionsXml     = lazy('parseActionsXml');

  const note = (e, why) => window.__note?.(e, { where: 'kits/wsl.js', why });
  const job = (name, fn) => window.__job ? window.__job(name, { cause: 'arrival' }, fn) : fn();
  const getJson = async (path) => {
    const r = await fetch(path, { cache: 'no-cache' });
    if (!r.ok) throw Object.assign(new Error(r.status + ' for ' + path), { status: r.status });
    return r.json();
  };

  // --- which biennium -----------------------------------------------------
  const open = core.openBiennium(), offered = [open, core.bienniumBefore(open)];
  const metas = await Promise.all(offered.map((b) => getJson(`./data/${b}/meta.json`).catch((e) => {
    if (e.status !== 404) note(e, 'The snapshot of ' + b + ' could not be looked up');
    return null;
  })));
  const asked = /[?&]biennium=(20\d\d-\d\d)\b/.exec(globalThis.location?.search || '')?.[1];
  const BIENNIUM = asked || offered[metas[0] ? 0 : 1];
  const OTHER = offered.find((b, i) => metas[i] && b !== BIENNIUM) || '';
  const fetchedAt = metas[offered.indexOf(BIENNIUM)]?.fetchedAt || '';

  // --- the snapshot, and what this browser fetched itself -----------------
  const KEYED = new Set(['rcws', 'history', 'actions']);
  const dbKey = (k) => `wsl-${BIENNIUM}-${k}`;

  // A bill in both is read from the newer: the file, unless this browser's copy
  // was saved after the snapshot was fetched. A bill in one is read from it.
  const loadStore = ({ stores }) => job('Load bill snapshot', async () => {
    const out = {};
    const { unread } = await window.GH.readEach(stores, async (k) => {
      const none = KEYED.has(k) ? {} : [];
      const saved = out[k] = KEYED.has(k) ? await get(dbKey(k)) || none : none;
      const file = await window.GH.found(getJson(`./data/${BIENNIUM}/${k}.json`), none);
      out[k] = !KEYED.has(k) ? file
        : (await get(dbKey(k) + '-at') || '') > fetchedAt ? { ...file, ...saved } : { ...saved, ...file };
    }, { where: 'kits/wsl.js', what: 'snapshot file' });
    return { ...out, unread };
  });
  const saveStore = async (k, value) => { await set(dbKey(k), value); await set(dbKey(k) + '-at', new Date().toISOString()); };

  // --- fetch-and-parse helpers (direct fetch, CORS permitting) ------------
  const fetchText = async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`The Legislature answered ${r.status} for ${new URL(url).pathname.split('/').pop()}`);
    return r.text();
  };
  const getLegislation = async (sinceDate) => parseLegislationXml(await fetchText(core.URLS.legislation(sinceDate)));
  const getPrefiles = async () => parsePrefilesXml(await fetchText(core.URLS.prefiles()));
  const getSponsors = async (biennium) => parseSponsorsXml(await fetchText(core.URLS.sponsors(biennium)));
  const getRcwFor = async (b, biennium = BIENNIUM) => {
    const billId = b?.BillId || b;
    return billId ? parseRcwXml(await fetchText(core.URLS.rcwFor(billId, biennium)), billId) : null;
  };
  const getActionsFor = async (b, biennium = BIENNIUM) => {
    const bn = core.getBillNumber(b);
    return bn ? parseActionsXml(await fetchText(core.URLS.actionsFor(bn, biennium)), bn) : [];
  };
  const getHistoryFor = async (b, biennium = BIENNIUM) => {
    const bn = core.getBillNumber(b);
    return bn ? parseHistoryXml(await fetchText(core.URLS.historyFor(bn, biennium)), bn) : [];
  };

  // --- RCW reference data + display utilities -----------------------------
  // rcw/*.json sits beside the page; preload fetches it relative to the
  // document (both wsl pages live in pages/wsl-sync/).
  const PENSION_MAP = core.PENSION_MAP;
  const rcwUrl = cite => `https://app.leg.wa.gov/RCW/default.aspx?cite=${cite}`;

  let byChapter = null, byTitle = null, byCite = null;

  // A file that does not load leaves its names out of the popups.
  const preload = () => job('Load RCW names', async () => {
    if (byChapter) return;
    const [chapters, titles, full] = await Promise.all(['chapters', 'titles', 'full'].map((n) =>
      getJson(`./rcw/rcw-${n}.json`).catch((e) => { note(e, 'The RCW ' + n + ' have no names'); return []; })));
    byChapter = Object.fromEntries(chapters.map(c => [c.Chapter, c]));
    byTitle   = Object.fromEntries(titles.map(t => [t.title.toUpperCase(), t]));
    byCite    = Object.fromEntries(full.map(f => [f.Cite, f]));
  });

  const groupByTitle = (rcwList) => {
    const byTit = {};
    rcwList.forEach(r => {
      const t = r.split('.')[0];
      (byTit[t] = byTit[t] || []).push(r);
    });
    return byTit;
  };

  const getChapterLabel = (ch) => {
    for (const [sys, d] of Object.entries(PENSION_MAP.systems)) {
      if (d.ch === ch) return { label: sys, type: 'system' };
    }
    if (PENSION_MAP.general[ch])  return { label: PENSION_MAP.general[ch],  type: 'general' };
    const g = PENSION_MAP.governance[ch];
    if (g) return { label: typeof g === 'string' ? g : g.label, type: 'governance' };
    if (PENSION_MAP.adjacent[ch]) return { label: PENSION_MAP.adjacent[ch], type: 'adjacent' };
    return null;
  };

  const linkifyTitles = titleStr => {
    if (!titleStr || !byTitle) return titleStr || '';
    return titleStr.split(', ').filter(Boolean).map(t => {
      const info = byTitle[t.toUpperCase()];
      if (!info) return t;
      return `<a href="${rcwUrl(t)}" target="_blank" rel="noopener" class="link link-primary" data-title="${t}">${t}</a>`;
    }).join(', ');
  };

  const titleTooltip = (e) => {
    const t = e.target?.dataset?.title;
    if (!t) return;
    const info = byTitle?.[t.toUpperCase()];
    return info ? `Title ${t}: ${info.name}` : t;
  };

  const buildChapterBlock = (ch, rcws, badgeClass = 'badge-secondary') => {
    const chInfo = byCite?.[ch];
    const chName = chInfo?.Name || byChapter?.[ch]?.Description || '';
    const chMeta = getChapterLabel(ch);
    const chBadge = chMeta ? `<span class="badge badge-xs ${badgeClass} ml-1">${chMeta.label}</span>` : '';

    const sectionHtml = rcws
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map(rcw => {
        const secInfo = byCite?.[rcw];
        const secName = secInfo?.Name || '';
        const special = PENSION_MAP.special[rcw];
        const secBadge = special ? `<span class="badge badge-xs badge-primary ml-1">${special}</span>` : '';
        return `<div class="ml-4 py-0.5">
                <a href="${rcwUrl(rcw)}" target="_blank" class="link link-primary text-sm">${rcw}</a>
                <span class="text-base-content/60 text-sm">${secName}</span>${secBadge}
            </div>`;
      }).join('');

    return `<div class="mt-2">
        <div class="font-medium">
            <a href="${rcwUrl(ch)}" target="_blank" class="link link-secondary">${ch}</a>
            <span class="text-base-content/70">${chName}</span>${chBadge}
        </div>
        ${sectionHtml}
    </div>`;
  };

  const buildTitleBlock = (t, rcwsInTitle, badgeClass = 'badge-secondary') => {
    const titleInfo = byCite?.[t];
    const titleName = titleInfo?.Name || '';

    const byChap = {};
    rcwsInTitle.forEach(r => {
      const ch = r.split('.').slice(0, 2).join('.');
      (byChap[ch] = byChap[ch] || []).push(r);
    });

    const chapterHtml = Object.entries(byChap)
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([ch, rcws]) => buildChapterBlock(ch, rcws, badgeClass))
      .join('');

    return `<div class="[&:not(:last-child)]:mb-3">
        <div class="font-bold border-b border-base-300 pb-1">
            <a href="${rcwUrl(t)}" target="_blank" class="link">${t}</a>
            <span class="text-base-content/80">${titleName}</span>
        </div>
        ${chapterHtml}
    </div>`;
  };

  const buildRcwPopup = (rcwListStr, options = {}) => {
    const { emptyMessage = 'No RCWs', badgeClass = 'badge-secondary' } = options;
    const rcwList = (rcwListStr || '').split('|').filter(Boolean);
    if (!rcwList.length) return `<div class="p-3 text-base-content/50">${emptyMessage}</div>`;

    const byTit = groupByTitle(rcwList);
    const titleNums = Object.keys(byTit).sort((a, b) => +a - +b);
    const sections = titleNums.map(t => buildTitleBlock(t, byTit[t], badgeClass)).join('');

    return `<div class="p-3 max-w-md max-h-96 overflow-auto">${sections}</div>`;
  };

  const buildPensionPopup  = (rcwListStr) => buildRcwPopup(rcwListStr, { emptyMessage: 'No pension RCWs',  badgeClass: 'badge-secondary' });
  const buildAdjacentPopup = (rcwListStr) => buildRcwPopup(rcwListStr, { emptyMessage: 'No adjacent RCWs', badgeClass: 'badge-warning' });

  window.wsl = {
    BIENNIUM, OTHER, loadStore, saveStore,
    URLS: core.URLS, PENSION_MAP,
    classifyPensionBill: core.classifyPensionBill,
    consolidate: core.consolidate,
    getBillNumber: core.getBillNumber,
    groupWithCompanions: core.groupWithCompanions,
    parseLegislationXml, parsePrefilesXml, parseSponsorsXml,
    parseRcwXml, parseHistoryXml, parseActionsXml,
    getLegislation, getPrefiles, getSponsors, getRcwFor, getActionsFor, getHistoryFor,
    preload, linkifyTitles, titleTooltip, buildPensionPopup, buildAdjacentPopup
  };
})();
