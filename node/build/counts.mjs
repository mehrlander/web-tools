// counts.mjs: how a generated file stores the size of something most commits
// change: a file's lines or bytes, a document's words, a table's rows.
//
// Git merges line by line. While these were exact, two branches that edited
// one file wrote two different numbers on one line, and the pull requests
// conflicted. So a stored count is rounded to two significant figures, and
// keeps its value until the true count is more than a tenth away from it.
//
// The value therefore depends on the one already committed. A generator passes
// that one in, so a second run changes nothing, and neither does a run after a
// merge that left the count within a tenth.
// python/csv-census.py has the same rule in Python.

export const about = (n) => { const k = 10 ** Math.max(0, String(n).length - 2); return Math.round(n / k) * k; };

// The value to store for `n`, given the one stored now ('' or undefined for none).
export const keepCount = (stored, n) => {
  const s = Number(stored);
  return String(stored ?? '') !== '' && about(s) === s && Math.abs(s - n) * 10 <= n ? s : about(n);
};

// Sets the count columns of fresh rows from the rows the file holds now.
export function keepCounts(rows, stored, cols, key = 'path') {
  const was = new Map(stored.map(r => [r[key], r]));
  for (const r of rows) for (const c of cols) r[c] = keepCount(was.get(r[key])?.[c], r[c]);
  return rows;
}
