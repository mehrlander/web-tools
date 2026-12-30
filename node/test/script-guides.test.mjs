// A script's guide (<name>-guide.csv beside it) names the arguments the script
// takes and no others, and --help prints it (skills/hooks/script_guide.py).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { py } from './python.mjs';

// {command: [[argument, required]]}: from the parser() of a script that has one,
// where * is what the script takes before a command, or takes at all with none;
// else from COMMANDS, a list of flags with no word for which it requires, which
// may follow the words the command cannot do without.
const TAKES = `
import script_guide
if hasattr(m, "parser"):
    ap = m.parser()
    subs = next((a.choices for a in ap._actions if a.dest == "cmd"), {})
    takes = {c: [[(a.option_strings or [a.dest])[-1], bool(a.required)] for a in p._actions if a.dest not in ("help", "cmd")] for c, p in {"*": ap, **subs}.items()}
else:
    takes = {c: [[f, None] for f in (flags if isinstance(flags, str) else flags[-1]).split()] for c, flags in m.COMMANDS.items()}
{"rows": script_guide.read(m.__file__), "has": takes}`;
const FACTS = ['does', 'run', 'prints', 'changes', 'refuses'];
const guided = ['skills', 'python'].flatMap(dir => readdirSync(path.join(repoRoot, dir), { recursive: true }).filter(f => f.endsWith('-guide.csv'))
  .map(f => path.posix.join(dir, f.split(path.sep).join('/').replace(/-guide\.csv$/, '.py'))));

test('there are guides to check', () => assert.ok(guided.length));
for (const file of guided) test(`${file}: its guide has the arguments it takes`, () => {
  const { rows, has } = py(file, TAKES);
  for (const r of rows) assert.ok((r.required ? ['yes', 'no'].includes(r.required) : FACTS.includes(r.name)) && r.text && !r.text.includes('\u2014'), JSON.stringify(r));
  for (const c of new Set(rows.map(r => r.command).filter(c => c !== '*' || has['*']))) {
    assert.ok(has[c], `${c} is a command of ${file}`);
    const said = rows.filter(r => r.command === c && r.required), strict = has[c].some(([, need]) => need !== null);
    const words = strict ? said : said.filter(r => r.name.startsWith('--'));
    assert.deepEqual(words.map(r => r.name).sort(), has[c].map(([n]) => n).sort(), `the arguments of ${c}`);
    if (strict) for (const [n, need] of has[c]) assert.equal(said.find(r => r.name === n).required === 'yes', need, `${c} ${n} is required`);
    assert.equal(rows.filter(r => r.command === c && r.name === 'does' && !r.required).length, 1, `${c} says what it does once`);
    const out = spawnSync('python3', [path.join(repoRoot, file), ...(c === '*' ? [] : [c]), '--help'], { encoding: 'utf8' });
    assert.equal(out.status, 0, out.stderr);
    for (const r of said) assert.ok(out.stdout.includes(r.text), `--help for ${c} explains ${r.name}`);
  }
});
