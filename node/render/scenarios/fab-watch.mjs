// The FAB bottom panel's Calls, Topics and Front tabs, and the closing-state line on
// Recent's cards, populated from fixtures, with no token.
//
//   npm run shot -- app/index.html --script node/render/scenarios/fab-watch.mjs
//   WATCH_TAB=topics npm run shot -- app/index.html --script node/render/scenarios/fab-watch.mjs --width 390 --touch
//
// WATCH_TAB is calls (the default), topics, recent or front; front also
// answers the session index (state/sessions.json) from FIXTURE.sessions.
// WATCH_DOCK=1 reads Front's sources without opening the bottom panel, for
// a shot of the app at ?dock=front. WATCH_PCT=<n> opens the panel at n% of
// the window's height, as a drag of its splitter would. WATCH_FOLLOW, a session
// URL, opens Recent following that session (one with three open PRs in the
// fixture is https://claude.ai/code/session_01Ug8CX8oDZA5wUvGbpM163L). Every GitHub read the
// three tabs make is answered by page.route, so the component's own GH chain
// runs unmodified: the user-calls tree and its blobs, the background branch's
// commit list under sessions/topics, one "+N more" commit's file list, and
// each companion, all from FIXTURE below (invented calls and sessions in the
// real shapes; web-tools is public, so no real call or topic is copied), plus
// Recent's two reads from the fab-recent fixtures. Times are shifted so the newest is five minutes old. The token is a
// placeholder the routes never check. Prints `watch-state: {...}`.
import { readFileSync } from 'node:fs';

