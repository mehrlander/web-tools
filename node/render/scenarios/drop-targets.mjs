// The drop targets a link drag lights in the app (app/index.html, THE DROP
// TARGETS; lib/alpineComponents/fab.js, "THE FLOOR PANEL IS A DROP TARGET"):
// the floor panel, open or risen from shut, and the two dock pads, over the
// pale drag wash. The drag
// is staged with real drag events carrying a text/uri-list DataTransfer, so
// the app's own window listeners announce it; no OS drag runs headless.
//
//   npm run shot -- app/index.html --query "floor=front" --width 1280 --height 800 \
//     --script node/render/scenarios/drop-targets.mjs
//
// AIM=none    the drag in flight over the page's bare ground (the default)
// AIM=floor   the pointer over the open floor panel or, shut, over its standing
//             footer (or the rise strip where no footer stands), which raises it
// AIM=below   the pointer over the Dock below pad
// AIM=side    the pointer over the Dock beside pad
//
// DROP=1     then let go where the pointer is, and wait for what the drop did
//             (AIM=none drops on the page itself, which stages by default)
//
// Prints TARGETS: each lit target's rect, so a run shows where they sit and
// whether any two overlap.

const AIM = process.env.AIM || 'none';
const DROP = !!process.env.DROP;

export default async (page) => {
  await page.waitForSelector('[data-fab-wrap] [role=button]', { timeout: 20000 });
  await page.waitForFunction(() => !!window.__app?.noteLinkDrag, null, { timeout: 20000 });
  await page.waitForTimeout(800);
  await page.evaluate((aim) => {
    const dt = new DataTransfer();
    dt.setData('text/uri-list', 'https://example.com/a');
    dt.setData('text/plain', 'https://example.com/a');
    const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    const main = document.querySelector('main') || document.body;
    fire(main, 'dragenter');
    fire(main, 'dragover');
    window.__dropDrag = { dt, fire, aim };
    // Keep the drag alive past the app's 700 ms lapse while the shot waits.
    window.__dropDragT = setInterval(() => {
      const sel = { floor: '[data-fab-floor-rise], [data-fab-bottom][data-fab-drop]', below: '[data-dock-zone="below"]', side: '[data-dock-zone="side"]' }[aim];
      const el = (sel && [...document.querySelectorAll(sel)].find(x => x.getClientRects().length && getComputedStyle(x).display !== 'none')) || main;
      if (el !== main && !window.__dropAimed) { fire(el, 'dragenter'); window.__dropAimed = true; }
      fire(el, 'dragover');
      window.__dropAt = el;
    }, 200);
  }, AIM);
  await page.waitForTimeout(1500);
  if (DROP) {
    await page.evaluate(() => {
      clearInterval(window.__dropDragT);
      const { fire } = window.__dropDrag;
      fire(window.__dropAt || document.querySelector('main') || document.body, 'drop');
    });
    await page.waitForTimeout(2000);
  }
  const rects = await page.evaluate(() => {
    const r = (el) => { const b = el.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
    const out = {};
    document.querySelectorAll('[data-dock-zone]').forEach(z => { if (z.offsetParent || z.getClientRects().length) out['dock:' + z.getAttribute('data-dock-zone')] = r(z); });
    const f = window.Alpine?.$data?.(document.querySelector('[data-fab-wrap]'));
    out.state = { linkDrop: !!f?.linkDrop, bottom: f?.bottom || '', floorRise: !!f?.floorRise, footerOn: !!f?.footerOn };
    const face = document.querySelector('[data-fab-floor-face]');
    if (face && getComputedStyle(face).display !== 'none') out.face = r(face);
    const head = document.querySelector('[data-fab-bottom-head]');
    if (head) out.head = r(head);
    const fl = document.querySelector('[data-fab-bottom][data-fab-drop]');
    if (fl) out.floor = r(fl);
    const disc = document.querySelector('[data-fab-wrap] [role=button]');
    if (disc) out.disc = r(disc);
    document.querySelectorAll('[data-fab-drop-wheel] [data-fab-drop]').forEach(g => {
      const k = g.getAttribute('data-fab-drop'); if (k && g.getClientRects().length && getComputedStyle(g).display !== 'none') out['ear:' + k] = r(g);
    });
    // What the pointer would meet: each target's centre must hit the target
    // itself, and the open panel's top edge under the wheel must hit the panel.
    const hits = {};
    const at = (x, y) => document.elementFromPoint(x, y);
    document.querySelectorAll('[data-dock-zone]').forEach(z => {
      const b = z.getBoundingClientRect(); hits['dock:' + z.getAttribute('data-dock-zone')] = z.contains(at(b.left + b.width / 2, b.top + b.height / 2));
    });
    if (out.floor) hits.floorTopEdge = !!at(window.innerWidth / 2, out.floor[1] + 8)?.closest('[data-fab-bottom]');
    out.hits = hits;
    return out;
  });
  console.log('TARGETS ' + JSON.stringify(rects));
};
