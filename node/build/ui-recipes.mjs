// How a UI unit (a row of data/ui-units/units.csv) is reached headless, shared
// by node/build/ui-shots.mjs, which shoots each coded unit, and
// node/build/ui-instances.mjs, which checks the pattern a unit's markup
// declares. Both need the same four things: where the two stores of tables
// are, the recipe a unit's row implies once shots.csv has its say, where the
// unit's own content starts, and the call into whichever render tool serves it.
//
// A unit is shot by the render tool that already knows how to serve it, so
// nothing here adds browser plumbing of its own:
//
//   web-tools units  node/render/screenshot.mjs, the app at this checkout's
//                    HEAD (--ref) so a tab shows the branch's code
//   budget-drs units budget-drs's tools/screenshot.mjs, run in the budget-drs
//                    checkout, which answers the app's contents reads from the
//                    sibling checkouts; a page the app frames from another repo
//                    is shot in the view that frames it
//   home units       home's tools/screenshot.mjs, run in home
//
// The two sibling tools need node_modules in their checkout, linked to this
// repo's (needToolModules). The budget-drs app was home's projects/budget-drs
// until 2026-11-10; the budget-drs checkout is found beside this one, as
// node/ui-units.mjs finds it.
//
// Both tools take --eval, a JS expression run in the page after its clicks or
// script and before the shot, whose result they print as `eval: <json>`. That
// line is how a caller learns anything about the page it got back.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from './registries-load.mjs';
import { forwardTally } from '../render/api-tally.mjs';
import { findRepositoryCheckout } from '../workspace-paths.mjs';
import { STORE_ROOT } from './shot-store.mjs';

export const HUB = repoRoot;
export const ESTATE = path.resolve(HUB, '..');
// The checkout, or where one would sit beside this one when there is none.
const sibling = (repo) => findRepositoryCheckout(HUB, repo) || path.join(ESTATE, repo);
export const HOME = sibling('home');
export const BUDGET_DRS = sibling('budget-drs');
// The checkout each sibling render tool runs in, by a recipe's `tool`.
export const TOOL_ROOT = { home: HOME, 'budget-drs': BUDGET_DRS };
const BD_APP = 'app/view/app.html';

// Split by where the tables are: web-tools' units' tables here, home's in home.
// Both stores' shots go to web-tools-private's thumbs/ (shot-store.mjs), since
// a unit can show private data and this repository is public.
export const STORES = [
  { name: 'public', tables: path.join(HUB, 'data/ui-units'), thumbs: path.join(STORE_ROOT, 'thumbs/mehrlander/web-tools/ui-units') },
  { name: 'private', tables: path.join(HOME, 'data/ui-units'), thumbs: path.join(STORE_ROOT, 'thumbs/mehrlander/home/ui-units') },
];

export const rowsOf = (p) => existsSync(p) ? parseCsv(readFileSync(p, 'utf8')) : [];
export const slug = (unit) => unit.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const tabSlug = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export const head = execFileSync('git', ['-C', HUB, 'rev-parse', 'HEAD']).toString().trim();

// What the four picture scripts take from the command line. An option with no
// value, or a --jobs that is no whole number, stops the script: it would start
// no worker, or shoot everything, and end as if it had done what was asked.
export const stop = (who, why) => { console.error(`${who}: ${why}`); process.exit(2); };
export function shotArgs(who, argv = process.argv.slice(2)) {
  const opt = (k, d) => {
    const i = argv.indexOf(k);
    if (i < 0) return d;
    if (!argv[i + 1] || argv[i + 1].startsWith('--')) stop(who, `${k} needs a value`);
    return argv[i + 1];
  };
  const jobs = opt('--jobs', '3');
  if (!/^[1-9]\d*$/.test(jobs)) stop(who, `--jobs takes a whole number above 0, not ${jobs}`);
  return { only: opt('--only', '').split(',').filter(Boolean), jobs: +jobs };
}
// Stop unless each name --only gives reaches something. `hits(name)` says so.
export const needHits = (who, only, hits, what) => {
  const none = only.filter(o => !hits(o));
  if (none.length) stop(who, `--only ${none.join(', ')} names no ${what}`);
};

