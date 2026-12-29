## Changelog

### 2026-12-29 — CUT-YARDSTICK · Six public inputs for measuring straight cuts

Three procedural skins (long hair over ears, a braid on a dress and a turtle shell) each have clean and degraded versions. Each stands 100 mm tall with 60,120 triangles. The two parts share a continuous skin. Face ownership comes from the generating grid. The selection for `cutPull` comes from thresholding the red channel of per-face RGB. Degradation shifts and blurs paint, ripples the groove, leaves shallow bridges and adds a blind pit. Open holes belong to the negative tests so the six inputs stay closed.

Run `npx tsx tools/cut-yardstick.mts [doll|braid|turtle] [--clean|--rough]`. Each invocation cuts one figure with one finish, defaulting to clean hair. Each gets its own 270 s watchdog. The default comparison uses rounded scores in `kept.ts`. Use `--json` to redirect full rows to a kept file outside the repository, then `--compare <file>` to compare against those rows. Use `--pictures` separately and redirect stdout to HTML for labelled views of both parts with transferred skin highlighted.

- Mean, maximum and percent within 0.2 mm use both directions between the reference and returned skin boundaries. Clean references follow labelled edges. Rough references trace the zero of the displaced groove field by linear interpolation on each stored triangle. The paint threshold is a separate measurement. Isolated closed rings under 1 mm in perimeter count as specks. Mean, worst, within, tooth, zigzag, rim mismatch and gap exclude them. The raw maximum includes them. Hidden length estimates occlusion with 96 ray directions and does not change the seam score. Each edge contributes by length, sampled at endpoints and at intervals of at most 0.1 mm. Tooth is the largest isolated rise in unsigned error above both adjacent vertices. Zigzag sums absolute changes in that error. A flat-topped tooth or oscillation at constant distance can escape those two measures.
- Neighbour and wrong are square mm by nominal triangle ownership and displayed paint respectively. Generated faces have no original material label. Skin is maximum sampled surface displacement beyond 2 mm of the seam using face centres in both directions. It includes missing skin. Rim mismatch compares boundaries, gap measures distance from rim to opposite surface, and behind measures maximum distance to opposite cut faces beyond 2 mm of the rim. These are unsigned distances.
- Blocked is square mm of faces whose centroids encounter an entering surface along withdrawal. Assembly reverses that path. This sampling can miss interference or count grazing hits. Peg widths probe four rays halfway along the exposed shaft at reported sites, compared with the smallest configured pull width. Support is overhang area in the input orientation excluding bed contact. These checks cannot certify continuous clearance, connector strength or actual support use.
- CPU seconds count user plus system time from `process.cpuUsage()` around the cut only. Both parts share this cost. Comparisons exclude timing and reject legacy seam rows missing the speck count or reporting the groove as a secondary reference.

## Test results

### 2026-12-29 — CUT-YARDSTICK-REPAIR ? Corrected baseline on cf9e03bd

Ran all six cases separately with `--json`. Each input and all 12 outputs passed mesh checks with one closed shell. Pairs give selected part / remainder. CPU time is informational.

| Input | Mean mm | Worst mm | Within 0.2 mm (%) | Nominal neighbour mm² | Specks | Longest speck mm | CPU s |
|---|---:|---:|---:|---:|---:|---:|---:|
| Hair clean | 0.116 / 0.221 | 1.521 / 1.244 | 85.78 / 68.13 | 17.21 / 1.71 | 0 / 9 | 0.0000 / 0.8350 | 27.593 |
| Hair rough | 0.497 / 0.517 | 3.221 / 3.357 | 33.86 / 33.72 | 36.65 / 74.92 | 5 / 7 | 0.8287 / 0.4670 | 31.265 |
| Braid clean | 0.175 / 0.131 | 1.330 / 1.145 | 80.42 / 87.78 | 0.09 / 23.61 | 0 / 4 | 0.0000 / 0.0507 | 15.281 |
| Braid rough | 0.459 / 0.451 | 2.894 / 2.873 | 29.20 / 29.68 | 35.57 / 107.67 | 0 / 11 | 0.0000 / 0.9971 | 17.359 |
| Shell clean | 0.020 / 0.034 | 0.117 / 0.127 | 100.00 / 100.00 | 1.62 / 1.14 | 0 / 6 | 0.0000 / 0.0366 | 58.906 |
| Shell rough | 0.334 / 0.333 | 1.660 / 1.681 | 38.62 / 39.23 | 105.55 / 116.58 | 0 / 5 | 0.0000 / 0.0316 | 66.656 |

Clean braid remainder measured 1.036 mm from cut to reference and 1.145 mm in reverse, checked at 100 subdivisions per edge. The two-way maximum includes the reverse miss. Counting specks would give 2.061 mm. For the rough braid remainder the displaced target also changes the maximum.

Targeted Vitest passed 14/14 with one worker. Strict targeted TypeScript and ESLint passed. A repeat with no figure or finish specified matched the clean hair JSON with zero score deltas. Multiple figure arguments were rejected. Self-review only. Full suite and image reports were not rerun.
