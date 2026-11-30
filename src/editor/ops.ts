// Edits that touch more than one part of the skin. All mutate a draft (see store.ts).
import type { Kind, Skin, Widget, Group, Label } from '../core/types.ts';
import { KINDS, footprint } from '../core/check.ts';
import { lightSize } from '../core/components.ts';
import type { ComponentDef } from '../core/components.ts';
import type { CanvasSel } from './store.ts';
import type { Library } from '../core/library.ts';

const BASE: Record<string, string> = { param: 'PARAM', input: 'IN', output: 'OUT', light: 'LIGHT' };

export function uniqueId(skin: Skin, base: string): string {
  const used = new Set(Object.values(KINDS).flatMap(k => skin.interface[k].map(g => g.id)));
  for (let n = 1; ; n++) if (!used.has(base + '_' + n)) return base + '_' + n;
}

/** Unique within one list, so a param, its CV input and its light spun off together share an id (FX -> FX_1). */
export function uniqueIn(skin: Skin, t: Kind, base: string): string {
  const used = new Set(skin.interface[KINDS[t]].map(g => g.id));
  for (let n = 1; ; n++) if (!used.has(base + '_' + n)) return base + '_' + n;
}

export const widgetKey = (w: Widget) => w.type + ':' + w.id + '[' + (w.index ?? 0) + ']';

export function labelTarget(l: Label): string | null {
  const m = l.for && /^(\w+):([A-Za-z0-9_]+)(?:\[(\d+)\])?$/.exec(l.for);
  return m ? m[1] + ':' + m[2] + '[' + (m[3] ?? 0) + ']' : null;
}

// Appends a new interface group (never reorders: see SPEC "Interface") and places one widget for it.
/** libRef: the component library path relative to the skin, recorded when a custom component is first used. */
export function addWidget(d: Skin, def: ComponentDef, kind: Kind, x: number, y: number, libRef?: string): number {
  if (def.custom && libRef && !d.componentLibrary) d.componentLibrary = libRef;
  const base = kind === 'param' ? (def.config === 'param' ? 'KNOB' : def.config === 'switch' ? 'SWITCH' : 'BUTTON') : BASE[kind];
  const id = uniqueId(d, base);
  const group: Group = { id, name: id.charAt(0) + id.slice(1).toLowerCase().replace(/_/g, ' ') };
  if (kind === 'param') {
    group.config =
      def.config === 'button' ? { type: 'button' } :
      def.config === 'latch' ? { type: 'switch', min: 0, max: 1, default: 0, labels: ['Off', 'On'] } :
      def.config === 'switch' ? { type: 'switch', min: 0, max: (def.positions ?? 2) - 1, default: 0 } :
      { type: 'param', min: 0, max: 1, default: 0.5 };
  }
  d.interface[KINDS[kind]].push(group);
  const w: Widget = { type: kind, widget: def.cls, id, x, y };
  if (def.lit) {
    d.interface.lights.push({ id, name: group.name + ' light' });
    w.light = { id, color: 'white' };
  }
  if (kind === 'light') w.color = 'red';
  d.widgets.push(w);
  return d.widgets.length - 1;
}

// Removes widgets and labels from the panel. Interface entries stay (they show up as "not on the panel").
export function removeSelected(d: Skin, sel: CanvasSel[]) {
  const wi = new Set(sel.filter(s => s.kind === 'widget').map(s => s.i));
  const li = new Set(sel.filter(s => s.kind === 'label').map(s => s.i));
  d.widgets = d.widgets.filter((_, i) => !wi.has(i));
  if (d.labels) d.labels = d.labels.filter((_, i) => !li.has(i));
}

export function isFrozen(skin: Skin, kind: Kind, id: string): boolean {
  const list = KINDS[kind];
  const n = skin.interface.published?.[list] ?? 0;
  return skin.interface[list].findIndex(g => g.id === id) < n;
}

