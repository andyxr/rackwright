// Files: the bundled example over HTTP, or a folder on disk via the File System Access API (Chrome/Edge).
import type { Skin } from '../core/types.ts';
import type { Library } from '../core/library.ts';
import type { Source } from './store.ts';

export const serialize = (skin: Skin) => JSON.stringify(skin, null, 2) + '\n';

export async function loadExample(): Promise<{ skin: Skin; source: Source }> {
  const res = await fetch('/examples/Racker.skin.json');
  if (!res.ok) throw new Error('example: HTTP ' + res.status);
  return { skin: await res.json(), source: { kind: 'example', name: 'Racker.skin.json' } };
}

export const canUseFolders = () => 'showDirectoryPicker' in window;

/** Why folders can't be opened, and what to do about it; null if they can. */
export function folderHelp(): string | null {
  if (canUseFolders()) return null;
  // The API only exists in secure contexts: https, or http on localhost.
  if (!window.isSecureContext) return 'Opening folders only works at a localhost address: open Rackwright at http://localhost:' + (location.port || '5173') + ' instead.';
  if ('brave' in navigator) return 'Brave turns off opening folders by default. Set brave://flags/#file-system-access-api to Enabled and relaunch Brave, or use Chrome or Edge.';
  return "This browser can't open folders. Use Chrome or Edge.";
}

