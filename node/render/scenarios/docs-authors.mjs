// Docs contributor marks and the Author filter, using the real resolver over
// an indexed history fixture. DOCS_AUTHOR picks claude, codex, gemini or unknown.
// Main history and held edits are separate from the sessions holding calls.
import held from './docs-held-marks.mjs';
const AUTHOR = process.env.DOCS_AUTHOR || '';
export default async (page) => {
  console.log('docs-authors: loading held fixture');
  await held(page);
  console.log('docs-authors: installing contributor index');
  await page.evaluate(async (author) => {
    if (!window.DocAuthors) await window.gh.load('kits/doc-authors.js');
    const el = document.querySelector('[x-data^="docsHeld("]');
    if (!el) throw new Error('Docs list did not mount');
    const d = window.Alpine.$data(el), repo = 'mehrlander/web-tools', other = 'mehrlander/home';
    // A direct Docs address can mount before held() installs its API fixture.
    d.calls = await window.UserCalls.list();
    const main = {
      'docs/code-layers.md': ['claude', 'codex'],
      'docs/APP.md': ['codex'],
      'docs/CONVERSATION.md': ['codex', 'gemini'],
      'docs/loader.md': ['claude'],
      'docs/environment/testing.md': ['gemini', 'unknown'],
    };
    const refs = Object.fromEntries([...new Set(d.calls.map((c) => c.file.split('@')[1].split(':')[0]))]
      .map((ref, i) => [ref, { sha: 'held' + i, base: 'main1', complete: true,
        files: ref === 'docs/docs' ? { 'docs/code-layers.md': ['gemini'] } : {} }]));
    d.cfg.activity = () => ({ [repo]: { openPRs: Object.entries(refs).map(([head, r], i) => ({ head, headSha: r.sha, number: 100 + i, draft: true })), branchPRs: [] } });
    d.authorsIndex = Object.freeze({ repos: {
      [repo]: { sha: 'main1', authorship: { version: 1, main: { sha: 'main1', complete: true, files: main }, refs } },
      [other]: { sha: 'home1', authorship: { version: 1, main: { sha: 'home1', complete: true, files: { 'docs/field-notes.md': ['gemini'] } }, refs: {} } },
    } });
    d.docIndex = { [repo]: new Map([
      ['docs/code-layers.md', 2000], ['docs/APP.md', 1694], ['docs/CONVERSATION.md', 1400],
      ['docs/loader.md', 700], ['docs/environment/testing.md', 900],
    ]), [other]: new Map([['docs/field-notes.md', 400]]) };
    d.programs = { fixture: [
      { name: 'content', watches: window.RepoAddress.watches({ watches: ['docs/'] }, repo) },
      { name: 'sessions', watches: window.RepoAddress.watches({ watches: ['docs/'] }, other) },
    ] };
    d.programsAt++;
    d.hubDocs = [...d.docIndex[repo]].map(([path, words]) => ({ path, words }));
    d.authorsAt++;
    d.buildDocRows();
    d.setPick('held', ''); d.setPick('repo', ''); d.setPick('program', ''); d.setPick('author', author);
    d.setBy(['repo', 'folder']);
  }, AUTHOR);
  await page.waitForSelector('[data-docs-authors] svg', { timeout: 10000 });
  console.log('docs-authors: testing Author filter');
  await page.waitForTimeout(500);
  const docs = page.locator('[x-data^="docsHeld("]');
  const filters = page.locator('[data-docs-filters]');
  await filters.locator('[data-docs-pick="author:"]').click();
  await filters.locator('[data-docs-pick="author:gemini"]').click();
  const picked = await docs.evaluate((el) => {
    const d = Alpine.$data(el);
    return { keys: d.shown.map((r) => r.authors), address: new URLSearchParams(location.search).get('author') };
  });
  if (!picked.keys.length || picked.keys.some((a) => !a.includes('gemini')) || picked.address !== 'gemini') throw new Error('Author membership or URL failed');
  await filters.locator('[data-docs-pick="author:"]').click();
  console.log('docs-authors: testing author grouping');
  await docs.evaluate((el) => {
    const d = Alpine.$data(el);
    d.setBy(['author', 'repo']);
  });
  await page.waitForTimeout(200);
  const grouped = await page.evaluate(() => ({
    host: Alpine.$data(document.querySelector('[x-data="waiting({ mode: \'docs\' })"]')).docOrder,
    list: Alpine.$data(document.querySelector('[x-data^="docsHeld("]')).order,
  }));
  if (!grouped.host.length || new Set(grouped.host).size !== grouped.host.length || JSON.stringify(grouped.host) !== JSON.stringify(grouped.list)) throw new Error('Author groups did not publish the unique document order');
  await docs.evaluate((el, author) => {
    const d = Alpine.$data(el);
    d.setBy(['repo', 'folder']);
    d.setPick('author', author);
  }, AUTHOR);
  if (!AUTHOR) await page.evaluate(() => __app.goDocs('documents', { item: 'doc:mehrlander/web-tools:docs/CONVERSATION.md' }));
  console.log('docs-authors: checking settled rows');
  await page.waitForTimeout(300);
  await page.evaluate((author) => {
    const rows = [...document.querySelectorAll('[data-docs-row]')].filter((r) => r.offsetParent);
    const result = {
      filters: [...document.querySelectorAll('[data-docs-filter]')].map((f) => f.dataset.docsFilter),
      rows: rows.length,
      holderless: rows.filter((r) => r.dataset.held === 'no').map((r) => ({
        name: r.querySelector('[data-docs-name]')?.textContent,
        marks: r.querySelectorAll('[data-docs-authors] svg').length,
        tip: r.querySelector('[data-docs-authors]')?.getAttribute('aria-label'),
      })),
      fakeHolderMarks: document.querySelectorAll('[data-docs-sessions] svg').length,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
    const wanted = author ? ['author'] : ['held', 'repo', 'program', 'author'];
    if (!wanted.every((k) => result.filters.includes(k)) || !result.rows || result.fakeHolderMarks) throw new Error('Contributor presentation failed: ' + JSON.stringify(result));
    if (result.overflow > 1) throw new Error('Docs overflows: ' + JSON.stringify(result));
    console.log('DOCS-AUTHORS ' + JSON.stringify(result));
  }, AUTHOR);
};
