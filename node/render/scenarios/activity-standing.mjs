// screenshot.mjs interaction scenario: the Sessions pane's Programs tab.
//
//   npm run shot -- app/index.html --query "view=sessions&tab=programs" \
//     --script node/render/scenarios/activity-standing.mjs --wait 6000
//
// The headless shell has no token, so the estate holds no session records. The
// scenario marks the estate signed in and seeds one record: the Sessions
// program's standing session, with three open topics. The program rows come
// from the hub's .web-tools.json as served from main. Then it unfolds that
// row's topics and PRs.
export default async (page) => {
  await page.evaluate(() => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="estate"]'));
    const at = new Date(Date.now() - 20 * 60000).toISOString();
    d.authed = true;
    d.sessionRows_ = [
      { id: '01Ug8CX9', agent: 'https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a', day: at.slice(0, 10),
        started: at, ended: at, repos: [], branches: [], mins: 60, ask: 'standing', state: 'pending',
        topicStatus: [
          { topic: 'Standing sessions in the Activity view', status: 'open', waits_on: 'session', waiting: 'a worker PR' },
          { topic: 'Research declaration for art-of-memory', status: 'open', waits_on: 'owner', waiting: 'folder or index file' },
          { topic: 'Sidebar repo groups', status: 'open', waits_on: 'owner', waiting: 'rename of TOOLS' },
        ] },
    ];
    d.sessionTab = 'programs';
  });
  await page.waitForTimeout(800);
  await page.click('[data-standing-program=sessions] [aria-expanded]');
  await page.waitForTimeout(500);
};
