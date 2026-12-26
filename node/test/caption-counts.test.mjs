// The session detail caption's counts against what their links show. The same
// records are read by the hook (skills/hooks/session-detail-caption.py,
// open_items) from a scratch archive's origin/main, and by the real Props and
// Inquiries views from a fake GitHub, each view opened as its link opens it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, readerSees, readerSettles, repoRoot, runLib, startAlpine, tick, until, STATE_FILES } from './bootstrap.mjs';
import { py } from './python.mjs';
import { scratchRepo } from './scratch-git.mjs';

const T0 = '2026-12-10T00:00:00Z';
const doc = (more = {}) => ({ status: 'held', draft: 1, session: 'aaaa1111', slug: 's', file: 'acme/widget:docs/a.md', created: T0,
  summary: 'Reword', edits: [{ from: 'a', to: 'b' }, { from: 'c', to: 'd' }], ...more });
const prop = (n, more = {}) => JSON.stringify({ schema: 'proposition/1', n, title: 'Title ' + n, why: 'The page is vague.', status: 'open', created: T0, updated: T0,
  sessions: ['aaaa1111'], pairs: ['prescriptive-new'], role: 'words', documents: [doc()], ...more });
const shut = { closed: { at: T0, decision: 'released', note: '' } };
const said = (document, draft, ...ds) => JSON.stringify({ answer: 'x', at: T0, document, draft, decisions: ds.map((decision, i) => ({ edit: i + 1, decision })) }) + '\n';
const fresh = { file: 'acme/widget:docs/new.md', edits: undefined, new: true, content: '# New\n' };
const inquiry = (id, program, status) => `---\nid: ${id}\ntitle: "About: ${id}"\nstatus: ${status}\nprogram: ${program}\nopened: 2026-12-01\n---\n# T\n\nGoal: g.\n\nstatus: open\n`;
const FILES = {
  '.web-tools.json': JSON.stringify({ hidden: ['acme/hidden'], programs: [{ name: 'words', label: 'Words', emoji: '🖋️' }], standing: [{ name: 'bach', label: 'Bach', emoji: '🎼' }] }),
  'propositions/1.json': prop(1, { documents: [doc(), doc({ slug: 'b', file: 'acme/widget:docs/b.md' })] }),       // two documents, one proposition
  'propositions/2.json': prop(2, { role: 'bach' }),
  'propositions/3.json': prop(3, { role: undefined }),
  'propositions/4.json': prop(4), 'propositions/4.decisions.jsonl': said(1, 1, 'confirmed', 'amended'),            // decided, not landed
  'propositions/5.json': prop(5), 'propositions/5.decisions.jsonl': said(1, 1, 'confirmed', 'sent back'),          // one edit still open
  'propositions/6.json': prop(6, { documents: [doc({ draft: 2 })] }), 'propositions/6.decisions.jsonl': said(1, 1, 'confirmed', 'confirmed'),   // redrafted since
  'propositions/7.json': prop(7, { documents: [doc({ file: 'acme/hidden:docs/a.md' })] }),
  'propositions/8.json': prop(8, { status: 'released', ...shut, documents: [doc({ status: 'released', ...shut })] }),
  'propositions/9.json': prop(9, { documents: [doc({ status: 'released', ...shut }), doc({ session: 'bbbb2222', slug: 'n', ...fresh })] }),
  'propositions/10.json': prop(10, { documents: [doc({ session: 'bbbb2222', ...fresh })] }), 'propositions/10.decisions.jsonl': said(1, 1, 'confirmed'),
  'propositions/11.json': prop(11, { documents: [] }),
  'inquiries/a-aaaaaa.md': inquiry('a-aaaaaa', 'words', 'open'), 'inquiries/b-aaaaaa.md': inquiry('b-aaaaaa', '"words"', 'open'),
  'inquiries/c-aaaaaa.md': inquiry('c-aaaaaa', 'words', 'closed'), 'inquiries/d-aaaaaa.md': inquiry('d-aaaaaa', 'wordsmith', 'open'),
};
const store = scratchRepo({ files: FILES });
store.git('update-ref', 'refs/remotes/origin/main', 'HEAD');
const CASES = { words: { role: 'words' }, bach: { role: 'bach' }, nobody: { role: 'nobody' }, aaaa1111: { session: 'aaaa1111' }, bbbb2222: { session: 'bbbb2222' } };
const counted = py('skills/hooks/session-detail-caption.py',
  '{k: m.open_items(args["store"], c.get("session", "ffffffff"), c.get("role", ""), "role" in c) for k, c in args["cases"].items()}',
  { args: { store: store.dir, cases: CASES } });

