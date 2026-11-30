// Recolouring SVG artwork: find the colours a file uses and swap them. Works on the text (no DOM), so it runs in
// Node tests and keeps the file otherwise byte-for-byte. Handles fill/stroke/stop-color/flood-color/color as
// attributes and as style/CSS declarations, in #rgb, #rrggbb, #rrggbbaa, rgb()/rgba() and common named forms.

const NAMED: Record<string, string> = {
  black: '#000000', white: '#ffffff', red: '#ff0000', lime: '#00ff00', green: '#008000', blue: '#0000ff',
  yellow: '#ffff00', cyan: '#00ffff', aqua: '#00ffff', magenta: '#ff00ff', fuchsia: '#ff00ff', gray: '#808080',
  grey: '#808080', silver: '#c0c0c0', maroon: '#800000', navy: '#000080', olive: '#808000', purple: '#800080',
  teal: '#008080', orange: '#ffa500',
};

const COLOR_RE = /(?<![\w-])(fill|stroke|stop-color|flood-color|lighting-color|color)(\s*=\s*["']\s*|\s*:\s*)(#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|[a-zA-Z]+\b)/g;

const h2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

/** A colour literal as #rrggbb plus alpha suffix info; null for none/url()/currentColor and the like. */
function parse(v: string): { hex: string; alpha?: string; rgba?: number } | null {
  if (v.startsWith('#')) {
    const s = v.slice(1).toLowerCase();
    if (s.length === 3 || s.length === 4) {
      const hex = '#' + [...s.slice(0, 3)].map(c => c + c).join('');
      return s.length === 4 ? { hex, alpha: s[3] + s[3] } : { hex };
    }
    if (s.length === 6) return { hex: '#' + s };
    if (s.length === 8) return { hex: '#' + s.slice(0, 6), alpha: s.slice(6) };
    return null;
  }
  const m = /^rgba?\(([^)]*)\)$/i.exec(v);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean);
    if (p.length < 3) return null;
    const ch = (x: string) => (x.endsWith('%') ? parseFloat(x) * 2.55 : parseFloat(x));
    const hex = '#' + p.slice(0, 3).map(x => h2(ch(x))).join('');
    return p.length > 3 ? { hex, rgba: parseFloat(p[3]) * (p[3].endsWith('%') ? 0.01 : 1) } : { hex };
  }
  const n = NAMED[v.toLowerCase()];
  return n ? { hex: n } : null;
}

/** Colours used (as lowercase #rrggbb) with how often, most used first. */
export function colorsIn(svg: string): [string, number][] {
  const counts = new Map<string, number>();
  for (const m of svg.matchAll(COLOR_RE)) {
    const c = parse(m[3]);
    if (c) counts.set(c.hex, (counts.get(c.hex) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Hue (degrees), saturation and lightness shifts (-100..100) for every colour not mapped explicitly. */
export interface Adjust { hue: number; sat: number; light: number }
export const NO_ADJUST: Adjust = { hue: 0, sat: 0, light: 0 };
const isNoop = (a?: Adjust) => !a || (!a.hue && !a.sat && !a.light);

function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return '#' + [f(0), f(8), f(4)].map(x => h2(x * 255)).join('');
}

/** Moves a toward 1 (positive t) or 0 (negative t) by |t| percent of the way. */
const shift = (x: number, t: number) => (t >= 0 ? x + (1 - x) * t / 100 : x * (1 + t / 100));

export function adjustColor(hex: string, a: Adjust): string {
  if (isNoop(a)) return hex;
  const [h, s, l] = toHsl(hex);
  return fromHsl((h + a.hue + 360) % 360, shift(s, a.sat), shift(l, a.light));
}

/** The colour `hex` becomes: an explicit mapping, else the adjustment. */
export const targetOf = (hex: string, map: Record<string, string>, adjust?: Adjust) =>
  map[hex] ?? (adjust ? adjustColor(hex, adjust) : hex);

/** Rewrites every colour literal: `map` takes #rrggbb (lowercase) to #rrggbb; alpha is kept. */
export function recolor(svg: string, map: Record<string, string>, adjust?: Adjust): string {
  if (!Object.keys(map).length && isNoop(adjust)) return svg;
  return svg.replace(COLOR_RE, (all, prop: string, sep: string, val: string) => {
    const c = parse(val);
    if (!c) return all;
    const to = targetOf(c.hex, map, adjust).toLowerCase();
    if (to === c.hex) return all;
    let out = to;
    if (c.alpha) out += c.alpha;
    else if (c.rgba !== undefined) out = 'rgba(' + [1, 3, 5].map(i => parseInt(to.slice(i, i + 2), 16)).join(', ') + ', ' + c.rgba + ')';
    return prop + sep + out;
  });
}

/** Adds an XML comment after the XML declaration (or at the start). */
export function withComment(svg: string, text: string): string {
  const c = '<!-- ' + text.replace(/--/g, '-') + ' -->\n';
  const m = /^\s*<\?xml[^>]*\?>\s*/.exec(svg);
  return m ? svg.slice(0, m[0].length) + c + svg.slice(m[0].length) : c + svg;
}
