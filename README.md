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

Click **Open folder…** and pick your **plugin's root folder** (the one with `plugin.json`), not a module's folder.
A skin points at files all over the plugin: its artwork (`../../res/Tracker.svg`), theme fonts and custom control
SVGs, and the browser can only read files inside the folder you opened. The component builder also writes into
`res/components/` and `design/components.json`, so it only appears when the root is open.

**Which module you're editing:** the editor finds every `*.skin.json` under the folder (up to four levels deep,
skipping `node_modules`, `build`, `dist`, `dep` and hidden folders) and opens the first by path, alphabetically. With
more than one, a dropdown next to the module name in the toolbar lists them all: pick the module you want there. It
asks before discarding unsaved changes, and it doesn't remember your last pick between sessions.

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

**Custom components**: your plugin's own knobs, switches, buttons and jacks, made without writing C++. Click
**+ New control…** (top of the palette, or the inspector's Custom components section with nothing selected) and the
component builder walks you through it:

1. **Type**: knob, switch, button or jack.
2. **Artwork**: start from one of Rack's own controls, or use your own SVGs from the plugin (a rotating part plus
   static layers under and over it, or one picture per switch position). Set its **size** in mm: every layer is
   scaled together, and the saved SVGs carry the new size.
3. **Colours**: shift every colour's hue, saturation and lightness, or swap single colours (the module's theme
   colours are one click away). The preview updates as you go.
4. **Behaviour**: the knob's angle range, momentary or latching buttons, a light inside, the drop shadow. Drag the
   knob or click the switch in the preview to try it.
5. **Name and save**: the C++ class name and footprint. Saving writes the SVGs to `res/components/` and the control
   to the plugin's component library, `design/components.json`, which every module's skin shares.

New controls appear at the top of the palette and in the widget Class field, draw at their real size and get the
same overlap and edge checks as Rack's. **Edit** reopens one in the builder; **x** removes it from the library (not
while widgets use it). The builder needs the plugin's root folder (the one with `plugin.json`) opened, since it
writes there. Rack's component artwork is (c) VCV under CC BY-NC 4.0: copies carry a credit comment and are fine
for free plugins; selling a plugin that uses them needs the VCV Library or a licence from VCV. The plugin's
generator writes each control's C++ class (in ljomi-systems: gen_skin, into `src/common/CustomComponents.hpp`).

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
    plain placeholder in the house colours), the `C++` files, a docs page, and the entries in
    `plugin.json` ++and the plugin registration. It builds straight away as an empty module. The slug also names the `C++`
    struct, so use only letters, digits and `_` (`TapeDelay`, not `Tape-Delay`). Add `--dry-run` to see what it
    would create without writing anything.
2. **Draw the panel artwork.** Edit `res/Delay.svg`, the module's own copy of the template, in your usual tool. Leave
   `tools/templates/<hp>hp.svg` alone: it's the starting point for every future module of that width, so keep it to
   what they all share (background, border, logo). Changing a template doesn't affect modules already created.

   You don't have to finish the artwork before laying out the controls. The skin only points at the SVG, and neither
   tool writes the other's file, so go back and forth. It works best to block out the background and main zones
   first, place the controls (step 3), then add section panels, dividers and other flourishes around where they
   ended up. The editor reads the SVG when it loads the skin, so reopen the skin to see your changes. Both use
   millimetres from the top left, so the inspector's coordinates carry straight over to the SVG.

   Keep text out of the SVG (labels come from the skin), and don't draw the controls themselves, only what sits
   behind them. `node tools/check_panel.mjs` lints it.
3. **Lay out the controls in the editor.** In rack-skin-editor, run `npm run dev`, then click **Open folder…** and

   pick the `ljomi-systems` folder. Choose `design/delay/Delay.skin.json` from the dropdown. Drag in knobs, jacks and
    buttons, name them, set ranges and add labels, then **Save**. For your own jacks, knobs, switches or buttons, make them
    with **+ New control…** first (see Custom components above).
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
