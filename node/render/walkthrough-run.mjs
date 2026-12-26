#!/usr/bin/env node
// Opens a walkthrough as a phone reader would and reports each stop. Called by
// `python3 python/look-link.py test <id or link>`, which resolves an id to its
// link; that command is the one to run.
//
//   node node/render/walkthrough-run.mjs <link> [--out <dir>] [--wait <seconds>]
//
// THE PUBLISHED PAGE, NOT THIS TREE. The other tools here answer a page from
// the working tree, which is right for reviewing a change and wrong for this:
// a link is tested as its reader will open it, so the page comes from GitHub
// Pages. A branch's version of a page is tested by a link that names it, as its
// reader would open it: the toss link showing.py prints, framed or `?top`, or a
// page address with `?use=<ref>`. The card is looked for in every frame.
//
// PRIVATE READS WITHOUT A TOKEN IN THE BROWSER. The page gets a placeholder
// ghToken, which GitHub never sees: every api.github.com GET is answered here,
// with the page's Accept header, so the real credential stays outside the
// browser. What a checkout here holds is answered from git at the commit GitHub
// has (git-reads.mjs), and spends nothing. For the rest, in a cloud session
// live-proxy.mjs makes the read through the agent proxy; anywhere else `gh api`
// does, at a process per read. A request that is not a GET is aborted, whatever its host. That includes
// GraphQL, so a page that prefers it is seen on its REST path. The per-file
// `token` GitHub puts in a private file's download_url is taken out. Reads are
// answered only while the site's own page is open. A walkthrough that opens the
// app still asks GitHub for about 200 answers git does not hold, so
// live-budget.mjs is asked once, at the start, and below its floor the run does
// not begin. It is not asked again, since a refused
// read would fail a good stop. The last line says what was spent.
//
// /user AND /user/repos ALWAYS ANSWER. A cloud session's proxy refuses
// /user/repos, and an error on either sends the app to its This browser view,
// so a refusal is replaced by the site owner's login and an empty list.
//
// 401 AND 403 BECOME 404, as live-proxy.mjs answers them: the credential may
// not cover a repository the page reads, and passed on, the app takes the
// refusal for a bad token and leaves for its This browser view. The report
// names each such read, since a reader's own token may well be allowed it.
//
// ONE STOP is one card, the intro's included. Its page is settled when it has
// drawn something, shows no spinner and no aria-busy, its card has finished
// looking for its target, and either nothing has been in flight for QUIET ms
// or its text has held still for STILL ms. The second is for the app, which
// goes on reading for half a minute behind a view it has finished drawing. The
// way on is the card's own: the ringed control when the stop asks for a tap,
// then the forward arrow, and Go where a card stands for a stop on another
// page. Go is pressed twice at most, since a page that rewrites its address so
// that the kit no longer recognises it offers Go forever. A stop the card
// cannot reach is a failure, and is then opened by its own address so the
// stops after it are still tested.
//
// What comes before the in-page functions is free of a browser and is what
// node/test/walkthrough-run.test.mjs asserts.

