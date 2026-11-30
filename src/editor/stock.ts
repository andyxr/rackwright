// VCV Rack's own controls, as starting points for the component builder (layers in Rack's res/ComponentLibrary,
// served at /rack/). Angles and shadows follow componentlibrary.hpp. The artwork is (c) VCV, CC BY-NC 4.0.
import type { ControlType } from '../core/library.ts';

export interface StockTemplate {
  id: string;                // the Rack class it copies
  type: ControlType;
  below: string[];           // file stems, bottom first
  main: string[];            // knob/port: [svg]; switch/button: frames
  above: string[];
  angle?: number;            // knob: +-degrees
  shadow?: boolean;
}

const RACK_ANGLE = 149.4;    // 0.83 pi
const knob = (id: string, stem = id, angle = RACK_ANGLE): StockTemplate => ({ id, type: 'knob', below: [stem + '_bg'], main: [stem], above: [], angle });
const rogan = (id: string, bg: string): StockTemplate => ({ id, type: 'knob', below: [bg], main: [id], above: [id + '_fg'], angle: RACK_ANGLE });
const frames = (stem: string, n: number) => Array.from({ length: n }, (_, i) => stem + '_' + i);

export const STOCK: StockTemplate[] = [
  knob('RoundSmallBlackKnob'), knob('RoundBlackKnob'), knob('RoundLargeBlackKnob'), knob('RoundBigBlackKnob'), knob('RoundHugeBlackKnob'),
  knob('Trimpot', 'Trimpot', 135),
  knob('Davies1900hBlackKnob', 'Davies1900hBlack'), knob('Davies1900hWhiteKnob', 'Davies1900hWhite'), knob('Davies1900hRedKnob', 'Davies1900hRed'),
  knob('Davies1900hLargeBlackKnob', 'Davies1900hLargeBlack'), knob('Davies1900hLargeWhiteKnob', 'Davies1900hLargeWhite'),
  rogan('Rogan1PSWhite', 'Rogan1PS_bg'), rogan('Rogan2PSWhite', 'Rogan2PS_bg'), rogan('Rogan3PSWhite', 'Rogan3PS_bg'),
  rogan('Rogan5PSGray', 'Rogan5PS_bg'), rogan('Rogan6PSWhite', 'Rogan6PS_bg'), rogan('Rogan2SGray', 'Rogan2S_bg'),
  knob('BefacoBigKnob', 'BefacoBigKnob', 135),
  { id: 'BefacoTinyKnob', type: 'knob', below: ['BefacoTinyKnobWhite_bg'], main: ['BefacoTinyPointBlack'], above: [], angle: 144 },
  knob('SynthTechAlco', 'SynthTechAlco', 147.6),

  { id: 'CKSS', type: 'switch', below: [], main: frames('CKSS', 2), above: [], shadow: false },
  { id: 'CKSSThree', type: 'switch', below: [], main: frames('CKSSThree', 3), above: [], shadow: false },
  { id: 'CKSSThreeHorizontal', type: 'switch', below: [], main: frames('CKSSThreeHorizontal', 3), above: [], shadow: false },
  { id: 'NKK', type: 'switch', below: [], main: frames('NKK', 3), above: [], shadow: false },
  { id: 'BefacoSwitch', type: 'switch', below: [], main: frames('BefacoSwitch', 3), above: [] },

  { id: 'VCVButton', type: 'button', below: [], main: frames('VCVButton', 2), above: [] },
  { id: 'TL1105', type: 'button', below: [], main: frames('TL1105', 2), above: [] },
  { id: 'CKD6', type: 'button', below: [], main: frames('CKD6', 2), above: [] },
  { id: 'BefacoPush', type: 'button', below: [], main: frames('BefacoPush', 2), above: [] },
  { id: 'VCVBezel', type: 'button', below: [], main: ['VCVBezel'], above: [] },
  { id: 'PB61303', type: 'button', below: [], main: ['PB61303'], above: [] },

  { id: 'PJ301MPort', type: 'port', below: [], main: ['PJ301M'], above: [] },
  { id: 'DarkPJ301MPort', type: 'port', below: [], main: ['PJ301M-dark'], above: [] },
  { id: 'CL1362Port', type: 'port', below: [], main: ['CL1362'], above: [] },
  { id: 'PJ3410Port', type: 'port', below: [], main: ['PJ3410'], above: [] },
];

export const STOCK_LICENSE = 'CC BY-NC 4.0';
export const STOCK_CREDIT = (file: string) =>
  'Based on ' + file + '.svg from VCV Rack\'s Component Library, (c) VCV, licensed CC BY-NC 4.0 (https://creativecommons.org/licenses/by-nc/4.0/). Recoloured in rack-skin-editor.';
