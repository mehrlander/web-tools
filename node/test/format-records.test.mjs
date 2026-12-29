// The committed JSON records of the formats that have a JSON Schema, each read
// against that schema. A page or a writer can gain a field its schema lacks, and
// the schema then turns away records the page draws. The workbook extracts have
// no committed record here; xlsx-extract.test.mjs reads what the kit writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { schemaErrors } from './format-schema.mjs';

const SCHEMAS = {
  'passage-reading/1': 'passage-reading-v1.schema.json',
  'surface/2': 'surface-v2.schema.json',
  'approval/1': 'profiles/approval-v1.schema.json',
};
// The formats a document says it is: an id under `schema`, or a name and version
// under its manifest's `schema` and `profile`.
const formats = d => [d?.schema, d?.manifest?.schema, d?.manifest?.profile]
  .map(v => typeof v === 'string' ? v : v && `${v.name}/${v.version}`).filter(id => Object.hasOwn(SCHEMAS, id));

const records = execFileSync('git', ['ls-files', '-z', '*.json'], { cwd: repoRoot, encoding: 'utf8' }).split('\0')
  .filter(f => f && !/^(archive|node\/test|docs\/envelopes\/schemas)\//.test(f))
  .flatMap(file => {
    let doc;
    try { doc = JSON.parse(readFileSync(path.join(repoRoot, file), 'utf8')); } catch { return []; }
    return formats(doc).map(id => ({ file, id, doc }));
  });

for (const [id, schema] of Object.entries(SCHEMAS)) {
  test(`every committed ${id} record matches its schema`, () => {
    const mine = records.filter(r => r.id === id);
    assert.ok(mine.length, `no committed record says it is ${id}`);
    assert.deepEqual(mine.flatMap(r => schemaErrors(schema, r.doc).map(e => `${r.file} ${e}`)), []);
  });
}
