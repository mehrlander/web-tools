// The floor panel's Stage page, reached the way a reader reaches it: a file
// dropped on the launcher. The drop is dispatched on the launcher's disc
// with a real DataTransfer carrying one text file, so the app's own window
// drop (app/index.html, takeAppDrop) stages it and opens the page on it.
//
//   npm run shot -- app/index.html --width 390 --height 844 --touch --script node/render/scenarios/fab-stage-page.mjs
//   npm run shot -- app/index.html --width 1280 --height 800 --script node/render/scenarios/fab-stage-page.mjs
//
// The script throws where the page does not open on the dropped file.

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  await page.waitForFunction(() => !!window.StageIntake && !!window.__app, null, { timeout: 20000 });
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['# Field notes\n\nThe drop landed on the floor panel.\n- staged here\n- still on this view\n'], 'field-notes.md', { type: 'text/markdown' }));
    const disc = document.querySelector('[data-fab-wrap] [role="button"][aria-label]');
    disc.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }));
    disc.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    disc.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await page.waitForSelector('[data-fab-floor-page="stage"] [data-fab-staged-text]', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => ({
    bottom: Alpine.$data(document.querySelector('[x-data*="fab()"]')).bottom, view: window.__app.view,
    rows: document.querySelectorAll('[data-fab-floor-page="stage"] [data-fab-staged]').length,
  }));
  console.log('stage page:', JSON.stringify(seen));
  if (seen.bottom !== 'stage' || !seen.rows || seen.view === 'stage') throw new Error('the Stage page: ' + JSON.stringify(seen));
}
