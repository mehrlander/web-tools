// A walkthrough across two documents on the toss renderer, its keys joined to
// the address with `&` as look-link.py and look.js write them: the first
// document draws, Next opens the second, and a reload there keeps the stop. The first
// visit starts the walkthrough once, and a restart hands the card a solid ground.
//
//   npm run shot -- pages/toss-render.html --script node/render/scenarios/toss-look-documents.mjs
//
// Prints one line per stage: the heading shown, the walkthrough's message and
// the address's fragment. Exits by throwing where a document did not draw.
// SHAPE=data names the documents by #data= instead of #gh=.
//
// test:browser: pages/toss-render.html
const DOCS = ['docs/diagrams.md', 'docs/loader.md'];
export default async (page) => {
  const key = process.env.SHAPE === 'data' ? 'data' : 'gh';
  const at = (d) => `pages/toss-render.html#${key}=mehrlander/web-tools@main:${d}`;
  const steps = DOCS.map((d, i) => ({ page: at(d), at: 'css:h1', say: 'Document ' + (i + 1) }));
  const enc = Buffer.from(JSON.stringify(steps)).toString('base64url');
  // Locators, since the document and the card each sit in a shadow root.
  const read = async (label, n) => {
    const h1 = page.locator('h1:visible').first(), say = page.getByText('Document ' + n, { exact: true }).first();
    // Next reloads the page, so a card seen once may belong to the page that is
    // leaving: both have to be there on two looks, 600 ms apart.
    for (let seen = 0, until = Date.now() + 15000; seen < 2 && Date.now() < until;) {
      await page.waitForTimeout(600);
      seen = await say.isVisible().catch(() => false) && await h1.count().catch(() => 0) ? seen + 1 : 0;
    }
    const r = { h1: (await h1.count()) ? (await h1.innerText()).trim() : '', say: await say.isVisible(),
      error: (await page.getByText(/GitHub Error/).count()) ? (await page.getByText(/GitHub Error/).first().innerText()).split('\n')[0] : '',
      hash: (await page.evaluate(() => location.hash)).replace(/steps=[\w-]+/, 'steps=…') };
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-' + label + '.png' });
    console.log(`toss-look ${label}: ${JSON.stringify(r)}`);
    if (!r.h1 || !r.say) throw new Error(`${label}: the document or its step did not show`);
  };
  // A changed fragment makes the renderer reload itself, so start from a blank
  // document rather than from the open page.
  const url = page.url().split('#')[0].replace(/\?.*/, '');
  await page.addInitScript(() => { window.starts = 0; addEventListener('look:step', () => window.starts++); });
  await page.goto('about:blank');
  await page.goto(url + `#${key}=mehrlander/web-tools@main:${DOCS[0]}&steps=${enc}`, { waitUntil: 'domcontentloaded' });
  await read('first', 1);
  const starts = await page.evaluate(() => window.starts);
  if (starts !== 1) throw new Error(`first: the walkthrough started ${starts} times`);
  // Once the launcher stands in the card, the walkthrough is put up again.
  const ground = () => page.evaluate(() => getComputedStyle(document.querySelector('[data-look="dock"]')).backgroundColor);
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--look-dock-face'));
  await page.waitForTimeout(700);
  await page.evaluate((steps) => { Look.stop({ keep: true }); Look.start(steps, { link: false }); }, steps);
  await page.waitForTimeout(1000);
  const was = await ground();
  console.log('toss-look restarted: ' + was);
  if (/\/ 0?\./.test(was)) throw new Error('restarted: the page shows through the card, ' + was);
  await page.getByRole('button', { name: 'Next' }).or(page.getByRole('link', { name: 'Next' })).first().click();
  await read('next', 2);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await read('reload', 2);
};
