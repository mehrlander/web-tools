// The GitHub client, lib/gh-api.js: recentFiles, and the walk that feeds the
// app's Recent panel; req and its retries, its minute memo and its ETags; file
// and blob reads; and what a read that failed is called. gh-api.js is a plain
// ES module whose window-only paths are guarded, so Node imports it directly.
// No case reaches the network: req or fetch is replaced.
import test from 'node:test';
import assert from 'node:assert/strict';

const { default: GH } = await import('../../lib/gh-api.js');

// A fake commit history: commit i (newest first) touches the given files.
// Dates descend with i so per-file dates are distinguishable.
const makeGh = (filesPerCommit, opts = {}) => {
  const gh = new GH({ repo: 'o/r', ...(opts.ref && { ref: opts.ref }) });
  const calls = { list: 0, details: [], maxInFlight: 0 };
  let inFlight = 0;
  gh.req = async (full) => {
    calls.paths = [...(calls.paths || []), full];
    const path = full.replace(/^\/repos\/[^/]+\/[^/]+\//, '');
    if (opts.switchTo && path.startsWith('commits?')) gh.repo = opts.switchTo;
    if (path.startsWith('commits?')) {
      calls.list++;
      return filesPerCommit.map((_, i) => ({
        sha: 's' + i,
        commit: { author: { date: `2026-01-${String(30 - i).padStart(2, '0')}` } },
      }));
    }
    const i = Number(path.replace('commits/s', ''));
    calls.details.push(i);
    inFlight++;
    calls.maxInFlight = Math.max(calls.maxInFlight, inFlight);
    await new Promise(r => setTimeout(r, 5));
    inFlight--;
    if (opts.fail?.includes(i)) throw new Error('detail ' + i + ' failed');
    return { files: filesPerCommit[i].map(f => ({ filename: f })) };
  };
  return { gh, calls };
};

test('collects n distinct paths newest-first with per-commit dates', async () => {
  const { gh } = makeGh([['a', 'b'], ['b', 'c'], ['d'], ['e']]);
  const out = await gh.recentFiles(3);
  assert.deepEqual(out.map(f => f.path), ['a', 'b', 'c']);
  // 'b' keeps the date of the newest commit that touched it (commit 0).
  assert.deepEqual(out.map(f => f.date), ['2026-01-30', '2026-01-30', '2026-01-29']);
  assert.deepEqual(out.map(f => f.sha), ['s0', 's0', 's1']);
});

test('fetches details in parallel batches, not serially', async () => {
  const commits = Array.from({ length: 12 }, (_, i) => ['f' + i]);
  const { gh, calls } = makeGh(commits);
  await gh.recentFiles(8);
  assert.ok(calls.maxInFlight > 1, `expected concurrent detail fetches, saw max ${calls.maxInFlight}`);
});

test('stops fetching once n paths are found', async () => {
  // First batch of 6 commits already yields 8 distinct files.
  const commits = Array.from({ length: 16 }, (_, i) => ['x' + i, 'y' + i]);
  const { gh, calls } = makeGh(commits);
  const out = await gh.recentFiles(8);
  assert.equal(out.length, 8);
  assert.ok(calls.details.length <= 6, `expected one batch of detail calls, saw ${calls.details.length}`);
});

test('a failed detail fetch is skipped, and noted', async () => {
  const { gh } = makeGh([['a'], ['b'], ['c']], { fail: [1] });
  const [out, notes] = await noting(() => gh.recentFiles(3));
  assert.deepEqual(out.map(f => f.path), ['a', 'c']);
  assert.deepEqual(notes, [['detail 1 failed', 'gh-api.js', 'The commit s1 is left out']]);
});

test('a file name with # or ? or a space is asked for whole, and a plain one as it stands', async () => {
  const asked = [];
  await withFetch(async (url) => { asked.push(String(url)); return ok({ content: 'aGk=', sha: 's', size: 2 }); }, async () => {
    const gh = new GH({ repo: 'o/r', ref: 'claude/x' });
    await gh.get('notes/C# tips?.md');
    await gh.rawText('notes/C# tips?.md');
    await gh.get('docs/a.b-c_d.md');
    asked.push(gh.rawUrl('notes/C# tips?.md'), gh.rawUrl('docs/a.md'));
  });
  const at = 'notes/C%23%20tips%3F.md', base = 'https://api.github.com/repos/o/r/contents/';
  assert.deepEqual(asked.filter((u) => !u.includes('media=raw')), [base + at + '?ref=claude%2Fx', base + 'docs/a.b-c_d.md?ref=claude%2Fx',
    'https://raw.githubusercontent.com/o/r/claude/x/' + at, 'https://raw.githubusercontent.com/o/r/claude/x/docs/a.md']);
  assert.ok(asked.includes(base + at + '?ref=claude%2Fx&media=raw'));
});

test('a file GitHub gives no bytes for is refused, and an empty one costs one read', async () => {
  const gh = new GH({ repo: 'o/r' });
  let asked = 0, file = { content: '', sha: 's', size: 200_000_000 };
  await withFetch(async (url) => { asked++; return ok(/blobs/.test(url) ? { content: '', encoding: 'none' } : file); }, async () => {
    await assert.rejects(() => gh.get('huge.bin'), /too large to read through the API \(\d+ bytes\)/);
    file = { content: '', sha: 'e', size: 0 }; asked = 0;
    assert.equal((await gh.get('empty.txt')).text, '');
    assert.equal(asked, 1);
  });
});

test('a refusal carries which field GitHub refused', async () => {
  const no = { ok: false, status: 422, headers: { get: () => null }, json: async () => ({ message: 'Validation Failed', errors: [{ field: 'base', code: 'invalid' }] }) };
  await withFetch(async () => no, () => assert.rejects(() => new GH({ repo: 'o/r' }).req('pulls', { method: 'POST' }),
    (e) => e.detail === 'Validation Failed: base invalid' && e.message.includes(e.detail)));
});

test('a tree GitHub cut short says so on the list', async () => {
  const tree = [{ type: 'blob', path: 'a', size: 1 }, { type: 'tree', path: 'd' }];
  for (const truncated of [true, false]) {
    const files = await withFetch(async () => ok({ tree, truncated }), () => GH.flatTree('o/r', 'main'));
    assert.deepEqual([...files], [{ path: 'a', size: 1 }]);
    assert.equal(files.truncated, truncated);
  }
});

test('returns fewer than n when commits run out', async () => {
  const { gh } = makeGh([['a'], ['a']]);
  const out = await gh.recentFiles(5);
  assert.deepEqual(out.map(f => f.path), ['a']);
});

test('load() keeps an in-flight tally on the class for the boot guard', async () => {
  // gh-boot's load-race guard reads GH._loading / GH._loadQuietAt to tell a
  // chain still in flight from a page that loads nothing, so the counter has
  // to rise while a load is pending, pool across instances, and stamp the
  // quiet time on completion, success and failure alike.
  const gh = new GH({ repo: 'o/r' });
  let release;
  gh.get = () => new Promise(r => { release = () => r({ text: 'void 0' }); });
  const before = GH._loading || 0;
  const p = gh.load('slow.js');
  await new Promise(r => setTimeout(r, 5));
  assert.equal(GH._loading, before + 1, 'in flight while the fetch is pending');
  release();
  await p;
  assert.equal(GH._loading, before, 'settles back on completion');
  assert.ok(Date.now() - GH._loadQuietAt < 1000, 'quiet time stamped at completion');

  const failing = new GH({ repo: 'o/r' });
  failing.get = async () => { throw new Error('404'); };
  await assert.rejects(() => failing.load('gone.js'));
  assert.equal(GH._loading, before, 'a failed load never leaks the counter');
});

// ── req(): one retry when the connection drops ───────────────────────────────
// A rejected fetch is not GitHub saying anything, it is the network, and on a
// phone that is weather rather than an error. Measured 2026-08-17: a refresh on
// 5G died at "Activity refresh failed: Load failed" after 300-odd successful
// calls, so one retry is the difference between a dropped packet and a wasted
// crawl. Reads only: a PUT that failed to answer may still have landed.
const withFetch = async (impl, fn) => {
  // req() memoises a GET per URL for a minute across every GH; each fake
  // network starts from an empty table so a prior test's answer cannot stand
  // in for the one this test scripts.
  GH.memoClear();
  const real = globalThis.fetch;
  globalThis.fetch = impl;
  try { return await fn(); } finally { globalThis.fetch = real; }
};
const ok = (body = {}) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });

