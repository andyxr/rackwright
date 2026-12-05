import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Skin } from '../src/core/types.ts';
import { addDisplay, resizeBox } from '../src/editor/ops.ts';
import { check, HP_MM, PANEL_H } from '../src/core/check.ts';

function blank(hp = 10): Skin {
  return {
    specVersion: 1,
    module: { slug: 'T', name: 'T', hp },
    artwork: { src: 'T.svg' },
    interface: { params: [], inputs: [], outputs: [], lights: [] },
    widgets: [],
  };
}

test('addDisplay centres a display on the point and gives it a unique id', () => {
  const d = blank();
  const W = d.module.hp * HP_MM;
  const i = addDisplay(d, W / 2, 60, W, PANEL_H);
  const w = d.widgets[i];
  assert.equal(w.type, 'display');
  assert.equal(w.id, 'DISPLAY_1');
  assert.ok(Math.abs(w.x + w.w! / 2 - W / 2) < 0.01 && Math.abs(w.y + w.h! / 2 - 60) < 0.01);
  addDisplay(d, W / 2, 90, W, PANEL_H);
  assert.equal(d.widgets[1].id, 'DISPLAY_2');
  assert.notEqual(d.widgets[0].widget, d.widgets[1].widget);
  assert.equal(d.interface.params.length + d.interface.lights.length, 0);
});

test('addDisplay keeps the display inside the panel, even on a narrow one', () => {
  for (const hp of [2, 4, 20]) {
    const d = blank(hp);
    const W = hp * HP_MM;
    addDisplay(d, 0, 0, W, PANEL_H);
    addDisplay(d, W + 50, PANEL_H + 50, W, PANEL_H);
    for (const w of d.widgets) {
      assert.ok(w.x >= 0 && w.y >= 0 && w.x + w.w! <= W + 1e-6 && w.y + w.h! <= PANEL_H + 1e-6, JSON.stringify({ hp, w }));
    }
    assert.deepEqual(check(d).errors, []);
  }
});

test('resizeBox moves only the dragged edges, keeps a minimum size and stays on the panel', () => {
  const b = { x: 10, y: 20, w: 30, h: 15 };
  assert.deepEqual(resizeBox(b, 'se', { x: 45, y: 40 }, 100, 128.5), { x: 10, y: 20, w: 35, h: 20 });
  assert.deepEqual(resizeBox(b, 'nw', { x: 5, y: 10 }, 100, 128.5), { x: 5, y: 10, w: 35, h: 25 });
  assert.deepEqual(resizeBox(b, 'n', { x: 999, y: 30 }, 100, 128.5), { x: 10, y: 30, w: 30, h: 5 });
  assert.deepEqual(resizeBox(b, 'w', { x: 80, y: 0 }, 100, 128.5), { x: 39, y: 20, w: 1, h: 15 });
  assert.deepEqual(resizeBox(b, 'e', { x: 500, y: 0 }, 100, 128.5), { x: 10, y: 20, w: 90, h: 15 });
  assert.deepEqual(resizeBox(b, 'sw', { x: -5, y: 200 }, 100, 128.5), { x: 0, y: 20, w: 40, h: 108.5 });
});
