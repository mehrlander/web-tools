// calls-docs-talk: calls-docs.mjs, then the first documentation call with
// a critic run that found more than one thing, and the Talk toggle in the
// header row of its card
// tapped, so the card shows the call's talk page: the critic's runs as
// sections, the latest open, then the comments and the box to add one.
import base from './calls-docs.mjs';
const form = () => {
  const d = Alpine.$data([...document.querySelectorAll('[x-data]')].find((e) => e.getAttribute('x-data').startsWith('waiting')));
  const s = d.cur && document.querySelector('[data-slide][data-key="' + CSS.escape(d.cur.id) + '"]');
  const f = s?.querySelector('[data-doc-head]')?.closest('[x-data]');
  return { d, s, f: f && Alpine.$data(f) };
};
export default async (page) => {
  await base(page);
  for (let i = 0; i < 40; i++) {
    if (await page.evaluate(`(${form})().f?.criticRuns?.().some((r) => (r.trips || []).length > 1) ? 1 : 0`)) break;
    await page.evaluate(`(() => { const { d } = (${form})(); d.go(d.at + 1, true); })()`);
    await page.waitForTimeout(3000);
  }
  await page.evaluate(`(${form})().s?.querySelector('[data-doc-head] [data-doc-talk]')?.click()`);
  await page.waitForTimeout(2500);
};
