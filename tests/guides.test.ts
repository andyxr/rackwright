import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smartSnap, hintsAt, guidesOf, placeGuide, distances, type Box } from '../src/editor/guides.ts';

const panel = { w: 100, h: 128.5 };
const sq = (cx: number, cy: number, r = 4): Box => ({ x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r });
const drag = (box: Box, dx: number, dy: number, others: Box[], tol = 1) => smartSnap(box, { dx, dy }, { dx, dy }, others, tol, panel);

test('snaps a centre to another item\'s centre and draws the line through both', () => {
  const r = drag(sq(10, 10), 10.3, 50, [sq(20, 20)]);
  assert.equal(r.dx, 10);
  assert.equal(r.dy, 50);
  assert.deepEqual(r.lines, [{ axis: 'x', at: 20, from: 16, to: 64 }]);
});

test('leaves the grid\'s answer alone when nothing is within reach', () => {
  const r = smartSnap(sq(10, 10), { dx: 3.2, dy: 40.2 }, { dx: 3, dy: 40 }, [sq(20, 20)], 1, panel);
  assert.deepEqual([r.dx, r.dy, r.lines, r.gaps], [3, 40, [], []]);
});

test('a centre within reach beats a nearer edge', () => {
  // Small item near a big one: its right edge is 0.1 from the big one's right edge, its centre 0.8 from the centre.
  const r = drag(sq(0, 50, 2), 20.8, 0, [sq(20, 80, 2.9)]);
  assert.equal(r.dx, 20);
});

test('snaps edges when no centre is within reach', () => {
  const r = drag(sq(0, 50, 2), 26.3, 0, [sq(20, 80, 4)]);
  assert.equal(r.dx, 26);                       // left edge 24 on the other's right edge
  assert.deepEqual(r.lines.map(l => l.at), [24]);
});

test('spaces evenly between two neighbours', () => {
  const r = drag(sq(0, 20), 24.4, 0, [sq(10, 20), sq(40, 20)]);
  assert.equal(r.dx, 25);
  assert.deepEqual(r.gaps, [{ axis: 'x', from: 14, to: 21, cross: 20 }, { axis: 'x', from: 29, to: 36, cross: 20 }]);
});

test('continues a pair\'s spacing past its end', () => {
  const r = drag(sq(0, 20), 34.5, 0, [sq(10, 20), sq(22, 20)]);
  assert.equal(r.dx, 34);
  assert.deepEqual(r.gaps.map(g => [g.from, g.to]), [[14, 18], [26, 30]]);
});

test('ignores neighbours in another row for spacing', () => {
  const r = drag(sq(0, 20), 23.6, 0, [sq(10, 60), sq(40, 60)]);
  assert.equal(r.dx, 23.6);
  assert.deepEqual(r.gaps, []);
});

test('snaps to the panel centre', () => {
  const r = drag(sq(10, 10), 39.7, 0, []);
  assert.equal(r.dx, 40);
  assert.deepEqual(r.lines, [{ axis: 'x', at: 50, from: 0, to: 128.5 }]);
});

test('hintsAt merges lines at the same place', () => {
  const h = hintsAt(sq(20, 50), [sq(20, 10), sq(20, 90)], panel);
  assert.deepEqual(h.lines.filter(l => l.axis === 'x' && l.at === 20), [{ axis: 'x', at: 20, from: 6, to: 94 }]);
});

test('snaps centres and edges to ruler guides, centre first', () => {
  const g = { x: [30], y: [] };
  assert.equal(smartSnap(sq(10, 10), { dx: 20.4, dy: 0 }, { dx: 20.4, dy: 0 }, [], 1, panel, g).dx, 20);   // centre on 30
  assert.equal(smartSnap(sq(10, 10), { dx: 16.3, dy: 0 }, { dx: 16.3, dy: 0 }, [], 1, panel, g).dx, 16);   // right edge on 30
});

test('centre: false leaves the panel centre out', () => {
  const r = smartSnap(sq(10, 10), { dx: 39.7, dy: 0 }, { dx: 39.7, dy: 0 }, [], 1, { ...panel, centre: false });
  assert.deepEqual([r.dx, r.lines], [39.7, []]);
});

test('guidesOf reads the editor block and drops what isn\'t a number', () => {
  assert.deepEqual(guidesOf({}), { x: [], y: [] });
  assert.deepEqual(guidesOf({ editor: { guides: { x: [5, 'a', null, 12.5], y: 'no' } } }), { x: [5, 12.5], y: [] });
});

test('placeGuide adds, moves and removes, sorted without repeats', () => {
  assert.deepEqual(placeGuide([10, 30], null, 20), [10, 20, 30]);
  assert.deepEqual(placeGuide([10, 30], 0, 40), [30, 40]);
  assert.deepEqual(placeGuide([10, 30], 1, null), [10]);
  assert.deepEqual(placeGuide([10, 30], 0, 30), [30]);
});

test('distances: to the nearest neighbour on each side, else to the panel\'s edge', () => {
  // A neighbour to the left (same row) and one below (same column); nothing to the right or above.
  const d = distances(sq(30, 40), [sq(10, 41), sq(2, 40), sq(30, 70, 2), sq(80, 100)], panel);
  assert.deepEqual(d, [
    { axis: 'x', from: 14, to: 26, cross: 40.5, centres: 20 },
    { axis: 'x', from: 34, to: 100, cross: 40 },
    { axis: 'y', from: 0, to: 36, cross: 30 },
    { axis: 'y', from: 44, to: 68, cross: 30, centres: 30 },
  ]);
});

test('distances: nothing to measure to an edge the box sits on or past', () => {
  assert.deepEqual(distances({ x0: 0, y0: 0, x1: 100, y1: 10 }, [], panel), [{ axis: 'y', from: 10, to: 128.5, cross: 50 }]);
});

test('a locked axis stays put, whatever is within reach on it', () => {
  const r = smartSnap(sq(10, 10), { dx: 10.3, dy: 9.8 }, { dx: 10.5, dy: 10 }, [sq(20, 20)], 1, panel, undefined, 'y');
  assert.deepEqual([r.dx, r.dy], [10, 0]);
  assert.deepEqual(r.lines.map(l => l.axis), ['x']);
});
