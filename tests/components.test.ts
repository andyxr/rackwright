import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Skin } from '../src/core/types.ts';
import type { Library } from '../src/core/library.ts';
import { check, footprint } from '../src/core/check.ts';
import { componentDef } from '../src/core/components.ts';
import { drawLayers, filesOf, relPath } from '../src/core/library.ts';
import { addWidget, componentUses, renameComponent, renameInLibrary } from '../src/editor/ops.ts';
import { makeLibraryValidator, makeValidator } from '../src/core/validate.ts';

const read = (f: string) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
const tracker = (): Skin => read('../examples/Tracker.skin.json');
const validate = makeValidator(read('../schema/skin.schema.json'));
const validateLib = makeLibraryValidator(read('../schema/components.schema.json'));

const lib = (): Library => ({
  specVersion: 1,
  components: {
    LjJack: { type: 'port', svg: 'res/components/LjJack.svg', footprint: 8 },
    LjKnob: { type: 'knob', below: ['res/components/LjKnob_bg.svg'], svg: 'res/components/LjKnob.svg', footprint: 10, minAngle: -135, maxAngle: 135 },
    LjToggle: { type: 'switch', frames: ['a.svg', 'b.svg', 'c.svg'], shadow: false },
    LjButton: { type: 'button', frames: ['up.svg', 'down.svg'], lit: true, latch: true },
  },
});
const withLib = (): Skin => ({ ...tracker(), componentLibrary: '../components.json' });

test('a library passes its schema; type-specific fields are enforced', () => {
  assert.deepEqual(validateLib(lib()), []);
  const bad = (c: object) => validateLib({ specVersion: 1, components: { X: c } }).length > 0;
  assert.ok(bad({ type: 'knob' }), 'knob without svg');
  assert.ok(bad({ type: 'switch', frames: ['a.svg'] }), 'switch with one frame');
  assert.ok(bad({ type: 'button', frames: ['a', 'b', 'c'] }), 'button with three frames');
  assert.ok(bad({ type: 'port', svg: 'j.svg', minAngle: 3 }), 'angles on a port');
  assert.ok(bad({ type: 'knob', svg: 'k.svg', lit: true }), 'lit on a knob');
  assert.ok(validateLib({ specVersion: 1, components: { 'Lj-Jack': { type: 'port', svg: 'x.svg' } } }).length > 0, 'bad class name');
});

test('skins refer to the library by path; inline components are gone', () => {
  assert.equal(validate(withLib()).schemaOk, true);
  assert.equal(validate({ ...tracker(), components: {} }).schemaOk, false);
});

test('controls map to widget kinds, configs and drawn layers', () => {
  const l = lib();
  assert.deepEqual(componentDef(l, 'LjJack')!.kinds, ['input', 'output']);
  assert.equal(componentDef(l, 'LjKnob')!.config, 'param');
  assert.deepEqual(componentDef(l, 'LjKnob')!.layers, ['res/components/LjKnob_bg.svg', 'res/components/LjKnob.svg']);
  assert.equal(componentDef(l, 'LjToggle')!.positions, 3);
  assert.deepEqual(componentDef(l, 'LjToggle')!.layers, ['a.svg']);
  assert.equal(componentDef(l, 'LjButton')!.config, 'latch');
  assert.equal(componentDef(l, 'LjButton')!.lit, true);
  assert.deepEqual(drawLayers(l.components.LjButton), ['up.svg']);
  assert.deepEqual(filesOf(l.components.LjButton), ['up.svg', 'down.svg']);
  assert.equal(componentDef(l, 'PJ301MPort')!.custom, undefined);
});

test('a custom component has a footprint and gets overlap checks', () => {
  const s = withLib(), l = lib();
  assert.equal(footprint(l, 'LjJack'), 8);
  assert.equal(footprint(l, 'PJ301MPort'), 8.03);
  s.interface.inputs.push({ id: 'A' }, { id: 'B' });
  s.widgets.push({ type: 'input', widget: 'LjJack', id: 'A', x: 10, y: 100 }, { type: 'input', widget: 'LjJack', id: 'B', x: 14, y: 100 });
  const errs = check(s, null, l).errors.filter(e => e.includes('LjJack') || e.includes('input:B'));
  assert.ok(errs.some(e => /overlaps .*input:A.* by 4\.00 mm/.test(e)), errs.join('\n'));
});

test('using a control for the wrong kind warns; using one without componentLibrary is an error', () => {
  const s = tracker(), l = lib();
  s.interface.params.push({ id: 'P' });
  s.widgets.push({ type: 'param', widget: 'LjJack', id: 'P', x: 10, y: 100 });
  const r = check(s, null, l);
  assert.match(r.warnings.join('\n'), /LjJack is a port, not for params/);
  assert.match(r.errors.join('\n'), /uses LjJack from the component library, but componentLibrary is not set/);
});

test('library rules: missing footprint warns, bad angles and Rack names are reported', () => {
  const l = lib();
  l.components.LjKnob.minAngle = 200;
  l.components.LjKnob.maxAngle = 100;
  l.components.PJ301MPort = { type: 'port', svg: 'p.svg', footprint: 8 };
  const r = check(withLib(), null, l);
  assert.match(r.errors.join('\n'), /LjKnob: minAngle must be below maxAngle/);
  assert.match(r.warnings.join('\n'), /LjToggle: no footprint/);
  assert.match(r.warnings.join('\n'), /PJ301MPort: shadows the Rack component/);
});

test('addWidget from a custom control uses its config and records the library', () => {
  const s = tracker(), l = lib();
  const i = addWidget(s, componentDef(l, 'LjToggle')!, 'param', 10, 10, '../components.json');
  const w = s.widgets[i];
  assert.equal(w.widget, 'LjToggle');
  assert.match(w.id, /^SWITCH/);
  const g = s.interface.params.find(g => g.id === w.id)!;
  assert.equal(g.config!.type, 'switch');
  assert.equal(g.config!.max, 2);
  assert.equal(s.componentLibrary, '../components.json');
  const j = addWidget(s, componentDef(l, 'LjButton')!, 'param', 20, 10);
  assert.ok(s.widgets[j].light, 'lit button gets a light');
});

test('renaming a control keeps library order and moves widgets', () => {
  const s = withLib();
  s.interface.inputs.push({ id: 'A' });
  s.widgets.push({ type: 'input', widget: 'LjJack', id: 'A', x: 10, y: 100 });
  const l = renameInLibrary(lib(), 'LjJack', 'Jack');
  renameComponent(s, 'LjJack', 'Jack');
  assert.deepEqual(Object.keys(l.components), ['Jack', 'LjKnob', 'LjToggle', 'LjButton']);
  assert.equal(componentUses(s, 'Jack'), 1);
  assert.equal(componentUses(s, 'LjJack'), 0);
});

test('relPath goes from a skin to the library', () => {
  assert.equal(relPath('design/tracker/Tracker.skin.json', 'design/components.json'), '../components.json');
  assert.equal(relPath('Tracker.skin.json', 'design/components.json'), 'design/components.json');
  assert.equal(relPath('design/Tracker.skin.json', 'design/components.json'), 'components.json');
});
