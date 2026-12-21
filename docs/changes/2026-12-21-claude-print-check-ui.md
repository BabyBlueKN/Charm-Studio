## Changelog

### 2026-12-21 Print check in the 3D Editor (W-62b)

- **Get ready to print** has a new first section, "Will it print without support?". It runs the print check of W-62a (`printCheck`, packages/mesh) on the part as it stands now and again whenever the part is turned or changed. It shows a one-line verdict ("Prints without support", "Needs support in 2 places", or "Prints without support, but 1 place may sag"), then the places in plain words: what it is, "Needs support" or "May sag"/"May droop", the note from the check, and its size (a bridge: its span) and height above the plate. A list longer than 5 has "Show N more".
- **Show me** on each place frames it in the 3D view: around the place with room to see where on the part it is, from below for a place that faces down, and in the part of the view the dialog leaves free. Its triangles are drawn over the part in the guide colour, so a place inside or underneath still shows.
- **What to try:** for any part with a problem, "Turn it for least support" applies the first Least support way up (the Way up choice that already exists; one undo step), and the check runs again in place. When the part already stands that way the dialog says so. For a part made in Charm with an overhang, it suggests in words to chamfer the edges under it with Bevel; the chamfer that does it for you comes with W-62c, so there is no button for it yet.
- **Colour map on the part** while the answer is current: overhangs amber (`--warn`), bridges that hold blue (`--accent`), bridges that may sag or sag and where an island starts red (`--error`), everything else a neutral grey (`--check-fine`, new). A legend in the dialog lists the colours that the part shows. The map goes when the dialog closes or the answer is out of date, and changes with the theme. It is display only: it never touches the part, its export or a setting.
- The check runs in a worker of its own (`printing/printCheck.worker.ts`) on the part's exported mesh (never the display mesh), placed as it stands, with `down` straight down and the sizes of `printCheckDefaults`. A check that is no longer wanted is stopped: when the dialog closes, the part changes or the selection changes. Changing supports, brim, seam or smoothing does not run it again. Models opened from a file are checked too; cookie parts are left out, as the dialog already did.
- The dialog now sits at the right of the window, so the part and its map stay in view beside it. The Way up choices, supports and print extras work as before.
- **Viewport (packages/render):** `setClassMap` lays a colour map of per-triangle classes on one part and hides the part's own surface under it (its edges stay); `setClassFocus` draws chosen triangles over everything; `fitAt` frames a box with its middle at a given point of the view; `classMapDrawn` is for tests. No kernel types.
- Plain wording and colours are pure functions in `apps/web/src/printing/printCheck.ts`.

## Test results

### 2026-12-21 Print check in the 3D Editor (W-62b), CI only

- This workspace had no dependencies installed and no network to install them, so ESLint, Vitest, the build and Playwright ran only in GitHub CI on the pull request. Results are recorded below once CI has run.
- Before CI: `printCheck.test.ts` (7 tests) and `printabilityLoad.test.ts` (2 tests, 1 skipped) ran in Node 22 with type stripping, against a small stand-in for Vitest's matchers. All passed. A typecheck of the changed files with TypeScript 6.0.3, with stand-in types for Three.js, React, zustand and Comlink, found no errors in them. These were self-checks, not independent verification.
- **NOT RUN:** comparison with Bambu Studio's support or overhang preview, and any print.
