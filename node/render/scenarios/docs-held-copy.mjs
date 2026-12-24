// docs-held-copy: the Docs view's Held tab grouped by matter, with a matter
// whose title is long and which holds two documents, one of them new; taps
// the matter head's copy button and reads the clipboard back. Held records
// are served here (no live API), as docs-held-matters.mjs serves them.
//
//   SHOT_NO_LIVE_API=1 npm run shot -- app/index.html --width 390 --height 844 --touch \
//     --script node/render/scenarios/docs-held-copy.mjs
//
// It prints one line, `docs-held-copy: {…}`, with the head's height before and
// after the tap (one line: no wrap), the button's box (its 44px target is
// drawn round it), whether the page moved off the Docs view, and the
// clipboard's text.
const WT = 'mehrlander/web-tools:';
const at = (d, h) => `2026-12-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00+00:00`;
const RECORDS = [
  { id: 'f00d0001-layers-open', file: WT + 'docs/code-layers.md', created: at(15, 9),
    edits: [{ from: 'Which folder a new code file goes in, and the rule that admits it.', to: 'Which folder a new code file goes in, and the one rule that admits it.' }] },
  { id: 'f00d0002-new-guide', file: WT + 'docs/new-guide.md', created: at(14, 9), new: true, content: '# New guide\n\nBody.\n' },
].map((r) => ({ schema: 'doc-release/1', status: 'held', base: 'main', session: r.id.slice(0, 8), slug: r.id.slice(9),
                summary: 'Fixture', why: 'fixture', updated: r.created, ...r }));
const MATTERS = [
  { id: 'a-long-matter-title-aaaaaa', title: 'Documents follow the retired documentation calls and their replacements', why: 'Two documents still name the retired calls.',
    drafted: true, releases: [{ id: RECORDS[0].id, edits: [1] }, { id: RECORDS[1].id }] },
].map((m) => ({ schema: 'matter/1', status: 'open', created: at(15, 8), updated: at(15, 8), sessions: ['f00d0001'], ...m }));

const REG = '/repos/mehrlander/web-tools-private/git/';
const UNSERVED = /\/repos\/[^/]+\/[^/]+\/(pulls|compare|commits\/[^/]+\/check-runs|issues)(\/|\?|$)/;
export default async (page) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const blobs = new Map(), trees = {};
  let n = 0;
  for (const [dir, list] of Object.entries({ 'doc-releases': RECORDS, 'doc-holds': [], matters: MATTERS })) trees[dir] = list.map((body) => {
    const sha = 'f5' + String(n++).padStart(38, '0');
    blobs.set(sha, JSON.stringify(body));
    return { path: body.id + '.json', type: 'blob', sha, mode: '100644' };
  });
  await page.route('https://api.github.com/**', async (route) => {
    const p = decodeURIComponent(new URL(route.request().url()).pathname);
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const t = p.startsWith(REG + 'trees/main:') && p.slice((REG + 'trees/main:').length);
    if (t) return trees[t] ? json({ sha: 'f0', truncated: false, tree: trees[t] }) : json({ message: 'Not Found' }, 404);
    const b = p.startsWith(REG + 'blobs/') && blobs.get(p.slice((REG + 'blobs/').length));
    if (b) return route.fulfill({ status: 200, contentType: 'application/vnd.github.raw', body: b });
    if (UNSERVED.test(p + '/')) return json({ message: 'Not Found' }, 404);
    return route.fallback();
  });
  await page.waitForFunction(() => window.__app && window.Alpine, null, { timeout: 30000 });
  await page.evaluate(() => { window.TOKEN = 'local-preview'; });
  await page.evaluate((id) => window.__app.goDocs('held', { item: id }), RECORDS[0].id);
  const head = '[data-docs-matter="a-long-matter-title-aaaaaa"]';
  await page.waitForSelector(head + ' [data-docs-matter-copy]', { timeout: 30000 });
  await page.waitForTimeout(800);
  const box = () => page.evaluate((h) => { const e = document.querySelector(h); const b = e.querySelector('[data-docs-matter-copy]').getBoundingClientRect();
    return { headH: Math.round(e.getBoundingClientRect().height), btn: [Math.round(b.width), Math.round(b.height)], btnRight: Math.round(b.right), vw: innerWidth }; }, head);
  const before = await box();
  const url = page.url();
  await page.click(head + ' [data-docs-matter-copy]');
  await page.waitForTimeout(500);
  const after = await box();
  const clip = await page.evaluate(() => navigator.clipboard.readText().catch((e) => 'unread: ' + e.message));
  const icon = await page.evaluate((h) => document.querySelector(h + ' [data-docs-matter-copy] i').className, head);
  console.log('docs-held-copy: ' + JSON.stringify({ before, after, stayed: page.url() === url, icon, clip }));
};
