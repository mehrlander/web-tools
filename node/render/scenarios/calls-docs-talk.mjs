// calls-docs-talk: calls-docs.mjs, then the Talk toggle in the header row of
// the card in view tapped, so the card shows the call's talk page: the
// critic's runs, the notes on the call and the box to add one.
import base from './calls-docs.mjs';
export default async (page) => {
  await base(page);
  await page.evaluate(() => {
    const d = Alpine.$data([...document.querySelectorAll('[x-data]')].find((e) => e.getAttribute('x-data').startsWith('waiting')));
    const slide = d.cur && document.querySelector('[data-slide][data-key="' + CSS.escape(d.cur.id) + '"]');
    slide?.querySelector('[data-doc-head] [data-doc-talk]')?.click();
  });
  await page.waitForTimeout(2500);
};
