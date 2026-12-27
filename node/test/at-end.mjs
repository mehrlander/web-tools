// atEnd(fn): run fn once, after the test file's last test. A throw fails the
// file.
//
// node:test runs a file-level after() the first time no test is running, and in
// a file that awaits between two tests that can be before the later ones are
// registered. So the hook is added only when the test file has run to its end.
// A script that is not a test file gets no hook, since after() would make it
// print a test report.
import { after } from 'node:test';
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const jobs = [];
export const atEnd = (fn) => { jobs.push(fn); };

const entry = process.argv[1] || '';
if (entry.endsWith('.test.mjs')) {
  import(pathToFileURL(realpathSync(entry)).href).then(() => {
    after(async () => {
      const faults = [];
      for (const job of jobs) try { await job(); } catch (e) { faults.push(e); }
      if (faults.length) process.exitCode = 1;   // a file run on its own exits 0 on a failed hook
      if (faults.length) throw faults.length === 1 ? faults[0] : new Error(faults.map((e) => e.message).join('\n\n'));
    });
  }, () => {}); // Node reports a test file that fails to load
}
