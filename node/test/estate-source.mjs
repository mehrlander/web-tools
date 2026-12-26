// The estate's files, for a test: estate.js and the parts it opens as they are wanted
// (its ESTATE_PARTS table, lib/kits/estate-*.js).
//
// ESTATE_FILES goes in startAlpine's list where estate.js would: with the parts' files
// run already, the estate opens each as it is wanted, with no loader. ESTATE_PARTS is
// the table. openEstateParts(data) opens every part on a mounted estate, or the ones
// named, so a test can call a part's method or set its state at once. bareEstate(window)
// is the component's own object with every part open and nothing mounted, over the
// window's Alpine where the test gave one.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from './bootstrap.mjs';

export const ESTATE = 'lib/alpineComponents/estate.js';
const src = readFileSync(path.join(repoRoot, ESTATE), 'utf8');
export const ESTATE_PARTS = new Function('return ' + /^const ESTATE_PARTS = (\{[^]*?\n\});/m.exec(src)[1])();
export const partFile = (key) => 'lib/' + ESTATE_PARTS[key].path;
export const ESTATE_FILES = [...Object.keys(ESTATE_PARTS).map(partFile), ESTATE];

export async function openEstateParts(data, ...keys) {
  for (const key of keys.length ? keys : Object.keys(ESTATE_PARTS))
    if (!await data.openPart(key)) throw new Error('the estate part ' + key + ' did not open: ' + data.partErr[key]);
}

export async function bareEstate(window) {
  let make;
  const Alpine = window.Alpine = { raw: (x) => x, initTree() {}, reactive: (x) => x, nextTick: (fn) => fn(), store() {}, ...window.Alpine, data: (name, fn) => { if (name === 'estate') make = fn; } };
  for (const f of ESTATE_FILES) new Function('window', 'document', 'Alpine', 'gh', 'location', readFileSync(path.join(repoRoot, f), 'utf8'))(window, window.document, Alpine, window.gh, window.location);
  window.document.dispatchEvent(new window.Event('alpine:init'));
  const data = make();
  await openEstateParts(data);
  return data;
}
