// screenshot.mjs interaction scenario: the Branches view's strip, one branch
// open beside the list it was opened from (kits/linked-swiper.js), which
// replaces the takeover deck at wide widths.
//
//   node node/render/screenshot.mjs app/index.html \
//     --script node/render/scenarios/branch-strip.mjs \
//     --out node/.preview/branch-strip.png --width 1400 --height 900
//
// At a phone width the same open shows the takeover, and the eval says so.
// What the pixels prove: the strip mounts the deck's branchBrief, and the
// brief's facts row lands in the strip's head row through the kit's setChrome
// handle. What they do not: the compare read, which the sandbox cannot reach.
import openList from './estate-open.mjs';

export default async function (page, ctx) {
  await openList(page, ctx);
  await page.evaluate(() => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="estate"]'));
    d.goSub?.('branches');
    d.branchScope = 'all';
  });
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="estate"]'));
    const row = d.openRows[1] || d.openRows[0];
    if (row) d.openBranchDetail(row);
  });
  await page.waitForTimeout(2500);
  const out = await page.evaluate(() => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="estate"]'));
    const head = document.querySelector('[data-at="branch-strip"] [data-ls="head"]');
    return {
      strip: !!d.strips.branches, takeover: !!d.decks.branches,
      rows: document.querySelectorAll('[data-brow]').length,
      selected: document.querySelector('[data-brow][aria-selected="true"]')?.getAttribute('data-brow') || '',
      head: head?.textContent.replace(/\s+/g, ' ').trim() || '',
      chromeNote: !!head?.querySelector('[data-ls-note]'),
      chromeActs: head?.querySelectorAll('[data-ls-acts] > *').length || 0,
      brief: !!document.querySelector('[data-at="branch-strip"] [x-data*="branchBrief"]'),
    };
  });
  console.log('strip:', JSON.stringify(out));
  if (process.env.STEP) {
    // A tap on another row moves the strip, the address and the head row.
    await page.click('[data-brow]:nth-child(4)');
    await page.waitForTimeout(800);
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(800);
    console.log('after step:', JSON.stringify(await page.evaluate(() => ({
      address: location.search,
      selected: document.querySelector('[data-brow][aria-selected="true"]')?.getAttribute('data-brow') || '',
      head: document.querySelector('[data-at="branch-strip"] [data-ls="head"]')?.textContent.replace(/\s+/g, ' ').trim() || '',
    }))));
  }
}
