#!/usr/bin/env node
// Validates skin files: JSON Schema first, then the rules a schema can't express (src/core/check.ts).
//   node tools/validate.mjs <file.skin.json> [--against=<older.skin.json>]
// --against checks the published prefix of the older file is unchanged (append-only rule).
// Exit 1 on errors; warnings are printed but don't fail. Needs Node >= 22.18 (runs the .ts core directly).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeValidator } from '../src/core/validate.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const validate = makeValidator(read(path.join(here, '../schema/skin.schema.json')));

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
const against = (args.find(a => a.startsWith('--against=')) || '').slice(10);
if (!file) { console.error('usage: validate.mjs <file.skin.json> [--against=<older>]'); process.exit(2); }

const spec = read(file);
const { errors, warnings } = validate(spec, against ? read(against) : null);
for (const w of warnings) console.warn('warning: ' + w);
for (const e of errors) console.error('error: ' + e);
console.log(path.basename(file) + ': ' + (errors.length ? errors.length + ' error(s)' : 'ok') + ', ' + warnings.length + ' warning(s), ' + (spec.widgets?.length ?? 0) + ' widgets');
process.exit(errors.length ? 1 : 0);
