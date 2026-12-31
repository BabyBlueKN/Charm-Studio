## Changelog

### 2026-12-31 · CX3-IMPORT · Picture import

Recheck a boundary pixel in each thinning phase only when a neighbour disappears. Skip full distance calculations for stroke samples that cannot win, preserving the search order and tie rule. When just two adjacent polygon edges exchange places, send that pair directly to the existing intersection handler. Sampling, precision, size solving and manufacturing settings are unchanged. Thinning uses one extra byte per mask pixel for the two queue flags.

## Test results

### 2026-12-31 · CX3-IMPORT · Codex self-review against f2a386711

Three runs per case on the shared PC. Each pair is the median **elapsed / process CPU in milliseconds**. CPU includes concurrent threads. Totals are medians of run totals. Small CPU readings reflect Windows timer granularity. Load varied between runs.

Chrome 160, production builds served from local files through Playwright routing because localhost was blocked. A temporary harness opened the studio through its state hook. Import ends at the enabled Add button after updating. Build ends after exact results and two animation frames. Text totals include preview and build. CPU sums Chrome process counter deltas via CDP, so short-lived processes can be missed.

| Step | Before | After |
|---|---:|---:|
| jumpsuit.jpg import | 10428 / 28356 | 11987 / 27136 |
| jumpsuit.jpg build | 3993 / 9222 | 4265 / 9246 |
| jumpsuit.jpg total | 14517 / 36988 | 15844 / 36740 |
| goat.png import | 9091 / 26565 | 9199 / 23476 |
| goat.png build | 4395 / 10212 | 3419 / 8934 |
| goat.png total | 13486 / 36616 | 12591 / 32410 |
| Mia preview | 1205 / 6506 | 1241 / 6572 |
| Mia build | 1284 / 4725 | 1274 / 4387 |
| Mia total | 2482 / 10979 | 2713 / 11207 |
| Happy Birthday Emma preview | 4414 / 11563 | 4846 / 11665 |
| Happy Birthday Emma build | 3773 / 7945 | 4234 / 8005 |
| Happy Birthday Emma total | 8187 / 19575 | 8881 / 20251 |
| heart | 3011 / 7471 | 2061 / 5245 |
| star | 1567 / 4061 | 1648 / 4985 |
| circle | 1179 / 3778 | 1239 / 3889 |

All six imports cleared 15 s and all 15 text and library creations cleared 10 s. Jumpsuit took 15.405, 17.497 and 15.844 s through 3D. Import CPU fell by 4.3% and 11.6% respectively, with no elapsed import gain in these runs. Both baseline pictures already failed the historical d4404cf6 bounds and volume snapshots in artwork.perf.spec.ts. The temporary comparison used the measured f2a386711 values instead. All six final sets matched those bounds and volumes exactly. The historical test is unchanged.

Node 26.15.1, one warm-up then three alternating comparisons with one V8 pool thread. First 65 mm trial with redraw, sticker border left out and pen enabled when available. Includes full width analysis and validation, excludes later sizing and 3D. Tracing was the largest jumpsuit stage. Polygon intersections dominated individual CPU samples across the pipeline. Direct deep comparisons of trace, pen strokes, widened lines, checks and settled footprint matched for each pair. Raster regression tests pin the serialized outputs. SVG read time is listed as decode.

| Step | Before | After |
|---|---:|---:|
| jumpsuit-decoded decode | 124 / 78 | 100 / 94 |
| jumpsuit-decoded trace | 3754 / 3921 | 4216 / 3688 |
| jumpsuit-decoded widen | 2461 / 2688 | 2820 / 2579 |
| jumpsuit-decoded gaps | 414 / 343 | 395 / 343 |
| jumpsuit-decoded edges | 1597 / 1407 | 1872 / 1422 |
| jumpsuit-decoded check | 378 / 360 | 414 / 359 |
| jumpsuit-decoded settle | 11 / 15 | 16 / 16 |
| jumpsuit-decoded validate | 7 / 0 | 8 / 16 |
| jumpsuit-decoded total | 9093 / 9265 | 9169 / 8391 |
| goat decode | 159 / 93 | 137 / 93 |
| goat trace | 2413 / 2298 | 2185 / 2297 |
| goat widen | 1403 / 1672 | 1157 / 1280 |
| goat gaps | 359 / 375 | 292 / 282 |
| goat edges | 2444 / 1968 | 2083 / 1954 |
| goat check | 478 / 438 | 472 / 484 |
| goat settle | 18 / 31 | 14 / 16 |
| goat validate | 11 / 31 | 6 / 0 |
| goat total | 7457 / 6999 | 6464 / 6391 |
| cow-face.svg decode | 8 / 0 | 1 / 0 |
| cow-face.svg trace | 30 / 0 | 13 / 31 |
| cow-face.svg widen | 89 / 78 | 95 / 94 |
| cow-face.svg gaps | 3 / 0 | 3 / 0 |
| cow-face.svg check | 67 / 63 | 93 / 47 |
| cow-face.svg settle | 0 / 0 | 0 / 0 |
| cow-face.svg validate | 1 / 0 | 2 / 15 |
| cow-face.svg total | 198 / 141 | 212 / 203 |
| goat.svg decode | 2 / 0 | 3 / 0 |
| goat.svg trace | 331 / 375 | 314 / 422 |
| goat.svg widen | 1198 / 1125 | 1330 / 1594 |
| goat.svg gaps | 241 / 265 | 269 / 328 |
| goat.svg edges | 1730 / 1828 | 1972 / 1985 |
| goat.svg check | 412 / 484 | 408 / 405 |
| goat.svg settle | 16 / 16 | 13 / 16 |
| goat.svg validate | 7 / 0 | 6 / 15 |
| goat.svg total | 4268 / 4156 | 4429 / 4859 |

SVG results were slower in these trials. No general speedup is established for vector artwork. Independent review by Claude is pending.

The production build succeeded. Vitest passed 65 tests across centreline, centreline-jumpsuit, breakLines, sweep, redraw and import-speed. The two opt-in PERF tests failed when run separately. At 59.1107 mm the jumpsuit had 34 thin regions instead of 31 and goat's checksum differed from 54e965b. Direct comparison against f2a386711 gave identical detail points and full thickening results on both. Timings were 13.218 s and 2.847 s respectively. The 3 s assertions were never reached. Historical expectations are unchanged.

Typecheck, ESLint on the four touched files, diff whitespace and change-file validation passed. Repository lint reported errors only in a private test file that is not part of the change.

Not run here were the full repository test suites, the SVG browser workflow, other browsers, independent review, export, slicing and physical tests.
