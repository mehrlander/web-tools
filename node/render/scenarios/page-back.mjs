// Closing the deck of pages/turn.html and pages/branch.html leaves for where the
// thing in it lives, also after the page has moved its own address along, and an
// address changed by the reader opens the new thing.
//
// test:browser: pages/turn.html --width 390
import assert from 'node:assert/strict';

const at = (h) => `2026-12-01T0${h}:00:00.000Z`, SHORT = 'aaaa1111', DAY = '2026-12-01';
const RECORD = { schema: 28, short: SHORT, day: DAY, started: at(1), ended: at(5), repos: [], tools: [],
  prompts: [1, 2, 3].map((n) => ({ at: at(n), text: 'Ask number ' + n })),
  responses: [1, 2, 3].map((n) => ({ at: at(n).replace(':00:00', ':10:00'), text: 'Reply number ' + n })) };

export default async function (page) {
  const origin = new URL(page.url()).origin, went = [];
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  await page.addInitScript(() => { try { localStorage.setItem('ghToken', 'ghp_stand_in'); } catch {} });
  await page.route('https://api.github.com/**', (route) => {
    const p = decodeURIComponent(new URL(route.request().url()).pathname);
    if (p.endsWith(`/${DAY}-${SHORT}.json`)) {
      const text = JSON.stringify(RECORD);
      return json(route, { content: Buffer.from(text).toString('base64'), encoding: 'base64', sha: 'a', size: text.length });
    }
    if (/\/repos\/me\/store\/compare\//.test(p)) return json(route, { status: 'ahead', ahead_by: 0, behind_by: 0, total_commits: 0, commits: [], files: [] });
    if (/\/repos\/me\/store\/pulls$/.test(p)) return json(route, []);
    if (p === '/repos/me/store') return json(route, { default_branch: 'main' });
    if (/\/repos\/mehrlander\/web-tools\//.test(p)) return route.fallback();
    return json(route, { message: 'Not Found' }, 404);
  });
  // Where each page leaves for, which is on the deployed site.
  await page.route('https://mehrlander.github.io/web-tools/{app,pages}/**', (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback();
    went.push(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: 'elsewhere' });
  });
  const open = async (name, hash) => { await page.goto('about:blank'); await page.goto(`${origin}/pages/${name}${hash}`); };
  const deck = () => page.waitForSelector('.sd-overlay', { timeout: 20000 });
  const left = async () => { await page.waitForFunction(() => document.body.textContent === 'elsewhere', null, { timeout: 8000 }).catch(() => {}); return page.url(); };

  const turn = (n) => `#id=${DAY}-${SHORT}&turn=${n}`;
  await open('turn.html', turn(2));
  await deck();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => /turn=3/.test(location.hash));
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  assert.match(await left(), /pages\/session\.html#id=aaaa1111.*turn=3/, 'Escape goes to the turn in view, in its session');

  await open('turn.html', turn(1));
  await deck();
  await page.evaluate((h) => { location.hash = h; }, turn(3));
  await page.waitForFunction(() => /turn 3|Turn 3/.test(document.title), null, { timeout: 20000 });
  await deck();

  await open('branch.html', '#gh=me/store@one');
  await deck();
  await page.evaluate(() => { location.hash = '#gh=me/store@other'; });
  await page.waitForFunction(() => window.__branchTarget?.branch === 'other', null, { timeout: 20000 });
  await deck();
  await page.keyboard.press('Escape');
  assert.match(await left(), /app\/\?view=branches/, 'and Escape still leaves for the list of branches');
}
