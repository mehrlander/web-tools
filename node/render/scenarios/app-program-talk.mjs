// screenshot.mjs interaction scenario: a program's Talk tab, with the notes
// read from web-tools-private's checkout through the sibling-contents shim.
//
//   node node/render/screenshot.mjs app/index.html \
//     --script node/render/scenarios/app-program-talk.mjs --out node/.preview/app-program-talk.png
//   (a phone: add --width 390 --height 844 --touch)
//
// The app boots tokenless in a render, so a token is set here for the shim,
// which ignores it. Logs TALK with what the tab read, so the log says what the
// PNG shows.
//
//   TALK_PROGRAM=sessions  (default) the program to open
//   TALK_STEP=talk         (default) the threads
//   TALK_STEP=log          the Log sub-tab, the run notes
//   TALK_STEP=new          the New topic composer opened, nothing posted
const PROGRAM = process.env.TALK_PROGRAM || 'sessions';
const STEP = process.env.TALK_STEP || 'talk';
const C = 'document.querySelector(\'[data-program-page]\')?.closest(\'[x-data]\')?._x_dataStack?.[0]';
export default async function (page) {
  await page.waitForFunction(() => window.__shell && window.Alpine, null, { timeout: 30000 });
  await page.evaluate((name) => { window.TOKEN = 'shot-token'; window.__shell.goProgram(name, 'talk'); }, PROGRAM);
  await page.waitForFunction(`(() => { const x = ${C}; const p = x?.page; return p && x.notesOf(p).state !== 'loading'
    && x.charterOf(p).state !== 'loading'; })()`, null, { timeout: 90000 });
  // A DOM click: at phone width the shell's chrome can sit over the controls
  // as Playwright measures them, and its click then waits out its timeout.
  const tap = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
  if (STEP === 'log') await tap('[data-talk-sub="log"]');
  if (STEP === 'new') await tap('[data-talk-new]');
  await page.waitForTimeout(800);
  await page.evaluate(`(() => { const x = ${C}, p = x.page, n = x.notesOf(p);
    console.log('TALK ' + JSON.stringify({ program: p.name, state: n.state, err: n.err || null, threads: n.rows.length,
      unanswered: n.rows.filter(t => !t.count).length, runs: n.runs.length,
      sections: (x.charterOf(p).sections || []).map(s => s.slug), step: '${STEP}' })); })()`);
}
