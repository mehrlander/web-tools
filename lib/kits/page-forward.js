// A form page opened at its own address goes to the Web Tools app.
//
// Each page PAGES lists loads this file before any other script. Opened directly on
// the published site, it replaces its address with the app address a drop of the
// same link opens (kits/link-route.js, repoPage): the Sessions view for a session
// or a turn that view can name, and otherwise the page as an app view,
// `?app=mehrlander/web-tools:pages/<page>`, its query and fragment whole. The rule
// is written out here since it runs before anything loads;
// node/test/page-forward.test.mjs holds the two to one answer.
//
// The page stays where it is, so the address opens what it always did, when:
//   framed        the app, a toss or a deck already holds it
//   standalone=1  the address says so, in the query or the fragment
//   use=, refs=   it previews other code, which the app frame would not show
//   a look key    a walkthrough's steps are written for this page
//   a Stage key   gz=, stage=, prompts= or mode=, which the app reads as its own
//   no address    a bare page asks for a record, or shows its sample
//   elsewhere     a local server or another host, whose page the app would
//                 replace with the published one
//
// pages/approve.html is not listed: the app's address for it loses the record as
// the page draws, so a reload there would open an empty form.
//
// Attaches to window.PageForward: target(loc) gives the address, or ''.
(() => {
  const HUB = 'mehrlander/web-tools', SITE = 'https://mehrlander.github.io/web-tools/';
  const PAGES = ['branch', 'idea-board', 'image-board', 'inquiry', 'inspection', 'matter',
    'naming-study', 'probe', 'review', 'session', 'session-survey', 'turn', 'user-call', 'walkthrough'];
  const STAYS = ['standalone', 'use', 'refs', 'lib',
    'look', 'show', 'tap', 'walkthrough', 'steps', 'intro', 'say', 'stop',
    'gz', 'stage', 'prompts', 'mode'];
  const PANES = ['calls', 'overview', 'turns', 'views', 'files', 'record'];
  const bare = (p) => p.toString().replace(/%2F/gi, '/').replace(/%3A/gi, ':').replace(/%40/gi, '@');

  // The Sessions view's address for a session or turn page that names a record
  // by its short id and nothing that view has no key for, or ''.
  function sessions(name, q, h) {
    const id = h.get('id') || '', only = (...ks) => [...h.keys()].every(k => ks.includes(k));
    if ([...q].length || !/^[0-9a-f]{8}$/i.test(id)) return '';
    const at = { view: 'sessions', item: id.toLowerCase() };
    if (name === 'session' && only('id', 'branch')) return '?' + bare(new URLSearchParams(at));
    if (name === 'session' && only('id', 'branch', 'pane') && PANES.includes(h.get('pane'))) at.itemtab = h.get('pane');
    else if (name === 'turn' && only('id', 'at') && h.get('at')) Object.assign(at, { itemtab: 'turns', at: h.get('at') });
    else return '';
    return '?' + bare(new URLSearchParams(at));
  }

  function target(loc) {
    const m = String(loc.href || '').match(/^([^?#]*)/)[1];
    const name = m.startsWith(SITE + 'pages/') ? m.slice(SITE.length + 6).replace(/\.html$/, '') : '';
    if (!PAGES.includes(name)) return '';
    const q = new URLSearchParams(loc.search), h = new URLSearchParams(String(loc.hash || '').replace(/^#/, ''));
    const keys = [...q.keys(), ...h.keys()];
    if (![...q.values(), ...h.values()].some(Boolean) || keys.some(k => STAYS.includes(k))) return '';
    // A session's user call has its own address in the app: the page's own script.
    if (name === 'session' && keys.some(k => k === 'call' || k === 'user-call')) return '';
    const own = sessions(name, q, h);
    if (own) return SITE + 'app/' + own;
    const sub = [String(loc.search || '').replace(/^\?/, ''), String(loc.hash || '').replace(/^#/, '')].filter(Boolean).join('&');
    return SITE + 'app/?app=' + HUB + ':pages/' + name + '.html#' + sub;
  }

  window.PageForward = { PAGES, STAYS, target };
  let framed = true;
  try { framed = window.self !== window.top; } catch (e) {}
  const to = framed ? '' : target(window.location);
  if (to) window.location.replace(to);
})();
