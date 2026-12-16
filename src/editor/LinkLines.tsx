// A click in the Interface list: for half a second, a green line from the entry to each of its widgets on the panel.
import { useLayoutEffect, useState } from 'react';

interface Line { x1: number; y1: number; x2: number; y2: number }

/** Mounted in the same update that selects the entry, so the canvas has already outlined the widgets it looks for. */
export function LinkLines({ from, onDone }: { from: Element; onDone: () => void }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [right, setRight] = useState(0);
  useLayoutEffect(() => {
    const li = from.getBoundingClientRect(), canvas = document.querySelector('.canvas');
    const x1 = li.right, y1 = li.top + li.height / 2;
    setRight(canvas?.getBoundingClientRect().right ?? 0);
    // An entry's widgets get the green outline; a display is selected instead.
    setLines(Array.from(canvas?.querySelectorAll('.linkbox, .selbox') ?? [], el => {
      const b = el.getBoundingClientRect();
      const cx = b.left + b.width / 2, cy = b.top + b.height / 2, dx = x1 - cx, dy = y1 - cy;
      // Stop at the outline: the share of the way back from the centre to the entry that is inside it.
      const inside = el.tagName === 'circle' ? b.width / 2 / Math.hypot(dx, dy) : Math.min(b.width / 2 / Math.abs(dx), b.height / 2 / Math.abs(dy));
      const t = Math.min(1, inside);
      return { x1, y1, x2: cx + dx * t, y2: cy + dy * t };
    }));
  }, [from]);
  return (
    <svg className="link-lines" style={{ width: right }} onAnimationEnd={onDone} aria-hidden>
      {lines.map((l, k) => <line key={k} {...l} />)}
    </svg>
  );
}
