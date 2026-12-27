import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { repoRoot } from '../repo-root.mjs';
import { capture, makeShell } from './shell.mjs';

const source = readFileSync(path.join(repoRoot, 'lib/kits/file-correspondence.js'), 'utf8');
const target = { repo: 'mehrlander/home', ref: 'main', path: 'projects/wps/app/Modules/Forms/Forms.psm1' };
const other = 'projects/wps/app/Modules/ISE/ISE.psm1';
const form = { ...target, path: 'projects/wps/app/Forms/Bookmarks/Bookmarks.xaml' };

function harness() {
  const opened = [];
  const calls = [];
  const browserStore = { repo: 'mehrlander/home', ref: 'main', defaultRef: 'main', stage: [] };
  const { shell, win, toasts } = makeShell({ browserStore });
  win.Alpine = { store: name => name === 'browser' ? browserStore : (...args) => toasts.push(args) };
  let failLookup = false;
  let repositoryText = 'same\n';
  win.GH = class {
    constructor(opts) { this.repo = opts.repo; calls.push(['repo', opts.repo]); }
    async req(p) { calls.push(['commits', p]); return [{ sha: 'a'.repeat(40) }]; }
    async get(p) {
      calls.push(['get', p, this.ref]);
      if (failLookup) throw new Error('Repository file lookup failed');
      return { text: repositoryText, sha: 'b'.repeat(40) };
    }
  };
  let localId = 0;
  win.StageIntake = { capture,
    textItem: (name, text) => ({ local: true, id: ++localId, name, text, isText: true }),
    keyOf: it => it.local ? 'local:' + it.id : it.repo + '@' + it.ref + ':' + it.path,
    takePaste: async () => ({ added: [] }),
    takeDrop: async () => [],
    takeFlavors: async () => ({ added: [] }),
  };
  new Function('window', source)(win);
  // Every comparison that opened: what was asked, and what came back.
  const { open } = win.FileCorrespondence;
  win.FileCorrespondence.open = async (o) => { const got = await open(o); opened.push({ path: o.target.path, text: o.text, ...got }); return got; };
  shell.syncUrl = () => {};
  return { shell, win, opened, calls, browserStore, toasts,
    setLookupFailure: value => { failLookup = value; },
    setRepositoryText: value => { repositoryText = value; } };
}

test('declaration accepts repository-relative PowerShell paths and rejects local paths', () => {
  const { win } = harness();
  const K = win.FileCorrespondence;
  assert.equal(K.declaration('function F {}\n# @file ' + target.path + '\n'), target.path);
  assert.equal(K.declaration('function F {}'), '');
  assert.equal(K.applies(form), true, 'a selected XAML form can be compared');
  assert.equal(K.declaration('<Window></Window>'), '', 'XAML needs selected-file context');
  for (const path of ['C:\\Users\\me\\Forms.psm1', '/Users/me/F.ps1', '../F.ps1', // machine-path-ok: a fake path, fed in to be rejected
                      'mehrlander/home:Forms.psm1', 'projects/wps/app/readme.md']) {
    assert.throws(() => K.declaration('# @file ' + path), /repository root/);
  }
});

test('declaration recognizes BOM-prefixed, LF, CRLF and CR-only PowerShell source', () => {
  const { win } = harness();
  const K = win.FileCorrespondence;
  for (const ending of ['\n', '\r\n', '\r']) {
    for (const bom of ['', '\ufeff']) {
      const first = bom + '# @file ' + target.path + ending + 'function Get-Form {}' + ending;
      const later = bom + '# PowerShell module' + ending + '# @file ' + target.path + ending + 'function Get-Form {}';
      assert.equal(K.declaration(first), target.path);
      assert.equal(K.declaration(later), target.path);
    }
  }
});

test('multiple declarations require one exact repository file identity', () => {
  const { win } = harness();
  const K = win.FileCorrespondence;
  assert.equal(K.declaration('# @file ' + target.path + '\r# @FILE ' + target.path + '\r'), target.path,
    'repeating the same repository identity is unambiguous');
  for (const second of [other, target.path.replace('Forms.psm1', 'forms.psm1')]) {
    assert.throws(() => K.declaration('# @file ' + target.path + '\n# @file ' + second), /conflicting # @file/,
      'GitHub paths remain case-sensitive');
  }
  for (const second of ['C:\\Users\\me\\Forms.psm1', '../Forms.psm1', '']) { // machine-path-ok: a fake path, fed in to be rejected
    assert.throws(() => K.declaration('# @file ' + target.path + '\n# @file ' + second), /repository root/,
      'a valid first declaration cannot hide an invalid later one');
  }
});

