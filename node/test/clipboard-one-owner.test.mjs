// ONE OWNER FOR THE CLIPBOARD WRITE: window.copy.text in lib/vanilla-bundle.js,
// which every page loads first. It waits for a click where the page lacks focus,
// tries the clipboard API, falls back to the hidden textarea
// (window.copy.legacy), and answers whether the text was written, so a button
// never says Copied over a refusal. kits/io.js's io.copy is the same function,
// and io.js keeps the paste half.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, makeWindow, runLib } from './bootstrap.mjs';
import { lift } from './lift.mjs';
import { excusesHold, linesMatching, sources } from './one-home.mjs';

const KITS = 'lib/kits';
const { Event } = globalThis; // Node's own, which makeWindow() replaces with jsdom's

const HOME = 'lib/vanilla-bundle.js';
const ALLOWED = new Map([
  [HOME, 'the owner'],
  // annotate.js's exception is earned: the card mounts into ARBITRARY
  // documents, including a page running inside a toss frame, so its fallback
  // selects into `S.doc` rather than the top-level `document`, and marks its
  // textarea so its own observer ignores it.
  ['lib/kits/annotate.js', 'mounts into documents of others'],
]);

test('only vanilla-bundle.js (and the annotator) implement the legacy clipboard write', () => {
  const offenders = linesMatching((line) => /execCommand\(\s*['"]copy['"]\s*\)/.test(line));
  assert.deepEqual(offenders(sources(ALLOWED)), [],
    'these re-implement the legacy copy; delegate to window.copy.legacy (or io.copy) instead');
  excusesHold(ALLOWED, HOME, offenders, 'writes the clipboard itself');
});

// The files that still write the clipboard themselves or carry a delegate to
// io.copy. The list may only shrink: a new copy button calls copy.text.
const WAITING = new Set(`
  lib/alpineComponents/compress-output.js
  lib/alpineComponents/console.js
  lib/alpineComponents/estate.js
  lib/alpineComponents/idea-board.js
  lib/alpineComponents/inquiry-brief.js
  lib/alpineComponents/powershell-file.js
  lib/alpineComponents/powershell-outpost-view.js
  lib/alpineComponents/program.js
  lib/alpineComponents/session-brief.js
  lib/alpineComponents/stage.js
  lib/alpineComponents/state-view.js
  lib/alpineComponents/transform-workbench.js
  lib/alpineComponents/user-call-form.js
  lib/alpineComponents/viewer.js
  lib/alpineComponents/waiting.js
  lib/kits/annotate.js
  lib/kits/brief.js
  lib/kits/chat-render.js
  lib/kits/fab-inspect.js
  lib/kits/fab-notes.js
  lib/kits/fab-probe.js
  lib/kits/fab-stage.js
  lib/kits/look.js
  lib/kits/map-deck.js
  lib/kits/md-diff.js
  lib/kits/md-doc.js
  lib/kits/md-edit.js
  lib/kits/md-track.js
  lib/kits/peek.js
  lib/kits/record-deck.js
  lib/kits/redact.js
  lib/kits/tabular-explorer.js
`.trim().split(/\s+/));

test('a new copy button calls window.copy.text', () => {
  const offenders = linesMatching((line) => /io\??\.copy\(|clipboard\.writeText/.test(line));
  assert.deepEqual(offenders(sources(new Set([...WAITING, HOME, 'lib/kits/io.js'])).filter((f) => /^lib\/(?!kits\/demos\/)/.test(f))), []);
});

test('a kit that keeps io.js ready fetches it as it loads, and copies through it inside the click', () => {
  // Fetched when the kit loads, never inside the click: a write has to run in
  // the gesture that asked for it, and an await before it can spend the user
  // activation Safari counts. The other kits that call io.copy (brief,
  // fab-peek, fab-take) load it on the way to their first copy, and md-edit.js
  // is loaded by md-doc.js, which has fetched it.
  for (const name of ['chat-render.js', 'md-doc.js', 'md-edit.js']) {
    const { window } = makeWindow(), loads = [], copied = [];
    window.gh = { load: async (p) => { loads.push(p); } };
    runLib(window, `${KITS}/${name}`);
    assert.ok(name === 'md-edit.js' || loads.includes('kits/io.js'), name + ' fetches io.js at load time');
    window.io = { copy: async (text) => { copied.push(text); return true; } };
    const copyText = new Function('window', lift(readFileSync(join(repoRoot, KITS, name), 'utf8'), 'copyText') + 'return copyText;')(window);
    copyText('held text');
    assert.deepEqual(copied, ['held text'], name + ' delegates the write, before anything is awaited');
  }
});

test('a kit that does not copy carries no clipboard machinery', () => {
  // The list above is a membership claim in one direction only. This is the
  // other: session-export draws the session outline and has no copy control, so
  // an io.js fetch sitting in it would be a load nothing spends.
  const src = readFileSync(join(repoRoot, KITS, 'session-export.js'), 'utf8');
  assert.doesNotMatch(src, /window\.io\.copy/, 'no clipboard delegate');
  assert.doesNotMatch(src, /kits\/io\.js/, 'and nothing fetches io.js for it');
});

const SOURCES = [HOME, 'lib/kits/io.js'].map((f) => readFileSync(join(repoRoot, f), 'utf8'));

function clipboardPage({ focused = false, secure = true, clipboard = {}, copyResult = true,
                         pasteText = '', pasteError } = {}) {
  const timers = [], textareas = [], copies = [], listenerErrors = [];
  let inClick = false;
  class ClipboardDocument extends EventTarget {
    hasFocus() { return focused; }
    // Catch returned listener promises so a broken deferred operation can be
    // observed as unsettled without also causing an unhandled rejection.
    addEventListener(type, listener, options) {
      super.addEventListener(type, event => {
        const result = listener(event);
        result?.catch?.(error => listenerErrors.push(error));
      }, options);
    }
    createElement(tag) {
      assert.equal(tag, 'textarea');
      const ta = { value: '', style: {}, setAttribute() {}, focus() {}, select() {},
                   remove() { textareas.splice(textareas.indexOf(ta), 1); } };
      return ta;
    }
    execCommand(command) {
      if (command === 'copy') { copies.push({ text: textareas.at(-1).value, inClick }); return copyResult; }
      assert.equal(command, 'paste');
      if (pasteError) throw pasteError;
      textareas.at(-1).value = pasteText;
      return false; // iOS can populate the textarea while returning false.
    }
  }
  const document = new ClipboardDocument();
  document.body = { appendChild: ta => textareas.push(ta) };
  const window = { isSecureContext: secure, navigator: { clipboard } };
  for (const source of SOURCES) new Function('window', 'document', 'navigator', 'AbortController', 'DOMException', 'setTimeout', 'console', source)(
    window, document, window.navigator, AbortController, DOMException,
    (run, ms) => timers.push({ run, ms }), { log() {}, error() {} });
  return {
    io: window.io, copies, textareas, listenerErrors,
    get inClick() { return inClick; },
    get clicks() { return getEventListeners(document, 'click').length; },
    focus() { focused = true; },
    click() {
      focused = true; inClick = true;
      try { document.dispatchEvent(new Event('click')); } finally { inClick = false; }
    },
    runTimers() {
      let count = 0;
      while (timers.length) {
        assert.ok(++count <= 4, 'the clipboard fallback schedules a bounded number of timers');
        timers.shift().run();
      }
    },
    clean() {
      assert.equal(getEventListeners(document, 'click').length, 0, 'no deferred click remains');
      assert.equal(timers.length, 0, 'no fallback timer remains');
      assert.equal(textareas.length, 0, 'the fallback textarea was removed');
      assert.deepEqual(listenerErrors, [], 'the click handler left no rejected promise behind');
    },
  };
}

function observe(promise) {
  const state = { status: 'pending' };
  promise.then(value => Object.assign(state, { status: 'fulfilled', value }),
               error => Object.assign(state, { status: 'rejected', error }));
  return state;
}

const microtasks = async () => { for (let n = 0; n < 8; n++) await Promise.resolve(); };

test('a deferred modern copy returns success and starts writing in the click', async () => {
  const writes = [];
  const page = clipboardPage({ clipboard: { writeText: text => {
    writes.push({ text, inClick: page.inClick });
    return Promise.resolve();
  } } });
  const state = observe(page.io.copy('held text'));
  assert.deepEqual(writes, [], 'an unfocused call waits');
  assert.equal(page.clicks, 1);
  page.click();
  assert.deepEqual(writes, [{ text: 'held text', inClick: true }], 'writing starts before the click returns');
  await microtasks();
  assert.deepEqual(state, { status: 'fulfilled', value: true });
  page.clean();
});

for (const answer of [true, false]) {
  test('a deferred legacy copy returns ' + answer, async () => {
    const page = clipboardPage({ secure: false, copyResult: answer });
    const state = observe(page.io.copy('legacy text'));
    page.click();
    assert.deepEqual(page.copies, [{ text: 'legacy text', inClick: true }]);
    await microtasks();
    assert.deepEqual(state, { status: 'fulfilled', value: answer });
    page.clean();
  });
}

test('a deferred modern paste returns text and starts reading in the click', async () => {
  const reads = [];
  const page = clipboardPage({ clipboard: { readText: () => {
    reads.push(page.inClick);
    return Promise.resolve('clipboard text');
  } } });
  const state = observe(page.io.paste());
  assert.deepEqual(reads, []);
  page.click();
  assert.deepEqual(reads, [true], 'reading starts before the click returns');
  await microtasks();
  assert.deepEqual(state, { status: 'fulfilled', value: 'clipboard text' });
  page.clean();
});

for (const focused of [false, true]) {
  test('a newer ' + (focused ? 'focused' : 'unfocused') + ' copy settles the older caller and wins', async () => {
    const writes = [];
    const page = clipboardPage({ clipboard: { writeText: text => {
      writes.push(text);
      return Promise.resolve();
    } } });
    const older = observe(page.io.copy('older'));
    if (focused) page.focus();
    const newer = observe(page.io.copy('newer'));
    await microtasks();
    assert.deepEqual(older, { status: 'fulfilled', value: false });
    assert.equal(page.clicks, focused ? 0 : 1);
    page.click();
    await microtasks();
    assert.deepEqual(newer, { status: 'fulfilled', value: true });
    assert.deepEqual(writes, ['newer'], 'the stale copy cannot overwrite the newer text on a later click');
    page.click();
    assert.deepEqual(writes, ['newer'], 'the deferred write runs once');
    page.clean();
  });

  test('a newer ' + (focused ? 'focused' : 'unfocused') + ' paste cancels the older caller', async () => {
    let reads = 0;
    const page = clipboardPage({ clipboard: { readText: () => {
      reads++;
      return Promise.resolve('latest text');
    } } });
    const older = observe(page.io.paste());
    if (focused) page.focus();
    const newer = observe(page.io.paste());
    await microtasks();
    assert.equal(older.status, 'rejected');
    assert.equal(older.error.name, 'AbortError', 'supersession is cancellation, not empty clipboard text');
    assert.equal(page.clicks, focused ? 0 : 1);
    page.click();
    await microtasks();
    assert.deepEqual(newer, { status: 'fulfilled', value: 'latest text' });
    assert.equal(reads, 1, 'only the latest request reads');
    page.click();
    assert.equal(reads, 1);
    page.clean();
  });
}

for (const method of ['paste', 'pasteItems']) {
  test('a rich clipboard read cancels an older ' + method + ' focus wait', async () => {
    let textReads = 0, richReads = 0;
    const clipboard = { readText: async () => { textReads++; return 'stale text'; } };
    const page = clipboardPage({ clipboard });
    const older = observe(page.io[method]());
    assert.equal(page.clicks, 1, 'the older read is waiting for focus');
    const html = '<p>new clipboard text</p>';
    clipboard.read = async () => {
      richReads++;
      return [{ types: ['text/html'], getType: async () => new Blob([html], { type: 'text/html' }) }];
    };
    const latest = await page.io.pasteItems();
    await microtasks();
    assert.equal(older.status, 'rejected');
    assert.equal(older.error.name, 'AbortError');
    assert.deepEqual(latest, [{ kind: 'text', type: 'text/html', text: html, size: html.length }]);
    assert.equal(richReads, 1);
    assert.equal(page.clicks, 0, 'the rich read removes the older text-read listener');
    page.click();
    await microtasks();
    assert.equal(textReads, 0, 'a later click cannot run the superseded read');
    assert.equal(richReads, 1);
    page.clean();
  });
}

test('a deferred paste rejects when modern and legacy reads cannot supply text', async () => {
  const page = clipboardPage({ clipboard: { readText: async () => { throw new Error('Permission denied'); } } });
  const state = observe(page.io.paste());
  page.click();
  await microtasks();
  assert.equal(page.textareas.length, 1, 'a refused modern read reaches the legacy fallback');
  page.runTimers();
  await microtasks();
  assert.equal(state.status, 'rejected', 'the waiting caller settles instead of hanging');
  assert.match(state.error.message, /Paste unavailable/);
  page.clean();
});

test('a deferred legacy paste reads the textarea even when execCommand returns false', async () => {
  const page = clipboardPage({ secure: false, pasteText: 'iOS pasted text' });
  const state = observe(page.io.paste());
  page.click();
  page.runTimers();
  await microtasks();
  assert.deepEqual(state, { status: 'fulfilled', value: 'iOS pasted text' });
  page.clean();
});

for (const focused of [false, true]) {
  test('a throwing legacy paste cleans up and rejects its ' + (focused ? 'focused' : 'deferred') + ' caller', async () => {
    const error = new Error('Paste command blocked');
    const page = clipboardPage({ focused, secure: false, pasteError: error });
    const state = observe(page.io.paste());
    if (!focused) page.click();
    assert.doesNotThrow(() => page.runTimers(), 'the timer routes the error to the clipboard caller');
    await microtasks();
    assert.equal(state.status, 'rejected');
    assert.equal(state.error, error);
    page.clean();
  });
}
