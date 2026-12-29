## Changelog

### 2026-12-28 Narrow bays in cookie sets

- A wall or lip that seals a bay can now have a flat floor inside the filled pocket. Forcing sloped triangles across that floor produced slivers that failed the rim boundary check. The offset dimensions and boundary checks stay in place.
- The automatic stamp plate fills pockets created by its margin and keeps holes drawn in the design. The picture canvas on desktop and phone uses the cutter's bore, edge, and lip contours. The cookie preview and thin dough check use the same bore.
- The last faces of the slope can hold triangles whose three corners lie on one line but for rounding. They made a whole cutter be refused. Their longest edge is now turned, so the outline and every point stay where they are.
- A big pocket behind a narrow neck no longer ends in "The rim slope is too complex". While a slope was refined, an edge that already followed it could be traded for a shorter one that did not. That one was split, which disturbed the next edge, and so on round the whole cookie until the passes ran out. When a slope does not settle it is now made once more, keeping every edge that fits. An outline that settled before keeps exactly the faces it had.

## Test results

### 2026-12-28 Narrow bay regression checks

- Before the fix, a synthetic outline that narrows and widens again reproduced the rim error at 50, 65, 75, and 80 mm.
- The rim tests passed with one worker. All 108 combinations of size, width, and rotation produced one closed shell with the requested gap within 0.01 mm. Five existing fixtures retained their face counts and hashes.
- Six kernel tests passed with one worker. OCCT validated five cutters and five stamps. The preview contours matched the cutter, and straight-side measurements at the edge, wall, and lip were within 0.01 mm. A separate check kept a drawn hole open.
- TypeScript and ESLint on the changed source and test files passed.
- No full suite, browser run, slicing, or physical printing. Independent review pending.

### 2026-12-28 Triangles without height

- A private traced picture was refused at 50 and 65 mm with two such triangles. With the last pass there are none, and in Chrome the cutter sets at 50, 65 and 80 mm are made; 50 mm reports one thing to look at.
- 15 rim and narrow bay tests pass, the five known shapes keep their faces. Types and lint pass.
- No made-up outline shows this fault yet: 2,867 bays and waves and 6,874 small blocky outlines passed without the change. The pass is tested on a small case made by hand.

### 2026-12-29 Big pockets behind a narrow neck

- Of 274 made-up outlines 14 were refused. The same search, now 300 outlines, has none refused. The limits on passes and points are the same as before.
- The 14 are kept as tests: one closed shell, the gap within 0.01 mm, and the middle of every sloping face within 0.01 mm of where the wall's slope should be (measured: at most 0.0064 mm). All 14 fail with the code of before.
- All 26 rim tests and 6 kernel tests pass, and the five known shapes keep their faces. Types and lint pass.
- Not run here: the whole test suite (GitHub runs it), a browser run, slicing, a print.
