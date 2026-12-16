// The Docs view's Categories subview with the REAL catalog view and group
// files from a web-tools-private checkout: the seven bands as list
// sections, each a row of pills per kind, over the content pane with one
// file rendered (owner, 2026-12-14: "dispense with the three bands and use
// bands for the groups", and "each one of these be a row of pills").
//
// Checked: the sections are peers in one list, the seven bands in the
// catalog's order, each named a band, with no heading of the catalog's three
// bands; each band has a hue of its own on its edge, its picked row and its
// pill picked; a band's rows are its kinds and count every file it places.
// Every line holds its pills on one line: from sm up it neither scrolls nor
// wraps, and its pills and +N chip count the kind's files; below sm it
// scrolls sideways. The +N chip and the kind's label open a panel-tip with
// the kind's files in full, and a file picked there is picked in the row.
// Up and Down move between kind rows, Left and Right between pills, focus on
// the pill picked, with no focus outline or ring. A step in the content pane
// moves the pill picked. Every pill carries its folder's zoning class, and
// every kind row a first desk keeps carries that desk, as do the pills a
// desk keeps by path (zoning.csv, first-desks.csv, read when the store holds
// them). The page must not scroll sideways.
//
//   npm run shot -- app/index.html --query "view=docs&tab=categories" \
//     --script node/render/scenarios/map-categories.mjs --width 1440 --height 1000
//
// Optional: CATALOG_STORE=<web-tools-private checkout> (default the one the
// workspace holds), CAT_GROUP=<band key, or r:<review key>> (default
// description), CAT_KIND=<kind key> (default the band's first), CAT_FILE=<pill
// index or repo:path> (default 0), CAT_STEP=<n> to step the content pane n
// files on (default 0), CAT_TIP=<approval|rules|codes|why|kind> to leave that
// panel-tip open on the band (kind: its picked row's files),
// CAT_CHECKOUTS=<folder holding the repo checkouts> (default the workspace's).
//
// The registry is private, so a fake token opens the gate and GH.get answers
// the two registry files from the checkout. A file the pane reads comes from
// a sibling checkout of its repo where there is one, else a stand-in page.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { findRepositoryCheckout } from '../../workspace-paths.mjs';

