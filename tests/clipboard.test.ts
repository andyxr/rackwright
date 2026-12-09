import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Skin } from '../src/core/types.ts';
import { check } from '../src/core/check.ts';
import { copyItems, pasteClip, groupSelection, groupsOf } from '../src/editor/ops.ts';

function src(): Skin {
  return {
    specVersion: 1,
    module: { slug: 'A', name: 'A', hp: 20 },
    artwork: { src: 'A.svg' },
    theme: { colors: { accent: '#f80' }, fonts: { bold: 'res/fonts/Bold.ttf' } },
    interface: {
      params: [
        { id: 'GAIN', name: 'Gain', description: 'Level', config: { type: 'param', min: 0, max: 2, default: 1, unit: ' dB' } },
        { id: 'MUTE', config: { type: 'button' } },
      ],
      inputs: [{ id: 'IN', count: 4, names: ['Left', 'Right', 'Aux', 'Side'] }],
      outputs: [],
      lights: [{ id: 'MUTE', name: 'Mute light' }],
    },
    widgets: [
      { type: 'param', widget: 'RoundSmallBlackKnob', id: 'GAIN', x: 10, y: 20, rotation: 15, note: 'n' },
      { type: 'input', widget: 'PJ301MPort', id: 'IN', index: 2, x: 10, y: 30 },
      { type: 'param', widget: 'VCVLightButton', id: 'MUTE', x: 10, y: 40, light: { id: 'MUTE', color: '@accent', size: 'small' } },
      { type: 'display', widget: 'ScopeWidget', id: 'SCOPE', x: 20, y: 50, w: 30, h: 15, interactive: true },
    ],
    labels: [
      { text: 'GAIN', x: 10, y: 14, for: 'param:GAIN[0]', font: 'bold', color: '@accent', size: 2.5, align: 'left', letterSpacing: 0.2 },
      { text: 'Free', x: 4, y: 20 },
    ],
  };
}
function dst(): Skin {
  return {
    specVersion: 1, module: { slug: 'B', name: 'B', hp: 20 }, artwork: { src: 'B.svg' },
    interface: { params: [], inputs: [], outputs: [], lights: [] }, widgets: [], labels: [],
  };
}
const every = (s: Skin) => [...s.widgets.map((_, i) => ({ kind: 'widget' as const, i })), ...s.labels!.map((_, i) => ({ kind: 'label' as const, i }))];
const step = { dx: 15, dy: 0 };

test('copy takes tied labels and the entries, colours and fonts used', () => {
  const s = src();
  const clip = copyItems(s, [{ kind: 'widget', i: 0 }, { kind: 'widget', i: 2 }], step)!;
  assert.equal(clip.widgets.length, 2);
  assert.deepEqual(clip.labels.map(l => l.text), ['GAIN']);
  assert.deepEqual(clip.entries.map(e => e.t + ':' + e.g.id), ['param:GAIN', 'param:MUTE', 'light:MUTE']);
  assert.deepEqual(clip.colors, { accent: '#f80' });
  assert.deepEqual(clip.fonts, { bold: 'res/fonts/Bold.ttf' });
  assert.equal(copyItems(s, [], step), null);
});

test('paste into another skin keeps ids, entries, attributes and theme', () => {
  const s = src(), d = dst();
  const clip = copyItems(s, every(s), step)!;
  const { sel, added } = pasteClip(d, clip, 0, 0);
  assert.equal(sel.length, 6);
  assert.deepEqual(d.widgets, s.widgets);              // same ids, indices, positions and every attribute
  assert.deepEqual(d.labels, s.labels);
  assert.deepEqual(d.interface.params, s.interface.params);
  assert.deepEqual(d.interface.inputs, s.interface.inputs);
  assert.deepEqual(d.interface.lights, s.interface.lights);
  assert.deepEqual(d.theme, s.theme);
  assert.deepEqual(added, ['params.GAIN', 'inputs.IN', 'params.MUTE', 'lights.MUTE']);
  assert.deepEqual(check(d, null).errors, []);
});

test('paste into the same skin makes new entries cloned from the originals', () => {
  const s = src();
  const clip = copyItems(s, every(s), step)!;
  const { added } = pasteClip(s, clip, 15, 0);
  assert.deepEqual(check(s, null).errors, []);
  const gain = s.interface.params.find(g => g.id === 'GAIN_1')!;
  assert.deepEqual(gain.config, src().interface.params[0].config);
  assert.equal(gain.description, 'Level');
  const knob = s.widgets[4];
  assert.equal(knob.id, 'GAIN_1');
  assert.equal(knob.rotation, 15);
  assert.equal(knob.x, 25);
  // A lit button's light shares its param's new id; the colour reference survives.
  const btn = s.widgets[6];
  assert.equal(btn.light!.id, btn.id);
  assert.equal(btn.light!.color, '@accent');
  // An input from an array becomes its own entry, named after the element it was.
  const jack = s.widgets[5];
  assert.equal(jack.index, undefined);
  assert.equal(s.interface.inputs.find(g => g.id === jack.id)!.name, 'Aux');
  // The tied label follows its copy; the free one stays free.
  assert.equal(s.labels![2].for, 'param:GAIN_1[0]');
  assert.equal(s.labels![3].for, undefined);
  // The display is the same display, placed again (as duplicate does).
  assert.equal(s.widgets[7].id, 'SCOPE');
  assert.equal(s.widgets[7].index, 1);
  assert.equal(added.length, 4);
});

test('paste reuses an unplaced matching entry (cut and paste back)', () => {
  const s = src();
  const clip = copyItems(s, [{ kind: 'widget', i: 0 }], step)!;
  s.widgets.splice(0, 1);
  const { added } = pasteClip(s, clip, 0, 0);
  assert.deepEqual(added, []);
  assert.equal(s.widgets.at(-1)!.id, 'GAIN');
});

test('paste does not reuse an unrelated entry with the same id', () => {
  const s = src(), d = dst();
  d.interface.params.push({ id: 'GAIN', config: { type: 'switch', min: 0, max: 2 } });
  pasteClip(d, copyItems(s, [{ kind: 'widget', i: 0 }], step)!, 0, 0);
  assert.equal(d.widgets[0].id, 'GAIN_1');
  assert.deepEqual(d.interface.params[1].config, s.interface.params[0].config);
});

test('existing theme entries win; groups come along; pastes fit the panel', () => {
  const s = src(), d = dst();
  d.theme = { colors: { accent: '#00f' } };
  groupSelection(s, [{ kind: 'widget', i: 0 }, { kind: 'label', i: 1 }]);
  s.widgets[0].x = 60; s.labels![0].x = 60; s.labels![1].x = 40; // past a 6 HP (30.48 mm) panel
  const { sel } = pasteClip(d, copyItems(s, [{ kind: 'widget', i: 0 }, { kind: 'label', i: 1 }], step)!, 0, 0, 30.48);
  assert.equal(d.theme.colors!.accent, '#00f');
  assert.equal(d.theme.fonts!.bold, 'res/fonts/Bold.ttf');
  assert.ok(Math.max(...d.widgets.map(w => w.x), ...d.labels!.map(l => l.x)) <= 30.48);
  assert.equal(groupsOf(d).length, 1);
  assert.equal(groupsOf(d)[0].length, 2); // the knob and the free label (its tied label wasn't grouped)
  assert.equal(sel.length, 3);
});
