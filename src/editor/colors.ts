import type { Skin } from '../core/types.ts';

// Rack's stock light colours (SCHEME_*).
export const RACK_COLORS: Record<string, string> = {
  red: '#ed2c24', green: '#90c73e', yellow: '#f9df1c', blue: '#29b2ef', white: '#ffffff',
};

export function resolveColor(c: string | undefined, skin: Skin, fallback: string): string {
  if (!c) return fallback;
  if (c.startsWith('@')) return skin.theme?.colors?.[c.slice(1)] ?? '#ff00ff';
  return RACK_COLORS[c] ?? c;
}
