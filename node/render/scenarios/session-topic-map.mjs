// Shoot the Sessions view's Topics map (the Gemini tab, By topic) from real data.
//
// The pane is token-gated and the sandbox has no token, so this mounts the
// data as session-topics.mjs does: the registry's state/sessions.json and the
// background branch's state/session-topics.json, joined through the pane's own
// joinSessionTopics, so what is shot is the code path a reader gets.
//
//   npm run shot -- app/index.html --query "view=sessions&tab=gemini&order=topic" \
//     --script node/render/scenarios/session-topic-map.mjs --width 1400 --height 1000
//
// REGISTRY=<dir> names the web-tools-private checkout (default: beside this
// one). TOPICS=<path> reads the rollup from that file, since it lives on the
// background branch. AREA=<name> picks an area or a draft sub-area, KIND=<key>
// a kind, MODE=<topics|threads|names|inquiries> the list on the right.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openEstateParts } from '../estate-parts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const registry = process.env.REGISTRY
  ? path.resolve(process.env.REGISTRY)
  : path.resolve(here, '..', '..', '..', '..', 'web-tools-private');
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));

export default async (page) => {
  const cache = read(path.join(registry, 'state/sessions.json'));
  const topics = read(process.env.TOPICS ? path.resolve(process.env.TOPICS) : path.join(registry, 'state/session-topics.json'));
  await openEstateParts(page, 'gemini');
  await page.evaluate(({ cache, topics, area, kind, mode }) => {
    const st = window.Alpine.$data(document.querySelector('[x-data^="estate"]'));
    st.authed = true;
    st.loading = false;
    st.sessionsLoading = false;
    st.sessionScope = 'all';
    st.takeSessions(cache);
    st.sessionTopicsDoc = topics;
    st.sessionRows_ = st.joinSessionTopics(st.sessionRows_);
    st.setSessionTab('gemini'); st.setGeminiOrder('topic');
    if (area) st.topicWebArea = area;
    if (kind) st.topicWebKind = kind;
    if (mode) st.topicWebMode = mode;
  }, { cache, topics, area: process.env.AREA || '', kind: process.env.KIND || '', mode: process.env.MODE || '' });
  await page.waitForTimeout(1500);
};
