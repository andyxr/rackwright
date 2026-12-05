// Label text widths for aligning by edges, measured with the font the canvas draws them in.
import type { Label } from '../core/types.ts';
import { fontCss } from './fonts.ts';

const PX = 100; // measure big for precision, then scale to the label's size in mm
let ctx: CanvasRenderingContext2D | null | undefined;
const resolved = new Map<string, string>();

/** The family list with the CSS variable fontCss uses resolved (canvas fonts don't read var()). */
function family(key?: string): string {
  const css = fontCss(key);
  let f = resolved.get(css);
  if (f === undefined) {
    const text = getComputedStyle(document.documentElement).getPropertyValue('--font-text').trim() || 'sans-serif';
    f = css.replace('var(--font-text)', text);
    resolved.set(css, f);
  }
  return f;
}

/** Width in mm of a label as the canvas draws it (letter spacing after each character, as SVG does). */
export function measureLabel(l: Label): number {
  ctx ??= document.createElement('canvas').getContext('2d');
  const size = l.size ?? 3;
  const n = [...l.text].length;
  if (!ctx) return n * size * 0.6 + (l.letterSpacing ?? 0) * n;
  ctx.font = PX + 'px ' + family(l.font);
  return (ctx.measureText(l.text).width * size) / PX + (l.letterSpacing ?? 0) * n;
}
