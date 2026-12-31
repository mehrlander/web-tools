// A browser that opens one page after another, for a test of what a page records
// of itself (lib/gh-boot.js): each page is a jsdom window running the real
// gh-boot.js, kits/load-timing.js and kits/traffic-log.js on a faked clock, and
// what outlives a page is its storage.
//
//   const b = browser(t, 2);                    two pages, `all` their windows
//   const p = await b.boot(0, { type: 'reload', resources: [...] });
//   await b.time.advance(3000);
//   p.today()                                   what is kept for the day (loadTiming:days)
//   p.leave();                                  the reader goes; { tidy: false }, the tab dies
//
// `gh` is the GitHub the daily file is written to: gh.writes.
import { fakeClock, makeWindow, runLib } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const APP = '/web-tools/app/index.html', STORE = 'loadTiming:days';
export const gh = fakeGH({ files: {}, methods: { load: async () => {} } });

// `app: false` is a page that is not the app; `refuse` a browser that keeps nothing;
// `seen` what the browser says of when the page was in sight before this library ran.
export function browser(t, pages) {
  const all = Array.from({ length: pages }, () => makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io' + APP }));
  const time = fakeClock(t, ...all.map((p) => p.window));
  return { time, all, kept: {}, async boot(i, { type = 'navigate', at = APP, resources = [], nav = {}, refuse = false, app = true, seen = [] } = {}) {
    const { window } = all[i], origin = Date.now(), store = window.localStorage;
    global.window = window;
    window.history.replaceState(null, '', at);
    for (const [k, v] of Object.entries(this.kept)) store.setItem(k, v);
    const entries = { navigation: [{ type, responseStart: 120, responseEnd: 180, ...nav }], resource: resources, 'visibility-state': seen };
    Object.defineProperties(window.performance, { timeOrigin: { value: origin, configurable: true }, now: { value: () => Date.now() - origin }, getEntriesByType: { value: (k) => entries[k] || [] } });
    if (refuse) Object.defineProperty(window, 'localStorage', { value: { getItem: () => null, setItem() { throw new Error('The quota has been exceeded.'); }, removeItem() {} } });
    window.fetch = async () => new Response('{}');
    window.GH = gh.GH; window.gh = new gh.GH({ repo: 'mehrlander/web-tools' }); window.ghAuth = { resolve: () => 'ghp_fixture' };
    delete window.__job;   // makeWindow's stand-in, for gh-boot's own
    runLib(window, 'lib/gh-boot.js', 'lib/kits/load-timing.js', 'lib/kits/traffic-log.js');
    if (app) window.__trafficWhere = () => 'map';
    const keep = () => { this.kept = Object.fromEntries(Object.entries(store)); };
    return { window, today: () => Object.values(JSON.parse(store.getItem(STORE) || '{}')).at(-1),
      leave: ({ tidy = true } = {}) => { if (tidy) window.dispatchEvent(new window.Event('pagehide')); keep(); } };
  } };
}
