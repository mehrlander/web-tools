// The three documents under docs/ that the portable plugin loads into every session: the
// invoke-default hook instructs the session to invoke /portable:default, which reads them. A word in
// any is a cost paid at every session start, which is the argument PR #509
// made when it cut the injected documents to their declarations, and PR #634
// extended when it retired the injection hook and CONVENTIONS.md. What remains
// always-loaded is CLAUDE.md (ceilinged in claude-md.test.mjs) and these three.
// WORKING-MANDATE.md joined on 2026-12-24, until then a section of the default
// skill's SKILL.md.
//
// The mechanism changed on 2026-09-12 and the cost did not. web-tools
// @-imported both until then; nothing imports them now and the plugin delivers
// them instead, so the per-session price is the same and so is the ceiling.
// QUALIFIED-WRITING.md gained one here the same day: it had been a section of
// CLAUDE.md, covered by that file's ceiling, and splitting it out had quietly
// moved always-loaded words out from under any limit at all.
//
// If the ceiling fails, look to trim redundant state details, enforced rules,
// or duplicated content. Raising the limit requires user approval.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const read = (p) => readFileSync(path.join(repoRoot, p), 'utf8');
const words = (s) => s.split(/\s+/).filter(Boolean).length;

const under = (file, limit) => () => {
  const n = words(read(file));
  assert.ok(n < limit, `${file} is ${n} words, over its ${limit}-word ceiling. ` +
    'It loads at every session start. Trim it. Raising the limit requires user approval.');
};

// 354 words when set (2026-12-24).
test('docs/WORKING-MANDATE.md stays under its ceiling', under('docs/WORKING-MANDATE.md', 450));

// 216 words when set (2026-09-12), four rules and a scope line; the ceiling
// leaves room to explain a rule without room to grow a second document.
test('docs/QUALIFIED-WRITING.md stays under its ceiling', under('docs/QUALIFIED-WRITING.md', 600));

// 1,461 words when set (2026-09-09); the ceiling sits a stretch of growth
// above that. The way under it is cutting, not moving material into a file
// made only to hold it.
test('docs/CONVERSATION.md stays under its ceiling', under('docs/CONVERSATION.md', 1800));