// Renames an interface group and every widget/light/label reference to it.
export function renameGroup(d: Skin, kind: Kind, from: string, to: string) {
  const g = d.interface[KINDS[kind]].find(g => g.id === from);
  if (!g) return;
  g.id = to;
  for (const w of d.widgets) {
    if (w.type === kind && w.id === from) w.id = to;
    if (kind === 'light' && w.light?.id === from) w.light.id = to;
  }
  for (const l of d.labels ?? []) {
    if (l.for?.startsWith(kind + ':' + from)) l.for = kind + ':' + to + l.for.slice(kind.length + 1 + from.length);
  }
}

export const round3 = (v: number) => Math.round(v * 1000) / 1000;

export function centre(skin: Skin, s: CanvasSel): { x: number; y: number } {
  if (s.kind === 'label') { const l = skin.labels![s.i]; return { x: l.x, y: l.y }; }
  const w = skin.widgets[s.i];
  return w.type === 'display' ? { x: w.x + (w.w ?? 0) / 2, y: w.y + (w.h ?? 0) / 2 } : { x: w.x, y: w.y };
}

export function moveTo(d: Skin, s: CanvasSel, x: number, y: number) {
  const c = centre(d, s);
  const item = s.kind === 'label' ? d.labels![s.i] : d.widgets[s.i];
  item.x = round3(item.x + x - c.x);
  item.y = round3(item.y + y - c.y);
}

// ---- Interface editing. Order is enum order; entries before published[list] are frozen (SPEC "Interface").

export const frozenCount = (skin: Skin, t: Kind) => skin.interface.published?.[KINDS[t]] ?? 0;

export function entryName(g: Group, i: number): string {
  return g.names?.[i] ?? (g.name ?? g.id).replace(/\{n\}/g, String(i + 1)).replace(/\{i\}/g, String(i));
}

/** First enum value of each group in a list (ENUMS(ID, count) packs them). */
export function enumOffsets(list: Group[]): number[] {
  let o = 0;
  return list.map(g => { const r = o; o += g.count ?? 1; return r; });
}

const humanize = (id: string) => id.charAt(0) + id.slice(1).toLowerCase().replace(/_/g, ' ');

export function addGroup(d: Skin, t: Kind): number {
  const id = uniqueId(d, BASE[t]);
  const g: Group = { id, name: humanize(id) };
  if (t === 'param') g.config = { type: 'param', min: 0, max: 1, default: 0.5 };
  const list = d.interface[KINDS[t]];
  list.push(g);
  return list.length - 1;
}

/** Removes an unpublished group and everything placed for it. */
export function deleteGroup(d: Skin, t: Kind, i: number) {
  if (i < frozenCount(d, t)) return;
  const [g] = d.interface[KINDS[t]].splice(i, 1);
  d.widgets = d.widgets.filter(w => !(w.type === t && w.id === g.id));
  if (t === 'light') for (const w of d.widgets) if (w.light?.id === g.id) delete w.light;
  for (const l of d.labels ?? []) if (l.for && (l.for === t + ':' + g.id || l.for.startsWith(t + ':' + g.id + '['))) delete l.for;
}

/** Reorders among unpublished entries only. */
export function moveGroup(d: Skin, t: Kind, i: number, delta: number): number {
  const list = d.interface[KINDS[t]], j = i + delta, n = frozenCount(d, t);
  if (i < n || j < n || j >= list.length) return i;
  [list[i], list[j]] = [list[j], list[i]];
  return j;
}

/** Changes count; per-index names are padded/trimmed and widgets for removed indices go too. */
export function setCount(d: Skin, t: Kind, i: number, n: number) {
  const g = d.interface[KINDS[t]][i];
  n = Math.max(1, Math.round(n));
  if (n > 1) g.count = n; else delete g.count;
  if (g.names) {
    const names = g.names.slice(0, n);
    while (names.length < n) names.push(humanize(g.id) + ' ' + (names.length + 1));
    g.names = names;
  }
  d.widgets = d.widgets.filter(w => !(w.type === t && w.id === g.id && (w.index ?? 0) >= n));
  if (t === 'light') for (const w of d.widgets) if (w.light?.id === g.id && (w.light.index ?? w.index ?? 0) >= n) delete w.light;
}