test('a dropped read is retried once and then succeeds', async () => {
  const gh = new GH({ repo: 'o/r' });
  let tries = 0;
  const out = await withFetch(async () => {
    if (++tries === 1) throw new TypeError('Load failed');
    return ok({ ok: 1 });
  }, () => gh.req('branches?per_page=100'));
  assert.equal(tries, 2);
  assert.deepEqual(out, { ok: 1 });
});

test('the shared read memo never crosses authenticated identities', async () => {
  const seen = [];
  const [left, right] = await withFetch(async (_url, options) => {
    const authorization = options.headers.Authorization;
    seen.push(authorization);
    return ok({ authorization });
  }, async () => {
    const a = new GH({ token: 'account-a', repo: 'o/private' });
    const b = new GH({ token: 'account-b', repo: 'o/private' });
    return Promise.all([a.req('contents/private.json'), b.req('contents/private.json')]);
  });
  assert.equal(seen.length, 2, 'each credential reaches the network once');
  assert.equal(left.authorization, 'Bearer account-a');
  assert.equal(right.authorization, 'Bearer account-b');
});

test('tuple-form Authorization stays out of the shared memo key', async () => {
  const secret = 'Bearer tuple-account-secret';
  const gh = new GH({ repo: 'o/private' });
  await withFetch(async (_url, options) => {
    assert.deepEqual(options.headers, [['Authorization', secret], ['Accept', 'application/json']]);
    return ok({ ok: true });
  }, () => gh.req('contents/private.json', {
    headers: [['Authorization', secret], ['Accept', 'application/json']],
  }));
  const keys = [...GH._memo.keys()];
  assert.equal(keys.length, 1);
  assert.ok(!keys[0].includes(secret), 'a valid HeadersInit tuple must use the opaque auth scope');
});

test('a read that keeps dropping throws, naming the call', async () => {
  const gh = new GH({ repo: 'o/r' });
  let tries = 0;
  await withFetch(async () => { tries++; throw new TypeError('Load failed'); },
    () => assert.rejects(() => gh.req('branches?per_page=100'),
      // "Load failed" alone is a toast nobody can act on.
      /Network error on GET branches\?per_page=100: Load failed/));
  assert.equal(tries, 2, 'one retry, not a loop');
});

