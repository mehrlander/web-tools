#!/usr/bin/env node
// Prove a page's dist build renders identically to its live gh.load chain.
//
//   node node/build/verify-build.mjs <page-path>
//
// Builds dist/<page>.js, renders the page twice with node/render/screenshot.mjs —
// once live (own code via the gh.load chain), once through the build — and
// checks three things:
//   1. both render with zero page errors,
//   2. the set of own-code scripts that loaded ok is identical,
//   3. the two PNGs are byte-identical.
// Exit 0 on parity, 1 otherwise. PNGs + logs are under node/.preview/.

import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { forwardTally } from '../render/api-tally.mjs';

const pagePath = process.argv[2];
if (!pagePath) {
  console.error('Usage: node node/build/verify-build.mjs <page-path>');
  process.exit(2);
}
const baseName = path.basename(pagePath, path.extname(pagePath));

function run(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: repoRoot, encoding: 'utf8', timeout: 150000, killSignal: 'SIGKILL' });   // as ui-recipes.mjs has it
  r.stdout = forwardTally(r.stdout);   // the render's GitHub API tally line
  if (r.status !== 0) {
    process.stdout.write(r.stdout || '');
    process.stderr.write(r.stderr || '');
    throw new Error(`${cmd} ${args.join(' ')} ${r.error ? r.error.message : 'exited ' + r.status}`);
  }
  return r.stdout;
}

async function md5(p) {
  return createHash('md5').update(await readFile(p)).digest('hex');
}

// Parse "loadedScripts ok (N)" block from a screenshot log into a sorted list.
async function okScripts(logPath) {
  const txt = await readFile(logPath, 'utf8');
  const m = txt.match(/--- loadedScripts ok \(\d+\) ---\n([\s\S]*?)\n\n/);
  if (!m) return [];
  return m[1].split('\n').map(l => l.trim()).filter(Boolean).sort();
}

console.log(`[1/3] building dist/${baseName}.js`);
run('node', ['node/build/build.mjs', pagePath]);

// One start time for both: a page that shows a clock would differ when a minute
// passes between the pictures.
const NOW = ['--now', '2026-01-02T03:04:00Z'];
console.log(`[2/3] rendering live`);
run('node', ['node/render/screenshot.mjs', pagePath, ...NOW]);

console.log(`[3/3] rendering via build`);
run('node', ['node/render/screenshot.mjs', pagePath, '--build', ...NOW]);

const livePng = path.join(repoRoot, 'node/.preview', `${baseName}.png`);
const builtPng = path.join(repoRoot, 'node/.preview', `${baseName}.build.png`);
const liveLog = path.join(repoRoot, 'node/.preview', `${baseName}.shot.log`);
const builtLog = path.join(repoRoot, 'node/.preview', `${baseName}.build.shot.log`);

const checks = [];
for (const p of [livePng, builtPng]) if (!existsSync(p)) checks.push(`missing render: ${path.relative(repoRoot, p)}`);
if (checks.length) { console.log(`\nFAIL:\n- ${checks.join('\n- ')}`); process.exit(1); }

const [liveScripts, builtScripts] = await Promise.all([okScripts(liveLog), okScripts(builtLog)]);
const scriptsEqual = liveScripts.length && JSON.stringify(liveScripts) === JSON.stringify(builtScripts);
if (!scriptsEqual) checks.push(`loadedScripts differ:\n  live:  ${liveScripts.join(', ')}\n  build: ${builtScripts.join(', ')}`);

const [a, b] = await Promise.all([md5(livePng), md5(builtPng)]);
const pixelsEqual = a === b;
if (!pixelsEqual) checks.push(`PNGs differ: live=${a} build=${b}`);

console.log('');
console.log(`page:           ${pagePath}`);
console.log(`own scripts:    ${liveScripts.length} loaded, sets ${scriptsEqual ? 'MATCH' : 'DIFFER'}`);
console.log(`render:         ${pixelsEqual ? 'byte-identical' : 'DIFFERENT'} (md5 ${a.slice(0, 12)})`);

if (checks.length) {
  console.log(`\nFAIL:\n- ${checks.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nPASS — build renders identically to the live gh.load chain.`);
