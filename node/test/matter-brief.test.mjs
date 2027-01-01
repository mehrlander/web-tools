// The matter view (alpineComponents/matter-brief.js) offers Approve by the
// rule web-tools#2346 set for pages/matter.html: while any of the matter's
// own edits in a held release is undecided (DocReleases' `undecided`), a new
// document counting as edit 1. Fixtures only: the real kits assemble the
// releases from in-memory trees, and nothing is written.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
window.GH = fakeGH().GH;
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/repo-address.js', 'lib/kits/word-counts.js', 'lib/kits/matters.js',
  'lib/kits/doc-releases.js', 'lib/alpineComponents/matter-brief.js',
]);
window.RepoMark = { of: async () => null, spec: () => ({}), html: () => '' };

const at = '2026-12-22T00:00:00+00:00';
const SHARED = { schema: 'doc-release/1', id: 'f00dcafe-shared', status: 'held', session: 'f00dcafe', slug: 'shared',
  file: 'me/widget:docs/x.md', base: 'main', created: at,
  edits: [{ from: 'one alpha', to: 'one beta' }, { from: 'two gamma', to: 'two delta' },
    { from: 'three epsilon', to: 'three zeta' }] };
const NEW = { schema: 'doc-release/1', id: 'f00dcafe-new-doc', status: 'held', session: 'f00dcafe', slug: 'new-doc', new: true,
  content: '# New\n\nBody.\n', file: 'me/widget:docs/new.md', base: 'main', created: at };
const LINE_A = JSON.stringify({ answer: 'released', decisions: [{ edit: 1, decision: 'confirmed' }, { edit: 2, decision: 'open' }, { edit: 3, decision: 'open' }] }) + '\n';
const LINE_NEW = JSON.stringify({ answer: 'approved', decisions: [] }) + '\n';
const M = (id, releases) => ({ schema: 'matter/1', id, title: id, why: 'w', status: 'open', created: at, updated: at, releases, sessions: ['f00dcafe'] });

// Mount the view for `id` over the given store files and read what it offers,
// or what `act` gives. `matters` is the list, or the function that reads it.
async function view(id, matters, files, act) {
  const entries = Object.keys(files).map((p) => ({ path: p, type: 'blob', sha: p }));
  const rels = await window.DocReleases.fromTree(entries, { text: (p) => files[p], store: null });
  window.Matters.list = typeof matters === 'function' ? matters : async () => matters;
  window.DocReleases.list = async () => rels;
  const host = window.document.createElement('div');
  window.__opts = { id };
  host.setAttribute('x-data', 'matterBrief(window.__opts)');
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  const d = Alpine.$data(host);
  await until(() => (d.m || d.err) && !d.loading, 'the matter to be read');
  await tick(3);
  const btn = host.querySelector('[data-matter-approve]');
  const out = act ? await act(btn, d) : { approvable: d.approvable.map((x) => x.r.id), pending: d.approvable.map((x) => d.pending(x).map((e) => e.edit)),
    left: host.querySelector('[data-matter-unread]').textContent,
    button: btn ? btn.textContent.replace(/\s+/g, ' ').trim() : null };
  Alpine.destroyTree(host); host.remove(); await tick(2);
  return JSON.parse(JSON.stringify(out));
}
const shared = (log) => ({ 'doc-holds/f00dcafe-shared.json': JSON.stringify(SHARED), ...(log ? { 'doc-holds/f00dcafe-shared.decisions.jsonl': log } : {}) });
const newDoc = (log) => ({ 'doc-holds/f00dcafe-new-doc.json': JSON.stringify(NEW), ...(log ? { 'doc-holds/f00dcafe-new-doc.decisions.jsonl': log } : {}) });
const A = M('a-matter-aaaaaa', [{ id: SHARED.id, edits: [1] }]);
const B = M('b-matter-bbbbbb', [{ id: SHARED.id, edits: [2] }, { id: NEW.id }]);

test('the second matter on a shared release keeps its Approve after the first is approved', async () => {
  const before = await view('b-matter-bbbbbb', [A, B], shared(''));
  assert.deepEqual(before.approvable, [SHARED.id]);
  const after = await view('b-matter-bbbbbb', [A, B], shared(LINE_A));
  assert.deepEqual(after.approvable, [SHARED.id], 'still offered after A\'s line');
  assert.deepEqual(after.pending, [[2]], 'only B\'s own undecided edit');
  assert.equal(after.button, 'Approve 1 edit');
  const forA = await view('a-matter-aaaaaa', [A, B], shared(LINE_A));
  assert.deepEqual(forA.approvable, [], 'A, decided, offers nothing');
  assert.equal(forA.button, null);
});

test('a matter filed after the list in memory was read is read again, not called missing', async () => {
  const asked = [];
  // The list a page left open still holds, and the store as it is now.
  const list = async ({ fresh } = {}) => { asked.push(!!fresh); return fresh ? [A] : []; };
  assert.deepEqual(await view(A.id, list, shared(), (btn, d) => ({ id: d.m?.id || null, err: d.err, asked })),
    { id: A.id, err: '', asked: [false, true] });
});