test('a write is not retried, since it may have landed', async () => {
  const gh = new GH({ repo: 'o/r' });
  let tries = 0;
  await withFetch(async () => { tries++; throw new TypeError('Load failed'); },
    () => assert.rejects(() => gh.req('contents/x.json', { method: 'PUT', body: '{}' }),
                         /Network error on PUT/));
  assert.equal(tries, 1);
});

test('an HTTP error is not a dropped connection and is not retried', async () => {
  const gh = new GH({ repo: 'o/r' });
  let tries = 0;
  await withFetch(async () => {
    tries++;
    return { ok: false, status: 409, headers: { get: () => '4986' },
             json: async () => ({ message: 'x does not match abc' }) };
  }, () => assert.rejects(() => gh.req('contents/x.json'), /GitHub Error 409/));
  assert.equal(tries, 1, 'GitHub answered; the answer will not change in 600ms');
});

// ── req(): a cached answer in another reader's shape ─────────────────────────
// GitHub tags every representation of a contents URL with one strong ETag, the
// blob sha. After toss-render read skills/session-review/SKILL.md?ref=main with
// the raw media type, Chromium revalidated the app's JSON read of that URL with
// the raw copy's ETag, took GitHub's 304, and handed back the markdown, which
// JSON.parse refused at its second hyphen (2026-09-28). The double below plays
// that cache: any read it may answer from storage gets the raw copy, and only
// a read that bypasses it reaches the JSON GitHub would send.
const MD = '---\nname: session-review\n---\n# Session review\n';
const typed = (type, body) => ({
  ok: true, status: 200,
  headers: { get: k => (k.toLowerCase() === 'content-type' ? type : null) },
  text: async () => body,
});
const RAW = () => typed('application/vnd.github.raw+json; charset=utf-8', MD);
const META = () => typed('application/json; charset=utf-8', JSON.stringify({
  sha: 'bbfb', size: MD.length, html_url: 'u', encoding: 'base64',
  content: Buffer.from(MD).toString('base64'),
}));

test('a raw copy served from the cache is re-read past it, and the file comes back', async () => {
  const gh = new GH({ repo: 'mehrlander/web-tools' });
  const modes = [];
  const file = await withFetch(async (_url, init) => {
    modes.push(init.cache ?? 'default');
    return init.cache === 'reload' ? META() : RAW();
  }, () => gh.get('skills/session-review/SKILL.md'));
  assert.equal(file.text, MD);
  assert.equal(file.sha, 'bbfb');
  // 'no-cache' would revalidate with the stale ETag and earn the same 304.
  assert.deepEqual(modes, ['default', 'reload'], 'one extra read, and it skips the validator');
});

test('a JSON answer costs no second read', async () => {
  const gh = new GH({ repo: 'o/r' });
  let tries = 0;
  const file = await withFetch(async () => { tries++; return META(); }, () => gh.get('SKILL.md'));
  assert.equal(file.text, MD);
  assert.equal(tries, 1);
});

test('a non-JSON answer that survives the reload names its type', async () => {
  const gh = new GH({ repo: 'o/r' });
  let tries = 0;
  await withFetch(async () => { tries++; return RAW(); },
    () => assert.rejects(() => gh.req('contents/SKILL.md?ref=main'),
      // Not "No number after minus sign in JSON at position 1".
      /GitHub answered GET contents\/SKILL\.md\?ref=main as application\/vnd\.github\.raw\+json, not JSON/));
  assert.equal(tries, 2, 'one reload, not a loop');
});

test('a FRESH read already skipped the cache, so it is not repeated', async () => {
  const gh = new GH({ repo: 'o/r' });
  let tries = 0;
  await withFetch(async () => { tries++; return RAW(); },
    () => assert.rejects(() => gh.req('contents/SKILL.md', GH.FRESH), /not JSON/));
  assert.equal(tries, 1);
});

test('a JSON answer under another vnd.github label still parses', async () => {
  // Only the file-body types trigger the re-read; a search's text-match JSON
  // must not start throwing if GitHub ever labels it with its own name.
  const gh = new GH({ repo: 'o/r' });
  let tries = 0;
  const out = await withFetch(async () => { tries++; return typed('application/vnd.github.text-match+json', '{"total_count":0}'); },
    () => gh.req('/search/code?q=x'));
  assert.deepEqual(out, { total_count: 0 });
  assert.equal(tries, 1);
});

test('GH.decode and GH.decodeBytes read the contents API base64, line wraps and all', () => {
  // The contents API wraps its base64 at 60 columns with '\n'. Six places
  // outside gh-api.js decoded it themselves until 2026-10-20; these statics
  // are what they read now, so a kit with no client decodes as a client does.
  const text = 'héllo 🌳 '.repeat(20);
  const wrapped = Buffer.from(text).toString('base64').replace(/(.{60})/g, '$1\n');
  assert.equal(GH.decode(wrapped), text);
  assert.deepEqual([...GH.decodeBytes(wrapped)], [...Buffer.from(text)]);
  assert.equal(new GH({ repo: 'o/r' }).decode(wrapped), text, 'the instance method is the static');
  assert.equal(GH.decode(''), '');
  assert.equal(GH.decodeBytes(null).length, 0);
});

