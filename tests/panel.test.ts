import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepClearOf, screwHoles } from '../src/editor/panel.ts';

test('four screws, one HP in from each side, top and bottom', () => {
  assert.deepEqual(screwHoles(10), [{ x: 7.62, y: 2.54 }, { x: 43.18, y: 2.54 }, { x: 7.62, y: 125.96 }, { x: 43.18, y: 125.96 }]);
});

test('under 6 HP: two screws, top left and bottom right', () => {
  assert.deepEqual(screwHoles(5), [{ x: 7.62, y: 2.54 }, { x: 17.78, y: 125.96 }]);
  assert.deepEqual(screwHoles(3), [{ x: 7.62, y: 2.54 }, { x: 7.62, y: 125.96 }]);
});

test('under 3 HP: in the middle of each end', () => {
  assert.deepEqual(screwHoles(2), [{ x: 5.08, y: 2.54 }, { x: 5.08, y: 125.96 }]);
});

test('keep-clear depth: one HP unless the editor block gives a sensible one', () => {
  assert.equal(keepClearOf({}), 5.08);
  assert.equal(keepClearOf({ editor: { keepClear: 10 } }), 10);
  assert.equal(keepClearOf({ editor: { keepClear: 0 } }), 0);
  assert.equal(keepClearOf({ editor: { keepClear: 'x' } }), 5.08);
});
