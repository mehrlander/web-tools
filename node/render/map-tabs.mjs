#!/usr/bin/env node
// What every Map tab shows, headless, so two versions of the Map can be compared.
//
//   node node/render/map-tabs.mjs --out <dir> [--tabs a,b] [--width 1280]
//       [--clicks 0] [--shots] [--host docs] [--workers 4] [--code <dir>]
//   node node/render/map-tabs.mjs --compare <dir A> <dir B>
//
// The page is served from the working tree, and every outside read resolves
// through cdn.mjs, from the working tree and the sibling checkouts; a read it
// has no rule for is answered 404, so a run makes no live call. The date is
// fixed and Math.random seeded, so two runs over the same data agree. Once a
// tab's reads are in and its pane is quiet the run records:
//   - the visible tab's markup, normalized (class order, generated ids), and
//     its text;
//   - with --clicks <n>, the pane's text after a click on each of its first n
//     visible controls in turn, with the tab reopened when a click left it;
//   - with --shots, a screenshot of the pane.
// One <tab>.json per tab, and run.json with page errors, console errors and the
// element count of the Map. --compare prints a line per
// tab that differs and exits 1 when any does, or 2 when there is nothing to
// compare. It reads all a tab's record holds: where it landed, an open box, the
// text, the markup and the clicks.
// --code serves the app from another checkout, so two versions of the code can
// be compared over one set of data.
// --host docs opens the Docs view's sections, which the same component draws.
import { mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : args[i + 1]; };

if (args.includes('--compare')) {
  const i = args.indexOf('--compare'), [a, b] = args.slice(i + 1, i + 3);
  const read = (d, f) => existsSync(path.join(d, f)) ? JSON.parse(readFileSync(path.join(d, f), 'utf8')) : null;
  const tabs = [...new Set([...readdirSync(a), ...readdirSync(b)])].filter(f => f.endsWith('.json') && f !== 'run.json').sort();
  const first = (x, y) => { x = String(x ?? ''); y = String(y ?? ''); let n = 0; while (n < x.length && x[n] === y[n]) n++; const s = Math.max(0, n - 60); return `\n      A: ${JSON.stringify(x.slice(s, n + 120))}\n      B: ${JSON.stringify(y.slice(s, n + 120))}`; };
  if (!tabs.length) { console.error('nothing to compare in ' + a + ' and ' + b); process.exit(2); }
  let bad = 0;
  for (const f of tabs) {
    const x = read(a, f), y = read(b, f), out = [];
    if (!x || !y) out.push(x ? 'missing from B' : 'missing from A');
    else {
      if (x.at !== y.at) out.push('address' + first(x.at, y.at));
      if (x.float !== y.float) out.push('open box' + first(x.float, y.float));
      if (x.text !== y.text) out.push('text' + first(x.text, y.text));
      else if (x.html !== y.html) out.push('markup' + first(x.html, y.html));
      const n = Math.max(x.clicks.length, y.clicks.length);
      for (let k = 0; k < n; k++) if (JSON.stringify(x.clicks[k]) !== JSON.stringify(y.clicks[k])) {
        out.push(`click ${k} (${x.clicks[k]?.on || y.clicks[k]?.on})` + first(x.clicks[k]?.text, y.clicks[k]?.text)); break; }
    }
    if (out.length) { bad++; console.log(f.replace('.json', '') + ': ' + out.join('\n    ')); }
  }
  const ra = read(a, 'run.json'), rb = read(b, 'run.json');
  const fresh = (rb?.errors || []).filter(e => !(ra?.errors || []).includes(e));
  if (fresh.length) { bad++; console.log('new errors in B:\n  ' + fresh.slice(0, 20).join('\n  ')); }
  console.log(`${tabs.length} tabs compared, ${tabs.length - bad} alike, ${bad} differ. Elements in the Map after every tab: A ${ra?.elements}, B ${rb?.elements}; on arrival: A ${ra?.arrival}, B ${rb?.arrival}.`);
  process.exit(bad ? 1 : 0);
}

const { launch } = await import('./chromium.mjs');
const { serveRepo } = await import('./net-harness.mjs');
const { resolveCdn } = await import('./cdn.mjs');
const { repoRoot } = await import('../repo-root.mjs');
const out = opt('out', ''); if (!out) { console.error('--out <dir> is required'); process.exit(2); }
mkdirSync(out, { recursive: true });
const width = +opt('width', 1280), clicks = +opt('clicks', 0), host = opt('host', 'map');

