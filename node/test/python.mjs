// py(script, code, options): run Python against one of this repository's scripts
// and return what it answers. The script is loaded by its path, so a file name
// with a hyphen is no obstacle, and its command line does not run.
//
//   py('python/look-link.py', 'm.record([{"at": "a"}], "p")')
//   py(script, [['slug', 'A b'], ['slug', 'C d']])       ['a-b', 'c-d']
//   py(script, 'm.pick(args["rows"], today)', { args: { rows } })
//
// `code` sees the script as `m`, `args` from the options, `load(path)` for a
// second script, and `json`, `os` and `sys`. It may be many lines: the last one,
// if it is an expression, is the answer, as JSON. A list in place of code is a
// list of calls, [function, ...arguments], and answers the list of results.
// Starting Python costs far more than a call, so ask everything in one py().
//
// What Python raises is thrown here with its traceback, for assert.throws. What
// it prints goes to stderr and is dropped. `cwd` (this repository by default)
// and `env` are the process's own. To test a script's command line, spawn it.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const HARNESS = `
import ast, importlib.util, json, os, sys
out, sys.stdout = sys.stdout, sys.stderr
root, script, code, args = json.load(sys.stdin)
def load(rel):
    name = os.path.splitext(os.path.basename(rel))[0].replace('-', '_')
    spec = importlib.util.spec_from_file_location(name, os.path.join(root, rel))
    mod = sys.modules[name] = importlib.util.module_from_spec(spec)
    sys.path.insert(0, os.path.dirname(spec.origin))
    spec.loader.exec_module(mod)
    return mod
m, got = load(script), None
if isinstance(code, list):
    got = [getattr(m, fn)(*a) for fn, *a in code]
else:
    tree, own = ast.parse(code), {'m': m, 'args': args, 'load': load, 'json': json, 'os': os, 'sys': sys}
    last = tree.body.pop() if tree.body and isinstance(tree.body[-1], ast.Expr) else None
    exec(compile(tree, 'py()', 'exec'), own)
    if last: got = eval(compile(ast.Expression(last.value), 'py()', 'eval'), own)
json.dump(got, out)
`;

export function py(script, code, { args = null, cwd = repoRoot, env = process.env } = {}) {
  const r = spawnSync('python3', ['-B', '-X', 'utf8', '-c', HARNESS],
    { cwd, env, encoding: 'utf8', maxBuffer: 1 << 28, input: JSON.stringify([repoRoot, script, code, args]) });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${script} raised\n${r.stderr.trim() || 'exit ' + r.status}`);
  return JSON.parse(r.stdout);
}
