## Changelog

### 2026-12-29 - Keep the same seam clearance after leaving Print and undoing a cut

- Opening Plates automatically turns parts for printing. Returning to Parts now restores their previous layout unless the user made a choice. This keeps a visit to Print from changing which faces give room behind seams in an STL export.
- The all-joints magnet browser test reopens the two nested panels after visiting Print. Since 5701d5113, Print unmounts the splitter, so the room field and test piece button are hidden on return.
- The parts keep lying as the plates showed them until every file being made is done, also when Print is left right after Save. Coming back to the same split finds the same plates and layers again.

## Test results

### 2026-12-29 - Save immediately after Undo with magnets

- The worker regression in `roomsSaved.test.ts` reproduced the volume change before the fix. The three exported STLs totaled 60490.66 mm³ before the cut and 60656.93 mm³ after Undo. The joint had magnet discs both times. With the fix, each part has the same volume as before and an explicit layout choice survives leaving Plates.
- Vitest passed 61 tests in `roomsSaved`, `beside`, `model` and `laidNow` (136.11 s). ESLint passed on the four changed source and test files using a temporary config that skipped an unrelated directory without a package manifest.
- `npm run typecheck` reported two errors in an unrelated Git-ignored mesh test. TypeScript passed with only that file excluded.
- In Chrome, before the last change: both magnet tests, the part that would fall over (light and dark), the painted parts and the touched colours passed, 6 of 6.
- Leaving Print while the files are made, and coming back without a change: two tests in `roomsSaved.test.ts`; 19 tests passed in `roomsSaved` and `layers`. Typecheck and ESLint clean.
