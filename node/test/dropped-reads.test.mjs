// A read that failed is not a read that found nothing. Where a catch drops the
// failure, a view draws a refused read as an empty list, a zero or a section
// that is not there. node/build/dropped-reads.mjs finds each such catch, and
// docs/dropped-reads.csv holds how many a file may still have. On main,
// refresh-derived.yml lowers a count as its file is converted; nothing raises one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { all, allowed, dropped } from '../build/dropped-reads.mjs';

const HOW = `Let the failure out, or say it (lib/gh-api.js, "Found, absent or unread"):
  const file = await GH.found(gh.get(path));                      // null on a 404; the view shows the rest
  const { got, unread } = await GH.readEach(ids, (id) => read(id), { where: 'kits/x.js', what: 'record' });
  this.left = GH.leftOut(unread, 'record');                       // { text, tip } for the view, or null
  catch (e) { this.err = 'Could not read the records: ' + (e?.message || e); }
  catch (e) { window.__note?.(e, { where: 'kits/x.js', why: 'The records show no age' }); }`;

test('no file drops more failed reads than docs/dropped-reads.csv allows it', () => {
  const may = allowed();
  const over = [...all()].filter(([f, d]) => d.length > (may.get(f) ?? 0))
    .map(([f, d]) => `${f} drops ${d.length} failed reads, and ${may.get(f) ?? 0} are allowed. One of these is new:\n`
      + d.map(({ line, text }) => `  ${f}:${line}  ${text}`).join('\n'));
  assert.equal(over.length, 0, over.join('\n') + '\n' + HOW);
});

// The scan itself: what drops a failure, and what keeps it.
const n = (body) => dropped(`async function f(gh, m) { ${body} }`).length;
const caught = (handler, body = 'return await gh.get(p);') => n(`try { ${body} } ${handler}`);
test('a catch around a read that does nothing with the error drops it', () => {
  for (const h of ['catch {}', 'catch (e) {}', 'catch { return []; }', 'catch (e) { this.rows = []; }', 'catch (e) { if (this.key === k) this.rows = null; }'])
    assert.equal(caught(h), 1, h);
  for (const x of ['gh.get(p).catch(() => null)', 'gh.req(p).then((r) => r.rows, () => [])', 'fetch(u).catch(() => {})', 'this.registry().get(p).catch(() => null)',
    'Notes.load(gh).catch(() => [])', 'Matters.one(id, { token }).catch(() => null)', 'readRecord(p).catch(() => {})', 'GH.found(gh.get(p)).catch(() => null)'])
    assert.equal(n('return ' + x), 1, x);
});
test('a wait on the file\'s own function that reads is a read', () => {
  const page = (body) => dropped(`function thing() { return { async json(p) { return JSON.parse((await gh.get(p)).text); }, async quiet(p) { try { return await gh.get(p); } catch (e) { this.err = e.message; } }, async load() { ${body} } }; }`).length;
  assert.equal(page('try { this.names = await this.json(p); } catch {}'), 1);
  assert.equal(page('return this.json(p).catch(() => null)'), 1);
  assert.equal(page('try { this.names = await this.json(p); } catch (e) { this.err = e.message; }'), 0);
  assert.equal(page('try { await this.quiet(p); } catch {}'), 0, 'one that keeps its own failure lets none out');
  assert.equal(page('try { const r = await other.json(); } catch {}'), 0, 'another object\'s function of that name is not this one');
});
test('an answer that is not ok read as nothing is a dropped read', () => {
  for (const x of ['r.ok ? await r.json() : []', 'r.ok ? await r.text() : ""', '!r.ok ? null : await r.json()', 'r?.ok ? (await r.json()).rows : undefined']) assert.equal(n('const r = await fetch(u); return ' + x), 1, x);
  for (const x of ['r.ok ? await r.json() : fail(r)', 'ok ? short : ""', 'r.ok ? "fine" : "HTTP " + r.status']) assert.equal(n('const r = await fetch(u); return ' + x), 0, x);
});
test('naming the error is not keeping it', () => {
  for (const h of ['void e;', 'e;', 'e.message;', 'console.warn("x", e);', 'String(e);', 'const why = e.message;', 'if (e) return null;', 'if (e.name) return null;', 'e = null;', 'return (e, null);', 'return e ? [] : null;'])
    assert.equal(caught(`catch (e) { ${h} }`), 1, h);
  assert.equal(n('return gh.get(p).catch((e) => void e)'), 1);
});
test('a failure that is thrown, noted, shown or told from a 404 is kept', () => {
  for (const h of ['throw e;', 'if (e?.status === 404) return null; throw e;', 'if (e?.status !== 404) this.failed = true;', 'this.err = "Not read: " + (e?.message || e);',
    'window.__note?.(e, { where, why });', 'return { state: "error", err: e.message };', 'say(e);', 'const why = e.message; this.err = why;', 'unread.push({ id, error: String(e) });'])
    assert.equal(caught(`catch (e) { ${h} }`), 0, h);
  assert.equal(n('return gh.get(p).catch((e) => ({ error: e.message }))'), 0);
});
test('only a read counts, and only a failure that reaches the catch', () => {
  for (const x of ['m.get(k)', 'new URLSearchParams(s).get("a")', 'JSON.parse(s)', 'await gh.load("kits/x.js")', 'localStorage.getItem(k)', 'await navigator.clipboard.readText()'])
    assert.equal(caught('catch {}', x + ';'), 0, x);
  assert.equal(caught('catch {}', 'const { got } = await GH.readEach(ids, (id) => gh.get(id), o);'), 0, 'readEach names what did not read');
  assert.equal(n('try { try { await gh.get(p); } catch (e) { this.err = e.message; } } catch {}'), 0, 'the inner catch has it');
  assert.equal(n('try { try { await gh.get(p); } catch (e) { throw new Error(e.message); } } catch {}'), 1);
});
test('a page\'s scripts are read, each at its own line', () => {
  assert.deepEqual(dropped('<p>\n<script type="application/json">{"a":1}</script>\n<script>\nfetch(u)\n  .catch(() => null);\n</script>', 'a.html').map((d) => d.line), [5]);
});
