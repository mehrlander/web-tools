// fab-capture.test.mjs — the capture serializes what the drawer already
// collects, and says so honestly: mode names the fidelity, read() entries
// carry sizes rather than bytes, and the console buffer rides along whole.
// The clipboard half is a real-browser fact; this pins the bundle's shape,
// which is the contract a session reading a pasted capture depends on.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';

const { window } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="pthost"></div>
    <div id="fabhost"></div>
  </body></html>`,
});

// Pre-mount state, the way gh-boot and gh-api leave it: a console buffer that
// predates the FAB, a script registry, a read() registry.
window.__consoleLogs = [
  { level: 'warn', msg: 'gh-fetch: GraphQL BranchSessions rejected: something', time: 1 },
  { level: 'error', msg: 'boom', time: 2 },
];
window.__loadedScripts = [{ path: 'kits/io.js', status: 'ok', auto: false }];
window.__reads = [{ path: 'data/big.json', value: { rows: [1, 2, 3] } }];

const Alpine = await startAlpine(window, ['lib/kits/guide-render.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js']);
const doc = window.document;

Alpine.data('pageThing', () => ({
  description: 'a page component',
  actions: [{ label: 'Do it', run: () => {} }],
}));
doc.getElementById('pthost').setAttribute('x-data', 'pageThing');
Alpine.initTree(doc.getElementById('pthost'));

doc.getElementById('fabhost').setAttribute('x-data', 'fab()');
Alpine.initTree(doc.getElementById('fabhost'));
await tick(2);

const fab = Alpine.$data(doc.getElementById('fabhost'));

test('captureData serializes the collected state with honest fidelity', () => {
  const c = fab.captureData();
  assert.equal(c.capture, 'fab/1');
  assert.equal(c.mode, 'top-level', 'outside a toss the mode says so');
  assert.ok(c.at);
  assert.equal(c.address, window.location.href);

  // The console buffer rides whole, including lines from before the mount:
  // this is what lets a capture answer whether a GraphQL query rejected.
  const msgs = [...c.console].map(l => l.msg);
  assert.ok(msgs.some(m => m.includes('GraphQL BranchSessions rejected')));
  assert.equal(c.errors, 1);

  // Scripts from the registry; reads as path + size, never the bytes.
  assert.ok([...c.scripts].some(s => s.path === 'kits/io.js' && s.status === 'ok'));
  const read = [...c.reads].find(r => r.path === 'data/big.json');
  assert.ok(read && read.bytes > 0);
  assert.equal(read.value, undefined, 'a capture reports sizes, not payloads');

  // The component scan, with the page's contributed actions by label.
  const pt = [...c.components].find(g => g.name === 'pageThing');
  assert.ok(pt, 'the page component is scanned');
  assert.equal(pt.side, 'page');
  assert.deepEqual([...(pt.actions || [])], ['Do it']);
});

test('the take grid carries Capture, which the deck copies whole', () => {
  const copy = [...fab.takeGroups].find(g => g.kind === 'Copy');
  assert.ok([...copy.items].some(i => i.key === 'capture'), 'Capture rides the Copy group, on the default tab');
});

// The takes scoped to a PART of the page are Peek's verbs on the picked
// element: Copy page copies Peek.wrap(el), the string the Render reading
// proves, and PNG previews the renderer's image of it.
test('Peek opens with three verbs on the picked element: Note, Copy page and PNG', async () => {
  const open = [...fab.takeGroups].find(g => g.kind === 'Open');
  assert.equal([...open.items].some(i => i.key === 'region'), false, 'no Region take in the Open group');
  const calls = [];
  window.Peek = { enabled: false, enable: (o) => calls.push(o), disable: () => {}, wrap: (el) => '<!doctype html><p>' + el.tagName + '</p>' };
  fab.open = true;
  fab._narrow = () => false;   // a phone's floor panel closes the drawer itself
  await fab.openPeek();
  assert.equal(calls.length, 1, 'Peek was armed once');
  assert.equal(calls[0].doc, window.document, 'aimed at this document outside a toss');
  assert.deepEqual([...calls[0].verbs].map(v => v.label), ['Note', 'Copy page', 'PNG']);
  assert.equal(fab.open, false, 'the drawer closes so the page can be tapped');
  let copied = '';
  const priorIo = window.io;
  window.io = { copy: async (t) => { copied = t; return true; } };
  try {
    const msg = await calls[0].verbs.find(v => v.label === 'Copy page').run(window.document.body);
    assert.equal(copied, '<!doctype html><p>BODY</p>', 'Copy page takes the wrapped element');
    assert.equal(msg, 'Copied');
    window.io = { copy: async () => false };
    assert.equal(await calls[0].verbs.find(v => v.label === 'Copy page').run(window.document.body), 'Copy failed', 'a refused clipboard is said');
  } finally { window.io = priorIo; }
});

test('one Take browser shows small HTML immediately and loads costly outputs in place', async () => {
  const opened = [];
  const header = { title: '', subtitle: '', icon: '', actions: [] };
  const h = (tag, attrs = {}, ...kids) => {
    const el = window.document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    kids.flat().filter(Boolean).forEach(kid => el.append(kid));
    return el;
  };
  window.swipeDeck = {
    h,
    open(o) {
      const el = window.document.createElement('div');
      const slide = window.document.createElement('div');
      let active = 0;
      el.append(slide);
      window.document.body.append(el);
      const handle = {
        el, slide, options: o, deck: { active: () => active },
        close() { o.onClose?.(); el.remove(); },
        setTitle(value) { header.title = value; },
        setSubtitle(value) { header.subtitle = value; },
        setIcon(value) { header.icon = value; },
        setActions(value) { header.actions = value; },
        setActive(value) { active = value; o.onSlide?.(value); },
      };
      o.render(0, slide);
      opened.push(handle);
      return handle;
    },
  };
  const priorBrief = window.brief;
  const priorBriefReady = fab.briefReady;
  const priorExporter = window.exporter;
  const priorIo = window.io;
  const priorDomShot = window.DomShot;
  const priorCreate = window.URL.createObjectURL;
  const priorRevoke = window.URL.revokeObjectURL;
  const plan = {
    path: 'pages/example.html', repo: 'mehrlander/web-tools', ref: 'test-ref',
    own: [{ path: 'kits/example.js' }], floor: [], reads: ['data/example.json'],
    vendor: [], bytes: 1000, tokens: 250, cap: 100000, wholeLib: false,
  };
  const copied = [];
  let clipboardShut = false;
  const downloaded = [], priorSave = window.saveFile;
  window.saveFile = (blob, filename) => downloaded.push({ blob, filename });
  const revoked = [];
  window.brief = {
    plan: () => plan,
    assemble: async () => ({ text: '# raw LLM brief', tokens: 42, plan }),
  };
  window.exporter = {
    renderCopy: async () => ({ html: '<!doctype html>\n<title>Raw output</title>', bytes: 42, dropped: ['data/x.json'], cdnRefs: 2, relRefs: 0 }),
    build: async () => ({ filename: 'example-export.zip', files: [
      { path: 'pages/example.html', data: '<main>Example</main>' },
    ] }),
  };
  window.io = { copy: async text => !clipboardShut && !!copied.push(text), saveZip: async () => {} };
  window.URL.createObjectURL = () => 'blob:take-image';
  window.URL.revokeObjectURL = url => revoked.push(url);
  window.DomShot = {
    capture: async (_node, o) => ({ blob: new window.Blob(['png']), mode: o.mode,
      width: 390, height: 844, warnings: [] }),
    filename: (_node, mode) => mode + '.png',
  };
  fab.briefReady = true;
  fab.open = true;
  try {
    const handle = await fab.openTakeDeck();
    await until(() => handle.slide.querySelector('pre'), 'the HTML');
    assert.equal(handle.options.count, fab.takeDeckItems.length);
    assert.ok(handle.options.count >= 8, 'the deck includes copy, open, image, and save outputs');
    assert.deepEqual(['Copy', 'Open', 'Image', 'Save'].map(group =>
      fab.takeDeckItems.some(a => a.group === group)), [true, true, true, true]);
    assert.equal(fab.takeDeckItems.some(a => a.key === 'region' || a.key === 'shot-region'), false,
      'the region pickers are Peek\'s verbs, not readable slides');
    assert.equal(fab.takeDeckItems.some(a => a.kind === 'page'), false,
      'page actions run on the page and do not become deck slides');
    assert.equal(handle.options.slideScroll, false, 'the raw content owns its vertical scroll');
    assert.match(handle.slide.querySelector('pre').textContent, /<!doctype html>/,
      'a small HTML closure loads as the first slide without another tap');
    assert.equal(handle.slide.textContent, handle.slide.querySelector('[data-fab-take-notes]').textContent + handle.slide.querySelector('pre').textContent,
      'and nothing else is on the slide but what the copy will lack');
    assert.equal(header.title, 'HTML', 'the header starts on the active output');
    assert.match(header.subtitle, /^1K HTML \u00b7 /);
    assert.equal(header.icon, 'ph-code');
    assert.equal(handle.el.hasAttribute('data-dom-shot-ignore'), true);
    assert.equal(fab.open, false, 'the drawer gives the screen to the takeover');
    assert.equal(header.actions[0].title, 'Copy HTML', 'the loaded HTML is immediately copyable');
    await header.actions[0].onClick(null, null);
    assert.deepEqual(copied, ['<!doctype html>\n<title>Raw output</title>']);
    assert.equal(handle.slide.querySelector('[data-fab-take-notes]').textContent,
      '1 read could not be included; 2 files are still fetched from the site', 'what the copy will lack is said over it');
    clipboardShut = true;
    const button = window.document.createElement('button');
    await header.actions[0].onClick(null, button);
    assert.equal(button.dataset.titleTip, 'The clipboard refused the copy', 'a refused copy shows no check mark');
    clipboardShut = false;

    const captureAt = fab.takeDeckItems.findIndex(a => a.key === 'capture');
    handle.setActive(captureAt);
    assert.equal(header.title, 'Capture', 'the header follows a swipe');
    assert.match(header.subtitle, /^\d+K JSON \u00b7 /);
    assert.equal(header.icon, 'ph-stethoscope');
    assert.equal(header.actions[0].title, 'Copy capture');
    await header.actions[0].onClick(null, null);
    assert.equal(JSON.parse(copied.at(-1)).capture, 'fab/1', 'the capture is copied whole');
    const captureSlide = window.document.createElement('div');
    handle.el.append(captureSlide);
    handle.options.render(captureAt, captureSlide);
    assert.match(captureSlide.querySelector('pre').textContent, /"capture": "fab\/1"/,
      'Capture is its concrete JSON with no presentation wrapper');
    assert.equal(captureSlide.textContent, captureSlide.querySelector('pre').textContent);

    const stageAt = fab.takeDeckItems.findIndex(a => a.key === 'stage');
    handle.setActive(stageAt);
    const stageSlide = window.document.createElement('div');
    handle.el.append(stageSlide);
    handle.options.render(stageAt, stageSlide);
    assert.match(stageSlide.querySelector('pre').textContent, /pages\/example\.html/);
    assert.match(stageSlide.textContent, /lib\/kits\/example\.js/);
    assert.match(stageSlide.textContent, /data\/example\.json/,
      'Stage is a raw manifest and remains actionable from the header');
    assert.equal(header.actions[0].title, 'Open Stage');

    const briefAt = fab.takeDeckItems.findIndex(a => a.key === 'brief');
    handle.setActive(briefAt);
    const briefSlide = window.document.createElement('div');
    handle.el.append(briefSlide);
    handle.options.render(briefAt, briefSlide);
    assert.match(briefSlide.textContent, /Load LLM brief/);
    briefSlide.querySelector('button').click();
    await until(() => briefSlide.querySelector('pre'), 'the brief');
    assert.equal(briefSlide.querySelector('pre').textContent, '# raw LLM brief');
    assert.equal(header.actions[0].title, 'Copy LLM brief');

    const archiveAt = fab.takeDeckItems.findIndex(a => a.key === 'export');
    handle.setActive(archiveAt);
    const archiveSlide = window.document.createElement('div');
    handle.el.append(archiveSlide);
    handle.options.render(archiveAt, archiveSlide);
    assert.match(archiveSlide.textContent, /Load Zip contents/);
    archiveSlide.querySelector('button').click();
    await until(() => archiveSlide.querySelector('pre'), 'the zip contents');
    assert.match(archiveSlide.querySelector('pre').textContent, /example-export\.zip/);
    assert.match(archiveSlide.textContent, /pages\/example\.html/);
    assert.match(header.actions[0].title, /^Download example-export\.zip$/);

    const imageAt = fab.takeDeckItems.findIndex(a => a.key === 'shot-view');
    handle.setActive(imageAt);
    const imageSlide = window.document.createElement('div');
    handle.el.append(imageSlide);
    handle.options.render(imageAt, imageSlide);
    assert.match(imageSlide.textContent, /Render visible view/);
    imageSlide.querySelector('button').click();
    await until(() => imageSlide.querySelector('img'), 'the image');
    assert.equal(imageSlide.querySelector('img').src, 'blob:take-image',
      'the rendered image replaces its Load button in this slide');
    assert.equal(header.actions[0].title, 'Download PNG');
    await header.actions[0].onClick(null, null);
    assert.equal(downloaded[0].filename, 'viewport.png');
    handle.close();
    assert.deepEqual(revoked, ['blob:take-image'], 'deck cleanup releases loaded image URLs');

    plan.bytes = 2 * 1024 * 1024;
    const deferred = await fab.openTakeDeck();
    assert.match(deferred.slide.textContent, /Load HTML/,
      'a large HTML closure keeps the explicit load boundary');
    deferred.close();
  } finally {
    if (priorBrief === undefined) delete window.brief;
    else window.brief = priorBrief;
    if (priorExporter === undefined) delete window.exporter;
    else window.exporter = priorExporter;
    if (priorIo === undefined) delete window.io;
    else window.io = priorIo;
    if (priorDomShot === undefined) delete window.DomShot;
    else window.DomShot = priorDomShot;
    window.URL.createObjectURL = priorCreate;
    window.URL.revokeObjectURL = priorRevoke; window.saveFile = priorSave;
    fab.briefReady = priorBriefReady;
  }
});

test('the takes preview view and page DOM screenshots in the house deck, and Peek\'s PNG verb a picked region', async () => {
  const image = [...fab.takeGroups].find(g => g.kind === 'Image');
  assert.deepEqual([...image.items].map(i => i.key), ['shot-view', 'shot-page']);
  assert.ok(image.items.every(i => /DOM|renderer|reconstructed/.test(i.desc)),
    'every image scope says this is a renderer output');

  const captures = [];
  const previews = [];
  const downloads = [];
  window.saveFile = (blob, filename) => downloads.push({ blob, filename });
  const revoked = [];
  window.URL.createObjectURL = () => 'blob:preview';
  window.URL.revokeObjectURL = u => revoked.push(u);
  window.DomShot = {
    capture: async (node, o) => {
      captures.push({ node, o });
      return { blob: new window.Blob(['png']), mode: o.mode, renderer: 'test renderer',
               width: 390, height: 844, warnings: [] };
    },
    filename: (_node, mode) => mode + '.png',
  };
  window.swipeDeck = {
    open: o => {
      const el = window.document.createElement('div');
      const slide = window.document.createElement('div');
      o.render(0, slide);
      const handle = { el, deck: {}, options: o, slide };
      previews.push(handle);
      return handle;
    },
  };
  await fab.previewDomShot('viewport');
  await fab.previewDomShot('page');
  assert.deepEqual(captures.map(s => s.o.mode), ['viewport', 'page']);
  assert.ok(captures.every(s => s.node === window.document.documentElement));
  assert.deepEqual(previews.map(p => p.options.title), ['Visible view', 'Full page']);
  assert.ok(previews.every(p => p.options.count === 1), 'a single image uses the deck as a takeover, not as a false set');
  assert.ok(previews.every(p => p.el.hasAttribute('data-dom-shot-ignore')),
    'a second capture does not photograph the first preview');
  assert.match(previews[0].slide.textContent, /Reconstructed from the DOM by test renderer/);
  assert.equal(previews[0].slide.querySelector('img').src, 'blob:preview');
  assert.match(fab.outMsg, /DOM render/, 'the shared result line names the fidelity');
  previews[0].options.actions[0].onClick();
  assert.equal(downloads[0].filename, 'viewport.png', 'download is an explicit action in the preview');
  previews[0].options.onClose();
  assert.deepEqual(revoked, ['blob:preview'], 'the preview releases its object URL when closed');

  const calls = [];
  let peekDisabled = false;
  window.Peek = {
    enabled: false,
    enable(o) { calls.push(o); this.enabled = true; },
    disable() { peekDisabled = true; this.enabled = false; },
  };
  await fab.openPeek();
  assert.equal(calls.length, 1);
  const png = [...calls[0].verbs].find(v => v.label === 'PNG');
  assert.ok(png, 'Peek carries the PNG verb');
  window.Peek.enabled = true;
  const shown = previews.length, run = png.run(window.document.body);
  await until(() => previews.length > shown, 'the preview');
  await tick(1);
  assert.equal(peekDisabled, true, 'Peek is put away as the preview opens, so the image is what the reader sees');
  await run;
  assert.equal(captures.at(-1).o.mode, 'element', 'the picker captures the chosen element');
  assert.equal(previews.at(-1).options.title, 'Selected region');
});

test('Peek\'s Note quotes the element\'s text into the page note composer (fab-ring-notes-onlgdp questions 3 to 5)', async () => {
  const note = fab._peekVerbs().find(v => v.label === 'Note');
  const seen = [];
  const prior = fab.noteSelection;
  fab.noteSelection = (held) => { seen.push(held.range.toString().trim()); };
  try {
    const p = window.document.createElement('p');
    p.textContent = 'A short paragraph';
    window.document.body.append(p);
    assert.equal(note.run(p), 'Noting');
    assert.deepEqual(seen, ['A short paragraph'], 'the element\'s text is the quoted passage');
    const empty = window.document.createElement('div');
    window.document.body.append(empty);
    assert.match(note.run(empty), /No text here/);
    const long = window.document.createElement('div');
    long.textContent = 'x'.repeat(fab.PEEK_NOTE_MAX + 1);
    window.document.body.append(long);
    assert.match(note.run(long), /smaller element/);
    assert.equal(seen.length, 1, 'neither refusal opens the composer');
    p.remove(); empty.remove(); long.remove();
  } finally { fab.noteSelection = prior; }
});