export function setNaming(d: Skin, t: Kind, i: number, perIndex: boolean) {
  const g = d.interface[KINDS[t]][i];
  if (perIndex && !g.names) {
    g.names = Array.from({ length: g.count ?? 1 }, (_, k) => entryName(g, k));
    delete g.name;
  } else if (!perIndex && g.names) {
    g.name = (g.names[0] ?? humanize(g.id)).replace(/\s*\d+$/, '') + ' {n}';
    delete g.names;
  }
}

/** Where each index of a group sits: widget index, or -1 when unplaced. Lights also count lit buttons. */
export function placements(skin: Skin, t: Kind, id: string, count: number): number[] {
  const at = new Array<number>(count).fill(-1);
  skin.widgets.forEach((w, wi) => {
    if (w.type === t && w.id === id) { const k = w.index ?? 0; if (k < count && at[k] < 0) at[k] = wi; }
    if (t === 'light' && w.light?.id === id) { const k = w.light.index ?? w.index ?? 0; if (k < count && at[k] < 0) at[k] = wi; }
  });
  return at;
}

export function defaultClass(t: Kind, g: Group): string {
  if (t === 'input' || t === 'output') return 'PJ301MPort';
  if (t === 'light') return 'MediumLight';
  return g.config?.type === 'button' ? 'VCVButton' : g.config?.type === 'switch' ? 'CKSS' : 'RoundBlackKnob';
}

/** Puts one interface element on the panel; returns the new widget's index. */
export function placeEntry(d: Skin, t: Kind, id: string, index: number, x: number, y: number): number {
  const g = d.interface[KINDS[t]].find(g => g.id === id)!;
  const w: Widget = { type: t, widget: defaultClass(t, g), id, x: round3(x), y: round3(y) };
  if (index > 0) w.index = index;
  if (t === 'light') w.color = 'red';
  d.widgets.push(w);
  return d.widgets.length - 1;
}

/** Freezes the current interface: from now on these entries can't be renamed, resized, removed or reordered. */
export function markPublished(d: Skin, version: string) {
  d.interface.published = {
    version,
    params: d.interface.params.length, inputs: d.interface.inputs.length,
    outputs: d.interface.outputs.length, lights: d.interface.lights.length,
  };
}

// ---- Duplicate / array. The file stores explicit positions (SPEC "Not in version 1"), so copies are plain widgets;
// what needs care is giving each copy its own interface element.

export interface Offset { dx: number; dy: number }

/**
 * Hands out interface elements for copies, in this order: the group's first unplaced index; else, if the group is
 * unpublished, a new index (count + 1); else (published and full) a new group cloned from it, which later copies extend.
 */
function allocator(d: Skin) {
  const redirect = new Map<string, string>();
  const spunOff: string[] = [];
  const alloc = (t: Kind, id: string): { id: string; index: number } => {
    const target = redirect.get(t + ':' + id) ?? id;
    const list = d.interface[KINDS[t]];
    const gi = list.findIndex(g => g.id === target);
    if (gi < 0) return { id: target, index: 0 }; // dangling reference: copy it as is, the validator reports it
    const g = list[gi], count = g.count ?? 1;
    const free = placements(d, t, target, count).indexOf(-1);
    if (free >= 0) return { id: target, index: free };
    if (gi >= frozenCount(d, t)) { setCount(d, t, gi, count + 1); return { id: target, index: count }; }
    const ng: Group = structuredClone(g);
    ng.id = uniqueIn(d, t, g.id);
    delete ng.count;
    if (ng.names) { ng.name = ng.names[0]; delete ng.names; }
    list.push(ng);
    redirect.set(t + ':' + id, ng.id);
    spunOff.push(KINDS[t] + '.' + g.id + ' -> ' + ng.id);
    return { id: ng.id, index: 0 };
  };
  return { alloc, spunOff };
}

