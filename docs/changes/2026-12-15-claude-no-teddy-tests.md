## Changelog

### 2026-12-15 — Test artwork: the goat replaces the teddy bear

- Every test and tool that used the teddy bear now uses the owner's goat. Both bear files are deleted.
- New fixture `fixtures/artwork/goat.svg`: the goat picture as vectors, traced once by `tools/fixtures/goat-svg.mts`, for the tests that need an SVG.
- No change to the app. The cookie library's planned "Teddy bear" shape is a design for users, not test artwork, and stays in the catalogue.

## Test results

### 2026-12-15 · Goat instead of the teddy bear (branch `claude/no-teddy-tests`)

- **What changed in the checks:**
  - The SVG and PNG traces must now agree on the ink above 99 % (was 97 %). Measured 99.8 %, and 99.98 % on the footprint. The SVG comes from an earlier trace of the same PNG, so this guards against change; it is not an independent drawing.
  - The goat's dark lines end up to half a source pixel inside the 65 mm footprint on each side, so its line art measures 64.96 mm. The limits that depended on the bear's pixel size now use the goat's (65 mm / 1310 px = 0.05 mm).
  - The "larger backing" browser test uses a pill. A round backing no longer reaches the cutter, because the goat is wider than the bear.
  - The stroke recovery test draws its own lines in the test.
- Opt-in accuracy run (`ACCURACY=1`) on the kernel and contour tests: all pass.
- `npm run validate`, geometry part: 89 passed, 0 failed.
- Bambu Studio loads and slices all six export cases, and `tools/printopt/compare.ts` slices every strategy.
- `node tools/test-charm-mcp.mjs --browser`: all scenarios pass. Production build run (assistant and smoke): 5 passed.
- **Failures not caused by this change:**
  - The catalogue check fails 28 items, because the installed Bambu Studio is 02.09.00.74 and the catalogue is from 02.09.00.89.
  - The export comparison reports `filament_prime_volume` changed in all six files, including the one without the goat.
- Full run: typecheck, lint and build clean; Vitest 677 passed, 5 skipped; Chrome 92 passed, 14 skipped (17.3 min), on the branch merged with main at `63b7149`.
