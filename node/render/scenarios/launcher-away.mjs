// The userscript launcher on a page that is not ours, as the phone runs it: in a
// world of its own, over the page's document. Holds what jsdom cannot: what the
// page's own script can read of it, the copied HTML, where the button and its
// menu are drawn, a touch the phone takes over, a tap on a far tab, and the SVG
// picture's colours. userscript-stubs.test.mjs holds the rest.
//
//   npm run shot -- userscripts/setup.html --script node/render/scenarios/launcher-away.mjs --width 390 --height 844 --touch
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../../repo-root.mjs';

const BRIDGE = 'https://box.fixture.ts.net/';
const AWAY = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Away</title>
  <body><noscript>none</noscript><script>1</script><p style="${'color:rgb(1, 2, 3)'}">First line of a page away.</p><p style="${'color:rgb(4, 5, 6)'}">Second line.</p>`;
// Before the body runs: storage with an address in it, and hold of the closed root.
const BEFORE = `const kept = { wt_bridge_url: '${BRIDGE}', wt_autocheck_updates: false };
  globalThis.asked = []; globalThis.copied = [];
  globalThis.GM = { getValue: async k => kept[k] ?? null, setValue: async (k, v) => { kept[k] = v; },
    xmlHttpRequest: q => { asked.push(q.url); q.onload({ status: 404, responseText: '' }); } };
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (init) { return globalThis.root = attach.call(this, init); };
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { copied.push(t); } } });`;

export default async function (page) {
  const wrong = [], say = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'NOT '} ${what}`); if (!ok) wrong.push(what); };
  await page.route('https://away.test/**', r => r.fulfill({ contentType: 'text/html', body: AWAY }));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  let world = 0;
  cdp.on('Runtime.executionContextCreated', ({ context }) => { if (context.name === 'launcher') world = context.id; });
  const body = readFileSync(path.join(repoRoot, 'userscripts/lib/launcher.js'), 'utf8');
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { worldName: 'launcher',
    source: `if (location.host === 'away.test') document.addEventListener('DOMContentLoaded', () => { ${BEFORE}\n${body}\nwindow.wtLauncher(); });` });
  const run = async (fn, ...args) => {
    const { result, exceptionDetails: bad } = await cdp.send('Runtime.evaluate', { contextId: world, awaitPromise: true, returnByValue: true, expression: `(${fn})(...${JSON.stringify(args)})` });
    if (bad) throw new Error(bad.exception?.description || bad.text);
    return result.value;
  };
  const open = async pos => {
    await page.goto('https://away.test/');
    await page.evaluate(p => localStorage.setItem('wt-launcher-pos', JSON.stringify(p)), pos);
    await page.reload();
    await page.waitForTimeout(200);
  };
  const box = sel => run(s => { const b = root.querySelector(s).getBoundingClientRect(); return { x: b.x, y: b.y, right: b.right, bottom: b.bottom }; }, sel);
  const click = async sel => { await run(s => root.querySelector(s).click(), sel); await page.waitForTimeout(100); };
  const drawer = async () => { const b = await box('.btn'); await page.mouse.click(b.x + 20, b.y + 20); await page.waitForTimeout(400); };
  const { width: w, height: h } = page.viewportSize();
  const inside = b => b.x >= 0 && b.y >= 0 && b.right <= w && b.bottom <= h;
  const place = { right: 24, bottom: 24 };

  console.log('\n--- the launcher on a page away ---');
  await open(place);
  await run(async () => { while (!root.querySelector('[data-bridge-link]').href) await new Promise(r => setTimeout(r, 20)); });
  const sees = await page.evaluate(() => document.documentElement.outerHTML + (document.getElementById('wt-launcher').shadowRoot?.innerHTML || '') + JSON.stringify({ ...localStorage }));
  say(!sees.includes('fixture.ts.net'), 'the page cannot read the Bridge address');

  await drawer();
  say(await run(() => { const at = root.querySelector('.btn').getBoundingClientRect().x; return [...root.querySelectorAll('.dock-link')].every(a => a.getBoundingClientRect().right <= at); }), 'the links at the foot of the drawer are clear of the button');
  await click('.deck-tab[data-slide-id="meta"]');
  await page.waitForTimeout(1200);
  say(!(await run(() => asked.length || root.querySelector('.snap-img').hasAttribute('src'))), 'a tap on Details draws no slide on the way');
  await click('.deck-tab[data-slide-id="html"]');
  await click('.copy-btn');
  const html = await run(() => copied.at(-1));
  say(html.includes('First line') && !/wt-launcher|fixture/.test(html), `the copied HTML is the page alone (${html.length} characters)`);
  await click('.deck-tab[data-slide-id="snap"]');
  await click('[data-snap-engine="svg"]');
  const svg = decodeURIComponent(await run(() => root.querySelector('.snap-img').src));
  say(/color:rgb\(1, 2, 3\)[^>]*>First/.test(svg) && /color:rgb\(4, 5, 6\)[^>]*>Second/.test(svg), 'the SVG picture gives each line its own colour');

  for (const [name, right, bottom] of [['bottom right', 24, 24], ['bottom left', w - 80, 24], ['top right', 24, h - 80], ['top left', w - 80, h - 80], ['a place from a wider window', 1200, 24]]) {
    await open({ right, bottom });
    const b = await box('.btn');
    await page.mouse.move(b.x + 20, b.y + 20);
    await page.mouse.down();
    await page.waitForTimeout(650);
    await page.mouse.up();
    const m = await box('.menu');
    say(inside(b) && inside(m), `${name}: the button and its menu are in the window`);
  }

  await open(place);
  const b = await box('.btn'), touchPoints = [{ x: b.x + 20, y: b.y + 20 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
  await page.waitForTimeout(80);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await page.waitForTimeout(700);
  say(await run(() => root.querySelector('.menu').hidden), 'a touch the phone takes over opens no menu');
  await drawer();
  if (wrong.length) throw new Error('the launcher away: ' + wrong.join('; '));
}
