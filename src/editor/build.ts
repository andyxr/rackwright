// The component builder's model: a draft control, and what saving it writes (SVG files plus a library entry).
// Pure, so it is tested in Node; Builder.tsx is the UI over it.
import { BY_CLASS } from '../core/components.ts';
import { CLASS_RE, DEFAULT_ANGLE, type ControlType, type CustomComponent, type Library } from '../core/library.ts';
import { NO_ADJUST, recolor, withComment, type Adjust } from '../core/recolor.ts';
import { scaleSvg } from '../core/resize.ts';
import { STOCK, STOCK_CREDIT, STOCK_LICENSE, type StockTemplate } from './stock.ts';

/** An SVG: one of Rack's (file stem in res/ComponentLibrary) or the plugin's (path from the plugin root). */
export type Src = { rack: string } | { plugin: string };
export const srcKey = (s: Src) => ('rack' in s ? 'rack:' + s.rack : 'plugin:' + s.plugin);

/** main: knob/port: [svg]; switch/button: its frames. */
export interface Parts { below: Src[]; main: Src[]; above: Src[] }

export interface Draft {
  type: ControlType;
  origin: 'rack' | 'own';
  template: string;          // a STOCK id, used while origin is 'rack'
  own: Parts;                // used while origin is 'own'
  map: Record<string, string>;
  adjust: Adjust;
  scale: number;             // size factor applied to every layer (1: as drawn)
  minAngle: number;
  maxAngle: number;
  latch: boolean;
  lit: boolean;
  shadow: boolean;
  footprint?: number;        // undefined: from the SVG
  name: string;
  external: boolean;
  from?: string;
}

export const OUT_DIR = 'res/components/';
export const STEPS = ['Type', 'Artwork', 'Colours', 'Behaviour', 'Save'] as const;

export const templatesFor = (t: ControlType) => STOCK.filter(s => s.type === t);
export const templateById = (id: string) => STOCK.find(s => s.id === id);
const rack = (stems: string[]): Src[] => stems.map(s => ({ rack: s }));
export const templateParts = (t: StockTemplate): Parts => ({ below: rack(t.below), main: rack(t.main), above: rack(t.above) });

const emptyParts = (type: ControlType): Parts => ({ below: [], main: type === 'switch' ? [{ plugin: '' }, { plugin: '' }] : [{ plugin: '' }], above: [] });

/** Behaviour defaults that come with a template. */
function fromTemplate(d: Draft, t: StockTemplate): Draft {
  return { ...d, template: t.id, minAngle: -(t.angle ?? DEFAULT_ANGLE), maxAngle: t.angle ?? DEFAULT_ANGLE, shadow: t.shadow ?? true };
}

export function newDraft(type: ControlType = 'knob'): Draft {
  const d: Draft = {
    type, origin: 'rack', template: '', own: emptyParts(type), map: {}, adjust: NO_ADJUST, scale: 1,
    minAngle: -DEFAULT_ANGLE, maxAngle: DEFAULT_ANGLE, latch: false, lit: false, shadow: true, name: '', external: false,
  };
  return fromTemplate(d, templatesFor(type)[0]);
}

export const withType = (d: Draft, type: ControlType): Draft =>
  type === d.type ? d : { ...newDraft(type), origin: d.origin, name: d.name, external: d.external };

export const withTemplate = (d: Draft, id: string): Draft => {
  const t = templateById(id);
  return t ? { ...fromTemplate(d, t), map: {}, adjust: NO_ADJUST, scale: 1, footprint: undefined } : d;
};

/** A draft for editing an existing library entry: its own files, no recolouring yet. */
export function draftFrom(name: string, c: CustomComponent): Draft {
  const plugin = (ps?: string[]): Src[] => (ps ?? []).map(p => ({ plugin: p }));
  const main = c.type === 'knob' || c.type === 'port' ? plugin(c.svg ? [c.svg] : []) : plugin(c.frames);
  return {
    ...newDraft(c.type), origin: 'own', own: { below: plugin(c.below), main, above: plugin(c.above) },
    minAngle: c.minAngle ?? -DEFAULT_ANGLE, maxAngle: c.maxAngle ?? DEFAULT_ANGLE, latch: !!c.latch, lit: !!c.lit,
    shadow: c.shadow ?? true, footprint: c.footprint, name, external: !!c.external, from: c.from,
  };
}