const { window } = makeWindow({ url: 'https://localhost/web-tools/app/?view=props' });
window.TOKEN = 'tkn';
window.CSS = globalThis.CSS = { escape: (x) => String(x).replace(/["\\]/g, '\\$&') };
window.GH = class {
  static FRESH = { cache: 'no-store' };
  static ago() { return '1d ago'; }
  constructor({ repo } = {}) { this.repo = repo; }
  async get(p) { if (p in FILES) return { text: FILES[p] }; throw Object.assign(new Error('404'), { status: 404 }); }
  async req(p) {
    const dir = p.replace('git/trees/main:', ''), tree = Object.keys(FILES).filter((f) => f.startsWith(dir + '/'));
    if (!tree.length) throw Object.assign(new Error('404'), { status: 404 });
    return { tree: tree.map((f) => ({ path: f.slice(dir.length + 1), type: 'blob', sha: f })) };
  }
  async _blobBytes(sha) { return new TextEncoder().encode(FILES[sha]); }
};
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/csv.js', 'lib/kits/list-facets.js', 'lib/kits/pill-drag.js',
  'lib/kits/swipe-deck.js', 'lib/kits/notes.js', 'lib/kits/findings.js', 'lib/kits/errands.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js',
  'lib/kits/repo-address.js', 'lib/kits/matter-docket.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/word-counts.js',
  'lib/kits/user-calls.js', ...STATE_FILES, 'lib/kits/call-answer.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/waiting.js', 'lib/alpineComponents/docs-held.js']);
Alpine.data('heldDoc', () => ({}));
runLib(window, 'lib/kits/matters.js', 'lib/kits/propositions.js', 'lib/kits/doc-releases.js');

async function props({ session = '', role = '' }) {
  window.__app = Alpine.reactive({ propsCount: 0, propsGroup: 'matter', propsSession: session, propsRole: role, syncUrl() {}, isRepoHidden: (r) => r === 'acme/hidden' });
  const el = window.document.createElement('div');
  el.innerHTML = `<div x-data="waiting({ mode: 'props' })"></div>`;
  window.document.body.append(el);
  Alpine.initTree(el);
  await tick(3);
  const d = Alpine.$data(el.firstElementChild);
  await until(() => { const l = el.querySelector('[data-docs-held]')?.parentElement; return l && !Alpine.$data(l).loading && !d.loadingCalls; }, 'the view to be read');
  await readerSettles(window.document.body);
  const seen = (sel) => [...el.querySelectorAll(sel)].filter((x) => x.closest('[x-cloak]') === null && !x.closest('[style*="display: none"]'));
  return { d, el, seen, listed: () => [...new Set([...readerSees(el).matchAll(/\(Proposition (\d+), open\)/g)].map((m) => +m[1]))].sort((a, b) => a - b),
    async shut() { Alpine.destroyTree(el); el.remove(); await tick(2); } };
}

test('🗳️ is the propositions the Props view lists for the role or the session', async () => {
  assert.deepEqual(Object.fromEntries(Object.entries(counted).map(([k, [p]]) => [k, p])),
    { words: [1, 5, 6, 9], bach: [2], nobody: [], aaaa1111: [1, 2, 3, 5, 6], bbbb2222: [9] });
  for (const [name, at] of Object.entries(CASES)) {
    const v = await props(at), n = counted[name][0].length;
    assert.deepEqual(v.listed(), counted[name][0], name);
    const chip = v.seen(at.role ? '[data-waiting-role-chip]' : '[data-waiting-session-chip]');
    assert.equal(chip.length, 1, name + ': the filter is on the page');
    assert.match(chip[0].textContent, new RegExp(`(^|\\D)${n} proposition${n === 1 ? '' : 's'}\\b`), name + ': with the count');
    await v.shut();
  }
});

test('the role filter names its role, and its x shows every proposition', async () => {
  const v = await props({ role: 'bach' });
  await until(() => /🎼 Bach/.test(v.seen('[data-waiting-role]')[0]?.textContent), 'the declared label');
  v.seen('[data-waiting-role-clear]')[0].click();
  await until(() => v.listed().length === 6 && !v.seen('[data-waiting-role-chip]').length, 'every waiting proposition, and no filter');
  assert.deepEqual([v.listed(), window.__app.propsRole], [[1, 2, 3, 5, 6, 9], '']);
  await v.shut();
});

test('🎫 is the records the Inquiries view lists for the program with status open', async () => {
  assert.deepEqual(Object.fromEntries(Object.entries(counted).map(([k, [, i]]) => [k, i])),
    { words: ['a-aaaaaa', 'b-aaaaaa'], bach: [], nobody: [], aaaa1111: [], bbbb2222: [] });
  runLib(window, 'lib/kits/inquiry-records.js');
  let make = null;
  const data = window.Alpine.data;
  window.Alpine.data = (name, f) => { if (name === 'inquiries') make = f; };
  const src = readFileSync(path.join(repoRoot, 'lib/alpineComponents/inquiries.js'), 'utf8');
  new window.Function(src)();
  window.document.dispatchEvent(new window.CustomEvent('alpine:init'));
  window.Alpine.data = data;
  const R = window.InquiryRecords, c = Object.assign(make(), { loading: false, $refs: {}, $nextTick: (f) => f(), redraw() {},
    rows: Object.entries(FILES).filter(([p]) => p.startsWith('inquiries/')).map(([p, t]) => R.parse(p.slice(10), t)) });
  for (const program of ['words', 'bach']) {
    window.__app = { inquiriesPicks: { status: 'open', program, subject: '' }, setInquiriesPicks() {} };
    c.readPicks();
    assert.deepEqual(Array.from(c.shown, (r) => r.id).sort(), counted[program][1], program);
  }
});
