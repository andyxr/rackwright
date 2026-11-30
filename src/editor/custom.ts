// Custom component layers (plugin-root SVG paths) resolved to URLs, shared with every Glyph.
import { createContext } from 'react';
import type { Skin } from '../core/types.ts';

/** path -> blob URL; undefined while loading, null if not found. */
export type LayerUrls = Record<string, string | null | undefined>;

export const CustomCtx = createContext<{ skin: Skin | null; urls: LayerUrls }>({ skin: null, urls: {} });

export function layerPaths(skin: Skin | null | undefined): string[] {
  return [...new Set(Object.values(skin?.components ?? {}).flatMap(c => c.layers))];
}
