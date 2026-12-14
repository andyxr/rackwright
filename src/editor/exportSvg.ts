// Exports the panel layout as a millimetre SVG (viewBox in mm, like the panel artwork should be), so it can be laid
// over the artwork in an SVG editor: the controls drawn at their real size, footprint rings, centre marks and guide
// lines through every control centre. Layers are both Inkscape layers and SVG-Edit layers.
import type { Skin, Widget } from '../core/types.ts';
import { HP_MM, PANEL_H, footprint } from '../core/check.ts';
import { LIGHT_MM, RACK_BASE, componentDef, lightSize } from '../core/components.ts';
import type { Library } from '../core/library.ts';
import { resolveColor } from './colors.ts';
import { guidesOf } from './guides.ts';

export interface ExportOptions {
  artwork: boolean;     // the panel artwork, as an editable bottom layer (an SVG's own shapes, inlined)
  components: boolean;  // the controls' own artwork (Rack's or the plugin's SVGs)
  marks: boolean;       // footprint rings, centre crosshairs, display outlines
  guides: boolean;      // full-length lines through every control centre and display edge, and the editor's ruler guides
  labels: boolean;      // the skin's labels as text
}
export const DEFAULT_EXPORT: ExportOptions = { artwork: false, components: true, marks: true, guides: true, labels: true };

/** One drawn layer of a control: an image (data URI) and its size in mm, centred on the control. */
export interface Picture { href: string; w: number; h: number }
/** An SVG artwork's own content, to inline so its shapes stay editable. */
export interface InlineArt {
  body: string[];       // the root's children, serialized (no namedview or metadata)
  box: { x: number; y: number; w: number; h: number };  // the root's viewBox (or its width/height): mapped onto the panel
  attrs: string;        // the root's inherited presentation attributes (fill, style, ...), as ' name="value"...'
  ids: string[];        // every id in it, so the export's own ids don't collide
}
export interface ExportAssets {
  artSvg?: InlineArt;                            // the panel artwork when it is an SVG: inlined
  art?: string;                                  // data URI of the panel artwork (non-SVG artwork, or SVG that didn't parse)
  pictures: Record<string, Picture[] | null>;    // by widget class; null: couldn't load (drawn as a ring only)
}

const MARK = '#ff2d8a', GUIDE = '#00b7ff', DISPLAY = '#ffb000';
const n = (v: number) => String(Math.round(v * 1000) / 1000);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function layer(id: string, name: string, body: string[]): string {
  return '  <g id="' + id + '" class="layer" inkscape:groupmode="layer" inkscape:label="' + name + '">\n    <title>' + name + '</title>\n'
    + body.map(l => '    ' + l).join('\n') + (body.length ? '\n' : '') + '  </g>';
}

const img = (href: string, x: number, y: number, w: number, h: number, extra = '') =>
  '<image x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '" href="' + href + '" xlink:href="' + href + '" preserveAspectRatio="none"' + extra + '/>';

/** "param KNOB_1[3]" for titles, "param-KNOB_1-3" for ids. */
const nameOf = (w: Widget) => w.type + ' ' + w.id + (w.index ? '[' + w.index + ']' : '');

/** The radius (mm) a control occupies: its footprint, a light's size, else the biggest drawn layer, else 3. */
function radius(w: Widget, lib: Library | null | undefined, pics: Picture[] | null | undefined): number {
  if (w.type === 'light') return lightSize(w.widget, w.size) / 2;
  const f = footprint(lib, w.widget);
  if (f) return f / 2;
  const p = Math.max(0, ...(pics ?? []).map(p => Math.max(p.w, p.h)));
  return p ? p / 2 : 3;
}

