// Rack ComponentLibrary classes the editor knows how to draw. Layers are SVGs in Rack's res/ComponentLibrary,
// bottom first, served at /rack/ by the dev server (see vite.config.ts). Unknown classes still load and save;
// they're drawn as a placeholder circle.
import type { Kind } from './types.ts';
import { configOf, drawLayers, kindsOf, type Library } from './library.ts';

export interface ComponentDef {
  cls: string;
  kinds: Kind[];
  group: string;
  layers: string[];
  lit?: boolean;             // has a light inside (createLightParamCentered)
  config?: 'param' | 'switch' | 'button' | 'latch';
  custom?: boolean;          // layers are plugin-root paths, not Rack ComponentLibrary names
  positions?: number;        // switches: how many positions
  angle?: number;            // knobs: sweep from 12 o'clock each way, degrees
}

// Rack's knobs sweep 0.83 pi each way, Trimpot 0.75 pi.
const knob = (cls: string, layers = [cls + '_bg', cls], angle = 149.4): ComponentDef => ({ cls, kinds: ['param'], group: 'Knobs', layers, config: 'param', angle });

export const COMPONENTS: ComponentDef[] = [
  knob('RoundSmallBlackKnob'), knob('RoundBlackKnob'), knob('RoundLargeBlackKnob'), knob('RoundBigBlackKnob'),
  knob('RoundHugeBlackKnob'), knob('Trimpot', undefined, 135),
  knob('Davies1900hBlackKnob', ['Davies1900hBlack_bg', 'Davies1900hBlack']),
  knob('Davies1900hWhiteKnob', ['Davies1900hWhite_bg', 'Davies1900hWhite']),
  knob('Davies1900hRedKnob', ['Davies1900hRed_bg', 'Davies1900hRed']),
  knob('Rogan1PSWhite', ['Rogan1PS_bg', 'Rogan1PSWhite', 'Rogan1PSWhite_fg']),
  knob('Rogan2PSWhite', ['Rogan2PS_bg', 'Rogan2PSWhite', 'Rogan2PSWhite_fg']),
  knob('Rogan3PSWhite', ['Rogan3PS_bg', 'Rogan3PSWhite', 'Rogan3PSWhite_fg']),
  { cls: 'VCVButton', kinds: ['param'], group: 'Buttons', layers: ['VCVButton_0'], config: 'button' },
  { cls: 'VCVLightButton', kinds: ['param'], group: 'Buttons', layers: ['VCVButton_0'], lit: true, config: 'button' },
  { cls: 'VCVLightLatch', kinds: ['param'], group: 'Buttons', layers: ['VCVButton_0'], lit: true, config: 'latch' },
  { cls: 'VCVBezel', kinds: ['param'], group: 'Buttons', layers: ['VCVBezel'], config: 'button' },
  { cls: 'VCVLightBezel', kinds: ['param'], group: 'Buttons', layers: ['VCVBezel'], lit: true, config: 'button' },
  { cls: 'TL1105', kinds: ['param'], group: 'Buttons', layers: ['TL1105_0'], config: 'button' },
  { cls: 'CKD6', kinds: ['param'], group: 'Buttons', layers: ['CKD6_0'], config: 'button' },
  { cls: 'CKSS', kinds: ['param'], group: 'Switches', layers: ['CKSS_0'], config: 'switch' },
  { cls: 'CKSSThree', kinds: ['param'], group: 'Switches', layers: ['CKSSThree_0'], config: 'switch', positions: 3 },
  { cls: 'NKK', kinds: ['param'], group: 'Switches', layers: ['NKK_0'], config: 'switch', positions: 3 },
  { cls: 'PJ301MPort', kinds: ['input', 'output'], group: 'Ports', layers: ['PJ301M'] },
  { cls: 'DarkPJ301MPort', kinds: ['input', 'output'], group: 'Ports', layers: ['PJ301M-dark'] },
  { cls: 'CL1362Port', kinds: ['input', 'output'], group: 'Ports', layers: ['CL1362'] },
  { cls: 'TinyLight', kinds: ['light'], group: 'Lights', layers: [] },
  { cls: 'SmallLight', kinds: ['light'], group: 'Lights', layers: [] },
  { cls: 'MediumLight', kinds: ['light'], group: 'Lights', layers: [] },
  { cls: 'LargeLight', kinds: ['light'], group: 'Lights', layers: [] },
];

export const BY_CLASS = new Map(COMPONENTS.map(c => [c.cls, c]));

/** A Rack class, or one of the plugin's custom components. */
export function componentDef(lib: Library | null | undefined, cls: string): ComponentDef | undefined {
  const b = BY_CLASS.get(cls);
  if (b) return b;
  const c = lib?.components[cls];
  if (!c) return undefined;
  return {
    cls, kinds: kindsOf(c), group: 'Custom', layers: drawLayers(c), lit: c.type === 'button' && !!c.lit, custom: true,
    config: configOf(c), positions: c.type === 'switch' ? c.frames?.length : undefined,
  };
}

// Light diameters in mm (Rack's TinyLight..LargeLight).
export const LIGHT_MM = { tiny: 1.088, small: 2.176, medium: 3.264, large: 5.179 } as const;

export function lightSize(cls: string, size?: string): number {
  if (size && size in LIGHT_MM) return LIGHT_MM[size as keyof typeof LIGHT_MM];
  const m = /^(Tiny|Small|Medium|Large)Light/.exec(cls);
  return m ? LIGHT_MM[m[1].toLowerCase() as keyof typeof LIGHT_MM] : LIGHT_MM.medium;
}

export const RACK_BASE = '/rack/';
