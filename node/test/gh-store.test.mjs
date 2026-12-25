// gh-store.js — the Contents-API savers on GH.prototype. save() writes text
// (UTF-8), saveBytes() writes raw bytes; both base64 the content into the PUT.
// These run the IIFE against a minimal GH stub that records the PUT body, then
// decode that body to prove the encoding round-trips (UTF-8 for text, byte-exact
// for binary) and that write conflicts (409) recover by refetching the SHA and
// retrying, with a bounded number of attempts against a branch that keeps
// taking other commits.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, withBase64, withReads } from './bootstrap.mjs';

const src = readFileSync(path.join(repoRoot, 'lib/gh-store.js'), 'utf8');
const b64ToBytes = (b64) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

// A GH whose req() records each PUT; `failPuts` makes the first N PUTs throw a
// conflict (a stale SHA, or the branch advancing mid-commit) so the retry path
// is exercised, after which get() supplies the current SHA.
function makeGH({ failPuts = 0, lsRows = [{ name: 'todo.json', sha: 'cursha' }] } = {}) {
  const puts = [];
  const reads = [];   // every sha refetch: the opts it was made with
  const delays = [];
  let failed = 0;
  function GH() {}
  GH.FRESH = { cache: 'no-store' };
  GH.prototype.req = async function (p, opts) {
    if (opts && opts.method === 'DELETE') { puts.push({ path: p, body: JSON.parse(opts.body), method: 'DELETE' }); return {}; }
    if (!opts || !opts.body) { reads.push({ path: p, opts }); return { sha: 'cursha' }; }
    const body = JSON.parse(opts.body);
    puts.push({ path: p, body });
    if (failed < failPuts) { failed++; const e = new Error('conflict'); e.status = 409; throw e; }
    return { content: { sha: 'newsha' } };
  };
  GH.prototype.get = async function (p, opts) { reads.push({ path: p, opts, kind: 'file' }); return { sha: 'cursha' }; };
  // The recovery prefers the parent directory's listing, which carries every
  // entry's sha and none of their bytes; `lsRows` lets a test withhold the row
  // and prove the fall-back to the file read still works.
  GH.prototype.ls = async function (p, opts) {
    reads.push({ path: p, opts, kind: 'dir' });
    if (lsRows === null) throw Object.assign(new Error('not a directory'), { status: 415 });
    return lsRows;
  };
  // save() encodes through gh-api.js's GH.toBase64, which a real GH carries.
  const window = withReads({ GH: withBase64(GH) });
  // Record backoff with fixed jitter, then resume asynchronously without waiting.
  const timer = (callback, delay) => {
    delays.push(delay);
    queueMicrotask(callback);
  };
  const math = Object.assign(Object.create(Math), { random: () => 0.5 });
  new Function('window', 'setTimeout', 'Math', src)(window, timer, math);
  return { gh: new GH(), puts, reads, delays, window };
}

test('saveBytes writes byte-exact content', async () => {
  const { gh, puts } = makeGH();
  const bytes = new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x00, 0xff]);
  await gh.saveBytes('bin/a.bin', bytes, 'add a.bin');
  assert.equal(puts.length, 1);
  assert.equal(puts[0].path, 'contents/bin/a.bin');
  assert.equal(puts[0].body.message, 'add a.bin');
  assert.deepEqual([...b64ToBytes(puts[0].body.content)], [...bytes]);
});

test('saveBytes accepts an ArrayBuffer too', async () => {
  const { gh, puts } = makeGH();
  await gh.saveBytes('x', new Uint8Array([1, 2, 3]).buffer);
  assert.deepEqual([...b64ToBytes(puts[0].body.content)], [1, 2, 3]);
});

test('save writes UTF-8 text', async () => {
  const { gh, puts } = makeGH();
  await gh.save('n.txt', 'héllo · 世界');
  const text = new TextDecoder().decode(b64ToBytes(puts[0].body.content));
  assert.equal(text, 'héllo · 世界');
});

test('save serializes a non-string value as pretty JSON', async () => {
  const { gh, puts } = makeGH();
  await gh.save('c.json', { a: 1 });
  assert.equal(new TextDecoder().decode(b64ToBytes(puts[0].body.content)), '{\n  "a": 1\n}');
});

test('a 409 recovers by refetching the SHA and retrying', async () => {
  const { gh, puts, reads, delays } = makeGH({ failPuts: 1 });
  await gh.saveBytes('p', new Uint8Array([7]));
  assert.equal(puts.length, 2, 'one failed PUT, one retry');
  assert.equal(puts[1].body.sha, 'cursha', 'retry carries the refetched SHA');
  assert.equal(reads.length, 1, 'the conflict refetches the SHA once');
  assert.deepEqual(delays, [], 'the first retry is immediate');
});