const DIR = 'research/2026-11-22-doc-catalog-codes';
const MAP = () => window.Alpine.$data([...document.querySelectorAll('[x-data]')].find(e => /^map\(/.test(e.getAttribute('x-data'))));

export default async (page, ctx) => {
  const root = ctx?.repoRoot || process.cwd();
  const store = process.env.CATALOG_STORE || findRepositoryCheckout(root, 'web-tools-private') || path.resolve(root, '..', 'web-tools-private');
  const read = f => readFileSync(path.join(store, f), 'utf8');
  const files = { [DIR + '/catalog-view.json']: read(DIR + '/catalog-view.json') };
  for (const f of ['group-files.json', 'zoning.csv', 'first-desks.csv']) if (existsSync(path.join(store, DIR, f))) files[DIR + '/' + f] = read(DIR + '/' + f);
  const group = process.env.CAT_GROUP || 'description';

  await page.waitForFunction(() => window.Alpine && window.GH
    && [...document.querySelectorAll('[x-data]')].some(el => /^map\(/.test(el.getAttribute('x-data'))), { timeout: 20000 });
  await page.exposeFunction('__catRead', (repo, p) => {
    const name = repo.split('/').pop();
    const at = process.env.CAT_CHECKOUTS ? path.join(process.env.CAT_CHECKOUTS, name) : findRepositoryCheckout(root, name);
    const f = at && path.join(at, p);
    return f && existsSync(f) ? readFileSync(f, 'utf8') : null;
  });
  await page.addScriptTag({ content: 'window.__catMap = ' + MAP.toString() + ';' });
  await page.evaluate(async files => {
    window.TOKEN = 'FAKE';
    const get = window.GH.prototype.get;
    window.GH.prototype.get = async function (name, ...args) {
      if (/web-tools-private$/.test(this.repo) && Object.hasOwn(files, name)) return { text: files[name] };
      if (/\.md$/i.test(name)) {
        const text = await window.__catRead(this.repo, name);
        return { text: text ?? '# ' + name.split('/').pop() + '\n\nA stand-in for ' + this.repo + '/' + name + ', which this checkout does not hold.\n' };
      }
      return get.call(this, name, ...args);
    };
    const d = window.__catMap();
    d.mapTab = 'categories';
    d.authed = true;
    d._docCatalogTried = false; d._catExtraTried = false;
    await d.loadDocCatalog();
    await d.loadCatGroupFiles();
    d._catMarksTried = false;
    await d.loadCatMarks();
  }, files);
  await page.waitForSelector('[data-cat-kind-row]', { state: 'attached', timeout: 20000 });
  await page.waitForTimeout(800);

  const state = () => page.evaluate(() => {
    const d = window.__catMap();
    return { card: d.catCardNow?.id, kind: d.catKind, list: d.catList.length, file: d.catFile, extra: d.catExtra.length };
  });
  const pick = async (id, kind, file) => {
    await page.evaluate(([id, kind, file]) => { const d = window.__catMap(); d.catPick(d.catCards.find(c => c.id === id), kind, file); }, [id, kind, file]);
    await page.waitForFunction(([id, kind]) => { const d = window.__catMap(); return d.catCardNow?.id === id && (!kind || d.catKind === kind)
      && document.querySelector(`[data-cat-cards] [data-row="${CSS.escape(d.catFile)}"]`); }, [id, kind], { timeout: 20000 });
    await page.waitForTimeout(250);
  };
  const wide = await page.evaluate(() => matchMedia('(min-width: 640px)').matches);

  // The bands are peers: every section a direct child of the one list, no
  // heading of the catalog's three bands, the seven in the catalog's order,
  // each named a band and showing its tier.
  const flat = await page.evaluate(() => {
    const d = window.__catMap();
    const list = document.querySelector('[data-cat-cards]');
    const kids = [...list.children].filter(e => e.matches('[data-cat-card-id]'));
    const text = list.textContent;
    return { kids: kids.map(e => e.dataset.catCardId), cards: d.catCards.map(c => c.id),
      want: d.catHier.bands.flatMap(b => b.groups.map(g => 'g:' + g.key)),
      oldBands: d.catHier.bands.map(b => b.label).filter(l => [...list.querySelectorAll('h3, [data-cat-head]')].some(h => h.textContent.trim().startsWith(l))),
      listName: list.getAttribute('aria-label'), wrappers: list.querySelectorAll('[role="group"]').length,
      names: kids.filter(e => e.dataset.catBand).map(e => e.getAttribute('aria-label')),
      tiers: kids.filter(e => e.dataset.catBand).map(e => e.querySelector('[data-cat-tier]')?.textContent || ''),
      faces: list.querySelectorAll('[data-cat-faces], [data-cat-pager], [data-slide]').length, textLen: text.length };
  });
  assert.deepEqual(flat.kids, flat.cards, 'every band is a peer section in the one list');
  assert.equal(flat.wrappers, 0, 'no grouping over the bands');
  assert.deepEqual(flat.oldBands, [], 'no heading of the catalog\'s three bands');
  assert.deepEqual(flat.kids.filter(k => k.startsWith('g:')), flat.want, 'the bands keep the catalog order');
  assert.equal(flat.want.length, 7, 'seven bands');
  assert.equal(flat.listName, 'Bands', 'the list is named Bands');
  assert.ok(flat.names.every(n => / band$/.test(n)), 'each band is named a band: ' + flat.names);
  assert.ok(flat.tiers.every(t => /^T\d$/.test(t)), 'each band shows its tier: ' + flat.tiers);
  assert.equal(flat.faces, 0, 'no card faces, pager or slides');

  // A band's rows are its kinds, in catKinds order, and count every file it
  // places (group-files.json there) or its catalog files; a review list its
  // list. Each line's pills and +N chip count its kind's files; a line keeps
  // its pills on one line, and from sm up does not scroll.
  const bands = await page.evaluate(() => {
    const d = window.__catMap();
    return d.catCards.map(c => {
      const el = document.querySelector(`[data-cat-card-id="${CSS.escape(c.id)}"]`);
      const rows = [...el.querySelectorAll('[data-cat-kind-row]')].map(r => {
        const line = r.querySelector('[data-cat-line]'), pills = [...line.querySelectorAll('[data-cat-pill]')], more = r.querySelector('[data-cat-more]');
        return { key: r.dataset.catKind, pills: pills.length, tops: new Set(pills.map(p => Math.round(p.getBoundingClientRect().top))).size,
          more: more && more.offsetParent ? Number(more.textContent.replace(/[^\d]/g, '')) : 0,
          scroll: line.scrollWidth, client: line.clientWidth, overflowX: getComputedStyle(line).overflowX };
      });
      const kinds = d.catKinds(c).list;
      return { id: c.id, n: c.n, catalog: c.catalog, review: c.review, kinds: kinds.map(k => ({ key: k.key, n: k.n })), rows };
    });
  });
  const { extra } = await state();
  let scrolls = 0;
  for (const b of bands) {
    assert.deepEqual(b.rows.map(r => r.key), b.kinds.map(k => k.key), `${b.id}: one row per kind, in order`);
    const want = b.review || extra ? b.n : b.catalog;
    assert.equal(b.kinds.reduce((a, k) => a + k.n, 0), want, `${b.id}: the kinds count the band's files`);
    b.rows.forEach((r, i) => {
      assert.equal(r.pills + r.more, b.kinds[i].n, `${b.id} ${r.key}: pills and +N count the kind's ${b.kinds[i].n} files (${r.pills} + ${r.more})`);
      assert.ok(r.tops <= 1, `${b.id} ${r.key}: the pills hold one line`);
      if (wide) assert.ok(r.scroll <= r.client + 1, `${b.id} ${r.key}: from sm up the line does not scroll (${r.scroll} > ${r.client})`);
      else { assert.equal(r.overflowX, 'auto', `${b.id} ${r.key}: below sm the line scrolls sideways`); if (r.scroll > r.client + 1) scrolls++; }
    });
  }
  if (!wide) assert.ok(scrolls > 0, 'below sm some line runs past the screen and scrolls');
  if (wide) assert.ok(bands.some(b => b.rows.some(r => r.more)), 'from sm up a long kind ends in a +N chip');

  // Zoning: every pill drawn carries its folder's class as a glyph and in
  // its tip, the legend names the four classes, and no zoning row is left
  // unresolved. Desks: each documentation desk's kind_rows mark the rows
  // they name with its persona; a desk's also_by_path in the "N files the
  // tab files under Band: Kind" form marks that row and exactly the pills
  // under its folder there; a review list and a band no desk keeps show
  // none. Runs only where the store holds the two CSVs.
  if (files[DIR + '/zoning.csv'] && files[DIR + '/first-desks.csv']) {
    const marks = await page.evaluate(([zcsv, dcsv]) => {
      const d = window.__catMap(), zones = ['garden', 'stream', 'scaffold', 'generated'];
      const pills = [...document.querySelectorAll('[data-cat-cards] [data-cat-pill]')];
      const bad = pills.filter(p => !zones.includes(p.dataset.catZone) || !p.querySelector('[data-cat-zone-mark]')
        || !p.dataset.titleTip?.includes('zoning: ' + p.dataset.catZone)).map(p => p.dataset.catPill);
      const legend = [...document.querySelectorAll('[data-cat-legend] [data-cat-legend-zone]')].map(e => e.dataset.catLegendZone);
      const rowOf = (c, label) => document.querySelector(`[data-cat-card-id="${CSS.escape(c.id)}"] [data-cat-kind="${CSS.escape(d.catKinds(c).list.find(k => k.label.toLowerCase() === label)?.key || '-')}"]`);
      const personas = r => r ? [...r.querySelectorAll('[data-cat-desk]')].map(e => e.dataset.catDeskPersona + ':' + e.dataset.catDeskBy) : null;
      const want = [], got = [], paths = [];
      for (const r of window.Csv.rows(dcsv).filter(r => r.remit_kind === 'documentation kind' && r.band)) {
        for (const item of r.kind_rows.split(';')) {
          const m = item.trim().match(/^(.*?)\s+(\d+)(?:\s+\((.*)\))?$/), band = m[3]?.match(/^(\w+) band$/)?.[1] || r.band;
          const c = d.catCards.find(x => !x.review && x.key === band);
          want.push(band + '/' + m[1]);
          if ((personas(c && rowOf(c, m[1].toLowerCase())) || []).includes(r.persona + ':kind')) got.push(band + '/' + m[1]);
        }
        const p = (r.also_by_path || '').match(/^(\S+) (\S+\/) \((\d+) files the tab files under (.+?): (.+)\)$/);
        if (!p) continue;
        const c = d.catCards.find(x => !x.review && x.label === p[4]), k = c && d.catKinds(c).list.find(x => x.label === p[5]), row = c && rowOf(c, p[5].toLowerCase());
        const under = f => f.repo === p[1] && f.path.startsWith(p[2]);
        const drawn = row ? [...row.querySelectorAll('[data-cat-pill]')] : [];
        paths.push({ persona: r.persona, n: +p[3], badge: (personas(row) || []).includes(r.persona + ':path'),
          marked: k ? k.files.filter(f => d.catPillDesk(f, c, k)?.persona === r.persona).length : -1,
          under: k ? k.files.filter(under).length : -1,
          drawnOk: drawn.every(e => (e.dataset.catPillDesk === r.persona) === under(k.files.find(f => f.id === e.dataset.catPill))) });
      }
      const quiet = d.catCards.filter(c => c.review || c.key === 'domain' || c.key === 'records')
        .flatMap(c => [...document.querySelectorAll(`[data-cat-card-id="${CSS.escape(c.id)}"] [data-cat-desk]`)].map(() => c.id));
      return { pills: pills.length, bad, legend, unresolved: d.catZoneUnresolved, want, got, paths, quiet,
        zoneRows: window.Csv.rows(zcsv).length };
    }, [files[DIR + '/zoning.csv'], files[DIR + '/first-desks.csv']]);
    assert.ok(marks.pills > 50, 'pills are drawn: ' + marks.pills);
    assert.deepEqual(marks.bad, [], 'every pill carries its zoning glyph and class');
    assert.deepEqual(marks.legend, ['garden', 'stream', 'scaffold', 'generated'], 'the legend names the four classes');
    assert.deepEqual(marks.unresolved, [], 'every zoning row resolves to a folder');
    assert.deepEqual(marks.got, marks.want, 'every kind row a desk names carries its desk');
    assert.ok(marks.want.length >= 20, 'the desks name their kind rows: ' + marks.want.length);
    assert.equal(marks.paths.length, 2, 'two desks keep files by path');
    for (const p of marks.paths) {
      assert.ok(p.badge, `${p.persona}: the row shows the desk by path`);
      assert.equal(p.marked, p.under, `${p.persona}: exactly the files under its folder carry its mark`);
      assert.equal(p.marked, p.n, `${p.persona}: the sheet's ${p.n} files carry its mark`);
      assert.ok(p.drawnOk, `${p.persona}: the pills drawn carry the mark only under its folder`);
    }
    assert.deepEqual(marks.quiet, [], 'review lists, Domain and Records show no desk');
    console.log('Marks checks:', JSON.stringify({ pills: marks.pills, deskRows: marks.want.length, paths: marks.paths.map(p => p.persona + ' ' + p.marked) }));
  }

  // Each band has its own hue: its edge, its row picked, and its pill picked.
  const tints = { edge: new Set(), pick: new Set(), pill: new Set() };
  for (const b of bands.filter(b => !b.review)) {
    await pick(b.id, b.kinds[0].key);
    const t = await page.evaluate(id => {
      const el = document.querySelector(`[data-cat-card-id="${CSS.escape(id)}"]`), row = el.querySelector('[data-cat-kind-row][aria-current="true"]');
      const on = el.querySelector('[data-row][aria-selected="true"]');
      return { edge: getComputedStyle(el).borderLeftColor, pick: row && getComputedStyle(row).backgroundColor, pill: on && getComputedStyle(on).backgroundColor };
    }, b.id);
    for (const k in tints) if (t[k]) tints[k].add(t[k]);
  }
  const nBands = bands.filter(b => !b.review).length;
  for (const k in tints) assert.equal(tints[k].size, nBands, `each band has its own ${k} tint: ${[...tints[k]]}`);

  // The +N chip opens the kind's files in full, by repo and folder; a file
  // picked there is the row's pill picked, shown in the line though it lay
  // past the pills that fit.
  const long = bands.flatMap(b => b.rows.filter(r => r.more > 2).map(r => ({ id: b.id, key: r.key, n: b.kinds.find(k => k.key === r.key).n }))).find(r => r.n < 400);
  if (long) {
    await pick(long.id, long.key);
    const chip = page.locator(`[data-cat-card-id="${long.id}"] [data-cat-kind="${long.key}"] [data-cat-more]`);
    await chip.scrollIntoViewIfNeeded();
    if (wide) await chip.hover(); else await chip.click();
    await page.waitForFunction(() => document.querySelector('[data-cat-tip-panel]')?.getClientRects().length && document.querySelectorAll('[data-cat-tip-panel] [data-cat-tip-file]').length, null, { timeout: 10000 });
    const tip = await page.evaluate(() => ({ title: document.querySelector('[data-cat-tip-panel] .font-semibold')?.textContent.trim(),
      files: document.querySelectorAll('[data-cat-tip-panel] [data-cat-tip-file]').length,
      close: !!document.querySelector('[data-cat-tip-panel] [data-wt-panel-tip-close]') }));
    assert.equal(tip.files, long.n, `the +N panel-tip lists the kind's ${long.n} files`);
    assert.match(tip.title, / kind$/, 'the panel-tip names a kind');
    assert.ok(!tip.close, 'the panel-tip draws no ✕: a press outside, Escape or the chip again closes it');
    const last = page.locator('[data-cat-tip-panel] [data-cat-tip-file]').last();
    await last.scrollIntoViewIfNeeded();
    await last.click();
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => { const d = window.__catMap(), k = d.catKinds(d.catCardNow).list.find(x => x.key === d.catKind);
      return { file: d.catFile, lastId: k.files[k.files.length - 1].id, shown: !!document.querySelector(`[data-cat-cards] [data-row="${CSS.escape(d.catFile)}"]`) }; });
    assert.equal(after.file, after.lastId, 'a file picked in the panel-tip is the file picked');
    assert.ok(after.shown, 'the file picked shows in its line');
    await page.evaluate(() => window.__catMap().closeCatTip());
    await page.mouse.move(0, 0);
  }

  // Up and Down move between kind rows, Left and Right between pills; focus
  // stays on the pill picked, which draws no outline and no ring.
  const pairs = await page.evaluate(() => {
    const d = window.__catMap(), rows = d.catRowsAll, i = rows.findIndex(r => r.k.files.length > 2 && rows[rows.indexOf(r) + 1]);
    return [rows[i], rows[i + 1]].map(r => ({ id: r.c.id, key: r.k.key, files: r.k.files.slice(0, 3).map(f => f.id) }));
  });
  await pick(pairs[0].id, pairs[0].key, pairs[0].files[0]);
  const pillNow = () => page.evaluate(() => { const a = document.activeElement, cs = getComputedStyle(a);
    return { row: a?.dataset?.row, picked: window.__catMap().catFile, kind: window.__catMap().catKind,
      outline: cs.outlineStyle === 'none' || parseFloat(cs.outlineWidth) === 0 || /rgba\(0, 0, 0, 0\)|transparent/.test(cs.outlineColor), shadow: cs.boxShadow }; });
  await page.locator(`[data-cat-cards] [data-row="${pairs[0].files[0]}"]`).focus();
  const key = async (k, want, how) => {
    await page.keyboard.press(k);
    await page.waitForFunction(w => window.__catMap().catFile === w && document.activeElement?.dataset?.row === w, want, { timeout: 5000 }).catch(() => {});
    const p = await pillNow();
    assert.equal(p.picked, want, `${k} ${how}: the file picked`);
    assert.equal(p.row, want, `${k} ${how}: focus on the pill picked`);
    assert.ok(p.outline, `${k}: the pill picked draws no focus outline`);
    assert.ok(!p.shadow || p.shadow === 'none', `${k}: the pill picked draws no ring: ${p.shadow}`);
    return p;
  };
  await key('ArrowRight', pairs[0].files[1], 'moves to the next pill');
  await key('ArrowRight', pairs[0].files[2], 'moves on again');
  await key('ArrowLeft', pairs[0].files[1], 'moves back');
  const down = await key('ArrowDown', pairs[1].files[0], 'moves to the next row, on its first pill');
  assert.equal(down.kind, pairs[1].key, 'ArrowDown picks the next kind row');
  await key('ArrowUp', pairs[0].files[1], 'moves back to the row above, on the pill last picked there');

  const target = /^r:/.test(group) ? group : 'g:' + group;
  await pick(target, process.env.CAT_KIND || null);
  await page.waitForSelector('[data-cat-root] [data-ls="body"] [data-cat-doc] > :not(.loading)', { timeout: 20000 });

  const at = process.env.CAT_FILE || '';
  if (at && at !== '0') {
    const row = /^\d+$/.test(at) ? page.locator('[data-cat-cards] [data-row]').nth(Number(at)) : page.locator(`[data-cat-cards] [data-row="${at}"]`);
    // A file past the pills that fit is picked as the panel-tip picks it.
    if (await row.count()) await row.click();
    else await page.evaluate(id => { const d = window.__catMap(); d.catPick(d.catCardNow, d.catKind, id); }, at);
    await page.waitForFunction(() => {
      const on = document.querySelector('[data-cat-cards] [data-row][aria-selected="true"]');
      return on && document.querySelector('[data-cat-root] [data-ls="head"]')?.textContent.includes(on.getAttribute('data-row').split('/').pop());
    });
    await page.waitForSelector('[data-cat-root] [data-ls="body"] [data-cat-doc] > :not(.loading)', { timeout: 20000 });
  }
  const steps = Number(process.env.CAT_STEP || 0);
  if (steps) {
    const before = (await state()).file;
    for (let i = 0; i < steps; i++) {
      await page.evaluate(() => window.__catMap().catStepFile(1));
      await page.waitForTimeout(500);
    }
    const now = await state();
    assert.notEqual(now.file, before, 'a step in the content pane moves the file');
    assert.equal(await page.locator('[data-cat-cards] [data-row][aria-selected="true"]').getAttribute('data-row'), now.file, 'the pill picked follows the content pane');
    await page.waitForSelector('[data-cat-root] [data-ls="body"] [data-cat-doc] > :not(.loading)', { timeout: 20000 });
  }
  const tip = process.env.CAT_TIP || '';
  if (tip) {
    const sel = tip === 'kind' ? `[data-cat-card-id="${target}"] [data-cat-kind-row][aria-current="true"] [data-cat-more]` : `[data-cat-card-id="${target}"] [data-cat-tip="${tip}"]`;
    await page.locator(sel).click();
    await page.waitForFunction(() => window.__catMap().catTip?.pinned && document.querySelector('[data-cat-tip-panel]')?.getClientRects().length, null, { timeout: 10000 });
  }
  await page.waitForTimeout(900);
  const w = await page.evaluate(() => {
    const pane = document.querySelector('[data-pane="map"]');
    return { width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth,
      pane: pane ? pane.clientWidth : 0, paneScroll: pane ? pane.scrollWidth : 0 };
  });
  assert.ok(w.scroll <= w.width + 1 && w.paneScroll <= w.pane + 1, 'no sideways scroll: ' + JSON.stringify(w));
  console.log('Categories checks:', JSON.stringify({ group, wide, bands: bands.length, rows: bands.reduce((a, b) => a + b.rows.length, 0), ...(await state()) }));
};
