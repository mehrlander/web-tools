// counts.mjs: how a registry a person also writes in stores a size that most
// commits change: a document's words (docs/docs.csv), a script's lines
// (docs/harness.csv).
//
// The sizes are written on main while branches add and edit rows beside them,
// and GitHub merges line by line. A stored count is therefore rounded to two
// significant figures and keeps its value until the true count is more than a
// tenth away from it, so a row on main seldom changes under a branch.
//
// The value depends on the one already committed, which a generator passes in,
// so a second run changes nothing. python/csv-census.py has the same rule in
// Python, for repositories whose branches commit their own census.

export const about = (n) => { const k = 10 ** Math.max(0, String(n).length - 2); return Math.round(n / k) * k; };

// A file's lines, the empty text after a last newline not counted as one.
export const countLines = (text) => text.split('\n').length - (text === '' || text.endsWith('\n') ? 1 : 0);

// The value to store for `n`, given the one stored now ('' or undefined for none).
export const keepCount = (stored, n) => {
  const s = Number(stored);
  return String(stored ?? '') !== '' && about(s) === s && Math.abs(s - n) * 10 <= n ? s : about(n);
};
