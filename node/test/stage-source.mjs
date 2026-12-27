// The Stage's files, for a test: stage.js, the two kits it is made over, and the
// parts it opens as they are wanted (its STAGE_PARTS table, lib/kits/stage-*.js).
//
// STAGE_FILES goes in startAlpine's list where stage.js would: with the parts' files
// run already, the Stage opens each as it is wanted, with no loader. STAGE_PARTS is
// the table. openStageParts(data) opens every part on a mounted Stage, or the ones
// named, so a test can call a part's method or set its state at once.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from './bootstrap.mjs';

export const STAGE = 'lib/alpineComponents/stage.js';
export const STAGE_KITS = ['lib/kits/stage-link.js', 'lib/kits/stage-intake.js'];
const src = readFileSync(path.join(repoRoot, STAGE), 'utf8');
export const STAGE_PARTS = new Function('return ' + /^const STAGE_PARTS = (\{[^]*?\n\});/m.exec(src)[1])();
export const partFile = (key) => 'lib/' + STAGE_PARTS[key].path;
export const STAGE_FILES = [...STAGE_KITS, ...Object.keys(STAGE_PARTS).map(partFile), STAGE];

export async function openStageParts(data, ...keys) {
  for (const key of keys.length ? keys : Object.keys(STAGE_PARTS))
    if (!await data.openPart(key)) throw new Error('the Stage part ' + key + ' did not open: ' + data.partErr[key]);
}
