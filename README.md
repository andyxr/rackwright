# Rackwright

A drag-and-drop editor for designing VCV Rack module panels **before** the module is built: start from your artwork, drop real Rack components (or your plugin's own) onto it, name them, set the theme, and save a skin file. A plugin's own generator turns that file into the module's C++ scaffolding, so the panel you designed is the module you build.

Status: the file format is drafted ([SPEC.md](SPEC.md)); the editor is scaffolded (see below).

## Editor

```
npm install
npm run dev        # http://localhost:5173, opens on the Racker example
```

Click **Open folder…** and pick your **plugin's root folder** (the one with `plugin.json`), not a module's folder. A skin points at files all over the plugin: its artwork (`../../res/Tracker.svg`), theme fonts and custom control SVGs, and the browser can only read files inside the folder you opened. The component builder also writes into `res/components/` and `design/components.json`, so it only appears when the root is open.

**Which module you're editing:** the editor finds every `*.skin.json` under the folder (up to four levels deep, skipping `node_modules`, `build`, `dist`, `dep` and hidden folders) and opens the first by path, alphabetically. With more than one, a dropdown next to the module name in the toolbar lists them all: pick the module you want there. It asks before discarding unsaved changes, and it doesn't remember your last pick between sessions.

Rack's component SVGs are served from your Rack install (default `C:/Program Files/VCV/Rack2Free`; set `RACK_DIR` to override), not copied into this repo. Opening and saving folders uses the File System Access API, so use Chrome or Edge.

What works: the panel artwork, with widgets drawn from Rack's own SVGs (or your plugin's, for custom components) and the labels drawn on top. You can pan (space+drag or middle-drag) and zoom (wheel). Click, shift-click or drag a rectangle on the background to select, then drag to move with grid snap. Labels tied to a widget with `for` move with it. **Smart guides** (toolbar switch, on by default): while you drag, the selection also snaps to the other controls' centres and edges and to the panel's centre line, with a pink line through whatever lines up; in a row or column it snaps to even spacing between two neighbours or one step past a pair, and shows the gap in mm. A smart snap wins over the grid within a few pixels (so it can land off the grid); hold Ctrl (Cmd on a Mac) to drag without it. Dragging labels alone lines them up with other labels and controls. **Rulers and guides** (toolbar switch "rulers", on by default): rulers along the top and left count mm from the panel's top left, with the panel's extent shaded and a mark that follows the pointer. Drag out of the top ruler for a horizontal guide, out of the left one for a vertical guide; drag a guide to move it (it snaps to the grid) and back onto its ruler to remove it. Controls snap their centres and edges to guides while you drag them. For exact positions, type them into Guides X / Guides Y in the inspector with nothing selected. Guides are saved in the skin's `editor` block (`guides: { x: [...], y: [...] }`) and Export SVG adds them to its Guides layer as solid lines. **Distances**: hold Alt with something selected and orange lines measure the gap, in mm, from the selection to the nearest control on each side (in its row and its column), with the centre-to-centre distance under it (`c-c`), or to the panel's edge where nothing is in the way. It works while dragging too. Hold Shift while dragging to move only horizontally or only vertically, whichever way you've dragged further (press it before or during the drag). To see what sits under what, the toolbar's slider next to **artwork** fades the artwork (remembered; the editor's view only, nothing is saved in the skin), and unticking **controls** draws every control as a see-through outline of its footprint with a cross at its centre, still there to select and drag. **HP** (toolbar switch, off by default) overlays the panel's fixed furniture under the controls: an amber line at every HP (5.08 mm), numbered above the panel, a red circle where each screw goes (one HP in from each side, top and bottom, as Rack's plugin template places them; panels under 6 HP get two, top left and bottom right) and red strips along the top and bottom to keep clear for them. The strips are 5.08 mm deep, the screws' row, which is what ljomi-systems' panel templates leave; set **Keep clear (mm)** in the inspector with nothing selected for another depth (10 for hardware rails, 0 for none; saved in the skin's `editor` block as `keepClear`). It's a visual aid: nothing is checked. **Right-click** (Ctrl-click on a Mac) opens a menu. On an item it acts on the selection, selecting the item first if it wasn't: Duplicate, Copy, Paste, Delete, Group, Ungroup, Add label (one above every selected control, tied to it), Show in Interface (selects the control's entry in the Interface list) and the align and distribute buttons. On the background it offers Paste, Select all, a label or a ruler guide where you clicked, and Fit. Because Ctrl-click is the menu on a Mac, Cmd-click (or Shift-click) adds to the selection there. Arrow keys nudge (shift moves 10x). Delete removes the selection, and Ctrl+Z / Ctrl+Y undo and redo. Ctrl+S (Cmd+S on a Mac) saves, also while you're typing in a field, and a dot in the browser tab's title marks unsaved changes. You can drag components from the palette or double-click them; a new control appends a new interface entry. The inspector edits widgets, labels and module settings, renames enum ids (it updates the references too), and greys out frozen published entries. Validation runs live, and you can click a problem to select the widget it's about. Open a folder of `*.skin.json` and save back to it, or save the example somewhere else.

The **Interface** tab lists params, inputs, outputs and lights in enum order. It shows each group's enum offset and how many of its elements are placed, and locks the published entries. Selecting a group lets you edit its id, count, names (one pattern with `{n}`, or one name per index), description and `config`, reorder it among the unpublished entries, or delete it. You can also place its elements: drag an unplaced element onto the panel, or click Place. In the inspector with nothing selected, "Mark interface as published" freezes the current interface for a release.

**Text labels**: drag **Label** from the palette's Text section onto the panel, or double-click it to drop one in the middle. With a control selected, **Add label** (in the inspector) puts one just above it, tied to it with `for` so they move together. A new label copies the style most of your labels already use (size, font, colour), and the inspector's Text field is ready to type into.

**Displays** (screens your module draws in code, not from SVGs): drag **Display** from the palette's Displays section onto the panel, or double-click it to drop one in the middle. It lands centred where you drop it, inside the panel, as a 30 x 15 mm box with its own id (`DISPLAY_1`, `DISPLAY_2`, ...) and a placeholder class name. In the inspector, set Class to the `C++` widget you'll write, W/H, a Preview image to show in its place while designing, and Interactive if it takes clicks. With one display selected, drag the handles on its corners and edges to resize it (the opposite side stays put; snaps to the grid). Displays aren't interface entries, so they don't touch the enums.

**Groups and alignment** (inspector, Arrange section: icon buttons, hover for their names; icons from [Lucide](https://lucide.dev)): select some items and click Group (Ctrl+G) to make them one thing. Clicking any member then selects the whole group, so it drags, nudges, duplicates and aligns as a unit (alt-click picks one item inside it). A dashed box shows the selected group. Ungroup (Ctrl+Shift+G) dissolves it. Groups don't nest: grouping items that are already grouped moves them into the new group. Duplicating a group gives the copies a group of their own. Left, Centre, Right, Top, Middle and Bottom line up each group's or loose item's edges with the edge of the whole selection. Controls count by their footprint, displays by their box and labels by their drawn text. Tick **Align to first selected** to align to one item instead: the first one you selected (outlined in orange) stays put and the others line up with it. Click another selected item, without dragging, to make it the first. With a single group or item selected, they align it to the panel instead, so Centre puts it in the middle of the panel. Distribute X/Y spaces three or more of them evenly. Groups are saved in the skin's `editor` block, which generators ignore.

**Duplicate / array** (inspector, with anything on the panel selected): Duplicate (Ctrl+D) copies the selection one selection-width to the right. Array makes a grid of copies (columns x rows, at the spacing you set) and previews them on the panel before you apply it. Labels tied to a copied widget (`for`) come along and are retargeted, and "Number labels" turns "Lane 1" into Lane 2, 3, and so on. **"Each copy is a new entry"** (on by default, remembered) decides what the copies are in the interface:

- **On:** every copied control gets its own entry, the next id in the series (KNOB_1 -> KNOB_2, KNOB_3), so each has its own name, description and settings. Those start as the original's, and a lit button's light gets the same new id.
- **Off:** copies become more slots of the original's entry (KNOB_1[1], [2], ...) and share its id, description and settings, one `ENUMS` array in C++. That's right for one control repeated per lane, like the Tracker's LEN. Copies take the entry's next unplaced slot if there is one; otherwise an unpublished entry grows its count, and a published, full one spins off a new entry instead (FX -> FX_1, shared by its param, input and light).

Either way, the inspector lists the changes before you apply them.

**Copy / paste** (Ctrl+C / Ctrl+V, Cmd on a Mac): copies the selected widgets and labels, with labels tied to them, and pastes them into the same skin or, after switching or opening another, into that one. Everything about each item comes along: class, position, rotation, sizes, colours, notes, the interface entry it is placed for (name, description, settings) and its editor group. In another skin, pasted items land where they were (moved left if the panel is too narrow for them) and keep their ids when that skin has no entry by that id; theme colours and fonts they use are added if the skin lacks them (an existing one with the same name is left alone). Pasted back into the same skin, they step one selection-width to the right each time, and every control gets a new entry cloned from its original's, as Duplicate's "new entry" does. A control whose entry is there but unplaced (you deleted it, then pasted) goes back to that entry. The status bar lists any entries a paste added.

**Custom components**: your plugin's own knobs, switches, buttons and jacks, made without writing C++. Click **+ New control…** (top of the palette, or the inspector's Custom components section with nothing selected) and the component builder walks you through it:

1. **Type**: knob, switch, button or jack.
2. **Artwork**: start from one of Rack's own controls, or use your own SVGs from the plugin (a rotating part plus static layers under and over it, or one picture per switch position). Set its **size** in mm: every layer is scaled together, and the saved SVGs carry the new size.
3. **Colours**: shift every colour's hue, saturation and lightness, or swap single colours (the module's theme colours are one click away). The preview updates as you go.
4. **Behaviour**: the knob's angle range, momentary or latching buttons, a light inside, the drop shadow. Drag the knob or click the switch in the preview to try it.
5. **Name and save**: the C++ class name and footprint. Saving writes the SVGs to `res/components/` and the control to the plugin's component library, `design/components.json`, which every module's skin shares.

New controls appear at the top of the palette and in the widget Class field, draw at their real size and get the same overlap and edge checks as Rack's. **Edit** reopens one in the builder; **x** removes it from the library (not while widgets use it). The builder needs the plugin's root folder (the one with `plugin.json`) opened, since it writes there. Rack's component artwork is (c) VCV under CC BY-NC 4.0: copies carry a credit comment and are fine for free plugins; selling a plugin that uses them needs the VCV Library or a licence from VCV. The plugin's generator writes each control's C++ class (in ljomi-systems: gen_skin, into `src/common/CustomComponents.hpp`, which runs when you save the skin).

**The plugin's scripts**: with the plugin's root folder open, the editor runs three of the plugin's own scripts. It loads their logic from the plugin's `tools/core/` each time, so they always match what the plugin has; a plugin without those files simply doesn't get them.

- **gen_skin on Save.** Every **Save** regenerates the module's `<Slug>Skin.hpp`, its published record and `CustomComponents.hpp`, writing only the files that changed. The status bar lists what it wrote. If gen_skin refuses (a published entry was renamed, say), it writes nothing and its errors appear under Problems, marked *gen_skin (last save)*, until the next save.
- **check_panel on the artwork.** Whenever the artwork loads or you click ↻, Problems lists what Rack can't draw: text, embedded images, CSS, filters and the rest, a root that isn't in mm, and artwork past the panel's edges.
- **One-click fixes.** A root saved without units (SVG-Edit does this) gets a **Fix size** button: `check_panel --fix`. Embedded images get **Remove images**: `strip_svg_images`. Each rewrites the artwork SVG and reloads it.

**Theme** (inspector, with nothing selected): add, recolour, rename and delete theme colours and fonts. Renaming updates every `@name` and font reference, and anything still in use can't be deleted. Colour fields elsewhere suggest the theme's `@names` and Rack's stock light colours, with a swatch. Fonts load as real font faces so labels preview in the module's type. Their paths are relative to the plugin root, so either pick the plugin folder (Theme fonts > Plugin folder) or start the dev server with `PLUGIN_DIR=../your-plugin npm run dev` (which serves the plugin's fonts and SVGs).

## Workflow: a brand new module (ljomi-systems)

How the editor fits with a plugin that has a skin generator, using ljomi-systems as the example. The `node tools/...` and `sh build.sh` commands below are the plugin's own scripts: run them from the `ljomi-systems` folder, not from the Rackwright folder. Here's the whole loop:

> An illustrated version of this workflow and the next section, with screenshots and diagrams of how to line up the panel artwork with the controls: [docs/new-module-guide.html](docs/new-module-guide.html) (open it in a browser).

1. **Create the module (once).** From the `ljomi-systems` folder:
   ```
    cd ../ljomi-systems
    node tools/new_module.mjs Delay --hp=10 --desc="Tape delay" --tags=Delay
   ```

    This sets up everything: the skin file, the panel SVG (copied from `tools/templates/panel-<hp>hp.svg` if there is one, else a plain placeholder in the house colours), the `C++` files, a docs page, and the entries in `plugin.json` and the plugin registration. It builds straight away as an empty module. The slug also names the `C++` struct, so use only letters, digits and `_` (`TapeDelay`, not `Tape-Delay`). Add `--dry-run` to see what it would create without writing anything.
2. **Draw the panel artwork.** Edit `res/Delay.svg`, the module's own copy of the template, in your usual tool. Leave `tools/templates/<hp>hp.svg` alone: it's the starting point for every future module of that width, so keep it to what they all share (background, border, logo). Changing a template doesn't affect modules already created.

   You don't have to finish the artwork before laying out the controls. The skin only points at the SVG, and neither tool writes the other's file, so go back and forth. It works best to block out the background and main zones first, place the controls (step 3), then add section panels, dividers and other flourishes around where they ended up. The editor reads the SVG when it loads the skin, so reopen the skin to see your changes. Both measure in millimetres from the top left, so the inspector's coordinates carry straight over to the SVG (as long as its viewBox is in mm; see [Lining up artwork with the controls](#lining-up-artwork-with-the-controls)). If you saved from SVG-Edit, click ↻: Problems offers **Fix size** and **Remove images** for what SVG-Edit leaves behind (or run `node tools/check_panel.mjs --fix res/Delay.svg`).

   Keep text out of the SVG (labels come from the skin), and don't draw the controls themselves, only what sits behind them. The editor lints it under Problems with the plugin's check_panel (`node tools/check_panel.mjs` from the terminal).
3. **Lay out the controls in the editor.** In the Rackwright folder, run `npm run dev`, then click **Open folder…** and pick the `ljomi-systems` folder. Choose `design/delay/Delay.skin.json` from the dropdown. Drag in knobs, jacks and buttons, name them, set ranges and add labels, then **Save**. For your own jacks, knobs, switches or buttons, make them with **+ New control…** first (see Custom components above).
4. **Regenerate the C++ from the skin.** **Save** in the editor does this: it runs gen_skin and writes `src/delay/DelaySkin.hpp` when it changes. From the terminal, in the `ljomi-systems` folder:
   ```
    node tools/gen_skin.mjs design/delay/Delay.skin.json
   ```
5. **Write the behaviour.** In `src/delay/Delay.cpp`, write `process()`, plus a small `add<Class>()` method for any screens you added. Everything about the panel is already done for you.
6. **Build and try it:** `sh build.sh devinstall`, then open Rack.

Repeat steps 3–6 as you go. Before the first release, click **Mark interface as published** in the editor, save (which reruns gen_skin), and bump the version in `plugin.json`. From then on, the controls that shipped are locked; you can still add new ones.

## Lining up artwork with the controls

The panel artwork and the skin share one coordinate system: **millimetres from the panel's top left**. A panel is `hp x 5.08` mm wide and 128.5 mm tall. Whatever X and Y the inspector shows, you can type the same numbers into your SVG editor, and a box drawn there lines up with the control. That only holds when the SVG itself counts in mm.

**The SVG's viewBox must be in mm.** The root `<svg>` of a 10 HP panel should read

```
<svg width="50.8mm" height="128.5mm" viewBox="0 0 50.8 128.5">
```

`width`/`height` give the physical size, and the viewBox says one unit inside the drawing is 1 mm. The editor stretches the artwork over the panel whatever its viewBox, so a panel drawn in other units still *looks* right here. But its coordinates don't match. For example, `viewBox="0 0 150 379.43"` is Rack pixels: 15 per HP, 2.953 per mm. With that viewBox, a box at x = 20 in the SVG editor sits at 6.77 mm, not 20. ljomi-systems' panel templates and `new_module`'s plain panel are in mm, and `node tools/check_panel.mjs` warns about any panel whose viewBox isn't.

**Export SVG… (toolbar): line the artwork up by eye instead of by numbers.** It saves `<slug>-layout.svg`, the panel's size with its viewBox in mm, so it shares the artwork's coordinates. In it, each in its own layer (Inkscape and SVG-Edit both list them):

- **Controls**: every knob, jack, button, light and display at its real size, drawn from the same SVGs Rack uses.
- **Footprints and centres**: a ring for each control's footprint and a cross at its centre; display outlines.
- **Guides**: dashed lines across the whole panel through every control centre and display edge, and the ruler guides you placed in the editor as solid lines. Hover one (or look in the objects list) for its `x = …` / `y = …`.
- **Labels**: the skin's text (shown in your editor's fonts unless the theme fonts are installed).
- **Panel artwork** (off by default): your artwork as the bottom layer, not locked. An SVG artwork is copied in as its own shapes (scaled from its viewBox onto the panel if it isn't already in mm), so you can edit them; other images are embedded as a picture.

To use it, open your panel SVG and the export side by side. In the export, select everything in the layers you want (Edit > Select All in All Layers in Inkscape), copy, switch to your panel, add a new layer on top and **paste in place** (Inkscape: Edit > Paste In Place, Ctrl+Alt+V; SVG-Edit: Edit > Paste in Place). Paste in place keeps the coordinates, so everything lands exactly over the controls. Then draw your recesses, boxes and lines against the rings and guides, and snap to them (Inkscape snaps to path nodes and lines). **Delete that layer before you save the panel**, so it doesn't end up in the module (and the file stays small). Re-export whenever you move controls.

**Where a control sits.** The inspector's X/Y is a control's **centre** (knobs, jacks, buttons, switches, lights, the same as Rack's `create*Centered`). For a display it's the **top-left corner**, with W and H its size. So the box behind a control is centred on its X/Y, and a box behind a display starts at its X/Y.

**Worked example.** Three jacks in a row at Y = 100, X = 10, 20 and 30, with a recessed panel behind them that leaves 6 mm around each jack's centre:

| | x | y | width | height |
|---|---|---|---|---|
| jacks (inspector X/Y) | 10, 20, 30 | 100 | | |
| panel rect (SVG editor) | 10 - 6 = **4** | 100 - 6 = **94** | 30 - 10 + 12 = **32** | **12** |

A section panel around a knob at (15, 40) that should be 20 mm square: x = 15 - 10 = **5**, y = 40 - 10 = **30**, width = height = **20**.

**A working order that keeps them in line:**

1. Pick round numbers for the zones and rows first, e.g. jacks at Y = 100 and 112, columns every 10 mm. Multiples of the editor's grid (0.5 mm by default, set in the inspector with nothing selected) snap exactly.
2. Place the controls in the editor (they snap to the grid), or draw the boxes first and snap controls to their centres.
3. Read each control's X/Y off the inspector and type the box's x/y/width/height into the SVG editor's fields rather than dragging by eye.
4. Reopen the skin in the editor to check, with the grid on. Rack draws the same way.

**SVG-Edit**

- **Editor Preferences > Units & Rulers > Base Unit: keep it at `px`.** With an mm viewBox, SVG-Edit's "px" are the drawing's own units, i.e. mm, and the x/y/width/height fields show the same numbers as the inspector. Don't pick `mm`: SVG-Edit converts with 96 px per inch, so its mm readout would be off by 1.28x.
- **Grid: Snapping on, Snapping Step-Size 0.5** (or whatever the skin's grid is), and turn the grid on from the toolbar.
- **Stroke width:** new shapes start with a 5-unit stroke, which is 5 mm here. Set it to something like 0.3.
- **After every save, click ↻ in the editor and then Fix size under Problems** (or run `node tools/check_panel.mjs --fix res/<Module>.svg` in the plugin). SVG-Edit saves the root as `width="50.8" height="128.5"` with no units and no viewBox. Rack reads that as pixels and draws the panel a third of its width. `--fix` puts back `width="50.8mm" height="128.5mm" viewBox="0 0 50.8 128.5"`. Without the fix, check_panel reports this as an error. The canvas won't show the problem, because it stretches the artwork to fit, but Problems does.
- SVG-Edit rounds coordinates to 0.01 mm when it saves. That's fine for panels.

**Inkscape**: Document Properties: display units mm, and scale 1 user unit per mm (it keeps the viewBox in mm, so nothing needs fixing). Use the X/Y/W/H toolbar fields. Inkscape measures W/H including the stroke by default (visual bounding box), so either set Preferences > Tools > Bounding box to *Geometric*, or allow for the stroke.

## Layout

- `SPEC.md`: the skin file format.
- `schema/skin.schema.json`: JSON Schema for it.
- `src/core/`: types, `check.ts` (semantic rules) and `validate.ts` (schema + check), shared by the CLI and the editor.
- `src/editor/`: the editor UI (React + Vite).
- `tools/validate.mjs`: CLI validator (`node tools/validate.mjs <file> [--against=<older>]`; Node >= 22.18).
- `examples/Racker.skin.json`: the example the editor opens on, a made-up 24 HP filter with a few knobs and jacks.
`npm run validate` checks the example, `npm test` runs the unit tests (Node's test runner), and `npm run build` type-checks and builds.