test('decodeBytes takes the platform decoder where there is one, URL-safe and unpadded alike', () => {
  // Uint8Array.fromBase64 (Chrome 140, Safari 18.2, Firefox 133) replaced a
  // callback per byte that took 5.6s on a 57.5 MB record. Node 22 has none,
  // so the test above covers the loop and this stands one in.
  const real = Uint8Array.fromBase64;
  const seen = [];
  Uint8Array.fromBase64 = (s, o) => { seen.push([s, o]); return new Uint8Array(Buffer.from(s, 'base64')); };
  try {
    const bytes = Buffer.from([0xfb, 0xff, 0xbf, 0x01]);
    const url = bytes.toString('base64url');            // '-' and '_', no pad
    assert.deepEqual([...GH.decodeBytes(url)], [...bytes]);
    assert.equal(seen[0][0], bytes.toString('base64').replace(/=+$/, ''), 'handed the standard alphabet');
    assert.equal(seen[0][1].lastChunkHandling, 'loose', 'which takes the missing pad itself');
  } finally {
    if (real) Uint8Array.fromBase64 = real; else delete Uint8Array.fromBase64;
  }
});

// ── bytes(): a file over the contents cap, read raw ─────────────────────────
// The contents API withholds a file over 1 MB and names its blob. The blob's
// JSON shape is base64 in an envelope (21.0 MB gzipped for the largest session
// record, against 10.0 MB raw), so the read asks for the raw media type.
const BIG = 'x'.repeat(40) + 'é🌳';
const bigMeta = () => typed('application/json; charset=utf-8',
  JSON.stringify({ sha: 'b1g', size: 2_000_000, html_url: 'u', content: '', encoding: 'none' }));
const rawBody = (type, body) => ({ ...typed(type, body), arrayBuffer: async () => new TextEncoder().encode(body).buffer });

test('a file over the contents cap comes back through its blob, raw', async () => {
  const gh = new GH({ repo: 'o/r' });
  const asked = [];
  const file = await withFetch(async (url, init) => {
    asked.push([url.replace('https://api.github.com/repos/o/r/', ''), init.headers.Accept]);
    return url.includes('git/blobs/') ? rawBody('application/vnd.github.raw+json; charset=utf-8', BIG) : bigMeta();
  }, () => gh.get('sessions/big.json'));
  assert.equal(file.text, BIG);
  assert.equal(file.sha, 'b1g');
  assert.deepEqual(asked[1], ['git/blobs/b1g?media=raw', 'application/vnd.github.raw+json'],
    'the raw media type, by sha, at a URL of its own so the JSON readers of this blob never share its cache entry');
  assert.equal(asked.length, 2);
});

// ── rawText(): a file's text in one read, at any size ──────────────────────
test('rawText reads the raw media type in one call, at a URL of its own', async () => {
  const gh = new GH({ repo: 'o/r', ref: 'main' });
  const asked = [];
  const text = await withFetch(async (url, init) => {
    asked.push([url.replace('https://api.github.com/repos/o/r/', ''), init.headers.Accept]);
    return rawBody('application/vnd.github.raw; charset=utf-8', BIG);
  }, () => gh.rawText('state/big.json'));
  assert.equal(text, BIG);
  assert.deepEqual(asked, [['contents/state/big.json?ref=main&media=raw', 'application/vnd.github.raw']],
    'one read, never the contents envelope and then the blob');
});

test('rawText falls back to get() when the raw read fails, so errors read as before', async () => {
  const gh = new GH({ repo: 'o/r', ref: 'main' });
  const asked = [];
  const text = await withFetch(async (url) => {
    asked.push(url.replace('https://api.github.com/repos/o/r/', ''));
    if (url.includes('media=raw') && !url.includes('git/blobs/')) return { ok: false, status: 502, headers: new Map(), text: async () => '' };
    return url.includes('git/blobs/') ? rawBody('application/vnd.github.raw+json; charset=utf-8', BIG) : bigMeta();
  }, () => gh.rawText('state/big.json'));
  assert.equal(text, BIG);
  assert.equal(asked.length, 3, 'the raw read, then the envelope and its blob');
});

test('a blob answered from a cached JSON copy is decoded from its envelope', async () => {
  const gh = new GH({ repo: 'o/r' });
  const env = JSON.stringify({ sha: 'b1g', size: 2_000_000, encoding: 'base64',
                               content: Buffer.from(BIG).toString('base64').replace(/(.{60})/g, '$1\n') });
  const file = await withFetch(async (url) => url.includes('git/blobs/')
    ? rawBody('application/json; charset=utf-8', env) : bigMeta(), () => gh.get('sessions/big.json'));
  assert.equal(file.text, BIG);
});

test('a raw file that is itself JSON is the answer, not an envelope', async () => {
  const gh = new GH({ repo: 'o/r' });
  const own = JSON.stringify({ sha: 'not-this-blob', encoding: 'base64', content: 'QUJD' });
  const file = await withFetch(async (url) => url.includes('git/blobs/')
    ? rawBody('application/json; charset=utf-8', own) : bigMeta(), () => gh.get('sessions/big.json'));
  assert.equal(file.text, own, 'an envelope names this blob\'s sha; a file that happens to look like one does not');
});

test('a raw blob read that fails goes back through req, so its error reads as before', async () => {
  const gh = new GH({ repo: 'o/r' });
  let blobTries = 0;
  await withFetch(async (url) => {
    if (!url.includes('git/blobs/')) return bigMeta();
    blobTries++;
    return { ok: false, status: 403, headers: { get: k => (k === 'x-ratelimit-remaining' ? '0' : null) },
             json: async () => ({ message: 'API rate limit exceeded' }) };
  }, () => assert.rejects(() => gh.get('sessions/big.json'), /GitHub Error 403: API rate limit exceeded/));
  assert.equal(blobTries, 2, 'the raw read, then the one req() makes');
});

