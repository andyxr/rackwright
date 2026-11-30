import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adjustColor, colorsIn, recolor, withComment } from '../src/core/recolor.ts';
import { draftFrom, newDraft, plan, srcKey, stepProblem, withTemplate, withType, partsOf } from '../src/editor/build.ts';
import { emptyLibrary } from '../src/core/library.ts';
import { scaleSvg } from '../src/core/resize.ts';
import { makeLibraryValidator } from '../src/core/validate.ts';
import fs from 'node:fs';

const validateLib = makeLibraryValidator(JSON.parse(fs.readFileSync(new URL('../schema/components.schema.json', import.meta.url), 'utf8')));

const SVG = `<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px">
  <sodipodi:namedview bordercolor="#666666" pagecolor="#ffffff"/>
  <linearGradient id="g"><stop offset="0" style="stop-color:#1A1A1A"/><stop offset="1" style="stop-color:#FFF;stop-opacity:.5"/></linearGradient>
  <circle fill="#1A1A1A" stroke="black" r="10"/>
  <path style="fill:rgb(255, 0, 0);stroke:none" fill-opacity="0.5" d="M0 0"/>
  <rect fill="url(#g)" style="fill:#33333380"/>
</svg>`;

test('colorsIn finds paint colours in attributes and styles, not editor metadata', () => {
  const c = Object.fromEntries(colorsIn(SVG));
  assert.equal(c['#1a1a1a'], 2);
  assert.equal(c['#ffffff'], 1);           // the stop, not pagecolor
  assert.equal(c['#000000'], 1);
  assert.equal(c['#ff0000'], 1);
  assert.equal(c['#333333'], 1);
  assert.equal(c['#666666'], undefined);   // bordercolor
});

