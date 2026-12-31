## Changelog

### 2026-12-31 - Mechanical parts (MECH-MENDS)

Changing a bearing fit keeps the bore and depth. Screw sizes keep the long or short insert, including on posts and knobs. The hole for a short insert follows that insert's maker, named behind the "?". Standard ruthex sizes stay the same. These are untested first values.

The short M2 through M5 inserts use CNC Kitchen dimensions. M6 by 8 uses Albany County Fasteners.

Standard key openings stay the same standing and lying down. A lying socket may open onto the flat side. The panel keeps the requested hardware dimensions during editing and shows the effective cut in the chosen units. Saving keeps the fitted dimensions. An undersized head or a flat bolt that is too short is refused. A low dome stays on the plate and within its width. Hand nuts leave room for the thread below the grip hollows. Placing a pair trims overlapping collars at the working distance. Adding or resizing a collar beside a compatible gear warns and refuses a clash, leaving both gears in place. This check covers upright gears with level bases and centers on the same plate. The locking screw gets a solid zone up to the shaft.

## Test results

### 2026-12-31 - Mechanical parts (MECH-MENDS)

Self-review against b313df46b. The original cases reproduced a through bore, a 5.4 mm pocket instead of 9.5 mm, two bolt solids, 84 mm of combined collar width at 40 mm spacing, no screw zone, a grip cutting 0.027 mm into the thread, a dome 0.609 mm below the plate, an oversized dome and a mismatch in the insert tables. The M2.5 short bore of 4 mm was correct for CNC Kitchen.

The point test compares SHA-256 hashes of the complete ordered coordinates captured before editing. It covers three bolts, a hand nut, a washer, a wheel, an internal gear, a rack, a post, a knob and a hinge. Old files retain their stored numbers. Unsafe bolt and nut cuts use the adjusted dimensions when built and show the change in the editor.

All 63 focused tests passed in 206.10 seconds. The 11 point hashes matched. OCCT found one sound bolt and no common solid between the two gears with 39.9 mm collars. At 15% infill the locking screw produced a modifier with 100% infill and six walls. The insert tests cover all 12 choices.

Lint passed with 25 warnings. ESLint passed on changed files. Typecheck passed.

The four-package run took 1,719 seconds. It had 3,791 passes, 45 failures, 10 skips and five unhandled errors. Failures outside the mechanical tests included blocked localhost connections, timeouts and assertions. A three-worker retry of selected cases had eight passes and eight timeouts in cutter and splitter tests.

Revision of 9f793e92c after review, self-tested with Vitest. The document mechanical, mechParts and mechMends suites, kernel mechParts and tools/mech-collar passed 51 tests in 163.95 seconds. The web parts, choices and units suites passed 24 tests in 2.61 seconds. Coverage includes all 48 bolt combinations, a lying toggle round trip, key depth recovery and an inch notice, unchanged parts after both validation errors through changePart, insert maker and dimensions, and adding or widening a collar at working distance versus moving away or using another plate. The web tests use a test plate geometry. Browser tests were not run.

Revision checks passed for ESLint and TypeScript on the changed files using the project settings. Repository ESLint reported 25 warnings and no errors. The change file and spelling checks passed after correcting the note. The full typecheck reported five TS18048 errors on line 14 of the ignored local mesh test zz-seams.test.ts. That file was left alone.

Claude re-review pending. No slicing or physical print. The separate narrow-nut export issue belongs to codex-solid-ring.
