import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Skin } from '../src/core/types.ts';
import {
  alignUnits, distributeUnits, expandToGroups, groupSelection, groupsOf, removeSelected, renameGroup, replicate,
  ungroupSelection, units, deleteGroup, itemBox, addLabel, groupWidgets, widgetEntries, displayGroups,
} from '../src/editor/ops.ts';

function blank(): Skin {
  return {
    specVersion: 1,
    module: { slug: 'T', name: 'T', hp: 20 },
    artwork: { src: 'T.svg' },
    interface: { params: [{ id: 'A' }, { id: 'B' }, { id: 'C' }], inputs: [], outputs: [], lights: [] },
    widgets: [
      { type: 'param', widget: 'Trimpot', id: 'A', x: 10, y: 10 },
      { type: 'param', widget: 'Trimpot', id: 'B', x: 20, y: 30 },
      { type: 'param', widget: 'Trimpot', id: 'C', x: 50, y: 60 },
    ],
    labels: [{ text: 'A', x: 10, y: 5 }, { text: 'tied', x: 50, y: 55, for: 'param:C' }],
  };
}
const W = (i: number) => ({ kind: 'widget' as const, i });
const L = (i: number) => ({ kind: 'label' as const, i });
const measure = () => 4;
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) <= 0.001, a + ' vs ' + b); // positions round to 0.001 mm // every label 4 mm wide

test('group, expand, ungroup', () => {
  const d = blank();
  groupSelection(d, [W(0), L(0)]);
  assert.deepEqual(groupsOf(d), [['param:A[0]', 'label:0']]);
  assert.deepEqual(expandToGroups(d, [L(0)]), [L(0), W(0)]);
  // grouping a member elsewhere takes it out of its old group, which dissolves at one member
  groupSelection(d, [W(0), W(1)]);
  assert.deepEqual(groupsOf(d), [['param:A[0]', 'param:B[0]']]);
  ungroupSelection(d, [W(1)]);
  assert.deepEqual(groupsOf(d), []);
  assert.equal(d.editor, undefined);
});

test('groups follow deletes and renames', () => {
  const d = blank();
  groupSelection(d, [W(2), L(1), W(1)]);
  removeSelected(d, [L(0)]); // label indices shift down
  assert.deepEqual(groupsOf(d), [['param:C[0]', 'label:0', 'param:B[0]']]);
  renameGroup(d, 'param', 'C', 'CC');
  assert.deepEqual(groupsOf(d), [['param:CC[0]', 'label:0', 'param:B[0]']]);
  removeSelected(d, [W(1)]);
  assert.deepEqual(groupsOf(d), [['param:CC[0]', 'label:0']]);
  deleteGroup(d, 'param', 2); // CC and its widget
  assert.deepEqual(groupsOf(d), []);
});

test('align: groups move as one, to the edge of all', () => {
  const d = blank();
  groupSelection(d, [W(1), W(2)]); // B (20,30) and C (50,60): one unit
  const sel = [W(0), W(1), W(2)];
  assert.equal(units(d, sel).length, 2);
  alignUnits(d, sel, 'left', { w: 101.6, h: 128.5 });
  // Trimpot footprints are equal, so left edges line up = centres line up for A vs group's leftmost (B)
  assert.equal(d.widgets[0].x, 10);
  assert.equal(d.widgets[1].x, 10);
  assert.equal(d.widgets[2].x, 40); // kept its offset within the group
  assert.equal(d.labels![1].x, 40); // tied label came along
  alignUnits(d, sel, 'bottom', { w: 101.6, h: 128.5 });
  assert.equal(d.widgets[0].y, 60);
  assert.equal(d.widgets[2].y, 60);
});

test('align one unit to the panel; labels by measured width', () => {
  const d = blank();
  groupSelection(d, [W(0), L(0)]);
  const sel = expandToGroups(d, [W(0)]);
  alignUnits(d, sel, 'center', { w: 100, h: 128.5 }, null, measure);
  assert.equal(d.widgets[0].x, 50);
  assert.equal(d.labels![0].x, 50);
  const solo = [L(0), W(1)];
  ungroupSelection(d, sel);
  alignUnits(d, solo, 'right', { w: 100, h: 128.5 }, null, measure);
  near(itemBox(d, L(0), null, measure).x1, itemBox(d, W(1)).x1);
  alignUnits(d, solo, 'top', { w: 100, h: 128.5 }, null, measure);
  near(itemBox(d, L(0), null, measure).y0, itemBox(d, W(1)).y0);
});

