// The enlarged view of one control, in mm: a dark backdrop, a knob's end stops, a 10 mm scale bar and the footprint.
// Goes inside an <svg viewBox={stageBox(d)}>; children draw the control centred on (0,0). d: its diameter.
import type { ReactNode } from 'react';

const halfOf = (d: number) => Math.max(d * 0.8, 10);
export const stageBox = (d: number) => { const h = halfOf(d); return [-h, -h, 2 * h, 2 * h].join(' '); };

export function ControlStage({ d, stops, foot, children }: { d: number; stops?: [number, number]; foot?: number; children: ReactNode }) {
  const half = halfOf(d);
  const ray = (a: number) => { const r = (a * Math.PI) / 180; return { x2: Math.sin(r) * half * 0.95, y2: -Math.cos(r) * half * 0.95 }; };
  return (
    <>
      <rect x={-half} y={-half} width={2 * half} height={2 * half} fill="#2b2f38" />
      {stops && <g stroke="#ffffff40" strokeWidth={d / 120}><line x1={0} y1={0} {...ray(stops[0])} /><line x1={0} y1={0} {...ray(stops[1])} /></g>}
      {children}
      <g transform={'translate(' + (-half + 1.5) + ' ' + (half - 1.5) + ')'} stroke="#ffffff80" strokeWidth={0.15}>
        <line x1={0} x2={10} y1={0} y2={0} /><line x1={0} x2={0} y1={-0.6} y2={0.6} /><line x1={10} x2={10} y1={-0.6} y2={0.6} />
        <text x={5} y={-0.9} fontSize={1.4} fill="#ffffffa0" stroke="none" textAnchor="middle">10 mm</text>
      </g>
      {foot && <circle r={foot / 2} fill="none" stroke="#4fa8ff" strokeWidth={d / 150} strokeDasharray={d / 40 + ' ' + d / 60} />}
    </>
  );
}
