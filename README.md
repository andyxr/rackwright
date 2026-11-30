# rack-skin-editor

A drag-and-drop editor for designing VCV Rack module panels **before** the module is built: start from your
artwork, drop real Rack components onto it, name them, set the theme, and save a skin file. A plugin's own
generator turns that file into the module's C++ scaffolding, so the panel you designed is the module you build.

Status: the file format is drafted ([SPEC.md](SPEC.md)); the editor itself isn't built yet.

## Layout

- `SPEC.md`: the skin file format.
- `schema/skin.schema.json`: JSON Schema for it.
- `tools/validate.mjs`: schema + semantic checks (references, overlaps, panel bounds, published-interface rule).
- `examples/Tracker.skin.json`: a real 42 HP module in the format.

```
npm install
npm run validate
```

## Plan

1. Spec + validator (this).
2. Editor: load artwork, choose HP, component palette from Rack's ComponentLibrary, drag/snap/align,
   inspector for interface entries, labels, theme; live validation; save/load skin files.
3. Plugin-side generator (lives in each plugin repo, since it knows that plugin's conventions).
