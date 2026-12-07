// Checks on the panel artwork SVG itself. Pure (string in, messages out): shared by tools/validate.mjs and the editor.

/** Warnings about artwork features VCV Rack draws differently from a browser. */
export function checkArtwork(svg: string): string[] {
  const warnings: string[] = [];
  const re = /<(linear|radial)Gradient\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1Gradient>)/g;
  for (const m of svg.matchAll(re)) {
    const id = attr(m[2], 'id');
    if (id && !used(svg, id)) continue; // svgedit leaves orphans in <defs>; they're never drawn
    const stops = [...(m[3] ?? '').matchAll(/<stop\b([^>]*)>/g)].map(s => ({
      color: attr(s[1], 'stop-color') ?? style(s[1], 'stop-color') ?? '#000000',
      offset: offsetOf(attr(s[1], 'offset')),
    }));
    const units = attr(m[2], 'gradientUnits');
    if (units !== 'userSpaceOnUse') {
      const bare = ['x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'fx', 'fy'].filter(k => /^\s*[-+]?[\d.]+(e[-+]?\d+)?\s*$/i.test(attr(m[2], k) ?? 'x'));
      // Rack's nanosvg reads bare numbers as user-space coordinates even in objectBoundingBox mode, so x2="1" means 1 mm, not the shape's width.
      if (bare.length) warnings.push('artwork: ' + m[1] + ' gradient ' + (id ? '#' + id : '(no id)') + ' gives ' + bare.join(', ') +
        ' as plain numbers; Rack reads those as absolute positions, not fractions of the shape. Use percentages (e.g. x2="100%")');
    }
    if (stops.length <= 2) continue;
    // Rack (src/window/Svg.cpp) hands NanoVG a two-colour gradient: stops[0] and stops[n-1], at the ends.
    const first = stops[0], last = stops[stops.length - 1];
    let msg = 'artwork: ' + m[1] + ' gradient ' + (id ? '#' + id : '(no id)') + ' has ' + stops.length +
      ' stops; Rack draws only the first (' + first.color + ') and the last (' + last.color + ')';
    if (stops[1].offset <= first.offset) msg += '. Its first stop is hidden in the editor by the next one at the same offset, but Rack shows it';
    warnings.push(msg);
  }
  return warnings;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const attr = (attrs: string, name: string) => new RegExp('(?:^|\\s)' + esc(name) + '\\s*=\\s*(["\'])(.*?)\\1').exec(attrs)?.[2];
const style = (attrs: string, prop: string) => {
  const s = attr(attrs, 'style');
  return s ? new RegExp('(?:^|;)\\s*' + esc(prop) + '\\s*:\\s*([^;]+)').exec(s)?.[1].trim() : undefined;
};
const offsetOf = (v: string | undefined) => (!v ? 0 : v.trim().endsWith('%') ? parseFloat(v) / 100 : parseFloat(v) || 0);
const used = (svg: string, id: string) => new RegExp('url\\(\\s*["\']?#' + esc(id) + '["\']?\\s*\\)|href\\s*=\\s*["\']#' + esc(id) + '["\']').test(svg);
