## Changelog

### Every way to start, through to sliced files (plan step C2)

- `tools/bambu/start-routes.ts` acts as a first-time user in Chrome (shape, ready-made cookie, two pictures, name, photo), saves each set, and has the installed Bambu Studio slice every saved file.
- Saved files are named after the cookie when nobody named the project: "Goat-GeometryOnly.zip", not "Untitled project-GeometryOnly.zip". The same for project, STL and STEP files.
- The size panel shows "Measuring…" until a new cookie is built. Before, it showed the size without the stamp's edge for those seconds (59.25 mm for a 65 mm cookie), and a size typed then came out too big.
- "Make my cookie cutter" (and "Add text", "Add cookie set") no longer loses a click. Typing a size and clicking the button straight away did nothing, on all three start pages: leaving the size box started a redraw, which switched the button off between pressing and letting go of the mouse. The click is now kept and carried out when the page is ready (`MainButton.tsx`).

## Test results

### C2, 2026-12-15

- All six routes passed twice in a row on the final code: every set has a stamp, cutter and handle without errors, and Bambu Studio sliced both files of each set (A1, 0.4 mm nozzle, PLA). From the first click to the saved file: 4 to 6 s for a shape, ready-made cookie or name, 11 s for the goat, 18 s for the jumpsuit, 13 s for the photo route with a ready drawing in place of ChatGPT's answer.
- In the first round Bambu Studio's command line once stopped without a result on the jumpsuit's cutter file. The same file then sliced 15 times out of 15. Cause unknown; the tool now tries once more and says so.
- The new size test fails on the old code (shows 50, then 55.62) and passes on the new.
- Unit tests: 836 passed, 5 skipped. Browser tests for the pages touched: 25 passed. Typecheck and eslint clean.
- Not tested: printing these files, and a live ChatGPT redraw in this run.

### C3, handle fit test, 2026-12-15 (owner's print)

- Receiver 3 (tight, 3 notches) fits best. Without glue it becomes much easier to undo after a couple of turns; it does not wobble. With glue it holds well.
- Not reported: pull-out, and which printer and filament were used. No standard or default changed.

### Lost click on the start pages, 2026-12-15

- Found through a CI failure (`text.spec.ts`, "3D text on an arc": the button was clicked and nothing was added). Three new tests press the mouse, wait 90 ms and let go: all three fail with the old button and pass with the new one.
- The test that failed in CI passed 10 times out of 10, and 58 browser tests of the start pages, import, text, flow and visuals passed. Typecheck and eslint clean.
