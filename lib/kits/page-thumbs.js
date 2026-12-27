// page-thumbs.js: the screenshots the private registry keeps of the estate's pages,
// for the cards that list them (the Pages view, a repository's Pages tab and a
// project's). node/build/repo-pages-shots.mjs and pages-shots.mjs write them, under
// the name pathOf gives.
//
//   PageThumbs.pathOf(repo, path, query) -> where a page's shot is kept
//   PageThumbs.src(path)                 -> Promise of it as a data URL, '' for none
//   PageThumbs.whenShown(el, fn)         -> runs fn once el is on screen
//   PageThumbs.FACE                      -> what a card with no picture says, and its icon:
//                                           loading, token, failed or none
//
// Attaches to window.PageThumbs.
(() => {
  const LIST = new Map(), kept = () => window.UserCalls.shaStore('web-tools-thumbs-2');
  const reg = () => new window.GH({ token: window.TOKEN, repo: 'mehrlander/web-tools-private', ref: 'main' });

  // The page's path with .png for .html, and a `query` folded into the name, so each
  // route into an app has its own shot.
  function pathOf(repo, path, query) {
    const slug = String(query || '').replace(/^\?/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return 'thumbs/' + repo + '/' + String(path).replace(/\.html?$/, '') + (slug ? '@' + slug : '') + '.png';
  }

  // One read of the registry's thumbs/ tree names every shot and its blob sha, and this
  // browser keeps each image under its sha (UserCalls.shaStore), so only a new one is
  // fetched.
  const shas = () => window.GH.once(LIST, 'thumbs', async () => {
    const tree = (await reg().req('git/trees/main:thumbs?recursive=1'))?.tree || [];
    const m = new Map(tree.filter(e => e.type === 'blob').map(e => ['thumbs/' + e.path, e.sha]));
    kept().keep(new Set(m.values())).catch(() => {});   // a store that does not open only costs a fetch
    try { indexedDB.deleteDatabase('web-tools-thumbs'); } catch {}   // the store used until 2026-12-25
    return m;
  });
  async function src(rel) {
    const sha = (await shas()).get(rel);
    if (!sha) return '';
    const hit = (await kept().getMany([sha]).catch(() => null))?.get(sha);
    if (hit) return hit;
    const b = await reg().req('git/blobs/' + sha);
    const url = b?.content ? 'data:image/png;base64,' + b.content.replace(/\s/g, '') : '';
    if (url) kept().putMany([[sha, url]]).catch(() => {});
    return url;
  }

  // A gallery behind x-show never intersects, so a hidden one reads nothing until it is
  // opened.
  function whenShown(el, fn) {
    if (!el || typeof IntersectionObserver === 'undefined') return fn();
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); fn(); } });
    io.observe(el);
  }

  // Why a card has no picture, so a wait or a failure never reads as an absence.
  const FACE = {
    loading: ['ph-circle-notch animate-spin', 'Loading screenshot'],
    token: ['ph-key', 'Screenshots need a token'],
    failed: ['ph-warning-circle', 'Screenshot could not be read'],
    none: ['ph-image-broken', 'No screenshot taken'],
  };

  window.PageThumbs = { pathOf, src, whenShown, FACE };
})();
