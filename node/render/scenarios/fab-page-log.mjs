// Open the FAB sidebar on a page's list of versions for a pixel check. The sandbox
// reads the working tree's own file in place of GitHub's.
//
//   npm run shot -- pages/inspection.html --script node/render/scenarios/fab-page-log.mjs
//   REF=<branch> stand on a branch
//   AT=<commit>  stand at that commit of the page, as the renderer would
import { readFileSync } from 'node:fs';
import { fabParts } from '../fab-parts.mjs';

export default async (page) => {
  await page.waitForFunction(() => window.Alpine && document.querySelector('[x-data^="fab"]'), null, { timeout: 15000 });
  await fabParts(page);
  const name = /pages\/([\w-]+)\.html/.exec(page.url())[1];
  await page.evaluate(async ([text, path, at, ref]) => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="fab"]')), real = window.GH;
    window.GH = class extends real { async get(p, ...r) { return p.startsWith('pages/logs/') ? { text } : super.get(p, ...r); } };
    d.repo = 'mehrlander/web-tools'; d.path = path; d.defaultBranch = 'main';
    if (at) { d.viaToss = true; d.ref = at; d.subjectBranch = 'main'; }
    if (ref) { d.viaToss = true; d.ref = ref; }
    d.readLayers = () => [{ repo: d.repo, ref: d.ref, path, type: 'page' }]; d.refreshLayers();
    d.open = true; d.activeTab = 'render';
    await d.loadPageLog(true);
  }, [readFileSync(new URL(`../../../pages/logs/${name}.json`, import.meta.url), 'utf8'), `pages/${name}.html`, process.env.AT || '', process.env.REF || '']);
  await page.waitForTimeout(800);
  if (process.env.AT) await page.evaluate(() => document.querySelector('[data-page-log-version][aria-current]')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
};
