// A page holding the Map over the shared fake GitHub, for a test of one tab.
//
//   const { window, gh, notes, refused, open } = await mapPage();
//   const m = await open('zoning', { files: { 'me/repo:a.csv': 'x', 'b.json': 500 }, token: true });
//   m.part   the tab's own component, null where the frame mounts one it does not own
//   m.frame  the Map around it
//   m.sees() what a reader can see        m.done() takes it down
//
// `open` starts from the committed files every tab reads (SHARED) and the ones
// it is given. A section of the Context view opens with host 'docs', any other
// tab with host ''. `notes` holds what window.__note was told since the last
// open. A kit loads as a page's loader runs it, unless its path is in `refused`.
// `shown` holds the elements scrolled into view.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fakeLayout, makeWindow, mount, readerSees, repoRoot, runLib, startAlpine, until, forgetFiles, STATE_FILES } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { MAP_FILES } from './map-source.mjs';

export const HUB = 'mehrlander/web-tools', REGISTRY = 'mehrlander/web-tools-private';
export const committed = (...paths) => Object.fromEntries(paths.map((p) => [HUB + ':' + p, readFileSync(path.join(repoRoot, p), 'utf8')]));
const SHARED = committed('docs/registries.csv', 'docs/properties.csv', 'docs/vocabularies.csv', 'docs/text-fields.csv', 'docs/map-tabs.csv', 'docs/portable.csv', '.web-tools.json');

export async function mapPage({ answers = {} } = {}) {
  const made = makeWindow(), { window } = made;
  const notes = [], refused = new Set();
  window.__note = (e, o) => notes.push(o.why);
  const gh = fakeGH({ files: {}, answers });
  window.GH = gh.GH;
  window.gh = { load: async (p) => { if (refused.has(p)) throw Object.assign(new Error('refused'), { status: 500 }); runLib(window, 'lib/' + p); } };
  const { shown } = fakeLayout(window, { width: 900 });
  const Alpine = await startAlpine(window, ['lib/kits/csv.js', 'lib/vanilla-bundle.js', ...STATE_FILES, 'lib/kits/work-declarations.js', 'lib/kits/source-peek.js', 'lib/kits/panel-tip.js', ...MAP_FILES]);

  const open = async (tab, { host = 'docs', files = {}, token = false, app = {} } = {}) => {
    notes.length = 0;
    forgetFiles(window);
    for (const k of Object.keys(gh.files)) delete gh.files[k];
    Object.assign(gh.files, SHARED, files);
    window.TOKEN = token ? 'gh_test' : '';
    window.__app = Alpine.reactive({ mapTab: tab, docsTab: tab, mapCtx: {}, mapAsked: null, _authState: token ? 'auth' : 'public', REGISTRY_REPO: REGISTRY,
      hasToken: () => token, goMapTab() {}, goDocs() {}, setMapCtx(s) { this.mapCtx = { ...this.mapCtx, ...s }; }, ...app });
    const m = await mount(window, `<div data-pane="map"><div x-data="map(${host ? `{ host: '${host}' }` : ''})"></div></div>`);
    const frame = Alpine.$data(m.el.firstElementChild);
    const mounted = await until(() => { const p = m.el.querySelector('[data-map-part]'); return p ? p._x_dataStack && p : !frame.partWait && m.el; }, 'the ' + tab + ' tab');
    return { ...m, frame, part: mounted === m.el ? null : Alpine.$data(mounted), sees: () => readerSees(m.el) };
  };
  return { ...made, Alpine, gh, notes, refused, shown, open };
}
