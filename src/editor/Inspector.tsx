// Properties of the selection; module settings when nothing is selected.
import { useState, useEffect, type Dispatch, type ReactNode } from 'react';
import type { Skin, Widget, Label, Kind, Group, ParamConfig } from '../core/types.ts';
import { KINDS } from '../core/check.ts';
import { BY_CLASS, COMPONENTS } from '../core/components.ts';
import type { CustomComponent } from '../core/types.ts';
import { Glyph } from './Glyph.tsx';
import { useSvgSizes } from './svgSize.ts';
import type { LayerUrls } from './custom.ts';
import { onCanvas, type Action, type SelItem } from './store.ts';
import { ENTRY_DND } from './Canvas.tsx';
import { HP_MM, PANEL_H } from '../core/check.ts';
import { RACK_COLORS, resolveColor } from './colors.ts';
import type { FontStatus } from './fonts.ts';
import {
  colorUses, fontUses, renameColor, renameFont, uniqueKey, componentUses, renameComponent,
  bounds, describeReplicate, gridOffsets, replicate, round3, type Offset,
  centre, deleteGroup, entryName, enumOffsets, frozenCount, markPublished, moveGroup, moveTo, placeEntry, placements,
  renameGroup, setCount, setNaming,
} from './ops.ts';

type D = Dispatch<Action>;

