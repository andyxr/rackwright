// The plugin's component library and its SVG layers resolved to URLs, shared with every Glyph.
import { createContext } from 'react';
import { filesOf, type Library } from '../core/library.ts';

/** path -> blob URL; undefined while loading, null if not found. */
export type LayerUrls = Record<string, string | null | undefined>;

/** lib: the loaded library (null if none); ref: its path relative to the skin, for skin.componentLibrary. */
export const CustomCtx = createContext<{ lib: Library | null; urls: LayerUrls; ref?: string }>({ lib: null, urls: {} });

/** Every SVG of every control, switch frames included, so the preview can draw any position. */
export function layerPaths(lib: Library | null | undefined): string[] {
  return [...new Set(Object.values(lib?.components ?? {}).flatMap(filesOf))];
}
