// kits/vanilla-demo.js — the living-documentation demo format.
//
// The module had no test until 2026-09-14, and the defect that prompted one is
// the reason it is worth having: a `stage` snippet's whole job is to WIRE
// something, and its console capture was lifted the moment run() returned, so
// the first thing built on the kind logged from a drop handler and the box
// under it stayed empty. Nothing in the suite could have said so.
//
// What is pinned here is the part of the format that is logic rather than
// paint: which host kind owns the console and for how long, what a stage
// snippet is handed, and the two-track layout that keeps an example's prose off
// a cap of its own (house style rule 3, the class of defect this same session
// had to clear by hand across eleven files).
//
// CM6 and proof are stubbed. The editor is genuinely absent in this
// environment, and the format is built for that: getCode() falls back to
// cfg.code and Run stays wired, which is also how the demo pages survive a CDN
// that will not serve CodeMirror.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadKit, makeWindow, repoRoot, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow();
// jsdom ships no Web Animations API and example() animates its entrance.
window.Element.prototype.animate ??= function () { return { finished: Promise.resolve() }; };
global.Element = window.Element;
global.addEventListener = window.addEventListener.bind(window);
global.location = window.location;

// The editor the sandbox cannot load, in the shape block() consumes: a promise
// of a handle with getValue/setValue.
window.cm6 = {
  create: async (host, opts) => {
    let value = opts.value;
    return {
      getValue: () => value, setValue: (v) => { value = v; },
      // The display control applies these to every live editor on mount.
      setFontSize: () => {}, setLineNumbers: () => {}, setWrap: () => {},
    };
  },
  loadStatus: () => null,
  preload: async () => {},
};
window.proof = { doc: () => '<!doctype html><html></html>' };
global.cm6 = window.cm6;
global.proof = window.proof;

loadKit('vanilla-demo', { window });
const demo = window.demo;

const later = () => new Promise(r => setTimeout(r, 40));

// The rendered example, plus the handles a test needs to drive it.
function render(cfg) {
  const sec = demo.example({ lang: 'js', title: 't', ...cfg }, 0, 0);
  window.document.body.append(sec);
  const runBtn = [...sec.querySelectorAll('button')].find(b => b.textContent.includes('Run'));
  // The console box: the one font-mono panel in the proof zone.
  const box = () => [...sec.querySelectorAll('div')]
    .find(d => /font-mono/.test(d.className) && /min-h-/.test(d.className));
  return { sec, runBtn, log: () => (box()?.textContent || '').trim() };
}

test('the format offers a stage kind, and the legend can name it', () => {
  assert.ok(demo.PROOF_META.stage, 'stage is one of the kinds');
  const mount = window.document.createElement('div');
  demo.legend(mount, ['stage']);
  assert.equal(mount.textContent, demo.PROOF_META.stage.label);
  assert.ok(mount.querySelector('i').classList.contains(demo.PROOF_META.stage.icon));
  mount.replaceChildren();
  demo.legend(mount);
  assert.ok(mount.textContent.includes(demo.PROOF_META.stage.label), 'a legend given no kinds names them all');
});

test('a stage snippet is handed an element to draw into', async () => {
  const { sec, runBtn } = render({
    kind: 'stage',
    code: `stage.textContent = 'drawn';`,
  });
  assert.ok(runBtn, 'a host kind runs only on Run, so the button has to be there');
  runBtn.click();
  await until(() => sec.textContent.includes('drawn'), 'the drawing');
});

test('a second Run is a second demonstration, not a second copy', async () => {
  const { sec, runBtn } = render({
    kind: 'stage',
    code: `stage.append(document.createElement('hr')); stage.dataset.run = ++window.stageRuns;`,
  });
  window.stageRuns = 0;
  for (const run of ['1', '2']) {
    runBtn.click();
    await until(() => sec.querySelector(`[data-run="${run}"]`), 'run ' + run);
  }
  assert.equal(sec.querySelectorAll('hr').length, 1, 'the stage is cleared before each run');
});

// THE DEFECT THIS FILE EXISTS FOR. Both halves matter: the stage has to keep
// the console, and `parent` has to give it back, or one demo's output lands in
// another's box.
test('a stage keeps the console after its run returns, since what it wired runs later', async () => {
  const { runBtn, log } = render({
    kind: 'stage',
    code: `setTimeout(() => console.log('from the handler'), 0);`,
  });
  runBtn.click();
  await until(() => log().includes('from the handler'), 'the late line');
});

test('a parent snippet gives the console back when its run ends', async () => {
  const { runBtn, log } = render({
    kind: 'parent',
    code: `setTimeout(() => console.log('after the fact'), 0);`,
  });
  runBtn.click();
  await later();
  assert.doesNotMatch(log(), /after the fact/,
    'a parent captures its run and nothing after it');
});

test('what a snippet logs while it runs reaches its own box either way', async () => {
  for (const kind of ['parent', 'stage']) {
    const { runBtn, log } = render({ kind, code: `console.log('during ${kind}');` });
    runBtn.click();
    await until(() => log().includes(`during ${kind}`), `the ${kind} line`);
  }
});

