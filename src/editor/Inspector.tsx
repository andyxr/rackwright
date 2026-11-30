// Properties of the selection; module settings when nothing is selected.
import { useState, useEffect, type Dispatch, type ReactNode } from 'react';
import type { Skin, Widget, Label, Kind } from '../core/types.ts';
import { KINDS } from '../core/check.ts';
import { COMPONENTS } from '../core/components.ts';
import type { Action, SelItem } from './store.ts';
import { centre, isFrozen, moveTo, renameGroup } from './ops.ts';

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

export function Inspector({ skin, sel, dispatch }: { skin: Skin; sel: SelItem[]; dispatch: D }) {
  const edit = (fn: (d: Skin) => void) => dispatch({ type: 'edit', fn });
  return (
    <aside className="inspector">
      {sel.length === 0 && <ModulePanel skin={skin} edit={edit} />}
      {sel.length === 1 && sel[0].kind === 'widget' && <WidgetPanel skin={skin} i={sel[0].i} w={skin.widgets[sel[0].i]} edit={edit} />}
      {sel.length === 1 && sel[0].kind === 'label' && <LabelPanel skin={skin} i={sel[0].i} l={skin.labels![sel[0].i]} edit={edit} />}
      {sel.length > 1 && <MultiPanel skin={skin} sel={sel} edit={edit} />}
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
        {pub && <p className="hint">Published in {pub.version ?? 'a release'}: the frozen entries can't be renamed or resized.</p>}
      </Section>
    </>
  );
}

function WidgetPanel({ skin, i, w, edit }: { skin: Skin; i: number; w: Widget; edit: (fn: (d: Skin) => void) => void }) {
  const set = (fn: (w: Widget) => void) => edit(d => fn(d.widgets[i]));
  const isDisplay = w.type === 'display';
  const kind = w.type as Kind;
  const groups = isDisplay ? [] : skin.interface[KINDS[kind]];
  const g = groups.find(g => g.id === w.id);
  const frozen = !isDisplay && isFrozen(skin, kind, w.id);
  const classes = COMPONENTS.filter(c => isDisplay || c.kinds.includes(kind)).map(c => c.cls);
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
        {w.light && <Field label="Light colour" value={w.light.color} onCommit={v => set(w => { if (v) w.light!.color = v; else delete w.light!.color; })} />}
        {w.type === 'light' && <Field label="Colour" value={w.color} onCommit={v => set(w => { if (v) w.color = v; else delete w.color; })} />}
        <Field label="Note" value={w.note} onCommit={v => set(w => { if (v) w.note = v; else delete w.note; })} />
      </Section>
      {g && (
        <Section title={`${KINDS[kind]}.${g.id}${frozen ? ' (frozen)' : ''}`}>
          <Field label="Enum id" value={g.id} disabled={frozen}
            onCommit={v => { const to = v.trim().toUpperCase(); if (/^[A-Z][A-Z0-9_]*$/.test(to) && !groups.some(o => o.id === to)) edit(d => renameGroup(d, kind, g.id, to)); }} />
          <Field label="Count" type="number" step={1} value={g.count ?? 1} disabled={frozen}
            onCommit={v => edit(d => { const gg = d.interface[KINDS[kind]].find(x => x.id === g.id)!; const n = Math.max(1, Math.round(Number(v))); if (n > 1) gg.count = n; else delete gg.count; })} />
          {!g.names && <Field label="Name" value={g.name} onCommit={v => edit(d => { d.interface[KINDS[kind]].find(x => x.id === g.id)!.name = v; })} />}
          {g.names && <div className="kv"><span>Name</span><span>{g.names[w.index ?? 0]}</span></div>}
          {g.config && <div className="kv"><span>Config</span><code>{JSON.stringify(g.config)}</code></div>}
          {frozen && <p className="hint">Shipped in {skin.interface.published?.version ?? 'a release'}; renaming or resizing it would break saved patches.</p>}
        </Section>
      )}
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
      <Field label="Colour" value={l.color} onCommit={v => set(l => { if (v) l.color = v; else delete l.color; })} />
      <Select label="Align" value={l.align ?? 'center'} options={['left', 'center', 'right']} onChange={v => set(l => { l.align = v as Label['align']; })} />
      <Field label="Spacing" type="number" step={0.05} value={l.letterSpacing} onCommit={v => set(l => { const n = num(v); if (n) l.letterSpacing = n; else delete l.letterSpacing; })} />
      <Field label="For" value={l.for} onCommit={v => set(l => { if (v) l.for = v; else delete l.for; })} />
    </Section>
  );
}

function MultiPanel({ skin, sel, edit }: { skin: Skin; sel: SelItem[]; edit: (fn: (d: Skin) => void) => void }) {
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
