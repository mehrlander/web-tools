// Opens each page that draws a payload from its address with one written to run a
// script, taps what the script hides behind, and reads whether it ran. Throws when it
// did, or when the page drew nothing to tap.
//
//   npm run shot -- pages/passage-reader.html --script node/render/scenarios/links-carry-no-script.mjs
//
// test:browser: pages/passage-reader.html
import { gzipSync } from 'node:zlib';

const RUN = "window.__ran=(window.__ran||0)+1", MARK = `"><img src=x onerror="${RUN}">`;
const gz = (o) => 'gz=' + gzipSync(JSON.stringify(o)).toString('base64url');
const PAGES = {
  'passage-reader.html': { tap: 'h1', of: { schema: 'passage-reading/1', title: 'A reading', topic: 'none', entities: { [MARK]: { label: 'word', gloss: 'g' } },
    sentences: [{ n: 1, text: 'One word here.', mentions: [{ e: MARK, quote: 'word' }], links: [], atoms: [{ id: 'a', type: 'rule', claim: 'A word is one.', on: [MARK], quote: 'One word' }] }] } },
  'inspection.html': { tap: '[data-picture] a', of: { schema: 'inspection/1', title: 'A picture', question: 'q?', runs: [{ id: 'r', title: 'Run', source: { blocks: [{ id: 'b', text: 'Some text.' }] },
    outputs: [{ id: 'o', title: 'Out', text: 'Out', sketch: `<p class="p-4"><a href="java\tscript:void(${RUN})">picture</a></p>` }] }] } },
  'audit-render.html': { first: 'button:text-is("Spans")', tap: 'a:text-is("made.md")', of: { schema: 'audit/1', title: 'made.md', text: 'One here.\n', standoff: { kind: 'standoff/1', question: 'q?',
    target: { repo: 'mehrlander/web-tools', path: 'made.md', url: `javascript:void(${RUN})`, bytes: 1, sha256: '0'.repeat(64) }, vocabulary: [{ label: 'WHAT', side: 'a', gloss: 'what' }],
    verdicts: [{ verdict: 'KEEP', gloss: '' }], units: [{ uid: 'u-001', start: 0, end: 10, kind: 'sent', words: 2, label: 'WHAT', verdict: 'KEEP' }] } } },
  'swarm.html': { tap: 'header a.link', of: { schema: 'swarm/1', title: 'A swarm', source: { path: 'a.md', url: `javascript:void(${RUN})`, text: '# A\n\nOne.', words: 1 }, units: [], entries: [], rounds: [] } },
};

export default async function (page) {
  const bad = [], dir = page.url().split(/[?#]/)[0].replace(/[^/]+$/, '');
  for (const [name, { of, tap, first }] of Object.entries(PAGES)) {
    await page.goto('about:blank');
    await page.goto(dir + name + '#' + gz(of));
    const at = page.locator(tap).first();
    try {
      if (first) await page.locator(first).first().click({ timeout: 12000 });
      await at.waitFor({ state: 'visible', timeout: 12000 }); await page.waitForTimeout(500); await at.click({ timeout: 4000, force: true });
    }
    catch (e) { bad.push(name + ': nothing to tap: ' + String(e.message).split('\n')[0]); continue; }
    await page.waitForTimeout(400);
    const ran = await page.evaluate(() => window.__ran || 0);
    console.log(name + ': the script ran ' + ran + ' times');
    if (ran) bad.push(name + ': a script from the address ran');
  }
  if (bad.length) throw new Error(bad.join('\n'));
}