// The owner's day, as every picture's shot_at gives it.
export const dayOf = (at = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(at);

// Why a render gave nothing: its own fatal line, else the last of its stderr.
export const whyNot = ({ code, out = '', err = '' }) => {
  const last = (text, test) => text.split('\n').filter(l => test.test(l)).pop();
  return `exit ${code ?? 'by signal'}: ${(last(out, /^\s*\[fatal\]/) || last(err, /\S/) || 'it said nothing').trim().slice(0, 200)}`;
};

// Every sibling checkout whose tool the work will run needs the vendored libs;
// a run of web-tools units alone needs none.
export function needToolModules(work) {
  const lacking = [...new Set(work.map(w => w.r.tool))].filter(t => TOOL_ROOT[t])
    .filter(t => !existsSync(path.join(TOOL_ROOT[t], 'node_modules')));
  if (!lacking.length) return;
  for (const t of lacking) console.error(`${t} has no node_modules; its screenshot tool needs the vendored libs. Link them:\n  ln -s ${path.join(HUB, 'node_modules')} ${path.join(TOOL_ROOT[t], 'node_modules')}`);
  process.exit(2);
}

// The recipe a unit's own row implies, before shots.csv has its say.
export function derive(u) {
  if (u.repo === 'web-tools') {
    if (u.kind === 'page') return { tool: 'wt', page: u.files.split(';')[0], query: '' };
    // A unit reached at two addresses (a route that lands on a tab) is shot at
    // its first, which is its own.
    let q = String(u.address || '').split(' | ')[0].replace(/^\?/, '');
    // A program's tab with no program named draws the list of programs.
    if (u.view === 'program') q = q.replace(/^view=program&tab=/, 'view=program&program=content&tab=');
    if (u.group === 'repo') q = q.replace(/^repo=owner\/name/, 'repo=mehrlander/web-tools');
    if (u.group === 'repo' && !/^repo=/.test(q)) q = 'repo=mehrlander/web-tools' + (q ? '&' + q : '');
    return { tool: 'wt', page: 'app/index.html', query: q };
  }
  // A page the app frames from another repo is not served by the budget-drs
  // tool, so it is shot where a reader meets it, in the app's view that
  // frames it. A page home holds is shot in home.
  if (u.host === 'budget-drs app' && u.kind === 'framed page' && u.repo !== 'home' && u.view)
    return { tool: 'budget-drs', page: BD_APP, query: 'view=' + u.view };
  if (u.host === 'budget-drs app' && u.kind !== 'framed page' && u.view) {
    const q = 'view=' + u.view + (u.tab ? '&tab=' + tabSlug(u.tab) : '');
    return { tool: 'budget-drs', page: BD_APP, query: q };
  }
  if (u.repo === 'budget-drs') return { tool: 'budget-drs', page: u.files.split(';')[0], query: '' };
  return { tool: 'home', page: u.files.split(';')[0], query: '' };
}

// Where a unit's own content starts. A pattern the markup declares comes first
// when it is the unit's coded body: the element carrying data-pattern is then
// the arrangement itself (data/ui-units/codebook.md, "Declaring a pattern in
// markup"). A declared pattern of another code is one the unit contains, such
// as Stage's errands list inside a tool, and is not where the unit starts. Without one, by
// host: the Map draws its tabs' bodies as sections; a repo view's tab sits under
// the view's tab strip; every other view of the Web Tools app starts below the
// app's nav, at <main>. A budget-drs tab sits under the first tab strip inside
// its view's section, beside the app's sidebar; a budget-drs view with no strip
// (Reversions' stepper, Search) starts at that section. A page, framed or not,
// is its own unit and keeps its window unless it declares a pattern.
function focusOf(u, body) {
  const declared = `top:[data-pattern="${body}"]`;
  // The unit's slots first: the shot starts at the topmost of them, so the
  // frame a unit is coded with is in it (data/ui-units/codebook.md, "Slots").
  // The rest is the fallback for a unit that declares none.
  if (u.host === 'Web Tools app' || u.repo === 'web-tools') return `slots || ${focusTail(u, declared)}`;
  return focusTail(u, declared);
}
function focusTail(u, declared) {
  if (u.kind === 'framed page' && u.repo !== 'home') return `${declared} || top:[data-embed-frame] || top:main`;
  if (u.kind === 'page' || u.kind === 'framed page') return declared;
  if (u.host === 'Web Tools app' && u.view === 'map') return `${declared} || top:[data-pane="map"] section || top:main`;
  if (u.host === 'Web Tools app' && u.group === 'repo' && u.kind === 'tab') return `${declared} || below:main [role="tablist"] || top:main`;
  if (u.host === 'Web Tools app') return `${declared} || top:main`;
  return `${declared} || below:section[id^="view-"] [role="tablist"] || top:section[id^="view-"] || top:main`;
}

// Where a unit's slots may sit: the region of the page that is the unit's own.
// The Web Tools app draws every view and tab inside <main>, and the shell, a
// unit of its own, is everything around it with <main> as its body. A
// budget-drs view sits in the app's <main> beside its sidebar. A page is its
// own document. A page the budget-drs app frames from another repo is drawn
// in an iframe the checks cannot read into, so its slots go unread.
export function stageOf(u) {
  if (u.host === 'Web Tools app' && u.kind === 'shell') return { sel: 'main', outside: true };
  if (u.host === 'Web Tools app' && u.kind !== 'page') return { sel: 'main' };
  if (u.kind === 'framed page' && u.repo !== 'home') return { sel: 'body', framed: true };
  if (u.host === 'budget-drs app' && u.kind !== 'framed page') return { sel: 'main' };
  return { sel: 'body' };
}

// Every coded unit that is checked out here, with its recipe: [{ store, unit,
// u (its units.csv row), c (its coded.csv row), r (the recipe) }].
export function codedUnits(only = '') {
  const out = [];
  for (const store of STORES) {
    if (!existsSync(store.tables)) continue;
    const units = Object.fromEntries(rowsOf(path.join(store.tables, 'units.csv')).map(u => [u.unit, u]));
    const over = Object.fromEntries(rowsOf(path.join(store.tables, 'shots.csv')).map(r => [r.unit, r]));
    for (const c of rowsOf(path.join(store.tables, 'coded.csv'))) {
      const u = units[c.unit];
      // `only` is one fragment of a unit's id, or several split by commas.
      if (!u || u.reachable !== 'yes' || (only && !only.split(',').some(o => o && c.unit.includes(o)))) continue;
      const r = derive(u);
      const o = over[c.unit] || {};
      if (o.query) r.query = o.query;
      if (o.script) r.script = o.script;
      if (o.click) r.click = o.click;
      if (o.shot) r.shot = o.shot;
      // A unit that shares its page with another names the part that is its
      // own (shots.csv, region): the Errands panel and its toggle, not the
      // Stage around them.
      if (o.region) r.region = o.region;
      r.focus = o.focus === 'none' ? '' : (o.focus || focusOf(u, c.body || ''));
      out.push({ store, unit: c.unit, u, c, r });
    }
  }
  return out;
}

// Run in the page by either render tool's --eval, after its clicks or script:
// scroll the focus to the top of its pane, let it settle, and say where it is.
// Alternatives are tried in order, split by ` || `: `top:<selector>` crops at
// the first shown match's top, `below:<selector>` at its bottom, taking its
// width from the match's container, since a strip can be a narrow pill. A bar
// fixed or stuck to the top of the window, outside the focus, can cover the
// line once the focus is scrolled up to it (budget-drs's top bar does at phone
// width), so the focus's pane is scrolled back by what the bar covers and the
// line measured again. A bar is one that ends in the window's top third; a
// full-height fixed layer is not one. The answer names the pattern when the
// focus is a declared one.
//
// A declared root can hold its frame too, a count line, chips or a search box
// above the first group or item, where no tighter element holds the items
// alone (the Pages view, the Skills tab). The frame is coded on its own axis,
// so the crop starts at the root's first shown group or item, keeping the
// root's width.
export const focusJs = (spec, stage = {}, coded = '') => `(async () => {
  const shown = (e) => e.getClientRects().length > 0;
  const STAGE = ${JSON.stringify(stage)};
  const inStage = (e) => STAGE.region ? !!e.closest(STAGE.region)
    : STAGE.outside ? !e.parentElement?.closest(STAGE.sel || 'main') : !!e.parentElement?.closest(STAGE.sel || 'body');
  for (const alt of ${JSON.stringify(spec)}.split(' || ')) {
    // The union of the unit's shown slots and its body: the coded body where
    // one is declared at any depth, else the first shown declaration.
    if (alt.trim() === 'slots') {
      const pats = [...document.querySelectorAll('[data-pattern]')].filter((e) => inStage(e) && shown(e));
      const body = pats.find((e) => e.dataset.pattern === ${JSON.stringify(coded)}) || pats[0];
      const els = [...document.querySelectorAll('[data-slot]')].filter((e) => inStage(e) && shown(e));
      if (body) els.push(body);
      if (!els.length) continue;
      const settle = () => new Promise((ok) => setTimeout(ok, 800));
      const topOf = () => els.reduce((a, e) => e.getBoundingClientRect().top < a.getBoundingClientRect().top ? e : a);
      topOf().scrollIntoView({ block: 'start', behavior: 'instant' });
      // Back off a little where the pane can, so the topmost slot's label,
      // drawn just above its outline, falls inside the shot.
      let up = topOf().parentElement;
      while (up && !(/auto|scroll/.test(getComputedStyle(up).overflowY) && up.scrollHeight > up.clientHeight)) up = up.parentElement;
      (up || document.scrollingElement).scrollTop -= 14;
      await settle();
      const box = () => els.map((e) => e.getBoundingClientRect()).reduce((u, r) => ({
        left: Math.min(u.left, r.left), right: Math.max(u.right, r.right), top: Math.min(u.top, r.top) }),
        { left: Infinity, right: -Infinity, top: Infinity });
      let b = box();
      // A bar fixed or stuck above the union (a header) can cover its top once
      // scrolled there; the union's pane is scrolled back by what it covers.
      const cover = (y) => {
        for (const e of document.querySelectorAll('body *')) {
          const pos = getComputedStyle(e).position;
          if ((pos !== 'fixed' && pos !== 'sticky') || els.some((x) => e.contains(x) || x.contains(e)) || !shown(e)) continue;
          const q = e.getBoundingClientRect();
          if (q.top <= y + 1 && q.bottom > y && q.right > b.left && q.left < b.right && q.bottom < innerHeight / 3) y = q.bottom;
        }
        return y;
      };
      const under = cover(Math.max(0, b.top)) - Math.max(0, b.top);
      if (under > 0) {
        let pane = topOf().parentElement;
        while (pane && !(/auto|scroll/.test(getComputedStyle(pane).overflowY) && pane.scrollHeight > pane.clientHeight)) pane = pane.parentElement;
        (pane || document.scrollingElement).scrollTop -= under;
        await settle();
        b = box();
      }
      // EDGE: room at each side for the outlines, which are drawn up to three
      // pixels outside the slot they mark (ui-shots.mjs, slotJs). A crop at
      // the slots' own edges cut every outline that reached one, which on a
      // phone is nearly all of them; the room comes out of the page's own
      // side padding and stops at the window.
      const EDGE = 6;
      const x = Math.max(0, b.left - EDGE);
      // 12px of headroom for the label on the topmost slot, never reaching
      // above the unit's own region (the app's header sits over <main>).
      const room = document.querySelector(STAGE.region || (STAGE.outside ? 'body' : (STAGE.sel || 'body')));
      const floor = room && room !== document.body ? room.getBoundingClientRect().top : 0;
      return JSON.stringify({ at: 'slots', x: Math.round(x), y: Math.max(0, Math.round(Math.max(floor, b.top - 12))),
                              w: Math.round(Math.min(b.right + EDGE, innerWidth) - x), vw: innerWidth,
                              pattern: body ? body.getAttribute('data-pattern') : '' });
    }
    const m = /^(top|below):(.+)$/.exec(alt.trim());
    // A declared pattern with no item shown is empty here, and a crop to it
    // would be a blank card; the unit's usual crop shows its empty state.
    const el = m && [...document.querySelectorAll(m[2])].find((e) => shown(e)
      && (!e.hasAttribute('data-pattern') || [...e.querySelectorAll('[data-part="item"]')].some(shown)));
    if (!el) continue;
    const settle = () => new Promise((ok) => setTimeout(ok, 800));
    const below = m[1] === 'below';
    const lead = !below && el.hasAttribute('data-pattern')
      && [...el.querySelectorAll('[data-part="group"], [data-part="item"]')].find(shown);
    const at = lead && lead.getBoundingClientRect().top > el.getBoundingClientRect().top + 1 ? lead : el;
    const line = () => { const r = at.getBoundingClientRect(); return below ? r.bottom : r.top; };
    const box = (below ? el.parentElement : el).getBoundingClientRect();
    const cover = (y) => {
      for (const e of document.querySelectorAll('body *')) {
        const pos = getComputedStyle(e).position;
        if ((pos !== 'fixed' && pos !== 'sticky') || e.contains(el) || el.contains(e) || !shown(e)) continue;
        const q = e.getBoundingClientRect();
        if (q.top <= y + 1 && q.bottom > y && q.right > box.left && q.left < box.right && q.bottom < innerHeight / 3) y = q.bottom;
      }
      return y;
    };
    at.scrollIntoView({ block: 'start', behavior: 'instant' });
    await settle();
    // Clamped, since a scroll can leave the top a fraction of a pixel above the
    // window, where a bar starting at 0 would no longer seem to cover it.
    let y = Math.max(0, line());
    const under = cover(y) - y;
    if (under > 0) {
      let pane = el.parentElement;
      while (pane && !(/auto|scroll/.test(getComputedStyle(pane).overflowY) && pane.scrollHeight > pane.clientHeight)) pane = pane.parentElement;
      (pane || document.scrollingElement).scrollTop -= under;
      await settle();
      y = cover(Math.max(0, line()));
    }
    const x = Math.max(0, box.left);
    return JSON.stringify({ at: alt.trim(), x: Math.round(x), y: Math.max(0, Math.round(y)),
                            w: Math.round(Math.min(box.width, innerWidth - x)), vw: innerWidth,
                            pattern: el.getAttribute('data-pattern') || '' });
  }
  return 'null';
})()`;

// The value a render tool printed: the last `eval: <json>` line of its output.
// Both evals here answer with a JSON string, so it is parsed twice, and it
// prints on one line from both tools, where an object prints across several
// from home's.
export const evalFrom = (out) => {
  const line = String(out || '').split('\n').filter(l => l.startsWith('eval: ')).pop();
  try { return line ? JSON.parse(JSON.parse(line.slice(6))) : null; } catch { return null; }
};

// Run a render tool, for `limit` ms at the most.
export function run(cmd, argv, cwd, env = process.env, limit = 150000) {
  return new Promise((resolve) => {
    const p = spawn(cmd, argv, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '', out = '';
    p.stderr.on('data', d => { err += d; });
    p.stdout.on('data', d => { out += d; });
    const t = setTimeout(() => { err += `\nstopped after ${limit / 1000} s`; p.kill('SIGKILL'); }, limit);
    p.on('error', e => { clearTimeout(t); resolve({ code: 1, err: e.message, out }); });
    p.on('close', code => { clearTimeout(t); resolve({ code, err, out: forwardTally(out) }); });
  });
}

// The render tool call that opens a unit at a window size, runs evalJs in it,
// and writes the shot to `out`: { argv, cwd, env } for `node`.
export function toolCall(r, size, touch, out, evalJs, env = {}) {
  if (r.tool === 'wt') {
    // Nine seconds, not six: the scenarios with stand-in rows look the Activity component
    // up the moment the wait ends, and the app's boot came close enough to six
    // that Sessions and Lists sometimes found nothing to fill.
    const a = ['node/render/screenshot.mjs', r.page, '--width', String(size.width), '--height', String(size.height),
      '--wait', '9000', '--out', out];
    // UI_WORKTREE=1 renders the working tree, for checking markup before it is
    // committed; the published shots and checks render the commit.
    if (r.page === 'app/index.html' && !process.env.UI_WORKTREE) a.push('--ref', head);
    if (r.query && r.query.startsWith('#')) a.push('--hash', r.query.slice(1));
    else if (r.query) a.push('--query', r.query);
    if (r.script) a.push('--script', path.resolve(HUB, r.script));
    if (evalJs) a.push('--eval', evalJs);
    if (touch) a.push('--touch');
    // The live GitHub API off, whatever the shell has (node/render/cdn.mjs,
    // SHOT_LIVE_API): the
    // app's own reads are answered locally, and the rest would spend GitHub's
    // hourly allowance within one load and put a token prompt in the shot.
    return { argv: a, cwd: HUB, env: { ...process.env, SHOT_LIVE_API: '', ...env } };
  }
  // home's tool and budget-drs's take the same arguments, each run in its own
  // checkout, where the page path resolves.
  const target = r.page + (r.query ? '?' + r.query : '');
  const a = ['tools/screenshot.mjs', target, out, '--width', String(size.width), '--height', String(size.height),
    '--no-full', '--wait', '5000'];
  if (r.click) a.push('--click', r.click);
  if (evalJs) a.push('--eval', evalJs);
  if (touch) a.push('--touch');
  return { argv: a, cwd: TOOL_ROOT[r.tool] || HOME, env: process.env };
}

// Open a unit at a window size, run evalJs in it, and write the shot to `out`.
export async function shoot(r, size, touch, out, evalJs, env = {}) {
  const c = toolCall(r, size, touch, out, evalJs, env);
  return run('node', c.argv, c.cwd, c.env);
}

// The JPEG quality every thumbnail is written at.
export const QUALITY = 0.72;

// PNG to a JPEG of the given width, drawn in the same headless browser the
// shots came from, since this checkout carries no image library of its own.
// The focus box is in CSS pixels; the shot may be at twice that, so it is
// scaled by the PNG's width over the window's. ratio, when set, cuts the kept
// height to that fraction of the kept width.
export async function toJpeg(page, png, size, focus, out) {
  const src = 'data:image/png;base64,' + readFileSync(png).toString('base64');
  const data = await page.evaluate(async ({ src, width, ratio, focus, q }) => {
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = src; });
    const k = focus ? img.width / focus.vw : 1;
    const sx = focus ? focus.x * k : 0, sy = focus ? focus.y * k : 0;
    const sw = focus ? Math.min(focus.w * k, img.width - sx) : img.width;
    const sh = Math.min(img.height - sy, ratio ? sw * ratio : Infinity);
    const c = document.createElement('canvas');
    c.width = width; c.height = Math.round(sh * width / sw);
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q).split(',')[1];
  }, { src, width: size.thumb, ratio: size.ratio, focus, q: QUALITY });
  writeFileSync(out, Buffer.from(data, 'base64'));
}
