// The Activity row's Token usage tab over stand-in usage extracts, so it can be shot
// without a token: the pane reads the private session store, which the sandbox
// cannot reach.
//
//   npm run shot -- app/index.html --query view=token-usage \
//     --script node/render/scenarios/token-usage-view.mjs --full
//   npm run shot -- app/index.html --query view=token-usage --width 390 --height 844 --touch \
//     --script node/render/scenarios/token-usage-view.mjs --full
//
// The extracts are the made-up ones the suite reads, node/test/fixtures/usage.
// USAGE_EXTRACTS names another folder of them instead, read through every
// level: a checkout of the session store's sessions/usage shows the real
// proportions. Such a shot holds what each session was first asked, so it
// stays out of this repository.
//
// USAGE_PANE=limit opens the Weekly limit tab; without it the view stays where
// it opened, or where a look link took it.
// USAGE_DAYS=now|7|30|0 picks the period, USAGE_UNIT=week|usd the unit,
// USAGE_SORT=<part>|next the list's order, and USAGE_SEL=<n> the nth session of
// that list.
// USAGE_NOW=<ISO time> sets the page's clock, which Continue reads; without it
// the clock is twenty minutes after the newest session's last step, so at
// least one session is warm.
// USAGE_LIMIT=<file> is the weekly limit's stretches, the suite's fixture where
// it is not given, USAGE_ACCOUNT=<file> the account's newest reading, and USAGE_LIMIT_PICK=<n> taps the nth row of that list.
// USAGE_TIP=<selector> hovers the first match, which opens its title-tip.
// USAGE_TAP=<selector> taps a match where it stands, with a finger under
// --touch and the mouse without, and prints `tap: {...}`: the page's address
// and scroll before and after, what was under the tap, what is marked and
// what the open title-tip says. USAGE_TAP_NTH=<n> picks the nth match
// (1-based); `left` picks the leftmost, which on the scatter is a dot with
// no other over it. The tap goes to the match's own place on the screen, so
// the driver scrolls nothing to reach it.
//
// The stand-in answers the two reads the view makes: the tree of
// sessions/usage, each file with its git blob sha, and a blob by that sha.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const blobSha = (bytes) => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : d.name.endsWith('.json') ? [path.join(dir, d.name)] : []));

