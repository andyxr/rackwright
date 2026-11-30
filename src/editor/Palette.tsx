// Rack components to drag onto the panel. Dropping one appends a new interface entry (SPEC: append-only).
import type { Dispatch } from 'react';
import { COMPONENTS, type ComponentDef } from '../core/components.ts';
import type { Kind, Skin } from '../core/types.ts';
import { HP_MM, PANEL_H } from '../core/check.ts';
import { Glyph } from './Glyph.tsx';
import { DND_TYPE } from './Canvas.tsx';
import { addWidget } from './ops.ts';
import type { Action } from './store.ts';

const SECTIONS: { title: string; kind: Kind; filter: (c: ComponentDef) => boolean }[] = [
  { title: 'Knobs', kind: 'param', filter: c => c.group === 'Knobs' },
  { title: 'Buttons', kind: 'param', filter: c => c.group === 'Buttons' },
  { title: 'Switches', kind: 'param', filter: c => c.group === 'Switches' },
  { title: 'Inputs', kind: 'input', filter: c => c.group === 'Ports' },
  { title: 'Outputs', kind: 'output', filter: c => c.group === 'Ports' },
  { title: 'Lights', kind: 'light', filter: c => c.group === 'Lights' },
];

export function Palette({ skin, dispatch }: { skin: Skin; dispatch: Dispatch<Action> }) {
  const addAtCentre = (def: ComponentDef, kind: Kind) => dispatch({
    type: 'edit',
    fn: d => { addWidget(d, def, kind, Math.round(skin.module.hp * HP_MM / 2), Math.round(PANEL_H / 2)); },
    sel: [{ kind: 'widget', i: skin.widgets.length }],
  });
  return (
    <aside className="palette">
      {SECTIONS.map(s => (
        <section key={s.title}>
          <h3>{s.title}</h3>
          <div className="tiles">
            {COMPONENTS.filter(s.filter).map(c => (
              <div
                key={c.cls}
                className="tile"
                title={c.cls + ' (drag onto the panel, or double-click)'}
                draggable
                onDragStart={e => e.dataTransfer.setData(DND_TYPE, JSON.stringify({ cls: c.cls, kind: s.kind }))}
                onDoubleClick={() => addAtCentre(c, s.kind)}
              >
                <svg viewBox="-7 -7 14 14"><Glyph cls={c.cls} isLight={s.kind === 'light'} /></svg>
                <span>{c.cls.replace(/Black|Knob|Port/g, '') || c.cls}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </aside>
  );
}
