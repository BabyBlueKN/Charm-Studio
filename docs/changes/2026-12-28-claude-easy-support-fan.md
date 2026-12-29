## Changelog

### Thin ribs: a support that is to let go

- New in Print, under "Our own support", and only by choice: thin ribs, one line wide, on one stem. They stop one empty layer below the part and never close round anything, and there is a tab beside the part to pull. A part that would hold badly by itself is also held by a few small points in one row.
- Grams and minutes of the ribs stand beside those of Bambu Studio's support, about, and what all ribs take together. Where the ribs would take more, or cannot reach enough, Bambu Studio's support is used and the page says so.
- "Test which support comes off": six small numbered samples on one plate, Bambu Studio's support among them. Rate each from 1 to 5 for easy and for smooth. The app keeps the answers and says beside the ribs whether they did better. Until then it says "Not printed yet."

## Test results

### 2026-12-28, thin ribs

- Sliced in Bambu Studio 02.09.02.65 (A1, PLA Basic, 0.2 mm). Plastic of the support by its lines and time of the whole print, ribs against tree support:

  | Shape | Ribs | Tree support |
  | --- | --- | --- |
  | Thin arm | 0.20 g, 23.8 min | 0.51 g, 24.5 min |
  | Shell on its edge | 0.33 g, 37.1 min | 0.74 g, 35.3 min |
  | Table, 30 mm high | 0.67 g, 38.3 min | 2.61 g, 38.4 min |
  | Table, 12 mm high | 0.51 g, 25.1 min | 1.44 g, 24.6 min |
  | Test: flat ceiling | 0.22 g, 15.7 min | 0.48 g, 15.6 min |
  | Test: thin arm | 0.12 g, 15.6 min | 0.23 g, 16.1 min |
  | Test: shell | 0.13 g, 19.2 min | 0.17 g, 18.9 min |

  So less plastic each time, and about the same time.
- The page counts with the least that the tree support took on these seven. A high part with little that hangs stays with Bambu Studio, now and then also where the ribs would be a little lighter.
- Every layer was compared with the one before (`tools/bambu/fan-check.ts`): without points the part lies on the ribs nowhere (0.0 mm² on all seven), with points on 0.4 to 4.4 mm². Not clean yet: on four of the seven, 3 to 7 pieces of rib of up to 0.4 mm² begin over nothing.
- The test plate: 6 samples, one filament, one plate, 8.7 g, 43 min.
- `fan.test.ts`, `letGoPiece.test.ts`, `letGo.test.ts`.
- NOTHING OF THIS HAS BEEN PRINTED: whether it stands while it prints, and how it comes off, only a print can tell.
