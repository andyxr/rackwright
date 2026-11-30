import type { Dispatch } from 'react';
import type { Result } from '../core/validate.ts';
import type { Action, SelItem } from './store.ts';

// Messages from check() start with widgets[i] / labels[i]; clicking one selects that item.
function target(msg: string): SelItem | null {
  const m = /^(widgets|labels)\[(\d+)\]/.exec(msg);
  return m ? { kind: m[1] === 'widgets' ? 'widget' : 'label', i: Number(m[2]) } : null;
}

export function Problems({ result, dispatch }: { result: Result | null; dispatch: Dispatch<Action> }) {
  if (!result) return <div className="problems" />;
  const rows = [...result.errors.map(m => ({ level: 'error', m })), ...result.warnings.map(m => ({ level: 'warning', m }))];
  return (
    <div className="problems">
      <div className="summary">
        {result.errors.length ? <b className="error">{result.errors.length} error(s)</b> : <b className="ok">valid</b>}
        {', '}{result.warnings.length} warning(s)
      </div>
      <ul>
        {rows.map((r, k) => {
          const t = target(r.m);
          return (
            <li key={k} className={r.level + (t ? ' link' : '')} onClick={() => t && dispatch({ type: 'select', sel: [t] })}>{r.m}</li>
          );
        })}
      </ul>
    </div>
  );
}
