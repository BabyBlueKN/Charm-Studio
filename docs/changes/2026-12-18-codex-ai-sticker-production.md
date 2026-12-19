## Changelog

### 2026-12-18 · AI-STICKER-01 · Local Photo & Stickers workspace

Added a separate eight-stage workspace from the welcome screen. Keep original photos, select connected colours or draw masks, correct them, review alpha, approve, size and apply eight editable presets. Generate cut paths and arrange compatible copies with restricted rectangles, spacing, margins and manual placement. Download individual transparent PNGs, exact-page PDF and SVG pairs, project JSON or a project folder ZIP. The separate browser draft leaves CAD recovery and document schema unchanged. No new package. See [decisions](../ai-sticker-production/DECISIONS.md).

## Test results

### 2026-12-18 · AI-STICKER-01 · Software self-checks on Windows with Node 26.15.0

- `node --test tools/sticker-check.mjs` passed 9, failed 0, skipped 0 in 144.2717 ms. Covers click and lasso masks, six selections, source preservation, trim and partial alpha, premultiplied resize, traced components, polygon placement search, dimensions, decoded PNG metadata and pixels, PDF xref and image transform, SVG scale, preset exceptions, project and move round-trip. First run caught unlocked width also changing height. Fixed and reran.
- Synthetic 1800 × 1200 RGBA fixture, six separate 400 × 400 connected squares to six 750 × 750 300 DPI PNGs. One Node run measured 384.5747 ms and 23,808 output bytes before the final pixel-copy optimisation. Excludes browser decode, tracing, nesting and ZIP.
- Node syntax checks passed on ten new .ts files. No TSX or type verification in that check. Tracked diff whitespace check passed.
- No installed dependencies at dispatch. npm ci could not read the npm cache (EPERM). A worktree cache retry failed to fetch from the npm registry (EACCES). Required commands exited before running checks. No Vitest or Playwright cases executed. The eight new Vitest cases and browser smoke test remain outstanding.

```text
npm run typecheck
'tsc' is not recognized as an internal or external command,
operable program or batch file.

npm run lint
'eslint' is not recognized as an internal or external command,
operable program or batch file.

npm test
'vitest' is not recognized as an internal or external command,
operable program or batch file.

npm run build
'vite' is not recognized as an internal or external command,
operable program or batch file.

npm run test:e2e -- stickers.spec.ts
'playwright' is not recognized as an internal or external command,
operable program or batch file.
```

### 2026-12-18 · AI-STICKER-01 · Lead verification by Claude with installed dependencies

- `npm ci` succeeded outside the Codex sandbox (225 packages).
- `npm run typecheck` passed with no errors.
- `npm run lint` reported 0 errors. All 6 warnings come from the existing `docs/research/charm-split-studio/experiments/e6-slice.ts`, none from this change. Fold check: 84 change files valid.
- `npm test`: 148 files passed and 3 skipped. 1,325 tests passed and 5 skipped. That includes the 8 new sticker cases running against real Clipper geometry.
- `npm run build` succeeded. The Studio chunk is 19.04 kB and is loaded separately from the CAD bundle.
- `npm run test:e2e -- stickers.spec.ts` passed 1 of 1 in Chrome: photo to approved sheet and portable project, with local recovery.
- Code review covered contour layer separation, footprint collision on expanded cut contours, PDF image transforms for 0° and 90° placements against the SVG coordinates, and v1 job validation. No blocking defects found.

Still open: an independent `npm run validate`-style inspection of exported PDF and SVG files, longer documentation, AI detection (Phase 2), and all physical print and Cricut qualification. No AI benchmark, physical print, Cricut test, machine command or sensor mark generation took place.
