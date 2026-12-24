// docs-held-net: the Docs view's Held tab grouped by matter, one matter that
// adds words and one that removes them; taps a row away from its name and
// prints which row is selected. Held records are served here (no live API).
//
//   SHOT_NO_LIVE_API=1 npm run shot -- app/index.html --width 390 --height 844 --touch \
//     --script node/render/scenarios/docs-held-net.mjs
//
// It prints one line, `docs-held-net: {…}`: each matter's pill and head
// height (one line: no wrap), and the selected row before and after the tap.
const WT = 'mehrlander/web-tools:';
const at = (d) => `2026-12-${d}T09:00:00+00:00`;
const RECORDS = [
  { id: 'f00d0001-layers-open', file: WT + 'docs/code-layers.md', created: at(15),
    edits: [{ from: 'Which folder a new code file goes in, and the rule that admits it.', to: 'Which folder a new code file goes in.' }] },
  { id: 'f00d0002-loader', file: WT + 'docs/loader.md', created: at(14), edits: [{ from: 'Loading a file', to: 'Loading' }] },
  { id: 'f00d0003-new-guide', file: WT + 'docs/new-guide.md', created: at(13), new: true, content: '# New guide\n\nA body of nine words that the page adds.\n' },
].map((r) => ({ schema: 'doc-release/1', status: 'held', base: 'main', session: r.id.slice(0, 8), slug: r.id.slice(9), summary: 'Fixture', why: 'fixture', updated: r.created, ...r }));
const MATTERS = [
  { id: 'long-title-aaaaaa', title: 'Documents follow the retired documentation calls and their replacements', why: 'Two documents name the retired calls.',
    drafted: true, releases: [{ id: RECORDS[0].id, edits: [1] }, { id: RECORDS[1].id }] },
  { id: 'new-guide-bbbbbb', title: 'A guide for new files', why: 'No page says it.', releases: [{ id: RECORDS[2].id }] },
].map((m) => ({ schema: 'matter/1', status: 'open', created: at(15), updated: at(15), sessions: ['f00d0001'], ...m }));

const REG = '/repos/mehrlander/web-tools-private/git/';
const UNSERVED = /\/repos\/[^/]+\/[^/]+\/(pulls|compare|commits\/[^/]+\/check-runs|issues)(\/|\?|$)/;
export default async (page) => {
  const blobs = new Map(), trees = {};
  let n = 0;
  for (const [dir, list] of Object.entries({ 'doc-releases': RECORDS, 'doc-holds': [], matters: MATTERS })) trees[dir] = list.map((body) => {
    const sha = 'f6' + String(n++).padStart(38, '0');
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
  await page.waitForSelector('[data-docs-matter-net]', { timeout: 30000 });
  await page.waitForTimeout(800);
  const picked = () => page.evaluate(() => document.querySelector('[data-docs-row][aria-current="true"]')?.dataset.docsRow || '');
  const heads = await page.evaluate(() => [...document.querySelectorAll('[data-docs-matter]')].map((h) => ({
    pill: h.querySelector('[data-docs-matter-net]')?.textContent, h: Math.round(h.getBoundingClientRect().height),
    right: Math.round(h.querySelector('[data-docs-matter-net]')?.getBoundingClientRect().right || 0) })));
  const before = await picked();
  await page.click(`[data-docs-row="${RECORDS[2].id}"] [data-docs-delta]`);
  await page.waitForTimeout(700);
  // The tip on a row's name, as a hover opens it: a repository's mark, then the path.
  const tip = await page.evaluate((id) => {
    window.TitleTip.open(`[data-docs-row="${id}"] [data-part="title"]`);
    const t = document.getElementById('wt-title-tip'), m = t.querySelector('.wt-title-tip-repo');
    return { text: t.textContent, mark: m?.innerHTML.slice(0, 80), w: m && Math.round(m.getBoundingClientRect().width) };
  }, RECORDS[0].id);
  console.log('docs-held-net: ' + JSON.stringify({ heads, before, after: await picked(), tip, url: page.url().split('?')[1] }));
};
