// Rack components to drag onto the panel. Dropping one appends a new interface entry (SPEC: append-only).
import { useCallback, useContext, useState, type Dispatch } from 'react';
import { COMPONENTS, componentDef, type ComponentDef } from '../core/components.ts';
import type { Kind, Skin } from '../core/types.ts';
import { HP_MM, PANEL_H } from '../core/check.ts';
import { Glyph } from './Glyph.tsx';
import { ComponentCallout } from './ComponentCallout.tsx';
import { IS_MAC } from './ContextMenu.tsx';
import { DISPLAY_DND, DND_TYPE, LABEL_DND } from './Canvas.tsx';
import { addDisplay, addLabel, addWidget } from './ops.ts';
import { CustomCtx } from './custom.ts';
import { kindsOf } from '../core/library.ts';
import { focusLabelText, type Action } from './store.ts';

const SECTIONS: { title: string; kind: Kind; filter: (c: ComponentDef) => boolean }[] = [
  { title: 'Knobs', kind: 'param', filter: c => c.group === 'Knobs' },
  { title: 'Buttons', kind: 'param', filter: c => c.group === 'Buttons' },
  { title: 'Switches', kind: 'param', filter: c => c.group === 'Switches' },
  { title: 'Inputs', kind: 'input', filter: c => c.group === 'Ports' },
  { title: 'Outputs', kind: 'output', filter: c => c.group === 'Ports' },
  { title: 'Lights', kind: 'light', filter: c => c.group === 'Lights' },
];

const KIND_TAG: Partial<Record<Kind, string>> = { input: 'in', output: 'out' };

export function Palette({ skin, dispatch, onNewControl }: { skin: Skin; dispatch: Dispatch<Action>; onNewControl: (() => void) | null }) {
  const { lib, ref } = useContext(CustomCtx);
  const [callout, setCallout] = useState<{ cls: string; kind: Kind; at: DOMRect } | null>(null);
  const closeCallout = useCallback(() => setCallout(null), []);
  const addAtCentre = (def: ComponentDef, kind: Kind) => dispatch({
    type: 'edit',
    fn: d => { addWidget(d, def, kind, Math.round(skin.module.hp * HP_MM / 2), Math.round(PANEL_H / 2), ref); },
    sel: [{ kind: 'widget', i: skin.widgets.length }],
  });
  const tile = (c: ComponentDef, kind: Kind, name: string) => (
    <div
      key={c.cls + ':' + kind}
      className="tile"
      title={c.cls + ' (drag onto the panel, or double-click; ' + (IS_MAC ? 'Option' : 'Alt') + '-click to enlarge)'}
      draggable
      onDragStart={e => e.dataTransfer.setData(DND_TYPE, JSON.stringify({ cls: c.cls, kind }))}
      onClick={e => { if (e.altKey) setCallout({ cls: c.cls, kind, at: e.currentTarget.getBoundingClientRect() }); }}
      onDoubleClick={e => { if (!e.altKey) addAtCentre(c, kind); }}
    >
      <svg viewBox="-7 -7 14 14"><Glyph cls={c.cls} isLight={kind === 'light'} /></svg>
      <span>{name}</span>
    </div>
  );
  const custom = Object.entries(lib?.components ?? {});
  return (
    <div className="palette">
      <section>
        <h3>Custom {onNewControl && <button className="mini" onClick={onNewControl} title="Make your own knob, switch, button or jack">+ New control…</button>}</h3>
        {custom.length
          ? <div className="tiles">
              {custom.flatMap(([cls, c]) => kindsOf(c).map(k =>
                tile(componentDef(lib, cls)!, k, cls + (kindsOf(c).length > 1 && KIND_TAG[k] ? ' ' + KIND_TAG[k] : ''))))}
            </div>
          : <p className="hint">{onNewControl ? 'Your plugin\'s own controls. Make one with + New control.' : 'Your plugin\'s own controls: open the plugin\'s root folder (with plugin.json) to make them.'}</p>}
      </section>
      <section>
        <h3>Text</h3>
        <div className="tiles">
          <div className="tile" title="Text label (drag onto the panel, or double-click)" draggable
            onDragStart={e => e.dataTransfer.setData(LABEL_DND, '1')}
            onDoubleClick={() => {
              focusLabelText.pending = true;
              dispatch({ type: 'edit', fn: d => { addLabel(d, skin.module.hp * HP_MM / 2, PANEL_H / 2); }, sel: [{ kind: 'label', i: skin.labels?.length ?? 0 }] });
            }}>
            <svg viewBox="-7 -7 14 14"><text x={0} y={0} textAnchor="middle" dominantBaseline="central" fontSize={7} fontWeight={600} fill="currentColor">Aa</text></svg>
            <span>Label</span>
          </div>
        </div>
      </section>
      <section>
        <h3>Displays</h3>
        <div className="tiles">
          <div className="tile" title="A screen your module draws in code (drag onto the panel, or double-click)" draggable
            onDragStart={e => e.dataTransfer.setData(DISPLAY_DND, '1')}
            onDoubleClick={() => dispatch({
              type: 'edit',
              fn: d => { addDisplay(d, skin.module.hp * HP_MM / 2, PANEL_H / 2, skin.module.hp * HP_MM, PANEL_H); },
              sel: [{ kind: 'widget', i: skin.widgets.length }],
            })}>
            <svg viewBox="-7 -7 14 14"><rect x={-6} y={-4} width={12} height={8} rx={0.8} fill="#05080f" stroke="currentColor" strokeWidth={0.8} /><path d="M-4 1 L-2 -1 L0 1.5 L2 -2 L4 0" fill="none" stroke="#6fd3ff" strokeWidth={0.8} /></svg>
            <span>Display</span>
          </div>
        </div>
      </section>
      {SECTIONS.map(s => (
        <section key={s.title}>
          <h3>{s.title}</h3>
          <div className="tiles">
            {COMPONENTS.filter(s.filter).map(c => tile(c, s.kind, c.cls.replace(/Black|Knob|Port/g, '') || c.cls))}
          </div>
        </section>
      ))}
      {callout && <ComponentCallout {...callout} onClose={closeCallout} />}
    </div>
  );
}
