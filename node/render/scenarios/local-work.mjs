// The local-work component over the REAL observation, read from the
// background branch of a web-tools-private checkout: the Map's Checkouts tab
// (the state chips and the checkout rows) or the Sessions view's Local tab
// (the captured conversations). LW_STATE=<state key> sets the chip filter.
// The page must not scroll sideways.
//
//   npm run shot -- app/index.html --query "view=map&tab=checkouts" \
//     --script node/render/scenarios/local-work.mjs --width 390 --height 844
//   npm run shot -- app/index.html --query "view=sessions&tab=local" \
//     --script node/render/scenarios/local-work.mjs --width 390 --height 844
//
// The registry is private, so a fake token opens the gate and GH.get answers
// state/local-work.json from `git show origin/background:` in the checkout.
//
// test:browser: needs=web-tools-private app/index.html --query view=map&tab=checkouts --width 390 --height 844
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import { findRepositoryCheckout } from '../../workspace-paths.mjs';

export default async (page, ctx) => {
  const root = ctx?.repoRoot || process.cwd();
  const store = process.env.CATALOG_STORE || findRepositoryCheckout(root, 'web-tools-private') || path.resolve(root, '..', 'web-tools-private');
  const text = execFileSync('git', ['show', 'origin/background:state/local-work.json'], { cwd: store, encoding: 'utf8', maxBuffer: 64 << 20 });
  // The Sessions view draws its tabs only signed in, so the token comes first.
  await page.evaluate(() => {
    window.TOKEN = 'FAKE';
    const el = document.querySelector('[x-data="estate()"]');
    if (el && window.Alpine) window.Alpine.$data(el).authed = true;
  });
  const isHost = "el.getAttribute('x-data')?.startsWith('localWork(')";
  await page.waitForFunction(`window.Alpine && window.GH && [...document.querySelectorAll('[x-data]')].some(el => ${isHost})`, null, { timeout: 20000 });
  await page.evaluate(async ({ text, state }) => {
    const get = window.GH.prototype.get;
    window.GH.prototype.get = async function (name, ...args) {
      return name === 'state/local-work.json' ? { text } : get.call(this, name, ...args);
    };
    const d = window.Alpine.$data([...document.querySelectorAll('[x-data]')].find(e => e.getAttribute('x-data')?.startsWith('localWork(')));
    d.busy = false; d.error = '';
    await d.load();
    d.stateFilter = state;
  }, { text, state: process.env.LW_STATE || '' });
  await page.waitForSelector('section[aria-label="Checkouts"] article, section[aria-label="Local conversations"] article', { timeout: 20000 });
  await page.waitForTimeout(400);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(wide <= 1, 'the page scrolls sideways by ' + wide + 'px');
};
