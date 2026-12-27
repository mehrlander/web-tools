#!/usr/bin/env node
// What every surface of the launcher shows, headless, so two versions of its
// code can be compared: the floor panel's tabs and tools, the sidebar's tabs
// and menus, the ring, the link drop, the token card, the arrow pad, the tuck,
// a walkthrough's dock and the notes.
//
//   node node/render/fab-surfaces.mjs --out <dir> [--page app|loader|toss]
//       [--width 1280] [--clicks 0] [--workers 3] [--only a,b] [--code <dir>]
//       [--data <dir>] [--shots] [--verbose]
//   node node/render/fab-surfaces.mjs --compare <dir A> <dir B>
//
// Each surface (SURFACES, below) gets a load of its own and is reached as a
// reader reaches it, by a tap or a press where the launcher offers one. Once
// the launcher is quiet the run records its visible markup, normalized (class
// order, generated ids), its text, the state a surface leaves, the GitHub reads
// since the page loaded (the rate limit's apart, which a timer asks for), and, with --clicks <n>, the text after a click on each of the
// surface's first n visible controls in turn, its tabs apart, with the surface
// opened again when a click left the page. One <surface>.json each, and run.json with page
// and console errors and the launcher's element count before the first open.
// --compare prints a line per surface that differs and exits 1 when any does, or
// when one failed in both runs, and 2 when the folders hold nothing to compare.
//
// The page keeps its published address, https://mehrlander.github.io/web-tools/,
// so the launcher knows which repository and file it stands on. No request
// reaches the network: the page and lib/ come from the working tree (--code,
// another checkout), every other read resolves through cdn.mjs from --data and
// the sibling checkouts, or from FIXTURE below, which holds what no checkout
// does: open and merged pull requests, branches and compares. A read neither
// has is answered 404. Date stands still and Math.random is seeded. The page's timers
// stay its own: Playwright's fixed clock replaces them with ones that can fire
// out of order, and a show and a hide asked for in that order then end hidden.
// --page app is the app, on its pre-build; loader is a page that loads fab.js
// through lib/gh-boot.js, one read a file; toss is pages/toss-render.html over a
// demo page, where the launcher describes the framed page.
import { mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : args[i + 1]; };

if (args.includes('--compare')) {
  const i = args.indexOf('--compare'), [a, b] = args.slice(i + 1, i + 3);
  const read = (d, f) => existsSync(path.join(d, f)) ? JSON.parse(readFileSync(path.join(d, f), 'utf8')) : null;
  // The class primer (fab.js, _primeClasses) is a hidden list of the classes in the markup so far.
  const shown = h => String(h ?? '').replace(/<span [^>]*data-fab-class-primer[^>]*><\/>/g, '');
  const names = [...new Set([...readdirSync(a), ...readdirSync(b)])].filter(f => f.endsWith('.json') && f !== 'run.json').sort();
  const first = (x, y) => { x = String(x ?? ''); y = String(y ?? ''); let n = 0; while (n < x.length && x[n] === y[n]) n++; const s = Math.max(0, n - 80); return `\n      A: ${JSON.stringify(x.slice(s, n + 140))}\n      B: ${JSON.stringify(y.slice(s, n + 140))}`; };
  if (!names.length) { console.error('nothing to compare in ' + a + ' and ' + b); process.exit(2); }
  let bad = 0; const lost = [];
  for (const f of names) {
    const x = read(a, f), y = read(b, f), out = [];
    if (!x || !y) out.push(x ? 'missing from B' : 'missing from A');
    else if (x.failed && y.failed) { lost.push(f.replace('.json', '')); continue; }
    else {
      if (x.at !== y.at) out.push('address' + first(x.at, y.at));
      if (x.text !== y.text) out.push('text' + first(x.text, y.text));
      else if (shown(x.html) !== shown(y.html)) out.push('markup' + first(shown(x.html), shown(y.html)));
      const [sx, sy] = [x.state, y.state].map(s => JSON.stringify(s)); if (sx !== sy) out.push('state' + first(sx, sy));
      const [rx, ry] = [x.reads, y.reads].map(r => r.join('\n')); if (rx !== ry) out.push('reads' + first(rx, ry));
      const n = Math.max(x.clicks.length, y.clicks.length);
      for (let k = 0; k < n; k++) if (JSON.stringify(x.clicks[k]) !== JSON.stringify(y.clicks[k])) {
        out.push(`click ${k} (${x.clicks[k]?.on || y.clicks[k]?.on})` + first(JSON.stringify(x.clicks[k]), JSON.stringify(y.clicks[k]))); break; }
    }
    if (out.length) { bad++; console.log(f.replace('.json', '') + ': ' + out.join('\n    ')); }
  }
  const ra = read(a, 'run.json'), rb = read(b, 'run.json');
  const fresh = (rb?.errors || []).filter(e => !(ra?.errors || []).includes(e));
  if (fresh.length) { bad++; console.log('new errors in B:\n  ' + fresh.slice(0, 20).join('\n  ')); }
  console.log(`${names.length - lost.length} surfaces compared, ${names.length - lost.length - bad} alike, ${bad} differ${lost.length ? `, ${lost.length} failed in both runs and not compared: ${lost.join(' ')}` : ''}. Elements before the first open: A ${ra?.closed}, B ${rb?.closed}. Never quiet: A ${ra?.noisy.join(' ') || 'none'}; B ${rb?.noisy.join(' ') || 'none'}.`);
  process.exit(bad || lost.length ? 1 : 0);
}

