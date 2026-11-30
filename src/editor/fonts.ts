// Theme fonts as real FontFaces, so labels render in the module's own type.
export type FontStatus = 'loading' | 'loaded' | 'missing' | 'invalid';

export const familyOf = (key: string) => 'skinfont-' + key.replace(/[^A-Za-z0-9_-]/g, '_');
export const fontCss = (key?: string) => (key ? '"' + familyOf(key) + '", var(--font-text)' : 'var(--font-text)');

let added: FontFace[] = [];

export async function loadFonts(
  fonts: Record<string, string>,
  read: (path: string) => Promise<ArrayBuffer | undefined>,
): Promise<Record<string, FontStatus>> {
  for (const f of added) document.fonts.delete(f);
  added = [];
  const out: Record<string, FontStatus> = {};
  await Promise.all(Object.entries(fonts).map(async ([key, path]) => {
    const buf = await read(path);
    if (!buf) { out[key] = 'missing'; return; }
    try {
      const face = await new FontFace(familyOf(key), buf).load();
      document.fonts.add(face);
      added.push(face);
      out[key] = 'loaded';
    } catch {
      out[key] = 'invalid';
    }
  }));
  return out;
}
