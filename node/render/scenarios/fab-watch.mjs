// The FAB bottom panel's Calls and Topics tabs, and the closing-state line on
// Recent's cards, populated from fixtures, with no token.
//
//   npm run shot -- app/index.html --script node/render/scenarios/fab-watch.mjs
//   WATCH_TAB=topics npm run shot -- app/index.html --script node/render/scenarios/fab-watch.mjs --width 390 --touch
//
// WATCH_TAB is calls (the default), topics or recent. Every GitHub read the
// three tabs make is answered by page.route, so the component's own GH chain
// runs unmodified: the user-calls tree and its blobs, the background branch's
// commit list under sessions/topics, one "+N more" commit's file list, and
// each companion, all from fixtures/watch-feed.json (invented calls and
// sessions in the real shapes), plus Recent's two reads from the fab-recent
// fixtures. Times are shifted so the newest is five minutes old. The token is a
// placeholder the routes never check. Prints `watch-state: {...}`.
import { readFileSync } from 'node:fs';

const fx = (f) => JSON.parse(readFileSync(new URL('../fixtures/' + f, import.meta.url), 'utf8'));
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
  const w = shifted(fx('watch-feed.json'), 5 * 60e3);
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
  const activity = shifted(fx('recent-activity.json'), 25 * 60e3);
  const files = fx('recent-pull-files.json');
  await page.route(new RegExp(P + 'contents\\/state\\/activity\\.json'), (r) => raw(r, JSON.stringify(activity)));
  await page.route(/api\.github\.com\/repos\/([^/]+\/[^/]+)\/pulls\/(\d+)\/files/, (r) => {
    const [, repo, n] = /repos\/([^/]+\/[^/]+)\/pulls\/(\d+)\/files/.exec(r.request().url());
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(files[repo + '#' + n] || []) });
  });

  await page.waitForFunction(() => document.querySelector('[x-data^="fab("]') && window.Alpine, null, { timeout: 15000 });
  await page.evaluate((t) => {
    try { localStorage.setItem('ghToken', 'FIXTURE'); } catch (e) {}
    window.Alpine.$data(document.querySelector('[x-data^="fab("]')).openBottom(t);
  }, tab);
  await page.waitForFunction((t) => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="fab("]'));
    if (t === 'calls') return d.callsAt || d.callsError;
    if (t === 'topics') return d.topicsAt || d.topicsError;
    return (d.recentAt && Object.keys(d.topicStatus).length) || d.recentError;
  }, tab, { timeout: 15000 });
  const state = await page.evaluate(() => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="fab("]'));
    return { callsError: d.callsError, calls: d.callRows.map(r => r.id),
             topicsError: d.topicsError, sessions: d.topicSessions.map(s => s.short), flags: d.topicFlags.length,
             status: d.topicStatus, recentError: d.recentError };
  });
  console.log('watch-state: ' + JSON.stringify(state));
  await page.waitForTimeout(400);
};
