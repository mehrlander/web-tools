// Exercise item addressing through the legacy entry's redirect into the direct viewer.
// node node/render/screenshot.mjs pages/data-view.html --hash "item=README.md"
//   --script node/render/scenarios/data-view-item.mjs
// The inline demo envelope supplies three files without a remote data fixture.
//
// test:browser: pages/data-view.html --hash item=README.md

export async function exerciseItems(page, label) {
  const settled = async (file) => {
    await page.waitForFunction((name) => {
      const root = window.__tossSurface?.root, host = root?.firstElementChild;
      const state = host && window.Alpine?.$data(host);
      const viewer = root?.querySelector('#dv-viewer')?.__viewer;
      return state?.error || (state?.items?.length === 3 && viewer?.file === name && !viewer.viewLoading);
    }, file);
    return page.evaluate(() => {
      const root = window.__tossSurface.root;
      const state = window.Alpine.$data(root.firstElementChild);
      const viewer = root.querySelector('#dv-viewer')?.__viewer;
      const hash = location.hash, split = hash.indexOf('#', 1);
      return { sel: state.sel, error: state.error, hash, prefix: split < 0 ? hash : hash.slice(0, split),
        fragment: split < 0 ? '' : hash.slice(split + 1), file: viewer?.file || '', mode: viewer?.mode || '',
        direct: !window.__tossFrame && root.ownerDocument === document };
    });
  };
  const check = (name, passed, value) => {
    if (!passed) throw new Error(label + ': ' + name + ': ' + JSON.stringify(value));
    console.log('ASSERT PASS ' + label + ': ' + name + ': ' + JSON.stringify(value));
  };

  const named = await settled('README.md');
  check('the legacy address reaches Toss with a direct data host',
    new URL(page.url()).pathname.endsWith('/pages/toss-render.html') && named.direct && named.prefix === '#data=inline', named);
  check('name form opens item 2 in its declared preview mode',
    named.sel === 2 && named.file === 'README.md' && named.mode === 'preview' && named.error === '', named);

  const base = page.url().split('#')[0] + named.prefix + '#';
  const at = async (fragment, file) => {
    // A new document avoids reusing item state or racing Toss's hash-change reload.
    await page.goto('about:blank');
    await page.goto(base + fragment, { waitUntil: 'load' });
    return settled(file);
  };
  const indexed = await at('item=1', 'shape.json');
  check('index form opens item 1', indexed.sel === 1 && indexed.file === 'shape.json' && indexed.error === '', indexed);

  const missed = await at('item=nope.txt', 'contributions.csv');
  check('an unknown item falls back to item 0 without an error', missed.sel === 0 && missed.error === '', missed);
  check('a miss corrects the item address', new URLSearchParams(missed.fragment).get('item') === 'contributions.csv', missed);

  await at('item=0&keep=me', 'contributions.csv');
  const before = await page.evaluate(() => history.length);
  const choose = async (name) => {
    await page.locator('[x-data^="dataView("]').getByRole('button', { name, exact: true }).click();
    return settled(name);
  };
  const written = await choose('README.md');
  check('clicking an item writes its name into the nested fragment',
    new URLSearchParams(written.fragment).get('item') === 'README.md' && written.prefix === '#data=inline', written);
  check('the neighboring fragment key survives', new URLSearchParams(written.fragment).get('keep') === 'me', written);
  await choose('shape.json');
  await choose('contributions.csv');
  const after = await page.evaluate(() => history.length);
  check('three item clicks add no back-stack entries', before === after, { before, after });
  await choose('README.md');
}

export default async function (page) { await exerciseItems(page, 'legacy Data View entry'); }
