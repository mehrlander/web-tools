// Signed out, the app's views say that they need a token; once one is saved, in This
// browser and without a reload, none of them still does (tokenSaved, app/index.html).
// Every view and Map tab is opened, a token is saved, and every one is opened again.
// Words typed in a view outlive the next token, with an offer to read the view again.
//
// The registry is stood in for, so that no checkout of it is needed: with a token
// each of its files is there and empty, and without one GitHub has none of them.
//
// test:browser: app/index.html --width 1280 --height 844
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../../repo-root.mjs';

const TOKENS = ['a', 'b'].map((c) => 'ghp_' + c.repeat(36));
const VIEWS = ['inquiries', 'props', 'calls', 'research', 'sessions', 'branches', 'writes', 'chats', 'rendered', 'token-usage', 'tending', 'lists',
  'program', 'state', 'config', 'content', 'code', 'pages', 'context', 'context&tab=default', 'context&tab=sources', 'context&tab=invocations',
  ...readFileSync(path.join(repoRoot, 'docs/map-tabs.csv'), 'utf8').trim().split('\n').slice(1).map((l) => 'map&tab=' + l.split(',')[0])];
const ASKS = /\b(sign in (to|with)|(add|set|save|paste) a (GitHub )?token (on|\(|to)|(which|and) needs? a (GitHub )?token|which only a token reads|screenshots need a token)|this token cannot see it \(404\)/i;

const empty = (url) => {
  const at = url.pathname;
  if (at === '/user') return { json: { login: 'someone' }, headers: { 'x-oauth-scopes': 'repo' } };
  if (at === '/user/repos') return { json: [] };
  if (/\/git\/trees\//.test(at)) return { json: { sha: 'x', truncated: false, tree: [] } };
  if (at.endsWith('.json')) return { json: {} };
  return /\/contents\/.*\.\w+$/.test(at) ? { body: '' } : { json: /\/repos\/[^/]+\/[^/]+$/.test(at) ? { private: true, default_branch: 'main' } : [] };
};

export default async function (page) {
  let open = 0, last = 0;
  const now = () => { last = Date.now(); };
  page.on('request', () => { open++; now(); });
  for (const end of ['requestfinished', 'requestfailed']) page.on(end, () => { open--; now(); });
  await page.route('https://api.github.com/**', (route) => {
    const url = new URL(route.request().url()), signed = !!route.request().headers().authorization;
    const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
    if (/^\/repos\/mehrlander\/web-tools(\/|$)/.test(url.pathname)) return route.fallback();
    if (!signed) return route.fulfill({ status: 404, headers, json: { message: 'Not Found' } });
    const got = empty(url);
    return route.fulfill({ ...got, headers: { ...headers, ...got.headers } });
  });
  // A wait that names itself, since a timeout says only that one ran out.
  const until = (what, see, arg) => page.waitForFunction(see, arg).catch(async () => {
    const at = await page.evaluate(() => [document.activeElement, document.getElementById('find-pill-box'), document.querySelector('main input')]
      .map((el) => el && el.cloneNode(false).outerHTML.replace(/ (class|style|x-[\w.:-]+|[@:][\w.:-]+)="[^"]*"/g, '').slice(0, 200) + ' holds ' + JSON.stringify(el.value)));
    throw new Error(what + ': not within 30 s. The caret, the header\'s box and the view\'s: ' + at.join(' | '));
  });
  const quiet = async () => { now(); while (open > 0 && Date.now() - last < 3000 || Date.now() - last < 120) await page.waitForTimeout(30); };
  const visit = async (view) => {
    await page.evaluate((to) => { history.pushState(null, '', location.pathname + to); return window.__app.restoreFromUrl(); }, '?view=' + view);
    await quiet();
  };
  const asking = async () => {
    const said = {};
    for (const view of VIEWS) {
      await visit(view);
      const lines = await page.evaluate(() => {
        const out = [], walk = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.parentElement.checkVisibility({ visibilityProperty: true })) out.push(n.data.trim().replace(/\s+/g, ' '));
        return out;
      });
      const hits = lines.filter((l) => ASKS.test(l));
      if (hits.length) said[view] = hits;
    }
    return said;
  };

  const before = Object.keys(await asking());
  assert.ok(before.length > 25, 'signed out, the views ask for a token: ' + before.join(', '));
  await visit('tending');
  await page.evaluate(() => { window.__same = true; window.__app.goHere(); });
  await page.locator('[data-token-box] input').fill(TOKENS[0]);
  await page.locator('[data-token-box] button').click();
  await page.locator('dd', { hasText: 'accepted as someone' }).waitFor();
  await page.locator('a', { hasText: 'Back to Tending' }).click();
  await until('Back opens Tending', () => window.__app.view === 'tending');
  assert.deepEqual(await asking(), {}, 'no view still asks');
  assert.ok(await page.evaluate(() => window.__same), 'the app was not loaded again');

  await visit('map&tab=kits');
  const box = () => page.evaluate(() => document.querySelector('main input[placeholder^="Kits by"]')?.value), offer = page.locator('[data-read-offer]');
  // Typed in the header's find box, once that has found the view's, which it writes to.
  await until('the header finds the box of the view', () => document.getElementById('find-pill-box')?.placeholder.startsWith('Kits by'));
  await page.keyboard.press('s');   // the first key opens the box, and the rest go into it
  await until('the header\'s box has the first letter and the caret', () => document.activeElement?.id === 'find-pill-box' && document.activeElement.value === 's');
  await page.keyboard.type('wipe');
  await until('the view\'s box has the word', () => document.querySelector('main input[placeholder^="Kits by"]')?.value === 'swipe');
  await page.evaluate((t) => window.ghAuth.save(t), TOKENS[1]);
  await offer.waitFor();
  assert.equal(await box(), 'swipe', 'what was typed stays');
  await offer.locator('button', { hasText: 'Read again' }).click();
  await offer.waitFor({ state: 'hidden' });
  await until('Read again empties the box', () => document.querySelector('main input[placeholder^="Kits by"]')?.value === '');
}
