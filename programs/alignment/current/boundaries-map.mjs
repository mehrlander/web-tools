#!/usr/bin/env node
// The boundaries map: items the text work raises placement questions about,
// one row each in boundaries.csv beside this file. Two columns are measured:
//   project  the home project whose folder holds the path (projects/<name>/…)
//   program  the program whose `watches` list covers the path, by exact match
//            or folder prefix, among those web-tools' .web-tools.json declares
//            and web-tools-private's does when it is checked out beside this
//            one (RepoAddress.watches reads each list)
// named_by, proposed and basis are recorded by hand; their entity ids are the
// ENTITIES below.
//
//   node programs/alignment/current/boundaries-map.mjs          rewrites project and program
//   node programs/alignment/current/boundaries-map.mjs --check  exit 1 if either is stale,
//        an entity id is unknown, or a path is missing from a checkout that is present
//
// A path in mehrlander/home uses sibling home-main when that directory exists,
// otherwise sibling home. Paths are skipped when neither checkout exists.

import { readFileSync, writeFileSync, existsSync, statSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv, writeCsv } from '../../../node/build/registries-load.mjs';
import { loadKit } from '../../../node/build/kit-shim.mjs';
import { privateRoot } from '../../../node/private-root.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const hub = path.resolve(here, '../../..');
const FILE = path.join(here, 'boundaries.csv');
const COLS = ['item', 'label', 'group', 'path', 'project', 'program', 'named_by', 'proposed', 'basis'];
export const ENTITIES = ['text', 'skill-lab', 'strategic-writing', 'local-models', 'content', 'discovery', 'sessions', 'alignment'];

export function homeCheckout(hubRoot) {
  const preferred = path.resolve(hubRoot, '../home-main');
  try {
    if (statSync(preferred).isDirectory()) return preferred;
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
  }
  return path.resolve(hubRoot, '../home');
}

const checkouts = { 'mehrlander/web-tools': hub, 'mehrlander/home': homeCheckout(hub) };
const { RepoAddress } = loadKit(hub, 'lib/kits/repo-address.js');
const declared = (repo, root) => {
  const file = path.join(root, '.web-tools.json');
  if (!existsSync(file)) return [];
  const list = JSON.parse(readFileSync(file, 'utf8')).programs || [];
  return list.filter(p => p && p.name).map(p => ({ name: p.name, watches: RepoAddress.watches(p, repo) }));
};
const programs = [...declared('mehrlander/web-tools', hub),
  ...declared('mehrlander/web-tools-private', privateRoot || path.resolve(hub, '../web-tools-private'))];

export function projectOf(loc) {
  const m = /^mehrlander\/home:projects\/([^/]+)\//.exec(loc);
  return m ? m[1] : '';
}

export function programOf(loc, progs = programs) {
  const a = RepoAddress.parse(loc);
  const hit = a && progs.find(g => RepoAddress.watching(g.watches, a.repo, a.path));
  return hit ? hit.name : '';
}

const rows = parseCsv(readFileSync(FILE, 'utf8'));
const problems = [];
const fresh = rows.map(r => {
  const want = { ...r, project: projectOf(r.path), program: programs.length ? programOf(r.path) : (r.program || '') };
  for (const c of ['project', 'program']) {
    if ((r[c] || '') !== want[c]) problems.push(`${r.item}: ${c} is "${r[c] || ''}", measured "${want[c]}"`);
  }
  for (const id of [...(r.named_by || '').split(';'), r.proposed || ''].filter(Boolean)) {
    if (!ENTITIES.includes(id)) problems.push(`${r.item}: unknown entity "${id}"`);
  }
  const [repo, p] = r.path.split(/:(.*)/s);
  const root = checkouts[repo];
  if (!root) problems.push(`${r.item}: no checkout rule for ${repo}`);
  else if (existsSync(root) && !existsSync(path.join(root, p))) problems.push(`${r.item}: ${r.path} does not exist`);
  return want;
});

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  if (process.argv.includes('--check')) {
    if (problems.length) { problems.forEach(p => console.error(p)); process.exit(1); }
    console.log(`boundaries map: ${rows.length} rows current`);
  } else {
    writeFileSync(FILE, writeCsv(fresh, COLS));
    const left = problems.filter(p => !/ (project|program) is /.test(p));
    left.forEach(p => console.error(p));
    console.log(`boundaries map: wrote ${fresh.length} rows`);
    if (left.length) process.exit(1);
  }
}
