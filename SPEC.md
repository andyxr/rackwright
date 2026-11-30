# Skin spec, version 1

A skin file (`<Slug>.skin.json`) describes one VCV Rack module: its artwork, its theme, its interface (the
params, inputs, outputs and lights Rack saves in patches) and where every control sits on the panel. The editor
reads and writes it; the plugin repo turns it into C++. It is the only thing the two share.

- Schema: [`schema/skin.schema.json`](schema/skin.schema.json) (JSON Schema 2020-12).
- Checks a schema can't express: `node tools/validate.mjs <file> [--against=<older file>]`.
- Worked example: [`examples/Tracker.skin.json`](examples/Tracker.skin.json), Ljomi Systems Tracker (42 HP,
  126 widgets) expressed in this format and checked against its real panel.

## Conventions

- **Units are millimetres**, origin at the panel's top left. A panel is `hp x 5.08` mm wide and 128.5 mm high.
- Controls are positioned by their **centre** (Rack's `create*Centered`). Displays by their top-left corner plus
  `w`/`h`. Labels by the **vertical middle** of the text, with `align` deciding what `x` means.
- Paths are relative to the skin file (artwork) or to the plugin root (fonts and custom component SVGs, which ship
  in the plugin).
- Colours are `#rrggbb`/`#rrggbbaa`, a theme reference `@name`, or for lights one of Rack's stock
  colours (`red`, `green`, `yellow`, `blue`, `white`).

## Top level

| key | what |
| --- | --- |
| `specVersion` | `1`. Bumped only for incompatible changes. |
| `module` | `slug`, `name`, `hp`, optional `description`, `tags` (Rack's tag list). |
| `artwork` | `src`: the panel SVG. `runtimeLabels`: `true` while labels are drawn by code; `false` once they are paths in the artwork. |
| `theme` | `fonts` (name -> TTF path) and `colors` (name -> hex). Generates the module's `Theme`. |
| `interface` | What the module exposes, **in enum order**. See below. |
| `widgets` | Where each interface entry appears on the panel, plus code-drawn displays. |
| `labels` | Panel text. |
| `components` | The plugin's own component classes and their SVGs. See "Custom components". |
| `editor` | Editor-only state (grid, snap, guides). Generators ignore it. |

## Interface: the part that must never break

`interface.params`, `inputs`, `outputs` and `lights` are ordered lists. Their order **is** the C++ enum
order, and Rack saves patches by enum index. Each entry is a group:

```json
{ "id": "LEN", "count": 6, "name": "Lane {n} length",
  "config": { "type": "switch", "min": 0, "max": 7, "default": 4, "labels": ["1/64", "..."] } }
```

- `id` is the enum stem: the generator emits `LEN_PARAM`, `LEN_INPUT` etc. The same id may appear in several
  lists (a knob, its CV input and its light can all be `LEN`).
- `count` > 1 makes an array (`ENUMS(LEN_PARAM, 6)`); widgets address one element with `index`.
- `name` is the tooltip, with `{n}` = index + 1 and `{i}` = index; or `names` gives one per index.
- `config` (params only) maps onto Rack's `configParam` / `configSwitch` / `configButton`:
  `min`, `max`, `default`, `unit`, `displayBase`, `displayMultiplier`, `displayOffset`, `snap`, `labels`.

The interface is kept apart from placement on purpose: enum order follows the module's history (the Tracker's
MIX knobs were appended after SYNC), not where things sit on the panel. The editor appends new entries at the
end; dragging controls around never reorders them.

`interface.published` records how many leading entries of each list shipped in a release:

```json
"published": { "version": "2.1.0", "params": 10, "inputs": 10, "outputs": 3, "lights": 4 }
```

Those entries are frozen: no rename, no change of `count`, no removal or reordering. New entries go after them.
`validate.mjs --against=<last released skin>` enforces this; the plugin's generator should refuse to write code
that breaks it, and the editor should grey out deleting a frozen entry.

## Widgets

```json
{ "type": "param", "widget": "VCVLightLatch", "id": "MUTE", "index": 2, "x": 169.5, "y": 52,
  "light": { "id": "MUTE", "index": 2, "size": "medium", "color": "red" } }
```

- `type`: `param`, `input`, `output`, `light` or `display`.
- `widget`: a Rack component class (`RoundSmallBlackKnob`, `Trimpot`, `PJ301MPort`, `DarkPJ301MPort`,
  `VCVButton`, `VCVLightButton`, `VCVLightLatch`, ...). The editor draws it from Rack's own component SVGs, so
  sizes are exact. It can also be a key of `components` (below). Other unknown classes are allowed but are drawn
  as placeholders and skip the footprint checks.
- `id` + `index` point into the interface. Each element is placed at most once; unplaced ones are warnings.
- `light` (params only): the light inside a lit button, which is also an interface entry. `index` defaults to the
  widget's. A custom `color` makes the generator emit a light class for it.
- `rotation` and `note` are optional; `note` is for you, not the generator.

**Displays** are screens the module draws in code (`type: "display"`): `x`, `y`, `w`, `h`, `widget` = the C++
class the module defines, `id` (+ `index`) to name it, `interactive` if it takes clicks, and `preview`, an
image the editor shows in its place while designing. They are opaque: artwork under them is hidden.

## Custom components

```json
"components": {
  "LjJack": { "kinds": ["input", "output"], "layers": ["res/components/LjJack.svg"], "footprint": 8.4 },
  "LjKnob": { "kinds": ["param"], "layers": ["res/components/LjKnob_bg.svg", "res/components/LjKnob.svg"], "footprint": 10 }
}
```

The plugin's own component classes, keyed by C++ class name; widgets use them by that name in `widget`.

- `kinds`: which widget types may use it (`param`, `input`, `output`). Lights take a colour, not a class.
- `layers`: SVG paths relative to the plugin root, bottom first, drawn centred at the widget's position at their
  own size (Rack reads unitless SVG at 75 DPI). For a knob, list the static background, then the rotating part.
- `footprint`: diameter in mm for the overlap and edge checks; without it those checks are skipped (a warning).
- `config` (params): what a new widget of this class configures: `param` (default), `switch`, `button`, `latch`.
- `lit` (params): it holds a light (`createLightParamCentered`), so the class must be a template taking the light.

The generator writes the class name as is; the plugin defines it (e.g. an `app::SvgPort` subclass loading the same
SVG) somewhere `plugin.hpp` includes.

## Labels

```json
{ "text": "LEN", "x": 110, "y": 12.5, "size": 3.048, "font": "text", "color": "@dim" }
```

`size` and `letterSpacing` in mm (NanoVG px x 25.4 / 75). `font` is a `theme.fonts` key, `align` is
`left`/`center`/`right`. `for: "param:LEN[0]"` optionally ties a label to a widget so they move together.
With `runtimeLabels: false` the generator can bake labels into the artwork as paths instead (fonts -> outlines),
which also gets around Rack not rendering SVG `<text>`.

## What the generator does with it (plugin side)

From one skin file a plugin repo's generator writes: the enums, the `config*` calls with names, the widget
placement code (`create*Centered`, `createLightParamCentered` with the right light class), display placement,
the module's `Theme`, and either a runtime label widget or baked label paths. The module author writes
`process()` and the display widgets' `draw()`; everything else comes from the skin.

## Not in version 1 (on purpose)

- Behaviour beyond Rack's `config*` (CV-replaces-knob, latches with logic): that's module code.
- Context menus, expanders, dark/light panel variants.
- Parametric layout (rows, repeats). The editor offers array/duplicate tools, but the file stores explicit
  positions, so generators stay simple.
