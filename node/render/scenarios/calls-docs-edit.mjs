// calls-docs-edit: calls-docs.mjs, then the step arrow in the header row of
// the card in view tapped once, so that card scrolls to its first edit, the
// block whose edges the phone layout must not clip.
import base from './calls-docs.mjs';
export default async (page) => {
  await base(page);
  await page.evaluate(() => {
    const d = Alpine.$data([...document.querySelectorAll('[x-data]')].find((e) => e.getAttribute('x-data').startsWith('waiting')));
    const slide = d.cur && document.querySelector('[data-slide][data-key="' + CSS.escape(d.cur.id) + '"]');
    slide?.querySelector('[data-doc-head] button:has(.ph-arrow-down)')?.click();
  });
  await page.waitForTimeout(1500);
};
