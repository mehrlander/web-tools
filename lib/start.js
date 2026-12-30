// start.js: the start of a page that takes the whole library in one file.
//
//   <link rel="modulepreload" href="../lib/start.js">
//   <script>(q => q.has('use') || q.has('refs') || document.write('<link rel="modulepreload" href="../dist/web-tools.js">'))(new URLSearchParams(location.search))</script>
//   <script type="module" onerror="document.documentElement.prepend('This page could not start: …')">
//     import { start } from '../lib/start.js';
//     await start(['kits/guide-render.js', 'kits/chat-render.js']);
//   </script>
//
// The first two lines go ahead of the head's stylesheets. They fetch this file,
// and main's library where the link asks for no other version, while the page is
// still being read. The onerror is for the one failure this file cannot say: its
// own. node/test/page-starts.test.mjs holds each page to them.
//
// The list is the files of lib/ the page needs itself, run in that order once
// the library is in; one the library has loaded already costs nothing. The
// library starts Alpine as it comes in, so a component's init() runs before the
// list has, and awaits window.__depsReady first (docs/loader.md).
//
// A module served from GitHub Pages, so it is always main's: a page at another
// version calls this one, and what start() takes can grow but not change.

const HUB = 'mehrlander/web-tools';

// The version a link asks for, in the order lib/entry.js reads it: a renderer's
// own choice, refs=, use=. main is the library beside this file.
const asked = () => {
  const q = new URLSearchParams(location.search);
  return window.__lib || q.getAll('refs').filter(v => v.startsWith(HUB + '@') && !v.includes(':')).pop()?.slice(HUB.length + 1)
    || q.get('use') || 'main';
};

export async function start(files = []) {
  let open;
  window.__depsReady = new Promise(done => { open = done; });
  const ref = asked();
  try {
    if (ref === 'main') await import('../dist/web-tools.js');
    else await import('./own-version.js').then(m => m.runAt(ref, 'dist/web-tools.js'));
  } catch (e) {
    // Until the library is in, nothing else can say so, and a page hidden until
    // Alpine starts would stay blank.
    const { body } = document;
    body.removeAttribute('x-cloak');
    body.innerHTML = '<div role="alert" class="mx-4 my-8 max-w-xl rounded-box border border-base-300 bg-base-100 p-4 text-base wrap-anywhere sm:mx-auto">'
      + '<p></p><button class="btn btn-sm mt-3" onclick="location.reload()">Reload</button></div>';
    body.querySelector('p').textContent = 'This page could not start: ' + (e?.message || e);
    throw e;
  }
  // The rest of the library, its second file (node/build/build-lib.mjs), once the page
  // says it shows its content, or in three seconds. A file asked for sooner fetches it.
  const rest = () => { window.removeEventListener?.('web-tools:content', rest); clearTimeout(late); window.GH?.rest?.(); };
  const late = setTimeout(rest, 3000);
  window.addEventListener?.('web-tools:content', rest);
  // A file that does not come is said by the library (lib/gh-auth.js), over a
  // page that goes on without it.
  try { for (const file of files) await gh.load(file); } finally { open(); }
}
