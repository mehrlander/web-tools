// docs-held-matters: the Docs view's Held tab grouped by matter, with held
// records served here (no live API), and the first record's document open.
//
//   SHOT_NO_LIVE_API=1 npm run shot -- app/index.html --script node/render/scenarios/docs-held-matters.mjs \
//     --out node/.preview/docs-held-matters.png --width 390 --height 844 --touch
//
// Two owner reports, 2026-12-16, each read from the console:
//
//   MATTER-EDITS  each row's edit excerpts under a matter. Their `to` texts
//                 here carry what real ones do (a heading, a list item, bold
//                 code, a link, a fence, front matter), and an excerpt shows
//                 none of it raw.
//   STOPS         each change block in the open document: the stop lit and
//                 the reading on screen. MATTERS_DELAY=<ms> answers the
//                 matters read that much later, so the list regroups after
//                 the blocks are built, and the strip's keyed x-for moves the
//                 open card (kits/swipe-deck.js, core(), `animationstart`).
//                 Every block must still be on `inline`.
//
// EDITS_OPEN=1 taps the first row's list flair, opening its covered edits.
// SCENE=doc scrolls the open document to its first change block for the
// picture; the default shows the list.
const DELAY = Number(process.env.MATTERS_DELAY || 0);
const SCENE = process.env.SCENE || 'list';
const WT = 'mehrlander/web-tools:';
const at = (d, h) => `2026-12-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00+00:00`;
// The first record's edits quote docs/code-layers.md as the working tree
// holds it, so they land and draw change blocks.
const RECORDS = [
  { id: 'f00d0001-layers-open', file: WT + 'docs/code-layers.md', created: at(15, 9),
    edits: [
      { from: 'Which folder a new code file goes in, and the rule that admits it.',
        to: 'Which folder a new code file goes in, and the one rule that admits it.' },
      { from: 'Attachment decides, not portability or reach.',
        to: 'What a file attaches to decides its **folder**; `portability` and reach do not.' },
    ] },
  { id: 'f00d0002-root-places', file: WT + 'CLAUDE.md', created: at(14, 9),
    edits: [
      { from: 'a', to: '### Where things go\n\n- **`chron/YYYY/MM/`**: the record of each session, by month.\n- **`lists/`**: the registry\'s lists.' },
      { from: 'b', to: '- **`mehrlander/wa-bills`** is the bills repository; its tracker is its own.' },
      { from: 'c', to: 'Related records: [local LLM setup](../../chron/2026/05/local-llm.md) and [the GPU notes](../gpu.md).' },
      { from: 'd', to: '## Structure\n\n```\nhome/\n├── README.md   # this document\n└── chron/      # sessions\n```' },
    ] },
  { id: 'f00d0003-skill-desc', file: WT + 'skills/call-buster/SKILL.md', created: at(13, 9),
    edits: [{ from: 'e', to: '---\nname: call-buster\ndescription: Go through the open calls and close what evidence settles.\n---' }] },
].map((r) => ({ schema: 'doc-release/1', status: 'held', base: 'main', session: r.id.slice(0, 8), slug: r.id.slice(9),
                summary: 'Fixture', why: 'fixture', updated: r.created, ...r }));
const MATTERS = [
  { id: 'layers-wording-aaaaaa', title: 'Layers wording', why: 'The layers page states its rule twice, two ways.',
    releases: [{ id: RECORDS[0].id, edits: [1, 2] }] },
  { id: 'root-map-bbbbbb', title: 'Root map', why: 'The root guide and a skill name places the tree no longer has.',
    releases: [{ id: RECORDS[1].id, edits: [1, 2, 3, 4] }, { id: RECORDS[2].id, edits: [1] }] },
].map((m) => ({ schema: 'matter/1', status: 'open', created: at(15, 8), updated: at(15, 8), sessions: ['f00d0001'], ...m }));

const REG = '/repos/mehrlander/web-tools-private/git/';
const UNSERVED = /\/repos\/[^/]+\/[^/]+\/(pulls|compare|commits\/[^/]+\/check-runs|issues)(\/|\?|$)/;
export default async (page) => {
  const blobs = new Map(), trees = {};
  let n = 0;
  const dirs = { 'doc-releases': RECORDS, 'doc-holds': [], matters: MATTERS };
  for (const [dir, list] of Object.entries(dirs)) trees[dir] = list.map((body) => {
    const sha = 'f4' + String(n++).padStart(38, '0');
    blobs.set(sha, JSON.stringify(body));
    return { path: body.id + '.json', type: 'blob', sha, mode: '100644' };
  });
  await page.route('https://api.github.com/**', async (route) => {
    const p = decodeURIComponent(new URL(route.request().url()).pathname);
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const t = p.startsWith(REG + 'trees/main:') && p.slice((REG + 'trees/main:').length);
    if (t === 'matters' && DELAY) await new Promise((r) => setTimeout(r, DELAY));
    if (t) return trees[t] ? json({ sha: 'f0', truncated: false, tree: trees[t] }) : json({ message: 'Not Found' }, 404);
    const b = p.startsWith(REG + 'blobs/') && blobs.get(p.slice((REG + 'blobs/').length));
    if (b) return route.fulfill({ status: 200, contentType: 'application/vnd.github.raw', body: b });
    if (UNSERVED.test(p + '/')) return json({ message: 'Not Found' }, 404);
    return route.fallback();
  });
  await page.waitForFunction(() => window.__app && window.Alpine, null, { timeout: 30000 });
  await page.evaluate(() => { window.TOKEN = 'local-preview'; });
  await page.evaluate((id) => window.__app.goDocs('held', { item: id }), RECORDS[0].id);
  // A row's covered edits open from its list flair (one row per item).
  await page.waitForSelector('[data-docs-matter-flair]', { state: 'visible', timeout: 40000 }).catch(() => {});
  if (process.env.EDITS_OPEN) await page.locator('[data-docs-matter-flair]:visible').first().click().catch(() => {});
  await page.waitForSelector('[data-docs-matter-edits]', { timeout: process.env.EDITS_OPEN ? 10000 : 1 }).catch(() => {});
  await page.waitForSelector('[data-held-doc] .md-diff-change', { timeout: 40000 }).catch(() => {});
  await page.waitForTimeout(DELAY + 4000);
  const seen = await page.evaluate(() => ({
    edits: [...document.querySelectorAll('[data-docs-matter-edits]')].filter((x) => x.offsetParent)
      .map((x) => x.textContent.replace(/\s+/g, ' ').trim()),
    names: [...document.querySelectorAll('[data-docs-name]')].filter((x) => x.offsetParent)
      .map((x) => x.textContent + (x.closest('a').scrollWidth > x.closest('a').clientWidth ? ' (cut)' : '')),
    stops: [...document.querySelectorAll('[data-held-doc] .md-diff-change')].filter((d) => d.offsetParent).map((d) => {
      const t = d.querySelector('.sd-track'), tabs = [...d.querySelectorAll('.md-diff-stops button')];
      const lit = tabs.find((b) => b.classList.contains('font-medium'));
      return { lit: lit?.textContent, shown: t ? tabs[Math.round(t.scrollLeft / (t.clientWidth || 1))]?.textContent : null };
    }),
  }));
  console.log('MATTER-EDITS ' + JSON.stringify(seen.edits));
  console.log('NAMES ' + JSON.stringify(seen.names));
  console.log('STOPS ' + JSON.stringify(seen.stops));
  if (SCENE === 'doc') await page.evaluate(() => document.querySelector('[data-held-doc] .md-diff-change')?.scrollIntoView({ block: 'center' }));
};