export default async (page, ctx) => {
  const dir = process.env.USAGE_EXTRACTS || path.join(ctx.repoRoot, 'node/test/fixtures/usage');
  const files = walk(dir).sort().map((f) => {
    const bytes = fs.readFileSync(f);
    const name = path.basename(f), data = JSON.parse(bytes.toString('utf8'));
    return { name, month: String(data.day || '').slice(0, 7).replace('-', '/'), sha: blobSha(bytes), text: bytes.toString('utf8'), last: data.last_step_at || '' };
  }).filter((f) => /^\d{4}\/\d{2}$/.test(f.month));
  if (!files.length) throw new Error('token-usage-view scenario: no usage extracts under ' + dir);
  const newest = files.map((f) => Date.parse(f.last)).filter(Number.isFinite).sort((a, b) => b - a)[0];
  const now = process.env.USAGE_NOW ? Date.parse(process.env.USAGE_NOW) : newest + 20 * 60000;
  const pane = process.env.USAGE_PANE || '';
  const account = process.env.USAGE_ACCOUNT ? fs.readFileSync(process.env.USAGE_ACCOUNT, 'utf8') : '';
  const limit = fs.readFileSync(process.env.USAGE_LIMIT || path.join(ctx.repoRoot, 'node/test/fixtures/limit/stretches.json'), 'utf8');

  await page.evaluate(({ files, now, limit, account }) => {
    Date.now = () => now;
    window.TOKEN = 'FAKE';
    window.__app.hasToken = () => true;
    // A read the sandbox refuses would otherwise send the shell to its token view.
    window.__app.routeAuthFail = () => {};
    const ROOT = 'sessions/usage';
    const req = window.GH.prototype.req;
    window.GH.prototype.req = async function (p, ...rest) {
      if (String(p).startsWith('git/trees/main:' + ROOT)) return { truncated: false, tree: files.map((f) => ({ type: 'blob', path: f.month + '/' + f.name, sha: f.sha, size: f.text.length })) };
      const m = /^git\/blobs\/([0-9a-f]{40})$/.exec(String(p));
      const f = m && files.find((x) => x.sha === m[1]);
      if (!f) return req.call(this, p, ...rest);
      return { sha: f.sha, encoding: 'base64', content: window.GH.toBase64(f.text) };
    };
    const get = window.GH.prototype.get;
    window.GH.prototype.get = async function (p, ...rest) {
      if (p === 'sessions/limit/stretches.json') return { text: limit };
      if (p === 'state/account-usage.json' && account) return { text: account };
      if (p === 'state/account-usage.json') throw new Error('no snapshot in the stand-in');
      return get.call(this, p, ...rest);
    };
    window.__app.goTokenUsage();
  }, { files, now, limit, account });

  const usage = () => {
    const el = document.querySelector('[x-data="tokenUsage(tokenUsageCfg)"]');
    return el && window.Alpine.$data(el);
  };
  // Opened by its address, the pane has already tried the real store. That
  // read fails where the sandbox has no store, and where a checkout of the
  // store sits beside this one it lists the files with no blob sha and reads
  // none (node/render/cdn.mjs answers a sibling's listing that way). Either
  // way it reads again, now through the stand-in.
  await page.waitForFunction(`(${usage})() && !(${usage})().loading`, null, { timeout: 30000 });
  await page.evaluate(async ({ pane, days, unit, sort, sel, usage }) => {
    const d = new Function('return (' + usage + ')()')();
    await d.refresh();
    if (pane) d.show(pane);
    if (days) d.period(days);
    if (unit) d.units(unit);
    if (sort) d.sortBy(sort);
    if (sel) document.querySelectorAll('[data-tus]')[+sel].click();
  }, { pane, days: process.env.USAGE_DAYS || '', unit: process.env.USAGE_UNIT || '', sort: process.env.USAGE_SORT || '', sel: process.env.USAGE_SEL || '', usage: String(usage) });
  await page.waitForFunction(`(${usage})().r`, null, { timeout: 30000 });
  await page.waitForTimeout(700);
  const nth = +(process.env.USAGE_LIMIT_PICK || 0);
  if (nth && pane === 'limit') await page.evaluate((n) => document.querySelectorAll('[data-limit-row]')[n - 1]?.click(), nth);
  if (process.env.USAGE_TIP) {
    await page.locator(process.env.USAGE_TIP).first().hover({ force: true });
    await page.waitForTimeout(400);
  }
  if (process.env.USAGE_TAP) {
    const where = () => ({ address: location.href, scrollX: window.scrollX, scrollY: window.scrollY,
      scrolled: [...document.querySelectorAll('*')].filter((x) => x.scrollTop || x.scrollLeft).length });
    const before = await page.evaluate(where);
    const at = await page.evaluate(({ sel, nth }) => {
      const all = [...document.querySelectorAll(sel)].map((el) => ({ el, box: el.getBoundingClientRect() })).filter((x) => x.box.width && x.box.height);
      if (nth === 'left') all.sort((a, b) => a.box.left - b.box.left);
      const hit = all[nth === 'left' ? 0 : Math.max(0, (+nth || 1) - 1)];
      if (!hit) return null;
      const x = hit.box.left + hit.box.width / 2, y = hit.box.top + hit.box.height / 2;
      return { x, y, onScreen: y >= 0 && y <= innerHeight && x >= 0 && x <= innerWidth };
    }, { sel: process.env.USAGE_TAP, nth: process.env.USAGE_TAP_NTH || '' });
    if (!at || !at.onScreen) throw new Error('token-usage-view scenario: nothing on screen to tap for ' + process.env.USAGE_TAP);
    const touch = await page.evaluate(() => matchMedia('(hover: none)').matches);
    if (touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(600);
    const after = await page.evaluate(({ where, x, y }) => {
      const under = document.elementFromPoint(x, y);
      const picked = [...document.querySelectorAll('[data-tus][aria-selected="true"]')].map((el) => {
        const box = el.getBoundingClientRect();
        return { row: el.getAttribute('data-tus'), top: Math.round(box.top), onScreen: box.bottom > 0 && box.top < innerHeight };
      });
      const tip = document.querySelector('#wt-title-tip[data-open]');
      return { ...new Function('return (' + where + ')()')(),
        under: under ? (under.closest('[data-usage-dot]') ? 'dot ' + under.closest('[data-usage-dot]').getAttribute('data-usage-dot')
          : under.closest('[data-usage-out]') ? 'way out' : under.closest('[data-tus], [data-usage-compaction]') ? 'row' : under.tagName.toLowerCase()) : '',
        picked, faded: document.querySelectorAll('[data-usage-part].opacity-25').length,
        tip: tip ? tip.textContent : '', view: window.__app?.view || '' };
    }, { where: String(where), x: at.x, y: at.y });
    console.log('tap:', JSON.stringify({ at: { x: Math.round(at.x), y: Math.round(at.y) }, touch, before, after,
      held: before.address === after.address && before.scrollX === after.scrollX && before.scrollY === after.scrollY && before.scrolled === after.scrolled }));
  }
};
