## Changelog

### 2026-12-29 Filament matching, loading and inventory

- Require compatible materials for partial roll names. Give each outside roll change its own loading step, including a return to an earlier roll.
- Keep entered stock numbers and warn beside the field and during import when grams exceed capacity. Limit buying calculations to usable grams. Keep empty purchases visible and exclude them from automatic matching.
- Apply the colour cutoff before finish preferences and exclude owned colours from purchase suggestions. Keep PLA first during picker searches.
- Allocate planned grams once per filament in the same order as print deductions.
- Read leading decimals in picture weights. A weight that is there and cannot be read (such as 1 lb) stays empty and has to be entered before the roll is added. Without any weight on the picture a roll counts as 1,000 g, as before. Reading a CSV file is unchanged.

## Test results

### 2026-12-29 CX-FILAMENT-TRUE focused checks

- Reproduced all eight faults with failing regressions before repair. Confirmed the original reservation calculation assigned the full amount to both purchases.
- Across 12 targeted Vitest files with one worker, 200 distinct tests passed after fixes. Two existing assistant connection tests failed with EACCES connecting to localhost before and after the assistant change. The final four-file rerun passed 69 tests, including the returning outside roll, CSV round trip and server-rendered fields.
- ESLint passed on all 22 changed TypeScript and TSX files. git diff --check passed.
- Self-review only. No full suite, browser, live picture recognition, slicer or printer checks. Independent review pending.
