// The component builder: a guided way to make a plugin control (knob, switch, button, jack) without writing C++.
// Start from one of Rack's controls or your own SVGs, recolour it, set how it behaves, name it. Saving writes the SVGs
// into the plugin and an entry into its component library; the plugin's generator writes the C++ class from that.
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE, type ReactNode } from 'react';
import { CONTROL_TYPES, type ControlType, type Library } from '../core/library.ts';
import { NO_ADJUST, colorsIn, targetOf } from '../core/recolor.ts';
import { RACK_BASE } from '../core/components.ts';
import {
  STEPS, allSrcs, draftFrom, finalSvg, newDraft, partsOf, plan, srcKey, stepProblem, templatesFor, withTemplate, withType,
  type Draft, type Parts, type Planned, type Src,
} from './build.ts';
import { svgTextSize, type Size } from './svgSize.ts';

export interface BuilderProps {
  lib: Library;
  editing?: string;                                   // a library entry to change; else a new one
  themeColors: Record<string, string>;
  svgFiles: string[];                                 // the plugin's SVGs, suggested for "own" artwork
  readPlugin: (path: string) => Promise<string | null>;
  onSave: (r: Planned & { name: string; prev?: string }) => Promise<void>;
  onCancel: () => void;
}

const TYPE_INFO: Record<ControlType, { title: string; text: string }> = {
  knob: { title: 'Knob', text: 'Turns between two angles. A part that rotates, with optional static layers under and over it.' },
  switch: { title: 'Switch', text: 'Flips between positions (2 or more), one picture per position.' },
  button: { title: 'Button', text: 'Pressed and released, or latching on and off. Can hold a light.' },
  port: { title: 'Jack', text: 'An input or output socket. One picture, with optional static layers.' },
};

async function readSrc(s: Src, readPlugin: BuilderProps['readPlugin']): Promise<string | null> {
  if ('plugin' in s) return s.plugin.trim() ? readPlugin(s.plugin.trim()) : null;
  try {
    const res = await fetch(RACK_BASE + s.rack + '.svg');
    return res.ok ? await res.text() : null;
  } catch { return null; }
}

