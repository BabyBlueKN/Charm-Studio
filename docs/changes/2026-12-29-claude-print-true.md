## Changelog

### 2026-12-29 · The plates say what the file says, and the file does what was asked (W-70d, W-83)

Eleven findings of a read through Print and the plates, ten of them right as written, one in part.

- **A brim that was asked for is in the file.** With one colour each, "A ring around it" without a width of its own was written as a ring 0 mm wide. Each part now carries the kind and the width that count for it, so the object of its colour gets the widest.
- **A part taller than the printer prints is refused** wherever it was put by hand.
- **Nothing goes to the auxiliary nozzle of an X2D** unless "Auxiliary nozzle: Used too" is chosen, contact layers of the support neither. They come from the AMS and take a slot there.
- **Two parts of one colour keep the room of their brim** between them, by hand and by itself.
- **A colour stays one object** when a choice for one part comes to the same as what the others have: the profile's own value said once more, or no brim beside flat, low parts that surely get no automatic one. A taller part may get one from Bambu Studio and keeps it; the help of "Brim" says that the two are then printed apart. A kind of its own stays with its part too: ears placed by hand, and "Where needed" beside one that gets a ring.
- **The dots of a plate** show the colours of the file. Where some filaments were not used they were off.
- **Places by hand stay:** parts moved to a plate or spot, held plates and purge pieces are there again after a reload, also for each kept split and when a new model gets its name. A part that is left out for a while keeps its place.
- **A plate that was let go** takes other parts again in "Print several files", also after Undo.
- **"As real prints took them"** counts for each plate as for the total.
- The help of "Save for Bambu Studio" no longer says that changes of colour waste nothing.

## Test results

### 2026-12-29 · The plates say what the file says (self-check)

- New tests, each failing on the code before: `packages/bambu3mf/test/printTrue.test.ts` (the brim in the file, a kind chosen for one part of a colour, height, room, one object, nozzles), and in `apps/web` `oneJob`, `handPlaces`, `splitPrint`, `sheet` and `afterPrint`. Two tests that held the contact on the second nozzle now say the owner's decision of 2026-12-28, and so do `print-contact.spec.ts` and `print-where.spec.ts`.
- `cut-tools.spec.ts`, "stop a hand cut", failed twice on GitHub: it held back the answers of the first two workers, and when Stop came before the first had started, that was the last cut's. Pressed at once, the old test hangs and the new one passes. The app was right.
- Typecheck and ESLint passed. Plain blocks were sliced with Bambu Studio and read from the G-code: a ring asked for is there (4.7 mm out, none before), the contact layers come from the main nozzle, and with "Where needed" none of eight blocks got a brim, from 20 x 20 x 10 to 110 x 110 x 30 mm and one of 40 x 40 x 60 mm. So the limit under which none is expected is on the safe side.
- No part was printed.