const bumpNumber = (text: string, by: number) => text.replace(/(\d+)(?!.*\d)/, n => String(Number(n) + by));

/**
 * Copies the selection once per offset. Labels tied to a copied widget (label.for) are copied and retargeted.
 * Returns the new items, in creation order.
 */
export function replicate(d: Skin, sel: CanvasSel[], offsets: Offset[], numberLabels = false): CanvasSel[] {
  const { alloc } = allocator(d);
  return replicateWith(d, sel, offsets, numberLabels, alloc);
}

function replicateWith(d: Skin, sel: CanvasSel[], offsets: Offset[], numberLabels: boolean,
  alloc: (t: Kind, id: string) => { id: string; index: number }): CanvasSel[] {
  // Allocate in (group, index) order so copies keep the originals' relative order within each group.
  const srcW = sel.filter(s => s.kind === 'widget').map(s => d.widgets[s.i])
    .sort((a, b) => (a.type + a.id).localeCompare(b.type + b.id) || (a.index ?? 0) - (b.index ?? 0));
  const keys = new Set(srcW.map(widgetKey));
  const labels = d.labels ?? [];
  const selL = new Set(sel.filter(s => s.kind === 'label').map(s => s.i));
  const srcL = labels.filter((l, i) => selL.has(i) || (labelTarget(l) !== null && keys.has(labelTarget(l)!)));
  const out: CanvasSel[] = [];

  offsets.forEach(({ dx, dy }, k) => {
    const map = new Map<string, string>();
    for (const w of srcW) {
      const n: Widget = structuredClone(w);
      n.x = round3(w.x + dx); n.y = round3(w.y + dy);
      if (w.type === 'display') {
        n.index = 1 + Math.max(-1, ...d.widgets.filter(o => o.type === 'display' && o.id === w.id).map(o => o.index ?? 0));
      } else {
        const a = alloc(w.type, w.id);
        n.id = a.id;
        if (a.index) n.index = a.index; else delete n.index;
        if (w.light) {
          const la = alloc('light', w.light.id);
          n.light = { ...w.light, id: la.id, index: la.index };
          if (la.index === (n.index ?? 0)) delete n.light.index;
        }
      }
      map.set(widgetKey(w), widgetKey(n));
      d.widgets.push(n);
      out.push({ kind: 'widget', i: d.widgets.length - 1 });
    }
    for (const l of srcL) {
      const n: Label = structuredClone(l);
      n.x = round3(l.x + dx); n.y = round3(l.y + dy);
      const t = labelTarget(l);
      if (t && map.has(t)) n.for = map.get(t)!;
      else delete n.for; // its widget wasn't copied: a copy tied to the original would move with it
      if (numberLabels) n.text = bumpNumber(n.text, k + 1);
      (d.labels ??= []).push(n);
      out.push({ kind: 'label', i: d.labels.length - 1 });
    }
  });
  return out;
}

/** What replicate() would do, for the UI: count changes, new groups, published groups that spin off. */
export function describeReplicate(skin: Skin, sel: CanvasSel[], offsets: Offset[]): string[] {
  const d = structuredClone(skin);
  const { alloc, spunOff } = allocator(d);
  const made = replicateWith(d, sel, offsets, false, alloc);
  const lines: string[] = [];
  const w = made.filter(m => m.kind === 'widget').length, l = made.length - w;
  lines.push('Adds ' + w + ' widget(s)' + (l ? ' and ' + l + ' label(s)' : '') + '.');
  for (const k of Object.values(KINDS)) {
    for (const g of d.interface[k]) {
      const before = skin.interface[k].find(o => o.id === g.id);
      if (before && (before.count ?? 1) !== (g.count ?? 1)) lines.push(k + '.' + g.id + ': count ' + (before.count ?? 1) + ' -> ' + (g.count ?? 1));
    }
  }
  for (const s of spunOff) lines.push('Published and full, so copies go to a new group: ' + s);
  return lines;
}

