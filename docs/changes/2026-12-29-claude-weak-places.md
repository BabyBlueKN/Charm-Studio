## Changelog

### 2026-12-29 - Weak places print with care

- **How each part prints, Weak places: With care.** Thin necks, arms and pegs get two more walls, as they break first. From the height on at which a part is slim for what carries it, it prints slower, as it sways there. The rest of the part prints as before. It is for all parts or for one, and the page says in one line what it does and why, with time and weight before and after. "As the rest" stays the usual choice until something was printed with it.

## Test results

### 2026-12-29 - Weak places print with care

- `carePlaces.test.ts`: none in a low wide part; the thin neck, and all that is too high over it; the same wherever the part stands; slower speeds in as many values as the profile has, none below what is slow already; the helper shapes in the file with their settings and no filament; one part or all; no walls twice; the estimate counts it, in an object of its own and in that of a color. `print-how.spec.ts`: chosen on the page, said with its reason, in the saved file, and gone again.
- Sliced with Bambu Studio 02.09.02.65 and read from the G-code (`tools/bambu/how-parts-check.ts --only care`), a made-up lamp, A1 and X2D alike: the neck of 8 mm gets three inner walls where it had one (281 mm of line for each mm of height, before 106), the peg of 5 mm two and a half (140, before 60), foot and ball none more. High up 120 mm/s outside and 180 inside, before 200 and 258. A pillar of the same color beside it, in one object with it, keeps its walls and its speeds. The lamp takes 48 min and 13.1 g, before 46 min and 12.5 g. A small part alone is slowed further by the slicer, so that each layer cools: there the slower speeds make no difference. NOT PROVEN BY A PRINT.
