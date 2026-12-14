# VCV Rack Panel Creation Guide

Conventions for a module's background SVG, from VCV's Panel Guide and Plugin Development Tutorial (vcvrack.com/manual). Written from memory and not checked against the current manual; verify exact numbers there before depending on them.

## Dimensions

- **Height: 128.5 mm.** Standard Eurorack 3U.
- **Width: a whole number of HP, where 1 HP = 5.08 mm.** For example, 4 HP = 20.32 mm, 10 HP = 50.8 mm, 20 HP = 101.6 mm.
- **Units:** set the document units to mm, e.g. `width="50.8mm" height="128.5mm" viewBox="0 0 50.8 128.5"`. Rack reads the SVG at 75 DPI, so 1 HP becomes `RACK_GRID_WIDTH` = 15 px and the height becomes about `RACK_GRID_HEIGHT` = 380 px. In code, use `mm2px()` so positions match the SVG.

## What the renderer supports

Rack draws SVGs with nanosvg and nanovg, which only handle part of SVG:

- **Convert all text to paths** (Inkscape: Path → Object to Path). `<text>` elements don't render.
- **Not supported:** filters (blur, drop shadow), masks, clip paths, patterns, embedded raster images, and CSS stylesheets. Put styles in attributes or inline `style=""`.
- **Gradients:** linear and radial gradients work, but only the first and last stops are used.
- Plain fills, strokes, transforms and groups all work.
- In Inkscape, save as **Plain SVG** or **Optimized SVG** to remove Inkscape-specific markup.

## Layout conventions

- **Screw holes:** the module template places screws at x = 1 HP (15 px) from each side edge, at the top and bottom. Panels of 6 HP and wider use four screws; narrower ones use two, top left and bottom right.
- **Screw rows:** keep the top and bottom 5.08 mm (one HP, 15 px) clear: that's the row the screws sit in. Rack has no rails in front of the panel, so nothing more is needed; panels that imitate hardware often keep about 10 mm clear, the strip that sits behind the rails on a real case.
- **Spacing:** a common minimum is about 7.5 mm between jack centers, and a little more between knobs, to leave room for cables and clicking.

## The `components` layer (helper.py workflow)

If you generate C++ with `helper.py createmodule`, add a layer named `components` with placeholder shapes. Their fill color says what each one is:

| Color | Hex | Widget type |
|---|---|---|
| Red | `#ff0000` | Params (knobs, switches) |
| Green | `#00ff00` | Inputs |
| Blue | `#0000ff` | Outputs |
| Magenta | `#ff00ff` | Lights |
| Yellow | `#ffff00` | Custom widgets |

The center of each shape becomes the widget position, and the shape's `id` becomes the enum name. **Hide that layer** in the final panel.

## Rack 2 extras

- **Dark panels:** since 2.4 you can supply a light and a dark SVG, e.g. `createPanel("res/X.svg", "res/X-dark.svg")`. Both must be the same size.
- **Readability:** labels should be legible at 100% zoom, so avoid very thin strokes or text. Rack's own panels use fairly heavy label weights.
