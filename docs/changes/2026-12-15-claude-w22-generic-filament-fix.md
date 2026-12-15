## Changelog

### 2026-12-15 — Custom TPU, ABS and ASA filaments no longer get PLA settings

- **Fixed:** a custom filament of any material except PETG was exported to Bambu Studio on its general PLA settings, with only the temperatures and flow changed. It now uses Bambu Studio's general settings for its own material (PLA, PETG, PLA-CF, PETG-CF, TPU, ABS, ASA). Where Bambu Studio has none, such as TPU on a 0.2 mm nozzle, the export stops and says so.
- Custom PLA on printers whose general preset has no "@" in its name (P1S, X1 Carbon) was refused; it is found now.

## Test results

### 2026-12-15 · Custom filament settings (branch `claude/w22-generic-filament-fix`)

- `presets.test.ts`: every custom material on its own preset for the A1 0.4 mm, none for TPU at 0.2 mm (regression). Catalogue and Bambu export unit tests: 47 passed. Typecheck clean.
- Regenerating the bundled presets added 103 filament files and changed none of the existing ones.
