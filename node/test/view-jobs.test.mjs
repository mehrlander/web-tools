// The views' reads run as jobs (lib/gh-boot.js, the job ledger), which credit
// a call to the job whose named frame is in the call's async stack. V8 ends
// that stack at a promise with more than one reaction, so a read kept in a
// memo that hung a .catch on its promise lost every call it made past its
// first await, whatever job awaited it. The open-call list
// (lib/kits/user-calls.js, UserCalls.list) and the inquiry records
// (lib/kits/inquiry-records.js, readAll) were two such memos: the shell's
// count of open calls, the Calls view and the Program view's inquiries all
// read through them, and their blob reads went unclaimed (headless run on
// ?view=map, 2026-12-15: about 400 of 473 unclaimed calls).
//
// Run in Node's own realm against the real gh-boot.js, not in jsdom: V8's
// async frames do not cross into jsdom's realm, so there the ledger credits
// nothing at all.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, withReads } from './bootstrap.mjs';

const tick = () => new Promise((r) => setTimeout(r, 1));

// gh-boot with its loads stubbed, as traffic.test.mjs boots it, then a GH whose
// reads reach the wrapped fetch only after an await, as gh-api's do.
async function boot(files, texts) {
  const src = readFileSync(path.join(repoRoot, 'lib/gh-boot.js'), 'utf8');
  const win = {
    gh: new (class { async load() {} async get() { return { text: 'x', sha: 'deadbeef', size: 1 }; } async read() {} })(),
    fetch: async () => { await tick(); return { status: 200, headers: { get: () => null } }; },
    location: { hash: '' },
    addEventListener() {},
    dispatchEvent() {},
  };
  await new Function('gh', 'window', 'CustomEvent', 'performance', 'setTimeout', 'clearTimeout', 'document', 'console', src)(
    win.gh, win, CustomEvent, performance, setTimeout, clearTimeout, undefined, console);
  let fail = false;
  withReads(win).GH = class {
    static FRESH = { cache: 'no-store' };
    constructor(o) { this.repo = o.repo; }
    async req(p) {
      await tick();
      await win.fetch('https://api.github.com/repos/' + this.repo + '/' + p);
      if (fail) { const e = new Error('offline'); e.status = 503; throw e; }
      return { tree: Object.entries(files).map(([p, sha]) => ({ path: p, type: 'blob', sha })) };
    }
    async _blobBytes(sha) {
      await tick();
      await win.fetch('https://api.github.com/repos/' + this.repo + '/git/blobs/' + sha);
      return new TextEncoder().encode(texts[sha]);
    }
  };
  win.failNext = (v) => { fail = v; };
  // The kits read window when they run, not only when they load.
  globalThis.window = win;
  for (const f of ['lib/kits/user-calls.js', 'lib/kits/kept-files.js', 'lib/kits/inquiry-records.js'])
    new Function(readFileSync(path.join(repoRoot, f), 'utf8'))();
  return win;
}

const call = (id) => JSON.stringify({ schema: 'user-call/1', id, kind: 'decision', status: 'open', created: '2026-12-15T00:00:00Z', question: id + '?' });
const rec = (id) => `---\nid: ${id}\ntitle: ${id}\nstatus: open\n---\n\n# ${id}\n`;

test('the open-call list reads in a job of its own, with the cause of the one that asked first', async () => {
  const win = await boot({ 'c1.json': 's1', 'c2.json': 's2', 'c3.json': 's3' }, { s1: call('c1'), s2: call('c2'), s3: call('c3') });
  const [list] = await Promise.all([win.__job('Count open calls', { cause: 'boot' }, () => win.UserCalls.list({ token: 't' })),
    win.__job('Calls: calls', { cause: 'arrival' }, () => win.UserCalls.list({ token: 't' }))]);
  assert.equal(list.length, 3);
  const [job, ...more] = win.__jobs.filter((j) => j.name === 'Read the user calls');
  assert.deepEqual([job.cause, more.length], ['boot', 0]);
  const rows = win.__traffic.filter((e) => /git\/(trees|blobs)/.test(e.url));
  assert.equal(rows.length, 4, 'one tree read and a blob a call');
  assert.deepEqual(rows.filter((e) => e.job !== job.id).map((e) => e.url), [], 'no read goes unclaimed');
  assert.equal(job.calls, 4);
});

test('a failed list is forgotten, so the next asks again', async () => {
  const win = await boot({ 'c1.json': 's1' }, { s1: call('c1') });
  win.failNext(true);
  await assert.rejects(() => win.UserCalls.list({ token: 't' }), /offline/);
  win.failNext(false);
  const again = await win.UserCalls.list({ token: 't' });
  assert.deepEqual(again.map((c) => c.id), ['c1'], 'the failure was not kept');
});

test('the inquiry records claim every blob they read for the job that awaits them', async () => {
  const win = await boot({ 'a-aaaaaa.md': 'r1', 'b-bbbbbb.md': 'r2' }, { r1: rec('a-aaaaaa'), r2: rec('b-bbbbbb') });
  const gh = new win.GH({ repo: 'o/store' });
  const out = await win.__job('Program: inquiries', { cause: 'arrival' }, () => win.InquiryRecords.readAll(gh, { store: win.UserCalls.memStore() }));
  assert.equal(out.records.length, 2);
  const [job] = win.__jobs;
  const rows = win.__traffic.filter((e) => /git\/(trees|blobs)/.test(e.url));
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.filter((e) => e.job !== job.id).map((e) => e.url), [], 'no read goes unclaimed');
});

test('failed inquiry records are forgotten, so the next read asks again', async () => {
  const win = await boot({ 'a-aaaaaa.md': 'r1' }, { r1: rec('a-aaaaaa') });
  const gh = new win.GH({ repo: 'o/store2' });
  win.failNext(true);
  await assert.rejects(() => win.InquiryRecords.readAll(gh, { store: win.UserCalls.memStore() }));
  win.failNext(false);
  const again = await win.InquiryRecords.readAll(gh, { store: win.UserCalls.memStore() });
  assert.equal(again.records.length, 1);
});
