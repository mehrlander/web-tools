// Opens the header's app switcher (alpineComponents/app-switch.js), so a shot
// shows the menu with its rows.
//
//   npm run shot -- app/index.html --script node/render/scenarios/app-switch-open.mjs
export default async (page) => {
  await page.click('[data-app-switch]');
  await page.waitForTimeout(800);
};
