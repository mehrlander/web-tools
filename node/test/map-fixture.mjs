// The Map view's test fixture, shared by map-view.test.mjs and
// map-context.test.mjs: a stubbed GH that serves the committed registries by
// path, the kits the Map reads, and lib/alpineComponents/map.js, then Alpine
// started over the window. Each test file still makes its own window, so the
// two run as separate processes and the suite can run them at once; the split
// exists because one file holding both took about a minute on CI.
//
// mountMap(window, Alpine) returns the fixture: `el` and `data` are the page's
// #map component (null where the page has none), `asked` records every GH read,
// and setting `docReads` serves state/doc-reads.json from then on.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { tick, repoRoot } from './bootstrap.mjs';

export async function mountMap(window, Alpine) {
  // The stub serves CSV for the CSV-backed registries, so it has to emit some.
  const toCsv = (rows) => {
    const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
    const cell = v => /[",\n]/.test(v ?? '') ? '"' + String(v).replace(/"/g, '""') + '"' : (v ?? '');
    return [cols.join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\n') + '\n';
  };

  // A CSV fixture since 2026-08-16, because that is what the tab now parses. The
  // hub and plugin keys went with the format: a CSV holds rows, and both were
  // copies of .claude-plugin/marketplace.json anyway.
  const manifest = {
    items: [
      { kind: 'skill', command: '/portable:in-flight', path: 'skills/in-flight/SKILL.md', title: 'in-flight', role: 'the claims', use: 'plugin' },
      { kind: 'doc', path: 'docs/CONVENTIONS.md', title: 'Working conventions', role: 'the conventions', use: 'live' },
      { kind: 'script', path: 'python/sunset-scan.py', title: 'sunset-scan.py', role: 'sunset markers', use: 'on-demand' },
    ],
  };
  // The Showing and Docs tabs read the real docs/routes.json and docs/docs.csv,
  // so the stub serves by path: the set gets the fixture above, the other two
  // tabs get the committed manifests (routes-manifest.test.mjs and
  // docs-registry.test.mjs are what hold those files to their own shapes).
  const routesJson = readFileSync(path.join(repoRoot, 'docs', 'routes.json'), 'utf8');
  // The Showing tab assembles one object from four files, so all four are
  // served; a stub that answered only routes.json would leave the tables empty
  // and every row assertion below would pass on nothing.
  const routesModesCsv = readFileSync(path.join(repoRoot, 'docs', 'routes-modes.csv'), 'utf8');
  const routesRoutesCsv = readFileSync(path.join(repoRoot, 'docs', 'routes-routes.csv'), 'utf8');
  const routesKindsCsv = readFileSync(path.join(repoRoot, 'docs', 'routes-kinds.csv'), 'utf8');
  const mechanismsCsv = readFileSync(path.join(repoRoot, 'docs', 'showing-mechanisms.csv'), 'utf8');
  const routesPasteCsv = readFileSync(path.join(repoRoot, 'docs', 'routes-paste.csv'), 'utf8');
  const fabSignalsCsv = readFileSync(path.join(repoRoot, 'docs', 'fab-signals.csv'), 'utf8');
  const docsCsv = readFileSync(path.join(repoRoot, 'docs', 'docs.csv'), 'utf8');
  const aimsJson = readFileSync(path.join(repoRoot, 'docs', 'aims.json'), 'utf8');
  const aimsGoalsCsv = readFileSync(path.join(repoRoot, 'docs', 'aims-goals.csv'), 'utf8');
  const aimsInitiativesCsv = readFileSync(path.join(repoRoot, 'docs', 'aims-initiatives.csv'), 'utf8');
  const aimsReadingCsv = readFileSync(path.join(repoRoot, 'docs', 'aims-reading.csv'), 'utf8');
  const surfDoc = readFileSync(path.join(repoRoot, 'docs', 'CONVERSATION.md'), 'utf8');
  // The Overview and every Sources panel read the real sentences.
  const mapTabsCsv = readFileSync(path.join(repoRoot, 'docs', 'map-tabs.csv'), 'utf8');
  const propsRegCsv = readFileSync(path.join(repoRoot, 'docs', 'registries.csv'), 'utf8');
  const propsDeclCsv = readFileSync(path.join(repoRoot, 'docs', 'properties.csv'), 'utf8');
  const propsVocabCsv = readFileSync(path.join(repoRoot, 'docs', 'vocabularies.csv'), 'utf8');
  const skillsCsv = readFileSync(path.join(repoRoot, 'skills', 'manifest.csv'), 'utf8');
  const textFieldsCsv = readFileSync(path.join(repoRoot, 'docs', 'text-fields.csv'), 'utf8');
  const testsCsv = readFileSync(path.join(repoRoot, 'docs', 'tests.csv'), 'utf8');
  const testsAuthoredCsv = readFileSync(path.join(repoRoot, 'docs', 'tests-authored.csv'), 'utf8');
  const kitsCsv = readFileSync(path.join(repoRoot, 'docs', 'kits.csv'), 'utf8');
  const ctxCsv = readFileSync(path.join(repoRoot, 'docs', 'context-sources.csv'), 'utf8');
  const ctxTopicsCsv = readFileSync(path.join(repoRoot, 'docs', 'context-topics.csv'), 'utf8');
  const ctxLinksCsv = readFileSync(path.join(repoRoot, 'docs', 'context-links.csv'), 'utf8');
  const ctxHooksJson = readFileSync(path.join(repoRoot, 'skills', 'hooks', 'hooks.json'), 'utf8');
  const explainCsv = readFileSync(path.join(repoRoot, 'data', 'checks-reading', 'explanations.csv'), 'utf8');
  // The Events view's three files, read from the working tree like the rest.
  const automationFiles = Object.fromEntries(['docs/harness.csv', 'docs/commit-rules.csv', 'docs/hook-events.csv']
    .map(p => [p, readFileSync(path.join(repoRoot, p), 'utf8')]));
  // The private registry's sessions cache, trimmed to the rollup the Docs tab
  // reads. Paths are repo-qualified there and hub-relative in the registry, which
  // is the join the readership column has to get right.
  const sessions = {
    generatedAt: '2026-08-06T12:00:00Z',
    count: 42,
    docAttention: [
      { path: 'web-tools/docs/APP.md', sessions: 9, count: 31, last: '2026-08-05T20:00:00Z' },
      { path: 'home/docs/elsewhere.md', sessions: 7, count: 7, last: '2026-08-04T20:00:00Z' },
    ],
  };
  // The read counts the Growth chart draws (python/doc-reads.py), served only
  // once a test sets them, so the cache-only cases above run as they did.
  const fixture = { docReads: null };
  const asked = [];
  window.TOKEN = 'ignored-in-test';
  window.GH = class {
    constructor(opts) { this.opts = opts; }
    async get(p) {
      asked.push({ ref: this.opts.ref, path: p });
      if (p === 'docs/routes.json') return { text: routesJson };
      if (p === 'docs/routes-modes.csv') return { text: routesModesCsv };
      if (p === 'docs/routes-routes.csv') return { text: routesRoutesCsv };
      if (p === 'docs/routes-kinds.csv') return { text: routesKindsCsv };
      if (p === 'docs/showing-mechanisms.csv') return { text: mechanismsCsv };
      if (p === 'docs/routes-paste.csv') return { text: routesPasteCsv };
      if (p === 'docs/fab-signals.csv') return { text: fabSignalsCsv };
      if (p === 'docs/favicons/fab/frisbee.svg') return { text: '<svg fill="currentColor"></svg>' };
      if (p === 'docs/docs.csv') return { text: docsCsv };
      if (p === 'docs/aims.json') return { text: aimsJson };
      if (p === 'docs/aims-goals.csv') return { text: aimsGoalsCsv };
      if (p === 'docs/aims-initiatives.csv') return { text: aimsInitiativesCsv };
      if (p === 'docs/aims-reading.csv') return { text: aimsReadingCsv };
      if (p === 'docs/CONVERSATION.md') return { text: surfDoc };
      if (p === 'docs/map-tabs.csv') return { text: mapTabsCsv };
      if (p === 'docs/registries.csv') return { text: propsRegCsv };
      if (p === 'docs/properties.csv') return { text: propsDeclCsv };
      if (p === 'docs/vocabularies.csv') return { text: propsVocabCsv };
      if (p === 'skills/manifest.csv') return { text: skillsCsv };
      if (p === 'skills/peeves/peeves.csv') return { text: readFileSync(path.join(repoRoot, p), 'utf8') };
      if (p === 'docs/text-fields.csv') return { text: textFieldsCsv };
      if (p === 'docs/tests.csv') return { text: testsCsv };
      if (p === 'docs/tests-authored.csv') return { text: testsAuthoredCsv };
      if (p === 'docs/kits.csv') return { text: kitsCsv };
      if (p === 'docs/context-sources.csv') return { text: ctxCsv };
      if (p === 'docs/context-topics.csv') return { text: ctxTopicsCsv };
      if (p === 'docs/context-links.csv') return { text: ctxLinksCsv };
      if (p === 'skills/hooks/hooks.json') return { text: ctxHooksJson };
      if (Object.hasOwn(automationFiles, p)) return { text: automationFiles[p] };
      if (p === 'data/checks-reading/explanations.csv') return { text: explainCsv };
      if (p === 'state/sessions.json') return { text: JSON.stringify(sessions) };
      if (p === 'state/doc-reads.json') {
        if (fixture.docReads) return { text: JSON.stringify(fixture.docReads) };
        throw Object.assign(new Error('404'), { status: 404 });
      }
      return { text: toCsv(manifest.items) };
    }
  };
  // No window.__app in the test, so hasToken() is falsy and the token-gated
  // adoption probe never runs; only the public set half loads.

  // The Registries tab reads three CSVs, so the kit that parses them has to be in
  // the window the same way the pre-build puts it there.
  new window.Function(readFileSync(path.join(repoRoot, 'lib/kits/csv.js'), 'utf8'))();
  // The ambient bundle, in the same position gh-boot's BOOT manifest gives it
  // (first): the doc deck's rendition escapes through window.esc.
  new window.Function(readFileSync(path.join(repoRoot, 'lib/vanilla-bundle.js'), 'utf8'))();
  new window.Function(readFileSync(path.join(repoRoot, 'lib/kits/repo-address.js'), 'utf8'))();
  // Standing equipment after repo-address, as in gh-boot: setOwner reads its
  // placement rule (LinkRoute.place).
  new window.Function(readFileSync(path.join(repoRoot, 'lib/kits/link-route.js'), 'utf8'))();
  new window.Function(readFileSync(path.join(repoRoot, 'lib/kits/work-declarations.js'), 'utf8'))();
  new window.Function(readFileSync(path.join(repoRoot, 'lib/alpineComponents/map.js'), 'utf8'))();
  Alpine.start();
  await tick(3);
  const el = window.document.getElementById('map');
  return Object.assign(fixture, { el, data: el && Alpine.$data(el), asked, sessions, manifest, automationFiles, explainCsv, aimsJson, aimsGoalsCsv, aimsInitiativesCsv, aimsReadingCsv, surfDoc, mapTabsCsv });
}
