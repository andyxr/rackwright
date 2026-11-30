// The plugin's component library (SPEC "Custom components"): its own control classes, shared by every skin in the
// plugin through one file (design/components.json by default). Each entry describes a control as data, so the
// plugin's generator can write the C++ class; `external` marks one whose class is hand-written.
import type { Kind } from './types.ts';

export type ControlType = 'knob' | 'switch' | 'button' | 'port';
export const CONTROL_TYPES: ControlType[] = ['knob', 'switch', 'button', 'port'];

export interface CustomComponent {
  type: ControlType;
  svg?: string;              // knob: the rotating part; port: the jack
  frames?: string[];         // switch, button: one SVG per position (button: released, pressed)
  below?: string[];          // static layers under the moving part, bottom first
  above?: string[];          // static layers over it, bottom first
  footprint?: number;        // diameter (mm) for overlap and edge checks
  minAngle?: number;         // knob: degrees from 12 o'clock, negative is anticlockwise
  maxAngle?: number;
  latch?: boolean;           // button: toggles on each press instead of springing back
  lit?: boolean;             // button: holds a light (createLightParamCentered)
  shadow?: boolean;          // Rack's drop shadow; default true
  external?: boolean;        // the plugin writes this class by hand; generators skip it
  from?: string;             // where the artwork came from (credit), e.g. "VCV RoundBlackKnob"
}

export interface Library {
  $schema?: string;
  specVersion: 1;
  components: Record<string, CustomComponent>;
}

/** Where a new skin's library lives, relative to the plugin root. */
export const LIBRARY_PATH = 'design/components.json';
export const DEFAULT_ANGLE = 150;

export const emptyLibrary = (): Library => ({ specVersion: 1, components: {} });

/** Widget types a control can be used for. */
export const kindsOf = (c: CustomComponent): Kind[] => (c.type === 'port' ? ['input', 'output'] : ['param']);

/** What a new param widget of this control configures. */
export function configOf(c: CustomComponent): 'param' | 'switch' | 'button' | 'latch' | undefined {
  switch (c.type) {
    case 'knob': return 'param';
    case 'switch': return 'switch';
    case 'button': return c.latch ? 'latch' : 'button';
    default: return undefined;
  }
}

/** The SVG whose size sets the widget's box: the rotor, the jack, or the first frame. */
export const mainSvg = (c: CustomComponent): string | undefined => (c.type === 'knob' || c.type === 'port' ? c.svg : c.frames?.[0]);

/** Layers as drawn at rest, bottom first. */
export function drawLayers(c: CustomComponent): string[] {
  const m = mainSvg(c);
  return [...(c.below ?? []), ...(m ? [m] : []), ...(c.above ?? [])];
}

/** Every SVG the control loads. */
export function filesOf(c: CustomComponent): string[] {
  const moving = c.type === 'knob' || c.type === 'port' ? (c.svg ? [c.svg] : []) : (c.frames ?? []);
  return [...new Set([...(c.below ?? []), ...moving, ...(c.above ?? [])])];
}

export const CLASS_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Rules the schema can't express. `rack`: Rack class names, which a custom class shouldn't shadow. */
export function checkLibrary(lib: Library, rack: Set<string> = new Set()): { errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = [];
  for (const [cls, c] of Object.entries(lib.components)) {
    const at = 'components.' + cls;
    if (rack.has(cls)) warnings.push(at + ': shadows the Rack component of the same name');
    if ((c.type === 'knob' || c.type === 'port') && !c.svg) errors.push(at + ': a ' + c.type + ' needs an svg');
    if (c.type === 'switch' && (c.frames?.length ?? 0) < 2) errors.push(at + ': a switch needs at least 2 frames');
    if (c.type === 'button' && !(c.frames?.length)) errors.push(at + ': a button needs a frame');
    if (c.type === 'knob' && (c.minAngle ?? -DEFAULT_ANGLE) >= (c.maxAngle ?? DEFAULT_ANGLE)) errors.push(at + ': minAngle must be below maxAngle');
    if (filesOf(c).some(f => !f.trim())) errors.push(at + ': an SVG path is empty');
    if (!c.footprint) warnings.push(at + ': no footprint (no overlap checks for it)');
  }
  return { errors, warnings };
}

/** Relative path from the folder of `fromFile` to `to` (both '/'-separated, relative to the same root). */
export function relPath(fromFile: string, to: string): string {
  const a = fromFile.split('/').slice(0, -1), b = to.split('/');
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/');
}
