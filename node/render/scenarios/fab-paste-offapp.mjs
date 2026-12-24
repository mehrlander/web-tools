// The ring's Paste circle's OTHER ending, on a page that is not the app.
//
// The circle is the same everywhere; what changes is where the paste goes. This scenario runs on a plain page carrying the fab, and checks
// the three facts that decide the off-app route:
//
//   there is no stage host here (so the circle parks rather than staging in place),
//   opening the ring warms the two small kits the circle needs (io.js to read the
//   clipboard on the tap, stage-handoff.js to park what it read),
//   and neither of them is the 233K stage component.
//
// The clipboard itself is not driven: a headless read needs a permission grant
// the harness does not hand out, and what a paste becomes is covered by the
// unit tests. What a screenshot is for is the ring the tap opens.
//
//   npm run shot -- pages/index.html --script node/render/scenarios/fab-paste-offapp.mjs --width 430 --touch

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 15000 });
  const out = await page.evaluate(async () => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    d.openRadial();
    // The warm-up is fire-and-forget on the ring's opening, so give it the
    // moment a reader takes to reach the circle.
    await new Promise(r => setTimeout(r, 900));
    return {
      circles: [...document.querySelectorAll('[data-fab-radial-item]')].map(b => b.dataset.fabRadialItem),
      stageHost: !!d._stageHost(),
      warmed: { io: !!window.io?.pasteItems, handoff: !!window.StageHandoff },
      stageComponentPulled: !!window.StageIntake,
      goesTo: d.appBase + '?view=stage',
    };
  });
  console.log('\n--- the Paste circle, off the app ---\n  ' + JSON.stringify(out) + '\n');
}
