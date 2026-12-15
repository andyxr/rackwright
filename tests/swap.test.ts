import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Skin, Widget, ParamConfig } from '../src/core/types.ts';
import { check } from '../src/core/check.ts';
import { componentDef } from '../src/core/components.ts';
import type { Library } from '../src/core/library.ts';
import { groupSelection, swapChoices, swapClass } from '../src/editor/ops.ts';

const lib: Library = { specVersion: 1, components: {
  LjKnob: { type: 'knob', svg: 'res/LjKnob.svg', footprint: 8 },
  LjPort: { type: 'port', svg: 'res/LjPort.svg', footprint: 8 },
} };
const swap = (d: Skin, at: number[], cls: string) => swapClass(d, at, componentDef(lib, cls)!, lib, '../components.json');

function skin(config: ParamConfig, widgets: Partial<Widget>[] = [{}], count = 1): Skin {
  return {
    specVersion: 1, module: { slug: 'T', name: 'T', hp: 20 }, artwork: { src: 'T.svg' },
    interface: { params: [{ id: 'P', name: 'Pee {n}', ...(count > 1 ? { count } : {}), config }], inputs: [], outputs: [], lights: [] },
    widgets: widgets.map((w, i) => ({ type: 'param', widget: 'RoundBlackKnob', id: 'P', x: 20 + 25 * i, y: 40, ...w })),
    labels: [{ text: 'PEE', x: 20, y: 30, for: 'param:P' }],
  };
}
const FREQ: ParamConfig = { type: 'param', min: 20, max: 20000, default: 440, unit: ' Hz' };

test('knob to knob changes only the class', () => {
  const d = skin(FREQ);
  groupSelection(d, [{ kind: 'widget', i: 0 }, { kind: 'label', i: 0 }]);
  const want = structuredClone(d);
  want.widgets[0].widget = 'Trimpot';
  assert.deepEqual(swap(d, [0], 'Trimpot'), []);
  assert.deepEqual(d, want);
});

test('a custom class records the component library', () => {
  const d = skin(FREQ);
  swap(d, [0], 'LjKnob');
  assert.equal(d.widgets[0].widget, 'LjKnob');
  assert.equal(d.componentLibrary, '../components.json');
  assert.deepEqual(check(d, null, lib).errors, []);
});

test('a knob range does not fit a switch; named steps do', () => {
  const d = skin(FREQ);
  swap(d, [0], 'CKSSThree');
  assert.deepEqual(d.interface.params[0].config, { type: 'switch', min: 0, max: 2, default: 0 });

  const steps: ParamConfig = { type: 'switch', min: 0, max: 2, default: 2, labels: ['LP', 'BP', 'HP'] };
  const s = skin(steps);
  swap(s, [0], 'CKSSThree');
  assert.deepEqual(s.interface.params[0].config, steps);
  swap(s, [0], 'RoundBlackKnob');
  assert.deepEqual(s.interface.params[0].config, steps);
  swap(s, [0], 'CKSS');
  assert.deepEqual(s.interface.params[0].config, { type: 'switch', min: 0, max: 1, default: 1, labels: ['LP', 'BP'] });
});

test('buttons: between two of a kind settings stay, a latch becomes a switch, a knob gets a range', () => {
  const odd: ParamConfig = { type: 'switch', min: 0, max: 1, default: 0, labels: ['Idle', 'Go'] };
  const d = skin(odd, [{ widget: 'VCVButton' }]);
  swap(d, [0], 'CKD6');
  assert.deepEqual(d.interface.params[0].config, odd);
  swap(d, [0], 'RoundBlackKnob');
  swap(d, [0], 'VCVButton');
  assert.deepEqual(d.interface.params[0].config, { type: 'button' });
  swap(d, [0], 'VCVLightLatch');
  assert.deepEqual(d.interface.params[0].config, { type: 'switch', min: 0, max: 1, default: 0, labels: ['Off', 'On'] });
  const b = skin({ type: 'button' }, [{ widget: 'VCVButton' }]);
  swap(b, [0], 'Trimpot');
  assert.deepEqual(b.interface.params[0].config, { type: 'param', min: 0, max: 1, default: 0.5 });
});

test('a lit button gets a light, and finds it again after a plain one', () => {
  const d = skin({ type: 'button' }, [{ widget: 'VCVButton' }]);
  swap(d, [0], 'VCVLightButton');
  assert.deepEqual(d.widgets[0].light, { id: 'P', color: 'white' });
  assert.deepEqual(d.interface.lights, [{ id: 'P', name: 'Pee {n} light' }]);
  assert.deepEqual(check(d).errors, []);
  d.widgets[0].light!.color = 'red';
  swap(d, [0], 'VCVLightBezel');
  assert.equal(d.widgets[0].light!.color, 'red');
  swap(d, [0], 'VCVButton');
  assert.equal(d.widgets[0].light, undefined);
  swap(d, [0], 'VCVLightButton');
  assert.equal(d.interface.lights.length, 1);
});

test('array slots share one light array', () => {
  const d = skin({ type: 'button' }, [{ widget: 'VCVButton' }, { widget: 'VCVButton', index: 1 }], 2);
  swap(d, [0, 1], 'VCVLightButton');
  assert.deepEqual(d.interface.lights, [{ id: 'P', count: 2, name: 'Pee {n} light' }]);
  assert.deepEqual(check(d), { errors: [], warnings: [] });
});

test('a light entry already on the panel is not taken over', () => {
  const d = skin({ type: 'button' }, [{ widget: 'VCVButton' }, { widget: 'VCVButton', index: 1 }], 2);
  d.interface.lights.push({ id: 'P' });
  d.widgets.push({ type: 'light', widget: 'SmallLight', id: 'P', x: 90, y: 90 });
  swap(d, [1], 'VCVLightButton');
  assert.deepEqual(d.widgets[1].light, { id: 'P_1', index: 0, color: 'white' });
  assert.deepEqual(d.interface.lights.map(g => g.id), ['P', 'P_1']);
  assert.deepEqual(check(d).errors, []);
});

test('settings shared with a control that was not swapped are left alone', () => {
  const d = skin(FREQ, [{}, { index: 1 }], 2);
  assert.deepEqual(swap(d, [0], 'CKSS'), ['P keeps its settings: other controls share them']);
  assert.deepEqual(d.interface.params[0].config, FREQ);
  swap(d, [1], 'CKSS');
  assert.deepEqual(d.interface.params[0].config, { type: 'switch', min: 0, max: 1, default: 0 });
});

test('a light takes the size of its new class', () => {
  const d = skin(FREQ, [{ type: 'light', widget: 'MediumLight', size: 'medium', color: 'red' }]);
  swap(d, [0], 'TinyLight');
  assert.equal(d.widgets[0].size, undefined);
  assert.equal(d.widgets[0].color, 'red');
});

test('choices fit every selected control', () => {
  const at = (type: Widget['type']): Widget => ({ type, widget: 'X', id: 'X', x: 0, y: 0 });
  assert.deepEqual(swapChoices(lib, [at('input'), at('output')]).map(c => c.cls), ['LjPort', 'PJ301MPort', 'DarkPJ301MPort', 'CL1362Port']);
  assert.deepEqual(swapChoices(lib, [at('param'), at('input')]), []);
  assert.deepEqual(swapChoices(lib, [at('display')]), []);
  assert.deepEqual(swapChoices(lib, []), []);
});
