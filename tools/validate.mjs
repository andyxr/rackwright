#!/usr/bin/env node
// Validates skin files: JSON Schema first, then the rules a schema can't express (src/core/check.ts).
//   node tools/validate.mjs <file.skin.json> [--against=<older.skin.json>]
// --against checks the published prefix of the older file is unchanged (append-only rule).
// The skin's componentLibrary (if set) is validated too, against schema/components.schema.json.
// The artwork SVG (if found) is checked for things Rack draws differently, such as gradients with more than 2 stops.
// Exit 1 on errors; warnings are printed but don't fail. Needs Node >= 22.18 (runs the .ts core directly).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeLibraryValidator, makeValidator } from '../src/core/validate.ts';
import { checkArtwork } from '../src/core/artwork.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const validate = makeValidator(read(path.join(here, '../schema/skin.schema.json')));
const validateLib = makeLibraryValidator(read(path.join(here, '../schema/components.schema.json')));

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
const against = (args.find(a => a.startsWith('--against=')) || '').slice(10);
if (!file) { console.error('usage: validate.mjs <file.skin.json> [--against=<older>]'); process.exit(2); }

const spec = read(file);
const libErrors = [];
let lib = null;
if (typeof spec.componentLibrary === 'string') {
  const libFile = path.resolve(path.dirname(file), spec.componentLibrary);
  if (!fs.existsSync(libFile)) libErrors.push('componentLibrary: ' + spec.componentLibrary + ' not found');
  else {
    lib = read(libFile);
    libErrors.push(...validateLib(lib).map(e => path.basename(libFile) + ' ' + e));
    if (libErrors.length) lib = null;
  }
}
const { errors, warnings } = validate(spec, against ? read(against) : null, lib);
errors.push(...libErrors);
const art = typeof spec.artwork?.src === 'string' ? path.resolve(path.dirname(file), spec.artwork.src) : null;
if (art && fs.existsSync(art)) warnings.push(...checkArtwork(fs.readFileSync(art, 'utf8')));
for (const w of warnings) console.warn('warning: ' + w);
for (const e of errors) console.error('error: ' + e);
console.log(path.basename(file) + ': ' + (errors.length ? errors.length + ' error(s)' : 'ok') + ', ' + warnings.length + ' warning(s), ' + (spec.widgets?.length ?? 0) + ' widgets');
process.exit(errors.length ? 1 : 0);
