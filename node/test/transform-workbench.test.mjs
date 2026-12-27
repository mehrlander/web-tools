// alpineComponents/transform-workbench.js under real Alpine: what a person types
// or pastes is kept, run and handed on whole, and what could not be done is
// said. The Worker here runs the component's own worker source on this thread.
// pivot.test.mjs holds the pivot's figures and workbench-storage.test.mjs the
// saved tabs' keys.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';
import { makeWindow, mount, readerSees, repoRoot, runLib, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow();
window.GH = fakeGH().GH;
window.Papa = globalThis.Papa = Papa;
const blobs = new Map(), kits = [];
let stuck = false, noKit = '';
window.URL.createObjectURL = globalThis.URL.createObjectURL = (b) => { const u = 'blob:' + blobs.size; blobs.set(u, b); return u; };
window.URL.revokeObjectURL = globalThis.URL.revokeObjectURL = () => {};
window.Worker = globalThis.Worker = class {
  constructor(url) { this.code = blobs.get(url).text(); }
  async postMessage(data) {
    const self = { postMessage: (m) => { if (!this.ended) this.onmessage({ data: structuredClone(m) }); } };
    new Function('self', await this.code)(self);
    if (!stuck) self.onmessage({ data: structuredClone(data) });
  }
  terminate() { this.ended = true; }
};
window.gh = globalThis.gh = { load: async (f) => {
  if (noKit && f.includes(noKit)) throw new Error('offline');
  kits.push(f);
  runLib(window, 'lib/' + f);
} };
const clip = []; let copies = true;
globalThis.localStorage = window.localStorage;
Object.defineProperty(globalThis, 'Alpine', { get: () => window.Alpine });
// own way: in Node's own realm, not runLib's, since Alpine wraps what an array of another realm returns, and a wrapped row cannot go to a worker
new Function('window', readFileSync(path.join(repoRoot, 'lib/alpineComponents/transform-workbench.js'), 'utf8'))(window);
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js']);
await until(() => window.dragSplitter && window.io && window.ReportLayout && window.GzPayload, 'the kits it loads with itself');
window.io = { save: (...a) => saved.push(a) };
window.copy.text = async (t) => { if (copies) clip.push(t); return copies; };
const saved = [];

const open = async (opts = '{}') => {
  const { el, data, done } = await mount(window, `<div>${window.TransformWorkbench.panelHTML(opts)}</div>`);
  const root = el.querySelector('.tf-root');
  return { el: root, wb: Alpine.$data(root), done, sees: (sel) => readerSees(root.querySelector(sel)) };
};
const paste = async (wb, text) => { await wb.processText(text); await until(() => !wb.running, 'the run'); await tick(2); };
const plain = (v) => JSON.parse(JSON.stringify(v));
const type = (el, text) => { const t = el.querySelector('textarea'); t.value = text; t.dispatchEvent(new window.Event('input', { bubbles: true })); };

test('a bundle goes out and comes back with every column, function and output it carried', async () => {
  const { el, wb, done } = await open();
  await paste(wb, JSON.stringify([{ a: 1 }, { a: 2, late: 'x' }]));
  wb.add('rows => rows.map(r => ({ twice: r.a * 2 }))'); await wb.run();
  await wb.ensureBundle();
  await wb.toggleBndKey('src'); await wb.toggleBndKey('data_fn2');
  wb.setLower('bundle');
  await until(() => readerSees(el).includes(window.Traffic.fmtBytes(wb.bundle.length) + '\n[Copy the bundle]'), 'the size of the bundle');
  const bundle = wb.bundle, name = wb.tabs[1].name;
  assert.equal(name, 'fn2');
  const back = await open();
  await paste(back.wb, bundle);
  assert.equal(back.wb.problem, '');
  assert.deepEqual(plain(back.wb.datasets[0].rows), [{ a: 1, late: null }, { a: 2, late: 'x' }], 'the column that starts lower down is in it');
  assert.deepEqual(plain(back.wb.tabs.map((t) => [t.name, t.fixed, t.dirty])), [['identity', true, false], ['fn2', false, true]],
    'a function whose output was left out keeps its source and waits for a run');
  assert.equal(back.wb.tabs[1].fnSrc, 'rows => rows.map(r => ({ twice: r.a * 2 }))');
  await back.wb.run();
  assert.deepEqual(plain(back.wb.tabs[1].rows), [{ twice: 2 }, { twice: 4 }]);
  done(); back.done();
});

test('a damaged bundle is refused with a reason, and what was loaded stays', async () => {
  const { wb, done, sees } = await open();
  await paste(wb, '[{"a":1}]');
  await wb.processText(JSON.stringify({ fn: 'H4sIbroken', data: 'H4sIbroken' }));
  assert.match(wb.problem, /^This bundle could not be opened, so nothing was loaded/);
  await until(() => /could not be opened/.test(sees('[data-problem]')), 'the reason on the page');
  assert.equal(wb.datasets.length, 1); assert.deepEqual(plain(wb.tabs[0].rows), [{ a: 1 }]);
  await wb.processText('H4sIAAAAnotreally'); assert.match(wb.problem, /compressed text could not be opened/);
  done();
});

test('JSON, tables and words are read for what they are, and text with no rows says so', async () => {
  const cases = [
    ['{"name":"Bob","age":3}', [{ name: 'Bob', age: 3 }]],
    ['{"a":[1,2],"b":[3]}', [{ a: 1, b: 3 }, { a: 2, b: null }]],
    ['[null,{"a":1}]', [{ a: 1 }]],
    ['word\nalpha\nbeta', [{ word: 'alpha' }, { word: 'beta' }]],
  ];
  for (const [text, rows] of cases) {
    const { wb, done } = await open();
    await paste(wb, text);
    assert.deepEqual(plain(wb.datasets[0]?.rows).map((r) => ({ ...rows[0].b !== undefined && { b: null }, ...r })), rows, text);
    done();
  }
  const { wb, done } = await open();
  await paste(wb, 'name,age'); assert.match(wb.problem, /^No rows in that text/); assert.equal(wb.datasets.length, 0);
  done();
});

test('a pasted function opens as a tab, and what is typed is kept without a run', async () => {
  const { wb, el, done, sees } = await open("{ persist: true, storageKey: 'kept' }");
  const kept = () => JSON.parse(window.localStorage.getItem('kept')).tabs.map((t) => t.fnSrc);
  await paste(wb, 'rows => rows.slice(1)');
  assert.deepEqual([wb.tabs.length, wb.tabs[1].fnSrc, wb.datasets.length], [2, 'rows => rows.slice(1)', 0]);
  await paste(wb, '[{"a":1},{"a":2}]'); await wb.ensureBundle();
  wb.setActive(1); await tick(2);
  type(el, 'rows => rows.slice(0, 1)');
  assert.deepEqual(kept(), ['rows => rows', 'rows => rows.slice(0, 1)']);
  assert.equal(wb.bundle, '', 'and the bundle built from the old source is dropped');
  await wb.ensureBundle();
  assert.ok(wb.bundleObj.fn_fn2 && !wb.bundleObj.data_fn2, 'a changed function goes out without the output its old source made');
  assert.equal(await window.GzPayload.decode(wb.bundleObj.fn_fn2), 'rows => rows.slice(0, 1)');
  const set = window.Storage.prototype.setItem;
  window.Storage.prototype.setItem = () => { throw new Error('quota'); };
  type(el, 'rows => []'); window.Storage.prototype.setItem = set;
  assert.match(wb.keepsLine(), /could not keep the function tabs: quota/);
  done();
});

test('a function that returns no rows, or none that are rows, is named; $name reads an empty output', async () => {
  const { wb, done, sees } = await open();
  await paste(wb, '[{"a":1}]');
  for (const [src, err] of [['rows => { rows.length }', /returned undefined, not rows/], ['rows => 7', /returned number, not rows/]]) {
    wb.tabs[0].fixed = false; wb.active = 0; wb.tabs[0].fnSrc = src; wb.edited(); await wb.run();
    assert.match(wb.tabs[0].err, err);
  }
  wb.tabs[0].fnSrc = 'rows => []'; wb.edited(); wb.add('rows => [{ n: $identity.length }]'); await wb.run();
  assert.deepEqual(plain(wb.tabs[1].rows), [{ n: 0 }]);
  wb.active = 1; wb.tabs[1].fnSrc = 'rows => [{ n: $identity.length + 1 }]'; wb.edited(); await wb.run();
  assert.deepEqual(plain(wb.tabs[1].rows), [{ n: 1 }], 'also when only the reader was changed');
  wb.active = 0; await until(() => /returned no rows/.test(sees('[data-view-empty]')), 'the line over an empty output');
  // Its readers are marked when a tab is renamed or removed.
  await wb.run(); assert.equal(wb.tabs[1].dirty, false);
  wb.startEdit(0); wb.tabs[0].name = 'base'; wb.finishEdit();
  assert.equal(wb.tabs[1].dirty, true);
  wb.tabs[1].fnSrc = 'rows => $base'; wb.edited(); await wb.run(); assert.equal(wb.tabs[1].dirty, false);
  wb.remove(0); assert.equal(wb.tabs[0].dirty, true); await wb.run();
  assert.match(wb.tabs[0].err, /Unresolved \$ref: base/);
  done();
});

test('a reference batch is read and never run over, and a name left as it was runs nothing again', async () => {
  const { wb, done } = await open();
  await wb.loadBatches([{ name: 'look', rows: [{ k: 1 }], ref: true }, { name: 'one', rows: [{ a: 1 }] }, { name: 'two', rows: [{ a: 2 }] }]);
  wb.add('rows => rows.map(r => ({ ...r, n: $look.length }))'); await wb.run();
  assert.deepEqual(Object.keys(wb.tabs[1].outs), ['one', 'two']);
  assert.deepEqual([...wb.bundleKeyPlan()].map((p) => p.k).filter((k) => /__/.test(k)), ['data_identity__one', 'data_identity__two', 'data_fn2__one', 'data_fn2__two']);
  const outs = Alpine.raw(wb.tabs[1].outs.one);
  wb.startDsEdit(1); wb.finishDsEdit();
  assert.equal(Alpine.raw(wb.tabs[1].outs.one), outs);
  done();
});

test('Stop ends a run that would not end, and the tabs say so', async () => {
  const { wb, el, done } = await open();
  await paste(wb, '[{"a":1}]');
  wb.add('rows => { while (true); }');
  stuck = true;
  const button = el.querySelector('[data-run]'), run = wb.run();
  await until(() => button.textContent.trim() === 'Stop' && !button.disabled, 'Stop');
  button.click(); await run; stuck = false;
  assert.equal(wb.running, false);
  assert.equal(wb.tabs[1].err, 'stopped before it finished'); assert.equal(wb.tabs[1].dirty, true);
  assert.deepEqual(plain(wb.datasets[0].rows), [{ a: 1 }], 'the data is still here');
  done();
});

test('a host\'s own copy button, of the class the workbench has always served, copies its text', () => {
  const box = window.document.createElement('div');
  box.innerHTML = '<button class="btn tf-copy-btn" data-clipboard-text="[1,2]"><i></i></button><button class="btn tf-copy-btn" data-clipboard-text=""></button>';
  window.document.body.append(box);
  const from = clip.length;
  box.querySelector('i').click(); box.lastChild.click();
  assert.deepEqual(clip.slice(from), ['[1,2]']);
  box.remove();
});

test('a copy that did not happen is not marked as one, and Layout hands over the rows it shows', async () => {
  const { wb, el, done, sees } = await open();
  for (const label of ['Copy the bundle', 'Download the bundle']) assert.equal(el.querySelector(`[aria-label="${label}"]`).disabled, true, label + ' waits for a run');
  await paste(wb, JSON.stringify([{ fund: 'A', amount: 2 }, { fund: 'A', amount: 3, late: 1 }, { fund: 'B', amount: 4 }]));
  copies = false; await wb.copyResult(); await tick(2);
  assert.equal(wb.copR, false); assert.match(wb.problem, /^Nothing was copied/);
  copies = true; await wb.copyResult(); await tick(2);
  assert.equal(wb.copR, true); assert.equal(wb.problem, '');
  await until(() => !wb.copR, 'the check on the button to give way to its icon', 3000);
  assert.match(clip.at(-1), /^fund,amount,late\r\n/, 'the column the first row lacks is in the CSV');
  el.querySelector('[aria-label="Copy the transform source"]').click(); await tick(2);
  assert.equal(clip.at(-1), 'rows => rows');
  wb.pvDims = ['fund']; wb.pvMeasure = 'amount'; wb.switchTo('layout'); await tick(2);
  assert.ok(wb.rpHtml, 'the report is drawn');
  assert.equal((await wb.exportPayload('layout')).text, (await wb.exportPayload('pivot')).text);
  done();
});

test('the pivot follows new rows with as many of them, and its saved function skips what the pane skips', async () => {
  const { wb, done } = await open();
  await paste(wb, JSON.stringify([{ fund: 'A', amount: '2' }, { fund: 'B', amount: '0x10' }, { fund: 'A', amount: '600-1' }]));
  wb.pvDims = ['fund']; wb.pvMeasure = 'amount'; wb.pvAgg = 'sum'; wb.pvDraw();
  const saved = new Function('return (' + wb.pvFnSrc() + ')')()(plain(wb.tabs[0].rows));
  assert.deepEqual(saved, plain(wb.pvOut.rows));
  wb.switchTo('pivot');
  wb.tabs[0].fnSrc = 'rows => rows.map(r => ({ other: r.fund, amount: 1 }))'; wb.edited(); await wb.run(); await tick(2);
  assert.deepEqual([...wb.pvCols], ['other', 'amount']);
  assert.deepEqual([...wb.pvDims], ['other']);
  done();
});

test('a view whose kit did not load says so, and a second tap tries again', async () => {
  const { wb, done, sees } = await open(), { TableStats } = window;
  await paste(wb, '[{"a":1}]');
  window.TableStats = null; noKit = 'table-stats';
  wb.switchTo('profile');
  await until(() => /could not load/.test(sees('[data-view-empty]')), 'the reason');
  noKit = ''; wb.switchTo('profile');
  await until(() => wb.profileData.rows?.length, 'the profile');
  window.TableStats = TableStats; done();
});

// A drag, as the browser gives one: the chip taken up, then let go over a place.
const drag = (from, to) => {
  const ev = (type) => Object.assign(new window.Event(type, { bubbles: true, cancelable: true }), { dataTransfer: { setData() {}, getData: () => '', types: [], files: [] } });
  from.dispatchEvent(ev('dragstart')); to.dispatchEvent(ev('dragover')); to.dispatchEvent(ev('drop')); from.dispatchEvent(ev('dragend'));
};

test('columns dragged onto the pivot group and spread it, and Save hands over the function that makes it', async () => {
  window.__saved = [];
  const { el, wb, done } = await open('{ onSaveRecipe: (r) => window.__saved.push(r) }');
  const rows = [{ fund: 'A', year: 'y1', amount: '2' }, { fund: 'B', year: 'y1', amount: '5' }, { fund: 'A', year: 'y2', amount: '4' }];
  await paste(wb, JSON.stringify(rows));
  wb.switchTo('pivot');
  wb.pvDims = []; wb.pvColDims = []; wb.pvSetMeasure(''); wb.pvSetMeasure('amount');
  assert.equal(wb.pvAgg, 'sum', 'a measure is summed, where counting was on');
  const chip = (words) => [...el.querySelectorAll('[draggable=true]')].find((n) => n.offsetParent !== undefined && n.textContent.includes(words));
  const places = (words, at) => until(() => (chip(words)?.closest('[data-pv]')?.dataset.pv || '') === at, words + ' among the ' + (at || 'columns not used'));
  await places('fund', ''); await places('year', '');
  drag(chip('fund'), el.querySelector('[data-pv="rows"]')); await places('fund', 'rows');
  drag(chip('year'), el.querySelector('[data-pv="cols"]')); await places('year', 'cols');
  const table = () => plain(wb.pvOut.rows).map((r) => [r.fund, r.y1, r.y2, r.total]);
  assert.deepEqual(table(), [['', 7, 4, 11], ['A', 2, 4, 6], ['B', 5, '', 5]]);
  await until(() => el.querySelector('[data-title-tip^="Save this pi"]')?.style.display !== 'none', 'Save');
  el.querySelector('[data-title-tip^="Save this pi"]').click();
  const got = window.__saved[0];
  assert.deepEqual([got.kind, got.name, [...got.columns]], ['pivot', 'pivot_fund_year', ['fund', 'year', 'amount']]);
  assert.deepEqual(new Function('return (' + got.fnSrc + ')')()(rows), plain(wb.pvOut.rows));
  // Moved to the rows, then dragged back among the columns not used.
  drag(chip('year'), el.querySelector('[data-pv="rows"]')); await places('year', 'rows');
  assert.deepEqual([[...wb.pvDims], [...wb.pvColDims]], [['fund', 'year'], []]);
  drag(chip('year'), chip('amount').parentElement); await places('year', '');
  assert.deepEqual([...wb.pvDims], ['fund']);
  wb.add('rows => rows.slice(0, 1)'); await wb.run(); await tick(2);
  el.querySelector('[data-title-tip^="Save t"]:not([data-title-tip^="Save this pi"])').click();
  assert.deepEqual([window.__saved.at(-1).kind, window.__saved.at(-1).fnSrc, [...window.__saved.at(-1).outputColumns]], ['tab', 'rows => rows.slice(0, 1)', ['fund', 'year', 'amount']]);
  done();
});

test('the dimension pane finds which columns a key fixes, splits them off into tables, and shows where a pick does not hold', async () => {
  const { el, wb, done, sees } = await open();
  const rows = Array.from({ length: 12 }, (_, i) => ({ line: 'L' + i, dept: 'd' + (i % 3), deptName: 'Dept ' + (i % 3), city: 'c' + (i % 4), amount: i }));
  await paste(wb, JSON.stringify(rows));
  wb.wizOpen = true; wb.scanDims();
  const entry = [...wb.wizCands].find((c) => wb.kLabel(c) === 'dept' || wb.kLabel(c) === 'deptName');
  assert.ok(entry, 'the department is a key');
  assert.deepEqual([...entry.cols].sort(), ['dept', 'deptName']);
  // + dim makes the table, and the fact table keeps the key alone.
  wb.wizFact = true;
  wb.addDim(entry);
  await wb.run();
  const out = Object.fromEntries(wb.tabs.map((t) => [t.name, plain(t.rows)])), dim = wb.tabs.find((t) => t.dim);
  assert.deepEqual(out[dim.name].map((r) => r.deptName).sort(), ['Dept 0', 'Dept 1', 'Dept 2']);
  assert.equal(out.fact.length, 12);
  assert.equal(Object.keys(out.fact[0]).filter((c) => /dept/.test(c)).length, 1);
  // A pick by hand: dept does not fix the city, and the preview says so.
  wb.wizScanned = 0; wb.setActive(0);
  await until(() => wb.wizScanned, 'the scan the switch asks for');
  const pill = (c) => [...el.querySelectorAll('[data-title-tip^="Tap: include"]')].find((b) => b.textContent.includes(c));
  await until(() => pill('city'), 'the columns to pick');
  pill('city').click();
  const deptPill = [...el.querySelectorAll('[data-title-tip^="Tap: include"]')].find((b) => b.querySelector('span').textContent === 'dept');
  deptPill.click(); deptPill.click();
  assert.deepEqual([[...wb.pickKeys()], wb.wizPick.city], [['dept'], 1]);
  const show = el.querySelector('[data-title-tip^="Show the table this pick"]');
  await until(() => !show.disabled, 'Preview');
  show.click();
  const report = plain(wb.previewData.report)[0];
  assert.deepEqual([report.Column, report['Split keys'], report['Of keys']], ['city', 3, 3]);
  assert.match(wb.previewOn, /3 keys/);
  // Kept in the menu, and taken out of it.
  const label = 'dept + city', menu = () => [...wb.wizCands].map((c) => wb.kLabel(c));
  pill('city').click(); wb.addToMenu();
  assert.ok(menu().some((l) => l === label || l === 'city + dept'), menu().join());
  wb.removeCustom([...wb.wizCands].find((c) => c.custom));
  assert.ok(![...wb.wizCands].some((c) => c.custom));
  done();
});

test('batches are looked at one at a time or together, and one taken away leaves its rows out of what runs next', async () => {
  window.__recipes = [{ name: 'identity', scope: 'universal', fnSrc: 'rows => rows' }, { name: 'firsts', fnSrc: 'rows => rows.slice(0, 1)' }];
  const { el, wb, done } = await open('{ recipes: window.__recipes }');
  await paste(wb, '[{"a":1},{"a":2}]');
  wb.addDataset([{ a: 3 }], 'later'); wb.combine = false; wb.modeChanged(); await until(() => !wb.running, 'the run'); await tick(2);
  const shown = () => plain(wb.tabs[wb.active].rows).map((r) => r.a);
  await wb.setScope('later'); assert.deepEqual(shown(), [3]);
  await wb.setScope('__all'); assert.deepEqual(shown(), [1, 2, 3]);
  // A tag column names each row's batch, in one batch as in all of them.
  const tagged = () => plain(wb.tabs[wb.active].rows).map((r) => r.a + (r.batch || ''));
  wb.tagCol = 'batch'; await wb.modeChanged(); await until(() => !wb.running, 'the run');
  const [first, later] = wb.datasets.map((d) => d.name);
  await wb.setScope('__all'); assert.deepEqual(tagged(), ['1' + first, '2' + first, '3' + later]);
  await wb.setScope('later'); assert.deepEqual(tagged(), ['3later']);
  wb.tagCol = ''; await wb.modeChanged(); await until(() => !wb.running, 'the run');
  await wb.setScope('__all'); assert.deepEqual(tagged(), ['1', '2', '3']);
  wb.addRecipe('firsts');
  assert.deepEqual([wb.tabs[wb.active].name, wb.addableRecipes().length], ['firsts', 0]);
  await wb.run(); await wb.setScope('__all'); assert.deepEqual(shown(), [1]);
  wb.removeDataset(0);
  assert.deepEqual([plain(wb.raw).map((r) => r.a), wb.ran], [[3], false], 'gone from the input, and what was made from it with it');
  await wb.run(); await tick(2);
  assert.deepEqual(shown(), [3]);
  // A file let go over the pane is read as a paste is.
  const file = { text: async () => 'a\n9\n' }, drop = Object.assign(new window.Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: { types: ['Files'], files: [file] } });
  el.querySelector('[data-own-drop="files"]').dispatchEvent(drop);
  await until(() => plain(wb.raw).some((r) => String(r.a) === '9'), 'the file\'s rows');
  assert.equal(drop.defaultPrevented, true, 'the browser does not open it');
  done();
});

test('every page that mounts a component of lib boots through the loader', () => {
  const pages = readdirSync(path.join(repoRoot, 'pages')).filter((f) => f.endsWith('.html'));
  assert.deepEqual(pages.filter((f) => /<script[^>]+src=["'][^"']*lib\/alpineComponents\//.test(readFileSync(path.join(repoRoot, 'pages', f), 'utf8'))), []);
});
