// A Map list is built once for a drawing. A row that asks a question of the whole
// list, such as whether it is the picked one, answers it from its own key: when
// each row built the list again, Dimensions took four times as long to open.

import test from 'node:test';
import assert from 'node:assert/strict';
import { until } from './bootstrap.mjs';
import { committed, HUB, mapPage } from './map-page.mjs';

const { Alpine, open, window } = await mapPage();
const UI = committed(...['dimensions', 'codes', 'units', 'coded', 'parts', 'instances'].map((n) => 'data/ui-units/' + n + '.csv'));

// Counts the calls to one of a part's functions.
const counted = (part, name) => {
  const own = Alpine.raw(part.$root._x_dataStack[0]), was = own[name], at = { calls: 0 };
  own[name] = function (...a) { at.calls++; return was.apply(this, a); };
  return at;
};

test('Dimensions marks the picked code, and a pick does not build the blocks again for each row', async () => {
  const m = await open('dimensions', { host: '', files: UI });
  try {
    const rows = () => [...m.el.querySelectorAll('[data-at^="dim-"][aria-pressed]')], pressed = () => rows().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.at);
    await until(() => rows().length > 20 && pressed().length, 'the codes');
    assert.deepEqual(pressed(), [rows()[0].dataset.at], 'the first is shown until one is picked');
    const heads = Object.fromEntries([...m.el.querySelectorAll('[data-map-sticky="group"] > [data-title-tip]')].map((h) => [h.textContent, h.dataset.titleTip]));
    for (const d of window.Csv.rows(UI[HUB + ':data/ui-units/dimensions.csv'])) assert.equal(heads[d.name]?.toLowerCase(), d.holds.toLowerCase() + '.', 'what ' + d.name + ' holds, on its heading');
    const built = counted(m.part, 'patGroupsOf'), last = rows().at(-1);
    last.click();
    await until(() => pressed().join() === last.dataset.at, 'the pick');
    await until(() => m.el.querySelector('[data-at="dim-detail"]')?.textContent.includes(last.querySelector('[data-part="title"]').textContent), 'its detail');
    const blocks = m.part.patDims.length;
    assert.ok(built.calls <= 4 * blocks, `${built.calls} builds for ${blocks} blocks and ${rows().length} rows`);
  } finally { m.done(); }
});