test('a matter the store does not hold is called missing after one fresh read', async () => {
  const asked = [];
  const list = async ({ fresh } = {}) => { asked.push(!!fresh); return []; };
  const out = await view(A.id, list, {}, (btn, d) => ({ id: d.m?.id || null, err: d.err, asked }));
  assert.equal(out.id, null);
  assert.match(out.err, /^No proposition a-matter-aaaaaa in mehrlander\/web-tools-private\./);
  assert.deepEqual(out.asked, [false, true]);
});

test('the matter names what of its own did not read, and nothing of another matter', async () => {
  const needing = { ...B, needs: ['a-matter-aaaaaa'] }, unread = [{ id: 'a-matter-aaaaaa', error: 'x' }, { id: 'c-matter-cccccc', error: 'x' }];
  assert.equal((await view(B.id, [A, needing], shared(''))).left, '');
  assert.equal((await view(B.id, Object.assign([needing], { unread }), shared(''))).left, '1 record could not be read: a-matter-aaaaaa');
  assert.equal((await view(B.id, [A, B], { ...shared(''), 'doc-holds/f00dcafe-new-doc.json': '<html>' })).left, '1 record could not be read: ' + NEW.id);
});

test('a new document is approvable before a decision and not after', async () => {
  const before = await view('b-matter-bbbbbb', [A, B], newDoc(''));
  assert.deepEqual(before.approvable, [NEW.id]);
  assert.deepEqual(before.pending, [[1]]);
  const after = await view('b-matter-bbbbbb', [A, B], newDoc(LINE_NEW));
  assert.deepEqual(after.approvable, []);
  assert.equal(after.button, null);
});

test('a matter holding one new document and one shared release approves both, counting each undecided edit', async () => {
  const both = M('b-matter-bbbbbb', [{ id: SHARED.id, edits: [2, 3] }, { id: NEW.id }]);
  const files = { ...shared(LINE_A), ...newDoc('') };
  const v = await view(both.id, [A, both], files);
  assert.deepEqual(v.approvable.sort(), [NEW.id, SHARED.id].sort());
  assert.equal(v.button, 'Approve 3 edits', 'edits 2 and 3 of the shared release and the new document');
  // Approve sends each release's own decisions; another matter's edit is left as it stands.
  const sent = {};
  window.TOKEN = 't';
  window.CallAnswer = { releaseCall: async (r, o) => { sent[r.id] = o.decisions ?? 'all'; } };
  const said = await view(both.id, [A, both], files, async (btn, d) => {
    btn.click(); btn.click();
    await until(() => d.sent || d.sendErr, 'the approval');
    return d.sendErr || d.sent;
  });
  delete window.TOKEN;
  assert.equal(said, 'Approved in 2 releases');
  assert.deepEqual(JSON.parse(JSON.stringify(sent)), { [SHARED.id]: ['open', 'confirmed', 'confirmed'], [NEW.id]: 'all' });
});

test('a relative link in held wording is resolved in the document\'s repository, not under the page', async () => {
  const asked = [];
  window.mdDiff = { render: async (box, a) => { box.innerHTML = '<p><a href="hand.md">Hand</a></p>'; }, inline: async () => window.document.createElement('span') };
  window.mdDoc = { linkInRepo: async (el, addr) => { asked.push({ ...addr, links: el.querySelectorAll('a[href]').length }); } };
  try {
    await view('b-matter-bbbbbb', [A, B], { ...shared(''), ...newDoc('') }, async (btn, d) => {
      const doc = d.held.find((x) => x.r.new), el = window.document.createElement('div');
      window.document.body.appendChild(el);
      await d.drawEdit(el, doc, doc.edits[0]); await tick(2);
      el.remove();
      return {};
    });
    assert.deepEqual(asked, [{ repo: 'me/widget', ref: 'main', path: 'docs/new.md', links: 1 }]);
  } finally { delete window.mdDiff; delete window.mdDoc; }
});

test('an inquiry kept as data gives its next step beside the matter, and its decisions as the owner\'s words', async () => {
  const held = [window.GH, window.InquiryRecords, window.TOKEN, window.gh];
  window.TOKEN = 't'; window.gh = { load: async () => {} };
  runLib(window, 'lib/kits/inquiry-records.js');
  window.GH = fakeGH({ files: { 'inquiries/tiles-ab12cd.json': { id: 'tiles-ab12cd', title: 'Which tiles', status: 'open', goal: 'one tile.',
    decisions: [{ date: '2026-12-02', time: '10:00', text: 'The owner: "The blue one", for a-matter-aaaaaa.' }], log: [{ date: '2026-12-01', text: 'Opened.', next: 'the owner picks.' }] } } }).GH;
  try {
    const got = await view(A.id, [{ ...A, links: { inquiry: 'tiles-ab12cd' } }], shared(''), async (btn, d) => {
      await until(() => d.near.records['tiles-ab12cd'] && d.quotesRead, 'the inquiry');
      return { near: d.near.records['tiles-ab12cd'], quotes: d.quotes.map((q) => q.text), err: d.quotesErr };
    });
    assert.deepEqual(got.near, { title: 'Which tiles', status: 'open', goal: 'one tile.', next: 'the owner picks.' });
    assert.equal(got.err, '');
    assert.match(got.quotes.join(), /The blue one/);
  } finally { [window.GH, window.InquiryRecords, window.TOKEN, window.gh] = held; }
});

