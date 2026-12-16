## Changelog

### Handle durability study and click test pieces (2026-12-15, not a standard change)

- Study of why the V7 handle loosens with use ([DURABILITY](docs/research/v7/DURABILITY.md)): it is held by friction from four small ribs that the first turns flatten, and the sliced ramps are coarse steps. V7 has no detent.
- Recommended for testing: the tight fit plus two sprung nubs that click behind a ridge. Second choice: the tight fit plus glue.
- Test pieces in `packages/kernel/research/durability/` and `docs/research/v7/durability/`, a [test sheet](docs/research/v7/durability/TEST_SHEET.md) for the owner, and `tools/bambu/durability-test-a1.ts`, which writes and slices the two A1 print files.
- `printed.py` rebuilds the printed shape from Bambu Studio G-code, to check a fit as sliced.
- The V7 standard, the defaults and the app's parts are unchanged.

## Test results

### Handle click test pieces (2026-12-15)

- CAD: click handle and both discs are single valid solids with watertight meshes. Overlap 0 mm³ at the drop-in angle; nubs pass the ridge about 12 to 1 degrees before the stop; at the lock only the wedge ribs press.
- Toolpaths (Bambu Studio 02.09.01.70, A1 0.4): nub and ridge overlap 0.25 mm (disc 4) and 0.35 mm (disc 5), slits open along their whole length, wedge squeeze equal to the tight control.
- Toolpaths of the V7 fit test the owner printed: area pressed together at the lock 0.23, 0.99 and 1.93 mm² for loose, normal and tight.
- Slicing: both A1 files succeeded without errors or warnings, 20 and 35 minutes including startup.
- Self-review only. NOT RUN: any print, pull or torque measurement, wear or creep test, X2D slice, P1 gates, opening the files in the Bambu Studio window. Full sets stay on hold.
