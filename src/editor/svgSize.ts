// Intrinsic size (mm) of Rack component SVGs, loaded once per file. Rack reads SVG units at 75 DPI.
import { useSyncExternalStore } from 'react';

export interface Size { w: number; h: number }
const sizes = new Map<string, Size | null>(); // null: failed to load
const pending = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

function toMm(v: string | null): number | null {
  if (!v) return null;
  const m = /^([\d.]+)\s*(mm|cm|in|px|pt)?$/.exec(v.trim());
  if (!m) return null;
  const n = parseFloat(m[1]);
  switch (m[2]) {
    case 'mm': return n;
    case 'cm': return n * 10;
    case 'in': return n * 25.4;
    case 'pt': return n * 25.4 / 72;
    default: return n * 25.4 / 75;
  }
}

/** Size (mm) of an SVG document's text, as Rack reads it; null if it has none. */
export function svgTextSize(text: string): Size | null {
  const svg = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  let w = toMm(svg.getAttribute('width')), h = toMm(svg.getAttribute('height'));
  const vb = svg.getAttribute('viewBox')?.split(/[\s,]+/).map(Number);
  if ((w == null || h == null) && vb?.length === 4) { w = vb[2] * 25.4 / 75; h = vb[3] * 25.4 / 75; }
  return w != null && h != null ? { w, h } : null;
}

async function load(url: string) {
  let size: Size | null = null;
  try {
    const res = await fetch(url);
    if (res.ok) size = svgTextSize(await res.text());
  } catch { /* stays null: drawn as a placeholder */ }
  sizes.set(url, size);
  version++;
  listeners.forEach(l => l());
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** undefined while loading, null if the file is missing. */
export function useSvgSizes(urls: string[]): (Size | null | undefined)[] {
  useSyncExternalStore(subscribe, () => version);
  return urls.map(u => {
    if (!sizes.has(u) && !pending.has(u)) { pending.add(u); void load(u); }
    return sizes.get(u);
  });
}
