// own-version.js: the one gate for a version of the code that a link chooses.
//
// A page on this site can read the reader's GitHub token, and a link can say
// which version of the code the page runs: ?use=, ?lib=, refs=, a toss address.
// The repository is public, so GitHub serves under its name what strangers
// wrote too, a pull request's files at refs/pull/<n>/head among them. Every
// reader of a version hands what it was asked for to own() and runs none of it
// until own() resolves: lib/entry.js, lib/gh-api.js, app/index.html, the pages
// on a pre-build (runAt), and the pages that take a ref of their own.
// node/test/refs-select.test.mjs holds each of them to it.
//
// A module served from GitHub Pages, so it is always main's: no link picks it.

export const HUB = 'mehrlander/web-tools';

// No branch or tag has such a name. Git allows none of these signs but '%', '#'
// and '{'; a browser drops a tab from an address and reads '\' as '/', '%2e' as
// '.' and './' as nothing, so each could spell a pull request, or climb with
// '..' to another account's repository.
const NO_NAME = /[%\\~^:?*[{#\s]|\.\.|(^|\/)(\.|\/|pull\/)/i;

// What a query asks for, as [repository, ref]: this page's own unless one is
// given. Every use of a repeated key counts, since a renderer passes on the last
// and a page reads the first.
const asked = (search = location.search) => {
  const q = new URLSearchParams(search);
  return [...['use', 'lib'].flatMap(k => q.getAll(k)).map(ref => [HUB, ref]),
    ...q.getAll('refs').map(v => (v.match(/^([^@]+)@([^:]+)/) || []).slice(1))];
};

// What a toss address asks for. Where the page it opens is itself a renderer,
// the address inside it counts too, since a renderer at an older version would
// open that one without asking.
export function inAddress(addr) {
  const [, repo, pin, path, query, frag] = String(addr || '').match(/^([\w.-]+\/[\w.-]+?)(?:@([^:]+))?:([^?#]*)\??([^#]*)#?([\s\S]*)$/) || [];
  if (!repo) return [];
  // The renderer toss-render replaced, gone from main and still in old branches
  // and commits: it draws a page of any account with this site's storage.
  if (path === 'pages/render.html') throw new Error('This link opens pages/render.html, a page Toss Render replaced, and was not opened. '
    + 'It draws a page from any account, which would run with your saved GitHub token.');
  const [, branch, sha] = (pin || '').match(/^(.+)@([0-9a-f]{7,40})$/) || [];
  const inner = /(^|\/)toss-[\w-]+\.html$/.test(path)
    ? [...new URLSearchParams(query).getAll('gh'), (frag.match(/(?:^|&)gh=([\s\S]*)/) || [])[1]] : [];
  return [[repo, sha || pin, branch], ...(query ? asked(query) : []), ...inner.flatMap(v => {
    try { v = decodeURIComponent(v || ''); } catch {}
    return inAddress(v);
  })];
}

// Resolves when every version this page's address asks for, and each of `more`,
// is one the repository can hold; rejects with the reason, in words for the
// reader. more: [[repository, ref, branch label]].
export async function own(more = []) {
  for (const [repo, ...names] of [...asked(), ...more]) for (const name of names) {
    if (name && NO_NAME.test(name)) throw new Error(`This link asks for version "${name}" of ${repo}, and was not opened. `
      + 'It names no branch, tag or commit there. A pull request can hold anyone\'s code, which would run with your saved GitHub token.');
  }
}

// A page that cannot start says why, in place of a blank screen.
export function stop(e) {
  const body = !window.ghAuth && document.body;
  if (body) { body.removeAttribute('x-cloak'); body.replaceChildren(e.message); }
  throw e;
}

// A pre-build at `ref`, for a page's ?use=. raw answers with a type a module
// import refuses, so its text is imported as a blob. A branch moves, so it is
// read past the cache.
export async function runAt(ref, file) {
  try {
    const [res] = await Promise.all([
      fetch(`https://raw.githubusercontent.com/${HUB}/${ref}/${file}`, { cache: 'no-store' }),
      own([[HUB, ref]]),
    ]);
    if (!res.ok) throw new Error(`?use=${ref}: could not fetch the bundle (HTTP ${res.status})`);
    const url = URL.createObjectURL(new Blob([await res.text()], { type: 'text/javascript' }));
    try { await import(url); } finally { URL.revokeObjectURL(url); }
  } catch (e) { stop(e); }
}
