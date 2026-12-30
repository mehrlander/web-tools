// Drive the fab's Render tab to its Page changes list for a pixel check. The
// list reads GitHub with a token, which the sandbox has neither of, so it is
// seeded: the four merged pull requests that changed pages/walkthrough.html,
// as main had them on 2026-12-04, with each guide's sentence. None of their
// guides names a stored walkthrough yet, so the newest carries a made-up
// look id to show the walkthrough icon.
//
//   npm run shot -- pages/walkthrough.html --script node/render/scenarios/fab-page-changes.mjs
import { fabParts } from '../fab-parts.mjs';

const ROWS = [
  [1472, 'drag-splitter: one name, an Alpine component, and the open list-detail form', 'Gives the draggable line between two areas one name, drag-splitter, adds an Alpine dragSplitter component over the engine kit, and opens Linked Swiper\'s list-detail form.', '3w ago', 'seeded-look'],
  [1377, 'Drop text-balance, text-pretty and the title-tip underline', 'Removes the text-balance and text-pretty classes from web-tools\' authored source, and the dotted underline the title-tip kit drew.', '1mo ago'],
  [1230, 'Balanced lines leave the house style; eight follow-ups from a tend pass, built and tested', 'Takes balanced lines out of the house style and lands eight small fixes that merged pull requests, a snag and a tend pass left.', '1mo ago'],
  [1047, 'Documentation cleanup: true, then short, with a walkthrough page', 'Makes web-tools\' living documentation true and then cuts it to what a reader acts on, and adds pages/walkthrough.html.', '2mo ago'],
];

export default async (page) => {
  await page.waitForFunction(() => window.Alpine && document.querySelector('[x-data^="fab"]'), null, { timeout: 15000 });
  await fabParts(page);
  await page.evaluate((rows) => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="fab"]'));
    // Loopback serving gives the fab no repo or path; name the page's own.
    d.repo = 'mehrlander/web-tools';
    d.path = 'pages/walkthrough.html';
    d.open = true;
    d.activeTab = 'render';
    // Hold off the live read, which would clear the seed for want of a token.
    d._changesFor = d.repo + '|' + d.path + '||';
    d.pageChangesNote = '';
    d.pageChanges = rows.map(([number, title, sentence, ago, look], i) => {
      const sha = (i + 1).toString(16).padStart(12, 'a');
      return { number, title, sentence, ago, sha, ref: 'main@' + sha, walk: look ? '#look=' + look : '' };
    });
  }, ROWS);
  await page.waitForTimeout(1500);
  // A path change resets the list (and the tab may refresh it), so seed again.
  await page.evaluate((rows) => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="fab"]'));
    d._changesFor = d.repo + '|' + d.path + '||'; d.pageChangesNote = ''; d.pageChangesBusy = false;
    d.pageChanges = rows.map(([number, title, sentence, ago, look], i) => {
      const sha = (i + 1).toString(16).padStart(12, 'a');
      return { number, title, sentence, ago, sha, ref: 'main@' + sha, walk: look ? '#look=' + look : '' };
    });
  }, ROWS);
  await page.waitForTimeout(800);
};
