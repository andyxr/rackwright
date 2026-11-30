# rack-skin-editor

A drag-and-drop editor for designing VCV Rack module panels **before** the module is built: start from your
artwork, drop real Rack components (or your plugin's own) onto it, name them, set the theme, and save a skin
file. A plugin's own generator turns that file into the module's C++ scaffolding, so the panel you designed is
the module you build.

Status: the file format is drafted ([SPEC.md](SPEC.md)); the editor is scaffolded (see below).

## Editor

```
npm install
npm run dev        # http://localhost:5173, opens on the Tracker example
```

Open your **plugin's root folder**. The editor finds every `*.skin.json` under it (e.g. `design/tracker/`), and
the artwork (`../../res/Tracker.svg`), theme fonts and custom component SVGs resolve inside it.

Rack's component SVGs are served from your Rack install (default `C:/Program Files/VCV/Rack2Free`; set
`RACK_DIR` to override), not copied into this repo. Opening and saving folders uses the File System Access
API, so use Chrome or Edge.

What works: the panel artwork, with widgets drawn from Rack's own SVGs (or your plugin's, for custom components)
and the labels drawn on top. You can pan (space+drag or middle-drag) and zoom (wheel). Click, shift-click or drag a rectangle on the background to
select, then drag to move with grid snap. Labels
tied to a widget with `for` move with it. Arrow keys nudge (shift moves 10x). Delete removes the selection, and
Ctrl+Z / Ctrl+Y undo and redo. You can drag components from the palette or double-click them; a new control
appends a new interface entry. The inspector edits widgets, labels and module settings, renames enum ids (it
updates the references too), and greys out frozen published entries. With several items selected you can align
and distribute them. Validation runs live, and you can click a problem to select the widget it's about. Open a
folder of `*.skin.json` and save back to it, or save the example somewhere else.

The **Interface** tab lists params, inputs, outputs and lights in enum order. It shows each group's enum
offset and how many of its elements are placed, and locks the published entries. Selecting a group lets you
edit its id, count, names (one pattern with `{n}`, or one name per index), description and `config`, reorder
it among the unpublished entries, or delete it. You can also place its elements: drag an unplaced element
onto the panel, or click Place. In the inspector with nothing selected, "Mark interface as published" freezes
the current interface for a release.

**Duplicate / array** (inspector, with anything on the panel selected): Duplicate (Ctrl+D) copies the selection one
selection-width to the right. Array makes a grid of copies (columns x rows, at the spacing you set) and previews
them on the panel before you apply it. Labels tied to a copied widget (`for`) come along and are retargeted, and
"Number labels" turns "Lane 1" into Lane 2, 3, and so on. Each copy gets its own interface element. It uses the
group's next unplaced index if there is one. If not, an unpublished group grows its count; a published group
that's full spins off a new group instead (FX -> FX_1, shared by its param, input and light). The inspector
lists those changes before you apply them.

**Custom components** (inspector, with nothing selected): your plugin's own component classes (an `SvgPort`,
`SvgKnob` or `SvgSwitch` subclass you wrote). Give each one its `C++` class name, the kinds it's for, its SVG layers
(paths relative to the plugin root, bottom first; the plugin's SVGs are suggested) and a footprint, which "from SVG"
fills in. They then appear at the top of the palette and in the widget Class field, draw at their real size, and get
the same overlap and edge checks as Rack's components. Like fonts, the SVGs load from the plugin folder (the one you
opened, the one picked under Plugin folder, or++ `PLUGIN_DIR`++); one that isn't found draws as a placeholder and its dot
turns amber. Definitions live in the skin file (++`components`++, see SPEC.md), so each module that uses a
component lists it. Declare the class in the plugin's C++ yourself; gen_skin writes the name as is.

