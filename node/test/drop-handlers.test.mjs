// A drop handler takes only the drags it uses. The cue grammar
// (inquiries/app-link-drop-jur75f.md, question 8): a zone prevents
// the default, and so lights and keeps the drop, only for the kinds of drag
// it reads, tested on dataTransfer.types, or while its own internal drag is
// in flight. Every other drag passes through to the page or to the app,
// whose cue says what the drop will do. A zone that takes every drag on
// purpose says so with `data-own-drop`, which the app reads.
//
// This check reads source, not a browser. It flags a `dragenter`,
// `dragover` or `drop` handler that calls preventDefault() unconditionally
// (an Alpine `.prevent` modifier, or a call in the handler with no condition
// before it), unless its element carries `data-own-drop`. A handler that calls a
// named function is not followed into it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { repoRoot as root } from '../repo-root.mjs';

const DIRS = ['app', 'lib', 'pages'];
const walk = (d) => readdirSync(d).flatMap(n => {
  const p = path.join(d, n);
  if (statSync(p).isDirectory()) return n === 'node_modules' || n === 'vendor' ? [] : walk(p);
  return /\.(html|js)$/.test(n) ? [p] : [];
});
const files = DIRS.flatMap(d => walk(path.join(root, d)));

const line = (src, i) => src.slice(0, i).split('\n').length;
// The opening tag around an attribute: back to its `<`, forward to the next
// line that starts a new tag, which is enough for an attribute check.
const tagAround = (src, i) => {
  const start = src.lastIndexOf('<', i);
  let next = src.indexOf('\n', i);
  if (next < 0) next = src.length;
  const rest = src.slice(next, next + 1200);
  const stop = rest.search(/\n\s*<|>\s*\n/);
  return src.slice(start, next + (stop < 0 ? rest.length : stop + 2));
};

// Whether a handler's text calls `v`.preventDefault() with no condition before it.
const prevents = (text, v) => {
  const [before, ...rest] = text.split(v + '.preventDefault()');
  return rest.length > 0 && !/\bif\b|&&|\|\||\?/.test(before);
};

export function findUnguarded(src) {
  const out = [];
  // Alpine: @drop.prevent, x-on:dragover.prevent="…", @dragover="…".
  const attr = /(?:@|x-on:)(dragenter|dragover|drop)((?:\.[\w-]+)*)(?:="([^"]*)")?/g;
  for (let m; (m = attr.exec(src));) {
    const [, ev, mods, body = ''] = m;
    const unconditional = /\.prevent\b/.test(mods) || prevents(body, '$event');
    if (!unconditional) continue;
    if (/data-own-drop/.test(tagAround(src, m.index))) continue;
    out.push({ at: line(src, m.index), ev, text: m[0].slice(0, 80) });
  }
  // addEventListener('dragover', e => e.preventDefault()) and its block form.
  const lis = /addEventListener\(\s*['"](dragenter|dragover|drop)['"]\s*,\s*(?:async\s*)?(?:\(?\s*(\w+)\s*\)?|function\s*\(\s*(\w+)\s*\))\s*(?:=>)?\s*(\{?)/g;
  for (let m; (m = lis.exec(src));) {
    const v = m[2] || m[3];
    // The handler's text: to the `})` that closes a block, else to the line's end.
    const after = src.slice(m.index + m[0].length).split(m[4] ? /\}\s*[,)]/ : '\n')[0].replace(/\/\/[^\n]*/g, '');
    if (prevents(after, v)) out.push({ at: line(src, m.index), ev: m[1], text: m[0].slice(0, 80) });
  }
  return out;
}

test('the check flags an unguarded prevent and passes a guarded one', () => {
  assert.equal(findUnguarded('<div @dragover.prevent @drop.prevent="x($event)">').length, 2);
  assert.equal(findUnguarded(`<div @dragover="if ($event.dataTransfer.types.includes('Files')) $event.preventDefault()">`).length, 0);
  assert.equal(findUnguarded('<div data-own-drop="files text"\n  @dragover.prevent>').length, 0);
  assert.equal(findUnguarded("el.addEventListener('dragover', ev => ev.preventDefault());").length, 1);
  assert.equal(findUnguarded("el.addEventListener('dragover', ev => { if (ok(ev)) ev.preventDefault(); });").length, 0);
  assert.equal(findUnguarded("w.addEventListener('drop', (e) => {\n  e.preventDefault();").length, 1);
  assert.equal(findUnguarded('<div @drop="hot = false; $event.preventDefault()">').length, 1);
  assert.equal(findUnguarded("w.addEventListener('drop', (e) => {\n  hot = false;\n  e.preventDefault();\n});").length, 1);
});

test('no inline drop handler in app, lib and pages prevents every drag without data-own-drop', () => {
  const found = files.flatMap(f => findUnguarded(readFileSync(f, 'utf8'))
    .map(h => `${path.relative(root, f)}:${h.at} ${h.text}`));
  assert.deepEqual(found, [], 'A drop handler prevents every drag. Test dataTransfer.types (or an own-drag flag) before preventDefault(), or mark a zone that takes every drag with data-own-drop:\n' + found.join('\n'));
});
