// calls-docs-reword: calls-docs.mjs, then the first documentation call whose
// edits stage in the preview (an edit the file already holds offers no
// actions), its first edit's row, and that edit's Reword: the container
// shows the text the edit puts in, open to retype, with Cancel and Use this
// wording under it.
import base from './calls-docs.mjs';
const slide = () => {
  const d = Alpine.$data([...document.querySelectorAll('[x-data]')].find((e) => e.getAttribute('x-data').startsWith('waiting')));
  return { d, s: d.cur && document.querySelector('[data-slide][data-key="' + CSS.escape(d.cur.id) + '"]') };
};
export default async (page) => {
  await base(page);
  for (let i = 0; i < 12; i++) {
    const found = await page.evaluate(`(${slide})().s?.querySelector('.md-diff-actions [aria-label="Reword"]') ? 1 : 0`);
    if (found) break;
    await page.evaluate(`(() => { const { d } = (${slide})(); d.go(d.at + 1, true); })()`);
    await page.waitForTimeout(3500);
  }
  await page.evaluate(`(${slide})().s?.querySelector('.md-diff-actions [aria-label="Reword"]')?.closest('[data-md-diff-change]')?.scrollIntoView({ block: 'center' })`);
  await page.waitForTimeout(600);
  await page.evaluate(`(${slide})().s?.querySelector('.md-diff-actions [aria-label="Reword"]')?.click()`);
  await page.waitForTimeout(1200);
};
