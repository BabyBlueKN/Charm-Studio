## Changelog

### 2026-12-24 - Print: our own support can only touch the parts (W-65, a try-out)

- **"Our support holds by":** Small necks, as before, or Touching only. Then the support is an object by itself that ends exactly at the face, so that Bambu Studio draws no line through from the part into it. The foot right around the spot where a part stands stays one with it. It costs no filament and may let go while printing; that is not tested, and the page says so. Without the choice files are as before.
- **A test piece** to compare the contacts, made by `tools/bambu/contact-test.ts`: six plain blocks, three with a slope and three with a flat underside.
- What we found about supports that leave few marks, with sources: PRINT_WORKSPACE.md, "Supports that leave no marks".

## Test results

### 2026-12-24 - Support that only touches

- The support is written as an object of its own, where it stands beside the part, with room for it on the plate, and is refused for parts printed one after another (`figure.test.ts`). In Chrome: only there when a part has support of ours, two objects when chosen, and the same file as before once it is taken back (`e2e/print-ways.spec.ts`).
- The foot stays with the part, nothing is lost or doubled, and no piece is left in the air (`looseHold.test.ts`). Six real leaning parts were sliced: without that foot Bambu Studio refused two, as lines cross in the first layer; with it none, without support of its own.
- The blocks of the test piece are closed and differ only in their contact (`contactPiece.test.ts`).
- Sliced with Bambu Studio 02.09.02.65 (A1, 0.2 mm, PLA) with a settings folder of its own: with necks a line runs through in 32 of 32 layers, touching only in none, with the edges of the lines 0.00 mm apart; no warning about it.
- **Not printed.** Whether it holds, and whether it leaves fewer marks, is not known.
