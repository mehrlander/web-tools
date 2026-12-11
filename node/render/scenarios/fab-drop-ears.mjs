// A link dragged over the app brings the launcher to the centre with its drop
// ears (lib/alpineComponents/fab.js, THE DROP EARS). This scenario starts a
// real drag in Chromium: a link injected into the app's document, picked up
// with the mouse, so the browser's own hit test sends dragenter and dragover.
// It then rests the pointer on the Stage ear, lit, for the shot.
//
//   npm run shot -- app/index.html --script node/render/scenarios/fab-drop-ears.mjs
//   npm run shot -- app/index.html --width 390 --height 760 --script node/render/scenarios/fab-drop-ears.mjs
//
// Prints EARS (each ear's box and whether it is lit) and AIM (milliseconds
// from the mouse move that reached each ear to its lit class, measured in the
// page). Set FAB_EAR=open to rest on the Open ear instead.

export default async (page) => {
  await page.waitForSelector('[data-fab-wrap] [role=button]', { timeout: 20000 });
  const vw = page.viewportSize().width, vh = page.viewportSize().height;
  await page.evaluate(() => {
    const a = document.createElement('a');
    a.href = 'https://example.com/some/article';
    a.textContent = 'drag me';
    a.id = 'drag-src';
    a.setAttribute('style', 'position:fixed;left:8px;top:8px;z-index:2147483647;background:#fff;padding:6px');
    document.body.appendChild(a);
    window.__aimLog = [];
    const mo = new MutationObserver(() => {
      document.querySelectorAll('[data-fab-drop-wheel] [data-fab-drop]').forEach(el => {
        const key = el.getAttribute('data-fab-drop');
        const lit = el.className.includes('bg-info');
        const last = window.__aimLog.filter(r => r.key === key && r.kind === 'class').pop();
        if (key && (!last || last.lit !== lit)) window.__aimLog.push({ kind: 'class', key, lit, t: performance.now() });
      });
    });
    mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
    document.addEventListener('dragover', (e) => {
      const key = e.target?.closest?.('[data-fab-drop]')?.getAttribute('data-fab-drop');
      window.__aimLog.push({ kind: 'dragover', key: key ?? null, t: performance.now(), x: e.clientX, y: e.clientY });
    }, true);
  });
  // A real browser repeats dragover while the pointer rests; headless
  // Chromium sends one only per mouse move, and the app ends a link drag
  // 700ms after the last dragover (app/index.html, noteLinkDrag). So a hold
  // nudges the pointer a pixel every 120ms.
  let at = { x: 20, y: 18 };
  const move = async (x, y, steps = 1) => { at = { x, y }; await page.mouse.move(x, y, { steps }); };
  const hold = async (ms) => {
    for (let t = 0; t < ms; t += 120) { await page.waitForTimeout(120); await page.mouse.move(at.x + (t / 120) % 2, at.y); }
  };
  await page.mouse.move(20, 18);
  await page.mouse.down();
  await move(60, 60, 4);
  await move(vw / 2 - 140, vh / 2 + 160, 10);
  await hold(700);
  const ears = () => page.evaluate(() => [...document.querySelectorAll('[data-fab-drop-wheel] [data-fab-drop]')]
    .filter(el => el.getAttribute('data-fab-drop') && el.offsetParent !== null)
    .map(el => { const r = el.getBoundingClientRect(); return { key: el.getAttribute('data-fab-drop'), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), lit: el.className.includes('bg-info') }; }));
  const before = await ears();
  const aims = [];
  const visit = async (key) => {
    const e = before.find(g => g.key === key);
    if (!e) return;
    // Approach from below, then one move just inside the ear's edge.
    await move(e.x + e.w / 2, e.y + e.h + 30, 3);
    await hold(250);
    const t0 = await page.evaluate(() => performance.now());
    await move(e.x + e.w / 2, e.y + e.h - 6);
    await hold(300);
    const lit = await page.evaluate(([key, t0]) => window.__aimLog.find(r => r.kind === 'class' && r.key === key && r.lit && r.t >= t0), [key, t0]);
    aims.push({ key, ms: lit ? Math.round(lit.t - t0) : null });
  };
  const rest = process.env.FAB_EAR || 'stage';
  await visit(rest === 'stage' ? 'open' : 'stage');
  await visit(rest);
  console.log('EARS ' + JSON.stringify(await ears()));
  console.log('AIM ' + JSON.stringify(aims));
};
