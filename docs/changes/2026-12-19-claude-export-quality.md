## Changelog

### 2026-12-19 Print settings in saved cookie files

- **Owner decision, 2026-12-19:** saved files may carry print settings. The save page now asks for **Print settings**: Fast, Fine detail (first choice), Ultra fine detail, or Shapes only (the earlier behaviour). The choice is remembered in the browser.
  - **Fast:** thicker layers, 0.7 × the nozzle for the walls and backing, 0.4 × for the picture and the cutting edge.
  - **Fine detail:** the project's own plan, which is Intelligent Cookie Cutter unless changed on the Optimise page.
  - **Ultra fine detail:** 0.4 × and 0.2 × the nozzle.
  - The layer heights are kept within what the printer can print.
- Every quality puts R23.5 section 4 on each cookie part: 100 % zig-zag fill, three walls, Arachne, no supports, no extra XY clearance, 0.004 mm resolution, 0.010 mm gap closing. The cutter's last 5 mm stays finer.
- **File names** say the quality and that the file is not sliced (`Cross-FineDetail-NotSliced.3mf`). The page keeps its "Not checked in Bambu Studio yet" warning.
- **Unchanged:**
  - A design of handles only keeps its own handle settings.
  - With no printer chosen, the set is saved as shapes only.
  - Designs saved apart get a stamps file and a cutters file, both with the chosen settings.
- The phone page now says its 3MF has Fine detail settings.
- Recorded in `docs/memory/DECISIONS.md` and in `CURRENT_STANDARD.md` ("Print settings in saved files"). Release gates are unchanged.

## Test results

### 2026-12-19 Export quality, Chrome

- Typecheck passed. ESLint on the changed files passed.
- New unit tests passed, as did the other printing and wording unit tests: 54 tests.
- Full Vitest run: 1360 passed. 3 kernel and contour tests timed out while Codex and the browser tests ran at the same time; all 41 tests in those files passed when rerun alone.
- New `export-quality.spec.ts` passed. It saves the Cross set as Fast, Fine detail and Ultra fine detail and checks for each file:
  - the name;
  - that every part has 100 % fill, three walls, supports off and 0.004 resolution;
  - that Fast's layers are thicker than Ultra's at both ends.

  It then checks that Shapes only gives the GeometryOnly ZIP, and that the choice is remembered after a reload.
- Browser tests updated for the new first choice all passed: export, locks, phone, simple-finish, together, printing, save-extras.
- **Sliced in Bambu Studio 02.09** (`tools/bambu/slice-quality.ts`, on the files the browser test saved; Cross set, A1 with 0.2 mm nozzle). All three passed:

  | Quality | Estimated time | Layers | Most common layer heights (mm) |
  |---|---:|---:|---|
  | Fast | 218 min | 661 | 0.14, 0.08 |
  | Fine detail | 234 min | 813 | 0.12, 0.06 |
  | Ultra fine detail | 294 min | 1153 | 0.04, 0.08 |

  The many very thin layers in each file come from parts of different heights sharing plate layers, as in earlier exports.
- **NOT RUN:**
  - the P1 profile audit;
  - on other printers and nozzles: only the A1 with the 0.2 mm nozzle was checked;
  - printing.

  The files are not verified.
