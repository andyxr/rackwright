// Editor state: the skin being edited, undo history and selection. Edits clone, mutate, replace.
import type { Kind, Skin } from '../core/types.ts';
import { KINDS } from '../core/check.ts';

/** Something on the panel. */
export type CanvasSel = { kind: 'widget' | 'label'; i: number };
/** An interface group: interface[KINDS[t]][i]. */
export type GroupSel = { kind: 'group'; t: Kind; i: number };
export type SelItem = CanvasSel | GroupSel;
/** Duplicate / array: copies get new interface entries (true) or extend the original's (false). Remembered. */
export const newEntriesPref = {
  get(): boolean { try { return localStorage.getItem('rse.newEntries') !== '0'; } catch { return true; } },
  set(v: boolean) { try { localStorage.setItem('rse.newEntries', v ? '1' : '0'); } catch { /* private mode */ } },
};

/** Arrange: align to the first selected item (true) or to the whole selection (false). Remembered. */
export const alignToFirstPref = {
  get(): boolean { try { return localStorage.getItem('rse.alignToFirst') === '1'; } catch { return false; } },
  set(v: boolean) { try { localStorage.setItem('rse.alignToFirst', v ? '1' : '0'); } catch { /* private mode */ } },
};

/** The problems panel under the canvas is folded down to its summary line. Remembered. */
export const problemsCollapsedPref = {
  get(): boolean { try { return localStorage.getItem('rse.problemsCollapsed') === '1'; } catch { return false; } },
  set(v: boolean) { try { localStorage.setItem('rse.problemsCollapsed', v ? '1' : '0'); } catch { /* private mode */ } },
};

/** UI theme: Platinum light or dark. Applied as data-theme on <html>; VCV components keep their own colours. Remembered. */
export type UiTheme = 'light' | 'dark';
export const themePref = {
  get(): UiTheme { try { return localStorage.getItem('rse.theme') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; } },
  set(v: UiTheme) { try { localStorage.setItem('rse.theme', v); } catch { /* private mode */ } },
  apply(v: UiTheme) { document.documentElement.dataset.theme = v; },
};

/** How opaque the canvas draws the panel artwork, 0 to 1. Remembered. */
export const artOpacityPref = {
  get(): number { try { const v = Number(localStorage.getItem('rse.artOpacity') ?? 1); return v >= 0 && v <= 1 ? v : 1; } catch { return 1; } },
  set(v: number) { try { localStorage.setItem('rse.artOpacity', String(v)); } catch { /* private mode */ } },
};

/** Set when the UI adds a label, so the inspector focuses its text field once. */
export const focusLabelText = { pending: false };
export const onCanvas = (sel: SelItem[]) => sel.filter((s): s is CanvasSel => s.kind !== 'group');

export interface Source {
  kind: 'example' | 'folder';
  name: string;                          // skin file: its path inside dir ('/'-separated), or a bare name
  dir?: FileSystemDirectoryHandle;       // the opened folder, ideally the plugin root (artwork and fonts resolve in it)
  file?: FileSystemFileHandle;
  siblings?: string[];                   // every *.skin.json found under dir
}

export interface State {
  skin: Skin | null;
  source: Source | null;
  past: Skin[];
  future: Skin[];
  sel: SelItem[];
  dirty: boolean;
  loadCount: number;                     // bumps on load, so the canvas re-fits
}

export type Action =
  | { type: 'load'; skin: Skin; source: Source }
  | { type: 'edit'; fn: (draft: Skin) => void; history?: boolean; sel?: SelItem[] }
  | { type: 'checkpoint' }
  | { type: 'dropCheckpoint' }
  | { type: 'select'; sel: SelItem[] }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'saved'; source: Source };

const LIMIT = 200;

export const initial: State = { skin: null, source: null, past: [], future: [], sel: [], dirty: false, loadCount: 0 };

function validSel(sel: SelItem[], skin: Skin): SelItem[] {
  return sel.filter(s => {
    if (s.kind === 'group') return s.i < skin.interface[KINDS[s.t]].length;
    return s.i < (s.kind === 'widget' ? skin.widgets.length : (skin.labels?.length ?? 0));
  });
}

export function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'load':
      return { ...initial, skin: a.skin, source: a.source, loadCount: s.loadCount + 1 };
    case 'edit': {
      if (!s.skin) return s;
      const draft = structuredClone(s.skin);
      a.fn(draft);
      const keep = a.history === false;
      return {
        ...s, skin: draft, dirty: true,
        past: keep ? s.past : [...s.past, s.skin].slice(-LIMIT),
        future: keep ? s.future : [],
        sel: validSel(a.sel ?? s.sel, draft),
      };
    }
    case 'checkpoint':
      return s.skin ? { ...s, past: [...s.past, s.skin].slice(-LIMIT), future: [] } : s;
    case 'dropCheckpoint':
      return { ...s, past: s.past.slice(0, -1) };
    case 'select':
      return { ...s, sel: a.sel };
    case 'undo': {
      const prev = s.past.at(-1);
      if (!prev || !s.skin) return s;
      return { ...s, skin: prev, past: s.past.slice(0, -1), future: [s.skin, ...s.future], dirty: true, sel: validSel(s.sel, prev) };
    }
    case 'redo': {
      const next = s.future[0];
      if (!next || !s.skin) return s;
      return { ...s, skin: next, past: [...s.past, s.skin], future: s.future.slice(1), dirty: true, sel: validSel(s.sel, next) };
    }
    case 'saved':
      return { ...s, source: a.source, dirty: false };
  }
}
