// The atlas draws one map at a time, and it is the one its title and address name:
// a late answer, a failed read, Back, and a name sent before the library is in. GitHub
// is answered here, so each answer comes when the scenario says.
//
//   npm run shot -- pages/repo-atlas.html --script node/render/scenarios/repo-atlas-loads.mjs
//
// test:browser: pages/repo-atlas.html
import assert from 'node:assert/strict';

const TREES = { 'one/slow': 9, 'one/quick': 3, 'one/other': 5 };
const tree = (n) => ({ tree: Array.from({ length: n }, (_, i) => ({ path: `src/f${i}.js`, type: 'blob', size: 100 + i })) });
const ESTATE = { owner: 'one', totals: { repo_count: 1, file_count: 4, head_bytes: 400 },
  repos: [{ name: 'estate', full_name: 'one/estate', default_branch: 'main', folders: [{ folder: 'src', files: 4, bytes: 400, categories: { code: { files: 4, bytes: 400 } } }] }] };

export default async function (page) {
  const held = {}, base = page.url().split(/[?#]/)[0];
  let snapshot = 200;
  const hold = (repo) => { let go; held[repo] = new Promise((r) => { go = r; }); return () => { delete held[repo]; go(); }; };
  await page.route(/^https:\/\/api\.github\.com\//, async (route) => {
    const at = new URL(route.request().url()).pathname, repo = at.split('/').slice(2, 4).join('/');
    if (repo === 'mehrlander/web-tools') return route.fallback();   // the library's own files
    await held[repo];
    if (repo === 'mehrlander/web-tools-private') {
      return snapshot === 200 && /contents/.test(at) ? route.fulfill({ json: { content: Buffer.from(JSON.stringify(ESTATE)).toString('base64'), encoding: 'base64', sha: 'x' } })
        : route.fulfill({ status: snapshot === 200 ? 404 : snapshot, json: { message: 'held back' } });
    }
    if (!TREES[repo]) return route.fulfill({ status: 403, json: { message: 'Resource not accessible' }, headers: { 'x-ratelimit-remaining': '4999' } });
    return route.fulfill({ json: /git\/trees/.test(at) ? tree(TREES[repo]) : { default_branch: 'main' } });
  });
  const open = async (repo) => { await page.fill('#repoInput', repo); await page.fill('#refInput', ''); await page.click('#goBtn'); };
  const seen = () => page.evaluate(() => { const S = window.__atlas.S;
    return { files: S.viewRoot?.fileCount ?? 0, repo: new URLSearchParams(location.search).get('repo') || '', said: document.querySelector('#overlayMsg').innerText.trim() }; });
  const files = (n) => page.waitForFunction((want) => window.__atlas?.S.viewRoot?.fileCount === want && document.querySelector('#overlayMsg').classList.contains('hidden'), n, { timeout: 10000 });

  await page.evaluate(() => localStorage.setItem('ghToken', 'ghp_' + 'a'.repeat(36)));
  await page.goto(base + '?repo=one/quick');
  await files(3);

  // A late answer does not take the map of the repository opened since.
  const go = hold('one/slow');
  await open('one/slow');
  assert.equal((await seen()).files, 0, 'the last map goes when another is asked for');
  await open('one/other');
  await files(5);
  go();
  await page.waitForTimeout(400);
  assert.deepEqual(await seen(), { files: 5, repo: 'one/other', said: '' });

  // A repository that cannot be read leaves no other's map under its name, and says why.
  await open('one/refused');
  await page.getByText('Try again').waitFor();
  const bad = await seen();
  assert.equal(bad.files, 0);
  assert.match(bad.said, /refused the read \(403\): Resource not accessible/);
  assert.ok(await page.evaluate(() => window.__notes?.length || window.__jobs.some((j) => j.state === 'failed')), 'the failure is on record');

  // Back shows the map its address names.
  await page.goBack();
  await files(5);
  assert.equal((await seen()).repo, 'one/other');
  await page.goBack();
  await files(9);

  // The estate: the tab picked while the snapshot is out stays, and a failure is said on it.
  snapshot = 502;
  await page.click('#modeConstBtn');
  await page.click('#tabHygiene');
  await page.locator('#hygieneInner').getByText('Try again').waitFor();
  assert.match(await page.locator('#hygieneInner').innerText(), /fault of its own \(502\)/);
  snapshot = 200;
  await page.locator('#hygieneInner').getByText('Try again').click();
  await page.locator('#hygieneInner').getByText('Packfile history weight').waitFor();

  // A name sent before the library is in is opened when it is.
  let arrive = null;
  await page.route(/\/kits\/treemap\.js/, async (route) => { await new Promise((r) => { arrive = r; }); await route.fallback(); });
  await page.goto(base + '?repo=one/quick', { waitUntil: 'domcontentloaded' });
  await page.click('#wFiles');
  await open('one/other');
  while (!arrive) await page.waitForTimeout(50);
  arrive();
  await files(5);
  assert.equal(await page.inputValue('#repoInput'), 'one/other');
  assert.equal(await page.getAttribute('#wFiles', 'aria-pressed'), 'true');
}
