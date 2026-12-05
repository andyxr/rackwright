import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Skin } from '../src/core/types.ts';
import { layoutSvg, DEFAULT_EXPORT, type ExportAssets } from '../src/editor/exportSvg.ts';

const tracker = (): Skin => JSON.parse(fs.readFileSync(new URL('../examples/Tracker.skin.json', import.meta.url), 'utf8'));
const none: ExportAssets = { pictures: {} };

test('root is millimetres: size and viewBox match the panel', () => {
  const s = tracker();
  const svg = layoutSvg(s, DEFAULT_EXPORT, none);
  const W = Math.round(s.module.hp * 5.08 * 1000) / 1000;
  assert.match(svg, new RegExp('width="' + W + 'mm" height="128.5mm" viewBox="0 0 ' + W + ' 128.5"'));
});

test('controls sit at their skin coordinates, with real-size pictures centred on them', () => {
  const s = tracker();
  const w = s.widgets.find(w => w.type === 'param')!;
  const svg = layoutSvg(s, { ...DEFAULT_EXPORT, guides: false }, { pictures: { [w.widget]: [{ href: 'data:x', w: 8, h: 8 }] } });
  assert.ok(svg.includes('transform="translate(' + w.x + ' ' + w.y + ')'));
  assert.ok(svg.includes('<image x="-4" y="-4" width="8" height="8"'));
  // stored once, used by every widget of that class
  assert.equal((svg.match(/<image /g) ?? []).length, 1);
  assert.equal((svg.match(/<use href="#pic-/g) ?? []).length, s.widgets.filter(o => o.widget === w.widget).length);
});

test('guides: one line per distinct centre x and y; layers are named for Inkscape and SVG-Edit', () => {
  const s: Skin = {
    specVersion: 1, module: { slug: 'T', name: 'T', hp: 10 }, artwork: { src: 'T.svg' },
    interface: { params: [{ id: 'A', count: 3 }], inputs: [], outputs: [], lights: [] },
    widgets: [
      { type: 'param', widget: 'Trimpot', id: 'A', x: 10, y: 20 },
      { type: 'param', widget: 'Trimpot', id: 'A', index: 1, x: 10, y: 30 },
      { type: 'param', widget: 'Trimpot', id: 'A', index: 2, x: 20.5, y: 30 },
    ],
  };
  const svg = layoutSvg(s, { artwork: false, components: true, marks: true, guides: true, labels: false }, none);
  assert.equal((svg.match(/<path d="M[\d.]+ 0V128.5">/g) ?? []).length, 2);   // x = 10, 20.5
  assert.equal((svg.match(/<path d="M0 [\d.]+H50.8">/g) ?? []).length, 2);    // y = 20, 30
  assert.ok(svg.includes('inkscape:groupmode="layer" inkscape:label="Guides"'));
  assert.ok(svg.includes('<title>Guides</title>'));
  assert.ok(svg.includes('id="param-A-2"'));
});

test('text is escaped and artwork is only included when asked', () => {
  const s = tracker();
  s.labels = [{ text: 'A & <B>', x: 1, y: 2 }];
  const svg = layoutSvg(s, DEFAULT_EXPORT, { art: 'data:art', pictures: {} });
  assert.ok(svg.includes('A &amp; &lt;B&gt;'));
  assert.ok(!svg.includes('data:art'));
  assert.ok(layoutSvg(s, { ...DEFAULT_EXPORT, artwork: true }, { art: 'data:art', pictures: {} }).includes('data:art'));
});
