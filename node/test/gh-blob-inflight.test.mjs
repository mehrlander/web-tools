// GH._blobBytes: two reads of one blob that overlap share one download, each
// caller gets bytes of its own, and a read that starts after the first ends
// downloads again (the HTTP cache's job, not this share's).

import test from 'node:test';
import assert from 'node:assert/strict';

const { default: GH } = await import('../../lib/gh-api.js');

const fake = () => {
  const gh = new GH({ token: '', repo: 'o/r' });
  gh.calls = 0;
  gh._blobBytesOnce = async (sha) => { gh.calls++; await new Promise((r) => setTimeout(r, 10)); return new TextEncoder().encode('bytes of ' + sha); };
  return gh;
};

test('overlapping reads of one sha share a download', async () => {
  const gh = fake();
  const [a, b] = await Promise.all([gh._blobBytes('s1'), gh._blobBytes('s1')]);
  assert.equal(gh.calls, 1);
  assert.equal(new TextDecoder().decode(a), 'bytes of s1');
  assert.deepEqual(a, b);
  assert.notEqual(a, b, 'each caller holds its own copy');
  assert.equal(GH._blobsLive.size, 0);
});

test('different shas, and a read after the first ends, each download', async () => {
  const gh = fake();
  await Promise.all([gh._blobBytes('s1'), gh._blobBytes('s2')]);
  await gh._blobBytes('s1');
  assert.equal(gh.calls, 3);
});

test('a failed read fails every joiner and is not kept', async () => {
  const gh = new GH({ token: '', repo: 'o/r' });
  let n = 0;
  gh._blobBytesOnce = async () => { n++; await new Promise((r) => setTimeout(r, 5)); throw new Error('boom'); };
  const r = await Promise.allSettled([gh._blobBytes('s3'), gh._blobBytes('s3')]);
  assert.deepEqual(r.map((x) => x.status), ['rejected', 'rejected']);
  assert.equal(n, 1);
  assert.equal(GH._blobsLive.size, 0);
});
