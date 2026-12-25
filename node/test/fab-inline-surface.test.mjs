import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body><main id="content"></main><div id="fab" x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/toss-render.html"></div></body></html>' });
const Alpine = await startAlpine(window, ['lib/kits/guide-render.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js']);
const doc = window.document, el = doc.getElementById('fab'), fab = Alpine.$data(el);
const subject = { repo: 'mehrlander/home', path: 'docs/a.md', ref: 'aaaaaaa11111', branch: 'codex/example', route: 'data',
  via: { repo: 'mehrlander/web-tools', path: 'pages/toss-render.html', ref: 'feature-viewer' } };
const announce = (value) => {
  window.__tossSubject = value;
  window.dispatchEvent(new window.CustomEvent('toss-subject'));
};

test('Render orders repository above version and keeps the file inside its selected version', async () => {
  announce(subject);
  fab.open = true;
  fab.activeTab = 'render';
  await until(() => el.querySelector('[data-ref-pin]'), 'the pinned commit row');
  const bar = el.querySelector('[data-ref-bar]'), identity = el.querySelector('[data-render-identity]');
  const version = el.querySelector('[data-render-version]'), file = el.querySelector('[data-render-file]');
  assert.ok(identity.compareDocumentPosition(version) & window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(version.contains(bar));
  assert.ok(version.contains(file));
  assert.ok(bar.compareDocumentPosition(file) & window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.match(identity.textContent, /mehrlander\/home/);
  assert.doesNotMatch(identity.className, /bg-warning/);
  assert.match(file.textContent, /docs\/a\.md/);
  assert.match(bar.textContent, /codex\/example/);
  assert.match(bar.textContent, /@aaaaaaa/);
  assert.equal(el.querySelector('[x-text="subjectHead"]'), null);
  assert.equal(el.querySelector('[x-show="subjectVia"]'), null);
  assert.doesNotMatch(identity.textContent, /shown through|data-view\.html/);
  const repoPicker = [...identity.querySelectorAll('button')].find(b => /toggleRepoPicker\(\)/.test(b.getAttribute('@click.stop') || ''));
  const filePicker = [...file.querySelectorAll('button')].find(b => /togglePicker\(\)/.test(b.getAttribute('@click.stop') || ''));
  assert.ok(repoPicker, 'the repository has its own browse control');
  assert.ok(filePicker, 'the file opens its scoped picker');
  assert.notEqual(repoPicker, filePicker);
  assert.ok(el.querySelector('button[aria-label="GitHub links"]'));
  assert.ok(el.querySelector('[data-ref-toggle]'));
  assert.ok(el.querySelector('[data-ref-unpin]'));
  fab.open = false;
  announce(null);
});

test('inline subjects scope Inspect, Text and Take captures to content while retaining the pin', async () => {
  const root = doc.getElementById('content');
  Alpine.data('inlineFile', () => ({ description: 'The rendered file', menu: [{ label: 'File action', run() {} }] }));
  root.innerHTML = '<article x-data="inlineFile()"><h1>File content</h1></article>';
  Alpine.initTree(root);
  const gh = { repo: 'mehrlander/web-tools', ref: 'feature-viewer', loadBase: 'lib/' };
  window.__tossSurface = { root, win: window, gh };
  window.__tossFrame = null;
  const priorScripts = window.__loadedScripts;
  window.__loadedScripts = [{ path: 'alpineComponents/viewer.js', status: 'ok' }];
  window.dispatchEvent(new window.Event('loadedscripts'));
  announce(subject);
  try {
    fab.detect();
    assert.equal(fab.subjectReached, true);
    assert.equal(fab.subjectFramed, false);
    const groups = fab.groups.filter(g => g.name === 'inlineFile');
    assert.equal(groups.length, 1, 'the content component is not repeated as a shell component');
    assert.equal(groups[0].shell, false);
    assert.equal(fab.textRoot().root, root);
    assert.equal(fab.takeTarget.gh.ref, 'feature-viewer');
    assert.equal(fab.takeTarget.path, 'pages/toss-render.html');
    assert.equal(fab.takeTarget.reachable, true);
    assert.deepEqual({ ...fab._readFrameLib() }, { got: 'feature-viewer', want: 'feature-viewer' });
    assert.equal(fab.refLine, 'codex/example');
    assert.equal(fab.refSha, 'aaaaaaa');
    assert.equal(fab.subjectBranch, 'codex/example');
    const capture = fab.captureData();
    assert.equal(capture.mode, 'toss (in-document subject read)');
    assert.equal(capture.scripts.filter(s => s.path === 'alpineComponents/viewer.js').length, 1);
    assert.ok(capture.components.some(g => g.name === 'inlineFile' && g.side === 'page'));
    fab.readPageMenu();
    assert.equal(fab.pageMenu.filter(m => m.label === 'File action').length, 1);
    assert.equal(fab.pageMenu.find(m => m.label === 'File action').side, 'subject');

    const previousLook = window.Look, previousLink = window.__tossDataLink;
    const previousClipboard = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard');
    let copied = '';
    window.Look = { linkTo() { throw new Error('The direct route must retain its payload'); } };
    window.__tossDataLink = keys => {
      assert.deepEqual({ ...keys }, { show: 'component:inlineFile' });
      return 'https://example.test/toss-render.html#data=inline%23gz=payload%26item=second.md%26show=component%253AinlineFile';
    };
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async value => { copied = value; } } });
    try {
      const id = [...fab._elById].find(([, node]) => node === root.querySelector('article'))?.[0];
      assert.ok(id);
      await fab.copyComponentLink(id);
      assert.match(copied, /data=inline%23gz=payload%26item=second\.md/);
    } finally {
      window.Look = previousLook;
      window.__tossDataLink = previousLink;
      if (previousClipboard) Object.defineProperty(window.navigator, 'clipboard', previousClipboard);
      else delete window.navigator.clipboard;
    }

    const captures = [], previousShot = window.DomShot, previousDeck = window.swipeDeck;
    const previousPreview = fab._openDomShotPreview;
    window.DomShot = {
      capture: async (node, options) => {
        captures.push({ node, options });
        return { mode: options.mode, width: 390, height: 844, renderer: 'test', warnings: [] };
      },
      filename: () => 'content.png',
    };
    window.swipeDeck = {};
    fab._openDomShotPreview = () => {};
    try {
      await fab.previewDomShot('viewport');
      await fab.previewDomShot('page');
      assert.equal(captures.length, 2);
      assert.ok(captures.every(c => c.node === root && !c.node.contains(el)));
      assert.deepEqual(captures.map(c => c.options.mode), ['viewport', 'page']);
      assert.ok(captures.every(c => c.options.scope === root));
    } finally {
      window.DomShot = previousShot;
      window.swipeDeck = previousDeck;
      fab._openDomShotPreview = previousPreview;
    }
  } finally {
    delete window.__tossSurface;
    window.__loadedScripts = priorScripts;
    window.dispatchEvent(new window.Event('loadedscripts'));
    root.replaceChildren();
    announce(null);
  }
});

test('local clipboard content keeps its identity without a version block or caption', async () => {
  announce({ local: true, label: 'Pasted markdown', path: '', route: 'data', via: subject.via });
  await until(() => el.querySelector('[data-render-version]')?.style.display === 'none', 'the hidden local version block');
  assert.equal(fab.subjectLocal, true);
  assert.equal(fab.repo, '');
  assert.match(el.querySelector('[data-render-identity]').textContent, /Pasted markdown/);
  const repoControl = [...el.querySelector('[data-render-identity]').querySelectorAll('button')]
    .find(button => /toggleRepoPicker\(\)/.test(button.getAttribute('@click.stop') || ''));
  assert.ok(repoControl);
  repoControl.click();
  assert.equal(fab.repoPickerOpen, false, 'local content cannot open repository browsing');
  assert.equal(el.querySelector('[x-text="subjectHead"]'), null);
  announce(null);
});
