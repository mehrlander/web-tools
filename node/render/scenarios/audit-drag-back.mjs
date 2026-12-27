// A boundary dragged away and put back where it began is no edit: the
// annotation is the one the page opened with, its history included.
//
//   npm run shot -- pages/audit-render.html --width 430 \
//     --script node/render/scenarios/audit-drag-back.mjs
//
// test:browser: pages/audit-render.html --width 430

export default async function (page) {
  await page.waitForSelector('[x-ref="doc"] span');
  await page.evaluate(() => document.fonts.ready.then(() => {}));
  const pin = await page.evaluate(async () => {
    const d = Alpine.$data(document.body);
    for (const u of d.units.slice(3, -3)) {
      if (u.kind !== 'sent') continue;
      d.sel = { ...u };
      document.querySelector(`[data-uid="${CSS.escape(u.uid)}"]`)?.scrollIntoView({ block: 'center' });
      d.placePins();
      await new Promise(r => setTimeout(r, 300));
      const r = document.querySelector('[data-edge="end"]')?.getBoundingClientRect();
      if (!r || r.left < 80) continue;
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (document.elementFromPoint(x, y)?.closest('[data-edge="end"]')) return { x, y };
    }
    return null;
  });
  if (!pin) throw new Error('no unit whose end pin can be taken');
  const from = () => page.evaluate(() => { const d = Alpine.$data(document.body); return { moved: d.units.filter((u, i) => JSON.stringify(u) !== JSON.stringify(d.base.units[i])).map(u => u.uid + ' ' + u.from), patch: d.patch.length }; });
  await page.mouse.move(pin.x, pin.y);
  await page.mouse.down();
  await page.mouse.move(pin.x - 40, pin.y, { steps: 6 });
  const away = await from();
  if (!away.moved.length) throw new Error('the drag moved nothing');
  await page.mouse.move(pin.x, pin.y, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const back = await from();
  console.log('DRAG BACK ' + JSON.stringify({ away, back }));
  if (back.moved.length || back.patch) throw new Error('the annotation is not as it was: ' + back.moved.join(', '));
}
