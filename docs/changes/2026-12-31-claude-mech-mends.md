## Changelog

### 2026-12-31 - Mechanical parts (MECH-MENDS)

Changing a bearing fit keeps the bore and depth. Screw sizes keep the long or short insert, including on posts and knobs. The hole for a short insert follows that insert's maker, named behind the "?". Standard ruthex sizes stay the same. These are untested first values.

Keys leave a wall inside the head. A low dome stays on the plate and within its width. Hand nuts leave room for the thread below the grip hollows. Gear pairs keep their working distance and trim overlapping collars. The locking screw gets a solid zone up to the shaft.

## Test results

### 2026-12-31 - Mechanical parts (MECH-MENDS)

Self-review against b313df46b. The original cases reproduced a through bore, a 5.4 mm pocket instead of 9.5 mm, two bolt solids, 84 mm of combined collar width at 40 mm spacing, no screw zone, a grip cutting 0.027 mm into the thread, a dome 0.609 mm below the plate, an oversized dome and a 4 mm bore instead of 3.7 mm.

The point test compares SHA-256 hashes of the complete ordered coordinates captured before editing. It covers three bolts, a hand nut, a washer, a wheel, an internal gear, a rack, a post, a knob and a hinge. Old files retain their stored numbers. Unsafe bolt and nut cuts use the adjusted dimensions when built and show the change in the editor.

All 63 focused tests passed in 206.10 seconds. The 11 point hashes matched. OCCT found one sound bolt and no common solid between the two gears with 39.9 mm collars. At 15% infill the locking screw produced a modifier with 100% infill and six walls. The insert tests cover all 12 choices.

Lint passed with 25 warnings. ESLint passed on changed files. Typecheck passed.

The four-package run took 1,719 seconds. It had 3,791 passes, 45 failures, 10 skips and five unhandled errors. Failures outside the mechanical tests included blocked localhost connections, timeouts and assertions. A three-worker retry of selected cases had eight passes and eight timeouts in cutter and splitter tests.

Claude review pending. No slicing or physical print. The separate narrow-nut export issue belongs to codex-solid-ring.
