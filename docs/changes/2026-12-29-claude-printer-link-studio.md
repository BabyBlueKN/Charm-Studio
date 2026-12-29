## Changelog

### Print: open the file in Bambu Studio on the computer

- New beside Save on the Print page, when it is switched on (off by default, docs/DEPLOYMENT.md): "Open on the computer". The file that Save would give opens in Bambu Studio on the owner's computer, also from another device. Nothing prints until a person presses Print there, and the page says what to look at first: the printer, an empty plate, each filament in its slot.

## Test results

### Open in Bambu Studio, 2026-12-29

- `tools/openStudio.test.ts` (8), with a stand-in for the program: what it is given, a name that is there already, files that are not ours, limits, who may ask. `apps/web/src/printers/studio.test.ts` (4). Browser: the third test in `apps/web/e2e/printer-link.spec.ts`.
- Not tried with the real Bambu Studio.
