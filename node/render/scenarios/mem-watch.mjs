// Memory and CPU over a page's first MEM_SECONDS (default 30): each second,
// the JS heap in use, live DOM nodes (detached included), elements in the
// document, and the CPU the page used since the last sample. A renderer
// crash, a page close and a main-frame navigation print as they happen, so a
// run that stops early says why. With DOM_AT=<s>, the regions holding more
// than 5% of the elements print at that second.
//
// It sets a fixture token and reloads the target first, so the app boots
// signed in; pair it with live data, or it measures an empty store:
//
//   SHOT_LIVE_API=proxy SHOT_SIBLINGS=none MEM_SECONDS=30 node node/render/screenshot.mjs \
//     app/index.html --query 'view=sessions' --width 390 --height 844 --wait 500 --touch \
//     --script node/render/scenarios/mem-watch.mjs
//
// JSHeapUsedSize counts garbage not yet collected, so a high reading can be
// churn rather than retention; a sampling heap profile tells the two apart.
export default async function (page) {
  await page.evaluate(() => { localStorage.ghToken = 'ghp_' + 'x'.repeat(36); });
  const u = new URL(page.url());
  u.searchParams.delete('next');
  if (u.searchParams.get('view') === 'here') u.searchParams.delete('view');
  page.on('crash', () => console.log('MEM page crashed'));
  page.on('close', () => console.log('MEM page closed'));
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log('MEM navigated ' + f.url().slice(0, 100)); });
  await page.goto(u.toString());
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const secs = +(process.env.MEM_SECONDS || 30);
  const domAt = process.env.DOM_AT == null ? -1 : +process.env.DOM_AT;
  let prevTask = 0;
  for (let t = 0; t < secs; t++) {
    const { metrics } = await cdp.send('Performance.getMetrics');
    const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    const x = await page.evaluate(() => ({ el: document.getElementsByTagName('*').length, addr: location.search.slice(0, 60) }));
    console.log(`MEM t=${t}s heap=${(m.JSHeapUsedSize / 1e6).toFixed(0)}MB nodes=${m.Nodes} elements=${x.el} cpu=${(m.TaskDuration - prevTask).toFixed(2)}s ${x.addr}`);
    prevTask = m.TaskDuration;
    if (t === domAt) console.log(await page.evaluate(() => {
      const tot = document.getElementsByTagName('*').length, out = [];
      const label = (e) => e.tagName.toLowerCase() + [...e.attributes]
        .filter((a) => /^(x-show|x-data|x-for|data-)/.test(a.name))
        .map((a) => `[${a.name}=${a.value.slice(0, 60)}]`).join('');
      const walk = (el, d) => {
        for (const c of el.children) {
          const n = c.getElementsByTagName('*').length + 1;
          if (n <= tot * 0.05) continue;
          out.push(`MEM dom ${'  '.repeat(d)}${n} ${c.offsetParent !== null ? 'shown' : 'hidden'} ${label(c)}`);
          if (d < 12) walk(c, d + 1);
        }
      };
      walk(document.body, 0);
      return out.join('\n');
    }));
    await page.waitForTimeout(1000);
  }
}
