// Edits that touch more than one part of the skin. All mutate a draft (see store.ts).
import type { Kind, Skin, Widget, Group, Label, ParamConfig } from '../core/types.ts';
import { entryName, KINDS, footprint } from '../core/check.ts';
import { COMPONENTS, componentDef, lightSize } from '../core/components.ts';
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

/** What a new param on this control configures. */
function startConfig(def: ComponentDef): ParamConfig {
  return def.config === 'button' ? { type: 'button' } :
    def.config === 'latch' ? { type: 'switch', min: 0, max: 1, default: 0, labels: ['Off', 'On'] } :
    def.config === 'switch' ? { type: 'switch', min: 0, max: (def.positions ?? 2) - 1, default: 0 } :
    { type: 'param', min: 0, max: 1, default: 0.5 };
}

// Appends a new interface group (never reorders: see SPEC "Interface") and places one widget for it.
/** libRef: the component library path relative to the skin, recorded when a custom component is first used. */
export function addWidget(d: Skin, def: ComponentDef, kind: Kind, x: number, y: number, libRef?: string): number {
  if (def.custom && libRef && !d.componentLibrary) d.componentLibrary = libRef;
  const base = kind === 'param' ? (def.config === 'param' ? 'KNOB' : def.config === 'switch' ? 'SWITCH' : 'BUTTON') : BASE[kind];
  const id = uniqueId(d, base);
  const group: Group = { id, name: id.charAt(0) + id.slice(1).toLowerCase().replace(/_/g, ' ') };
  if (kind === 'param') group.config = startConfig(def);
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

/**
 * Adds a code-drawn display (SPEC: Displays) centred on x, y, kept inside the panel, and returns its index. It is not an
 * interface entry; its id is unique among displays and its class is a placeholder the module author renames.
 */
export function addDisplay(d: Skin, x: number, y: number, panelW: number, panelH: number): number {
  const w = Math.min(30, Math.max(5, panelW - 4)), h = 15;
  const used = new Set(d.widgets.filter(o => o.type === 'display').map(o => o.id));
  let n = 1;
  while (used.has('DISPLAY_' + n)) n++;
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
  d.widgets.push({
    type: 'display', widget: 'Display' + n + 'Widget', id: 'DISPLAY_' + n,
    x: round3(clamp(x - w / 2, 0, panelW - w)), y: round3(clamp(y - h / 2, 0, panelH - h)), w, h,
  });
  return d.widgets.length - 1;
}

/** The panel's displays by id, in the order they first appear: they aren't interface entries (no enum, nothing saved
 *  in patches), so the Interface list shows them apart, from the widgets themselves. */
export function displayGroups(skin: Skin): { id: string; widgets: number[]; classes: string[] }[] {
  const out = new Map<string, { id: string; widgets: number[]; classes: string[] }>();
  skin.widgets.forEach((w, i) => {
    if (w.type !== 'display') return;
    const g = out.get(w.id) ?? out.set(w.id, { id: w.id, widgets: [], classes: [] }).get(w.id)!;
    g.widgets.push(i);
    if (!g.classes.includes(w.widget)) g.classes.push(w.widget);
  });
  return [...out.values()];
}

/** Which edges a display resize handle moves: n/s top/bottom, w/e left/right. */
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/**
 * A display's box after dragging handle h to point p (already snapped): the opposite edges stay put, the box keeps at
 * least min mm each way and stays inside the panel.
 */
export function resizeBox(b: { x: number; y: number; w: number; h: number }, h: Handle, p: { x: number; y: number },
  panelW: number, panelH: number, min = 1): { x: number; y: number; w: number; h: number } {
  let x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
  if (h.includes('w')) x0 = Math.max(0, Math.min(p.x, x1 - min));
  if (h.includes('e')) x1 = Math.min(panelW, Math.max(p.x, x0 + min));
  if (h.includes('n')) y0 = Math.max(0, Math.min(p.y, y1 - min));
  if (h.includes('s')) y1 = Math.min(panelH, Math.max(p.y, y0 + min));
  return { x: round3(x0), y: round3(y0), w: round3(x1 - x0), h: round3(y1 - y0) };
}

/**
 * Adds a label and returns its index. It takes the style most labels already use (size, font, colour), so new text
 * matches the panel. tiedTo: a widget it belongs to (label.for), so they move together.
 */
export function addLabel(d: Skin, x: number, y: number, text = 'LABEL', tiedTo?: Widget): number {
  const counts = new Map<string, { n: number; l: Label }>();
  for (const l of d.labels ?? []) {
    const k = JSON.stringify([l.size, l.font, l.color, l.letterSpacing]);
    const c = counts.get(k);
    if (c) c.n++; else counts.set(k, { n: 1, l });
  }
  const like = [...counts.values()].sort((a, b) => b.n - a.n)[0]?.l;
  const l: Label = { text, x: round3(x), y: round3(y), size: like?.size ?? 3 };
  if (like?.font) l.font = like.font;
  if (like?.color) l.color = like.color;
  if (like?.letterSpacing) l.letterSpacing = like.letterSpacing;
  if (tiedTo && tiedTo.type !== 'display') l.for = tiedTo.type + ':' + tiedTo.id + (tiedTo.index ? '[' + tiedTo.index + ']' : '');
  (d.labels ??= []).push(l);
  return d.labels.length - 1;
}

// Removes widgets and labels from the panel. Interface entries stay (they show up as "not on the panel").
export function removeSelected(d: Skin, sel: CanvasSel[]) {
  const wi = new Set(sel.filter(s => s.kind === 'widget').map(s => s.i));
  const li = new Set(sel.filter(s => s.kind === 'label').map(s => s.i));
  // Labels are grouped by index: renumber the survivors.
  const relabel = new Map<number, number>();
  let n = 0;
  (d.labels ?? []).forEach((_, i) => { if (!li.has(i)) relabel.set(i, n++); });
  d.widgets = d.widgets.filter((_, i) => !wi.has(i));
  if (d.labels) d.labels = d.labels.filter((_, i) => !li.has(i));
  setGroups(d, groupsOf(d).map(g => g.flatMap(r => {
    const m = /^label:(\d+)$/.exec(r);
    if (!m) return [r];
    const to = relabel.get(Number(m[1]));
    return to === undefined ? [] : ['label:' + to];
  })));
  pruneGroups(d);
}

export function isFrozen(skin: Skin, kind: Kind, id: string): boolean {
  const list = KINDS[kind];
  const n = skin.interface.published?.[list] ?? 0;
  return skin.interface[list].findIndex(g => g.id === id) < n;
}

export const asId = (v: string) => v.trim().toUpperCase();

/** Why an interface entry or a display can't go from one id to another (null if it can). to: from asId. */
export function renameProblem(skin: Skin, t: Widget['type'], from: string, to: string): string | null {
  if (t !== 'display') {
    const i = skin.interface[KINDS[t]].findIndex(g => g.id === from);
    if (i < 0) return 'No ' + t + ' entry ' + from + ' to rename.';
    if (i < frozenCount(skin, t)) return 'Shipped in ' + (skin.interface.published?.version ?? 'a release') + ': this id is locked.';
  }
  if (!/^[A-Z][A-Z0-9_]*$/.test(to)) return 'Letters, digits and _ only, starting with a letter.';
  const taken = t === 'display' ? skin.widgets.some(w => w.type === 'display' && w.id === to) : skin.interface[KINDS[t]].some(g => g.id === to);
  return to !== from && taken ? to + ' is already a' + (t === 'input' || t === 'output' ? 'n ' : ' ') + t + '.' : null;
}

/** Points tied labels and editor groups at an entry's new id. */
function renameRefs(d: Skin, t: Widget['type'], from: string, to: string) {
  const old = t + ':' + from, moved = (r: string) => (r === old || r.startsWith(old + '[') ? t + ':' + to + r.slice(old.length) : r);
  for (const l of d.labels ?? []) if (l.for) l.for = moved(l.for);
  setGroups(d, groupsOf(d).map(g => g.map(moved)));
}

/** Renames a display, and the copies that share its id. */
export function renameDisplay(d: Skin, from: string, to: string) {
  for (const w of d.widgets) if (w.type === 'display' && w.id === from) w.id = to;
  renameRefs(d, 'display', from, to);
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
  renameRefs(d, kind, from, to);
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
  pruneGroups(d);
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
  pruneGroups(d);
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

/** Every widget placed for an interface group (any index), lit buttons included for lights. */
export function groupWidgets(skin: Skin, t: Kind, id: string): number[] {
  return skin.widgets.flatMap((w, wi) => ((w.type === t && w.id === id) || (t === 'light' && w.light?.id === id) ? [wi] : []));
}

/** The interface entries a widget is placed for: its own, plus the light of a lit button. Displays have none. */
export function widgetEntries(w: Widget): { t: Kind; id: string }[] {
  const out: { t: Kind; id: string }[] = [];
  if (w.type !== 'display' && w.id) out.push({ t: w.type, id: w.id });
  if (w.light?.id) out.push({ t: 'light', id: w.light.id });
  return out;
}

export function defaultClass(t: Kind, g: Group): string {
  if (t === 'input' || t === 'output') return 'PJ301MPort';
  if (t === 'light') return 'MediumLight';
  return g.config?.type === 'button' ? 'VCVButton' : g.config?.type === 'switch' ? 'CKSS' : 'RoundBlackKnob';
}

// ---- Swapping a control's class in place.

/** The classes every one of these widgets could become: the plugin's own first, then Rack's. Displays have none. */
export function swapChoices(lib: Library | null | undefined, ws: Widget[]): ComponentDef[] {
  if (!ws.length) return [];
  const own = Object.keys(lib?.components ?? {}).map(cls => componentDef(lib, cls)!).filter(c => c.custom);
  return [...own, ...COMPONENTS].filter(c => ws.every(w => w.type !== 'display' && c.kinds.includes(w.type)));
}

/** Settings that work on the new control, keeping as much of c as it can use. A knob takes any range or named steps. */
function fitConfig(c: ParamConfig | undefined, def: ComponentDef): ParamConfig | undefined {
  if (def.config === 'param') return c?.type === 'button' ? startConfig(def) : c;
  if (def.config === 'button') return c?.type === 'button' ? c : startConfig(def);
  if (c?.type !== 'switch') return startConfig(def);
  const min = c.min ?? 0, max = min + (def.config === 'latch' ? 2 : def.positions ?? 2) - 1;
  if ((c.max ?? 1) === max) return c;
  const out: ParamConfig = { ...c, min, max, default: Math.min(max, Math.max(min, c.default ?? min)) };
  if (c.labels) out.labels = c.labels.slice(0, max - min + 1);
  return out;
}

/** A light entry for a param that just became a lit button: the one with its id if that slot is free, else a new one. */
function lightFor(d: Skin, w: Widget): NonNullable<Widget['light']> {
  const k = w.index ?? 0, lights = d.interface.lights;
  const same = lights.find(g => g.id === w.id);
  if (same && placements(d, 'light', w.id, same.count ?? 1)[k] === -1) return { id: w.id, color: 'white' };
  const p = d.interface.params.find(g => g.id === w.id);
  if (same || !p) {
    const id = same ? uniqueIn(d, 'light', w.id) : w.id;
    lights.push({ id, name: (p ? entryName(p, k) : humanize(w.id)) + ' light' });
    return { id, ...(k ? { index: 0 } : {}), color: 'white' };
  }
  const g: Group = { id: w.id };
  if ((p.count ?? 1) > 1) g.count = p.count;
  if (p.names) g.names = p.names.map(n => n + ' light'); else g.name = (p.name ?? humanize(p.id)) + ' light';
  lights.push(g);
  return { id: w.id, color: 'white' };
}

/**
 * Gives widgets another class where they stand: ids, positions, names, tied labels and groups stay. A param's settings
 * change only when the new control can't use them, and never while another control on the panel shares them. A lit
 * button gets a light; losing one leaves its interface entry, like deleting a widget does.
 * Returns what else changed, for the status line.
 */
export function swapClass(d: Skin, at: number[], def: ComponentDef, lib?: Library | null, libRef?: string): string[] {
  const notes = new Set<string>(), refit = new Set<string>();
  for (const i of at) {
    const w = d.widgets[i];
    if (w.type === 'display' || w.widget === def.cls || !def.kinds.includes(w.type)) continue;
    const old = componentDef(lib, w.widget);
    w.widget = def.cls;
    if (def.custom && libRef && !d.componentLibrary) d.componentLibrary = libRef;
    if (w.type === 'light') delete w.size; // it would override the class's own size
    if (w.type !== 'param') continue;
    if (old?.config !== def.config || old?.positions !== def.positions) refit.add(w.id);
    if (def.lit && !w.light) {
      w.light = lightFor(d, w);
      notes.add('light ' + w.light.id + ' added');
    } else if (!def.lit && w.light) {
      notes.add('light ' + w.light.id + ' is off the panel');
      delete w.light;
    }
  }
  for (const id of refit) {
    const g = d.interface.params.find(g => g.id === id);
    const config = g && fitConfig(g.config, def);
    if (!g || !config || config === g.config) continue;
    if (d.widgets.some(w => w.type === 'param' && w.id === id && w.widget !== def.cls)) {
      notes.add(id + ' keeps its settings: other controls share them');
      continue;
    }
    g.config = config;
    notes.add(id + ' settings changed to suit');
  }
  return [...notes];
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
  const alloc: Alloc = (t, id) => {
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

/** Hands out interface elements for copies. index: the source element's; want: an id to reuse (a lit button's light shares its param's). */
type Alloc = (t: Kind, id: string, index: number, want?: string) => { id: string; index: number };

/** The next free id in the same series: KNOB_1 -> KNOB_2, ROLL -> ROLL_1. Free in every list, so a param's light can share it. */
function nextId(d: Skin, id: string): string {
  const stem = id.replace(/_\d+$/, '');
  const used = new Set(Object.values(KINDS).flatMap(k => d.interface[k].map(g => g.id)));
  for (let n = 1; ; n++) if (!used.has(stem + '_' + n)) return stem + '_' + n;
}

/** Each copy gets a new interface entry of its own, cloned from the original's (config, description), with count 1. */
function newEntryAllocator(d: Skin) {
  const made: string[] = [];
  const alloc: Alloc = (t, id, index, want) => {
    const list = d.interface[KINDS[t]];
    const g = list.find(g => g.id === id);
    if (!g) return { id, index }; // dangling reference: copy it as is, the validator reports it
    const nid = want && !list.some(o => o.id === want) ? want : nextId(d, id);
    const ng: Group = structuredClone(g);
    ng.id = nid;
    delete ng.count;
    if (ng.names) { ng.name = ng.names[index] ?? humanize(nid); delete ng.names; }
    else if (!ng.name || ng.name === humanize(g.id) || /\{[ni]\}/.test(ng.name)) ng.name = humanize(nid);
    list.push(ng);
    made.push(KINDS[t] + '.' + nid);
    return { id: nid, index: 0 };
  };
  return { alloc, made };
}

const bumpNumber = (text: string, by: number) => text.replace(/(\d+)(?!.*\d)/, n => String(Number(n) + by));

/**
 * Copies the selection once per offset. Labels tied to a copied widget (label.for) are copied and retargeted.
 * Returns the new items, in creation order.
 */
/** newEntries: each copied control gets its own interface entry instead of the next index of the original's. */
export function replicate(d: Skin, sel: CanvasSel[], offsets: Offset[], numberLabels = false, newEntries = false): CanvasSel[] {
  return replicateWith(d, sel, offsets, numberLabels, newEntries ? newEntryAllocator(d).alloc : allocator(d).alloc);
}

function replicateWith(d: Skin, sel: CanvasSel[], offsets: Offset[], numberLabels: boolean, alloc: Alloc): CanvasSel[] {
  // Allocate in (group, index) order so copies keep the originals' relative order within each group.
  const srcW = sel.filter(s => s.kind === 'widget').map(s => d.widgets[s.i])
    .sort((a, b) => (a.type + a.id).localeCompare(b.type + b.id) || (a.index ?? 0) - (b.index ?? 0));
  const keys = new Set(srcW.map(widgetKey));
  const labels = d.labels ?? [];
  const selL = new Set(sel.filter(s => s.kind === 'label').map(s => s.i));
  const srcLi = labels.flatMap((l, i) => (selL.has(i) || (labelTarget(l) !== null && keys.has(labelTarget(l)!)) ? [i] : []));
  const srcL = srcLi.map(i => labels[i]);
  const groups = groupsOf(d), copiedGroups: Groups = [];
  const out: CanvasSel[] = [];

  offsets.forEach(({ dx, dy }, k) => {
    const map = new Map<string, string>();
    const labelMap = new Map<string, string>();
    for (const w of srcW) {
      const n: Widget = structuredClone(w);
      n.x = round3(w.x + dx); n.y = round3(w.y + dy);
      if (w.type === 'display') {
        n.index = 1 + Math.max(-1, ...d.widgets.filter(o => o.type === 'display' && o.id === w.id).map(o => o.index ?? 0));
      } else {
        const a = alloc(w.type, w.id, w.index ?? 0);
        n.id = a.id;
        if (a.index) n.index = a.index; else delete n.index;
        if (w.light) {
          const la = alloc('light', w.light.id, w.light.index ?? w.index ?? 0, a.id);
          n.light = { ...w.light, id: la.id, index: la.index };
          if (la.index === (n.index ?? 0)) delete n.light.index;
        }
      }
      map.set(widgetKey(w), widgetKey(n));
      d.widgets.push(n);
      out.push({ kind: 'widget', i: d.widgets.length - 1 });
    }
    srcL.forEach((l, li) => {
      const n: Label = structuredClone(l);
      n.x = round3(l.x + dx); n.y = round3(l.y + dy);
      const t = labelTarget(l);
      if (t && map.has(t)) n.for = map.get(t)!;
      else delete n.for; // its widget wasn't copied: a copy tied to the original would move with it
      if (numberLabels) n.text = bumpNumber(n.text, k + 1);
      (d.labels ??= []).push(n);
      out.push({ kind: 'label', i: d.labels.length - 1 });
      labelMap.set('label:' + srcLi[li], 'label:' + (d.labels.length - 1));
    });
    // Copies of grouped items make a group of their own.
    for (const g of groups) copiedGroups.push(g.flatMap(r => { const to = map.get(r) ?? labelMap.get(r); return to ? [to] : []; }));
  });
  if (copiedGroups.some(g => g.length > 1)) setGroups(d, [...groupsOf(d), ...copiedGroups]);
  return out;
}

// ---- Copy / paste. A clip is self-contained: the widgets and labels, the interface entries and theme colours and fonts
// they use, and their editor groups, so it pastes into the same skin or another one with every attribute kept.

export interface Clip {
  widgets: Widget[];
  labels: Label[];                       // label.for still names the source widget (a key in widgets)
  entries: { t: Kind; g: Group }[];      // the source's interface entries the widgets are placed for
  groups: Groups;                        // widget keys, and "label:<index into labels>"
  colors: Record<string, string>;        // theme colours referenced as "@name"
  fonts: Record<string, string>;         // theme fonts referenced by key
  step: Offset;                          // a paste back into the source moves this far each time
}

/** Copies canvas items, plus labels tied to a copied widget (as duplicate does). Null when nothing is selected. */
export function copyItems(skin: Skin, sel: CanvasSel[], step: Offset): Clip | null {
  const wi = [...new Set(sel.filter(s => s.kind === 'widget').map(s => s.i))].sort((a, b) => a - b);
  const keys = new Set(wi.map(i => widgetKey(skin.widgets[i])));
  const selL = new Set(sel.filter(s => s.kind === 'label').map(s => s.i));
  const li = (skin.labels ?? []).flatMap((l, i) => (selL.has(i) || keys.has(labelTarget(l) ?? '') ? [i] : []));
  if (!wi.length && !li.length) return null;
  const widgets = wi.map(i => structuredClone(skin.widgets[i]));
  const labels = li.map(i => structuredClone(skin.labels![i]));
  const entries: Clip['entries'] = [];
  for (const w of widgets) for (const { t, id } of widgetEntries(w)) {
    const g = skin.interface[KINDS[t]].find(g => g.id === id);
    if (g && !entries.some(e => e.t === t && e.g.id === id)) entries.push({ t, g: structuredClone(g) });
  }
  const colors: Record<string, string> = {}, fonts: Record<string, string> = {};
  const useColor = (c?: string) => { const v = c?.startsWith('@') ? skin.theme?.colors?.[c.slice(1)] : undefined; if (v !== undefined) colors[c!.slice(1)] = v; };
  for (const w of widgets) { useColor(w.color); useColor(w.light?.color); }
  for (const l of labels) { useColor(l.color); if (l.font && skin.theme?.fonts?.[l.font] !== undefined) fonts[l.font] = skin.theme.fonts[l.font]; }
  const labelRef = new Map(li.map((i, k) => ['label:' + i, 'label:' + k]));
  const groups = groupsOf(skin).map(g => g.flatMap(r => (keys.has(r) ? [r] : labelRef.has(r) ? [labelRef.get(r)!] : []))).filter(g => g.length > 1);
  return { widgets, labels, entries, groups, colors, fonts, step };
}

/**
 * Pastes a clip, moved by (dx, dy) and then, if it would stick out, shifted to fit the panel width (panelW mm). Each
 * control keeps its interface entry where it can: the same entry when the skin has it unplaced and alike (config,
 * description, name), the source's entry when the skin has no entry by that id, else a new entry cloned from it
 * (as duplicate's "new entries"). Missing theme colours and fonts come along; existing ones are left as they are.
 * Returns the pasted items and the entries it added.
 */
export function pasteClip(d: Skin, clip: Clip, dx: number, dy: number, panelW = Infinity): { sel: CanvasSel[]; added: string[] } {
  const right = Math.max(...clip.widgets.map(w => w.x + (w.type === 'display' ? w.w ?? 0 : 0) + dx), ...clip.labels.map(l => l.x + dx));
  const left = Math.min(...clip.widgets.map(w => w.x + dx), ...clip.labels.map(l => l.x + dx));
  if (right > panelW) dx -= Math.min(right - panelW, Math.max(0, left));
  const added: string[] = [];
  const src = (t: Kind, id: string) => clip.entries.find(e => e.t === t && e.g.id === id)?.g;
  const alike = (a: Group, b: Group, i: number) => entryName(a, i) === entryName(b, i) && a.description === b.description
    && JSON.stringify(a.config ?? null) === JSON.stringify(b.config ?? null);
  const alloc = (t: Kind, id: string, index: number, want?: string): { id: string; index: number } => {
    const from = src(t, id);
    if (!from) return { id, index }; // dangling reference: paste it as is, the validator reports it
    const list = d.interface[KINDS[t]];
    const have = list.find(g => g.id === id);
    if (!have) {
      list.push(structuredClone(from));
      added.push(KINDS[t] + '.' + id);
      return { id, index };
    }
    if (index < (have.count ?? 1) && placements(d, t, id, have.count ?? 1)[index] < 0 && alike(have, from, index)) return { id, index };
    const nid = want && !list.some(o => o.id === want) ? want : nextId(d, id);
    const ng: Group = structuredClone(from);
    ng.id = nid;
    delete ng.count;
    if (ng.names) { ng.name = ng.names[index] ?? humanize(nid); delete ng.names; }
    else if (!ng.name || ng.name === humanize(from.id) || /\{[ni]\}/.test(ng.name)) ng.name = humanize(nid);
    list.push(ng);
    added.push(KINDS[t] + '.' + nid);
    return { id: nid, index: 0 };
  };

  const out: CanvasSel[] = [];
  const map = new Map<string, string>();
  for (const w of clip.widgets) {
    const n: Widget = structuredClone(w);
    n.x = round3(w.x + dx); n.y = round3(w.y + dy);
    if (w.type === 'display') {
      const same = d.widgets.filter(o => o.type === 'display' && o.id === w.id);
      if (same.length) n.index = 1 + Math.max(...same.map(o => o.index ?? 0)); // as duplicate does
    } else {
      const a = alloc(w.type, w.id, w.index ?? 0);
      n.id = a.id;
      if (a.index) n.index = a.index; else delete n.index;
      if (w.light) {
        const la = alloc('light', w.light.id, w.light.index ?? w.index ?? 0, a.id);
        n.light = { ...w.light, id: la.id, index: la.index };
        if (la.index === (n.index ?? 0)) delete n.light.index;
      }
    }
    map.set(widgetKey(w), widgetKey(n));
    d.widgets.push(n);
    out.push({ kind: 'widget', i: d.widgets.length - 1 });
  }
  const labelMap = new Map<string, string>();
  clip.labels.forEach((l, k) => {
    const n: Label = structuredClone(l);
    n.x = round3(l.x + dx); n.y = round3(l.y + dy);
    const t = labelTarget(l);
    if (t && map.has(t)) n.for = map.get(t)!;
    else delete n.for; // its widget wasn't copied: don't tie the copy to whatever has that key here
    (d.labels ??= []).push(n);
    out.push({ kind: 'label', i: d.labels.length - 1 });
    labelMap.set('label:' + k, 'label:' + (d.labels.length - 1));
  });
  for (const [k, v] of Object.entries(clip.colors)) {
    const colors = ((d.theme ??= {}).colors ??= {});
    if (!(k in colors)) colors[k] = v;
  }
  for (const [k, v] of Object.entries(clip.fonts)) {
    const fonts = ((d.theme ??= {}).fonts ??= {});
    if (!(k in fonts)) fonts[k] = v;
  }
  const pasted = clip.groups.map(g => g.flatMap(r => { const to = map.get(r) ?? labelMap.get(r); return to ? [to] : []; }));
  if (pasted.some(g => g.length > 1)) setGroups(d, [...groupsOf(d), ...pasted]);
  return { sel: out, added };
}

/** What replicate() would do, for the UI: count changes, new groups, published groups that spin off. */
export function describeReplicate(skin: Skin, sel: CanvasSel[], offsets: Offset[], newEntries = false): string[] {
  const d = structuredClone(skin);
  const ext = allocator(d), fresh = newEntryAllocator(d);
  const made = replicateWith(d, sel, offsets, false, newEntries ? fresh.alloc : ext.alloc);
  const spunOff = ext.spunOff;
  const lines: string[] = [];
  const w = made.filter(m => m.kind === 'widget').length, l = made.length - w;
  lines.push('Adds ' + w + ' widget(s)' + (l ? ' and ' + l + ' label(s)' : '') + '.');
  if (fresh.made.length) {
    const shown = fresh.made.slice(0, 6).join(', ') + (fresh.made.length > 6 ? ', … (' + fresh.made.length + ' in all)' : '');
    lines.push('New entries: ' + shown);
  }
  for (const k of Object.values(KINDS)) {
    for (const g of d.interface[k]) {
      const before = skin.interface[k].find(o => o.id === g.id);
      if (before && (before.count ?? 1) !== (g.count ?? 1)) lines.push(k + '.' + g.id + ': count ' + (before.count ?? 1) + ' -> ' + (g.count ?? 1));
    }
  }
  for (const s of spunOff) lines.push('Published and full, so copies go to a new group: ' + s);
  return lines;
}

export interface Box { x0: number; y0: number; x1: number; y1: number }
/** A label's text width in mm. Without one, labels count as their anchor point. */
export type Measure = (l: Label) => number;

/** One canvas item's box (mm): control footprint, display rect, label text (or anchor point without measure). */
export function itemBox(skin: Skin, s: CanvasSel, lib?: Library | null, measure?: Measure): Box {
  if (s.kind === 'label') {
    const l = skin.labels![s.i];
    if (!measure) return { x0: l.x, y0: l.y, x1: l.x, y1: l.y };
    const w = measure(l), h = (l.size ?? 3) / 2;
    const x0 = l.align === 'left' ? l.x : l.align === 'right' ? l.x - w : l.x - w / 2;
    return { x0, y0: l.y - h, x1: x0 + w, y1: l.y + h };
  }
  const w = skin.widgets[s.i];
  if (w.type === 'display') return { x0: w.x, y0: w.y, x1: w.x + (w.w ?? 0), y1: w.y + (w.h ?? 0) };
  const r = (w.type === 'light' ? lightSize(w.widget, w.size) : footprint(lib, w.widget) ?? 6) / 2;
  return { x0: w.x - r, y0: w.y - r, x1: w.x + r, y1: w.y + r };
}

/** Bounding box (mm) of canvas items: control footprints, display rects, labels (see itemBox). */
export function bounds(skin: Skin, sel: CanvasSel[], lib?: Library | null, measure?: Measure): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of sel) {
    const b = itemBox(skin, s, lib, measure);
    x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1);
  }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}

// ---- Groups: items that select, move and align as one. Editor-only (skin.editor.groups), so generators never see
// them. A member is a ref: a widget's key ("param:LEN[0]", which survives moves and reorders) or "label:<index>".

export type Groups = string[][];
export const groupsOf = (skin: Skin): Groups => (Array.isArray(skin.editor?.groups) ? skin.editor!.groups as Groups : []);

function setGroups(d: Skin, groups: Groups) {
  const keep = groups.map(g => [...new Set(g)]).filter(g => g.length > 1);
  if (keep.length) d.editor = { ...d.editor, groups: keep };
  else if (d.editor && 'groups' in d.editor) { delete d.editor.groups; if (!Object.keys(d.editor).length) delete d.editor; }
}

const refOf = (skin: Skin, s: CanvasSel) => (s.kind === 'widget' ? widgetKey(skin.widgets[s.i]) : 'label:' + s.i);

/** The canvas items a ref names (none once they're gone). */
export function resolveRef(skin: Skin, ref: string): CanvasSel[] {
  const m = /^label:(\d+)$/.exec(ref);
  if (m) return Number(m[1]) < (skin.labels?.length ?? 0) ? [{ kind: 'label', i: Number(m[1]) }] : [];
  const out: CanvasSel[] = [];
  skin.widgets.forEach((w, i) => { if (widgetKey(w) === ref) out.push({ kind: 'widget', i }); });
  return out;
}

/** Drops refs to items that no longer exist, and groups left with fewer than two members. */
export function pruneGroups(d: Skin) {
  const keys = new Set(d.widgets.map(widgetKey));
  const nl = d.labels?.length ?? 0;
  setGroups(d, groupsOf(d).map(g => g.filter(r => {
    const m = /^label:(\d+)$/.exec(r);
    return m ? Number(m[1]) < nl : keys.has(r);
  })));
}

/** Which group an item is in, or -1. */
export function groupIndexOf(skin: Skin, s: CanvasSel): number {
  const r = refOf(skin, s);
  return groupsOf(skin).findIndex(g => g.includes(r));
}

export const groupMembers = (skin: Skin, gi: number): CanvasSel[] => (groupsOf(skin)[gi] ?? []).flatMap(r => resolveRef(skin, r));

const same = (a: CanvasSel, b: CanvasSel) => a.kind === b.kind && a.i === b.i;

/** The selection plus every other member of the groups it touches. */
export function expandToGroups(skin: Skin, sel: CanvasSel[]): CanvasSel[] {
  const out = [...sel];
  for (const s of sel) {
    const gi = groupIndexOf(skin, s);
    if (gi >= 0) for (const m of groupMembers(skin, gi)) if (!out.some(o => same(o, m))) out.push(m);
  }
  return out;
}

/** Makes the selection one group. Members of other groups leave them (groups don't nest). */
export function groupSelection(d: Skin, sel: CanvasSel[]) {
  const refs = [...new Set(sel.map(s => refOf(d, s)))];
  if (refs.length < 2) return;
  setGroups(d, [...groupsOf(d).map(g => g.filter(r => !refs.includes(r))), refs]);
}

/** Dissolves every group the selection touches. */
export function ungroupSelection(d: Skin, sel: CanvasSel[]) {
  const refs = new Set(sel.map(s => refOf(d, s)));
  setGroups(d, groupsOf(d).filter(g => !g.some(r => refs.has(r))));
}

/** A widget's key changed (id or index edited): keep it in its group. */
export function rekeyWidget(d: Skin, from: string, to: string) {
  if (from !== to) setGroups(d, groupsOf(d).map(g => g.map(r => (r === from ? to : r))));
}

/** What moves together when aligning: each group's selected members, and each ungrouped item on its own, in selection
 *  order (so the first unit holds sel[0], the first selected). */
export function units(skin: Skin, sel: CanvasSel[]): CanvasSel[][] {
  const byGroup = new Map<number, CanvasSel[]>();
  const out: CanvasSel[][] = [];
  for (const s of sel) {
    const gi = groupIndexOf(skin, s);
    if (gi < 0) { out.push([s]); continue; }
    let u = byGroup.get(gi);
    if (!u) { u = []; byGroup.set(gi, u); out.push(u); }
    u.push(s);
  }
  return out;
}

/** Moves items by (dx, dy), and labels tied to a moved widget (label.for) with them, unless skip has them. */
export function translate(d: Skin, items: CanvasSel[], dx: number, dy: number, skip: CanvasSel[] = items) {
  const keys = new Set(items.filter(s => s.kind === 'widget').map(s => widgetKey(d.widgets[s.i])));
  const move = [...items];
  (d.labels ?? []).forEach((l, i) => {
    const t = labelTarget(l);
    const s: CanvasSel = { kind: 'label', i };
    if (t && keys.has(t) && !move.some(m => same(m, s)) && !skip.some(m => same(m, s))) move.push(s);
  });
  for (const s of move) {
    const o = s.kind === 'widget' ? d.widgets[s.i] : d.labels![s.i];
    o.x = round3(o.x + dx); o.y = round3(o.y + dy);
  }
}

export type Edge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

/**
 * Lines up units (groups and loose items) by their boxes. Two or more align to the edge of them all, or with toFirst to
 * the first selected unit (sel[0]'s), which stays put; a single one aligns to the panel (W x H mm).
 */
export function alignUnits(d: Skin, sel: CanvasSel[], edge: Edge, panel: { w: number; h: number }, lib?: Library | null, measure?: Measure, toFirst = false) {
  const us = units(d, sel);
  const boxes = us.map(u => bounds(d, u, lib, measure)!);
  const all: Box = us.length === 1 ? { x0: 0, y0: 0, x1: panel.w, y1: panel.h } : toFirst ? boxes[0] : {
    x0: Math.min(...boxes.map(b => b.x0)), y0: Math.min(...boxes.map(b => b.y0)),
    x1: Math.max(...boxes.map(b => b.x1)), y1: Math.max(...boxes.map(b => b.y1)),
  };
  us.forEach((u, k) => {
    if (toFirst && k === 0 && us.length > 1) return;
    const b = boxes[k];
    const dx = edge === 'left' ? all.x0 - b.x0 : edge === 'right' ? all.x1 - b.x1
      : edge === 'center' ? (all.x0 + all.x1) / 2 - (b.x0 + b.x1) / 2 : 0;
    const dy = edge === 'top' ? all.y0 - b.y0 : edge === 'bottom' ? all.y1 - b.y1
      : edge === 'middle' ? (all.y0 + all.y1) / 2 - (b.y0 + b.y1) / 2 : 0;
    if (dx || dy) translate(d, u, dx, dy, sel);
  });
}

/** Spaces units' centres evenly between the outermost two along an axis. */
export function distributeUnits(d: Skin, sel: CanvasSel[], axis: 'x' | 'y', lib?: Library | null, measure?: Measure) {
  const us = units(d, sel).map(u => {
    const b = bounds(d, u, lib, measure)!;
    return { u, c: axis === 'x' ? (b.x0 + b.x1) / 2 : (b.y0 + b.y1) / 2 };
  }).sort((a, b) => a.c - b.c);
  if (us.length < 3) return;
  const a = us[0].c, z = us[us.length - 1].c;
  us.forEach(({ u, c }, k) => {
    const v = a + ((z - a) * k) / (us.length - 1) - c;
    if (v) translate(d, u, axis === 'x' ? v : 0, axis === 'y' ? v : 0, sel);
  });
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
