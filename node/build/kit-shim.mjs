// Run a browser-shaped gh.load kit (IIFE that sets window.<name>) inside Node, so
// tools can reuse the exact same code the pages load. The kit references a global
// `window`; we hand it a minimal object and return whatever it attached.
//
// Only safe for kits whose used surface is Node-available (JSON, TextEncoder,
// encodeURIComponent, btoa…). build.js's emit/bake qualify; its collectCache
// (which touches gh + __loadedScripts) is browser-only and simply isn't called here.

import { readFileSync } from 'node:fs';
import path from 'node:path';

// Several files share one window, for a file that calls another: name the one it calls first.
export function loadKit(repoRoot, ...relPaths) {
  const window = {};
  // The kit is an IIFE; `window` resolves to this parameter inside it.
  for (const relPath of relPaths) new Function('window', readFileSync(path.join(repoRoot, relPath), 'utf8'))(window);
  return window;
}
