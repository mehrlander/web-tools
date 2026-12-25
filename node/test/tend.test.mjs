// node/test/tend.test.mjs
// Verifies the /tend portable skill (skills/tend/SKILL.md) and its cross-registration.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';

const SKILL_PATH = path.join(repoRoot, 'skills', 'tend', 'SKILL.md');

test('skills/tend/SKILL.md exists, has valid frontmatter, zero em dashes, and a tiered process', () => {
  assert.ok(existsSync(SKILL_PATH), 'skills/tend/SKILL.md must exist on disk');
  const content = readFileSync(SKILL_PATH, 'utf8');
  assert.ok(!content.includes('\u2014'), 'tend SKILL.md must contain zero em dashes');
  assert.match(content, /^---\r?\nname:\s*tend\b/, 'frontmatter must declare name: tend');
  assert.match(content, /description:\s*>-?\s+Cultivate a workspace/, 'frontmatter must declare description');
  assert.match(content, /disable-model-invocation:\s*true/, 'frontmatter must disable unprompted invocation');
  for (const stream of ['Branches', 'Pull requests', 'Snags', 'Inquiries']) {
    assert.match(content, new RegExp(`^## ${stream}$`, 'm'), `must define the ${stream} stream`);
  }
  for (const tier of ['Act', 'Find', 'Propose']) {
    assert.match(content, new RegExp(`\\*\\*${tier}:\\*\\*`), `must place actions in the ${tier} tier`);
  }
  assert.match(content, /\*\*Owner only:\*\*/, 'must name what only the owner decides');
});

test('tend SKILL.md names commands and paths that exist', () => {
  const content = readFileSync(SKILL_PATH, 'utf8');
  for (const p of ['python/stranded-triage.py', 'lib/kits/findings.js']) {
    assert.ok(content.includes(p), `tend SKILL.md should name ${p}`);
    assert.ok(existsSync(path.join(repoRoot, p)), `${p} named by tend SKILL.md must exist`);
  }
});

test('tend writes findings with its own script and offers no branch deletion', () => {
  const content = readFileSync(SKILL_PATH, 'utf8');
  assert.ok(existsSync(path.join(repoRoot, 'skills', 'tend', 'findings.py')), 'skills/tend/findings.py must exist');
  for (const cmd of ['findings.py check', 'findings.py candidates', 'findings.py add', 'findings.py update']) {
    assert.ok(content.includes(cmd), `tend SKILL.md should name ${cmd}`);
  }
  for (const sub of new Set([...content.matchAll(/findings\.py ([a-z]+)/g)].map(m => m[1]))) {
    const r = spawnSync('python3', ['skills/tend/findings.py', sub, '--help'], { cwd: repoRoot, encoding: 'utf8' });
    assert.equal(r.status, 0, `findings.py ${sub}: ${r.stderr}`);
  }
  assert.doesNotMatch(content, /push origin --delete|delete a (?:merged|novel|content)/, 'no tier may offer a branch deletion');
});

test('relative markdown links in tend SKILL.md resolve on disk', () => {
  const text = readFileSync(SKILL_PATH, 'utf8');
  const dir = path.dirname(SKILL_PATH);
  const LINK_RE = /\[[^\]]*\]\(([^)\s]+)\)/g;

  for (const [, target] of text.matchAll(LINK_RE)) {
    if (/^(?:https?:|mailto:|#)/.test(target)) continue;
    const cleanTarget = target.split('#')[0];
    if (!cleanTarget) continue;
    const resolved = path.resolve(dir, cleanTarget);
    assert.ok(existsSync(resolved),
      `${path.relative(repoRoot, SKILL_PATH)} links to non-existent path: ${target} (resolved to ${resolved})`);
  }
});

test('docs/docs.csv does not contain docs/TENDING.md (relocated to home chron)', () => {
  const docsCsv = parseCsv(readFileSync(path.join(repoRoot, 'docs', 'docs.csv'), 'utf8'));
  const row = docsCsv.find(d => d.path === 'docs/TENDING.md');
  assert.equal(row, undefined, 'docs/docs.csv must not contain docs/TENDING.md');
});

test('docs/portable.csv registers tend skill', () => {
  const portableCsv = parseCsv(readFileSync(path.join(repoRoot, 'docs', 'portable.csv'), 'utf8'));
  const skillRow = portableCsv.find(p => p.path === 'skills/tend/SKILL.md');
  assert.ok(skillRow, 'docs/portable.csv must contain a skill row for skills/tend/SKILL.md');
  assert.equal(skillRow.kind, 'skill');
  assert.equal(skillRow.command, '/portable:tend');
  assert.equal(skillRow.use, 'plugin');

  const docRow = portableCsv.find(p => p.path === 'docs/TENDING.md');
  assert.equal(docRow, undefined, 'docs/portable.csv must not contain docs/TENDING.md');
});

test('.claude-plugin/marketplace.json registers ./tend in portable plugin skills', () => {
  const marketplace = JSON.parse(readFileSync(path.join(repoRoot, '.claude-plugin', 'marketplace.json'), 'utf8'));
  const portable = marketplace.plugins.find(p => p.name === 'portable');
  assert.ok(portable, 'portable plugin must be declared in marketplace.json');
  assert.ok(portable.skills.includes('./tend'), 'portable plugin skills must include ./tend');
});

test('tend SKILL.md names only scripts that sit beside it, and says deletion only to refuse it', () => {
  const content = readFileSync(SKILL_PATH, 'utf8');
  const dir = path.dirname(SKILL_PATH);
  const named = [...content.matchAll(/(?<!\[)`([\w-]+\.(?:py|mjs|js|sh))`(?!\]\()/g)].map(m => m[1]);
  assert.ok(named.length > 0, 'the skill should name at least one script beside it');
  for (const f of named) assert.ok(existsSync(path.join(dir, f)), `tend SKILL.md names ${f}, which is not in skills/tend/`);
  const sentences = content.split(/(?<=[.!?])\s+/).filter(s => /\bdelet/i.test(s));
  assert.equal(sentences.length, 1, `only the refusal may mention deletion: ${sentences.join(' | ')}`);
  assert.match(sentences[0], /Tend deletes no branch and proposes no deletion\./);
});
