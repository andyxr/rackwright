// The preview window's model: how each control moves and the value it sends, as Rack does it (componentlibrary.hpp,
// app/Switch.hpp, engine/ParamQuantity.hpp). Interaction comes from the widget class; range and stepping from the config.
import type { ParamConfig, Skin } from './types.ts';
import { BY_CLASS } from './components.ts';
import { DEFAULT_ANGLE, type Library } from './library.ts';
import { entryName } from './check.ts';

/** Layers are Rack ComponentLibrary stems, or plugin-root paths when custom. A missing rotor or no frames: placeholder. */
export type Motion =
  | { kind: 'knob'; custom: boolean; below: string[]; rotor?: string; above: string[]; minDeg: number; maxDeg: number }
  | { kind: 'switch'; custom: boolean; action: 'step' | 'momentary'; frames: string[]; below: string[]; above: string[]; frameFollows: 'value' | 'press' };

export function motionOf(lib: Library | null | undefined, cls: string, config: ParamConfig | undefined): Motion {
  const d = BY_CLASS.get(cls);
  if (d?.config === 'param') {
    const [bg, rotor, ...above] = d.layers, a = d.angle ?? DEFAULT_ANGLE;
    return { kind: 'knob', custom: false, below: [bg], rotor, above, minDeg: -a, maxDeg: a };
  }
  if (d?.config) {
    const f = d.layers[0];
    const frames = f.endsWith('_0') ? Array.from({ length: d.positions ?? 2 }, (_, i) => f.slice(0, -1) + i) : [f];
    // Rack's VCVLightLatch draws the press, not the value; its light shows the value.
    return { kind: 'switch', custom: false, action: d.config === 'button' ? 'momentary' : 'step', frames, below: [], above: [], frameFollows: d.config === 'latch' ? 'press' : 'value' };
  }
  const c = lib?.components[cls];
  if (c?.type === 'knob') return { kind: 'knob', custom: true, below: c.below ?? [], rotor: c.svg, above: c.above ?? [], minDeg: c.minAngle ?? -DEFAULT_ANGLE, maxDeg: c.maxAngle ?? DEFAULT_ANGLE };
  if (c?.type === 'switch' || c?.type === 'button')
    return { kind: 'switch', custom: true, action: c.type === 'button' && !c.latch ? 'momentary' : 'step', frames: c.frames ?? [], below: c.below ?? [], above: c.above ?? [], frameFollows: 'value' };
  const type = config?.type ?? 'param';
  return type === 'param'
    ? { kind: 'knob', custom: false, below: [], above: [], minDeg: -DEFAULT_ANGLE, maxDeg: DEFAULT_ANGLE }
    : { kind: 'switch', custom: false, action: type === 'button' ? 'momentary' : 'step', frames: [], below: [], above: [], frameFollows: 'value' };
}

export interface Param { id: string; index: number; key: string; enumName: string; name: string; min: number; max: number; def: number; stepped: boolean; config: ParamConfig }

export const paramKey = (id: string, index = 0) => id + '[' + index + ']';

export function paramOf(skin: Skin, id: string, index = 0): Param | undefined {
  const g = skin.interface.params.find(g => g.id === id);
  if (!g) return undefined;
  const config = g.config ?? { type: 'param' };
  const min = config.min ?? 0, max = Math.max(min, config.max ?? 1);
  const p = {
    id, index, key: paramKey(id, index), enumName: id + '_PARAM' + ((g.count ?? 1) > 1 ? ' + ' + index : ''), name: entryName(g, index),
    min, max, def: 0, stepped: config.type !== 'param' || !!config.snap, config,
  };
  p.def = clampValue(p, config.default ?? 0);
  return p;
}

export function clampValue(p: Pick<Param, 'min' | 'max' | 'stepped'>, v: number): number {
  const c = Math.min(p.max, Math.max(p.min, v));
  return p.stepped ? Math.min(p.max, Math.max(p.min, Math.round(c))) : c;
}

/** Moved controls only, keyed by paramKey; a missing key is the default. Read through valueOf, so a range edited
 *  since the move can't yield an invalid value. */
export type Values = Record<string, number>;
export const valueOf = (values: Values, p: Param) => clampValue(p, values[p.key] ?? p.def);

export const DRAG_PX = 200;

/** A vertical knob drag by dy screen px (down is positive). pos is the unsnapped position, carried between moves so a
 *  stepped knob still advances one step at a time. */
export function turn(p: Param, pos: number, dy: number, fine: boolean): { pos: number; value: number } {
  const next = Math.min(p.max, Math.max(p.min, pos - dy / DRAG_PX * (p.max - p.min) * (fine ? 0.1 : 1)));
  return { pos: next, value: clampValue(p, next) };
}

export function knobAngle(m: Extract<Motion, { kind: 'knob' }>, p: Param, v: number): number {
  const t = p.max > p.min ? (v - p.min) / (p.max - p.min) : 0.5;
  return m.minDeg + t * (m.maxDeg - m.minDeg);
}

export function press(m: Extract<Motion, { kind: 'switch' }>, p: Param, v: number): number {
  if (m.action === 'momentary') return p.max;
  return v + 1 > p.max ? p.min : v + 1;
}

export const release = (m: Extract<Motion, { kind: 'switch' }>, p: Param, v: number) => (m.action === 'momentary' ? p.min : v);

export function frameOf(m: Extract<Motion, { kind: 'switch' }>, p: Param, v: number, pressed: boolean): number {
  const f = m.frameFollows === 'press' ? (pressed ? 1 : 0) : Math.round(v - p.min);
  return Math.max(0, Math.min(m.frames.length - 1, f));
}

/** C's %.5g, as Rack prints display values. */
function g5(v: number): string {
  if (v === 0) return '0';
  const s = v.toPrecision(5);
  const [mant, exp] = s.split('e');
  const trim = (t: string) => (t.includes('.') ? t.replace(/\.?0+$/, '') : t);
  if (exp === undefined) return trim(mant);
  const e = Number(exp);
  return trim(mant) + 'e' + (e < 0 ? '-' : '+') + String(Math.abs(e)).padStart(2, '0');
}

export function display(p: Param, v: number): string {
  const label = p.config.labels?.[Math.round(v - p.min)];
  if (label !== undefined) return label;
  const b = p.config.displayBase ?? 0;
  const f = b === 0 ? v : b > 0 ? b ** v : Math.log(v) / Math.log(-b);
  return g5(f * (p.config.displayMultiplier ?? 1) + (p.config.displayOffset ?? 0)) + (p.config.unit ?? '');
}

/** One line per gesture: a knob drag keeps rewriting its line, each press and release gets its own. Newest first. */
export interface Change { key: string; gesture: number; what: string; value: number; shown: string }
export const LOG_MAX = 6;  // style.css sizes .debug ol to this many lines

export function logChange(log: Change[], c: Change): Change[] {
  const same = log[0]?.key === c.key && log[0].gesture === c.gesture;
  return [c, ...(same ? log.slice(1) : log)].slice(0, LOG_MAX);
}
