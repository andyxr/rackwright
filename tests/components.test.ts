import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Skin } from '../src/core/types.ts';
import { check, footprint } from '../src/core/check.ts';
import { componentDef } from '../src/core/components.ts';
import { addWidget, componentUses, renameComponent } from '../src/editor/ops.ts';
import { makeValidator } from '../src/core/validate.ts';

const tracker = (): Skin => JSON.parse(fs.readFileSync(new URL('../examples/Tracker.skin.json', import.meta.url), 'utf8'));
const schema = JSON.parse(fs.readFileSync(new URL('../schema/skin.schema.json', import.meta.url), 'utf8'));
const validate = makeValidator(schema);

const withJack = (): Skin => {
  const s = tracker();
  s.components = { LjJack: { kinds: ['input', 'output'], layers: ['res/components/LjJack.svg'], footprint: 8 } };
  return s;
};

test('custom components pass the schema; bad class names and kinds do not', () => {
  assert.equal(validate(withJack()).schemaOk, true);
  const bad = withJack();
  bad.components = { 'Lj-Jack': { kinds: ['light' as 'input'], layers: [] } };
  assert.equal(validate(bad).schemaOk, false);
});

test('a custom component has a footprint and gets overlap checks', () => {
  const s = withJack();
  assert.equal(footprint(s, 'LjJack'), 8);
  assert.equal(footprint(s, 'PJ301MPort'), 8.03);
  s.interface.inputs.push({ id: 'A' }, { id: 'B' });
  s.widgets.push({ type: 'input', widget: 'LjJack', id: 'A', x: 10, y: 100 }, { type: 'input', widget: 'LjJack', id: 'B', x: 14, y: 100 });
  const errs = check(s).errors.filter(e => e.includes('LjJack') || e.includes('input:B'));
  assert.ok(errs.some(e => /overlaps .*input:A.* by 4\.00 mm/.test(e)), errs.join('\n'));
});

test('using a custom component for an undeclared kind, or without a footprint, warns', () => {
  const s = withJack();
  delete s.components!.LjJack.footprint;
  s.interface.params.push({ id: 'P' });
  s.widgets.push({ type: 'param', widget: 'LjJack', id: 'P', x: 10, y: 100 });
  const w = check(s).warnings.join('\n');
  assert.match(w, /LjJack is not declared for params/);
  assert.match(w, /LjJack has no footprint/);
});

test('addWidget from a custom param uses its config', () => {
  const s = tracker();
  s.components = { LjToggle: { kinds: ['param'], layers: ['a.svg'], config: 'switch' } };
  const i = addWidget(s, componentDef(s, 'LjToggle')!, 'param', 10, 10);
  const w = s.widgets[i];
  assert.equal(w.widget, 'LjToggle');
  assert.match(w.id, /^SWITCH/);
  assert.equal(s.interface.params.find(g => g.id === w.id)!.config!.type, 'switch');
});

test('renaming a custom component updates widgets and keeps key order', () => {
  const s = withJack();
  s.components!.LjKnob = { kinds: ['param'], layers: [] };
  s.interface.inputs.push({ id: 'A' });
  s.widgets.push({ type: 'input', widget: 'LjJack', id: 'A', x: 10, y: 100 });
  renameComponent(s, 'LjJack', 'Jack');
  assert.deepEqual(Object.keys(s.components!), ['Jack', 'LjKnob']);
  assert.equal(componentUses(s, 'Jack'), 1);
  assert.equal(componentUses(s, 'LjJack'), 0);
});
