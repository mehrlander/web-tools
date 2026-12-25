// No script here may call GitHub's API outside the live-read guard
// (node/render/live-budget.mjs) unless the table below says why. The owner's
// jobs, browser and sessions share one hourly allowance, and a script nobody
// listed is a spender nobody counted.
//
// THE TABLE MAY ONLY SHRINK. A new script reads files with git, waits with
// npm run pr-wait, and renders behind the guard. When a row goes, lower ROWS.
//
// What this cannot see: a script outside the repository, such as one a session
// writes in its scratch folder. A hook that reads the command would not see it
// either, since `node try.mjs` does not say what try.mjs calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

// script: [calls in one run, why the API and not git or the guard]
const OUTSIDE = {
  // Asks about pull requests, which git does not hold.
  'node/pr-wait.mjs': ['3, then 1 a minute', 'the one way to wait for checks and merge'],
  'skills/hooks/doc-route.py': ['1 per staging branch, kept 2 minutes', 'is there an open pull request'],
  'skills/hooks/merge-gate.py': ['3 or more, at a merge', 'the files and commits of the pull request'],
  'skills/hooks/pr-conflict-hint.py': ['2 per branch, every 5 minutes at most', 'the conflict GitHub reports nowhere else'],
  'python/session-render-links.py': ['1 per branch', 'did the branch merge'],
  'skills/inquiries/inquiry_check.py': ['1 per pull request a record names', '--offline skips it'],
  'skills/user-calls/call_buster.py': ['1 per pull request a call names', 'is it still open'],
  'python/progress-digest.py': ['2 per pull request of the period', 'runs in Actions'],
  'node/render/scenarios/rendered.mjs': ['61', 'the last 60 merges, by hand only'],
  // Renders the published site. The first to guard, at its start: seven runs an
  // hour are the whole shared allowance.
  'node/render/walkthrough-run.mjs': ['about 500', 'a read refused midway would fail a good stop'],
  // Reads or writes one file on main, where a checkout may be absent or old.
  'python/cite.py': ['1', 'a checkout answers when GitHub does not'],
  'python/look-link.py': ['1 or 2', 'a walkthrough record, where no checkout holds it'],
  'node/testing/job-times.mjs': ['1 per day asked for', 'the journal on the background branch'],
  'skills/hooks/standing-context.py': ['1 per standing document, after a compaction', 'a checkout answers when GitHub does not'],
  'skills/hooks/standing-sessions.py': ['1 per session start', 'a checkout answers when GitHub does not'],
  // Runs in Actions or on the Lenovo, on a schedule.
  'node/activity-crawl.mjs': ['several hundred', 'tallied by gh-traffic.mjs, repeats answered 304'],
  'node/sessions-crawl.mjs': ['tens', 'tallied by gh-traffic.mjs, repeats answered 304'],
  'node/testing/publish.mjs': ['about 10 per push to main', 'publishes the test record'],
  'python/scheduled-tasks.py': ['a few an hour', 'reads and writes its own state'],
};
const ROWS = 19;

const CODE = /\.(mjs|js|cjs|ts|py|sh|ps1)$/;
// Comments and docstrings name the API without calling it.
const code = (file, text) => /\.(py|sh|ps1)$/.test(file)
  ? text.replace(/"""[\s\S]*?"""/g, '').replace(/^[ \t]*#.*$/gm, '')
  : text.replace(/^[ \t]*(\/\/|\/?\*).*$/gm, '');

const GH = /["'`]gh["'`]\s*,\s*\[?\s*["'`](api|pr|issue|search|run)\b|\bgh_bin\b\s*,\s*["']api|(^|[;&|(]|\b(until|while|if|do|then)\b)[ \t]*gh\s+(api|pr|issue|search|run)\b/m;
const HOST = /https:\/\/api\.github\.com/, NET = /\bfetch\w*\s*\(|\burlopen\b|\bcurl\b|\bhttps?\.(get|request)\b|Invoke-(RestMethod|WebRequest)/;
const CLIENT = /(?<!function )\binstallTrafficMeter\(\{/;                 // the app's own client, run from Node
const OPEN = /SHOT_LIVE_API['"]?\]?\s*[:=]\s*['"]?1\b/;              // a page's reads passed on with no guard
/** Does this script call the API with nothing counting its calls against the floor? */
function callsOutside(file, text) {
  const s = code(file, text);
  if (/live-budget\.mjs['"]/.test(s) || file === 'node/render/live-budget.mjs') return false;
  return GH.test(s) || (HOST.test(s) && NET.test(s)) || CLIENT.test(s) || OPEN.test(s);
}

test('the finder sees each way a script here calls the API, and not a stub, a comment or a guarded script', () => {
  const yes = [
    ['a.py', 'subprocess.run(["gh", "api", path])'], ['a.mjs', "spawnSync('gh', ['api', '-H', x])"],
    ['a.sh', 'x=$(gh api repos/o/r)'], ['a.sh', 'until gh pr view 5; do sleep 5; done'],
    ['a.mjs', "const r = await fetch('https://api.github.com/repos/o/r');"],
    ['a.py', 'url = f"https://api.github.com/{x}"\nurllib.request.urlopen(url)'],
    ['a.sh', 'curl -s https://api.github.com/repos/o/r'],
    ['a.mjs', "process.env.SHOT_LIVE_API = '1';"], ['a.sh', 'SHOT_LIVE_API=1 npm run shot'],
  ];
  const no = [
    ['a.mjs', "await page.route('https://api.github.com/**', r => r.fulfill(x));"],
    ['a.mjs', '// gh api repos/o/r\n * fetch("https://api.github.com/x")'], ['a.py', '"""runs `gh api` (docs)"""\n# gh api x'],
    ['a.mjs', "import { budgetGuard } from './live-budget.mjs';\nfetch('https://api.github.com/x')"],
    ['a.mjs', "env.SHOT_LIVE_API = 'proxy'"],
  ];
  for (const [f, t] of yes) assert.ok(callsOutside(f, t), t);
  for (const [f, t] of no) assert.ok(!callsOutside(f, t), t);
});

test('every script that calls the API outside the guard is in the table, and the table does not grow', () => {
  const files = execFileSync('git', ['-C', repoRoot, 'ls-files', '-co', '--exclude-standard', '--', 'node', 'python', 'skills'], { encoding: 'utf8', maxBuffer: 64 << 20 })
    .split('\n').filter(f => CODE.test(f) && !f.endsWith('.test.mjs'));
  assert.ok(files.length > 300, 'the scan finds the scripts');
  const found = [];
  for (const f of files) {
    let text; try { text = readFileSync(path.join(repoRoot, f), 'utf8'); } catch { continue; }   // deleted, not yet staged
    if (callsOutside(f, text)) found.push(f);
  }
  assert.deepEqual(found.filter(f => !OUTSIDE[f]), [], 'a script calls the GitHub API outside the guard: read with git, use npm run pr-wait to wait, or render behind live-budget.mjs');
  assert.deepEqual(Object.keys(OUTSIDE).filter(f => !found.includes(f)), [], 'this script no longer calls the API: delete its row and lower ROWS');
  assert.equal(Object.keys(OUTSIDE).length, ROWS, 'the table may only shrink');
});
