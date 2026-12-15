// Theme fonts as real FontFaces, so labels render in the module's own type.
export type FontStatus = 'loading' | 'loaded' | 'missing' | 'invalid';

export const familyOf = (key: string) => 'skinfont-' + key.replace(/[^A-Za-z0-9_-]/g, '_');
export const fontCss = (key?: string) => (key ? '"' + familyOf(key) + '", var(--font-text)' : 'var(--font-text)');

let added: FontFace[] = [];
// Each document has its own FontFaceSet, so the preview window builds its own faces from these buffers.
let files: { family: string; buf: ArrayBuffer }[] = [];
const listeners = new Set<() => void>();
export const loadedFonts = () => files;
export const onFontsLoaded = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export async function loadFonts(
  fonts: Record<string, string>,
  read: (path: string) => Promise<ArrayBuffer | undefined>,
): Promise<Record<string, FontStatus>> {
  for (const f of added) document.fonts.delete(f);
  added = [];
  const loaded: typeof files = [];
  const out: Record<string, FontStatus> = {};
  await Promise.all(Object.entries(fonts).map(async ([key, path]) => {
    const buf = await read(path);
    if (!buf) { out[key] = 'missing'; return; }
    try {
      const face = await new FontFace(familyOf(key), buf).load();
      document.fonts.add(face);
      added.push(face);
      loaded.push({ family: familyOf(key), buf });
      out[key] = 'loaded';
    } catch {
      out[key] = 'invalid';
    }
  }));
  files = loaded;
  listeners.forEach(l => l());
  return out;
}
