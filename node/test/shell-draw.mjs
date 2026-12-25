// Draw one part of app/index.html, its sidebar or one of its panes, over the
// real app() that makeShell() hands back, so a test can press the page's own
// controls. The components mounted inside the part are left empty and undrawn:
// what each one was mounted with is in `args`.
//
//   const { shell, browserStore } = makeShell({ browserStore: { repo: 'me/home' } });
//   const { $, $$, press, args } = await drawPart('aside', { shell, browserStore });
//   await press('[data-project-switch]');
//
// State set after drawing goes through `app` and `store`, the reactive shell and
// browser store, or the page keeps its old reading.

import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, readerSees } from './bootstrap.mjs';
import { page } from './shell.mjs';

export const SIDEBAR = 'aside.fixed';
export const LANDING = `[x-show="view==='landing'"]`;
export const PROJECT = `[x-show="view==='project'"]`;

const { window } = makeWindow();
const Alpine = await startAlpine(window);
const source = new window.DOMParser().parseFromString(page, 'text/html');
let args = {};

// Every element under `root`, inside its templates as well.
const within = (root) => [...root.querySelectorAll('*')]
  .flatMap((el) => [el, ...(el.content ? within(el.content) : [])]);

// The page once it has settled: x-show brings an element back on a frame.
export async function drawn() {
  await tick();
  await new Promise((done) => window.requestAnimationFrame(() => setTimeout(done)));
}

export async function drawPart(selector, { shell, browserStore }) {
  const found = source.querySelector(selector);
  assert.ok(found, 'app/index.html has no ' + selector);
  const part = source.importNode(found, true);
  for (const el of within(part)) {
    const [, name] = (el.getAttribute('x-data') || '').match(/^(\w+)\(/) || [];
    if (!name) continue;
    el.replaceChildren();
    for (const a of [...el.attributes]) if (/^(x-(effect|init)|[:@])/.test(a.name)) el.removeAttribute(a.name);
    Alpine.data(name, (given) => { args[name] = given; return {}; });
  }
  args = {};
  Alpine.store('browser', browserStore);
  // The shell is put in scope rather than given as x-data, which would run its
  // init(), the boot of the whole page.
  shell.$nextTick ??= Alpine.nextTick;
  const app = window.__app = Alpine.reactive(shell);
  const el = window.document.createElement('div');
  Alpine.addScopeToNode(el, app);
  Alpine.mutateDom(() => { el.append(part); window.document.body.append(el); Alpine.initTree(el); });
  await drawn();
  const $$ = (sel) => [...el.querySelectorAll(sel)];
  const $ = (sel) => el.querySelector(sel);
  return {
    el, app, args, store: Alpine.store('browser'), $, $$,
    done: () => Alpine.mutateDom(() => { Alpine.destroyTree(el); el.remove(); }),
    // What a reader can press: the controls no x-show or `hidden` puts away.
    seen: (sel) => $$(sel).filter((n) => { for (let at = n; at && at !== el; at = at.parentElement) if (at.hidden || at.style.display === 'none' || at.classList.contains('hidden')) return false; return true; }),
    text: () => readerSees(el),
    press: async (target) => {
      const n = typeof target === 'string' ? $(target) : target;
      assert.ok(n, 'nothing to press at ' + target);
      n.click();
      await drawn();
    },
  };
}
