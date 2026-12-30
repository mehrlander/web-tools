// node/gold-set.mjs deletes what no selection claims. A sample whose selection is
// refused is still claimed, so its committed workbook and note stay. Run with
// --check, which says what it would delete and deletes nothing, over sources that
// are each refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { repoRoot } from '../repo-root.mjs';
import { scratch } from './scratch-git.mjs';

test('a refused selection deletes no committed sample', async () => {
  const dir = scratch('gold-set-');
  const keep = { '15.02-TECM-Template.xlsm': 'HeadCountCheck', '11.01-Central-Service-Fund-Split-Form.xlsm': 'FundSplits', '09.02-Decision-Package-Addendum.xlsx': 'DP Addendum' };
  for (const [file, sheet] of Object.entries(keep)) {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet(sheet).getCell('A1').value = { formula: 'Gone!A1', result: 1 };
    wb.addWorksheet('Gone').getCell('A1').value = 1;
    await wb.xlsx.writeFile(path.join(dir, file));
  }
  const r = spawnSync(process.execPath, ['node/gold-set.mjs', '--check', '--from', dir], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /3 file\(s\) refused/);
  assert.doesNotMatch(r.stdout, /^removed /m);
});
