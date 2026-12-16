// Alt-click on a palette tile: the component enlarged, in a callout pointing at its tile.
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { LIGHT_MM, componentDef, lightSize } from '../core/components.ts';
import { motionOf } from '../core/preview.ts';
import type { Kind } from '../core/types.ts';
import { ControlStage, stageBox } from './ControlStage.tsx';
import { Glyph, useGlyph } from './Glyph.tsx';
import { CustomCtx } from './custom.ts';
import { useDismiss } from './useDismiss.ts';

const GAP = 10, EDGE = 4;

/** at: the tile's box on screen. */
export function ComponentCallout({ cls, kind, at, onClose }: { cls: string; kind: Kind; at: DOMRect; onClose: () => void }) {
  const { lib } = useContext(CustomCtx);
  const { sizes, foot, drawn, r } = useGlyph(cls);
  const box = useRef<HTMLDivElement>(null);
  const middle = at.top + at.height / 2;
  const [top, setTop] = useState(middle);
  useLayoutEffect(() => {
    const h = box.current!.offsetHeight;
    setTop(Math.max(EDGE, Math.min(middle - h / 2, innerHeight - h - EDGE)));
  }, [middle, drawn]);
  useDismiss(box, onClose);

  const isLight = kind === 'light';
  const motion = kind === 'param' ? motionOf(lib, cls, undefined) : undefined;
  const lit = componentDef(lib, cls)?.lit;
  const size = (f: (s: { w: number; h: number }) => number) => Math.max(...sizes.map(s => (s ? f(s) : 0))).toFixed(2);
  return (
    <div ref={box} className="callout" role="dialog" aria-label={cls + ' preview'} style={{ left: at.right + GAP, top }}>
      <i className="callout-arrow" style={{ top: middle - top }} />
      <strong>{cls}</strong>
      <svg viewBox={stageBox(2 * r)}>
        <ControlStage d={2 * r} stops={motion?.kind === 'knob' ? [motion.minDeg, motion.maxDeg] : undefined} foot={isLight ? undefined : foot}>
          <Glyph cls={cls} isLight={isLight} lightColor={lit ? '#ffffff' : undefined} lightMm={lit ? LIGHT_MM.medium : undefined} />
        </ControlStage>
      </svg>
      <div className="hint">
        {isLight ? 'Diameter ' + lightSize(cls) + ' mm.' : drawn ? 'Size ' + size(s => s.w) + ' x ' + size(s => s.h) + ' mm.' : ''}
        {!isLight && foot ? ' Footprint ' + foot + ' mm (blue).' : ''}
      </div>
    </div>
  );
}
