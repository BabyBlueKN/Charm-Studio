# Bambu Lab Compatibility

Status: Phase 0 research. Nothing here is validated by slicing yet; Phase 7 adds real load/slice evidence.

## Installed reference
- Bambu Studio **02.09.02.62** at `C:\Program Files\Bambu Studio` on the development machine (checked 2026-12-09).
- System profiles: `resources\profiles\BBL\{machine,process,filament}\*.json`. These are the authoritative source for preset names, setting ids and limits for the installed version. The catalog in Phase 5 is generated from these files, with version tracking.

## Priority configurations

### Bambu Lab A1 + 0.2 mm nozzle
- Preset exists: `Bambu Lab A1 0.2 nozzle.json`. Single extruder.

### Bambu Lab X2D + 0.2 mm main + 0.4 mm auxiliary
- Machine model `Bambu Lab X2D` lists nozzle diameters 0.4 / 0.2 / 0.6 / 0.8.
- Preset `Bambu Lab X2D 0.2 nozzle.json` (setting_id GM046) declares `nozzle_diameter: ["0.2","0.2"]`: **both extruders the same size**. Layer height 0.04–0.14 mm for that preset. There is no installed preset with mixed diameters.
- Bambu forum (Dec 2026): Bambu staff state mixed-diameter printing is available on H3C and "coming" to H2D, H2C and X2D; no date confirmed. Users report Studio blocks mixed sizes today. Sources: [announcement thread](https://forum.bambulab.com/t/mixed-nozzle-size-printing-is-coming-to-h2d-h2c-and-x2d/261957), [X2D 0.2 + 0.4 question](https://forum.bambulab.com/t/can-x2d-support-0-2mm-main-and-0-4mm-aux-nozzle/255279), [deeper dive](https://forum.bambulab.com/t/a-deeper-dive-into-our-mixed-nozzle-solution-for-different-layer-heights/262427).

**Conclusion today:** the spec's §15.4 mixed-nozzle default workflow cannot be exported as a single native job for the X2D in Studio 02.09. Planned fallbacks, in order:
1. Both nozzles 0.2 mm (supported preset) with per-object filament/extruder assignment and height-range layer settings.
2. Separate build plates: cutter + handle plate on a 0.4 mm configuration, stamp plate on 0.2 mm.
3. When Studio adds mixed diameters for X2D, enable the native workflow behind a version check.
The UI will state which one is used and why.

## 3MF project format (partly verified in Phase 6; full export is Phase 7)
- Bambu project 3MF = 3MF core (main model with components pointing to `3D/Objects/object_N.model`) + `Metadata/model_settings.config` (object names, extruder, per-object settings, parts, plates), `Metadata/layer_config_ranges.xml` (height ranges per object, 1-based object index), `Metadata/project_settings.config` (full JSON configuration) and `Metadata/slice_info.config`. Read from the Bambu Studio source (`bbs_3mf.cpp`, AGPL-3.0; reference only, no code copied).
- `packages/bambu3mf` writes this minimal form. Bambu Studio 02.09.02.62's CLI (`bambu-studio.exe --slice 0 --outputdir <dir> <file.3mf>`) loads and slices it for the A1 0.2, X2D 0.2 and X2D 0.4 configurations (Phase 6 comparisons). The CLI reports through `result.json` and prints nothing.
- Required: `filament_colour` in `project_settings.config` (without it: "The input model file to the slicer can not be parsed"); without `project_settings.config` the CLI crashes.
- Still to do in Phase 7: building the full configuration in the browser, thumbnails, reopening in the GUI to confirm settings were kept, not silently reset.

## Version tracking
| Studio version | Status |
|---|---|
| 02.09.02.62 | Reference version for Phase 5–7 development |
