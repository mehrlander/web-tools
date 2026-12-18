// screenshot.mjs interaction scenario: a program's figure tab (programs[].figures),
// with the nodes and edges read from web-tools-private's checkout through the
// sibling-contents shim.
//
//   node node/render/screenshot.mjs app/index.html \
//     --script node/render/scenarios/app-program-figure.mjs --out node/.preview/app-program-figure.png
//   (a phone: add --width 390 --height 844 --touch)
//
// The app boots tokenless in a render, so a token is set here for the shim,
// which ignores it. Logs FIGURE with what the tab drew, so the log says what
// the PNG shows.
//
//   FIG_PROGRAM=background  (default) the program to open
//   FIG_KEY=gemini        (default) the figure tab
//   FIG_PICK=<node id>    tap that node, so its card shows in the linked-swiper
import { readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';

const PROGRAM = process.env.FIG_PROGRAM || 'background';
const KEY = process.env.FIG_KEY || 'gemini';
const PICK = process.env.FIG_PICK || '';
const PRIVATE_DIR = process.env.WEB_TOOLS_PRIVATE_DIR || '';
const C = 'document.querySelector(\'[data-program-page]\')?.closest(\'[x-data]\')?._x_dataStack?.[0]';
export default async function (page) {
  await page.waitForFunction(() => window.__app && window.Alpine, null, { timeout: 30000 });
  if (PRIVATE_DIR && existsSync(PRIVATE_DIR)) {
    await page.route(/api\.github\.com\/repos\/mehrlander\/web-tools-private\/contents\/([^?]+)/, r => {
      const rel = decodeURIComponent(r.request().url().match(/\/contents\/([^?]+)/)?.[1] || '');
      const fp = path.resolve(PRIVATE_DIR, rel);
      if (fp.startsWith(path.resolve(PRIVATE_DIR) + path.sep) && existsSync(fp) && statSync(fp).isFile()) {
        let buf = readFileSync(fp);
        if (rel === 'state/configs.json' && existsSync(path.join(PRIVATE_DIR, '.web-tools.json'))) {
          try {
            const cfg = JSON.parse(readFileSync(path.join(PRIVATE_DIR, '.web-tools.json'), 'utf8'));
            const d = JSON.parse(buf.toString('utf8'));
            if (d.repos?.['mehrlander/web-tools-private']) d.repos['mehrlander/web-tools-private'].config = cfg;
            buf = Buffer.from(JSON.stringify(d));
          } catch {}
        }
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
          type: 'file', path: rel, size: buf.length, encoding: 'base64', content: buf.toString('base64'),
        }) });
      }
      return r.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not Found"}' });
    });
  }
  // The token is a stand-in, so the account's repository list, which no
  // local rule answers, is answered empty rather than with GitHub's 401,
  // which swaps the view for the token screen.
  await page.route(/api\.github\.com\/user(\/|\?|$)/, r => r.fulfill({ status: 200, contentType: 'application/json', body: /\/user\/repos/.test(r.request().url()) ? '[]' : '{"login":"shot"}' }));
  // The estate's declarations come from the shell's config cache, which a
  // tokenless boot leaves empty: read it again once the token is set.
  await page.evaluate(async ([name, key]) => {
    window.TOKEN = 'shot-token';
    await window.__app.loadEstateSidebar();
    void window.__app.sidebarPrograms;
    window.__app.goProgram(name, key);
  }, [PROGRAM, KEY]);
  await page.waitForTimeout(1000);
  await page.waitForFunction(`(() => { const x = ${C}; const p = x?.page; return !!(p && p.figures?.find(f => f.key === ${JSON.stringify(KEY)})); })()`, null, { timeout: 45000 });
  await page.evaluate((key) => { window.__app.goProgramTab(key); }, KEY);
  await page.waitForFunction(`(() => { const x = ${C}; const p = x?.page, f = p?.figures?.find(f => f.key === ${JSON.stringify(KEY)});
    return f && x.figState(p, f) === 'ok' && document.querySelector('[data-program-figure] [data-ls="head"] h2')
      && (document.querySelector('[data-program-figure] svg') || document.querySelector('[data-program-figure] [data-figure-lanes]') || document.querySelector('[data-program-figure] [role="option"]')); })()`, null, { timeout: 45000 });
  await page.waitForTimeout(600);
  if (PICK) {
    await page.evaluate((k) => {
      const el = document.querySelector(`[data-program-figure] [data-node="${k}"]`);
      if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }, PICK);
    await page.waitForTimeout(450);
  }
  const info = await page.evaluate(() => ({
    nodes: document.querySelectorAll('[data-program-figure] [data-node]').length,
    stacked: document.querySelector('[data-figure-swiper]')?.hasAttribute('data-ls-stacked') || false,
    hasSvg: !!document.querySelector('[data-program-figure] svg'),
    lanes: document.querySelector('[data-program-figure] [data-figure-lanes]')?.getAttribute('data-figure-lanes') || '',
    listRows: document.querySelectorAll('[data-program-figure] [role="option"]').length,
    caption: document.querySelector('[data-program-figure] [data-part="caption"]')?.textContent || '',
    head: document.querySelector('[data-program-figure] [data-ls="head"] h2')?.textContent || '',
    counter: document.querySelector('[data-program-figure] [data-ls="head"]')?.textContent?.match(/\d+\/\d+/)?.[0] || '',
    urlItem: new URLSearchParams(location.search).get('item') || '',
  }));
  console.log('FIGURE ' + JSON.stringify(info));
}