test('distribute spaces unit centres', () => {
  const d = blank();
  distributeUnits(d, [W(0), W(1), W(2)], 'x');
  assert.deepEqual(d.widgets.map(w => w.x), [10, 30, 50]);
});

test('duplicating a group makes a new group', () => {
  const d = blank();
  groupSelection(d, [W(0), W(1)]);
  replicate(d, [W(0), W(1)], [{ dx: 0, dy: 50 }]);
  const g = groupsOf(d);
  assert.equal(g.length, 2);
  assert.equal(g[1].length, 2);
  assert.notDeepEqual(g[0], g[1]);
});

test('addLabel copies the usual label style and can tie to a widget', () => {
  const d = blank();
  d.labels!.push({ text: 'x', x: 0, y: 0, size: 2, font: 'text', color: '@dim' }, { text: 'y', x: 0, y: 0, size: 2, font: 'text', color: '@dim' },
    { text: 'z', x: 0, y: 0, size: 2, font: 'text', color: '@dim' }); // outnumbers blank()'s two unstyled labels
  const i = addLabel(d, 5, 6, 'GAIN', d.widgets[1]);
  assert.deepEqual(d.labels![i], { text: 'GAIN', x: 5, y: 6, size: 2, font: 'text', color: '@dim', for: 'param:B' });
  const j = addLabel(blank(), 1, 2);
  assert.equal(j, 2);
});

test('align to first selected: the first unit stays, the others line up with it', () => {
  const d = blank();
  groupSelection(d, [W(1), W(2)]);       // B (20,30) and C (50,60) as one unit
  const sel = [W(1), W(2), W(0)];        // the group was selected first
  alignUnits(d, sel, 'right', { w: 101.6, h: 128.5 }, null, undefined, true);
  assert.deepEqual([d.widgets[1].x, d.widgets[2].x], [20, 50]);  // key group didn't move
  assert.equal(d.widgets[0].x, 50);                                 // A's right edge meets C's (same footprint)
  alignUnits(d, [W(0), W(1), W(2)], 'top', { w: 101.6, h: 128.5 }, null, undefined, true);
  assert.equal(d.widgets[0].y, 10);                                 // A first now: it stays
  assert.deepEqual([d.widgets[1].y, d.widgets[2].y], [10, 40]);     // group moved as one
});

test('groupWidgets finds every widget placed for an interface entry, lit buttons included for lights', () => {
  const d = blank();
  d.interface.params[0].count = 2;
  d.interface.lights.push({ id: 'L' });
  d.widgets.push({ type: 'param', widget: 'Trimpot', id: 'A', index: 1, x: 30, y: 10 });
  d.widgets.push({ type: 'param', widget: 'VCVButton', id: 'C', x: 40, y: 40, light: { id: 'L', color: 'red' } } as Skin['widgets'][number]);
  d.widgets.push({ type: 'light', widget: 'MediumLight', id: 'L', x: 45, y: 45 });
  assert.deepEqual(groupWidgets(d, 'param', 'A'), [0, 3]);
  assert.deepEqual(groupWidgets(d, 'light', 'L'), [4, 5]);
  assert.deepEqual(groupWidgets(d, 'input', 'A'), []);
});

test('widgetEntries: a widget maps back to its entry, a lit button also to its light, a display to none', () => {
  assert.deepEqual(widgetEntries({ type: 'param', widget: 'Trimpot', id: 'A', index: 1, x: 0, y: 0 }), [{ t: 'param', id: 'A' }]);
  assert.deepEqual(widgetEntries({ type: 'param', widget: 'VCVButton', id: 'C', x: 0, y: 0, light: { id: 'L', color: 'red' } } as Skin['widgets'][number]),
    [{ t: 'param', id: 'C' }, { t: 'light', id: 'L' }]);
  assert.deepEqual(widgetEntries({ type: 'display', widget: 'Screen', x: 0, y: 0, w: 10, h: 10 } as Skin['widgets'][number]), []);
});

test('displayGroups lists displays by id in first-seen order, with their widgets and classes', () => {
  const d = blank();
  const disp = (id: string, widget: string, index?: number) => ({ type: 'display' as const, widget, id, index, x: 0, y: 0, w: 10, h: 5 });
  d.widgets.push(disp('LANE', 'LaneDisplay', 0), disp('DISPLAY_1', 'Display1Widget'), disp('LANE', 'LaneDisplay', 1));
  assert.deepEqual(displayGroups(d), [
    { id: 'LANE', widgets: [3, 5], classes: ['LaneDisplay'] },
    { id: 'DISPLAY_1', widgets: [4], classes: ['Display1Widget'] },
  ]);
  assert.deepEqual(displayGroups(blank()), []);
});
