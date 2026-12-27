// Whether the time the app records for a view is the time its text came.
//
//   SHOT_TOKEN=1 npm run shot -- app/index.html \
//     --script node/render/scenarios/recorded-content.mjs
//   VIEWS=context,code DELAY=800 ... for some of the views, or slower reads
//
// Each view is opened cold in the one page, with every GitHub read held back by
// DELAY ms (default 500), so a view that waits for a read shows its text well
// after its frame. Local files answer the reads. The page's text is measured at
// each frame that follows a change, and set beside the marks gh-boot.js recorded
// (__loadTiming.views). One row a view, in ms from the start of the load:
//   drawn    the mark made one frame after the view was chosen
//   content  the mark made at the view's first content, or "none"
//   first    the first frame with STEP characters (25) more than showed at
//            `drawn`, so that a count or a word such as "Loading" is not taken
//            for content
//   half     the frame by which half of the view's final text showed, printed
//            and not judged: a view can show its first rows well before the rest
//   chars    the final text's length
// It fails when a view's `content` mark is more than SLACK ms away from `first`.
// A view that had half its text at `drawn` may be marked there instead: its
// content came with the pane. STEPS=1 prints each view's text by frame.
// A view with no such mark is listed and does not fail. A page is taken as
// settled once no read is under way and its text has stood still for 700 ms, or
// after 15 seconds.

const DELAY = +(process.env.DELAY || 500), SLACK = +(process.env.SLACK || 300);
const QUIET = 700, STEP = 25, LONGEST = 15000;

export default async (page) => {
  const all = await page.evaluate(() => window.__app.VIEWS.map((v) => v.key ?? v.k ?? v[0]));
  const views = process.env.VIEWS ? process.env.VIEWS.split(',') : all;
  if (!views.length) throw new Error('the app names no views');
  await page.addInitScript((wait) => {
    const real = window.fetch;
    const reads = window.__reads = { under: 0, last: 0 };
    window.fetch = async (...a) => {
      if (!/^https:\/\/api\.github\.com\//.test(String(a[0]?.url || a[0]))) return real(...a);
      reads.under++;
      try { await new Promise((r) => setTimeout(r, wait)); return await real(...a); }
      finally { reads.under--; reads.last = performance.now(); }
    };
    const seen = window.__textSeen = [];
    let asked = false;
    const look = () => {
      asked = false;
      const n = (document.querySelector('main')?.innerText || '').replace(/\s+/g, '').length;
      if (n !== seen.at(-1)?.n) seen.push({ at: Math.round(performance.now()), n });
    };
    new MutationObserver(() => { if (!asked) { asked = true; requestAnimationFrame(() => setTimeout(look, 0)); } })
      .observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  }, DELAY);

  const base = page.url().replace(/[?#].*$/, ''), rows = [];
  for (const view of views) {
    await page.goto(base + '?view=' + view, { waitUntil: 'load' });
    await page.waitForFunction(({ quiet, longest }) => {
      const now = performance.now(), last = window.__textSeen?.at(-1);
      return now > longest || (last?.n && !window.__reads.under && now - Math.max(last.at, window.__reads.last) > quiet);
    }, { quiet: QUIET, longest: LONGEST }, { timeout: LONGEST + 20000 });
    rows.push(await page.evaluate(({ view, step }) => {
      const marks = window.__loadTiming.views.filter((r) => r.cold && r.view === view && !r.frame);
      const at = (kind) => marks.find((r) => r.kind === kind)?.at ?? null;
      const seen = window.__textSeen, chars = seen.at(-1)?.n || 0, drawn = at('drawn');
      const frame = seen.findLast((s) => s.at <= drawn)?.n || 0;
      return { view: window.__app.view === view ? view : null, asked: view, reads: window.__reads.under, drawn, content: at('content'), frame,
        first: seen.find((s) => s.at > drawn && s.n >= frame + step)?.at ?? null, steps: seen.slice(0, 14).map((s) => s.at + ':' + s.n).join(' '), half: seen.find((s) => s.n >= chars / 2)?.at ?? null, chars };
    }, { view, step: STEP }));
  }
  const other = rows.filter((r) => !r.view).map((r) => r.asked);
  if (other.length) console.log('opened another view by that name alone, so not measured: ' + other.join(', '));
  rows.splice(0, rows.length, ...rows.filter((r) => r.view));
  if (process.env.STEPS) console.log(rows.map((r) => r.view + '  ' + r.frame + ' | ' + r.steps).join('\n'));
  console.log(rows.map((r) => [r.view.padEnd(14), 'drawn ' + r.drawn, 'content ' + (r.content ?? 'none'), 'first ' + r.first, 'half ' + r.half, 'chars ' + r.chars, r.reads ? r.reads + ' reads unanswered' : ''].join('  ')).join('\n'));
  const near = (r, at) => at != null && Math.abs(r.content - at) <= SLACK;
  const wrong = rows.filter((r) => r.content != null && !near(r, r.first) && !(r.frame >= r.chars / 2 && near(r, r.drawn)));
  const bare = rows.filter((r) => r.content == null).map((r) => r.view);
  if (bare.length) console.log('no content mark: ' + bare.join(', '));
  if (wrong.length) throw new Error('recorded time is not when the text came: ' + wrong.map((r) => `${r.view} (${r.content} recorded, ${r.first} seen)`).join('; '));
};
