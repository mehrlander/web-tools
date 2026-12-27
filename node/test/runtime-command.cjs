// Normalize the two runtime command spellings that differ on Windows hosts
// before ESM tests import node:child_process.
//
// - Python 3 may be exposed as `python` only. checkout-setup creates shell/cmd
//   shims for npm scripts and git hooks, but Node's execFile/spawn APIs cannot
//   execute a .cmd shim.
// - `bash` may resolve to Windows' WSL launcher while Git carries the Bash the
//   repository hooks and session dispatcher need. Ask Git for that toolchain.

const child = require('node:child_process');
const { existsSync } = require('node:fs');
const { syncBuiltinESMExports } = require('node:module');
const path = require('node:path');

// Python on Windows otherwise inherits the active console code page. Several
// checks stream emoji-bearing JSON, so make UTF-8 part of the test runtime
// rather than a property of whichever Python distribution happens to win PATH.
process.env.PYTHONUTF8 ||= '1';

// Disposable repositories created by the suite write their own LF fixtures.
// Do not let a machine-level core.autocrlf setting rewrite those bytes on the
// next checkout and turn platform conversion into a product assertion failure.
const gitConfigCount = Number.parseInt(process.env.GIT_CONFIG_COUNT || '0', 10) || 0;
process.env[`GIT_CONFIG_KEY_${gitConfigCount}`] = 'core.autocrlf';
process.env[`GIT_CONFIG_VALUE_${gitConfigCount}`] = 'false';
process.env.GIT_CONFIG_COUNT = String(gitConfigCount + 1);

const originals = Object.fromEntries(
  ['execFile', 'execFileSync', 'spawn', 'spawnSync'].map(name => [name, child[name]])
);

const succeeds = (command, args) => originals.spawnSync(command, args, {
  encoding: 'utf8', windowsHide: true,
}).status === 0;
const lf = value => typeof value === 'string' ? value.replace(/\r\n/g, '\n') : value;

// `node --test` loads this file in the runner and again in each test file's
// process. The runner probes and leaves its answer in the environment the test
// processes inherit, and they reuse it instead of spawning Python and Bash.
const PROBED = 'WEB_TOOLS_RUNTIME_COMMANDS';
function probe() {
  const found = { python3: null, bash: null };
  const pythonProbe = ['-c', 'import sys; raise SystemExit(sys.version_info < (3, 10))'];
  if (!succeeds('python3', pythonProbe) && succeeds('python', pythonProbe)) found.python3 = 'python';
  if (process.platform === 'win32' || !succeeds('bash', ['--version'])) {
    const shell = originals.spawnSync('git', ['var', 'GIT_SHELL_PATH'], { encoding: 'utf8', windowsHide: true });
    if (shell.status === 0) {
      const candidate = path.join(path.dirname(shell.stdout.trim()), process.platform === 'win32' ? 'bash.exe' : 'bash');
      if (existsSync(candidate) && succeeds(candidate, ['--version'])) found.bash = candidate;
    }
  }
  return found;
}
let probed = null;
try { probed = JSON.parse(process.env[PROBED] || 'null'); } catch {}
if (!probed || typeof probed !== 'object') {
  probed = probe();
  process.env[PROBED] = JSON.stringify(probed);
}

const replacements = new Map();
let gitUnixBin = null;
if (probed.python3) replacements.set('python3', probed.python3);
if (probed.bash) {
  replacements.set('bash', probed.bash);
  gitUnixBin = path.dirname(probed.bash);
}

if (replacements.size) {
  for (const [name, original] of Object.entries(originals)) {
    child[name] = function (command, ...args) {
      const replacement = replacements.get(command);
      const isPython = command === 'python' || command === 'python3';
      if (command === 'bash' && replacement && gitUnixBin) {
        const nextArgs = [...args];
        let optionsIndex = nextArgs.findIndex(value =>
          value && typeof value === 'object' && !Array.isArray(value));

        if (optionsIndex === -1) {
          optionsIndex = Array.isArray(nextArgs[0]) ? 1 : 0;
          nextArgs.splice(optionsIndex, 0, {});
        }

        const options = nextArgs[optionsIndex];
        const env = { ...(options.env || process.env) };
        const pathKey = Object.keys(env).find(key => key.toLowerCase() === 'path') || 'PATH';
        env[pathKey] = [gitUnixBin, env[pathKey]].filter(Boolean).join(path.delimiter);
        nextArgs[optionsIndex] = { ...options, env };
        args = nextArgs;
      }

      if (isPython && name === 'execFile') {
        const callbackIndex = args.findLastIndex(value => typeof value === 'function');
        if (callbackIndex !== -1) {
          const callback = args[callbackIndex];
          args[callbackIndex] = (error, stdout, stderr) => callback(error, lf(stdout), lf(stderr));
        }
      }

      const result = original.call(this, replacement || command, ...args);
      if (!isPython) return result;
      if (typeof result === 'string') return lf(result);
      if (result && typeof result === 'object' && !Buffer.isBuffer(result)) {
        result.stdout = lf(result.stdout);
        result.stderr = lf(result.stderr);
      }
      return result;
    };
  }
  syncBuiltinESMExports();
}

// The canvas package is an optional dependency that installs on some machines and
// not on GitHub's runner, and jsdom draws with it where it is there. No test may
// lean on it, so none finds it.
const Module = require('node:module'), resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'canvas') throw Object.assign(new Error("Cannot find module 'canvas'"), { code: 'MODULE_NOT_FOUND' });
  return resolve.call(this, request, ...rest);
};

// Everything a test writes to the system's temporary folder goes in one folder of
// this run, removed when the run's first process ends. Most test files made a
// folder of their own and few removed it: a day of runs left 26,000 of them on one
// machine. A test process inherits the runner's folder; one started by itself makes
// its own. WEB_TOOLS_KEEP_TMP=1 keeps the folder and prints where it is.
const { mkdtempSync, rmSync } = require('node:fs');
const TEMP = 'WEB_TOOLS_TEST_TMP';
if (!process.env[TEMP]) {
  const folder = mkdtempSync(path.join(require('node:os').tmpdir(), 'wt-'));
  for (const name of [TEMP, 'TMPDIR', 'TMP', 'TEMP']) process.env[name] = folder;
  process.on('exit', () => {
    if (process.env.WEB_TOOLS_KEEP_TMP) return console.error(`temporary files kept in ${folder}`);
    try { rmSync(folder, { recursive: true, force: true, maxRetries: 3 }); } catch {}
  });
}

// Observe only when the caller supplies an output directory. Runtime probes
// above finish before observation, so they do not count as test subprocesses.
if (process.env.WEB_TOOLS_TEST_OBSERVATIONS) require('../testing/observe.cjs');