test('reads every detail from the repo it started on, though the client is repointed', async () => {
  const { gh, calls } = makeGh([['a'], ['b']], { switchTo: 'o/other' });
  await gh.recentFiles(2);
  assert.ok(calls.paths.every(p => p.startsWith('/repos/o/r/')), calls.paths.join(' '));
});

test('lists the commits of the client\'s ref, not the default branch', async () => {
  const { gh, calls } = makeGh([['a'], ['b'], ['c']], { ref: 'dev' });
  await gh.recentFiles(3);
  assert.equal(calls.paths[0], '/repos/o/r/commits?sha=dev&per_page=6');
});

test('conditional requests send If-None-Match on GH.FRESH repeats and reuse the body on 304', async () => {
  const gh = new GH({ token: 'tok-1', repo: 'o/r' });
  const seen = [];
  let mode = 'first';
  await withFetch(async (_url, init) => {
    seen.push(init.headers['If-None-Match'] || null);
    if (mode === 'first') {
      return {
        ok: true, status: 200,
        headers: { get: k => ({ etag: '"e1"', 'content-type': 'application/json' }[k.toLowerCase()] || null) },
        text: async () => JSON.stringify({ v: 1 }),
      };
    }
    if (mode === '304') {
      return { ok: false, status: 304, headers: { get: () => null } };
    }
    return {
      ok: true, status: 200,
      headers: { get: k => ({ etag: '"e2"', 'content-type': 'application/json' }[k.toLowerCase()] || null) },
      text: async () => JSON.stringify({ v: 2 }),
    };
  }, async () => {
    assert.deepEqual(await gh.req('pulls?state=open', GH.FRESH), { v: 1 });
    mode = '304';
    assert.deepEqual(await gh.req('pulls?state=open', GH.FRESH), { v: 1 });
    mode = 'updated';
    assert.deepEqual(await gh.req('pulls?state=open', GH.FRESH), { v: 2 });
    mode = '304';
    assert.deepEqual(await gh.req('pulls?state=open', GH.FRESH), { v: 2 });
  });
  assert.deepEqual(seen, [null, '"e1"', '"e1"', '"e2"']);
});

test('cache reload skips If-None-Match and ETag cache isolates credentials', async () => {
  const a = new GH({ token: 'tok-a', repo: 'o/r' });
  const b = new GH({ token: 'tok-b', repo: 'o/r' });
  const seen = [];
  await withFetch(async (_url, init) => {
    seen.push({ auth: init.headers.Authorization, inm: init.headers['If-None-Match'] || null });
    return {
      ok: true, status: 200,
      headers: { get: k => ({ etag: `"${init.headers.Authorization}"`, 'content-type': 'application/json' }[k.toLowerCase()] || null) },
      text: async () => JSON.stringify({ ok: true }),
    };
  }, async () => {
    await a.req('contents/x.json', GH.FRESH);
    await b.req('contents/x.json', GH.FRESH);
    await a.req('contents/x.json', { cache: 'reload' });
  });
  assert.deepEqual(seen, [
    { auth: 'Bearer tok-a', inm: null },
    { auth: 'Bearer tok-b', inm: null },
    { auth: 'Bearer tok-a', inm: null },
  ]);
});

test('exportEtags and importEtags round-trip validators across fresh GH state', async () => {
  const gh1 = new GH({ token: 'tok-1', repo: 'o/r' });
  let exported;
  await withFetch(async () => ({
    ok: true, status: 200,
    headers: { get: k => ({ etag: '"e9"', 'content-type': 'application/json' }[k.toLowerCase()] || null) },
    text: async () => JSON.stringify({ n: 9 }),
  }), async () => {
    await gh1.req('pulls?state=open', GH.FRESH);
    exported = GH.exportEtags();
  });

  await withFetch(async (_url, init) => {
    assert.equal(init.headers['If-None-Match'], '"e9"');
    return { ok: false, status: 304, headers: { get: () => null } };
  }, async () => {
    GH.importEtags(exported);
    const gh2 = new GH({ token: 'tok-1', repo: 'o/r' });
    assert.deepEqual(await gh2.req('pulls?state=open', GH.FRESH), { n: 9 });
  });
});

test('a read pinned to a commit sha keeps no ETag; a status, PR, or branch-compare read on a sha does', async () => {
  GH.memoClear();
  const gh = new GH({ token: 'tok', repo: 'o/r' });
  const sha = 'a'.repeat(40);
  const sha2 = 'b'.repeat(40);
  const seen = [];
  await withFetch(async (url, init) => {
    seen.push([String(url).split('/repos/o/r/')[1], init.headers['If-None-Match'] || null]);
    return {
      ok: true, status: 200,
      headers: { get: k => ({ etag: '"e"', 'content-type': 'application/json' }[k.toLowerCase()] || null) },
      text: async () => '{}',
    };
  }, async () => {
    for (let i = 0; i < 2; i++) {
      await gh.req(`git/trees/${sha}?recursive=1`, GH.FRESH);
      await gh.req(`compare/${sha}...${sha2}`, GH.FRESH);
      await gh.req(`compare/main...${sha}`, GH.FRESH);
      await gh.req(`compare/${sha}...claude/x`, GH.FRESH);
      await gh.req(`commits/${sha}/status`, GH.FRESH);
      await gh.req(`commits/${sha}/pulls`, GH.FRESH);
    }
  });
  assert.deepEqual(seen.slice(6).map(([, h]) => h), [null, null, '"e"', '"e"', '"e"', '"e"']);
  GH.memoClear();
});

