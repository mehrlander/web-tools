#!/usr/bin/env node
// npm run test:browser: every browser-driven check, each in its own process,
// and one table saying which passed, which failed and which did not run.
//
//   npm run test:browser [-- <name> ...] [-- --jobs 2] [--timeout 300] [--list]
//
// Naming a check runs the ones whose path contains that text.
//
// WHAT IT RUNS. A browser check is a file under node/test/ named without
// `.test.`, which is what keeps `npm test` free of browsers; the shared helpers
// tests-index.mjs already names are left out. A new check is therefore run
// without being listed anywhere. The two checks that live beside their tools
// are in ELSEWHERE. A screenshot script (node/render/scenarios/) that throws when
// what it looks at is wrong is a check too, once its header says how to open its
// page, in the words `npm run shot` takes, after any variable it reads:
//
//   // test:browser: pages/data-view.html --width 390
//
// One that reads another repository's files starts with needs=<repository>, and
// is not run where no checkout of it is found:
//
//   // test:browser: needs=web-tools-private app/index.html --width 390
//
// A script that is not a check here says so in its own header:
//
//   // test:browser: skip, <why>
//
// and is printed as not run, with that reason: a probe that prints what it
// measured, or a script that needs live GitHub.
//
// A script that exits 2 has said it lacks something it needs (a package, a
// sibling checkout), and is reported as not run, with its first line.
//
// GITHUB IS OUT OF REACH, so a run costs nobody's quota and its result does not
// depend on what GitHub serves: every process gets a proxy that refuses
// api.github.com and raw.githubusercontent.com, Node's fetch refuses them too
// (block-github.mjs), and the GitHub tokens are removed. Exits 1 on a failure.

import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../repo-root.mjs';
import { NOT_A_TEST } from '../build/tests-index.mjs';
import { findRepositoryCheckout } from '../workspace-paths.mjs';

const ELSEWHERE = [
  { path: 'node/render/hops.mjs', args: ['--strict'] },
  // One page stands for all: the build, and so the parity, is the same code.
  { path: 'node/build/verify-build.mjs', args: ['pages/shorter.html'] },
];

const SHOTS = 'node/render/scenarios/';

/** Every browser check, with what its own header says about running it. */
export function browserChecks(root = repoRoot) {
  const own = readdirSync(path.join(root, 'node/test'))
    .filter((n) => n.endsWith('.mjs') && !n.endsWith('.test.mjs') && !NOT_A_TEST.has(n))
    .sort().map((n) => ({ path: `node/test/${n}`, args: [] }));
  const says = (file) => /^\/\/ test:browser: (.+)$/m.exec(readFileSync(path.join(root, file), 'utf8'))?.[1] || '';
  const skip = (words) => /^skip, (.+)/.exec(words)?.[1] || '';
  const shots = readdirSync(path.join(root, SHOTS)).filter((n) => n.endsWith('.mjs')).sort()
    .map((n) => ({ path: SHOTS + n, words: says(SHOTS + n) })).filter((c) => c.words)
    .map(({ path: file, words }) => {
      const needs = /^needs=(\S+) /.exec(words)?.[1];
      const all = words.replace(/^needs=\S+ /, '').split(' '), at = all.findIndex((w) => !/^[A-Z_]+=/.test(w));
      return { path: file, tool: 'node/render/screenshot.mjs', args: [...all.slice(at), '--script', file],
        env: Object.fromEntries(all.slice(0, at).map((w) => w.split(/=(.*)/s).slice(0, 2))), skip: skip(words)
          || (needs && !findRepositoryCheckout(root, needs) ? `needs a checkout of ${needs} beside this one` : '') };
    });
  return [...[...own, ...ELSEWHERE].map((c) => ({ ...c, skip: skip(says(c.path)) })), ...shots];
}

