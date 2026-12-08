// The floor panel's Topics page, filled from sample sessions and flags, for
// the owner's 2026-12-07 notes: waits-on marks as icons, one-line rows, ages
// without "ago", a quote leading once over its stances, icon links, and on a
// wide screen a column that scrolls on its own.
//
//   FAB_TOPICS_SHOTS=<dir> npm run shot -- app/index.html --width 1900 --height 1000 \
//     --script node/render/scenarios/fab-topics-page.mjs
//
// FAB_TOPICS_SHOTS saves topics.png. The script throws where a badge or the
// word "ago" shows, or where a quote is drawn twice.

import path from 'node:path';

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  const dir = process.env.FAB_TOPICS_SHOTS || '';
  await page.evaluate(async () => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    if (!window.WatchFeed) await d._selfLoad('kits/watch-feed.js', () => !!window.WatchFeed);
    if (!window.RepoSessionsCache) await d._selfLoad('kits/repo-sessions-cache.js', () => !!window.RepoSessionsCache);
    d.loadTopics = async () => {};
    d.topicsError = ''; d.topicsLoading = false; d.topicsAt = Date.now();
    const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
    const sess = (i, title, state, waiting, heads) => ({ short: 'abcd00' + i + i, title, at: ago(5 + i * 47), state: { line: state }, waiting,
      headlines: heads.map((h, k) => ({ turn: 20 - k * 3, headline: h })) });
    const W = (topic, waitsOn, waiting) => ({ topic, waitsOn, waiting });
    d.topicSessions = [
      sess(1, 'Web Tools FAB radial ring rework', '🟡 Pending: Content merges #1920 once its checks pass.',
        [W('FAB clearance', 'session', 'the Content session’s judgment of the before and after screenshots'), W('Floor panel docs', 'owner', 'approval of the docs/fab.md wording in the combined user call')],
        ['Removed every padding the pages kept for the launcher', 'Labelled page pills by title', 'Merged main into the pills branch']),
      sess(2, 'Budget CEM view of decision packages', '👁️‍🗨️ Have a look: the CEM view at phone width.',
        [W('CEM layout', 'owner', 'a look at the narrow layout'), W('Agency feed', 'external', 'the agency’s revised extract')],
        ['Built the CEM view', 'Read the decision packages']),
      sess(3, 'Session crawl on the Lenovo', '🛵 Needs you: start the crawler on the Lenovo.',
        [W('Crawler', 'external', 'the Lenovo coming back online')], ['Queued the crawl', 'Checked the cache']),
      sess(4, 'Docs view rework', '🟢 Ready to continue: the sort control.', [W('Sort', 'session', 'a rebuild of the docs catalog')], ['Drew the docs list']),
    ];
    const q1 = 'I want us catching process faults in testing, not cluttering the UI with process-fault flags';
    const F = (i, turn, m, quote, stance, about) => ({ short: 'abcd00' + i + i, title: d.topicSessions[i - 1].title, turn, at: ago(m), quote, stance, about });
    d.topicFlags = [
      F(1, 18, 3, q1, 'like', 'catching process faults in testing'),
      F(1, 18, 3, q1, 'dislike', 'cluttering UI with process-fault flags'),
      F(1, 15, 40, 'if the FAB blocks something, that is perfectly fine. The FAB can be dragged if needed.', 'like', 'letting the launcher cover a page, dragged away when in the way'),
      F(1, 15, 40, 'if the FAB blocks something, that is perfectly fine. The FAB can be dragged if needed.', 'dislike', 'adjusting page layout for the sake of the FAB'),
      F(2, 9, 190, 'Keep the numbers to one decimal; nobody reads the second.', 'like', 'one decimal place in budget figures'),
      F(3, 4, 600, 'Smaller text is fine if it reads cleanly.', 'pin', 'smaller text where it stays legible'),
    ];
    d.openFloor('topics');
  });
  await page.waitForSelector('[data-fab-topic-card]', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => {
    const p = document.querySelector('[data-fab-floor-page="topics"]');
    const vis = (el) => el.offsetParent !== null;
    return { badges: [...p.querySelectorAll('.badge')].filter(vis).length, ago: /\bago\b/.test(p.innerText),
      quotes: p.innerText.split('I want us catching').length - 1,
      cols: [...p.querySelectorAll('section')].map(s => getComputedStyle(s).overflowY) };
  });
  console.log('topics:', JSON.stringify(seen));
  if (seen.badges || seen.ago || seen.quotes !== 1) throw new Error('the Topics page: ' + JSON.stringify(seen));
  if (dir) await page.screenshot({ path: path.join(dir, 'topics.png') });
}
