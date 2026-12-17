// Properties of the selection; module settings when nothing is selected.
import { useContext, useState, useEffect, useRef, type Dispatch, type ReactNode } from 'react';
import { Combo, type ComboOption } from './Combo.tsx';
import type { Skin, Widget, Label, Kind, Group, ParamConfig } from '../core/types.ts';
import { entryName, KINDS, footprint } from '../core/check.ts';
import { BY_CLASS, COMPONENTS, componentDef } from '../core/components.ts';
import { kindsOf, type Library } from '../core/library.ts';
import { Glyph } from './Glyph.tsx';
import { CustomCtx } from './custom.ts';
import { focusLabelText, newEntriesPref, onCanvas, type Action, type SelItem } from './store.ts';
import { ENTRY_DND } from './Canvas.tsx';
import { HP_MM, PANEL_H } from '../core/check.ts';
import { RACK_COLORS, resolveColor } from './colors.ts';
import type { FontStatus } from './fonts.ts';
import { measureLabel } from './measure.ts';
import { guidesOf, placeGuide } from './guides.ts';
import { keepClearOf } from './panel.ts';
import {
  AlignStartVertical, AlignCenterVertical, AlignEndVertical, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal,
  AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter, Group as GroupIcon, Ungroup as UngroupIcon, type LucideIcon,
} from 'lucide-react';
import {
  colorUses, fontUses, renameColor, renameFont, uniqueKey, componentUses,
  bounds, describeReplicate, gridOffsets, replicate, round3, type Offset,
  addLabel, deleteGroup, alignUnits, distributeUnits, groupIndexOf, groupSelection, ungroupSelection, units, rekeyWidget, widgetKey,
  type Edge, enumOffsets, frozenCount, markPublished, moveGroup, moveTo, placeEntry, placements,
  asId, renameGroup, renameProblem, setCount, setNaming, swapClass,
} from './ops.ts';

type D = Dispatch<Action>;

// A text/number input that commits on blur or Enter, so typing isn't one undo step per keystroke.
function Field({ label, value, onCommit, type = 'text', step, disabled, options, focus }: {
  label: string; value: string | number | undefined; onCommit: (v: string) => void;
  type?: 'text' | 'number'; step?: number; disabled?: boolean; options?: (string | ComboOption)[]; focus?: boolean;
}) {
  const [v, setV] = useState(String(value ?? ''));
  useEffect(() => setV(String(value ?? '')), [value]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focus) { input.current?.focus(); input.current?.select(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => { if (v !== String(value ?? '')) onCommit(v); };
  if (options) return <label className="field"><span>{label}</span><Combo value={String(value ?? '')} options={options} onCommit={onCommit} focus={focus} /></label>;
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type={type} step={step} value={v} disabled={disabled}
        ref={input}
        onChange={e => setV(e.target.value)}
        onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setV(String(value ?? '')); }}
      />
    </label>
  );
}

// Multi-line text, one item per line; commits on blur.
function Lines({ label, value, onCommit, disabled }: { label: string; value: string[]; onCommit: (v: string[]) => void; disabled?: boolean }) {
  const text = value.join('\n');
  const [v, setV] = useState(text);
  useEffect(() => setV(text), [text]);
  return (
    <label className="field lines">
      <span>{label}</span>
      <textarea rows={Math.min(Math.max(value.length, 2), 10)} value={v} disabled={disabled}
        onChange={e => setV(e.target.value)}
        onBlur={() => { if (v !== text) onCommit(v.split('\n').map(s => s.trim()).filter((s, k, a) => s || k < a.length - 1)); }} />
    </label>
  );
}

function Select({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)}>
        {options.map(o => <option key={o} value={o}>{o || '(none)'}</option>)}
      </select>
    </label>
  );
}

// Every known class to pick from; "Other…" swaps in a text field for a name the editor doesn't know.
const OTHER = ' other';
function ClassField({ value, classes, onCommit }: { value: string; classes: string[]; onCommit: (v: string) => void }) {
  const [typing, setTyping] = useState(false);
  useEffect(() => setTyping(false), [value]);
  if (typing) return <div onBlur={() => setTyping(false)}><Field label="Class" value={value} focus onCommit={v => { if (v.trim()) onCommit(v.trim()); }} /></div>;
  const options = classes.includes(value) ? classes : [value, ...classes];
  return (
    <label className="field">
      <span>Class</span>
      <select value={value} onChange={e => { if (e.target.value === OTHER) setTyping(true); else onCommit(e.target.value); }}>
        {options.map(o => <option key={o} value={o}>{o}</option>)}
        <option value={OTHER}>Other…</option>
      </select>
    </label>
  );
}

const num = (s: string) => (s.trim() === '' ? undefined : Number(s));
const Section = ({ title, children }: { title: string; children: ReactNode }) => <section><h3>{title}</h3>{children}</section>;

export interface ThemeEnv {
  fontStatus: Record<string, FontStatus>;
  pluginRoot: string | null; pickPluginRoot: (() => void) | null;
}

