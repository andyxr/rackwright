import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Skin } from '../src/core/types.ts';
import { check } from '../src/core/check.ts';
import { replicate, describeReplicate, gridOffsets } from '../src/editor/ops.ts';

const tracker = (): Skin => JSON.parse(fs.readFileSync(new URL('../examples/Tracker.skin.json', import.meta.url), 'utf8'));

function blank(): Skin {
  return {
    specVersion: 1,
    module: { slug: 'T', name: 'T', hp: 20 },
    artwork: { src: 'T.svg' },
    theme: { colors: {}, fonts: {} },
    interface: {
      params: [{ id: 'GAIN', name: 'Gain {n}', config: { type: 'param' } }, { id: 'MUTE', config: { type: 'button' } }],
      inputs: [{ id: 'IN', count: 4 }],
      outputs: [],
      lights: [{ id: 'MUTE' }],
    },
    widgets: [
      { type: 'param', widget: 'RoundSmallBlackKnob', id: 'GAIN', x: 10, y: 20 },
      { type: 'input', widget: 'PJ301MPort', id: 'IN', x: 10, y: 30 },
      { type: 'param', widget: 'VCVLightButton', id: 'MUTE', x: 10, y: 40, light: { id: 'MUTE', color: 'red' } },
    ],
    labels: [
      { text: 'GAIN', x: 10, y: 14, for: 'param:GAIN[0]' },
      { text: 'Lane 1', x: 4, y: 20 },
    ],
  };
}
const all = (s: Skin) => [...s.widgets.map((_, i) => ({ kind: 'widget' as const, i })), { kind: 'label' as const, i: 1 }];

test('array extends unpublished groups and uses free indices first', () => {
  const s = blank();
  replicate(s, all(s), gridOffsets(4, 1, 15, 0), true);
  assert.equal(s.interface.params[0].count, 4);        // GAIN grew 1 -> 4
  assert.equal(s.interface.inputs[0].count, 4);        // IN already had 4: used the free indices
  assert.equal(s.interface.params[1].count, 4);
  assert.equal(s.interface.lights[0].count, 4);
  const gains = s.widgets.filter(w => w.id === 'GAIN').map(w => [w.index ?? 0, w.x]);
  assert.deepEqual(gains, [[0, 10], [1, 25], [2, 40], [3, 55]]);
  const lit = s.widgets.filter(w => w.light).map(w => [w.index ?? 0, w.light!.index ?? w.index ?? 0]);
  assert.deepEqual(lit, [[0, 0], [1, 1], [2, 2], [3, 3]]);
  assert.deepEqual(s.labels!.filter(l => l.text === 'GAIN').map(l => l.for), ['param:GAIN[0]', 'param:GAIN[1]', 'param:GAIN[2]', 'param:GAIN[3]']);
  assert.deepEqual(s.labels!.filter(l => l.text.startsWith('Lane')).map(l => l.text), ['Lane 1', 'Lane 2', 'Lane 3', 'Lane 4']);
  const { errors, warnings } = check(s);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
});

test('published, fully placed groups spin off a new group', () => {
  const s = tracker();
  const lane1 = s.widgets.map((w, i) => ({ w, i })).filter(({ w }) => Math.abs(w.y - 22) < 1 && w.type !== 'display').map(({ i }) => ({ kind: 'widget' as const, i }));
  assert.ok(lane1.length > 5);
  const lines = describeReplicate(s, lane1, [{ dx: 0, dy: 200 }]);
  for (const want of ['params.LEN -> LEN_1', 'inputs.LEN -> LEN_1', 'params.FX -> FX_1', 'lights.FX -> FX_1', 'inputs.FX -> FX_1'])
    assert.ok(lines.some(l => l.endsWith(want)), want + ' in\n' + lines.join('\n'));
  const before = structuredClone(s);
  replicate(s, lane1, [{ dx: 0, dy: 90 }]);
  assert.equal(s.interface.params.length, before.interface.params.length + new Set(lane1.map(x => before.widgets[x.i]).filter(w => w.type === 'param').map(w => w.id)).size);
  // the published prefix is untouched
  for (const k of ['params', 'inputs', 'outputs', 'lights'] as const)
    assert.deepEqual(s.interface[k].slice(0, before.interface.published![k]), before.interface[k].slice(0, before.interface.published![k]));
});

test('a frozen group with free indices still uses them', () => {
  const s = blank();
  s.interface.published = { params: 0, inputs: 1, outputs: 0, lights: 0 };
  replicate(s, [{ kind: 'widget', i: 1 }], gridOffsets(5, 1, 10, 0));
  assert.equal(s.interface.inputs[0].count, 4);
  assert.deepEqual(s.interface.inputs.map(g => g.id), ['IN', 'IN_1']);   // 4 used, the 5th spun off
  assert.deepEqual(check(s).errors, []);
});

test('newEntries: each copy gets its own entry, config cloned, lit lights share the id', () => {
  const d = blank();
  d.interface.params[0].description = 'Gain';
  const made = replicate(d, [{ kind: 'widget', i: 0 }, { kind: 'widget', i: 2 }], gridOffsets(3, 1, 10, 0), false, true);
  assert.equal(made.filter(m => m.kind === 'widget').length, 4);
  const ids = d.interface.params.map(g => g.id);
  assert.deepEqual(ids, ['GAIN', 'MUTE', 'GAIN_1', 'MUTE_1', 'GAIN_2', 'MUTE_2']);
  assert.equal(d.interface.params[2].description, 'Gain');
  assert.equal(d.interface.params[2].count, undefined);
  assert.deepEqual(d.interface.params[3].config, { type: 'button' });
  assert.deepEqual(d.interface.lights.map(g => g.id), ['MUTE', 'MUTE_1', 'MUTE_2']);
  const lit = d.widgets.filter(w => w.id === 'MUTE_2')[0];
  assert.deepEqual([lit.index, lit.light?.id, lit.light?.index], [undefined, 'MUTE_2', undefined]);
  assert.equal(d.interface.params[0].count, undefined); // original untouched
  assert.deepEqual(check(d).errors, []);
  assert.ok(describeReplicate(blank(), [{ kind: 'widget', i: 0 }], [{ dx: 10, dy: 0 }], true).some(l => l.includes('params.GAIN_1')));
});

test('newEntries continues a numbered series', () => {
  const d = blank();
  d.interface.params[0].id = 'KNOB_1'; d.widgets[0].id = 'KNOB_1';
  replicate(d, [{ kind: 'widget', i: 0 }], gridOffsets(3, 1, 10, 0), false, true);
  assert.deepEqual(d.interface.params.map(g => g.id).filter(i => i.startsWith('KNOB')), ['KNOB_1', 'KNOB_2', 'KNOB_3']);
});
