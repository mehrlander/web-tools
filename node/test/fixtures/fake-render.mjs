// A browser and a network for a render script run without either:
//
//   node --import <this file> node/render/<script>.mjs …
//
// `playwright` and `undici` then resolve to this file. What the pretend page
// does comes from FAKE_RENDER, as JSON:
//   requests   [{ url, method, headers, body, after }] the page makes on each load
//              of a page (after: ms its answer takes)
//   evaluate   what page.evaluate answers, call by call; [] once they run out
//   errors     the messages of errors the page throws as it loads
//   matches    how many elements a locator finds
//   speed      how many times faster the clock runs
//   log        a file that gets a line of JSON for each request: its url, method,
//              what the script did with it (left: it went to the network)
// A request to 127.0.0.1 really is made, so a script's own server answers it.
import { appendFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const F = JSON.parse(process.env.FAKE_RENDER || '{}');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

if (!import.meta.url.includes('?')) {
  const url = import.meta.url + '?module';
  registerHooks({ resolve: (name, context, next) => ['playwright', 'undici'].includes(name) ? { url, shortCircuit: true } : next(name, context) });
  if (F.speed) {
    const now = Date.now, from = now(), wait = setTimeout;
    Date.now = () => Math.round(from + (now() - from) * F.speed);
    globalThis.setTimeout = (fn, ms, ...rest) => wait(fn, ms / F.speed, ...rest);
  }
}

class Emitter {
  on(name, fn) { ((this.heard ||= {})[name] ||= []).push(fn); }
  emit(name, value) { for (const fn of this.heard?.[name] || []) fn(value); }
}

class Page extends Emitter {
  constructor(ctx) { super(); this.ctx = ctx; this.routes = []; this.answers = F.evaluate ? [...F.evaluate] : []; this.at = 'about:blank'; }
  async route(match, fn) { this.routes.push([match, fn]); }
  async ask({ url, method = 'GET', headers = {}, body = null, after = 0 }) {
    const request = { url: () => url, method: () => method, headers: () => headers, postData: () => body, postDataBuffer: () => body && Buffer.from(body),
      resourceType: () => 'fetch', frame: () => null, failure: () => null };
    this.emit('request', request);
    let done, status = 0;
    const settled = new Promise(r => { done = r; });
    const did = (what, more = {}) => { if (F.log) appendFileSync(F.log, JSON.stringify({ url, method, did: what, ...more }) + '\n'); done(); };
    const route = { request: () => request, abort: async () => did('abort'), fallback: async () => run(),
      fulfill: async (a) => { status = a.status || 200; await sleep(after); did('fulfill', { status, body: String(a.body ?? '') }); },
      continue: async () => {
        if (url.startsWith('http://127.0.0.1')) { status = (await fetch(url)).status; did('local', { status }); } else did('left');
      } };
    const fits = ([match]) => match instanceof RegExp ? match.test(url) : typeof match === 'function' ? match(new URL(url)) : true;
    const waiting = [...this.ctx.routes, ...this.routes].filter(fits);
    const run = () => waiting.length ? waiting.pop()[1](route) : route.continue();
    await run(); await settled;
    this.emit('requestfinished', request);
    return { status: () => status, url: () => url, headers: () => ({}), request: () => request, text: async () => '', body: async () => Buffer.alloc(0) };
  }
  async goto(url, { waitUntil } = {}) {
    this.at = url;
    if (url === 'about:blank') return null;
    const res = await this.ask({ url });
    for (const message of F.errors || []) this.emit('pageerror', new Error(message));
    const all = Promise.all((F.requests || []).map(r => this.ask({ ...r, url: r.url.replace('<origin>', new URL(url).origin) })));
    if (waitUntil !== 'commit') await all;
    return res;
  }
  url() { return this.at; }
  frames() { return [this]; }
  mainFrame() { return this; }
  async evaluate() { return this.answers.length ? this.answers.shift() : []; }
  async waitForTimeout() { await new Promise(r => setImmediate(r)); }
  async waitForFunction() {}
  async addInitScript() {}
  async screenshot({ path } = {}) { if (path) writeFileSync(path, 'a picture'); }
  locator() {
    const one = { boundingBox: async () => ({ x: 0, y: 0, width: 20, height: 20 }), isVisible: async () => true, screenshot: (o) => this.screenshot(o) };
    return { count: async () => F.matches || 0, nth: () => one };
  }
  async close() {}
}

class Context {
  routes = [];
  async route(match, fn) { this.routes.push([match, fn]); }
  async addInitScript() {}
  async newPage() { return new Page(this); }
  async newCDPSession() { return { on() {}, async send() { return { metrics: [] }; } }; }
  async close() {}
}

export const devices = { 'iPhone 13': {} };
export const chromium = { launch: async () => ({ newContext: async () => new Context(), version: () => 'fake', browserType: () => ({ name: () => 'fake' }), async close() {} }) };

// undici, for what a script reads through the agent proxy.
export class EnvHttpProxyAgent {}
export class ProxyAgent {}
const { fetch: real } = globalThis;
export const fetch = async (url) => /^https:\/\/api\.github\.com\//.test(url)
  ? new Response('private words of ' + url, { headers: { 'x-ratelimit-remaining': '15000', 'x-ratelimit-limit': '15000' } }) : real(url);