export function layoutSvg(skin: Skin, opts: ExportOptions, assets: ExportAssets, lib?: Library | null): string {
  const W = skin.module.hp * HP_MM, H = PANEL_H;
  const ids = new Map<string, number>();
  const uid = (base: string) => {
    const b = base.replace(/[^A-Za-z0-9_-]/g, '-').replace(/^(?=[^A-Za-z_])/, 'w-');
    const k = (ids.get(b) ?? 0) + 1;
    ids.set(b, k);
    return k === 1 ? b : b + '-' + k;
  };
  for (const id of assets.artSvg?.ids ?? []) ids.set(id, 1);
  const layers: string[] = [];
  // Each control picture is stored once (in <defs>) and placed with <use>, so a panel of 100 jacks stays small.
  const defs: string[] = [];
  const picIds = new Map<string, string>();
  const use = (key: string, i: number, p: Picture) => {
    const k = key + '#' + i;
    let id = picIds.get(k);
    if (!id) {
      id = uid('pic-' + key + '-' + i);
      picIds.set(k, id);
      defs.push(img(p.href, -p.w / 2, -p.h / 2, p.w, p.h, ' id="' + id + '"'));
    }
    return '<use href="#' + id + '" xlink:href="#' + id + '"/>';
  };

  if (opts.artwork && assets.artSvg) {
    const a = assets.artSvg;
    const sx = a.box.w ? W / a.box.w : 1, sy = a.box.h ? H / a.box.h : 1;
    const t = (sx !== 1 || sy !== 1 ? 'scale(' + n(sx) + (sx === sy ? '' : ' ' + n(sy)) + ')' : '')
      + (a.box.x || a.box.y ? (sx !== 1 || sy !== 1 ? ' ' : '') + 'translate(' + n(-a.box.x) + ' ' + n(-a.box.y) + ')' : '');
    const wrap = t || a.attrs;
    layers.push(layer(uid('layer-artwork'), 'Artwork', wrap
      ? ['<g' + (t ? ' transform="' + t + '"' : '') + a.attrs + '>', ...a.body.map(l => '  ' + l), '</g>']
      : a.body));
  } else if (opts.artwork && assets.art) layers.push(layer(uid('layer-artwork'), 'Artwork', [img(assets.art, 0, 0, W, H)]));

  if (opts.components) {
    const body: string[] = [];
    for (const w of skin.widgets) {
      if (w.type === 'display') {
        const pv = w.preview && assets.pictures['preview:' + w.preview]?.[0];
        body.push('<g id="' + uid('display-' + w.id + '-' + (w.index ?? 0)) + '"><title>' + esc(nameOf(w) + ' (' + w.widget + ')') + '</title>'
          + (pv ? img(pv.href, w.x, w.y, w.w ?? 0, w.h ?? 0)
            : '<rect x="' + n(w.x) + '" y="' + n(w.y) + '" width="' + n(w.w ?? 0) + '" height="' + n(w.h ?? 0) + '" fill="#05080f" fill-opacity="0.85"/>') + '</g>');
        continue;
      }
      const t = 'translate(' + n(w.x) + ' ' + n(w.y) + ')' + (w.rotation ? ' rotate(' + n(w.rotation) + ')' : '');
      let inner = '';
      if (w.type === 'light') {
        inner = '<circle r="' + n(lightSize(w.widget, w.size) / 2) + '" fill="' + resolveColor(w.color, skin, '#ed2c24') + '" stroke="#000" stroke-width="0.15"/>';
      } else {
        const pics = assets.pictures[w.widget];
        inner = pics?.length
          ? pics.map((p, i) => use(w.widget, i, p)).join('')
          : '<circle r="' + n(radius(w, lib, pics)) + '" fill="#2a2f3a" stroke="#8a93a6" stroke-width="0.2"/>';
        if (w.light) inner += '<circle r="' + n(LIGHT_MM[w.light.size ?? 'medium'] / 2) + '" fill="' + resolveColor(w.light.color, skin, '#ffffff') + '" fill-opacity="0.85"/>';
      }
      body.push('<g id="' + uid(w.type + '-' + w.id + '-' + (w.index ?? 0)) + '" transform="' + t + '"><title>'
        + esc(nameOf(w) + ' (' + w.widget + ') at ' + n(w.x) + ', ' + n(w.y)) + '</title>' + inner + '</g>');
    }
    layers.push(layer('layer-controls', 'Controls', body));
  }

  if (opts.labels && skin.labels?.length) {
    const body = skin.labels.map(l => {
      const size = l.size ?? 3;
      const anchor = l.align === 'left' ? 'start' : l.align === 'right' ? 'end' : 'middle';
      // Label y is the text's vertical middle; editors place text by its baseline, about 0.35 em below the middle.
      return '<text x="' + n(l.x) + '" y="' + n(l.y + size * 0.35) + '" font-size="' + n(size) + '" text-anchor="' + anchor + '"'
        + ' font-family="' + esc((l.font ? l.font + ', ' : '') + 'sans-serif') + '" fill="' + resolveColor(l.color, skin, '#ffffff') + '"'
        + (l.letterSpacing ? ' letter-spacing="' + n(l.letterSpacing) + '"' : '') + '>' + esc(l.text) + '</text>';
    });
    layers.push(layer('layer-labels', 'Labels', body));
  }

  if (opts.marks) {
    const body: string[] = [];
    for (const w of skin.widgets) {
      if (w.type === 'display') {
        body.push('<rect x="' + n(w.x) + '" y="' + n(w.y) + '" width="' + n(w.w ?? 0) + '" height="' + n(w.h ?? 0) + '" fill="none" stroke="' + DISPLAY + '" stroke-width="0.15"><title>'
          + esc(nameOf(w) + ': ' + n(w.x) + ', ' + n(w.y) + ', ' + n(w.w ?? 0) + ' x ' + n(w.h ?? 0)) + '</title></rect>');
        continue;
      }
      const r = radius(w, lib, assets.pictures[w.widget]), c = r + 1;
      body.push('<g transform="translate(' + n(w.x) + ' ' + n(w.y) + ')" fill="none" stroke="' + MARK + '" stroke-width="0.12"><title>'
        + esc(nameOf(w) + ': centre ' + n(w.x) + ', ' + n(w.y) + ', ' + n(r * 2) + ' mm') + '</title>'
        + '<circle r="' + n(r) + '"/><path d="M' + n(-c) + ' 0H' + n(c) + 'M0 ' + n(-c) + 'V' + n(c) + '"/></g>');
    }
    layers.push(layer('layer-marks', 'Footprints and centres', body));
  }

  if (opts.guides) {
    const xs = new Set<string>(), ys = new Set<string>();
    for (const w of skin.widgets) {
      if (w.type === 'display') { xs.add(n(w.x)); xs.add(n(w.x + (w.w ?? 0))); ys.add(n(w.y)); ys.add(n(w.y + (w.h ?? 0))); }
      else { xs.add(n(w.x)); ys.add(n(w.y)); }
    }
    const byNum = (a: string, b: string) => Number(a) - Number(b);
    const body = [
      ...[...xs].sort(byNum).map(x => '<path d="M' + x + ' 0V' + n(H) + '"><title>x = ' + x + '</title></path>'),
      ...[...ys].sort(byNum).map(y => '<path d="M0 ' + y + 'H' + n(W) + '"><title>y = ' + y + '</title></path>'),
    ];
    // The ruler guides drawn in the editor: solid, so they stand apart from the dashed centre lines.
    const own = guidesOf(skin);
    const ruler = [
      ...own.x.filter(x => x >= 0 && x <= W).map(x => '<path d="M' + n(x) + ' 0V' + n(H) + '"><title>guide x = ' + n(x) + '</title></path>'),
      ...own.y.filter(y => y >= 0 && y <= H).map(y => '<path d="M0 ' + n(y) + 'H' + n(W) + '"><title>guide y = ' + n(y) + '</title></path>'),
    ];
    layers.push(layer('layer-guides', 'Guides', [
      '<g fill="none" stroke="' + GUIDE + '" stroke-width="0.08" stroke-dasharray="0.8 0.6">', ...body.map(l => '  ' + l), '</g>',
      ...(ruler.length ? ['<g id="ruler-guides" fill="none" stroke="' + GUIDE + '" stroke-width="0.12">', ...ruler.map(l => '  ' + l), '</g>'] : []),
    ]));
  }

  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<!-- ' + esc(skin.module.name) + ' layout from rack-skin-editor: 1 unit = 1 mm, origin at the panel\'s top left, the same\n'
    + '     numbers as the inspector. Paste the layers over your panel artwork with "paste in place" to line it up. -->\n'
    + '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"\n'
    + '     xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"\n'
    + '     width="' + n(W) + 'mm" height="' + n(H) + 'mm" viewBox="0 0 ' + n(W) + ' ' + n(H) + '">\n'
    + '  <sodipodi:namedview inkscape:document-units="mm"/>\n'
    + '  <title>' + esc(skin.module.name) + ' layout</title>\n'
    + (defs.length ? '  <defs>\n' + defs.map(d => '    ' + d).join('\n') + '\n  </defs>\n' : '')
    + layers.join('\n') + '\n</svg>\n';
}