/** The line that says what went wrong: a failed check first, else the error. */
export function firstFailure(output) {
  const lines = output.split('\n').map((l) => l.trim()).filter((l) => l && !/^\[pid=|^name: '/.test(l));
  return lines.find((l) => /^(FAIL|not ok|✗|✖)|\bFLAG: /.test(l))
    || lines.find((l) => /^(\S+: )?(\w*Error\b|\S+: Timeout \d+ms exceeded)/.test(l))
    // Playwright names the call that failed: "browserType.launch: ...".
    || lines.find((l) => /^[a-z]\w*\.(?!(?:[cm]?js|json|html|csv|md):)[a-z]\w*: /i.test(l))
    || lines.find((l) => /\berror\b/i.test(l)) || lines.at(-1) || 'no output';
}

const BLOCKED = /^(api\.github\.com|raw\.githubusercontent\.com)$/i;

// A CONNECT proxy that refuses the two hosts and passes the rest on, through
// this machine's own proxy where it has one.
function blockingProxy(upstream) {
  const server = http.createServer((req, res) => { res.writeHead(403); res.end(); });
  server.on('connect', (req, client, head) => {
    client.on('error', () => {});
    const [host, port] = req.url.split(':');
    if (BLOCKED.test(host)) { client.end('HTTP/1.1 403 Blocked by test:browser\r\n\r\n'); return; }
    const up = upstream
      ? net.connect(upstream.port || 80, upstream.hostname, () => {
        const auth = upstream.username && Buffer.from(
          `${decodeURIComponent(upstream.username)}:${decodeURIComponent(upstream.password)}`).toString('base64');
        up.write(`CONNECT ${req.url} HTTP/1.1\r\nHost: ${req.url}\r\n${auth ? `Proxy-Authorization: Basic ${auth}\r\n` : ''}\r\n`);
        up.write(head); up.pipe(client); client.pipe(up);
      })
      : net.connect(port || 443, host, () => {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        up.write(head); up.pipe(client); client.pipe(up);
      });
    up.on('error', () => client.destroy());
    client.on('close', () => up.destroy());
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

function childEnv(proxyPort) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(GH_|GITHUB_|SHOT)/.test(k)) env[k] = v;
  for (const k of ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY'])
    env[k] = env[k.toLowerCase()] = `http://127.0.0.1:${proxyPort}`;
  env.NO_PROXY = env.no_proxy = 'localhost,127.0.0.1';
  const preload = pathToFileURL(path.join(repoRoot, 'node/testing/block-github.mjs')).href;
  env.NODE_OPTIONS = `${env.NODE_OPTIONS || ''} --import ${preload}`.trim();
  return env;
}

const running = new Set();
// Each check leads its own process group, so a check stopped at its limit
// takes its browser and its child processes with it.
const stop = (child) => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ } };

function runCheck(check, { env, seconds, logs }) {
  return new Promise((done) => {
    const started = Date.now();
    let output = '', late = false;
    const log = path.join(logs, `${path.basename(check.path, '.mjs')}.log`);
    const args = check.tool ? [check.tool, ...check.args, '--out', log.replace(/log$/, 'png')] : [check.path, ...check.args];
    const child = spawn(process.execPath, args,
      { cwd: repoRoot, env: { ...env, ...check.env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    running.add(child);
    child.stdout.on('data', (d) => { output += d; });
    child.stderr.on('data', (d) => { output += d; });
    const timer = setTimeout(() => { late = true; stop(child); }, seconds * 1000);
    child.on('error', (e) => { output += `\n${e}`; });
    child.on('close', (code) => {
      clearTimeout(timer); running.delete(child); stop(child);
      writeFileSync(log, output);
      const secs = (Date.now() - started) / 1000;
      if (late) done({ check, status: 'fail', secs, note: `stopped at ${seconds} s; ${firstFailure(output)}` });
      else if (code === 0) done({ check, status: 'pass', secs, note: '' });
      else if (code === 2) done({ check, status: 'not run', secs, note: output.trim().split('\n')[0] });
      else done({ check, status: 'fail', secs, note: firstFailure(output) });
    });
  });
}

async function main(argv) {
  const opt = { jobs: 2, timeout: 300 }, names = [];
  let list = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--list') list = true;
    else if (argv[i] === '--jobs' || argv[i] === '--timeout') {
      const n = Number(argv[++i]);
      const whole = argv[i - 1] === '--jobs';
      if (!(n > 0) || (whole && !Number.isInteger(n))) { console.error(`${argv[i - 1]} takes a ${whole ? 'whole' : 'positive'} number`); return 2; }
      opt[argv[i - 1].slice(2)] = n;
    } else if (argv[i].startsWith('--')) { console.error(`unknown option ${argv[i]}`); return 2; }
    else names.push(argv[i]);
  }
  const checks = browserChecks().filter((c) => !names.length || names.some((n) => c.path.includes(n)));
  if (!checks.length) { console.error(`no browser check matches ${names.join(', ')}`); return 2; }
  if (list) { for (const c of checks) console.log(`${c.skip ? 'skip' : 'run '}  ${c.path}${c.skip && `  (${c.skip})`}`); return 0; }

  const upstream = process.env.HTTPS_PROXY || process.env.https_proxy;
  const proxy = await blockingProxy(upstream && new URL(upstream));
  const logs = mkdtempSync(path.join(tmpdir(), 'web-tools-browser-'));
  const ctx = { env: childEnv(proxy.address().port), seconds: opt.timeout, logs };
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { running.forEach(stop); process.exit(1); });

  const started = Date.now(), results = [];
  const row = (r) => {
    results.push(r);
    console.log(`${r.status.padEnd(8)}${r.secs ? r.secs.toFixed(1).padStart(6) + ' s' : ' '.repeat(8)}  ${path.basename(r.check.path)}${r.note && `  ${r.note.slice(0, 200)}`}`);
  };
  const queue = checks.filter((c) => !c.skip);
  await Promise.all(Array.from({ length: opt.jobs }, async () => {
    while (queue.length) row(await runCheck(queue.shift(), ctx));
  }));
  for (const c of checks) if (c.skip) row({ check: c, status: 'not run', secs: 0, note: c.skip });
  proxy.closeAllConnections(); proxy.close();

  const count = (s) => results.filter((r) => r.status === s).length;
  console.log(`\n${count('pass')} passed, ${count('fail')} failed, ${count('not run')} not run, in ${Math.round((Date.now() - started) / 1000)} s. Logs: ${logs}`);
  return count('fail') ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(await main(process.argv.slice(2)));
