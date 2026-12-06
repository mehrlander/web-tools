// public-github-links.test.mjs: GitHub URLs under `mehrlander` stay within the
// recognized public repositories.
//
// `web-tools` is a public repository. Linking from public code, docs, or skills
// into private `mehrlander` repositories leaves broken 404 links for public
// readers and leaks private layout details. Checking against a small public
// allowlist avoids listing any private repository names in this file.
//
// Existing legacy links sit in BASELINE below as exact per-file counts so new
// non-public GitHub URLs are blocked immediately and every cleanup batch locks
// in its lower count.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const PUBLIC_REPOS = new Set([
  'web-tools',
  'shortcut-tools',
  'wring',
  'wa-bills',
  'ise-tools',
  'alp',
  'uwmbsa',
]);

const SKIP_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico',
  '.woff', '.woff2', '.ttf', '.pdf', '.zip', '.gz',
  '.xlsx', '.docx', '.bin',
]);

// Matches GitHub repository, raw, and Pages URLs under `mehrlander`, excluding
// browser `blob:` URLs (`blob:https://mehrlander.github.io/...`).
const GITHUB_URL_RE =
  /(?<!blob:)https?:\/\/(?:(?:www\.)?github\.com\/mehrlander\/([A-Za-z0-9._-]+)|raw\.githubusercontent\.com\/mehrlander\/([A-Za-z0-9._-]+)|mehrlander\.github\.io\/([A-Za-z0-9._-]+))/gi;

