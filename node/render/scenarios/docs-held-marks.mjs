// docs-held-marks: the Docs view's held list with a row's marks in play
// (2026-12-07): the size bar with a call's words out and in, the sessions
// mark (one assistant, several, mixed, unknown) and the landed count that
// replaced the Stale hourglass. The calls are written here, as in
// docs-held-doc.mjs; each landed edit's `to` quotes main as the working tree
// holds it, so the landed test finds it. The session index, the activity
// cache and the document index are the web-tools-private checkout's.
// DOCS_MARKS=panel also opens the sessions under the first row that has
// more than one session. DOCS_ROWS=a|b|c picks the row layout on trial, as
// the address's &rows= does.
//
//   DOCS_ROWS=b npm run shot -- app/index.html --script node/render/scenarios/docs-held-marks.mjs \
//     --out node/.preview/docs-held-marks.png --width 1400 --height 900
const PANEL = process.env.DOCS_MARKS === 'panel';
const ROWS = process.env.DOCS_ROWS || '';
const WT = 'mehrlander/web-tools';
const at = (d, h) => `2026-12-0${d}T${String(h).padStart(2, '0')}:00:00+00:00`;
const runs = (...v) => ({ runs: v.map((verdict, i) => ({ verdict, at: at(5, 10 + i), by: 'peeves-critic' })) });
const CALLS = [
  // Session a5dce315 is in the session index (Claude). One edit landed by a
  // direct commit, one still held.
  { session: 'a5dce315', slug: 'layers-open', file: WT + '@docs/docs:docs/code-layers.md', review: runs('revise', 'pass'),
    question: 'Tighten the code layers page\'s opening and its rule of attachment?',
    edits: [
      { from: 'Which folder a code file goes in, and the rule that admits it.',
        to: 'Which folder a new code file goes in, and the rule that admits it.' },
      { from: 'Attachment decides, not portability or reach.',
        to: 'What a file attaches to decides its folder; portability and reach do not.' },
    ] },
  // The same document from a Gemini working branch whose pull request merged.
  { session: '6e3171a2', slug: 'layers-cases', file: WT + '@gemini/fab-dock-links:docs/code-layers.md', review: runs('revise'),
    question: 'Reword the cases the layers table does not settle?',
    edits: [{ from: '**A component beats a namespace.**', to: '**A component outranks a namespace it also registers.**' }] },
  // And from a session nothing names: no index row, a docs/ branch.
  { session: '9c0ffee1', slug: 'layers-scan', file: WT + '@docs/docs:docs/code-layers.md',
    question: 'Say what code-scan counts?',
    edits: [{ from: 'is advisory: it counts, per\nfolder, the files any document names and any test exercises.',
              to: 'is advisory: per folder, it counts the files a document names and a test exercises.' }] },
  // The app's frame, held by a Claude session and a Codex one.
  { session: 'd2c10576', slug: 'app-goals', file: WT + '@docs/docs:docs/APP.md', review: runs('revise', 'revise', 'pass'),
    question: 'Shorten the durable goals?',
    edits: [{ from: '- **Content stays with its owner.** Bring work into view while keeping it in the repo that owns it.\n'
                  + '- **Direct access to GitHub.** Every view keeps a one-tap link to GitHub\'s presentation of its subject.\n'
                  + '- **Continuity.** Keep work understandable across sessions, branches, repos, and venues.',
              to: '- **Owners keep content.** Work shows here and stays in its repo.\n- **Continuity.** Across sessions, branches and repos.' }] },
  { session: '0c0dec5a', slug: 'app-action', file: WT + '@codex/app-frame:docs/APP.md',
    question: 'Name the transfer action?',
    edits: [{ from: '- **Action.** Continue the work: stage and transfer files, edit repo configuration, and maintain lists.',
              to: '- **Action.** Continue the work: stage and move files between repos, edit repo configuration, and keep lists.' }] },
  // Every edit already on main.
  { session: '537f7a2a', slug: 'style-cards', file: WT + '@docs/skills.html-style:skills/html-style/SKILL.md', review: runs('pass'),
    question: 'Name what a stat card spends?',
    edits: [{ from: '**1. No stat cards.** A row of tiles, each a label over a number, spends the page on figures with no comparison.',
              to: '**1. No stat cards.** A row of tiles, each a label over a big number, spends the page\'s best space on figures with no comparison, baseline, denominator, or movement.' }] },
  { session: '28cc5a0f', slug: 'root-plugin', file: WT + '@docs/root:CLAUDE.md', review: runs('pass', 'pass'),
    question: 'Say where delivery happens?',
    edits: [{ from: '**Delivery is the plugin, here as everywhere.**', to: '**The plugin delivers it, here as in every repo.**' }] },
  { session: '28cc5a0f', slug: 'new-page', file: WT + '@docs/docs:docs/held-marks.md', new: true, review: runs('pass'),
    question: 'Approve the held marks page?', edits: [] },
].map((c, i) => ({ schema: 'user-call/1', kind: 'documentation', id: c.session + '-' + c.slug, status: 'open', base: 'main',
                   created: at(1 + (i % 6), 9 + i), ...c }));

const UNSERVED = /\/repos\/[^/]+\/[^/]+\/(pulls|compare|commits\/[^/]+\/check-runs|issues)(\/|\?|$)/;
const REG = '/repos/mehrlander/web-tools-private/git/';
export default async (page) => {
  // A fresh browser each shot, but no landed answers kept from a run before.
  await page.addInitScript(() => { try { localStorage.removeItem('web-tools:docs-held:landed'); } catch {} });
  const blobs = new Map(CALLS.map((c, i) => ['f3' + String(i).padStart(38, '0'), JSON.stringify(c)]));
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
  await page.evaluate(([id, rows]) => window.__app.goDocs('held', { item: id, rows }), [CALLS[0].id, ROWS]);
  await page.waitForSelector('[data-waiting-docs] [data-docs-row]', { timeout: 30000 }).catch(() => {});
  await page.waitForSelector('[data-docs-landed]:not([style*="none"])', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(3000);
  if (PANEL) {
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('[data-docs-sessions]')].find((x) => +x.dataset.n > 1 && x.offsetParent);
      b?.click();
    });
    await page.waitForSelector('[data-docs-sessions-tip]', { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(500);
  }
  await page.evaluate(() => console.log('MARKS ' + JSON.stringify({
    rows: document.querySelectorAll('[data-docs-row]').length,
    look: document.querySelector('[data-docs-held]')?.dataset.rows,
    landed: [...document.querySelectorAll('[data-docs-landed]')].filter((x) => x.offsetParent).map((x) => x.textContent.trim()),
    sessions: [...document.querySelectorAll('[data-docs-sessions]')].filter((x) => x.offsetParent).map((x) => x.dataset.n),
    bars: document.querySelectorAll('[data-docs-size]').length,
    panel: [...document.querySelectorAll('[data-docs-session]')].map((x) => x.dataset.docsSession),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth })));
};
