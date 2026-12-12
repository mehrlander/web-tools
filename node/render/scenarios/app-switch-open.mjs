// Opens the app switcher (alpineComponents/app-switch.js) where it shows: the
// header's on a desktop with the sidebar shut, else the sidebar's, below lg
// (1024px) after opening the sidebar.
//
//   npm run shot -- app/index.html --script node/render/scenarios/app-switch-open.mjs
//   npm run shot -- app/index.html --width 390 --height 760 --touch --script node/render/scenarios/app-switch-open.mjs
export default async (page) => {
  const narrow = (page.viewportSize()?.width || 1280) < 1024;
  if (narrow) {
    await page.click('[data-at="sidebar-open"]');
    await page.waitForTimeout(600);
  }
  await page.locator('[data-app-switch]').nth(narrow ? 1 : 0).click();
  await page.waitForTimeout(800);
};
