// Check that the floor panel's Traffic page fits the panel at any height: the
// floor page itself never scrolls (its scrollHeight equals its clientHeight),
// and every list that holds more than it shows scrolls inside its own area
// (data-scroll-area, overflow-y auto) and fades at its bottom edge while it
// holds more (data-more). Seeded with the load probe's heavy
// traffic (traffic-load-probe.mjs), so the lists overflow.
//
//   npm run shot -- app/index.html --script node/render/scenarios/traffic-fit-check.mjs --width 1280 --height 900
//   npm run shot -- app/index.html --script node/render/scenarios/traffic-fit-check.mjs --width 390 --height 844 --touch
//
// FIT_HEIGHTS lists the floor page heights to try (default 200,360,600);
// FIT_SHOTS, a folder, saves a screenshot of each page at each height there.
// Prints one `fit:` line of JSON per height and page, then `fit-summary:`, and
// throws where one does not fit.
// Not a node test: it needs the browser (node/README.md).
//
// test:browser: app/index.html --width 1280 --height 900

import probe from './traffic-load-probe.mjs';

const HEIGHTS = (process.env.FIT_HEIGHTS || '200,360,600').split(',').map(Number);
const PAGES = ['now', 'history', 'live', 'routes', 'browser'];

export default async (page) => {
  process.env.PROBE = 'open';
  await probe(page);
  await page.evaluate(() => {
    const now = Date.now();
    const views = ['sessions', 'branches', 'docs', 'lists', 'repos', 'map', 'tending', 'state'];
    localStorage.setItem('wt:navHistory', JSON.stringify(Array.from({ length: 30 }, (_, i) => ({
      t: now - i * 45000,
      href: '/web-tools/app/?view=' + views[i % views.length] + (i % 3 ? '&tab=list' : ''),
      label: views[i % views.length].charAt(0).toUpperCase() + views[i % views.length].slice(1),
      view: views[i % views.length],
      repo: 'mehrlander/web-tools',
      ref: '',
    }))));
  });
  const vw = page.viewportSize();
  const results = [];
  for (const h of HEIGHTS) {
    // The floor's height is a share of the viewport (bottomPct, 15 to 85);
    // set it, read the page's height back, and correct once.
    const setPct = (pct) => page.evaluate((p) => { Alpine.$data(document.querySelector('[x-data^="fab"]')).bottomPct = p; }, pct);
    const height = () => page.evaluate(() => document.querySelector('[data-fab-floor-traffic]').clientHeight);
    let pct = Math.max(15, Math.min(85, h / vw.height * 100));
    await setPct(pct); await page.waitForTimeout(250);
    const got = await height();
    if (got) { pct = Math.max(15, Math.min(85, pct * h / got)); await setPct(pct); await page.waitForTimeout(250); }
    for (const pg of PAGES) {
      await page.evaluate((k) => Alpine.$data(document.querySelector('[data-fab-floor-traffic-view]')).setPage(k), pg);
      await page.waitForTimeout(500);
      // A page too narrow or short for side-by-side shows one section at a
      // time behind a segmented control: each section is checked.
      const sections = await page.evaluate(() => [...document.querySelectorAll('[data-traffic-page] [data-section]')].filter(b => b.offsetParent !== null).map(b => b.dataset.section));
      for (const sec of sections.length ? sections : ['']) {
      if (sec) { await page.evaluate((k) => document.querySelector('[data-traffic-page] [data-section="' + k + '"]').click(), sec); await page.waitForTimeout(300); }
      const r = await page.evaluate(() => {
        const floor = document.querySelector('[data-fab-floor-traffic]');
        const areas = [...floor.querySelectorAll('[data-scroll-area]')].filter(a => a.offsetParent !== null);
        return {
          floor: { client: floor.clientHeight, scroll: floor.scrollHeight },
          areas: areas.map(a => ({
            name: a.dataset.part || (a.hasAttribute('data-routes-list') ? 'routes-list' : a.hasAttribute('data-tripwires') ? 'tripwires' : a.hasAttribute('data-stored-calls') ? 'stored-calls' : a.closest('[data-callers]') ? 'callers' : a.closest('[data-stored]') ? 'stored-files' : 'now-list'),
            client: a.clientHeight, scroll: a.scrollHeight, overflowY: getComputedStyle(a).overflowY, more: a.hasAttribute('data-more'),
          })),
        };
      });
      const floorFits = r.floor.scroll <= r.floor.client + 1;
      const areasScroll = r.areas.every(a => a.scroll <= a.client + 1 || a.overflowY === 'auto' || a.overflowY === 'scroll');
      // An area holding more than it shows fades at its bottom edge (data-more).
      const cued = r.areas.every(a => (a.scroll > a.client + 4) === a.more);
      const row = { width: vw.width, target: h, page: pg + (sec ? '/' + sec : ''), floor: r.floor, floorFits, areasScroll, cued,
        areas: r.areas.map(a => a.name + ' ' + a.client + '/' + a.scroll) };
      results.push(row);
      console.log('fit: ' + JSON.stringify(row));
      if (process.env.FIT_SHOTS) {
        const box = await page.evaluate(() => { const b = document.querySelector('[data-fab-floor-traffic]').parentElement.closest('[data-fab-floor-track]')?.getBoundingClientRect() || document.querySelector('[data-fab-floor-traffic]').getBoundingClientRect(); return { x: 0, y: Math.max(0, b.top - 26), width: innerWidth, height: Math.min(innerHeight, b.bottom) - Math.max(0, b.top - 26) }; });
        await page.screenshot({ path: `${process.env.FIT_SHOTS}/fit-${vw.width}-${h}-${pg}${sec ? '-' + sec : ''}.png`, clip: box });
      }
      }
    }
  }
  const bad = results.filter(r => !r.floorFits || !r.areasScroll || !r.cued);
  console.log('fit-summary: ' + JSON.stringify({ checked: results.length, failing: bad.map(r => r.width + '/' + r.target + '/' + r.page) }));
  if (bad.length) throw new Error('a list or its fade does not fit the panel: ' + bad.map(r => r.target + ' px, ' + r.page).join('; '));
};