const { launch } = await import('./chromium.mjs');
const { resolveCdn } = await import('./cdn.mjs');
const { repoRoot } = await import('../repo-root.mjs');
const out = opt('out', ''); if (!out) { console.error('--out <dir> is required'); process.exit(2); }
mkdirSync(out, { recursive: true });
const code = path.resolve(opt('code', repoRoot)), data = path.resolve(opt('data', repoRoot));
const width = +opt('width', 1280), clicks = +opt('clicks', 0), kind = opt('page', 'app'), phone = width < 640;
const PAGES = {
  app: 'app/index.html?view=files',
  loader: 'pages/demos/vanilla-bundle-demo.html',
  toss: 'pages/toss-render.html#gh=mehrlander/web-tools@main:pages/demos/mention-demo.html',
};
if (!PAGES[kind]) { console.error('--page is one of ' + Object.keys(PAGES).join(', ')); process.exit(2); }

// ── What no checkout holds ──────────────────────────────────────────────────
const FILE = kind === 'app' ? 'app/index.html' : PAGES[kind].replace(/^.*:/, '');
const pr = (number, head, title, days, o = {}) => ({
  number, title, state: o.merged ? 'closed' : 'open', draft: !!o.draft, html_url: `https://github.com/mehrlander/web-tools/pull/${number}`,
  user: { login: 'mehrlander' }, body: `**Summary.** ${title}, in one line.\n\n## The guide\n\nSee \`${FILE}\` and [the docs](https://github.com/mehrlander/web-tools/blob/main/docs/fab.md).\n\n- one\n- two`,
  created_at: `2026-12-${10 - days}T10:00:00Z`, updated_at: `2026-12-${22 - days}T10:00:00Z`, merged_at: o.merged ? `2026-12-${22 - days}T10:00:00Z` : null, closed_at: o.merged ? `2026-12-${22 - days}T10:00:00Z` : null,
  head: { ref: head, sha: String(number).padEnd(40, 'a'), repo: { full_name: 'mehrlander/web-tools' } }, base: { ref: 'main', sha: 'b'.repeat(40), repo: { full_name: 'mehrlander/web-tools' } },
});
const PRS = [pr(9103, 'claude/fixture-one', 'Fixture one', 1), pr(9102, 'claude/fixture-two', 'Fixture two', 2, { draft: true }), pr(9101, 'claude/fixture-old', 'Fixture merged', 4, { merged: true })];
const FIXTURE = (u, method, body) => {
  const p = u.pathname, q = u.searchParams; let m;
  if (u.host !== 'api.github.com') return null;
  if (/^\/repos\/mehrlander\/web-tools\/branches$/.test(p)) return ['main', ...PRS.map(x => x.head.ref)].map((name, i) => ({ name, commit: { sha: (i ? PRS[i - 1].head.sha : 'b'.repeat(40)) } }));
  if ((m = /^\/repos\/mehrlander\/web-tools\/branches\/(.+)$/.exec(p))) return { name: decodeURIComponent(m[1]), commit: { sha: 'c'.repeat(40), commit: { committer: { date: '2026-12-20T10:00:00Z' }, message: 'Tip' } } };
  if (/^\/repos\/mehrlander\/web-tools\/pulls$/.test(p)) { const st = q.get('state') || 'open', h = q.get('head'); return PRS.filter(x => (st === 'all' || x.state === st) && (!h || h.endsWith(':' + x.head.ref))); }
  if ((m = /^\/repos\/mehrlander\/web-tools\/pulls\/(\d+)$/.exec(p))) return PRS.find(x => x.number === +m[1]) || null;
  if ((m = /^\/repos\/mehrlander\/web-tools\/pulls\/(\d+)\/files$/.exec(p))) return [{ filename: FILE, status: 'modified', additions: 4, deletions: 1, changes: 5 }, { filename: 'docs/fab.md', status: 'modified', additions: 2, deletions: 0, changes: 2 }];
  if (/^\/repos\/mehrlander\/web-tools\/compare\//.test(p)) return { status: 'diverged', ahead_by: 2, behind_by: 1, total_commits: 2, merge_base_commit: { sha: 'd'.repeat(40) }, commits: [{ sha: 'e'.repeat(40), commit: { message: 'Fixture commit', committer: { date: '2026-12-20T10:00:00Z' } } }], files: [{ filename: FILE, status: 'modified', additions: 4, deletions: 1, changes: 5 }] };
  if ((m = /^\/repos\/mehrlander\/web-tools\/commits\/([0-9a-f]+)\/pulls$/.exec(p))) return /^[0-3]/.test(m[1]) ? [PRS[2]] : [];
  if (/^\/search\/issues$/.test(p)) return { total_count: 1, items: [{ ...PRS[2], repository_url: 'https://api.github.com/repos/mehrlander/web-tools', pull_request: { merged_at: PRS[2].merged_at, html_url: PRS[2].html_url } }] };
  return null;
};

// ── The surfaces, each reached as a reader reaches it ───────────────────────
// `at` opens it on a fresh load; `in` names the part a click pass works in.
const FLOOR = ['branches', 'new', 'search', 'threads', 'matters', 'standing', 'prompts', 'finds', 'questions', 'stage', 'traffic', 'console', 'probe', 'notes'];
const D = 'window.__fab()';
const floor = k => p => p.evaluate(k => { const d = window.__fab(); if (k === 'probe') return d.openProbe(); if (k === 'notes') return d.openNotes(); d.openFloor(k); }, k);
const disc = async (p, o = {}) => { const b = await p.locator('[data-fab-wrap] [role=button]').first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, ...o }; };
const tap = async p => { const c = await disc(p); await p.mouse.move(c.x, c.y); await p.mouse.down(); await p.waitForTimeout(40); await p.mouse.up(); };
const press = async p => { const c = await disc(p); await p.mouse.move(c.x, c.y); await p.mouse.down({ button: 'right' }); await p.mouse.up({ button: 'right' }); };
const ringed = key => async p => { await press(p); await p.waitForFunction(() => window.__fab().radial && document.querySelector('[data-fab-radial-item]')); await settle(p, 4); await p.evaluate(k => document.querySelector(`[data-fab-radial-item="${k}"]`)?.click(), key); };
const drawer = tab => async p => { await tap(p); await p.waitForFunction(() => document.querySelector('[data-fab-dock]')); await settle(p, 4); if (tab) await p.evaluate(t => [...document.querySelectorAll('[data-fab-viewport] [role=tab]')].find(b => b.getAttribute('aria-label').toLowerCase() === t)?.click(), tab); };
const settle = (p, n) => p.evaluate(n => new Promise(r => { let i = 0; const f = () => ++i > n ? r() : requestAnimationFrame(f); f(); }), n);
const linkDrag = (p, detail) => p.evaluate(d => window.dispatchEvent(new CustomEvent('web-tools:link-drag', { detail: d })), detail);
const SELECT = p => p.evaluate(() => { const w = (window.__tossFrame && window.__tossFrame.contentWindow) || window, d = w.document; const e = [...d.querySelectorAll('p, li, td, span, h1, h2')].find(x => !x.closest('[data-web-tools-fab]') && x.innerText && x.innerText.trim().length > 12 && x.checkVisibility()); if (!e) return; const r = d.createRange(); r.selectNodeContents(e); const s = w.getSelection(); s.removeAllRanges(); s.addRange(r); });
const SURFACES = {
  closed: { at: async () => {}, in: '[data-fab-wrap]', clicks: 0 },
  ...Object.fromEntries(FLOOR.map(k => ['floor-' + k, { at: floor(k), in: '[data-fab-bottom]' }])),
  'floor-pill': { at: p => p.evaluate(() => document.querySelector('[data-fab-bottom-tabs] [data-floor-key="search"]').click()), in: '[data-fab-bottom]', clicks: 0 },
  'floor-reopened': { at: async p => { await p.evaluate(() => { const d = window.__fab(); d.openFloor('new'); }); await quiet(p); await p.evaluate(() => { const d = window.__fab(); d.closeFloor(); d.openPanel(); }); }, in: '[data-fab-bottom]', clicks: 0 },
  'floor-docked': { at: async p => { await p.evaluate(() => { const d = window.__fab(); d.openFloor('new'); d.floorDockSet('branches'); }); }, in: '[data-fab-bottom]', clicks: 0 },
  'floor-addressed': { at: p => p.evaluate(() => window.__fab().floorAddress({ tab: 'search', search: { q: 'launcher', group: 'files', repo: 'mehrlander/web-tools' } })), in: '[data-fab-bottom]' },
  'floor-files': { at: p => p.evaluate(() => window.__fab().floorFilesOpen({ repo: 'mehrlander/web-tools', path: 'docs', file: 'docs/fab.md' })), in: '[data-fab-bottom]' },
  'floor-session': { at: p => p.evaluate(() => window.__fab().floorAddress({ tab: 'new', session: 'session_01Ug8CX7vkiFG1TJCrZKqTXH' })), in: '[data-fab-bottom]', clicks: 0 },
  'floor-refreshed': { at: async p => { await floor('branches')(p); await quiet(p); await p.evaluate(() => document.querySelector('[data-fab-floor-refresh]').click()); }, in: '[data-fab-bottom]', clicks: 0 },
  'push-tip': { at: async p => { await floor('new')(p); await quiet(p); await p.evaluate(() => document.querySelector('[data-fab-push-age]').click()); }, in: '[data-fab-push-tip]' },
  'sidebar-render': { at: drawer(), in: '[data-fab-viewport]' },
  'sidebar-inspect': { at: drawer('inspect'), in: '[data-fab-viewport]' },
  'sidebar-traffic': { at: drawer('traffic'), in: '[data-fab-viewport]' },
  'sidebar-text': { at: drawer('text'), in: '[data-fab-viewport]' },
  'sidebar-refs': { at: async p => { await drawer()(p); await p.evaluate(() => window.__fab().toggleRefMenu()); }, in: '[data-fab-viewport]', clicks: 0 },
  'sidebar-commits': { at: async p => { await drawer()(p); await p.evaluate(() => window.__fab().toggleCommitMenu()); }, in: '[data-fab-viewport]', clicks: 0 },
  'sidebar-github': { at: async p => { await drawer()(p); await p.evaluate(() => window.__fab().toggleGhMenu()); }, in: '[data-fab-viewport]', clicks: 0 },
  'sidebar-picker': { at: async p => { await drawer()(p); await p.evaluate(() => window.__fab().togglePicker()); }, in: '[data-fab-viewport]', clicks: 0 },
  'sidebar-width': { at: async p => { await drawer()(p); await p.evaluate(() => window.__fab().setWidth(390)); }, in: '[data-fab-viewport]', clicks: 0 },
  'sidebar-and-floor': { at: async p => { await drawer()(p); await floor('new')(p); }, in: '[data-fab-viewport]', clicks: 0 },
  'sidebar-reopened': { at: async p => { await drawer('text')(p); await quiet(p); await tap(p); await settle(p, 30); await tap(p); }, in: '[data-fab-viewport]', clicks: 0 },
  'sidebar-event': { at: p => p.evaluate(() => window.dispatchEvent(new CustomEvent('web-tools:open-drawer', { detail: { tab: 'inspect', console: true } }))), in: '[data-fab-viewport]', clicks: 0 },
  'sidebar-note-event': { at: p => p.evaluate(() => window.dispatchEvent(new CustomEvent('web-tools:open-drawer', { detail: { tab: 'about', note: true } }))), in: '[data-fab-bottom]', clicks: 0 },
  'take-deck': { at: async p => { await drawer()(p); await quiet(p); await p.evaluate(() => window.__fab().openTakeDeck()); }, in: 'body' , clicks: 0 },
  ring: { at: press, in: '[data-fab-radial]', clicks: 0 },
  'ring-held': { at: async p => { const c = await disc(p); await p.mouse.move(c.x, c.y); await p.mouse.down(); await p.waitForTimeout(900); await p.mouse.move(c.x, c.y - 120, { steps: 6 }); await p.mouse.up(); }, in: '[data-fab-radial]', clicks: 0 },
  'ring-floor': { at: ringed('floor'), in: '[data-fab-bottom]', clicks: 0 },
  'ring-paste': { at: ringed('paste'), in: '[data-fab-bottom]', clicks: 0 },
  'ring-note': { at: ringed('note'), in: '[data-fab-bottom]', clicks: 0 },
  'ring-pad': { at: ringed('pad'), in: '[data-fab-pad]', clicks: 4 },
  'ring-put-away': { at: async p => { await press(p); await settle(p, 20); await press(p); }, in: '[data-fab-wrap]', clicks: 0 },
  'drag-tuck': { at: async p => { const c = await disc(p); await p.mouse.move(c.x, c.y); await p.mouse.down(); await p.mouse.move(width - 2, 898, { steps: 6 }); await p.mouse.up(); }, in: '[data-fab-wrap]', clicks: 2 },
  'drag-pad': { at: async p => { const c = await disc(p); await p.mouse.move(c.x, c.y); await p.mouse.down(); await p.mouse.move(2, 898, { steps: 8 }); await p.mouse.up(); }, in: '[data-fab-pad]', clicks: 0 },
  'drag-place': { at: async p => { const c = await disc(p); await p.mouse.move(c.x, c.y); await p.mouse.down(); await p.mouse.move(200, 300, { steps: 6 }); await p.mouse.up(); }, in: '[data-fab-wrap]', clicks: 0 },
  'mark-pad': { at: p => p.evaluate(() => window.dispatchEvent(new CustomEvent('mark-pad', { detail: { shown: true } }))), in: '[data-fab-wrap]', clicks: 2 },
  'walk-dock': { at: async p => { await p.evaluate(async () => { const s = [...document.querySelectorAll('h1, h2, button')].find(e => !e.closest('[data-web-tools-fab]') && e.checkVisibility()); s.id ||= 'fixture-step'; if (!window.Look && window.gh) await window.gh.load('kits/look.js').catch(() => {}); window.Look?.start?.([{ show: '#' + s.id, say: 'A fixture step' }, { show: '#' + s.id, say: 'Another' }]); }); await p.waitForTimeout(700); }, in: '[data-fab-wrap]', clicks: 0 },
  'token-card': { at: p => p.evaluate(() => window.__fab().openTokenCard()), in: '[data-fab-token-card]', clicks: 0 },
  'token-badge': { token: false, at: p => p.evaluate(() => document.querySelector('[data-fab-token-badge]').click()), in: '[data-fab-token-card]', clicks: 0 },
  'link-lit': { at: p => linkDrag(p, { active: true }), in: '[data-fab-wrap]', clicks: 0 },
  'link-ears': { at: async p => { await linkDrag(p, { active: true }); await p.evaluate(() => { const e = document.querySelector('[data-fab-wrap] [role=button]'); e.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true })); }); }, in: '[data-fab-wrap]', clicks: 0 },
  'link-ended': { at: async p => { await linkDrag(p, { active: true }); await settle(p, 10); await linkDrag(p, { active: false }); }, in: '[data-fab-wrap]', clicks: 0 },
  'link-floor': { at: async p => { await linkDrag(p, { active: true }); await p.evaluate(() => { const e = document.querySelector('[data-fab-bottom]'); e.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true })); }); }, in: '[data-fab-bottom]', clicks: 0 },
  'link-received': { at: p => p.evaluate(() => window.__fab().receiveDrop({ uri: 'https://github.com/mehrlander/web-tools/pull/9103', text: 'https://github.com/mehrlander/web-tools/pull/9103', reading: { kind: 'pr', name: 'web-tools#9103' } })), in: '[data-fab-bottom]' },
  'selection-lit': { at: async p => { await SELECT(p); await p.waitForTimeout(400); }, in: '[data-fab-wrap]', clicks: 0 },
  'selection-note': { at: async p => { await SELECT(p); await p.waitForTimeout(400); await tap(p); }, in: '[data-fab-bottom]', clicks: 0 },
  peek: { at: p => p.evaluate(() => window.__fab().openPeek()), in: '[data-fab-bottom]', clicks: 0 },
  'probe-address': { query: 'probe=1', at: async () => {}, in: '[data-fab-bottom]', clicks: 0 },
  'crash-trail': { init: () => { try { localStorage.setItem('fab:step', JSON.stringify({ start: 1, at: 2, steps: [{ stage: 'x', ms: 0 }], where: {} })); } catch {} }, at: async p => { await p.waitForTimeout(1500); }, in: '[data-fab-wrap]', clicks: 0 },
};
const every = (opt('only', '') || Object.keys(SURFACES).join(',')).split(',').filter(Boolean);
const unknown = every.filter(n => !SURFACES[n]);
if (unknown.length) { console.error('no surface ' + unknown.join(', ')); process.exit(2); }

