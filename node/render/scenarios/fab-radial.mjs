// The FAB's tap ring, its edge bops and the shortened long-press menu, at
// phone width. Real pointer gestures throughout, since what these shots are
// for is what a finger gets: a tap, a drag held against an edge, a hold.
//
//   npm run shot -- app/index.html --width 390 --touch \
//     --script node/render/scenarios/fab-radial.mjs
//
// The harness's own shot is the ring. FAB_RADIAL_SHOTS=<dir> also saves, the
// zone shots taken mid-drag with the finger still down: zone-bottom-entry.png
// (entered short of the edge), zone-bottom-rest.png (left resting there),
// tap-floor-before.png and tap-floor-after.png (a tap closes the floor panel),
// zone-right-entry.png and zone-right-reentry.png (entry opens the sidebar,
// re-entry closes it), then menu.png (the long press, no Look row),
// notes-tab.png (the Note row's page aim on the Notes tab) and ring.png. The
// ring step throws if a circle leaves the window or lands on another, so a
// run at --width 1280 checks the app's wide ring (Dock beside and below). The script logs what each state read, and throws where a
// state did not arrive.

import path from 'node:path';

export default async function (page) {
  await page.waitForSelector('[data-fab-wrap] > [role=button]', { timeout: 20000 });
  const dir = process.env.FAB_RADIAL_SHOTS || '';
  const shot = async (name) => { if (dir) await page.screenshot({ path: path.join(dir, name) }); };
  const state = () => page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    return { radial: d.radial, open: d.open, bottom: d.bottom, fabMenu: d.fabMenu, bopAim: d.bopAim, x: d.x, y: d.y };
  });
  const disc = async () => {
    const r = await page.locator('[data-fab-wrap] > [role=button]').boundingBox();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const reset = () => page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    d.closeRadial(); d.fabMenu = false; if (d.open) d.close(); d.closeFloor(); d.x = 0; d.y = 0;
  }).then(() => page.waitForTimeout(400));
  const { width: W, height: H } = page.viewportSize();

  // The zones are 16px bands along the bottom and right edges: a disc whose
  // edge comes within 16px of the window's fires on entry. The pointer drives
  // the disc's centre, so a centre 38px off an edge puts the disc 10px into
  // the band, short of the edge itself.
  const grab = async () => { const c = await disc(); await page.mouse.move(c.x, c.y); await page.mouse.down(); };

  // 1. Bottom zone: entry short of the edge, then the disc left resting there.
  await grab();
  await page.mouse.move(W / 2, H / 2, { steps: 8 });
  await page.mouse.move(W / 2, H - 38, { steps: 6 });
  await page.waitForTimeout(120);
  const entry = await state();
  await shot('zone-bottom-entry.png');
  await page.waitForTimeout(900);
  const rest = await state();
  await shot('zone-bottom-rest.png');
  await page.mouse.up();
  await page.waitForTimeout(400);
  console.log('bottom zone, entry:', JSON.stringify(entry), 'rest:', JSON.stringify(rest), 'released:', JSON.stringify(await state()));
  if (!entry.bottom) throw new Error('entering the bottom zone did not open the floor panel');
  if (!rest.bottom) throw new Error('resting in the bottom zone closed the floor panel again');

  // 2. A tap on the disc with the floor panel up closes it.
  await shot('tap-floor-before.png');
  const c0 = await disc();
  await page.mouse.click(c0.x, c0.y);
  await page.waitForTimeout(400);
  const tapped = await state();
  await shot('tap-floor-after.png');
  console.log('tap with the floor up:', JSON.stringify(tapped));
  if (tapped.bottom || tapped.radial) throw new Error('a tap did not just close the floor panel');
  await reset();

  // 3. Right zone: entry opens the sidebar; out and back in closes it.
  await grab();
  await page.mouse.move(W / 2, H / 2, { steps: 8 });
  await page.mouse.move(W - 38, H / 2, { steps: 6 });
  await page.waitForTimeout(150);
  const right = await state();
  await shot('zone-right-entry.png');
  await page.mouse.move(W / 2, H / 2, { steps: 6 });
  await page.mouse.move(W - 38, H / 2, { steps: 6 });
  await page.waitForTimeout(450);
  const again = await state();
  await shot('zone-right-reentry.png');
  await page.mouse.up();
  await page.waitForTimeout(400);
  console.log('right zone, entry:', JSON.stringify(right), 're-entry:', JSON.stringify(again));
  if (!right.open) throw new Error('entering the right zone did not open the sidebar');
  if (again.open) throw new Error('entering the right zone again did not close the sidebar');
  await reset();

  // 3. The long press, held past LONG_PRESS.
  let c = await disc();
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.waitForTimeout(1000);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const menu = await page.evaluate(() => [...document.querySelectorAll('[x-show="fabMenu"] > button span, [x-show="fabMenu"] > a span, [x-show="fabMenu"] > div > span, [x-show="fabMenu"] [data-fab-page-row] span')]
    .filter(s => s.offsetParent).map(s => s.textContent.trim()).filter(Boolean));
  console.log('long-press rows:', JSON.stringify(menu));
  if (!(await state()).fabMenu) throw new Error('the long press did not raise the menu');
  if (await page.locator('[data-fab-panel-row]').count()) throw new Error('the Look row is still in the long press');
  await shot('menu.png');

  // The Note row's page aim opens the Notes tab on the plain composer.
  await page.click('[x-show="fabMenu"] [aria-label="Note the page"]');
  await page.waitForSelector('[data-fab-bottom] [data-fab-note-ta]', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(400);
  const notes = await page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    const pill = document.querySelector('[data-fab-floor-tools] [aria-selected="true"]');
    return { bottom: d.bottom, view: d.notesView, pill: pill && pill.getAttribute('aria-label') };
  });
  console.log('notes tab:', JSON.stringify(notes));
  if (notes.bottom !== 'notes' || notes.view !== 'compose' || !/^Notes/.test(notes.pill || '')) throw new Error('the page aim did not open the Notes tab on its composer: ' + JSON.stringify(notes));
  await shot('notes-tab.png');
  await reset();

  // 4. The ring: one tap. Left up for the harness's own shot.
  c = await disc();
  await page.mouse.click(c.x, c.y);
  await page.waitForTimeout(500);
  const ring = await page.evaluate(() => [...document.querySelectorAll('[data-fab-radial-item]')]
    .map(b => { const r = b.getBoundingClientRect(); return `${b.dataset.fabRadialItem}@${Math.round(r.x)},${Math.round(r.y)}`; }));
  console.log('ring:', JSON.stringify(await state()), JSON.stringify(ring));
  if (!(await state()).radial) throw new Error('a tap did not open the ring');
  // Every circle inside the window and clear of every other, at this width.
  const clash = await page.evaluate(() => {
    const overlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const rs = [...document.querySelectorAll('[data-fab-radial-item]')].map(b => ({ k: b.dataset.fabRadialItem, r: b.getBoundingClientRect() }));
    const out = rs.filter(({ r }) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight).map(x => x.k + ' outside');
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i].r, b = rs[j].r;
      if (Math.hypot(a.x - b.x, a.y - b.y) < a.width - 0.5) out.push(rs[i].k + ' on ' + rs[j].k);
    }
    const dockEl = document.querySelector('[data-fab-radial-dock]');
    const dockRect = dockEl ? dockEl.getBoundingClientRect() : null;
    const links = [...document.querySelectorAll('[data-fab-radial-link]')].map(a => a.dataset.fabRadialLink);
    if (!dockEl || !dockRect || dockRect.width <= 0 || dockRect.height <= 0) {
      out.push('radial-dock missing');
    } else {
      if (dockRect.left < 0 || dockRect.top < 0 || dockRect.right > innerWidth || dockRect.bottom > innerHeight) {
        out.push('radial-dock outside');
      }
      const discRect = document.querySelector('[data-fab-wrap] > [role=button]')?.getBoundingClientRect();
      if (discRect && overlap(dockRect, discRect)) out.push('radial-dock on disc');
      for (const item of rs) {
        if (overlap(dockRect, item.r)) out.push('radial-dock on ' + item.k);
      }
    }
    return {
      keys: rs.map(x => x.k),
      links,
      dock: dockRect ? { left: Math.round(dockRect.left), top: Math.round(dockRect.top), right: Math.round(dockRect.right), bottom: Math.round(dockRect.bottom), width: Math.round(dockRect.width), height: Math.round(dockRect.height) } : null,
      out,
    };
  });
  console.log('ring circles:', JSON.stringify(clash));
  if (!clash.keys.includes('peek')) throw new Error('the ring has no Peek circle');
  if (clash.links.join() !== 'web-tools,claude,codex,gemini') throw new Error('radial-dock links mismatch: ' + JSON.stringify(clash.links));
  if (clash.out.length) throw new Error('ring circles collide: ' + clash.out.join(', '));
  await shot('ring.png');
}
