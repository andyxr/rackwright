// The rules a JSON Schema can't express. Pure: shared by tools/validate.mjs (Node) and the editor (browser).
import type { Kind, ListKey, Group, Skin } from './types.ts';
import { checkLibrary, kindsOf, type Library } from './library.ts';
import { BY_CLASS } from './components.ts';

export const HP_MM = 5.08, PANEL_H = 128.5;

// Footprint diameters (mm) of common Rack components, for overlap and bounds checks.
export const FOOT: Record<string, number> = {
  PJ301MPort: 8.03, DarkPJ301MPort: 8.03, CL1362Port: 8.0,
  RoundSmallBlackKnob: 7.68, RoundBlackKnob: 10.0, RoundLargeBlackKnob: 12.7, RoundBigBlackKnob: 18.0, RoundHugeBlackKnob: 25.4,
  Trimpot: 6.05, VCVButton: 6.1, VCVLightButton: 6.1, VCVLightLatch: 6.1, VCVBezel: 7.4, VCVLightBezel: 7.4,
};

/** Footprint diameter (mm) of a Rack class or a custom component; undefined if unknown. */
export function footprint(lib: Library | null | undefined, cls: string): number | undefined {
  return FOOT[cls] ?? lib?.components[cls]?.footprint;
}

export const KINDS: Record<Kind, ListKey> = { param: 'params', input: 'inputs', output: 'outputs', light: 'lights' };

/** An entry's display name: its own from names, else name with {n} (from 1) or {i} (from 0) filled in. */
export function entryName(g: Group, i: number): string {
  return g.names?.[i] ?? (g.name ?? g.id).replace(/\{n\}/g, String(i + 1)).replace(/\{i\}/g, String(i));
}

export interface CheckResult { errors: string[]; warnings: string[] }

/** lib: the component library spec.componentLibrary points at, when it could be loaded. */
export function check(spec: Skin, older?: Skin | null, lib?: Library | null): CheckResult {
  const errors: string[] = [], warnings: string[] = [];
  const groups = {} as Record<Kind, Map<string, Group>>;
  for (const [t, k] of Object.entries(KINDS) as [Kind, ListKey][]) {
    groups[t] = new Map();
    for (const g of spec.interface[k]) {
      if (groups[t].has(g.id)) errors.push(k + ': duplicate id ' + g.id);
      groups[t].set(g.id, g);
      const n = g.count || 1;
      if (g.names && g.names.length !== n) errors.push(k + '.' + g.id + ': names has ' + g.names.length + ' entries, count is ' + n);
      if (g.config && g.config.type === 'switch' && g.config.labels) {
        const pos = (g.config.max ?? 1) - (g.config.min ?? 0) + 1;
        if (g.config.labels.length !== pos) warnings.push('params.' + g.id + ': ' + g.config.labels.length + ' labels for ' + pos + ' switch positions');
      }
    }
  }
  const colors = spec.theme?.colors || {};
  const fonts = spec.theme?.fonts || {};
  const colorOk = (c: string | undefined, where: string) => {
    if (typeof c === 'string' && c.startsWith('@') && !(c.slice(1) in colors)) errors.push(where + ': unknown colour ' + c);
  };

  const W = spec.module.hp * HP_MM, placed = new Set<string>();
  const ref = (t: Kind, id: string, index: number | undefined, where: string) => {
    const g = groups[t].get(id);
    if (!g) { errors.push(where + ': no ' + KINDS[t] + ' entry ' + id); return; }
    if ((index || 0) >= (g.count || 1)) errors.push(where + ': index ' + index + ' out of range (count ' + (g.count || 1) + ')');
    const key = t + ':' + id + '[' + (index || 0) + ']';
    if (placed.has(key)) errors.push(where + ': ' + key + ' placed twice');
    placed.add(key);
  };
  const circles: { x: number; y: number; r: number; where: string }[] = [];
  spec.widgets.forEach((w, i) => {
    const where = 'widgets[' + i + '] ' + w.type + ':' + w.id + (w.index !== undefined ? '[' + w.index + ']' : '');
    if (w.type === 'display') {
      if (w.x < 0 || w.y < 0 || w.x + (w.w ?? 0) > W + 1e-6 || w.y + (w.h ?? 0) > PANEL_H + 1e-6) errors.push(where + ': outside the panel');
      return;
    }
    ref(w.type, w.id, w.index, where);
    if (w.light) { ref('light', w.light.id, w.light.index ?? w.index, where + ' light'); colorOk(w.light.color, where); }
    if (w.color) colorOk(w.color, where);
    const custom = lib?.components[w.widget];
    if (custom && !kindsOf(custom).includes(w.type)) warnings.push(where + ': ' + w.widget + ' is a ' + custom.type + ', not for ' + w.type + 's');
    if (custom && !spec.componentLibrary) errors.push(where + ': uses ' + w.widget + ' from the component library, but componentLibrary is not set');
    const d = footprint(lib, w.widget);
    if (!d) {
      warnings.push(where + ': ' + (custom ? 'custom component ' + w.widget + ' has no footprint' : 'unknown component ' + w.widget) + ' (no footprint checks)');
      return;
    }
    const r = d / 2;
    if (w.x - r < 0 || w.y - r < 0 || w.x + r > W + 1e-6 || w.y + r > PANEL_H + 1e-6) errors.push(where + ': footprint crosses the panel edge');
    for (const c of circles) {
      const dist = Math.hypot(c.x - w.x, c.y - w.y);
      if (dist < c.r + r - 1e-6) errors.push(where + ': overlaps ' + c.where + ' by ' + (c.r + r - dist).toFixed(2) + ' mm');
    }
    circles.push({ x: w.x, y: w.y, r, where });
  });
  for (const [t, m] of Object.entries(groups) as [Kind, Map<string, Group>][])
    for (const g of m.values())
      for (let i = 0; i < (g.count || 1); i++)
        if (!placed.has(t + ':' + g.id + '[' + i + ']')) warnings.push(KINDS[t] + '.' + g.id + '[' + i + '] is not on the panel');

  if (lib) {
    const r = checkLibrary(lib, new Set(BY_CLASS.keys()));
    errors.push(...r.errors);
    warnings.push(...r.warnings);
  }

  (spec.labels || []).forEach((l, i) => {
    colorOk(l.color, 'labels[' + i + ']');
    if (l.font && !(l.font in fonts)) errors.push('labels[' + i + ']: unknown font ' + l.font);
  });

  const pub = spec.interface.published || {};
  for (const k of Object.values(KINDS))
    if ((pub[k] || 0) > spec.interface[k].length) errors.push('published.' + k + ' = ' + pub[k] + ' but only ' + spec.interface[k].length + ' entries');
  if (older) {
    const op = older.interface.published || {};
    for (const k of Object.values(KINDS)) {
      const n = op[k] || 0;
      if ((pub[k] || 0) < n) errors.push('published.' + k + ' shrank from ' + n);
      for (let i = 0; i < n; i++) {
        const a = older.interface[k][i], b = spec.interface[k][i];
        if (!b || a.id !== b.id || (a.count || 1) !== (b.count || 1))
          errors.push(k + '[' + i + '] was published as ' + a.id + 'x' + (a.count || 1) + ', now ' + (b ? b.id + 'x' + (b.count || 1) : 'missing') + ': saved patches would break');
      }
    }
  }
  return { errors, warnings };
}
