// dated-store: the files of a store laid out as <dir>/YYYY/MM/<name>.json, by
// one call however many months it has (window.DatedStore).
//
//   await DatedStore.files(gh, 'sessions/usage')   -> [{ name, path, size, sha }]
//
// `name` is the file's own, without its folder and its .json, and the order is
// GitHub's, oldest month first. A folder listing would be one call for each
// year and month, and stops at 1,000 names without saying so.
(() => {
  async function files(gh, dir) {
    const t = await gh.req('git/trees/' + encodeURIComponent(gh.ref || 'main') + ':' + dir + '?recursive=1');
    if (t.truncated) throw new Error('GitHub cut the list of ' + dir + ' short');
    return t.tree.filter((e) => e.type === 'blob' && /^\d{4}\/\d{2}\/[^/]+\.json$/.test(e.path))
      .map((e) => ({ name: e.path.slice(8, -5), path: dir + '/' + e.path, size: e.size || 0, sha: e.sha }));
  }
  window.DatedStore = { files };
})();
