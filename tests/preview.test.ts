import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Group, Skin } from '../src/core/types.ts';
import { display, frameOf, knobAngle, logChange, motionOf, paramOf, press, release, turn, valueOf, type Change } from '../src/core/preview.ts';

function skinWith(...params: Group[]): Skin {
  return {
    specVersion: 1, module: { slug: 'T', name: 'T', hp: 10 }, artwork: { src: 'T.svg' },
    interface: { params, inputs: [], outputs: [], lights: [] }, widgets: [],
  };
}
const MODE: Group = { id: 'MODE', name: 'Filter mode', config: { type: 'switch', min: 0, max: 2, labels: ['Low-pass', 'Band-pass', 'High-pass'] } };
const param = (g: Group, index = 0) => paramOf(skinWith(g), g.id, index)!;
const sw = (cls: string, g: Group) => { const m = motionOf(null, cls, g.config); assert.equal(m.kind, 'switch'); return m as Extract<typeof m, { kind: 'switch' }>; };

test('a knob with a switch config steps one integer at a time as it is dragged up', () => {
  const p = param(MODE);
  let pos = valueOf({}, p);
  const seen: number[] = [];
  for (let k = 0; k < 10; k++) { const r = turn(p, pos, -25, false); pos = r.pos; seen.push(r.value); }
  assert.deepEqual(seen, [0, 1, 1, 1, 1, 2, 2, 2, 2, 2]);
  assert.deepEqual(seen.map(v => display(p, v)).filter((s, i, a) => a.indexOf(s) === i), ['Low-pass', 'Band-pass', 'High-pass']);
  assert.equal(turn(p, 2, 200, true).value, 2);
  assert.equal(turn(p, 2, 200, false).value, 0);
});

test('knob angle sweeps Rack\'s 0.83 pi each way, Trimpot 0.75 pi', () => {
  const p = param({ id: 'F', config: { type: 'param', min: -5, max: 5 } });
  const m = motionOf(null, 'RoundBlackKnob', p.config);
  assert.equal(m.kind, 'knob');
  if (m.kind !== 'knob') return;
  assert.deepEqual([knobAngle(m, p, -5), knobAngle(m, p, 0), knobAngle(m, p, 5)], [-149.4, 0, 149.4]);
  const t = motionOf(null, 'Trimpot', p.config);
  if (t.kind === 'knob') assert.equal(knobAngle(t, p, 5), 135);
  assert.deepEqual(m.below.concat(m.rotor!), ['RoundBlackKnob_bg', 'RoundBlackKnob']);
});

test('CKSSThree steps through its positions and wraps from the top to the bottom', () => {
  const g: Group = { id: 'S', config: { type: 'switch', min: 0, max: 2 } };
  const p = param(g), m = sw('CKSSThree', g);
  let v = valueOf({}, p);
  const frames: string[] = [];
  for (let k = 0; k < 4; k++) { v = press(m, p, v); v = release(m, p, v); frames.push(m.frames[frameOf(m, p, v, false)]); }
  assert.deepEqual(frames, ['CKSSThree_1', 'CKSSThree_2', 'CKSSThree_0', 'CKSSThree_1']);
});

test('a momentary button is at max while held and back to min on release', () => {
  const g: Group = { id: 'B', config: { type: 'button' } };
  const p = param(g), m = sw('VCVButton', g);
  const down = press(m, p, valueOf({}, p));
  assert.deepEqual([down, m.frames[frameOf(m, p, down, true)]], [1, 'VCVButton_1']);
  const up = release(m, p, down);
  assert.deepEqual([up, m.frames[frameOf(m, p, up, false)]], [0, 'VCVButton_0']);
});

test('VCVLightLatch toggles its value per press but draws the press; a custom latch draws the value', () => {
  const g: Group = { id: 'L', config: { type: 'button' } };
  const p = param(g), m = sw('VCVLightLatch', g);
  const on = release(m, p, press(m, p, 0));
  assert.deepEqual([on, frameOf(m, p, on, true), frameOf(m, p, on, false)], [1, 1, 0]);
  assert.equal(release(m, p, press(m, p, on)), 0);
  const lib = { specVersion: 1 as const, components: { Lt: { type: 'button' as const, frames: ['a.svg', 'b.svg'], latch: true } } };
  const c = motionOf(lib, 'Lt', g.config);
  if (c.kind === 'switch') assert.deepEqual([c.action, frameOf(c, p, on, false)], ['step', 1]);
});

test('display values follow Rack\'s ParamQuantity: multiplier, base, offset, five significant digits', () => {
  const pct = param({ id: 'R', config: { type: 'param', unit: '%', displayMultiplier: 100 } });
  assert.equal(display(pct, 0.5), '50%');
  const freq = param({ id: 'F', config: { type: 'param', min: -4, max: 4, unit: ' Hz', displayBase: 2, displayMultiplier: 261.6256 } });
  assert.equal(display(freq, 0), '261.63 Hz');
  assert.equal(display(freq, 4), '4186 Hz');
  const big = param({ id: 'G', config: { type: 'param', max: 1e6 } });
  assert.equal(display(big, 123456), '1.2346e+05');
  const log10 = param({ id: 'D', config: { type: 'param', min: 1, max: 100, displayBase: -10, unit: ' dec' } });
  assert.equal(display(log10, 100), '2 dec');
  assert.equal(display(param(MODE), 1), 'Band-pass');
});

test('names fill in {n}, arrays name their enum by offset', () => {
  const p = param({ id: 'LEN', count: 6, name: 'Lane {n} length' }, 2);
  assert.deepEqual([p.enumName, p.name, p.key], ['LEN_PARAM + 2', 'Lane 3 length', 'LEN[2]']);
  assert.equal(param(MODE).enumName, 'MODE_PARAM');
});

test('a stored value is clamped and snapped against the range as it is now', () => {
  const values = { 'MODE[0]': 2 };
  const narrowed = param({ ...MODE, config: { ...MODE.config!, max: 1 } });
  assert.equal(valueOf(values, narrowed), 1);
  const cont = param({ id: 'MODE', config: { type: 'param', min: 0, max: 10, snap: true } });
  assert.equal(valueOf({ 'MODE[0]': 3.6 }, cont), 4);
  assert.equal(valueOf({}, param({ id: 'X', config: { type: 'param', min: 1, max: 3 } })), 1);
});

test('the log keeps one line per knob drag and one per button press or release, newest first, capped', () => {
  const c = (key: string, gesture: number, value: number): Change => ({ key, gesture, what: key, value, shown: String(value) });
  let log: Change[] = [];
  for (const v of [0.1, 0.2, 0.3]) log = logChange(log, c('FREQ', 1, v));
  log = logChange(log, c('B', 2, 1));
  log = logChange(log, c('B', 3, 0));
  assert.deepEqual(log.map(l => l.key + '=' + l.value), ['B=0', 'B=1', 'FREQ=0.3']);
  for (let g = 10; g < 30; g++) log = logChange(log, c('B', g, g % 2));
  assert.equal(log.length, 6);
});
