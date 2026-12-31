// What a document breaks in its format's JSON Schema, as "path: message" lines;
// an empty list is a document the schema accepts.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { repoRoot } from '../repo-root.mjs';

const compiled = new Map();
export function schemaErrors(schema, doc) {
  const file = path.join(repoRoot, 'docs/envelopes/schemas', schema);
  if (!compiled.has(file)) {
    // strict and the date and URI formats are off: they are lint and add-ons, not the shape.
    const ajv = new Ajv2020({ strict: false, validateFormats: false, allErrors: true });
    // A format's authored fields point at the shared definitions by $ref.
    ajv.addSchema(JSON.parse(readFileSync(path.join(repoRoot, 'docs/authored-text.schema.json'), 'utf8')));
    compiled.set(file, ajv.compile(JSON.parse(readFileSync(file, 'utf8'))));
  }
  const check = compiled.get(file);
  return check(doc) ? [] : check.errors.map(e => `${e.instancePath || '/'}: ${e.message} ${JSON.stringify(e.params)}`);
}
