## Changelog
### 2026-12-31 Cookie Cutter: the look of the stamp on top, and one name for the cookie
- The look of the stamp (lines go in, or lines stand up) is one row on top of Stamp lines, and Flip picture stands in the same box. Before they were a window further down. What each look is for stands behind its "?".
- Without a handle in the set its kind and size stand with "Hole for the handle", further down and open; with one they stand beside the switch Handle, as before. Without a hole too, a line says that the size is not used.
- The folded box Color stands below the everyday settings of a stamp, cutter or handle: it changes nothing about the cookie.
- The button under the 3D view says what a press does, "Hide the cookie" or "Show the cookie", in every mode. It is no longer blue, as the cookie is there from the start, and it is gone when there is no cookie to show.
- Everything stays open and is reached by scrolling, as the owner wants it (2026-12-24).

## Test results

### 2026-12-31 Cookie Cutter: the look of the stamp on top, and one name for the cookie

- Heights at 1440 x 900 with the goat of the fixtures: the everyday settings of a stamp 646 px (limit 672), of a cutter 410 px, words 750 px. With nothing chosen 390 px, which was 350: the kind and size of the hole have a box of their own there. It needs no scrolling.
- Browser tests: `panel-heights`, `cookie`, `handles`, `words-backwards`, `jumpsuit` and `together` 32 of 32 green; `simple-properties`, `my-filaments`, `cookie-way` and `dough` 41 of 41 green, those before batch 41 was finished. `simple-properties.spec.ts` keeps its meaning, every setting by scrolling and without a button to press, and now asks the same for the kind and size of the hole.
- Unit tests of `ui`: 134 of 134 green. Types clean. Looked at in the light and the dark theme.
