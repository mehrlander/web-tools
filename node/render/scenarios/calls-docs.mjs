// calls-docs: the Calls view's Docs tab (alpineComponents/waiting.js with
// docs-held.js as its list), the first documentation call selected and its
// form (userCallForm) drawn in the strip. A placeholder token is set in the
// page, so the shell's identity check never runs; every read is answered
// from the web-tools-private checkout beside this one.
// GitHub's PR, check and compare reads have no local answer, and the
// sandbox's anonymous quota is spent, so a 403 from one would put the shell on
// its token screen. They are answered 404 here, which each reader takes as
// "not known": the PR facts on a card stay empty.
const UNSERVED = /\/repos\/[^/]+\/[^/]+\/(pulls|compare|commits\/[^/]+\/check-runs|issues)(\/|\?|$)/;
export default async (page) => {
  await page.route('https://api.github.com/**', (route) => (UNSERVED.test(new URL(route.request().url()).pathname + '/')
    ? route.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not Found"}' })
    : route.fallback()));
  await page.evaluate(() => { window.TOKEN = 'local-preview'; window.__shell.goWaiting('', 'docs'); });
  await page.waitForSelector('[data-waiting-docs] [data-docs-row]', { timeout: 30000 }).catch(() => {});
  await page.waitForSelector('[data-waiting-doc-form] [x-data]', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(4000);
};
