// The floor panel's Stage page, reached the way a reader reaches it: a file
// dropped on the launcher. A set is staged first (refs in two repos, a local
// binary and a note on it), so the page shows the bench's grouping; then the
// drop is dispatched on the launcher's disc with a real DataTransfer carrying
// one text file, so the app's own window drop (kits/shell-intake.js, takeAppDrop)
// stages it and opens the page on it.
//
//   npm run shot -- app/index.html --width 390 --height 844 --touch --script node/render/scenarios/fab-stage-page.mjs
//   npm run shot -- app/index.html --width 1280 --height 800 --script node/render/scenarios/fab-stage-page.mjs
//
// FAB_STAGE_VIEW=1 opens the app's Stage view on the same set instead, for
// the comparison. FAB_STAGE_TAP=1 opens the page as above, then taps its
// Stage view card, so the shot shows the view above the panel.
//
// The script throws where the page does not open on the dropped file.
//
// test:browser: app/index.html --width 390 --height 844 --touch

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  await page.waitForFunction(() => !!window.StageIntake && !!window.__app, null, { timeout: 20000 });
  await page.evaluate(() => {
    const s = Alpine.store('browser');
    s.stage = [
      { repo: 'mehrlander/web-tools', ref: '', path: 'docs/fab.md' },
      { repo: 'mehrlander/web-tools', ref: '', path: 'lib/kits/stage-handoff.js' },
      { repo: 'mehrlander/web-tools-private', ref: 'main', path: 'lists/finds.json' },
      { local: true, id: 901, name: 'whiteboard.png', path: 'whiteboard.png', isText: false, size: 184320 },
      { local: true, id: 902, name: 'whiteboard.png.note.md', path: 'whiteboard.png.note.md', isText: true, text: 'The board after Tuesday.', size: 24, noteFor: 'local:901' },
    ];
    window.__app.estateConfigs = { ...(window.__app.estateConfigs || {}), 'mehrlander/web-tools-private': { inbox: 'inbox' } };
    window.__app.estateRepos = [...(window.__app.estateRepos || []), { repo: 'mehrlander/web-tools-private' }];
  });
  if (process.env.FAB_STAGE_VIEW) {
    await page.evaluate(() => window.__app.goStage());
    await page.waitForTimeout(2500);
    return;
  }
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['# Field notes\n\nThe drop landed on the floor panel.\n- staged here\n- still on this view\n'], 'field-notes.md', { type: 'text/markdown' }));
    const disc = document.querySelector('[data-fab-wrap] [role="button"][aria-label]');
    disc.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }));
    disc.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    disc.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await page.waitForFunction(() => [...document.querySelectorAll('[data-fab-floor-page="stage"] [data-fab-staged-text]')].some(el => el.offsetParent), null, { timeout: 15000 });
  await page.evaluate(() => { Alpine.$data(document.querySelector('[x-data*="fab()"]')).bottomPct = 62; });
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => ({
    bottom: Alpine.$data(document.querySelector('[x-data*="fab()"]')).bottom, view: window.__app.view,
    rows: document.querySelectorAll('[data-fab-floor-page="stage"] [data-fab-staged]').length,
    groups: [...document.querySelectorAll('[data-fab-floor-page="stage"] [data-fab-stage-group]')].map(g => g.dataset.fabStageGroup),
    inboxes: document.querySelectorAll('[data-fab-floor-page="stage"] [data-fab-stage-inbox]').length,
  }));
  console.log('stage page:', JSON.stringify(seen));
  if (seen.bottom !== 'stage' || !seen.rows || seen.view === 'stage') throw new Error('the Stage page: ' + JSON.stringify(seen));
  if (process.env.FAB_STAGE_TAP) {
    await page.click('[data-fab-floor-page="stage"] [data-fab-stage-do="view"]');
    await page.waitForFunction(() => window.__app.view === 'stage', null, { timeout: 10000 });
    await page.waitForTimeout(2500);
    console.log('tapped:', JSON.stringify({ view: await page.evaluate(() => window.__app.view), url: await page.evaluate(() => location.search) }));
  }
}
