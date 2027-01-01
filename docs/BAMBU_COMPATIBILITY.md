# Bambu Lab Compatibility

Status: Phase 7. The project export is checked by loading and slicing exported files with the installed Bambu Studio's command line (evidence in TEST_RESULTS.md, Phase 7).

## Installed reference
- Bambu Studio **02.09.02.65** (file version of `bambu-studio.exe`, read 2026-12-10) at `C:\Program Files\Bambu Studio` on the development machine. Docs before Phase 7 said 02.09.02.62; whether it updated itself in between cannot be told now.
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

### Bambu Lab H3C
Nine tools, one at a time on the head, each fed by its own slot. What is known of it and from where: [H3C_FACTS.md](H3C_FACTS.md).

## 3MF project export (Phase 7)

### What the file contains
- 3MF core (main model with components pointing to `3D/Objects/object_N.model`) + `Metadata/model_settings.config` (object names, extruder, per-object settings, parts, plates with `filament_map_mode` / `filament_maps`), `Metadata/layer_config_ranges.xml` (height ranges), `Metadata/project_settings.config` (the complete configuration) and `Metadata/slice_info.config`. Layout read from the Bambu Studio source (`bbs_3mf.cpp`, AGPL-3.0; reference only, no code copied) and from projects Bambu Studio saves.
- Every visible solid part, from the exact B-rep tessellated at 0.005 mm, centred on its footprint with its lowest point on the plate; placed at its position on its plate.
- Plates are laid out on Bambu's grid (`PartPlate`): columns = ⌈√n⌉ by Bambu's rounding rule, plate origin (col × width × 1.2, −row × depth × 1.2). The app keeps plates in one row, so each part is moved onto Bambu's grid.
- Filaments: every filament slot of the project in order (Bambu filament n = slot n). Bambu products use their own preset for the printer and nozzle; custom filaments use Bambu's Generic preset for the same material and printer, with their own temperatures, bed temperature, density and flow. A filament without a preset for the printer, or a custom material Bambu has no general preset for, is refused; nothing falls back to another material. Other vendors' filaments (W-22) that Bambu Studio has its own preset for use it by name; the rest are written as a project preset: the base preset's full values with the vendor's on top, under the filament's own name ("Polymaker G-Flex PETG @BBL A1"), `inherits_group` empty. Bambu Studio's command line keeps those values (`tools/bambu/check-filaments.ts`); how its window lists such a preset was not looked at. A project without filaments is exported with Bambu PLA Basic (Jade White) and a warning.
- Per-part settings and height ranges come from the print plan (PRINT_OPTIMIZATION.md).

### Configuration
- Bambu Studio needs the complete resolved configuration in the project: with preset names only, its command line crashes. The app therefore bundles Bambu's own preset files (`packages/catalog/data/bambu-presets.json`, 2.4 MB, 169 kB gzip, loaded only when exporting) and resolves them like Bambu: the inherited parent first, then the `include` templates, then the preset's own keys.
- Project format, learned from what Bambu Studio writes: filament settings listed in `filament_options_with_variant` (PrintConfig.cpp) keep one row per extruder variant per filament, with `filament_extruder_variant` and `filament_self_index`; other filament settings have one value per filament; `inherits_group`, `different_settings_to_system`, `name: project_settings`, `from: project`.
- Checked against Bambu Studio's own merge (its CLI building a project from the same preset files): X2D 0.2 all 453 shared keys equal; A1 0.2 449 equal. The A1 difference: the CLI lowers `machine_max_acceleration_x/y/travel` to 6000 when it builds a project from loose files, while the presets say 12000 / 12000 / 9000; the export keeps the preset values, and Bambu Studio keeps them when it opens the export (its G-code has `M201 X12000 Y12000`).
- 12–13 keys from Bambu's preset files are not used by this Bambu Studio version and are dropped when it saves (`adaptive_layer_height`, `extruder_clearance_radius`, `extruder_height_gap`, `filament_contact_safe`, `filament_emission_safe`, `filament_ingredients_safe`, `filament_long_retractions_when_ec`, `filament_retraction_distances_when_ec`, `layer_time_smoothing`, `layer_time_smoothing_threshold`, `only_one_wall_top`, `wall_infill_order`, and on the X2D `deretract_speed_extruder_change`). They are written as the presets have them and are harmless.
- A filament preset without a setting adds no value for it (Bambu does the same; seen with `pre_start_fan_time`, which Generic PLA leaves out).

