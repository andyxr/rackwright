// Smart guides: while dragging, line the moving box up with the other items' centres and edges, or space it evenly
// between / after its neighbours. Pure geometry in mm; the canvas draws what this returns.
export interface Box { x0: number; y0: number; x1: number; y1: number }
export type Axis = 'x' | 'y';
/** A guide line: at this coordinate on the axis ('x': a vertical line at x = at), spanning from..to on the other one. */
export interface GuideLine { axis: Axis; at: number; from: number; to: number }
/** An equal gap: the stretch from..to along the axis, drawn at `cross` on the other one. */
export interface GapHint { axis: Axis; from: number; to: number; cross: number }
export interface Hints { lines: GuideLine[]; gaps: GapHint[] }
/** Ruler guides, in mm: x holds the vertical lines' x, y the horizontal lines' y. Saved as skin.editor.guides. */
export interface Guides { x: number[]; y: number[] }
/** The panel's size; centre: false leaves its centre lines out of the snapping. */
export interface Panel { w: number; h: number; centre?: boolean }

/** The skin's ruler guides, whatever state the editor block is in. */
export function guidesOf(skin: { editor?: { [k: string]: unknown } }): Guides {
  const g = skin.editor?.guides as { x?: unknown; y?: unknown } | undefined;
  const nums = (v: unknown) => (Array.isArray(v) ? v.filter((n): n is number => typeof n === 'number' && Number.isFinite(n)) : []);
  return { x: nums(g?.x), y: nums(g?.y) };
}

/** One axis' guides after a drag: the guide at index (null: a new one) put at `at` (null: removed). Sorted, no repeats. */
export function placeGuide(list: number[], index: number | null, at: number | null): number[] {
  const rest = list.filter((_, i) => i !== index);
  return [...new Set(at === null ? rest : [...rest, at])].sort((a, b) => a - b);
}
export interface Snap extends Hints { dx: number; dy: number }

const EPS = 0.002;
const round3 = (v: number) => Math.round(v * 1000) / 1000;
export const shift = (b: Box, dx: number, dy: number): Box => ({ x0: b.x0 + dx, y0: b.y0 + dy, x1: b.x1 + dx, y1: b.y1 + dy });

/** A box seen along one axis: lo..hi on it, plo..phi across it. */
interface Span { lo: number; hi: number; plo: number; phi: number }
const span = (b: Box, axis: Axis): Span => (axis === 'x' ? { lo: b.x0, hi: b.x1, plo: b.y0, phi: b.y1 } : { lo: b.y0, hi: b.y1, plo: b.x0, phi: b.x1 });

/** Something the moving box could snap to: move it by delta and the line or gaps hold. Centres (0) beat edges (1) beat spacing (2). */
interface Match { delta: number; rank: 0 | 1 | 2; of?: number; line?: { at: number; from: number; to: number }; gaps?: [number, number][] }

function axisMatches(box: Box, others: Box[], axis: Axis, panel: Panel, guides: number[]): Match[] {
  const m = span(box, axis), mc = (m.lo + m.hi) / 2, size = m.hi - m.lo;
  const os = others.map(o => span(o, axis));
  const out: Match[] = [];
  const panelLen = axis === 'x' ? panel.w : panel.h, panelAcross = axis === 'x' ? panel.h : panel.w;
  if (panel.centre !== false) out.push({ delta: panelLen / 2 - mc, rank: 0, line: { at: panelLen / 2, from: 0, to: panelAcross } });
  for (const g of guides) {
    const line = { at: g, from: 0, to: panelAcross };
    out.push({ delta: g - mc, rank: 0, line }, { delta: g - m.lo, rank: 1, line }, { delta: g - m.hi, rank: 1, line });
  }
  os.forEach((o, of) => {
    const across = { from: Math.min(m.plo, o.plo), to: Math.max(m.phi, o.phi) };
    const oc = (o.lo + o.hi) / 2;
    out.push({ delta: oc - mc, rank: 0, of, line: { at: oc, ...across } });
    for (const me of [m.lo, m.hi]) for (const oe of [o.lo, o.hi]) out.push({ delta: oe - me, rank: 1, of, line: { at: oe, ...across } });
  });
  // Equal spacing with the neighbours in the same row (or column): between two, or one more step past a pair.
  const row = os.filter(o => o.phi > m.plo + EPS && o.plo < m.phi - EPS);
  const before = row.filter(o => o.hi <= m.lo + EPS).sort((a, b) => b.hi - a.hi);
  const after = row.filter(o => o.lo >= m.hi - EPS).sort((a, b) => a.lo - b.lo);
  const a = before[0], a2 = a && before.find(o => o.hi <= a.lo + EPS);
  const b = after[0], b2 = b && after.find(o => o.lo >= b.hi - EPS);
  if (a && b) {
    const g = (b.lo - a.hi - size) / 2;
    if (g > EPS) out.push({ delta: a.hi + g - m.lo, rank: 2, gaps: [[a.hi, a.hi + g], [b.lo - g, b.lo]] });
  }
  if (a && a2) {
    const g = a.lo - a2.hi;
    if (g > EPS) out.push({ delta: a.hi + g - m.lo, rank: 2, gaps: [[a2.hi, a.lo], [a.hi, a.hi + g]] });
  }
  if (b && b2) {
    const g = b2.lo - b.hi;
    if (g > EPS) out.push({ delta: b.lo - g - m.hi, rank: 2, gaps: [[b.lo - g, b.lo], [b.hi, b2.lo]] });
  }
  return out;
}

