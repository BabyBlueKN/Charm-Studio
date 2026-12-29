## Changelog

### 2026-12-29 - Cookie cutters in the joined workspace, first step (W-82)

- New in Settings, Look: "Cookies and 3D in one tab". It is off at first, and then nothing changes.
- On, there is one tab for all work beside the Inventory. A cookie cutter shows its steps as tiles at the left: Cookie, Picture, Cutter, Check and Print. A 3D model shows its own tiles. Neither shows the tools of the other.
- All open designs are in one row. A click on another design brings its tiles.
- The start page asks which of the two it will be. A design that is opened decides that by itself.
- Saved designs, sizes and exported files are the same as before.

## Test results

### 2026-12-29 - Cookie cutters in the joined workspace, first step (W-82)

- Type check, lint and change notes: clean. `joined.test.ts` 5 passed (new); `workspace`, `layouts`, `settingsFile` and `uiMode` tests passed.
- Browser test `cookie-tiles.spec.ts` (2, new): the way through both kinds of design, and three designs saved as project, STL, STEP and 3MF with the switch off and on, compared byte for byte. Only the time of saving, which STEP and 3MF files carry, is left out: it also differs between two savings with the switch off.