test('a CSV file reads as the cells its edits change, each word as written', async () => {
  const main = 'key,when,text\nold,at a start,Run it once.\nkept,never,"Same, always"\n';
  const add = 'fresh,at a prompt,"Close it: <report.md>, ""now"""';
  const hold = (edits) => ({ 'doc-holds/f00dcafe-shared.json': JSON.stringify({ ...SHARED, file: 'me/widget:docs/lines.csv', edits }) });
  const was = [window.GH, window.gh, window.CallAnswer];
  delete window.CallAnswer;
  window.gh = { load: async (f) => runLib(window, 'lib/' + f) };
  window.GH = fakeGH({ files: { 'me/widget:docs/lines.csv': main } }).GH;
  const read = (files) => view(A.id, [M(A.id, [{ id: SHARED.id }])], files, async (btn, d) => {
    const el = window.document.createElement('div');
    window.document.body.appendChild(el);
    d.docCard({ id: 'x', doc: d.held[0] }, el);
    await until(() => el.querySelector('[data-part=row], [data-part=edit]'), 'the card to be drawn');
    const out = [...el.querySelectorAll('[data-part=row]')].map((r) => [r.dataset.kind, r.querySelector('h3').textContent,
      ...[...r.querySelectorAll('[data-part=cell]')].map((c) => [c.firstChild.textContent, c.lastChild.innerHTML.replace(/ class="[^"]*"/g, '')])]);
    el.remove();
    return out;
  });
  try {
    const rows = [['changed', 'old', ['text', 'Run it <del>once.</del> <ins>twice.</ins>']],
      ['added', 'fresh', ['when', '<ins>at a prompt</ins>'], ['text', '<ins>Close it: &lt;report.md&gt;, "now"</ins>']]];
    const kept = 'kept,never,"Same, always"';
    assert.deepEqual(await read(hold([{ from: 'old,at a start,Run it once.', to: 'old,at a start,Run it twice.' }, { from: kept, to: kept + '\n' + add }])), rows);
    // One edit over the whole file, as holds made before edits were cut by row.
    assert.deepEqual(await read(hold([{ from: main.trim(), to: main.trim().replace('once', 'twice') + '\n' + add }])), rows);
    // Main has moved past the edit, and the copy it was written on is not read.
    assert.deepEqual(await read(hold([{ from: 'old,at a start,Run it now.', to: 'old,at a start,Run it later.' }])),
      [['changed', 'old', ['text', 'Run it <del>now.</del> <ins>later.</ins>']]]);
  } finally { [window.GH, window.gh, window.CallAnswer] = was; }
});

test('each edit of a document has its backstory at its own change, and one to the front matter above', async () => {
  const was = [window.HeldEdits, window.GuideRender], told = [];
  window.HeldEdits = { story: (b, c, i) => told.push([i, b.parentElement?.closest('li,p,h2')?.id || '']) };
  window.GuideRender = { ...(window.GuideRender || {}), render: (md) => ({ html: '<p>' + md + '</p>' }) };
  try {
    await view(A.id, [M(A.id, [{ id: SHARED.id }])], {}, async (btn, d) => {
      const el = window.document.createElement('div');
      el.innerHTML = '<div id="front"><h2 id="f">name: new</h2></div><div id="body">'
        + '<ul><li id="a" data-md-redline="changed" data-md-redline-mark="bar">One <del>old</del><ins>new</ins> word<ul><li id="b">Two <ins>more</ins> words</li><li id="c">Same</li></ul></li></ul>'
        + '<div data-md-redline="added" data-md-redline-mark="band"><p id="p">Added first.</p><p id="q">Added second.</p></div></div>';
      const [front, body] = el.children, edits = [['name: old', 'name: new'], ['One old word', 'One new word'], ['Two words', 'Two more words'], ['', 'Added first.'], ['', 'Added second.']]
        .map(([from, to], k) => ({ edit: k + 1, from, to }));
      await d.markStories(body, { edits, r: { edits } }, [...body.querySelectorAll('[data-md-redline-mark]')], front);
      assert.deepEqual(['f', 'a', 'b', 'p', 'q'].map((id) => el.querySelector('#' + id + ' > [data-act=story]')?.getAttribute('aria-label')),
        [1, 2, 3, 4, 5].map((n) => 'Backstory of edit ' + n));
      assert.deepEqual(told.map((x) => x[0]), [0, 1, 2, 3, 4]);
      return true;
    });
  } finally { [window.HeldEdits, window.GuideRender] = was; }
});
