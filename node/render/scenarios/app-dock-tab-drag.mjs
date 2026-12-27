// A view's own tab dragged into the dock (app/index.html, wireTabDrag), staged
// with real drag events on the Map view's Research tab.
//
//   npm run shot -- app/index.html --query view=map --width 1440 --height 900 \
//     --script node/render/scenarios/app-dock-tab-drag.mjs
//
// STATE=drag   Research mid-drag, both zones lit, Beside under the pointer  (the default)
// STATE=side   Research dropped on Beside: Map docked and pressed on to Research
//
// TAB names the tab to drag by its label (default Research). The drop state
// prints the address and the dock header's title, so a run shows the
// ?dock.tab= the frame reported and the header's "Map · Research".

const STATE = process.env.STATE || 'drag';
const TAB = process.env.TAB || 'Research';

export default async (page) => {
  await page.waitForFunction((label) => window.Alpine
    && [...document.querySelectorAll('main :is([data-slot="frame:tabs"], [data-slot="frame:subtabs"]) [role="tab"]')].some(t => t.textContent.trim() === label),
    TAB, { timeout: 20000 });
  await page.waitForTimeout(600);
  // The mouse comes over the tab first, which brings the drag's file.
  await page.getByRole('tab', { name: TAB }).first().hover();
  await page.waitForFunction(() => window.__app.VIEW_DRAG);

  await page.evaluate(async (label) => {
    const dt = new DataTransfer();
    const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    const tab = [...document.querySelectorAll('main :is([data-slot="frame:tabs"], [data-slot="frame:subtabs"]) [role="tab"]')].find(t => t.textContent.trim() === label);
    fire(tab, 'dragstart');
    await new Promise(r => setTimeout(r, 50));
    fire(document.body, 'dragenter');
    await new Promise(r => setTimeout(r, 150));
    const z = document.querySelector('[data-dock-zone="side"]');
    fire(z, 'dragenter');
    fire(z, 'dragover');
    window.__dockDrag = { fire, tab, z };
  }, TAB);
  await page.waitForTimeout(300);
  if (STATE === 'drag') return;

  await page.evaluate(() => {
    const { fire, tab, z } = window.__dockDrag;
    fire(z, 'drop');
    fire(tab, 'dragend');
  });
  // The frame boots a whole second app, then the replay presses the tab.
  await page.waitForFunction(() => /[?&]dock\.tab=/.test(location.search), null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  console.log('address: ' + await page.evaluate(() => location.search));
  console.log('dock title: ' + await page.evaluate(() => document.querySelector('[data-dock-label]')?.textContent || ''));
};