const fx = (f) => JSON.parse(readFileSync(new URL('../fixtures/' + f, import.meta.url), 'utf8'));
// Synthetic: invented calls and topic companions in the real shapes (web-tools-private user-calls/ and sessions/topics/ format 7). Times are shifted by the scenario so the newest is minutes old.
const FIXTURE = {
  calls: [
    {"schema": "user-call/1", "id": "aaaa1111-tab-order", "kind": "decision", "status": "open", "created": "2026-12-04T09:40:00+00:00", "session": "aaaa1111", "question": "Put the Calls tab before Recent in the bottom panel?"},
    {"schema": "user-call/1", "id": "bbbb2222-glossary-row", "kind": "documentation", "status": "open", "created": "2026-12-04T08:05:00+00:00", "session": "bbbb2222", "question": "Apply 2 edits to the user-calls skill?", "file": "mehrlander/web-tools@claude/glossary:skills/user-calls/SKILL.md"},
    {"schema": "user-call/1", "id": "cccc3333-merge-shots", "kind": "merge", "status": "open", "created": "2026-12-03T22:15:00+00:00", "session": "cccc3333", "question": "Merge web-tools#1790, the thumbnail refresh?"},
    {"schema": "user-call/1", "id": "dddd4444-old", "kind": "decision", "status": "closed", "created": "2026-12-04T09:50:00+00:00", "session": "dddd4444", "question": "A closed call that should not list?"},
    {"schema": "user-call/1", "id": "eeee5555-answered", "kind": "decision", "status": "open", "created": "2026-12-02T10:00:00+00:00", "session": "eeee5555", "question": "An answered call that should not list?"},
  ],
  answers: {
    "eeee5555-answered": "{\"answer\":\"yes\",\"at\":\"2026-12-02T11:00:00Z\"}\n",
  },
  commits: [
    {"sha": "f1", "commit": {"message": "topics: 2026-12-04-aaaa1111 via Gemini daemon", "committer": {"date": "2026-12-04T09:58:00Z"}}},
    {"sha": "f2", "commit": {"message": "topics: correction to 2026-12-03-bbbb2222 (status, claude:bbbb2222)", "committer": {"date": "2026-12-04T09:00:00Z"}}},
    {"sha": "f3", "commit": {"message": "topics: 2026-12-03-bbbb2222 (+1 more) via Gemini daemon", "committer": {"date": "2026-12-04T08:30:00Z"}}},
  ],
  commitFiles: {
    "f3": [{"filename": "sessions/topics/2026/12/2026-12-03-bbbb2222.json"}, {"filename": "sessions/topics/2026/12/2026-12-03-cccc3333.json"}, {"filename": "state/session-topics.json"}],
  },
  // The session index's rows for Front's standing sessions: one parent row
  // that spawned five program sessions, their own rows (state, last Stop,
  // branches), and one worker whose branch holds an open PR in the
  // fab-recent activity fixture.
  sessions: [
    {"id": "f0f0f0f0", "agent": "https://claude.ai/code/session_PARENT", "spawned": [
      ["session_SESS", "🎙️ Sessions", ["program-session", "program:sessions"], "2026-11-20T10:00:00Z"],
      ["session_TEST", "🛡️ Testing", ["program-session", "program:testing"], "2026-11-21T10:00:00Z"],
      ["session_ALGN", "🗂️ Alignment", ["program-session", "program:alignment"], "2026-11-22T10:00:00Z"],
      ["session_CONT", "🌱 Content", ["program-session", "program:content"], "2026-11-23T10:00:00Z"],
      ["session_DISC", "🏔️ Discovery", ["program-session", "program:discovery"], "2026-11-24T10:00:00Z"]]},
    {"id": "dddd6666", "day": "2026-12-04", "agent": "https://claude.ai/code/session_SESS", "state": "look", "ended": "2026-12-04T09:30:00Z", "branches": ["claude/programs-watches"]},
    {"id": "cccc3333", "day": "2026-12-03", "agent": "https://claude.ai/code/session_TEST", "state": "ready", "ended": "2026-12-03T22:14:00Z", "branches": []},
    {"id": "bbbb2222", "day": "2026-12-03", "agent": "https://claude.ai/code/session_ALGN", "state": "signoff", "ended": "2026-12-04T08:06:00Z", "branches": ["claude/docs/skills.user-calls"]},
    {"id": "aaaa1111", "day": "2026-12-04", "agent": "https://claude.ai/code/session_CONT", "state": "choice", "ended": "2026-12-04T09:41:00Z", "branches": [],
     "spawned": [["session_WORK", "🌱 Content worker: link resolver", [], "2026-12-04T08:00:00Z"]]},
    {"id": "abab9999", "day": "2026-12-04", "agent": "https://claude.ai/code/session_WORK", "state": "ready", "ended": "2026-12-04T09:50:00Z", "branches": ["claude/link-route"]},
    {"id": "eeee7777", "day": "2026-12-02", "agent": "https://claude.ai/code/session_DISC", "state": "merged", "ended": "2026-12-04T06:00:00Z", "branches": []},
  ],
  companions: {
    "sessions/topics/2026/12/2026-12-04-dddd6666.json": {"format": 7, "day": "2026-12-04", "short_id": "dddd6666", "title": "Sessions standing session", "analyzed_at": "2026-12-04T09:31:00Z", "turn_count": 1, "agenda": [{"topic": "Program watches", "kind": "improve", "turns": [0], "at": "2026-12-04T09:00:00Z", "state": {"glyph": "👁️‍🗨️", "name": "Have a look", "line": "👁️‍🗨️ **Have a look:** The Programs view now reads each program's watches across repositories.", "at": "2026-12-04T09:30:00Z"}, "prs": []}], "topic_status": [], "turns": [{"turn": 0, "at": "2026-12-04T09:00:00Z", "headline": "Watches replace governs", "summary": "", "flags": []}], "prs": {}},
    "sessions/topics/2026/12/2026-12-02-eeee7777.json": {"format": 7, "day": "2026-12-02", "short_id": "eeee7777", "title": "Discovery standing session", "analyzed_at": "2026-12-04T06:01:00Z", "turn_count": 1, "agenda": [{"topic": "Survey corpus", "kind": "improve", "turns": [0], "at": "2026-12-04T05:00:00Z", "state": {"glyph": "🟣", "name": "Merged", "line": "🟣 **Merged:** The survey corpus index landed on main.", "at": "2026-12-04T06:00:00Z"}, "prs": []}], "topic_status": [], "turns": [{"turn": 0, "at": "2026-12-04T05:00:00Z", "headline": "Survey corpus indexed", "summary": "", "flags": []}], "prs": {}},
    "sessions/topics/2026/12/2026-12-04-aaaa1111.json": {"format": 7, "day": "2026-12-04", "short_id": "aaaa1111", "title": "Bottom panel watch tabs", "analyzed_at": "2026-12-04T09:58:00Z", "turn_count": 3, "agenda": [{"topic": "Bottom panel watch tabs", "kind": "improve", "turns": [0, 2], "at": "2026-12-04T09:00:00Z", "state": {"glyph": "⚖", "name": "Choice needed", "line": "⚖️ **Choice needed:** Put the Calls tab before Recent? Recommended: yes, because calls block work.", "at": "2026-12-04T09:41:00Z"}, "prs": []}], "topic_status": [{"topic": "Bottom panel watch tabs", "status": "open", "waits_on": "owner", "waiting": "the tab-order call"}], "turns": [{"turn": 0, "at": "2026-12-04T09:00:00Z", "headline": "FAB panel: Calls and Topics tabs proposed", "summary": "FAB panel: Calls and Topics tabs proposed", "flags": []}, {"turn": 1, "at": "2026-12-04T09:20:00Z", "headline": "Topics tab draws flagged preferences", "summary": "Topics tab draws flagged preferences", "flags": [{"quote": "Keep the panel light; no polling faster than Recent.", "stance": "like", "about": "a light, lazily loaded panel"}]}, {"turn": 2, "at": "2026-12-04T09:40:00Z", "headline": "Tab order filed as a user call", "summary": "Tab order filed as a user call", "flags": [{"quote": "Stat cards are noise here.", "stance": "dislike", "about": "stat cards in the panel"}]}], "prs": {"web-tools#1757": {"turns": [0], "merged": false, "closed": false, "threads": []}}},
    "sessions/topics/2026/12/2026-12-03-bbbb2222.json": {"format": 7, "day": "2026-12-03", "short_id": "bbbb2222", "title": "Glossary rows for panel terms", "analyzed_at": "2026-12-04T09:58:00Z", "turn_count": 2, "agenda": [{"topic": "Glossary rows for panel terms", "kind": "improve", "turns": [0, 1], "at": "2026-12-03T21:00:00Z", "state": {"glyph": "✍", "name": "Sign-off needed", "line": "✍️ **Sign-off needed:** Apply 2 edits to docs/glossary.md?", "at": "2026-12-04T08:06:00Z"}, "prs": []}], "topic_status": [{"topic": "Glossary rows for panel terms", "status": "open", "waits_on": "owner", "waiting": "sign-off on the glossary edits"}], "turns": [{"turn": 0, "at": "2026-12-03T21:00:00Z", "headline": "Glossary: two rows drafted", "summary": "Glossary: two rows drafted", "flags": [{"quote": "Use the standard term, not our shorthand.", "stance": "like", "about": "standard terminology in the glossary"}]}, {"turn": 1, "at": "2026-12-04T08:00:00Z", "headline": "Glossary edits filed for sign-off", "summary": "Glossary edits filed for sign-off", "flags": []}], "prs": {"web-tools#1583": {"turns": [0], "merged": false, "closed": false, "threads": []}}},
    "sessions/topics/2026/12/2026-12-03-cccc3333.json": {"format": 7, "day": "2026-12-03", "short_id": "cccc3333", "title": "Thumbnail refresh", "analyzed_at": "2026-12-04T09:58:00Z", "turn_count": 2, "agenda": [{"topic": "Thumbnail refresh", "kind": "improve", "turns": [0, 1], "at": "2026-12-03T20:00:00Z", "state": {"glyph": "🟢", "name": "Ready to merge", "line": "🟢 **Ready to merge:** web-tools#1790 refreshes 4 thumbnails.", "at": "2026-12-03T22:14:00Z"}, "prs": []}], "topic_status": [{"topic": "Thumbnail refresh", "status": "done"}], "turns": [{"turn": 0, "at": "2026-12-03T20:00:00Z", "headline": "Thumbnails regenerated for changed pages", "summary": "Thumbnails regenerated for changed pages", "flags": []}, {"turn": 1, "at": "2026-12-03T22:10:00Z", "headline": "PR opened and checks green", "summary": "PR opened and checks green", "flags": []}], "prs": {"web-tools#1579": {"turns": [0], "merged": false, "closed": false, "threads": []}}},
  },
};
const ISO = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|\+00:00)/g;
// Every timestamp in a fixture moved by one offset, so the newest is `ago` old.
const shifted = (obj, ago) => {
  const text = JSON.stringify(obj);
  const newest = Math.max(...(text.match(ISO) || []).map(Date.parse));
  const shift = Date.now() - ago - newest;
  return JSON.parse(text.replace(ISO, (s) => new Date(Date.parse(s) + shift).toISOString().replace(/\.\d+Z$/, 'Z')));
};
const raw = (route, body) => {
  const wantsRaw = /vnd\.github\.raw/.test(route.request().headers().accept || '');
  route.fulfill(wantsRaw
    ? { status: 200, contentType: 'application/vnd.github.raw; charset=utf-8', body }
    : { status: 200, contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({ sha: 'fixture', size: body.length, encoding: 'base64', content: Buffer.from(body).toString('base64') }) });
};

