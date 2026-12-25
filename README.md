# Rackwright

A drag-and-drop editor for VCV Rack module panels. Start from your artwork, place Rack's components (or your plugin's own) on it, and save a skin file that your plugin's own generator turns into C++.

**[Read the guide](https://andyxr.github.io/rackwright/new-module-guide.html)**: setting up a module, lining up artwork with the controls, the editor's features, generating code and releasing. Its source is [docs/new-module-guide.html](docs/new-module-guide.html).

**[Watch the video tutorials](https://www.youtube.com/playlist?list=PLbsFbDutvfoM)** on YouTube.

[![The Rackwright editor: the component palette on the left, the Racker example panel on a millimetre grid in the middle, and the inspector for the selected IN jack on the right](docs/img/editor-select-jack.png)](https://andyxr.github.io/rackwright/new-module-guide.html)

## What it does

**Line things up by dragging.** Smart guides snap to centres, edges and even spacing, and show the gaps in mm.

![Dragging the DRIVE knob: a pink line runs through the centres of four knobs, with 12.48 marked in each of the equal gaps](docs/img/aid-smart-guides.png)

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/img/aid-rulers.png" alt="Rulers in mm along the top and left of the canvas, with guides through the FREQ knob and a third guide being dragged at y 66.04"><br>
      <b>Rulers and guides</b><br>Measured in mm from the panel's top left, so they match your SVG editor.
    </td>
    <td width="50%" valign="top">
      <img src="docs/img/component-callout.png" alt="RoundBlackKnob enlarged beside its palette tile, with its footprint, its travel and a 10 mm scale bar"><br>
      <b>Real sizes</b><br>Alt-click a component to see its size, footprint and knob travel.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/img/swap-class.png" alt="The Swap class window for the FREQ knob, with tiles for Rack's knobs, buttons and switches"><br>
      <b>Swap class</b><br>Try another knob, button or switch. Id, position, name and labels stay.
    </td>
    <td rowspan="2" width="50%" valign="top">
      <img src="docs/img/preview.png" alt="The Racker panel in Preview with its knobs turned, and a readout below showing MODE_PARAM, raw 2, High-pass"><br>
      <b>Preview</b><br>Turn the controls and see the values your code will read, before you write any.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/img/aid-menu.png" alt="The right-click menu over three selected jacks, with duplicate, group, add labels, swap class, and align and distribute buttons"><br>
      <b>Work on several at once</b><br>Right-click a selection to group, label, swap, align or distribute it.
    </td>
  </tr>
</table>

## If you use a coding agent

Paste this prompt into an agent that can run commands on your computer, such as Claude Code, Codex or Cursor.

<details>
<summary><b>Show the setup prompt</b></summary>

```
Set up Rackwright, a panel editor for VCV Rack modules, on this computer.

1. Check that git and Node 22.18 or later are installed. If not, tell me what's missing and ask before installing anything.
2. If we're not already in a clone of it, clone https://github.com/andyxr/rackwright.git. Read its README.md, then run npm install in it.
3. Find my VCV Rack 2 install (Free or Pro). RACK_DIR must be the folder that contains res/ComponentLibrary. Usual places:
   - Windows: C:/Program Files/VCV/Rack2Free or Rack2Pro
   - Mac: /Applications/VCV Rack 2 Free.app/Contents/Resources (or "Pro")
   - Linux: wherever I unpacked Rack, so search my home folder
   Check that res/ComponentLibrary is really there. If you can't find it, ask me.
4. Ask me for the path to my plugin's root folder (the one with plugin.json). That's PLUGIN_DIR. If I don't have one yet, leave it unset.
5. Start "npm run dev" in the background with those variables set, using the right syntax for my OS and shell. Set them for this command only: don't edit my shell profile or system settings unless I say so.
6. Check that it works: /rack/RoundBlackKnob.svg on the dev server should return an SVG, not an HTML page. If it returns HTML, RACK_DIR is wrong.
7. Give me the address to open in Chrome or Edge, and the exact command to start Rackwright again next time, with the variables included.
```

</details>

To set it up yourself, follow the steps below.

## Run it

You need [Node](https://nodejs.org) 22.18 or later, Chrome or Edge (the editor opens and saves folders with the File System Access API), and VCV Rack installed.

Brave turns that API off by default, which leaves **Open folder…** disabled. To use Brave, set `brave://flags/#file-system-access-api` to Enabled and relaunch it.

```
git clone https://github.com/andyxr/rackwright.git
cd rackwright
npm install
npm run dev
```

Open http://localhost:5173. It starts on Racker, a made-up example module. To work on your own, click **Open folder…** and pick your plugin's root folder, the one with `plugin.json`.

Two environment variables for `npm run dev`:

- `RACK_DIR`: the Rack folder that contains `res/ComponentLibrary`, where the component artwork is read from. The default is `C:/Program Files/VCV/Rack2Free`, so set it on a Mac or Linux, or if Rack is installed elsewhere. If the folder isn't found, components draw as placeholders.
- `PLUGIN_DIR` (optional): your plugin's folder, so its fonts and SVGs load without picking the folder in the browser. It doesn't open your skins, and has no effect on the **Open folder…** button.

Rack 2 Free on a Mac (for Pro, use `VCV Rack 2 Pro.app`):

```
RACK_DIR="/Applications/VCV Rack 2 Free.app/Contents/Resources" PLUGIN_DIR=../your-plugin npm run dev
```

On Linux, use the folder you unpacked Rack into:

```
RACK_DIR=~/Rack2Free PLUGIN_DIR=../your-plugin npm run dev
```

On Windows, in PowerShell (skip the `RACK_DIR` line if Rack 2 Free is in its default folder):

```
$env:RACK_DIR = "D:/VCV/Rack2Free"
$env:PLUGIN_DIR = "../your-plugin"
npm run dev
```

PowerShell keeps these set until you close the window.

## The plugin's scripts: not yet available!

Rackwright can run three scripts from your plugin. **They don't come with Rackwright yet**: they currently live in the Ljómi Systems plugin. Without them you can still design panels and save skins, but you generate the C++ and check the artwork yourself.

With your plugin's root folder open, the editor looks for these files in it:

| File | Exports | What the editor does with it |
|---|---|---|
| `tools/core/gen_skin.mjs` | `genSkin` | On every **Save**, generates the module's C++ from the skin and writes the files that changed. If it returns errors, nothing is generated and they appear under Problems. |
| `tools/core/check_panel.mjs` | `lintPanel`, `fixRoot` | When the artwork loads, lists what Rack can't draw under Problems. **Fix size** repairs an SVG root saved without units. |
| `tools/core/strip_svg_images.mjs` | `stripImages` | **Remove images** deletes embedded images from the artwork. |

The last two work as a pair: the editor needs both. To write your own, use plain JavaScript modules with no Node imports, since they run in the browser. The function signatures are in [src/editor/pluginTools.ts](src/editor/pluginTools.ts), and [SPEC.md](SPEC.md) describes the skin a generator reads.

## Development

- `npm test` runs the unit tests, `npm run build` type-checks and builds, and `npm run validate` checks the example skin.
- `node tools/validate.mjs <file> [--against=<older>]` checks any skin, optionally against a released version.
- The skin format is in [SPEC.md](SPEC.md), with a JSON Schema in [schema/skin.schema.json](schema/skin.schema.json).

## Component artwork licence

Rack's component artwork is © VCV, licensed CC BY-NC 4.0. Custom controls you build from it are fine in free plugins, with the credit comment their SVGs carry. To sell a plugin that uses them, you need the VCV Library or a licence from VCV.