function normalizeRepo(raw) {
  let name = String(raw || '').replace(/[.,;:)>"']+$/, '').toLowerCase();
  if (name.endsWith('.git')) name = name.slice(0, -4);
  return name;
}

function findPrivateGithubUrls(text) {
  const hits = [];
  const lines = String(text || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    GITHUB_URL_RE.lastIndex = 0;
    let m;
    while ((m = GITHUB_URL_RE.exec(line)) !== null) {
      const repo = normalizeRepo(m[1] || m[2] || m[3]);
      if (repo && !PUBLIC_REPOS.has(repo)) {
        hits.push({ line: i + 1, repo, url: m[0] });
      }
    }
  }
  return hits;
}

function trackedTextFiles() {
  const raw = execFileSync('git', ['-C', repoRoot, 'ls-files', '-z'], { encoding: 'utf8' });
  const out = [];
  for (const rel of raw.split('\0').filter(Boolean).sort()) {
    if (rel.startsWith('dist/')) continue;
    if (SKIP_EXT.has(path.extname(rel).toLowerCase())) continue;
    const full = path.join(repoRoot, rel);
    try {
      if (!statSync(full).isFile()) continue;
    } catch {
      continue;
    }
    out.push({ rel, full });
  }
  return out;
}

// Legacy files still carrying non-public `mehrlander` GitHub URLs, grouped by
// area, paired with their exact match count so counts can only shrink.
const BASELINE = new Map([
  // Programs (moving to the private registry repository)
  ['programs/alignment/README.md', 3],
  ['programs/alignment/current/pages.md', 3],
  ['programs/alignment/future/pages.md', 1],
  ['programs/alignment/manager.md', 1],
  ['programs/content/manager.md', 1],
  ['programs/discovery/README.md', 6],
  ['programs/discovery/manager.md', 3],
  ['programs/sessions/README.md', 1],
  ['programs/sessions/manager.md', 3],
  ['programs/testing/README.md', 6],

  // Documentation
  ['docs/APP.md', 1],
  ['docs/CONSTELLATION.md', 6],
  ['docs/CONVERSATION.md', 2],
  ['docs/TRACKER.md', 2],
  ['docs/case-studies.md', 2],
  ['docs/column-primitives.md', 3],
  ['docs/envelopes/inspection.md', 2],
  ['docs/envelopes/user-call.md', 1],
  ['docs/envelopes/workbook-extract.md', 2],
  ['docs/environment/capabilities.md', 1],
  ['docs/environment/container.md', 1],
  ['docs/environment/testing.md', 1],
  ['docs/locators.md', 1],
  ['docs/manifest.md', 2],
  ['docs/pdf-structure.md', 1],
  ['docs/probes.md', 1],
  ['docs/registries.md', 1],
  ['docs/text-content.md', 11],
  ['docs/text-tools.md', 3],

  // Skills
  ['skills/default/CONVERSATION.md', 2],
  ['skills/exemplars/SKILL.md', 2],
  ['skills/find-session/SKILL.md', 2],
  ['skills/inquiries/SKILL.md', 2],
  ['skills/office-scripts-shape-ui/SKILL.md', 2],
  ['skills/outlining/questions.md', 1],
  ['skills/outlining/tree.md', 1],
  ['skills/power-query/SKILL.md', 3],
  ['skills/process-improvement/SKILL.md', 2],
  ['skills/tasks/SKILL.md', 1],
  ['skills/tend/SKILL.md', 5],
  ['skills/user-calls/SKILL.md', 1],
  ['skills/work-caster/SKILL.md', 1],
  ['skills/writing-sprint/SKILL.md', 2],

  // Root and folder READMEs
  ['CLAUDE.md', 2],
  ['desktop/README.md', 2],
  ['node/README.md', 1],
  ['pages/cat-map/README.md', 1],
  ['pages/drop/README.md', 1],
  ['pages/guides/README.md', 1],
  ['research/README.md', 1],

  // Archive
  ['archive/json-viewers/README.md', 1],
  ['archive/skills/question-margin/SKILL.md', 1],

  // Runtime-coupled desktop checks (prefix-spoofing boundary check and private checkout test)
  ['desktop/Checks/Program.cs', 1],
  ['desktop/Checks/lenovo-inventory-checks.py', 2],
]);

test('findPrivateGithubUrls allows public repos and blob URLs, and flags non-public GitHub URLs', () => {
  const owner = 'mehr' + 'lander';
  const pubSample = [
    `https://github.com/${owner}/web-tools/blob/main/README.md`,
    `https://github.com/${owner}/shortcut-tools`,
    `https://github.com/${owner}/Wring`,
    `https://github.com/${owner}/wa-bills`,
    `https://raw.githubusercontent.com/${owner}/web-tools/main/app/index.html`,
    `https://${owner}.github.io/web-tools/app/`,
    `blob:https://${owner}.github.io/abc`,
  ].join('\n');
  assert.deepEqual(findPrivateGithubUrls(pubSample), []);

  const privSample = [
    `https://github.com/${owner}/secret-repo/blob/main/a.md`,
    `https://raw.githubusercontent.com/${owner}/secret-repo/main/f.json`,
    `https://${owner}.github.io/secret-repo/page.html`,
    `https://github.com/${owner}/secret-repo.git`,
  ].join('\n');
  assert.deepEqual(
    findPrivateGithubUrls(privSample).map(h => [h.line, h.repo]),
    [[1, 'secret-repo'], [2, 'secret-repo'], [3, 'secret-repo'], [4, 'secret-repo']],
  );
});

test('no tracked file introduces a non-public mehrlander GitHub URL beyond BASELINE', () => {
  const failures = [];
  for (const { rel, full } of trackedTextFiles()) {
    const hits = findPrivateGithubUrls(readFileSync(full, 'utf8'));
    const limit = BASELINE.get(rel) ?? 0;
    if (hits.length > limit) {
      const sample = hits.slice(0, 5).map(h => `${rel}:${h.line} ${h.url}`).join('\n  ');
      failures.push(`${rel}: found ${hits.length} (limit ${limit})\n  ${sample}`);
    }
  }
  assert.deepEqual(failures, [], failures.join('\n'));
});

test('every BASELINE entry still exists and matches its exact count', () => {
  const tracked = new Map(trackedTextFiles().map(f => [f.rel, f.full]));
  const drift = [];
  for (const [rel, expected] of BASELINE) {
    const full = tracked.get(rel);
    if (!full) {
      drift.push(`${rel}: listed in BASELINE (${expected}) but missing from tracked files; remove the entry`);
      continue;
    }
    const actual = findPrivateGithubUrls(readFileSync(full, 'utf8')).length;
    if (actual !== expected) {
      drift.push(`${rel}: BASELINE has ${expected}, actual is ${actual}; update BASELINE to ${actual || 'remove entry'}`);
    }
  }
  assert.deepEqual(drift, [], drift.join('\n'));
});