test('a strict save hands a 409 back instead of writing over the newer version', async () => {
  const { gh, puts, reads, delays } = makeGH({ failPuts: 1 });
  await assert.rejects(gh.save('docs/a.md', 'mine', 'm', { sha: 'readsha', strict: true }),
    (e) => e.status === 409);
  assert.equal(puts.length, 1, 'no second PUT');
  assert.equal(puts[0].body.sha, 'readsha', 'the PUT named the sha the caller read');
  assert.equal(reads.length, 0, 'no sha refetch, which is what the overwrite would have used');
  assert.deepEqual(delays, [], 'a strict conflict schedules no retry');
});

test('the instance ref rides the PUT as branch; empty ref stays default', async () => {
  const { gh, puts } = makeGH();
  gh.ref = 'claude/feature-x';
  await gh.save('dump/drop.md', 'hi', 'drop');
  assert.equal(puts[0].body.branch, 'claude/feature-x',
    'a GH pointed at a branch writes to that branch, matching what it reads');
  const { gh: gh2, puts: puts2 } = makeGH();
  await gh2.save('dump/drop.md', 'hi');
  assert.equal(puts2[0].body.branch, undefined, 'no ref, no branch param');
});

test('repeated conflicts keep retrying, backing off, until one lands', async () => {
  // The registry branch takes a commit on every session Stop, so losing the
  // race twice in a row is a normal afternoon, not an error worth surfacing.
  const { gh, puts, reads, delays } = makeGH({ failPuts: 3 });
  await gh.saveBytes('p', new Uint8Array([7]));
  assert.equal(puts.length, 4, 'three failed PUTs, then success');
  assert.equal(reads.length, 3, 'each conflict refetches the SHA');
  assert.deepEqual(delays, [1725, 3725], 'later retries use quadratic backoff and jitter');
});

test('a branch that never stops conflicting gets a bounded number of attempts', async () => {
  const { gh, puts, reads, delays } = makeGH({ failPuts: 99 });
  await assert.rejects(() => gh.saveBytes('p', new Uint8Array([7])), /conflict/);
  // Six rather than four since 2026-08-16: the layer under the HTTP cache is
  // GitHub's own read-after-write lag, where the recovery re-read can be
  // answered by a replica that has not seen the commit, and two seconds of
  // patience was not enough to outlast it.
  assert.equal(puts.length, 6, 'gives up after PUT_TRIES attempts');
  assert.equal(reads.length, 5, 'the final conflict does not refetch the SHA');
  assert.deepEqual(delays, [1725, 3725, 6525, 10125], 'the final conflict schedules no further delay');
});

// The sha is 40 characters and the file can be 370 KB. Measured 2026-08-17 off
// the activity crawl's own call log: one refresh read state/activity.json eleven
// times for 7.2 MB, five of those reads being this recovery buying one fact with
// a whole file.
test('the conflict recovery buys the sha from a listing, not the file', async () => {
  const { gh, puts, reads } = makeGH({ failPuts: 1, lsRows: [{ name: 'activity.json', sha: 'listsha' }] });
  await gh.save('state/activity.json', { a: 1 });
  assert.deepEqual(reads.map(r => [r.kind, r.path]), [['dir', 'state']]);
  assert.equal(puts[1].body.sha, 'listsha', 'the retry carries the sha the listing named');
});

test('no listing, or no row in it, and the file read still answers', async () => {
  // A path at the repo root has no directory to list, and a listing that does
  // not name the file is not an answer either.
  const { gh, reads } = makeGH({ failPuts: 1, lsRows: null });
  await gh.save('state/activity.json', { a: 1 });
  assert.deepEqual(reads.map(r => r.kind), ['dir', 'file']);
  const { gh: gh2, reads: r2 } = makeGH({ failPuts: 1 });
  await gh2.save('root.json', { a: 1 });
  assert.deepEqual(r2.map(r => r.kind), ['file'], 'no slash, no listing to try');
});

// An explicit sha is for a caller that knows what it wrote (lib/kits/
// last-write.js): it skips the guess a read would make, which is the only thing
// that helps when the API's own read is behind its own write.
test('an explicit sha rides the first PUT, with no read at all', async () => {
  const { gh, puts, reads } = makeGH();
  await gh.save('state/activity.json', { a: 1 }, 'msg', { sha: 'mine' });
  assert.equal(puts[0].body.sha, 'mine');
  assert.equal(reads.length, 0);
});

