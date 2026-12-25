// alpineComponents/compress-output.js and compress-input-cm.js, the two panels
// of pages/compression-helper.html, over the real kits/messaging.js. The
// compression itself is compression.test.mjs's; here it is a stand-in each
// case answers when it likes, so the order of the answers can be chosen.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKit, makeWindow, startAlpine, until } from './bootstrap.mjs';

const NS = 'compress-helper';

// Mount one panel. `asked` holds the runs still waiting: { text, done, fail }.
async function panel(name, { load = async () => null, isJS = async () => false, cm6 } = {}) {
  const { window } = makeWindow({ html: `<!doctype html><html><body><div x-data="${name}()"></div></body></html>` });
  const asked = [], notes = [], editor = {};
  window.__note = (e, about) => { notes.push(about.why); };
  window.persistence = { load, save: async () => {} };
  loadKit('messaging', { window });
  window.compression = {
    acorn: { isJS },
    text: {
      findCompressedChunks: () => [], detectCompressionType: () => null,
      process: (text) => new Promise((done, fail) => asked.push({ text, fail, done: (output) => done({
        output, outSize: output.length, isCompressed: false, packingSegments: [{ t: 'payload', v: output }],
        sizes: { raw: text.length, brotli: null, gzip: 1 } }) })),
    },
  };
  globalThis.cm6 = window.cm6 = cm6 || { create: async (root, opts) => { Object.assign(editor, opts); return { setLanguage() {}, setWrap() {} }; } };
  const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', `lib/alpineComponents/${name === 'compressOutput' ? 'compress-output' : 'compress-input-cm'}.js`]);
  const el = window.document.querySelector('[x-data]');
  await until(() => el.querySelector('b'), 'the panel');
  return { window, el, asked, notes, editor, at: Alpine.$data(el), type: (text) => window.messaging.publish(NS + '.input', 'change', text) };
}

test('the output is the newest text\'s, whichever run answers last', async () => {
  const { asked, at, el, type } = await panel('compressOutput');
  type('first'); type('second');
  await until(() => asked.length === 2, 'both runs');
  asked[1].done('SECOND');
  await until(() => at.output === 'SECOND');
  asked[0].done('FIRST');
  await until(() => /Br:–/.test(el.textContent), 'a size that is not known, as a dash');
  assert.equal(at.output, 'SECOND');
  type('third');
  type('');
  asked[2].done('THIRD');
  await until(() => at.input === '');
  assert.equal(at.output, '', 'nothing comes back for a box that was emptied');
});

test('a run that failed leaves nothing to copy, and a refused copy says so', async () => {
  const { window, asked, at, el, type } = await panel('compressOutput');
  type('first');
  asked[0].done('FIRST');
  await until(() => at.output === 'FIRST');
  type('second');
  asked[1].fail(new Error('no codec'));
  await until(() => /Error: no codec/.test(el.querySelector('pre').textContent), 'the reason, in the pane');
  assert.equal(at.output, '');
  assert.equal(at.metrics, '', 'and no sizes of the run before');
  window.copy.text = async () => false;
  [...el.querySelectorAll('button')].find(b => b.textContent === 'Copy').click();
  await until(() => at.copyText === 'Copy failed');
});

test('kept text that cannot be read, or an editor that does not load, is said and stops nothing', async () => {
  const refused = async () => { throw new Error('IndexedDB is refused'); };
  const { editor, notes, at } = await panel('compressInputCm', { load: refused });
  await until(() => editor.onChange, 'the editor');
  assert.equal(notes.length, 1);
  editor.onChange('plain');
  await until(() => at.input === 'plain');

  const bare = await panel('compressInputCm', { cm6: { create: async () => { throw new Error('no CDN'); } } });
  await until(() => /The editor did not load: no CDN/.test(bare.el.textContent), 'the reason, in the box');

  const out = await panel('compressOutput', { load: refused });
  out.type('typed');
  await until(() => out.asked.length, 'the panel runs on its defaults');
});

test('a late answer does not say what the newest text is, and a cursor move asks nothing', async () => {
  const parses = [];
  const { window, editor, at } = await panel('compressInputCm', { isJS: (text) => new Promise(done => parses.push({ text, done })) });
  await until(() => parses.length, 'the first look');
  editor.onChange('let us go');
  await until(() => parses.length === 2);
  editor.onChange('let a = 1');
  await until(() => parses.length === 3);
  parses[2].done(true);
  await until(() => at.inputKind === 'js');
  parses[1].done(false);
  await window.Alpine.nextTick();
  assert.equal(at.inputKind, 'js', 'the newest text\'s answer stands');
  editor.onSelection(null);
  assert.equal(parses.length, 3, 'the cursor moved and nothing was selected');
  editor.onSelection({ start: 0, end: 3, text: 'let' });
  assert.equal(parses.length, 4);
});
