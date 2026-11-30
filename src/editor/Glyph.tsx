// Draws one Rack component centred on (0,0), in mm, from Rack's own SVGs.
import { useContext } from 'react';
import { RACK_BASE, componentDef, lightSize } from '../core/components.ts';
import { footprint } from '../core/check.ts';
import { useSvgSizes } from './svgSize.ts';
import { CustomCtx } from './custom.ts';

interface Props { cls: string; isLight?: boolean; lightColor?: string; lightMm?: number }

export function Glyph({ cls, isLight, lightColor, lightMm }: Props) {
  const { skin, urls: custom } = useContext(CustomCtx);
  const def = componentDef(skin, cls);
  const all = (def?.layers ?? []).map(l => (def!.custom ? custom[l] : RACK_BASE + l + '.svg'));
  const urls = all.filter((u): u is string => !!u);
  const sizes = useSvgSizes(urls);
  const foot = footprint(skin, cls);
  if (isLight) {
    const d = lightSize(cls);
    return <circle r={d / 2} fill={lightColor ?? '#ed2c24'} stroke="#000" strokeWidth={0.15} />;
  }
  const drawn = urls.length === all.length && sizes.every(s => s);
  const r = Math.max(foot ?? 0, ...sizes.map(s => (s ? Math.max(s.w, s.h) : 0)), 4) / 2;
  return (
    <g>
      {drawn && urls.length > 0
        ? urls.map((u, i) => <image key={u} href={u} x={-sizes[i]!.w / 2} y={-sizes[i]!.h / 2} width={sizes[i]!.w} height={sizes[i]!.h} />)
        : <>
            <circle r={(foot ?? 6) / 2} fill="#2a2f3a" stroke="#8a93a6" strokeWidth={0.2} strokeDasharray="0.6 0.4" />
            <text fontSize={2} textAnchor="middle" dominantBaseline="central" fill="#c8cfdc">{cls.slice(0, 2)}</text>
          </>}
      {lightMm && <circle r={lightMm / 2} fill={lightColor} opacity={0.85} />}
      <circle r={r} fill="transparent" />
    </g>
  );
}
