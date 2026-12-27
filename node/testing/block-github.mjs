// Preloaded into every process node/testing/browser.mjs starts: Node's own
// fetch ignores the proxy variables that runner sets, so the two GitHub hosts
// that spend a reader's quota are refused here as well.
const blocked = /^https?:\/\/(api\.github\.com|raw\.githubusercontent\.com)([:/]|$)/i;
const real = globalThis.fetch;
globalThis.fetch = function (input, init) {
  const url = String(input?.url || input);
  if (blocked.test(url)) return Promise.reject(new TypeError(`blocked by test:browser: ${url}`));
  return real.call(this, input, init);
};
