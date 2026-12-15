## Changelog

### Stamps with 0.2 mm details on a 0.4 mm backing (X2D)

- New export `buildFineStampProject` (`packages/bambu3mf/src/fineStamps.ts`): puts the stamps of a set on one X2D plate with the R23.5 layer recipe, PLA Basic on AUX 0.4 for the backing and PLA Tough+ on MAIN 0.2 for the raised details. The file is the input for the owner's two-nozzle slicer (Charm X2D Slicer V2.3 with sebo2000/x2d-mixed-nozzle, MIT, not bundled). Bambu Studio alone would treat both nozzles as 0.4 mm, and the export says so.
- The recipe lives in `fineStampDefaults` and equals `Stamp_source_ranges.xml` (tested). Only 4 mm backing with 3 mm raised details is accepted; other stamps are refused with a reason.
- `tools/bambu/fine-stamp.ts` writes such a file from an SVG with the app's own kernel.
- Not in the app's screens yet: the export button comes with the combined redesign.

### V7 fit test on the A1

- `tools/bambu/fit-test-a1.ts` writes the three V7 receivers as an A1 0.4 mm PLA job with the backing layer heights of the standard.

## Test results

### Two-nozzle stamps, 2026-12-15

- Bambu Studio 02.09.01.70, `x2d_mixed_slice.py` SHA-256 76bcc461…fc19, `Charm_X2D_Slicer_V2_3.py` SHA-256 104089a5…29f7, options: project profile, layer and first layer 0.24, boundary Z4, fine top 0.5.
- `teddy-bear.svg` and `cow-face.svg` at 65 mm: both exit 0, "validated candidate". 1 h 28 min and 1 h 43 min, 17.2 g and 17.9 g, one nozzle change.
- Measured in the G-code: AUX 0.4 from Z0 to 4.00 with mean line width 0.50 mm; MAIN 0.2 from Z4.00 to 7.00 with 0.23 mm. MAIN layers 0.08 to Z4.16, 0.12 to Z6.44, 0.08 to Z7.00, as in R23.5 section 5. Ironing at Z4.00, plus 5 to 7 short moves marked as ironing at Z4.08.
- AUX layers are 0.24, 0.26, 0.27, 0.20, 0.28 and 0.10 as in the standard, with one extra half-height step (0.12 and 0.13 mm) where the first two zones end.
- Found by test slices: without `extruder_nozzle_count`, `extruder_nozzle_slot` and `extruder_nozzle_volume_type` the first layer came out at 0.12 instead of 0.24 mm. The export writes them, with a regression test.
- NOT RUN: flow check against 2 mm³/s on MAIN, opening the file in the Bambu Studio window, any print. Real sets stay on hold until the V7 fit test is in.

### V7 receivers on the A1, 2026-12-15

- Bambu Studio 02.09.01.70: slices without errors, supports off, 13 min 14 s printing and 19 min 28 s in total, 4.77 g. The 18 layer heights equal those of the X2D job. Studio reports the traditional timelapse notice only.
- NOT RUN: the print. An A1 result shows how the handle fits; stamps print on the X2D, so the first X2D stamp confirms it.
