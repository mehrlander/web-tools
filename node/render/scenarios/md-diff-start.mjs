// kits/md-diff.js: a change block opens on `inline`, whatever its container
// was doing when the block was built.
//
//   node node/render/screenshot.mjs lib/kits/demos/md-diff.html \
//     --script node/render/scenarios/md-diff-start.mjs \
//     --out node/.preview/md-diff-start.png --width 700 --height 900
//
// Add --touch for the smooth-scroll path (a coarse pointer).
//
// Owner report, 2026-12-11: in the Docs view, two of six held edits on one
// document rendered `old` with the `inline` stop lit. A block places itself
// on `inline` with a deck.go() one frame after it is built, and go() measured
// the track's width at that moment. Each block below is built under one
// condition a host can put it in, and the scenario reads which stop is lit
// and which slide the track shows once everything has settled:
//
//   visible   built in view (the control)
//   below     built far below the fold of a scrolling pane
//   hidden    built inside display:none, shown 400ms later
//   detached  built into a node not yet in the document, attached 3 frames later
//   blink     built in view, its ancestor hidden for 300ms, then shown
//   moved     built in view, its ancestor taken out and put back in one task,
//             as a keyed x-for moves a row (owner report, 2026-12-16: the Held
//             tab's strip, regrouped when the matters arrive)
//
// Each must open on `inline`, with the lit stop naming the slide on screen.
//
// test:browser: lib/kits/demos/md-diff.html --width 700 --height 900
export default async function (page) {
  await page.waitForFunction(() => window.mdDiff && window.mdDiff.one, null, { timeout: 30000 });
  await page.evaluate(async () => {
    const OLD = 'The two lanes answer to different authorities, and a schedule that adds them has produced a figure.';
    const NEW = 'The two lanes answer to separate authorities, so a schedule that adds them has produced a figure nobody recognises.';
    document.body.replaceChildren();
    const pane = document.createElement('div');
    pane.className = 'h-[880px] overflow-y-auto p-4 prose max-w-none';
    pane.dataset.pane = '';
    document.body.append(pane);
    const slot = (name, parent = pane) => {
      const d = document.createElement('div');
      d.dataset.case = name;
      d.className = 'my-6';
      const h = document.createElement('p');
      h.className = 'text-xs font-mono opacity-60';
      h.textContent = name;
      d.append(h);
      parent.append(d);
      return d;
    };
    const frames = (n) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });

    slot('visible').append(await window.mdDiff.one(OLD, NEW));

    const hid = slot('hidden');
    hid.classList.add('hidden');
    hid.append(await window.mdDiff.one(OLD, NEW));
    setTimeout(() => hid.classList.remove('hidden'), 400);

    const det = document.createElement('div');
    det.dataset.case = 'detached';
    det.className = 'my-6';
    det.append(await window.mdDiff.one(OLD, NEW));
    frames(3).then(() => pane.append(det));

    const blink = slot('blink');
    blink.append(await window.mdDiff.one(OLD, NEW));
    await frames(2);
    blink.classList.add('hidden');
    setTimeout(() => blink.classList.remove('hidden'), 300);

    const moved = slot('moved');
    moved.append(await window.mdDiff.one(OLD, NEW));
    await frames(3);
    moved.remove();
    pane.insertBefore(moved, blink.nextSibling);

    const gap = document.createElement('div');
    gap.className = 'h-[3000px]';
    pane.append(gap);
    slot('below').append(await window.mdDiff.one(OLD, NEW));
  });
  await page.waitForTimeout(1500);
  const seen = await page.evaluate(() => [...document.querySelectorAll('[data-case]')].map((d) => {
    const t = d.querySelector('.sd-track');
    const tabs = [...d.querySelectorAll('.md-diff-stops button')];
    const lit = tabs.findIndex((b) => b.classList.contains('font-medium'));
    const shown = t ? Math.round(t.scrollLeft / (t.clientWidth || 1)) : -1;
    return { case: d.dataset.case, lit: tabs[lit]?.textContent, shown: tabs[shown]?.textContent, width: t?.clientWidth };
  }));
  console.log('md-diff-start: ' + JSON.stringify(seen));
  const bad = seen.filter((s) => s.lit !== 'inline' || s.shown !== 'inline');
  // Bring the blocks into one picture: the cases above the gap, then the one below.
  await page.evaluate(() => { document.querySelector('[data-case=visible]').scrollIntoView(); });
  if (bad.length && process.env.MD_DIFF_START_SOFT !== '1')
    throw new Error('md-diff-start: a block did not open on inline: ' + JSON.stringify(bad));
}
