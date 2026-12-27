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

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { tick, repoRoot, runLib, STATE_FILES } from './bootstrap.mjs';
import { loadMap, mapScope } from './map-source.mjs';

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
  // Every other registry is the committed file, read from the working tree by
  // the path the view asks for. A path the tree does not hold is a 404.
  const read = p => readFileSync(path.join(repoRoot, p), 'utf8');
  const [explainCsv, aimsJson, aimsGoalsCsv, aimsInitiativesCsv, aimsReadingCsv, surfDoc, mapTabsCsv] = [
    'data/checks-reading/explanations.csv', 'docs/aims.json', 'docs/aims-goals.csv', 'docs/aims-initiatives.csv',
    'docs/aims-reading.csv', 'docs/CONVERSATION.md', 'docs/map-tabs.csv'].map(read);
  const automationFiles = Object.fromEntries(['docs/harness.csv', 'docs/commit-rules.csv', 'docs/hook-events.csv'].map(p => [p, read(p)]));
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
      if (p === 'docs/portable.csv') return { text: toCsv(manifest.items) };
      if (p === 'state/sessions.json') return { text: JSON.stringify(sessions) };
      if (p === 'state/doc-reads.json' && fixture.docReads) return { text: JSON.stringify(fixture.docReads) };
      if (existsSync(path.join(repoRoot, p))) return { text: read(p) };
      throw Object.assign(new Error('404'), { status: 404 });
    }
    // The tree a document's links are checked against.
    async req(p) {
      if (p.startsWith('git/trees/')) return { tree: execFileSync('git', ['ls-files', '-z'], { cwd: repoRoot, encoding: 'utf8' }).split('\0').filter(Boolean).map(path => ({ path, type: 'blob' })) };
      throw Object.assign(new Error('404'), { status: 404 });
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
  // Standing equipment after repo-address, as in gh-boot.
  new window.Function(readFileSync(path.join(repoRoot, 'lib/kits/link-route.js'), 'utf8'))();
  for (const kit of ['work-declarations', 'doc-kinds', 'source-peek', 'guide-render', 'md-doc'])
    new window.Function(readFileSync(path.join(repoRoot, 'lib/kits', kit + '.js'), 'utf8'))();
  for (const file of STATE_FILES) runLib(window, file);   // the sessions cache is read through these
  loadMap(window);
  Alpine.start();
  await tick(3);
  const el = window.document.getElementById('map');
  return Object.assign(fixture, { el, data: el && await mapScope(el, Alpine, tick), asked, sessions, manifest, automationFiles, explainCsv, aimsJson, aimsGoalsCsv, aimsInitiativesCsv, aimsReadingCsv, surfDoc, mapTabsCsv });
}
