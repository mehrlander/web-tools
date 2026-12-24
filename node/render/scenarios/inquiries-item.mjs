// inquiries-item: the Inquiries view with one record selected, its card the
// record's inquiry page (inquiry-brief.js). A placeholder token is set in the
// page, so the shell's identity check never runs; every read is answered from
// the web-tools-private checkout beside this one. ITEM in the environment
// names the record (default inquiry-page-pqfs2g); PANE=record taps the card's
// Record icon, which opens its panel; SCROLL=<px> scrolls the card's body that
// far, to show the head and tabs held at the top.
export default async (page) => {
  const item = process.env.ITEM || 'inquiry-page-pqfs2g';
  await page.evaluate((id) => { window.TOKEN = 'local-preview'; window.__app.goInquiries({ item: id }); }, item);
  await page.waitForSelector('[data-inq]', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(6000);
  // The strip keeps a slide on each side of the shown one: act inside the viewport.
  const pane = process.env.PANE || '', scroll = +process.env.SCROLL || 0;
  if (!pane && !scroll) return;
  await page.evaluate(({ p, y }) => {
    const shown = (el) => { const r = el.getBoundingClientRect(); return r.width && r.x >= 0 && r.x < window.innerWidth; };
    if (p === 'record') [...document.querySelectorAll('[data-flair=record]')].find(shown)?.click();
    if (y) {
      let el = [...document.querySelectorAll('[data-part=head]')].find(shown);
      while (el && !(el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
      if (el) el.scrollTop = y;
    }
  }, { p: pane, y: scroll });
  await page.waitForTimeout(pane ? 4000 : 800);
};