export default async (page) => {
  const tab = process.env.WATCH_TAB || 'calls';
  const w = shifted(FIXTURE, 5 * 60e3);
  const blobs = {};
  const tree = [];
  for (const c of w.calls) { blobs['call-' + c.id] = JSON.stringify(c); tree.push({ path: c.id + '.json', type: 'blob', sha: 'call-' + c.id }); }
  for (const [id, text] of Object.entries(w.answers)) { blobs['ans-' + id] = text; tree.push({ path: id + '.answers.jsonl', type: 'blob', sha: 'ans-' + id }); }

  const P = 'api\\.github\\.com\\/repos\\/mehrlander\\/web-tools-private\\/';
  await page.route(new RegExp(P + 'git\\/trees\\/main(:|%3A)user-calls'), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sha: 'tree', tree }) }));
  await page.route(new RegExp(P + 'git\\/blobs\\/([^?]+)'), (r) => {
    const sha = decodeURIComponent(/git\/blobs\/([^?]+)/.exec(r.request().url())[1]);
    const text = blobs[sha];
    if (text == null) return r.fulfill({ status: 404, body: '{}' });
    r.fulfill({ status: 200, contentType: 'application/vnd.github.raw', body: text });
  });
  await page.route(new RegExp(P + 'commits\\?'), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(w.commits) }));
  await page.route(new RegExp(P + 'commits\\/([0-9a-z]+)($|\\?)'), (r) => {
    const sha = /commits\/([0-9a-z]+)/.exec(r.request().url())[1];
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sha, files: w.commitFiles[sha] || [] }) });
  });
  await page.route(new RegExp(P + 'contents\\/(sessions\\/topics\\/[^?]+)'), (r) => {
    const p = decodeURIComponent(/contents\/(sessions\/topics\/[^?]+)/.exec(r.request().url())[1]);
    const doc = w.companions[p];
    if (!doc) return r.fulfill({ status: 404, body: '{}' });
    raw(r, JSON.stringify(doc));
  });
  // Recent's own reads, as fab-recent.mjs answers them.
  const index = JSON.stringify({ generatedAt: new Date().toISOString(), rows: w.sessions });
  await page.route(new RegExp(P + 'contents\\/state\\/sessions\\.json'), (r) => raw(r, index));
  const activity = shifted(fx('recent-activity.json'), 25 * 60e3);
  const files = fx('recent-pull-files.json');
  await page.route(new RegExp(P + 'contents\\/state\\/activity\\.json'), (r) => raw(r, JSON.stringify(activity)));
  await page.route(/api\.github\.com\/repos\/([^/]+\/[^/]+)\/pulls\/(\d+)\/files/, (r) => {
    const [, repo, n] = /repos\/([^/]+\/[^/]+)\/pulls\/(\d+)\/files/.exec(r.request().url());
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(files[repo + '#' + n] || []) });
  });

  await page.waitForFunction(() => document.querySelector('[x-data^="fab("]') && window.Alpine, null, { timeout: 15000 });
  await page.evaluate(([t, follow, dock, pct]) => {
    try { localStorage.setItem('ghToken', 'FIXTURE'); } catch (e) {}
    const d = window.Alpine.$data(document.querySelector('[x-data^="fab("]'));
    if (follow) d.recentFollow = follow;
    if (dock) d.loadFront(); else d.openBottom(t);
    if (pct) d.bottomPct = pct;
  }, [tab, process.env.WATCH_FOLLOW || '', !!process.env.WATCH_DOCK, +process.env.WATCH_PCT || 0]);
  await page.waitForFunction((t) => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="fab("]'));
    if (t === 'calls') return d.callsAt || d.callsError;
    if (t === 'topics') return d.topicsAt || d.topicsError;
    if (t === 'front') return (d.callsAt || d.callsError) && (d.topicsAt || d.topicsError) && (d.recentAt || d.recentError) && (d.standingAt || d.standingError);
    return (d.recentAt && Object.keys(d.topicStatus).length) || d.recentError;
  }, tab, { timeout: 15000 });
  const state = await page.evaluate(() => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="fab("]'));
    return { callsError: d.callsError, calls: d.callRows.map(r => r.id),
             topicsError: d.topicsError, sessions: d.topicSessions.map(s => s.short), flags: d.topicFlags.length,
             status: d.topicStatus, recentError: d.recentError,
             recent: d.recentCards.map(c => c.number + ' ' + c.files.map(f => d.recentLabel(f)).join(',')),
             standingError: d.standingError, standing: d.frontStanding.map(p => p.name + ' ' + p.ask + ' ' + p.prs.length) };
  });
  console.log('watch-state: ' + JSON.stringify(state));
  await page.waitForTimeout(400);
};
