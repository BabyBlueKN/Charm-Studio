## Changelog

### 2026-12-29 Mechanical: solid plastic round inserts and threads

- The plastic round every metal insert, every threaded hole and every hole a screw cuts its own thread into prints solid, over its whole depth and six layers under it, whatever filling the part has. Nothing has to be pressed.
- It has six walls and a filling of 100 %. The rest of the part keeps its own filling.
- It goes along when the part is moved, turned, made larger, copied or cut in the 3D Splitter, and it works in opened models too.
- The Print page says it in one line, and time and filament count it in.
- STL and STEP files cannot carry it; the message after saving says so.
- When the wall beside a hole is narrower than the solid ring, the panel of the hole says so.

## Test results

### 2026-12-29 Solid plastic round inserts and threads

- Sliced with Bambu Studio for the A1, a block of 50 x 25 x 16 mm at 15 % with an M3 and an M4 insert pocket: with six walls and full filling the ring and the plastic under it are solid in every layer (100 %), the rest keeps its 15 %; 25 min 34 s and 9.74 g in place of 21 min 39 s and 8.07 g. Full filling alone left layers at 80 %, six walls alone left gaps under the hole.
- Places of the solid plastic from the holes of exact parts, posts, knobs, nuts and opened models, moved, turned and made larger.
- In the file: a helper shape without a filament, inside its part, in every order of printing; none in a part that is solid anyway.
- Through the Splitter: at twice the size, after a real cut only in the half that has the hole, and for a part laid on its end.
- Browser: the line on the Print page, the file with one such place, the message after an STL file, the hint in the panel of the hole.
- `tools/bambu/mechanical-test-a1.ts` makes the test piece for a real print. Nothing is printed yet, so no size and no fit is proven.
