// A right-click menu: rows of commands, rows of icon buttons, separators. Closes on a pick, Escape or a click elsewhere.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export type MenuEntry =
  | { label: string; keys?: string; disabled?: boolean; run: () => void }
  | { icons: { title: string; icon: ReactNode; disabled?: boolean; run: () => void }[] }
  | 'sep';

export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
/** "⌘D" on a Mac, "Ctrl+D" elsewhere. */
export const keys = (k: string, shift = false) => (IS_MAC ? (shift ? '⇧' : '') + '⌘' + k : 'Ctrl+' + (shift ? 'Shift+' : '') + k);

export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuEntry[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  // Keep it on screen: flip to the other side of the pointer when it would run off the right or the bottom.
  useLayoutEffect(() => {
    const r = box.current!.getBoundingClientRect();
    setPos({ left: Math.max(4, x + r.width > innerWidth - 4 ? x - r.width : x), top: Math.max(4, y + r.height > innerHeight - 4 ? y - r.height : y) });
  }, [x, y]);
  useEffect(() => {
    const buttons = () => Array.from(box.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const bs = buttons(), at = bs.indexOf(document.activeElement as HTMLButtonElement);
      bs[(at + (e.key === 'ArrowDown' ? 1 : bs.length - 1) + (at < 0 && e.key === 'ArrowUp' ? 1 : 0)) % bs.length]?.focus();
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('wheel', onClose, true);
    window.addEventListener('resize', onClose);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('wheel', onClose, true);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);
  const pick = (run: () => void) => () => { onClose(); run(); };
  return (
    <div ref={box} className="menu" role="menu" style={pos} onContextMenu={e => e.preventDefault()}>
      {items.map((it, k) => (it === 'sep' ? <hr key={k} />
        : 'icons' in it ? (
          <div key={k} className="menu-icons">
            {it.icons.map(b => <button key={b.title} className="icon" role="menuitem" title={b.title} aria-label={b.title} disabled={b.disabled} onClick={pick(b.run)}>{b.icon}</button>)}
          </div>
        ) : (
          <button key={k} className="menu-item" role="menuitem" disabled={it.disabled} onClick={pick(it.run)}>
            <span>{it.label}</span>{it.keys && <kbd>{it.keys}</kbd>}
          </button>
        )))}
    </div>
  );
}
