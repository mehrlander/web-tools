// alpineComponents/user-call-form.js — a decision call's tree drawing a
// decision open or closed by the tree file's own `state` when the decision
// names a call, though the call has since closed or reopened. A decision that
// names a call takes its state from that call (owner, 2026-11-15); one with no
// call, or whose call cannot be read, keeps the tree's.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, mount, readerSees, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const STORE = 'me/private';
const OWN = 'c0ffee03-own';
// Each decision's tree `state` is the opposite of what its call says, where it
// names a call that can be read.
const TREE = { goal: { text: 'Ship the widget' }, decisions: [
  { id: 'own', call: OWN, state: 'closed', text: 'Ship it this week?', decisions: [
    { id: 'other', call: 'c0ffee03-other', state: 'open', text: 'Paint it blue?' },
    { id: 'moved', call: 'c0ffee03-moved', state: 'open', text: 'Paint it grey?' },
    { id: 'plain', state: 'closed', text: 'Paint it red', not: 'red' },
    { id: 'lost', call: 'c0ffee03-lost', state: 'open', text: 'Paint it green?' },
    { id: 'lostclosed', call: 'c0ffee03-lostclosed', state: 'closed', text: 'Paint it gold?' },
  ] },
] };
const CALL = { id: OWN, session: 'c0ffee03', kind: 'decision', status: 'open', question: 'Ship it this week?',
  brief: 'The widget is ready.', recommend: 'Ship it', tree: STORE + '@main:trees/widget.json',
  glossary: STORE + '@main:glossary.json', views: STORE + '@main:views.json',
  materials: [{ kind: 'file', ref: 'me/widget@main:sketch.txt', label: 'The sketch', field: 'other' }] };
const GLOSSARY = { entities: [{ id: 'widget', terms: ['widget'], asks: 'What is it?', aside: 'The part being shipped.', home: 'here' },
  { id: 'ready', terms: ['ready'], asks: 'Ready how?', aside: 'It passed its checks.', link: 'me/widget@main:docs/ready.md' },
  { id: 'week', terms: ['week'], asks: 'Which week?', aside: 'The one that has begun.', home: 'here' }] };
const VIEWS = { cast: { pip: { name: 'Pip' }, pap: { name: 'Pap' } },
  questions: [{ q: 'What does it look like?', a: 'Like the sketch.', see: 'The sketch' }],
  radio: { title: 'On air', lines: ['Good morning, widgets.'] },
  dialog: [{ who: 'pip', line: 'Is it done?' }, { who: 'pap', line: 'Look for yourself.', see: 'The sketch' }],
  asides: [{ on: 'The sketch', who: 'pip', line: 'Nice drawing.' }, { on: 'The sketch', who: 'pap', line: 'I drew it.' }] };
const OTHER = { id: 'c0ffee03-other', session: 'c0ffee03', kind: 'decision', status: 'closed', question: 'Paint it blue?' };
const MOVED = { id: 'c0ffee03-moved', session: 'c0ffee03', kind: 'decision', status: 'closed', question: 'Paint it grey?' };
const gh = fakeGH({
  files: {
    [STORE + ':user-calls/' + OWN + '.json']: CALL,
    [STORE + ':user-calls/c0ffee03-other.json']: OTHER,
    [STORE + ':user-calls/closed/c0ffee03-moved.json']: MOVED,
    [STORE + ':glossary.json']: GLOSSARY,
    [STORE + ':trees/widget.json']: TREE,
    [STORE + ':views.json']: VIEWS,
    'me/widget:sketch.txt': 'a square',
    [STORE + ':user-calls/unread.json']: { ...CALL, id: 'unread', tree: STORE + '@main:gone/tree.json', glossary: STORE + '@main:gone/glossary.json', views: STORE + '@main:gone/views.json' },
    [STORE + ':gone/tree.json']: 500, [STORE + ':gone/glossary.json']: 500, [STORE + ':gone/views.json']: 500,
  },
  answers: { '/user': { login: 'owner' } },
});

const { window, problems } = makeWindow({ html: `<!doctype html><html><body>
  <div id="form" x-data="userCallForm(window.__form)"></div></body></html>` });
