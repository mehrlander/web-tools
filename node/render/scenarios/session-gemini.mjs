// Shoot the Sessions view's Gemini tab from real data.
//
// The pane is token-gated and the sandbox has no token, so this answers the
// tab's reads from a web-tools-private checkout instead of GitHub: the
// background branch's commits under sessions/topics and its companions, the
// daemon's commits of any kind, and main's commits to the session records. The
// tab's own loadGemini runs over those answers, so what is shot is the code
// path a reader gets. The rows and the topics rollup are mounted as
// session-topic-map.mjs mounts them, for the By area and By topic orderings.
//
//   npm run shot -- app/index.html --query "view=sessions&tab=gemini" \
//     --script node/render/scenarios/session-gemini.mjs --width 1400 --height 1000
//
// REGISTRY=<dir> names the web-tools-private checkout (default: beside this
// one). It needs origin/background fetched to a depth that holds the newest
// topic writes (git fetch --depth=40 origin background:refs/remotes/origin/background)
// and origin/main deep enough to reach back past the last of them.
// NOW=<iso> sets the clock the health line reads against (default: now).
// KEEP_TAB=1 leaves the tab the address opened, for a shot of a redirect such
// as ?dock=front, rather than opening the Gemini tab itself.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const registry = process.env.REGISTRY
  ? path.resolve(process.env.REGISTRY)
  : path.resolve(here, '..', '..', '..', '..', 'web-tools-private');
const git = (...a) => execFileSync('git', ['-C', registry, ...a], { encoding: 'utf8', maxBuffer: 64 << 20 });
const BG = 'origin/background', MAIN = 'origin/main';

// GitHub's commit-list shape, from git log, newest first.
const commits = (ref, ...paths) => git('log', '--format=%H%x1f%cI%x1f%s', '-n', '100', ref, ...(paths.length ? ['--', ...paths] : []))
  .split('\n').filter(Boolean).map(l => { const [sha, date, message] = l.split('\x1f'); return { sha, commit: { message, committer: { date: new Date(date).toISOString() } } }; });

export default async (page) => {
  const topicCommits = commits(BG, 'sessions/topics');
  const daemon = commits(BG);
  const records = commits(MAIN, 'sessions/2026');
  const names = new Set();
  for (const c of topicCommits) {
    const m = /\b\d{4}-\d{2}-\d{2}-[0-9a-f]{8,}\b/.exec(c.commit.message);
    if (m && /^topics: /.test(c.commit.message)) names.add(m[0]);
  }
  const files = {};
  for (const n of [...names].slice(0, 24)) {
    const p = 'sessions/topics/' + n.slice(0, 4) + '/' + n.slice(5, 7) + '/' + n + '.json';
    try { files[p] = git('show', BG + ':' + p); } catch { /* not at this depth */ }
  }
  const cache = JSON.parse(git('show', MAIN + ':state/sessions.json'));
  const rollup = JSON.parse(git('show', BG + ':state/session-topics.json'));
  await page.evaluate(({ topicCommits, daemon, records, files, cache, rollup, now, keep }) => {
    if (now) { const t = Date.parse(now), D = Date; window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } }; }
    const st = window.Alpine.$data(document.querySelector('[x-data^="estate"]'));
    st.regGH = (ref) => ({
      async req(p) {
        if (/^commits\?sha=background&path=sessions\/topics/.test(p)) return topicCommits;
        if (/^commits\?sha=background/.test(p)) return daemon;
        if (/^commits\?sha=main/.test(p)) {
          const since = decodeURIComponent((/since=([^&]+)/.exec(p) || [])[1] || '');
          return records.filter(c => !since || c.commit.committer.date > since);
        }
        throw new Error('404 ' + p);
      },
      async get(p) { if (p in files) return { text: files[p] }; throw new Error('404 ' + p); },
    });
    st.authed = true;
    st.loading = false;
    st.sessionsLoading = false;
    st.sessionScope = 'all';
    st.takeSessions(cache);
    st.sessionTopicsDoc = window.RepoSessionsCache?.slimTopics ? window.RepoSessionsCache.slimTopics(rollup) : rollup;
    st.sessionRows_ = st.joinSessionTopics(st.sessionRows_);
    if (!keep) st.setSessionTab('gemini');
  }, { topicCommits, daemon, records, files, cache, rollup, now: process.env.NOW || '', keep: !!process.env.KEEP_TAB });
  await page.waitForTimeout(2500);
};
