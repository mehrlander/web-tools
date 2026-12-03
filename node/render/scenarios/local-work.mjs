// The Activity view's Local work pane over the REAL observation, read from
// the background branch of a web-tools-private checkout: the frame tablist,
// the state chips and the checkout rows. LW_PANE=<checkouts|conversations|
// standalone> picks the pane (default checkouts); LW_STATE=<state key> sets
// the chip filter. The page must not scroll sideways.
//
//   npm run shot -- app/index.html --query "view=local" \
//     --script node/render/scenarios/local-work.mjs --width 390 --height 844
//
// The registry is private, so a fake token opens the gate and GH.get answers
// state/local-work.json from `git show origin/background:` in the checkout.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { findRepositoryCheckout } from '../../workspace-paths.mjs';

export default async (page, ctx) => {
  const root = ctx?.repoRoot || process.cwd();
  const store = process.env.CATALOG_STORE || findRepositoryCheckout(root, 'web-tools-private') || path.resolve(root, '..', 'web-tools-private');
  const text = execFileSync('git', ['show', 'origin/background:state/local-work.json'], { cwd: store, encoding: 'utf8', maxBuffer: 64 << 20 });
  await page.waitForFunction(() => window.Alpine && window.GH
    && [...document.querySelectorAll('[x-data]')].some(el => el.getAttribute('x-data') === 'localWork()'), { timeout: 20000 });
  await page.evaluate(async ({ text, pane, state }) => {
    window.TOKEN = 'FAKE';
    const get = window.GH.prototype.get;
    window.GH.prototype.get = async function (name, ...args) {
      return name === 'state/local-work.json' ? { text } : get.call(this, name, ...args);
    };
    const d = window.Alpine.$data([...document.querySelectorAll('[x-data]')].find(e => e.getAttribute('x-data') === 'localWork()'));
    d.busy = false; d.error = '';
    await d.load();
    d.pane = pane; d.stateFilter = state;
  }, { text, pane: process.env.LW_PANE || 'checkouts', state: process.env.LW_STATE || '' });
  await page.waitForSelector('section[aria-label="Local work"] article', { timeout: 20000 });
  await page.waitForTimeout(400);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(wide <= 1, 'the page scrolls sideways by ' + wide + 'px');
};