const { origin, close } = await serveRepo(path.resolve(opt('code', repoRoot)));
const browser = await launch({ args: ['--no-sandbox'] });
// The Docs view draws MAP_STRIP.DOCS; the Map draws every other row of the registry.
const docsKeys = [...(/DOCS: \[([\s\S]*?)\n    \]/.exec(readFileSync(path.join(repoRoot, 'lib/alpineComponents/map.js'), 'utf8'))?.[1] || '').matchAll(/k: '([a-z-]+)'/g)].map(m => m[1]);
const all = host === 'docs' ? docsKeys : readFileSync(path.join(repoRoot, 'docs/map-tabs.csv'), 'utf8').split('\n').slice(1).map(l => /^([a-z-]+),/.exec(l)?.[1]).filter(k => k && !docsKeys.includes(k));
const every = (opt('tabs', '') || all.join(',')).split(',').filter(Boolean);
const errors = new Set(), noisy = [], t0 = performance.now(); let arrival = 0, elements = 0;
async function run(tabs) {
const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
const page = await ctx.newPage();
const say = s => errors.add(String(s).replace(/https?:\/\/127[^\s)]*/g, '<origin>').slice(0, 300));
page.on('pageerror', e => say('page: ' + e.message));
page.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && /Alpine/.test(m.text()))) if (!/Failed to load resource/.test(m.text())) say(m.type() + ': ' + m.text()); });
const flying = new Set();
await page.route('**/*', async route => {
  const url = route.request().url();
  if (url.startsWith(origin)) return route.continue();
  if (route.request().method() !== 'GET') return route.fulfill({ status: 409, contentType: 'application/json', body: '{}' });
  const r = resolveCdn(url, repoRoot, null, route.request().headers());
  if (r.kind === 'continue') return route.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not Found"}' });
  if (r.kind === 'empty') return route.fulfill({ status: 200, contentType: r.contentType, body: '' });
  return route.fulfill({ status: r.status || 200, contentType: r.contentType, body: r.body });
});
page.on('request', r => flying.add(r)); for (const e of ['requestfinished', 'requestfailed']) page.on(e, r => flying.delete(r));
await page.addInitScript(() => {
  // The date alone is fixed. Playwright's own clock also takes over frames, and
  // Alpine's x-show then runs a show after the hide that followed it.
  const at = Date.parse('2026-12-24T03:00:00Z'), Real = Date;
  window.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } };
  let s = 7; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  try { localStorage.setItem('ghToken', 'ghp_fixture'); } catch {}
});