export function partsOf(d: Draft): Parts {
  if (d.origin === 'own') return d.own;
  const t = templateById(d.template);
  return t ? templateParts(t) : { below: [], main: [], above: [] };
}

export const allSrcs = (p: Parts) => [...p.below, ...p.main, ...p.above];

/** Why the draft can't leave this step yet (null if it can). */
export function stepProblem(d: Draft, step: number, lib: Library, editing?: string): string | null {
  const p = partsOf(d);
  if (step === 1) {
    if (d.origin === 'rack' && !templateById(d.template)) return 'Pick a component to start from.';
    if (allSrcs(p).some(s => 'plugin' in s && !s.plugin.trim())) return 'Fill in every SVG, or remove the empty ones.';
    if (d.type === 'switch' && p.main.length < 2) return 'A switch needs a picture for each position (at least 2).';
    if (d.type === 'button' && (p.main.length < 1 || p.main.length > 2)) return 'A button has one or two pictures (released, pressed).';
    if ((d.type === 'knob' || d.type === 'port') && p.main.length !== 1) return 'Pick the ' + (d.type === 'knob' ? 'rotating part' : 'jack') + "'s SVG.";
  }
  if (step === 3 && d.type === 'knob' && d.minAngle >= d.maxAngle) return 'The minimum angle must be below the maximum.';
  if (step === 4) {
    const n = d.name.trim();
    if (!n) return 'Give the control a class name.';
    if (!CLASS_RE.test(n)) return 'Class names are letters, digits and _, not starting with a digit.';
    if (BY_CLASS.has(n)) return n + ' is one of Rack\'s own classes.';
    if (n !== editing && n in lib.components) return n + ' is already in the library.';
  }
  return null;
}

/** A layer as it will be written: scaled, then recoloured. */
export const finalSvg = (d: Draft, text: string) => recolor(scaleSvg(text, d.scale), d.map, d.adjust);

export interface Planned { comp: CustomComponent; files: { path: string; text: string }[] }

/**
 * What saving writes. texts: original SVG text per srcKey (all loaded). Rack artwork is always copied into the
 * plugin (with a credit comment); the plugin's own files are only rewritten when recolouring changed them.
 */
export function plan(d: Draft, texts: Record<string, string | null | undefined>, autoFootprint?: number): Planned {
  const name = d.name.trim(), p = partsOf(d);
  const files: Planned['files'] = [];
  const out = (src: Src, file: string): string => {
    const text = texts[srcKey(src)];
    if (text == null) throw new Error('not loaded: ' + srcKey(src));
    const rec = finalSvg(d, text);
    if ('plugin' in src && rec === text) return src.plugin;
    const path = OUT_DIR + file + '.svg';
    files.push({ path, text: 'rack' in src ? withComment(rec, STOCK_CREDIT(src.rack)) : rec });
    return path;
  };
  const n = (base: string, i: number) => base + (i ? i + 1 : '');
  const below = p.below.map((s, i) => out(s, n(name + '_bg', i)));
  const main = p.main.map((s, i) => out(s, d.type === 'knob' || d.type === 'port' ? name : name + '_' + i));
  const above = p.above.map((s, i) => out(s, n(name + '_fg', i)));
  const comp: CustomComponent = { type: d.type };
  if (d.type === 'knob' || d.type === 'port') comp.svg = main[0]; else comp.frames = main;
  if (below.length) comp.below = below;
  if (above.length) comp.above = above;
  const foot = d.footprint ?? autoFootprint;
  if (foot) comp.footprint = Math.round(foot * 100) / 100;
  if (d.type === 'knob') { comp.minAngle = d.minAngle; comp.maxAngle = d.maxAngle; }
  if (d.type === 'button' && d.latch) comp.latch = true;
  if (d.type === 'button' && d.lit) comp.lit = true;
  if (!d.shadow) comp.shadow = false;
  if (d.external) comp.external = true;
  const from = d.origin === 'rack' ? 'VCV ' + d.template + ' (' + STOCK_LICENSE + ')' : d.from;
  if (from) comp.from = from;
  return { comp, files };
}