/** Saves text as an ordinary download, for browsers without the save dialog. */
export function download(text: string, name: string, type: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const SKIP = new Set(['node_modules', 'build', 'dist', 'dep']);

/** *.skin.json under a folder (a plugin root keeps them in design/<module>/), as '/'-separated paths. */
async function findSkins(dir: FileSystemDirectoryHandle, prefix = '', depth = 0, out: string[] = []): Promise<string[]> {
  for await (const h of dir.values()) {
    if (h.kind === 'file' && h.name.endsWith('.skin.json')) out.push(prefix + h.name);
    else if (h.kind === 'directory' && depth < 4 && !SKIP.has(h.name) && !h.name.startsWith('.'))
      await findSkins(h as FileSystemDirectoryHandle, prefix + h.name + '/', depth + 1, out);
  }
  return out;
}

/** *.svg files under a folder (for custom component layer suggestions), '/'-separated, at most 500. */
export async function findSvgs(dir: FileSystemDirectoryHandle, prefix = '', depth = 0, out: string[] = []): Promise<string[]> {
  for await (const h of dir.values()) {
    if (out.length >= 500) break;
    if (h.kind === 'file' && h.name.toLowerCase().endsWith('.svg')) out.push(prefix + h.name);
    else if (h.kind === 'directory' && depth < 4 && !SKIP.has(h.name) && !h.name.startsWith('.'))
      await findSvgs(h as FileSystemDirectoryHandle, prefix + h.name + '/', depth + 1, out);
  }
  return out;
}

/** Opens a folder: the plugin root (recommended: fonts and ../ artwork paths resolve inside it) or any folder of skins. */
export async function pickFolder(): Promise<{ dir: FileSystemDirectoryHandle; names: string[] }> {
  const dir = await window.showDirectoryPicker({ id: 'skins', mode: 'readwrite' });
  return { dir, names: (await findSkins(dir)).sort() };
}

/** Resolves rel against the folder of the file at base (both '/'-separated, inside the root); null if it leaves the root. */
export function resolveRel(base: string, rel: string): string | null {
  const parts = base.split('/').slice(0, -1);
  for (const p of rel.split(/[\\/]/)) {
    if (!p || p === '.') continue;
    if (p === '..') { if (!parts.length) return null; parts.pop(); } else parts.push(p);
  }
  return parts.join('/');
}

async function fileHandleAt(dir: FileSystemDirectoryHandle, path: string): Promise<FileSystemFileHandle> {
  const parts = path.split('/');
  let d = dir;
  for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
  return d.getFileHandle(parts[parts.length - 1]);
}

/** name: the skin's path inside dir, e.g. design/tracker/Tracker.skin.json. */
export async function loadFromFolder(dir: FileSystemDirectoryHandle, name: string, siblings: string[]) {
  const file = await fileHandleAt(dir, name);
  const skin = JSON.parse(await (await file.getFile()).text()) as Skin;
  return { skin, source: { kind: 'folder', name, dir, file, siblings } as Source };
}

/** A file under a picked folder, by relative path; undefined if missing or outside it. */
export async function fileIn(dir: FileSystemDirectoryHandle, rel: string): Promise<File | undefined> {
  const parts = rel.split(/[\\/]/).filter(p => p && p !== '.');
  if (!parts.length || parts.includes('..')) return undefined; // can't climb above the picked folder
  try {
    let d = dir;
    for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
    return await (await d.getFileHandle(parts[parts.length - 1])).getFile();
  } catch {
    return undefined;
  }
}

// URL for a file referenced from the skin (artwork, display previews), relative to the skin file.
export async function assetUrl(source: Source, rel: string): Promise<string | undefined> {
  if (source.kind === 'example') return new URL(rel, location.origin + '/examples/').href;
  if (!source.dir) return undefined;
  const at = resolveRel(source.name, rel);
  const f = at === null ? undefined : await fileIn(source.dir, at);
  return f && URL.createObjectURL(f);
}

/** Writes a text file under dir (creating folders), asking for write access if needed. */
export async function writeIn(dir: FileSystemDirectoryHandle, rel: string, text: string): Promise<void> {
  const parts = rel.split('/').filter(p => p && p !== '.');
  if (!parts.length || parts.includes('..')) throw new Error(rel + ': outside the opened folder');
  const h = dir as FileSystemDirectoryHandle & { requestPermission?: (o: { mode: string }) => Promise<string> };
  if (h.requestPermission && (await h.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('no write access to ' + dir.name);
  let d = dir;
  for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
  const out = await (await d.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
  await out.write(text);
  await out.close();
}

export const serializeLibrary = (lib: Library) => JSON.stringify(lib, null, 2) + '\n';

/** The component library at rel inside dir: undefined if there's no such file; throws if it isn't JSON. */
export async function loadLibrary(dir: FileSystemDirectoryHandle, rel: string): Promise<unknown> {
  const f = await fileIn(dir, rel);
  return f ? JSON.parse(await f.text()) : undefined;
}

/** Which of the given skin files (paths inside dir) place a widget of class cls. */
export async function skinsUsing(dir: FileSystemDirectoryHandle, names: string[], cls: string): Promise<string[]> {
  const out: string[] = [];
  for (const n of names) {
    const f = await fileIn(dir, n);
    if (!f) continue;
    try {
      const s = JSON.parse(await f.text()) as Skin;
      if (s.widgets?.some(w => w.widget === cls)) out.push(n);
    } catch { /* not a skin we can read: skip */ }
  }
  return out;
}

export async function pickPluginRoot(): Promise<FileSystemDirectoryHandle> {
  return window.showDirectoryPicker({ id: 'plugin-root', mode: 'read' });
}

/**
 * A file relative to the plugin root (theme fonts, custom component SVGs). Tries the picked plugin folder, then the skin's own folder (a skin
 * kept at the plugin root), then the dev server's /plugin/ route (PLUGIN_DIR, see vite.config.ts).
 */
export async function pluginFile(source: Source, root: FileSystemDirectoryHandle | null, rel: string): Promise<ArrayBuffer | undefined> {
  for (const dir of [root, source.dir]) {
    if (!dir) continue;
    const f = await fileIn(dir, rel);
    if (f) return f.arrayBuffer();
  }
  try {
    const res = await fetch('/plugin/' + rel.split(/[\\/]/).map(encodeURIComponent).join('/'));
    if (res.ok && !(res.headers.get('content-type') ?? '').includes('text/html')) return res.arrayBuffer();
  } catch { /* no dev route */ }
  return undefined;
}

/** Writes the skin to its file, asking for one if it has none. Without a save dialog it's downloaded, and the source stays without a file. */
export async function save(skin: Skin, source: Source): Promise<Source> {
  let file = source.file;
  if (!file) {
    if (!('showSaveFilePicker' in window)) {
      download(serialize(skin), source.name, 'application/json');
      return source;
    }
    file = await window.showSaveFilePicker({
      suggestedName: source.name,
      types: [{ description: 'Skin file', accept: { 'application/json': ['.json'] } }],
    });
  }
  const out = await file.createWritable();
  await out.write(serialize(skin));
  await out.close();
  // A saved example stays an example: a file handle can't reach its folder, so its artwork still comes from /examples/.
  return source.file ? source : { ...source, name: file.name, file };
}
