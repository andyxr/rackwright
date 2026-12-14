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
  const withArt = layoutSvg(s, { ...DEFAULT_EXPORT, artwork: true }, { art: 'data:art', pictures: {} });
  assert.ok(withArt.includes('data:art'));
  assert.ok(!withArt.includes('insensitive'), 'no layer is locked');
});

test('SVG artwork is inlined as editable shapes, mapped onto the panel, without id collisions', () => {
  const s = tracker();
  const W = Math.round(s.module.hp * 5.08 * 1000) / 1000;
  const art = { body: ['<rect id="layer-artwork" width="10" height="10"/>', '<path id="p" d="M0 0H5"/>'], box: { x: 0, y: 0, w: W, h: 128.5 }, attrs: '', ids: ['layer-artwork', 'p'] };
  const svg = layoutSvg(s, { ...DEFAULT_EXPORT, artwork: true }, { artSvg: art, art: 'data:art', pictures: {} });
  assert.ok(svg.includes('<rect id="layer-artwork" width="10" height="10"/>'));
  assert.ok(svg.includes('<g id="layer-artwork-2" class="layer" inkscape:groupmode="layer" inkscape:label="Artwork">'));
  assert.ok(!svg.includes('data:art') && !svg.includes('transform="scale'), 'inlined, not an image; mm artwork needs no transform');
  // A px-sized artwork (3x the mm numbers) offset by its viewBox gets scaled and shifted onto the panel.
  const px = { ...art, box: { x: 5, y: 0, w: W * 3, h: 128.5 * 3 }, attrs: ' fill="#123"' };
  const svg2 = layoutSvg(s, { ...DEFAULT_EXPORT, artwork: true }, { artSvg: px, pictures: {} });
  assert.match(svg2, /<g transform="scale\(0\.333\) translate\(-5 0\)" fill="#123">/);
});

test('ruler guides from the editor block go in the Guides layer, solid, those off the panel left out', () => {
  const s: Skin = {
    specVersion: 1, module: { slug: 'T', name: 'T', hp: 10 }, artwork: { src: 'T.svg' },
    interface: { params: [], inputs: [], outputs: [], lights: [] }, widgets: [],
    editor: { guides: { x: [12.5, 999], y: [64] } },
  };
  const svg = layoutSvg(s, DEFAULT_EXPORT, none);
  assert.ok(svg.includes('<path d="M12.5 0V128.5"><title>guide x = 12.5</title></path>'));
  assert.ok(svg.includes('<path d="M0 64H50.8"><title>guide y = 64</title></path>'));
  assert.ok(!svg.includes('guide x = 999'));
  assert.ok(!layoutSvg(s, { ...DEFAULT_EXPORT, guides: false }, none).includes('ruler-guides'));
});