const origin = 'https://mehrlander.github.io/web-tools';
const browser = await launch({ args: ['--no-sandbox'] });
const errors = new Set(), noisy = [], t0 = performance.now(); let closed = 0;
// The program: the published page and the library, by either address.
const lib = u => /^\/repos\/mehrlander\/web-tools\/contents\/(lib|dist)\//.test(u.pathname) || /\/web-tools\/(?:[^/]+\/)?(lib|dist)\//.test(u.pathname) || (u.host === 'mehrlander.github.io' && /^\/web-tools\/(app|pages)\/.*\.html$/.test(u.pathname));

// Quiet: no request in flight, no load job or loading mark, and no change in the
// launcher's own markup, its clock apart, over `ticks` turns of the page's own timer, twice in a row.
async function quiet(page, ticks = 8, cap = 30000) {
  const from = performance.now(); let still = 0;
  while (performance.now() - from < cap) {
    const n = await page.evaluate(ticks => new Promise(done => {
      let changed = 0, left = ticks;
      const o = new MutationObserver(rs => { for (const r of rs) { const e = r.target.nodeType === 1 ? r.target : r.target.parentElement; if (e?.closest('[data-web-tools-fab], body > [data-fab-push-tip], body > [data-fab-find-tip], body > [data-fab-token-card]') && !e.closest('[data-fab-panel-clock], [data-fab-probe-host]')) changed++; } });
      o.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
      const root = window.__fab?.()?.$root, seen = e => e.checkVisibility() && !e.closest('[data-fab-floor-page][aria-hidden="true"]');
      // A read under way that touches nothing meanwhile: a load job, a loading mark, or a line that says so.
      const busy = () => (window.__jobs || []).some(j => j.state === 'running') || [...root?.querySelectorAll('.loading') || []].some(seen)
        || [...root?.querySelectorAll('p, div, span') || []].some(e => !e.children.length && /^(Reading|Loading) ?[^.]{0,60}…$/.test(e.textContent.trim()) && seen(e));
      const tick = () => { if (changed || busy()) { o.disconnect(); return done(false); } if (--left) return requestAnimationFrame(() => setTimeout(tick, 40)); o.disconnect(); done(true); };
      requestAnimationFrame(() => setTimeout(tick, 40));
    }), ticks).catch(() => false);
    if (n && !page.__flying.size) { if (++still > 1) return true; } else still = 0;
  }
  return false;
}
const STATE = ['bottom', 'floorList', 'open', 'opened', 'activeTab', 'radial', 'padOn', 'tucked', 'hidden', 'tokenCard', 'walkChoice', 'linkDrop', 'annOn', 'annDocked', 'notesView', 'probeArmed', 'peekHosted', 'dropCard', 'newer', 'viaToss', 'repo', 'path', 'ref', 'layerIndex', 'x', 'y', 'floorDock', 'frameWidth'];
const read = page => page.evaluate(STATE => {
  const vis = e => e.checkVisibility ? e.checkVisibility() : !!e.offsetParent, d = window.__fab();
  const roots = [d.$root, ...[...document.body.children].filter(e => e !== d.$root && !e.contains(d.$root) && e.getAttributeNames().some(a => /^data-(fab|dom-shot|swipe|deck)/.test(a)))];
  const clean = n => {
    if (n.nodeType === 3) return n.nodeValue.replace(/\s+/g, ' ');
    if (n.nodeType !== 1 || n.tagName === 'TEMPLATE' || n.tagName === 'SCRIPT') return '';
    if (n.style && n.style.display === 'none') return '';
    if (n.matches('[data-fab-probe-host]')) return '<probe>';
    if (n.matches(OFF)) return '';
    const at = [...n.attributes].filter(a => !/^(x-|@|:|_x)/.test(a.name) && !(a.name === 'style' && !a.value)).map(a => {
      let v = a.value; if (a.name === 'class') v = v.split(/\s+/).filter(Boolean).sort().join(' ');
      return a.name + '=' + v.replace(/blob:[^\s"]*/g, 'blob:#').replace(/\b(id|aria|tip|el|swiper)-?[a-z0-9]{5,}\b/gi, '$1#'); }).sort().join('|');
    return '<' + n.tagName.toLowerCase() + ' ' + at + '>' + [...n.childNodes].map(clean).join('') + '</>';
  };
  // A page of the panel's track that is not the one in view is off screen: what
  // it holds is read when its own tab is opened. The console's count moves with
  // how many calls a minute happened to hold (the traffic tripwire's warning).
  const OFF = '[data-fab-floor-page][aria-hidden="true"], [data-fab-footer-tool="console"] > span, [data-fab-bottom-console] > span', off = [...document.querySelectorAll(OFF)];
  off.forEach(e => { e.style.visibility = 'hidden'; });
  const text = r => r.innerText.replace(/[ \t]+/g, ' ');
  const plain = v => { try { return JSON.parse(JSON.stringify(v || null)); } catch { return String(v); } };
  const out = { html: roots.filter(vis).map(clean).join('\n').replace(/\s+/g, ' ').replace(/> </g, '><'), text: roots.filter(vis).map(text).join('\n').replace(/\n\s*\n+/g, '\n'),
           state: Object.fromEntries(STATE.map(k => [k, plain(d[k])])) };
  off.forEach(e => { e.style.visibility = ''; });
  return out;
}, STATE);
const where = page => { const u = new URL(page.url()); return u.pathname + u.search + u.hash; };

async function run(names) {
  for (const name of names) {
    const S = SURFACES[name];
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce', hasTouch: phone, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage(); page.__flying = new Set();
    let reads = [];
    const say = s => errors.add(name + ': ' + String(s).slice(0, 300));
    page.on('pageerror', e => say('page: ' + e.message));
    page.on('console', m => { if (args.includes('--log')) console.log(name, m.type(), m.text().slice(0, 300)); if (m.type() === 'error' || (m.type() === 'warning' && /Alpine/.test(m.text()))) if (!/Failed to load resource/.test(m.text())) say(m.type() + ': ' + m.text()); });
    await page.route('**/*', async route => {
      const rq = route.request(), url = rq.url();
      const u = new URL(url), method = rq.method();
      if (u.host === 'api.github.com' && !lib(u) && u.pathname !== '/rate_limit') reads.push(method + ' ' + u.pathname + u.search);
      const f = FIXTURE(u, method, rq.postData());
      if (f) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(f) });
      if (method !== 'GET') return route.fulfill({ status: 409, contentType: 'application/json', body: '{}' });
      const r = resolveCdn(url, lib(u) ? code : data, null, rq.headers());
      if (r.kind === 'continue') return route.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not Found"}' });
      if (r.kind === 'empty') return route.fulfill({ status: 200, contentType: r.contentType, body: '' });
      return route.fulfill({ status: r.status || 200, contentType: r.contentType, body: r.body });
    });
    page.on('request', r => page.__flying.add(r)); for (const e of ['requestfinished', 'requestfailed']) page.on(e, r => page.__flying.delete(r));
    await page.addInitScript(token => {
      const D = Date, at = D.parse('2026-12-24T03:00:00Z');
      window.Date = new Proxy(D, { construct: (t, a, n) => Reflect.construct(t, a.length ? a : [at], n), apply: () => String(new D(at)), get: (t, k) => k === 'now' ? () => at : Reflect.get(t, k) });
      let s = 7; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
      if (window.top !== window) return;
      try { if (token) localStorage.setItem('ghToken', 'ghp_fixture'); } catch {}
      window.open = () => null;
      window.__fab = () => { const e = document.querySelector('[data-web-tools-fab]'); return e && window.Alpine?.$data(e); };
      // A link the launcher does not handle is recorded, not followed.
      window.addEventListener('click', e => { const a = e.target.closest?.('a[href]'); if (a && !e.defaultPrevented) { e.preventDefault(); window.__left = a.getAttribute('href'); } });
    }, S.token !== false);
    if (S.init) await page.addInitScript(S.init);
    const [file, hash = ''] = PAGES[kind].split('#');
    const address = origin + '/' + file + (S.query ? (file.includes('?') ? '&' : '?') + S.query : '') + (hash ? '#' + hash : '');
    const open = async () => {
      page.__flying.clear();
      await page.goto('about:blank'); await page.goto(address, { waitUntil: 'load', timeout: 60000 });
      await page.waitForFunction(() => { const d = window.__fab?.(); return d && document.querySelector('[data-fab-wrap] [role=button]'); }, null, { timeout: 60000 });
      const ok = await quiet(page);
      // The panel's page pill reads the view's name at two set times and after a tap or a key; a slow
      // load can pass both times, and it then names the view the app started on.
      await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }))); await page.waitForTimeout(250);
      if (name === 'closed') closed = await page.evaluate(() => window.__fab().$root.getElementsByTagName('*').length);
      await S.at(page);
      return (await quiet(page)) && ok;
    };
    try {
      if (!(await open())) noisy.push(name);
      const home = where(page);
      const rec = { surface: name, at: home, ...(await read(page)), reads: [...new Set(reads)].sort(), clicks: [] };
      if (args.includes('--shots')) await page.screenshot({ path: path.join(out, name + '.png') }).catch(() => {});
      const many = S.clicks ?? clicks; let again = 0;
      for (let k = 0; k < Math.min(many, clicks || many); k++) {
        const on = await page.evaluate(([q, k]) => {
          const vis = e => e.checkVisibility() && e.getBoundingClientRect().width > 0;
          const roots = [...document.querySelectorAll(q)].filter(vis); window.__left = '';
          const els = roots.flatMap(r => [...r.querySelectorAll('button, a[href], summary, [role=button], [data-row], select, input[type=checkbox]')]).filter(e => vis(e) && !e.disabled && !e.matches('[role=tab]') && !e.closest('[data-fab-floor-page][aria-hidden="true"]'));
          const step = Math.max(1, Math.floor(els.length / 40)); const e = els[k * step]; if (!e) return null;
          const name = (e.getAttribute('aria-label') || e.innerText || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 60);
          e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); return name;
        }, [S.in, k]).catch(() => null);
        if (on == null) break;
        await quiet(page, 5, 5000);
        const alive = await page.evaluate(() => !!window.__fab?.()).catch(() => false);
        const now = alive ? await read(page) : { text: '', state: {} }, left = alive ? await page.evaluate(() => window.__left || '') : '';
        rec.clicks.push({ on, text: now.text.slice(0, 20000), state: now.state, ...(left ? { left } : {}), ...(where(page) !== home ? { at: where(page) } : {}) });
        await page.keyboard.press('Escape').catch(() => {});
        const same = alive && where(page).split('#')[0].split('?')[0] === home.split('#')[0].split('?')[0] && await page.evaluate(q => [...document.querySelectorAll(q)].some(e => e.checkVisibility() && e.getBoundingClientRect().height > 40), S.in).catch(() => false);
        if (!same && again++ < 12) await open();
      }
      writeFileSync(path.join(out, name + '.json'), JSON.stringify(rec, null, 1));
    } catch (e) { say('run: ' + e.message.split('\n')[0]); writeFileSync(path.join(out, name + '.json'), JSON.stringify({ surface: name, failed: e.message, text: 'failed: ' + e.message.split('\n')[0], reads: [], clicks: [] })); }
    if (args.includes('--verbose')) console.log(name, Math.round((performance.now() - t0) / 1000) + ' s');
    await ctx.close();
  }
}
const queue = [...every], workers = Math.max(1, Math.min(+opt('workers', 3), every.length));
await Promise.all(Array.from({ length: workers }, async () => { while (queue.length) await run([queue.shift()]); }));
writeFileSync(path.join(out, 'run.json'), JSON.stringify({ page: kind, width, closed, errors: [...errors].sort(), noisy: noisy.sort(), seconds: Math.round((performance.now() - t0) / 1000) }, null, 1));
console.log(`${every.length} surfaces of ${kind} at ${width} in ${Math.round((performance.now() - t0) / 1000)} s, ${errors.size} distinct errors, ${closed} elements closed, never quiet: ${noisy.join(' ') || 'none'}`);
await browser.close();