export function Inspector({ skin, sel, dispatch, onPreview, theme, library, alignToFirst, setAlignToFirst, onSwap }: {
  skin: Skin; sel: SelItem[]; dispatch: D; onPreview: (o: Offset[]) => void; theme: ThemeEnv; library: LibraryEnv;
  alignToFirst: boolean; setAlignToFirst: (v: boolean) => void; onSwap: () => void;
}) {
  const edit = (fn: (d: Skin) => void) => dispatch({ type: 'edit', fn });
  const g = sel.length === 1 && sel[0].kind === 'group' ? sel[0] : null;
  const canvas = onCanvas(sel);
  return (
    <aside className="inspector">
      {sel.length === 0 && <ModulePanel skin={skin} edit={edit} />}
      {sel.length === 0 && <ThemeSection skin={skin} edit={edit} env={theme} />}
      {sel.length === 0 && <CustomSection skin={skin} env={library} />}
      {g && <GroupEditor key={g.t + g.i} skin={skin} t={g.t} i={g.i} dispatch={dispatch} />}
      {sel.length === 1 && sel[0].kind === 'widget' && <WidgetPanel skin={skin} i={sel[0].i} w={skin.widgets[sel[0].i]} edit={edit} dispatch={dispatch} onSwap={onSwap} />}
      {sel.length === 1 && sel[0].kind === 'label' && <LabelPanel key={sel[0].i} skin={skin} i={sel[0].i} l={skin.labels![sel[0].i]} edit={edit} />}
      {canvas.length > 0 && <ArrangePanel skin={skin} sel={canvas} edit={edit} toFirst={alignToFirst} setToFirst={setAlignToFirst} />}
      {canvas.length > 0 && <ArraySection key={canvas.map(s => s.kind[0] + s.i).join()} skin={skin} sel={canvas} dispatch={dispatch} onPreview={onPreview} />}
    </aside>
  );
}

