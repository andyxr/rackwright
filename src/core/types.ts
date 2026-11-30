// The skin file, as SPEC.md describes it. schema/skin.schema.json is the authority; these types follow it.
export type Kind = 'param' | 'input' | 'output' | 'light';
export type ListKey = 'params' | 'inputs' | 'outputs' | 'lights';

export interface ParamConfig {
  type: 'param' | 'switch' | 'button';
  min?: number;
  max?: number;
  default?: number;
  unit?: string;
  displayBase?: number;
  displayMultiplier?: number;
  displayOffset?: number;
  snap?: boolean;
  labels?: string[];
}

export interface Group {
  id: string;
  count?: number;
  name?: string;
  names?: string[];
  description?: string;
  config?: ParamConfig;
}

export interface WidgetLight {
  id: string;
  index?: number;
  size?: 'small' | 'medium' | 'large';
  color?: string;
}

export interface Widget {
  type: Kind | 'display';
  widget: string;
  id: string;
  index?: number;
  x: number;
  y: number;
  w?: number;
  h?: number;
  rotation?: number;
  note?: string;
  light?: WidgetLight;
  color?: string;
  size?: 'tiny' | 'small' | 'medium' | 'large';
  interactive?: boolean;
  preview?: string;
}

export interface Label {
  text: string;
  x: number;
  y: number;
  size?: number;
  font?: string;
  color?: string;
  align?: 'left' | 'center' | 'right';
  letterSpacing?: number;
  for?: string;
}

export interface Published {
  version?: string;
  params?: number;
  inputs?: number;
  outputs?: number;
  lights?: number;
}

/** A plugin's own component class, drawn from its SVGs (SPEC "Custom components"). */
export interface CustomComponent {
  kinds: ('param' | 'input' | 'output')[];
  layers: string[];          // SVG paths relative to the plugin root, bottom first
  footprint?: number;        // diameter (mm) for overlap and edge checks
  config?: 'param' | 'switch' | 'button' | 'latch';
  lit?: boolean;             // has a light inside (createLightParamCentered)
}

export interface Skin {
  $schema?: string;
  specVersion: 1;
  module: { slug: string; name: string; hp: number; description?: string; tags?: string[] };
  artwork: { src: string; runtimeLabels?: boolean };
  theme?: { fonts?: Record<string, string>; colors?: Record<string, string> };
  interface: Record<ListKey, Group[]> & { published?: Published };
  widgets: Widget[];
  labels?: Label[];
  components?: Record<string, CustomComponent>;
  editor?: { grid?: number; snap?: boolean; [k: string]: unknown };
}
