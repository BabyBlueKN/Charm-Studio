## Changelog

### 2026-12-28 Narrow bays in cookie sets

- A wall or lip that seals a bay can now have a flat floor inside the filled pocket. Forcing sloped triangles across that floor produced slivers that failed the rim boundary check. The offset dimensions and boundary checks stay in place.
- The automatic stamp plate fills pockets created by its margin and keeps holes drawn in the design. The picture canvas on desktop and phone uses the cutter's bore, edge, and lip contours. The cookie preview and thin dough check use the same bore.
- The last faces of the slope can hold triangles whose three corners lie on one line but for rounding. They made a whole cutter be refused. Their longest edge is now turned, so the outline and every point stay where they are.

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
- No made-up outline shows this fault yet: 2,867 bays and waves passed without the change. Of 274 outlines with a big pocket behind a narrow neck, 14 are still refused as too complex, with and without it.
