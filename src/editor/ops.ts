// Edits that touch more than one part of the skin. All mutate a draft (see store.ts).
import type { Kind, Skin, Widget, Group, Label } from '../core/types.ts';
import { KINDS } from '../core/check.ts';
import type { ComponentDef } from '../core/components.ts';
import type { CanvasSel } from './store.ts';

const BASE: Record<string, string> = { param: 'PARAM', input: 'IN', output: 'OUT', light: 'LIGHT' };

export function uniqueId(skin: Skin, base: string): string {
  const used = new Set(Object.values(KINDS).flatMap(k => skin.interface[k].map(g => g.id)));
  for (let n = 1; ; n++) if (!used.has(base + '_' + n)) return base + '_' + n;
}

export const widgetKey = (w: Widget) => w.type + ':' + w.id + '[' + (w.index ?? 0) + ']';

export function labelTarget(l: Label): string | null {
  const m = l.for && /^(\w+):([A-Za-z0-9_]+)(?:\[(\d+)\])?$/.exec(l.for);
  return m ? m[1] + ':' + m[2] + '[' + (m[3] ?? 0) + ']' : null;
}

// Appends a new interface group (never reorders: see SPEC "Interface") and places one widget for it.
export function addWidget(d: Skin, def: ComponentDef, kind: Kind, x: number, y: number): number {
  const base = kind === 'param' ? (def.group === 'Knobs' ? 'KNOB' : def.group === 'Switches' ? 'SWITCH' : 'BUTTON') : BASE[kind];
  const id = uniqueId(d, base);
  const group: Group = { id, name: id.charAt(0) + id.slice(1).toLowerCase().replace(/_/g, ' ') };
  if (kind === 'param') {
    group.config =
      def.config === 'button' ? { type: 'button' } :
      def.config === 'latch' ? { type: 'switch', min: 0, max: 1, default: 0, labels: ['Off', 'On'] } :
      def.config === 'switch' ? { type: 'switch', min: 0, max: def.cls === 'CKSSThree' ? 2 : 1, default: 0 } :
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
