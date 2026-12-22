// The Calls view's Docs tab sorted smallest change first (docs-held.js, the sort control).
import base from './calls-docs.mjs';
export default async (page, ctx) => { await base(page, ctx); await page.click('[data-docs-sort]'); await page.waitForTimeout(800); };
