// The repo card's abandoned badge: the count of branches whose PR was closed
// unmerged, beside the stranded and open-PR counts. Same seed as
// activity-pr-state.mjs, shown on the Repos grid rather than the Branches pane,
// since the badge is derived from those very rows.
//
// ABANDONED_TAP=1 then taps the first card's abandoned badge, which should land
// on the Branches pane narrowed to that repo and the Abandoned scope.
import seedPrState from './activity-pr-state.mjs';

export default async (page, ctx) => {
  // No account list: a live /user/repos here is anonymous and answers 401,
  // which sends the shell to the token page instead of the grid.
  await page.evaluate(() => { window.GH.prototype.repos = async function () { return []; }; });
  await seedPrState(page, ctx);
  await page.evaluate(() => window.__app.goRepos?.());
  await page.waitForTimeout(500);
  if (process.env.ABANDONED_TAP) {
    await page.locator('[data-pane="estate"] button[\\@click^="openAbandoned"]:visible').first().click();
    await page.waitForTimeout(500);
  }
};
