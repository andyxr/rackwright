// Export > layout SVG: pick what goes in, then save.
import { useContext, useState } from 'react';
import type { Skin } from '../core/types.ts';
import { CustomCtx } from './custom.ts';
import { svgTextSize } from './svgSize.ts';
import { DEFAULT_EXPORT, layoutSvg, loadExportAssets, saveText, type ExportOptions } from './exportSvg.ts';

const PREF = 'rse.export';
const OPTIONS: { k: keyof ExportOptions; label: string; hint: string }[] = [
  { k: 'components', label: 'Controls', hint: 'Each knob, jack, button and display drawn at its real size' },
  { k: 'marks', label: 'Footprints and centres', hint: 'A ring for each control\'s footprint, a cross at its centre, display outlines' },
  { k: 'guides', label: 'Guide lines', hint: 'Dashed lines across the panel through every control centre and display edge, and your ruler guides as solid lines' },
  { k: 'labels', label: 'Labels', hint: 'The skin\'s text (your editor needs the fonts installed to show them exactly)' },
  { k: 'artwork', label: 'Panel artwork', hint: 'Your artwork as the bottom layer, not locked: an SVG is copied in as its own shapes, so you can edit them' },
];

function loadPref(): ExportOptions {
  try { return { ...DEFAULT_EXPORT, ...JSON.parse(localStorage.getItem(PREF) ?? '{}') }; } catch { return DEFAULT_EXPORT; }
}

export function ExportDialog({ skin, assets, onClose, onDone }: {
  skin: Skin; assets: Record<string, string | undefined>; onClose: () => void; onDone: (msg: string) => void;
}) {
  const { lib, urls } = useContext(CustomCtx);
  const [opts, setOpts] = useState(loadPref);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: keyof ExportOptions, v: boolean) => { const o = { ...opts, [k]: v }; setOpts(o); try { localStorage.setItem(PREF, JSON.stringify(o)); } catch { /* ignore */ } };
  const go = async () => {
    setBusy(true); setErr('');
    try {
      const a = await loadExportAssets(skin, lib, urls, assets, svgTextSize);
      const name = await saveText(layoutSvg(skin, opts, a, lib), skin.module.slug + '-layout.svg');
      const missing = Object.entries(a.pictures).filter(([k, v]) => !v && !k.startsWith('preview:')).map(([k]) => k);
      onDone('Exported ' + name + (missing.length ? ' (drawn as rings, artwork not found: ' + missing.join(', ') + ')' : ''));
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setErr((e as Error).message);
      setBusy(false);
    }
  };
  const W = Math.round(skin.module.hp * 5.08 * 1000) / 1000;
  return (
    <div className="builder-backdrop" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="export" role="dialog" aria-label="Export layout SVG">
        <header><strong>Export layout SVG</strong></header>
        <div className="export-body">
          <p className="hint">A {W} x 128.5 mm SVG with its viewBox in mm, the same coordinates as the inspector and your panel artwork.
            Open it next to your artwork, copy its layers and <b>paste in place</b> on top to line your graphics up with the controls.</p>
          {OPTIONS.map(o => (
            <label key={o.k} className="export-opt" title={o.hint}>
              <input type="checkbox" checked={opts[o.k]} onChange={e => set(o.k, e.target.checked)} />
              <span>{o.label}<small>{o.hint}</small></span>
            </label>
          ))}
          {err && <p className="hint error">{err}</p>}
        </div>
        <footer>
          <span className="grow" />
          <button onClick={onClose}>Cancel</button>
          <button onClick={go} disabled={busy || !Object.values(opts).some(Boolean)}>{busy ? 'Exporting…' : 'Export…'}</button>
        </footer>
      </div>
    </div>
  );
}
