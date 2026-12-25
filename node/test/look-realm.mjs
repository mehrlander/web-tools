// The page a walkthrough runs on, for the tests of lib/kits/look.js.
//
//   const w = lookPage('<p data-at="a">A</p>', { hash: 'show=a' });
//   await loaded(w);
//   await wait(30);                    30 ms of the clock below, not of real time
//   assert.equal(said(w), …);
//
// Each case gets a clock of its own, which wait() moves: timers, frames and
// Date in every page made here. A page is stopped and closed after its case,
// since the kit holds one run per page and re-places its marks every frame.
//
// equip(window) gives a window what jsdom lacks. A frame is a realm of its
// own, so a test equips each frame it fills. `gh` is the page's GH class,
// `before` runs on the window ahead of the kit, and `kit` is false for a page
// that loads it itself, with runKit().
import { beforeEach, afterEach } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { TextEncoder, TextDecoder } from 'node:util';
import { makeWindow, repoRoot, withBase64, fakeLayout, fakeClock } from './bootstrap.mjs';

export const KIT = readFileSync(path.join(repoRoot, 'lib/kits/look.js'), 'utf8');

let clock;
const open = [];
beforeEach((t) => { clock = fakeClock(t); });
afterEach(() => { for (const w of open.splice(0)) { try { w.Look?.stop(); } catch {} w.close(); } });
export const wait = (ms) => clock.advance(ms);

export function equip(w) {
  fakeLayout(w);
  const frame = (cb) => setTimeout(() => cb(Date.now()), 16);
  Object.assign(w, { TextEncoder, TextDecoder, scrollTo() {}, setTimeout, clearTimeout, Date, requestAnimationFrame: frame, cancelAnimationFrame: clearTimeout });
  w.console.info = () => {};
  return w;
}

export function runKit(w, source = KIT) {
  w.GH ??= withBase64({});
  new w.Function(source)();
  return w.Look;
}

export function lookPage(body, { hash = '', at = 'https://localhost/test/', gh, token, before, kit = true } = {}) {
  const { window } = makeWindow({ html: `<!doctype html><html><head></head><body>${body}</body></html>`, url: at + (hash ? '#' + hash : '') });
  equip(window);
  if (gh) window.GH = gh;
  if (token) window.TOKEN = token;
  before?.(window);
  if (kit) runKit(window);
  open.push(window);
  return window;
}

export const card = (w) => w.document.querySelector('[data-look="dock"]');
export const said = (w) => card(w)?.querySelector('[data-say]')?.textContent;
export const loaded = (w) => new Promise((r) => w.document.readyState === 'complete' ? r() : w.addEventListener('load', () => r()));
