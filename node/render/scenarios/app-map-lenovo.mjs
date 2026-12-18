// screenshot.mjs interaction scenario: the Map's Lenovo tab (Harness), whose
// figures are the Background program's lanes figures, read from a
// web-tools-private checkout through the same contents shim as
// app-program-figure.mjs.
//
//   WEB_TOOLS_PRIVATE_DIR=<checkout> node node/render/screenshot.mjs app/index.html \
//     --script node/render/scenarios/app-map-lenovo.mjs --out node/.preview/app-map-lenovo.png
//   (a phone: add --width 390 --height 844 --touch)
//
//   FIG_KEY=gemini        (default) the figure tab: gemini or session-flow
//   FIG_PICK=<node id>    tap that box, so its card shows
//   FIG_SCROLL=<px>       scroll the pane this far before the shot
// Logs LENOVO with what the tab drew, so the log says what the PNG shows.
import { readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';

const KEY = process.env.FIG_KEY || 'gemini';
const PICK = process.env.FIG_PICK || '';
const SCROLL = +(process.env.FIG_SCROLL || 0);
const PRIVATE_DIR = process.env.WEB_TOOLS_PRIVATE_DIR || '';
const C = 'document.querySelector(\'[data-lenovo-map]\')?.closest(\'[x-data]\')?._x_dataStack?.[0]';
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
  await page.evaluate(() => { window.TOKEN = 'shot-token'; window.__app.goMap('lenovo'); });
  await page.waitForFunction(`(() => { const x = ${C}; return !!(x && x.set && document.querySelector('[data-lenovo-map] [data-figure-lanes]')); })()`, null, { timeout: 45000 });
  if (KEY !== 'gemini') {
    await page.evaluate((k) => document.querySelector(`[data-lenovo-map] [data-part="figure-tabs"] [data-figure="${k}"]`)?.click(), KEY);
    await page.waitForTimeout(400);
  }
  if (PICK) {
    await page.evaluate((k) => document.querySelector(`[data-lenovo-map] [data-node="${k}"]`)?.dispatchEvent(new MouseEvent('click', { bubbles: true })), PICK);
    await page.waitForTimeout(400);
  }
  if (SCROLL) {
    await page.evaluate((y) => {
      let el = document.querySelector('[data-lenovo-map]');
      while (el && !(el.scrollHeight > el.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
      (el || document.scrollingElement).scrollTop = y;
    }, SCROLL);
    await page.waitForTimeout(300);
  }
  const info = await page.evaluate(() => ({
    tabs: [...document.querySelectorAll('[data-lenovo-map] [data-part="figure-tabs"] [role="tab"]')].map(t => t.textContent.trim() + (t.getAttribute('aria-selected') === 'true' ? '*' : '')),
    layout: document.querySelector('[data-lenovo-map] [data-figure-lanes]')?.getAttribute('data-figure-lanes') || '',
    boxes: document.querySelectorAll('[data-lenovo-map] [data-node]').length,
    links: document.querySelectorAll('[data-lenovo-map] [data-fig-link]').length,
    detail: document.querySelector('[data-lenovo-map] [data-part="detail"] h4')?.textContent || '',
    width: document.querySelector('[data-lenovo-map] [data-part="figure"]')?.clientWidth || 0,
  }));
  console.log('LENOVO ' + JSON.stringify(info));
}
