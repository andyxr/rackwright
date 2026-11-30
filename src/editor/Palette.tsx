// Rack components to drag onto the panel. Dropping one appends a new interface entry (SPEC: append-only).
import { useContext, type Dispatch } from 'react';
import { COMPONENTS, componentDef, type ComponentDef } from '../core/components.ts';
import type { Kind, Skin } from '../core/types.ts';
import { HP_MM, PANEL_H } from '../core/check.ts';
import { Glyph } from './Glyph.tsx';
import { DND_TYPE } from './Canvas.tsx';
import { addWidget } from './ops.ts';
import { CustomCtx } from './custom.ts';
import { kindsOf } from '../core/library.ts';
import type { Action } from './store.ts';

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
  const addAtCentre = (def: ComponentDef, kind: Kind) => dispatch({
    type: 'edit',
    fn: d => { addWidget(d, def, kind, Math.round(skin.module.hp * HP_MM / 2), Math.round(PANEL_H / 2), ref); },
    sel: [{ kind: 'widget', i: skin.widgets.length }],
  });
  const tile = (c: ComponentDef, kind: Kind, name: string) => (
    <div
      key={c.cls + ':' + kind}
      className="tile"
      title={c.cls + ' (drag onto the panel, or double-click)'}
      draggable
      onDragStart={e => e.dataTransfer.setData(DND_TYPE, JSON.stringify({ cls: c.cls, kind }))}
      onDoubleClick={() => addAtCentre(c, kind)}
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
      {SECTIONS.map(s => (
        <section key={s.title}>
          <h3>{s.title}</h3>
          <div className="tiles">
            {COMPONENTS.filter(s.filter).map(c => tile(c, s.kind, c.cls.replace(/Black|Knob|Port/g, '') || c.cls))}
          </div>
        </section>
      ))}
    </div>
  );
}
