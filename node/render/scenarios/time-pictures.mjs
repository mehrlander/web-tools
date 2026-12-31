// The two pictures of time: one opening on the Traffic pane's Live page
// (lib/kits/traffic-openings.js) and the filed days on a program's Measures tab
// (lib/kits/filed-times.js), at a phone's width and at a computer's. A read is made
// slow on purpose, and the days are made up, so neither GitHub nor a private checkout
// is asked for anything.
//
//   npm run shot -- app/index.html --width 390 --height 844 --touch --script node/render/scenarios/time-pictures.mjs
//
// TIME_SHOTS, a folder, saves a screenshot of each picture at each width there.
// The script throws where the sentence does not name the slow read, the line of the
// first content stands before that read's end, a tapped lane's popup is not beside it,
// two headings of a table overlap, or anything is wider than the screen.
//
// test:browser: app/index.html --width 390 --height 844 --touch

const HOME = 'mehrlander/web-tools-private', SLOW = 1500;
const EDGES = [250, 500, 1000, 2000, 4000, 8000];
const stat = (...ms) => { const h = Array(7).fill(0); for (const v of ms) { const i = EDGES.findIndex((e) => v < e); h[i < 0 ? 6 : i]++; } return { stat: { n: ms.length, sum: ms.reduce((a, b) => a + b, 0), max: Math.max(...ms), h } }; };
const VIEWS = ['map', 'sessions', 'inquiries', 'docs', 'lists', 'branches', 'program', 'files', 'state'];
const days = Object.fromEntries(['aaaaaaaa', 'bbbbbbbb'].flatMap((id, k) => Array.from({ length: 6 }, (_, i) => ['2026-12-1' + (i + 2) + '/' + id + '.json', {
  v: i > 4 ? 2 : 1, at: '2026-12-1' + (i + 3) + 'T08:00:00Z', browserId: id, browser: k ? 'Windows Chrome' : 'iPhone Safari', buckets: EDGES, hidden: i,
  views: { drawn: Object.fromEntries(VIEWS.filter((_, v) => (v + i) % 3).map((v, n) => [v, { cold: stat(800 + n * 700 + i * 90, 1100 + n * 800, ...(n === 2 && i === 2 ? [3_000_000] : [])) }])) },
  failures: i > 4 ? [{ where: 'kits/lists.js', why: 'The list of the repositories a reader keeps is left out', message: 'GitHub Error 502: Server Error', count: 2 + k, views: ['map'], visits: {} }] : [],
  loads: i > 4 ? [{ page: 'app/index.html', view: 'map', ms: 3000, waits: { library: 1900, code: 200, drawn: 900 }, longest: 'library', on: { file: 'x.io app.js', ms: 1800 }, library: {} }] : [], openings: [], leftOut: 0,
}])));
const FILES = {
  '.web-tools.json': JSON.stringify({ programs: [{ name: 'speed', label: 'Speed', path: 'programs/speed', watches: [], measures: [HOME + '@main:logs/load-timing/'] }] }),
  'programs/speed/README.md': '# Speed\n\nHow fast it is.\n',
};
async function answers(page) {
  const json = (r, body) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route(/api\.github\.com\/repos\/mehrlander\/web-tools-private\//, (r) => {
    const at = decodeURIComponent(r.request().url().split(HOME + '/')[1]).replace(/\?.*$/, ''), raw = /raw/.test(r.request().headers().accept || '');
    const text = (t) => raw ? r.fulfill({ status: 200, contentType: 'application/vnd.github.raw; charset=utf-8', body: t }) : json(r, { sha: 'x', size: Buffer.byteLength(t), encoding: 'base64', content: Buffer.from(t).toString('base64') });
    if (at === 'git/trees/main:logs/load-timing') return json(r, { truncated: false, tree: Object.keys(days).map((path) => ({ path, type: 'blob', sha: path.replace(/\W/g, '-') })) });
    const day = Object.keys(days).find((p) => at === 'git/blobs/' + p.replace(/\W/g, '-')), file = FILES[at.replace(/^contents\//, '')];
    if (day) return text(JSON.stringify(days[day]));
    return file == null ? r.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not Found"}' }) : text(file);
  });
  await page.route(/contents\/docs\/tests\.csv/, async (r) => { await new Promise((ok) => setTimeout(ok, SLOW)); return r.fallback(); });
}

export default async function (page) {
  const bad = [], hold = (ok, what) => { if (!ok) bad.push(what); };
  const phone = page.viewportSize(), shots = process.env.TIME_SHOTS;
  await answers(page);
  await page.evaluate(() => localStorage.setItem('ghToken', 'ghp_' + 'f'.repeat(36)));
  for (const size of [phone, { width: 1280, height: 800 }]) {
    const w = size.width, box = (sel) => page.locator(sel).first().boundingBox();
    await page.setViewportSize(size);
    await page.goto(new URL('?view=map&tab=tests', page.url().split('?')[0]).href);
    await page.waitForFunction(() => window.__loadTiming?.views.some((v) => v.kind === 'content' && v.view === 'map'), null, { timeout: 20000 });
    await page.evaluate(() => Alpine.$data(document.querySelector('[x-data^="fab"]')).openFloor('traffic'));
    // The panel grows as its page comes in, and a tap in that time lands on the tab under the button.
    await page.waitForFunction((sel) => { const at = document.querySelector(sel)?.getBoundingClientRect().top, was = window.__pillAt; window.__pillAt = at; return at > 0 && at === was; }, '[data-traffic-pill="live"]', { polling: 300, timeout: 20000 });
    await page.locator('[data-traffic-pill="live"]').click();
    await page.waitForSelector('[data-opening-lane]', { timeout: 10000 });
    await page.waitForTimeout(600);
    const said = await page.locator('[data-opening-said]').innerText();
    console.log(w + ' opening: ' + said);
    hold(+/for ([\d.]+) s of that tests\.csv was being read/.exec(said)?.[1] >= SLOW / 1000, w + ': the sentence does not name the slow read: ' + said);
    const lane = '[data-opening-lane]:has([data-opening-bar]:has-text("tests.csv"))';
    await page.locator(lane).first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    const bar = await box(lane + ' .bg-primary\\/40'), line = await box(lane + ' .bg-base-content');
    hold(bar && line && line.x >= bar.x + bar.width - 1, w + ': the first content is drawn before the read it waited for: ' + JSON.stringify([bar, line]));
    if (shots) await page.screenshot({ path: `${shots}/opening-${w}.png` });
    await page.locator(lane).first().click();
    await page.waitForSelector('[data-opening-tip]', { state: 'visible' });
    await page.waitForTimeout(300);
    const at = await box(lane), tip = await page.locator('[data-opening-tip]').locator('..').boundingBox();
    hold(tip.x >= 0 && tip.x + tip.width <= w && (Math.abs(tip.y - at.y - at.height) < 12 || Math.abs(tip.y + tip.height - at.y) < 12), w + ': the popup is not beside its lane: ' + JSON.stringify([at, tip]));
    if (shots) await page.screenshot({ path: `${shots}/opening-${w}-tapped.png` });

    await page.goto(new URL('?view=program&program=speed&tab=measures', page.url().split('?')[0]).href);
    await page.waitForSelector('[data-times-row]', { timeout: 20000 });
    await page.waitForTimeout(500);
    const seen = await page.evaluate(() => {
      const heads = [...document.querySelector('[data-times-of]').querySelector('.grid').children].map((c) => { const r = document.createRange(); r.selectNodeContents(c); const b = r.getBoundingClientRect(); return [b.left, b.right, c.textContent]; }).filter(([l, r]) => r > l);
      return { said: [...document.querySelectorAll('[data-times-said]')].map((e) => e.textContent), left: document.querySelector('[data-times-left]').textContent, heads, bars: document.querySelectorAll('[data-times-day] .rounded-t-\\[1px\\]').length,
        wide: [...document.querySelectorAll('[data-measure-filed] *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length, lit: getComputedStyle(document.querySelector('[data-times-day] .rounded-t-\\[1px\\]')).backgroundColor };
    });
    console.log(w + ' days: ' + seen.said.join(' | '));
    hold(seen.said.length === 2 && seen.said.every((s) => /^Slowest: /.test(s)), w + ': a device has no sentence');
    hold(/50 min for \w+ on Dec 14: the page was on no screen/.test(seen.left), w + ': the reading left out is not said: ' + seen.left);
    hold(seen.bars > 40 && !/, 0\)$|transparent/.test(seen.lit), w + ': the columns are not drawn: ' + seen.bars + ' ' + seen.lit);
    hold(!seen.wide, w + ': ' + seen.wide + ' parts run past the screen');
    for (let i = 1; i < seen.heads.length; i++) hold(seen.heads[i][0] >= seen.heads[i - 1][1] - 0.5, w + ': two headings overlap: ' + seen.heads[i - 1][2] + ', ' + seen.heads[i][2]);
    if (shots) await page.screenshot({ path: `${shots}/days-${w}.png` });
  }
  if (bad.length) throw new Error(bad.join('\n'));
}