test('a write forgets the written repository\'s reads, and the next read of the file asks GitHub with its ETag', async () => {
  GH.memoClear();
  const calls = [];
  await withFetch(async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET', inm: init.headers?.['If-None-Match'] || null });
    if (init.method === 'PUT') return new Response('{}', { status: 200 });
    return new Response(JSON.stringify({ url }), { status: 200, headers: { ETag: '"e-' + calls.length + '"' } });
  }, async () => {
    const a = new GH({ token: 'tok-1', repo: 'o/r1' });
    const b = new GH({ token: 'tok-1', repo: 'o/r2' });
    await a.req('contents/one.json?ref=main');
    await b.req('contents/two.json?ref=main');
    assert.equal(GH._etags.size, 2);

    await a.req('contents/one.json?ref=main', { method: 'PUT', body: '{}' });
    assert.equal([...GH._memo.keys()].some((k) => k.includes('/repos/o/r2/')), true, 'other repo memo survives write');
    assert.equal([...GH._memo.keys()].some((k) => k.includes('/repos/o/r1/')), false, 'written repo memo invalidated');

    await b.req('contents/two.json?ref=main', GH.FRESH);
    assert.equal(calls.at(-1).inm, '"e-2"', 'preserved ETag is sent as If-None-Match on subsequent fresh read');
    // Without an ETag the browser answers this one from its own cache, old text and all.
    await a.req('contents/one.json?ref=main');
    assert.equal(calls.at(-1).inm, '"e-1"', 'and on the first plain read of the file just written');
  });
  GH.memoClear();
});

test('a read made while a write is on its way is not kept past the write', async () => {
  GH.memoClear();
  let text = 'old', land;
  await withFetch(async (_url, init = {}) => {
    if (init.method !== 'PUT') return ok({ text });
    await new Promise((r) => { land = r; });
    text = 'new';
    return ok({});
  }, async () => {
    const gh = new GH({ repo: 'o/r' });
    const put = gh.req('contents/a.md', { method: 'PUT', body: '{}' });
    assert.equal((await gh.req('contents/a.md')).text, 'old');
    land();
    await put;
    assert.equal((await gh.req('contents/a.md')).text, 'new');
  });
  GH.memoClear();
});

test('concurrent GH.FRESH calls with matching identity share one network request', async () => {
  GH.memoClear();
  let hits = 0;
  await withFetch(async () => {
    const n = ++hits;
    await new Promise((r) => setTimeout(r, 15));
    return new Response(JSON.stringify({ hits: n }), { status: 200 });
  }, async () => {
    const ghA = new GH({ token: 'tok-1', repo: 'o/r' });
    const ghB = new GH({ token: 'tok-2', repo: 'o/r' });
    const [r1, r2, r3] = await Promise.all([
      ghA.req('contents/a.json', GH.FRESH),
      ghA.req('contents/a.json', GH.FRESH),
      ghB.req('contents/a.json', GH.FRESH),
    ]);
    assert.equal(hits, 2, 'tok-1 shares one concurrent FRESH request while tok-2 runs separately');
    assert.deepEqual(r1, r2);
    assert.notEqual(r1.hits, r3.hits);

    await ghA.req('contents/a.json', GH.FRESH);
    assert.equal(hits, 3, 'a subsequent FRESH read after completion hits the network again');
  });
  GH.memoClear();
});

// A re-read window (GH.freshFor): every read in it is a FRESH one, past the
// shared minute memo and with no-store, unless the caller named a cache of
// its own; after it, reads share the memo again. The Map's declared re-read
// opens one (inquiry refresh-shortcut-k8qopw).
test('GH.freshFor makes the reads inside its window fresh, and only those', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  t.after(() => { GH._freshUntil = 0; });
  GH._memo.clear();
  const gh = new GH({ repo: 'o/fresh' });
  const caches = [];
  await withFetch(async (_url, options) => { caches.push(options.cache || ''); return ok({ n: caches.length }); }, async () => {
    await gh.req('contents/a.json');
    await gh.req('contents/a.json');
    assert.deepEqual(caches, [''], 'a repeat read inside the minute is the memo\'s');
    GH.freshFor(1000);
    await gh.req('contents/a.json');
    await gh.req('contents/a.json', { cache: 'reload' });
    t.mock.timers.tick(1001);
    await gh.req('contents/a.json');
  });
  assert.deepEqual(caches, ['', 'no-store', 'reload'], 'fresh inside the window, the caller\'s own option kept, and the memo after it');
});

