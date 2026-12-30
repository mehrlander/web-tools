// The concept-index tool: tiering, the handle test, and the two check findings.
// Fixture-driven so the assertions do not move when the repo's own prose does.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { put, scratch } from './scratch-git.mjs'

const VOCAB = join(dirname(fileURLToPath(import.meta.url)),
  '../../skills/concept-index/vocab.py')

function fixture () {
  return put(scratch('concept-index-'), {
    'docs/HUB.md': [
      '# Hub',
      '',
      'A **stage link** moves a fileset across repos.',
      'The **guide region** is the managed part of a PR body.',
      ''
    ].join('\n'),
    // Reuse across files is what separates a term from one-off emphasis.
    'docs/USE.md': [
      '# Use',
      '',
      'Open the stage link, then read the guide region.',
      'The stage link is token-gated; the guide region is not.',
      'A stage link and a guide region travel together.',
      ''
    ].join('\n'),
    // A phrase referenced as though established but declared nowhere.
    'docs/DRIFT.md': [
      '# Drift',
      '',
      'The render harness owns this. The render harness is loaded first.',
      'Everything routes through the render harness.',
      ''
    ].join('\n'),
    'docs/OTHER.md': 'The render harness again, and the render harness once more.\n'
  })
}

function index (root) {
  const out = join(root, 'idx.json')
  execFileSync('python3', [VOCAB, 'index', root, '--output', out, '--hub', 'docs/HUB.md'],
    { encoding: 'utf8' })
  return JSON.parse(readFileSync(out, 'utf8'))
}

function check (root, text, extra = []) {
  const out = execFileSync('python3',
    [VOCAB, 'check', '--index', join(root, 'idx.json'), '--json', ...extra],
    { input: text, encoding: 'utf8' })
  return JSON.parse(out)
}

test('a term declared in a hub doc is canonical', () => {
  const root = fixture()
  const idx = index(root)
  const tier = Object.fromEntries(idx.terms.map(t => [t.term, t.tier]))
  assert.equal(tier['stage link'], 'canonical')
  assert.equal(tier['guide region'], 'canonical')
})

test('a hub term also declared outside the hub stays canonical and is declared only in the hub', () => {
  const root = fixture()
  writeFileSync(join(root, 'docs/ELSE.md'),
    'Here a **stage link** is something else entirely.\n')
  const idx = index(root)
  const t = idx.terms.find(x => x.term === 'stage link')
  assert.equal(t.tier, 'canonical')
  assert.deepEqual(t.declared_in, ['docs/HUB.md'])
})

// In a git checkout the files come in name order, so ELSE.md is read first.
test('the gloss of a hub term is the hub\'s sentence, whichever file is read first', () => {
  const root = fixture()
  writeFileSync(join(root, 'docs/ELSE.md'),
    'Here a **stage link** is something else entirely.\n')
  execFileSync('git', ['-C', root, 'init', '-q'])
  execFileSync('git', ['-C', root, 'add', '-A'])
  const t = index(root).terms.find(x => x.term === 'stage link')
  assert.match(t.gloss, /moves a fileset across repos/)
})

test('a hub path that does not exist stops the index rather than emptying the tier', () => {
  const root = fixture()
  assert.throws(() => execFileSync('python3',
    [VOCAB, 'index', root, '--output', join(root, 'idx.json'), '--hub', 'docs/GONE.md'],
    { encoding: 'utf8', stdio: 'pipe' }), /no such hub.*docs\/GONE\.md/)
})

test('a phrase referenced but never declared lands in assumed', () => {
  const root = fixture()
  const idx = index(root)
  const tier = Object.fromEntries(idx.terms.map(t => [t.term, t.tier]))
  assert.equal(tier['render harness'], 'assumed')
})

test('check flags a bare term and clears a handled one', () => {
  const root = fixture()
  index(root)
  const bare = check(root, 'Use the stage link to move it.')
  assert.deepEqual(bare.terms_unhandled.map(t => t.term), ['stage link'])

  const handled = check(root, 'Use the [stage link](https://example.com) to move it.')
  assert.equal(handled.terms_unhandled.length, 0)
})

