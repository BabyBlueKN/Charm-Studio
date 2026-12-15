## Changelog

### 2026-12-15 — Saving for printing, in plain words (W-16d)

- In the Cookie Cutter tab the export page shows a picture and the size of each part, the chosen printer, and one large button, "Save for printing". STL, STEP, filaments and plates are under "More options" or in the 3D Editor tab. After saving it names the file and gives three steps for Bambu Studio.
- A set made to the current standard is still saved as shapes only. The page now says that this file is not made for the chosen printer and has no print settings, what the X2D and A1 file names mean, and that the printer is chosen and the parts arranged in Bambu Studio. The export itself, its targets and the standard are unchanged.
- Every release gate is still listed and still says "Not done"; printing on hold and the untested fit are always shown, also after saving.
- "Which printer do you have?" offers seven drawn printers, the rest in a list, and the nozzle size. All other printing values keep their defaults and stay in the 3D Editor tab.
- Messages, the recovery window and problems say what happened and how to fix it; the technical text is under "Details". The wording is in `state/wording.ts`.

### 2026-12-15 — One Settings window (W-20b)

- `ui/SettingsDialog.tsx`: six sections, a search box over all of them, one sentence under every option, changes at once, and a reset for Look, keys, Toolbar and Snapping. It opens with `openSettings()`; the gear button comes with W-16a.
- All settings can be saved to a file and loaded again (`state/settingsFile.ts`, adapted from Layerling, AGPL-3.0-only; credit in the file). Designs, the grid, printers, file names and assistant pairing are never in it. Unknown and broken values are ignored, and layouts are added to the ones already saved.

## Test results

### 2026-12-15 · W-16d and W-20b (branch `claude/w16d-finish-4c2f8c`, on the foundation at 94be9de)

- Typecheck, lint and build pass. Vitest: 721 passed, 5 skipped, in two runs in a row. One earlier run had 1 failure whose name was not recorded; it did not come back.
- Chrome, full suite: 99 passed, 14 skipped, 3 failed. The 3 come from the foundation's larger controls and belong to other parts: `import.spec.ts:151` (W-16b), `menu.spec.ts:184` (W-16c), `visual.spec.ts:83` (W-16a).
- `simple-finish.spec.ts` (6 tests): a first-time user chooses a printer, saves and sees the next steps. The shapes-only ZIP is the same, file for file, when saved from the 3D Editor tab. A legacy set saved with a printer chosen on the simple page has the same parts and settings as one saved in a session that only used the full pages. WCAG contrast and fit at 1024 × 768 in both themes.
- `settings.spec.ts` (4 tests): change, keyboard reorder, reload, search, reset, file and back with the design unchanged, the links, and contrast and fit of every section in both themes.
- Not checked: no file was opened or sliced in Bambu Studio, nothing was printed, and only Chrome was used. P1 print qualification and the physical fit stay open.
- Pictures: `docs/design/w16/finish/`.
