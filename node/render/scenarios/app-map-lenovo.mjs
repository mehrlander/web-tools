// screenshot.mjs interaction scenario: the Map's two diagram tabs, Lenovo and
// Session processing (Harness), drawn from the `diagrams` a web-tools-private
// checkout declares, read through a contents shim.
//
//   WEB_TOOLS_PRIVATE_DIR=<checkout> node node/render/screenshot.mjs app/index.html \
//     --script node/render/scenarios/app-map-lenovo.mjs --out node/.preview/app-map-lenovo.png
//   (a phone: add --width 390 --height 844 --touch)
//
//   FIG_TAB=lenovo        (default) the tab: lenovo or session-processing
//   FIG_PICK=<node id>    tap that box, so its card shows
//   FIG_IN=compact        (default) the drawing the box is tapped in: compact or figure
//   FIG_DECK=1            open the cards full screen
//   FIG_LINK=1            tap the first link chip, which opens the other tab
//   FIG_SCROLL=<px>       scroll the pane this far before the taps
// Logs DIAGRAM with what the tab drew, so the log says what the PNG shows.
import { readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';

const TAB = process.env.FIG_TAB || 'lenovo';
const PICK = process.env.FIG_PICK || '';
const IN = process.env.FIG_IN || 'compact';
const SCROLL = +(process.env.FIG_SCROLL || 0);
const PRIVATE_DIR = process.env.WEB_TOOLS_PRIVATE_DIR || '';
const DRAWN = '[data-diagram-map] [data-part="detail"] [data-ls="head"] h2';
export default async function (page) {
  await page.waitForFunction(() => window.__app && window.Alpine, null, { timeout: 30000 });
  if (PRIVATE_DIR && existsSync(PRIVATE_DIR)) {
    await page.route(/api\.github\.com\/repos\/mehrlander\/web-tools-private\/contents\/([^?]+)/, r => {
      const rel = decodeURIComponent(r.request().url().match(/\/contents\/([^?]+)/)?.[1] || '');
      const fp = path.resolve(PRIVATE_DIR, rel);
      if (fp.startsWith(path.resolve(PRIVATE_DIR) + path.sep) && existsSync(fp) && statSync(fp).isFile()) {
        const buf = readFileSync(fp);
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
          type: 'file', path: rel, size: buf.length, encoding: 'base64', content: buf.toString('base64'),
        }) });
      }
      return r.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not Found"}' });
    });
  }
  await page.route(/api\.github\.com\/user(\/|\?|$)/, r => r.fulfill({ status: 200, contentType: 'application/json', body: /\/user\/repos/.test(r.request().url()) ? '[]' : '{"login":"shot"}' }));
  await page.evaluate((tab) => { window.TOKEN = 'shot-token'; window.__app.goMap(tab); }, TAB);
  await page.waitForSelector(DRAWN, { timeout: 45000 });
  await page.waitForTimeout(400);
  const tap = async (sel) => {
    await page.evaluate((s) => document.querySelector(s)?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })), sel);
    await page.waitForTimeout(800);
  };
  if (SCROLL) {
    await page.evaluate((y) => {
      let el = document.querySelector('[data-diagram-map]');
      while (el && !(el.scrollHeight > el.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
      (el || document.scrollingElement).scrollTop = y;
    }, SCROLL);
    await page.waitForTimeout(300);
  }
  if (PICK) await tap(`[data-diagram-map] [data-part="${IN}"] [data-node="${PICK}"]`);
  if (process.env.FIG_LINK) await tap('[data-diagram-map] [data-fig-link]');
  if (process.env.FIG_DECK) await tap('[data-diagram-map] [data-swipe-cards]');
  const info = await page.evaluate(() => ({
    diagram: document.querySelector('[data-diagram-map]')?.getAttribute('data-diagram-map') || '',
    drawings: [...document.querySelectorAll('[data-diagram-map] [data-diagram]')].map(n => n.getAttribute('data-diagram')),
    boxes: document.querySelectorAll('[data-diagram-map] [data-part="figure"] [data-node]').length,
    links: document.querySelectorAll('[data-diagram-map] [data-fig-link]').length,
    card: document.querySelector('[data-diagram-map] [data-ls="head"]')?.textContent.trim().replace(/\s+/g, ' ') || '',
    picked: [...document.querySelectorAll('[data-diagram-map] [data-node][aria-selected="true"]')].map(n => n.getAttribute('data-node')),
    deck: 'deckOpen' in document.documentElement.dataset,
    address: location.search,
  }));
  console.log('DIAGRAM ' + JSON.stringify(info));
}
