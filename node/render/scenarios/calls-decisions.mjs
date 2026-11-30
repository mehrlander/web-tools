// calls-decisions: the Calls view's Decisions tab, the open decision calls
// over the strip of their cards, answered in place. Placeholder token as in
// calls-docs.mjs.
// GitHub's PR, check and compare reads have no local answer, and the
// sandbox's anonymous quota is spent, so a 403 from one would put the shell on
// its token screen. They are answered 404 here, which each reader takes as
// "not known": the PR facts on a card stay empty.
const UNSERVED = /\/repos\/[^/]+\/[^/]+\/(pulls|compare|commits\/[^/]+\/check-runs|issues)(\/|\?|$)/;
export default async (page) => {
  await page.route('https://api.github.com/**', (route) => (UNSERVED.test(new URL(route.request().url()).pathname + '/')
    ? route.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not Found"}' })
    : route.fallback()));
  await page.evaluate(() => { window.TOKEN = 'local-preview'; window.__shell.goWaiting('', 'decision'); });
  await page.waitForSelector('[data-waiting-call]', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(3000);
};