fakeLayout(window);
window.CSS = globalThis.CSS = { escape: (s) => String(s).replace(/[^\w-]/g, '\\$&') };   // jsdom has none
window.GH = gh.GH;
window.TOKEN = 'tkn';
window.gh = { load: async () => {} };
window.__form = { src: STORE + ':user-calls/' + OWN + '.json' };

const Alpine = await startAlpine(window, ['lib/kits/term-marks.js', 'lib/vanilla-bundle.js', 'lib/alpine-bundle.js',
  'lib/kits/call-answer.js', 'lib/kits/user-calls.js', 'lib/kits/guide-render.js', 'lib/alpineComponents/user-call-form.js']);
const data = () => Alpine.$data(window.document.getElementById('form'));
await until(() => data().chainHTML || data().chainErr, 'the tree to be drawn');
const root = window.document.getElementById('form'), card = await until(() => root.querySelector('[data-call-card]'), 'the card');
const pane = root.querySelector('[data-swipe-section]');
const term = (id) => card.querySelector('[data-entity="' + id + '"]');
// The notes marked as the one read now.
const pressed = () => [...pane.querySelectorAll('[data-note][aria-pressed="true"]')].map((n) => n.dataset.note);
// Alpine shows a part on a timer and hides one at once, so the timers run out before the next tap.
const showing = async (label) => {
  await until(() => new RegExp('^(\\[.*\\]\\n)*' + label).test(readerSees(pane)), label + ' in the pane');
  await tick();
};

// Whether the drawn tree shows a decision closed: a closed decision's pill
// takes the muted ground, an open one its kind's tint.
const box = window.document.createElement('div');
box.innerHTML = data().chainHTML;
const closed = (id) => {
  const line = box.querySelector('[data-node="' + id + '"] > [data-line]');
  assert.ok(line, 'decision ' + id + ' is drawn');
  return line.classList.contains('bg-base-200/50');
};

test('mounting is quiet, and the tree draws', () => {
  assert.deepEqual(problems, []);
  assert.equal(data().chainErr, '');
  assert.ok(box.querySelector('[data-tree]'));
});

test("the call's glossary terms are marked where the tree names them", () => {
  assert.equal(box.querySelector('[data-entity="widget"]')?.textContent, 'widget');
});

test("this call's own decision is drawn by this call's state, not the tree's", () => {
  assert.equal(closed('own'), false);
});

test("another call's decision is drawn by that call's state, read beside this call", () => {
  assert.equal(closed('other'), true);
  assert.ok(gh.reads.includes(STORE + '@main:user-calls/c0ffee03-other.json'));
});

test("a call whose file has moved to user-calls/closed/ is read there", () => {
  assert.equal(closed('moved'), true);
});

test("a decision with no call, or whose call cannot be read, keeps the tree's state", () => {
  assert.equal(closed('plain'), true);
  assert.equal(closed('lost'), false);
  assert.equal(closed('lostclosed'), true, "an unreadable call's closed tree state stands too");
});

test('a tap on a marked term brings up its note, lit wherever the term stands; a tap elsewhere lets it go', async () => {
  data().goKey('me/widget@main:sketch.txt');
  await showing('The sketch');
  term('widget').click();
  await showing('Notes');
  await until(() => pressed().join() === 'widget', 'the note');
  assert.match(readerSees(pane.querySelector('[data-note="widget"]')), /What is it\?\nThe part being shipped\./);
  assert.ok(term('widget').hasAttribute('data-lit'));
  card.click();
  await until(() => !pressed().length, 'the note let go');
  assert.equal(root.querySelector('[data-lit]'), null);
});

test('a mouse over a term lights it for as long as it is there, and a finger does not', async () => {
  const point = (type, to, pointerType) => to.dispatchEvent(Object.assign(new window.Event(type, { bubbles: true }), { pointerType }));
  point('pointerover', term('widget'), 'touch');
  assert.equal(term('widget').hasAttribute('data-lit'), false);
  point('pointerover', term('widget'), 'mouse');
  assert.equal(term('widget').hasAttribute('data-lit'), true);
  point('pointerleave', card, 'mouse');
  assert.equal(term('widget').hasAttribute('data-lit'), false);
  // Gone before the page had drawn the note: nothing is left to scroll to.
  await tick();
});

