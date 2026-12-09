# Print Optimisation

Status: Phase 0 design notes. Implementation is Phase 6.

## Principle
Print non-critical geometry as fast as safely possible and fine details at the best practical quality for the chosen printer + nozzle. Objective: minimise print time subject to constraints on dimensional accuracy, detail reproduction and strength.

## Inputs
- Semantic feature tags carried from the geometry engine: backing, raised outline, raised text, engraved detail, root fillet, cutter wall, cutter blade, gripping lip, handle, handle recess, small structural detail.
- Geometric analysis: local feature width (medial-axis based, from Phase 2), Z extents of each feature, overhangs, smallest radius.
- Printer + nozzle + filament (catalog, Phase 5).

Regions are derived from the geometry every time it changes, never from fixed Z numbers. Example derivation for a debossing stamp: fast region `0 … backing − transition`, precision transition `backing − transition … backing`, detail region `backing … backing + detail`, where `transition` defaults to one or two fine layers (spec example: 3.8–4.0 mm).

## Mechanisms in Bambu Studio (to verify against 02.09 in Phase 6/7)
| Mechanism | Expected use | Verified? |
|---|---|---|
| Per-object process settings | Cutter / handle fast, stamp detailed | no |
| Height range modifiers (layer height + some settings) | Fine layers over raised detail | no |
| Modifier meshes (part-level settings) | Small-perimeter speeds on detail region | no |
| Variable layer height | Alternative to height ranges | no |
| Per-object extruder (X2D) | Assign 0.4 vs 0.2 nozzle per object (only if mixed diameters become supported) | no — currently unsupported |

## Strategies
Maximum Speed · Balanced · Maximum Detail · **Intelligent Cookie Cutter (default)** · Custom.

## External recommendation: supplied video
- URL: https://youtu.be/vPfoNLJc9ZU — title "Almost Nobody Uses This Slicer Setting - But It Can Make Walls MUCH Cleaner".
- 2026-12-09: only the title was reachable by automated fetch; description, chapters and transcript were not. **No recommendations have been extracted and none are assumed.** Action: ask the owner for the setting shown, or retry with a transcript source in Phase 6.
