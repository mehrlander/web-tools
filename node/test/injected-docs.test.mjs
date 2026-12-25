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

// 1,461 words when set (2026-09-09); the ceiling sits a stretch of growth above
// that. The way under it is cutting, not moving material into a file made only
// to hold it: surfacing-extended.md, the file this message used to name, was
// deleted on 2026-10-07.
const LIMIT = 1800;

// 216 words when set (2026-09-12), four rules and a scope line; the ceiling
// leaves room to explain a rule without room to grow a second document.
const WRITING_LIMIT = 600;

// 354 words when set (2026-12-24).
const MANDATE_LIMIT = 450;

test('docs/WORKING-MANDATE.md stays under its ceiling', () => {
  const n = words(read('docs/WORKING-MANDATE.md'));
  assert.ok(n < MANDATE_LIMIT,
    `docs/WORKING-MANDATE.md is ${n} words, over its ${MANDATE_LIMIT}-word ` +
    'ceiling. It loads at every session start beside CONVERSATION.md. Trim it. ' +
    'Raising the limit requires user approval.');
});

test('docs/QUALIFIED-WRITING.md stays under its ceiling', () => {
  const n = words(read('docs/QUALIFIED-WRITING.md'));
  assert.ok(n < WRITING_LIMIT,
    `docs/QUALIFIED-WRITING.md is ${n} words, over its ${WRITING_LIMIT}-word ` +
    'ceiling. It loads at every session start beside CONVERSATION.md. Trim it. ' +
    'Raising the limit requires user approval.');
});

test('docs/CONVERSATION.md stays under its ceiling', () => {
  const n = words(read('docs/CONVERSATION.md'));
  assert.ok(n < LIMIT,
    `docs/CONVERSATION.md is ${n} words, over its ${LIMIT}-word ceiling. It loads ` +
    'at every session start. Trim it. ' +
    'Raising the limit requires user approval.');
});