import { execFile } from 'node:child_process';
import { mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../repo-root.mjs';
import { armTally, noteApi, noteRate } from './api-tally.mjs';
import { budgetGuard } from './live-budget.mjs';
import { gitReader } from './git-reads.mjs';
import { liveFetch } from './live-proxy.mjs';

export const SITE = 'https://mehrlander.github.io/web-tools/';
const API = 'https://api.github.com/';
const PHONE = { width: 390, height: 844 };
const QUIET = 1000;         // how long nothing may be in flight before a page counts as settled
const STILL = 2500;         // how long its text may not change, when reads are still in flight
const POLL = 200;
const AT_ONCE = { proxy: 12, gh: 12 };   // GitHub refuses a user past 100 requests at once, and tests may run side by side
const CACHE_UNDER = 4e6;    // an answer this large is read again rather than held

export function parseArgs(argv) {
  const o = { link: '', out: '', wait: 40 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') o.out = argv[++i] || '';
    else if (a === '--wait') o.wait = Number(argv[++i]);
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else if (o.link) throw new Error('one link at a time');
    else o.link = a;
  }
  if (!o.link) throw new Error('give a look link');
  if (!(o.wait > 0)) throw new Error('--wait takes a number of seconds');
  if (new URL(o.link).origin !== new URL(SITE).origin) throw new Error(`the link must open a page on ${new URL(SITE).origin}`);
  return o;
}

/** What names the run's folder: the stored id, or `link` for one that carries its steps. */
export function runName(link) {
  const m = /(?:[#&]|%23|%26)look=([\w-]+)/i.exec(link);
  return m ? m[1] : 'link';
}

/** `gh api -i` output as { status, headers, body }, or null when it holds no response. */
export function parseHttp(out) {
  const cut = out ? out.indexOf('\r\n\r\n') : -1;
  const m = cut < 0 ? null : /^HTTP\/[\d.]+ (\d+)/.exec(out.subarray(0, 40).toString('latin1'));
  if (!m) return null;
  const headers = {};
  for (const line of out.subarray(0, cut).toString('latin1').split('\r\n').slice(1)) {
    const i = line.indexOf(':');
    if (i > 0) headers[line.slice(0, i).toLowerCase()] = line.slice(i + 1).trim();
  }
  return { status: Number(m[1]), headers, body: out.subarray(cut + 4) };
}

const KEEP = /^(content-type|etag|link|last-modified|x-ratelimit-.*)$/;

/** The answer a page is given for an API GET, from GitHub's (null when there was none). */
export function answerFor(url, got) {
  const { pathname } = new URL(url);
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag, Link, X-OAuth-Scopes, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-RateLimit-Used, X-RateLimit-Resource' };
  const json = (status, body) => ({ status, headers: { ...cors, 'content-type': 'application/json', 'x-oauth-scopes': 'repo' }, body: JSON.stringify(body) });
  if (pathname === '/user' && got?.status !== 200) return json(200, { login: new URL(SITE).hostname.split('.')[0] });
  if (pathname === '/user/repos' && got?.status !== 200) return json(200, []);
  if (got?.status === 401 || got?.status === 403) return json(404, { message: `Not Found (GitHub answered ${got.status})` });
  if (!got) return json(502, { message: 'GitHub gave no answer' });
  const headers = { ...cors, 'x-oauth-scopes': 'repo' };
  for (const [k, v] of Object.entries(got.headers)) if (KEEP.test(k)) headers[k] = v;
  let body = got.body;
  if (/\/contents(\/|$)/.test(pathname) && /json/.test(headers['content-type'] || '') && body.includes('?token=')) {
    body = Buffer.from(body.toString('latin1').replace(/(raw\.githubusercontent\.com[^"\s]*?)\?token=[A-Za-z0-9]+/g, '$1'), 'latin1');
  }
  return { status: got.status, headers, body };
}

/**
 * The address that opens a walkthrough at stop j (from 0), as the kit writes it.
 * A toss link holds the framed page's fragment after an encoded #, with its &
 * encoded too, so there the stop goes at the end of that.
 */
export function stopUrl(link, page, j) {
  const here = new URL(link);
  if (/%23/i.test(here.hash) && !page) return link.replace(/%26stop=\d+/gi, '') + `%26stop=${j + 1}`;
  const keys = here.hash.replace(/^#/, '').split('&').filter(k => /^(show|tap|say|walkthrough|steps|intro|look)=/.test(k));
  const to = page ? new URL(page, SITE) : here;
  const use = here.searchParams.get('use');
  if (use && !to.searchParams.has('use')) to.searchParams.set('use', use);
  const own = to.hash.replace(/^#/, '').split('&').filter(k => k && !/^(show|tap|say|walkthrough|steps|intro|look|stop)=/.test(k));
  to.hash = [...own, ...keys, `stop=${j + 1}`].join('&');
  return to.href;
}

/** A page address without the site's prefix or the walkthrough's own keys, a framed page's included. */
export function shortUrl(href) {
  const out = String(href || '')
    .replace(/(#|&|%23|%26)(?:show|tap|say|walkthrough|steps|intro|look|stop)=(?:(?!%26|%23)[^&#])*/gi, (_, at) => (/^(#|%23)$/i.test(at) ? at : ''))
    .replace(/(#|%23)(?:&|%26)/gi, '$1').replace(/(?:#|%23)$/i, '');
  return out.startsWith(SITE) ? out.slice(SITE.length) || './' : out;
}

const ERROR_WORDS = /\b(?:40[0-9]|50[0-9])\b|not found|could ?n(?:o|')t|can(?:no|')t|cannot|failed|unable|error|no such|does ?n(?:o|')t exist/i;
const LITTLE = 700;   // visible characters, beside the error itself, under which the error is the page

const BARE = 60;      // the same, for an alert whose words do not say it is an error

/** Whether an alert a page shows is what the page came to, or one line among its content. */
export function pageError(look) {
  const all = look.errors || [], said = all.filter(t => ERROR_WORDS.test(t));
  const rest = look.text - all.join('').length;
  if (all.length && (rest < BARE || (said.length && rest < LITTLE))) return { error: (said[0] || all[0]).slice(0, 240), aside: '' };
  return { error: '', aside: (said[0] || '').slice(0, 240) };
}

// The kit's own lines for a link it could not read (lib/kits/look.js, `miss`),
// drawn on an ordinary message card.
export const UNREAD = /^This (?:link carries no steps|link\u2019s steps could not be read|page declares no walkthrough named|page\u2019s walkthroughs could not be read|walkthrough could not be (?:loaded|opened))/;

/**
 * One stop's verdict, from what was read off the page. `seen` holds:
 *   status, navError   the page load's HTTP status, or why it failed
 *   look               { text, errors, busy, spinner } read from every frame, or null
 *   card               the card (readCard, below), or null when none appeared; a
 *                      lone landing's mark counts, since it shows no card
 *   step               the step as the kit cleaned it: { page, at, say, tap, miss }
 *   slow               the page had not settled within the wait
 *   framed             the card is in a frame, as in a toss without ?top
 *   reached            '' or why the card's own controls did not get here
 *   tapped             '' or why the ringed control could not be tapped
 */
export function judge(seen) {
  const { status = 0, navError = '', look, card, step = {}, slow, reached = '', tapped = '' } = seen;
  const why = [], notes = [];
  const { error, aside } = look ? pageError(look) : { error: '', aside: '' };
  if (navError) why.push(`the page did not load: ${navError}`);
  else if (status >= 400) why.push(`the page answered HTTP ${status}`);
  else if (error) why.push(`the page shows an error: ${error}`);
  else if (look && !look.text) why.push('the page is blank');
  const page = why.length ? 'error' : slow ? 'still loading' : 'loaded';
  if (page === 'still loading') why.push(`the page was still loading after ${seen.wait} s${look?.spinner ? ', with a spinner showing' : ''}`);
  if (aside) notes.push(`the page shows an error line among its content: ${aside}`);
  if (reached && card) why.push(reached);
  let target = 'none, a message card';
  if (!card) {
    why.push('no walkthrough card appeared');
    target = 'unknown';
  } else if (step.miss || UNREAD.test(card.say)) {
    why.push(`the walkthrough could not be read: ${card.say}`);
    target = 'unknown';
  } else if (card.go) {
    why.push('the card still offers Go, so the page it opens is not the one the stop names');
    target = 'not reached';
  } else if (seen.framed && step.page && !names(seen.address, step.page)) {
    why.push(`the stop is on ${step.page}, and a framed toss stays on its one page; use a ?top link`);
    target = 'not reached';
  } else if (card.at || step.at) {
    const at = card.at || step.at;
    if (card.hidden) {
      target = `found, but hidden, ${at}`;
      why.push(`the target ${at} is on the page and hidden`);
    } else if (card.missing) {
      target = `NOT FOUND, ${at}`;
      why.push(`the target ${at} is not on the page`);
    } else if (!card.marked) {
      target = `found, not in view, ${at}`;
      why.push(`the target ${at} is out of view`);
    } else target = `found and marked, ${at}`;
    if (card.covered) why.push(card.covered);
  } else if (!step.say && !card.marked) {
    // Neither the steps nor the page says what this card is, so it is not passed.
    target = 'unknown';
    why.push('no target is marked, and the walkthrough\u2019s steps could not be read to tell whether this stop has one');
  }
  if (tapped) why.push(tapped);
  return { ok: !why.length, page, target, why, notes };
}

/**
 * What to say of the reads GitHub did not answer with 200. A 401 or 403 is this
 * session's credential, not the page, so it is always said. A 404 is often a
 * page looking for a file that need not exist, so it is said of a failed stop only.
 */
export function readNotes(refused, ok) {
  const list = (rows) => { const u = [...new Set(rows.map(x => x.path))]; return u.slice(0, 3).join(', ') + (u.length > 3 ? ` and ${u.length - 3} more` : ''); };
  const mine = refused.filter(x => x.status === 401 || x.status === 403), rest = refused.filter(x => !mine.includes(x));
  return [
    ...(mine.length ? [`this session may not read ${list(mine)}, so the page was told 404; its reader may see more`] : []),
    ...(rest.length && !ok ? [`GitHub answered ${[...new Set(rest.map(x => x.status))].join(' and ')} for ${list(rest)}`] : []),
  ];
}

// Whether an address holds the page a stop names, by its path alone.
const names = (address, page) => decodeURIComponent(address || '').includes(page.replace(/[?#].*/, ''));

/** The report as text: `run` is { name, link, stops, seconds, dir, sheet }. */
export function report(run) {
  const out = [`walkthrough ${run.name}: ${run.link.length > 200 ? run.link.slice(0, 197) + '...' : run.link}`];
  for (const s of run.stops) {
    out.push(`stop ${s.n} of ${s.of}: ${s.ok ? 'ok' : 'FAIL'}, ${s.seconds.toFixed(1)} s`,
      `  page    ${s.page}, ${s.address}`,
      `  target  ${s.target}`,
      `  card    ${s.card ? s.say || '(no text)' : 'none appeared'}`);
    for (const w of s.why) out.push(`  why     ${w}`);
    for (const w of s.notes) out.push(`  note    ${w}`);
    out.push(`  shot    ${s.shot || 'none'}`);
  }
  const bad = run.stops.filter(s => !s.ok).length;
  out.push(`${run.stops.length} stop${run.stops.length === 1 ? '' : 's'}, ${bad ? `${bad} FAILED` : 'all passed'}, ${Math.round(run.seconds)} s`);
  if (run.sheet) out.push(`contact sheet: ${run.sheet}`);
  return out.join('\n');
}

/** 0 when every stop passed, else 1; a run that held no stop is not a pass. */
export const exitCode = (run) => run.stops.length && run.stops.every(s => s.ok) ? 0 : 1;

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The contact sheet's document: each shot under its number and verdict. `src` maps a shot to an image address. */
export function sheetHtml(run, src) {
  const cells = run.stops.map(s => `<figure><figcaption class="${s.ok ? 'ok' : 'bad'}">${s.n} of ${s.of} ${s.ok ? 'ok' : 'FAIL'}`
    + `<span>${esc(s.why[0] || s.address)}</span></figcaption>${s.shot ? `<img src="${src(s.shot)}">` : ''}</figure>`).join('');
  return `<!doctype html><meta charset="utf-8"><style>/* exempt-all(standalone): drawn once into a PNG by a page that loads nothing */
body{margin:12px;font:14px/1.35 sans-serif;background:#fff;color:#111}
main{display:grid;width:max-content;grid-template-columns:repeat(${Math.min(5, Math.max(1, run.stops.length))},300px);gap:12px}figure{margin:0}
figcaption{height:58px;overflow:hidden;font-weight:700}figcaption span{display:block;font-weight:400;font-size:12px;overflow-wrap:anywhere}
.ok{color:#166534}.bad{color:#b91c1c}img{width:300px;border:1px solid #bbb;display:block}</style><main>${cells}</main>`;
}

// ── in the page ───────────────────────────────────────────────────────────
// Each function below runs in a frame, so it may use nothing from this module.

// The card as the kit drew it (lib/kits/look.js, dockBody), or null.
function readCard() {
  const dock = document.querySelector('[data-look="dock"]');
  if (!dock) return null;
  const text = (q) => (dock.querySelector(q)?.textContent || '').replace(/\s+/g, ' ').trim();
  const [, i, n] = /^(\d+) of (\d+)$/.exec(text('[data-list]')) || [null, 1, 1];
  const halo = document.querySelector('[data-look="halo"]');
  // A lone landing with nothing to say marks its target and shows no card.
  const lone = dock.style.display === 'none';
  if (lone && (!halo || halo.style.display === 'none')) return null;
  const lost = !!dock.querySelector('[data-look-anchor]');
  const failed = dock.hasAttribute('data-look-failed');
  return {
    lone, i: Number(i) - 1, n: Number(n), say: text('[data-say]'), at: text('[data-look-anchor]'),
    go: !!dock.querySelector('[data-go-page]'),
    // The last is how a kit older than 2026-12-10 says it.
    missing: lost || /^Not on this page/.test(text('[data-say]')) || [...dock.querySelectorAll('button[data-go]')].some(b => /^Go to step/.test(b.getAttribute('aria-label') || '')),
    hidden: /^Hidden on this page|, but it is hidden[.;]/.test(text('[data-say]')),
    searching: lost && !failed,
    marked: !!halo && halo.style.display !== 'none' && halo.style.visibility !== 'hidden' && !dock.querySelector('[data-mark]')?.dataset.away,
    away: dock.querySelector('[data-mark]')?.dataset.away || '',
    covered: text('[data-look-covered]'),
    wantsTap: !!dock.querySelector('[data-where]'),
  };
}

// The walkthrough's steps as the kit cleaned them, or null. A document on the
// toss's data route carries its own fragment after a second #. A branch's page
// may carry an older kit, which has fromHash alone.
async function readSteps() {
  const L = window.Look, inner = location.hash.indexOf('#', 1);
  for (const hash of [location.hash, inner > 0 ? location.hash.slice(inner) : '']) {
    const steps = hash && L ? (L.resolveHash ? (await L.resolveHash(hash))?.steps : L.fromHash?.(hash)) : null;
    if (steps) return steps;
  }
  return null;
}

function readPage() {
  // In sight: drawn, and at least partly inside the window.
  const shown = (el) => {
    const b = el.getBoundingClientRect();
    return b.width > 0 && b.height > 0 && b.bottom > 0 && b.right > 0 && b.top < innerHeight && b.left < innerWidth
      && getComputedStyle(el).visibility !== 'hidden';
  };
  const ours = '[data-look]';
  // The card and the FAB are on every page, so neither counts as its content.
  let text = document.body?.innerText || '';
  for (const e of document.querySelectorAll('[data-look="dock"],[x-data^="fab"]')) text = text.replace(e.innerText, '');
  text = text.replace(/\s+/g, ' ').trim();
  const errors = [...document.querySelectorAll('[role="alert"],.alert,.text-error')]
    .filter(e => !e.closest(ours) && shown(e)).map(e => e.innerText.replace(/\s+/g, ' ').trim()).filter(t => t.length > 8);
  return { text: text.length, ends: text.slice(0, 400) + text.slice(-400), errors: [...new Set(errors)].slice(0, 5),
    spinner: [...document.querySelectorAll('.loading,.animate-spin')].some(e => !e.closest(ours) && shown(e)),
    busy: !!document.querySelector('[aria-busy="true"],[x-cloak]') || document.readyState === 'loading' };
}

// ── the run ───────────────────────────────────────────────────────────────

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const HOW = process.env.CCR_AGENT_PROXY_ENABLED ? 'proxy' : 'gh';
const fromGit = gitReader();

/** One `gh api` read as { status, headers, body }, or null. */
const ghRead = (url, accept) => new Promise(done => {
  execFile('gh', ['api', '-i', '-H', `Accept: ${accept}`, url.slice(API.length)],
    { maxBuffer: 3e8, encoding: 'buffer', timeout: 60000 }, (_e, out) => {
      const got = parseHttp(out);
      noteApi(url, 'live-proxy');
      if (got) noteRate(got.headers);
      done(got);
    });
});

/** Throws when the hour's allowance is below the live-read floor. */
const checkBudget = () => budgetGuard(HOW === 'proxy' ? {} : { read: async () => {
  const h = (await ghRead(API + 'repos/mehrlander/web-tools', 'application/vnd.github+json'))?.headers || {};
  if (h['x-ratelimit-remaining'] == null) throw new Error('gh gave no rate-limit reading');
  return { remaining: Number(h['x-ratelimit-remaining']), limit: Number(h['x-ratelimit-limit']), reset: Number(h['x-ratelimit-reset']) * 1000 };
} }).start();

/** GitHub reads for the page, bounded, an answer under CACHE_UNDER bytes kept for the run. */
function reader() {
  const kept = new Map(), queue = [];
  let busy = 0;
  const read = { proxy: (url, accept) => liveFetch('GET', url, { accept }).then(r => r.refused ? { ...r, status: r.refused } : r),
    gh: async (url, accept) => { const g = await fromGit(url, accept); if (g) noteApi(url, 'local'); return g || ghRead(url, accept); } }[HOW];
  const pump = () => {
    while (busy < AT_ONCE[HOW] && queue.length) {
      const { url, accept, done, wanted } = queue.shift();
      if (!wanted()) { done(null); continue; }   // its page has gone
      busy++;
      read(url, accept).catch(() => null).then(got => { busy--; done(got); pump(); });
    }
  };
  return (url, accept, wanted) => {
    const key = accept + ' ' + url;
    if (kept.has(key)) return kept.get(key);
    const p = new Promise(done => { queue.push({ url, accept, done, wanted }); pump(); });
    kept.set(key, p);
    p.then(got => { if (!got || got.status !== 200 || got.body.length > CACHE_UNDER) kept.delete(key); });
    return p;
  };
}

async function walk(browser, o, dir) {
  const context = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    reducedMotion: 'reduce', serviceWorkers: 'block' });
  await context.addInitScript(() => { try { localStorage.setItem('ghToken', 'placeholder-'.repeat(3)); } catch { /* a frame with no storage */ } });
  const page = await context.newPage();
  const live = new Set();
  const read = reader();
  let quietFrom = Date.now(), nav = { status: 0, error: '' }, refused = [], blocked = 0;
  const over = (r) => { if (live.delete(r) && !live.size) quietFrom = Date.now(); };
  page.on('request', r => live.add(r));
  page.on('requestfinished', over);
  page.on('requestfailed', over);
  page.on('response', r => { if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) nav = { status: r.status(), error: '' }; });
  // A tap on a link that opens a tab leaves the walkthrough where it is.
  context.on('page', p => { if (p !== page) p.close().catch(() => {}); });

  await context.route('**/*', async route => {
    const q = route.request(), url = q.url();
    if (q.method() !== 'GET') { blocked++; return route.abort(); }
    if (!url.startsWith(API)) return route.continue();
    if (new URL(page.url()).origin !== new URL(SITE).origin) return route.abort();
    const got = await read(url, q.headers().accept || 'application/vnd.github+json', () => live.has(q));
    const a = answerFor(url, got);
    if (a.status >= 400) refused.push({ status: got?.status || a.status, path: url.slice(API.length).replace(/\?.*/, '') });
    return route.fulfill(a).catch(() => { /* the page left before its answer came */ });
  });

  const inFrame = (f, fn) => Promise.race([f.evaluate(fn).catch(() => null), sleep(5000)]);
  const card = async () => {
    for (const f of page.frames()) {
      const c = await inFrame(f, readCard);
      if (c) return { ...c, frame: f };
    }
    return null;
  };
  const look = async () => {
    const all = (await Promise.all(page.frames().map(f => inFrame(f, readPage)))).filter(Boolean);
    return all.length ? { text: all.reduce((n, x) => n + x.text, 0), errors: all.flatMap(x => x.errors), busy: all.some(x => x.busy),
      spinner: all.some(x => x.spinner), sign: all.map(x => x.text + x.ends).join('|') } : null;
  };
  const go = async (url) => {
    nav = { status: 0, error: '' };
    await page.goto(url, { timeout: o.wait * 1000, waitUntil: 'commit' }).catch(e => { nav.error = e.message.split('\n')[0]; });
  };
  // Waits until the page and its card have settled on stop j, or the wait is up.
  const settle = async (j) => {
    const t0 = Date.now();
    let c = null, l = null, lone = null, slow = true, sign = '', since = Date.now();
    while (Date.now() - t0 < o.wait * 1000) {
      await sleep(POLL);
      if (nav.error) { slow = false; break; }
      l = await look();
      // A lone landing's mark fades by itself, so it is kept once seen.
      c = await card() || lone;
      if (c?.lone && c.marked) lone = c;
      if (!l) continue;
      if (l.sign !== sign) { sign = l.sign; since = Date.now(); }
      if (l.busy || !l.text) continue;
      const calm = !live.size && Date.now() - quietFrom >= QUIET, still = Date.now() - since;
      if (l.spinner || (!calm && still < STILL)) continue;
      // With no card, or one still on another stop, wait on a little: the kit
      // reads a stored walkthrough before it draws.
      if ((!c || c.i !== j) && Date.now() - Math.max(quietFrom, since) < 4000) continue;
      if (c && c.searching) continue;
      slow = false;
      break;
    }
    return { card: c || await card() || lone, look: l || await look(), slow };
  };

  const stops = [];
  let steps = null, n = 1;
  await go(o.link);
  for (let j = 0, reached = ''; j < n; j++) {
    const t0 = Date.now();
    let s = await settle(j);
    for (let k = 0; k < 2 && s.card?.go && s.card.i === j; k++) {
      await s.card.frame.locator('[data-look="dock"] [data-go-page]').click({ timeout: 5000 }).catch(() => {});
      await sleep(500);
      s = await settle(j);
    }
    if (j && s.card?.i !== j) {
      if (stops[j - 1].card) reached = s.card ? `the forward arrow left the walkthrough on stop ${s.card.i + 1}` : 'the walkthrough was lost on the way to this stop';
      await go('about:blank');
      await go(stopUrl(o.link, steps?.[j]?.page, j));
      s = await settle(j);
    }
    const c = s.card;
    if (c && !steps) {
      steps = await inFrame(c.frame, readSteps);
      n = c.n;
    }
    const step = steps?.[j] || {};
    const seen = { status: nav.status, navError: nav.error, look: s.look, card: c, step, slow: s.slow, wait: o.wait, reached,
      framed: !!c && c.frame !== page.mainFrame(), address: page.url() };
    const shot = path.join(dir, `stop-${j + 1}.png`);
    const drew = await page.screenshot({ path: shot, timeout: 15000 }).then(() => true, () => false);
    const address = shortUrl(page.url());
    const last = j + 1 >= n;
    // The way on, a tap first where the stop asks for one. A tap on the last
    // stop is made too, since the tap is what that stop asks of its reader. A
    // walkthrough of one tap draws no hand on its card, so there the ring is
    // all that is checked.
    if (c?.wantsTap && !c.missing) seen.tapped = await tapTarget(page, c, card);
    const v = judge(seen);
    if (j && !stops[j - 1].card) v.notes.push(`opened by its own address, since stop ${j} has no card to go on from`);
    if (!j && !c) v.notes.push('with no card there is no count of stops, so any after this one were not tested');
    if (blocked) v.notes.push(`${blocked} request${blocked === 1 ? '' : 's'} other than a GET blocked`);
    v.notes.push(...readNotes(refused, v.ok));
    stops.push({ n: j + 1, of: n, ...v, address, card: !!c, say: c?.say || '', shot: drew ? shot : '', seconds: (Date.now() - t0) / 1000 });
    refused = []; blocked = 0; reached = '';
    if (last) break;
    const now = await card();
    if (now && now.i === j) {
      nav = { status: 0, error: '' };
      const at = page.url();
      const next = now.frame.locator('[data-look="dock"] button[data-go]:not([data-go^="-"])').first();
      await next.click({ timeout: 3000 }).catch(() => next.evaluate(b => b.click()).catch(() => {}));
      quietFrom = Date.now();
      for (const t = Date.now(); Date.now() - t < 1500 && page.url() === at && (await card())?.i === j;) await sleep(100);
    }
  }
  await context.close();
  return { stops };
}

// Taps the middle of the ringed control's visible part; '' when the card took it.
async function tapTarget(page, c, card) {
  const box = await c.frame.locator('[data-look="halo"]').boundingBox().catch(() => null);
  if (!box) return 'the ringed control could not be tapped: it has no place on the screen';
  const x = Math.min(PHONE.width - 1, Math.max(1, box.x + box.width / 2)), y = Math.min(PHONE.height - 1, Math.max(1, box.y + box.height / 2));
  await page.touchscreen.tap(x, y);
  for (const t = Date.now(); Date.now() - t < 2500; await sleep(150)) {
    const now = await card();
    if (!now || now.i !== c.i || !now.wantsTap) return '';
  }
  return 'tapping the ringed control did not complete the stop';
}

async function main(argv) {
  let o;
  armTally();
  try { o = parseArgs(argv); await checkBudget(); } catch (e) { console.error(`! ${e.message}`); return 2; }
  const t0 = Date.now(), name = runName(o.link);
  const dir = path.resolve(o.out || path.join(repoRoot, 'node/.preview', `walkthrough-${name}`));
  mkdirSync(dir, { recursive: true });
  for (let i = 1; i <= 51; i++) rmSync(path.join(dir, `stop-${i}.png`), { force: true });
  // Imported here, so the tests read this file without a browser installed.
  const { launch } = await import('./chromium.mjs');
  const browser = await launch({}, { log: () => {} });
  try {
    const run = { name, link: o.link, dir, ...await walk(browser, o, dir) };
    run.sheet = path.join(dir, 'sheet.png');
    const page = await browser.newPage({ viewport: { width: 324, height: 720 } });
    await page.setContent(sheetHtml(run, f => 'data:image/png;base64,' + readFileSync(f).toString('base64')));
    await (await page.$('main')).screenshot({ path: run.sheet });
    run.seconds = (Date.now() - t0) / 1000;
    writeFileSync(path.join(dir, 'report.json'), JSON.stringify(run, null, 2) + '\n');
    console.log(report(run));
    return exitCode(run);
  } catch (e) {
    console.error(`! the run stopped: ${e.message.split('\n')[0]}`);
    return 2;
  } finally { await browser.close(); }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main(process.argv.slice(2)).then(c => { process.exitCode = c; });
