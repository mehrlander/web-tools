// calls-docs-group: the Calls view's Docs list under a grouping named by
// GROUP in the environment, as the address writes it (&group=, inquiry
// list-grouping-crz1pn): `branch,folder` (the default here) for two levels,
// `none` for flat, `folder` for the list's own default. The reads are
// answered as calls-docs.mjs answers them.
import base from './calls-docs.mjs';
export default async (page, ctx) => {
  await base(page, ctx);
  const group = process.env.GROUP ?? 'branch,folder';
  await page.evaluate((g) => window.__app.goWaiting('', 'docs', undefined, g), group);
  await page.waitForTimeout(1200);
};
