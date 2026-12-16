// The module's interface in enum order: what Rack saves in patches. Published entries are locked.
import { useEffect, useRef, useState, type Dispatch, type MouseEvent } from 'react';
import type { Kind, Skin } from '../core/types.ts';
import { KINDS } from '../core/check.ts';
import type { Action, SelItem } from './store.ts';
import { addGroup, displayGroups, enumOffsets, frozenCount, placements, widgetEntries } from './ops.ts';
import { LinkLines } from './LinkLines.tsx';

const TS: Kind[] = ['param', 'input', 'output', 'light'];
const SUFFIX: Record<Kind, string> = { param: '_PARAM', input: '_INPUT', output: '_OUTPUT', light: '_LIGHT' };

export function InterfacePanel({ skin, sel, dispatch }: { skin: Skin; sel: SelItem[]; dispatch: Dispatch<Action> }) {
  const cur = sel.length === 1 && sel[0].kind === 'group' ? sel[0] : null;
  const pub = skin.interface.published;
  // Widgets selected on the canvas: their entries are marked green here. Derived from the selection, never written
  // back to it, so canvas and list can't fight over what's selected.
  const linked = new Set(sel.flatMap(s => (s.kind === 'widget' && skin.widgets[s.i] ? widgetEntries(skin.widgets[s.i]) : []))
    .map(e => e.t + ':' + e.id));
  for (const s of sel) if (s.kind === 'widget' && skin.widgets[s.i]?.type === 'display') linked.add('display:' + skin.widgets[s.i].id);
  const linkedKey = [...linked].join('|');
  const displays = displayGroups(skin);
  const root = useRef<HTMLDivElement>(null);
  // n restarts the line when the same entry is clicked again.
  const [link, setLink] = useState<{ from: Element; n: number } | null>(null);
  const pick = (e: MouseEvent<HTMLLIElement>, items: SelItem[]) => {
    const from = e.currentTarget;
    dispatch({ type: 'select', sel: items });
    setLink(l => ({ from, n: (l?.n ?? 0) + 1 }));
  };
  // Bring the first marked entry into view (scrolling only: no state changes).
  useEffect(() => { root.current?.querySelector('li.linked')?.scrollIntoView({ block: 'nearest' }); }, [linkedKey]);
  return (
    <div className="iface" ref={root}>
      {TS.map(t => {
        const list = skin.interface[KINDS[t]];
        const n = frozenCount(skin, t);
        const offs = enumOffsets(list);
        return (
          <section key={t}>
            <h3>
              {KINDS[t]}
              <button className="mini" title={'Append a new ' + t + ' (new entries always go at the end)'}
                onClick={() => dispatch({ type: 'edit', fn: d => { addGroup(d, t); }, sel: [{ kind: 'group', t, i: list.length }] })}>+ add</button>
            </h3>
            <ol className="groups">
              {list.map((g, i) => {
                const count = g.count ?? 1;
                const placed = placements(skin, t, g.id, count).filter(w => w >= 0).length;
                return [
                  <li key={g.id}
                    className={(cur && cur.t === t && cur.i === i ? 'sel ' : '') + (linked.has(t + ':' + g.id) ? 'linked ' : '') + (i < n ? 'frozen' : '')}
                    title={g.id + SUFFIX[t] + (count > 1 ? ' (ENUMS ' + count + ')' : '') + ' = ' + offs[i]}
                    onClick={e => pick(e, [{ kind: 'group', t, i }])}>
                    <span className="enum">{offs[i]}</span>
                    <span className="gid">{g.id}{count > 1 && <small> x{count}</small>}</span>
                    <span className={'badge' + (placed < count ? ' warn' : '')} title="placed on the panel">{placed}/{count}</span>
                  </li>,
                  i === n - 1 && i < list.length - 1 ? <li key="divider" className="divider">published {pub?.version ?? ''}</li> : null,
                ];
              })}
              {!list.length && <li className="none">none</li>}
            </ol>
          </section>
        );
      })}
      <section>
        <h3 title="Screens the module draws in code. Not part of the saved interface: no enum, so no order to keep.">displays</h3>
        <ol className="groups">
          {displays.map(g => (
            <li key={g.id} className={'display' + (linked.has('display:' + g.id) ? ' linked' : '')}
              title={g.id + ': ' + g.classes.join(', ') + ' (click to select on the panel)'}
              onClick={e => pick(e, g.widgets.map(i => ({ kind: 'widget' as const, i })))}>
              <span className="enum" aria-hidden>▭</span>
              <span className="gid">{g.id}{g.widgets.length > 1 && <small> x{g.widgets.length}</small>}</span>
              <small className="cls">{g.classes.join(', ')}</small>
            </li>
          ))}
          {!displays.length && <li className="none">none: drag Display from the palette</li>}
        </ol>
      </section>
      {link && <LinkLines key={link.n} from={link.from} onDone={() => setLink(null)} />}
    </div>
  );
}
