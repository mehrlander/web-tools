// docs-default-held: the Docs view's Default tab with one doc hold on
// skills/default/SKILL.md, so the held edits' head line is drawn in the tab's
// header beside the path (kits/held-edits.js, paintHead). The hold is written
// here; its `from` quotes the skill as the working tree holds it.
//
//   npm run shot -- app/index.html --script node/render/scenarios/docs-default-held.mjs \
//     --out node/.preview/docs-default-held.png --width 430 --height 900
//   HELD_DECIDE=1 confirms the edit first, so the head line shows a tally.
const HOLD = { schema: 'doc-release/1', id: 'fixture0-default-skill', status: 'held', open: true, kind: 'documentation',
  _source: 'doc-release', _path: 'doc-holds/fixture0-default-skill.json', _repo: 'mehrlander/web-tools-private',
  question: 'Say which reads the loader asks for?', file: 'mehrlander/web-tools:skills/default/SKILL.md', base: 'main',
  edits: [{ from: 'While a reserved decision waits, continue the work it does not block.',
            to: 'While a reserved decision waits, continue the work that decision does not block.', why: 'fixture' }] };
export default async (page) => {
  await page.waitForFunction(() => window.__app && window.Alpine, null, { timeout: 30000 });
  await page.evaluate(async (hold) => {
    window.TOKEN = 'local-preview';
    if (!window.DocReleases) await window.gh.load('kits/doc-releases.js').catch(() => {});
    window.DocReleases = { ...(window.DocReleases || {}), list: async () => [hold], href: (c) => '?view=docs&item=' + c.id };
    window.__app.goDocs('default');
  }, HOLD);
  await page.waitForSelector('[data-held-edits-head]', { timeout: 30000 }).catch(() => {});
  if (process.env.HELD_DECIDE) await page.click('[data-default-reader] [data-held-edit] [data-act="confirmed"]').catch(() => {});
  await page.evaluate(() => document.querySelector('[data-default-open]')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(1500);
  await page.evaluate(() => console.log('HELD ' + JSON.stringify({ search: location.search,
    inSlot: !!document.querySelector('[data-held-edits-slot] [data-held-edits-head]'),
    onDoc: !!document.querySelector('[data-default-reader] [data-held-edits-head]'),
    edits: document.querySelectorAll('[data-default-reader] [data-held-edit-box]').length,
    tally: document.querySelector('[data-held-edits-slot] [data-held-tally]')?.textContent || null,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth })));
};
