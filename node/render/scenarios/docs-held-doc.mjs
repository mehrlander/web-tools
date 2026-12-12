// docs-held-doc: the Docs view's Held tab with a Markdown call selected, so
// its card is the document (alpineComponents/held-doc.js): main's text with
// the call's held edits drawn at their paragraphs, under the strip with the
// critic's verdict, the staging branch and Approve. The user calls are
// written here, as in calls-tabs.mjs; each edit's `from` quotes
// docs/code-layers.md as the working tree holds it, so the edits land.
//
//   npm run shot -- app/index.html --script node/render/scenarios/docs-held-doc.mjs \
//     --out node/.preview/docs-held-doc.png --width 1400 --height 900
//   HELD_PICK=<slug> selects another call (code-layers, new-doc, csv-list).
const PICK = process.env.HELD_PICK || 'code-layers';
const WT = 'mehrlander/web-tools', A = WT + '@claude/docs/docs:';
const at = (d, h) => `2026-12-0${d}T${String(h).padStart(2, '0')}:00:00+00:00`;
const runs = (...v) => ({ runs: v.map((verdict, i) => ({ verdict, at: at(5, 10 + i), by: 'peeves-critic' })) });
const CALLS = [
  { kind: 'documentation', slug: 'code-layers', file: A + 'docs/code-layers.md', base: 'main',
    question: 'Tighten the code layers page\'s opening and its rule of attachment?', review: runs('revise', 'pass'),
    edits: [
      { from: 'Which folder a new code file goes in, and the rule that admits it.',
        to: 'Which folder a new code file goes in, and the one rule that admits it.', why: 'fixture' },
      { from: 'Attachment decides, not portability or reach.',
        to: 'What a file attaches to decides its folder; portability and reach do not.', why: 'fixture' },
    ] },
  { kind: 'documentation', slug: 'new-doc', file: A + 'docs/machines.md', base: 'main', new: true,
    question: 'Approve the new machines page?', review: runs('pass'), edits: [] },
  { kind: 'documentation', slug: 'csv-list', file: WT + '@claude/docs/root:docs/tools.csv', base: 'main',
    question: 'Reword one tool\'s gloss?', edits: [{ from: 'a', to: 'b', why: 'fixture' }] },
].map((c, i) => ({ schema: 'user-call/1', id: 'fixture0-' + c.slug, session: 'fixture0', status: 'open', created: at(1 + i, 9), ...c }));

const UNSERVED = /\/repos\/[^/]+\/[^/]+\/(pulls|compare|commits\/[^/]+\/check-runs|issues)(\/|\?|$)/;
const REG = '/repos/mehrlander/web-tools-private/git/';
export default async (page) => {
  const blobs = new Map(CALLS.map((c, i) => ['f2' + String(i).padStart(38, '0'), JSON.stringify(c)]));
  await page.route('https://api.github.com/**', (route) => {
    const p = new URL(route.request().url()).pathname;
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (p.startsWith(REG + 'trees/main:user-calls') || p.startsWith(REG + 'trees/main%3Auser-calls')) {
      return json({ sha: 'f0', truncated: false, tree: [...blobs.keys()].map((sha, i) => ({ path: CALLS[i].id + '.json', type: 'blob', sha, mode: '100644' })) });
    }
    const b = p.startsWith(REG + 'blobs/') && blobs.get(p.slice((REG + 'blobs/').length));
    if (b) return route.fulfill({ status: 200, contentType: 'application/vnd.github.raw', body: b });
    if (UNSERVED.test(p + '/')) return json({ message: 'Not Found' }, 404);
    return route.fallback();
  });
  await page.waitForFunction(() => window.__app && window.Alpine && window.UserCalls, null, { timeout: 30000 });
  await page.evaluate(async () => {
    window.TOKEN = 'local-preview';
    await window.UserCalls.list({ token: window.TOKEN, fresh: true }).catch(() => []);
    await window.__app.loadWaitingCount?.();
  });
  await page.evaluate((id) => window.__app.goDocs('held', { item: id }), 'fixture0-' + PICK);
  await page.waitForSelector('[data-waiting-docs] [data-docs-row]', { timeout: 30000 }).catch(() => {});
  await page.waitForSelector(PICK === 'csv-list' ? '[data-waiting-doc-form] [x-data]' : '[data-held-doc-text] > *', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(4000);
  await page.evaluate(() => console.log('HELD ' + JSON.stringify({ search: location.search,
    strip: document.querySelector('[data-held-doc-strip]')?.textContent.replace(/\s+/g, ' ').trim() || null,
    edits: document.querySelectorAll('[data-held-doc] [data-held-edit]').length,
    form: !!document.querySelector('[data-waiting-doc-form] [data-call-card], [data-waiting-doc-form] [x-data^="userCallForm"]'),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth })));
};
