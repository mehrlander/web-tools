// inquiries-group: the Inquiries view grouped two levels deep, by program
// and then status (`&group=program,status`, inquiry list-grouping-crz1pn).
// A placeholder token is set in the page, so the shell's identity check
// never runs; every read is answered from the web-tools-private checkout
// beside this one. GROUP in the environment names another grouping, such as
// `none` for flat, `lead`, or empty for the default (status).
export default async (page) => {
  const group = process.env.GROUP ?? 'program,status';
  await page.evaluate((g) => { window.TOKEN = 'local-preview'; window.__app.goInquiries({ group: g }); }, group);
  await page.waitForSelector('[data-inq]', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(4000);
};
