// Seeds the app's visit log and opens the fab's Visited floor page, so a shot
// shows its rows: a route, a file, a toss and a pasted document (counted, not
// linked).
//
//   npm run shot -- app/index.html --script node/render/scenarios/fab-visited.mjs
export default async (page) => {
  await page.evaluate(() => {
    localStorage.setItem('visits', JSON.stringify([
      { key: 'route|map||||views|', kind: 'route', view: 'map', tab: 'views', seen: 3 },
      { key: 'route|search|mehrlander/home|||CLAUDE.md', kind: 'route', view: 'search', repo: 'mehrlander/home', sfile: 'CLAUDE.md', seen: 1 },
      { key: 'toss|gh|mehrlander/web-tools@:pages/index.html', kind: 'toss', repo: 'mehrlander/web-tools', path: 'pages/index.html', seen: 2 },
      { key: 'payload|/web-tools/pages/toss-render.html|gz', kind: 'payload', path: '/web-tools/pages/toss-render.html', mode: 'gz', bytes: 4200, seen: 1 },
    ]));
    const el = [...document.querySelectorAll('[x-data]')].find(e => (e.getAttribute('x-data') || '').startsWith('fab'));
    window.Alpine.$data(el).openFloor('visited');
  });
  await page.waitForTimeout(1500);
};