/** Bounding box (mm) of canvas items: control footprints, display rects, label anchor points. */
export function bounds(skin: Skin, sel: CanvasSel[], lib?: Library | null): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of sel) {
    if (s.kind === 'label') { const lb = skin.labels![s.i]; x0 = Math.min(x0, lb.x); x1 = Math.max(x1, lb.x); y0 = Math.min(y0, lb.y); y1 = Math.max(y1, lb.y); continue; }
    const w = skin.widgets[s.i];
    if (w.type === 'display') { x0 = Math.min(x0, w.x); y0 = Math.min(y0, w.y); x1 = Math.max(x1, w.x + (w.w ?? 0)); y1 = Math.max(y1, w.y + (w.h ?? 0)); continue; }
    const r = (w.type === 'light' ? lightSize(w.widget, w.size) : footprint(lib, w.widget) ?? 6) / 2;
    x0 = Math.min(x0, w.x - r); x1 = Math.max(x1, w.x + r); y0 = Math.min(y0, w.y - r); y1 = Math.max(y1, w.y + r);
  }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}

/** Row-major grid offsets, excluding the original at (0, 0). */
export function gridOffsets(cols: number, rows: number, sx: number, sy: number): Offset[] {
  const out: Offset[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (r || c) out.push({ dx: round3(c * sx), dy: round3(r * sy) });
  return out;
}

// ---- Theme. Colours are referenced as "@name" from labels, lights and lit buttons; fonts by key from labels.

export function colorUses(skin: Skin, name: string): number {
  const ref = '@' + name;
  return (skin.labels ?? []).filter(l => l.color === ref).length
    + skin.widgets.filter(w => w.color === ref).length
    + skin.widgets.filter(w => w.light?.color === ref).length;
}

export function renameColor(d: Skin, from: string, to: string) {
  const colors = d.theme!.colors!;
  // rebuild to keep the key's position
  d.theme!.colors = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k === from ? to : k, v]));
  const a = '@' + from, b = '@' + to;
  for (const l of d.labels ?? []) if (l.color === a) l.color = b;
  for (const w of d.widgets) {
    if (w.color === a) w.color = b;
    if (w.light?.color === a) w.light.color = b;
  }
}

export const fontUses = (skin: Skin, key: string) => (skin.labels ?? []).filter(l => l.font === key).length;

export function renameFont(d: Skin, from: string, to: string) {
  d.theme!.fonts = Object.fromEntries(Object.entries(d.theme!.fonts!).map(([k, v]) => [k === from ? to : k, v]));
  for (const l of d.labels ?? []) if (l.font === from) l.font = to;
}

// ---- Custom components: keyed by C++ class name; widgets refer to them by `widget`.

export function componentUses(skin: Skin, cls: string): number {
  return skin.widgets.filter(w => w.widget === cls).length;
}

/** Points every widget using custom component `from` at `to` (after a rename in the library). */
export function renameComponent(d: Skin, from: string, to: string) {
  for (const w of d.widgets) if (w.widget === from) w.widget = to;
}

/** Renames a library entry, keeping key order. */
export function renameInLibrary(lib: Library, from: string, to: string): Library {
  return { ...lib, components: Object.fromEntries(Object.entries(lib.components).map(([k, v]) => [k === from ? to : k, v])) };
}

export function uniqueKey(obj: Record<string, unknown> | undefined, base: string): string {
  for (let n = 1; ; n++) if (!obj || !((base + n) in obj)) return base + n;
}
