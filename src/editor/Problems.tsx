import { useState, type Dispatch } from 'react';
import type { Result } from '../core/validate.ts';
import { problemsCollapsedPref, type Action, type SelItem } from './store.ts';
import type { Kind, Skin } from '../core/types.ts';

const KIND_OF: Record<string, Kind> = { params: 'param', inputs: 'input', outputs: 'output', lights: 'light' };

// Messages from check() start with widgets[i], labels[i] or params.ID; clicking one selects that item.
function target(msg: string, skin: Skin): SelItem | null {
  const m = /^(widgets|labels)\[(\d+)\]/.exec(msg);
  if (m) return { kind: m[1] === 'widgets' ? 'widget' : 'label', i: Number(m[2]) };
  const g = /^(params|inputs|outputs|lights)\.([A-Z][A-Z0-9_]*)/.exec(msg);
  if (!g) return null;
  const t = KIND_OF[g[1]], i = skin.interface[g[1] as 'params'].findIndex(x => x.id === g[2]);
  return i >= 0 ? { kind: 'group', t, i } : null;
}

/** A problem from outside the skin check (the plugin's gen_skin and check_panel), with an optional one-click fix. */
export interface ExtraProblem { level: 'error' | 'warning'; m: string; fix?: { label: string; title: string; run: () => void } }

export function Problems({ result, extra, skin, dispatch }: { result: Result | null; extra: ExtraProblem[]; skin: Skin; dispatch: Dispatch<Action> }) {
  // Folded, only the summary line shows, so the canvas gets the room; the counts stay visible.
  const [collapsed, setCollapsedState] = useState(problemsCollapsedPref.get);
  const toggle = () => { problemsCollapsedPref.set(!collapsed); setCollapsedState(!collapsed); };
  if (!result) return <div className={'problems' + (collapsed ? ' collapsed' : '')} />;
  const rows: ExtraProblem[] = [
    ...result.errors.map(m => ({ level: 'error' as const, m })), ...extra.filter(r => r.level === 'error'),
    ...result.warnings.map(m => ({ level: 'warning' as const, m })), ...extra.filter(r => r.level === 'warning'),
  ];
  const errors = rows.filter(r => r.level === 'error').length;
  return (
    <div className={'problems' + (collapsed ? ' collapsed' : '')}>
      <button className="summary" onClick={toggle} aria-expanded={!collapsed} title={collapsed ? 'Show problems' : 'Hide problems'}>
        <span className="disclose" aria-hidden />
        {errors ? <b className="error">{errors} error(s)</b> : <b className="ok">valid</b>}
        {', '}{rows.length - errors} warning(s)
      </button>
      {!collapsed && <ul>
        {rows.map((r, k) => {
          const t = target(r.m, skin);
          return (
            <li key={k} className={r.level + (t ? ' link' : '')} onClick={() => t && dispatch({ type: 'select', sel: [t] })}>
              {r.fix && <button className="fix" title={r.fix.title} onClick={e => { e.stopPropagation(); r.fix!.run(); }}>{r.fix.label}</button>}
              {r.m}
            </li>
          );
        })}
      </ul>}
    </div>
  );
}
