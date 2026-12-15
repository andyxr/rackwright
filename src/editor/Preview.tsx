// The preview window: the panel with every param working and a readout of the value it sends. A portal into a
// same-origin popup, so it shares this document's live skin, blob URLs and component library. Values stay here,
// never in the skin.
import { useContext, useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as RPE } from 'react';
import { createPortal } from 'react-dom';
import type { Skin, Widget } from '../core/types.ts';
import { HP_MM, PANEL_H, footprint } from '../core/check.ts';
import { LIGHT_MM, RACK_BASE } from '../core/components.ts';
import { display, frameOf, knobAngle, logChange, motionOf, paramOf, press, release, turn, valueOf, type Change, type Motion, type Param, type Values } from '../core/preview.ts';
import type { UiTheme } from './store.ts';
import { CustomCtx } from './custom.ts';
import { Glyph } from './Glyph.tsx';
import { LabelView, WidgetView } from './Canvas.tsx';
import { resolveColor } from './colors.ts';
import { loadedFonts, onFontsLoaded } from './fonts.ts';
import { useSvgSizes } from './svgSize.ts';

type Assets = Record<string, string | undefined>;
const noop = () => {};

export function Preview({ win, skin, assets, theme }: { win: Window; skin: Skin; assets: Assets; theme: UiTheme }) {
  const [values, setValues] = useState<Values>({});
  const [log, setLog] = useState<Change[]>([]);
  const [held, setHeld] = useState<string | null>(null);
  const [last, setLast] = useState<Pick<Param, 'id' | 'index'> | null>(null);
  const { lib } = useContext(CustomCtx);
  const gesture = useRef(0);
  const drag = useRef<{ p: Param; pos: number; y: number; g: number; last: number } | null>(null);
  const hold = useRef<{ p: Param; m: Extract<Motion, { kind: 'switch' }> } | null>(null);
  const fonts = useSyncExternalStore(onFontsLoaded, loadedFonts);

  useEffect(() => {
    const head = win.document.head;
    head.querySelectorAll('[data-rse]').forEach(n => n.remove());
    document.querySelectorAll<HTMLElement>('style, link[rel=stylesheet]').forEach(n => {
      const c = n.cloneNode(true) as HTMLElement;
      if (n.tagName === 'LINK') (c as HTMLLinkElement).href = (n as HTMLLinkElement).href;
      c.dataset.rse = '';
      head.append(c);
    });
    const close = () => win.close();
    window.addEventListener('pagehide', close);
    return () => window.removeEventListener('pagehide', close);
  }, [win]);
  useEffect(() => { win.document.documentElement.dataset.theme = theme; }, [win, theme]);
  useEffect(() => { win.document.title = skin.module.name + ' preview'; }, [win, skin.module.name]);
  useEffect(() => {
    const set = win.document.fonts, made: FontFace[] = [];
    let live = true;
    for (const f of fonts) new (win as unknown as typeof globalThis).FontFace(f.family, f.buf).load().then(face => { if (live) { set.add(face); made.push(face); } }, noop);
    return () => { live = false; made.forEach(f => set.delete(f)); };
  }, [win, fonts]);

  const set = (p: Param, v: number, g: number) => {
    setValues(vs => ({ ...vs, [p.key]: v }));
    setLast(p);
    setLog(l => logChange(l, { key: p.key, gesture: g, what: p.enumName, value: v, shown: display(p, v) }));
  };
  const down = (p: Param, m: Motion) => (e: RPE<SVGGElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const v = valueOf(values, p), g = ++gesture.current;
    if (m.kind === 'knob') { drag.current = { p, pos: v, y: e.clientY, g, last: v }; return; }
    hold.current = { p, m };
    setHeld(p.key);
    set(p, press(m, p, v), g);
  };
  const move = (e: RPE) => {
    const d = drag.current;
    if (!d) return;
    const r = turn(d.p, d.pos, e.clientY - d.y, e.shiftKey);
    d.pos = r.pos; d.y = e.clientY;
    if (r.value !== d.last) { d.last = r.value; set(d.p, r.value, d.g); }
  };
  // pointerup, pointercancel and lost capture all end up here; the refs make the second call a no-op.
  const up = () => {
    drag.current = null;
    const h = hold.current;
    if (!h) return;
    hold.current = null;
    setHeld(null);
    if (h.m.action === 'momentary') set(h.p, release(h.m, h.p, h.p.max), ++gesture.current);
  };

  const W = skin.module.hp * HP_MM, art = assets[skin.artwork.src];
  const lp = last ? paramOf(skin, last.id, last.index) : undefined, lv = lp && valueOf(values, lp);
  return createPortal(
    <div className="preview">
      <svg viewBox={`0 0 ${W} ${PANEL_H}`} preserveAspectRatio="xMidYMid meet">
        <rect width={W} height={PANEL_H} fill="#1d222c" />
        {art && <image href={art} width={W} height={PANEL_H} preserveAspectRatio="none" />}
        {skin.widgets.map((w, i) => {
          const p = w.type === 'param' ? paramOf(skin, w.id, w.index) : undefined;
          if (!p) return <WidgetView key={i} w={w} skin={skin} assets={assets} selected={false} onDown={noop} px={0.1} />;
          const m = motionOf(lib, w.widget, p.config);
          return <Control key={i} w={w} skin={skin} p={p} m={m} v={valueOf(values, p)} pressed={held === p.key}
            onDown={down(p, m)} onMove={move} onUp={up} onReset={() => m.kind === 'knob' && set(p, p.def, ++gesture.current)} />;
        })}
        {(skin.labels ?? []).map((l, i) => <LabelView key={i} l={l} skin={skin} selected={false} />)}
      </svg>
      <section className="debug" aria-label="Debug">
        {lp && lv !== undefined ? (
          <div className="debug-now">
            <code>{lp.enumName}</code><span>{lp.name}</span>
            <span>raw <b>{+lv.toFixed(6)}</b></span><span>shows <b>{display(lp, lv)}</b></span>
            {lp.stepped && <span>step {lv - lp.min + 1} of {lp.max - lp.min + 1}</span>}
          </div>
        ) : <p className="hint">Drag a knob, or click a switch or button, to see the value it sends.</p>}
        <ol>{log.map((c, k) => <li key={log.length - k + ':' + c.gesture}><code>{c.what}</code> {+c.value.toFixed(6)} <span>{c.shown}</span></li>)}</ol>
        <button onClick={() => { setValues({}); setLog([]); setLast(null); }} disabled={!log.length && !Object.keys(values).length}>Reset all</button>
      </section>
    </div>,
    win.document.body,
  );
}

