// Live GitHub API reads for a headless render, through the sandbox's agent
// proxy, which supplies the credentials. Used by screenshot.mjs when
// SHOT_LIVE_API=proxy, for the api.github.com reads no rule in cdn.mjs answers,
// by route-audit.mjs, which sets that variable itself, and by
// walkthrough-run.mjs, which renders the published site and always reads live.
//
// Why: Chromium in a render reaches the network directly and carries no usable
// token, so a private read fails, and a 401 or 403 sends the app to its token
// view. Node can reach the same API through the agent proxy (HTTPS_PROXY), with
// TLS checked against the proxy's CA bundle (/root/.ccr/ca-bundle.crt), and the
// proxy adds the session's credentials. The page's own Authorization header is
// dropped, so a fixture token set in localStorage never reaches GitHub.
//
// Reads only: GET, HEAD, and a POST to /graphql whose body is a query, not a
// mutation. Anything else is answered 409 locally and never leaves the sandbox:
// not 403, which the app reads as a bad token and answers with its token view.

import { proxyDispatcher } from './live-budget.mjs';
import { reclassify, noteRate } from './api-tally.mjs';

const DROP = new Set(['authorization', 'host', 'cookie', 'origin', 'referer', 'content-length']);

export function isLiveRead(method, url, body) {
  const u = new URL(url);
  if (u.hostname !== 'api.github.com') return false;
  if (method === 'GET' || method === 'HEAD') return true;
  if (method !== 'POST' || u.pathname !== '/graphql') return false;
  try { return !/^\s*mutation\b/.test(String(JSON.parse(body || '{}').query || '')); } catch { return false; }
}

// Returns { status, headers, body } for route.fulfill. `guard` is a
// live-budget.mjs budgetGuard: once it trips, reads are answered 404 here and
// never leave, as a refused read is, so the run finishes on what it has.
// Each call moves its request in the API tally from live-anon, where
// resolveCdn counted it, to live-proxy or blocked (api-tally.mjs).
export async function liveFetch(method, url, headers, body, guard = null) {
  if (!isLiveRead(method, url, body)) {
    reclassify(url, 'blocked');
    return { status: 409, headers: { 'content-type': 'application/json' },
             body: JSON.stringify({ message: 'Refused by live-proxy.mjs: reads only' }) };
  }
  if (guard?.tripped) {
    reclassify(url, 'blocked');
    return { status: 404, budget: true, headers: { 'content-type': 'application/json' },
             body: JSON.stringify({ message: 'Not Found (live-proxy: below the live-read floor)' }) };
  }
  const h = {};
  for (const [k, v] of Object.entries(headers || {})) if (!DROP.has(k.toLowerCase())) h[k] = v;
  const res = await fetch(url, { method, headers: h, body: method === 'POST' ? body : undefined, dispatcher: proxyDispatcher() });
  reclassify(url, 'live-proxy');
  noteRate(res.headers);
  guard?.note(res.headers);
  // The proxy's credential covers only the session's repositories, so a read
  // of another repository or of /user/repos comes back 401 or 403. Passed on,
  // that sends the app to its token view, which a drift check would report as
  // a move. Answer it 404, as cdn.mjs answers a refused read: missing data, not a
  // failed sign-in. The caller logs the original status.
  if (res.status === 401 || res.status === 403) {
    return { status: 404, refused: res.status, headers: { 'content-type': 'application/json' },
             body: JSON.stringify({ message: `Not Found (live-proxy: GitHub answered ${res.status})` }) };
  }
  const out = {};
  res.headers.forEach((v, k) => { if (!/^(content-encoding|content-length|transfer-encoding)$/i.test(k)) out[k] = v; });
  return { status: res.status, headers: out, body: Buffer.from(await res.arrayBuffer()) };
}
