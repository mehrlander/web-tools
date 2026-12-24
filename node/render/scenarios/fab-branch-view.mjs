// Drive the fab's branch view to seeded, token-free states: the Render tab's
// PR card and commit row, and the floor panel's This page subject. Seeds data
// the way fab-guide.mjs does (rows and PRs are plain data; the getters over
// them are pure), so the shot is about the layout and not about a fetch.
//
//   STATE=card npm run shot -- pages/branch.html --script node/render/scenarios/fab-branch-view.mjs
//
// STATE=card     a draft PR's card under BRANCH VIEW, unpinned, with the commit row  (default)
// STATE=commits  the commit row's list open
// STATE=pinned   the view pinned at a commit, ↓2 behind the line's latest
// STATE=nopr     a branch with no PR: the standing report under BRANCH VIEW
// STATE=floor    the floor panel's Branches subject
import { fabParts } from '../fab-parts.mjs';

const BRANCHES = [
  { name: 'claude/fab-branch-view', date: '2026-12-08T03:40:00Z', ago: '20m',
    subject: 'fab: This page subject', status: 'differs',
    pr: { number: 1932, draft: true, title: 'fab: a branch view, with the PR as its card', body: '' } },
  { name: 'claude/fab-docs-route', date: '2026-12-08T01:10:00Z', ago: '2h',
    subject: 'fab: Markdown rows open in the Docs view', status: 'differs',
    pr: { number: 1931, draft: false, title: 'fab: no Dock row in the menu; Markdown rows open in the Docs view', body: '' } },
  { name: 'main', date: '2026-12-07T23:00:00Z', ago: '5h', subject: 'Merge pull request #1902', status: 'baseline' },
  { name: 'claude/old-page-tweak', date: '2026-12-02T16:00:00Z', ago: '6d',
    subject: 'Tighten the header', status: 'differs' },
  { name: 'claude/closed-attempt', date: '2026-11-28T09:00:00Z', ago: '10d',
    subject: 'An approach the owner set aside', status: 'differs' },
  { name: 'claude/landed-already', date: '2026-11-30T09:00:00Z', ago: '8d',
    subject: 'Squash-merged earlier', status: 'differs' },
  { name: 'claude/unrelated', date: '2026-12-07T10:00:00Z', ago: '18h', subject: 'Other work', status: 'same' },
];

const BODY = `Gives the FAB sidebar a branch view: the PR for the designated branch as a card, a commit row under the ref bar, and a floor subject for this page's feature branches.

**Changed:**
- [lib/alpineComponents/fab.js](https://github.com/mehrlander/web-tools/blob/claude/fab-branch-view/lib/alpineComponents/fab.js) the three parts`;

const COMMITS = [
  ['f3a91c2d0b7e4a51', 'fab: This page subject in the floor panel', '20m'],
  ['15cfa454e1d2c3b4', "fab: the branch guide's head reads as the PR card of a branch view", '45m'],
  ['9b0e7d11aa22bb33', 'fab: a "Latest branch commits" row under the ref bar', '1h'],
  ['c99fb582588e0000', 'Merge pull request #1902 from mehrlander/claude/goose-chase-drift', '5h'],
  ['7d88a672ffeeddcc', 'Merge pull request #1910 from mehrlander/claude/sessions-lean-load', '9h'],
];

const STATE = process.env.STATE || 'card';

export default async (page) => {
  await page.waitForFunction(() => window.Alpine && document.querySelector('[x-data^="fab"]'),
    null, { timeout: 15000 });
  await fabParts(page);

  if (STATE === 'floor') {
    await page.evaluate(() => window.Alpine.$data(document.querySelector('[x-data^="fab"]')).openFloor('branches'));
    await page.waitForTimeout(1200);
  }

  await page.evaluate(([branches, state, body, commits]) => {
    window.marked = { parse(md) {
      const inline = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      const out = []; let list = null;
      for (const line of md.split('\n')) {
        if (/^- /.test(line)) { (list ||= []).push('<li>' + inline(line.slice(2)) + '</li>'); continue; }
        if (list) { out.push('<ul>' + list.join('') + '</ul>'); list = null; }
        if (line.trim()) out.push('<p>' + inline(line) + '</p>');
      }
      if (list) out.push('<ul>' + list.join('') + '</ul>');
      return out.join('');
    } };
    const d = window.Alpine.$data(document.querySelector('[x-data^="fab"]'));
    d.viaToss = true;
    d.repo = 'mehrlander/web-tools';
    d.path = 'pages/branch.html';
    d.defaultBranch = 'main';
    d.pageBranches = branches;
    d.pageBranchesLoaded = true;
    d.pageBranchesLoading = false;
    d.branchNote = '';
    if (state === 'floor') {
      // The activity cache's entry: the crawl's verdicts and its any-state PR index.
      d.floorAct = { scan: { branches: [
        { name: 'claude/old-page-tweak', group: 'stranded' }, { name: 'claude/closed-attempt', group: 'stranded' },
        { name: 'claude/landed-already', group: 'landed' } ] },
        branchPRs: [{ head: 'claude/closed-attempt', number: 1840, state: 'closed', title: 'Try the header as a sheet' }] };
      d.floorActFor = d.repo;
      return;
    }
    const line = state === 'nopr' ? 'claude/old-page-tweak' : 'claude/fab-branch-view';
    d.subjectBranch = state === 'pinned' ? line : '';
    d.ref = state === 'pinned' ? '15cfa454e1d2' : line;
    d.line = { ahead: 3, behind: 0 };
    d._lineKey = d.repo + '@' + line;
    if (state === 'pinned') { d.pin = { branch: line, newer: 2, gone: false }; d._newerKey = d.repo + '@' + line + '@' + d.ref; }
    d.open = true;
    d.activeTab = 'render';
    if (state !== 'nopr') {
      d.prHistory = [
        { number: 1932, title: 'fab: a branch view, with the PR as its card', body, draft: true, state: 'open' },
        { number: 1880, title: 'fab: the ref bar names the line and the pin', body: 'The earlier pass.', state: 'merged' },
      ];
      d._prsFor = line;
    }
    d.guideIdx = 0;
    d.ver = { ref: line, sha: 'dca998b', tipUrl: 'https://github.com/x', pr: '1902',
              prTitle: 'goose-chase drift', prUrl: 'https://github.com/y', since: 1, ago: '6d ago' };
    d.verLoaded = true;
    d.branchCommits = commits.map(([sha, subject, ago]) => ({ sha, short: sha.slice(0, 7), subject, ago, date: '' }));
    d._commitsFor = d.repo + '@' + line;
    if (state === 'commits') d.commitMenu = true;
    return d.renderPrBody();
  }, [BRANCHES, STATE, BODY, COMMITS]);

  await page.waitForTimeout(900);
};
