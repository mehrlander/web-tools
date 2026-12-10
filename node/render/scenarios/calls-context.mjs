// A fixed 18-decision, 3-pick, 38-documentation snapshot exercises the Calls
// boundary, both context groupings and in-place navigation without private data.
// npm run shot -- app/index.html --script node/render/scenarios/calls-context.mjs
// CALLS_CONTEXT_SHOTS optionally saves the intermediate states in a directory.
import assert from 'node:assert/strict';
import path from 'node:path';

const STORE = '/repos/mehrlander/web-tools-private/';
const ID = 'calls-context-abc123';
const programs = [
  { name: 'content', label: 'Content', emoji: '🌱' },
  { name: 'sessions', label: 'Sessions', emoji: '🎙️' },
  { name: 'discovery', label: 'Discovery', emoji: '🧭' },
];
const calls = [
  ...Array.from({ length: 18 }, (_, i) => ({ kind: 'decision', slug: 'decision-' + i,
    name: ['Keep calls grounded in their programs', 'A program call without an inquiry', 'A legacy call needing context', 'An unknown program', 'Conflicting program assignment'][i] || 'Direction question ' + (i + 1),
    question: 'Should this direction move ahead?', options: ['Proceed', 'Revisit'], recommend: 'Proceed',
    why: 'The program and inquiry give the decision its context.',
    ...(i === 1 ? { program: 'sessions' } : i === 2 ? {} : i === 3 ? { program: 'retired-program' }
      : { inquiry_record: ID + '#1', ...(i === 4 ? { program: 'sessions' } : {}) }) })),
  ...Array.from({ length: 3 }, (_, i) => ({ kind: 'pick', slug: 'pick-' + i, name: 'Presentation choice ' + (i + 1),
    question: 'Which presentation should continue?', program: 'discovery', brief: 'Three directions remain for consideration.' })),
  ...Array.from({ length: 38 }, (_, i) => ({ kind: 'documentation', slug: 'doc-' + i,
    question: 'Review document ' + (i + 1) + '?', new: true, base: 'main', edits: [],
    file: 'mehrlander/web-tools@docs/fixture:docs/fixture-' + i + '.md', inquiry_record: ID + '#1' })),
].map((c, i) => ({ schema: 'user-call/1', id: 'fixture0-' + c.slug, session: 'fixture0', status: 'open',
  created: new Date(Date.UTC(2026, 11, 10, 18, 59 - i)).toISOString(), ...c }));
const inquiry = `---\nid: ${ID}\ntitle: Ground calls in their programs\nprogram: content\n---\n# Ground calls in their programs\n\n## Questions\n1. How should calls carry their context?\n`;