// ---- Loading what layoutSvg embeds (browser only).

function toDataUri(buf: ArrayBuffer, type: string): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return 'data:' + type + ';base64,' + btoa(s);
}

async function fetchBuf(url: string): Promise<{ buf: ArrayBuffer; type: string } | null> {
  try {
    const r = await fetch(url);
    return r.ok ? { buf: await r.arrayBuffer(), type: r.headers.get('content-type') || 'application/octet-stream' } : null;
  } catch { return null; }
}

const isSvg = (buf: ArrayBuffer, type: string) => type.includes('svg') || /<svg[\s>]/.test(new TextDecoder().decode(buf.slice(0, 2048)));

/**
 * Fetches each control class's layers and the artwork. customUrls: the plugin's component SVGs as loaded URLs;
 * assets: artwork and display previews as the canvas shows them. size: an SVG's size in mm, as Rack reads it.
 */
export async function loadExportAssets(skin: Skin, lib: Library | null, customUrls: Record<string, string | null | undefined>,
  assets: Record<string, string | undefined>, size: (svgText: string) => { w: number; h: number } | null): Promise<ExportAssets> {
  const pictures: ExportAssets['pictures'] = {};
  const classes = [...new Set(skin.widgets.filter(w => w.type !== 'display' && w.type !== 'light').map(w => w.widget))];
  await Promise.all(classes.map(async cls => {
    const def = componentDef(lib, cls);
    if (!def?.layers.length) { pictures[cls] = null; return; }
    const got = await Promise.all(def.layers.map(async l => {
      const url = def.custom ? customUrls[l] : RACK_BASE + l + '.svg';
      const f = url ? await fetchBuf(url) : null;
      const s = f && size(new TextDecoder().decode(f.buf));
      return f && s ? { href: toDataUri(f.buf, 'image/svg+xml'), ...s } : null;
    }));
    pictures[cls] = got.every(g => g) ? (got as Picture[]) : null;
  }));
  for (const w of skin.widgets) {
    if (w.type !== 'display' || !w.preview || !assets[w.preview]) continue;
    const f = await fetchBuf(assets[w.preview]!);
    if (f) pictures['preview:' + w.preview] = [{ href: toDataUri(f.buf, isSvg(f.buf, f.type) ? 'image/svg+xml' : f.type), w: w.w ?? 0, h: w.h ?? 0 }];
  }
  let art: string | undefined, artSvg: InlineArt | undefined;
  const au = assets[skin.artwork.src];
  if (au) {
    const f = await fetchBuf(au);
    if (f && isSvg(f.buf, f.type)) artSvg = inlineArt(new TextDecoder().decode(f.buf));
    if (f && !artSvg) art = toDataUri(f.buf, isSvg(f.buf, f.type) ? 'image/svg+xml' : f.type);
  }
  return { art, artSvg, pictures };
}

