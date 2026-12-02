// calls-docs-selected-edit: calls-docs.mjs, then the design-sprint SKILL.md
// documentation call picked and its first edit selected, so the card shows a
// selected edit block (its "Edit 1" pill, the old/inline/new control and its
// rule, the decision bar below), the case whose edges a phone must not clip.
import base from './calls-docs.mjs';
export default async (page) => {
  await base(page);
  await page.evaluate(() => {
    const d = Alpine.$data([...document.querySelectorAll('[x-data]')].find((e) => e.getAttribute('x-data').startsWith('waiting')));
    const c = d.openCalls.find((x) => x.kind === 'documentation' && /skills\/design-sprint\/SKILL\.md$/.test(x.file || ''));
    if (c) d.pickRow(c.id);
  });
  await page.waitForTimeout(4000);
  await page.evaluate(() => {
    const d = Alpine.$data([...document.querySelectorAll('[x-data]')].find((e) => e.getAttribute('x-data').startsWith('waiting')));
    const slide = d.cur && document.querySelector('[data-slide][data-key="' + CSS.escape(d.cur.id) + '"]');
    const f = slide && slide.querySelector('[x-data^="userCallForm"]');
    if (f) Alpine.$data(f).docJump(0);
  });
  await page.waitForTimeout(2500);
};
