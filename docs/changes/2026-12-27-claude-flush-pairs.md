## Changelog

### 2026-12-27: Which change of colour flushes most

- Under **Thrown away**, once the layers of a plate are shown, one more line says which change of colour flushes most: "Most: Black to Green, 12 times", with its grams. The other pairs are behind the "?".
- The amounts stay as the printer's own profile asks for. The app does not lower them by itself: what could be left out safely was measured and is next to nothing, and whether less is clean enough only a print can show.

## Test results

### 2026-12-27: Which change of colour flushes most

- **Measured on five sliced plates of real figures:** of the 160 to 500 mm³ asked for at a change, only 0 to 6 mm³ goes into lines that nobody sees before the first one that shows; a purge piece takes the place of the prime tower's share and lowers nothing else. So no amount is lowered by itself.
- `apps/web/src/print/layers.test.ts`, `e2e/print-layers.spec.ts`.
