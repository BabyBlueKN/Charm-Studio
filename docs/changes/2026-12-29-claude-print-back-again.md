## Changelog

### 2026-12-29 — Print: what a way takes also comes after a change taken back

Something changed and taken back at once, while the plates for it were still being laid out, left the time and filament of the choices unknown for good. The parts of the change were already with the worker, and the page went on asking about the ones before. Now the plates are laid out once more, and the figures come.

## Test results

### 2026-12-29 — A change taken back (self-check)

- Thirty tries on joined run 8 with a change taken back shortly before its plates were ready: in 8 the cost did not come within 12 s. A new browser test in `print-how.spec.ts` holds the answers of the workers back, so that this always happens: it fails before the repair and passes after it.
- Typecheck and ESLint passed.