test('a thrown snippet reports the error rather than failing silently', async () => {
  const { runBtn, log } = render({ kind: 'parent', code: `throw new Error('bang');` });
  runBtn.click();
  await until(() => log().includes('✗bang'), 'the error, marked as one');
});

// Rule 3, as a layout rather than a cap. Held here because the alternative is
// a cap on the text element, which is exactly what this repo spent a session
// removing from eleven files.
test('an example lays its prose and its block on two tracks, neither capped', () => {
  const { sec } = render({ kind: 'parent', code: '1;', prose: 'commentary' });
  assert.match(sec.className, /lg:grid/, 'two tracks at lg and up');
  assert.match(sec.className, /lg:grid-cols-\[minmax\(0,/, 'and both tracks may shrink to nothing');
  const [rail, block] = sec.children;
  assert.match(rail.className, /min-w-0/);
  assert.match(block.className, /min-w-0/,
    'without this an editor line widens the track and scrolls the page sideways');
  assert.doesNotMatch(sec.innerHTML, /max-w-\[\d+ch\]/,
    'the measure comes from the track, not from a cap on the text');
});

test('the prose rail carries the kicker, the title and the commentary', () => {
  const { sec } = render({ kind: 'parent', code: '1;', title: 'A title', prose: 'commentary' });
  const rail = sec.children[0];
  assert.match(rail.textContent, /1\.1/);
  assert.match(rail.textContent, /A title/);
  assert.match(rail.textContent, /commentary/);
});

test('Copy says Copied only when the text was written', async (t) => {
  const { copy } = window;
  t.after(() => { window.copy = copy; });
  const { sec } = render({ kind: 'parent', code: '1;' });
  const btn = [...sec.querySelectorAll('button')].find((b) => b.textContent.includes('Copy'));
  for (const [answer, says] of [[false, 'Copy failed'], [true, 'Copied']]) {
    window.copy = { text: async () => answer };
    btn.click();
    await until(() => btn.textContent === says, says);
  }
});

test('a script that does not read leaves the rest of the page drawn, and its block says which', async (t) => {
  const { GH } = fakeGH({ files: { 'lib/kits/good.js': 'window.good = 1', 'lib/kits/gone.js': 500 } });
  const jobs = [], docs = [], was = window.GH;
  Object.assign(window, { GH, __job: (name, o, fn) => { jobs.push(name); return fn(); } });
  global.gh = new GH({ repo: 'me/tools', loadBase: 'lib/' });
  window.proof.doc = (kind, code, o) => { docs.push(o.inject); return ''; };
  t.after(() => { window.GH = was; delete window.__job; delete global.gh; window.proof.doc = () => ''; });
  const sectionsEl = window.document.body.appendChild(window.document.createElement('div'));
  const ex = (title, ...inject) => ({ title, lang: 'js', kind: 'console', code: '1;', inject });
  await demo.mount({ sectionsEl, sections: [{ title: 'One', examples: [ex('a', 'kits/good.js'), ex('b', 'kits/gone.js')] }] });
  const [a, b] = sectionsEl.querySelectorAll('section > div');
  assert.doesNotMatch(a.textContent, /could not be read/);
  assert.match(b.textContent, /1 script could not be read: gone\.js/);
  assert.deepEqual(docs, [[{ code: 'window.good = 1' }], []]);
  assert.deepEqual(jobs, ['Demo scripts']);
});

test('an editor that arrives after the notice takes its place', async (t) => {
  const { create } = window.cm6;
  let arrive;
  window.cm6.create = (host) => new Promise((done) => { arrive = () => {
    host.append(Object.assign(window.document.createElement('div'), { className: 'cm-editor', textContent: 'editor' }));
    done({ getValue: () => '', setValue() {}, setFontSize() {}, setLineNumbers() {}, setWrap() {} });
  }; });
  t.after(() => { window.cm6.create = create; });
  t.mock.method(console, 'error', () => {});
  const { sec } = render({ kind: 'parent', code: '1;' });
  demo.verifyEditors('timeout');
  assert.match(sec.textContent, /Editor didn’t load/);
  arrive();
  await until(() => !sec.textContent.includes('Editor didn’t load'), 'the editor alone');
  assert.ok(sec.querySelector('.cm-editor'));
});

test('a kit a demo injects into its frames reads nothing the frame does not have', () => {
  // A proof frame holds the injected kit alone: no GH, no loader, no other kit.
  for (const f of readdirSync(join(repoRoot, 'lib/kits/demos')).filter((f) => f.endsWith('.html'))) {
    const page = readFileSync(join(repoRoot, 'lib/kits/demos', f), 'utf8');
    for (const [, list] of page.matchAll(/inject(?: =|:) (\[[^\]]+\])/g))
      for (const [, kit] of list.matchAll(/'(kits\/[\w-]+\.js)'/g))
        assert.doesNotMatch(readFileSync(join(repoRoot, 'lib', kit), 'utf8'), /window\.(GH|gh|GzPayload)\b/, `${f} injects ${kit}`);
  }
});

test('code put into a context template is put in as it was written', () => {
  const code = "<b>$$5 and $& and $' and $`</b>";
  const { proof } = loadKit('proof', { window: makeWindow().window });
  assert.ok(proof.doc('context', code, { context: '<main>{{slot}}</main>' }).includes('<main>' + code + '</main>'));
});
