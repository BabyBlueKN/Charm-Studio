## Changelog

### 2026-12-24 - Cookie Cutter: Group and Ungroup on the toolbar, all settings by scrolling

- **Group** and **Ungroup** are on the toolbar on the left, below Copy and Delete. They go for the chosen pieces, or for the whole picture of the chosen stamp. When a button is off, pointing at it says what is missing.
- **No "More settings" any more.** Everything a part has follows below the everyday settings and is reached by scrolling: the stamp, edges and rounding, stamp shape, hole for the handle, printing, position, turn, measured size, and at the end looks, my shapes and the fit test. "Pieces, one by one" is the only new list that starts folded, because it can be long.
- **"Picture" is now "Stamp lines"** (still "Text" for words) and has the **Taper** of the lines, with a slider. It is the same setting that was "Draft per side" before; the 3D Editor keeps that name. One value goes for all lines of a stamp, also when pieces are chosen.
- The rarer settings have everyday names in this panel ("Stamp shape", "Rounding", "Rim thickness"); the 3D Editor keeps the technical ones. Position shows two decimals; the position itself keeps all.
- Explanations of the rarer settings are behind the "?" of their section, and the printing choices take one line each.

## Test results

### 2026-12-24 - Cookie Cutter panel and toolbar

Unit tests of `ui` and `state`: 418 passed. Browser tests: panel heights (everyday stamp settings 608 px at 1440 x 900, as before; all of them 1,958 px, reached by scrolling), Group and Ungroup by mouse, keys, finger and menu, the remembered drawing, the picture tools (15), small windows from 768 to 1024 px, with large text, and the words page also with wide letters: all passed. Several runs had to be repeated because the computer was full and its test server stopped. Not tested: a real tablet.