test('a fenced code block is a demonstration, not prose', () => {
  const root = fixture()
  index(root)
  const fenced = check(root, ['Here is the output:', '', '```', 'the stage link', '```', ''].join('\n'))
  assert.equal(fenced.terms_unhandled.length, 0)
})

test('check reports a repo file named without a link, and not one inside a link', () => {
  const root = fixture()
  index(root)
  const bare = check(root, 'See docs/HUB.md for the rule.')
  assert.deepEqual(bare.paths_unlinked.map(p => p.path), ['docs/HUB.md'])

  const linked = check(root, 'See [docs/HUB.md](https://example.com/docs/HUB.md) for the rule.')
  assert.equal(linked.paths_unlinked.length, 0)
})

test('--repo turns a finding into an openable URL', () => {
  const root = fixture()
  index(root)
  const res = check(root, 'See docs/HUB.md.', ['--repo', 'owner/name', '--ref', 'main'])
  assert.equal(res.paths_unlinked[0].url,
    'https://github.com/owner/name/blob/main/docs/HUB.md')
})

// The reader's common-ground table steers the check both ways.
function known (root, rows) {
  const path = join(root, 'common-ground.csv')
  writeFileSync(path, ['kind,target,at,grade,by,graded_on,as_of,evidence,note', ...rows, ''].join('\n'))
  return path
}

test('--known: a term graded bare is not flagged even when used without a handle', () => {
  const root = fixture()
  index(root)
  const k = known(root, ['term,stage link,,bare,walk,2026-09-21,,,'])
  const res = check(root, 'Use the stage link to move it.', ['--known', k])
  assert.equal(res.terms_unhandled.length, 0)
})

test('--known: a term graded by-location is flagged whatever its tier, and carries the grade', () => {
  const root = fixture()
  index(root)
  // render harness is assumed-tier and below the frequency floor; the reader's grade overrides both.
  const k = known(root, ['term,render harness,,by-location,walk,2026-09-21,,,'])
  const res = check(root, 'The render harness owns this.', ['--known', k])
  assert.deepEqual(res.terms_unhandled.map(t => [t.term, t.reader]), [['render harness', 'by-location']])

  const linked = check(root, 'The [render harness](https://example.com) owns this.', ['--known', k])
  assert.equal(linked.terms_unhandled.length, 0)
})

test('--known: a located grade (non-blank at) does not steer the check', () => {
  const root = fixture()
  index(root)
  const k = known(root, ['term,stage link,docs/,bare,walk,2026-09-21,,,'])
  const res = check(root, 'Use the stage link to move it.', ['--known', k])
  assert.deepEqual(res.terms_unhandled.map(t => t.term), ['stage link'])
})

test('a file is found by its name alone, or under a folder that starts with a dot', () => {
  const root = put(fixture(), { '.github/workflows/test.yml': 'on: push\n', 'docs/a/README.md': 'a\n', 'docs/b/README.md': 'b\n' })
  index(root)
  const named = (text) => check(root, text).paths_unlinked.map(p => p.path)
  assert.deepEqual(named('I changed USE.md and the hub.'), ['docs/USE.md'])
  assert.deepEqual(named('The run in .github/workflows/test.yml failed.'), ['.github/workflows/test.yml'])
  assert.deepEqual(named('Read README.md, which two folders have, and the test of 3.14.'), [])
  assert.deepEqual(named('See [USE.md](https://example.com/docs/USE.md).'), [])
})

test('only a parenthesis right after the mention explains a term', () => {
  const root = fixture()
  index(root)
  const terms = (text) => check(root, text).terms_unhandled.map(t => t.term)
  for (const text of ['Open the stage link, then wait.', 'Open the stage link: it works.', 'Open the stage link. A second stage link (a link that moves files) is explained.']) {
    assert.deepEqual(terms(text), ['stage link'], text)
  }
  assert.deepEqual(terms('Open the stage\nlink (a link that moves files).'), [])
})