test('recolor swaps mapped colours and keeps alpha and everything else', () => {
  const out = recolor(SVG, { '#1a1a1a': '#2050a0', '#ff0000': '#00ff00', '#333333': '#abcdef' });
  assert.match(out, /stop-color:#2050a0/);
  assert.match(out, /fill="#2050a0"/);
  assert.match(out, /fill:#abcdef80/);
  assert.match(out, /fill:#00ff00/);
  assert.match(out, /stroke="black"/);      // unmapped stays as written
  assert.match(out, /pagecolor="#ffffff"/);
  assert.equal(recolor(SVG, {}), SVG);
});

test('adjust shifts hue and lightness', () => {
  assert.equal(adjustColor('#ff0000', { hue: 120, sat: 0, light: 0 }), '#00ff00');
  assert.equal(adjustColor('#000000', { hue: 0, sat: 0, light: 100 }), '#ffffff');
  assert.equal(adjustColor('#808080', { hue: 0, sat: 0, light: 0 }), '#808080');
  const out = recolor(SVG, { '#ff0000': '#123456' }, { hue: 0, sat: 0, light: 100 });
  assert.match(out, /fill:#123456/, 'explicit mapping wins over the shift');
  assert.match(out, /fill="#ffffff"/);
});

test('withComment goes after the XML declaration', () => {
  assert.match(withComment(SVG, 'credit -- here'), /^<\?xml version="1.0"\?>\n<!-- credit - here -->\n<svg/);
  assert.match(withComment('<svg/>', 'x'), /^<!-- x -->\n<svg\/>/);
});

const texts = (d: ReturnType<typeof newDraft>) => Object.fromEntries([...partsOf(d).below, ...partsOf(d).main, ...partsOf(d).above].map(s => [srcKey(s), SVG]));

test('a knob from a Rack template: files copied with credit, a valid library entry', () => {
  const d = { ...withTemplate(newDraft('knob'), 'RoundBlackKnob'), name: 'LjKnob', map: { '#1a1a1a': '#2050a0' } };
  const p = plan(d, texts(d), 9.5);
  assert.deepEqual(p.files.map(f => f.path), ['res/components/LjKnob_bg.svg', 'res/components/LjKnob.svg']);
  assert.match(p.files[0].text, /RoundBlackKnob_bg\.svg from VCV Rack's Component Library/);
  assert.match(p.files[1].text, /#2050a0/);
  assert.deepEqual(p.comp, {
    type: 'knob', svg: 'res/components/LjKnob.svg', below: ['res/components/LjKnob_bg.svg'], footprint: 9.5,
    minAngle: -149.4, maxAngle: 149.4, from: 'VCV RoundBlackKnob (CC BY-NC 4.0)',
  });
  assert.deepEqual(validateLib({ specVersion: 1, components: { LjKnob: p.comp } }), []);
});

test('a switch template numbers its frames and keeps the shadow off', () => {
  const d = { ...withTemplate(newDraft('switch'), 'CKSSThree'), name: 'LjSw' };
  const p = plan(d, texts(d));
  assert.deepEqual(p.comp.frames, ['res/components/LjSw_0.svg', 'res/components/LjSw_1.svg', 'res/components/LjSw_2.svg']);
  assert.equal(p.comp.shadow, false);
  assert.deepEqual(validateLib({ specVersion: 1, components: { LjSw: p.comp } }), []);
});

test('own files are referenced in place unless recoloured', () => {
  const comp = { type: 'button' as const, frames: ['res/a.svg', 'res/b.svg'], lit: true, footprint: 6 };
  const d = draftFrom('LjBtn', comp);
  assert.equal(stepProblem(d, 1, emptyLibrary()), null);
  const same = plan(d, texts(d));
  assert.deepEqual(same.files, []);
  assert.deepEqual(same.comp, comp);
  const rec = plan({ ...d, map: { '#ff0000': '#0000ff' } }, texts(d));
  assert.deepEqual(rec.comp.frames, ['res/components/LjBtn_0.svg', 'res/components/LjBtn_1.svg']);
});

test('steps report what is missing', () => {
  const lib = { specVersion: 1 as const, components: { LjKnob: { type: 'knob' as const, svg: 'k.svg' } } };
  const own = { ...withType(newDraft('knob'), 'switch'), origin: 'own' as const };
  assert.match(stepProblem(own, 1, lib)!, /Fill in every SVG/);
  const knob = { ...newDraft('knob'), minAngle: 10, maxAngle: 0 };
  assert.match(stepProblem(knob, 3, lib)!, /minimum angle/);
  assert.match(stepProblem({ ...knob, name: '9x' }, 4, lib)!, /letters, digits/);
  assert.match(stepProblem({ ...knob, name: 'LjKnob' }, 4, lib)!, /already in the library/);
  assert.equal(stepProblem({ ...knob, name: 'LjKnob' }, 4, lib, 'LjKnob'), null);
  assert.match(stepProblem({ ...knob, name: 'Trimpot' }, 4, lib)!, /Rack's own/);
});

test('scaleSvg scales width and height, keeping or adding a viewBox', () => {
  const rack = '<?xml version="1.0"?>\n<svg x="0px" width="28.34759px" height="28.34768px" viewBox="0 0 28.34759 28.34768"><g/></svg>';
  assert.equal(scaleSvg(rack, 1), rack);
  assert.match(scaleSvg(rack, 2), /width="56.69518px" height="56.69536px" viewBox="0 0 28.34759 28.34768"/);
  assert.match(scaleSvg('<svg width="10mm" height="5mm"><g/></svg>', 0.5), /^<svg viewBox="0 0 10 5" width="5mm" height="2.5mm">/);
  assert.match(scaleSvg("<svg viewBox='0 0 20 30'><g/></svg>", 1.5), /width="30".*height="45"|height="45".*width="30"/);
  assert.throws(() => scaleSvg('<svg width="100%" height="100%" viewBox="0 0 1 1"/>', 2), /percentage/);
  assert.throws(() => scaleSvg('<svg><g/></svg>', 2), /no width/);
});

test('a scaled control rewrites every layer, including the plugin\'s own files', () => {
  const d = { ...draftFrom('LjBtn', { type: 'button', frames: ['res/a.svg', 'res/b.svg'] }), scale: 0.5 };
  const p = plan(d, texts(d));
  assert.deepEqual(p.files.map(f => f.path), ['res/components/LjBtn_0.svg', 'res/components/LjBtn_1.svg']);
  assert.match(p.files[0].text, /<svg viewBox="0 0 20 20" [^>]*width="10px" height="10px">/);
  const k = { ...withTemplate(newDraft('knob'), 'RoundBlackKnob'), name: 'LjKnob', scale: 2 };
  assert.ok(plan(k, texts(k)).files.every(f => /width="40px"/.test(f.text)));
  assert.equal(withTemplate(k, 'Trimpot').scale, 1, 'a new template starts at its own size');
});
