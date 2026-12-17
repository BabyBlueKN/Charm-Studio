## Changelog

### Thicker and thinner lines in the picture, inches on the save page (W-09, W-16c)

- "Line thickness" in the properties of the chosen pieces: each press of Thicker or Thinner changes every line by 0.2 mm, half on each side, in one undo step. Works on traced shapes, on text that was split into pieces and on drawn lines. Choose all pieces (Ctrl+A) for the whole picture.
- Thicker stays inside the cookie's edge, off the other pieces and at least 0.6 mm from them, and never closes a hole. Thinner stops at the 0.5 mm minimum: every line keeps a core of that width around its middle (`contours/lineWidth.ts`), a dot stops while a 0.5 mm circle still fits inside, and the points of thick shapes move in with their sides. When nothing can change, the app says so. Pieces that touch, such as the parts of a cut or a shape on a drawn line, are worked out as one shape. Hidden and locked pieces stay as they are. The exceptions found so far are under the test results.
- The save page shows part sizes in inches when inches are chosen. Nozzle and layer sizes stay in millimetres.
- The small picture in the header of the chosen pieces no longer covers their name.

## Test results

### Line thickness and inches (2026-12-16, Windows, Chrome)

- `designOps.test.ts`: step and way back, gaps, holes, the cookie's edge, the thinnest line, drawn lines that meet something, parts of a cut, narrow necks, hidden and locked pieces, and the goat at 75 mm five steps each way (no new holes, pieces or thin lines).
- Two independent reviews. The first found 10 faults, among them pieces falling apart, rough edges and hidden pieces coming back; that version was rewritten. The second found dots shrinking far below 0.5 mm, pointed corners turning into narrow stubs, and drawn lines closing a space beside their own joint or climbing over a shape; these are fixed and tested, on real text in five fonts too.
- 828 random presses on the final version, shapes only: no piece split or lost, no overlap. One contact opened by 0.007 mm. 3D builds of the goat (whole, and cut with three depths), cut bars and 20 random cut pictures, thinned and thickened, all give a closed STL.
- Left: a gap beside a joint that is already under the minimum can get narrower (19 of 828 presses); specks up to 0.05 mm² can open, or a tiny pocket fill, where cut parts meet; a neck under about 0.3 mm stays that thin and can get longer; a part that tapers to a point can end under 0.4 mm, and points sharper than about 40° keep a narrow end; the edge between two cut parts can move by about 0.06 mm for a step. A piece lying on a bigger one of the same picture does not change.
- `picture-tools.spec.ts`: a line thicker and thinner with the 3D stamp rebuilt and the other pieces unchanged; the goat with all pieces chosen, two steps thicker and three thinner, builds without errors and keeps the cookie's size; inches on the save page.
- Goat, all five pieces: 1 to 2.5 s for a step in the picture; the jumpsuit 1.7 to 3.9 s.
- Not done: no stamp with changed lines was sliced or printed.
