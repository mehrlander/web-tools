// The arithmetic and the report table for node/render/boot-timing.mjs, kept
// apart from the browser so node/test/boot-stats.test.mjs can check it under
// `npm test`, which stays browser-free.
//
// A load is { dcl, load, alpine, settled, capped } plus the frame figures
// (FRAMES, below). Each mark is in milliseconds from navigation start, or null
// where the page gave no such moment (a page with no Alpine never fires
// alpine:initialized); capped is true when the
// network never went quiet before the runner stopped waiting. A page's figure
// is the median over its loads, because single loads on a shared CI runner
// vary by tens of percent; the spread (slowest minus fastest) is reported
// beside it so a reader can see how far one figure can be trusted.

export const MARKS = ['dcl', 'load', 'alpine', 'settled'];

// Main-thread blocking during boot, read off the long frames the browser
// reported (long-animation-frame where Chromium has it, longtask otherwise).
// A load adds { longFrames, blockingMs, worstFrame } beside its marks, all null
// when the browser reported neither entry type.
export const FRAMES = ['longFrames', 'blockingMs', 'worstFrame'];
export const LONG = 50;

/**
 * From `frames` ([{ start, duration }], ms in page time), those that start
 * before `until`: how many ran past LONG ms, the blocking time (the sum of each
 * one's time past LONG ms, as Total Blocking Time counts it), and the longest.
 * worstFrame is null when no frame qualified.
 */
export function frameStats(frames, until = Infinity) {
  const fs = (frames || []).filter(f => Number.isFinite(f?.start) && Number.isFinite(f?.duration) && f.start < until);
  const long = fs.filter(f => f.duration > LONG);
  return {
    longFrames: long.length,
    blockingMs: long.reduce((s, f) => s + f.duration - LONG, 0),
    worstFrame: fs.length ? Math.max(...fs.map(f => f.duration)) : null,
  };
}

/** Median of the finite numbers in `xs`, or null when there are none. */
export function median(xs) {
  const v = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** Slowest minus fastest of the finite numbers in `xs`, or null when there are none. */
export function spread(xs) {
  const v = xs.filter(Number.isFinite);
  return v.length ? Math.max(...v) - Math.min(...v) : null;
}

/** Per mark, the median and spread over `loads`, plus how many loads there were. */
export function summarize(loads) {
  const out = { runs: loads.length, capped: loads.filter(l => l?.capped).length };
  for (const k of [...MARKS, ...FRAMES]) {
    const xs = loads.map(l => l?.[k]);
    out[k] = median(xs);
    out[k + 'Spread'] = spread(xs);
  }
  return out;
}

/** Milliseconds as the report shows them: "840 ms" under a second, "1.24 s" above, "–" for none. */
export function fmtMs(ms) {
  if (!Number.isFinite(ms)) return '–';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

const cell = s => String(s).replace(/\|/g, '\\|');

/**
 * The report section: a line naming the runner, then a row per page with each
 * mark's median and the spread of the settled time. `rows` is
 * [{ page, summary, error? }], `runner` a short description of the machine.
 */
export function bootTable(rows, { runner, reference } = {}) {
  const lines = ['### Boot time', '',
    `Median over each page's loads, each load in a fresh browser context, timed from navigation start, on ${runner}. ` +
    'Report only: no figure here fails this check. Timings on a shared runner vary from run to run, ' +
    'so read a change against the reference page in the same table, not against another run.' +
    (reference ? ` \`${reference}\` is measured on every run as that reference.` : ''),
    '', '| Page | Loads | DOM ready | Load | Alpine started | Settled | Settled spread | Long frames | Blocking | Worst frame |',
    '|---|---|---|---|---|---|---|---|---|---|'];
  const count = n => Number.isFinite(n) ? String(Math.round(n * 10) / 10) : '–';
  for (const r of rows) {
    if (r.error) { lines.push(`| \`${r.page}\` | | failed: ${cell(r.error)} | | | | | | | |`); continue; }
    const s = r.summary;
    const capped = s.capped ? ` (${s.capped} never went quiet)` : '';
    lines.push(`| \`${r.page}\` | ${s.runs} | ${fmtMs(s.dcl)} | ${fmtMs(s.load)} | ${fmtMs(s.alpine)} | ${fmtMs(s.settled)}${capped} | ${fmtMs(s.settledSpread)} | ` +
      `${count(s.longFrames)} | ${fmtMs(s.blockingMs)} | ${fmtMs(s.worstFrame)} |`);
  }
  lines.push('', 'DOM ready and Load are the DOMContentLoaded and load events. Alpine started is `alpine:initialized`, ' +
    'blank where the page runs no Alpine. Settled is the later of Alpine starting and the last request finishing ' +
    'before the network went quiet for half a second, which covers a `gh.load` chain that runs past the load event. ' +
    'Spread is the slowest load minus the fastest. Long frames counts the frames that started before Settled and ' +
    `ran past ${LONG} ms; Blocking sums each one's time past ${LONG} ms, as Total Blocking Time does; Worst frame is the longest. ` +
    'They read long-animation-frame entries, or longtask where the browser lacks those, and are blank where it reported neither.');
  return lines.join('\n') + '\n';
}
