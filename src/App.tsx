import { useCallback, useDeferredValue, useEffect, useMemo, useReducer, useState } from 'react';
import schema from '../schema/skin.schema.json';
import { makeValidator } from './core/validate.ts';
import { reducer, initial, onCanvas } from './editor/store.ts';
import { InterfacePanel } from './editor/InterfacePanel.tsx';
import { Canvas, type Show } from './editor/Canvas.tsx';
import { Palette } from './editor/Palette.tsx';
import { Inspector, duplicateOffset } from './editor/Inspector.tsx';
import { replicate, type Offset } from './editor/ops.ts';
import { Problems } from './editor/Problems.tsx';
import { removeSelected, round3 } from './editor/ops.ts';
import * as io from './editor/io.ts';
import { loadFonts, type FontStatus } from './editor/fonts.ts';
import { CustomCtx, layerPaths, type LayerUrls } from './editor/custom.ts';

const validate = makeValidator(schema);

export function App() {
  const [state, dispatch] = useReducer(reducer, initial);
  const { skin, source, sel, dirty } = state;
  const [show, setShow] = useState<Show>({ grid: true, labels: true, artwork: true });
  const [assets, setAssets] = useState<Record<string, string | undefined>>({});
  const [fitKey, setFitKey] = useState(0);
  const [status, setStatus] = useState('');
  const [tab, setTab] = useState<'components' | 'interface'>('components');
  const [ghosts, setGhosts] = useState<Offset[]>([]);
  const [pluginRoot, setPluginRoot] = useState<FileSystemDirectoryHandle | null>(null);
  const [fontStatus, setFontStatus] = useState<Record<string, FontStatus>>({});

  // Theme fonts: paths are relative to the plugin root (SPEC "Conventions").
  const fontsKey = JSON.stringify(skin?.theme?.fonts ?? {});
  useEffect(() => {
    if (!source) return;
    const fonts = JSON.parse(fontsKey) as Record<string, string>;
    let live = true;
    setFontStatus(Object.fromEntries(Object.keys(fonts).map(k => [k, 'loading' as const])));
    loadFonts(fonts, p => io.pluginFile(source, pluginRoot, p)).then(s => { if (live) setFontStatus(s); });
    return () => { live = false; };
  }, [fontsKey, source, pluginRoot]);
  // Custom component layers: SVG paths relative to the plugin root, like fonts.
  const [layerUrls, setLayerUrls] = useState<LayerUrls>({});
  const layersKey = JSON.stringify(layerPaths(skin));
  useEffect(() => {
    if (!source) return;
    const paths = JSON.parse(layersKey) as string[];
    let live = true;
    const made: string[] = [];
    setLayerUrls(Object.fromEntries(paths.map(p => [p, undefined])));
    Promise.all(paths.map(async p => {
      const buf = await io.pluginFile(source, pluginRoot, p);
      const u = buf ? URL.createObjectURL(new Blob([buf], { type: 'image/svg+xml' })) : null;
      if (u) made.push(u);
      return [p, u] as const;
    })).then(pairs => { if (live) setLayerUrls(Object.fromEntries(pairs)); else made.forEach(u => URL.revokeObjectURL(u)); });
    return () => { live = false; made.forEach(u => URL.revokeObjectURL(u)); };
  }, [layersKey, source, pluginRoot]);
  // SVGs in the plugin folder, suggested as custom component layers.
  const [svgFiles, setSvgFiles] = useState<string[]>([]);
  useEffect(() => {
    const dir = pluginRoot ?? source?.dir;
    if (!dir) { setSvgFiles([]); return; }
    let live = true;
    io.findSvgs(dir).then(f => { if (live) setSvgFiles(f.sort()); }, () => {});
    return () => { live = false; };
  }, [pluginRoot, source]);
  const custom = useMemo(() => ({ skin, urls: layerUrls }), [skin, layerUrls]);

  const pickPluginRoot = () => run('Plugin folder', async () => {
    const dir = await io.pickPluginRoot();
    setPluginRoot(dir);
    setStatus('Plugin folder: ' + dir.name);
  });
  // Selecting an interface group (from the inspector or a problem) shows the interface tab.
  const groupSelected = sel.some(s => s.kind === 'group');
  useEffect(() => { if (groupSelected) setTab('interface'); }, [groupSelected]);

  const deferred = useDeferredValue(skin);
  const result = useMemo(() => (deferred ? validate(deferred) : null), [deferred]);

  // Resolve artwork and display previews against wherever the skin came from.
  const refs = useMemo(() => (skin ? [skin.artwork.src, ...skin.widgets.flatMap(w => (w.preview ? [w.preview] : []))] : []), [skin]);
  const refsKey = refs.join('|');
  useEffect(() => {
    if (!source) return;
    let live = true;
    const made: string[] = [];
    Promise.all(refs.map(async r => [r, await io.assetUrl(source, r)] as const)).then(pairs => {
      pairs.forEach(([, u]) => u?.startsWith('blob:') && made.push(u));
      if (live) setAssets(Object.fromEntries(pairs));
    });
    return () => { live = false; made.forEach(u => URL.revokeObjectURL(u)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, refsKey]);

  useEffect(() => { setFitKey(k => k + 1); }, [state.loadCount]);

  const run = useCallback(async (what: string, fn: () => Promise<void>) => {
    try { await fn(); } catch (e) {
      if ((e as Error).name !== 'AbortError') setStatus(what + ' failed: ' + (e as Error).message);
    }
  }, []);

  const confirmDiscard = () => !dirty || confirm('Discard unsaved changes?');

  const loadExample = () => run('Load example', async () => {
    if (!confirmDiscard()) return;
    const { skin, source } = await io.loadExample();
    dispatch({ type: 'load', skin, source });
    setStatus('Loaded the Tracker example. Saving it asks where to write.');
  });
  const openFolder = () => run('Open', async () => {
    if (!confirmDiscard()) return;
    const { dir, names } = await io.pickFolder();
    if (!names.length) { setStatus('No *.skin.json in ' + dir.name); return; }
    const r = await io.loadFromFolder(dir, names[0], names);
    dispatch({ type: 'load', ...r });
    setStatus('Opened ' + dir.name + '/' + names[0]);
  });
  const switchSkin = (name: string) => run('Open', async () => {
    if (!source?.dir || !confirmDiscard()) return;
    dispatch({ type: 'load', ...(await io.loadFromFolder(source.dir, name, source.siblings ?? [])) });
  });
  const save = useCallback(() => run('Save', async () => {
    if (!skin || !source) return;
    const next = await io.save(skin, source);
    dispatch({ type: 'saved', source: next });
    setStatus('Saved ' + next.name + (result?.errors.length ? ' (with ' + result.errors.length + ' validation errors)' : ''));
  }), [skin, source, result, run]);

  useEffect(() => { void loadExample(); /* start on the example */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); dispatch({ type: e.shiftKey ? 'redo' : 'undo' }); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); dispatch({ type: 'redo' }); }
      else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); void save(); }
      else if (mod && e.key.toLowerCase() === 'd' && skin && onCanvas(sel).length) {
        e.preventDefault();
        const cs = onCanvas(sel), o = duplicateOffset(skin, cs);
        const made = replicate(structuredClone(skin), cs, [o]);
        dispatch({ type: 'edit', fn: d => { replicate(d, cs, [o]); }, sel: made });
      }
      else if (mod && e.key.toLowerCase() === 'a' && skin) {
        e.preventDefault();
        dispatch({ type: 'select', sel: skin.widgets.map((_, i) => ({ kind: 'widget' as const, i })) });
      }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && onCanvas(sel).length) dispatch({ type: 'edit', fn: d => removeSelected(d, onCanvas(sel)), sel: [] });
      else if (e.key === 'Escape') dispatch({ type: 'select', sel: [] });
      else if (e.key.startsWith('Arrow') && onCanvas(sel).length && skin) {
        e.preventDefault();
        const step = (skin.editor?.grid ?? 0.5) * (e.shiftKey ? 10 : 1);
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        dispatch({ type: 'edit', fn: d => { for (const s of onCanvas(sel)) { const o = s.kind === 'widget' ? d.widgets[s.i] : d.labels![s.i]; o.x = round3(o.x + dx); o.y = round3(o.y + dy); } } });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sel, skin, save]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const toggle = (k: keyof Show) => setShow(s => ({ ...s, [k]: !s[k] }));

  return (
    <div className="app">
      <header className="toolbar">
        <strong>{skin ? skin.module.name : 'rack-skin-editor'}{dirty ? ' •' : ''}</strong>
        {source?.siblings && source.siblings.length > 1 && (
          <select value={source.name} onChange={e => switchSkin(e.target.value)}>
            {source.siblings.map(n => <option key={n}>{n}</option>)}
          </select>
        )}
        <span className="sep" />
        <button onClick={openFolder} disabled={!io.canUseFolders()} title={io.canUseFolders() ? 'Open a folder containing *.skin.json' : 'Needs Chrome or Edge'}>Open folder…</button>
        <button onClick={loadExample}>Example</button>
        <button onClick={save} disabled={!skin}>Save</button>
        <span className="sep" />
        <button onClick={() => dispatch({ type: 'undo' })} disabled={!state.past.length}>Undo</button>
        <button onClick={() => dispatch({ type: 'redo' })} disabled={!state.future.length}>Redo</button>
        <span className="sep" />
        <button onClick={() => setFitKey(k => k + 1)}>Fit</button>
        {(['artwork', 'labels', 'grid'] as const).map(k => (
          <label key={k} className="check"><input type="checkbox" checked={show[k]} onChange={() => toggle(k)} />{k}</label>
        ))}
        <span className="status">{status}</span>
      </header>
      {skin ? (
        <CustomCtx.Provider value={custom}>
          <aside className="left">
            <div className="tabs">
              {(['components', 'interface'] as const).map(t => (
                <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>
              ))}
            </div>
            {tab === 'components' ? <Palette skin={skin} dispatch={dispatch} /> : <InterfacePanel skin={skin} sel={sel} dispatch={dispatch} />}
          </aside>
          <main className="stage">
            <Canvas skin={skin} sel={sel} dispatch={dispatch} assets={assets} show={show} fitKey={fitKey} ghosts={ghosts} />
            <Problems result={result} skin={skin} dispatch={dispatch} />
          </main>
          <Inspector skin={skin} sel={sel} dispatch={dispatch} onPreview={setGhosts}
            theme={{ fontStatus, layerUrls, svgFiles, pluginRoot: pluginRoot?.name ?? null, pickPluginRoot: io.canUseFolders() ? pickPluginRoot : null }} />
        </CustomCtx.Provider>
      ) : <main className="empty">Loading…</main>}
    </div>
  );
}