**Theme** (inspector, with nothing selected): add, recolour, rename and delete theme colours and fonts. Renaming
updates every `@name` and font reference, and anything still in use can't be deleted. Colour fields elsewhere
suggest the theme's `@names` and Rack's stock light colours, with a swatch. Fonts load as real font faces so
labels preview in the module's type. Their paths are relative to the plugin root, so either pick the plugin
folder (Theme fonts > Plugin folder) or start the dev server with `PLUGIN_DIR=../your-plugin npm run dev` (which
serves the plugin's fonts and SVGs).

## Workflow: a brand new module (ljomi-systems)

How the editor fits with a plugin that has a skin generator, using ljomi-systems as the example. The `node tools/...`
and `sh build.sh` commands below are the plugin's own scripts: run them from the `ljomi-systems` folder, not from
rack-skin-editor. Here's the whole loop:

1. **Create the module (once).** From the `ljomi-systems` folder:
   ```
    cd ../ljomi-systems
    node tools/new_module.mjs Delay --hp=10 --desc="Tape delay" --tags=Delay
   ```

    This sets up everything: the skin file, the panel SVG (copied from `tools/templates/panel-<hp>hp.svg` if there is one, else a
    plain placeholder in the house colours), the `C++` files, a docs page, and the entries in++
    `plugin.json` ++and the plugin registration. It builds straight away as an empty module. The slug also names the C++
    struct, so use only letters, digits and `_` (`TapeDelay`, not `Tape-Delay`). Add `--dry-run` to see what it
    would create without writing anything.
2. **Draw the panel artwork.** Edit `res/Delay.svg` in your usual tool. Keep text out of it; labels come from the

   skin. `node tools/check_panel.mjs` lints it.
3. **Lay out the controls in the editor.** In rack-skin-editor, run `npm run dev`, then click **Open folder…** and

   pick the `ljomi-systems` folder. Choose `design/delay/Delay.skin.json` from the dropdown. Drag in knobs, jacks and
    buttons, name them, set ranges and add labels, then **Save**. If the panel uses your own jacks or knobs, add them
    under **Custom components** first (inspector, nothing selected) and write their C++ classes where `plugin.hpp`
    includes them.
4. **Regenerate the C++ from the skin.** Do this after every save in the editor, from the `ljomi-systems` folder:
   ```
    node tools/gen_skin.mjs design/delay/Delay.skin.json
   ```
5. **Write the behaviour.** In `src/delay/Delay.cpp`, write `process()`, plus a small `add<Class>()` method for any

   screens you added. Everything about the panel is already done for you.
6. **Build and try it:** `sh build.sh devinstall`, then open Rack.

Repeat steps 3–6 as you go. Before the first release, click **Mark interface as published** in the editor, run
`gen_skin` again, and bump the version in `plugin.json`. From then on, the controls that shipped are locked; you can
still add new ones.

## Layout

- `SPEC.md`: the skin file format.
- `schema/skin.schema.json`: JSON Schema for it.
- `src/core/`: types, `check.ts` (semantic rules) and `validate.ts` (schema + check), shared by the CLI and the editor.
- `src/editor/`: the editor UI (React + Vite).
- `tools/validate.mjs`: CLI validator (`node tools/validate.mjs <file> [--against=<older>]`; Node >= 22.18).
- `examples/Tracker.skin.json`: a real 42 HP module in the format.

`npm run validate` checks the example, `npm test` runs the unit tests (Node's test runner), and `npm run build`
type-checks and builds.

## Plan

1. Spec + validator. Done.
2. Editor (scaffolded): load artwork, choose HP, component palette from Rack's ComponentLibrary plus the plugin's own

   custom components, drag/snap/align, inspector for interface entries, labels, theme; live validation; save/load skin files.
3. Plugin-side generator (lives in each plugin repo, since it knows that plugin's conventions). Started:

   ljomi-systems `tools/gen_skin.mjs` writes `src/<module>/<Slug>Skin.hpp` (enums, config calls, placement, light
    classes, theme, labels) and refuses to change anything published.