function Control({ w, skin, p, m, v, pressed, onDown, onMove, onUp, onReset }: {
  w: Widget; skin: Skin; p: Param; m: Motion; v: number; pressed: boolean;
  onDown: (e: RPE<SVGGElement>) => void; onMove: (e: RPE) => void; onUp: () => void; onReset: () => void;
}) {
  const { lib, urls } = useContext(CustomCtx);
  const url = (l: string) => (m.custom ? urls[l] : RACK_BASE + l + '.svg');
  // Every frame up front, so a switch changing position never waits on a size and flashes the placeholder.
  const layers = m.kind === 'knob' ? [...m.below, ...(m.rotor ? [m.rotor] : []), ...m.above] : [...m.below, ...m.frames, ...m.above];
  const resolved = layers.map(url);
  const ready = resolved.filter((u): u is string => !!u);
  const sizes = useSvgSizes(ready);
  const drawn = (m.kind === 'knob' ? !!m.rotor : m.frames.length > 0) && ready.length === resolved.length && sizes.every(s => s);
  const img = (l: string) => {
    const u = url(l)!, s = sizes[ready.indexOf(u)]!;
    return <image key={l} href={u} x={-s.w / 2} y={-s.h / 2} width={s.w} height={s.h} />;
  };
  const angle = m.kind === 'knob' ? knobAngle(m, p, v) : 0;
  const body = !drawn
    ? <g transform={`rotate(${angle})`}><Glyph cls={w.widget} /></g>
    : m.kind === 'knob'
      ? <>{m.below.map(img)}<g transform={`rotate(${angle})`}>{m.rotor && img(m.rotor)}</g>{m.above.map(img)}</>
      : <>{m.below.map(img)}{img(m.frames[frameOf(m, p, v, pressed)])}{m.above.map(img)}</>;
  const r = Math.max(footprint(lib, w.widget) ?? 6, ...sizes.map(s => (s ? Math.max(s.w, s.h) : 0))) / 2;
  return (
    <g transform={`translate(${w.x} ${w.y})${w.rotation ? ` rotate(${w.rotation})` : ''}`} style={{ cursor: m.kind === 'knob' ? 'ns-resize' : 'pointer' }}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onLostPointerCapture={onUp} onDoubleClick={onReset}>
      {body}
      {w.light && <circle r={LIGHT_MM[w.light.size ?? 'medium'] / 2} fill={resolveColor(w.light.color, skin, '#ffffff')} opacity={v > p.min ? 0.9 : 0.12} />}
      <circle r={r} fill="transparent" />
    </g>
  );
}
