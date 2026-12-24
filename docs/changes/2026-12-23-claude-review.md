## Changelog

### 2026-12-23 - Faults found when the day's work was read as a whole

- **The 3D Splitter no longer stays stuck after a visit to the Print page.** When a part was cut or saved while the Print page still worked out its plates, "Cutting…" or "Making the files…" came back after that was done and never went away: every button stayed off until the page was loaded again.
- **A shell keeps its own support after Undo.** When a choice was taken back while the better support for the shell was still being looked for, that search never ended. The part said "Looking for the best way up" for ever and was saved without its support.
- **Cancel in a plan takes back only the smoothing made for that plan.** When the support was changed on the Print page while a plan was open, Cancel took that choice back and left the smoothing.
- **On the phone, one Undo takes back one thing.** Going back to the size a picture cookie was opened with made two steps, so the first Undo seemed to do nothing. After "Only a cutter" the first Undo left an empty plate.
- **Print page: one choice for several parts is one step.** Support, or a filament for a painted part, made a step for each part of a cookie set, so one Undo left half of them as chosen.
- **Drawing page: Level, Upright and Pin it here, under More, reach everything that is chosen.** With several lines chosen only the last one became level.

## Test results

### 2026-12-23 - Faults found when the day's work was read as a whole

- Seven faults, each with a test that fails without its correction: `beside.test.ts` (new, 4 tests), `model.test.ts`, `cookie.test.ts`, `Make.test.ts`, `designChoices.test.ts` (new, 2 tests), `document.test.ts`, and in the browser `draw-rules.spec.ts`.
- A split made ready and cut, written out as it is kept today, is read back with all of its steps (`keptReady.test.ts`, new). It does not follow the settings, so it fails when a later setting makes such a split unreadable.
- The goat and the jumpsuit at 65 and 90 mm, brought in with the smooth edges and the faster widening, then changed by the line sliders in nine ways each (thinnest, 1.2 mm, smooth 50 and 100, hollow, filled, all pieces or some): no broken outline, no lost piece, and every stamp is a closed solid. Pieces lie over one another only when all are filled, as a filled outline covers what is inside it.
- Suites after all corrections: document, drawing, phone, Print page and the state of the app 792 passed; 3D Splitter 246 passed and 3 skipped, as they need models that are not in the repository. Browser: phone, Print page, and all of the drawing page, 67 passed. Types and lint are clean.
- Measured on a busy computer, and not changed: made-up pictures full of small spots, as from a photograph, take longer since the smooth edges. With 22, 57 and 104 pieces at 65 mm it took 12, 51 and 209 s until the lines were widened, against 5, 12 and 80 s with the version from the morning. With all pieces of the jumpsuit chosen, a change by a line slider took 4 to 26 s.
- Not tested: a real iPhone, Safari and Firefox, and a print.
