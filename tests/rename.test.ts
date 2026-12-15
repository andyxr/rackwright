import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Skin } from '../src/core/types.ts';
import { check } from '../src/core/check.ts';
import { asId, groupSelection, groupsOf, renameDisplay, renameGroup, renameProblem } from '../src/editor/ops.ts';

const skin = (): Skin => ({
  specVersion: 1, module: { slug: 'T', name: 'T', hp: 30 }, artwork: { src: 'T.svg' },
  interface: { params: [{ id: 'KNOB_1' }, { id: 'KNOB_10' }], inputs: [{ id: 'IN' }], outputs: [], lights: [] },
  widgets: [
    { type: 'param', widget: 'Trimpot', id: 'KNOB_1', x: 20, y: 40 },
    { type: 'param', widget: 'Trimpot', id: 'KNOB_10', x: 40, y: 40 },
    { type: 'input', widget: 'PJ301MPort', id: 'IN', x: 60, y: 40 },
    { type: 'display', widget: 'Scope', id: 'DISPLAY_1', x: 80, y: 40, w: 20, h: 10 },
    { type: 'display', widget: 'Scope', id: 'DISPLAY_1', index: 1, x: 80, y: 60, w: 20, h: 10 },
    { type: 'display', widget: 'Meter', id: 'DISPLAY_10', x: 80, y: 80, w: 20, h: 10 },
  ],
  labels: [{ text: 'A', x: 20, y: 30, for: 'param:KNOB_1' }, { text: 'B', x: 40, y: 30, for: 'param:KNOB_10' }, { text: 'C', x: 20, y: 50, for: 'param:KNOB_1[0]' }],
});

test('renaming KNOB_1 leaves KNOB_10 and its label alone', () => {
  const d = skin();
  groupSelection(d, [{ kind: 'widget', i: 0 }, { kind: 'widget', i: 1 }]);
  renameGroup(d, 'param', 'KNOB_1', 'CUTOFF');
  assert.deepEqual(d.labels!.map(l => l.for), ['param:CUTOFF', 'param:KNOB_10', 'param:CUTOFF[0]']);
  assert.deepEqual(d.widgets.slice(0, 2).map(w => w.id), ['CUTOFF', 'KNOB_10']);
  assert.deepEqual(groupsOf(d), [['param:CUTOFF[0]', 'param:KNOB_10[0]']]);
  assert.deepEqual(check(d).errors, []);
});

test('a display is renamed with the copies that share its id', () => {
  const d = skin();
  groupSelection(d, [{ kind: 'widget', i: 3 }, { kind: 'widget', i: 5 }]);
  renameDisplay(d, 'DISPLAY_1', 'SCOPE');
  assert.deepEqual(d.widgets.slice(3).map(w => w.id), ['SCOPE', 'SCOPE', 'DISPLAY_10']);
  assert.deepEqual(groupsOf(d), [['display:SCOPE[0]', 'display:DISPLAY_10[0]']]);
});

test('ids: upper-cased, valid, free in their own list, not published', () => {
  const d = skin();
  assert.equal(asId(' cutoff '), 'CUTOFF');
  assert.equal(renameProblem(d, 'param', 'KNOB_1', 'CUTOFF'), null);
  assert.equal(renameProblem(d, 'param', 'KNOB_1', 'KNOB_1'), null);
  assert.equal(renameProblem(d, 'param', 'KNOB_1', 'IN'), null);
  assert.equal(renameProblem(d, 'param', 'KNOB_1', 'KNOB_10'), 'KNOB_10 is already a param.');
  assert.equal(renameProblem(d, 'display', 'DISPLAY_1', 'DISPLAY_10'), 'DISPLAY_10 is already a display.');
  for (const bad of ['', '1ST', 'CUT OFF']) assert.equal(renameProblem(d, 'param', 'KNOB_1', bad), 'Letters, digits and _ only, starting with a letter.');
  d.interface.published = { version: '2.1.0', params: 1 };
  assert.equal(renameProblem(d, 'param', 'KNOB_1', 'CUTOFF'), 'Shipped in 2.1.0: this id is locked.');
  assert.equal(renameProblem(d, 'param', 'KNOB_10', 'CUTOFF'), null);
});