export default async (page) => {
  const blobs = new Map(calls.map((c, i) => ['f2' + String(i).padStart(38, '0'), JSON.stringify(c)]));
  await page.route('https://api.github.com/**', (route) => {
    const p = decodeURIComponent(new URL(route.request().url()).pathname);
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (p === STORE + 'git/trees/main:user-calls') return json({ sha: 'f2', truncated: false,
      tree: [...blobs.keys()].map((sha, i) => ({ path: calls[i].id + '.json', type: 'blob', sha, mode: '100644' })) });
    const b = p.startsWith(STORE + 'git/blobs/') && blobs.get(p.slice((STORE + 'git/blobs/').length));
    if (b) return route.fulfill({ status: 200, contentType: 'text/plain', body: b });
    const text = p === STORE + 'contents/.web-tools.json' ? JSON.stringify({ programs })
      : p === STORE + 'contents/tracker/inquiries/' + ID + '.md' ? inquiry : null;
    if (text != null) return json({ sha: 'fixture-context', encoding: 'base64', content: Buffer.from(text).toString('base64') });
    // A fixture must not depend on live private data or spend an API allowance.
    if (p.startsWith(STORE) || /\/repos\/[^/]+\/[^/]+\/(pulls|compare|issues|commits)\//.test(p))
      return json({ message: 'Not Found' }, 404);
    return route.fallback();
  });
  const root = page.locator('[x-data="waiting()"]');
  const component = (fn, arg) => root.evaluate((el, [src, value]) => {
    const d = Alpine.$data(el);
    return Function('d', 'value', 'return (' + src + ')(d, value)')(d, value);
  }, [String(fn), arg]);
  const snap = async (name) => {
    if (process.env.CALLS_CONTEXT_SHOTS) await page.screenshot({ path: path.join(process.env.CALLS_CONTEXT_SHOTS, name + '.png') });
  };
  await page.waitForFunction(() => window.__app && window.UserCalls);
  await page.evaluate(async () => {
    window.TOKEN = 'local-preview';
    await UserCalls.list({ token: TOKEN, fresh: true });
    await __app.loadWaitingCount();
    __app.goWaiting('', 'decision', '', '');
  });
  await root.waitFor({ state: 'visible' });
  await page.waitForFunction(() => {
    const el = document.querySelector('[x-data="waiting()"]');
    const d = el && Alpine.$data(el);
    return d?.callPrograms?.length === 3 && d.inquiryContext?.['calls-context-abc123'];
  });
  const counts = await component(d => ({ rows: d.rows.length, calls: __app.waitingCount, docs: __app.docsCount }));
  assert.deepEqual(counts, { rows: 18, calls: 21, docs: 38 });
  assert.equal(await root.locator('[data-waiting-call]:visible').count(), 18);
  assert.match(await root.locator('[data-waiting-detail-context]:visible').first().innerText(), /Content.*Ground calls.*Q1/s);
  assert.match(await root.innerText(), /Program call/);
  assert.match(await root.innerText(), /Program not assigned/);
  await snap('list');

  await root.locator('[data-waiting-group]').click();
  assert.equal(await root.locator('[data-waiting-call]:visible').count(), 18);
  assert.equal(await root.locator('[data-waiting-tabs]').isVisible(), true);
  assert.equal(await root.locator('[data-waiting-call][data-kind="documentation"]:visible').count(), 0);
  await snap('inquiries');
  await root.locator('[data-waiting-tab="other"]').click();
  assert.equal(await root.locator('[data-waiting-call]:visible').count(), 3);
  await root.locator('[data-waiting-tab="decision"]').click();
  await root.locator('[data-waiting-group-program]').click();
  await page.waitForFunction(() => Alpine.$data(document.querySelector('[x-data="waiting()"]')).group === 'program');
  assert.equal(await root.locator('[data-waiting-call]:visible').count(), 18);
  assert.equal(await root.locator('[data-waiting-program="content"]').count(), 1);
  assert.equal(await root.locator('[data-waiting-program="sessions"]').count(), 1);
  assert.equal(await root.locator('[data-waiting-program="unassigned"]').count(), 1);
  await snap('programs');

  const selected = await component(d => d.picked[d.lk]);
  await root.locator('[data-waiting-context] [data-call-program="content"]').first().click();
  assert.equal(await page.evaluate(() => __app.view), 'program');
  assert.equal(await component(d => d.picked[d.lk]), selected);
  await page.evaluate(() => __app.goWaiting('', 'decision', '', 'program'));
  await root.locator('[data-waiting-context] [data-call-inquiry]').first().click();
  assert.equal(await page.evaluate(() => __app.view), 'inquiries');
  await page.evaluate(() => __app.goWaiting('', 'decision', '', 'program'));
  await component(d => d.focusCall('fixture0-doc-0'));
  assert.equal(await page.evaluate(() => __app.view), 'docs');
  assert.equal(await page.evaluate(() => __app.docsCall), 'fixture0-doc-0');
  await page.evaluate(() => __app.goWaiting('', 'decision', '', 'program'));
  assert.equal(await page.locator('[data-fab-bottom-calls], [data-fab-floor-page="calls"]').count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  console.log('CALLS_CONTEXT ' + JSON.stringify({ ...counts, group: 'program', navigation: 'program, inquiry, docs', floorCalls: false }));
};
