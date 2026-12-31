// screenshot.mjs interaction scenario: a version a link chooses runs with the
// saved GitHub token only where GitHub says it is the repository's own
// (lib/own-version.js), in a toss and on a page at ?use=.
//
//   node node/render/screenshot.mjs pages/toss-render.html \
//     --script node/render/scenarios/version-gate.mjs
//
// GitHub's answers are made up here, by commit; nothing reaches the live API.
// The page at each commit says what it could read of the token. The picture is
// a stranger's commit, drawn without it.
//
// test:browser: pages/toss-render.html
const REPO = 'mehrlander/web-tools', THEIRS = 'someone/web-tools';
const id = (c) => c.repeat(12);
const COMMITS = {
  [id('a')]: { why: 'on main', main: 0, token: true },
  [id('b')]: { why: 'in a pull request from a branch of ours', pulls: [[REPO, REPO]], token: true },
  [id('c')]: { why: 'in a pull request from a stranger\'s copy', pulls: [[THEIRS, REPO]], says: /Anyone may have written it/ },
  [id('d')]: { why: 'where a stranger\'s copy merged our branch', pulls: [[REPO, THEIRS]], says: /Anyone may have written it/ },
  [id('e')]: { why: 'GitHub does not answer about', down: true, says: /could not be asked[\s\S]*HTTP 503[\s\S]*Reload to ask again/ },
};
const PAGE = '<!doctype html><title>gate</title><p id="saw">running</p><script>'
  + 'let saw; try { saw = localStorage.getItem("ghToken"); } catch (e) { saw = "refused"; } document.getElementById("saw").textContent = saw;</script>';

export default async function (page) {
  const asked = [], ok = (name, is, got) => { console.log(`ASSERT ${is ? 'ok  ' : 'FAIL'} ${name}`); if (!is) throw new Error(`${name}: ${got}`); };
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers: { 'access-control-allow-origin': '*' } });
  await page.route(/api\.github\.com\/repos\/mehrlander\/web-tools\/(compare|commits\/\w+\/pulls)/, (route) => {
    const url = route.request().url(), c = COMMITS[Object.keys(COMMITS).find((k) => url.includes(k))] || {};
    // The gate's own questions; the launcher compares a pin with its branch the other way round.
    if (/\.\.\.[0-9a-f]{12}\?|\/pulls$/.test(url)) asked.push(url.split('/web-tools/')[1]);
    if (c.down) return json(route, 503, {});
    if (url.includes('/compare/')) return json(route, 200, { ahead_by: url.includes('/compare/main...') ? c.main ?? 2 : 2 });
    return json(route, 200, (c.pulls || []).map(([head, base]) => ({ head: { repo: { full_name: head } }, base: { repo: { full_name: base } } })));
  });
  await page.route(/\/contents\/pages\/__gate\.html/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: PAGE }));
  await page.evaluate(() => localStorage.setItem('ghToken', 'the-token'));
  const origin = await page.evaluate(() => location.origin + location.pathname);

  const toss = async (sha) => {
    asked.length = 0;
    await page.goto('about:blank');
    await page.goto(`${origin}#gh=${REPO}@some/branch@${sha}:pages/__gate.html`, { waitUntil: 'load' });
    await page.waitForFunction(() => /^blob:/.test(document.getElementById('frame').src), null, { timeout: 15000 });
    const frame = await (await page.$('#frame')).contentFrame();
    await frame.waitForFunction(() => document.getElementById('saw')?.textContent !== 'running', null, { timeout: 15000 });
    return { saw: await frame.textContent('#saw'), line: await page.evaluate(() => (says => says.classList.contains('hidden') ? '' : says.textContent)(document.getElementById('says'))) };
  };
  for (const [sha, c] of Object.entries(COMMITS)) {
    const got = await toss(sha);
    ok(`a commit ${c.why}: ${c.token ? 'has the token' : 'runs without it, and the page says so'}`,
      c.token ? got.saw === 'the-token' && !got.line : got.saw === 'refused' && c.says.test(got.line), JSON.stringify(got));
    const again = await toss(sha);
    ok(`  opened again, ${c.token ? 'nothing is asked' : 'it is asked about again'}`, c.token ? !asked.length && again.saw === 'the-token' : asked.length, asked.join(' '));
  }

  // A page at ?use=: the bundle or the loader of a stranger's commit never starts.
  const app = origin.replace(/pages\/toss-render\.html$/, '');
  for (const [path, sha] of [['app/index.html', id('c')], ['pages/turn.html', id('c')], ['pages/audit-render.html', id('e')]]) {
    await page.goto(`${app}${path}?use=${sha}`, { waitUntil: 'load' });
    await page.waitForFunction(() => /does not get to use your saved GitHub token/.test(document.body.textContent), null, { timeout: 15000 });
    ok(`${path}?use= at a commit nobody vouched for says why, and loads no library`, await page.evaluate(() => !window.GH));
  }
  await toss(id('c'));
}
