// A script's guide (<name>-guide.csv beside it) names the arguments the script
// takes and no others, and --help prints it (skills/hooks/script_guide.py).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const py = (code) => JSON.parse(execFileSync('python3', ['-c', code], { cwd: repoRoot, encoding: 'utf8' }));
const load = (file) => `
import importlib.util, json, sys, csv
s = importlib.util.spec_from_file_location("m", ${JSON.stringify(file)}); m = importlib.util.module_from_spec(s); s.loader.exec_module(m)
import script_guide
rows = script_guide.read(${JSON.stringify(file)})
`;
// {command: [[argument, required]]}, as the script's own parser has them. A
// script that reads its flags from a list gives those, with no word for which
// it requires.
const TAKES = {
  'skills/inquiries/inquiry.py': `
subs = next(a for a in m.parser()._actions if a.dest == "cmd").choices
takes = {c: [[(a.option_strings or [a.dest])[-1], bool(a.required)] for a in p._actions if a.dest != "help"] for c, p in subs.items()}`,
  'skills/documentation/doc-hold.py': `
takes = {c: [[f, None] for f in flags.split()] for c, flags in m.COMMANDS.items()}`,
};
const PARTS = ['does', 'run', 'argument', 'changes', 'refuses'];

for (const [file, takes] of Object.entries(TAKES)) test(`${file}: its guide has the arguments it takes`, () => {
  const { rows, has } = py(`${load(file)}${takes}\nprint(json.dumps({"rows": rows, "has": takes}))`);
  for (const r of rows) assert.ok(PARTS.includes(r.part) && r.text && !r.text.includes('\u2014'), JSON.stringify(r));
  for (const c of new Set(rows.map(r => r.command).filter(Boolean))) {
    assert.ok(has[c], `${c} is a command of ${file}`);
    const said = rows.filter(r => r.command === c && r.part === 'argument'), strict = has[c].some(([, need]) => need !== null);
    const words = strict ? said : said.filter(r => r.name.startsWith('--'));
    assert.deepEqual(words.map(r => r.name).sort(), has[c].map(([n]) => n).sort(), `the arguments of ${c}`);
    if (strict) for (const [n, need] of has[c]) assert.equal(said.find(r => r.name === n).required === 'yes', need, `${c} ${n} is required`);
    assert.equal(rows.filter(r => r.command === c && r.part === 'does').length, 1, `${c} says what it does once`);
    const out = spawnSync('python3', [path.join(repoRoot, file), c, '--help'], { encoding: 'utf8' });
    assert.equal(out.status, 0, out.stderr);
    for (const r of said) assert.ok(out.stdout.includes(r.text), `--help for ${c} explains ${r.name}`);
  }
});
