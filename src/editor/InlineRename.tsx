// The text box a double-click opens over a canvas item: a label's text, or a control's or display's id.
import { useLayoutEffect, useRef, useState, type CSSProperties, type Dispatch } from 'react';
import type { Skin } from '../core/types.ts';
import { KINDS } from '../core/check.ts';
import { fontCss } from './fonts.ts';
import { asId, renameDisplay, renameGroup, renameProblem } from './ops.ts';
import type { Action, CanvasSel } from './store.ts';

/** x, y: the item's anchor (a label) or centre, in pixels from the canvas's corner. scale: pixels per mm. */
export function InlineRename({ skin, item, x, y, scale, dispatch, onClose }: {
  skin: Skin; item: CanvasSel; x: number; y: number; scale: number; dispatch: Dispatch<Action>; onClose: () => void;
}) {
  const l = item.kind === 'label' ? skin.labels![item.i] : null;
  const w = item.kind === 'widget' ? skin.widgets[item.i] : null;
  const was = l ? l.text : w!.id;
  const locked = w ? renameProblem(skin, w.type, w.id, w.id) : null;
  const [v, setV] = useState(was);
  const [err, setErr] = useState(locked);
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useLayoutEffect(() => { input.current!.focus(); input.current!.select(); }, []);

  const close = () => { done.current = true; onClose(); };
  /** stay: keep a value that can't be used open, with the reason; otherwise drop it. */
  const commit = (stay: boolean) => {
    if (done.current) return;
    const to = l ? v : asId(v);
    if (to === was || locked) return close();
    const problem = w ? renameProblem(skin, w.type, w.id, to) : v.trim() ? null : 'A label needs some text.';
    if (problem && stay) return setErr(problem);
    close();
    if (problem) return;
    dispatch({
      type: 'edit', fn: d => {
        if (l) d.labels![item.i].text = to;
        else if (w!.type === 'display') renameDisplay(d, was, to);
        else renameGroup(d, w!.type, was, to);
      },
    });
  };

  const count = w && w.type !== 'display' ? skin.interface[KINDS[w.type]].find(g => g.id === w.id)?.count ?? 1 : 1;
  const note = !w ? null : w.type === 'display' ? 'Display id' : asId(v) + '_' + w.type.toUpperCase() + (count > 1 ? ', all ' + count : '');
  const align = l?.align ?? 'center';
  const style: CSSProperties = l
    ? { fontFamily: fontCss(l.font), fontSize: Math.max(11, (l.size ?? 3) * scale), letterSpacing: (l.letterSpacing ?? 0) * scale, textAlign: align }
    : { textAlign: 'center', textTransform: 'uppercase' };
  return (
    <div className={'rename ' + align} style={{ left: x, top: y }} onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}
      onContextMenu={e => e.stopPropagation()}>
      <input ref={input} value={v} readOnly={!!locked} style={style} spellCheck={false} aria-label={l ? 'Label text' : 'Id'} aria-invalid={!!err}
        onChange={e => { setV(e.target.value); setErr(null); }}
        onBlur={() => commit(false)}
        onKeyDown={e => { if (e.key === 'Enter') commit(true); else if (e.key === 'Escape') close(); }} />
      {(err ?? note) && <span className={err ? 'error' : undefined} role={err ? 'alert' : undefined}>{err ?? note}</span>}
    </div>
  );
}