### Plates with more than one filament
- Bambu Studio adds a prime tower to a plate that uses more than one filament, and then refuses to slice unless every object on that plate has the same layer heights ("The prime tower is only supported if all objects have the same variable layer height", `Print::validate`; the CLI reports only "There are some incorrect slicing parameters"). The print plan gives the parts of such a plate one set of height ranges that keeps every part's boundaries (`printopt.primeTowerGroups`, `mergeRegions`). The export refuses a plan that does not.
- **Printed by object, a plate has no prime tower**, also when `enable_prime_tower` is on (sliced 2026-12-22, `tools/bambu/purge-piece-test.ts`). "Flush into infill" and "into support" do nothing then either, as its own tooltips say. A skirt is printed on the first layer only, once for the plate (`skirt_per_object` was not tried).
- **Which area of an object is printed first on a layer**: each separate area counts as one point of its outline, the two nearest ends are joined again and again, and the chain starts at the end that was joined last; of two areas alone it is the one further back. So a purge piece in the same object is printed first after every change when it stands further from the part than the longest step within the part, and, on layers where the part is one area, with all of it behind that area: which point of an outline counts is not known, and a piece that only reached further back was printed second on 43 of 530 changes of a real figure. The piece itself must stay one area on every layer: a gap between two of its columns made the part the last one joined, on 94 of 935 changes. A painted face that is nearly flat keeps its colour through the solid layers below it (five at 0.2 mm), so the piece needs that colour there too. Read in the public source, then sliced: first on every layer in all 100 random layouts that follow the rule, and in about half of those nearer. Support of the object is printed before both.
- **Room for the head by object** (machine presets, mm): around a part 73 on the A1, 60 on the X2D, 68 on the P1S, 96 on the H2D. In a row along x only the part printed last may be higher than the rod (25 on the A1, 32.8 on the X2D). Only the last part of a plate may be higher than the lid (133 on the X2D). The parts are printed in the order of the file. `print_sequence` can be set for a single plate in `model_settings.config`.
- The tower position is per plate (`wipe_tower_x/y`). Without it Bambu uses (15, 220), where a tower for 20 mm parts runs off a 256 mm plate ("Found G-code outside of the printable area"). The export places it like Bambu's GUI: as close as possible to the printer's `default_wipe_tower_pos`, inside the area every nozzle reaches, clear of the parts and excluded areas, reserving 60 × 60 mm plus brim and 3 mm clearance (Bambu's real towers measured in its G-code: 44–51 mm square for these sets). A plate without room for it is refused with a message.

### How it is checked
`tools/bambu/check-export.ts` (run by `npm run validate` when Bambu Studio is installed) builds goat cookie sets as the app does, exports them, and has Bambu Studio load, slice every plate and save its own project; it also slices the file the browser test downloads. `tools/validate/bambu_export.py` then compares the two files independently (objects, positions to 0.01 mm, triangles, extruders, per-object settings, plates, height ranges, project settings, filament ids and colours, G-code per plate and the Z of the stamp's critical heights).

### Not done
- Thumbnails (Bambu shows a blank preview until the project is sliced once).
- Only the command line was used: the GUI was not opened on an export, so GUI-only checks (for example its filament compatibility pop-ups) are not covered.
- One strategy per project; per-plate printers are not supported by Bambu projects.

## Print settings of an opened 3MF (W-26d)

Read by `packages/io/src/slicerSettings.ts` (texts to names and values, with limits), explained by `apps/web/src/printing/fromFile.ts`, planned by `packages/printopt/src/fromFile.ts`, saved by the same export as every design. Learned from projects the installed Bambu Studio saved; no code copied.

- **What is used is a list** (`PRINT_SETTINGS`, `FILAMENT_SETTINGS` in `packages/printopt/src/printSettings.ts`), each with its range or its words. Bambu Studio quietly puts another value in place of a word it does not know (`rectilinear` as a filling becomes `cubic`), so an unknown value is never written: it is named as not used. `tools/bambu/check-file-settings.ts` gives Bambu Studio every setting and word of the list.
- **Height ranges** (`layer_config_ranges.xml`) belong to an object by its place in the build list (1 is the first), not by its object number. Heights are measured from the bottom of the object.
- **What the maker changed** is in `different_settings_to_system`: the print profile, each filament, the printer. It is only used to decide what to list by name. It is not trusted for code: every G-code text is compared with Bambu Studio's own preset.
- **Printer-bound settings** (speeds, accelerations, line widths, filament changes, code) are only used with the printer and nozzle the file was made for.
- **Parts of one object** are saved as one object again while they stand on one plate, because Bambu Studio drops every object to the plate.
- **OrcaSlicer** is not installed here. Its different names for the same thing (`rectilinear`, `organic`, single values in place of lists) come from its public documentation and general knowledge, not from a file it saved.

## An opened 3MF saved again (W-26e)

`tools/bambu/check-round-trip.ts` opens a project, saves it with the app's own code, slices both with Bambu Studio's command line and compares them plate by plate. Its 24 projects are made in code (`tools/bambu/roundTripCases.ts`); `--file x.3mf` takes any other. Learned from files the installed 02.09.02.65 saved and from what it sliced; no code copied.

- **Painting** is one text per triangle in `paint_color`, `paint_supports`, `paint_seam` or `paint_fuzzy_skin`: hexadecimal digits, read from the end. A digit says into how many pieces a triangle is split, or what a piece is painted with (1 to 16: a filament; for supports, seams and rough skin 1 asks and 2 forbids). The pieces depend on the order of the corners, so a mirrored part is written mirrored, with a matrix that turns it back.
- **Coordinates decide where a seam starts.** Moving the origin of an object by a rounding error changed 14 % of the G-code lines of a plain part. Objects of an opened file keep the origin they had, and numbers are written as short as they were.
- **Copies** are further `<item>` lines of one object. Written as objects of their own, two copies that print by object take another path and another time (4m22 became 5m38).
- **Helper shapes** are parts with `subtype` `modifier_part`, `negative_part`, `support_blocker` or `support_enforcer`.
- **Heights:** `layer_heights_profile.txt` (height and thickness in turn, by the place of the object in the build list), `brim_ear_points.txt` (format 1: x, y, z, radius, from the middle of the object, z too), `custom_gcode_per_layer.xml` (type 1 pause, 2 filament, 4 code; a new line has to be written as `&#10;`).
- **A list of heights is dropped without a word** when it ends more than 0.001 mm above or below the top of its object, counted from the plate, or when its first layer is not the `initial_layer_print_height` of the file; usual even layers are printed then. A raft, a spiral or printing by object does not drop it. `startAt` and `endAt` in `packages/bambu3mf/src/finalJob.ts` keep to that; `tools/bambu/layer-lists.ts` slices made-up shapes and compares the layers.
- **Plates:** `bed_type`, `spiral_mode`, `first_layer_print_sequence`, `other_layers_print_sequence` in `model_settings.config`; the place of the prime tower by plate in `wipe_tower_x/y`.
- **Names of build plates:** it knows Cool Plate, Engineering Plate, High Temp Plate, Textured PEI Plate and Supertack Plate. Any other word is quietly read as **Cool Plate**. The catalogue's name "Smooth PEI Plate / High Temp Plate" is such a word: a project with it was sliced for a Cool Plate, 35 °C in place of 65 °C for PLA. Every project is now written with the word it knows (`plateInFile` in `packages/catalog`); `tools/bambu/check-plates.ts` slices one block on each plate.
- **Layers thinner than the nozzle's least:** a height range must not ask for them. 5 mm at 0.08 mm is 63 layers of 0.079 mm when every layer has to fit; the planner now makes 62 of 0.081 mm (`layersFor` in `packages/printopt`). Before, it dropped the range and the zone was printed coarse.
- **Two filaments on a plate:** all parts get the same layer heights, so a handle there cannot have its own (`primeTowerGroups`).
- **Reading G-code back** (`tools/bambu/cookieFacts.ts`): it marks where a part starts and stops only when a plate has several; a change of filament on the X2D is `T0 H-1`; temperatures may be `M104 M S240` or `M104 T1 S235 N0`; `filament_nozzle_map` counts from 0 there and from 1 in the project.
- **It does not always slice the same way twice.** Rough skin is drawn at random (two runs of one file share two thirds of their lines), and a plate with several filaments can differ in a few per cent of its lines and a second or two.

## 3MF writer history
- Phase 6 built the minimal writer used for slicer comparisons; `filament_colour` is required (without it: "The input model file to the slicer can not be parsed"), and without `project_settings.config` the CLI crashes.

## Version tracking
| Studio version | Status |
|---|---|
| 02.09.02.65 | Reference version for Phase 7 (load, slice and re-save of exports); profiles 02.09.00.89 |
| 02.09.02.62 | Version recorded for Phases 5–6 |
