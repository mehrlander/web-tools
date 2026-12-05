// node/private-root.mjs: where the web-tools-private checkout is, for the tests
// that read records living there (the tracker's tasks, inquiries and
// assessments since they moved out of the hub).
//
// Two places only: WEB_TOOLS_PRIVATE_DIR when set, else the plain sibling
// ../web-tools-private. CI checks out the hub alone, so neither exists there;
// a test that needs the records skips with PRIVATE_SKIP as its reason rather
// than passing over zero files, so the report says what went unchecked.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from './repo-root.mjs';

export const privateRoot = [process.env.WEB_TOOLS_PRIVATE_DIR, path.join(path.dirname(repoRoot), 'web-tools-private')]
  .filter(Boolean).find((d) => existsSync(d)) || '';

// The directory `rel` names inside the private checkout, or '' when either is absent.
export const privateDir = (rel) => (privateRoot && existsSync(path.join(privateRoot, rel)) ? path.join(privateRoot, rel) : '');

export const privateSkip = (rel) => `no ${rel} in a web-tools-private checkout (set WEB_TOOLS_PRIVATE_DIR or clone it beside web-tools)`;