function pick(ms: Match[], tol: number): number | null {
  let best: Match | null = null;
  for (const m of ms) {
    if (Math.abs(m.delta) > tol) continue;
    if (!best || m.rank < best.rank || (m.rank === best.rank && Math.abs(m.delta) < Math.abs(best.delta))) best = m;
  }
  return best ? best.delta : null;
}

/** Everything that lines up, or is evenly spaced, with the box where it is. */
export function hintsAt(box: Box, others: Box[], panel: Panel, guides: Guides = { x: [], y: [] }): Hints {
  const lines: GuideLine[] = [], gaps: GapHint[] = [];
  for (const axis of ['x', 'y'] as const) {
    const m = span(box, axis);
    const hits = axisMatches(box, others, axis, panel, guides[axis]).filter(h => Math.abs(h.delta) <= EPS);
    // Two items of one size on one centre share their edges too: the centre line says it all.
    const centred = new Set(hits.filter(h => h.rank === 0).map(h => h.of));
    for (const hit of hits) {
      if (hit.rank === 1 && centred.has(hit.of)) continue;
      if (hit.line) {
        const at = round3(hit.line.at);
        const same = lines.find(l => l.axis === axis && Math.abs(l.at - at) <= EPS);
        if (same) { same.from = Math.min(same.from, hit.line.from); same.to = Math.max(same.to, hit.line.to); }
        else lines.push({ axis, at, from: hit.line.from, to: hit.line.to });
      }
      for (const [from, to] of hit.gaps ?? []) {
        if (!gaps.some(g => g.axis === axis && Math.abs(g.from - from) <= EPS && Math.abs(g.to - to) <= EPS)) gaps.push({ axis, from: round3(from), to: round3(to), cross: round3((m.plo + m.phi) / 2) });
      }
    }
  }
  return { lines, gaps };
}

/**
 * Where a dragged box should land. box0 is the box before the drag, raw the pointer's movement and grid that movement
 * snapped to the grid. On each axis a smart snap within tol wins; otherwise the grid's answer stands. The hints are
 * whatever holds at the landing place, so alignments the grid produced show up too. guides: ruler guides to snap to. locked: an axis the box may not move on.
 */
export function smartSnap(box0: Box, raw: { dx: number; dy: number }, grid: { dx: number; dy: number }, others: Box[], tol: number, panel: Panel, guides: Guides = { x: [], y: [] }, locked?: Axis): Snap {
  const at = shift(box0, raw.dx, raw.dy);
  const sx = pick(axisMatches(at, others, 'x', panel, guides.x), tol), sy = pick(axisMatches(at, others, 'y', panel, guides.y), tol);
  const dx = locked === 'x' ? 0 : sx === null ? grid.dx : round3(raw.dx + sx), dy = locked === 'y' ? 0 : sy === null ? grid.dy : round3(raw.dy + sy);
  return { dx, dy, ...hintsAt(shift(box0, dx, dy), others, panel, guides) };
}

/** A measured stretch: from..to along the axis at `cross`, to a neighbour (centres: their centre-to-centre distance) or to the panel's edge. */
export interface Distance { axis: Axis; from: number; to: number; cross: number; centres?: number }

/**
 * The gaps around a box: on each of its four sides, to the nearest item in its row or column, or to the panel's edge
 * when nothing is in the way.
 */
export function distances(box: Box, others: Box[], panel: Panel): Distance[] {
  const out: Distance[] = [];
  for (const axis of ['x', 'y'] as const) {
    const m = span(box, axis), mc = (m.lo + m.hi) / 2, len = axis === 'x' ? panel.w : panel.h;
    const row = others.map(o => span(o, axis)).filter(o => o.phi > m.plo + EPS && o.plo < m.phi - EPS);
    const before = row.filter(o => o.hi <= m.lo + EPS).sort((a, b) => b.hi - a.hi)[0];
    const after = row.filter(o => o.lo >= m.hi - EPS).sort((a, b) => a.lo - b.lo)[0];
    // Drawn through the middle of what the two share across the axis, so the line touches both.
    const to = (o: Span, from: number, end: number) => out.push({
      axis, from: round3(from), to: round3(end), cross: round3((Math.max(m.plo, o.plo) + Math.min(m.phi, o.phi)) / 2), centres: round3(Math.abs((o.lo + o.hi) / 2 - mc)),
    });
    const edge = (from: number, end: number) => { if (end - from > EPS) out.push({ axis, from: round3(from), to: round3(end), cross: round3((m.plo + m.phi) / 2) }); };
    if (before) to(before, before.hi, m.lo); else edge(0, m.lo);
    if (after) to(after, m.hi, after.lo); else edge(m.hi, len);
  }
  return out;
}
