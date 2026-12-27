// GH._blobBytes: overlapping reads of one credential, repo, and sha share one
// download, subsequent reads reuse the bounded immutable LRU cache while giving
// each caller an isolated copy, and oversize or cross-credential reads fetch again.

import test from 'node:test';
import assert from 'node:assert/strict';

const { default: GH } = await import('../../lib/gh-api.js');

const fake = (token = '') => {
  const gh = new GH({ token, repo: 'o/r' });
  gh.calls = 0;
  gh._blobBytesOnce = async (sha) => { gh.calls++; await new Promise((r) => setTimeout(r, 10)); return new TextEncoder().encode('bytes of ' + sha); };
  return gh;
};

test('overlapping reads of one sha share a download', async () => {
  GH.memoClear();
  const gh = fake();
  const [a, b] = await Promise.all([gh._blobBytes('s1'), gh._blobBytes('s1')]);
  assert.equal(gh.calls, 1);
  assert.equal(new TextDecoder().decode(a), 'bytes of s1');
  assert.deepEqual(a, b);
  assert.notEqual(a, b, 'each caller holds its own copy');
  assert.equal(GH._blobsLive.size, 0);
});

test('immutable blob cache serves repeat reads, scopes by credential, and respects LRU and byte bounds', async () => {
  GH.memoClear();
  const gh = fake('tok-a');
  const first = await gh._blobBytes('s1');
  first[0] = 0; // caller mutation must not poison cached bytes
  const again = await gh._blobBytes('s1');
  assert.equal(gh.calls, 1, 'sequential read of same credential, repo, and sha reuses cache');
  assert.equal(new TextDecoder().decode(again), 'bytes of s1');

  await gh._blobBytes('s2');
  assert.equal(gh.calls, 2, 'different sha downloads');

  const otherCred = fake('tok-b');
  await otherCred._blobBytes('s1');
  assert.equal(otherCred.calls, 1, 'different credential does not reuse tok-a blob cache');

  // Blobs larger than BLOB_CACHE_MAX_BYTES bypass _blobCache.
  const huge = new GH({ token: 'tok-a', repo: 'o/r' });
  let hugeCalls = 0;
  huge._blobBytesOnce = async () => { hugeCalls++; return new Uint8Array(GH.BLOB_CACHE_MAX_BYTES + 1); };
  await huge._blobBytes('huge');
  await huge._blobBytes('huge');
  assert.equal(hugeCalls, 2, 'oversize blob is not retained in _blobCache');

  // LRU capacity caps retained entries at BLOB_CACHE_CAP.
  for (let i = 0; i < GH.BLOB_CACHE_CAP + 3; i++) await gh._blobBytes('cap-' + i);
  assert.equal(GH._blobCache.size, GH.BLOB_CACHE_CAP);
  await gh._blobBytes('cap-3');             // the oldest held, now the newest
  await gh._blobBytes('one-more');
  const { calls } = gh;
  await gh._blobBytes('cap-3');
  assert.equal(gh.calls, calls, 'a blob read again outlives one read before it');
  await gh._blobBytes('cap-4');
  assert.equal(gh.calls, calls + 1, 'and the one read longest ago went');
});

test('a failed read fails every joiner and is not kept', async () => {
  GH.memoClear();
  const gh = new GH({ token: '', repo: 'o/r' });
  let n = 0;
  gh._blobBytesOnce = async () => { n++; await new Promise((r) => setTimeout(r, 5)); throw new Error('boom'); };
  const r = await Promise.allSettled([gh._blobBytes('s3'), gh._blobBytes('s3')]);
  assert.deepEqual(r.map((x) => x.status), ['rejected', 'rejected']);
  assert.equal(n, 1);
  assert.equal(GH._blobsLive.size, 0);
  assert.equal(GH._blobCache.size, 0);
});
