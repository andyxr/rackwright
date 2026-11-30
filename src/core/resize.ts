// Resizing SVG artwork: scale the root <svg>'s width and height, keeping (or adding) a viewBox so the drawing scales
// with them. Rack (nanosvg) and browsers both map the viewBox onto width x height. Text-based, like recolor.ts.

const ROOT_RE = /<svg\b[^>]*>/;
const num = (s: string) => /^\s*([\d.]+(?:e[-+]?\d+)?)\s*([a-z%]*)\s*$/i.exec(s);
const fmt = (n: number) => String(Math.round(n * 1e5) / 1e5);

/** The SVG scaled by factor f (1 returns it unchanged). Throws if the root has no usable width/height or viewBox. */
export function scaleSvg(svg: string, f: number): string {
  if (Math.abs(f - 1) < 1e-9) return svg;
  const m = ROOT_RE.exec(svg);
  if (!m) throw new Error('not an SVG');
  let tag = m[0];
  const attr = (name: string) => new RegExp('(\\s' + name + '\\s*=\\s*)(["\'])([^"\']*)\\2').exec(tag);
  const w = attr('width'), h = attr('height'), vb = attr('viewBox');
  const wn = w && num(w[3]), hn = h && num(h[3]);
  if (wn && wn[2] === '%' || hn && hn[2] === '%') throw new Error('percentage sizes can\'t be scaled');
  if (!vb) {
    if (!wn || !hn) throw new Error('the SVG has no width/height or viewBox');
    tag = tag.replace(/<svg\b/, '<svg viewBox="0 0 ' + wn[1] + ' ' + hn[1] + '"');
  }
  const vbv = vb?.[3].trim().split(/[\s,]+/).map(Number);
  const set = (name: string, a: RegExpExecArray | null, n: RegExpExecArray | null, fallback?: number) => {
    if (a && n) tag = tag.replace(a[0], a[1] + a[2] + fmt(parseFloat(n[1]) * f) + n[2] + a[2]);
    else if (fallback !== undefined) tag = tag.replace(/<svg\b/, '<svg ' + name + '="' + fmt(fallback * f) + '"');
  };
  set('width', w, wn, vbv?.[2]);
  set('height', h, hn, vbv?.[3]);
  return svg.slice(0, m.index) + tag + svg.slice(m.index + m[0].length);
}
