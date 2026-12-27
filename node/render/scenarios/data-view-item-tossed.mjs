// The legacy tossed page address now reaches the same direct DataViewHost.
// node node/render/screenshot.mjs pages/toss-render.html
//   --hash "gh=mehrlander/web-tools:pages/data-view.html#item=README.md"
//   --script node/render/scenarios/data-view-item-tossed.mjs
// Run the full read/write checks through this entry as well as the redirect.
//
// test:browser: pages/toss-render.html --hash gh=mehrlander/web-tools:pages/data-view.html#item=README.md
import { exerciseItems } from './data-view-item.mjs';

export default async function (page) { await exerciseItems(page, 'legacy tossed Data View address'); }
