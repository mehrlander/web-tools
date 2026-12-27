// A link received by the launcher's disc or its Go ear (lib/alpineComponents/
// fab.js, THE RECEPTION CARD; kits/shell-intake.js, dropLookup). The drop is handed
// to the app's own takeAppDrop with a stand-in DataTransfer, so the card is
// the one a real drop opens; app-link-drop.mjs drives the real drag. The
// sessions cache is stubbed with one record, since a headless page has no
// token to read it.
//
//   DROP_CASE=known   npm run shot -- app/index.html --script node/render/scenarios/drop-reception.mjs
//   DROP_CASE=unknown npm run shot -- app/index.html --script node/render/scenarios/drop-reception.mjs
//   DROP_CASE=go      npm run shot -- app/index.html --script node/render/scenarios/drop-reception.mjs
//
// known: a session the cache holds, dropped on the disc. unknown: a session
// id it does not hold, on the disc. go: the same unknown id on the Go ear,
// which ends on the card rather than an error toast. Prints CARD (the kind,
// the lookup state and line, the record rows and the choices).

const KNOWN = {
  id: 'a5dce315', agent: 'https://claude.ai/code/session_01Ug8CXAtTdCAqhzUhcYETSa',
  ask: "You are the owner's standing Search session in web-tools.",
  started: '2026-12-01T21:03:46Z', ended: '2026-12-11T22:15:35Z', mins: 14472, state: 'ready',
  attached: ['chat-histories', 'web-tools', 'web-tools-private', 'wt-docs'],
};

export default async (page) => {
  await page.waitForSelector('[data-fab-wrap] [role=button]', { timeout: 20000 });
  await page.waitForFunction(() => !!window.__app?.takeAppDrop, null, { timeout: 20000 });
  const which = process.env.DROP_CASE || 'known';
  const uri = which === 'known' ? KNOWN.agent : 'https://claude.ai/code/session_01Ug8CXC8fBj7F95tKkbhZry';
  await page.evaluate(([row, uri, how]) => {
    const app = window.__app;
    app.hasToken = () => true;
    window.GH = window.GH || class {};
    app.findSession = async (match) => ({ row: match(row) ? row : null });
    const dt = { types: ['text/uri-list', 'text/plain'], files: [], items: [],
      getData: (t) => (t === 'text/uri-list' || t === 'text/plain' ? uri : '') };
    return app.takeAppDrop(dt, how, { floor: true });
  }, [KNOWN, uri, which === 'go' ? 'go' : 'info']);
  await page.waitForFunction(() => {
    const s = document.querySelector('[data-fab-drop-lookup]')?.getAttribute('data-state');
    return s && s !== 'pending';
  }, null, { timeout: 10000 });
  await page.waitForTimeout(400);
  const card = await page.evaluate(() => {
    const c = document.querySelector('[data-fab-floor-drop]');
    const txt = (sel) => c?.querySelector(sel)?.textContent.replace(/\s+/g, ' ').trim() || '';
    return { kind: txt('[data-fab-drop-kind]'), state: c?.querySelector('[data-fab-drop-lookup]')?.getAttribute('data-state'),
      line: txt('[data-fab-drop-lookup]'),
      record: [...(c?.querySelectorAll('[data-fab-drop-record] dt') || [])].map(d => d.textContent + ': ' + d.nextElementSibling?.textContent),
      choices: [...(c?.querySelectorAll('[data-fab-drop-do]') || [])].filter(b => b.offsetParent).map(b => b.getAttribute('data-fab-drop-do') + (b.disabled ? ' (off)' : '')),
      toasts: document.querySelectorAll('.toast .alert').length };
  });
  console.log('CARD ' + JSON.stringify(card));
};
