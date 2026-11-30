import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Skin } from '../src/core/types.ts';
import { check } from '../src/core/check.ts';
import { colorUses, renameColor, renameFont, fontUses } from '../src/editor/ops.ts';

const tracker = (): Skin => JSON.parse(fs.readFileSync(new URL('../examples/Tracker.skin.json', import.meta.url), 'utf8'));

test('renaming a colour updates labels and lights and keeps key order', () => {
  const s = tracker();
  const uses = colorUses(s, 'roll');
  assert.ok(uses > 0);
  const order = Object.keys(s.theme!.colors!);
  renameColor(s, 'roll', 'cyan');
  assert.equal(colorUses(s, 'roll'), 0);
  assert.equal(colorUses(s, 'cyan'), uses);
  assert.deepEqual(Object.keys(s.theme!.colors!), order.map(k => (k === 'roll' ? 'cyan' : k)));
  assert.deepEqual(check(s).errors, []);
});

test('renaming a font updates labels', () => {
  const s = tracker();
  const n = fontUses(s, 'text');
  renameFont(s, 'text', 'body');
  assert.equal(fontUses(s, 'body'), n);
  assert.deepEqual(check(s).errors, []);
});
