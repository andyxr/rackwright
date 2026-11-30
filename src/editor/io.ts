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

export async function pickFolder(): Promise<{ dir: FileSystemDirectoryHandle; names: string[] }> {
  const dir = await window.showDirectoryPicker({ id: 'skins', mode: 'readwrite' });
  const names: string[] = [];
  for await (const h of dir.values()) if (h.kind === 'file' && h.name.endsWith('.skin.json')) names.push(h.name);
  names.sort();
  return { dir, names };
}

export async function loadFromFolder(dir: FileSystemDirectoryHandle, name: string, siblings: string[]) {
  const file = await dir.getFileHandle(name);
  const skin = JSON.parse(await (await file.getFile()).text()) as Skin;
  return { skin, source: { kind: 'folder', name, dir, file, siblings } as Source };
}

// URL for a file referenced from the skin (artwork, display previews), relative to the skin file.
export async function assetUrl(source: Source, rel: string): Promise<string | undefined> {
  if (source.kind === 'example') return new URL(rel, location.origin + '/examples/').href;
  if (!source.dir) return undefined;
  const parts = rel.split(/[\\/]/).filter(p => p && p !== '.');
  if (parts.includes('..')) return undefined; // can't climb above the opened folder
  try {
    let d = source.dir;
    for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
    const f = await (await d.getFileHandle(parts[parts.length - 1])).getFile();
    return URL.createObjectURL(f);
  } catch {
    return undefined;
  }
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