export function Builder(props: BuilderProps) {
  const { lib, editing, onCancel } = props;
  const [d, setD] = useState<Draft>(() => (editing && lib.components[editing] ? draftFrom(editing, lib.components[editing]) : newDraft()));
  const [step, setStep] = useState(editing ? 1 : 0);
  const [texts, setTexts] = useState<Record<string, string | null>>({});
  const pending = useRef(new Set<string>());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const up = (fn: (d: Draft) => Draft) => { setErr(''); setD(fn); };

  // Every SVG the draft uses, loaded once each.
  const parts = partsOf(d);
  const srcs = allSrcs(parts);
  const keys = srcs.map(srcKey).join('|');
  useEffect(() => {
    for (const s of srcs) {
      const k = srcKey(s);
      if (k in texts || pending.current.has(k) || ('plugin' in s && !s.plugin.trim())) continue;
      pending.current.add(k);
      readSrc(s, props.readPlugin).then(text => { pending.current.delete(k); setTexts(t => ({ ...t, [k]: text })); });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys]);

  // Recoloured text, blob URL and size per source.
  const recoloured = useMemo(() => {
    const out: Record<string, { url: string; size: Size | null }> = {};
    for (const s of srcs) {
      const k = srcKey(s), t = texts[k];
      if (!t || out[k]) continue;
      let rec: string;
      try { rec = finalSvg(d, t); } catch { rec = t; }
      out[k] = { url: URL.createObjectURL(new Blob([rec], { type: 'image/svg+xml' })), size: svgTextSize(rec) };
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, texts, d.map, d.adjust, d.scale]);
  useEffect(() => () => Object.values(recoloured).forEach(r => URL.revokeObjectURL(r.url)), [recoloured]);

  // The control's size as drawn (largest side of its largest layer), before scaling.
  const natural = useMemo(() => {
    const ds = srcs.map(s => texts[srcKey(s)]).filter((t): t is string => !!t).map(svgTextSize).filter((s): s is Size => !!s).map(s => Math.max(s.w, s.h));
    return ds.length ? Math.max(...ds) : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, texts]);
  const scaleProblem = useMemo(() => {
    for (const s of srcs) { const t = texts[srcKey(s)]; if (t) try { finalSvg({ ...d, map: {}, adjust: NO_ADJUST }, t); } catch (e) { return ('plugin' in s ? s.plugin : s.rack) + ': ' + (e as Error).message; } }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, texts, d.scale]);

  const autoFoot = useMemo(() => {
    const ds = srcs.map(s => recoloured[srcKey(s)]?.size).filter((s): s is Size => !!s).map(s => Math.max(s.w, s.h));
    return ds.length ? Math.round(Math.max(...ds) * 100) / 100 : undefined;
  }, [srcs, recoloured]);

  const loading = srcs.some(s => texts[srcKey(s)] === undefined && !('plugin' in s && !s.plugin.trim()));
  const missing = srcs.filter(s => texts[srcKey(s)] === null && !('plugin' in s && !s.plugin.trim()));
  const problem = stepProblem(d, step, lib, editing)
    ?? (step === 1 && missing.length ? 'Not found: ' + missing.map(s => ('plugin' in s ? s.plugin : s.rack + '.svg')).join(', ') : null)
    ?? (step === 1 && loading ? 'Loading…' : null)
    ?? (scaleProblem ? 'Can\'t resize ' + scaleProblem : null);

  const save = async () => {
    setBusy(true);
    setErr('');
    try {
      const p = plan(d, texts, autoFoot);
      await props.onSave({ ...p, name: d.name.trim(), prev: editing });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="builder-backdrop" onPointerDown={e => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="builder" role="dialog" aria-label="Component builder">
        <header>
          <strong>{editing ? 'Edit ' + editing : 'New control'}</strong>
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li key={s} className={(i === step ? 'on ' : '') + (i < step ? 'done' : '')}>
                <button className="link" disabled={i > step && !!firstBlock(d, step, i, lib, editing)} onClick={() => setStep(i)}>{i + 1}. {s}</button>
              </li>
            ))}
          </ol>
          <button className="mini" onClick={onCancel} title="Close (Esc)">x</button>
        </header>
        <div className="builder-body">
          <div className="builder-step">
            {step === 0 && <TypeStep d={d} up={up} />}
            {step === 1 && <ArtworkStep d={d} up={up} parts={parts} svgFiles={props.svgFiles} texts={texts} natural={natural} />}
            {step === 2 && <ColourStep d={d} up={up} texts={srcs.map(s => texts[srcKey(s)]).filter((t): t is string => !!t)} themeColors={props.themeColors} />}
            {step === 3 && <BehaviourStep d={d} up={up} />}
            {step === 4 && <SaveStep d={d} up={up} autoFoot={autoFoot} plan={!loading && !missing.length ? safePlan(d, texts, autoFoot) : null} editing={editing} />}
          </div>
          <Preview d={d} parts={parts} layers={recoloured} autoFoot={autoFoot} />
        </div>
        <footer>
          {(err || problem) && <span className={'hint' + (err ? ' error' : '')}>{err || problem}</span>}
          <span className="grow" />
          <button onClick={onCancel}>Cancel</button>
          <button disabled={step === 0} onClick={() => setStep(s => s - 1)}>Back</button>
          {step < STEPS.length - 1
            ? <button className="primary" disabled={!!problem} onClick={() => setStep(s => s + 1)}>Next</button>
            : <button className="primary" disabled={!!problem || busy} onClick={save}>{editing ? 'Save changes' : 'Create control'}</button>}
        </footer>
      </div>
    </div>
  );
}

/** The first step before `to` that isn't finished (so the header can't skip past it). */
function firstBlock(d: Draft, from: number, to: number, lib: Library, editing?: string): number | null {
  for (let i = from; i < to; i++) if (stepProblem(d, i, lib, editing)) return i;
  return null;
}

function safePlan(d: Draft, texts: Record<string, string | null>, autoFoot?: number): Planned | null {
  try { return plan({ ...d, name: d.name.trim() || 'Name' }, texts, autoFoot); } catch { return null; }
}

type Up = (fn: (d: Draft) => Draft) => void;

const Step = ({ title, children, hint }: { title: string; children: ReactNode; hint?: ReactNode }) => (
  <>
    <h2>{title}</h2>
    {hint && <p className="hint">{hint}</p>}
    {children}
  </>
);

function TypeStep({ d, up }: { d: Draft; up: Up }) {
  return (
    <Step title="What kind of control?" hint="This decides how it behaves in Rack and which C++ class it becomes.">
      <div className="type-cards">
        {CONTROL_TYPES.map(t => (
          <button key={t} className={'type-card' + (d.type === t ? ' on' : '')} onClick={() => up(d => withType(d, t))}>
            <strong>{TYPE_INFO[t].title}</strong>
            <span>{TYPE_INFO[t].text}</span>
          </button>
        ))}
      </div>
    </Step>
  );
}

function ArtworkStep({ d, up, parts, svgFiles, texts, natural }: { d: Draft; up: Up; parts: Parts; svgFiles: string[]; texts: Record<string, string | null>; natural?: number }) {
  const setOwn = (fn: (p: Parts) => void) => up(d => { const own = structuredClone(d.own); fn(own); return { ...d, own }; });
  const moving = d.type === 'knob' ? 'Rotating part' : d.type === 'port' ? 'Jack' : d.type === 'switch' ? 'Positions' : 'Released, pressed';
  return (
    <Step title="Artwork">
      <div className="radio-row">
        <label><input type="radio" checked={d.origin === 'rack'} onChange={() => up(d => ({ ...d, origin: 'rack', map: {}, adjust: NO_ADJUST, scale: 1 }))} />Start from one of Rack's controls</label>
        <label><input type="radio" checked={d.origin === 'own'} onChange={() => up(d => ({ ...d, origin: 'own', map: {}, adjust: NO_ADJUST, scale: 1 }))} />Use my own SVG files</label>
      </div>
      {d.origin === 'rack' ? (
        <>
          <div className="stock-tiles">
            {templatesFor(d.type).map(t => (
              <button key={t.id} className={'tile' + (d.template === t.id ? ' on' : '')} title={t.id} onClick={() => up(d => withTemplate(d, t.id))}>
                <span className="stock-img">
                  {[...t.below, t.main[0], ...t.above].map(s => <img key={s} src={RACK_BASE + s + '.svg'} alt="" />)}
                </span>
                <span>{t.id.replace(/Knob$|Port$/, '')}</span>
              </button>
            ))}
          </div>
          <p className="hint">
            You'll recolour it next, and the copy goes into your plugin's <code>res/components/</code>. Rack's component
            artwork is (c) VCV under CC BY-NC 4.0: free plugins may use it with credit (the files carry it); selling a
            plugin that uses it needs the VCV Library or a licence from VCV.
          </p>
        </>
      ) : (
        <>
          <datalist id="builder-svgs">{svgFiles.map(f => <option key={f} value={f} />)}</datalist>
          <SlotList label="Under it (static)" items={parts.below} texts={texts} onChange={v => setOwn(p => { p.below = v; })} addLabel="+ layer under" />
          <SlotList label={moving} items={parts.main} texts={texts} min={d.type === 'switch' ? 2 : 1} max={d.type === 'button' ? 2 : d.type === 'switch' ? 12 : 1}
            onChange={v => setOwn(p => { p.main = v; })} addLabel={d.type === 'switch' ? '+ position' : '+ pressed'}
            names={d.type === 'switch' ? i => 'Position ' + i : d.type === 'button' ? i => (i ? 'Pressed' : 'Released') : undefined} />
          <SlotList label="Over it (static)" items={parts.above} texts={texts} onChange={v => setOwn(p => { p.above = v; })} addLabel="+ layer over" />
          <p className="hint">
            Paths are relative to the plugin root. Rack reads SVG sizes at 75 DPI, so draw in px (or mm with a matching
            viewBox). Layers are centred on each other.{d.type === 'knob' && ' Draw the rotating part pointing at 12 o\'clock.'}
          </p>
        </>
      )}
      {natural !== undefined && <SizeField d={d} up={up} natural={natural} />}
    </Step>
  );
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The control's size: its largest side in mm. Scales every layer by the same factor. */
function SizeField({ d, up, natural }: { d: Draft; up: Up; natural: number }) {
  const mm = round2(natural * d.scale);
  const [v, setV] = useState(String(mm));
  useEffect(() => setV(String(mm)), [mm]);
  const commit = (s: string) => {
    const n = Number(s);
    if (n > 0 && n < 200) up(d => ({ ...d, scale: n / natural, footprint: undefined })); else setV(String(mm));
  };
  return (
    <div className="size-field">
      <span className="slot-label">Size</span>
      <div className="size-row">
        <input type="number" step={0.1} min={1} value={v} onChange={e => setV(e.target.value)}
          onBlur={() => commit(v)} onKeyDown={e => { if (e.key === 'Enter') commit(v); }} />
        <span>mm across</span>
        <span className="hint">{Math.round(d.scale * 100)}% of the artwork ({round2(natural)} mm)</span>
        {d.scale !== 1 && <button className="mini" onClick={() => up(d => ({ ...d, scale: 1, footprint: undefined }))}>Reset</button>}
      </div>
      <div className="buttons">
        {[6, 8, 10, 12.7, 18].map(s => (
          <button key={s} className="mini" onClick={() => up(d => ({ ...d, scale: s / natural, footprint: undefined }))}>{s} mm</button>
        ))}
      </div>
      <p className="hint">For reference, roughly: Rack's jacks 8 mm, Trimpot 6 mm, RoundBlackKnob 10 mm, RoundLargeBlackKnob 12.7 mm. Every layer scales together.</p>
    </div>
  );
}

function SlotList({ label, items, texts, onChange, addLabel, min = 0, max = 8, names }: {
  label: string; items: Src[]; texts: Record<string, string | null>; onChange: (v: Src[]) => void; addLabel: string;
  min?: number; max?: number; names?: (i: number) => string;
}) {
  return (
    <div className="slot-list">
      <span className="slot-label">{label}</span>
      {items.map((s, i) => {
        const path = 'plugin' in s ? s.plugin : s.rack;
        const st = texts[srcKey(s)];
        return (
          <div key={i} className="slot">
            {names && <small>{names(i)}</small>}
            <PathInput value={path} onCommit={v => onChange(items.map((x, j) => (j === i ? { plugin: v.trim() } : x)))} />
            <span className={'fstatus ' + (!path ? '' : st === null ? 'missing' : st ? 'loaded' : '')} title={st === null ? 'Not found' : ''} />
            <button className="mini" disabled={items.length <= min} onClick={() => onChange(items.filter((_, j) => j !== i))}>x</button>
          </div>
        );
      })}
      {items.length < max && <button className="mini" onClick={() => onChange([...items, { plugin: '' }])}>{addLabel}</button>}
    </div>
  );
}

function PathInput({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input className="mono" value={v} list="builder-svgs" placeholder="res/components/….svg" onChange={e => setV(e.target.value)}
      onBlur={() => { if (v !== value) onCommit(v); }}
      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
  );
}

function ColourStep({ d, up, texts, themeColors }: { d: Draft; up: Up; texts: string[]; themeColors: Record<string, string> }) {
  const [all, setAll] = useState(false);
  const colors = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of texts) for (const [c, n] of colorsIn(t)) m.set(c, (m.get(c) ?? 0) + n);
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [texts]);
  const shown = all ? colors : colors.slice(0, 12);
  const setMap = (from: string, to: string | null) => up(d => {
    const map = { ...d.map };
    if (to === null || to.toLowerCase() === from) delete map[from]; else map[from] = to.toLowerCase();
    return { ...d, map };
  });
  const adj = (k: keyof Draft['adjust'], v: number) => up(d => ({ ...d, adjust: { ...d.adjust, [k]: v } }));
  const theme = Object.entries(themeColors).filter(([, c]) => /^#[0-9a-fA-F]{6}/.test(c));
  return (
    <Step title="Colours" hint="Optional. Shift every colour at once, or swap single colours (those win over the shift). The new colours are written into the SVG files.">
      <div className="adjust">
        {([['hue', 'Hue', -180, 180], ['sat', 'Saturation', -100, 100], ['light', 'Lightness', -100, 100]] as const).map(([k, l, lo, hi]) => (
          <label key={k}><span>{l}</span>
            <input type="range" min={lo} max={hi} value={d.adjust[k]} onChange={e => adj(k, Number(e.target.value))} />
            <span className="num">{d.adjust[k]}</span>
          </label>
        ))}
        <button className="mini" onClick={() => up(d => ({ ...d, adjust: NO_ADJUST, map: {} }))}>Reset all</button>
      </div>
      <div className="color-rows">
        {shown.map(([c, n]) => {
          const to = targetOf(c, d.map, d.adjust);
          return (
            <div key={c} className="color-row">
              <span className="swatch" style={{ background: c }} title={c + ' (used ' + n + 'x)'} />
              <code>{c}</code>
              <span className="arrow">→</span>
              <input type="color" value={to} onChange={e => setMap(c, e.target.value)} />
              <span className="chips">
                {theme.map(([name, hex]) => (
                  <button key={name} className="chip" title={'@' + name + ' ' + hex} style={{ background: hex.slice(0, 7) }} onClick={() => setMap(c, hex.slice(0, 7))} />
                ))}
              </span>
              <button className="mini" disabled={!(c in d.map)} title="Back to the shifted colour" onClick={() => setMap(c, null)}>x</button>
            </div>
          );
        })}
      </div>
      {colors.length > 12 && <button className="mini" onClick={() => setAll(a => !a)}>{all ? 'Fewer' : 'All ' + colors.length + ' colours'}</button>}
      {!colors.length && <p className="hint">No colours found in the artwork.</p>}
      {theme.length > 0 && <p className="hint">The small chips are this module's theme colours.</p>}
    </Step>
  );
}

function BehaviourStep({ d, up }: { d: Draft; up: Up }) {
  const num = (v: string) => Math.max(-360, Math.min(360, Number(v) || 0));
  return (
    <Step title="Behaviour" hint="Try it in the preview: drag the knob up and down, click the switch or button.">
      {d.type === 'knob' && (
        <>
          <label className="field"><span>Min angle °</span><input type="number" step={0.1} value={d.minAngle} onChange={e => up(d => ({ ...d, minAngle: num(e.target.value) }))} /></label>
          <label className="field"><span>Max angle °</span><input type="number" step={0.1} value={d.maxAngle} onChange={e => up(d => ({ ...d, maxAngle: num(e.target.value) }))} /></label>
          <div className="buttons">
            {[149.4, 135, 180].map(a => (
              <button key={a} className="mini" onClick={() => up(d => ({ ...d, minAngle: -a, maxAngle: a }))}>±{a}°{a === 149.4 ? ' (Rack)' : ''}</button>
            ))}
          </div>
          <p className="hint">Angles are from 12 o'clock; negative is anticlockwise.</p>
        </>
      )}
      {d.type === 'switch' && <p className="hint">{partsOf(d).main.length} positions. A new switch widget gets a switch param from 0 to {partsOf(d).main.length - 1}.</p>}
      {d.type === 'button' && (
        <>
          <div className="radio-row">
            <label><input type="radio" checked={!d.latch} onChange={() => up(d => ({ ...d, latch: false }))} />Momentary (springs back)</label>
            <label><input type="radio" checked={d.latch} onChange={() => up(d => ({ ...d, latch: true }))} />Latch (on, then off)</label>
          </div>
          <label className="check-row"><input type="checkbox" checked={d.lit} onChange={e => up(d => ({ ...d, lit: e.target.checked }))} />Has a light inside (its colour is set per widget)</label>
        </>
      )}
      <label className="check-row"><input type="checkbox" checked={d.shadow} onChange={e => up(d => ({ ...d, shadow: e.target.checked }))} />Drop shadow (Rack draws it under the control)</label>
    </Step>
  );
}

function SaveStep({ d, up, autoFoot, plan, editing }: { d: Draft; up: Up; autoFoot?: number; plan: Planned | null; editing?: string }) {
  return (
    <Step title="Name and save">
      <label className="field"><span>Class name</span>
        <input className="mono" autoFocus value={d.name} placeholder="e.g. LjKnob" onChange={e => up(d => ({ ...d, name: e.target.value }))} />
      </label>
      <p className="hint">The C++ class name: letters, digits and _. Prefix it with your brand so it can't clash with Rack's.{editing && d.name.trim() !== editing && ' Renaming updates this skin\'s widgets.'}</p>
      <label className="field"><span>Footprint mm</span>
        <input type="number" step={0.1} min={0} value={d.footprint ?? ''} placeholder={autoFoot ? autoFoot + ' (from the SVG)' : ''}
          onChange={e => up(d => ({ ...d, footprint: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) || undefined }))} />
      </label>
      <p className="hint">The diameter used for overlap and edge checks.</p>
      <label className="check-row"><input type="checkbox" checked={d.external} onChange={e => up(d => ({ ...d, external: e.target.checked }))} />I'll write the C++ class myself (the generator skips it)</label>
      {plan && (
        <div className="plan">
          <span className="slot-label">Saving writes</span>
          <ul>
            {plan.files.map(f => <li key={f.path}><code>{f.path.replace(/^res\/components\/Name/, 'res/components/' + (d.name.trim() || 'Name'))}</code></li>)}
            <li>the <code>{d.name.trim() || 'Name'}</code> entry in the component library</li>
          </ul>
          <p className="hint">Then run gen_skin in the plugin: it writes the class into <code>src/common/CustomComponents.hpp</code>.</p>
        </div>
      )}
    </Step>
  );
}

function Preview({ d, parts, layers, autoFoot }: { d: Draft; parts: Parts; layers: Record<string, { url: string; size: Size | null }>; autoFoot?: number }) {
  const [value, setValue] = useState(0.5);
  const [pos, setPos] = useState(0);
  const [down, setDown] = useState(false);
  const [on, setOn] = useState(false);
  const drag = useRef<{ y: number; v: number } | null>(null);
  const L = (s: Src) => layers[srcKey(s)];
  const sizes = allSrcs(parts).map(s => L(s)?.size).filter((s): s is Size => !!s);
  const D = Math.max(4, d.footprint ?? 0, ...sizes.map(s => Math.max(s.w, s.h)));
  const half = Math.max(D * 0.8, 10);
  const img = (s: Src, k: string) => {
    const l = L(s);
    return l?.size ? <image key={k} href={l.url} x={-l.size.w / 2} y={-l.size.h / 2} width={l.size.w} height={l.size.h} /> : null;
  };
  const angle = d.minAngle + value * (d.maxAngle - d.minAngle);
  const frames = parts.main.length;
  const frame = d.type === 'switch' ? Math.min(pos, frames - 1) : d.type === 'button' ? ((d.latch ? on : down) && frames > 1 ? 1 : 0) : 0;
  const lightOn = d.type === 'button' && d.lit && (d.latch ? on : down);
  const ray = (a: number) => { const r = (a * Math.PI) / 180; return { x2: Math.sin(r) * half * 0.95, y2: -Math.cos(r) * half * 0.95 }; };
  const foot = d.footprint ?? autoFoot;

  const onDown = (e: RPE) => {
    if (d.type === 'knob') { (e.target as Element).setPointerCapture(e.pointerId); drag.current = { y: e.clientY, v: value }; }
    else if (d.type === 'switch') setPos(p => (p + 1) % Math.max(1, frames));
    else if (d.type === 'button') { setDown(true); if (d.latch) setOn(o => !o); }
  };
  const onMove = (e: RPE) => {
    if (drag.current) setValue(Math.max(0, Math.min(1, drag.current.v + (drag.current.y - e.clientY) / 200)));
  };
  const onUp = () => { drag.current = null; setDown(false); };

  return (
    <div className="builder-preview">
      <svg viewBox={[-half, -half, 2 * half, 2 * half].join(' ')} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}
        className={d.type === 'knob' ? 'knob' : 'press'}>
        <rect x={-half} y={-half} width={2 * half} height={2 * half} fill="#2b2f38" />
        {d.type === 'knob' && <g stroke="#ffffff40" strokeWidth={D / 120}><line x1={0} y1={0} {...ray(d.minAngle)} /><line x1={0} y1={0} {...ray(d.maxAngle)} /></g>}
        {parts.below.map((s, i) => img(s, 'b' + i))}
        {d.type === 'knob'
          ? <g transform={'rotate(' + angle + ')'}>{parts.main[0] && img(parts.main[0], 'm')}</g>
          : parts.main[frame] && img(parts.main[frame], 'm' + frame)}
        {parts.above.map((s, i) => img(s, 'a' + i))}
        {d.type === 'button' && d.lit && <circle r={D / 6} fill={lightOn ? '#ffd23a' : '#ffd23a30'} />}
        <g transform={'translate(' + (-half + 1.5) + ' ' + (half - 1.5) + ')'} stroke="#ffffff80" strokeWidth={0.15}>
          <line x1={0} x2={10} y1={0} y2={0} /><line x1={0} x2={0} y1={-0.6} y2={0.6} /><line x1={10} x2={10} y1={-0.6} y2={0.6} />
          <text x={5} y={-0.9} fontSize={1.4} fill="#ffffffa0" stroke="none" textAnchor="middle">10 mm</text>
        </g>
        {foot && <circle r={foot / 2} fill="none" stroke="#4fa8ff" strokeWidth={D / 150} strokeDasharray={D / 40 + ' ' + D / 60} />}
      </svg>
      <div className="hint">
        {d.type === 'knob' && 'Angle ' + angle.toFixed(1) + '°. '}
        {d.type === 'switch' && 'Position ' + frame + ' of ' + (frames - 1) + '. '}
        {foot ? 'Footprint ' + foot + ' mm (blue). ' : ''}
        {sizes[0] ? 'Size ' + Math.max(...sizes.map(s => s.w)).toFixed(2) + ' x ' + Math.max(...sizes.map(s => s.h)).toFixed(2) + ' mm.' : ''}
      </div>
    </div>
  );
}
