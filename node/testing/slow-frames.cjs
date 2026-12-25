// npm run test:slow-frames -- <test file> …: run page tests with jsdom's
// animation frames 170 ms apart and not 17, so a case that reads the page before
// the frame that draws it fails every time, where a busy runner fails it now and
// then. Alpine shows and hides on a frame, so the repair is to wait for what the
// case checks (`until`, node/test/bootstrap.mjs).
//
// jsdom keeps its frames on one timer of 1000 / 60 ms (lib/jsdom/browser/Window.js);
// node/test/slow-frames.test.mjs fails if that stops being so.
const real = globalThis.setInterval;
globalThis.setInterval = (fn, ms, ...rest) => real(fn, ms === 1000 / 60 ? 170 : ms, ...rest);
