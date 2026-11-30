// Edits that touch more than one part of the skin. All mutate a draft (see store.ts).
import type { Kind, Skin, Widget, Group, Label } from '../core/types.ts';
import { KINDS } from '../core/check.ts';
import type { ComponentDef } from '../core/components.ts';
import type { SelItem } from './store.ts';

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
export function removeSelected(d: Skin, sel: SelItem[]) {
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

export function centre(skin: Skin, s: SelItem): { x: number; y: number } {
  if (s.kind === 'label') { const l = skin.labels![s.i]; return { x: l.x, y: l.y }; }
  const w = skin.widgets[s.i];
  return w.type === 'display' ? { x: w.x + (w.w ?? 0) / 2, y: w.y + (w.h ?? 0) / 2 } : { x: w.x, y: w.y };
}

export function moveTo(d: Skin, s: SelItem, x: number, y: number) {
  const c = centre(d, s);
  const item = s.kind === 'label' ? d.labels![s.i] : d.widgets[s.i];
  item.x = round3(item.x + x - c.x);
  item.y = round3(item.y + y - c.y);
}
