// The viewer's files, for a test: viewer.js, and the kits that draw the modes it
// does not (its VIEW_KITS table, lib/kits/viewer-*.js).
//
// VIEW_KITS is that table. A page runs a kit when one of its modes is first
// opened. joinViewKits(window) runs them all, or the ones named, and joins them
// to the registry there, so a test can read a mode's render() or a member such as
// drawSheet without knowing which file holds it.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, runLib } from './bootstrap.mjs';

export const VIEWER = 'lib/alpineComponents/viewer.js';
const src = readFileSync(path.join(repoRoot, VIEWER), 'utf8');
const table = /^const VIEW_KITS = (\{[^]*?\n\});/m.exec(src)[1];
export const VIEW_KITS = new Function('return ' + table)();
export const kitFile = (key) => 'lib/' + VIEW_KITS[key].path;

export async function joinViewKits(window, ...keys) {
  for (const key of keys.length ? keys : Object.keys(VIEW_KITS)) {
    runLib(window, kitFile(key));
    await window.ViewRegistry.joinKit(key);
  }
}
