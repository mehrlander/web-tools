// node/private-root.mjs: where the web-tools-private checkout is, for the tests
// that read records living there (the tracker's tasks, inquiries and
// assessments since they moved out of the hub).
//
// Two places only: WEB_TOOLS_PRIVATE_DIR when set, else the plain sibling
// ../web-tools-private. CI checks out the hub alone, so neither exists there;
// a test that needs the records skips with privateSkip as its reason rather
// than passing over zero files, so the report says what went unchecked. A
// checkout behind its own origin/main is treated as absent, and the reason
// says so (node/sibling-checkout.mjs).
import { existsSync } from 'node:fs';
import path from 'node:path';
import { sibling } from './sibling-checkout.mjs';

const found = sibling('web-tools-private');

export const privateRoot = found.root;

// The directory `rel` names inside the private checkout, or '' when either is absent.
export const privateDir = (rel) => (privateRoot && existsSync(path.join(privateRoot, rel)) ? path.join(privateRoot, rel) : '');

export const privateSkip = (rel) => found.present && found.skip
  ? `${found.skip}; its ${rel} goes unchecked`
  : `no ${rel} in a web-tools-private checkout (set WEB_TOOLS_PRIVATE_DIR or clone it beside web-tools)`;
