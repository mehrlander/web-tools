// The inquiry page's question cards, measured on real records from the
// web-tools-private checkout beside this one: prints one line,
// `inquiry-heights: {…}`, with each card's height, the tallest against the
// window, and whether a tap on a question's number leaves its title in view.
//
//   SHOT_GIT_API=1 npm run shot -- pages/inquiry.html --hash "id=view-data-models-…" \
//     --script node/render/scenarios/inquiry-heights.mjs
//
// Q=<n> names the question to tap (default the tallest).
export default async (page) => {
  await page.evaluate(() => { try { localStorage.setItem('ghToken', 'local-preview'); } catch {} });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-part="question"]', { timeout: 20000 });
  await page.waitForTimeout(2500);
  const read = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('[data-part="question"]')];
    const heights = cards.map((c) => Math.round(c.getBoundingClientRect().height));
    const scrolls = cards.map((c) => { const b = c.querySelector('[data-part="question-body"]'); return b ? b.scrollHeight - b.clientHeight : 0; });
    return { heights, scrolls, whole: Math.round(document.querySelector('main[data-part="questions"]').getBoundingClientRect().height), window: innerHeight };
  });
  const tall = read.scrolls.some(Boolean) ? read.scrolls : read.heights;
  const n = +process.env.Q || tall.indexOf(Math.max(...tall)) + 1;
  await page.evaluate((i) => document.querySelector('#q' + i + ' button').click(), n);
  await page.waitForTimeout(1200);
  const at = await page.evaluate((i) => {
    const c = document.querySelector('#q' + i), h = c.querySelector('h2').getBoundingClientRect(), r = c.getBoundingClientRect();
    const seen = document.elementFromPoint(h.left + 5, h.top + 5);
    return { title: !!seen && c.contains(seen), top: Math.round(r.top), bottom: Math.round(r.bottom) };
  }, n);
  console.log('inquiry-heights: ' + JSON.stringify({ ...read, tapped: n, ...at }));
};
