// The panel: artwork, widgets, labels. Pan (drag background / middle button), wheel zoom, drag to move, drop to add.
import { useContext, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type PointerEvent as RPE } from 'react';
import type { Skin, Widget, Kind } from '../core/types.ts';
import { HP_MM, PANEL_H, footprint } from '../core/check.ts';
import { LIGHT_MM, componentDef, lightSize } from '../core/components.ts';
import { focusLabelText, onCanvas, type Action, type CanvasSel, type SelItem } from './store.ts';
import { KINDS } from '../core/check.ts';
import { Glyph } from './Glyph.tsx';
import { CustomCtx } from './custom.ts';
import { resolveColor } from './colors.ts';
import { fontCss } from './fonts.ts';
import { HANDLES, resizeBox, type Handle, addDisplay, addLabel, addWidget, bounds, centre, itemBox, expandToGroups, units, groupIndexOf, groupMembers, groupsOf, groupWidgets, labelTarget, placeEntry, round3, widgetKey, type Offset } from './ops.ts';
import { measureLabel } from './measure.ts';
import { InlineRename } from './InlineRename.tsx';
import { SCREW_MM, keepClearOf, screwHoles } from './panel.ts';
import { IS_MAC } from './ContextMenu.tsx';
import { distances, guidesOf, placeGuide, smartSnap, type Axis, type Box, type Hints } from './guides.ts';
import type { Label } from '../core/types.ts';

/** controls: false draws the controls as outlines, so the artwork under them shows. */
export interface Show { grid: boolean; labels: boolean; artwork: boolean; controls: boolean; smart: boolean; rulers: boolean; hp: boolean }
/** Ruler thickness, in screen pixels. */
const RULER = 20;
/** Smart guides reach this far, in screen pixels. */
const SMART_PX = 6;
interface View { tx: number; ty: number; s: number }
type Drag =
  | { mode: 'move'; sx: number; sy: number; ax: number; ay: number; items: { kind: CanvasSel['kind']; i: number; x: number; y: number }[]; moved: boolean; hit?: CanvasSel[]; toggle?: CanvasSel[]; box: Box | null; others: Box[] }
  | { mode: 'guide'; axis: Axis; index: number | null; cx: number; cy: number; at: number | null; moved: boolean }
  | { mode: 'pan'; cx: number; cy: number; tx: number; ty: number; moved: boolean }
  | { mode: 'marquee'; x0: number; y0: number; add: boolean; moved: boolean }
  | { mode: 'resize'; i: number; handle: Handle; box: { x: number; y: number; w: number; h: number }; moved: boolean };

interface Rect { x0: number; y0: number; x1: number; y1: number }

interface Props {
  skin: Skin;
  sel: SelItem[];
  dispatch: Dispatch<Action>;
  assets: Record<string, string | undefined>;
  show: Show;
  /** How opaque the artwork is drawn, 0 to 1. */
  artOpacity?: number;
  fitKey: number;
  /** Translucent copies of the selection at these offsets (array preview). */
  ghosts?: Offset[];
  /** Align to first selected is on: outline the first selected unit in its own colour. */
  keyFirst?: boolean;
  /** A right-click: where on screen, where on the panel (mm), and whether it was on an item (which is then selected). */
  onMenu?: (m: MenuAt) => void;
}
export interface MenuAt { x: number; y: number; at: { x: number; y: number }; onItem: boolean }
/** A right-click, or the Mac's Ctrl-click. */
const isMenuClick = (e: RPE) => e.button === 2 || (IS_MAC && e.button === 0 && e.ctrlKey);
/** The key that adds to the selection, with Shift: Ctrl, or Cmd on a Mac (where Ctrl-click opens the menu). */
const addKey = (e: RPE) => e.shiftKey || (IS_MAC ? e.metaKey : e.ctrlKey);

export const DND_TYPE = 'application/x-rack-component';
/** An interface element dragged from the inspector: { t, id, index }. */
export const ENTRY_DND = 'application/x-skin-entry';
/** A new text label dragged from the palette. */
export const LABEL_DND = 'application/x-skin-label';
/** A new display dragged from the palette. */
export const DISPLAY_DND = 'application/x-skin-display';

