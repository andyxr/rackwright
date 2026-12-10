// The plugin's own scripts, run from the editor. ljomi-systems keeps each script's logic in tools/core/*.mjs: plain
// JavaScript with no Node imports, files passed in and out as text. The editor loads those files from the opened plugin
// folder each time it needs them, so it runs whatever version the plugin has and nothing is copied into this repo.

/** One file the core wants written, with what's on disk now (null: no such file). */
export interface GenOutput { path: string; text: string; current: string | null }
export interface GenResult { errors: string[]; warnings: string[]; outputs: GenOutput[] }
interface GenSkinCore {
  genSkin(skinPath: string, io: { read(p: string): Promise<string | null> }): Promise<GenResult>;
}
/** [level, message] */
export type PanelIssue = ['error' | 'warn', string];
export interface PanelTools {
  lintPanel(text: string): PanelIssue[];
  fixRoot(text: string): string | null;
  stripImages(text: string): { text: string; ids: string[]; dangling: string[] };
}

export const GEN_SKIN = 'tools/core/gen_skin.mjs';
export const CHECK_PANEL = 'tools/core/check_panel.mjs';
export const STRIP_IMAGES = 'tools/core/strip_svg_images.mjs';

type Read = (path: string) => Promise<string | null>;

const IMPORT = /(\b(?:import|export)\b[^'"`;]*?\bfrom\s*|\bimport\s*\(?\s*)(['"])(\.{1,2}\/[^'"]+)\2/g;

/** The module's relative import specifiers ('./x.mjs', '../y.mjs'), rewritten by to(). Other imports are left alone. */
export function rewriteImports(text: string, to: (spec: string) => string): string {
  return text.replace(IMPORT, (_, head: string, q: string, spec: string) => head + q + to(spec) + q);
}

/** path's folder + a relative specifier; null if it climbs out of the root. */
function resolve(from: string, spec: string): string | null {
  const parts = from.split('/').slice(0, -1);
  for (const p of spec.split('/')) {
    if (!p || p === '.') continue;
    if (p === '..') { if (!parts.length) return null; parts.pop(); } else parts.push(p);
  }
  return parts.join('/');
}

/**
 * Imports the module at path (relative to the plugin root) through read, along with the modules it imports relatively,
 * each as a URL from url() (a blob: URL in the browser). Undefined if path doesn't exist; throws if an import it needs
 * is missing.
 */
export async function loadPluginModule<T>(read: Read, path: string,
  url: (code: string) => string = code => URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))): Promise<T | undefined> {
  const made = new Map<string, string>();
  const load = async (p: string, chain: string[]): Promise<string | undefined> => {
    if (made.has(p)) return made.get(p);
    if (chain.includes(p)) throw new Error('circular import: ' + [...chain, p].join(' -> '));
    const text = await read(p);
    if (text == null) return undefined;
    const deps = new Map<string, string>();
    for (const m of text.matchAll(IMPORT)) {
      const dep = resolve(p, m[3]);
      const u = dep === null ? undefined : await load(dep, [...chain, p]);
      if (!u) throw new Error(p + ' imports ' + m[3] + ', which is missing from the plugin folder');
      deps.set(m[3], u);
    }
    const u = url(rewriteImports(text, s => deps.get(s)!));
    made.set(p, u);
    return u;
  };
  try {
    const u = await load(path, []);
    return u ? (await import(/* @vite-ignore */ u)) as T : undefined;
  } finally {
    // Once imported (or failed), the module graph no longer needs its URLs.
    for (const u of made.values()) if (u.startsWith('blob:')) URL.revokeObjectURL(u);
  }
}

/** gen_skin on a skin (its path inside the plugin root). Undefined if the plugin has no tools/core/gen_skin.mjs. */
export async function genSkin(read: Read, skinPath: string): Promise<GenResult | undefined> {
  const core = await loadPluginModule<GenSkinCore>(read, GEN_SKIN);
  return core && core.genSkin(skinPath, { read });
}

/** check_panel's lint and fix, and strip_svg_images. Undefined if the plugin doesn't have both cores. */
export async function loadPanelTools(read: Read): Promise<PanelTools | undefined> {
  const [lint, strip] = await Promise.all([
    loadPluginModule<Pick<PanelTools, 'lintPanel' | 'fixRoot'>>(read, CHECK_PANEL),
    loadPluginModule<Pick<PanelTools, 'stripImages'>>(read, STRIP_IMAGES),
  ]);
  return lint && strip ? { lintPanel: lint.lintPanel, fixRoot: lint.fixRoot, stripImages: strip.stripImages } : undefined;
}

/** gen_skin's warnings the Problems list doesn't already show (the editor's own check reports unplaced entries). */
export const freshGenWarnings = (warnings: string[]) => warnings.filter(w => !w.endsWith('(configured but not placed)'));
