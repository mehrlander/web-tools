// The floor panel's Topics page, as the owner asked for it on 2026-12-07:
// who an open topic waits on is an icon (the Sessions view's own mark) with a
// tip, not a faint badge; each open topic and headline is one truncated line;
// ages read "5m", not "5m ago"; a quote that carries two stances leads once
// with both under it; an entry links to its session and its topic through
// icons; and on a wide screen each column scrolls on its own.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/authored-tip.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

test('the Topics page draws marks, one-line rows, short ages, grouped quotes and icon links', async () => {
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  try {
    const q = 'catch process faults in testing, not clutter the UI with flags';
    const at = new Date(Date.now() - 5 * 60000).toISOString();
    d.topicSessions = [{ short: 'aaaaaaaa', title: 'A session', at, lastAt: at, path: 'sessions/topics/2026/12/2026-12-12-aaaaaaaa.json', state: { line: '🟡 Pending: a check' },
      waiting: [{ topic: 'Floor panel', waitsOn: 'owner', waiting: 'the owner\'s review of the open pull request and its user call, which is long' },
                { topic: 'Crawl', waitsOn: 'external', waiting: 'a host' }, { topic: 'Build', waitsOn: 'session', waiting: 'a rebuild' }],
      headlines: [{ turn: 2, headline: 'A headline' }] }];
    d.topicFlags = [
      { short: 'aaaaaaaa', title: 'A session', turn: 2, at, quote: q, stance: 'like', about: 'catching process faults in testing' },
      { short: 'aaaaaaaa', title: 'A session', turn: 2, at, quote: q, stance: 'dislike', about: 'cluttering UI with process-fault flags' },
    ];
    d.loadTopics = async () => {};
    d._ago = () => '5m ago';
    d.openFloor('topics');
    await tick(3); await new Promise(r => setTimeout(r, 30));
    const page = host.querySelector('[data-fab-floor-page="topics"]');
    assert.equal(page.querySelectorAll('.badge').length, 0, 'no waits-on badge');
    const marks = [...page.querySelectorAll('[data-fab-topic-open] i[data-fab-waits-on]')];
    assert.equal(marks.map(i => i.dataset.fabWaitsOn + ':' + [...i.classList].find(c => c.startsWith('ph-'))).join(),
      'owner:ph-user-circle,external:ph-globe-simple,session:ph-terminal-window', "the Sessions view's marks");
    assert.ok(marks.every(i => i.dataset.titleTip), 'each mark names its value in a tip');
    for (const row of page.querySelectorAll('[data-fab-topic-open] > span'))
      assert.match(row.className, /\btruncate\b/, 'an open topic is one line');
    assert.ok(page.querySelectorAll('[data-fab-topic-link]').length === 3, 'each open topic links to its topic');
    assert.doesNotMatch(page.textContent, /\bago\b/, 'no "ago" on the page');
    assert.match(page.textContent, /\b5m\b/);
    const groups = page.querySelectorAll('[data-fab-topic-flag]');
    assert.equal(groups.length, 1, 'one quote, one group');
    assert.equal(groups[0].querySelectorAll('[data-fab-topic-stance]').length, 2, 'its two stances under it');
    assert.equal(page.textContent.split(q).length - 1, 1, 'the quote appears once');
    for (const st of groups[0].querySelectorAll('[data-fab-topic-stance] > span')) assert.match(st.className, /\btruncate\b/);
    assert.ok(groups[0].querySelector('[data-fab-topic-session-link] i.ph'), 'the session link is an icon');
    // The authored labels (2026-12-13, call 071df7ff-authored-categories-plan):
    // the kind leads each tip, then the author, the companion and the time.
    const title = page.querySelector('[data-fab-topic-title]');
    assert.equal(title.dataset.titleTipLead, 'Session', 'the title names its kind');
    assert.match(title.dataset.titleTipLeadIcon, /ph-chats/);
    assert.match(title.dataset.titleTip, /^Title written by the Gemini daemon · from sessions\/topics\/2026\/12\/2026-12-12-aaaaaaaa\.json on background · summarized \d{4}-\d{2}-\d{2} \d{2}:\d{2}Z$/);
    const times = page.querySelector('[data-fab-topic-times]');
    assert.match(times.textContent.replace(/\s+/g, ' '), /active 5m.*summarized 5m/, 'last activity and summary time, each labelled');
    assert.equal(page.querySelector('[data-fab-topic-headline]').dataset.titleTipLead, 'Turn');
    assert.equal(page.querySelector('[data-fab-topic-name]').dataset.titleTipLead, 'Topic');
    assert.match(page.querySelector('[data-fab-topic-about]').dataset.titleTip, /written by the Gemini flag step/);
    assert.equal(d._byLastActivity([{ short: 'a', at: '2026-12-12', lastAt: '2026-12-10' }, { short: 'b', at: '2026-12-11' }]).map(x => x.short).join(),
      'b,a', 'newest first by last activity, else by summary time');
    assert.match(page.className, /md:overflow-hidden/);
    for (const sec of page.querySelectorAll('section')) assert.match(sec.className, /md:overflow-y-auto/, 'each column scrolls on its own');
  } finally { host.remove(); }
});
