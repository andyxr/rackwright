// Rack ComponentLibrary classes the editor knows how to draw. Layers are SVGs in Rack's res/ComponentLibrary,
// bottom first, served at /rack/ by the dev server (see vite.config.ts). Unknown classes still load and save;
// they're drawn as a placeholder circle.
import type { Kind, Skin } from './types.ts';

export interface ComponentDef {
  cls: string;
  kinds: Kind[];
  group: string;
  layers: string[];
  lit?: boolean;             // has a light inside (createLightParamCentered)
  config?: 'param' | 'switch' | 'button' | 'latch';
  custom?: boolean;          // layers are plugin-root paths, not Rack ComponentLibrary names
}

const knob = (cls: string, layers = [cls + '_bg', cls]): ComponentDef => ({ cls, kinds: ['param'], group: 'Knobs', layers, config: 'param' });

export const COMPONENTS: ComponentDef[] = [
  knob('RoundSmallBlackKnob'), knob('RoundBlackKnob'), knob('RoundLargeBlackKnob'), knob('RoundBigBlackKnob'),
  knob('RoundHugeBlackKnob'), knob('Trimpot'),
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
  { cls: 'CKSSThree', kinds: ['param'], group: 'Switches', layers: ['CKSSThree_0'], config: 'switch' },
  { cls: 'NKK', kinds: ['param'], group: 'Switches', layers: ['NKK_0'], config: 'switch' },
  { cls: 'PJ301MPort', kinds: ['input', 'output'], group: 'Ports', layers: ['PJ301M'] },
  { cls: 'DarkPJ301MPort', kinds: ['input', 'output'], group: 'Ports', layers: ['PJ301M-dark'] },
  { cls: 'CL1362Port', kinds: ['input', 'output'], group: 'Ports', layers: ['CL1362'] },
  { cls: 'TinyLight', kinds: ['light'], group: 'Lights', layers: [] },
  { cls: 'SmallLight', kinds: ['light'], group: 'Lights', layers: [] },
  { cls: 'MediumLight', kinds: ['light'], group: 'Lights', layers: [] },
  { cls: 'LargeLight', kinds: ['light'], group: 'Lights', layers: [] },
];

export const BY_CLASS = new Map(COMPONENTS.map(c => [c.cls, c]));

/** A Rack class, or one of the skin's custom components. */
export function componentDef(skin: Skin | null | undefined, cls: string): ComponentDef | undefined {
  const b = BY_CLASS.get(cls);
  if (b) return b;
  const c = skin?.components?.[cls];
  if (!c) return undefined;
  return {
    cls, kinds: c.kinds, group: 'Custom', layers: c.layers, lit: c.lit, custom: true,
    config: c.kinds.includes('param') ? c.config ?? 'param' : undefined,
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
