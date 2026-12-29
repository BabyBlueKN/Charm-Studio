## Changelog

### Thin ribs: a support that is to let go

- New in Print, under "Our own support", and only by choice: thin ribs on one stem. They stop one empty layer below the part and never close round anything. A part that would hold badly by itself is also touched at a few small points in one row.
- **Weak on purpose.** Every wall is one line of the nozzle, nothing is filled but the one layer of the foot, and what keeps it up is that two walls cross. The support is a body of its own: no line runs from part to support, and points end at the face.
- **Against tipping there is another one:** a part that leans gets a single thin rib on the side it leans to, with one to three nubs that only touch.
- Grams, minutes and mm² of the plate stand beside those of Bambu Studio's support, about. Where the ribs would take more, cannot reach enough, or one line would have to stand higher than 45 mm, Bambu Studio's support is used and the page says so.
- "Test which support comes off": seven small numbered samples on one plate, Bambu Studio's support among them. Rate each from 1 to 5 for easy, smooth and how it crushes, and tick a sample that moved. The app says beside the ribs whether they did better. Until then it says "Not printed yet."
- **Our other supports are not joined to a part any more unless that is chosen:** "Our support holds by" starts with "Touching only". The solid support is hollow now, with one line round it, and touches at no more than 6 places instead of 16. The choice is kept with the model, and is one step to undo.
- What the ribs do not reach, such as a hidden face that hangs over the part itself, is supported by Bambu Studio, and the page says so. It is kept away only from what lies over the ribs, and from the ribs themselves.
- **No part is lifted off the plate any more:** with nothing joined, its first layers would lie on a few loose dots. It stands on the plate with its support beside it. An older design in which only the sole of such a part is hidden gets a wide foot and a brim instead.

## Test results

### 2026-12-28, thin ribs, one line thick

- Sliced in Bambu Studio 02.09.02.65 (A1, PLA Basic, 0.2 mm). Support alone by its lines, what it takes of the plate, and time of the whole print:

  | Shape | Ribs | Tree support |
  | --- | --- | --- |
  | Thin arm | 0.11 g, 25 mm², 23.5 min | 0.51 g, 224 mm², 24.5 min |
  | Shell on its edge | 0.28 g, 45 mm², 35.7 min | 0.74 g, 106 mm², 35.3 min |
  | Table, 30 mm high | 0.61 g, 33 mm², 35.5 min | 2.61 g, 290 mm², 38.4 min |
  | Table, 12 mm high | 0.39 g, 63 mm², 21.4 min | 1.44 g, 521 mm², 24.6 min |
  | Test: flat ceiling | 0.16 g, 14 mm², 14.9 min | 0.48 g, 221 mm², 15.6 min |
  | Test: thin arm | 0.04 g, 20 mm², 15.4 min | 0.23 g, 163 mm², 16.1 min |
  | Test: shell | 0.09 g, 7 mm², 19.1 min | 0.17 g, 79 mm², 18.9 min |
  | Leaning post, rib against tipping | 0.22 g, 31 mm², 36.7 min | none, 35.0 min |
  | Test: small leaning part | 0.08 g, 18 mm², 19.2 min | none, 18.1 min |

- Every layer was compared with the one before (`tools/bambu/fan-check.ts`): without points the part lies on the ribs nowhere, 0.0 mm² on all seven; with points on 0.3 to 2.4 mm². The nubs of the rib against tipping touch on 0.2 to 0.3 mm². Not clean yet: on five shapes one to five bits of 0.1 mm² (one of 0.7) begin over nothing.
- Found in the layers: without `detect_thin_wall` a wall one line thick is gone along twice, which made it 0.66 mm of plastic; with it, pieces shorter than about 1 mm are left out, so nothing is drawn shorter.
- Tilted shells and braces keep walls of two lines: with one, the check of the app finds no support that holds them.
- The test plate: 7 samples, one filament, one plate, 9.1 g, 44 min.
- A table with, on its other side, a hidden ceiling 30 mm up over a slab of the same part, sliced: Bambu Studio's support lies under the ceiling up to its underside and nowhere on the side of the ribs. Before the ribs were marked it also grew up to 7 mm high in their windows.
- A foot of 5 × 5 mm under a body of 20 × 20 mm, 45 mm high: stands on the plate, its support beside it with 6 necks. Not sliced.
- `supportUndo.test.ts`, `recipe.test.ts`: small necks are kept, undone, and there again when the model is opened.
- `fan.test.ts`, `leanRib.test.ts`, `cradle.test.ts`, `figure.test.ts`, `letGoPiece.test.ts`, `letGo.test.ts`, `inkChoice.test.ts`.
- NOTHING OF THIS HAS BEEN PRINTED: whether one line stands while it prints, whether a light part stays put with nothing joined, and how it comes off, only a print can tell.