// Found, absent or unread: what the shared reads make of each answer.
const refused = (status, message = 'no answer') => Object.assign(new Error(message), { status });
const answer = (e) => Promise.reject(e);
const noting = async (run) => {
  const notes = [];
  globalThis.window = { __note: (e, about) => notes.push([e.message, about.where, about.why]) };
  try { return [await run(), notes]; } finally { delete globalThis.window; }
};
test('found gives what was read, null or the stand-in on a 404, and throws every other failure', async () => {
  assert.equal(await GH.found(Promise.resolve('text')), 'text');
  assert.equal(await GH.found(answer(refused(404))), null);
  assert.deepEqual(await GH.found(answer(refused(404)), []), []);
  for (const e of [refused(0), refused(403), new SyntaxError('Unexpected end of JSON input')])
    await assert.rejects(GH.found(answer(e), []), (got) => got === e);
});
test('readEach keeps going, in order, and names and notes what did not read', async () => {
  const at = { a: 'A', b: refused(403, 'limit'), c: refused(404), d: 'D', e: refused(0, 'dropped') };
  const read = (id) => GH.found(at[id] instanceof Error ? answer(at[id]) : Promise.resolve(at[id]));
  const [got, notes] = await noting(() => GH.readEach(Object.keys(at), read, { where: 'kits/x.js', what: 'letter' }));
  assert.deepEqual(got, { got: ['A', 'D'], unread: [{ id: 'b', error: 'GitHub refused the read (403)' }, { id: 'e', error: 'GitHub did not answer' }] }, 'an absent one is neither');
  assert.deepEqual(notes, [['limit', 'kits/x.js', 'The letter b is left out'], ['dropped', 'kits/x.js', 'The letter e is left out']]);
  const [files, none] = await noting(() => GH.readEach([{ path: 'x/y.json' }], () => { throw new Error('its number is 3'); }, { id: (f) => f.path }));
  assert.deepEqual(files, { got: [], unread: [{ id: 'x/y.json', error: 'its number is 3' }] }, 'a read that throws at once is caught too');
  assert.deepEqual(none, [], 'a caller that gives no `where` notes nothing');
});
test('leftOut says what is missing, and atLeast that a count is not the whole', () => {
  const un = (...ids) => ids.map((id) => ({ id, error: '403' }));
  assert.equal(GH.leftOut([], 'record'), null);
  assert.equal(GH.leftOut(undefined, 'record'), null);
  assert.deepEqual(GH.leftOut(un('docs/a.md'), 'record'), { text: '1 record could not be read: a.md', tip: 'docs/a.md: 403' });
  assert.equal(GH.leftOut(un('a', 'b', 'c', 'd', 'e'), 'record').text, '5 records could not be read: a, b, c and 2 more');
  assert.equal(GH.leftOut(un('a', 'b')).text, 'Could not be read: a, b');
  assert.deepEqual([[3], [3, []], [3, un('a')], [0, un('a')], [0, []]].map((x) => GH.atLeast(...x)), [3, 3, '3+', '?', 0]);
});
test('once shares one read, forgets a failed one, and keeps an incomplete one a minute', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1e12 });
  const map = new Map();
  let asked = 0, give = () => 'v';
  const get = (o) => GH.once(map, 'k', async () => { asked++; return give(); }, o);
  give = () => { throw refused(0); };
  await assert.rejects(Promise.all([get(), get()]));
  assert.equal(asked, 1, 'both waited for one read');
  give = () => ({ unread: [{ id: 'a' }] });
  await get(); await get();
  assert.equal(asked, 2, 'the failure was not kept');
  t.mock.timers.tick(61_000);
  give = () => 'whole';
  assert.equal(await get(), 'whole');
  t.mock.timers.tick(1e9);
  assert.equal(await get(), 'whole');
  assert.equal(asked, 3, 'kept for the visit');
  await get({ fresh: true }); await get({ ttl: 5 });
  assert.equal(asked, 4);
  const short = new Map(), read = () => GH.once(short, 'k', async () => ++asked, { ttl: 5 });
  assert.equal(await read(), 5); t.mock.timers.tick(6); assert.equal(await read(), 6);
});

test('a failed read is not remembered: asking again within the minute asks GitHub again', async () => {
  const gh = new GH({ repo: 'o/r' });
  let up = false;
  await withFetch(async () => up ? ok({ v: 1 }) : { ok: false, status: 502, headers: { get: () => null }, text: async () => '{}', json: async () => ({}) }, async () => {
    await assert.rejects(() => gh.req('contents/state.json'), /502/);
    up = true;
    assert.deepEqual(await gh.req('contents/state.json'), { v: 1 });
  });
});

// The clock and the pause are the case's own, so a minute passes at once.
const brake = (t, answer) => {
  const now0 = Date.now, was = { ...GH.BRAKE }, tapped = GH._tapped, clock = { now: 1e12, asked: 0, tap: false, notes: [] };
  Date.now = () => clock.now; GH.BRAKE.pause = 1; GH._tapped = () => clock.tap;
  globalThis.window ??= { }; const own = globalThis.window, note = own.__note; own.__note = (e, o) => clock.notes.push(o.why);
  t.after(() => { Date.now = now0; Object.assign(GH.BRAKE, was); GH._tapped = tapped; own.__note = note; GH.memoClear(); });
  clock.refuse = { ok: false, status: 404, headers: { get: () => null }, text: async () => '{}', json: async () => ({ message: 'Not Found' }) };
  clock.fetch = async (u, init) => { clock.asked++; return answer(clock, u, init); };
  return clock;
};

test('an address that keeps failing is asked five times a minute at most, and says so', async (t) => {
  const c = brake(t, (k) => k.refuse), gh = new GH({ repo: 'o/r' });
  await withFetch(c.fetch, async () => {
    let last;
    for (let i = 0; i < 40; i++) { c.now += 100; last = await gh.req('pulls/7/files').catch((e) => e); }
    assert.equal(c.asked, 5);
    assert.equal(last.status, 404, 'what failed is still told');
    assert.equal(last.again, true);
    assert.equal(last.at, 1e12 + 500, 'and when it was last asked');
    assert.match(last.message, /Not Found.*was not asked again/);
    assert.deepEqual(c.notes, ['Not asked again for a minute, after 5 failures: o/r/pulls/7/files']);
    await gh.req('pulls/8/files').catch(() => {});
    assert.equal(c.asked, 6, 'another address is its own');
    c.now += 61000;
    await gh.req('pulls/7/files').catch(() => {});
    assert.equal(c.asked, 7, 'a minute later it is asked again');
  });
});

