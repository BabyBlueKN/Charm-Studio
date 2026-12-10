# Print Optimisation

Status: implemented in Phase 6 (`packages/printopt`, Optimise tab). The export that carries the plan into a full Bambu Studio project is Phase 7.

## Principle
Print non-critical geometry as fast as safely possible and fine details at the best practical quality for the chosen printer + nozzle. Objective: minimise print time subject to constraints on dimensional accuracy, detail reproduction and strength.

## Feature regions (`printopt/features.ts`)
Regions come from each part's own parameters and exact height every time the geometry changes, never from fixed Z numbers. Each region has a class: **structural** (fast), **precision** (fine layers, careful walls) or **dimensional** (normal layers, slow walls, so fits stay accurate).

| Part | Regions (bottom to top), defaults in brackets |
|---|---|
| Debossing stamp | handle recess `0 … recess depth` dimensional [0–1.6]; backing structural [1.6–3.8]; backing transition precision `backing − 0.2 … backing` [3.8–4.0]; raised detail precision [4–7] |
| Embossing stamp | recess dimensional; backing structural; transition precision `floor − 0.2 … floor`; engraved detail precision `floor … top` (floor = backing − depth) |
| Cutter | gripping lip structural `0 … lip height` [0–3]; wall structural; blade precision from where the wall has thinned to within 0.5 mm of the edge [15.75–20] |
| Handle | base dimensional `0 … base thickness` [0–1.5] (fits the stamp's recess); body structural |
| 3D text | precision throughout |
| Imported profile | precision throughout ("fine detail") |
| Other solids | structural |

A part that is not upright (rotated about X or Y, or mirrored in Z) gets one structural region and a note, because its feature heights no longer match Z. Transition thickness (0.2 mm) and blade margin (0.5 mm) live in `printOptDefaults`.

## Strategies (`printopt/strategy.ts`)
All presets come from Bambu Studio's own process profiles for the chosen printer and nozzle (catalog, 265 presets).

| Strategy | What it does |
|---|---|
| Maximum Speed | Coarsest non-"High Quality" preset everywhere. |
| Balanced | The printer's default preset everywhere. |
| Maximum Detail | Finest "High Quality" preset everywhere, plus slicing resolution 0.004 mm. |
| **Intelligent Cookie Cutter (default)** | Structural: coarsest non-HQ preset with layer ≤ 0.6 × nozzle. Precision: finest HQ preset with layer ≥ 0.3 × nozzle, applied as height ranges with that preset's layer height, speeds and line widths. Dimensional: structural layers with the precision preset's outer/inner/small-perimeter speeds. |
| Custom | Intelligent, with the user's own structural and precision layer heights (within the machine's limits). |

Layer heights inside each range are the largest whole-layer division not above the target, so range boundaries (1.6, 4.0, 7.0 mm by default) are printed exactly. Ranges thinner than the machine's minimum layer merge into the range below. Settings are written only where they differ from the base preset.

### Mixed nozzles
Two-nozzle printers get a nozzle plan: the spec's wanted nozzle per feature (§15.4), the nozzle actually used, and why. Bambu Studio 02.09 has no preset mixing 0.2 and 0.4 mm on the X2D, so the plan prints everything with the nozzle size fitted and offers alternatives (a separate plate/job for cutter and handle with 0.4 mm nozzles; two filaments with 0.2 mm nozzles).

## Bambu Studio mechanisms (verified with Bambu Studio 02.09.02.62 CLI, Phase 6)
| Mechanism | Use | Verified |
|---|---|---|
| Per-object settings (`model_settings.config` object metadata) | Layer height and region settings per part | yes: sliced G-code uses them |
| Height ranges (`Metadata/layer_config_ranges.xml`) | Fine layers and slow walls over detail | yes: layer Z values land on 1.6 / 4.0 / 7.0 mm; detail outer walls at 60 mm/s while backing walls run faster |
| Per-object extruder | Filament per part | written; per-nozzle size split not possible (see above) |
| Variable layer height, modifier meshes | Not used | — |

Bambu Studio refuses a project ("can not be parsed") whose `project_settings.config` lacks `filament_colour`, and the CLI crashes without that file at all; found by bisecting keys.

## External recommendation: supplied video
- Source: Factorian Designs, "Almost Nobody Uses This Slicer Setting - But It Can Make Walls MUCH Cleaner" (https://youtu.be/vPfoNLJc9ZU, 2026-09-16, licensed CC BY). Read through YouTube's own transcript panel in a browser on 2026-12-10 (automated fetches only reached the title in Phase 0).
- Recommendations: slicing resolution 0.012 mm is the usual floor and 0.004 / 0.003 mm suit current printers (0 or 0.002 mm caused skipped moves at speed); slice gap closing radius 0.01 mm for clean meshes instead of Bambu's 0.049 mm; arc fitting depends on the printer (off for Bambu's newer printers and Klipper); export fine meshes from CAD.
- Applied: slice gap closing radius 0.01 mm on parts with fine detail (not under Maximum Speed); resolution 0.004 mm only under Maximum Detail (finer resolution makes larger G-code); arc fitting left to Bambu's printer preset (X2D already off, A1 on). Values in `printOptDefaults` with this source cited.

## Plates with more than one filament (Phase 7)

Bambu Studio adds a prime tower to a plate that uses more than one filament and then requires every object on the plate to have the same layer heights. `primeTowerGroups(project, plateOf)` lists such plates; `planPrint(…, shared)` gives their parts one set of height ranges, made by `mergeRegions`: at every height the most demanding region of any part on the plate, with every part's boundaries kept, so each part's critical heights (recess, backing top, detail top, handle base) still land on a layer. Each part gets the list cut at its own top. A part may then print with finer layers where another part needs them, which costs time; putting differently coloured parts on separate plates avoids it. The plan's notes say when this applies.
