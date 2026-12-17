// A text field with suggestions. Unlike an <input list>, whose browser popup only offers what matches the text already
// there, the ▾ button lists every option; typing narrows the list. Commits on blur, Enter or a pick.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface ComboOption { value: string; note?: string }

export function Combo({ value, options, onCommit, className, placeholder, focus }: {
  value: string; options: (string | ComboOption)[]; onCommit: (v: string) => void;
  className?: string; placeholder?: string; focus?: boolean;
}) {
  const [v, setV] = useState(value);
  const [open, setOpen] = useState<'all' | 'match' | null>(null);
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState<{ left: number; top: number; minWidth: number } | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => setV(value), [value]);
  useEffect(() => { if (focus) { input.current?.focus(); input.current?.select(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const opts = options.map(o => (typeof o === 'string' ? { value: o } : o));
  const q = v.trim().toLowerCase();
  const shown = open === 'match' ? opts.filter(o => o.value.toLowerCase().includes(q)) : open ? opts : [];

  // Fixed, so a scrolling inspector or dialog doesn't clip it; scrolling anything else closes it.
  useLayoutEffect(() => {
    if (!open) return;
    const r = box.current!.getBoundingClientRect();
    setPos({ left: r.left, top: r.bottom + 2, minWidth: r.width });
    const close = (e: Event) => { if (!list.current?.contains(e.target as Node)) setOpen(null); };
    window.addEventListener('scroll', close, true);
    return () => window.removeEventListener('scroll', close, true);
  }, [open]);
  useEffect(() => { list.current?.children[active]?.scrollIntoView({ block: 'nearest' }); }, [active]);

  const commit = (s: string) => { setOpen(null); if (s !== value) onCommit(s); };
  const pick = (s: string) => { setV(s); commit(s); };
  const show = (mode: 'all' | 'match') => { setOpen(mode); setActive(opts.findIndex(o => o.value === v)); };

  return (
    <span className="combo" ref={box}>
      <input ref={input} className={className} value={v} placeholder={placeholder} role="combobox" aria-expanded={!!open}
        onChange={e => { setV(e.target.value); setOpen('match'); setActive(-1); }}
        onBlur={() => commit(v)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!open) { show('all'); return; }
            const n = shown.length;
            if (n) setActive(a => (a + (e.key === 'ArrowDown' ? 1 : n - 1) + (a < 0 && e.key === 'ArrowUp' ? 1 : 0)) % n);
          } else if (e.key === 'Enter') {
            if (open && shown[active]) pick(shown[active].value);
            (e.target as HTMLInputElement).blur();
          } else if (e.key === 'Escape') {
            if (open) setOpen(null); else setV(value);
          }
        }} />
      <button type="button" className="combo-toggle" tabIndex={-1} aria-label="Show all" title="Show all"
        onMouseDown={e => { e.preventDefault(); input.current?.focus(); if (open === 'all') setOpen(null); else show('all'); }}>▾</button>
      {open && shown.length > 0 && pos && (
        <ul ref={list} className="combo-list" role="listbox" style={pos} onMouseDown={e => e.preventDefault()}>
          {shown.map((o, k) => (
            <li key={o.value} role="option" aria-selected={k === active} className={(k === active ? 'on' : '') + (o.value === value ? ' current' : '')}
              onMouseEnter={() => setActive(k)} onClick={() => { pick(o.value); input.current?.blur(); }}>
              <span>{o.value}</span>{o.note && <small>{o.note}</small>}
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}