// The recovery's re-read must not come from the HTTP cache, which is where this
// whole loop went inert. GitHub caches an API read in the browser for a minute,
// so a refetch on the default fetch cache mode is handed back the same sha that
// was just rejected, and four attempts converge on nothing. Measured
// 2026-08-13 on a Web Tools to-do check-off; see GH.FRESH in gh-api.js.
test('the conflict refetch reads past the HTTP cache', async () => {
  const { gh, reads } = makeGH({ failPuts: 1 });
  await gh.save('lists/todo.json', { items: [] });
  assert.equal(reads.length, 1, 'the conflict refetched the sha');
  assert.equal(reads[0].opts?.cache, 'no-store',
    'a refetch through the cache re-reads the sha it was rejected for');
  assert.equal(reads[0].kind, 'dir', 'and it buys the sha from the listing');
});

// del() reads the sha with no retry behind it, so a cached read is fatal rather
// than merely slow: deleting a file written in the last minute would fail on a
// sha the browser never re-requested.
test('del reads its sha past the HTTP cache', async () => {
  const { gh, reads } = makeGH();
  gh.ref = 'main';
  await gh.del('surfaces/x.json', 'drop it');
  assert.equal(reads.length, 1);
  assert.equal(reads[0].opts?.cache, 'no-store');
});

test('del under a sha the caller read asks for no other', async () => {
  const { gh, reads } = makeGH(), sent = [];
  const req = gh.req;
  gh.req = function (path, opts) { sent.push(JSON.parse(opts?.body || '{}').sha); return req.call(this, path, opts); };
  await gh.del('surfaces/x.json', 'drop it', { sha: 'the one read' });
  assert.equal(reads.length, 0);
  assert.deepEqual(sent, ['the one read']);
});

// The sha a successful write hands back is the one copy of it that no cache can
// stale, which is why callers hold their GH rather than minting one per save.
test('a successful write leaves the new sha on the instance for the next one', async () => {
  const { gh, puts, reads } = makeGH();
  await gh.save('lists/todo.json', { items: [1] });
  await gh.save('lists/todo.json', { items: [1, 2] });
  assert.equal(puts.length, 2, 'no conflict, so no retry');
  assert.equal(reads.length, 0, 'and no read at all: the write supplied the sha');
  assert.equal(puts[1].body.sha, 'newsha', 'the second write carries the first write\'s sha');
});

test('the remembered sha is one repository\'s and one ref\'s', async () => {
  const { gh, puts } = makeGH();
  for (const [repo, ref] of [['me/a', 'main'], ['me/b', 'main'], ['me/b', 'x'], ['me/b', 'x']]) {
    Object.assign(gh, { repo, ref });
    await gh.save('README.md', 'x');
  }
  assert.deepEqual(puts.map((p) => p.body.sha), [undefined, undefined, undefined, 'newsha']);
});

test('a file whose name an address would cut short is saved and deleted under its whole name', async () => {
  const { gh, puts, reads } = makeGH();
  await gh.save('a dir/b#1?.md', 'x');
  await gh.del('a dir/b#1?.md');
  assert.deepEqual([...puts, ...reads].map((r) => r.path), Array(3).fill('contents/a%20dir/b%231%3F.md'));
});

// What a save or a delete replaced and left, told to kits/last-write.js, so a
// read that lags behind it can be known for one.
test('every save and delete says which sha it replaced', async () => {
  const { gh, window } = makeGH({ failPuts: 1 }), told = [];
  window.LastWrite = { wrote: (...a) => told.push(a) };
  Object.assign(gh, { repo: 'me/registry', ref: 'main' });
  await gh.save('lists/todo.json', 'one');
  await gh.save('lists/todo.json', 'x'.repeat(1e6 + 1));
  await gh.saveBytes('a.bin', new Uint8Array([1]));
  await gh.del('lists/todo.json');
  assert.deepEqual(told, [
    ['me/registry', 'lists/todo.json', { was: 'cursha', sha: 'newsha', text: 'one' }, 'main'],
    ['me/registry', 'lists/todo.json', { was: 'newsha', sha: 'newsha', text: null }, 'main'],
    ['me/registry', 'a.bin', { was: null, sha: 'newsha', text: undefined }, 'main'],
    ['me/registry', 'lists/todo.json', { was: 'cursha' }, 'main'],
  ]);
});

test('a save whose answer never came is saved where the file holds it, and failed where it does not', async () => {
  const { gh, puts } = makeGH();
  let held = null;
  gh.req = async function (p, opts) { puts.push(JSON.parse(opts.body)); throw Object.assign(new Error('Network error'), { status: 0 }); };
  gh.bytes = async () => { if (!held) throw Object.assign(new Error('gone'), { status: 0 }); return { bytes: new TextEncoder().encode(held), sha: 'landed' }; };
  await assert.rejects(gh.save('a.json', 'mine'), /Network error/, 'nothing can say it landed');
  held = 'theirs';
  await assert.rejects(gh.save('a.json', 'mine'), /Network error/);
  held = 'mine';
  assert.equal((await gh.save('a.json', 'mine')).content.sha, 'landed');
  assert.equal(puts.length, 3, 'never sent twice');
});
