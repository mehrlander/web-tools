// screenshot.mjs interaction scenario: the Search view's Finds tab, the
// owner's finds log as a list of cues, with one find's panel-tip open.
//
//   npm run shot -- app/index.html --script node/render/scenarios/search-finds.mjs \
//     --query "find=f-link-drop&mark=pr" --width 1280 --height 1000 --measure
//
// The log is private and the renderer holds no token, so the seed answers the
// registry read with lists/finds.json from a web-tools-private checkout beside
// this one (or FINDS_JSON), and any other file read with a short stand-in
// document. The query's `find` opens that find's panel as the address does,
// pinned under its cue; `mark` (a hit kind) opens it from that mark instead,
// with that kind's hits marked. With neither, no panel is open. `style`
// (a, b or c) shows one of the concept treatments.
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../../repo-root.mjs';

const argQuery = () => {
  const i = process.argv.indexOf('--query');
  return new URLSearchParams(i > 0 ? process.argv[i + 1] : '');
};
const findsJson = () => {
  const cands = [process.env.FINDS_JSON, path.join(repoRoot, '..', 'web-tools-private', 'lists', 'finds.json')].filter(Boolean);
  const hit = cands.find(p => existsSync(p));
  if (!hit) throw new Error('search-finds scenario: no lists/finds.json; set FINDS_JSON');
  return readFileSync(hit, 'utf8');
};

export default async function (page) {
  const q = argQuery();
  const ok = await page.evaluate(({ text, find, hit }) => {
    if (!window.Alpine || !window.__app || !window.GH) return 'no shell';
    window.__app.hasToken = () => true;
    window.TOKEN = 'stub';
    const get = window.GH.prototype.get;
    window.GH.prototype.get = async function (p, ...rest) {
      if (p === 'lists/finds.json') return { text, sha: 'stub' };
      if (/\.md$/.test(p)) return { text: '# ' + p.split('/').pop() + '\n\nThe file the hit names, read in place.\n' };
      return get.call(this, p, ...rest);
    };
    window.__app.goSearch({ tab: 'finds', find, hit });
    return true;
  }, { text: findsJson(), find: q.get('find') || '', hit: '' });
  if (ok !== true) throw new Error('search-finds scenario: ' + ok);
  await page.waitForFunction(() => {
    const el = [...document.querySelectorAll('[x-data]')].find(e => (e.getAttribute('x-data') || '').includes('searchView('));
    const d = el && window.Alpine.$data(el);
    return d && d.finds.length;
  }, { timeout: 20000 });
  const style = q.get('style') || '';
  if (style) await page.evaluate((style) => {
    const el = [...document.querySelectorAll('[x-data]')].find(e => (e.getAttribute('x-data') || '').includes('searchView('));
    window.Alpine.$data(el).findStyle = style;
  }, style);
  await new Promise(r => setTimeout(r, 800));
  const find = q.get('find'), mark = q.get('mark');
  if (find && mark) {
    await page.evaluate(({ find, mark }) => {
      const row = [...document.querySelectorAll('[data-find]')].find(e => e.dataset.find === find);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      row?.querySelector(`[data-find-mark][data-flair="${mark}"]`)?.click();
    }, { find, mark });
  }
  await new Promise(r => setTimeout(r, 600));
}
