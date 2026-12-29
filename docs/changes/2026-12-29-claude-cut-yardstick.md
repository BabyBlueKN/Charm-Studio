## Changelog

### 2026-12-29 — CUT-YARDSTICK · Six public inputs for measuring straight cuts

Three procedural skins (long hair over ears, a braid on a dress and a turtle shell) each have clean and degraded versions. Each stands 100 mm tall with 60,120 triangles. The two parts share a continuous skin. Face ownership comes from the generating grid. The selection for `cutPull` comes from thresholding the red channel of per-face RGB. Degradation shifts and blurs paint, ripples the groove, leaves shallow bridges and adds a blind pit. Open holes belong to the negative tests so the six inputs stay closed.

Run `npx tsx tools/cut-yardstick.mts`. The default tables compare selected scores to the rounded rows in `kept.ts`. On a busy machine run once each with `doll`, `braid` and `turtle`. Further restrict with `--clean` or `--rough`. A 270 s watchdog bounds each invocation. Tables print as each cut finishes. Use `--json` to redirect full rows to a kept file outside the repository, then `--compare <file>` to compare against those rows. Use `--pictures` separately and redirect stdout to HTML for labelled views of both parts with transferred skin highlighted.

- Mean, maximum and percent within 0.2 mm use both directions between the true and returned skin boundaries. Each edge contributes by length, sampled at endpoints and at intervals of at most 0.1 mm. Tooth is the largest isolated rise in unsigned error above both adjacent vertices. Zigzag sums absolute changes in that error. A flat-topped tooth or oscillation at constant distance can escape those two measures.
- Neighbour and wrong are square mm by original triangle ownership and displayed paint respectively. Generated faces have no original material label. Skin is maximum sampled surface displacement beyond 2 mm of the seam using face centres in both directions. It includes missing skin. Rim mismatch compares boundaries, gap measures distance from rim to opposite surface, and behind measures maximum distance to opposite cut faces beyond 2 mm of the rim. These are unsigned distances. Tiny internal cut boundaries can dominate the maxima.
- Blocked is square mm of faces whose centroids encounter an entering surface along withdrawal. Assembly reverses that path. This sampling can miss interference or count grazing hits. Peg widths probe four rays halfway along the exposed shaft at reported sites, compared with the smallest configured pull width. Support is overhang area in the input orientation excluding bed contact. These checks cannot certify continuous clearance, connector strength or actual support use.
- CPU seconds count user plus system time from `process.cpuUsage()` around the cut only. Both parts share this cost.

## Test results

### 2026-12-29 — CUT-YARDSTICK · Baseline 6b681347

Ran the six cuts in separate figure batches. Every input and all 12 output parts passed mesh checks with one closed shell. Each pair below lists selected part then remainder.

| Input | Mean mm | Worst mm | Within 0.2 mm (%) | Neighbour mm² | CPU s |
|---|---:|---:|---:|---:|---:|
| Hair clean | 0.116 / 0.222 | 1.52 / 5.49 | 85.78 / 67.96 | 17.21 / 1.71 | 28.626 |
| Hair rough | 0.559 / 0.535 | 2.99 / 8.67 | 27.42 / 26.83 | 36.65 / 74.92 | 29.859 |
| Braid clean | 0.175 / 0.131 | 1.33 / 2.06 | 80.42 / 87.76 | 0.09 / 23.61 | 15.859 |
| Braid rough | 0.746 / 0.744 | 3.70 / 13.93 | 17.31 / 14.20 | 35.57 / 107.67 | 15.750 |
| Shell clean | 0.020 / 0.034 | 0.12 / 6.17 | 100 / 99.99 | 1.62 / 1.14 | 58.859 |
| Shell rough | 0.472 / 0.474 | 1.40 / 7.88 | 17.71 / 18.26 | 105.55 / 116.58 | 68.407 |

- `npx vitest run packages/mesh/test/yardstick.test.ts --maxWorkers=1` passed 9/9. Controls include matching blocks, a 0.5 mm tooth, 20 mm² transferred strip with and without repaint, triangular opening, separate shell, 0.4 mm clearance, shifted skin, obstruction, overhang, missing and narrowed pegs, and six inline PNG views.
- Targeted strict TypeScript check passed. `npx eslint "packages/mesh/test/yardstick/*.ts" packages/mesh/test/yardstick.test.ts tools/cut-yardstick.mts` passed.
- Repeated the braid pair after adding shaft probes. Stored geometric and paint scores matched at four decimals. Only this pair was rerun with the final connector measurement. The other pairs used reported peg sizes during baseline collection. Full image reports, external comparison files and the full project suite remain unverified. Self-review only.