export function Canvas({ skin, sel, dispatch, assets, show, artOpacity = 1, fitKey, ghosts = [], keyFirst = false, onMenu }: Props) {
  const menuOnItem = useRef(false);
  // The item last pressed and not dragged. The canvas captures the pointer, so a double-click lands on it, not the item.
  const pressed = useRef<CanvasSel | null>(null);
  const [renaming, setRenaming] = useState<CanvasSel | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ tx: 20, ty: 20, s: 4 });
  const drag = useRef<Drag | null>(null);
  const { lib, ref: libRef } = useContext(CustomCtx);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [hints, setHints] = useState<Hints | null>(null);
  // Ruler guides: the one being dragged (index null: a new one, at null: over the ruler, about to be removed).
  const [gdrag, setGdrag] = useState<{ axis: Axis; index: number | null; at: number | null } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const markX = useRef<SVGLineElement>(null), markY = useRef<SVGLineElement>(null);
  const guides = guidesOf(skin);
  const [alt, setAlt] = useState(false);
  const R = show.rulers ? RULER : 0;
  const space = useRef(false);
  const [panning, setPanning] = useState(false);
  const W = skin.module.hp * HP_MM;
  const grid = skin.editor?.grid ?? 0.5;
  const snap = skin.editor?.snap ?? true;

  const fit = () => {
    const r = wrap.current!.getBoundingClientRect();
    const s = Math.min((r.width - R - 40) / W, (r.height - R - 40) / PANEL_H);
    setView({ s, tx: R + (r.width - R - W * s) / 2, ty: R + (r.height - R - PANEL_H * s) / 2 });
  };
  useLayoutEffect(fit, [fitKey, W]);
  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = wrap.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left, py = e.clientY - r.top;
      const k = Math.exp(-e.deltaY * 0.0015);
      setView(v => {
        const s = Math.min(Math.max(v.s * k, 0.5), 80);
        return { s, tx: px - (px - v.tx) * (s / v.s), ty: py - (py - v.ty) * (s / v.s) };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Space held: left-drag pans (as in most design tools).
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || (e.target as HTMLElement).closest('input, textarea, select, button')) return;
      e.preventDefault();
      if (!space.current) { space.current = true; setPanning(true); }
    };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') { space.current = false; setPanning(false); } };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  // Alt held: the distances around the selection.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Alt') return;
      // Windows gives a lone Alt to the browser's menu, which would swallow the key-up.
      if (!(e.target as HTMLElement).closest('input, textarea, select')) e.preventDefault();
      setAlt(e.type === 'keydown');
    };
    const off = () => setAlt(false);
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    window.addEventListener('blur', off);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); window.removeEventListener('blur', off); };
  }, []);
  // What a set of items is measured and snapped by, and against: its controls (labels only when it has no control),
  // and everything of that sort outside `except`.
  const snapSets = (items: CanvasSel[], except: CanvasSel[] = items) => {
    const moving = items.some(s => s.kind === 'widget') ? items.filter(s => s.kind === 'widget') : items;
    const stays = (k: CanvasSel['kind'], n: number) => !except.some(it => it.kind === k && it.i === n);
    const still: CanvasSel[] = skin.widgets.flatMap((_, n) => (stays('widget', n) ? [{ kind: 'widget' as const, i: n }] : []));
    if (moving[0]?.kind === 'label' && show.labels) (skin.labels ?? []).forEach((_, n) => { if (stays('label', n)) still.push({ kind: 'label', i: n }); });
    return { box: bounds(skin, moving, lib, measureLabel), others: still.map(s => itemBox(skin, s, lib, measureLabel)) };
  };

  const toMm = (e: { clientX: number; clientY: number }) => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.tx) / view.s, y: (e.clientY - r.top - view.ty) / view.s };
  };
  const snapV = (v: number) => (snap ? Math.round(v / grid) * grid : v);
  const isSel = (kind: CanvasSel['kind'], i: number) => sel.some(s => s.kind === kind && s.i === i);
  // The unit the others align to: the first selected (its group's selected members).
  const keyUnit: CanvasSel[] = (() => {
    if (!keyFirst) return [];
    const us = units(skin, onCanvas(sel));
    return us.length > 1 ? us[0] : [];
  })();
  const isKey = (kind: CanvasSel['kind'], i: number) => keyUnit.some(s => s.kind === kind && s.i === i);
  // Interface entries selected in the Interface list: their widgets are outlined in green.
  const linked = new Set(sel.flatMap(s => {
    if (s.kind !== 'group') return [];
    const g = skin.interface[KINDS[s.t]][s.i];
    return g ? groupWidgets(skin, s.t, g.id) : [];
  }));

  const startItem = (kind: CanvasSel['kind'], i: number) => (e: RPE) => {
    if (isMenuClick(e)) {
      // The menu is about the selection: an item outside it becomes the selection first.
      e.stopPropagation();
      menuOnItem.current = true;
      if (!isSel(kind, i)) dispatch({ type: 'select', sel: expandToGroups(skin, [{ kind, i }]) });
      return;
    }
    if (e.button !== 0 || space.current) return; // let the background handler pan
    e.stopPropagation();
    if (!addKey(e)) pressed.current = { kind, i };
    const cur = onCanvas(sel);
    let next: CanvasSel[] = cur;
    // A click takes the item's whole group; alt-click takes just the item.
    const hit: CanvasSel[] = e.altKey ? [{ kind, i }] : expandToGroups(skin, [{ kind, i }]);
    const wasSel = isSel(kind, i);
    // Shift or Ctrl adds to the selection. On an item already in it, they take it out again, but only on release
    // without a drag, so a shift-drag (constrained to an axis) can start on a selected item.
    const adding = addKey(e);
    if (adding) { if (!wasSel) next = [...cur, ...hit.filter(h => !isSel(h.kind, h.i))]; }
    else if (!wasSel) next = hit;
    if (next.length !== sel.length || !isSel(kind, i)) dispatch({ type: 'select', sel: next });
    // Labels tied to a moving widget (label.for) move with it.
    const keys = new Set(next.filter(s => s.kind === 'widget').map(s => widgetKey(skin.widgets[s.i])));
    const items = next.map(s => ({ ...s, ...(s.kind === 'widget' ? skin.widgets[s.i] : skin.labels![s.i]) }))
      .map(({ kind, i, x, y }) => ({ kind, i, x, y }));
    (skin.labels ?? []).forEach((l, li) => {
      const t = labelTarget(l);
      if (t && keys.has(t) && !next.some(s => s.kind === 'label' && s.i === li)) items.push({ kind: 'label', i: li, x: l.x, y: l.y });
    });
    const p = toMm(e);
    const anchor = kind === 'widget' ? skin.widgets[i] : skin.labels![i];
    // A click (no drag) on an already selected item makes it the first selected, the one others align to.
    drag.current = { mode: 'move', sx: p.x, sy: p.y, ax: anchor.x, ay: anchor.y, items, moved: false, hit: !adding && wasSel && cur.length > 1 ? hit : undefined, toggle: adding && wasSel ? hit : undefined,
      ...snapSets(next, items) };
    wrap.current!.setPointerCapture(e.pointerId);
    dispatch({ type: 'checkpoint' });
  };

  // A display's resize handle: drags that edge or corner, the opposite ones stay put.
  const startResize = (i: number, handle: Handle) => (e: RPE) => {
    if (isMenuClick(e) || e.button !== 0 || space.current) return;
    e.stopPropagation();
    const w = skin.widgets[i];
    drag.current = { mode: 'resize', i, handle, box: { x: w.x, y: w.y, w: w.w ?? 0, h: w.h ?? 0 }, moved: false };
    wrap.current!.setPointerCapture(e.pointerId);
    dispatch({ type: 'checkpoint' });
  };

  // A ruler (index null: pulls out a new guide) or an existing guide. The top ruler gives horizontal guides (y).
  const startGuide = (axis: Axis, index: number | null) => (e: RPE) => {
    if (isMenuClick(e) || e.button !== 0 || space.current) return;
    e.stopPropagation();
    drag.current = { mode: 'guide', axis, index, cx: e.clientX, cy: e.clientY, at: index === null ? null : guides[axis][index], moved: false };
    wrap.current!.setPointerCapture(e.pointerId);
  };

  // Background: middle button or space+left pans; left drags a selection rectangle; a plain click deselects.
  const onDown = (e: RPE) => {
    if (isMenuClick(e)) { menuOnItem.current = false; return; }
    if (e.button === 1 || (e.button === 0 && space.current)) {
      e.preventDefault();
      drag.current = { mode: 'pan', cx: e.clientX, cy: e.clientY, tx: view.tx, ty: view.ty, moved: false };
    } else if (e.button === 0) {
      const p = toMm(e);
      drag.current = { mode: 'marquee', x0: p.x, y0: p.y, add: addKey(e), moved: false };
    } else return;
    wrap.current!.setPointerCapture(e.pointerId);
  };

  const rectOf = (d: { x0: number; y0: number }, p: { x: number; y: number }): Rect =>
    ({ x0: Math.min(d.x0, p.x), y0: Math.min(d.y0, p.y), x1: Math.max(d.x0, p.x), y1: Math.max(d.y0, p.y) });

  // Items whose centre (labels: anchor) is inside the rectangle.
  const hits = (r: Rect): CanvasSel[] => {
    const inside = (x: number, y: number) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
    const out: CanvasSel[] = [];
    skin.widgets.forEach((w, i) => {
      const cx = w.type === 'display' ? w.x + (w.w ?? 0) / 2 : w.x, cy = w.type === 'display' ? w.y + (w.h ?? 0) / 2 : w.y;
      if (inside(cx, cy)) out.push({ kind: 'widget', i });
    });
    if (show.labels) (skin.labels ?? []).forEach((l, i) => { if (inside(l.x, l.y)) out.push({ kind: 'label', i }); });
    return out;
  };

  const onMove = (e: RPE) => {
    const d = drag.current;
    if (show.rulers) {
      const r = wrap.current!.getBoundingClientRect();
      const x = String(e.clientX - r.left), y = String(e.clientY - r.top);
      markX.current?.setAttribute('x1', x); markX.current?.setAttribute('x2', x);
      markY.current?.setAttribute('y1', y); markY.current?.setAttribute('y2', y);
    }
    if (!d) return;
    if (d.mode === 'guide') {
      if (!d.moved && Math.abs(e.clientX - d.cx) + Math.abs(e.clientY - d.cy) < 3) return;
      d.moved = true;
      const r = wrap.current!.getBoundingClientRect();
      const sx = e.clientX - r.left, sy = e.clientY - r.top, p = toMm(e);
      // Back on its ruler, or off the canvas: the guide goes.
      const off = sx < 0 || sy < 0 || sx > r.width || sy > r.height || (d.axis === 'x' ? sx < RULER : sy < RULER);
      d.at = off ? null : round3(Math.min(d.axis === 'x' ? W : PANEL_H, Math.max(0, snapV(d.axis === 'x' ? p.x : p.y))));
      setGdrag({ axis: d.axis, index: d.index, at: d.at });
      return;
    }
    if (d.mode === 'marquee') {
      const p = toMm(e);
      if (!d.moved && Math.hypot(p.x - d.x0, p.y - d.y0) * view.s < 4) return;
      d.moved = true;
      setMarquee(rectOf(d, p));
      return;
    }
    if (d.mode === 'pan') {
      const dx = e.clientX - d.cx, dy = e.clientY - d.cy;
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
      setView(v => ({ ...v, tx: d.tx + dx, ty: d.ty + dy }));
      return;
    }
    if (d.mode === 'resize') {
      const p = toMm(e);
      d.moved = true;
      const b = resizeBox(d.box, d.handle, { x: snapV(p.x), y: snapV(p.y) }, W, PANEL_H, Math.max(grid, 1));
      dispatch({ type: 'edit', history: false, fn: draft => { Object.assign(draft.widgets[d.i], b); } });
      return;
    }
    const p = toMm(e);
    if (!d.moved && Math.hypot(p.x - d.sx, p.y - d.sy) * view.s < 3) return;
    d.moved = true;
    pressed.current = null;
    // Shift held: only along the axis the pointer has gone further on.
    const locked: Axis | undefined = !e.shiftKey ? undefined : Math.abs(p.x - d.sx) >= Math.abs(p.y - d.sy) ? 'y' : 'x';
    let dx = locked === 'x' ? 0 : snapV(d.ax + p.x - d.sx) - d.ax, dy = locked === 'y' ? 0 : snapV(d.ay + p.y - d.sy) - d.ay;
    // Ctrl / Cmd held: no smart guides for this move. Ruler guides snap whenever they show, smart guides on or off.
    const rulerGuides = show.rulers && guides.x.length + guides.y.length > 0;
    if ((show.smart || rulerGuides) && d.box && !e.ctrlKey && !e.metaKey) {
      const s = smartSnap(d.box, { dx: p.x - d.sx, dy: p.y - d.sy }, { dx, dy }, show.smart ? d.others : [], SMART_PX / view.s,
        { w: W, h: PANEL_H, centre: show.smart }, rulerGuides ? guides : undefined, locked);
      dx = s.dx; dy = s.dy;
      setHints(s.lines.length || s.gaps.length ? { lines: s.lines, gaps: s.gaps } : null);
    } else setHints(null);
    dispatch({
      type: 'edit', history: false, fn: draft => {
        for (const it of d.items) {
          const o = it.kind === 'widget' ? draft.widgets[it.i] : draft.labels![it.i];
          o.x = round3(it.x + dx); o.y = round3(it.y + dy);
        }
      },
    });
  };

  const onUp = (e: RPE) => {
    const d = drag.current;
    drag.current = null;
    setHints(null);
    if (!d) return;
    if (d.mode === 'guide') {
      setGdrag(null);
      if (d.moved) dispatch({ type: 'edit', fn: draft => { const g = guidesOf(draft); draft.editor = { ...draft.editor, guides: { ...g, [d.axis]: placeGuide(g[d.axis], d.index, d.at) } }; } });
      return;
    }
    if (d.mode === 'marquee') {
      setMarquee(null);
      if (!d.moved) { if (!d.add) dispatch({ type: 'select', sel: [] }); return; }
      const found = expandToGroups(skin, hits(rectOf(d, toMm(e))));
      const base = d.add ? onCanvas(sel) : [];
      dispatch({ type: 'select', sel: [...base, ...found.filter(f => !base.some(b => b.kind === f.kind && b.i === f.i))] });
      return;
    }
    if ((d.mode === 'move' || d.mode === 'resize') && !d.moved) {
      dispatch({ type: 'dropCheckpoint' });
      if (d.mode === 'move' && d.toggle) dispatch({ type: 'select', sel: onCanvas(sel).filter(s => !d.toggle!.some(h => h.kind === s.kind && h.i === s.i)) });
      if (d.mode === 'move' && d.hit) {
        const cur = onCanvas(sel);
        const front = cur.filter(s => d.hit!.some(h => h.kind === s.kind && h.i === s.i));
        if (front.length) dispatch({ type: 'select', sel: [...front, ...cur.filter(s => !front.includes(s))] });
      }
    }
  };

  const onDrop = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes(LABEL_DND)) {
      e.preventDefault();
      const p = toMm(e);
      focusLabelText.pending = true;
      dispatch({ type: 'edit', fn: d => { addLabel(d, snapV(p.x), snapV(p.y)); }, sel: [{ kind: 'label', i: skin.labels?.length ?? 0 }] });
      return;
    }
    if (e.dataTransfer.types.includes(DISPLAY_DND)) {
      e.preventDefault();
      const p = toMm(e);
      dispatch({ type: 'edit', fn: d => { addDisplay(d, snapV(p.x), snapV(p.y), d.module.hp * HP_MM, PANEL_H); }, sel: [{ kind: 'widget', i: skin.widgets.length }] });
      return;
    }
    const entry = e.dataTransfer.getData(ENTRY_DND);
    if (entry) {
      e.preventDefault();
      const { t, id, index } = JSON.parse(entry) as { t: Kind; id: string; index: number };
      const p = toMm(e);
      dispatch({ type: 'edit', fn: d => { placeEntry(d, t, id, index, snapV(p.x), snapV(p.y)); }, sel: [{ kind: 'widget', i: skin.widgets.length }] });
      return;
    }
    const raw = e.dataTransfer.getData(DND_TYPE);
    if (!raw) return;
    e.preventDefault();
    const { cls, kind } = JSON.parse(raw) as { cls: string; kind: Kind };
    const def = componentDef(lib, cls);
    if (!def) return;
    const p = toMm(e);
    // addWidget appends, so the new widget's index is the current length.
    dispatch({
      type: 'edit',
      fn: d => { addWidget(d, def, kind, round3(snapV(p.x)), round3(snapV(p.y)), libRef); },
      sel: [{ kind: 'widget', i: skin.widgets.length }],
    });
  };

  const art = show.artwork ? assets[skin.artwork.src] : undefined;

  return (
    <div
      ref={wrap}
      className={'canvas' + (panning ? ' panning' : '')}
      onPointerDownCapture={() => { pressed.current = null; }}
      onDoubleClick={() => { if (pressed.current) setRenaming(pressed.current); }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onDragOver={e => { if (e.dataTransfer.types.includes(DND_TYPE) || e.dataTransfer.types.includes(ENTRY_DND) || e.dataTransfer.types.includes(LABEL_DND) || e.dataTransfer.types.includes(DISPLAY_DND)) e.preventDefault(); }}
      onDrop={onDrop}
      onContextMenu={e => {
        e.preventDefault();
        if (drag.current || !onMenu) return;
        const onItem = menuOnItem.current;
        menuOnItem.current = false;
        if (!onItem) dispatch({ type: 'select', sel: [] });
        onMenu({ x: e.clientX, y: e.clientY, at: toMm(e), onItem });
      }}
    >
      <svg width="100%" height="100%">
        {/* Under the panel's items, so a control sitting on a guide is still the thing you grab. */}
        {show.rulers && (['x', 'y'] as const).flatMap(axis => guides[axis].map((v, i) => {
          const at = (axis === 'x' ? view.tx : view.ty) + v * view.s;
          const ends = axis === 'x' ? { x1: at, x2: at, y1: RULER, y2: size.h } : { y1: at, y2: at, x1: RULER, x2: size.w };
          return <line key={axis + i} className="guide-hit" {...ends} onPointerDown={startGuide(axis, i)} style={{ cursor: axis === 'x' ? 'col-resize' : 'row-resize' }} />;
        }))}
        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.s})`}>
          <rect width={W} height={PANEL_H} fill="#1d222c" pointerEvents="none" />
          {art && <image href={art} width={W} height={PANEL_H} preserveAspectRatio="none" pointerEvents="none" opacity={artOpacity} />}
          {show.grid && <GridLines w={W} h={PANEL_H} grid={grid} scale={view.s} />}
          {show.hp && <HpOverlay hp={skin.module.hp} clear={keepClearOf(skin)} scale={view.s} />}
          <rect width={W} height={PANEL_H} fill="none" stroke="#5b6475" strokeWidth={1 / view.s} pointerEvents="none" />
          {skin.widgets.map((w, i) => (
            <WidgetView key={i} w={w} skin={skin} assets={assets} selected={isSel('widget', i)} isKey={isKey('widget', i)} linked={linked.has(i)} onDown={startItem('widget', i)} px={1 / view.s} outline={!show.controls} />
          ))}
          {show.labels && (skin.labels ?? []).map((l, i) => (
            <LabelView key={i} l={l} skin={skin} selected={isSel('label', i)} isKey={isKey('label', i)} onDown={startItem('label', i)} />
          ))}
          <GroupBoxes skin={skin} sel={onCanvas(sel)} keyUnit={keyUnit} />
          {marquee && <rect className="marquee" x={marquee.x0} y={marquee.y0} width={marquee.x1 - marquee.x0} height={marquee.y1 - marquee.y0} strokeWidth={1 / view.s} />}
          {(() => {
            // Resize handles: only for a lone selected display.
            const cs = onCanvas(sel);
            const w = cs.length === 1 && cs[0].kind === 'widget' ? skin.widgets[cs[0].i] : undefined;
            if (!w || w.type !== 'display') return null;
            const s = 7 / view.s, x0 = w.x, y0 = w.y, x1 = w.x + (w.w ?? 0), y1 = w.y + (w.h ?? 0);
            const at = (h: Handle) => ({ x: h.includes('w') ? x0 : h.includes('e') ? x1 : (x0 + x1) / 2, y: h.includes('n') ? y0 : h.includes('s') ? y1 : (y0 + y1) / 2 });
            const cursor = (h: Handle) => (h === 'n' || h === 's' ? 'ns' : h === 'e' || h === 'w' ? 'ew' : h === 'nw' || h === 'se' ? 'nwse' : 'nesw') + '-resize';
            return HANDLES.map(h => {
              const p = at(h);
              return <rect key={h} className="handle" x={p.x - s / 2} y={p.y - s / 2} width={s} height={s} strokeWidth={1 / view.s}
                style={{ cursor: cursor(h) }} onPointerDown={startResize(cs[0].i, h)} />;
            });
          })()}
          {hints && <SmartHints hints={hints} px={1 / view.s} />}
          {alt && onCanvas(sel).length > 0 && (() => {
            const { box, others } = snapSets(onCanvas(sel));
            return box && (
              <g className="dist" pointerEvents="none">
                {distances(box, others, { w: W, h: PANEL_H }).map((d, k) => <GapMark key={k} g={d} px={1 / view.s} sub={d.centres === undefined ? undefined : 'c-c ' + mm(d.centres)} />)}
              </g>
            );
          })()}
          {ghosts.length > 0 && <Ghosts skin={skin} sel={onCanvas(sel)} ghosts={ghosts} assets={assets} px={1 / view.s} />}
        </g>
        {show.rulers && (() => {
          // Guides and rulers in screen pixels, over everything: guides run the whole canvas, as in drawing programs.
          const pos = (axis: Axis, v: number) => (axis === 'x' ? view.tx : view.ty) + v * view.s;
          const line = (axis: Axis, v: number, cls: string) => (axis === 'x'
            ? <line className={cls} x1={pos('x', v)} x2={pos('x', v)} y1={RULER} y2={size.h} />
            : <line className={cls} y1={pos('y', v)} y2={pos('y', v)} x1={RULER} x2={size.w} />);
          const live = gdrag && gdrag.at !== null ? gdrag : null;
          return (
            <g className="rulers">
              {(['x', 'y'] as const).flatMap(axis => guides[axis].map((v, i) => (gdrag?.axis === axis && gdrag.index === i ? null : (
                <g key={axis + i}>{line(axis, v, 'guide')}</g>
              ))))}
              {live && line(live.axis, live.at!, 'guide live')}
              <Ruler axis="x" view={view} len={size.w} panel={W} onDown={startGuide('y', null)} />
              <Ruler axis="y" view={view} len={size.h} panel={PANEL_H} onDown={startGuide('x', null)} />
              <rect className="ruler-bg" width={RULER} height={RULER} />
              <line ref={markX} className="ruler-mark" y1={0} y2={RULER} />
              <line ref={markY} className="ruler-mark" x1={0} x2={RULER} />
              {live && (live.axis === 'x'
                ? <text className="guide-at" x={pos('x', live.at!) + 5} y={RULER + 12}>x {mm(live.at!)}</text>
                : <text className="guide-at" x={RULER + 5} y={pos('y', live.at!) - 5}>y {mm(live.at!)}</text>)}
            </g>
          );
        })()}
      </svg>
      {renaming && (renaming.kind === 'widget' ? skin.widgets : skin.labels ?? [])[renaming.i] && (() => {
        const c = centre(skin, renaming);
        return <InlineRename key={renaming.kind + renaming.i} skin={skin} item={renaming} x={view.tx + c.x * view.s} y={view.ty + c.y * view.s} scale={view.s}
          dispatch={dispatch} onClose={() => setRenaming(null)} />;
      })()}
    </div>
  );
}

const TICK_MM = [0.5, 1, 5, 10, 50, 100];
const NUMBER_MM = [1, 5, 10, 20, 50, 100, 200];

// One ruler in mm, zero at the panel's corner: the top one (axis x) or the left one (axis y). Ticks at least 6 screen
// pixels apart, numbers at least 40. Dragging out of it pulls a guide.
function Ruler({ axis, view, len, panel, onDown }: { axis: Axis; view: View; len: number; panel: number; onDown: (e: RPE) => void }) {
  const s = view.s, t = axis === 'x' ? view.tx : view.ty;
  const step = TICK_MM.find(m => m * s >= 6) ?? 100;
  const numbered = NUMBER_MM.find(m => m * s >= 40 && m >= step) ?? 200;
  const half = numbered / 2 >= step ? numbered / 2 : numbered;
  const on = (v: number, m: number) => Math.abs(v / m - Math.round(v / m)) < 1e-6;
  let d = '';
  const nums: { p: number; v: number }[] = [];
  for (let i = Math.ceil((RULER - t) / s / step); i * step * s + t <= len; i++) {
    const v = round3(i * step), p = round3(t + v * s);
    const h = on(v, numbered) ? RULER : on(v, half) ? 8 : 4;
    d += axis === 'x' ? `M${p} ${RULER}v${-h}` : `M${RULER} ${p}h${-h}`;
    if (on(v, numbered)) nums.push({ p, v });
  }
  const a = Math.max(RULER, t), b = Math.min(len, t + panel * s);
  return (
    <g onPointerDown={onDown} style={{ cursor: axis === 'x' ? 'row-resize' : 'col-resize' }}>
      {axis === 'x' ? <rect className="ruler-bg" x={RULER} width={Math.max(0, len - RULER)} height={RULER} /> : <rect className="ruler-bg" y={RULER} height={Math.max(0, len - RULER)} width={RULER} />}
      {b > a && (axis === 'x' ? <rect className="ruler-panel" x={a} width={b - a} height={RULER} /> : <rect className="ruler-panel" y={a} height={b - a} width={RULER} />)}
      <path className="ruler-ticks" d={d} />
      {nums.map(n => (axis === 'x'
        ? <text key={n.v} className="ruler-num" x={n.p + 2} y={9}>{n.v}</text>
        : <text key={n.v} className="ruler-num" transform={`translate(9 ${n.p - 2}) rotate(-90)`}>{n.v}</text>))}
    </g>
  );
}

// A dashed box around each group with a selected member.
function GroupBoxes({ skin, sel, keyUnit }: { skin: Skin; sel: CanvasSel[]; keyUnit: CanvasSel[] }) {
  const { lib } = useContext(CustomCtx);
  if (!groupsOf(skin).length) return null;
  const touched = [...new Set(sel.map(s => groupIndexOf(skin, s)).filter(gi => gi >= 0))];
  return (
    <g pointerEvents="none">
      {touched.map(gi => {
        const b = bounds(skin, groupMembers(skin, gi), lib, measureLabel);
        if (!b) return null;
        const pad = 1;
        const key = keyUnit.length > 0 && groupIndexOf(skin, keyUnit[0]) === gi;
        return <rect key={gi} className={'groupbox' + (key ? ' key' : '')} x={b.x0 - pad} y={b.y0 - pad} width={b.x1 - b.x0 + 2 * pad} height={b.y1 - b.y0 + 2 * pad} strokeWidth={1.5} />;
      })}
    </g>
  );
}

const mm = (v: number) => String(Math.round(v * 100) / 100);

// Smart guides for the move in progress: lines through what lines up, and each equal gap with its size in mm.
function SmartHints({ hints, px }: { hints: Hints; px: number }) {
  return (
    <g className="smart" pointerEvents="none">
      {hints.lines.map((l, k) => (l.axis === 'x'
        ? <line key={'l' + k} x1={l.at} x2={l.at} y1={l.from} y2={l.to} />
        : <line key={'l' + k} y1={l.at} y2={l.at} x1={l.from} x2={l.to} />))}
      {hints.gaps.map((g, k) => <GapMark key={'g' + k} g={g} px={px} />)}
    </g>
  );
}

// A measured stretch: a line with end ticks and its length in mm (sub: a second, smaller figure).
function GapMark({ g, px, sub }: { g: { axis: Axis; from: number; to: number; cross: number }; px: number; sub?: string }) {
  const tick = 4 * px, mid = (g.from + g.to) / 2, text = mm(g.to - g.from);
  return g.axis === 'x' ? (
    <g>
      <path d={`M${g.from} ${g.cross}H${g.to}M${g.from} ${g.cross - tick}v${2 * tick}M${g.to} ${g.cross - tick}v${2 * tick}`} />
      <text x={mid} y={g.cross - 6 * px} fontSize={11 * px} textAnchor="middle">{text}</text>
      {sub && <text className="sub" x={mid} y={g.cross + 13 * px} fontSize={9 * px} textAnchor="middle">{sub}</text>}
    </g>
  ) : (
    <g>
      <path d={`M${g.cross} ${g.from}V${g.to}M${g.cross - tick} ${g.from}h${2 * tick}M${g.cross - tick} ${g.to}h${2 * tick}`} />
      <text x={g.cross + 6 * px} y={mid} fontSize={11 * px} dominantBaseline="central">{text}</text>
      {sub && <text className="sub" x={g.cross + 6 * px} y={mid + 11 * px} fontSize={9 * px} dominantBaseline="central">{sub}</text>}
    </g>
  );
}

/** Minor lines every grid step once they're at least this many screen pixels apart; major lines at the first
 *  multiple of the grid that's at least MAJOR_PX apart, so something always shows at any zoom. */
const MINOR_PX = 6;
const MAJOR_PX = 24;
const MAJOR_STEPS = [5, 10, 20, 50, 100, 200, 500];

function GridLines({ w, h, grid, scale }: { w: number; h: number; grid: number; scale: number }) {
  const px = scale * grid;
  const k = MAJOR_STEPS.find(m => px * m >= MAJOR_PX) ?? MAJOR_STEPS[MAJOR_STEPS.length - 1];
  const lines = (step: number, skip: number) => {
    let d = '';
    for (let i = 1; i * step < w; i++) if (!skip || i % skip) d += `M${round3(i * step)} 0V${h}`;
    for (let i = 1; i * step < h; i++) if (!skip || i % skip) d += `M0 ${round3(i * step)}H${w}`;
    return d;
  };
  // Mid-grey reads on both light and dark artwork; 1 screen pixel wide at any zoom.
  const common = { fill: 'none', vectorEffect: 'non-scaling-stroke', strokeWidth: 1, shapeRendering: 'crispEdges' } as const;
  return (
    <g pointerEvents="none">
      {px >= MINOR_PX && <path d={lines(grid, k)} stroke="#80808059" {...common} />}
      <path d={lines(grid * k, 0)} stroke="#808080b3" {...common} />
    </g>
  );
}

// The panel's fixed furniture: a line at every HP (numbered above the panel), the strips kept clear at the top and
// bottom and the screws' places. Under the controls, so anything sitting in a keep-out zone shows on top of it.
function HpOverlay({ hp, clear, scale }: { hp: number; clear: number; scale: number }) {
  const w = hp * HP_MM, px = 1 / scale;
  const every = [1, 2, 4, 8, 16].find(k => k * HP_MM * scale >= 16) ?? 32;
  let d = '';
  for (let i = 1; i < hp; i++) d += `M${round3(i * HP_MM)} 0V${PANEL_H}`;
  return (
    <g className="hp" pointerEvents="none">
      {clear > 0 && <>
        {[0, PANEL_H - clear].map(y => <rect key={y} className="keepout" x={0} y={y} width={w} height={clear} />)}
        <path className="keepout-edge" d={`M0 ${clear}H${w}M0 ${PANEL_H - clear}H${w}`} />
      </>}
      {screwHoles(hp).map((s, k) => <circle key={k} className="screw" cx={s.x} cy={s.y} r={SCREW_MM / 2} />)}
      <path className="hp-line" d={d} />
      {Array.from({ length: hp }, (_, i) => i + 1).filter(n => n === 1 || n % every === 0).map(n => (
        <text key={n} className="hp-num" x={(n - 0.5) * HP_MM} y={-4 * px} fontSize={9 * px} textAnchor="middle">{n}</text>
      ))}
    </g>
  );
}

export function WidgetView({ w, skin, assets, selected, isKey, linked, onDown, px, outline }: {
  w: Widget; skin: Skin; assets: Record<string, string | undefined>; selected: boolean; isKey?: boolean; linked?: boolean; onDown: (e: RPE) => void; px: number;
  /** Draw only its footprint and centre, see-through but still there to click. */
  outline?: boolean;
}) {
  const box = 'selbox' + (isKey ? ' key' : '');
  const { lib } = useContext(CustomCtx);
  if (w.type === 'display') {
    const pv = w.preview ? assets[w.preview] : undefined;
    return (
      <g onPointerDown={onDown} className="item">
        {outline
          ? <rect className="outline" x={w.x} y={w.y} width={w.w} height={w.h} strokeWidth={1.5 * px} />
          : pv
            ? <image href={pv} x={w.x} y={w.y} width={w.w} height={w.h} preserveAspectRatio="none" />
            : <rect x={w.x} y={w.y} width={w.w} height={w.h} fill="#05080fdd" stroke="#3b5470" strokeWidth={0.2} />}
        {!pv && !outline && <text x={w.x + 1} y={w.y + 2.5} fontSize={2} fill="#7f93ad">{w.widget}{w.index !== undefined ? ' ' + w.index : ''}</text>}
        {linked && <rect x={w.x - 0.4} y={w.y - 0.4} width={(w.w ?? 0) + 0.8} height={(w.h ?? 0) + 0.8} className="linkbox" strokeWidth={2 * px} />}
        {selected && <rect x={w.x - 0.4} y={w.y - 0.4} width={(w.w ?? 0) + 0.8} height={(w.h ?? 0) + 0.8} className={box} strokeWidth={(isKey ? 3 : 2) * px} />}
      </g>
    );
  }
  const lightColor = w.type === 'light' ? resolveColor(w.color, skin, '#ed2c24') : w.light ? resolveColor(w.light.color, skin, '#ffffff') : undefined;
  const lightMm = w.light ? LIGHT_MM[w.light.size ?? 'medium'] : undefined;
  return (
    <g transform={`translate(${w.x} ${w.y})${w.rotation ? ` rotate(${w.rotation})` : ''}`} onPointerDown={onDown} className="item">
      {outline ? (() => {
        const r = (w.type === 'light' ? lightSize(w.widget, w.size) : footprint(lib, w.widget) ?? 6) / 2, c = Math.min(r, 1);
        return <>
          <circle className="outline" r={r} strokeWidth={1.5 * px} />
          <path className="outline" d={`M${-c} 0H${c}M0 ${-c}V${c}`} strokeWidth={px} />
        </>;
      })() : <Glyph cls={w.widget} isLight={w.type === 'light'} lightColor={lightColor} lightMm={lightMm} />}
      {(selected || linked) && (() => {
        const r = (w.type === 'light' ? lightSize(w.widget, w.size) : footprint(lib, w.widget) ?? 6) / 2 + 0.5;
        return <>
          {linked && <circle r={r} className="linkbox" strokeWidth={2 * px} />}
          {selected && <circle r={r} className={box} strokeWidth={(isKey ? 3 : 2) * px} />}
        </>;
      })()}
    </g>
  );
}

export function LabelView({ l, skin, selected, isKey, onDown }: { l: Label; skin: Skin; selected: boolean; isKey?: boolean; onDown?: (e: RPE) => void }) {
  return (
    <text
      className={'label' + (selected ? ' sel' : '') + (isKey ? ' key' : '')}
      x={l.x} y={l.y}
      fontSize={l.size ?? 3}
      letterSpacing={l.letterSpacing}
      textAnchor={l.align === 'left' ? 'start' : l.align === 'right' ? 'end' : 'middle'}
      dominantBaseline="central"
      fontFamily={fontCss(l.font)}
      fill={resolveColor(l.color, skin, '#ffffff')}
      onPointerDown={onDown}
    >{l.text}</text>
  );
}

// The selection (plus labels tied to it) drawn at each offset.
function Ghosts({ skin, sel, ghosts, assets, px }: { skin: Skin; sel: CanvasSel[]; ghosts: Offset[]; assets: Record<string, string | undefined>; px: number }) {
  const ws = sel.filter(s => s.kind === 'widget').map(s => skin.widgets[s.i]);
  const keys = new Set(ws.map(widgetKey));
  const ls = (skin.labels ?? []).filter((l, i) => sel.some(s => s.kind === 'label' && s.i === i) || keys.has(labelTarget(l) ?? ''));
  const noop = () => {};
  const one = (
    <>
      {ws.map((w, k) => <WidgetView key={'w' + k} w={w} skin={skin} assets={assets} selected={false} onDown={noop} px={px} />)}
      {ls.map((l, k) => <LabelView key={'l' + k} l={l} skin={skin} selected={false} />)}
    </>
  );
  return (
    <g opacity={0.45} pointerEvents="none">
      {ghosts.map((o, k) => (
        <g key={k} transform={`translate(${o.dx} ${o.dy})`}>
          {one}
        </g>
      ))}
    </g>
  );
}
