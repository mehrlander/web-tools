// Whether a read that fails for good is asked for without end.
//
//   SHOT_TOKEN=1 npm run shot -- app/index.html \
//     --script node/render/scenarios/endless-reads.mjs
//   PLACES=view:context,map:tests,floor:new ... for some of the places
//
// A list drawn by an x-effect can ask for what it lacks, get a failure, replace
// its rows all the same, and so run again: 451 requests for one pull request in 30
// seconds, on 2026-12-27. Each place, a view, a tab of the Map or a page of the
// floor panel, is opened twice, each time with half of the GitHub addresses failing
// (500) and the other half answered from local files, so a list that reads has rows
// whose own reads fail. A search has no local answer, so a page that starts from
// one, such as New, shows no rows here: node/test/floor-new-reads.test.mjs has its case. The halves are by address, so each address fails in one.
// It fails when an address that fails is asked for more than MOST (default 6) times
// in the SECONDS (default 5) a place is watched. One row a place that asked again,
// with the address asked for most.
//
// test:browser: skip, every place takes fifteen minutes; run it after a change to
// how lists ask for what they lack

const MOST = +(process.env.MOST || 6), SECONDS = +(process.env.SECONDS || 5);

export default async (page) => {
  const found = await page.evaluate(() => ({ views: window.__app.VIEWS.map((v) => v.key ?? v.k ?? v[0]),
    floor: window.__app._fabData?.()?.FLOOR_SUBJECTS || [] }));
  if (!found.floor.length) throw new Error('the floor panel names no pages');
  const tabs = await page.evaluate(async () => (await (await fetch('../docs/map-tabs.csv')).text()).trim().split('\n').slice(1).map((l) => l.match(/^([\w-]+),/)?.[1]).filter(Boolean));
  const all = [...found.views.map((v) => 'view:' + v), ...new Set(tabs.map((t) => 'map:' + t)), ...new Set(found.floor.map((f) => 'floor:' + f))];
  const places = process.env.PLACES ? process.env.PLACES.split(',') : all;
  await page.addInitScript(() => {
    const real = window.fetch, side = +(sessionStorage.failing || 0);
    const asks = window.__asks = {};
    // gh-api.js stops asking after a few failures (GH.BRAKE), which would hide the loop.
    const off = setInterval(() => { if (window.GH?.BRAKE) { window.GH.BRAKE.fails = Infinity; clearInterval(off); } }, 5);
    window.fetch = async (...a) => {
      const url = String(a[0]?.url || a[0]);
      if (!/^https:\/\/api\.github\.com\//.test(url)) return real(...a);
      const key = (a[1]?.method || 'GET') + ' ' + url.replace(/[?&]_=\d+/, '') + ' ' + (typeof a[1]?.body === 'string' ? a[1].body : '');
      let sum = 0;
      for (const c of key) sum = (sum * 31 + c.charCodeAt(0)) % 99991;
      if (sum % 2 !== side) return real(...a);
      asks[key] = (asks[key] || 0) + 1;
      return new Response('{"message":"Server Error"}', { status: 500, headers: { 'content-type': 'application/json' } });
    };
  });
  const base = page.url().replace(/[?#].*$/, ''), wrong = [];
  let failed = 0;
  for (const place of places) for (const side of [0, 1]) {
    const [kind, name] = place.split(':');
    await page.evaluate((s) => { sessionStorage.failing = s; }, side);
    await page.goto(base + (kind === 'map' ? '?view=map&tab=' + name : kind === 'view' ? '?view=' + name : '?view=landing'), { waitUntil: 'load' });
    if (kind === 'floor') await page.waitForFunction((f) => { const d = window.__app?._fabData?.(); d?.openFloor?.(f); return !!d?.openFloor; }, name, { timeout: 15000 });
    await page.waitForTimeout(SECONDS * 1000);
    const [most, times, count] = await page.evaluate(() => { const a = Object.entries(window.__asks).sort((x, y) => y[1] - x[1]); return [a[0]?.[0] || '', a[0]?.[1] || 0, a.length]; });
    failed += count;
    if (times > 1) console.log([place.padEnd(20), 'half ' + side, count + ' addresses failed', 'most asked ' + times, most.slice(0, 160)].join('  '));
    if (times > MOST) wrong.push(place + ' (' + times + ' times)');
  }
  console.log(places.length + ' places, ' + failed + ' failed addresses');
  if (!failed) throw new Error('no read failed, so nothing was tried');
  if (wrong.length) throw new Error('asked for again and again: ' + wrong.join('; '));
};
