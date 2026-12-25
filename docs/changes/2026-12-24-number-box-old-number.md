## Changelog

### 2026-12-24 - A number box shows the new number at once

- **After a number was typed and its box left, the old number stood there for a frame or two.** Typing again at once joined the new digits to it ("300100" for 100), which is too large and was not taken: a 3D file could open at the size before. The box now changes before anything is drawn. All number boxes of the app.

## Test results

### 2026-12-24 - A number box shows the new number at once

- New browser test in `mesh-size.spec.ts` reads the box at each of the four frames after it is left. Before: 150, 150, 300, 300; now: 300 four times.
- Typed twice in a row until a number was lost: before, within 5 tries at three speeds; now, not once in 1,038 tries.
