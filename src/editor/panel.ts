// Where a Rack panel's fixed furniture goes, in mm: HP columns, the screws and the strips kept clear for them.
import { HP_MM, PANEL_H } from '../core/check.ts';

/** A screw takes up one HP square. */
export const SCREW_MM = HP_MM;
/** Kept clear at the top and bottom unless the skin says otherwise (editor.keepClear): the row the screws sit in. */
export const KEEP_CLEAR_MM = HP_MM;

/** The skin's keep-clear depth in mm (0: none). */
export function keepClearOf(skin: { editor?: { [k: string]: unknown } }): number {
  const v = skin.editor?.keepClear;
  return typeof v === 'number' && v >= 0 && v < PANEL_H / 2 ? v : KEEP_CLEAR_MM;
}

/**
 * Screw centres, as Rack's plugin template places them: in the second HP column from each side, at the top and the
 * bottom. Panels under 6 HP get two, top left and bottom right (ljomi-systems' brand::addScrews does the same);
 * under 3 HP there is no second column, so they go in the middle.
 */
export function screwHoles(hp: number): { x: number; y: number }[] {
  const w = hp * HP_MM, r = SCREW_MM / 2, top = r, bottom = PANEL_H - r;
  const left = hp < 3 ? w / 2 : 1.5 * HP_MM, right = hp < 3 ? w / 2 : Math.round((w - 1.5 * HP_MM) * 1000) / 1000;
  if (hp < 6) return [{ x: left, y: top }, { x: right, y: bottom }];
  return [{ x: left, y: top }, { x: right, y: top }, { x: left, y: bottom }, { x: right, y: bottom }];
}
