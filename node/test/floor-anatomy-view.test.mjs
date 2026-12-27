// The Map's drawing of what each floor panel tab reads (floor-anatomy.js), on
// the registry itself: a column per tab, a dot where a tab reads a source, a
// tap that opens a tab's flow, and a registry that could not be read.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, makeWindow, startAlpine, mount, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const PATH = 'docs/floor-anatomy.csv', CSV = readFileSync(path.join(repoRoot, PATH), 'utf8');

test('the anatomy draws every tab, says why it could not, and reads again', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
  const gh = fakeGH({ files: { [PATH]: 500 } });
  window.GH = gh.GH;
  await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/repo-address.js', 'lib/kits/diagram.js', 'lib/alpineComponents/floor-anatomy.js']);
  const failed = await mount(window, 'floorAnatomy()');
  await until(() => failed.data.err, 'the reason');
  assert.match(failed.data.err, /docs\/floor-anatomy\.csv/);
  failed.done();

  gh.files[PATH] = CSV;
  const { el, data: d } = await mount(window, 'floorAnatomy()');
  await until(() => d.rows, 'the rows');
  await tick(2);
  const tabs = [...new Set(window.Csv.rows(CSV).map((r) => r.tab))];
  assert.deepEqual([...d.tabs].map((t) => t.tab), tabs);
  assert.equal(el.querySelectorAll('[data-anatomy-kind="file"] [data-anatomy-col]').length, tabs.length);
  el.querySelector('[data-anatomy-col="new"]').click();
  await tick(2);
  assert.equal(d.pick, 'new');
  // A file of one path opens on GitHub; one named by a {placeholder} is many files.
  const files = [...el.querySelectorAll('[data-anatomy-kind="file"] tbody tr')], opens = (r) => r.querySelector('a')?.getAttribute('href');
  assert.ok(files.some(opens) && files.some((r) => /\{/.test(r.textContent)));
  for (const r of files) assert.equal(!!opens(r), !/[{}]|after a first save/.test(r.textContent), r.textContent.trim());
  assert.match(opens(files.find((r) => /session-topics/.test(r.textContent))), /\/blob\/background\//, 'a file kept off main opens on its branch');
  assert.match(opens(files.find(opens)), /^https:\/\/github\.com\/mehrlander\/[\w-]+\/blob\/main\//);
  const parts = new Set([...d.curRows].map((r) => r.part));
  for (const p of parts) assert.ok(d.anatomyFig.includes('>' + p + '<'), p + ' is in the flow');
});

test('a tab counts each source once, and the source most tabs read stands first', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
  window.GH = fakeGH({ files: { [PATH]: ['tab,label,template,pattern,departs,part,field,kind,from,key',
    'one,First,Card,List,,Head,name,file,mehrlander/web-tools:a/alone.json,', 'one,First,Card,List,,Head,date,file,mehrlander/web-tools:a/alone.json,', 'one,First,Card,List,,Head,count,file,mehrlander/web-tools:a/shared.json,', 'one,First,Card,List,,Head,total,derived,count,',
    'two,Second,Card,List,,Head,name,file,mehrlander/web-tools:a/shared.json,'].join('\n') } }).GH;
  await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/repo-address.js', 'lib/kits/diagram.js', 'lib/alpineComponents/floor-anatomy.js']);
  const { el } = await mount(window, 'floorAnatomy()');
  const text = (e) => e.textContent.replace(/\s+/g, ' ').trim();
  await until(() => el.querySelectorAll('[role="radio"]').length === 3, 'the tabs');
  assert.deepEqual([...el.querySelectorAll('[role="radio"]')].map(text), ['All floor tabs', 'First2', 'Second1']);
  assert.deepEqual([...el.querySelectorAll('[data-part="item"] th')].map(text), ['a/shared.json', 'a/alone.json']);
});