test('a tap, a success, a write and another token each let a failing address be asked at once', async (t) => {
  let up = false;
  const c = brake(t, (k, u, init) => (up || init?.method === 'PUT' ? ok({ v: 1 }) : k.refuse)), gh = new GH({ repo: 'o/r', token: 't' });
  await withFetch(c.fetch, async () => {
    const wear = async () => { for (let i = 0; i < 8; i++) await gh.req('contents/a.json').catch(() => {}); };
    const asks = async (n, why) => { const was = c.asked; await gh.req('contents/a.json').catch(() => {}); assert.equal(c.asked - was, n, why); };
    await wear(); await asks(0, 'held');
    c.tap = true; await asks(0, 'not twice within the pause'); c.now += 1; await asks(1, 'a tap'); c.tap = false;
    await asks(0, 'held again');
    await gh.req('contents/b.json', { method: 'PUT', body: '{}' }); await asks(1, 'a write');
    await wear(); await asks(0, 'held'); GH.memoClear(); await asks(1, 'another token');
    GH.memoClear();
    const fail4 = async (why) => { up = false; GH._memo.clear(); for (let i = 0; i < 4; i++) await asks(1, why); };
    await fail4('four failures'); up = true; await asks(1, 'it answers'); await fail4('and the count starts over');
  });
});

test('a caller\'s own If-None-Match goes out alone, whatever its case', async () => {
  const gh = new GH({ repo: 'o/r' });
  const seen = [];
  await withFetch(async (_url, init) => {
    seen.push(Object.entries(init.headers).filter(([k]) => k.toLowerCase() === 'if-none-match'));
    return { ok: true, status: 200, headers: { get: k => (k.toLowerCase() === 'etag' ? '"kept"' : null) }, text: async () => '{}' };
  }, async () => {
    for (let i = 0; i < 2; i++) await gh.req('pulls?state=open', { cache: 'no-store', headers: { 'if-none-match': '"mine"' } });
  });
  assert.deepEqual(seen, [[['if-none-match', '"mine"']], [['if-none-match', '"mine"']]], 'the kept validator is not added beside it');
});

test('a refusal says which limit it met: the hour, or too many requests at once', () => {
  const no = (detail, rateRemaining) => Object.assign(new Error('GitHub Error 403: ' + detail), { status: 403, detail, rateRemaining });
  assert.match(GH.why(no('API rate limit exceeded for user ID 1.', 0)), /hourly limit is used up/);
  assert.match(GH.why(no('You have exceeded a secondary rate limit. Please wait a few minutes before you try again.', 3012)), /^too many requests at once/);
  assert.equal(GH.why(no('Resource not accessible by integration', 3012)), 'GitHub refused the read (403)');
});

// ── A library file the API refuses ──────────────────────────────────────────

// What load() asked, in order: 'api quiet', 'api', or the raw address.
function refusing(statuses, raw) {
  const gh = new GH({ repo: 'o/r', loadBase: 'lib/' }), asked = [], ran = [];
  gh.req = async (path, opts = {}) => {
    asked.push(opts.quiet ? 'api quiet' : 'api');
    const s = statuses.shift();
    if (s) throw Object.assign(new Error('GitHub Error ' + s), { status: s });
    return { content: GH.toBase64('from the API'), size: 12, sha: 'x' };
  };
  gh.run = (path, text) => { ran.push([path, text]); };
  const load = async (t) => {
    t.mock.method(globalThis, 'fetch', async (url) => { asked.push(String(url)); return raw ? new Response(raw) : new Response('', { status: 429 }); });
    await gh.load('kits/x.js');
  };
  return { asked, ran, load };
}
const RAW_X = 'https://raw.githubusercontent.com/o/r/main/lib/kits/x.js';

test('a library file the API gives is one read', async (t) => {
  const g = refusing([], 'from raw');
  await g.load(t);
  assert.deepEqual(g.asked, ['api quiet']);
  assert.deepEqual(g.ran, [['kits/x.js', 'from the API']]);
});

for (const s of [403, 429]) test(`a library file the API refuses (${s}) is read from raw.githubusercontent, and nothing else is told`, async (t) => {
  const g = refusing([s], 'from raw');
  await g.load(t);
  assert.deepEqual(g.asked, ['api quiet', RAW_X]);
  assert.deepEqual(g.ran, [['kits/x.js', 'from raw']]);
});

test('where raw refuses too, the file is asked for once more as any read, and the error names it', async (t) => {
  const g = refusing([403, 403], '');
  await assert.rejects(g.load(t), (e) => e.loading === 'lib/kits/x.js' && /Failed to load script lib\/kits\/x\.js: GitHub Error 403/.test(e.message));
  assert.deepEqual(g.asked, ['api quiet', RAW_X, 'api']);
  assert.deepEqual(g.ran, []);
});

test('a refused token is not tried on raw, and the second read tells gh-auth.js', async (t) => {
  const g = refusing([401, 401], 'from raw');
  await assert.rejects(g.load(t), /GitHub Error 401/);
  assert.deepEqual(g.asked, ['api quiet', 'api']);
});

test('a library file that is not there, or a dropped connection, is one read', async (t) => {
  for (const s of [404, 500]) {
    const g = refusing([s], 'from raw');
    await assert.rejects(g.load(t), new RegExp('GitHub Error ' + s));
    assert.deepEqual(g.asked, ['api quiet']);
    t.mock.restoreAll();
  }
});