test('conflicting signatures stop app intake before selecting a repository target', async () => {
  const { shell, opened, calls, browserStore, toasts } = harness();
  shell.view = 'files'; shell.filesFile = target.path;
  await shell.takeCorrespondence('# @file ' + target.path + '\n# @file ' + other + '\nfunction F {}');
  assert.equal(opened.length, 0);
  assert.equal(calls.length, 0);
  assert.equal(browserStore.stage.length, 0);
  assert.ok(toasts.some(t => /conflicting # @file/.test(t.msg || t[1] || '')));
});

test('a comparison pins the revision, stages both texts and says how they differ', async () => {
  const { win, calls, browserStore } = harness();
  const result = await win.FileCorrespondence.open({ target, text: 'same\n', name: 'work.psm1' });
  assert.equal(result.observation, 'Submitted text matched this repository revision exactly.');
  assert.deepEqual(calls.at(-1), ['get', target.path, 'a'.repeat(40)]);
  assert.equal(browserStore.stage[0].text, 'same\n');
  assert.equal(browserStore.stage[1].correspondenceText, 'same\n');
  assert.equal(browserStore.stage[1].correspondenceBlob, 'b'.repeat(40));
  assert.equal(browserStore.stageFocus, '', 'successful intake goes straight to the comparison');
  assert.deepEqual(browserStore.stageCompare, { a: 'mehrlander/home@' + 'a'.repeat(40) + ':' + target.path, b: 'local:1' });
});

test('a trailing-newline difference is not an exact match, nor one of line endings alone', async () => {
  const { win } = harness();
  const { observation } = await win.FileCorrespondence.open({ target, text: 'same', name: 'work.psm1' });
  assert.equal(observation, 'Submitted text differed from this repository revision.');
});

const ENDINGS_ONLY = 'Submitted text differed only in line endings from this repository revision.';

test('a PowerShell comparison distinguishes CRLF-only changes without altering the submitted text', async () => {
  const { win, browserStore, setRepositoryText } = harness();
  const repository = 'function Get-Thing {\n  "é"\n}\n';
  const submitted = repository.replace(/\n/g, '\r\n');
  setRepositoryText(repository);
  const { observation } = await win.FileCorrespondence.open({ target, text: submitted, name: 'Forms.psm1' });
  assert.equal(observation, ENDINGS_ONLY);
  assert.equal(browserStore.stage.find(it => it.local).text, submitted);
  assert.equal(browserStore.stage.find(it => !it.local).correspondenceText, repository);
});

test('a XAML comparison recognizes CR-only line endings, while changed markup still differs', async () => {
  const { win, setRepositoryText } = harness();
  const repository = '<Window>\r\n  <TextBlock />\r\n</Window>\r\n';
  const submitted = repository.replace(/\r\n/g, '\r');
  setRepositoryText(repository);
  const said = async text => (await win.FileCorrespondence.open({ target: form, text, name: 'Bookmarks.xaml' })).observation;
  assert.equal(await said(submitted), ENDINGS_ONLY);
  assert.equal(await said(submitted.replace('TextBlock', 'Button')), 'Submitted text differed from this repository revision.');
});

test('repeated comparisons reuse one staged repository key and keep distinct submitted copies', async () => {
  const { win, browserStore } = harness();
  await win.FileCorrespondence.open({ target, text: 'same\n', name: 'first.psm1' });
  await win.FileCorrespondence.open({ target, text: 'changed\n', name: 'second.psm1' });
  assert.equal(browserStore.stage.filter(it => !it.local).length, 1);
  assert.deepEqual(browserStore.stage.filter(it => it.local).map(it => it.text), ['same\n', 'changed\n']);
  assert.equal(browserStore.stageCompare.b, 'local:2');
});

test('UTF-16LE BOM saved-file bytes compare through the file picker; alternate encodings are explicit', async () => {
  const { shell, win, opened, toasts } = harness();
  shell.view = 'files'; shell.filesFile = target.path;
  const dir = mkdtempSync(path.join(os.tmpdir(), 'wps-intake-'));
  try {
    const filePath = path.join(dir, 'Forms.psm1');
    const text = 'function Test { "é" }\r\n';
    writeFileSync(filePath, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]));
    const bytes = readFileSync(filePath);
    const file = { name: 'Forms.psm1', arrayBuffer: async () =>
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
    assert.equal(await shell.takeCorrespondenceFile(file, 'file picker'), true);
    assert.equal(opened[0].text, text);
    assert.equal(shell.view, 'stage');
    const ansi = Uint8Array.from([0x66, 0x6f, 0x6f, 0xe9]);
    assert.throws(() => win.FileCorrespondence.decodeBytes(ansi), /Choose its encoding/);
    assert.equal(win.FileCorrespondence.decodeBytes(ansi, 'windows-1252'), 'fooé');
    // 0x80 to 0x9F are punctuation, as browsers decode them, whatever the runtime's
    // TextDecoder does; the five unassigned bytes keep their own code point.
    assert.equal(win.FileCorrespondence.decodeBytes(Uint8Array.from([0x93, 0x41, 0x94, 0x80, 0x96, 0x81]), 'windows-1252'),
      '\u201cA\u201d\u20ac\u2013\u0081');
    assert.equal(win.FileCorrespondence.decodeBytes(Uint8Array.from([0xfe, 0xff, 0x00, 0x41])), 'A');
    assert.throws(() => win.FileCorrespondence.decodeBytes(new Uint8Array()), /empty/);
    shell.view = 'files';
    const bad = { name: 'Forms.psm1', arrayBuffer: async () => ansi.buffer };
    assert.equal(await shell.takeCorrespondenceFile(bad, 'file picker'), true);
    assert.equal(opened.length, 1, 'undecodable bytes do not silently open a comparison');
    assert.match(shell.correspondenceFileError, /Choose its encoding/);
    assert.ok(toasts.some(t => /Could not read comparison file/.test(t.msg || t[1] || '')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a failed lookup leaves the submitted text on the Stage and says why', async () => {
  const { shell, opened, browserStore, toasts, setLookupFailure } = harness();
  setLookupFailure(true);
  shell.view = 'files';
  const submitted = '# @file ' + target.path + '\nwork content\n';
  assert.equal(await shell.takeCorrespondence(submitted), true);
  assert.equal(opened.length, 0);
  assert.deepEqual(browserStore.stage.map(it => it.text), [submitted]);
  assert.equal(browserStore.stageFocus, 'local:1', 'the submitted copy opens');
  assert.equal(shell.view, 'stage');
  assert.ok(toasts.some(t => /The text is on the Stage\. .*lookup failed/.test(t.msg || t[1] || '')));
});

test('the Files view\'s open file supplies context for submitted text; a conflicting declaration asks, and a text field keeps its own paste', async () => {
  const { shell, win, opened, browserStore } = harness();
  shell.view = 'files';
  shell.filesFile = target.path;
  const cd = text => ({ items: [], files: [], getData: () => text });
  await shell.takeCorrespondence('same\n');
  assert.equal(shell.view, 'stage');
  assert.equal(opened.length, 1);
  assert.equal(opened[0].path, target.path);
  shell.view = 'files';
  await shell.takeCorrespondence('# @file ' + other + '\nsame\n');
  assert.equal(opened.length, 1);
  assert.equal(shell.correspondencePending.declared.path, other);
  await shell.chooseCorrespondence('declared');
  assert.equal(opened[1].path, other);
  assert.equal(opened[1].text, '# @file ' + other + '\nsame\n');
  assert.equal(shell.view, 'stage');
  const field = { target: { tagName: 'TEXTAREA' }, clipboardData: cd('# @file ' + other), preventDefault() { this.prevented = true; } };
  const handlers = {};
  const { shell: fieldShell, win: fieldWin } = makeShell({ browserStore, win: { addEventListener: (type, fn) => { handlers[type] = fn; } } });
  fieldWin.StageIntake = win.StageIntake;
  fieldWin.FileCorrespondence = win.FileCorrespondence;
  fieldShell.view = 'files'; fieldShell.filesFile = target.path;
  fieldShell.wireAppPaste();
  await handlers.paste(field);
  assert.equal(field.prevented, undefined);
  assert.equal(opened.length, 2);
});

test('app-wide desktop drop and phone tap both open the comparison', async () => {
  const { shell, win, opened } = harness();
  const handlers = {};
  win.addEventListener = (type, fn) => { handlers[type] = fn; };
  shell.view = 'files'; shell.filesFile = target.path;
  shell.wireAppDrop();
  const file = { name: 'Forms.psm1', arrayBuffer: async () => new TextEncoder().encode('same\n').buffer };
  const drop = { target: { tagName: 'DIV' }, defaultPrevented: false,
    dataTransfer: { types: ['Files'], files: [file], items: [{ kind: 'file', type: 'text/plain' }] },
    preventDefault() { this.defaultPrevented = true; } };
  await handlers.drop(drop);
  assert.equal(drop.defaultPrevented, true);
  assert.equal(opened.length, 1);
  shell.view = 'files';
  win.io = { pasteItems: async () => [{ kind: 'text', type: 'text/plain', text: 'same\n' }] };
  await shell.pasteAnywhere();
  assert.equal(opened.length, 2);
  assert.equal(shell.view, 'stage');
});
