## Changelog

### 2026-12-28 - Splitter tests under load

- The three-color seam test compares CPU time on the test thread. It keeps the best of three alternating runs per path, the existing margin, the large mesh and all part checks.
- Two fit plans each cut one colored patch and one limb. Both check the tapered seat. The arm keeps a peg and the tail switches from a peg to a pin. The time limits are unchanged.
- The shell tests share the checked model and prepare the historical groove cut with the other reference cuts. The fallback test only needs one new cut. The saved split hashes are unchanged.
- The shared-model tests reuse a smaller four-knob ball for plan replay. Each test still opens its own model and runs the real cuts, reloads and history operations.

## Test results

### 2026-12-28 - Single-worker checks and timing audit

- Vitest passed all 21 seam tests, all 6 shell tests and the 4 shared-model plan tests. Partial replay took 100 seconds. Profiling the shell showed 0.64 seconds to open and check, 3.9 seconds to plan and 35.4 seconds for the first two cuts.
- Both fit plans passed in Chrome in 1.6 minutes and 50.9 seconds. Localhost connections were denied, so Playwright received Vite responses in memory with hot reload disabled and the nested workers bundled locally. The temporary harness was removed.
- Temporary regressions failed as intended. A duplicate smooth cut exceeded the CPU limit. A rim cut in place of the groove missed the volume tolerance. Skipping Redo left zero cuts. Both browser cases rejected a 0.15 mm seat gap in place of 0.25 mm. All mutations were removed.
- Reviewed elapsed-time assertions using `performance.now` or `Date.now` in packages and web source tests. The only other relative performance check was `mesh/rough`, which already allows eight times the smaller run plus 100 ms for four times the faces.
- Fixed limits occur in the following test files (names omit `.test.ts`).
  - Web - `printing/readList`, `split/planShape`.
  - Packages - `bambu3mf/byColour`, `bambu3mf/layers`, `catalog/plates`, `contours/draft`, `contours/import-speed`, `contours/locks`, `document/remembers`, `io/slicerSettings`, `kernel/jumpsuit-solid`, `kernel/stamp`, `kernel/text`, `sketch/pencil`, `sketch/sketch`.
  - Mesh - `cleanSplit`, `joinSliders`, `lighten`, `printability`, `printabilityLoad`, `props`, `rough`, `seat`, `stand`, `textOn`. The fixed limit in `enhance` uses CPU time and only logs wall time.
- TypeScript, ESLint on the changed TypeScript files, the change-note checker and the Git whitespace check passed. The full suite, unrelated cases and other browsers were not run.
