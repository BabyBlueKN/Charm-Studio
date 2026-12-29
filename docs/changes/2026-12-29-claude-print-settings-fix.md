## Changelog

### 2026-12-29 - Print settings and object order (#363)

- Print the lowest object first by default. Check the last layer of the whole object, including parts grouped by color. Warn about unsafe orders and stop export if the rod or lid height is unknown.
- Reset all conflicting plates together. Keep warnings visible and hide move handles on plates where an object's turn cannot be saved.
- Count filling heights from the bottom of each part, as in the preview and file. Show the same filling level and percentage that the file uses.
- Use the active nozzle's layer settings for support ribs. Keep the finer step after the first layer when parts share layers.

## Test results

### 2026-12-29 - Print settings regressions (#363)

- Reproduced all eight review findings before repair. Additional checks cover ordering across rows, a short first part in a taller color group, a raised part and the saved filling values.
- Vitest passed 143 tests in 11 files with two workers in 77.57 s. Coverage included rendered controls, preview data and 3MF metadata.
- ESLint passed on all 15 changed TypeScript files. Self-review only. Full suite, browser tests, typecheck, native slicing and physical checks were not run.
