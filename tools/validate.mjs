#!/usr/bin/env node
// Validates skin files: JSON Schema first, then the rules a schema can't express.
//   node tools/validate.mjs <file.skin.json> [--against=<older.skin.json>]
// --against checks the published prefix of the older file is unchanged (append-only rule).
// Exit 1 on errors; warnings are printed but don't fail.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(fs.readFileSync(path.join(here, '../schema/skin.schema.json'), 'utf8'));
const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
const against = (args.find(a => a.startsWith('--against=')) || '').slice(10);
if (!file) { console.error('usage: validate.mjs <file.skin.json> [--against=<older>]'); process.exit(2); }

export const HP_MM = 5.08, PANEL_H = 128.5;
// Footprint diameters (mm) of common Rack components, for overlap and bounds checks.
export const FOOT = {
  PJ301MPort: 8.03, DarkPJ301MPort: 8.03, CL1362Port: 8.0,
  RoundSmallBlackKnob: 7.68, RoundBlackKnob: 10.0, RoundLargeBlackKnob: 12.7, RoundBigBlackKnob: 18.0, RoundHugeBlackKnob: 25.4,
  Trimpot: 6.05, VCVButton: 6.1, VCVLightButton: 6.1, VCVLightLatch: 6.1, VCVBezel: 7.4, VCVLightBezel: 7.4,
};

export function check(spec, older) {
  const errors = [], warnings = [];
  const kinds = { param: 'params', input: 'inputs', output: 'outputs', light: 'lights' };
  const groups = {};
  for (const [t, k] of Object.entries(kinds)) {
    groups[t] = new Map();
    for (const g of spec.interface[k]) {
      if (groups[t].has(g.id)) errors.push(k + ': duplicate id ' + g.id);
      groups[t].set(g.id, g);
      const n = g.count || 1;
      if (g.names && g.names.length !== n) errors.push(k + '.' + g.id + ': names has ' + g.names.length + ' entries, count is ' + n);
      if (g.config && g.config.type === 'switch' && g.config.labels) {
        const pos = (g.config.max ?? 1) - (g.config.min ?? 0) + 1;
        if (g.config.labels.length !== pos) warnings.push('params.' + g.id + ': ' + g.config.labels.length + ' labels for ' + pos + ' switch positions');
      }
    }
  }
  const colors = (spec.theme && spec.theme.colors) || {};
  const fonts = (spec.theme && spec.theme.fonts) || {};
  const colorOk = (c, where) => { if (typeof c === 'string' && c.startsWith('@') && !(c.slice(1) in colors)) errors.push(where + ': unknown colour ' + c); };

  const W = spec.module.hp * HP_MM, placed = new Set();
  const ref = (t, id, index, where) => {
    const g = groups[t].get(id);
    if (!g) { errors.push(where + ': no ' + kinds[t] + ' entry ' + id); return; }
    if ((index || 0) >= (g.count || 1)) errors.push(where + ': index ' + index + ' out of range (count ' + (g.count || 1) + ')');
    const key = t + ':' + id + '[' + (index || 0) + ']';
    if (placed.has(key)) errors.push(where + ': ' + key + ' placed twice');
    placed.add(key);
  };
  const circles = [];
  spec.widgets.forEach((w, i) => {
    const where = 'widgets[' + i + '] ' + w.type + ':' + w.id + (w.index !== undefined ? '[' + w.index + ']' : '');
    if (w.type === 'display') {
      if (w.x < 0 || w.y < 0 || w.x + w.w > W + 1e-6 || w.y + w.h > PANEL_H + 1e-6) errors.push(where + ': outside the panel');
      return;
    }
    ref(w.type, w.id, w.index, where);
    if (w.light) { ref('light', w.light.id, w.light.index ?? w.index, where + ' light'); colorOk(w.light.color, where); }
    if (w.color) colorOk(w.color, where);
    const d = FOOT[w.widget];
    if (!d) { warnings.push(where + ': unknown component ' + w.widget + ' (no footprint checks)'); return; }
    const r = d / 2;
    if (w.x - r < 0 || w.y - r < 0 || w.x + r > W + 1e-6 || w.y + r > PANEL_H + 1e-6) errors.push(where + ': footprint crosses the panel edge');
    for (const c of circles) {
      const dist = Math.hypot(c.x - w.x, c.y - w.y);
      if (dist < c.r + r - 1e-6) errors.push(where + ': overlaps ' + c.where + ' by ' + (c.r + r - dist).toFixed(2) + ' mm');
    }
    circles.push({ x: w.x, y: w.y, r, where });
  });
  for (const [t, m] of Object.entries(groups))
    for (const g of m.values())
      for (let i = 0; i < (g.count || 1); i++)
        if (!placed.has(t + ':' + g.id + '[' + i + ']')) warnings.push(kinds[t] + '.' + g.id + '[' + i + '] is not on the panel');

  (spec.labels || []).forEach((l, i) => {
    colorOk(l.color, 'labels[' + i + ']');
    if (l.font && !(l.font in fonts)) errors.push('labels[' + i + ']: unknown font ' + l.font);
  });

  const pub = spec.interface.published || {};
  for (const k of Object.values(kinds))
    if ((pub[k] || 0) > spec.interface[k].length) errors.push('published.' + k + ' = ' + pub[k] + ' but only ' + spec.interface[k].length + ' entries');
  if (older) {
    const op = older.interface.published || {};
    for (const k of Object.values(kinds)) {
      const n = op[k] || 0;
      if ((pub[k] || 0) < n) errors.push('published.' + k + ' shrank from ' + n);
      for (let i = 0; i < n; i++) {
        const a = older.interface[k][i], b = spec.interface[k][i];
        if (!b || a.id !== b.id || (a.count || 1) !== (b.count || 1))
          errors.push(k + '[' + i + '] was published as ' + a.id + 'x' + (a.count || 1) + ', now ' + (b ? b.id + 'x' + (b.count || 1) : 'missing') + ': saved patches would break');
      }
    }
  }
  return { errors, warnings };
}

const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const spec = read(file);
const ajv = new Ajv2020({ allErrors: true, strict: false });
const ok = ajv.validate(schema, spec);
if (!ok) {
  for (const e of ajv.errors) console.error('schema: ' + (e.instancePath || '/') + ' ' + e.message + (e.params && e.params.unevaluatedProperty ? ' (' + e.params.unevaluatedProperty + ')' : '') + (e.params && e.params.additionalProperty ? ' (' + e.params.additionalProperty + ')' : ''));
  process.exit(1);
}
const { errors, warnings } = check(spec, against ? read(against) : null);
for (const w of warnings) console.warn('warning: ' + w);
for (const e of errors) console.error('error: ' + e);
console.log(path.basename(file) + ': ' + (errors.length ? errors.length + ' error(s)' : 'ok') + ', ' + warnings.length + ' warning(s), ' + spec.widgets.length + ' widgets');
process.exit(errors.length ? 1 : 0);
