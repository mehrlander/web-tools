// test:browser: needs=web-tools-private app/index.html --query view=inquiries --width 390 --height 844 --touch
// The time the page keeps for a floor tab's first content, read back from its own
// record (window.__loadTiming, lib/gh-boot.js) and set beside the frame that first
// showed one of the tab's rows (FLOOR_ROWS, lib/alpineComponents/fab.js). GitHub's
// answers are held back, so a mark made as the tab opens, or once its files are in,
// comes too early. The slower of the two openings must be among the day's.
//
//   npm run shot -- app/index.html --query view=inquiries --width 390 --height 844 \
//     --touch --script node/render/scenarios/floor-times.mjs
//
// Prints one line a tab. It throws where a tab leaves no content row, or one more
// than 100 ms from that frame, or where the day does not keep an opening that took
// over a second.
import { FLOOR_ROWS } from '../../test/fab-source.mjs';

const HOLD = 1200;

export default async function (page) {
  await page.addInitScript(() => localStorage.setItem('ghToken', 'ghp_fixture'));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.Alpine && window.__app?._bootRouted && document.querySelector('[data-web-tools-fab]'), null, { timeout: 30000 });
  await page.waitForTimeout(3000);
  await page.route('https://api.github.com/**', async (route) => { await new Promise((r) => setTimeout(r, HOLD)); return route.fallback(); });
  for (const tab of ['prompts', 'matters']) {
    const seen = await page.evaluate(([tab, rows]) => new Promise((done, fail) => {
      const root = document.querySelector('[data-web-tools-fab]'), t0 = performance.now();
      const look = () => {
        const box = root.querySelector('[data-fab-floor-page="' + tab + '"]');
        if (box && [...box.querySelectorAll(rows)].some((e) => e.checkVisibility())) return setTimeout(() => {
          const at = performance.now() - t0;
          setTimeout(() => done({ at, row: window.__loadTiming.views.find((v) => v.view === 'floor: ' + tab && v.kind === 'content'),
                                  kept: Object.values(window.__keptDays()).at(-1)?.openings.find((o) => o.view === 'floor: ' + tab) }), 300);
        });
        if (performance.now() - t0 > 20000) return fail(new Error(tab + ' showed no row in 20 s'));
        requestAnimationFrame(look);
      };
      window.Alpine.$data(root).openFloor(tab);
      requestAnimationFrame(look);
    }), [tab, FLOOR_ROWS[tab]]);
    console.log('floor-times: ' + tab + ' showed a row at ' + Math.round(seen.at) + ' ms, recorded ' + JSON.stringify(seen.row));
    if (seen.row?.outcome !== 'content') throw new Error(tab + ' left no content row');
    if (Math.abs(seen.row.ms - seen.at) > 100) throw new Error(tab + ' was recorded at ' + seen.row.ms + ' ms and showed its first row at ' + Math.round(seen.at));
    if (seen.at > 1100 && seen.kept?.ms !== seen.row.ms) throw new Error(tab + ' took over a second and the day does not have it: ' + JSON.stringify(seen.kept));
  }
}
