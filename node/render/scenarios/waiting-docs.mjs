// waiting-docs: the Waiting view's Docs tab (alpineComponents/docs-held.js
// mounted by waiting.js), with a placeholder token set in the page so the
// shell's identity check never runs. Every read is answered from the
// web-tools-private checkout beside this one, the activity cache included,
// which the pane reads itself here.
export default async (page) => {
  await page.evaluate(() => { window.TOKEN = 'local-preview'; window.__shell.goWaiting('', 'docs'); });
  await page.waitForSelector('[data-waiting-docs] [data-docs-row]', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(3000);
};
