import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkArtwork } from '../src/core/artwork.ts';

const svg = (defs: string, use = 'url(#g)') => '<svg><defs>' + defs + '</defs><rect fill="' + use + '"/></svg>';

test('two-stop gradients are fine', () => {
  assert.deepEqual(checkArtwork(svg('<linearGradient id="g"><stop stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>')), []);
});

test('gradients with more stops are flagged with the colours Rack keeps', () => {
  const w = checkArtwork(svg('<linearGradient id="g"><stop stop-color="#f00"/><stop offset=".5" stop-color="#0f0"/><stop offset="1" style="stop-color: #00f"/></linearGradient>'));
  assert.equal(w.length, 1);
  assert.match(w[0], /#g has 3 stops; Rack draws only the first \(#f00\) and the last \(#00f\)$/);
});

test('a first stop hidden by a coincident one is called out', () => {
  const w = checkArtwork(svg('<linearGradient id="g" x2="1"><stop stop-color="#acc3d4" offset="0"/><stop stop-color="#34d2ff" offset="0"/><stop stop-color="#ddd" offset="0.97"/></linearGradient>'));
  assert.ok(w.some(m => /hidden in the editor/.test(m)));
});

test('fractional bounding-box coordinates are flagged; percentages and userSpaceOnUse are not', () => {
  const two = '<stop stop-color="#fff"/><stop offset="1" stop-color="#000"/>';
  const w = checkArtwork(svg('<linearGradient id="g" x1="0" y1="0" x2="1" y2="0">' + two + '</linearGradient>'));
  assert.equal(w.length, 1);
  assert.match(w[0], /gives x1, y1, x2, y2 as plain numbers/);
  assert.deepEqual(checkArtwork(svg('<linearGradient id="g" x1="0%" x2="100%">' + two + '</linearGradient>')), []);
  assert.deepEqual(checkArtwork(svg('<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" x2="10">' + two + '</linearGradient>')), []);
});

test('unreferenced gradients are ignored', () => {
  assert.deepEqual(checkArtwork(svg('<radialGradient id="g"><stop/><stop/><stop/></radialGradient>', '#123')), []);
});