// A text/number input that commits on blur or Enter, so typing isn't one undo step per keystroke.
function Field({ label, value, onCommit, type = 'text', step, disabled, list }: {
  label: string; value: string | number | undefined; onCommit: (v: string) => void;
  type?: 'text' | 'number'; step?: number; disabled?: boolean; list?: string;
}) {
  const [v, setV] = useState(String(value ?? ''));
  useEffect(() => setV(String(value ?? '')), [value]);
  const commit = () => { if (v !== String(value ?? '')) onCommit(v); };
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type={type} step={step} value={v} disabled={disabled} list={list}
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

const num = (s: string) => (s.trim() === '' ? undefined : Number(s));
const Section = ({ title, children }: { title: string; children: ReactNode }) => <section><h3>{title}</h3>{children}</section>;

export interface ThemeEnv {
  fontStatus: Record<string, FontStatus>; layerUrls: LayerUrls; svgFiles: string[];
  pluginRoot: string | null; pickPluginRoot: (() => void) | null;
}

export function Inspector({ skin, sel, dispatch, onPreview, theme }: {
  skin: Skin; sel: SelItem[]; dispatch: D; onPreview: (o: Offset[]) => void; theme: ThemeEnv;
}) {
  const edit = (fn: (d: Skin) => void) => dispatch({ type: 'edit', fn });
  const g = sel.length === 1 && sel[0].kind === 'group' ? sel[0] : null;
  const canvas = onCanvas(sel);
  return (
    <aside className="inspector">
      {sel.length === 0 && <ModulePanel skin={skin} edit={edit} />}
      {sel.length === 0 && <ThemeSection skin={skin} edit={edit} env={theme} />}
      {sel.length === 0 && <CustomSection skin={skin} edit={edit} env={theme} />}
      {g && <GroupEditor key={g.t + g.i} skin={skin} t={g.t} i={g.i} dispatch={dispatch} />}
      {sel.length === 1 && sel[0].kind === 'widget' && <WidgetPanel skin={skin} i={sel[0].i} w={skin.widgets[sel[0].i]} edit={edit} />}
      {sel.length === 1 && sel[0].kind === 'label' && <LabelPanel skin={skin} i={sel[0].i} l={skin.labels![sel[0].i]} edit={edit} />}
      {canvas.length > 1 && <MultiPanel skin={skin} sel={canvas} edit={edit} />}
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

function WidgetPanel({ skin, i, w, edit }: { skin: Skin; i: number; w: Widget; edit: (fn: (d: Skin) => void) => void }) {
  // The group editor speaks Actions; inside the widget panel only its edits matter (selection stays on the widget).
  const editDispatch = (a: Action) => { if (a.type === 'edit') edit(a.fn); };
  const set = (fn: (w: Widget) => void) => edit(d => fn(d.widgets[i]));
  const isDisplay = w.type === 'display';
  const kind = w.type as Kind;
  const groups = isDisplay ? [] : skin.interface[KINDS[kind]];
  const g = groups.find(g => g.id === w.id);
  const classes = [
    ...Object.entries(skin.components ?? {}).filter(([, c]) => !isDisplay && (c.kinds as Kind[]).includes(kind)).map(([cls]) => cls),
    ...COMPONENTS.filter(c => isDisplay || c.kinds.includes(kind)).map(c => c.cls),
  ];
  return (
    <>
      <Section title={isDisplay ? 'Display' : w.type.charAt(0).toUpperCase() + w.type.slice(1)}>
        <Field label="Class" value={w.widget} list="classes" onCommit={v => set(w => { w.widget = v; })} />
        <datalist id="classes">{classes.map(c => <option key={c} value={c} />)}</datalist>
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
        </>}
        {!isDisplay && <Field label="Rotation" type="number" value={w.rotation} onCommit={v => set(w => { const r = num(v); if (r) w.rotation = r; else delete w.rotation; })} />}
        {w.light && <ColorField label="Light colour" skin={skin} value={w.light.color} onCommit={v => set(w => { if (v) w.light!.color = v; else delete w.light!.color; })} />}
        {w.type === 'light' && <ColorField label="Colour" skin={skin} value={w.color} onCommit={v => set(w => { if (v) w.color = v; else delete w.color; })} />}
        <Field label="Note" value={w.note} onCommit={v => set(w => { if (v) w.note = v; else delete w.note; })} />
      </Section>
      {g && <GroupEditor skin={skin} t={kind} i={groups.indexOf(g)} dispatch={d => editDispatch(d)} compact current={w.index ?? 0} />}
    </>
  );
}

function LabelPanel({ skin, i, l, edit }: { skin: Skin; i: number; l: Label; edit: (fn: (d: Skin) => void) => void }) {
  const set = (fn: (l: Label) => void) => edit(d => fn(d.labels![i]));
  const fonts = Object.keys(skin.theme?.fonts ?? {});
  return (
    <Section title="Label">
      <Field label="Text" value={l.text} onCommit={v => set(l => { l.text = v; })} />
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

function MultiPanel({ skin, sel, edit }: { skin: Skin; sel: ReturnType<typeof onCanvas>; edit: (fn: (d: Skin) => void) => void }) {
  const pts = sel.map(s => ({ s, ...centre(skin, s) }));
  const align = (axis: 'x' | 'y') => edit(d => {
    const v = pts[0][axis];
    for (const p of pts) moveTo(d, p.s, axis === 'x' ? v : p.x, axis === 'y' ? v : p.y);
  });
  const distribute = (axis: 'x' | 'y') => edit(d => {
    const sorted = [...pts].sort((a, b) => a[axis] - b[axis]);
    const a = sorted[0][axis], b = sorted[sorted.length - 1][axis];
    sorted.forEach((p, k) => {
      const v = a + ((b - a) * k) / (sorted.length - 1);
      moveTo(d, p.s, axis === 'x' ? v : p.x, axis === 'y' ? v : p.y);
    });
  });
  return (
    <Section title={`${sel.length} selected`}>
      <div className="buttons">
        <button onClick={() => align('x')} title="Same X as the first selected">Align X</button>
        <button onClick={() => align('y')} title="Same Y as the first selected">Align Y</button>
        <button onClick={() => distribute('x')} disabled={sel.length < 3}>Distribute X</button>
        <button onClick={() => distribute('y')} disabled={sel.length < 3}>Distribute Y</button>
      </div>
      <p className="hint">Aligns centres. Shift-click to add or remove items.</p>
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
          const to = v.trim().toUpperCase();
          if (!/^[A-Z][A-Z0-9_]*$/.test(to)) return setIdErr('Upper case letters, digits and _; starts with a letter.');
          if (list.some(o => o !== g && o.id === to)) return setIdErr(to + ' is already a ' + t + '.');
          setIdErr('');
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
export function duplicateOffset(skin: Skin, sel: ReturnType<typeof onCanvas>): Offset {
  const b = bounds(skin, sel);
  const g = skin.editor?.grid ?? 0.5;
  return { dx: b ? Math.ceil((b.x1 - b.x0 + 2) / g) * g : 10, dy: 0 };
}

function ArraySection({ skin, sel, dispatch, onPreview }: { skin: Skin; sel: ReturnType<typeof onCanvas>; dispatch: D; onPreview: (o: Offset[]) => void }) {
  const g = skin.editor?.grid ?? 0.5;
  const b = bounds(skin, sel)!;
  const step = (v: number) => round3(Math.ceil((v + 2) / g) * g);
  const [cols, setCols] = useState(1);
  const [rows, setRows] = useState(1);
  const [sx, setSx] = useState(step(b.x1 - b.x0));
  const [sy, setSy] = useState(step(b.y1 - b.y0));
  const [numberLabels, setNumberLabels] = useState(true);
  const offsets = gridOffsets(Math.max(1, cols), Math.max(1, rows), sx, sy);
  const key = JSON.stringify(offsets);
  useEffect(() => { onPreview(offsets); return () => onPreview([]); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const summary = offsets.length ? describeReplicate(skin, sel, offsets) : [];
  const intIn = (v: string) => Math.min(64, Math.max(1, Math.round(Number(v) || 1)));

  const apply = (offs: Offset[]) => dispatch({
    type: 'edit',
    fn: d => { replicate(d, sel, offs, numberLabels); },
    // select originals and copies, so the whole array can be moved at once
    sel: [...sel, ...simulateNewSel(skin, sel, offs)],
  });

  return (
    <Section title="Duplicate / array">
      <div className="buttons">
        <button onClick={() => { const o = duplicateOffset(skin, sel); dispatch({ type: 'edit', fn: d => { replicate(d, sel, [o], numberLabels); }, sel: simulateNewSel(skin, sel, [o]) }); }}
          title="Ctrl+D">Duplicate</button>
      </div>
      <div className="grid2">
        <Field label="Columns" type="number" step={1} value={cols} onCommit={v => setCols(intIn(v))} />
        <Field label="Spacing X" type="number" step={g} value={sx} onCommit={v => setSx(Number(v))} />
        <Field label="Rows" type="number" step={1} value={rows} onCommit={v => setRows(intIn(v))} />
        <Field label="Spacing Y" type="number" step={g} value={sy} onCommit={v => setSy(Number(v))} />
      </div>
      <label className="field"><span>Number labels</span>
        <input type="checkbox" checked={numberLabels} onChange={e => setNumberLabels(e.target.checked)} title="Lane 1 -> Lane 2, 3, ..." />
      </label>
      {summary.length > 0 && <ul className="summary">{summary.map((s, k) => <li key={k} className={s.startsWith('Published') ? 'warn' : ''}>{s}</li>)}</ul>}
      <button disabled={!offsets.length} onClick={() => { apply(offsets); setCols(1); setRows(1); }}>
        {offsets.length ? 'Create ' + (offsets.length + 1) + ' x' : 'Set columns or rows'}
      </button>
      <p className="hint">Copies take the next unplaced index of each group, extend unpublished groups, and spin published, full groups off into new ones.</p>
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
  const id = 'colors-' + label.replace(/\W/g, '');
  return (
    <div className="colorfield">
      <Field label={label} value={value} list={id} onCommit={onCommit} />
      <datalist id={id}>
        {names.map(n => <option key={n} value={'@' + n}>{skin.theme!.colors![n]}</option>)}
        {Object.keys(RACK_COLORS).map(n => <option key={n} value={n}>Rack stock</option>)}
      </datalist>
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

function KeyInput({ value, onCommit, mono, list }: { value: string; onCommit: (v: string) => void; mono?: boolean; list?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input className={mono ? 'mono' : ''} value={v} list={list} onChange={e => setV(e.target.value)}
      onBlur={() => { if (v !== value) onCommit(v); }}
      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setV(value); }} />
  );
}

// ---- Custom components: the plugin's own C++ classes, drawn from its SVGs (SPEC "Custom components").

const CLASS_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const CUSTOM_KINDS = ['param', 'input', 'output'] as const;

function CustomSection({ skin, edit, env }: { skin: Skin; edit: (fn: (d: Skin) => void) => void; env: ThemeEnv }) {
  const comps = skin.components ?? {};
  const [err, setErr] = useState('');
  const rename = (from: string, to: string) => {
    to = to.trim();
    if (to === from) return;
    if (!CLASS_RE.test(to)) return setErr('Class names are letters, digits and _, not starting with a digit.');
    if (to in comps || BY_CLASS.has(to)) return setErr(to + ' already exists.');
    setErr('');
    edit(d => renameComponent(d, from, to));
  };
  const add = () => edit(d => {
    d.components = { ...d.components, [uniqueKey(d.components, 'MyComponent')]: { kinds: ['input', 'output'], layers: [''] } };
  });
  return (
    <Section title="Custom components">
      {Object.entries(comps).map(([name, c]) => (
        <CustomCard key={name} name={name} c={c} uses={componentUses(skin, name)} env={env}
          onRename={to => rename(name, to)}
          set={fn => edit(d => fn(d.components![name]))}
          onDelete={() => edit(d => { delete d.components![name]; if (!Object.keys(d.components!).length) delete d.components; })} />
      ))}
      <button className="mini" onClick={add}>+ component</button>
      <datalist id="svg-files">{env.svgFiles.map(f => <option key={f} value={f} />)}</datalist>
      {!env.pluginRoot && env.pickPluginRoot && (
        <div className="kv"><span>Plugin folder</span><span>(not set) <button className="mini" onClick={env.pickPluginRoot}>Pick...</button></span></div>
      )}
      <p className="hint">
        Your plugin's own component classes. Layers are SVGs relative to the plugin root, bottom first. Declare the
        class in C++ (e.g. in plugin.hpp): the generator uses the name as is.
      </p>
      {err && <p className="hint error">{err}</p>}
    </Section>
  );
}

function CustomCard({ name, c, uses, env, onRename, set, onDelete }: {
  name: string; c: CustomComponent; uses: number; env: ThemeEnv;
  onRename: (to: string) => void; set: (fn: (c: CustomComponent) => void) => void; onDelete: () => void;
}) {
  const urls = c.layers.map(l => env.layerUrls[l]);
  const found = urls.filter((u): u is string => !!u);
  const sizes = useSvgSizes(found);
  const svgMm = Math.round(Math.max(0, ...sizes.map(s => (s ? Math.max(s.w, s.h) : 0))) * 100) / 100;
  const status = urls.some(u => u === null) ? 'missing' : c.layers.length && found.length === c.layers.length ? 'loaded' : '';
  const isParam = c.kinds.includes('param');
  const toggleKind = (k: typeof CUSTOM_KINDS[number], on: boolean) => set(c => {
    const next = CUSTOM_KINDS.filter(x => (x === k ? on : c.kinds.includes(x)));
    if (next.length) c.kinds = next;
    if (!next.includes('param')) { delete c.config; delete c.lit; }
  });
  return (
    <div className="custom-card">
      <div className="theme-row font">
        <span className={'fstatus ' + status} title={status === 'missing' ? 'An SVG layer was not found: check the path, or pick the plugin folder' : status} />
        <KeyInput value={name} mono onCommit={onRename} />
        <svg className="custom-preview" viewBox="-7 -7 14 14"><Glyph cls={name} /></svg>
        <span className="uses" title="Widgets using it">{uses}</span>
        <button className="mini" disabled={uses > 0} title={uses ? 'Widgets use it: change their class first' : 'Delete'} onClick={onDelete}>x</button>
      </div>
      <div className="field"><span>Kinds</span>
        <span className="kinds">
          {CUSTOM_KINDS.map(k => (
            <label key={k}><input type="checkbox" checked={c.kinds.includes(k)} onChange={e => toggleKind(k, e.target.checked)} />{k}</label>
          ))}
        </span>
      </div>
      <div className="field"><span>Layers</span>
        <div className="layers">
          {c.layers.map((l, i) => (
            <div key={i} className="layer-row">
              <KeyInput value={l} mono list="svg-files" onCommit={v => set(c => { c.layers[i] = v.trim(); })} />
              <button className="mini" title="Remove layer" onClick={() => set(c => { c.layers.splice(i, 1); })}>x</button>
            </div>
          ))}
          <button className="mini" onClick={() => set(c => { c.layers.push(''); })}>+ layer</button>
        </div>
      </div>
      <div className="field"><span>Footprint mm</span>
        <span className="footprint">
          <KeyInput value={c.footprint === undefined ? '' : String(c.footprint)} onCommit={v => set(c => {
            const n = Number(v);
            if (v.trim() && n > 0) c.footprint = n; else delete c.footprint;
          })} />
          {svgMm > 0 && svgMm !== c.footprint && (
            <button className="mini" title="Use the largest layer's size" onClick={() => set(c => { c.footprint = svgMm; })}>{svgMm} from SVG</button>
          )}
        </span>
      </div>
      {isParam && (
        <>
          <Select label="Param type" value={c.config ?? 'param'} options={['param', 'switch', 'button', 'latch']}
            onChange={v => set(c => { if (v === 'param') delete c.config; else c.config = v as CustomComponent['config']; })} />
          <label className="field"><span>Has light</span>
            <input type="checkbox" checked={!!c.lit} onChange={e => set(c => { if (e.target.checked) c.lit = true; else delete c.lit; })} />
          </label>
        </>
      )}
    </div>
  );
}
