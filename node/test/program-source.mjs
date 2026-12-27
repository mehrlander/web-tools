// The Program view's files, for a test: program.js, the kit that reads a program's
// declaration, and the parts the view opens as they are wanted (its PROGRAM_PARTS
// table, lib/kits/program-*.js).
//
// PROGRAM_FILES goes in startAlpine's list where program.js would: with the parts'
// files run already, the view opens each as it is wanted, with no loader.
// PROGRAM_PARTS is the table. openProgramParts(data) opens every part on a mounted
// view, or the ones named, so a test can call a part's method or set its state.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from './bootstrap.mjs';

export const PROGRAMS = 'lib/kits/programs.js';
export const PROGRAM = 'lib/alpineComponents/program.js';
const src = readFileSync(path.join(repoRoot, PROGRAM), 'utf8');
export const PROGRAM_PARTS = new Function('return ' + /^const PROGRAM_PARTS = (\{[^]*?\n\});/m.exec(src)[1])();
export const partFile = (key) => 'lib/' + PROGRAM_PARTS[key].path;
export const PROGRAM_FILES = [PROGRAMS, ...Object.keys(PROGRAM_PARTS).map(partFile), PROGRAM];

export async function openProgramParts(data, ...keys) {
  for (const key of keys.length ? keys : Object.keys(PROGRAM_PARTS))
    if (!await data.openPart(key)) throw new Error('the Program part ' + key + ' did not open: ' + data.partErr[key]);
}
