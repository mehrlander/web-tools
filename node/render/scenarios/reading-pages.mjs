// The pages that draw one file named in the address (flow, stepwise, the passage
// reader, the naming study, the swarm): the file is shown with every control in
// reach, a second one opened in the same tab replaces it, and a file that cannot be
// read, or is of another kind, is said and noted. GitHub is answered here.
//
//   npm run shot -- pages/flow.html --script node/render/scenarios/reading-pages.mjs
//
// test:browser: pages/flow.html --width 390 --height 844 --touch
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../../repo-root.mjs';

const read = (p) => readFileSync(path.join(repoRoot, p), 'utf8');
const titled = (p) => (title) => JSON.stringify({ ...JSON.parse(read(p)), title });
const PAGES = {
  'flow.html': { of: titled('pages/demos/flow-critic-review.json'), notOne: /Not a flow payload/ },
  'stepwise.html': { of: titled('pages/demos/stepwise-writing-sprint.json'), notOne: /Not a stepwise payload/ },
  'passage-reader.html': { of: titled('skills/passage-reading/references/skill-prefs-description.json'), notOne: /Not a passage reading/ },
  'naming-study.html': { of: (title) => read('pages/demos/naming-study.md').replace(/^# .*/, '# Naming study: ' + title), notOne: /lists no candidates/ },
  'swarm.html': { of: (title) => JSON.stringify({ schema: 'swarm/1', title, units: [], entries: [], source: { path: 'a.md', url: '#', heading: title, text: '# A\n\nOne line.', words: 2 },
    rounds: [1, 2].map((n) => ({ n, readers: [], entries: [], harvest: { text: '# A\n\nOne.', words: 1, core: [] } })) }), notOne: /not a swarm, ladder or dome ledger/ },
};

// Controls near the foot whose middle something else covers.
const covered = () => [...document.querySelectorAll('button, a[href], input, select')].flatMap((el) => {
  const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
  if (!r.width || !r.height || y < innerHeight - 60 || y > innerHeight || el.closest('[data-web-tools-fab]')) return [];
  for (let box = el.parentElement; box; box = box.parentElement) {   // scrolled out of its own pane
    const b = box.getBoundingClientRect();
    if (getComputedStyle(box).overflowY !== 'visible' && box !== document.body && (y < b.top || y > b.bottom)) return [];
  }
  const top = document.elementFromPoint(x, y);
  return !top || el.contains(top) || top.contains(el) ? [] : [(el.getAttribute('aria-label') || el.textContent).trim().slice(0, 30) + ' at ' + Math.round(y)];
});

export default async function (page) {
  const dir = page.url().split(/[?#]/)[0].replace(/[^/]+$/, '');
  let of = null;
  await page.route(/^https:\/\/api\.github\.com\/repos\/me\/x\//, async (route) => {
    const name = /contents\/([\w-]+)/.exec(route.request().url())?.[1];
    if (name === 'down') return route.fulfill({ status: 500, json: { message: 'Server Error' } });
    return route.fulfill({ json: { content: Buffer.from(name === 'other' ? '{}' : of(name)).toString('base64'), encoding: 'base64', sha: 'x' } });
  });
  await page.evaluate(() => localStorage.setItem('ghToken', 'ghp_' + 'a'.repeat(36)));
  const bad = [];
  const check = async (what, fn) => { try { await fn(); } catch (e) { bad.push(what + ': ' + String(e.message).split('\n').slice(0, 3).join(' ')); } };
  for (const [name, { of: make, notOne }] of Object.entries(PAGES)) {
    of = make;
    const at = (file) => dir + name + '#src=me/x:' + file, body = page.locator('body');
    await page.goto('about:blank');
    await page.goto(at('First'));
    await check(name + ' draws', () => page.getByText('First').first().waitFor({ timeout: 15000 }));
    await check(name + ' foot', async () => {
      await page.locator('[data-fab-standing-footer]').waitFor({ timeout: 10000 });
      await page.waitForTimeout(300);
      assert.deepEqual(await page.evaluate(covered), []);
      assert.ok(await page.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight), 'the page is taller than its window');
    });
    await check(name + ' second file', async () => {
      await page.evaluate(() => { location.hash = 'src=me/x:Second'; });
      await page.getByText('Second').first().waitFor({ timeout: 8000 });
    });
    for (const [file, says] of [['down', /GitHub had a fault of its own \(500\)/], ['other', notOne]]) await check(name + ' ' + file, async () => {
      await page.goto('about:blank');
      await page.goto(at(file));
      await body.getByText(says).locator('visible=true').first().waitFor({ timeout: 8000 });
      if (file === 'down') assert.ok(await page.evaluate(() => window.__notes.length || window.__jobs.some((j) => j.state === 'failed')), 'the failure is not on record');
    });
    await check(name + ' without its library', async () => {
      const lib = /dist\/web-tools\.js|lib\/entry\.js/;
      await page.route(lib, (route) => route.fulfill({ status: 503, body: '' }));
      await page.goto('about:blank');
      await page.goto(at('First'));
      try { await body.getByText(/This page could not start/).first().waitFor({ timeout: 8000 }); } finally { await page.unroute(lib); }
    });
  }
  if (bad.length) throw new Error(bad.join('\n'));
}