// Root attributes that set up the canvas rather than style its content: not carried over.
const ROOT_ONLY = new Set(['width', 'height', 'viewBox', 'x', 'y', 'version', 'id', 'preserveAspectRatio', 'baseProfile', 'class']);

/** An SVG file's content for inlining, or undefined if it doesn't parse. Uses the browser's DOMParser. */
export function inlineArt(text: string): InlineArt | undefined {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) return undefined;
  const vb = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const box = vb.length === 4 && vb.every(Number.isFinite)
    ? { x: vb[0], y: vb[1], w: vb[2], h: vb[3] }
    : { x: 0, y: 0, w: parseFloat(root.getAttribute('width') ?? '') || 0, h: parseFloat(root.getAttribute('height') ?? '') || 0 };
  const ser = new XMLSerializer();
  const body: string[] = [];
  for (const c of Array.from(root.childNodes)) {
    if (c.nodeType !== 1) continue;
    const el = c as Element;
    if (el.localName === 'namedview' || el.localName === 'metadata') continue;
    // The export's root declares the SVG namespace already.
    body.push(ser.serializeToString(el).replace(/^(<[^\s>]+) xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, '$1'));
  }
  const attrs = Array.from(root.attributes)
    .filter(a => !ROOT_ONLY.has(a.name) && !a.name.startsWith('xmlns') && !a.name.includes(':'))
    .map(a => ' ' + a.name + '="' + esc(a.value) + '"').join('');
  const ids = Array.from(doc.querySelectorAll('[id]')).map(e => e.id);
  return { body, box, attrs, ids };
}

/** Saves text through the save dialog where there is one (Chrome, Edge), else as a download. */
export async function saveText(text: string, name: string): Promise<string> {
  if ('showSaveFilePicker' in window) {
    const fh = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'SVG', accept: { 'image/svg+xml': ['.svg'] } }] });
    const out = await fh.createWritable();
    await out.write(text);
    await out.close();
    return fh.name;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return name;
}