const PANE = host === 'docs' ? '[data-pane="docs"]' : '[data-pane="map"]';
// Quiet: no request in flight, no load job running, and no change in the pane
// over `ticks` turns of the page's own timer in a row. Counted in the page, so
// a busy main thread stretches the wait and cannot pass for quiet.
const quiet = async (ticks = 10, cap = clicks ? 12000 : 15000) => {
  const t0 = performance.now(); let still = 0;
  while (performance.now() - t0 < cap) {
    const n = await page.evaluate(([p, ticks]) => new Promise(done => {
      const e = document.querySelector(p); if (!e) return done(false);
      let changed = 0, left = ticks; const o = new MutationObserver(r => { changed += r.length; });
      o.observe(e, { subtree: true, childList: true, attributes: true, characterData: true });
      const tick = () => {
        const busy = (window.__jobs || []).some(j => j.state === 'running' && /^(Map|Context)/.test(j.name));
        // A line that says a read is under way is not the tab's settled state.
        const reading = [...e.querySelectorAll('p, div, span')].some(n => !n.children.length && /^(Reading|Loading) ?[^.]{0,60}…$/.test(n.textContent.trim()) && n.checkVisibility());
        const spinning = [...e.querySelectorAll('section .loading')].some(n => n.checkVisibility());
        if (changed || busy || reading || spinning) { o.disconnect(); return done(false); }
        if (--left) return requestAnimationFrame(() => setTimeout(tick, 40));
        o.disconnect(); done(true);
      };
      requestAnimationFrame(() => setTimeout(tick, 40));
    }), [PANE, ticks]);
    if (n && !flying.size) { if (++still > 1) return true; } else { still = 0; if (!n) await page.waitForTimeout(30); }
  }
  return false;
};
const count = () => page.evaluate(p => document.querySelector(p + ' [data-map-layout]')?.getElementsByTagName('*').length || 0, PANE);
// Without --clicks one load serves every tab, opened as the strip opens it.
// With clicks each tab gets a load of its own, so nothing a click did elsewhere
// is in it.
const mounted = t => page.waitForFunction(([p, t]) => { const r = document.querySelector(p + ' [data-map-layout]'); return r && window.Alpine?.$data(r).mapTab === t; }, [PANE, t], { timeout: 45000 }).then(() => true, () => false);
let loaded = false;
const open = async (t) => {
  if (!loaded || clicks) {
    flying.clear();
    await page.goto(origin + '/app/index.html?view=' + (host === 'docs' ? 'docs' : 'map') + '&tab=' + t, { waitUntil: 'load', timeout: 60000 });
    loaded = true;
  } else await page.evaluate(([t, h]) => { const a = window.__app; h === 'docs' ? a.goDocs(t) : a.goMap(t); }, [t, host]);
  return (await mounted(t)) && quiet();
};
const at = () => page.evaluate(h => { const a = window.__app; return a.view + ':' + (h === 'docs' ? a.docsTab : a.mapTab); }, host);
// The visible part of the pane, as normalized markup and as text.
const read = () => page.evaluate(p => {
  const pane = document.querySelector(p); const vis = e => e.checkVisibility ? e.checkVisibility() : !!e.offsetParent;
  const root = pane.querySelector('[data-map-layout]');
  const secs = [...root.querySelectorAll('section')].filter(s => vis(s) && !s.parentElement.closest('section'));
  const clean = n => {
    if (n.nodeType === 3) return n.nodeValue.replace(/\s+/g, ' ');
    if (n.nodeType !== 1 || n.tagName === 'TEMPLATE' || n.tagName === 'SCRIPT') return '';
    if (n.style && n.style.display === 'none') return '';
    if (n.namespaceURI === 'http://www.w3.org/1999/xhtml' && n.getAttribute('style') === '') n.removeAttribute('style');
    const at = [...n.attributes].filter(a => !/^(x-|@|:|_x)/.test(a.name)).map(a => {
      let v = a.value; if (a.name === 'class') v = v.split(/\s+/).filter(Boolean).sort().join(' ');
      return a.name + '=' + v.replace(/blob:[^\s"]*/g, 'blob:#').replace(/127\.0\.0\.1:\d+/g, '<origin>').replace(/\b(id|aria|tip|el|swiper)-?[a-z0-9]{5,}\b/gi, '$1#'); }).sort().join('|');
    return '<' + n.tagName.toLowerCase() + ' ' + at + '>' + [...n.childNodes].map(clean).join('') + '</>';
  };
  // innerText leaves out the rows the browser has not laid out yet (content-visibility), so the words are read node by node.
  const said = n => {
    if (n.nodeType === 3) return n.nodeValue.replace(/\s+/g, ' ');
    if (n.nodeType !== 1 || /^(TEMPLATE|SCRIPT|STYLE)$/.test(n.tagName)) return '';
    const d = getComputedStyle(n).display;
    return d === 'none' ? '' : [...n.childNodes].map(said).join('') + (/^inline|contents/.test(d) ? ' ' : '\n');
  };
  const float = [...document.querySelectorAll('dialog[open], [popover]:popover-open')].filter(vis);
  const ago = t => t.replace(/^\d+%$/gm, '#%').replace(/\b\d+[sm] ago/g, '# ago');
  return { html: secs.map(clean).join('\n').replace(/\s+/g, ' ').replace(/\b\d+[sm] ago/g, '# ago'), text: ago(secs.map(said).join('\n').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n')),
           float: float.map(f => f.innerText.replace(/\s+/g, ' ').slice(0, 400)).join('|') };
}, PANE);

for (const t of tabs) {
  if (!(await open(t))) noisy.push(t);
  arrival ||= await count();
  const rec = { tab: t, at: await at(), ...(await read()), clicks: [] };
  if (args.includes('--shots')) await page.locator(PANE).screenshot({ path: path.join(out, t + '.png') }).catch(() => {});
  for (let k = 0; k < clicks; k++) {
    const on = await page.evaluate(([p, k]) => {
      const vis = e => e.checkVisibility() && e.getBoundingClientRect().width > 0;
      const root = document.querySelector(p + ' [data-map-layout]');
      const secs = [...root.querySelectorAll('section')].filter(s => vis(s) && !s.parentElement.closest('section'));
      const els = secs.flatMap(s => [...s.querySelectorAll('button, summary, [role=button], [data-row], select, input[type=checkbox]')]).filter(vis);
      const step = Math.max(1, Math.floor(els.length / 40)); const e = els[k * step]; if (!e) return null;
      const name = (e.getAttribute('aria-label') || e.innerText || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 60);
      e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); return name;
    }, [PANE, k]);
    if (on == null) break;
    await quiet(6, 5000);
    const r = await read(); const where = await at();
    rec.clicks.push(where === rec.at ? { on, text: r.text.slice(0, 20000), float: r.float } : { on, at: where });
    await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    if (where !== rec.at) await open(t);
  }
  writeFileSync(path.join(out, t + '.json'), JSON.stringify(rec, null, 1));
}
elements += await count().catch(() => 0);
}
const workers = Math.max(1, Math.min(+opt('workers', 4), every.length));
await Promise.all(Array.from({ length: workers }, (_, w) => run(every.filter((_, i) => i % workers === w))));
writeFileSync(path.join(out, 'run.json'), JSON.stringify({ width, host, arrival, elements, errors: [...errors], noisy, seconds: Math.round((performance.now() - t0) / 1000) }, null, 1));
console.log(`${every.length} tabs in ${Math.round((performance.now() - t0) / 1000)} s, ${errors.size} distinct errors, never quiet: ${noisy.join(' ') || 'none'}`);
await browser.close(); await close();
