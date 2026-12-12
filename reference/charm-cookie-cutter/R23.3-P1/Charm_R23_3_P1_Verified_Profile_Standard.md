# Charm Cookie Cutter Standard — R23.3-P1

**Mandatory printer-specific profile and 3MF release gate**  
Adopted December 12, 2026. Applies to R23.3 with Handle V3 Straight Recess / Friction Fit and all subsequent designs. This amendment takes precedence over earlier print-profile instructions. It does not revise artwork, cutter geometry, handle geometry, DuoLock geometry, or mechanical fit qualification.

## 1. Profile source and completeness

- Begin with a complete native project saved by the installed Bambu Studio version for the exact printer and nozzle configuration, or resolve all official system machine, process and filament preset inheritance/include chains using that same version's profile bundle. Record version, preset names, IDs, source and overrides. Do not use a partial project configuration as a production preset or rely on a material name to supply missing settings.
- Preserve all effective machine-specific and filament-specific settings, including start/end/change G-code, material ID, type, vendor, filament diameter, nozzle temperatures (first, other, min/max), supported bed temperatures (first/other), cooling including bridges and slowdown, flow ratio, per-extruder volumetric limits, retraction, wipe, calibration and pressure advance where applicable. Preserve the exact extrusion variant order and array cardinalities from the native schema; do not flatten or guess arrays. Keep calibrated overrides explicitly identified and compatible with the actual spool.
- Verify physical printer, nozzle sizes, direct-drive/Bowden variants, filament IDs, colors, tool/part assignments, and build plate. Keep A1 and X2D machine settings separate. Never copy X2D start or tool-change G-code to A1. For the current Wattson job, four X2D stamps and separate A1 PETG hardware remain the approved layout; other projects may specify another hardware material or printer.
- Use native enum identifiers, including `zig-zag` for Rectilinear sparse infill where supported by the installed schema. Check all object and height-range overrides and preserve intended print process separately from material settings.

## 2. Release gates (record PASS / FAIL / NOT RUN)

1. Static audit: complete resolved preset provenance, schema and enum checks, temperature/material sanity, array indexing, geometry and part mapping, and explicit list of deviations from official profiles.
2. Native round trip: reopen/save with matching Bambu Studio, reject replaced-value warnings, and compare effective printer, process and material settings. A valid ZIP or mesh is not a validated slicer project.
3. Slice: verify actual extrusion and bed temperatures in the generated G-code (distinguish startup/standby from active extrusion), physical tool assignment, widths, layer heights, tool changes, build bounds, support-free bridges and material flow. For X2D mixed nozzle jobs, additionally run the mixed-nozzle utility and require its validator to pass; never override a failed validator or double-scale widths. Inspect the final generated job rather than relying on its unsliced project settings alone.
4. Physical qualification: test filament and fit/strength, including Handle V3 and DuoLock as required. No claim of production readiness unless the relevant gates pass.

If no complete compatible native profile or slicer is available, supply a clearly labeled geometry-only 3MF and process targets, instruct the operator to select the native printer and filament presets, and report what remains unverified. Do not synthesize a partial 3MF and label it as a verified production project.

## 3. Reference values for the current Wattson job

These are values checked against the public Bambu Studio system profile source on December 12, 2026, not a guarantee of equivalence to the user's installed profile bundle or specific filament calibration. Use the actual spool's compatible preset.

| Field | X2D AUX white PLA Basic | X2D MAIN yellow PLA Tough+ | A1 Generic PETG baseline |
|---|---|---|---|
| Filament ID | GFA00 | GFA10 | GFG99 |
| Native filament preset | Bambu PLA Basic @BBL X2D 0.4 nozzle | Bambu PLA Tough+ @BBL X2D 0.2 nozzle | Generic PETG @BBL A1 |
| Physical nozzle | 0.4 mm standard Bowden | 0.2 mm standard direct drive | 0.4 mm |
| Nozzle first/other | 220/220°C | 245/245°C | 255/255°C |
| Textured PEI first/other | 55/55°C | 55/55°C | 80/80°C |
| Flow ratio | 0.98 | 1.0084 | 0.95 |
| Standard variant volumetric cap | 21 mm³/s | 2 mm³/s | 8 mm³/s |
| Retraction | 3 mm filament override | inherit native direct drive | native preset |

## 4. Wattson Plate 1 audit

Inspected actual `Metadata/project_settings.config` and related metadata in `Wattson_R3_Final_Plate1_X2D.3mf` and `Wattson_R4_X2D_MixedNozzle_Fixed.3mf`. Both have 640 top-level settings. Filament thermal parameters, IDs, standard-extruder flow ratios and caps agree with the cited official profiles. Both store the same filament and temperature configuration. The object material assignments are white base = 1, yellow artwork = 2; `filament_map` and `filament_nozzle_map` are [2,1]. The previous utility log independently reported that mapping, but failed its width validation for R3. R4's output has not been supplied for validation.

Findings: `filament_multi_colour` is [#F5CF31,#F5D95D], inconsistent with `filament_colour` [#FFFFFF,#F5CF31]. The 0.4 mm E3D high-flow PLA Basic cap is 21 in the project versus 40 in the current public profile; the standard Bowden cap remains correct at 21. Do not change unrelated variant values without matching the installed version. Machine preset name is the X2D 0.4 source profile, with physical nozzle array [0.2,0.4] and mixed-diameter flag 0. These must be interpreted through the supported utility workflow; do not arbitrarily flip the flag. Project config version 02.09.01.70 differs from slice-info header 02.09.02.65. Native round trip and current R4 mixed-nozzle slicing remain NOT RUN.

Plate 2 original had only 40 settings, wrong ID GFG00 for Generic PETG, and missing temperature fields. The R4 temperature patch still has only 44 settings and the same incorrect ID. Retire these as production presets. Use the A1 geometry-only file with the actual native PETG profile until a complete native template is available. Do not treat a four-temperature patch as a complete correction.

## 5. Public comparison sources

- https://github.com/bambulab/BambuStudio/blob/master/resources/profiles/BBL/filament/Bambu%20PLA%20Basic%20%40BBL%20X2D%200.4%20nozzle.json
- https://github.com/bambulab/BambuStudio/blob/master/resources/profiles/BBL/filament/Bambu%20PLA%20Basic%20%40base.json
- https://github.com/bambulab/BambuStudio/blob/master/resources/profiles/BBL/filament/Bambu%20PLA%20Tough%2B%20%40BBL%20X2D%200.2%20nozzle.json
- https://github.com/bambulab/BambuStudio/blob/master/resources/profiles/BBL/filament/Bambu%20PLA%20Tough%2B%20%40base.json
- https://github.com/bambulab/BambuStudio/blob/master/resources/profiles/BBL/filament/fdm_filament_pla.json
- https://github.com/bambulab/BambuStudio/blob/master/resources/profiles/BBL/filament/Generic%20PETG%20%40BBL%20A1.json
- https://github.com/bambulab/BambuStudio/blob/master/resources/profiles/BBL/filament/Generic%20PETG%20%40base.json
- https://github.com/bambulab/BambuStudio/blob/master/resources/profiles/BBL/filament/fdm_filament_pet.json