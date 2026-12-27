// dictate-offer.test.mjs — "Bring back" outlives a silence.
//
// An arrival from a composer sets the page's own draft aside and offers it back
// in a band, which the first words heard take away. The page's own handlers are
// lifted out of pages/dictate.html and run against the real kit, with a speech
// engine that ends without hearing anything, as a phone's does on a silence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const PAGE = read('../../pages/dictate.html');
const cut = (from, to) => {
  const a = PAGE.indexOf(from), b = PAGE.indexOf(to, a);
  assert.ok(a >= 0 && b >= 0, `${from} moved in pages/dictate.html`);
  return PAGE.slice(a, b + to.length);
};
const onText = cut('onText: (t) => {', '\n          },');
const onInterim = cut('onInterim: (t) => ', '\n');
const heard = cut('\n      heard() {', '\n      },');

function mount() {
  const engines = [];
  const window = { SpeechRecognition: class { constructor() { engines.push(this); } start() {} stop() { this.onend(); } } };
  new Function('window', 'globalThis', read('../../lib/kits/dictate.js'))(window, window);
  const store = new Map();
  const ls = { set: (k, v) => store.set(k, v) };
  const page = new Function('ls', 'GRANT', `return {
    text: 'carried words', interim: '', restored: 13, listening: false, mover: null,
    save() {}, paint() {}, ${heard}
    handlers() { return { ${onText} ${onInterim} }; } };`)(ls, 'granted');
  page.d = window.Dictate.create({ win: window, keepAlive: false, ...page.handlers(),
    onState: () => { page.listening = !!page.d?.listening; } });
  page.d.text = page.text;
  page.d.start();
  page.listening = true;
  return { page, engine: engines[0], store };
}
const say = (engine, transcript, isFinal) =>
  engine.onresult({ resultIndex: 0, results: [Object.assign([{ transcript }], { isFinal })] });

test('an engine that ends without words leaves the offer up and remembers no grant', () => {
  const { page, engine, store } = mount();
  engine.onend();
  assert.equal(page.restored, 13);
  assert.equal(store.has('granted'), false);
});

test('moving the caret while listening leaves the offer up', () => {
  const { page } = mount();
  page.d.caretAt(3);
  assert.equal(page.restored, 13);
});

for (const isFinal of [false, true]) {
  test(`${isFinal ? 'a finished phrase' : 'a hypothesis'} is words: the offer goes and the grant is kept`, () => {
    const { page, engine, store } = mount();
    say(engine, 'hello there', isFinal);
    assert.equal(page.restored, 0);
    assert.equal(store.get('granted'), '1');
  });
}
