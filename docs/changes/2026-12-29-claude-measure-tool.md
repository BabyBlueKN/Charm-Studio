## Changelog

### 2026-12-29 · Measure in 3D Imagine (MEASURE-01)

The Measure tile opens Distance and Wall thickness in Edit. It reuses the editor’s line, markers and exact face lookup. Click two places for the distance in the chosen unit, millimetres or inches, broken down into Across, Deep and Up. Parallel flat faces give their perpendicular gap. Corners, edges and round rims can snap. A detected circle gives its centre and estimated diameter.

Click a wall for a reading or choose Show thin places. The starting guide uses the existing two-line wall allowance in packages/defaults (smallGapDefaults.wallMm, 0.8 mm). Red shows walls below the chosen limit. A wall is where two sides face each other: slanted edges and pointed corners are not marked, and neither are tiny folds of the mesh. Look here frames the smallest sample and its part. Escape closes the tool and discards the overlay. The older Distance shortcut and face actions are unchanged. While Look inside is open, only sides that are seen are measured.

A worker indexes each part separately and checks the first exit along each triangle’s inward normal. Opened files use stored triangles with the part transform. Solids use a fresh kernel export tessellation for analysis and project picked surface points back to the B-rep. The scan and fitted circles are estimates. A triangle-centre sample can miss narrow features or colour an entire large triangle. The method assumes closed, consistently oriented walls. Round detection needs a complete isolated rim with at least 12 segments. This check cannot certify a print.

## Test results

### 2026-12-29 · MEASURE-01 · self-review on a5082c15

- Vitest ran six tests in apps/web/src/measure/surface.test.ts. Sampled minima were within 0.02 mm of a 3 mm box, 1.25 mm tube, 0.72 mm spherical shell and 0.63 mm slanted wall. Also checked a corner, edge, parallel gap, bore centre and rotated pin.
- A generated sphere with 300,000 triangles took 3.864 s to build the index and scan in Node. All rays found exits. This timing excludes file decoding, worker startup, transfer and painting.
- TypeScript, targeted ESLint and the Vite production build passed. Chrome ran five Playwright cases against the build with local file routing because the sandbox blocked the dev server connection. The optional local host status endpoint returned 404 offline. A new native box read 20 mm. Generated STL, OBJ and GLB walls read 0.6 mm, showed 16 mm between clicks, and changed classification between 0.8 and 0.4 mm. Checked Escape and unchanged project and Undo marker. Eight screenshots in apps/web/e2e/measure-pictures cover light and dark at 1440 × 900 and 768 × 1024.
- Full regression suite and independent review pending.

### 2026-12-29 · MEASURE-01 · thin places without false alarms (self-check)

- A new heart set, measured with the check itself (limit 0.8 mm): the stamp has no red triangle (307 before), its thinnest wall is 1.36 mm. The standard handle is 0.6 mm at its thinnest, a real wall (0.22 before). The cutter shows its blade near the cutting edge, 0.56 mm; six folds of its mesh (at most 0.0013 mm) and six places in a pointed corner of 32 degrees are left out.
- New unit test with a handle and a stamp with sloped sides, a pointed corner, a fold and a wall as thick as the limit: no thin places; a wall of 0.6 mm is still found. It fails with the old rule.
- Typecheck and ESLint passed. The timing test counts computing time now: 3.3 s for 300,000 triangles before and after this change.
