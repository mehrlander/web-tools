// A link held mid-drag over the app, for `npm run shot -- app/index.html
// --script node/render/scenarios/drag-wheel.mjs`. DRAG_AT picks where the
// pointer is: 'page' (the bands and the FAB's hint show), 'fab' (the drop
// wheel open, Open here lit), or a segment's key, 'stage' or 'tab' (that
// segment lit), or 'below' (the Dock below band lit). A real DataTransfer
// carries text/uri-list; dragover repeats every 200 ms, as a browser's does,
// so the app's link-drag announcement (noteLinkDrag) does not lapse.
export default async (page) => {
  const at = process.env.DRAG_AT || 'page';
  await page.waitForFunction(() => window.__app && window.__app._booted, null, { timeout: 30000 });
  await page.waitForTimeout(800);
  await page.evaluate((at) => {
    const dt = new DataTransfer();
    const url = location.origin + '/web-tools/app/?view=sessions';
    dt.setData('text/uri-list', url);
    dt.setData('text/plain', url);
    const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    const main = document.querySelector('main') || document.body;
    fire(main, 'dragenter');
    fire(main, 'dragover');
    const target = () => at === 'page' ? main
      : at === 'fab' ? document.querySelector('[data-fab-wrap] > [role=button]')
      : at === 'below' || at === 'side' ? document.querySelector(`[data-dock-zone="${at}"]`)
      : document.querySelector(`[data-fab-drop-wheel] [data-fab-drop="${at}"]`);
    if (at !== 'page') {
      const launcher = document.querySelector('[data-fab-wrap] > [role=button]');
      if (at !== 'below' && at !== 'side') { fire(launcher, 'dragenter'); fire(launcher, 'dragover'); }
    }
    setTimeout(() => {
      const t = target();
      if (t) { fire(t, 'dragenter'); fire(t, 'dragover'); }
      setInterval(() => { const x = target(); if (x) fire(x, 'dragover'); }, 200);
    }, 50);
  }, at);
  await page.waitForTimeout(600);
};
