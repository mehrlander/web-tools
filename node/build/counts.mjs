// counts.mjs: how a generated file stores the size of something most commits
// change: a file's lines or bytes, a document's words, a table's rows.
//
// GitHub merges line by line, so exact counts would put two different numbers
// on one line whenever two branches edit one file. A stored count is therefore
// rounded to two significant figures, and keeps its value until the true count
// is more than a tenth away from it.
//
// The value depends on the one already committed, which a generator passes in.
// A second run changes nothing, and neither does a run after a merge that left
// the count within a tenth.
//
// --check allows a quarter. Two branches, each within a tenth, can add
// up to more once merged, and that must not fail the pull request: the next run,
// or refresh-derived.yml on main, corrects the count.
// python/csv-census.py has the same rule in Python.

export const about = (n) => { const k = 10 ** Math.max(0, String(n).length - 2); return Math.round(n / k) * k; };

// How far off a count may be, as one over this: a tenth, and a quarter.
export const TENTH = 10, QUARTER = 4;

// The value to store for `n`, given the one stored now ('' or undefined for none).
export const keepCount = (stored, n, within = TENTH) => {
  const s = Number(stored);
  return String(stored ?? '') !== '' && about(s) === s && Math.abs(s - n) * within <= n ? s : about(n);
};

// Sets the count columns of fresh rows from the rows the file holds now.
export function keepCounts(rows, stored, cols, within = TENTH) {
  const was = new Map(stored.map(r => [r.path, r]));
  for (const r of rows) for (const c of cols) r[c] = keepCount(was.get(r.path)?.[c], r[c], within);
  return rows;
}
