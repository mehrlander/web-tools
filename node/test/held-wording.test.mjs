// python/held-wording.py: what counts as held at the end of a day, and the
// shape of the file the Measures tab draws. Runs over stores made in a folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { py } from './python.mjs';

const store = files => {
  const dir = mkdtempSync(path.join(tmpdir(), 'held-'));
  for (const f of ['propositions', 'doc-holds']) mkdirSync(path.join(dir, f));
  for (const [rel, doc] of Object.entries(files)) writeFileSync(path.join(dir, rel), JSON.stringify(doc));
  return dir;
};
const run = (dir, now) => py('python/held-wording.py',
  'from pathlib import Path\nm.measure(m.spans(Path(args["dir"])), m.when(args["now"]))', { args: { dir, now } });

test('a change is held from its creation until it closes, in both stores', () => {
  const dir = store({
    'propositions/ids.json': { x: 1 },
    'propositions/1.json': { documents: [
      { status: 'held', created: '2026-12-01T12:00:00+00:00' },
      { status: 'released', created: '2026-12-09T12:00:00+00:00', closed: { at: '2026-12-10T06:00:00+00:00' } }] },
    'propositions/2.json': { title: 'no wording yet' },
    'doc-holds/a.json': { status: 'closed', created: '2026-12-01T00:00:00+00:00', closed: { at: '2026-12-02T01:00:00+00:00' } },
  });
  try {
    const out = run(dir, '2026-12-10T12:00:00Z'), day = d => out.days.find(r => r.day === d).values;
    assert.equal(out.days.length, 10, 'every day from the first change to now');
    assert.deepEqual(day('2026-12-01'), { held: 2, median_age: 0.8, older: 0 });
    assert.deepEqual(day('2026-12-02'), { held: 1, median_age: 1.5, older: 0 }, 'closed during the day, so not held at its end');
    assert.deepEqual(day('2026-12-09'), { held: 2, median_age: 4.5, older: 1 });
    assert.deepEqual(day('2026-12-10'), { held: 1, median_age: 9, older: 1 }, 'the last day is counted now, not at midnight');
    assert.deepEqual(Object.keys(out.values), Object.keys(day('2026-12-01')), 'each figure is named');
  } finally { rmSync(dir, { recursive: true }); }
});

test('a day with nothing held has no median, and a status without its date stops the run', () => {
  const closed = { status: 'released', created: '2026-12-01T01:00:00+00:00', closed: { at: '2026-12-01T02:00:00+00:00' } };
  const dir = store({ 'propositions/1.json': { documents: [closed] } });
  try {
    assert.deepEqual(run(dir, '2026-12-01T12:00:00Z').days, [{ day: '2026-12-01', values: { held: 0, median_age: null, older: 0 } }]);
    writeFileSync(path.join(dir, 'propositions/1.json'), JSON.stringify({ documents: [{ ...closed, closed: undefined }] }));
    assert.throws(() => run(dir, '2026-12-01T12:00:00Z'), /no closed\.at/);
  } finally { rmSync(dir, { recursive: true }); }
});
