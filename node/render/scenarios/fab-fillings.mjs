// Drive the FAB sidebar to a form page's Other examples for a pixel check. The
// index it reads is private and the sandbox holds no token, so one is stood in.
//
//   npm run shot -- pages/inspection.html --script node/render/scenarios/fab-fillings.mjs
import { fabParts } from '../fab-parts.mjs';

const R = 'mehrlander/web-tools';
const ROWS = [
  ['pages/demos/inspection-versions.json', 'Branch drift, drawn two ways', '2026-12-27'],
  ['pages/demos/inspection-bakeoff.json', 'APP.md, opening: first and second chairs at 20 and 50 words', '2026-12-26'],
  ...[1, 2, 3, 4].map(n => [`pages/demos/made-up-${n}.json`, 'A made-up filling, number ' + n, '2026-12-0' + (9 - n)]),
].map(([path, title, added]) => ({ repo: R, path, title, added, open: `pages/inspection.html?src=${R}:${path}` }));

export default async (page) => {
  await page.waitForFunction(() => window.Alpine && document.querySelector('[x-data^="fab"]'), null, { timeout: 15000 });
  await fabParts(page);
  await page.evaluate(async (rows) => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="fab"]'));
    window.StateFiles = { read: async () => ({ doc: { pages: { 'pages/inspection.html': rows } } }) };
    d.repo = 'mehrlander/web-tools'; d.path = 'pages/inspection.html';
    d.readLayers = () => [{ repo: d.repo, ref: '', path: d.path, type: 'page' }]; d.refreshLayers();
    d._savedToken = () => 'stand-in'; d.hasToken = true;
    d.open = true; d.setTab('data'); await d.openData(); d._fillingsFor = '';
    d._subjectWin = () => ({ location: { search: '?src=mehrlander/web-tools:pages/demos/inspection-bakeoff.json', hash: '' } });
    await d.loadFillings();
    await d.loadPageLog(true);
  }, ROWS);
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelector('[data-fab-fillings]')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
};