function ModulePanel({ skin, edit }: { skin: Skin; edit: (fn: (d: Skin) => void) => void }) {
  const m = skin.module;
  const pub = skin.interface.published;
  return (
    <>
      <Section title="Module">
        <Field label="Name" value={m.name} onCommit={v => edit(d => { d.module.name = v; })} />
        <Field label="Slug" value={m.slug} onCommit={v => edit(d => { d.module.slug = v; })} />
        <Field label="HP" type="number" step={1} value={m.hp} onCommit={v => edit(d => { d.module.hp = Math.max(1, Math.round(Number(v))); })} />
        <Field label="Artwork" value={skin.artwork.src} onCommit={v => edit(d => { d.artwork.src = v; })} />
      </Section>
      <Section title="Editor">
        <Field label="Grid (mm)" type="number" step={0.1} value={skin.editor?.grid ?? 0.5} onCommit={v => edit(d => { d.editor = { ...d.editor, grid: Math.max(0.05, Number(v)) }; })} />
        <label className="field"><span>Snap</span>
          <input type="checkbox" checked={skin.editor?.snap ?? true} onChange={e => edit(d => { d.editor = { ...d.editor, snap: e.target.checked }; })} />
        </label>
        <Field label="Keep clear (mm)" type="number" step={0.01} value={keepClearOf(skin)}
          onCommit={v => edit(d => { d.editor = { ...d.editor, keepClear: Math.min(60, Math.max(0, round3(Number(v) || 0))) }; })} />
        {(['x', 'y'] as const).map(axis => (
          <Field key={axis} label={'Guides ' + axis.toUpperCase()} value={guidesOf(skin)[axis].join(', ')}
            onCommit={v => edit(d => {
              const max = axis === 'x' ? d.module.hp * HP_MM : PANEL_H;
              const at = v.split(/[\s,;]+/).filter(Boolean).map(Number).filter(n => Number.isFinite(n) && n >= 0 && n <= max);
              d.editor = { ...d.editor, guides: { ...guidesOf(d), [axis]: at.reduce((list, n) => placeGuide(list, null, round3(n)), [] as number[]) } };
            })} />
        ))}
        <p className="hint">Guides: drag from a ruler onto the panel, or type their mm positions here, separated by commas.</p>
      </Section>
      <Section title="Interface">
        {(Object.values(KINDS)).map(k => (
          <div key={k} className="kv"><span>{k}</span><span>{skin.interface[k].length} groups, {skin.interface[k].reduce((n, g) => n + (g.count ?? 1), 0)} entries{pub?.[k] ? `, ${pub[k]} frozen` : ''}</span></div>
        ))}
        {pub && <p className="hint">Published in {pub.version ?? 'a release'}: the frozen entries can't be renamed, resized, removed or reordered.</p>}
      </Section>
      <PublishSection skin={skin} edit={edit} />
    </>
  );
}

function WidgetPanel({ skin, i, w, edit, dispatch, onSwap }: { skin: Skin; i: number; w: Widget; edit: (fn: (d: Skin) => void) => void; dispatch: D; onSwap: () => void }) {
  // The group editor speaks Actions; inside the widget panel only its edits matter (selection stays on the widget).
  const editDispatch = (a: Action) => { if (a.type === 'edit') edit(a.fn); };
  // id and index make the widget's key, which its group (if any) refers to.
  const set = (fn: (w: Widget) => void) => edit(d => { const k = widgetKey(d.widgets[i]); fn(d.widgets[i]); rekeyWidget(d, k, widgetKey(d.widgets[i])); });
  const { lib, ref } = useContext(CustomCtx);
  // A class the editor knows is swapped in with its light and settings; any other name is just written down.
  const setClass = (cls: string) => {
    const def = isDisplay ? undefined : componentDef(lib, cls);
    if (def?.kinds.includes(kind)) edit(d => { swapClass(d, [i], def, lib, ref); });
    else set(w => { w.widget = cls; });
  };
  const isDisplay = w.type === 'display';
  const kind = w.type as Kind;
  const groups = isDisplay ? [] : skin.interface[KINDS[kind]];
  const g = groups.find(g => g.id === w.id);
  const classes = [...new Set([
    ...Object.entries(lib?.components ?? {}).filter(([, c]) => !isDisplay && kindsOf(c).includes(kind)).map(([cls]) => cls),
    ...COMPONENTS.filter(c => isDisplay || c.kinds.includes(kind)).map(c => c.cls),
  ])];
  return (
    <>
      <Section title={isDisplay ? 'Display' : w.type.charAt(0).toUpperCase() + w.type.slice(1)}>
        <ClassField value={w.widget} classes={classes} onCommit={setClass} />
        {isDisplay
          ? <Field label="Id" value={w.id} onCommit={v => set(w => { w.id = v; })} />
          : <Select label="Id" value={w.id} options={groups.map(g => g.id)} onChange={v => set(w => { w.id = v; w.index = 0; })} />}
        <Field label="Index" type="number" step={1} value={w.index ?? 0} onCommit={v => set(w => { w.index = num(v) || undefined; if (w.index === undefined) delete w.index; })} />
        <Field label="X" type="number" step={skin.editor?.grid ?? 0.5} value={w.x} onCommit={v => set(w => { w.x = Number(v); })} />
        <Field label="Y" type="number" step={skin.editor?.grid ?? 0.5} value={w.y} onCommit={v => set(w => { w.y = Number(v); })} />
        {isDisplay && <>
          <Field label="W" type="number" value={w.w} onCommit={v => set(w => { w.w = Number(v); })} />
          <Field label="H" type="number" value={w.h} onCommit={v => set(w => { w.h = Number(v); })} />
          <Field label="Preview" value={w.preview} onCommit={v => set(w => { if (v) w.preview = v; else delete w.preview; })} />
          <label className="field" title="The display takes mouse clicks (otherwise clicks pass through to the panel)"><span>Interactive</span>
            <input type="checkbox" checked={!!w.interactive} onChange={e => set(w => { if (e.target.checked) w.interactive = true; else delete w.interactive; })} />
          </label>
        </>}
        {!isDisplay && <Field label="Rotation" type="number" value={w.rotation} onCommit={v => set(w => { const r = num(v); if (r) w.rotation = r; else delete w.rotation; })} />}
        {w.light && <ColorField label="Light colour" skin={skin} value={w.light.color} onCommit={v => set(w => { if (v) w.light!.color = v; else delete w.light!.color; })} />}
        {w.type === 'light' && <ColorField label="Colour" skin={skin} value={w.color} onCommit={v => set(w => { if (v) w.color = v; else delete w.color; })} />}
        <Field label="Note" value={w.note} onCommit={v => set(w => { if (v) w.note = v; else delete w.note; })} />
        {!isDisplay && (
          <div className="buttons">
            <button title="A label tied to this widget, above it: they move together" onClick={() => {
              const r = (w.type === 'light' ? 1 : footprint(lib, w.widget) ?? 6) / 2;
              focusLabelText.pending = true;
              dispatch({ type: 'edit', fn: d => { addLabel(d, w.x, w.y - r - 2.5, w.id, d.widgets[i]); }, sel: [{ kind: 'label', i: skin.labels?.length ?? 0 }] });
            }}>Add label</button>
            <button title="Another component in its place: id, position and labels stay" onClick={onSwap}>Swap class…</button>
          </div>
        )}
      </Section>
      {g && <GroupEditor skin={skin} t={kind} i={groups.indexOf(g)} dispatch={d => editDispatch(d)} compact current={w.index ?? 0} />}
    </>
  );
}

function LabelPanel({ skin, i, l, edit }: { skin: Skin; i: number; l: Label; edit: (fn: (d: Skin) => void) => void }) {
  const set = (fn: (l: Label) => void) => edit(d => fn(d.labels![i]));
  const fonts = Object.keys(skin.theme?.fonts ?? {});
  // Just added: type its text straight away.
  const [focus] = useState(() => { const f = focusLabelText.pending; focusLabelText.pending = false; return f; });
  return (
    <Section title="Label">
      <Field label="Text" value={l.text} focus={focus} onCommit={v => set(l => { l.text = v; })} />
      <Field label="X" type="number" step={skin.editor?.grid ?? 0.5} value={l.x} onCommit={v => set(l => { l.x = Number(v); })} />
      <Field label="Y" type="number" step={skin.editor?.grid ?? 0.5} value={l.y} onCommit={v => set(l => { l.y = Number(v); })} />
      <Field label="Size (mm)" type="number" step={0.1} value={l.size} onCommit={v => set(l => { const n = num(v); if (n) l.size = n; else delete l.size; })} />
      <Select label="Font" value={l.font ?? ''} options={['', ...fonts]} onChange={v => set(l => { if (v) l.font = v; else delete l.font; })} />
      <ColorField label="Colour" skin={skin} value={l.color} onCommit={v => set(l => { if (v) l.color = v; else delete l.color; })} />
      <Select label="Align" value={l.align ?? 'center'} options={['left', 'center', 'right']} onChange={v => set(l => { l.align = v as Label['align']; })} />
      <Field label="Spacing" type="number" step={0.05} value={l.letterSpacing} onCommit={v => set(l => { const n = num(v); if (n) l.letterSpacing = n; else delete l.letterSpacing; })} />
      <Field label="For" value={l.for} onCommit={v => set(l => { if (v) l.for = v; else delete l.for; })} />
    </Section>
  );
}

export const EDGES: { e: Edge; Icon: LucideIcon; title: string }[] = [
  { e: 'left', Icon: AlignStartVertical, title: 'Align left edges' },
  { e: 'center', Icon: AlignCenterVertical, title: 'Align horizontal centres' },
  { e: 'right', Icon: AlignEndVertical, title: 'Align right edges' },
  { e: 'top', Icon: AlignStartHorizontal, title: 'Align top edges' },
  { e: 'middle', Icon: AlignCenterHorizontal, title: 'Align vertical middles' },
  { e: 'bottom', Icon: AlignEndHorizontal, title: 'Align bottom edges' },
];
export const ICON = { size: 18, strokeWidth: 1.75 };

// Group / ungroup, then align and distribute. Each group counts as one thing.
function ArrangePanel({ skin, sel, edit, toFirst, setToFirst }: {
  skin: Skin; sel: ReturnType<typeof onCanvas>; edit: (fn: (d: Skin) => void) => void; toFirst: boolean; setToFirst: (v: boolean) => void;
}) {
  const { lib } = useContext(CustomCtx);
  const us = units(skin, sel);
  const grouped = sel.some(s => groupIndexOf(skin, s) >= 0);
  const panel = { w: skin.module.hp * HP_MM, h: PANEL_H };
  const align = (e: Edge) => edit(d => alignUnits(d, sel, e, panel, lib, measureLabel, toFirst));
  const distribute = (axis: 'x' | 'y') => edit(d => distributeUnits(d, sel, axis, lib, measureLabel));
  const ng = new Set(sel.map(s => groupIndexOf(skin, s)).filter(g => g >= 0)).size;
  const loose = us.length - ng;
  return (
    <Section title={sel.length === 1 ? 'Arrange' : sel.length + ' selected'}>
      {sel.length > 1 && <div className="kv"><span>As</span><span>{[ng && ng + ' group' + (ng > 1 ? 's' : ''), loose && loose + ' item' + (loose > 1 ? 's' : '')].filter(Boolean).join(' + ')}</span></div>}
      <div className="buttons icons">
        <button className="icon" disabled={sel.length < 2 || us.length < 2 && ng === 1 && !loose} onClick={() => edit(d => groupSelection(d, sel))} title="Group (Ctrl+G)" aria-label="Group"><GroupIcon {...ICON} /></button>
        <button className="icon" disabled={!grouped} onClick={() => edit(d => ungroupSelection(d, sel))} title="Ungroup (Ctrl+Shift+G)" aria-label="Ungroup"><UngroupIcon {...ICON} /></button>
        <span className="gap" />
        {EDGES.slice(0, 3).map(({ e, Icon, title }) => <button key={e} className="icon" onClick={() => align(e)} title={title} aria-label={title}><Icon {...ICON} /></button>)}
        <span className="gap" />
        {EDGES.slice(3).map(({ e, Icon, title }) => <button key={e} className="icon" onClick={() => align(e)} title={title} aria-label={title}><Icon {...ICON} /></button>)}
        <span className="gap" />
        <button className="icon" onClick={() => distribute('x')} disabled={us.length < 3} title="Distribute horizontally (even spacing between centres)" aria-label="Distribute horizontally"><AlignHorizontalDistributeCenter {...ICON} /></button>
        <button className="icon" onClick={() => distribute('y')} disabled={us.length < 3} title="Distribute vertically (even spacing between centres)" aria-label="Distribute vertically"><AlignVerticalDistributeCenter {...ICON} /></button>
      </div>
      {us.length > 1 && (
        <label className="field"><span>Align to first selected</span>
          <input type="checkbox" checked={toFirst} onChange={e => setToFirst(e.target.checked)}
            title="On: the first item you selected (outlined in orange) stays put and the others line up with it. Click another selected item to make it the first." />
        </label>
      )}
      <p className="hint">{us.length === 1
        ? 'One ' + (ng ? 'group' : 'item') + ' selected: aligns to the panel.'
        : toFirst
          ? 'The first selected (orange) stays put; the others line up with it. Click another selected item to make it the first. Each group moves as one.'
          : 'Aligns to the edges of the whole selection; each group moves as one. Click selects a whole group, alt-click one item in it.'}</p>
    </Section>
  );
}

function PublishSection({ skin, edit }: { skin: Skin; edit: (fn: (d: Skin) => void) => void }) {
  const [version, setVersion] = useState('');
  const counts = Object.values(KINDS).map(k => skin.interface[k].length + ' ' + k).join(', ');
  return (
    <Section title="Publish">
      <p className="hint">Freeze the interface as shipped in a release. Frozen entries keep their enum ids and counts so saved
        patches keep loading; new entries can still be appended.</p>
      <label className="field"><span>Version</span><input value={version} placeholder="e.g. 2.2.0" onChange={e => setVersion(e.target.value)} /></label>
      <button disabled={!version.trim()} onClick={() => {
        if (confirm('Freeze ' + counts + ' as published in ' + version.trim() + '?')) edit(d => markPublished(d, version.trim()));
      }}>Mark interface as published</button>
    </Section>
  );
}

const CONFIG_NUMS = ['min', 'max', 'default', 'displayBase', 'displayMultiplier', 'displayOffset'] as const;

function ConfigEditor({ c, set }: { c: ParamConfig; set: (fn: (c: ParamConfig) => void) => void }) {
  const nums = c.type === 'button' ? [] : c.type === 'switch' ? CONFIG_NUMS.slice(0, 3) : CONFIG_NUMS;
  return (
    <>
      <Select label="Type" value={c.type} options={['param', 'switch', 'button']} onChange={v => set(c => {
        const t = v as ParamConfig['type'];
        for (const k of Object.keys(c)) delete (c as unknown as Record<string, unknown>)[k];
        c.type = t;
        if (t === 'param') Object.assign(c, { min: 0, max: 1, default: 0.5 });
        if (t === 'switch') Object.assign(c, { min: 0, max: 1, default: 0 });
      })} />
      {nums.map(k => (
        <Field key={k} label={k} type="number" value={c[k]} onCommit={v => set(c => { const n = num(v); if (n === undefined) delete c[k]; else c[k] = n; })} />
      ))}
      {c.type === 'param' && <>
        <Field label="unit" value={c.unit} onCommit={v => set(c => { if (v) c.unit = v; else delete c.unit; })} />
        <label className="field"><span>snap</span>
          <input type="checkbox" checked={!!c.snap} onChange={e => set(c => { if (e.target.checked) c.snap = true; else delete c.snap; })} />
        </label>
      </>}
      {c.type === 'switch' && (
        <Lines label="labels" value={c.labels ?? []} onCommit={v => set(c => { if (v.length) c.labels = v; else delete c.labels; })} />
      )}
    </>
  );
}

/** Edits one interface group. compact: inside the widget inspector (no placement list or reordering). */
export function GroupEditor({ skin, t, i, dispatch, compact, current }: {
  skin: Skin; t: Kind; i: number; dispatch: D; compact?: boolean; current?: number;
}) {
  const [idErr, setIdErr] = useState('');
  const list = skin.interface[KINDS[t]];
  const g: Group | undefined = list[i];
  if (!g) return null;
  const frozen = i < frozenCount(skin, t);
  const count = g.count ?? 1;
  const offset = enumOffsets(list)[i];
  const setG = (fn: (g: Group) => void) => dispatch({ type: 'edit', fn: d => fn(d.interface[KINDS[t]][i]) });
  const at = placements(skin, t, g.id, count);
  const W = skin.module.hp * HP_MM;

  return (
    <>
      <Section title={KINDS[t] + '[' + i + '] ' + g.id + (frozen ? ' (frozen)' : '')}>
        <Field label="Enum id" value={g.id} disabled={frozen} onCommit={v => {
          const to = asId(v), problem = renameProblem(skin, t, g.id, to);
          setIdErr(problem ?? '');
          if (problem) return;
          dispatch({ type: 'edit', fn: d => renameGroup(d, t, g.id, to) });
        }} />
        {idErr && <p className="hint error">{idErr}</p>}
        <Field label="Count" type="number" step={1} value={count} disabled={frozen} onCommit={v => {
          const n = Math.max(1, Math.round(Number(v)));
          const lost = at.slice(n).filter(w => w >= 0).length;
          if (lost && !confirm('Reducing the count removes ' + lost + ' placed widget(s). Continue?')) return;
          dispatch({ type: 'edit', fn: d => setCount(d, t, i, n) });
        }} />
        <div className="kv"><span>Enum</span><code>{g.id}_{t.toUpperCase()}{count > 1 ? ' = ' + offset + '..' + (offset + count - 1) : ' = ' + offset}</code></div>
        {count > 1 && (
          <Select label="Naming" value={g.names ? 'per index' : 'pattern'} options={['pattern', 'per index']}
            onChange={v => dispatch({ type: 'edit', fn: d => setNaming(d, t, i, v === 'per index') })} />
        )}
        {g.names
          ? <Lines label="Names" value={g.names} onCommit={v => setG(g => {
              const n = g.count ?? 1;
              const names = v.slice(0, n);
              while (names.length < n) names.push(g.names![names.length] ?? '');
              g.names = names;
            })} />
          : <Field label="Name" value={g.name} onCommit={v => setG(g => { if (v) g.name = v; else delete g.name; })} />}
        {!g.names && count > 1 && <p className="hint">{'{n}'} = index + 1, {'{i}'} = index. e.g. "{entryName(g, 0)}"</p>}
        {compact && current !== undefined && <div className="kv"><span>This one</span><span>{entryName(g, current)}</span></div>}
        <Field label="Description" value={g.description} onCommit={v => setG(g => { if (v) g.description = v; else delete g.description; })} />
        {frozen && <p className="hint">Shipped in {skin.interface.published?.version ?? 'a release'}: the id and count are locked so saved patches keep loading. Names and config can still change.</p>}
      </Section>
      {t === 'param' && (
        <Section title="Config">
          {g.config
            ? <ConfigEditor c={g.config} set={fn => setG(g => fn(g.config!))} />
            : <button onClick={() => setG(g => { g.config = { type: 'param', min: 0, max: 1, default: 0.5 }; })}>Add config</button>}
        </Section>
      )}
      {!compact && (
        <>
          <Section title={'Placement (' + at.filter(w => w >= 0).length + '/' + count + ')'}>
            <ul className="places">
              {at.map((wi, k) => {
                const w = wi >= 0 ? skin.widgets[wi] : null;
                return (
                  <li key={k}
                    className={w ? 'placed' : 'unplaced'}
                    draggable={!w}
                    onDragStart={e => e.dataTransfer.setData(ENTRY_DND, JSON.stringify({ t, id: g.id, index: k }))}
                    onClick={() => w && dispatch({ type: 'select', sel: [{ kind: 'widget', i: wi }] })}
                    title={w ? 'Select it on the panel' : 'Drag onto the panel, or click Place'}>
                    <span className="k">{k}</span>
                    <span className="nm">{entryName(g, k)}</span>
                    {w
                      ? <span className="at">{w.widget}{w.type !== t ? ' light' : ''} @ {w.x},{w.y}</span>
                      : <button className="mini" onClick={e => {
                          e.stopPropagation();
                          dispatch({ type: 'edit', fn: d => { placeEntry(d, t, g.id, k, Math.round(W / 2), Math.round(PANEL_H / 2)); }, sel: [{ kind: 'widget', i: skin.widgets.length }] });
                        }}>Place</button>}
                  </li>
                );
              })}
            </ul>
          </Section>
          <Section title="Order">
            <div className="buttons">
              <button disabled={frozen || i - 1 < frozenCount(skin, t)} onClick={() => dispatch({ type: 'edit', fn: d => { moveGroup(d, t, i, -1); }, sel: [{ kind: 'group', t, i: i - 1 }] })}>Move up</button>
              <button disabled={frozen || i + 1 >= list.length} onClick={() => dispatch({ type: 'edit', fn: d => { moveGroup(d, t, i, 1); }, sel: [{ kind: 'group', t, i: i + 1 }] })}>Move down</button>
              <button className="danger" disabled={frozen} onClick={() => {
                const placed = at.filter(w => w >= 0).length;
                if (!confirm('Delete ' + KINDS[t] + '.' + g.id + (placed ? ' and its ' + placed + ' widget(s)' : '') + '?')) return;
                dispatch({ type: 'edit', fn: d => deleteGroup(d, t, i), sel: [] });
              }}>Delete</button>
            </div>
            <p className="hint">{frozen ? 'Published entries keep their place in the enum.' : 'Order is enum order. Unpublished entries can move, but never above published ones.'}</p>
          </Section>
        </>
      )}
    </>
  );
}

/** Offset for a plain duplicate: one selection-width to the right, on the grid. */
export function duplicateOffset(skin: Skin, sel: ReturnType<typeof onCanvas>, lib?: Library | null): Offset {
  const b = bounds(skin, sel, lib);
  const g = skin.editor?.grid ?? 0.5;
  return { dx: b ? Math.ceil((b.x1 - b.x0 + 2) / g) * g : 10, dy: 0 };
}

function ArraySection({ skin, sel, dispatch, onPreview }: { skin: Skin; sel: ReturnType<typeof onCanvas>; dispatch: D; onPreview: (o: Offset[]) => void }) {
  const g = skin.editor?.grid ?? 0.5;
  const { lib } = useContext(CustomCtx);
  const b = bounds(skin, sel, lib)!;
  const step = (v: number) => round3(Math.ceil((v + 2) / g) * g);
  const [cols, setCols] = useState(1);
  const [rows, setRows] = useState(1);
  const [sx, setSx] = useState(step(b.x1 - b.x0));
  const [sy, setSy] = useState(step(b.y1 - b.y0));
  const [numberLabels, setNumberLabels] = useState(true);
  const [newEntries, setNewEntriesState] = useState(newEntriesPref.get);
  const setNewEntries = (v: boolean) => { newEntriesPref.set(v); setNewEntriesState(v); };
  const offsets = gridOffsets(Math.max(1, cols), Math.max(1, rows), sx, sy);
  const key = JSON.stringify(offsets);
  useEffect(() => { onPreview(offsets); return () => onPreview([]); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const summary = offsets.length ? describeReplicate(skin, sel, offsets, newEntries) : [];
  const intIn = (v: string) => Math.min(64, Math.max(1, Math.round(Number(v) || 1)));

  const apply = (offs: Offset[]) => dispatch({
    type: 'edit',
    fn: d => { replicate(d, sel, offs, numberLabels, newEntries); },
    // select originals and copies, so the whole array can be moved at once
    sel: [...sel, ...simulateNewSel(skin, sel, offs)],
  });

  return (
    <Section title="Duplicate / array">
      <div className="buttons">
        <button onClick={() => { const o = duplicateOffset(skin, sel, lib); dispatch({ type: 'edit', fn: d => { replicate(d, sel, [o], numberLabels, newEntries); }, sel: simulateNewSel(skin, sel, [o]) }); }}
          title="Ctrl+D">Duplicate</button>
      </div>
      <div className="grid2">
        <Field label="Columns" type="number" step={1} value={cols} onCommit={v => setCols(intIn(v))} />
        <Field label="Spacing X" type="number" step={g} value={sx} onCommit={v => setSx(Number(v))} />
        <Field label="Rows" type="number" step={1} value={rows} onCommit={v => setRows(intIn(v))} />
        <Field label="Spacing Y" type="number" step={g} value={sy} onCommit={v => setSy(Number(v))} />
      </div>
      <label className="field"><span>Each copy is a new entry</span>
        <input type="checkbox" checked={newEntries} onChange={e => setNewEntries(e.target.checked)}
          title="On: every copied knob, jack, etc. gets its own id (KNOB_1 -> KNOB_2), so each has its own name, description and settings. Off: copies become more slots of the original's id (KNOB_1[1], [2], ...) and share them." />
      </label>
      <label className="field"><span>Number labels</span>
        <input type="checkbox" checked={numberLabels} onChange={e => setNumberLabels(e.target.checked)} title="Lane 1 -> Lane 2, 3, ..." />
      </label>
      {summary.length > 0 && <ul className="summary">{summary.map((s, k) => <li key={k} className={s.startsWith('Published') ? 'warn' : ''}>{s}</li>)}</ul>}
      <button disabled={!offsets.length} onClick={() => { apply(offsets); setCols(1); setRows(1); }}>
        {offsets.length ? 'Create ' + (offsets.length + 1) + ' x' : 'Set columns or rows'}
      </button>
      <p className="hint">{newEntries
        ? 'Each copy gets its own interface entry (KNOB_1 -> KNOB_2, KNOB_3, ...): its own name, description and settings, which start as the original\'s.'
        : 'Copies become more slots of the same entry (KNOB_1[1], [2], ...), sharing its id, description and settings: right for one control repeated per lane. They take the next unplaced index, extend unpublished entries, and spin published, full ones off into new ones.'}</p>
    </Section>
  );
}

/** Indices replicate() will give the new items (it appends widgets, then labels, per copy). */
function simulateNewSel(skin: Skin, sel: ReturnType<typeof onCanvas>, offs: Offset[]): SelItem[] {
  const d = structuredClone(skin);
  return replicate(d, sel, offs);
}

const COLOR_REF = /^(@[A-Za-z_][A-Za-z0-9_]*|#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})|red|green|yellow|blue|white)$/;

/** A colour reference: theme "@name", hex, or a stock Rack light colour. Suggests the theme's colours. */
function ColorField({ label, skin, value, onCommit }: { label: string; skin: Skin; value?: string; onCommit: (v: string) => void }) {
  const names = Object.keys(skin.theme?.colors ?? {});
  const options = [
    ...names.map(n => ({ value: '@' + n, note: skin.theme!.colors![n] })),
    ...Object.keys(RACK_COLORS).map(n => ({ value: n, note: 'Rack stock' })),
  ];
  return (
    <div className="colorfield">
      <Field label={label} value={value} options={options} onCommit={onCommit} />
      <span className={'swatch' + (value && !COLOR_REF.test(value) ? ' bad' : '')} style={{ background: value ? resolveColor(value, skin, 'transparent') : 'transparent' }}
        title={value && !COLOR_REF.test(value) ? 'Not a colour: use @name, #rrggbb or a stock colour' : value ? resolveColor(value, skin, '') : 'default'} />
    </div>
  );
}

const KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

function ThemeSection({ skin, edit, env }: { skin: Skin; edit: (fn: (d: Skin) => void) => void; env: ThemeEnv }) {
  const colors = skin.theme?.colors ?? {};
  const fonts = skin.theme?.fonts ?? {};
  const [err, setErr] = useState('');
  const theme = (d: Skin) => (d.theme ??= {});
  const rename = (kind: 'colour' | 'font', from: string, raw: string) => {
    const to = raw.trim();
    if (to === from) return;
    const taken = kind === 'colour' ? to in colors : to in fonts;
    if (!KEY_RE.test(to)) return setErr(kind + ' names are letters, digits and _, not starting with a digit.');
    if (taken) return setErr(to + ' already exists.');
    setErr('');
    edit(d => (kind === 'colour' ? renameColor(d, from, to) : renameFont(d, from, to)));
  };
  return (
    <>
      <Section title="Theme colours">
        <div className="theme-rows">
          {Object.entries(colors).map(([name, hex]) => {
            const uses = colorUses(skin, name);
            const rgb = /^#[0-9a-fA-F]{6}/.exec(hex)?.[0] ?? '#000000';
            return (
              <div key={name} className="theme-row">
                <input type="color" value={rgb.toLowerCase()} title="Pick (keeps any alpha)"
                  onChange={e => { const v = e.target.value + hex.slice(7); edit(d => { theme(d).colors![name] = v; }); }} />
                <KeyInput value={name} onCommit={v => rename('colour', name, v)} />
                <KeyInput value={hex} mono onCommit={v => { if (/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(v.trim())) { setErr(''); edit(d => { theme(d).colors![name] = v.trim(); }); } else setErr(v + ' is not #rrggbb or #rrggbbaa.'); }} />
                <span className="uses" title="References from labels and lights">{uses}</span>
                <button className="mini" disabled={uses > 0} title={uses ? 'In use: change those references first' : 'Delete'}
                  onClick={() => edit(d => { delete theme(d).colors![name]; })}>x</button>
              </div>
            );
          })}
        </div>
        <button className="mini" onClick={() => edit(d => { const t = theme(d); t.colors = { ...t.colors, [uniqueKey(t.colors, 'color')]: '#ffffff' }; })}>+ colour</button>
        <p className="hint">Use them as @name for label and light colours. Renaming updates every reference.</p>
      </Section>
      <Section title="Theme fonts">
        <div className="theme-rows">
          {Object.entries(fonts).map(([key, path]) => {
            const uses = fontUses(skin, key);
            const st = env.fontStatus[key];
            return (
              <div key={key} className="theme-row font">
                <span className={'fstatus ' + (st ?? '')} title={st === 'missing' ? 'Not found: pick the plugin folder' : st} />
                <KeyInput value={key} onCommit={v => rename('font', key, v)} />
                <KeyInput value={path} mono onCommit={v => edit(d => { theme(d).fonts![key] = v.trim(); })} />
                <span className="uses" title="Labels using it">{uses}</span>
                <button className="mini" disabled={uses > 0} title={uses ? 'Labels use it' : 'Delete'}
                  onClick={() => edit(d => { delete theme(d).fonts![key]; })}>x</button>
              </div>
            );
          })}
        </div>
        <button className="mini" onClick={() => edit(d => { const t = theme(d); t.fonts = { ...t.fonts, [uniqueKey(t.fonts, 'font')]: 'res/fonts/' }; })}>+ font</button>
        <div className="kv"><span>Plugin folder</span><span>{env.pluginRoot ?? '(not set)'} {env.pickPluginRoot && <button className="mini" onClick={env.pickPluginRoot}>Pick...</button>}</span></div>
        <p className="hint">Font paths are relative to the plugin root (it ships them). Pick the plugin's folder to preview labels in them.</p>
      </Section>
      {err && <p className="hint error">{err}</p>}
    </>
  );
}

function KeyInput({ value, onCommit, mono }: { value: string; onCommit: (v: string) => void; mono?: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input className={mono ? 'mono' : ''} value={v} onChange={e => setV(e.target.value)}
      onBlur={() => { if (v !== value) onCommit(v); }}
      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setV(value); }} />
  );
}

// ---- Custom components: the plugin's component library (SPEC "Custom components"), made in the builder.

export interface LibraryEnv {
  lib: Library | null;
  path: string | null;                    // the library file, inside the opened folder
  canBuild: boolean;                      // the opened folder is the plugin root
  openBuilder: (name?: string) => void;
  remove: (name: string) => void;
}

function CustomSection({ skin, env }: { skin: Skin; env: LibraryEnv }) {
  const comps = Object.entries(env.lib?.components ?? {});
  return (
    <Section title="Custom components">
      {comps.map(([name, c]) => {
        const uses = componentUses(skin, name);
        return (
          <div key={name} className="custom-row">
            <svg className="custom-preview" viewBox="-7 -7 14 14"><Glyph cls={name} /></svg>
            <code title={c.from ? 'Artwork: ' + c.from : undefined}>{name}</code>
            <small>{c.type}{c.external ? ', own C++' : ''}</small>
            <span className="uses" title="Widgets using it in this skin">{uses}</span>
            <button className="mini" disabled={!env.canBuild} onClick={() => env.openBuilder(name)}>Edit</button>
            <button className="mini" disabled={uses > 0 || !env.canBuild} title={uses ? 'Widgets use it: change their class first' : 'Remove from the library'} onClick={() => env.remove(name)}>x</button>
          </div>
        );
      })}
      {env.canBuild
        ? <button className="mini" onClick={() => env.openBuilder()}>+ New control…</button>
        : <p className="hint">Open your plugin's root folder (the one with plugin.json) to make your own controls.</p>}
      <p className="hint">
        Your plugin's own knobs, switches, buttons and jacks, shared by all its modules{env.path ? <> (<code>{env.path}</code>)</> : null}.
        The plugin's generator writes their C++ classes.
      </p>
    </Section>
  );
}
