// The Program view's Progress tab over the digests in a web-tools-private
// checkout, so it can be shot without a token: the tab reads the private
// registry's progress/ folder, which the sandbox cannot reach.
//
//   npm run shot -- app/index.html --query "view=program&program=sessions&tab=progress" \
//     --script node/render/scenarios/program-progress.mjs --full
//
// PROGRESS_DIR names the progress/ folder; without it, the one in a
// web-tools-private checkout beside this repository. PROGRESS_KIND=weekly
// opens the latest week rather than the latest day.
import fs from 'node:fs';
import path from 'node:path';

export default async (page, ctx) => {
  const dir = process.env.PROGRESS_DIR || path.join(ctx.repoRoot, '../web-tools-private/progress');
  if (!fs.existsSync(path.join(dir, 'index.json'))) throw new Error('program-progress scenario: no index.json under ' + dir);
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  const files = { 'progress/index.json': JSON.stringify(index) };
  for (const kind of ['daily', 'weekly']) for (const r of (index[kind] || []).slice(0, 4))
    files[r.path] = fs.readFileSync(path.join(dir, '..', r.path), 'utf8');

  await page.evaluate(async ({ files, kind }) => {
    window.TOKEN = 'FAKE';
    window.__shell.hasToken = () => true;
    window.__shell.routeAuthFail = () => {};
    const get = window.GH.prototype.get;
    window.GH.prototype.get = async function (p, ...rest) {
      if (files[p] !== undefined) return { text: files[p] };
      if (String(p).startsWith('progress/')) { const e = new Error('Not found'); e.status = 404; throw e; }
      return get.call(this, p, ...rest);
    };
    const host = document.querySelector('[data-program-page]')?.closest('[x-data]');
    const data = host && window.Alpine.$data(host);
    if (!data) throw new Error('program-progress scenario: no Program view');
    await data.loadProgress(true);
    if (kind) data.pickProgress(kind);
    window.__shell.goProgramTab('progress');
  }, { files, kind: process.env.PROGRESS_KIND || '' });
  await page.waitForSelector('[data-progress-item]', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(500);
};
