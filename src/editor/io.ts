// Files: the bundled example over HTTP, or a folder on disk via the File System Access API (Chrome/Edge).
import type { Skin } from '../core/types.ts';
import type { Source } from './store.ts';

export const serialize = (skin: Skin) => JSON.stringify(skin, null, 2) + '\n';

export async function loadExample(): Promise<{ skin: Skin; source: Source }> {
  const res = await fetch('/examples/Tracker.skin.json');
  if (!res.ok) throw new Error('example: HTTP ' + res.status);
  return { skin: await res.json(), source: { kind: 'example', name: 'Tracker.skin.json' } };
}

export const canUseFolders = () => 'showDirectoryPicker' in window;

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

export async function save(skin: Skin, source: Source): Promise<Source> {
  let file = source.file;
  if (!file) {
    file = await window.showSaveFilePicker({
      suggestedName: source.name,
      types: [{ description: 'Skin file', accept: { 'application/json': ['.json'] } }],
    });
  }
  const out = await file.createWritable();
  await out.write(serialize(skin));
  await out.close();
  return source.file ? source : { kind: 'folder', name: file.name, file };
}
