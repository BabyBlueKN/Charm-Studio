## Changelog

### 2026-12-29 Thin letters are no longer filled, and other finds of a walk from the start to the print file

- Letters that are made thicker keep their inside. In a script font the O, the 0 and the B are drawn as a loop with a small slit; growing closed the slit and then filled the whole letter. Now only a gap that is narrower than the least space is filled.
- The finished cookie beside the parts belongs to "Show the whole design". It also stays in view when it grows, as long as nobody has turned or moved the view.
- The box for the words in the panel shows every line, so the end of a longer name is no longer hidden.
- Before saving, on the computer and on the phone, one line says that no handle is in the file when a stamp in it has none.
- A design of several names is called like its file, for example "Lily and 2 more".
- The letter size is shown with one digit after the point at most, also when the phone worked it out.
- No size of the cookie standard was changed.

## Test results

### 2026-12-29 Thin letters are no longer filled, and other finds of a walk from the start to the print file

- Unit tests: a loop of 8 mm with a slit of 0.5 mm keeps its inside (this test failed before: all 38 mm² were filled); as before, a pocket narrower than the least space is filled. The line about the handle has a test of its own.
- 23 names and sizes in the first script font, drawn before and after: "Oliver", "2027", "Bella", "Baby", "Noah" and "Happy Birthday Emma" had filled letters at 8 to 10 mm and have none now. At 6 mm some narrow places still run together.
- The goat and the jumpsuit have the same outlines as before. In the made-up picture of spots one opening, 1.6 mm wide, was filled and is now open; the stored outline has this one hole more, everything else in it is as it was.
- Browser tests (`cookie-walk.spec.ts`), for GitHub: the cookie of a long name comes into view and stays there at a larger size, all words are visible, the line about the handle on the computer and on the phone, the name of a design with three names.
- Nothing was printed.
