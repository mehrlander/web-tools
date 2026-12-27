// The launcher's files, for a test: fab.js, the kits its FAB_KITS table names
// (lib/kits/fab-*.js) and the floor tabs in FLOOR_PARTS.
//
// FAB_KITS is the table itself, read from fab.js as the page reads it.
// KIT_FILES lists the kits' files, which bootstrap.mjs runs ahead of fab.js, so
// a launcher under test holds every part from the start.
// fabSource() is all their text, for a check that reads the launcher's code, and
// FabParts what a kit is handed, for one that reads a kit's markup by itself.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const read = f => readFileSync(path.join(repoRoot, f), 'utf8');
export const FRAME = 'lib/alpineComponents/fab.js';
const src = read(FRAME);
const literal = (name) => {
  const a = src.indexOf('const ' + name + ' = {');
  if (a < 0) throw new Error(name + ' not found in ' + FRAME);
  return new Function('return ' + src.slice(src.indexOf('{', a), src.indexOf('\n};', a) + 2))();
};
export const FAB_KITS = literal('FAB_KITS');
export const FLOOR_PARTS = literal('FLOOR_PARTS');
export const FLOOR_ROWS = literal('FLOOR_ROWS');   // a floor tab's first content, by selector
export const KIT_FILES = Object.values(FAB_KITS).map(k => 'lib/' + k.path);
export const PART_FILES = Object.values(FLOOR_PARTS).map(p => 'lib/' + p.file);
export const FAB_FILES = [FRAME, ...KIT_FILES, ...PART_FILES];
// What fab.js hands its kits (window.FabParts), from running it with no page.
export const FabParts = (() => { const w = {}; w.top = w; new Function('window', 'document', src)(w, { addEventListener() {} }); return w.FabParts; })();
export const kitSource = (...keys) => keys.map(k => read('lib/' + FAB_KITS[k].path)).join('\n');
export const fabSource = () => [FRAME, ...KIT_FILES].map(read).join('\n');
