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
//   FIG_PROGRAM=sessions  (default) the program to open
//   FIG_KEY=gemini        (default) the figure tab
//   FIG_PICK=<node id>    tap that node, so its detail shows under the figure
const PROGRAM = process.env.FIG_PROGRAM || 'sessions';
const KEY = process.env.FIG_KEY || 'gemini';
const PICK = process.env.FIG_PICK || '';
const C = 'document.querySelector(\'[data-program-page]\')?.closest(\'[x-data]\')?._x_dataStack?.[0]';
export default async function (page) {
  await page.waitForFunction(() => window.__app && window.Alpine, null, { timeout: 30000 });
  // The token is a stand-in, so the account's repository list, which no
  // local rule answers, is answered empty rather than with GitHub's 401,
  // which swaps the view for the token screen.
  await page.route(/api\.github\.com\/user(\/|\?|$)/, r => r.fulfill({ status: 200, contentType: 'application/json', body: /\/user\/repos/.test(r.request().url()) ? '[]' : '{"login":"shot"}' }));
  // The estate's declarations come from the shell's config cache, which a
  // tokenless boot leaves empty: read it again once the token is set.
  await page.evaluate(async ([name, key]) => { window.TOKEN = 'shot-token'; await window.__app.loadEstateSidebar(); window.__app.goProgram(name, key); }, [PROGRAM, KEY]);
  await page.waitForFunction(`(() => { const x = ${C}; const p = x?.page, f = p?.figures?.find(f => f.key === ${JSON.stringify(KEY)});
    return f && x.figState(p, f) === 'ok' && document.querySelector('[data-program-figure] svg'); })()`, null, { timeout: 90000 });
  await page.waitForTimeout(600);
  if (PICK) {
    await page.evaluate((k) => document.querySelector(`[data-program-figure] [data-node="${k}"]`)?.dispatchEvent(new MouseEvent('click', { bubbles: true })), PICK);
    await page.waitForTimeout(400);
  }
  const info = await page.evaluate(() => ({
    nodes: document.querySelectorAll('[data-program-figure] [data-node]').length,
    caption: document.querySelector('[data-program-figure] [data-part="caption"]')?.textContent || '',
    detail: document.querySelector('[data-figure-detail] h3')?.textContent || '',
  }));
  console.log('FIGURE ' + JSON.stringify(info));
}
