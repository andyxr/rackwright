import { useCallback, useDeferredValue, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import schema from '../schema/skin.schema.json';
import libSchema from '../schema/components.schema.json';
import { makeLibraryValidator, makeValidator } from './core/validate.ts';
import { checkArtwork } from './core/artwork.ts';
import { LIBRARY_PATH, emptyLibrary, filesOf, relPath, type Library } from './core/library.ts';
import { Builder, type BuilderProps } from './editor/Builder.tsx';
import { renameComponent, renameInLibrary } from './editor/ops.ts';
import { reducer, initial, onCanvas, newEntriesPref, alignToFirstPref, artOpacityPref, themePref, type UiTheme } from './editor/store.ts';
import { InterfacePanel } from './editor/InterfacePanel.tsx';
import { Canvas, type MenuAt, type Show } from './editor/Canvas.tsx';
import { ContextMenu, keys, type MenuEntry } from './editor/ContextMenu.tsx';
import { EDGES, ICON } from './editor/Inspector.tsx';
import { addLabel, alignUnits, distributeUnits, groupIndexOf, units, widgetEntries, type Edge } from './editor/ops.ts';
import { footprint, KINDS, PANEL_H } from './core/check.ts';
import { measureLabel } from './editor/measure.ts';
import { guidesOf, placeGuide } from './editor/guides.ts';
import { focusLabelText } from './editor/store.ts';
import { AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter } from 'lucide-react';
import { Palette } from './editor/Palette.tsx';
import { Inspector, duplicateOffset } from './editor/Inspector.tsx';
import { replicate, copyItems, pasteClip, type Clip, type Offset } from './editor/ops.ts';
import { HP_MM } from './core/check.ts';
import { Problems, type ExtraProblem } from './editor/Problems.tsx';
import * as tools from './editor/pluginTools.ts';
import { AboutDialog } from './editor/AboutDialog.tsx';
import { ExportDialog } from './editor/ExportDialog.tsx';
import { SwapDialog } from './editor/SwapDialog.tsx';
import type { ComponentDef } from './core/components.ts';
import { groupSelection, removeSelected, round3, swapChoices, swapClass, ungroupSelection } from './editor/ops.ts';
import * as io from './editor/io.ts';
import { loadFonts, type FontStatus } from './editor/fonts.ts';
import { CustomCtx, layerPaths, type LayerUrls } from './editor/custom.ts';
import { RefreshCw } from 'lucide-react';
import { Preview } from './editor/Preview.tsx';

const validate = makeValidator(schema);
const count = (n: number, what: string) => n + ' ' + what + (n === 1 ? '' : 's');
const validateLibrary = makeLibraryValidator(libSchema);

/** The component library as loaded: path inside the opened folder; data is empty when the file doesn't exist yet. */
interface LoadedLibrary { path: string; data: Library; errors: string[]; exists: boolean }

export function App() {
  const [state, dispatch] = useReducer(reducer, initial);
  const { skin, source, sel, dirty } = state;
  const [show, setShow] = useState<Show>({ grid: true, labels: true, artwork: true, controls: true, smart: true, rulers: true, hp: false });
  const [artOpacity, setArtOpacityState] = useState(artOpacityPref.get);
  const setArtOpacity = (v: number) => { artOpacityPref.set(v); setArtOpacityState(v); };
  const [assets, setAssets] = useState<Record<string, string | undefined>>({});
  const [artVersion, setArtVersion] = useState(0); // bumped by the reload button: re-reads the artwork from disk
  const [fitKey, setFitKey] = useState(0);
  const [status, setStatus] = useState('');
  const [folderHelp, setFolderHelp] = useState(io.folderHelp);
  const [tab, setTab] = useState<'components' | 'interface'>('components');
  const [ghosts, setGhosts] = useState<Offset[]>([]);
  const [pluginRoot, setPluginRoot] = useState<FileSystemDirectoryHandle | null>(null);
  const [fontStatus, setFontStatus] = useState<Record<string, FontStatus>>({});
  // Copied items. Lives here, not in the editor state, so it survives switching or opening skins. pastes counts
  // pastes per skin, so repeated pastes step along instead of stacking (the source starts at 1: the originals are there).
  const clipboard = useRef<{ clip: Clip; pastes: Map<string, number> } | null>(null);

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
  // The plugin's component library: skin.componentLibrary, else the default place under the plugin root.
  const [library, setLibrary] = useState<LoadedLibrary | null>(null);
  const [libVersion, setLibVersion] = useState(0);
  const [home, setHome] = useState(false);          // the opened folder is the plugin root (has plugin.json)
  const [builder, setBuilder] = useState<{ editing?: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const [about, setAbout] = useState(false);
  const [preview, setPreview] = useState<Window | null>(null);
  // Opened right in the click, as browsers require; the Preview component fills it. Document Picture-in-Picture (Chrome,
  // Edge) stays on top of the editor; elsewhere it's a plain pop-up.
  const openPreview = async () => {
    if (preview && !preview.closed) { preview.focus(); return; }
    const pip = window.documentPictureInPicture;
    const w = pip
      ? await pip.requestWindow({ width: 560, height: 820 }).catch(() => null)
      : window.open('', '_blank', 'popup,width=560,height=820');
    if (!w) { setStatus('The preview window was blocked: allow pop-ups for this page'); return; }
    w.addEventListener('pagehide', () => setPreview(p => (p === w ? null : p)));
    setPreview(w);
  };
  const [alignToFirst, setAlignToFirstState] = useState(alignToFirstPref.get);
  const setAlignToFirst = (v: boolean) => { alignToFirstPref.set(v); setAlignToFirstState(v); };
  const [uiTheme, setUiThemeState] = useState(themePref.get);
  const setUiTheme = (v: UiTheme) => { themePref.set(v); themePref.apply(v); setUiThemeState(v); };
  const libRef = skin?.componentLibrary;
  useEffect(() => {
    if (source?.kind !== 'folder' || !source.dir) { setLibrary(null); setHome(false); return; }
    const dir = source.dir;
    let live = true;
    (async () => {
      const isHome = !!(await io.fileIn(dir, 'plugin.json'));
      const path = libRef ? io.resolveRel(source.name, libRef) : LIBRARY_PATH;
      let lib: LoadedLibrary;
      if (path === null) lib = { path: libRef!, data: emptyLibrary(), errors: ['componentLibrary ' + libRef + ' is outside the opened folder'], exists: false };
      else {
        try {
          const raw = await io.loadLibrary(dir, path);
          if (raw === undefined) lib = { path, data: emptyLibrary(), errors: libRef ? ['componentLibrary: ' + path + ' not found'] : [], exists: false };
          else {
            const errors = validateLibrary(raw).map(e => path + ' ' + e);
            const data = raw as Library;
            lib = { path, data: data && typeof data.components === 'object' ? data : emptyLibrary(), errors, exists: true };
          }
        } catch (e) {
          lib = { path, data: emptyLibrary(), errors: [path + ': ' + (e as Error).message], exists: true };
        }
      }
      if (live) { setHome(isHome); setLibrary(lib); }
    })();
    return () => { live = false; };
  }, [source, libRef, libVersion]);
  const lib = library?.data ?? null;  // Custom component layers: SVG paths relative to the plugin root, like fonts.
  const [layerUrls, setLayerUrls] = useState<LayerUrls>({});
  const layersKey = JSON.stringify(layerPaths(lib));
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
  }, [layersKey, source, pluginRoot, libVersion]);
  // SVGs in the plugin folder, suggested as custom component layers.
  const [svgFiles, setSvgFiles] = useState<string[]>([]);
  useEffect(() => {
    const dir = pluginRoot ?? source?.dir;
    if (!dir) { setSvgFiles([]); return; }
    let live = true;
    io.findSvgs(dir).then(f => { if (live) setSvgFiles(f.sort()); }, () => {});
    return () => { live = false; };
  }, [pluginRoot, source]);
  const custom = useMemo(() => ({
    lib, urls: layerUrls, ref: library && source ? relPath(source.name, library.path) : undefined,
  }), [lib, layerUrls, library, source]);

  const pickPluginRoot = () => run('Plugin folder', async () => {
    const dir = await io.pickPluginRoot();
    setPluginRoot(dir);
    setStatus('Plugin folder: ' + dir.name);
  });
  // Selecting an interface group (from the inspector or a problem) shows the interface tab.
  const groupSelected = sel.some(s => s.kind === 'group');
  useEffect(() => { if (groupSelected) setTab('interface'); }, [groupSelected]);

  // Warnings about the artwork SVG itself (things Rack draws differently from the browser).
  const artUrl = skin ? assets[skin.artwork.src] : undefined;
  const [artText, setArtText] = useState<string | null>(null);
  useEffect(() => {
    if (!artUrl) { setArtText(null); return; }
    let live = true;
    fetch(artUrl).then(r => r.text()).then(t => { if (live) setArtText(t); }, () => { if (live) setArtText(null); });
    return () => { live = false; };
  }, [artUrl]);
  const artWarnings = useMemo(() => (artText ? checkArtwork(artText) : []), [artText]);

  // ---- The plugin's scripts (tools/core/*.mjs in the opened plugin root): check_panel and strip_svg_images on the
  // artwork, gen_skin on Save. Only when the opened folder is the plugin root, since that's where they live.
  const readRoot = useCallback(async (p: string) => {
    const f = home && source?.dir ? await io.fileIn(source.dir, p) : undefined;
    return f ? f.text() : null;
  }, [home, source]);
  const [panelTools, setPanelTools] = useState<tools.PanelTools | null>(null);
  useEffect(() => {
    if (!home) { setPanelTools(null); return; }
    let live = true;
    // Reloaded with the artwork (the reload button), so edits to the plugin's tools are picked up too.
    tools.loadPanelTools(readRoot).then(t => { if (live) setPanelTools(t ?? null); },
      e => { if (live) { setPanelTools(null); setStatus('check_panel: ' + (e as Error).message); } });
    return () => { live = false; };
  }, [home, readRoot, artVersion]);

  const deferred = useDeferredValue(skin);
  const result = useMemo(() => {
    if (!deferred) return null;
    const libOk = library && !library.errors.length;
    const r = validate(deferred, null, libOk ? library.data : null);
    const out = artWarnings.length ? { ...r, warnings: [...r.warnings, ...artWarnings] } : r;
    return library?.errors.length ? { ...out, errors: [...out.errors, ...library.errors] } : out;
  }, [deferred, library, artWarnings]);

  // Resolve artwork and display previews against wherever the skin came from.
  const refs = useMemo(() => (skin ? [skin.artwork.src, ...skin.widgets.flatMap(w => (w.preview ? [w.preview] : []))] : []), [skin]);
  const refsKey = refs.join('|');
  useEffect(() => {
    if (!source) return;
    let live = true;
    const made: string[] = [];
    Promise.all(refs.map(async r => {
      const u = await io.assetUrl(source, r);
      // Blob URLs are fresh on every read; the example's are plain URLs, so bust the browser cache on a reload.
      return [r, artVersion && u && !u.startsWith('blob:') ? u + (u.includes('?') ? '&' : '?') + 'v=' + artVersion : u] as const;
    })).then(pairs => {
      pairs.forEach(([, u]) => u?.startsWith('blob:') && made.push(u));
      if (live) setAssets(Object.fromEntries(pairs));
    });
    return () => { live = false; made.forEach(u => URL.revokeObjectURL(u)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, refsKey, artVersion]);

  useEffect(() => { setFitKey(k => k + 1); }, [state.loadCount]);

  const run = useCallback(async (what: string, fn: () => Promise<void>) => {
    try { await fn(); } catch (e) {
      if ((e as Error).name !== 'AbortError') setStatus(what + ' failed: ' + (e as Error).message);
    }
  }, []);

  // check_panel's findings on the artwork, with strip_svg_images and check_panel --fix as one-click fixes.
  const artPath = skin && source?.dir ? io.resolveRel(source.name, skin.artwork.src) : null;
  const fixArtwork = useCallback((what: string, next: string) => run(what, async () => {
    if (!source?.dir || !artPath) return;
    await io.writeIn(source.dir, artPath, next);
    setArtVersion(v => v + 1);
    setStatus(what + ': rewrote ' + artPath);
  }), [source, artPath, run]);
  const panelProblems = useMemo((): ExtraProblem[] => {
    if (!panelTools || !artText || !artPath) return [];
    const rows: ExtraProblem[] = panelTools.lintPanel(artText).map(([level, m]) => ({ level: level === 'error' ? 'error' : 'warning', m: artPath + ': ' + m }));
    // Each fix goes on the problem it fixes, or on a row of its own if the plugin's wording ever changes.
    const attach = (match: RegExp, fix: NonNullable<ExtraProblem['fix']>, m: string) => {
      const row = rows.find(r => match.test(r.m) && !r.fix);
      if (row) row.fix = fix; else rows.unshift({ level: 'error', m: artPath + ': ' + m, fix });
    };
    const fixed = panelTools.fixRoot(artText);
    if (fixed) attach(/width\/height/, {
      label: 'Fix size', title: 'check_panel --fix: width/height in mm and a matching mm viewBox', run: () => fixArtwork('Fix size', fixed),
    }, 'the root <svg> size can be restored to mm');
    const stripped = panelTools.stripImages(artText);
    if (stripped.ids.length) attach(/embedded image/, {
      label: 'Remove images',
      title: 'strip_svg_images: remove ' + stripped.ids.join(', ') + (stripped.dangling.length ? ' (a <use> still points at ' + stripped.dangling.join(', ') + ')' : ''),
      run: () => fixArtwork('Remove images', stripped.text),
    }, 'contains ' + count(stripped.ids.length, 'embedded image'));
    return rows;
  }, [panelTools, artText, artPath, fixArtwork]);

  // gen_skin's findings from the last save; cleared when another skin loads.
  const [genReport, setGenReport] = useState<{ errors: string[]; warnings: string[] } | null>(null);
  useEffect(() => { setGenReport(null); }, [state.loadCount]);
  const extraProblems = useMemo((): ExtraProblem[] => [
    ...(genReport?.errors ?? []).map(m => ({ level: 'error' as const, m: 'gen_skin (last save): ' + m })),
    ...(genReport?.warnings ?? []).map(m => ({ level: 'warning' as const, m: 'gen_skin (last save): ' + m })),
    ...panelProblems,
  ], [genReport, panelProblems]);
  /** Runs the plugin's gen_skin on the saved skin and writes what changed. Returns a line for the status bar. */
  const regenerate = useCallback(async (dir: FileSystemDirectoryHandle, skinPath: string): Promise<string> => {
    try {
      const r = await tools.genSkin(readRoot, skinPath);
      if (!r) { setGenReport(null); return 'no ' + tools.GEN_SKIN + ' in the plugin, so gen_skin did not run'; }
      setGenReport({ errors: r.errors, warnings: tools.freshGenWarnings(r.warnings) });
      if (r.errors.length) return 'gen_skin: ' + count(r.errors.length, 'error') + ', nothing written (see Problems)';
      const changed = r.outputs.filter(o => o.text !== o.current);
      for (const o of changed) await io.writeIn(dir, o.path, o.text);
      return changed.length ? 'gen_skin wrote ' + changed.map(o => o.path).join(', ') : 'gen_skin: the C++ was already up to date';
    } catch (e) {
      return 'gen_skin failed: ' + (e as Error).message;
    }
  }, [readRoot]);

  // ---- Component library edits (the builder writes straight to disk: SVGs, then the library file).
  const saveControl: BuilderProps['onSave'] = async r => {
    if (!skin || !source?.dir || !library || !home) throw new Error("Open the plugin's root folder (the one with plugin.json) first.");
    const dir = source.dir;
    const renamed = !!r.prev && r.prev !== r.name;
    if (renamed) {
      const others = await io.skinsUsing(dir, (source.siblings ?? []).filter(n => n !== source.name), r.prev!);
      if (others.length) throw new Error(r.prev + ' is used by ' + others.join(', ') + ': renaming it would break those skins. Keep the name, or change their widgets first.');
    }
    const own = new Set(r.prev && library.data.components[r.prev] ? filesOf(library.data.components[r.prev]) : []);
    const clobber: string[] = [];
    for (const f of r.files) if (!own.has(f.path) && await io.fileIn(dir, f.path)) clobber.push(f.path);
    if (clobber.length && !confirm('These files exist already. Overwrite them?\n\n' + clobber.join('\n'))) throw new Error('Not saved. Pick another class name to write new files.');
    for (const f of r.files) await io.writeIn(dir, f.path, f.text);
    let next = renamed ? renameInLibrary(library.data, r.prev!, r.name) : library.data;
    next = { ...next, components: { ...next.components, [r.name]: r.comp } };
    await io.writeIn(dir, library.path, io.serializeLibrary(next));
    setLibrary({ ...library, data: next, exists: true });
    setLibVersion(v => v + 1);
    if (renamed) dispatch({ type: 'edit', fn: d => renameComponent(d, r.prev!, r.name) });
    setBuilder(null);
    setStatus((r.prev ? 'Saved ' : 'Created ') + r.name + ' (' + r.files.length + ' SVG file' + (r.files.length === 1 ? '' : 's') + ' written, ' + library.path + ' updated). Save the skin to regenerate its C++.');
  };
  const removeControl = (name: string) => run('Remove', async () => {
    if (!source?.dir || !library) return;
    const others = await io.skinsUsing(source.dir, (source.siblings ?? []).filter(n => n !== source.name), name);
    if (others.length) { setStatus(name + ' is still used by ' + others.join(', ')); return; }
    if (!confirm('Remove ' + name + ' from ' + library.path + '? Its SVG files stay where they are.')) return;
    const components = { ...library.data.components };
    delete components[name];
    const next = { ...library.data, components };
    await io.writeIn(source.dir, library.path, io.serializeLibrary(next));
    setLibrary({ ...library, data: next });
    setStatus('Removed ' + name + ' from ' + library.path);
  });
  const readPlugin = useCallback(async (p: string) => {
    if (!source) return null;
    const b = await io.pluginFile(source, pluginRoot, p);
    return b ? new TextDecoder().decode(b) : null;
  }, [source, pluginRoot]);
  const canBuild = home && !!library;

  const skinKey = (source?.name ?? '') + '|' + (skin?.module.slug ?? '');

  const confirmDiscard = () => !dirty || confirm('Discard unsaved changes?');

  const loadExample = () => run('Load example', async () => {
    if (!confirmDiscard()) return;
    const { skin, source } = await io.loadExample();
    dispatch({ type: 'load', skin, source });
    setStatus('Loaded the Racker example. Saving it asks where to write.');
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
    const saved = (next.file ? 'Saved ' : 'Downloaded ') + next.name + (result?.errors.length ? ' (with ' + result.errors.length + ' validation errors)' : '');
    if (!next.dir || !home) { setStatus(saved); return; }
    setStatus(saved + '. Running gen_skin…');
    setStatus(saved + '; ' + await regenerate(next.dir, next.name));
  }), [skin, source, result, run, home, regenerate]);

  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; }, [save]);
  const moduleName = skin?.module.name;
  useEffect(() => { document.title = (dirty ? '• ' : '') + (moduleName ? moduleName + ' - ' : '') + 'Rackwright'; }, [dirty, moduleName]);

  useEffect(() => { void loadExample(); /* start on the example */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Commands on the canvas selection, shared by the keyboard and the right-click menu.
  const cs = onCanvas(sel);
  const duplicate = () => {
    if (!skin || !cs.length) return;
    const o = duplicateOffset(skin, cs, lib);
    const made = replicate(structuredClone(skin), cs, [o]);
    const fresh = newEntriesPref.get();
    dispatch({ type: 'edit', fn: d => { replicate(d, cs, [o], false, fresh); }, sel: made });
  };
  const copy = () => {
    const clip = skin && cs.length ? copyItems(skin, cs, duplicateOffset(skin, cs, lib)) : null;
    if (!clip) return;
    clipboard.current = { clip, pastes: new Map([[skinKey, 1]]) };
    setStatus('Copied ' + count(clip.widgets.length, 'widget') + (clip.labels.length ? ' and ' + count(clip.labels.length, 'label') : ''));
  };
  const paste = () => {
    if (!skin || !clipboard.current) return;
    const { clip, pastes } = clipboard.current, n = pastes.get(skinKey) ?? 0;
    pastes.set(skinKey, n + 1);
    const dx = clip.step.dx * n, dy = clip.step.dy * n, panelW = skin.module.hp * HP_MM;
    const libClasses = new Set(Object.keys(lib?.components ?? {}));
    const into = (d: typeof skin) => {
      const r = pasteClip(d, clip, dx, dy, panelW);
      if (custom.ref && !d.componentLibrary && clip.widgets.some(w => libClasses.has(w.widget))) d.componentLibrary = custom.ref;
      return r;
    };
    const { sel: made, added } = into(structuredClone(skin));
    dispatch({ type: 'edit', fn: d => { into(d); }, sel: made });
    setStatus('Pasted ' + count(made.length, 'item') + (added.length ? '; new entries: ' + added.slice(0, 6).join(', ') + (added.length > 6 ? ', …' : '') : ''));
  };
  const group = (un: boolean) => dispatch({ type: 'edit', fn: d => (un ? ungroupSelection(d, cs) : groupSelection(d, cs)) });
  const remove = () => dispatch({ type: 'edit', fn: d => removeSelected(d, cs), sel: [] });
  const controls = cs.filter(s => s.kind === 'widget').map(s => s.i);
  const closeSwap = useCallback(() => setSwapping(false), []);
  const swap = (def: ComponentDef) => {
    setSwapping(false);
    if (!skin) return;
    const into = (d: typeof skin) => swapClass(d, controls, def, lib, custom.ref);
    const notes = into(structuredClone(skin));
    dispatch({ type: 'edit', fn: d => { into(d); } });
    setStatus(['Swapped to ' + def.cls, ...notes].join('; '));
  };
  const selectAll = () => skin && dispatch({ type: 'select', sel: skin.widgets.map((_, i) => ({ kind: 'widget' as const, i })) });

  // ---- The canvas's right-click menu.
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const menuItems = (): MenuEntry[] => {
    if (!skin || !menu) return [];
    const g = skin.editor?.grid ?? 0.5, snapped = (v: number) => round3((skin.editor?.snap ?? true) ? Math.round(v / g) * g : v);
    const at = { x: snapped(menu.at.x), y: snapped(menu.at.y) }, panel = { w: skin.module.hp * HP_MM, h: PANEL_H };
    const pasteItem: MenuEntry = { label: 'Paste', keys: keys('V'), disabled: !clipboard.current, run: paste };
    if (!cs.length) {
      const onPanel = at.x >= 0 && at.x <= panel.w && at.y >= 0 && at.y <= panel.h;
      const guide = (axis: 'x' | 'y') => dispatch({ type: 'edit', fn: d => { const gs = guidesOf(d); d.editor = { ...d.editor, guides: { ...gs, [axis]: placeGuide(gs[axis], null, at[axis]) } }; } });
      return [
        pasteItem,
        { label: 'Select all controls', keys: keys('A'), disabled: !skin.widgets.length, run: selectAll },
        'sep',
        { label: 'Add label here', disabled: !onPanel, run: () => { focusLabelText.pending = true; dispatch({ type: 'edit', fn: d => { addLabel(d, at.x, at.y); }, sel: [{ kind: 'label', i: skin.labels?.length ?? 0 }] }); } },
        { label: 'Add vertical guide here (x ' + at.x + ')', disabled: !onPanel || !show.rulers, run: () => guide('x') },
        { label: 'Add horizontal guide here (y ' + at.y + ')', disabled: !onPanel || !show.rulers, run: () => guide('y') },
        'sep',
        { label: 'Fit panel in view', run: () => setFitKey(k => k + 1) },
      ];
    }
    const us = units(skin, cs), grouped = cs.some(s => groupIndexOf(skin, s) >= 0);
    const oneGroup = us.length === 1 && grouped;
    // Labels go above the selected controls, each tied to its control. Displays name themselves, so they get none.
    const labelled = cs.filter(s => s.kind === 'widget' && skin.widgets[s.i].type !== 'display').map(s => s.i);
    const addLabels = () => {
      const first = skin.labels?.length ?? 0;
      focusLabelText.pending = labelled.length === 1;
      dispatch({
        type: 'edit',
        fn: d => { for (const i of labelled) { const w = d.widgets[i], r = (w.type === 'light' ? 1 : footprint(lib, w.widget) ?? 6) / 2; addLabel(d, w.x, w.y - r - 2.5, w.id, w); } },
        sel: labelled.map((_, k) => ({ kind: 'label' as const, i: first + k })),
      });
    };
    // The interface entry of a lone control, to show in the Interface list.
    const one = cs.length === 1 && cs[0].kind === 'widget' ? widgetEntries(skin.widgets[cs[0].i])[0] : undefined;
    const entryAt = one ? skin.interface[KINDS[one.t]].findIndex(e => e.id === one.id) : -1;
    const align = (e: Edge) => dispatch({ type: 'edit', fn: d => alignUnits(d, cs, e, panel, lib, measureLabel, alignToFirst) });
    const distribute = (axis: 'x' | 'y') => dispatch({ type: 'edit', fn: d => distributeUnits(d, cs, axis, lib, measureLabel) });
    return [
      { label: 'Duplicate', keys: keys('D'), run: duplicate },
      { label: 'Copy', keys: keys('C'), run: copy },
      pasteItem,
      { label: 'Delete', keys: '⌫', run: remove },
      'sep',
      { label: 'Group', keys: keys('G'), disabled: cs.length < 2 || oneGroup, run: () => group(false) },
      { label: 'Ungroup', keys: keys('G', true), disabled: !grouped, run: () => group(true) },
      'sep',
      { label: labelled.length > 1 ? 'Add labels (' + labelled.length + ')' : 'Add label', disabled: !labelled.length, run: addLabels },
      { label: controls.length > 1 ? 'Swap class (' + controls.length + ')…' : 'Swap class…', disabled: !swapChoices(lib, controls.map(i => skin.widgets[i])).length, run: () => setSwapping(true) },
      { label: 'Show in Interface', disabled: entryAt < 0, run: () => one && dispatch({ type: 'select', sel: [{ kind: 'group', t: one.t, i: entryAt }] }) },
      'sep',
      { icons: [
        ...EDGES.map(({ e, Icon, title }) => ({ title: title + (us.length === 1 ? ' (to the panel)' : ''), icon: <Icon {...ICON} />, run: () => align(e) })),
        { title: 'Distribute horizontally', icon: <AlignHorizontalDistributeCenter {...ICON} />, disabled: us.length < 3, run: () => distribute('x') },
        { title: 'Distribute vertically', icon: <AlignVerticalDistributeCenter {...ICON} />, disabled: us.length < 3, run: () => distribute('y') },
      ] },
    ];
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const mod = e.ctrlKey || e.metaKey;
      // Save works from inside a field too. Fields commit on blur, so blur first and save once that edit has landed.
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (builder || exporting || swapping || about || menu || e.repeat) return;
        const field = t.closest<HTMLElement>('input, textarea');
        field?.blur();
        setTimeout(() => { void saveRef.current(); field?.focus(); });
        return;
      }
      if (builder || exporting || swapping || about || menu || t.closest('input, textarea, select')) return;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); dispatch({ type: e.shiftKey ? 'redo' : 'undo' }); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); dispatch({ type: 'redo' }); }
      else if (mod && e.key.toLowerCase() === 'd' && skin && cs.length) { e.preventDefault(); duplicate(); }
      else if (mod && e.key.toLowerCase() === 'c' && skin && cs.length && !window.getSelection()?.toString()) { e.preventDefault(); copy(); }
      else if (mod && e.key.toLowerCase() === 'v' && skin && clipboard.current) { e.preventDefault(); paste(); }
      else if (mod && e.key.toLowerCase() === 'g' && cs.length > (e.shiftKey ? 0 : 1)) { e.preventDefault(); group(e.shiftKey); }
      else if (mod && e.key.toLowerCase() === 'a' && skin) { e.preventDefault(); selectAll(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && cs.length) remove();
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, skin, builder, exporting, swapping, about, menu, lib, skinKey, custom]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const toggle = (k: keyof Show) => setShow(s => ({ ...s, [k]: !s[k] }));

  return (
    <div className="app">
      <header className="toolbar">
        <strong>{skin ? skin.module.name : 'Rackwright'}{dirty ? ' •' : ''}</strong>
        {source?.siblings && source.siblings.length > 1 && (
          <select value={source.name} onChange={e => switchSkin(e.target.value)}>
            {source.siblings.map(n => <option key={n}>{n}</option>)}
          </select>
        )}
        {skin && (
          <button className="icon" onClick={() => { setArtVersion(v => v + 1); setStatus('Reloaded the artwork'); }}
            title="Reload the artwork SVG from disk" aria-label="Reload artwork"><RefreshCw size={16} strokeWidth={1.75} /></button>
        )}
        <span className="sep" />
        <button onClick={openFolder} disabled={!io.canUseFolders()} title={io.folderHelp() ?? 'Open a folder containing *.skin.json'}>Open folder…</button>
        <button onClick={loadExample}>Example</button>
        <button onClick={save} disabled={!skin} title="Save (Ctrl+S, Cmd+S on a Mac)">Save</button>
        <button onClick={() => setExporting(true)} disabled={!skin} title="Save a millimetre-accurate SVG of the layout, to line up your panel artwork">Export SVG…</button>
        <button onClick={openPreview} disabled={!skin} title="Open the panel in its own window with working knobs, switches and buttons">Preview</button>
        <span className="sep" />
        <button onClick={() => dispatch({ type: 'undo' })} disabled={!state.past.length}>Undo</button>
        <button onClick={() => dispatch({ type: 'redo' })} disabled={!state.future.length}>Redo</button>
        <span className="sep" />
        <button onClick={() => setFitKey(k => k + 1)}>Fit</button>
        <label className="check"><input type="checkbox" checked={show.artwork} onChange={() => toggle('artwork')} />artwork</label>
        <input type="range" min={0} max={100} step={5} value={Math.round(artOpacity * 100)} disabled={!show.artwork}
          onChange={e => setArtOpacity(Number(e.target.value) / 100)} onPointerUp={e => e.currentTarget.blur()}
          title={'Artwork opacity: ' + Math.round(artOpacity * 100) + '% (in the editor only)'} aria-label="Artwork opacity" />
        <label className="check" title="Untick to draw the controls as outlines, so the artwork under them shows">
          <input type="checkbox" checked={show.controls} onChange={() => toggle('controls')} />controls</label>
        {(['labels', 'grid'] as const).map(k => (
          <label key={k} className="check"><input type="checkbox" checked={show[k]} onChange={() => toggle(k)} />{k}</label>
        ))}
        <label className="check" title="While dragging, snap to other items' centres and edges and to even spacing. Hold Ctrl (Cmd on a Mac) to drag without them.">
          <input type="checkbox" checked={show.smart} onChange={() => toggle('smart')} />smart guides</label>
        <label className="check" title="Rulers in mm, and the guides pulled out of them. Drag from a ruler onto the panel for a guide; drag a guide back to its ruler to remove it.">
          <input type="checkbox" checked={show.rulers} onChange={() => toggle('rulers')} />rulers</label>
        <label className="check" title="A line at every HP, the screws' places, and the strips at the top and bottom to keep clear for them (their depth: Keep clear, in the inspector with nothing selected)">
          <input type="checkbox" checked={show.hp} onChange={() => toggle('hp')} />HP</label>
        <span className="status" title={status}>{status}</span>
        <select value={uiTheme} onChange={e => setUiTheme(e.target.value as UiTheme)} title="Editor theme (components and artwork keep their colours)">
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
        <button onClick={() => setAbout(true)}>About</button>
      </header>
      {folderHelp && (
        <div className="notice" role="status">
          <span>{folderHelp} Until then, Save downloads the skin file.</span>
          <button className="mini" onClick={() => setFolderHelp(null)}>Dismiss</button>
        </div>
      )}
      {skin ? (
        <CustomCtx.Provider value={custom}>
          <aside className="left">
            <div className="tabs">
              {(['components', 'interface'] as const).map(t => (
                <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>
              ))}
            </div>
            {tab === 'components' ? <Palette skin={skin} dispatch={dispatch} onNewControl={canBuild ? () => setBuilder({}) : null} /> : <InterfacePanel skin={skin} sel={sel} dispatch={dispatch} />}
          </aside>
          <main className="stage">
            <Canvas skin={skin} sel={sel} dispatch={dispatch} assets={assets} show={show} artOpacity={artOpacity} fitKey={fitKey} ghosts={ghosts} keyFirst={alignToFirst} onMenu={setMenu} />
            <Problems result={result} extra={extraProblems} skin={skin} dispatch={dispatch} />
          </main>
          <Inspector skin={skin} sel={sel} dispatch={dispatch} onPreview={setGhosts} alignToFirst={alignToFirst} setAlignToFirst={setAlignToFirst} onSwap={() => setSwapping(true)}
            theme={{ fontStatus, pluginRoot: pluginRoot?.name ?? null, pickPluginRoot: io.canUseFolders() ? pickPluginRoot : null }}
            library={{ lib, path: library?.path ?? null, canBuild, openBuilder: name => setBuilder({ editing: name }), remove: removeControl }} />
          {preview && <Preview key={state.loadCount} win={preview} skin={skin} assets={assets} theme={uiTheme} />}
          {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems()} onClose={closeMenu} />}
          {swapping && <SwapDialog widgets={controls.map(i => skin.widgets[i])} onPick={swap} onClose={closeSwap} />}
          {exporting && <ExportDialog skin={skin} assets={assets} onClose={() => setExporting(false)} onDone={m => { setExporting(false); setStatus(m); }} />}
          {builder && library && (
            <Builder lib={library.data} editing={builder.editing} themeColors={skin.theme?.colors ?? {}} svgFiles={svgFiles}
              readPlugin={readPlugin} onSave={saveControl} onCancel={() => setBuilder(null)} />
          )}
        </CustomCtx.Provider>
      ) : <main className="empty">Loading…</main>}
      {about && <AboutDialog onClose={() => setAbout(false)} />}
    </div>
  );
}
