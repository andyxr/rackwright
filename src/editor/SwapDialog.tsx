// Swap class: pick another component for the selected controls, which keep their ids, positions and labels.
import { useContext, useEffect, useRef } from 'react';
import type { ComponentDef } from '../core/components.ts';
import type { Widget } from '../core/types.ts';
import { CustomCtx } from './custom.ts';
import { Glyph } from './Glyph.tsx';
import { swapChoices } from './ops.ts';

export function SwapDialog({ widgets, onPick, onClose }: { widgets: Widget[]; onPick: (def: ComponentDef) => void; onClose: () => void }) {
  const { lib } = useContext(CustomCtx);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    (box.current?.querySelector<HTMLElement>('.tile.on') ?? box.current)?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const choices = swapChoices(lib, widgets);
  const now = new Set(widgets.map(w => w.widget));
  const what = widgets.length === 1 ? widgets[0].id + (widgets[0].index ? '[' + widgets[0].index + ']' : '') : widgets.length + ' controls';
  return (
    <div className="builder-backdrop" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className="export swap" role="dialog" aria-label="Swap class" tabIndex={-1}>
        <header><strong>Swap class: {what}</strong></header>
        <div className="export-body">
          {[...new Set(choices.map(c => c.group))].map(group => (
            <section key={group}>
              <h3>{group}</h3>
              <div className="tiles stock-tiles">
                {choices.filter(c => c.group === group).map(c => (
                  <button key={c.cls} className={'tile' + (now.has(c.cls) ? ' on' : '')} aria-pressed={now.has(c.cls)} onClick={() => onPick(c)}>
                    <svg viewBox="-7 -7 14 14"><Glyph cls={c.cls} isLight={c.kinds.includes('light')} /></svg>
                    <span>{c.cls}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
        <footer>
          <p className="hint grow">Id, position, name and labels stay.{widgets[0]?.type === 'param' && ' The range changes only if the new control can\'t use it.'}</p>
          <button onClick={onClose}>Cancel</button>
        </footer>
      </div>
    </div>
  );
}
