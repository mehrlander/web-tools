// own-version.js: the one gate for a version of the code that a link chooses.
//
// A page on this site can read the reader's GitHub token, and a link can say
// which version of the code the page runs: ?use=, ?lib=, refs=, a toss address.
// The repository is public, so GitHub serves under its name what strangers
// wrote too: a pull request's files at refs/pull/<n>/head, and a commit that
// only their copy of the repository holds, to a reader who has its id. Every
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

// A commit's id, whole or cut short, or git's name-g<id>.
const COMMIT = /^[0-9a-f]{4,40}$|-g[0-9a-f]{4,}$/i;
const KEPT = 'wt:ownVersions';
const stored = (key) => { try { return localStorage.getItem(key) || ''; } catch { return ''; } };
const kept = () => { try { return JSON.parse(stored(KEPT)) || {}; } catch { return {}; } };

// Whether a commit is the repository's own: on main, on a branch the link
// names beside it, or in an open or merged pull request from one of the repository's own
// branches to another. The first yes is enough and is kept on the device for
// good, since a commit never changes. A no is asked again next time, as a
// commit can still be merged.
async function known(repo, ref, branches, token) {
  const key = `${repo}@${ref}`.toLowerCase();
  if (kept()[key]) return;
  const quit = new AbortController(), late = setTimeout(() => quit.abort(), 20000);
  const read = async (path, auth = token) => {
    const url = `https://api.github.com/repos/${repo}/${path}`;
    const row = { url, method: 'GET', t: Date.now(), ms: 0, status: 0, error: null, caller: 'lib/own-version.js' };
    if (!window.__trafficWrapped) (window.__preTraffic ||= []).push(row);   // filed by gh-boot.js
    const res = await fetch(url, { signal: quit.signal, headers: auth ? { Authorization: 'Bearer ' + auth } : {} });
    Object.assign(row, { ms: Date.now() - row.t, status: res.status });
    // A spent token, or one not let in here: a public repository answers without it.
    if (auth && (res.status === 401 || res.status === 403)) {
      const open = await read(path, '');
      if (open) return open;
    }
    if (res.status === 404 || res.status === 422) return null;
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  };
  const on = async (base) => (await read(`compare/${encodeURIComponent(base)}...${ref}?per_page=1`))?.ahead_by === 0;
  // Both ends: a stranger's copy can merge a branch of ours by a pull request of its own.
  const pulled = async () => (await read(`commits/${ref}/pulls`) || [])
    .some(p => [p.head, p.base].every(end => end?.repo?.full_name?.toLowerCase() === repo.toLowerCase()));
  const asks = [pulled(), ...['main', ...branches].map(on)];
  try {
    await Promise.any(asks.map(async ask => { if (!await ask) throw null; }));
  } catch ({ errors }) {
    const lost = errors.find(Boolean);
    throw Object.assign(new Error(`This link asks for commit ${ref} of ${repo}. ` + (lost
      ? `GitHub could not be asked whether that is the repository's own (${lost.message}), so it does not get to use your saved GitHub token. Reload to ask again.`
      : 'It is not on main, nor in an open or merged pull request from one of the repository\'s own branches. Anyone may have written it, so it does not get to use your saved GitHub token.')),
    { commit: true });
  } finally { clearTimeout(late); quit.abort(); }
  try { localStorage.setItem(KEPT, JSON.stringify({ ...kept(), [key]: 1 })); } catch {}
}

// Resolves when every version this page's address asks for, and each of `more`,
// is one of the repository's own; rejects with the reason, in words for the
// reader, marked `commit` where the version is a commit nobody vouched for.
// more: [[repository, ref, branch label]]. A name is judged by its spelling. A
// commit is asked about only where a token is saved, as there is nothing to
// take without one, or `always`, where the version does harm by itself.
export async function own(more = [], { always } = {}) {
  const versions = [...asked(), ...more], saved = stored('ghToken'), token = saved.includes('🎟') ? '' : saved.trim();
  for (const [repo, ...names] of versions) for (const name of names) {
    if (name && NO_NAME.test(name)) throw new Error(`This link asks for version "${name}" of ${repo}, and was not opened. `
      + 'It names no branch, tag or commit there. A pull request can hold anyone\'s code, which would run with your saved GitHub token.');
  }
  if (!token && !always) return;
  const commits = new Map();   // each asked about once, with every branch named beside it
  for (const [repo, ref, branch] of versions) if (COMMIT.test(ref || '')) {
    const names = commits.get(repo + '@' + ref) || new Set();
    if (branch && branch !== 'main' && !COMMIT.test(branch)) names.add(branch);
    commits.set(repo + '@' + ref, names);
  }
  await Promise.all([...commits].map(([at, names]) => known(...at.split('@'), names, token)));
}

// A pre-build at `ref`, for a page's ?use=. raw answers with a type a module
// import refuses, so its text is imported as a blob. A branch moves, so it is
// read past the cache. The page says what is thrown here.
export async function runAt(ref, file) {
  const [res] = await Promise.all([
    fetch(`https://raw.githubusercontent.com/${HUB}/${ref}/${file}`, { cache: 'no-store' }),
    own([[HUB, ref]]),
  ]);
  if (!res.ok) throw new Error(`?use=${ref}: could not fetch the bundle (HTTP ${res.status})`);
  const url = URL.createObjectURL(new Blob([await res.text()], { type: 'text/javascript' }));
  try { await import(url); } finally { URL.revokeObjectURL(url); }
}
