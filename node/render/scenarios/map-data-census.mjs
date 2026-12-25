// The declared public hub inventory, opened through Map into Files. The renderer
// serves this checkout's manifest, census and source CSV; no invented estate.
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

export default async (page, { repoRoot }) => {
  const fail = (what, state) => { throw new Error('map-data-census: ' + what + ' ' + JSON.stringify(state)); };
  const noOverflow = async (where) => {
    const size = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    if (size.scroll > size.width + 1) fail(where + ' must contain horizontal scrolling', size);
  };
  // The Tables list is a part of the map with a component of its own.
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-map-part="registries"]');
    const data = el && window.Alpine.$data(el);
    return data?.mapTab === 'data' && !data.dataLoading && data.dataCensus && data.tableAll.length
      && document.querySelector('[data-map-tables] [data-table]')?.checkVisibility();
  }, null, { timeout: 30000 });
  const inventory = await page.evaluate(() => {
    const data = Alpine.$data(document.querySelector('[data-map-part="registries"]'));
    return { authed: data.hasToken(), error: data.dataErrors.join('; '),
      sources: data.dataCensus.map(s => ({ repo: s.repo, ref: s.ref, state: s.state, files: s.files.length })),
      tables: data.tableShown.length, drawn: document.querySelectorAll('[data-map-tables] [data-table]').length };
  });
  if (inventory.authed || inventory.error || inventory.sources.length !== 1 ||
      inventory.sources[0].repo !== 'mehrlander/web-tools' ||
      inventory.sources[0].state !== 'declared' || inventory.sources[0].files < 1 ||
      inventory.tables < inventory.sources[0].files || inventory.drawn < 1)
    fail('the public hub must load its declared inventory', inventory);
  await noOverflow('Data');
  const label = page.viewportSize().width < 600 ? 'phone' : 'desktop';
  const outDir = path.resolve(process.env.CENSUS_SCREENSHOT_DIR || path.join(repoRoot, 'node/.preview'));
  await mkdir(outDir, { recursive: true });
  await page.screenshot({ path: path.join(outDir, `map-data-census-${label}.png`) });

  // The header's find pill holds the list's search (data-find-hoist).
  await page.locator('#find-pill-box').focus();
  await page.locator('#find-pill-box').fill('docs/docs.csv');
  await page.waitForFunction(() => {
    const drawn = [...document.querySelectorAll('[data-map-tables] [data-table]')];
    return drawn.length === 1 && drawn[0].dataset.table === 'docs/docs.csv';
  }, null, { timeout: 10000 });
  // A table's name opens its definition, and the definition its file.
  await page.locator('[data-table="docs/docs.csv"] [data-part="title"]').click();
  await page.locator('[data-table-tip-panel]').getByRole('button', { name: 'Open in Files' }).click();
  await page.waitForFunction(() => {
    const browser = document.querySelector('[data-file-browser]');
    const files = browser && Alpine.$data(browser.parentElement);
    const viewer = browser?.querySelector('[data-slide="' + files?.at + '"] [data-file-viewer]');
    return window.__app?.view === 'files' && files?.sel === 'docs/docs.csv' &&
      viewer?.offsetParent && viewer.querySelectorAll('.tabulator-row').length > 0;
  }, null, { timeout: 30000 });
  const opened = await page.evaluate(() => {
    const browser = document.querySelector('[data-file-browser]');
    const files = Alpine.$data(browser.parentElement);
    const viewer = browser.querySelector('[data-slide="' + files.at + '"] [data-file-viewer]');
    const store = Alpine.store('browser');
    return { view: window.__app.view, path: files.sel, repo: store.repo, ref: store.ref,
      rows: viewer.querySelectorAll('.tabulator-row').length };
  });
  if (opened.repo !== inventory.sources[0].repo || opened.ref !== inventory.sources[0].ref)
    fail('Files must keep the inventory repository and ref', opened);
  await noOverflow('Files');
  console.log('CHECK OK map-data-census', JSON.stringify({ viewport: label, inventory, opened }));
};
