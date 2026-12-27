// A live read a render repeats must cost nothing the second time: live-proxy.mjs
// sends the ETag it kept, and GitHub does not count a 304. The page must still
// get the whole answer, and never one kept for another address or form.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = mkdtempSync(path.join(os.tmpdir(), 'live-kept-'));
process.on('exit', () => rmSync(home, { recursive: true, force: true }));
process.env.HOME = process.env.USERPROFILE = home;
const { liveFetch } = await import('../render/live-proxy.mjs');

const URL1 = 'https://api.github.com/repos/o/r/pulls/7/files?per_page=100';
const asked = [];
const server = (etag, body, status = 200) => { globalThis.fetch = async (url, { headers }) => {
  asked.push(headers['if-none-match'] || null);
  return headers['if-none-match'] === etag ? new Response(null, { status: 304, headers: { etag } })
    : new Response(body, { status, headers: { etag, 'content-type': 'application/json' } });
}; };

test('the second read sends the ETag and the page still gets the whole answer', async () => {
  server('"v1"', '[{"filename":"a.txt"}]');
  const first = await liveFetch('GET', URL1, { accept: 'application/vnd.github+json' });
  const again = await liveFetch('GET', URL1, { accept: 'application/vnd.github+json' });
  assert.deepEqual(asked, [null, '"v1"']);
  assert.deepEqual([again.status, String(again.body), again.headers['content-type']], [200, String(first.body), 'application/json']);
});

test('a change on GitHub replaces what was kept', async () => {
  server('"v2"', '[]');
  assert.equal(String((await liveFetch('GET', URL1, { accept: 'application/vnd.github+json' })).body), '[]');
  asked.length = 0;
  await liveFetch('GET', URL1, { accept: 'application/vnd.github+json' });
  assert.deepEqual(asked, ['"v2"']);
});

test('another form of the same address, and an answer that is not 200, are never taken from the store', async () => {
  asked.length = 0;
  server('"v2"', 'raw bytes');
  await liveFetch('GET', URL1, { accept: 'application/vnd.github.raw' });
  assert.deepEqual(asked, [null], 'the raw form was not kept under the JSON one');
  server('"gone"', '{"message":"Not Found"}', 404);
  const URL2 = URL1.replace('/7/', '/8/');
  await liveFetch('GET', URL2, {}); await liveFetch('GET', URL2, {});
  assert.deepEqual(asked.slice(1), [null, null]);
});
