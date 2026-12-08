// A hosted app view at a branch tints the launcher and its ring at once, with
// no tap. The owner, 2026-12-07, on app/?app=budget-drs@claude/backup-revenue-wcr:
// the launcher came up blue and turned yellow only after a double tap, and
// "the wheel should be yellow also".
//
//   FAB_OFFREF_SHOTS=<dir> npm run shot -- app/index.html --width 390 --height 844 \
//     --touch --script node/render/scenarios/fab-hosted-offref.mjs
//
// A stand-in for the hosted view, since the harness has no token to resolve
// the real one: a same-origin frame in the app whose window holds the
// renderer's announcement, as toss-render stamps it when it renders inline
// (window.__tossSurface and __tossSubject), then tells its parent. The script
// throws where the launcher is not off-ref before any tap, or where a ring
// circle is not in the warning tint. FAB_OFFREF_SHOTS saves launcher.png and
// ring.png.

import path from 'node:path';

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  const dir = process.env.FAB_OFFREF_SHOTS || '';
  const shot = async (name) => { if (dir) await page.screenshot({ path: path.join(dir, name) }); };
  await page.evaluate(() => new Promise((done) => {
    const f = document.createElement('iframe');
    f.className = 'fixed left-0 top-24 w-full h-64 border-0';
    f.src = new URL('../pages/sidecar.html', location.href).href;
    f.addEventListener('load', () => {
      const w = f.contentWindow;
      w.__tossSurface = { root: w.document.body };
      w.__tossSubject = { repo: 'mehrlander/budget-drs', ref: 'claude/backup-revenue-wcr', path: 'app/index.html' };
      w.__fabHosted = true;
      window.dispatchEvent(new CustomEvent('toss-subject'));
      done();
    }, { once: true });
    document.body.append(f);
  }));
  await page.waitForTimeout(800);
  const before = await page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    return { offRef: d.offRef, repo: d.repo, ref: d.ref, open: d.open };
  });
  console.log('before any tap:', JSON.stringify(before));
  if (!before.offRef || before.open) throw new Error('the launcher is not off-ref at first paint: ' + JSON.stringify(before));
  await shot('launcher.png');
  await page.locator('[data-fab-wrap] > [role=button]').click();
  await page.waitForSelector('[data-fab-radial-item="floor"]', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(400);
  const ring = await page.evaluate(() => [...document.querySelectorAll('[data-fab-radial-item]')]
    .map(b => b.dataset.fabRadialItem + ':' + (/border-warning/.test(b.className) ? 'warning' : 'primary')));
  console.log('ring:', ring.join(' '));
  if (ring.join() !== 'floor:warning,paste:warning,note:warning,pad:warning') throw new Error('the ring: ' + ring.join());
  await shot('ring.png');
}