test('the arrow keys step through the notes and round again; a field keeps its arrows', async () => {
  const key = (k, at = window.document.body) => at.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  for (const [k, id] of [['ArrowRight', 'widget'], ['ArrowRight', 'week'], ['ArrowLeft', 'widget'], ['ArrowLeft', 'ready']]) {
    key(k);
    await until(() => pressed().join() === id, k + ' to ' + id);
  }
  const field = window.document.body.appendChild(window.document.createElement('input'));
  assert.equal(key('ArrowRight', field), true, 'the key is left to the field');
  assert.equal(data().pin, 'ready');
  field.remove();
  const out = pane.querySelector('[data-note="ready"] a');
  assert.equal(out.href, 'https://github.com/me/widget/blob/main/docs/ready.md');
  assert.equal(out.dataset.titleTip, 'ready.md');
  // A tap on the note already read closes it.
  pane.querySelector('[data-note="ready"]').click();
  await until(() => !pressed().length, 'the note shut');
});

test('a material filed against a decision is a link on that decision, to its slide', async () => {
  const link = card.querySelector('[data-node="other"] [data-goto]');
  assert.equal(link.dataset.titleTip, 'The sketch');
  link.click();
  await showing('The sketch');
  await until(() => /a square/.test(readerSees(pane)), 'the material');
});

test('the other ways into the question are tabs, and a line that names a material brings it up', async () => {
  const tabs = await until(() => { const t = [...card.querySelectorAll('[role=tab]')]; return t.length === 5 && t; }, 'the tabs');
  assert.deepEqual(tabs.map((t) => t.textContent), ['Diagram', 'In words', 'Questions', 'On air', 'Pip & Pap']);
  tabs[2].click();
  await until(() => tabs[2].getAttribute('aria-selected') === 'true', 'the tab');
  const panels = [...card.querySelectorAll('[role=tabpanel]')];
  assert.match(readerSees(panels[1]), /Ship it this\nweek\n\?/);
  assert.match(readerSees(panels[2]), /What does it look like\?\nLike the sketch\.\nThe sketch/);
  assert.match(readerSees(panels[3]), /On air\nGood morning, widgets\./);
  assert.match(readerSees(panels[4]), /\[Pip\]\nIs it done\?\n\[Pap\]\nLook for yourself\.\nThe sketch/);
  for (const p of [panels[2], panels[4]]) {
    data().goKey('#notes');
    await showing('Notes');
    [...p.querySelectorAll('[data-see]')].find((b) => b.style.display !== 'none').click();
    await showing('The sketch');
  }
});

test('what the two say on a slide goes on with a tap, and stops when sent off', async () => {
  const aside = pane.querySelector('[data-aside]');
  data().goKey('me/widget@main:sketch.txt');
  await showing('The sketch');
  await until(() => /Pip:\nNice drawing\.\n1\/2/.test(readerSees(aside)), 'the first line');
  aside.querySelector('button').click();
  await until(() => /Pap:\nI drew it\.\n2\/2/.test(readerSees(aside)), 'the second');
  aside.querySelector('[aria-label="Send them off"]').click();
  await until(() => aside.style.display === 'none', 'them to go');
});

test('a tree, a glossary and views that do not read leave the question and its brief, and the reason', async () => {
  const { el, done } = await mount(window, 'userCallForm', { props: { src: STORE + ':user-calls/unread.json' } });
  await until(() => /Where this sits could not be read: [^]*Ship it/.test(readerSees(el)), 'the reason');
  const says = readerSees(el);
  assert.match(says, /Ship it this week\?/);
  assert.match(says, /The widget is ready\./);
  assert.match(says, /The sketch\n/);
  // The tree, the glossary and the views each fail in their own time, and the last one leaves one way in.
  await until(() => el.querySelector('[role=tablist]').parentElement.style.display === 'none', 'no tabs over one way in');
  done();
});
