// inquiries-item: the Inquiries view with one record selected, its card the
// record's inquiry page (inquiry-brief.js). A placeholder token is set in the
// page, so the shell's identity check never runs; every read is answered from
// the web-tools-private checkout beside this one. ITEM in the environment
// names the record (default inquiry-page-pqfs2g); PANE=record taps the card's
// pencil, which opens its Record tab, and PANE=deck opens the takeover.
export default async (page) => {
  const item = process.env.ITEM || 'inquiry-page-pqfs2g';
  await page.evaluate((id) => { window.TOKEN = 'local-preview'; window.__app.goInquiries({ item: id }); }, item);
  await page.waitForSelector('[data-inq]', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(6000);
  const pane = process.env.PANE || '';
  if (!pane) return;
  await page.evaluate((p) => {
    // The strip keeps a slide on each side of the shown one: pick the
    // control inside the viewport.
    const shown = (el) => { const r = el.getBoundingClientRect(); return r.width && r.x >= 0 && r.x < window.innerWidth; };
    const b = p === 'deck'
      ? [...document.querySelectorAll('button')].find((x) => shown(x) && /one at a time/i.test(x.dataset.titleTip || ''))
      : [...document.querySelectorAll('[data-part=edit]')].find(shown);
    b?.click();
  }, pane);
  await page.waitForTimeout(4000);
};
